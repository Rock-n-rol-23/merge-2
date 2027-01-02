import { TASKS, balance as B, isGenerator } from "./core/config";
import { Game } from "./core/game";
import { ahead, pickSave, sanitizeSave } from "./core/save";
import { CellState, type Currency, type GameEvent, type Lang, type Product, type Purchase, type SaveData } from "./core/types";
import story from "./config/story.json";
import { fmtTime, getLang, pieceName, setLang, t } from "./i18n";
import type { CloudLoad, PlatformAdapter } from "./platform/adapter";
import { Ads } from "./services/ads";
import { funnelReport, track } from "./services/analytics";
import { DING_MS, GameAudio } from "./services/audio";
import { bump, center, crop, dropGhosts, el, holding, icon, item, place, portrait, pulse, reask, setAtlases, tappedAt, retime } from "./ui/dom";
import { Hud, OrdersBar } from "./ui/hud";
import { Windows, itemCard, rewards, type LevelUp } from "./ui/windows";
import { BoardView } from "./view/board";
import { Fx, type Pt } from "./view/fx";
import { DESK_COL, computeLayout, type Layout } from "./view/layout";
import { ManorView, type Regions } from "./view/manor";
import { Spotlight, type Hole } from "./view/spot";
import { ASSET, Stage } from "./view/stage";
import { dwell, ease, tween } from "./view/tween";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Сколько прошло с этой отметки. Она в будущем — часы перевели назад: считаем её старой, иначе ждали бы, пока часы догонят. */
const since = (at: number) => { const d = Date.now() - at; return d < 0 ? Infinity : d; };
/** Облако ответило, что в нём ничего нет. */
const empty = (r: CloudLoad) => r.ok && !r.save && !r.none;

const KEY = "lighthouse-manor.save", OWNER = "lighthouse-manor.tab";
/** Столько игру не трогали или её вкладка была скрыта: на другом устройстве могли уйти вперёд, перечитываем облако. */
const AWAY_MS = 30_000;
/** Страницу закрывают, а облако ещё не перечитано: если видели его не раньше, пишем не глядя. Больше этого на другом устройстве не стереть. */
const BLIND_MS = 120_000;
/** Как часто пишем в облако, и через сколько пробуем снова, если запись не удалась. */
const CLOUD_EVERY_MS = 10_000;
/** Сколько старт ждёт облако. Не ответило — играем, сверим позже. */
const CLOUD_START_MS = 3500;
/** Боковые картины большого экрана: ширина к высоте и где по ширине стоит главное (усадьба от левого края, маяк от правого). */
const SIDE_H = 1531, SIDE_ASPECT = 1024 / SIDE_H, SIDE_MANOR = 0.3, SIDE_LIGHT = 0.26;
/** Растянутую сильнее картину заменяет копия вдвое крупнее (…2x.webp): так бывает на больших экранах с высокой плотностью. */
const FINE = 1.4;
/** Когда за ней идти: сначала пусть запустится игра. */
const FINE_MS = 2000;
/** С какой клетки в точках экрана нужен крупный атлас: обычный рисует предмет в 144 точки. */
const HD_CELL = 200;
/** С какой стороны сцены усадьбы в точках экрана нужны крупные картинки мест: обычные — 768 px. */
const HD_SCENE = 900;
/** Пауза на любование после ремонта: видно только обновлённое место, окна и разговор ждут. Касание пропускает. */
const ADMIRE_MS = 1000;
/** Через сколько на карточке во весь экран появляется и начинает слушать «Дальше». */
const CARD_MS = 800;
/** Сколько самое большее ждём, пока площадка откроет рекламу между делами. */
const AD_HOLD_MS = 1200;
/** Через сколько снова просить картинку места, если сеть пропала. */
const AGAIN_MS = 3000;
/** Во время обучения карточка столько объясняет закрытую клетку, потом снова говорит, что делать. */
const TELL_MS = 2500;
/** Новость для поля. still — верна ли она до сих пор: пока ждала, игрок мог сам всё сделать. */
interface News { text: () => string; still?: () => boolean }
const scenes = story.scenes as Record<string, { who: string; mood: string }[]>;
const chapterEnd = story.chapterEnd as Record<string, string>;
/** Первая глава кончается ночью у маяка, остальные — на закате. */
const chapterPic = (chapter: number) => (chapter === 1 ? "night" : "coast");
const CUR_ICON: Record<Currency, string> = { energy: "energy", coins: "coin", gems: "gem", stars: "star" };

/** Подсказка длиннее — буквы на пиксель мельче (14 px): три строки помещаются в карточку и на экране 360 px. */
const LONG_TIP = 60;
/** Значок энергии в тексте подсказки — тот же, что на счётчике, а не значок шрифта. */
const rich = (text: string): (Node | string)[] => text.split("⚡").flatMap((part, i) => (i ? [icon("energy", "inl"), part] : [part]));

export class App {
  g!: Game;
  audio = new GameAudio();
  st = new Stage();
  fx!: Fx; board!: BoardView; manor!: ManorView; hud!: Hud; orders!: OrdersBar; win!: Windows; ads!: Ads; spot!: Spotlight;
  L!: Layout;
  screen: "board" | "manor" = "board";
  private frame = el("main", { class: "frame" });
  private hit = el("div", { class: "hit" });
  private bottom = el("nav", { class: "bottom" });
  private card = el("div", { class: "card" });
  private manorBtn!: HTMLElement; private storageBtn!: HTMLElement; private shopBtn!: HTMLElement;
  private head = el("div", { class: "mhead" });
  private panel = el("div", { class: "mpanel" });
  private sceneHit = el("div", { class: "scenehit" });
  private dialog = el("div", { class: "dialog", hidden: true });
  /** Прозрачный слой на время паузы после ремонта: касание в любом месте её пропускает и ничего под собой не нажимает. */
  private hold = el("div", { class: "hold", hidden: true });
  /** Новости, которые ждут поля, и та, что сейчас на экране. */
  private toastQueue: News[] = []; private news: News | null = null;
  private toasts = el("div", { class: "toasts", role: "status", "aria-live": "polite" });
  private gift = el("button", { class: "gift", hidden: true });
  /** Шкала луча нарисована на холсте: экранному диктору о ней говорит эта подпись. */
  private beamNote = el("span", { class: "sr", role: "img" });
  private viewZone = "";
  /** Картинки мест крупные (1254 px): так решено один раз при старте, по размеру экрана. */
  private hdScene = false;
  private catalog: Product[] = [];
  private lastInput = performance.now();
  private queue: (() => void)[] = [];
  /** Настройки, с которыми игра открылась: по ним видно, что игрок сменил сейчас. */
  private liked: Partial<SaveData["settings"]> = {};
  private inDialog = false;
  private offset = 0;
  private cloudTimer = 0; private cloudAt = 0;
  private flights = 0;
  private sessionAt = Date.now();

  constructor(private pf: PlatformAdapter, private host: HTMLElement, private regions: Regions, private forceLang?: Lang, private reportOn = false) {}

  now = () => Date.now() + this.offset;

  async start() {
    const server = await this.pf.serverTime().catch(() => Date.now());
    this.offset = Math.abs(server - Date.now()) > 2000 ? server - Date.now() : 0;
    this.claimTab();
    let readAt = 0;
    const read = this.loadCloud().then((r) => (r.ok ? r : wait(800).then(() => this.loadCloud()))).then((r) => { readAt = Date.now(); return r; });
    // Клетка на экране крупнее 200 точек — берём атлас предметов вдвое крупнее, иначе они мутные.
    // Атлас выбирается один раз, поэтому смотрим не на окно, а на экран: окно могут развернуть позже.
    const first = computeLayout(Math.max(innerWidth, screen.availWidth || 0), Math.max(innerHeight, screen.availHeight || 0)), dots = first.scale * Math.min(2, devicePixelRatio || 1), hd = first.board.cell * dots > HD_CELL;
    this.hdScene = first.scene.w * dots > HD_SCENE;
    const [cloud] = await Promise.all([Promise.race([read, wait(CLOUD_START_MS).then((): CloudLoad => ({ ok: false }))]), this.st.init(this.frame, hd)]);
    this.blanks = empty(cloud) ? 1 : 0; this.had = cloud.ok && !!cloud.save; this.cloudOk = this.met = cloud.ok && !this.blanks; if (this.cloudOk) this.readAt = readAt;
    // Копия из истории вкладки одноразовая: при возврате «Назад» она была бы старее облака и затёрла бы его.
    const passed = history.state as { moved?: boolean; save?: unknown } | null, carried = passed?.save;
    if (passed?.moved) history.replaceState(null, "");
    const theirs = sanitizeSave(cloud.ok ? cloud.save : null, this.now()), paid = JSON.stringify(theirs?.purchases);
    const save = pickSave(pickSave(sanitizeSave(this.readLocal(), this.now()), sanitizeSave(carried, this.now())), theirs);
    // В облаке та же самая игра или её ещё нет: до первого хода писать туда нечего. Пока грузились картинки, на другом устройстве могли уйти дальше.
    if (!save || (theirs && !ahead(save, theirs) && JSON.stringify(save.purchases) === paid)) this.sent = save?.turns ?? 0;
    const seen = save?.lastSeenAt ?? 0; // до запуска правил: они сразу двигают это время
    this.g = new Game(save, this.now, (Math.random() * 2 ** 32) >>> 0);
    const s = this.g.s;
    s.stats.sessions++;
    this.had ||= !!save && s.turns > 0; // здесь уже играли: и в облаке игра почти наверняка есть
    setLang(this.forceLang ?? s.settings.lang ?? this.pf.getLanguage());
    document.title = t("game.title");
    setAtlases(this.st.items, this.st.ui);
    this.fx = new Fx(this.st);
    this.build();
    this.g.on((e) => this.onEvent(e));
    this.applySettings(false); this.liked = { ...s.settings };
    this.resize();
    this.refresh();
    track("session_start", { session: s.stats.sessions, returning: !!save });
    if (!save) track("ftue_step", { step: 0 });
    if (this.g.introDue) this.showIntro();
    this.persist();
    // Страница перезагрузилась сама: на другом устройстве ушли дальше. Говорим, что случилось.
    if (passed?.moved) this.toast(() => t("toast.moved"), true);
    this.bindSystem();
    for (const s of [2, 6, 12, 25, 60]) setTimeout(() => void this.purchasesInit(), s * 1000);
    if (this.cloudOk) void this.purchasesInit(); else setTimeout(() => void this.syncCloud(), 5000);
    // Незаконченная сцена (закрыли игру посреди диалога) продолжится на экране усадьбы.
    // Подсказка про первый сундук считается по сохранению: игру могли закрыть раньше, чем её показали.
    // Она ждёт конца сцены и возврата на поле, как любая новость.
    const chestTip = () => { if (this.g.chestTipDue()) this.toast(() => t("toast.chestHint"), true, () => this.g.chestTipDue()); };
    // Кто закончил усадьбу до обновления, один раз видит карточку «Маяк принимает гостей» там же, в усадьбе.
    if (this.pendingScene() || this.guestsDue()) this.queue.push(() => void this.resumeTalk().then(chestTip)); else chestTip();
    // Гонка могла начаться или закончиться, пока игра была закрыта: правила узнали об этом раньше, чем экран начал слушать.
    // Напоминание об итоге приходит при каждом входе, пока его не забрали, а в счёт событий конец гонки идёт один раз.
    const race = s.race, phase = this.g.racePhase();
    if (phase === "run" && race.startAt > seen) this.onRace("start");
    if (phase === "over") this.onRace("end", race.endAt > seen);
    setInterval(() => this.second(), 1000);
    setInterval(() => this.pump(), 200);
    void this.manor.preload(this.zoneNow(), this.g.s.manor.done);
    setTimeout(() => { this.late = true; this.vista(); }, FINE_MS);
  }

  // ───────── сборка экрана ─────────

  private build() {
    const g = this.g;
    this.hud = new Hud(g, { energy: () => this.open("energy"), shop: () => this.open("shop"), menu: () => this.open("menu"), level: () => this.open("tasks") });
    this.orders = new OrdersBar(g, (id, n) => this.deliver(id, n), () => { this.audio.ui(); void this.goManor(); }, (id) => this.chain(id));
    this.manorBtn = this.nav("manor", "manor", () => (this.screen === "board" ? this.goManor() : this.goBoard()));
    this.storageBtn = this.nav("storage", "storage", () => this.open("storage"));
    this.shopBtn = this.nav("shop", "shop", () => this.open("shop"));
    this.bottom.append(this.manorBtn, this.card, this.storageBtn, this.shopBtn);
    this.gift.append(icon("plus", "tick")); this.gift.setAttribute("aria-label", t("toast.gift"));
    this.gift.addEventListener("click", () => { this.audio.unlock(); g.placePending(); });
    this.sceneHit.addEventListener("click", () => this.manor.tap());
    // Удержанная клавиша листает одну реплику, а не весь разговор: повторы нажатия до кнопки не доходят.
    this.frame.prepend(this.hud.root, this.orders.root, this.hit, this.bottom, this.head, this.sceneHit, this.panel);
    this.frame.append(this.gift, this.toasts, this.dialog, this.hold, this.beamNote);
    this.win = new Windows(g, {
      ad: (p, give) => this.watch(p, give), adsAvailable: () => this.ads.available, adWaits: () => this.ads.asked, canBuy: (id) => this.canBuy(id),
      buy: (id) => void this.buy(id), catalog: () => this.catalog, settings: () => this.applySettings(),
      setLang: (l) => { g.s.settings.lang = l; setLang(l); this.relabel(); g.touched(); },
      toast: (k) => this.toast(t(k)), sound: () => this.audio.ui(),
      rest: (action) => { this.restActed = true; this.restSeenAt = performance.now(); track("gen_recharge_action", { action, from: "window" }); },
      storable: () => { const i = this.board.selected; return this.g.canStore(i) ? this.g.cell(i)!.p!.id : null; }, putAway: () => { this.storeAt(this.board.selected); }, cloud: () => this.pf.id !== "standalone",
      report: this.reportOn ? () => this.report() : undefined,
      cover: (shown) => { this.guard(); if (shown) this.ghosts.fresh(); }, closed: (k) => {
        this.refresh(); this.playState(); if (k === "shop") void this.adBreak("shop_exit");
        // Окно «Генераторы отдыхают» закрыли, ничего не выбрав: игрок решил подождать.
        if (k === "rest") { this.restSeenAt = performance.now(); if (!this.restActed) track("gen_recharge_action", { action: "wait", from: "window" }); }
      },
    });
    this.frame.append(this.win.root);
    this.host.append(this.frame);
    // Картина на всё окно слушает нажатия и за краем рамки: разговор идёт дальше, куда бы игрок ни нажал.
    document.querySelector<HTMLElement>(".scenery")?.addEventListener("click", () => { if ("vista" in document.body.dataset) this.dialog.click(); });
    this.board = new BoardView(this.st, this.fx, g, this.hit, {
      select: (i) => { this.askSell = 0; this.told = i; this.toldAt = performance.now(); this.drawCard(); }, tap: (i, dbl) => this.tapPiece(i, dbl), dropOutside: (i) => this.storeAt(i), overOutside: (i, p, out) => this.overStorage(i, p, out),
      busy: () => this.screen !== "board" || this.win.isOpen || this.inDialog, pick: () => { this.audio.pick(); this.bottom.classList.remove("focus"); }, put: () => this.audio.put(),
      // Предмет вернулся на место: карточка сразу принимает прежний вид, а не со следующей секундой — иначе кнопки переехали бы уже под пальцем.
      back: () => { this.audio.back(); this.drawCard(); },
      beam: (what) => {
        if (what === "shine") return this.audio.beam();
        // Первый выстрел: когда луч погас, один раз говорим, что это было и откуда берётся. Раньше сообщение закрыло бы сам луч:
        // на телефоне на боку и на компьютере оно лежит поверх верха поля, откуда луч идёт.
        if (what === "done") { if (this.g.tipOnce("beam")) this.toast(() => t("toast.beamFirst"), true); return; }
        if (what === "crate") this.audio.crate(); else if (what === "web") this.audio.web(); else this.audio.merge(0, false);
      },
    });
    this.spot = new Spotlight(this.st);
    // На большом экране по бокам игры берег: он темнеет вместе с ней, иначе яркие полосы спорили бы с тем, на что показывает шаг.
    this.spot.onDim = (on) => document.body.classList.toggle("dimmed", on);
    this.board.handGone = () => this.spot.hide();
    this.board.newText = () => t("new.badge");
    this.board.timeText = fmtTime;
    this.manor = new ManorView(this.st, this.fx, this.regions, this.hdScene);
    this.ads = new Ads(this.pf, g, () => this.board.dragging || this.inDialog || this.win.isOpen || this.manor.playing, () => this.playState());
  }
  private nav(key: string, ic: string, act: () => void) {
    return el("button", { class: `nav n-${key}`, onclick: () => { this.audio.ui(); act(); } }, icon(ic), el("span", {}, t(`nav.${key}`)));
  }
  private relabel() {
    for (const [b, k] of [[this.manorBtn, "manor"], [this.storageBtn, "storage"], [this.shopBtn, "shop"]] as const) b.querySelector("span")!.textContent = t(`nav.${k}`);
    // Ярлыки карточек заказов собираются заново на новом языке.
    this.orders.root.replaceChildren();
    this.orders = Object.assign(this.orders, { cards: new Map() });
    delete this.card.dataset.tip;
    this.hud.relabel(); this.gift.setAttribute("aria-label", t("toast.gift"));
    this.drawManor(); this.refresh();
    document.title = t("game.title");
  }

  resize = () => {
    const css = getComputedStyle(document.documentElement), px = (n: string) => parseFloat(css.getPropertyValue(n)) || 0;
    const L = (this.L = computeLayout(innerWidth, innerHeight, { top: px("--sat"), bottom: px("--sab"), left: px("--sal"), right: px("--sar") }));
    const put = (n: HTMLElement, r: { x: number; y: number; w: number; h: number }) => { n.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`; };
    this.frame.style.cssText = `left:${L.frame.x}px;top:${L.frame.y}px;width:${L.frame.w}px;height:${L.frame.h}px` + (L.scale === 1 ? "" : `;transform:scale(${L.scale})`);
    this.frame.dataset.mode = L.mode;
    this.frame.style.setProperty("--fh", `${L.frame.h}px`);
    // Сообщения на телефоне стоя лежат над нижней панелью, в 8 px от неё: заказы и кнопки «Сдать» они не закрывают.
    this.frame.style.setProperty("--toast-b", `${L.frame.h - L.bottom.y + 8}px`);
    // Низкий экран (телефон на боку): вступление раскладывается в ряд, картинка слева.
    this.frame.classList.toggle("low", L.frame.h < 520);
    document.body.classList.toggle("sides", L.frame.x > 0 || L.frame.y > 0);
    document.body.classList.toggle("air", L.air > 0);
    // Просторные колонки по бокам от поля: заказы списком, плитка усадьбы с картинкой.
    document.body.classList.toggle("desk", L.air > 0 && L.mode === "wide" && L.orders.w >= DESK_COL);
    // Места главы показаны картинками: столбиком, когда панель сбоку и высокая, иначе в ряд. На низком телефоне стоя высоты нет — там строка вкладок.
    const side = L.mode === "wide";
    this.frame.classList.toggle("pics", side || L.panel.h >= 240);
    this.frame.classList.toggle("stack", side && L.panel.h >= 480);
    // Низкая карточка заказа (маленький телефон стоя): предметы срочного заказа уходят под время.
    this.orders.root.classList.toggle("low", !side && L.orders.h < 100);
    this.scenery(L); this.vista();
    put(this.hud.root, L.hud); put(this.orders.root, L.orders); put(this.hit, L.board); put(this.bottom, L.bottom);
    put(this.head, L.mode === "wide" ? { x: L.panel.x, y: L.panel.y + 48, w: L.panel.w, h: 58 } : { x: 0, y: L.hud.y + L.hud.h, w: L.frame.w, h: L.scene.y - L.hud.y - L.hud.h - 4 });
    put(this.panel, L.mode === "wide" ? { ...L.panel, y: L.panel.y + 106, h: L.panel.h - 106 } : L.panel);
    put(this.sceneHit, L.scene);
    this.gift.style.cssText = `left:${L.board.x + L.board.w - 50}px;top:${L.board.y + L.board.h - 50}px`;
    this.frame.style.setProperty("--cell", `${L.board.cell}px`);
    // Колонка поля: когда поле в середине (телефон на боку, компьютер), сообщения лежат в ней, а не поверх соседних колонок.
    for (const k of ["x", "y", "w"] as const) this.frame.style.setProperty(`--board-${k}`, `${L.board[k]}px`);
    this.st.resize(L.frame.w, L.frame.h, L.scale);
    this.board.stopHand(); this.spot?.hide(true);
    this.board.layout(L.board); this.manor.layout(L.scene);
    this.placeDialog(L);
    this.showScreen(); this.paint();
  };
  /** Боковые картины: высотой в окно, а главный предмет картины — посередине видимой полосы. */
  private scenery(L: Layout) {
    const s = document.querySelector<HTMLElement>(".scenery");
    if (!s) return;
    const iw = innerHeight * SIDE_ASPECT, strip = L.frame.x, at = (k: number) => Math.round(Math.min(0, strip / 2 - iw * k));
    // --vs: во сколько раз картины вырастают, когда вдвоём занимают всё окно (карточка главы). Очень широкое окно оставляет между ними просто море.
    this.grown = Math.min(1.9, Math.max(1, innerWidth * 0.55 / iw));
    s.style.cssText = `--iw:${Math.round(iw)}px;--lx:${at(SIDE_MANOR)}px;--rx:${at(SIDE_LIGHT)}px;--vs:${this.grown.toFixed(3)}`;
  }
  private grown = 1; private late = false;
  /** Каким картинам нужна копия вдвое крупнее: боковым (side), конца главы (pic) или никаким. Боковую, раз уж пришла, оставляем. */
  private fine(pic = this.pic): string[] {
    const L = this.L, wide = L.mode === "wide", dots = devicePixelRatio || 1, d = document.body.dataset, out: string[] = [];
    if (!L.air) return out;
    // Узкая полоска по бокам планшета лишних полмегабайта не стоит; в конце главы боковые картины занимают всё окно.
    const full = pic === "coast" && wide, h0 = innerHeight * dots / SIDE_H;
    if (d.fine?.includes("side") || (this.late && (full ? h0 * this.grown > FINE : L.frame.x >= 80 && h0 > FINE))) out.push("side");
    const [w, h] = pic === "night" && !wide ? [1024, 1536] : [1536, 1024];
    if (Math.max(innerWidth / w, innerHeight / h) * dots > FINE) out.push("pic");
    return out;
  }
  /** Разговор встаёт относительно картинки зоны: над панелью задачи, а если панель сбоку — поверх самой картинки (правила в style.css). */
  private placeDialog(L: Layout) {
    const s = L.scene, st = this.frame.style;
    this.frame.classList.toggle("sidepanel", L.panel.x >= s.x + s.w - 1 || L.panel.x + L.panel.w <= s.x + 1);
    for (const k of ["x", "y", "w", "h"] as const) st.setProperty(`--scene-${k}`, `${s[k]}px`);
  }
  /** Картина под разговором и карточкой главы. На большом экране она занимает всё окно, а рамка игры растворяется (style.css, data-vista). */
  private pic: "" | "night" | "coast" = "";
  private vista(pic = this.pic) {
    this.pic = pic;
    const d = document.body.dataset;
    d.fine = this.fine().join(" ");
    if (pic && this.L.air > 0) { d.vista = ""; d.pic = this.L.mode === "wide" ? pic : `${pic}-tall`; } else delete d.vista;
  }
  /** Картина конца главы: грузится, пока идёт ремонт. Перед самой сценой её ждём не дольше полутора секунд. */
  private loadPic(chapter: number) {
    const pic = chapterPic(chapter), wide = this.L.mode === "wide", fine = this.fine(pic), x2 = (part: string) => (fine.includes(part) ? "2x" : "");
    // Закат на широком экране складывается из боковых картин, остальные приходят отдельным файлом.
    const names = pic === "coast" && wide && this.L.air ? [`side_l${x2("side")}`, `side_r${x2("side")}`] : [(pic === "night" && wide ? "night_wide" : pic) + x2("pic")];
    const all = names.map((n) => { const im = new Image(); im.src = ASSET(`bg/${n}.webp`); return im.decode().catch(() => {}); });
    return Promise.race([Promise.all(all), new Promise<void>((r) => setTimeout(r, 1500))]);
  }
  private showScreen() {
    const m = this.screen === "manor";
    this.frame.dataset.screen = this.screen;
    this.st.board.visible = !m; this.manor.root.visible = m;
    this.guard(); this.st.touch();
  }
  /** Что не на этом экране или лежит под окном и разговором, не нажимается и с клавиатуры: Tab увёл бы на кнопки, которых не видно. */
  private guard() {
    const m = this.screen === "manor", win = !!this.win?.isOpen, over = win || !!this.intro || this.frame.classList.contains("talking");
    for (const n of [this.hud.root, this.gift]) n.inert = over;
    for (const n of [this.orders.root, this.bottom]) n.inert = m || over;
    for (const n of [this.head, this.panel, this.sceneHit]) n.inert = !m || over;
    this.hit.inert = m; this.dialog.inert = win;
  }
  private get reduced() { return this.st.reduced; }
  /** mine — настройку сменил игрок. При запуске её только применяют: ходом это не считается. */
  private applySettings(mine = true) {
    const s = this.g.s.settings;
    if (s.reducedMotion === undefined && matchMedia("(prefers-reduced-motion: reduce)").matches) s.reducedMotion = true;
    this.st.reduced = !!s.reducedMotion;
    document.documentElement.classList.toggle("calm", this.st.reduced);
    this.audio.musicOn = s.music; this.audio.sfxOn = s.sfx; this.audio.forceMute = () => this.pf.isMuted();
    this.audio.apply();
    if (mine) this.g.touched();
  }

  // ───────── обновление ─────────

  private refreshQueued = false;
  private refresh() {
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    queueMicrotask(() => {
      this.refreshQueued = false;
      const s = this.g.s;
      this.board.sync();
      this.hud.update(this.reduced); this.orders.update(this.reduced); this.drawCard();
      // Пока есть что чинить, кнопка усадьбы считает звёзды, после последнего ремонта — огоньки до следующего уровня гостеприимства.
      // Пока звезда летит, кнопка не загорается: «готово» она показывает, когда звезда долетела.
      const next = this.g.nextTask(), cur = next ? "star" : "lights", can = next ? this.g.canRepair() : this.g.canWelcomeGuests();
      this.manorBtn.classList.toggle("ready", can && (!this.flights || this.manorBtn.classList.contains("ready")));
      let b = this.manorBtn.querySelector<HTMLElement>(".stars");
      if (b?.dataset.cur !== cur) {
        b?.remove(); this.manorBtn.append((b = el("b", { class: "stars", "data-cur": cur }, icon(cur), el("span"))));
        // Число огоньков длиннее, чем число звёзд: на телефоне фонарь стоит на самой кнопке вместо домика, а рядом только число.
        this.manorBtn.querySelector(":scope>.ic")!.replaceWith(icon(next ? "manor" : "lights"));
      }
      const num = b!.querySelector("span")!;
      if (!this.flights || !num.textContent) num.textContent = next ? `${s.wallet.stars}/${next.stars}` : `${s.wallet.lights}/${this.g.guestPrice()}`;
      this.paint();
      this.storageBtn.dataset.n = s.storage.items.length ? `${s.storage.items.length}` : "";
      this.shopBtn.classList.toggle("dotted", s.ftue.done && !s.daily.boxClaimed);
      this.shopBtn.classList.toggle("off", !s.ftue.done);
      this.gift.hidden = !s.pending.length;
      // Поле полно: подарок только напоминает о себе. Он уменьшается и пропускает касания к предмету в углу.
      this.gift.disabled = !s.board.some((c) => c.s === CellState.Open && !c.p);
      if (s.pending[0]) { const old = this.gift.querySelector(".pic"); old?.remove(); this.gift.prepend(el("i", { class: "ic pic", style: this.st.items.css(s.pending[0].id) })); }
      document.documentElement.style.setProperty("--bloom", String(s.manor.done.length / TASKS.length));
      this.beamNote.setAttribute("aria-label", t("beam.state", { n: s.beam.charge, max: this.g.beamNeed }));
      // Поле почти полно в первый раз после обучения: один раз напоминаем про хранилище. Совет уступает новостям: он ждёт,
      // пока на экране и в очереди пусто, а игрок смотрит на поле, — иначе отодвинул бы подсказку про сундук или итог гонки.
      const calm = this.screen === "board" && !this.win.isOpen && !this.inDialog && !this.queue.length && !this.toastQueue.length && !this.toasts.firstElementChild;
      if (s.ftue.done && calm && this.g.freeCells() <= B.tips.storageFree && this.g.tipOnce("storage")) { this.toast(() => t("toast.tipStorage"), true); bump(this.storageBtn, this.reduced); }
      if (this.win.isOpen) this.win.refresh();
    });
  }
  /**
   * Шаг обучения: что сказать и куда показать. Решает одна функция, поэтому текст, рука и подсветка не расходятся.
   * Шаги идут строго по очереди (их считает игра, ftueNow): слияние, отвёртка, заказ, ремонт, ящик с энергией, паутина,
   * второй ремонт. Если на шаге показать нечего (игрок сделал по-своему), ведём общим порядком: игрок не остаётся без подсказки.
   */
  private lesson(): { key: string; to: "pair" | "web" | "manor" | "order" | "gen" | "rest" } {
    const g = this.g, pair = !!g.hint(false, CellState.Open), room = g.freeCells() > 0;
    // Все ящики опустели: звать «нажимайте» незачем. Карточка ящика скажет, сколько ждать, и предложит ускорить.
    const gen = (key: string) => (g.restIn() ? { key: "coach.rest", to: "rest" as const } : { key, to: "gen" as const });
    const any = () => (g.canRepair() ? { key: "coach.repair", to: "manor" as const } : this.orders.ready ? { key: "coach.order", to: "order" as const }
      : pair ? { key: "coach.collect", to: "pair" as const } : gen("coach.more"));
    switch (g.ftueNow()) {
      case 1: return pair ? { key: "coach.s1", to: "pair" } : any();
      // Молотков уже два — из них выйдет отвёртка; пока один, нужна ещё пара гвоздей.
      case 2: return pair ? { key: g.s.board.filter((c) => c.s === CellState.Open && c.p?.id === "tools.2").length > 1 ? "coach.s2b" : "coach.s2a", to: "pair" } : any();
      // Поле полно или энергии нет — ящик ответит отказом: тогда рука ведёт на пару, которая освободит клетку.
      case 5: return g.ftueTapsLeft() && ((room && g.s.wallet.energy > 0) || !pair) ? gen("coach.s5") : pair ? { key: "coach.s5b", to: "pair" } : gen("coach.more");
      case 6: return g.hint(true, CellState.Web) ? { key: "coach.s6", to: "web" } : !room && pair ? { key: "coach.collect", to: "pair" } : gen("coach.s6gen");
      default: return any(); // 3 — заказ, 4 и 7 — ремонт
    }
  }
  /** Ящик, на который показывает рука: с инструментами, а если он отдыхает — любой готовый. */
  private genAt(): number {
    const can = (id?: string) => this.g.s.board.findIndex((c) => c.s === CellState.Open && c.p && (id ? c.p.id === id : isGenerator(c.p.id)) && !c.p.readyAt);
    const box = can("gen:toolbox");
    return box >= 0 ? box : can();
  }
  /** Пара, которую показывает шаг: обычная или «предмет и такой же в паутине». */
  private pairAt(web: boolean) { return web ? this.g.hint(true, CellState.Web) : this.g.hint(false, CellState.Open); }
  /**
   * Куда смотреть на этом шаге: окна подсветки в координатах фрейма. В усадьбе это кнопка задачи: «Починить» или,
   * когда чинить пока не на что, «К заказам». Показать нечего — пусто, и затемнения нет.
   */
  private aim(): Hole[] {
    const cell = this.L.board.cell, k = this.L.scale;
    const at = (i: number): Hole => { const p = this.board.global(i); return { x: p.x - cell / 2 - 3, y: p.y - cell / 2 - 3, w: cell + 6, h: cell + 6, r: 12 }; };
    const dom = (n: Element | null | undefined, grow = 4): Hole[] => {
      if (!n) return [];
      const a = n.getBoundingClientRect(), f = this.frame.getBoundingClientRect();
      return a.width ? [{ x: (a.left - f.left) / k - grow, y: (a.top - f.top) / k - grow, w: a.width / k + grow * 2, h: a.height / k + grow * 2, r: 16 }] : [];
    };
    if (this.screen === "manor") return dom(this.panel.querySelector(".task .btn"));
    const to = this.lesson().to, goal = (): Hole[] => {
      if (to === "pair" || to === "web") { const h = this.pairAt(to === "web"); return h ? [at(h[0]), at(h[1])] : []; }
      if (to === "manor") return dom(this.manorBtn);
      if (to === "order") return dom(this.orders.ready);
      if (to === "rest") { const r = this.g.restIn(); return r ? [at(r.index)] : []; }
      const gen = this.genAt();
      // Урок про ящик: вместе с ним светится счётчик энергии — одно нажатие тратит одну.
      return gen < 0 ? [] : [at(gen), ...(this.g.ftueNow() === 5 ? dom(this.hud.energy, 3) : [])];
    }, holes = goal();
    // Подсказку, которая объясняет шаг, тоже видно: без цели нет и затемнения.
    return holes.length ? [...holes, ...dom(this.bottom.querySelector(".card:has(.coach)"), 0)] : [];
  }
  /** Подсветка идёт вместе с рукой: появилась рука — темнеет всё, кроме цели; игрок коснулся экрана — затемнение уходит. */
  private light(free: boolean) {
    if (!free || this.g.s.ftue.done || !this.board.handShown || this.board.dragging) { this.spot.hide(); return; }
    const holes = this.aim();
    if (holes.length) this.spot.show(this.L.frame.w, this.L.frame.h, holes); else this.spot.hide();
  }
  private coach(): string | null {
    const g = this.g, { ftue: f, board } = g.s;
    // Поле полно и соединить нечего или предмет только что продан: нужнее обычная карточка с «Продать» и «Вернуть».
    // Пока на полном поле есть пара, урок продолжается: рука и подсказка ведут на неё.
    if (f.done || g.undoLeft || (!board.some((c) => c.s === CellState.Open && !c.p) && !g.hint(false, CellState.Open))) return null;
    const { key, to } = this.lesson(), p = g.cell(this.board.selected)?.p;
    return to === "rest" && p?.readyAt ? null : t(key);
  }
  /** Нажали на замок, ящик или паутину: выбрать там нечего, но карточка говорит, как эту клетку открыть. */
  private told = -1; private toldAt = -1e9;
  private drawCard() {
    const shut = this.g.cell(this.told), telling = this.board.selected < 0 && !!shut && shut.s !== CellState.Open && performance.now() - this.toldAt < TELL_MS;
    const learn = this.coach(), tip = telling ? null : learn, p = this.g.cell(this.board.selected)?.p, undo = this.g.undoLeft > 0;
    if (telling && learn) setTimeout(() => this.drawCard(), TELL_MS); // объяснили клетку — и обратно к обучению
    // Вопрос про продажу относится к одному предмету и только пока он нужен заказу.
    const ask = !!p && p.uid === this.askSell && !!this.g.neededBy(this.board.selected);
    // Карточка изменилась сама, без нажатия: вышло время отмены или ушёл заказ, про который был вопрос. Палец уже мог
    // идти к «Вернуть» или к ответу, поэтому 0,7 с карточка не меняет ширину. Место ушедшего «Вернуть» это время пустует,
    // соседние кнопки стоят где стояли и работают; ответы на снятый вопрос сменились на месте — их нажатия глушим.
    const late = !undo && this.undoEnd > 0 && this.g.now >= this.undoEnd, dropped = !ask && this.askSell > 0, now = performance.now();
    this.undoEnd = undo ? this.g.now + this.g.undoLeft : 0;
    // Карточка обновляется раз в секунду, а «Вернуть» должно уйти ровно тогда, когда перестало работать.
    clearTimeout(this.undoTimer); if (undo) this.undoTimer = window.setTimeout(() => this.drawCard(), this.g.undoLeft + 20);
    if (!ask) this.askSell = 0;
    if (late) this.holdUntil = now + 700;
    if (dropped) this.cardLock = now + 700;
    if (late || dropped) setTimeout(() => this.drawCard(), 720);
    const gap = !undo && now < this.holdUntil;
    this.bottom.classList.toggle("learn", !!learn);
    // Карточке нужно место: у предмета таймер, вопрос про продажу или рядом стоит «Вернуть».
    this.bottom.classList.toggle("focus", !tip && !this.board.dragging && (!!p && !!(ask || undo || p.readyAt || p.bubbleUntil || (p.opensAt ?? 0) > this.g.now)
      // Широкая карточка не сужается, пока в ней стоит «Вернуть»: кнопка не уезжает из-под пальца, а на её месте
      // не появляется магазин. Сразу после нажатия кнопки тоже не сдвигаем: второе нажатие попало бы в магазин.
      || (this.bottom.classList.contains("focus") && (undo || gap || now < this.cardLock))));
    if (tip) {
      if (this.card.dataset.tip === tip) return;
      this.card.dataset.tip = tip;
      this.board.stopHand(); // рука показывает то же, о чём говорит текст
      this.card.replaceChildren(el("div", { class: "coach" }, el("p", { role: "status", class: tip.length > LONG_TIP ? "long" : "" }, ...rich(tip)), el("button", { class: "ask", "aria-label": t("guide.title"), onclick: () => this.open("guide") }, "?")));
      return;
    }
    delete this.card.dataset.tip;
    const at = this.board.selected < 0 && shut && shut.s !== CellState.Open ? this.told : this.board.selected;
    const kids = itemCard(this.g, at, { do: (n, e) => this.cardAction(n, tappedAt(e)), ads: this.ads?.available ?? false, wait: this.ads?.asked, ask, gap }).filter((x): x is Node => !!x);
    if (this.press.held) return;
    if (retime(this.card, kids)) { this.fitInfo(); return; }
    this.card.replaceChildren(...kids);
    this.fitInfo();
    // Рядом с «Вернуть» вопросу «Продать?» бывает тесно. Обрезанным его не показываем: остаются причина и два ответа.
    const q = ask && (undo || gap) ? this.card.querySelector(".txt small") : null;
    if (q && q.scrollWidth > q.clientWidth) q.textContent = "";
  }
  /** Значку «i» в тесной карточке места нет: подпись из-за него не обрезаем. Название открывает цепочку и без значка. */
  private fitInfo() {
    this.card.classList.remove("noi");
    const sub = this.card.querySelector(".txt.info small");
    if (sub && sub.scrollWidth > sub.clientWidth) this.card.classList.add("noi");
  }
  private second() {
    if (this.cloudOk) this.slept(); else this.beat = Date.now();
    this.g.s.stats.playSec++;
    this.g.tick();
    this.board.tickTimers();
    this.hud.update(this.reduced); this.orders.update(this.reduced);
    if (this.board.selected >= 0 || this.g.undoLeft || this.card.querySelector(".undo")) this.drawCard();
    // Ящик наполнился, пока окно о нём открыто: ждать больше нечего. Окно закрывает игра, а не игрок — «подождать» не пишется.
    if (this.win.kind === "rest" && !this.g.restIn()) { this.restActed = true; this.win.close(); }
    const mute = this.pf.isMuted();
    if (mute !== this.muted) { this.muted = mute; this.audio.apply(); }
  }
  /** Реклама занимает экран или вот-вот займёт. Площадка молчит дольше AD_HOLD_MS — игра идёт дальше, окна и сообщения её не ждут. */
  private get adOn() { return this.hush.has("platform") || (this.ads.busy && (this.ads.asked || !this.hold.hidden)); }
  /** Очередь окон и подсказки: только когда игрок не занят. */
  private pump() {
    if (document.hidden) return;
    const free = !this.board.dragging && !this.win.isOpen && !this.inDialog && !this.manor.playing && !this.adOn && !this.buying && !this.going;
    this.hints(free);
    this.light(free);
  }
  private hints(free: boolean) {
    if (free && this.screen === "board" && !this.queue.length && this.toastQueue.length && !this.toasts.firstElementChild) { const n = this.toastQueue.shift()!; if (!n.still || n.still()) this.toast(n.text, true, n.still); }
    if (free && this.queue.length && performance.now() - this.lastInput > 350) { this.queue.shift()!(); return; }
    const idle = performance.now() - this.lastInput, f = this.g.s.ftue;
    if (free && this.screen === "manor" && !f.done && !this.board.handShown) {
      // В усадьбе рука стоит на кнопке задачи: «Починить», а когда чинить не на что — «К заказам», обратно на поле.
      const b = this.panel.querySelector(".task .btn");
      if (b && idle > 900) this.board.showHand(center(b, this.frame), null);
    }
    if (!free || this.screen !== "board") return;
    // Одно за раз: пока летит луч маяка или на экране сообщение (о первом луче, о задании дня), рука и затемнение ждут —
    // иначе сообщение лежало бы на том, на что показывает рука.
    // Шаги про ящик с энергией (5) и паутину (6) начинаются с возвращения из усадьбы. Рука и подсветка встают через 0,3 с после
    // него, и сообщение «Задание выполнено» их не задерживает и не гасит: стоя оно лежит над нижней панелью, а не на поле.
    const step = this.g.ftueNow(), lesson = step === 5 || step === 6, back = lesson && this.lastInput <= this.boardAt;
    if (!f.done && (back ? performance.now() - this.boardAt >= 300 : idle > (f.step === 0 ? 500 : 1300))) { if (!this.board.handShown && !this.board.beaming && (lesson || !this.toasts.firstElementChild)) this.guide(); return; }
    // Ящик только что опустел: пара качается через полторы секунды, а не через четыре — игроку сразу видно, чем заняться.
    const eager = performance.now() < this.eagerUntil;
    if (f.done && idle >= (eager ? B.generatorRest.hintSec : B.hintSec) * 1000 - (eager ? 200 : 400)) {
      const ready = this.orders.ready;
      this.orders.root.classList.toggle("nudge", !!ready);
      if (!ready) { const h = this.g.hint(true); if (h) { this.board.showHint(h); this.eagerUntil = 0; } }
    }
  }
  /** Рука-указатель первых шагов показывает то же, о чём говорит текст. */
  private guide() {
    const g = this.g, to = this.lesson().to, pt = (n: Element | undefined) => (n ? center(n, this.frame) : null);
    if (to === "pair" || to === "web") { const h = this.pairAt(to === "web"); if (h) this.board.showHand(this.board.global(h[0]), this.board.global(h[1])); return; }
    if (to === "manor") return this.board.showHand(pt(this.manorBtn)!, null);
    if (to === "order") { const at = pt(this.orders.ready); if (at) this.board.showHand(at, null); return; }
    if (to === "rest") return this.board.showHand(this.board.global(g.restIn()!.index), null);
    const gen = this.genAt();
    if (gen >= 0) this.board.showHand(this.board.global(gen), null);
  }

  // ───────── события логики ─────────

  private onEvent(e: GameEvent) {
    this.board.handle(e);
    // Поле изменилось: прежняя цель руки могла исчезнуть. Она вернётся после паузы уже по новому состоянию.
    if (!this.g.s.ftue.done && (e.t === "merge" || e.t === "spawn" || e.t === "remove" || e.t === "order" || e.t === "task")) this.board.stopHand();
    switch (e.t) {
      case "saved": if (e.mine) this.persist(); else this.keep(); this.refresh(); break;
      case "merge": this.followed("pair"); this.audio.merge(e.combo, e.top); if (e.isNew) this.toBook(e.to, e.piece.id); navigator.vibrate?.(12); if (!this.g.s.ftue.done) track("merge", { n: this.g.s.stats.merges }); break;
      case "spawn": this.followed("gen"); this.audio.tap(); break;
      case "cell": if (e.how === "crate") this.audio.crate(); else if (e.how === "web") this.audio.web(); break;
      case "remove":
        if (e.how === "sell") this.audio.sell(); else if (e.how === "pop") this.audio.pop(); else if (e.how === "open") this.audio.chest();
        if (e.how === "sell" && e.needed) track("sell_needed");
        if (e.how === "pop") track("bubble_pop");
        break;
      case "bubble": track("bubble_offer", { item: e.piece.id, ads: this.ads?.available ?? false }); break;
      // Игра переспросила про продажу: вопрос и два ответа показывает карточка предмета.
      case "ask": this.askSell = this.g.cell(e.index)?.p?.uid ?? 0; track("sell_warn", { item: this.g.cell(e.index)?.p?.id ?? "" }); break;
      case "gen":
        if (e.state === "empty" && !e.piece.charges) { this.audio.empty(); this.rested(e.index, !!e.drained); }
        // Сначала хранилище, продажа — только когда в нём нет места.
        if (e.state === "full") { const store = this.g.fullAdvice() === "store"; this.audio.empty(); this.toast(t(store ? "toast.boardFullTip" : "toast.boardFullSell")); if (store) bump(this.storageBtn, this.reduced); }
        if (e.state === "noEnergy") { this.audio.empty(); track("energy_empty", { n: this.g.s.stats.energyEmpty, rewarded_left: this.ads.available ? this.g.rewardedEnergyLeft() : 0, near_goal: this.g.nearOrder()?.left ?? 0 }); if (!this.queue.includes(this.askEnergy)) this.queue.push(this.askEnergy); }
        break;
      case "wallet": this.onWallet(e); break;
      case "lights":
        track(e.delta > 0 ? "currency_source" : "currency_sink", { cur: "lights", amount: Math.abs(e.delta), reason: e.reason });
        if (e.delta > 0 && this.hud) this.toManorCount("lights", e.delta, this.rewardFrom ?? this.middle());
        break;
      case "guests": track("guests_level", { level: e.level }); break;
      case "race": this.onRace(e.phase); break;
      case "album": track("album_reward", { chain: e.chain ?? "all" }); break;
      case "order": this.followed("order"); this.onOrder(e.cells.map((i) => this.board.global(i)), e.order.items, e.order.id); track("order_complete", { diff: e.order.diff, coins: e.order.coins, stars: e.order.stars, lights: e.order.lights ?? 0 }); break;
      case "level": this.queue.push(() => { this.audio.level(); this.open("level", e); }); track("level_up", { level: e.level }); break;
      case "unlock": if (e.what === "generator") this.toast(() => t("toast.newGenerator", { name: t(`gen.${e.id}`) }), true); else if (e.what === "guests") track("guests_open"); break;
      case "toast": { const chest = e.key === "toast.chestHint"; this.toast(() => t(e.key, e.vars), chest || e.key === "toast.dailyDone", chest ? () => this.g.chestTipDue() : undefined); break; }
      case "ftue": track("ftue_step", { step: e.step }); this.board.stopHand(); break;
      case "beam":
        if (e.phase !== "fire") break;
        track("beam_fire", { how: e.how, n: this.g.s.beam.shots });
        break;
      case "task": this.followed("manor"); track("repair", { task: e.taskId, chapter: e.chapter, n: this.g.s.manor.done.length }); break;
      default: break;
    }
  }
  /** Что подсказано, пока ящик отдыхает, и до какого времени ждём, что игрок это сделает: так считается, помогла ли подсказка. */
  private restHint: { kind: string; until: number } | null = null;
  /** До этого времени пара для слияния качается раньше обычного. */
  private eagerUntil = 0;
  /** Когда окно «Генераторы отдыхают» закрыли в последний раз и выбрал ли игрок в нём что-нибудь. */
  private restSeenAt = -1e9; private restActed = false;
  /** Одна просьба в очереди, сколько бы раз ни нажали на пустой ящик. Пока окно ждало своей очереди, дело могло появиться. */
  private askRest = () => {
    const g = this.g, a = g.restAdvice();
    if (!g.s.ftue.done || !a.stuck || this.screen !== "board") return;
    this.restActed = false;
    track("no_moves_modal", { ads: this.ads.available, calendar: a.moves.calendar, book: a.moves.book, shop: a.moves.box });
    this.open("rest");
  };
  /**
   * Ящик опустел (drained) или игрок нажал на пустой. Первое доступное дело по порядку важности подсвечено: готовый заказ,
   * пара для слияния, другой ящик с зарядами, ремонт или подарок; о нём строка в карточке ящика, а где строке нет места
   * (узкая карточка телефона стоя: название ящика обрезать нельзя) или карточка сейчас о другом — та же фраза сообщением
   * над карточкой. Делать совсем нечего — окно «Генераторы отдыхают»; но не когда кончилась энергия или поле полно: там
   * ускорение ящика хода не даст, и игра только говорит, когда он вернётся. Первый раз в жизни игрока — подсказка, чем
   * заняться, пока ящик наполняется.
   */
  private rested(i: number, drained: boolean) {
    const g = this.g, p = g.cell(i)?.p;
    if (!p || !isGenerator(p.id)) return;
    const a = g.restAdvice(i), m = a.moves, now = performance.now(), R = B.generatorRest;
    if (drained) track("gen_empty", { id: p.id.slice(4), ready_orders: m.orders, pairs: m.loose, other_gens: m.charged });
    this.drawCard();
    // В обучении ведёт рука и текст шага: вторая подсказка поверх них не нужна.
    if (!g.s.ftue.done) { if (drained) this.allRest(p.id); return; }
    const line = this.card.querySelector<HTMLElement>(".adv"), inCard = !!line && !!line.offsetParent;
    if (a.stuck) { if ((drained || now - this.restSeenAt > R.windowGapSec * 1000) && !this.queue.includes(this.askRest)) this.queue.push(this.askRest); }
    // Подсказка зовёт сдать заказ или соединить предметы, поэтому приходит, когда есть что делать. Время — из настроек ящика.
    else if (drained && !a.idle && g.tipOnce("rest")) this.toast(t(this.ads.available ? "tip.rest" : "tip.restNoAd", { t: t("time.min", { n: Math.round(B.generators[p.id.slice(4)]!.rechargeSec / 60) }) }));
    else {
      // Одно сообщение за раз. Совет про заказ, пару и другой ящик, которого не видно в карточке, важнее того, какой ящик
      // вернётся первым: время и так стоит на ящике. Про ремонт и подарки — наоборот: сначала когда ждать, совет — по нажатию.
      const strong = a.kind === "order" || a.kind === "pair" || a.kind === "gen", other = a.kind === "gen" ? g.cell(a.index)?.p : null;
      const said = drained && !(strong && !inCard) && this.allRest(p.id);
      if (!said && a.kind !== "none" && !inCard) this.toast(t(`rest.${a.kind}`, other ? { name: pieceName(other.id) } : undefined).replace("|", ""));
    }
    this.restHint = a.kind === "none" ? null : { kind: a.kind, until: now + R.followSec * 1000 };
    switch (a.kind) {
      case "order": { this.orders.root.classList.add("nudge"); const c = this.orders.ready; if (c) pulse(c, this.reduced, 1.06, 260); break; }
      case "pair": this.eagerUntil = now + R.followSec * 1000; break;
      case "gen": this.board.showHint([a.index]); break;
      case "manor": bump(this.manorBtn, this.reduced); break;
      case "shop": bump(this.shopBtn, this.reduced); break;
      case "calendar": bump(this.hud.menu, this.reduced); break;
      default: break;
    }
  }
  /** Игрок сделал то, что подсказала карточка отдыхающего ящика. */
  private followed(kind: string) {
    const h = this.restHint;
    if (!h) return;
    const live = performance.now() < h.until;
    if (live && h.kind === kind) track("gen_recharge_action", { action: kind === "pair" ? "merge" : kind, from: "hint" });
    if (!live || h.kind === kind) this.restHint = null;
  }
  /** Опустел последний генератор: сразу говорим, какой вернётся первым и когда. Таймер виден и на самом предмете. true — сказали. */
  private allRest(id: string): boolean {
    const rest = isGenerator(id) ? this.g.restIn() : null, first = rest && this.g.cell(rest.index)?.p;
    if (rest && first) this.toast(t("toast.allRest", { t: fmtTime(rest.ms), name: pieceName(first.id) }));
    return !!rest && !!first;
  }
  /** Новый предмет улетает отметкой в меню: там лежит книга коллекции. */
  private toBook(i: number, id: string) {
    void tween(520, () => {}, ease.linear).done.then(() => {
      if (this.screen !== "board") return;
      const cell = this.L.board.cell;
      return this.fx.flyOne(this.st.items.tex(id), this.board.global(i), center(this.hud.menu, this.frame), cell * 0.7, cell * 0.3, 700).then(() => bump(this.hud.menu, this.reduced));
    });
  }
  private muted = false;
  /** Одна просьба в очереди, сколько бы раз ни нажали на генератор без энергии. */
  private askEnergy = () => { if (this.g.s.wallet.energy < 1) this.open("energy"); };
  private rewardFrom: Pt | null = null;
  private onWallet(e: Extract<GameEvent, { t: "wallet" }>) {
    if (e.reason !== "regen" && e.reason !== "tap") track(e.delta > 0 ? "currency_source" : "currency_sink", { cur: e.cur, amount: Math.abs(e.delta), reason: e.reason });
    if (e.delta <= 0 || e.reason === "regen" || !this.hud) return;
    const from = e.at !== undefined ? this.board.global(e.at) : this.rewardFrom ?? this.middle();
    if (e.cur === "stars") { this.toManorCount("star", e.delta, from); return; }
    const chip = this.hud.counters[e.cur];
    chip.expect();
    const n = this.reduced ? 1 : Math.min(7, Math.max(3, Math.round(Math.sqrt(e.delta) + 1)));
    this.fx.fly(this.st.ui.tex(CUR_ICON[e.cur]), from, center(chip.root, this.frame), n, 28, (_, last) => {
      this.audio.ding(e.cur);
      // Каждая долетевшая иконка — короткий отклик счётчика в ритме звона: не чаще раза в DING_MS.
      chip.hit(this.reduced, DING_MS);
      if (last) { chip.arrive(); this.hud.update(this.reduced); }
    });
  }
  private middle(): Pt { return { x: this.L.frame.w / 2, y: this.L.frame.h * 0.5 }; }
  /**
   * Звёзды и огоньки летят в свой счётчик: на поле он на кнопке «Усадьба», на экране усадьбы — в шапке. Кнопка целиком
   * не цель: на большом экране это картинка. Число меняется, когда долетела последняя.
   */
  private toManorCount(ic: "star" | "lights", n: number, from: Pt) {
    const board = this.screen === "board", goal = (board ? this.manorBtn.querySelector(".stars") : this.head.querySelector(".purse")) ?? this.manorBtn;
    this.flights++;
    this.fx.fly(this.st.ui.tex(ic), from, center(goal, this.frame), this.reduced ? 1 : n, 40, (_, last) => {
      this.audio.ding("stars");
      pulse(board ? this.manorBtn : goal, this.reduced, 1.12, 160, DING_MS);
      if (last) { this.flights--; this.refresh(); if (!board) this.drawManor(); }
    });
  }
  /** Гонка началась или закончилась: одна строка, когда игрок на поле и не занят. Таблица и награда — в окне заданий. */
  private onRace(phase: "start" | "score" | "end" | "claim", fresh = true) {
    const { n, points } = this.g.s.race;
    if (phase === "start") { track("race_start", { n }); this.toast(() => t("toast.race"), true, () => this.g.racePhase() === "run"); }
    if (phase === "end") { if (fresh) track("race_end", { n, points, place: this.g.racePlace() }); this.toast(() => t("toast.raceOver"), true, () => this.g.racePhase() === "over"); }
    if (phase === "claim") track("race_claim", { n, place: this.g.racePlace() });
  }
  private onOrder(from: Pt[], items: string[], id: number) {
    const card = this.orders.card(id), to = card ? center(card, this.frame) : { x: this.L.frame.w / 2, y: this.L.orders.y + 40 };
    this.audio.order();
    this.rewardFrom = to;
    from.forEach((p, i) => void this.fx.flyOne(this.st.items.tex(items[i]!), p, to, this.L.board.cell, this.L.board.cell * 0.5, 300, i * 50));
  }

  // ───────── действия игрока ─────────

  private deliver(id: number, card: HTMLElement) {
    this.audio.unlock();
    if (this.g.deliver(id)) { this.rewardFrom = null; return; }
    const o = this.g.s.orders.find((x) => x.id === id);
    if (o) { bump(card, this.reduced); this.toast(o.items.map(pieceName).join(" + ")); }
  }
  private tapPiece(i: number, dbl: boolean) {
    const p = this.g.cell(i)?.p; if (!p) return;
    if (isGenerator(p.id)) { if (p.readyAt) { this.audio.empty(); this.rested(i, false); } else this.g.tapGenerator(i); return; }
    if (dbl) {
      if (p.id.startsWith("chest:")) { this.openChest(i); return; }
      if (this.g.collect(i)) return;
    }
    this.audio.pick();
  }
  private openChest(i: number) { const r = this.g.openChest(i); if (r === "busy") this.toast(t("toast.chestBusy")); this.drawCard(); }
  /** Предмет можно бросить прямо на кнопку хранилища. */
  private overStorage(i: number, p: Pt | null, outside: boolean): boolean {
    let on = false;
    if (p && this.storageBtn.offsetWidth) {
      const b = this.storageBtn.getBoundingClientRect(), f = this.frame.getBoundingClientRect(), k = this.L.scale, x = p.x * k + f.left, y = p.y * k + f.top, e = 8 * k;
      // Верхняя четверть кнопки остаётся нижнему ряду поля: палец там, когда предмет над клеткой.
      const top = outside ? b.top - e : b.top + b.height * 0.25;
      on = x >= b.left - e && x <= b.right + e && y >= top && y <= b.bottom + e;
    }
    this.storageBtn.classList.toggle("over", on && this.g.canStore(i));
    return on;
  }
  private storeAt(i: number): boolean {
    const p = this.g.cell(i)?.p, at = this.board.global(i);
    if (p && !this.g.canStore(i)) this.toast(t("toast.noStore"));
    if (!p || !this.g.store(i)) return false;
    this.audio.put();
    void this.fx.flyOne(this.st.items.tex(p.id), at, center(this.storageBtn, this.frame), this.L.board.cell, 18).then(() => bump(this.storageBtn, this.reduced));
    return true;
  }
  private cardLock = 0; private undoLock = 0;
  private press = holding(this.card, () => this.drawCard());
  /** uid предмета, про продажу которого игра переспросила. */
  private askSell = 0;
  /** Когда выйдет время отмены, показанной в карточке: так истёкшую отмену отличаем от снятой действием игрока. */
  private undoEnd = 0;
  private undoTimer = 0;
  /** До этого времени после истёкшей отмены карточка держит ширину и пустое место на месте «Вернуть». */
  private holdUntil = 0;
  private cardAction(name: string, at: number) {
    if (name === "info") {
      // Карточка показывает выбранный предмет, а если выбрать нельзя (он в паутине) — тот, на который нажали.
      const shut = this.g.cell(this.told), p = this.g.cell(this.board.selected < 0 && shut && shut.s !== CellState.Open ? this.told : this.board.selected)?.p;
      if (p) this.chain(p.id);
      return;
    }
    // Кнопки меняются на месте: второе нажатие двойного щелчка попало бы уже в другую, платную. «Вернуть» бесплатна
    // и нужна сразу после промаха, поэтому она пропускает только сам двойной щелчок, пусть и неторопливый.
    if (at < (name === "undo" ? this.undoLock : this.cardLock)) return;
    const now = performance.now(); this.cardLock = now + 700; this.undoLock = now + 600; setTimeout(() => this.drawCard(), 720);
    this.audio.unlock();
    const i = this.board.selected, g = this.g, p = g.cell(i)?.p, uid = p?.uid;
    /** Пока открывался ролик, предмет могли передвинуть: ищем его самого, а не прежнюю клетку. */
    const where = () => g.s.board.findIndex((c) => c.p?.uid === uid);
    // Срок мог выйти в самый миг нажатия: тогда платить уже не за что, и кристаллы тут ни при чём.
    const poor = (price: number) => { if (price > g.s.wallet.gems) this.toast(t("toast.noGems")); };
    if (name !== "sell") this.askSell = 0;
    switch (name) {
      case "sell": g.sell(i); break; // нужное заказу игра не продаст, а переспросит: см. событие ask
      case "sellSure": g.sell(i, true); break;
      case "keep": break;
      // Время вышло в самый момент нажатия: кнопка просто уходит, монеты тут ни при чём.
      case "undo": if (g.undoLeft > 0) g.undo(); break;
      case "store": this.storeAt(i); break;
      case "collect": g.collect(i); break;
      case "open": this.openChest(i); break;
      case "skip": { const price = g.chestSkipPrice(i); if (!g.skipChest(i)) poor(price); break; }
      case "speed": { const price = g.speedupPrice(i); if (g.speedup(i, "gems")) track("gen_recharge_action", { action: "gems", from: "card" }); else poor(price); break; }
      case "bubble": { const price = g.bubblePrice(i); if (g.buyBubble(i, "gems", uid)) track("bubble_buy", { how: "gems", price }); else poor(price); break; }
      case "speedAd": void this.watch("generator", () => { if (g.speedup(where(), "ad")) track("gen_recharge_action", { action: "ad", from: "card" }); else this.toast(t("toast.genFull")); }); break;
      case "bubbleAd": g.held = uid ?? 0; void this.watch("bubble", () => {
        // Площадка открыла ролик поздно или сначала сказала «закрыто»: пузырь уже лопнул, но досмотренный ролик оплачен.
        if (!g.buyBubble(where(), "ad", uid)) g.owed(p!.id);
        track("bubble_buy", { how: "ad", price: 0 });
      }).then(() => { g.held = 0; g.tick(); }); break;
    }
    this.drawCard();
  }
  /** Показать ролик по просьбе игрока. give — награда: приходит один раз, как только площадка засчитала просмотр. */
  private async watch(placement: string, give: () => void): Promise<void> {
    const ad = this.ads.rewarded(placement, () => { give(); this.refresh(); }, this.settled());
    this.refresh(); // кнопка показывает, что ролик открывается
    const r = await ad;
    if (this.moving) this.win.close(); // окно закрыто — игра с другого устройства откроется сразу
    this.refresh();
    if (r === "error") this.toast(t("toast.adError"));
    this.playState();
  }
  open(kind: Parameters<Windows["open"]>[0], data?: LevelUp) {
    this.audio.unlock();
    if (kind === "shop" && !this.g.s.ftue.done) { this.toast(t("shop.locked")); return; }
    if (kind === "energy" && this.ads.available) track("ad_offer", { placement: "energy" });
    this.board.stopHint(); this.board.stopHand();
    this.audio.ui();
    this.holdNews();
    if (kind === "shop" || kind === "calendar") this.followed(kind);
    this.win.open(kind, data);
    // Первый раз в магазине: один раз показываем, что коробка каждый день бесплатная.
    // Коробка стоит в магазине первой, поэтому подсказка о ней ложится внизу окна, а не на неё саму.
    if (kind === "shop" && !this.g.s.daily.boxClaimed && this.g.tipOnce("shop")) this.toast(t("toast.tipShop"), false, undefined, true);
    this.playState();
  }
  /** Отчёт воронки уходит файлом на это устройство и больше никуда. */
  private report() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(funnelReport(), null, 2)], { type: "application/json" }));
    const a = el("a", { href: url, download: `lighthouse-manor-funnel-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.toast(t("toast.exported"));
  }
  /** Цепочка предмета: из чего он получается и что будет дальше. */
  private chain(id: string) {
    this.audio.unlock(); this.board.stopHint(); this.board.stopHand(); this.audio.ui(); this.holdNews();
    this.win.chain(id);
    this.playState();
  }

  // ───────── вступление ─────────

  /**
   * Вступление новой игры: обветшалый маяк, Алиса, одна фраза и одна кнопка. Закрывает его кнопка, касание в любом
   * месте, Enter, пробел и Escape. Сразу за ним — первый шаг обучения.
   */
  private intro: HTMLElement | null = null;
  private showIntro() {
    const born = performance.now();
    const go = el("button", { class: "btn cta wide" }, t("intro.go"));
    const n = (this.intro = el("div", { class: "intro", role: "dialog", "aria-modal": "true", "aria-label": t("game.title"), tabindex: "-1" },
      el("div", { class: "sheet" },
        el("div", { class: "view" }, el("img", { src: ASSET("zones/lighthouse_old.webp"), alt: "", draggable: "false" })),
        el("div", { class: "talk" }, portrait("alice", "resolve", "me"), el("div", { class: "words" }, el("b", {}, t("char.alice")), el("p", {}, t("intro.line")))),
        go)));
    // Касание, начатое до вступления (игрок стучал по заставке), его не закрывает.
    n.addEventListener("click", (e) => { if (tappedAt(e) - born > 300) this.endIntro(); });
    n.addEventListener("keydown", (e) => { if (!e.repeat && (e.key === "Escape" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); this.endIntro(); } });
    this.frame.append(n);
    this.inDialog = true; this.guard(); this.ghosts.fresh();
    // Фокус на самом вступлении, а не на кнопке: Enter и пробел закрывают его, а рамки фокуса вокруг кнопки с порога нет.
    n.focus({ preventScroll: true });
  }
  private endIntro() {
    const n = this.intro; if (!n) return;
    this.intro = null;
    this.audio.unlock(); this.audio.ui();
    this.g.introSeen();
    track("intro_done");
    n.classList.add("out"); n.inert = true; setTimeout(() => n.remove(), 220);
    this.inDialog = false; this.guard(); this.playState(); this.ghosts.fresh();
    // Первый шаг начинается сразу: рука и подсветка не ждут обычной паузы.
    this.lastInput = -1e9; this.refresh(); this.pump();
  }
  /** Из облака пришла игра, в которой уже играли: вступление уходит без следа — его не закрывали, и первый шаг не начинается. */
  private dropIntro() {
    const n = this.intro; if (!n) return;
    this.intro = null; n.remove();
    this.inDialog = false; this.guard(); this.playState();
  }
  /** Новость не лежит поверх окна, разговора и усадьбы: недочитанная вернётся, когда игрок снова смотрит на поле. */
  private holdNews() {
    const n = this.toasts.querySelector(".news"); if (!n) return;
    if (this.news && !n.classList.contains("out")) this.toastQueue.unshift(this.news);
    n.remove();
  }
  /** Ответ на действие игрока появляется сразу; новости (news) ждут своей очереди. still — верна ли новость до сих пор. */
  toast(say: string | (() => string), news = false, still?: () => boolean, low = false) {
    // Новость ждёт показа, а язык за это время могли сменить: переводим её, когда показываем.
    const cur = this.toasts.firstElementChild, get = typeof say === "string" ? () => say : say, text = get();
    if (cur && cur.textContent === text && !cur.classList.contains("out")) return;
    // Впереди окно или сцена — новость сразу ждёт, а не мелькает перед ними.
    if (news && (cur || this.queue.length || this.win.isOpen || this.inDialog || this.screen === "manor")) { if (!this.toastQueue.some((x) => x.text() === text)) this.toastQueue = [...this.toastQueue, { text: get, still }].slice(-3); return; }
    cur?.remove();
    this.news = news ? { text: get, still } : null;
    const n = el("div", { class: news ? "toast news" : "toast" }, text);
    this.toasts.classList.toggle("low", low);
    this.toasts.append(n);
    // Длинную фразу надо успеть прочесть. Пока поверх игры реклама, время сообщения стоит.
    void dwell(1600 + Math.max(0, text.length - 24) * 45).done.then(() => { n.classList.add("out"); setTimeout(() => n.remove(), 200); });
  }

  // ───────── усадьба ─────────

  /** Место следующего ремонта. */
  private nextZone() { return (this.g.nextTask() ?? TASKS.at(-1)!).zone; }
  /** Место, с которого открывается усадьба: где не закончен разговор, а если его нет — где следующий ремонт. */
  private zoneNow() {
    const talk = this.pendingScene(); if (!talk) return this.nextZone();
    return (TASKS.find((x) => x.id === talk) ?? TASKS.filter((x) => chapterEnd[String(x.chapter)] === talk).at(-1)!).zone;
  }
  /** Переход в усадьбу, пока грузится картинка места: новость перед уходом не мелькает, а разговор ждёт, когда усадьба откроется. */
  private going: Promise<void> | null = null;
  goManor(): Promise<void> { return (this.going ??= this.enterManor().finally(() => { this.going = null; })); }
  private async enterManor() {
    if (this.screen === "manor" || this.manor.playing) return;
    this.board.stopHint(); this.board.stopHand(); this.board.abortDrag();
    this.viewZone = this.zoneNow();
    // Картинка места ещё качается: кнопка показывает, что нажатие принято.
    const slow = setTimeout(() => this.manorBtn.setAttribute("aria-busy", "true"), 180);
    await this.showZone().finally(() => { clearTimeout(slow); this.manorBtn.removeAttribute("aria-busy"); });
    this.board.abortDrag(); // пока ждали, игрок мог снова взять предмет
    this.drawManor();
    this.swap("manor");
  }
  private again = 0;
  /** Место, картинка которого ещё едет: плитка показывает, что нажатие принято. */
  private waits = "";
  /**
   * Показать место viewZone. Название и подсветка плитки меняются вместе с картинкой, а не раньше неё. Сеть пропала —
   * на экране остаётся прежнее место, а новое встанет само, когда сеть вернётся. false — место не показано.
   */
  private async showZone(quiet = false): Promise<boolean> {
    clearTimeout(this.again); this.waits = ""; this.markZones();
    const zone = this.viewZone, slow = setTimeout(() => { if (zone === this.viewZone) { this.waits = zone; this.markZones(); } }, 180);
    const ok = await this.manor.show(zone, this.g.s.manor.done);
    clearTimeout(slow);
    if (zone !== this.viewZone) return false; // пока она ехала, открыли другое место
    this.waits = "";
    if (!ok) {
      if (!quiet) this.toast(t("toast.noNet"));
      this.again = window.setTimeout(() => { if (this.screen === "manor" && !this.manor.playing) void this.showZone(true); }, AGAIN_MS);
    }
    if (this.screen === "manor") this.drawManor();
    return ok;
  }
  /** Картинки мест на кнопках. Узел один на всю игру: что загрузилось, не просится снова, даже когда кнопки рисуют заново. */
  private shots = new Map<string, HTMLImageElement>();
  /**
   * Картинки мест на плитках усадьбы и на кнопке усадьбы у поля — там, где их видно. Место теплеет с каждым ремонтом:
   * новая картинка проступает поверх старой. Нетронутому и готовому хватает одной.
   */
  private paint() {
    const done = this.g.s.manor.done, next = this.g.nextTask()?.zone ?? "", put = (b: HTMLElement, zone: string, url: (name: string) => string) => {
      const zt = TASKS.filter((x) => x.zone === zone), k = zt.filter((x) => done.includes(x.id)).length;
      const pics = (k === zt.length ? ["new"] : k ? ["old", "new"] : ["old"]).map((v) => {
        const src = url(`${zone}_${v}`), key = `${b.classList[0]} ${src}`, n = this.shots.get(key) ?? place(src);
        this.shots.set(key, n);
        // Место, которое чинят сейчас, на плитке такое же сломанное, как на картине: его картинка уже собрана для неё.
        // Закрытые места дальше по главе ради плитки не собираем: это по трети секунды работы на каждое.
        if (v === "old" && zone === next) this.wreckedPic(zone, n, false);
        return n;
      });
      b.style.setProperty("--warm", String(k / (zt.length || 1)));
      const now = [...b.querySelectorAll(".place")];
      if (now.length !== pics.length || now.some((n, i) => n !== pics[i])) { now.forEach((n) => n.remove()); b.prepend(...pics); }
    };
    // Сбоку от поля (телефон на боку, планшет, компьютер) кнопка усадьбы — плитка с картинкой места следующего ремонта.
    if (this.L.mode === "wide") put(this.manorBtn, this.nextZone(), (n) => this.manor.url(n));
    if (this.frame.classList.contains("pics")) for (const b of this.strip.root.querySelectorAll<HTMLElement>(".zone")) put(b, b.dataset.zone!, (n) => ASSET(`zones/${n}.webp`));
  }
  /** Сеть вернулась: чего не хватает на экране, просим сразу. Сам браузер вторую попытку для картинки не делает. */
  private online() {
    for (const n of this.frame.querySelectorAll("img")) reask(n);
    if (this.screen === "manor" && !this.manor.playing && this.manor.shown !== this.viewZone) void this.showZone(true);
  }
  /** Место готово, разговор окончен: открываем то, где следующий ремонт. Игрок ушёл сам — не мешаем. */
  private async moveOn(from: string) {
    const to = this.nextZone();
    if (to !== from && this.viewZone === from && this.screen === "manor" && this.g.nextTask()) { this.viewZone = to; await this.showZone(); }
  }
  /** Игру закрыли посреди разговора: он продолжается там же, где шёл. */
  private async resumeTalk() {
    const zone = this.zoneNow();
    await this.goManor();
    // Игрок сам успел открыть усадьбу и другое место в ней.
    if (this.viewZone !== zone) { this.viewZone = zone; await this.showZone(); }
    if (this.screen === "manor") { await this.playScenes(); await this.moveOn(zone); }
  }
  goBoard() {
    if (this.screen === "board" || this.manor.playing || this.inDialog) return;
    this.board.stopHand(); this.swap("board"); this.refresh();
  }
  /** Переход 320 мс: слои сменяются без чёрного экрана. */
  private boardAt = -1e9;
  private swap(to: "board" | "manor") {
    this.screen = to; this.showScreen(); this.playState(); this.ghosts.fresh();
    if (to === "board") this.boardAt = performance.now();
    if (to === "manor") this.holdNews();
    const layer = to === "manor" ? this.manor.root : this.st.board;
    if (this.reduced) return;
    const dx = to === "manor" ? -26 : 26;
    // Место слоя берём на каждом кадре: окно могло измениться посреди перехода.
    tween(320, (k) => { layer.alpha = k; layer.x = (to === "manor" ? this.L.scene.x : 0) + dx * (1 - k); }, ease.out);
  }
  private drawManor() {
    const g = this.g, next = g.nextTask(), on = this.onZone, chapter = B.chapters.find((c) => c.zones.some((z) => z.id === on)) ?? B.chapters[0]!;
    this.head.replaceChildren(
      el("button", { class: "round", "aria-label": t("nav.board"), onclick: () => { this.audio.ui(); this.goBoard(); } }, icon("back")),
      el("div", { class: "grow" }, el("small", {}, `${t("manor.chapter", { n: chapter.id })}. ${t(`chapter.${chapter.id}.title`)}`), el("h1", {}, t(`zone.${on}`))),
      el("span", { class: "purse" }, icon(next ? "star" : "lights"), el("b", {}, String(next ? g.s.wallet.stars : g.s.wallet.lights))));
    // Плитки мест перерисовываются, только когда изменились: переключение места не мигает картинками и не теряет фокус.
    const key = [chapter.id, getLang(), g.s.manor.done.length].join();
    if (this.strip.key !== key) this.strip = { key, root: el("div", { class: "zones" }, ...chapter.zones.map((z) => {
      const zt = TASKS.filter((x) => x.zone === z.id), n = zt.filter((x) => g.s.manor.done.includes(x.id)).length, full = n === zt.length, open = n > 0 || z.id === next?.zone;
      return el("button", { class: "zone", "data-zone": z.id, disabled: !open,
        onclick: () => { if (this.manor.playing) return; this.audio.ui(); this.viewZone = z.id; void this.showZone(); } },
        el("span", {}, t(`zone.${z.id}`)), open ? el("small", {}, full ? icon("check") : `${n}/${zt.length}`) : item("lock"));
    })) };
    this.markZones(); this.paint();
    let main: HTMLElement;
    if (!next) { main = this.guestCard(); this.manor.mark(null); }
    else {
      const ok = g.canRepair(), miss = next.stars - g.s.wallet.stars, obj = next.id.slice(next.zone.length + 1);
      // То, что чинят следующим, видно дважды: кольцом света на картине места и вырезкой из неё в карточке, рядом с ценой.
      this.manor.mark(next.zone, obj);
      main = el("div", { class: "task" }, this.fixThumb(next.zone, obj),
        el("div", { class: "grow job" }, el("small", {}, `${t("manor.next")}: ${t(`zone.${next.zone}`)}`), el("b", {}, t(`task.${next.id}`)),
          // Цена из звёзд и монет в узкой карточке занимает всю строку: слово «Цена» уступает им место (.two в style.css).
          el("span", { class: next.coins ? "rws two" : "rws" }, el("small", { class: "lbl" }, t("manor.price")), el("span", { class: miss > 0 ? "rw miss" : "rw" }, icon("star"), `${g.s.wallet.stars}/${next.stars}`), next.coins ? el("span", { class: g.s.wallet.coins < next.coins ? "rw miss" : "rw" }, icon("coin"), String(next.coins)) : null)),
        ok ? el("button", { class: "btn cta repair", onclick: () => void this.repair(next.id) }, t("manor.repair")) : el("button", { class: "btn cta", onclick: () => { this.audio.ui(); this.goBoard(); } }, t("manor.earn")));
    }
    if (this.panel.lastElementChild === this.strip.root) this.panel.firstElementChild!.replaceWith(main); else this.panel.replaceChildren(main, this.strip.root);
  }
  /**
   * Что чинят: вырезка из картинки места «до» по куску этого ремонта. Куска нет — молоток, как раньше. Картинка одна на место
   * и переходит из карточки в карточку: перерисовка её заново не просит, а без сети она добивается своего сама, как плитки мест.
   */
  private fixThumb(zone: string, obj: string) {
    const q = this.regions[zone]?.[obj];
    if (!q) return icon("hammer", "mid");
    const s = Math.min(1, Math.max(q.rx, q.ry) * 2.1), at = (c: number) => (s >= 1 ? 50 : (Math.min(1 - s, Math.max(0, c - s / 2)) / (1 - s)) * 100).toFixed(1);
    const src = this.manor.url(`${zone}_old`), key = `fix ${src}`, had = this.shots.get(key), pic = had ?? crop(src);
    this.shots.set(key, pic);
    // У места со слоями поломок файл «до» — ещё целая картинка: вырезка ждёт собранную, со сломанным предметом.
    // Посреди сцены ремонта место не собираем, чтобы не отнимать у неё кадры: окошко пусто до перерисовки после сцены.
    if (this.manor.wrecked(zone) && !pic.dataset.wreck) { if (this.manor.playing) pic.style.opacity = "0"; else this.wreckedPic(zone, pic, true); }
    // Увеличение вокруг точки, которая при нём остаётся на месте: так кусок встаёт в окошко, а край картинки за него не заходит.
    pic.style.transformOrigin = `${at(q.x)}% ${at(q.y)}%`; pic.style.transform = `scale(${(1 / s).toFixed(3)})`;
    return el("span", { class: "fix", "aria-hidden": "true" }, el("span", { class: "hole" }, pic), icon("hammer"));
  }
  /**
   * Картинке «до» места со слоями поломок (главы 2–3) отдаём собранную в игре, со всеми поломками: файл «до» у такого места —
   * ещё целая комната. hide — пока собранной нет, узел пуст (вырезка в карточке); иначе до неё видна прежняя (плитка места).
   * Картинки места не приехали — спрашиваем снова, всё реже. Собрать не вышло — остаётся файл: место и само идёт по-старому.
   */
  private wreckedPic(zone: string, pic: HTMLImageElement, hide: boolean) {
    if (!this.manor.wrecked(zone) || pic.dataset.wreck) return;
    pic.dataset.wreck = "wait";
    if (hide) pic.style.opacity = "0";
    const ask = (wait: number) => void this.manor.before(zone).then((url) => {
      if (url === null) { window.setTimeout(() => ask(Math.min(wait * 2, 60_000)), wait); return; }
      pic.dataset.wreck = "done";
      if (!url) { pic.style.opacity = ""; return; }
      // Узел открывается, когда новая картинка уже в нём: иначе на кадр мелькнула бы целая.
      pic.addEventListener("load", () => { pic.style.opacity = ""; }, { once: true });
      pic.src = url;
    });
    ask(3000);
  }
  private strip = { key: "", root: el("div") };
  /** Место на картинке. Пока не показано ни одного — то, которое откроется. */
  private get onZone() { return this.manor.shown || this.viewZone; }
  private markZones() {
    for (const b of this.strip.root.querySelectorAll<HTMLElement>(".zone")) {
      const zone = b.dataset.zone, on = zone === this.onZone;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      if (zone === this.waits) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
    }
  }
  /**
   * После последнего ремонта на месте задачи — «Маяк принимает гостей»: уровень гостеприимства, огоньки до следующего
   * и награда за него в конце полосы. Огоньков не хватает — кнопка ведёт к заказам, как и у ремонта.
   */
  private guestCard() {
    const g = this.g, have = g.s.wallet.lights, price = g.guestPrice(), ok = g.canWelcomeGuests();
    return el("div", { class: "task guests" },
      el("div", { class: "grow" }, el("small", {}, t("guests.level", { n: g.s.guests.level })), el("b", {}, t("guests.title"))),
      ok ? el("button", { class: "btn cta welcome", onclick: (e) => this.welcome(tappedAt(e)) }, t("guests.go"))
        : el("button", { class: "btn cta", onclick: (e) => { if (tappedAt(e) < this.panelLock) return; this.audio.ui(); this.goBoard(); } }, t("manor.earn")),
      el("div", { class: "prog" }, el("span", { class: ok ? "rw" : "rw miss" }, icon("lights"), `${have}/${price}`),
        el("span", { class: "bar big" }, el("i", { style: `transform:scaleX(${Math.min(1, have / price)})` })), rewards(g.guestReward(), true)));
  }
  /** Второе нажатие двойного щелчка не берёт следующий уровень и не уводит на поле: кнопка под пальцем уже другая. */
  private panelLock = 0;
  private welcome(at: number) {
    if (this.manor.playing || this.inDialog || at < this.panelLock) return;
    this.audio.unlock();
    const b = this.panel.querySelector(".welcome");
    this.rewardFrom = b ? center(b, this.frame) : null;
    const waiting = this.g.s.pending.length, r = this.g.welcomeGuests();
    this.rewardFrom = null;
    if (!r) return;
    this.panelLock = performance.now() + 600;
    this.audio.level();
    this.drawManor();
    pulse(this.panel.querySelector(".guests small")!, this.reduced, 1.12);
    // Сундук встал на поле, а поля сейчас не видно. Не поместился — игра уже сказала, что он ждёт свободной клетки.
    if (r.chest && this.g.s.pending.length === waiting) this.toast(t("toast.chestWaits"));
  }
  private async repair(id: string) {
    if (this.manor.playing || this.inDialog) return;
    this.audio.unlock();
    const next = this.g.nextTask();
    if (!next || next.id !== id) return;
    if (this.viewZone !== next.zone || this.manor.shown !== next.zone) {
      // Картинка этого места ещё в пути: кнопка показывает, что нажатие принято.
      const b = this.panel.querySelector(".repair"), slow = setTimeout(() => b?.setAttribute("aria-busy", "true"), 180);
      this.viewZone = next.zone;
      const ok = await this.showZone(true);
      clearTimeout(slow); b?.removeAttribute("aria-busy");
      // Пока она ехала, игрок ушёл на поле, открыл другое место или окно: такой ремонт он бы не увидел.
      if (this.screen !== "manor" || this.viewZone !== next.zone || this.win.isOpen || this.inDialog) return;
      // Не приехала — чинить не на чем. Звёзды остаются у игрока.
      if (!ok || this.manor.shown !== next.zone) { this.toast(t("toast.noNetRepair")); return; }
    }
    this.rewardFrom = null; this.board.stopHand();
    // Сначала логика и сохранение, потом кино: закрытая вкладка ремонт не потеряет.
    if (!this.g.repair(id)) return;
    // Пока идёт сцена, заранее грузим то, что понадобится сразу после неё: портреты разговора и картинку следующего места.
    for (const l of scenes[this.pendingScene() ?? ""] ?? []) new Image().src = ASSET(`portraits/${l.who}_${l.mood}.webp`);
    // Здесь только загрузка: собирать разрушенное следующее место посреди сцены — значит отнимать у неё кадры. Сборка — после сцены, ниже.
    void this.manor.preload(this.nextZone());
    if (TASKS.filter((x) => x.chapter === next.chapter).at(-1)!.id === id) void this.loadPic(next.chapter);
    this.frame.classList.add("cinema");
    const scene = this.manor.restore(id, { dust: () => this.audio.dust(), restore: () => this.audio.restore() });
    // Ремонт уже сделан и сохранён: карточка сразу показывает следующую задачу и новый счёт звёзд, а не ждёт конца сцены
    // с прежней задачей. Нажатия до конца сцены она не принимает (.cinema в style.css). После последнего ремонта игры
    // показывать нечего: карточка про гостей раньше финального разговора выдала бы его, поэтому панель на сцену уходит (.last).
    const more = !!this.g.nextTask();
    this.frame.classList.toggle("last", !more);
    if (more) this.drawManor();
    // Класс снимается и тогда, когда сцена сорвалась: притушенной шапка не остаётся.
    await scene.finally(() => this.frame.classList.remove("cinema"));
    // Дальше разговор: панель задачи уходит сразу, чтобы не мелькать секунду перед ним.
    const talk = !!this.pendingScene();
    if (talk) this.tuckPanel(true);
    this.frame.classList.remove("last");
    this.drawManor();
    if (talk || this.ads.canInterstitial()) await this.admire();
    await this.playScenes();
    // Реклама — сразу после сцены, пока игрок в усадьбе и ничего не начал. Картинка следующего места грузится тем временем:
    // на медленной сети это секунды, и ролик, дождавшийся её, открылся бы уже посреди игры на поле.
    void this.manor.preload(this.nextZone(), this.g.s.manor.done);
    await this.adBreak("repair");
    await this.moveOn(next.zone);
  }

  /**
   * Реклама между делами. Пока площадка её открывает, экран не слушает нажатий, но не дольше AD_HOLD_MS: иначе игрок
   * успел бы взять предмет, и ролик накрыл бы его ход. Рекламы сейчас быть не может — ничего не ждём.
   */
  private async adBreak(placement: string) {
    if (!this.ads.canInterstitial()) return;
    this.hold.hidden = false;
    await Promise.race([this.ads.interstitial(placement), new Promise((r) => setTimeout(r, AD_HOLD_MS))]);
    this.hold.hidden = true;
  }
  /** Секунда тишины после ремонта: ни разговор, ни реклама не закрывают то, что только что починили. Касание, Enter, пробел или Escape пропускают. */
  private async admire() {
    const skip = () => this.manor.tap();
    // Клавиша закрывает только паузу. Разговор открывается и берёт фокус раньше, чем браузер доведёт нажатие до конца,
    // и без preventDefault тот же Enter достался бы кнопке реплики: первую реплику игрок бы не увидел.
    // Tab и сочетания клавиш паузу не трогают: у них своя работа.
    const key = (e: KeyboardEvent) => {
      if (!["Enter", " ", "Escape"].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) skip();
    };
    this.hold.hidden = false; this.hold.onclick = skip; addEventListener("keydown", key, true);
    await this.manor.admire(ADMIRE_MS);
    this.hold.hidden = true; this.hold.onclick = null; removeEventListener("keydown", key, true);
  }

  // ───────── сюжет ─────────

  private pendingScene(): string | null {
    const s = this.g.s, seen = s.story.seen;
    for (const task of TASKS) {
      if (!s.manor.done.includes(task.id)) break;
      if (scenes[task.id] && !seen.includes(task.id)) return task.id;
      const last = TASKS.filter((x) => x.chapter === task.chapter).at(-1)!.id === task.id, end = chapterEnd[String(task.chapter)];
      if (last && end && !seen.includes(end)) return end;
    }
    return null;
  }
  private async playScenes() {
    for (let id = this.pendingScene(); id; id = this.pendingScene()) {
      this.inDialog = true; this.playState(); this.holdNews();
      this.tuckPanel(true);
      const ch = /^ch(\d)\.end$/.exec(id)?.[1];
      if (ch) await this.loadPic(Number(ch));
      await this.talk(id);
      if (ch) { await this.chapterCard(Number(ch)); track("chapter_end", { chapter: Number(ch) }); }
      this.g.sceneSeen(id);
      if (id === "porch.door") track("ftue_hook");
      this.inDialog = false;
    }
    if (this.guestsDue()) {
      this.inDialog = true; this.playState(); this.holdNews(); this.tuckPanel(true);
      await this.bigCard("coast", icon("lights", "big"), el("h2", {}, t("guests.title")), el("p", {}, t("guests.intro")));
      this.g.sceneSeen("guests"); this.inDialog = false;
    }
    this.dialog.hidden = true; this.vista(""); this.playState();
    this.tuckPanel(false);
  }
  /** Пора один раз рассказать про гостей: ремонты кончились, а карточку игрок ещё не видел. */
  private guestsDue() { return this.g.guestsOpen() && !this.g.s.story.seen.includes("guests"); }
  /** На время разговора панель задачи уходит и не ловит нажатий: портрет и реплика ничего под собой не обрезают. */
  private tuckPanel(on: boolean) { this.frame.classList.toggle("talking", on); this.guard(); this.ghosts.fresh(on ? 0 : 250); }
  private talk(id: string): Promise<void> {
    const lines = scenes[id]!, night = id === "ch1.end";
    return new Promise((res) => {
      let i = 0;
      const show = () => {
        const l = lines[i]!, right = l.who !== "alice";
        this.dialog.className = `dialog ${night ? "night" : ""} ${right ? "right" : ""}`;
        this.vista(night ? "night" : "");
        this.dialog.replaceChildren(
          portrait(l.who, l.mood, "face"),
          el("button", { class: "bubble" }, el("b", {}, t(`char.${l.who}`)), el("p", {}, t(`story.${id}.${i}`)), el("i", { class: "more", "aria-hidden": "true" })));
        this.dialog.hidden = false;
        (this.dialog.querySelector("button") as HTMLElement).focus({ preventScroll: true });
      };
      this.dialog.onclick = () => { this.audio.unlock(); this.audio.ui(); if (++i < lines.length) show(); else { this.dialog.onclick = null; res(); } };
      show();
    });
  }
  private chapterCard(n: number) {
    return this.bigCard(chapterPic(n), el("small", {}, t("manor.chapter", { n })), el("h2", {}, t(`chapter.${n}.title`)), el("p", {}, t(`chapter.${n}.cliff`)),
      ...(this.g.nextTask() ? [] : [el("small", {}, t("manor.tbc"))]));
  }
  /**
   * Карточка на весь экран: конец главы и начало «Маяк принимает гостей». Закрывает её только кнопка.
   * Кнопка появляется позже карточки и до этого не слушает: карточка встаёт под тем же пальцем, которым
   * листали разговор, и второе касание закрыло бы её непрочитанной, а вступление гостей бывает один раз.
   */
  private bigCard(bg: "night" | "coast", ...body: Node[]): Promise<void> {
    return new Promise((res) => {
      this.dialog.className = `dialog tbc ${bg}`; this.vista(bg);
      this.dialog.replaceChildren(el("div", { class: "end" }, ...body, el("button", { class: "btn cta wide late", style: `--late:${CARD_MS}ms` }, t("manor.continue"))));
      this.dialog.hidden = false;
      const from = performance.now() + CARD_MS;
      this.audio.restore();
      (this.dialog.querySelector("button") as HTMLElement).focus({ preventScroll: true });
      this.dialog.onclick = (e) => { if (tappedAt(e) < from || !(e.target as Element).closest("button")) return; this.dialog.onclick = null; this.audio.ui(); res(); };
    });
  }

  // ───────── площадка: покупки, пауза, сохранения ─────────

  /**
   * Пока облако ни разу не прочитано, не продаём: покупка попала бы в игру, которую облако заменит. Когда его
   * перечитывают после паузы, витрина остаётся на месте: оплаченное в эту секунду подождёт в held.
   */
  private canBuy(id: string) {
    return this.pf.supportsPurchases() && this.met && (this.pf.id === "standalone" || this.catalog.some((p) => p.id === id));
  }
  private settling = false; private checked = false;
  /** Оплачено, но выдавать пока нельзя: облако не сверено. */
  private held: Purchase[] = [];
  /** Каталог и невыданные покупки. Площадка могла опоздать или сбоить, поэтому зовём не один раз. */
  private async purchasesInit(again = false) {
    if (this.settling || this.wiped || !this.cloudOk || !this.pf.supportsPurchases()) return;
    if (!again && this.checked && this.catalog.length && !this.held.length) return;
    this.settling = true;
    try {
      if (!this.catalog.length) { this.catalog = await this.pf.getCatalog().catch(() => []); if (this.catalog.length) this.win.refresh(); }
      const list = await this.pf.getPendingPurchases().catch(() => null);
      this.checked = !!list;
      for (const p of [...this.held.splice(0), ...(list ?? [])]) this.settle(p);
    } finally { this.settling = false; }
  }
  /** Выдать и подтвердить. Постоянную покупку не подтверждаем: площадка хранит её для переноса. */
  private settle(p: { productId: string; token: string }) {
    // Товара нет в этой версии: не выдаём и не подтверждаем, чтобы его выдала версия, которая его знает.
    if (!B.shop.products[p.productId]) { track("iap_fail", { productId: p.productId, reason: "unknown" }); return; }
    // Спящая вкладка не выдаёт и не подтверждает: это сделает живая.
    if (this.wiped || !this.ownsTab()) return;
    if (!this.cloudOk) { this.held.push(p); return; }
    const fresh = this.g.applyPurchase(p);
    if (fresh) { this.toast(t("toast.bought")); track("iap_success", { productId: p.productId }); }
    if (p.productId === "noads") { if (fresh) this.persist(true); return; }
    // Подтверждаем, только когда облако приняло запись. Иначе площадка вернёт покупку при следующем
    // запуске, а номер покупки не даст выдать её дважды. Игрок этого не ждёт: кристаллы уже у него.
    if (this.confirming.has(p.token)) return;
    this.confirming.add(p.token);
    void this.persist(true).then((ok) => (ok ? this.pf.consume(p) : undefined)).catch(() => {}).finally(() => this.confirming.delete(p.token));
  }
  private confirming = new Set<string>();
  private buying = 0; private buys = 0;
  private async buy(id: string) {
    if (this.buying) return;
    const my = (this.buying = ++this.buys); track("iap_start", { productId: id });
    this.pf.gameplayStop();
    try {
      const r = await this.pf.purchase(id);
      if (r.ok) this.settle(r.purchase);
      else { track("iap_fail", { productId: id, reason: r.reason }); if (r.reason === "error") this.toast(t("toast.buyError")); this.lookBuys(); }
    } catch { this.toast(t("toast.buyError")); this.lookBuys(); }
    finally { if (this.buying === my) this.paid(); }
  }
  private paid() { this.buying = 0; this.playState(); this.win.refresh(); }
  /** Деньги могли списаться, а ответ — потеряться по дороге: спрашиваем площадку, нет ли невыданного. */
  private lookBuys() { for (const s of [1, 5, 20]) setTimeout(() => void this.purchasesInit(true), s * 1000); }
  /** Геймплей для площадки — только активное поле без окон и диалогов. */
  private playState() {
    if (this.screen === "board" && !this.win?.isOpen && !this.inDialog && !document.hidden && !this.ads?.busy && !this.buying && !this.wiped && !this.hush.has("platform")) this.pf.gameplayStart(); else this.pf.gameplayStop();
  }
  private ghosts: Pick<ReturnType<typeof dropGhosts>, "at" | "fresh"> = { at: 0, fresh() {} };
  private bindSystem() {
    this.hit.addEventListener("pointerdown", () => { this.cardLock = 0; this.undoLock = 0; this.holdUntil = 0; });
    // Пока реклама или окно оплаты поверх игры, клавиши, которыми их закрывают, не нажимают кнопки под ними.
    // Удержанный Enter на кнопке или реплике — одно нажатие: повторы скупили бы всю витрину и пролистали разговор.
    const under = (e: Event) => {
      const k = e instanceof KeyboardEvent ? e : null, held = !!k?.repeat && (k.key === "Enter" || k.key === " ") && !!(e.target as Element).closest?.("button,.dialog");
      if (!k || !(held || this.hush.has("platform")) || (e.target !== document.body && !this.frame.contains(e.target as Node))) return false;
      e.preventDefault(); e.stopImmediatePropagation(); return true;
    };
    const input = (e: Event) => {
      // Палец дошёл до самой игры — значит, рекламы над ней уже нет, даже если площадка забыла это сказать.
      const key = e.type === "keydown";
      if (this.hush.has("platform") && (key || this.frame.contains(e.target as Node))) this.pf.touched(key);
      if (under(e)) return;
      if (this.cloudOk && !this.slept()) this.away(); this.lastInput = performance.now(); this.quiet("blur", false); this.audio.unlock(); this.board.stopHint(); this.orders.root.classList.remove("nudge");
    };
    addEventListener("pointerdown", input, true); addEventListener("keydown", input, true); addEventListener("keyup", (e) => under(e), true);
    addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.hush.has("platform") || this.buying) return;
      const k = e.key;
      if (k === "m" || k === "M" || k === "ь" || k === "Ь") {
        const s = this.g.s.settings, on = s.music || s.sfx;
        s.music = s.sfx = !on; this.applySettings(); this.win.refresh();
      }
      if ((k === "p" || k === "P" || k === "з" || k === "З") && !this.win.isOpen && !this.inDialog && !this.intro && !this.wiped) {
        e.preventDefault(); this.open("menu");
      }
    });
    this.ghosts = dropGhosts();
    addEventListener("pointermove", (e) => { if (e.buttons) this.lastInput = performance.now(); }, true);
    const pause = (why: string) => { this.quiet(why, true); this.board.abortDrag(); };
    // Реклама или окно оплаты поверх игры: звук молчит, анимации, сцены и сообщения стоят и продолжатся с того же места.
    this.pf.onPause(() => { pause("platform"); this.st.frozen = true; this.playState(); });
    this.pf.onResume(() => {
      this.quiet("platform", false); this.st.frozen = false; this.playState();
      // Игрок уже в игре, а площадка так и не сказала, чем кончилась оплата: подсказки и новые покупки её больше не ждут.
      setTimeout(() => { if (this.buying) { this.paid(); this.lookBuys(); } });
    });
    addEventListener("online", () => this.online());
    if (document.hidden) this.quiet("hidden", true);
    addEventListener("storage", (e) => { if (e.key === OWNER && e.newValue && e.newValue !== this.tab) this.retire(); });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        pause("hidden"); this.persist("leaving");
        // Фоновая вкладка в облако не пишет: там уже может быть игра с другого устройства.
        this.hiddenAt = Date.now(); this.cloudWas = this.cloudOk; this.doubt();
        track("session_end", { sec: Math.round((Date.now() - this.sessionAt) / 1000) });
      } else {
        if (this.cloudWas && since(this.hiddenAt) < AWAY_MS) { this.cloudOk = true; void this.persist(); void this.purchasesInit(true); } else this.recheck();
        this.beat = Date.now();
        this.g.tick(); this.quiet("hidden", false); this.refresh();
      }
      this.playState();
    });
    addEventListener("blur", () => pause("blur")); addEventListener("focus", () => this.quiet("blur", false));
    addEventListener("pagehide", () => this.persist("closing"));
    addEventListener("resize", this.resize); addEventListener("orientationchange", () => setTimeout(this.resize, 120));
    for (const ev of ["contextmenu", "selectstart", "dragstart", "gesturestart"]) document.addEventListener(ev, (e) => e.preventDefault());
    addEventListener("wheel", (e) => { if (!(e.target as Element).closest?.(".scroll")) e.preventDefault(); }, { passive: false });
    this.playState();
  }
  private readLocal(): unknown { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } }
  /** Причины тишины: звук вернётся, когда уйдут все (ролик, свёрнутая вкладка, чужое окно). */
  private hush = new Set<string>();
  private quiet(why: string, on: boolean) {
    const was = this.hush.size > 0;
    if (on) this.hush.add(why); else this.hush.delete(why);
    if (this.hush.size > 0 !== was) { if (on) this.audio.pause(); else this.audio.resume(); }
  }

  // Сохранение ведёт одна вкладка — последняя открытая. Старая засыпает и ничего не пишет.
  private tab = Math.random().toString(36).slice(2) + Date.now().toString(36);
  private claimTab() { try { localStorage.setItem(OWNER, this.tab); } catch { /* приватный режим */ } }
  private ownsTab(): boolean {
    try { const o = localStorage.getItem(OWNER); if (!o) this.claimTab(); return !o || o === this.tab; } catch { return true; }
  }
  private retire() {
    if (this.wiped) return;
    this.wiped = true; clearTimeout(this.cloudTimer);
    this.quiet("tab", true); this.board.abortDrag(); this.pf.gameplayStop();
    this.frame.append(el("div", { class: "dialog tbc asleep", role: "alertdialog", "aria-label": t("tab.title") }, el("div", { class: "end" }, el("h2", {}, t("tab.title")), el("p", {}, t("tab.text")),
      el("button", { class: "btn cta wide", onclick: () => location.reload() }, t("tab.here")))));
  }

  // Облако: cloudOk — прочитано и сверено, можно писать.
  private cloudOk = false; private cloudWas = false; private hiddenAt = 0; private syncing = false;
  /** Сколько ходов уже в облаке. Столько же, сколько в игре, — писать нечего. */
  private sent = -1;
  /** Когда в последний раз знали, что лежит в облаке: прочитали его или записали. */
  private readAt = 0;
  /** met — облако хоть раз сверено. moving — в нём ушли дальше, и эта игра сейчас сменится. */
  private met = false; private moving = false;
  /** Повтор неудачного чтения: он один, сколько бы раз игру ни сворачивали. */
  private retry = 0; private fails = 0;
  /** Прошлый ответ облака был пустым. */
  private blanks = 0; private had = false;
  /** Облако снова не сверено: пока его не перечитали, писать туда нельзя. */
  private doubt() { this.cloudOk = false; }
  private loadCloud(): Promise<CloudLoad> { return this.pf.loadSave().catch(() => ({ ok: false as const })); }
  /** Сверить облако с игрой на экране. В облаке ушли дальше — продолжаем оттуда. */
  private async syncCloud(): Promise<void> {
    if (this.syncing || this.wiped) return;
    clearTimeout(this.retry); this.retry = 0;
    this.syncing = true; this.doubt();
    const asked = Date.now(), r = await this.loadCloud(), away = document.hidden;
    this.blanks = empty(r) ? this.blanks + 1 : 0; this.had ||= r.ok && !!r.save;
    const sure = !this.blanks || this.blanks >= (this.had ? 4 : 2);
    this.syncing = false;
    if (this.wiped) return;
    // Не ответило, или ответ пролежал, пока устройство спало. Пустому ответу с первого раза тоже не верим: так выглядит и
    // сбой, а игра легла бы поверх настоящей. Если в облаке при нас уже лежала игра или на устройстве уже играли, пустой
    // ответ почти наверняка сбой: верим только четвёртому подряд. Спрашиваем снова: через секунду, потом всё реже. Свёрнутая игра спрашивает
    // недолго и только ради ходов, которых в облаке ещё нет.
    if (!r.ok || !sure || since(asked) > AWAY_MS) {
      if (!away || (this.g.s.turns !== this.sent && this.fails < 4)) this.retry = window.setTimeout(() => void this.syncCloud(), Math.min(1000 * 2 ** this.fails++, 10_000));
      return;
    }
    this.fails = this.blanks = 0;
    const cloud = sanitizeSave(r.save, this.now()), bought = this.g.s.purchases.log.length, lead = cloud ? ahead(this.g.s, cloud) : this.g.s.turns;
    if (cloud && pickSave(this.g.s, cloud) === cloud) {
      this.readAt = 0; // теперь не глядя не пишем
      if (away) return; // вернутся — перечитаем
      this.moving = true;
      this.dropIntro(); // вернувшемуся игроку вступление новой игры не нужно: переезд его не ждёт
      this.queue.push(() => {
        if (this.wiped) return;
        // Язык и звук, которые игрок сменил здесь, пока облако отвечало, — его свежий выбор: он переезжает в ту игру.
        for (const [k, v] of Object.entries(this.g.s.settings)) if (v !== this.liked[k as keyof SaveData["settings"]]) Object.assign(cloud.settings, { [k]: v });
        if (this.ownsTab()) {
          // Хранилище браузера закрыто: передаём копию через историю вкладки, иначе после перезагрузки
          // медленное облако снова не успеет, и так по кругу. Не вышло и это — остаёмся в текущей игре.
          let save: SaveData | undefined;
          try { localStorage.setItem(KEY, JSON.stringify(cloud)); } catch { save = cloud; }
          try { history.replaceState({ moved: true, save }, ""); } catch { if (save) { this.moving = false; return; } }
        }
        this.wiped = true; location.reload();
      });
      return;
    }
    this.cloudOk = this.met = true; this.readAt = Date.now();
    // В облаке та же игра — писать нечего: пока ответ ехал, туда мог лечь ход с другого устройства.
    if (lead > 0 || this.g.s.purchases.log.length !== bought) void this.persist(away ? "leaving" : true); else this.sent = this.g.s.turns;
    // Свернули, пока облако отвечало: ход записан, а дальше скрытая игра снова не пишет.
    if (away) { this.cloudWas = true; this.doubt(); return; }
    if (this.g.s.purchases.log.length !== bought) this.refresh(); // из облака перешли покупки
    void this.purchasesInit(true);
  }
  /** Устройство спало без события «вкладка скрыта»: прежде чем писать в облако, перечитать его. */
  private beat = Date.now();
  private slept(): boolean {
    const gap = since(this.beat); this.beat = Date.now();
    if (gap < AWAY_MS || document.hidden) return false;
    this.recheck();
    return true;
  }
  /** Игрок вернулся после паузы: сначала перечитать облако, потом писать. */
  private away(): boolean {
    if (Math.min(performance.now() - this.lastInput, since(this.readAt)) < AWAY_MS) return false;
    this.recheck();
    return true;
  }
  /** Забыть неотправленное и перечитать облако. */
  private recheck() { this.pf.dropSave(); this.fails = 0; void this.syncCloud(); }
  /** Облако как раз перечитывают: дождаться ответа или отказа. false — эта игра сейчас сменится, и награда за ролик пропала бы. */
  private async settled(): Promise<boolean> {
    for (let i = 0; i < 100 && this.syncing; i++) await wait(100);
    return !this.moving;
  }

  private wiped = false;
  /** Записать на этом устройстве. Облако не трогаем: само случившееся туда уйдёт вместе с ходом игрока. */
  private keep(): boolean {
    if (this.wiped) return false;
    if (!this.ownsTab()) { this.retire(); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(this.g.s)); } catch { /* приватный режим: остаётся облако */ }
    return true;
  }
  /**
   * Записать здесь и в облако. Обещает true, когда последний ход игрока принят облаком. true — сейчас же, а не раз в десять секунд.
   * leaving — игру сворачивают, closing — закрывают: очередь уже может не дойти.
   */
  async persist(cloudNow: boolean | "leaving" | "closing" = false): Promise<boolean> {
    if (!this.keep()) return false;
    clearTimeout(this.cloudTimer);
    // Вернулись после паузы, сделали ход и сразу закрыли, а облако ещё отвечает: другого случая записать ход не будет.
    const blind = cloudNow === "closing" && (this.syncing || this.retry > 0) && since(this.readAt) < BLIND_MS;
    if (!this.cloudOk && !blind) return false;
    // Игрок ничего не сделал с последней записи. В облаке то же самое или уже ход с другого устройства.
    if (cloudNow !== true && this.g.s.turns === this.sent) return true;
    const later = (ms: number) => { clearTimeout(this.cloudTimer); this.cloudTimer = window.setTimeout(() => void this.persist(), ms); };
    const left = CLOUD_EVERY_MS - since(this.cloudAt);
    if (!cloudNow && left > 0) { later(left); return false; }
    if (!blind && (this.slept() || this.away())) return false;
    this.cloudAt = Date.now();
    const turns = this.g.s.turns, copy = structuredClone(this.g.s) as SaveData, ok = await this.pf.saveSave(copy, !!cloudNow, typeof cloudNow === "string").catch(() => false);
    if (ok) { this.sent = Math.max(this.sent, turns); this.readAt = Date.now(); this.had = true; this.liked = { ...copy.settings }; }
    else if (this.g.s.turns === turns && this.cloudOk && !document.hidden) later(CLOUD_EVERY_MS);
    return ok;
  }
  /** Для отладки и тестов: стереть прогресс и не записать его обратно при закрытии. */
  wipe() { this.wiped = true; clearTimeout(this.cloudTimer); localStorage.removeItem(KEY); history.replaceState(null, ""); }
}
export { getLang };

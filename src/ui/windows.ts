import { balance as B, isChainItem, parseItem, type Reward } from "../core/config";
import type { Game } from "../core/game";
import { CellState, LANGS, type Lang, type Product } from "../core/types";
import { fmtTime, getLang, pieceName, t } from "../i18n";
import { el, holding, icon, item, portrait, tappedAt } from "./dom";
import { MOOD } from "./hud";

export interface WinHooks {
  /** give — награда за ролик; приходит один раз и только после полного просмотра. */
  ad(placement: string, give: () => void): Promise<void>;
  adsAvailable(): boolean;
  /** Игрок попросил ролик, площадка его ещё открывает. */
  adWaits(): boolean;
  canBuy(id: string): boolean;
  buy(id: string): void;
  catalog(): Product[];
  settings(): void;
  setLang(l: Lang): void;
  toast(key: string): void;
  /** В окне «Генераторы отдыхают» игрок что-то выбрал: ролик, кристаллы, подарок. */
  rest(action: string): void;
  sound(): void;
  closed(kind: string): void;
  /** Окно встало или ушло: кнопки под ним перестают или снова начинают слушать. */
  /** shown — окно появилось, false — закрылось. */
  cover(shown: boolean): void;
  /** Предмет, выбранный на поле, если его можно убрать в хранилище. */
  storable(): string | null;
  putAway(): void;
  /** Есть ли облако площадки: от этого зависит совет про сохранение. */
  cloud(): boolean;
  /** Выгрузить отчёт воронки файлом. Кнопки нет, если площадка этого не даёт (нет ?analytics=1). */
  report?: () => void;
}
/** Языки называют себя сами, поэтому в переводы не входят. */
const LANG_NAME: Record<Lang, string> = { ru: "Русский", en: "English", pt: "Português (BR)" };
/** Новый уровень: сколько кристаллов и энергии игрок получил на самом деле. */
export type LevelUp = { level: number; gems: number; energy: number };
type Kind = "energy" | "shop" | "storage" | "menu" | "book" | "tasks" | "calendar" | "level" | "guide" | "chain" | "rest";

/** Награда значками: сколько чего и сундук. После финала вместо звезды приходит огонёк, так и показываем. */
export function rewards(r: Reward, guests = false) {
  const out: Node[] = [];
  for (const [k, ic] of [["energy", "energy"], ["coins", "coin"], ["gems", "gem"], ["stars", guests ? "lights" : "star"]] as const) if (r[k]) out.push(el("span", { class: "rw" }, icon(ic), String(r[k])));
  if (r.chest) out.push(el("span", { class: "rw" }, item(`chest:${r.chest}`)));
  return el("span", { class: "rws" }, ...out);
}

/** Все окна: одно за раз, закрываются крестиком, фоном и Esc. */
export class Windows {
  root = el("div", { class: "modal", hidden: true });
  kind: Kind | null = null;
  private body = el("div", { class: "win", role: "dialog", "aria-modal": "true", tabindex: "-1" });
  private render: () => void = () => {};
  private timer = 0;
  private from: Element | null = null;
  constructor(private g: Game, private h: WinHooks) {
    this.root.append(el("div", { class: "scrim", onclick: () => this.close() }), this.body);
    // Второе нажатие двойного щелчка по кнопке поля приходится уже в открывшееся окно.
    this.root.addEventListener("click", (e) => { if (tappedAt(e) - this.openedAt < 300) { e.stopPropagation(); e.preventDefault(); } }, true);
    const touch = (e: TouchEvent) => { this.touch = e.touches.length > 0; };
    for (const k of ["touchstart", "touchend", "touchcancel"] as const) this.root.addEventListener(k, touch, { passive: true });
    this.root.addEventListener("scroll", () => { this.scrolledAt = performance.now(); }, true);
    addEventListener("keydown", (e) => { if (e.key === "Escape" && this.kind) this.close(); });
  }
  private press = holding(this.root, () => {});
  private openedAt = -1e9; private touch = false; private scrolledAt = -1e9; private later = 0;
  get isOpen() { return !!this.kind; }

  open(kind: Kind, data?: LevelUp) {
    const views: Record<Kind, () => (Node | null)[]> = {
      energy: () => this.energy(), shop: () => this.shop(), storage: () => this.storage(), menu: () => this.menu(),
      book: () => this.book(), tasks: () => this.tasks(), calendar: () => this.calendar(), level: () => this.level(data!), guide: () => this.guide(), chain: () => this.chainView(), rest: () => this.rest(),
    };
    const titles: Record<Kind, () => string> = {
      energy: () => t(this.g.s.wallet.energy < 1 ? "energy.title" : "energy.titleOk"), shop: () => t("shop.title"), storage: () => t("storage.title"),
      menu: () => t("menu.title"), book: () => t("book.title"), tasks: () => t(this.racing ? "menu.tasks" : "tasks.title"), calendar: () => t("calendar.title"), level: () => t("level.title", { n: data?.level ?? 0 }), guide: () => t("guide.title"),
      chain: () => t(`chain.${parseItem(this.chainOf).chain}`), rest: () => t("rest.title"),
    };
    if (!this.kind) this.from = document.activeElement;
    this.kind = kind; this.openedAt = performance.now(); this.touch = false; this.lock.till = 0;
    this.render = () => {
      const scroll = this.body.querySelector(".scroll")?.scrollTop ?? 0;
      const act = document.activeElement, focus = act && this.body.contains(act) ? [...this.body.querySelectorAll("button")].indexOf(act as HTMLButtonElement) : -1, video = !!act?.matches(".ad");
      const sc = el("div", { class: "scroll" }, ...views[kind]().filter((x): x is Node => !!x));
      this.body.className = `win w-${kind}`;
      this.body.setAttribute("aria-label", titles[kind]());
      this.body.replaceChildren(el("h2", {}, titles[kind]()), el("button", { class: "x", "aria-label": t("win.close"), onclick: () => this.close() }, icon("close")), sc);
      if (focus >= 0) { // С клавиатуры иначе не дойти до товаров. Купленный товар гаснет и фокус не примет: берём соседний.
        const all = [...this.body.querySelectorAll("button")], next = all.slice(focus).find((b) => !b.disabled) ?? all.filter((b) => !b.disabled).at(-1);
        // Кнопки ролика больше нет: фокус уходит окну, а не платному соседу — лишний пробел после ролика ничего не купит.
        (video && !next?.matches(".ad") ? this.body : next)?.focus({ preventScroll: true });
      }
      if (scroll) { sc.scrollTop = scroll; requestAnimationFrame(() => requestAnimationFrame(() => { this.scrolledAt = -1e9; })); } // это прокрутил не игрок
    };
    this.body.replaceChildren(); // новое окно открывается с начала, а не с прокрутки прежнего
    this.render();
    this.root.hidden = false;
    this.root.classList.remove("out");
    this.h.cover(true);
    this.body.focus({ preventScroll: true });
    clearInterval(this.timer);
    if (kind === "energy" || kind === "shop" || kind === "tasks" || kind === "rest") this.timer = window.setInterval(() => this.refresh(), 1000);
  }
  /** Цепочка предмета: компактное окно с его уровнями. */
  private chainOf = "tools.1";
  chain(id: string) { if (!isChainItem(id)) return; this.chainOf = id; this.open("chain"); }
  /** Перерисовать, но не выбивать кнопку или прокрутку из-под пальца: пока её держат, ждём. */
  refresh() {
    clearTimeout(this.later);
    if (!this.kind) return;
    if (this.touch || performance.now() - this.scrolledAt < 250 || this.press.held) this.later = window.setTimeout(() => this.refresh(), 280);
    else this.render();
  }
  close() {
    const k = this.kind; if (!k) return;
    this.kind = null; clearInterval(this.timer);
    this.root.classList.add("out");
    setTimeout(() => { if (!this.kind) { this.root.hidden = true; this.root.classList.remove("out"); } }, 160);
    this.h.cover(false); // раньше фокуса: кнопка под окном его ещё не приняла бы
    if (this.from instanceof HTMLElement) this.from.focus({ preventScroll: true });
    this.h.sound();
    this.h.closed(k);
  }
  /** Второе нажатие двойного щелчка не должно тратить кристаллы или запускать ролик. Другая кнопка рядом работает сразу. */
  private lock = { till: 0, x: 0, y: 0 };
  /** Двойное касание — одно действие. */
  private once(act: () => void) {
    return (e: Event) => {
      const { clientX: x, clientY: y } = e as MouseEvent, l = this.lock;
      if (tappedAt(e) < l.till && Math.hypot(x - l.x, y - l.y) < 40) return;
      this.lock = { till: performance.now() + 600, x, y };
      this.h.sound(); act(); this.refresh();
    };
  }
  private btn(label: (Node | string)[], act: () => void, cls = "", disabled = false) {
    return el("button", { class: `btn ${cls}`, disabled, onclick: this.once(act) }, ...label);
  }
  private adBtn(placement: string, label: string, act: () => void, disabled = false, cls = "") { // act помнит, что было до ролика
    // Ролик открывается: кнопка бледнеет и не нажимается, но не гаснет — погасшая отдала бы фокус платной соседке.
    const wait = this.h.adWaits(), b = this.btn([icon("video"), wait ? t("ad.wait") : label], () => { if (!this.h.adWaits()) void this.h.ad(placement, act).then(() => this.refresh()); }, `ad ${cls}`, disabled);
    if (wait) b.setAttribute("aria-disabled", "true");
    return b;
  }
  /** Окно энергии перерисовывается раз в секунду, а портрет в нём один и тот же: новый каждый раз не успевал бы дождаться картинки. */
  private faces = new Map<string, HTMLElement>();
  private face(who: keyof typeof MOOD) { return this.faces.get(who) ?? this.faces.set(who, portrait(who, MOOD[who], "", true)).get(who)!; }
  private rewards(r: Reward) { return rewards(r, this.g.guestsOpen()); }

  // ───────── окна ─────────

  private energy() {
    const g = this.g, w = g.s.wallet, full = w.energy >= B.energy.cap, left = g.rewardedEnergyLeft(), price = g.energyGemPrice();
    const near = w.energy < 1 ? g.nearOrder() : null;
    const adWhy = !left ? t("energy.adNone") : g.energyFits(B.energy.rewardedAmount) ? "" : t("energy.noRoom");
    // Запас почти полон: энергия за кристаллы большей частью пропала бы, поэтому кнопка ждёт. Кристаллы — самое дорогое, что есть у игрока.
    const gemWhy = g.energyGemGuard() ? t("energy.almostFull") : w.gems < price ? t("energy.noGems", { n: price - w.gems }) : "";
    // На площадке без роликов кнопки ролика нет вовсе.
    const ad = this.h.adsAvailable() ? el("div", { class: "opt" }, this.adBtn("energy", t("energy.ad", { n: B.energy.rewardedAmount }), () => g.rewardedEnergy(true), !!adWhy, "wide"), el("small", {}, adWhy || t("energy.adLeft", { n: left, max: B.energy.rewardedPerDay }))) : null;
    const wait = el("div", { class: "opt" }, this.btn([t(full ? "energy.ok" : "energy.wait")], () => this.close(), ad && !adWhy ? "wide" : "cta wide"));
    return [el("div", { class: "now" },
      el("div", { class: "hero" }, icon("energy", "big"), el("b", { class: "huge" }, `${w.energy}`), el("p", {}, full ? t("energy.isFull") : t("energy.next", { t: fmtTime(g.energyNextIn()) })), !full && el("p", { class: "dim" }, t("energy.full", { t: fmtTime(g.energyFullIn()) }))),
      near && el("p", { class: "goal" }, this.face(near.who), t("energy.goal", { who: t(`char.${near.who}`), n: near.left }))),
      // Три выбора видны всегда: ролик, подождать, кристаллы. Недоступный серый и с причиной. Главный — ролик, без него — «подождать».
      el("div", { class: "opts" }, ad && !adWhy ? ad : null, wait, ad && adWhy ? ad : null,
      el("div", { class: "opt" }, this.btn([t("energy.buy", { n: B.energy.gemAmount }), icon("gem"), String(price)], () => { if (!g.buyEnergy()) this.h.toast("toast.noGems"); }, "gem wide", !!gemWhy), gemWhy ? el("small", {}, gemWhy) : null)),
      // Наборы за деньги — только после обучения.
      g.s.ftue.done ? this.packs(["energy1", "energy2"]) : null,
    ];
  }
  /**
   * «Генераторы отдыхают»: все ящики пусты, а на поле и в усадьбе делать нечего. Время до первого идёт на глазах, рядом —
   * ускорить за ролик или за кристаллы и подарки, которые ждут. Когда ящик наполнился, окно закрывает сама игра.
   */
  private rest() {
    const g = this.g, r = g.restIn(), p = r && g.cell(r.index)?.p;
    if (!r || !p) return [el("p", { class: "dim center" }, t("rest.pause")), this.btn([t("energy.ok")], () => this.close(), "cta wide")];
    const uid = p.uid, where = () => g.s.board.findIndex((c) => c.p?.uid === uid), price = g.speedupPrice(r.index), m = g.restMoves(), short = price - g.s.wallet.gems;
    const done = (how: string) => { this.h.rest(how); this.close(); };
    // Ролик — главный выбор, пока он есть; за кристаллы — рядом, с ценой. Не хватает кристаллов — кнопка ждёт и говорит сколько.
    const ad = this.h.adsAvailable() && !p.adUsed ? el("div", { class: "opt" }, this.adBtn("generator", t("rest.ad"), () => { if (g.speedup(where(), "ad")) done("ad"); else this.h.toast("toast.genFull"); }, false, "wide")) : null;
    const gems = el("div", { class: "opt" }, this.btn([t("card.speed"), icon("gem"), String(price)], () => { if (g.speedup(where(), "gems")) done("gems"); else this.h.toast("toast.noGems"); }, ad ? "gem wide" : "gem cta wide", short > 0), short > 0 ? el("small", {}, t("energy.noGems", { n: short })) : null);
    const link = (kind: Kind, ic: string) => el("button", { class: "tile", onclick: () => { this.h.sound(); this.h.rest(kind); this.open(kind); } }, icon(ic, "mid"), el("span", {}, t(kind === "shop" ? "nav.shop" : `menu.${kind}`)), el("i", { class: "dot" }));
    const links = [m.calendar ? link("calendar", "calendar") : null, m.book ? link("book", "book") : null, m.box ? link("shop", "shop") : null].filter((x): x is HTMLButtonElement => !!x);
    return [
      el("div", { class: "hero" }, item(p.id, "big"), el("p", {}, t("rest.first", { name: pieceName(p.id) })), el("b", { class: "huge", role: "timer" }, fmtTime(r.ms))),
      el("div", { class: "opts" }, ad, gems),
      links.length ? el("div", { class: "tiles", style: `grid-template-columns:repeat(${links.length},1fr)` }, ...links) : null,
      el("p", { class: "dim center" }, t("rest.pause")),
    ];
  }
  private price(id: string) { return this.h.catalog().find((p) => p.id === id)?.price ?? B.shop.products[id]!.fallback[getLang()] ?? B.shop.products[id]!.fallback.en; }
  private packs(ids: string[]) {
    const sold = ids.filter((id) => this.h.canBuy(id));
    return sold.length ? el("div", { class: "packs" }, ...sold.map((id) => this.pack(id))) : null;
  }
  private pack(id: string) {
    const p = B.shop.products[id]!;
    return el("button", { class: "pack", onclick: () => this.h.buy(id) }, icon(p.gives.energy ? "energy" : "gem", "mid"), el("b", {}, String(p.gives.energy ?? p.gives.gems)), el("span", { class: "price" }, this.price(id)));
  }
  private shop() {
    const g = this.g, d = g.s.daily, left = g.starterLeft(), out: (Node | null)[] = [];
    // Энергии некуда деться: часть подарка пропала бы, а ролик был бы посмотрен зря. Кнопка ждёт и говорит почему.
    const twice = d.boxClaimed && !d.boxDoubled && this.h.adsAvailable(), full = (!d.boxClaimed || twice) && !g.energyFits(B.dailyBox.energy ?? 0);
    out.push(el("div", { class: "box" }, item("giftbox", "mid"), el("div", { class: "grow" }, el("b", {}, t("shop.box")), this.rewards(B.dailyBox)),
      !d.boxClaimed ? this.btn([t("shop.boxFree")], () => g.claimBox(), "cta", full)
        : twice ? this.adBtn("daily_box", t("shop.boxDouble"), () => g.doubleBox(d.day), full)
        : el("small", {}, t("shop.boxTomorrow")),
      full && el("small", { class: "why" }, t("energy.noRoom"))));
    if (left && this.h.canBuy("starter")) out.push(el("div", { class: "box starter" }, item("chest:gold", "mid"), el("div", { class: "grow" }, el("b", {}, t("shop.starter")), this.rewards(B.shop.products.starter!.gives), el("small", {}, t("shop.starterLeft", { t: fmtTime(left) }))), this.btn([this.price("starter")], () => this.h.buy("starter"), "cta")));
    const first = d.shopRefreshes === 0 && this.h.adsAvailable();
    out.push(el("div", { class: "sec" }, el("h3", {}, t("shop.offers")), first
      ? this.adBtn("shop_refresh", t("shop.refresh"), () => g.refreshOffers("ad"))
      : this.btn([t("shop.refresh"), icon("coin"), String(B.shop.refreshCoins)], () => { if (!g.refreshOffers("coins")) this.h.toast("toast.noCoins"); })));
    out.push(el("div", { class: "offers" }, ...d.offers.map((o, k) => el("button", { class: "offer", disabled: o.sold, onclick: this.once(() => { if (!g.buyOffer(k)) this.h.toast(o.cur === "gems" ? "toast.noGems" : "toast.noCoins"); }) },
      item(o.item, "mid"), el("small", {}, pieceName(o.item)), el("span", { class: "price" }, o.sold ? t("shop.sold") : icon(o.cur === "gems" ? "gem" : "coin"), o.sold ? "" : String(o.price))))));
    const packs = this.packs(["gems1", "gems2", "gems3", "gems4", "gems5", "energy1"]);
    if (packs) out.push(el("h3", {}, t("shop.packs")), packs);
    if (this.h.canBuy("noads") && !g.s.purchases.noAds) {
      out.push(el("div", { class: "box" }, icon("video", "mid"), el("div", { class: "grow" }, el("b", {}, t("shop.noads")), el("small", {}, t("shop.noadsHint"))), this.btn([this.price("noads")], () => this.h.buy("noads"))));
    }
    return out;
  }
  /** Двойное касание ячейки достаёт один предмет: остальные сдвигаются под палец. */
  private tookAt = -1e9;
  private storage() {
    const g = this.g, st = g.s.storage, price = g.slotPrice(), cells: Node[] = [], put = st.items.length < st.slots ? this.h.storable() : null;
    for (let i = 0; i < st.slots; i++) { const p = st.items[i]; cells.push(p ? el("button", { class: "slot", "aria-label": pieceName(p.id), onclick: (e) => { if (tappedAt(e) - this.tookAt < 300) return; this.tookAt = tappedAt(e); g.takeOut(i); this.refresh(); } }, item(p.id)) : el("span", { class: "slot free" })); }
    return [
      put ? this.btn([item(put), t("storage.put")], () => this.h.putAway(), "cta wide") : null,
      el("p", { class: "dim" }, t(st.items.length ? "storage.hint" : "storage.empty")), el("div", { class: "slots" }, ...cells),
      // Цена и валюта следующей ячейки видны до покупки: монета или кристалл и число. Кнопка за кристаллы сиреневая.
      price ? this.btn([t("storage.buy"), icon(price.cur === "coins" ? "coin" : "gem"), String(price.n)], () => { if (!g.buySlot()) this.h.toast(price.cur === "coins" ? "toast.noCoins" : "toast.noGems"); }, price.cur === "coins" ? "slot-buy coin" : "slot-buy gem") : el("p", { class: "dim" }, t("storage.max")),
    ];
  }
  private menu() {
    const s = this.g.s.settings, c = this.g.s.collection;
    const sw = (ic: string, key: string, on: boolean, act: () => void) => el("button", { class: "toggle", role: "switch", "aria-checked": String(on), onclick: () => { act(); this.h.settings(); this.h.sound(); this.refresh(); } }, icon(ic), el("span", { class: "grow" }, t(key), el("small", { class: "state" }, t(on ? "menu.on" : "menu.off"))), el("span", { class: on ? "sw on" : "sw" }));
    const link = (kind: Kind, ic: string, dot: boolean) => el("button", { class: "tile", onclick: () => { this.h.sound(); this.open(kind); } }, icon(ic, "mid"), el("span", {}, t(`menu.${kind}`)), dot && el("i", { class: "dot" }));
    const L = getLang();
    return [
      this.btn([item("hand"), t("guide.title")], () => this.open("guide"), "ad wide"),
      el("div", { class: "tiles" }, link("book", "book", c.found.length > c.claimed.length || this.g.albumChains().length > 0 || this.g.albumReady()), link("tasks", "tasks", this.g.racePhase() === "over"), link("calendar", "calendar", this.g.calendarReady())),
      sw("music", "menu.music", s.music, () => { s.music = !s.music; }), sw("sound", "menu.sfx", s.sfx, () => { s.sfx = !s.sfx; }),
      sw("clock", "menu.motion", !!s.reducedMotion, () => { s.reducedMotion = !s.reducedMotion; }),
      el("div", { class: "toggle langs" }, el("span", { class: "grow" }, t("menu.lang")), el("span", { class: "pick" }, ...LANGS.map((l) => el("button", { class: L === l ? "lang on" : "lang", lang: l, "aria-pressed": String(L === l), onclick: () => { this.h.setLang(l); this.refresh(); } }, LANG_NAME[l])))),
      this.h.report ? this.btn([icon("tasks"), t("menu.export")], () => this.h.report!(), "wide report") : null,
      this.btn([t("menu.resume")], () => this.close(), "cta wide"),
    ];
  }
  private book() {
    const g = this.g, c = g.s.collection, total = Object.values(B.chains).reduce((a, x) => a + x.levels, 0);
    const fresh = c.found.filter((id) => !c.claimed.includes(id)), full = g.albumReady();
    // Наград может ждать сразу несколько: коралловая — первая сверху, остальные спокойные.
    let lead = "cta"; const tone = () => { const x = lead; lead = ""; return x; };
    /** Справа от названия цепочки: сколько собрано, кнопка награды за собранную целиком или розетка, когда награда взята. */
    const side = (ch: string) => {
      const p = g.chainProgress(ch);
      return c.chains.includes(ch) ? icon("rosette") : p.found < p.total ? el("small", {}, `${p.found}/${p.total}`)
        : this.btn([icon("rosette"), t("calendar.claim")], () => { g.claimChain(ch); }, tone());
    };
    return [
      el("div", { class: "sec" }, el("p", { class: "dim" }, t("book.count", { a: c.found.length, b: total })), fresh.length ? this.btn([t("book.claimAll", { n: g.collectionGems(fresh) }), icon("gem")], () => fresh.forEach((id) => g.claimCollection(id)), tone()) : null),
      // Что дают за цепочку и за весь альбом — один раз наверху, у цепочек остаётся только счёт.
      el("div", { class: "miles" }, el("div", { class: "mile" }, el("small", {}, t("book.chain")), this.rewards(B.collection.chain)),
        el("div", { class: c.album ? "mile got" : "mile" }, el("small", {}, t("book.album")), this.rewards(B.collection.album), c.album && icon("check", "tick"))),
      full ? this.btn([icon("rosette"), t("book.claimAlbum")], () => { g.claimAlbum(); }, `${tone()} wide`) : null,
      ...Object.entries(B.chains).map(([ch, cfg]) => el("section", { class: "chain" }, el("div", { class: "sec" }, el("h3", {}, t(`chain.${ch}`)), side(ch)), el("div", { class: "slots" }, ...Array.from({ length: cfg.levels }, (_, k) => {
        const id = `${ch}.${k + 1}`, has = c.found.includes(id), isNew = has && !c.claimed.includes(id);
        return el("button", { class: `slot ${has ? "" : "unknown"} ${isNew ? "new" : ""}`, "aria-label": has ? pieceName(id) : t("book.unknown"), title: has ? pieceName(id) : t("book.unknown"), disabled: !isNew, onclick: () => { g.claimCollection(id); this.refresh(); } }, item(id), isNew && icon("gem", "tick"));
      })))),
    ];
  }
  private tasks() {
    const d = this.g.s.daily, done = d.tasks.filter((x) => x.done).length;
    return [
      this.race(), this.racing ? el("h3", {}, t("tasks.title")) : null,
      el("div", { class: "miles" }, ...B.dailyTasks.milestones.map((m, i) => el("div", { class: i < d.milestones ? "mile got" : "mile" }, el("small", {}, t("tasks.milestone", { n: m.at })), this.rewards(m.reward), i < d.milestones && icon("check", "tick")))),
      el("div", { class: "bar big" }, el("i", { style: `transform:scaleX(${done / Math.max(1, d.tasks.length)})` })),
      ...d.tasks.map((x) => el("div", { class: x.done ? "box got" : "box" }, el("div", { class: "grow" }, el("b", {}, t(`tasks.${x.id}`)), el("small", {}, `${x.progress} / ${x.goal}`)), x.done ? icon("check") : this.rewards(B.dailyTasks.reward))),
    ];
  }
  /** Гонка идёт, ждёт итога или уже назначена: в окне заданий ей отведён свой раздел. */
  private get racing() { return this.g.racePhase() !== "none" || this.g.raceNextIn() > 0; }
  /**
   * Гонка заказов: игрок и четыре соседа из игры, очки, сколько осталось, награды за три места. Когда время вышло —
   * место игрока и одна кнопка. Соседи — персонажи, поэтому нигде не сказано и не намекается, что это живые игроки.
   */
  private race() {
    const g = this.g, phase = g.racePhase(), over = phase === "over";
    if (phase === "none") return this.racing ? el("div", { class: "box next" }, icon("flag"), el("span", { class: "grow" }, t("race.next", { t: fmtTime(g.raceNextIn()) }))) : null;
    const place = g.racePlace(), prize = g.raceReward(place);
    return el("section", { class: "race" },
      el("div", { class: "sec" }, el("h3", {}, icon(over && place === 1 ? "cup" : "flag"), t(over ? "race.over" : "race.title")), over ? el("small", {}, t("race.place", { n: place })) : el("small", { class: "left", role: "timer", "aria-label": t("race.left", { t: fmtTime(g.raceLeft()) }) }, icon("clock"), fmtTime(g.raceLeft()))),
      over ? null : el("small", {}, t("race.about")),
      el("ol", {}, ...g.raceTable().map((r) => el("li", { class: r.me ? "me" : "" }, el("b", { class: `pl p${r.place}` }, String(r.place)), el("span", { class: "grow" }, t(r.me ? "race.me" : `race.rival.${r.id}`)),
        el("b", { class: "pts" }, String(r.points)), this.rewards(g.raceReward(r.place) ?? {})))),
      over ? this.btn([t(prize ? "calendar.claim" : "energy.ok"), ...(prize ? [this.rewards(prize)] : [])], () => { g.claimRace(); }, "cta wide") : null);
  }
  private calendar() {
    const taken = this.g.calendarTaken(), ready = this.g.calendarReady(), full = ready && !this.g.energyFits(B.calendar[taken]!.energy ?? 0);
    return [
      el("div", { class: "days" }, ...B.calendar.map((r, i) => el("div", { class: `day ${i < taken ? "got" : i === taken && ready ? "today" : ""}` }, el("small", {}, t("calendar.day", { n: i + 1 })), this.rewards(r), i < taken && icon("check", "tick")))),
      ready ? this.btn([t("calendar.claim")], () => { this.g.claimCalendar(); }, "cta wide", full) : el("p", { class: "dim" }, t(taken >= B.calendar.length && !this.g.guestsOpen() ? "calendar.done" : "calendar.tomorrow")),
      full ? el("p", { class: "dim" }, t("energy.noRoom")) : null,
    ];
  }
  /** Инструкция: настоящие предметы игры и простые слова. */
  private guide() {
    const box = (key: string, pics: (Node | string)[], vars?: Record<string, string | number>) =>
      el("div", { class: "box" }, el("span", { class: "show", "aria-hidden": "true" }, ...pics.map((x) => (typeof x === "string" ? el("span", {}, x) : x))), el("div", { class: "grow" }, el("b", {}, t(`guide.${key}`)), el("p", {}, t(`guide.${key}.text`, vars))));
    return [el("div", { class: "guide" },
      el("p", {}, t("guide.goal")),
      box("merge", [item("tools.1"), item("tools.1"), "=", item("tools.2")]),
      box("gen", [item("gen:toolbox", "one"), icon("energy")], { m: B.energy.regenSec / 60 }),
      box("orders", [item("tools.3"), icon("check"), icon("coin"), icon("star")]),
      box("repair", [icon("manor", "one"), icon("hammer")]),
      el("h3", {}, t("guide.trouble")),
      box("cells", [item("crate"), el("span", { class: "under" }, item("tools.2"), item("web")), item("lock")]),
      box("full", [icon("storage", "one"), icon("coin")], { s: B.undoSec }),
      box("energy", [icon("energy", "one"), item("giftbox")], { n: B.dailyBox.energy ?? 0 }),
      box("rest", [icon("clock", "one")]),
      box("beam", [icon("lights", "one"), item("web")], { n: B.lighthouseBeam.threshold }),
      this.g.s.ftue.done ? null : el("p", { class: "dim" }, t("guide.later")),
      el("h3", {}, t("guide.extra")),
      box("chests", [item("chest:wood"), item("chest:gold"), item("coins.3"), item("gems.2")], { m: B.chests.gold!.openSec / 60 }),
      box("bubble", [item("tools.4"), icon("gem")], { s: B.bubble.lifeSec }),
      box("album", [icon("rosette", "one")]),
      box("race", [icon("flag", "one")]),
      box("guests", [icon("lights", "one")]),
      this.h.cloud() ? null : box("save", [icon("check", "one")]),
      this.btn([t("guide.play")], () => this.close(), "cta wide"))];
  }
  /**
   * Цепочка предмета одной полоской: ящик, из которого она идёт, и все уровни по порядку. Обведены тот, что уже есть у
   * игрока (самый старший на открытом поле), и те, что просят заказы. Ещё не найденные уровни — силуэтами, как в коллекции;
   * нужный заказу виден всегда.
   */
  private chainView() {
    const g = this.g, { chain, level } = parseItem(this.chainOf), cfg = B.chains[chain]!, found = g.s.collection.found;
    const of = (id: string) => (isChainItem(id) ? parseItem(id) : null);
    const asked = new Set(g.s.orders.flatMap((o) => o.items).filter((id) => of(id)?.chain === chain).map((id) => parseItem(id).level));
    const have = Math.max(0, ...g.s.board.filter((c) => c.s === CellState.Open && c.p && !c.p.bubbleUntil && of(c.p.id)?.chain === chain).map((c) => parseItem(c.p!.id).level));
    const gens = Object.entries(B.generators).filter(([, gen]) => gen.drops.some((d) => of(d.item)?.chain === chain)).map(([id]) => id);
    const key = (cls: string, text: string) => el("span", { class: `key ${cls}` }, el("i", { "aria-hidden": "true" }), text);
    return [el("div", { class: "chainrow", role: "list" },
      ...gens.map((id) => el("span", { class: "step gen", role: "listitem", "aria-label": t(`gen.${id}`) }, item(`gen:${id}`))),
      gens.length ? el("i", { class: "arrow", "aria-hidden": "true" }, "›") : null,
      ...Array.from({ length: cfg.levels }, (_, k) => {
        const n = k + 1, id = `${chain}.${n}`, need = asked.has(n), mine = n === have, known = found.includes(id) || need || mine || n === level;
        const say = [known ? pieceName(id) : t("book.unknown"), t("card.level", { n }), mine && t("chain.have"), need && t("chain.need")].filter(Boolean).join(", ");
        return el("span", { class: ["step", !known && "unknown", need && "need", mine && "mine", n === level && "cur"].filter(Boolean).join(" "), role: "listitem", "aria-label": say }, item(id), el("b", { "aria-hidden": "true" }, String(n)));
      })),
      have || asked.size ? el("p", { class: "legend" }, have ? key("mine", t("chain.have")) : null, asked.size ? key("need", t("chain.need")) : null) : null,
      el("p", { class: "dim center" }, [`${pieceName(this.chainOf)} — ${t("card.level", { n: level })}`, gens.length ? t("chain.from", { name: gens.map((id) => t(`gen.${id}`)).join(", ") }) : ""].filter(Boolean).join(" · ")),
      this.btn([t("energy.ok")], () => this.close(), "cta wide")];
  }
  private level(d: LevelUp) {
    return [el("div", { class: "hero" }, icon("star", "big pop"), el("b", { class: "huge" }, String(d.level)), el("p", {}, t("level.full")), el("span", { class: "rws" }, d.energy > 0 && el("span", { class: "rw" }, icon("energy"), `+${d.energy}`), el("span", { class: "rw" }, icon("gem"), `+${d.gems}`))), this.btn([t("level.claim")], () => this.close(), "cta wide")];
  }
}

/**
 * Карточка выбранного предмета в нижней панели. ask — игра переспросила про продажу предмета, который ждёт заказ.
 * gap — время отмены только что вышло: место «Вернуть» ненадолго остаётся пустым, соседние кнопки не переезжают под палец.
 */
export function itemCard(g: Game, i: number, act: { do(name: string, e: Event): void; ads: boolean; wait?: boolean; ask?: boolean; gap?: boolean }): (Node | null)[] {
  const c = g.cell(i), p = c?.p, undo = g.undoLeft > 0, slot = undo || !!act.gap;
  const b = (name: string, label: string, ic?: string, n?: number, cls = "") => {
    // Ролик открывается: кнопка мерцает, как «Усадьба» и «Починить», а слова не меняет — «Открываем…» шире, и в узкой карточке оно съело бы время и название.
    const wait = cls.split(" ").includes("ad") && act.wait;
    return el("button", { class: `mini ${cls}`, disabled: wait, "aria-busy": wait ? "true" : undefined, "aria-label": wait ? t("ad.wait") : undefined, onclick: (e) => act.do(name, e) }, el("span", {}, label), ic ? el("span", { class: "cost" }, icon(ic), n ? String(n) : null) : null);
  };
  // Рядом с «Вернуть» на телефоне стоя подсказке нет места: soft её прячет.
  // В просторной колонке пустая карточка не голая: рука, замок или ящик. На телефоне картинки нет.
  if (!p || c.s === 3 || c.s === 2) return [item(c?.s === 3 ? "lock" : c?.s === 2 ? "crate" : "hand", "pic none"), el("span", { class: slot ? "hint grow soft" : "hint grow" }, t(c?.s === 3 ? "toast.locked" : c?.s === 2 ? "toast.crate" : "card.empty")), undo ? el("span", { class: "btns" }, b("undo", t("card.undo"), "back", undefined, "undo")) : null];
  const now = g.now;
  let name = pieceName(p.id), sub: string | Node = "", advice: (Node | string | null)[] | null = null;
  const btns: (Node | null)[] = [];
  // Рядом стоит «Вернуть» или телефон узкий (.w в style.css) — в подписи остаётся одно время, то же, что на самом предмете.
  const when = (key: string, ms: number) => { const v = fmtTime(ms), [a = "", b = ""] = t(key, { t: "|" }).split("|"); return slot ? v : el("span", {}, el("span", { class: "w" }, a), v + b); };
  const web = c.s === 1;
  if (web) sub = t("toast.webbed");
  else if (p.bubbleUntil) {
    sub = when("card.bubble", p.bubbleUntil - now);
    // Оба способа выкупа сразу в карточке, без отдельного окна.
    btns.push(act.ads ? b("bubbleAd", t("card.ad"), "video", undefined, "ad") : null, b("bubble", t("card.buyout"), "gem", g.bubblePrice(i), "gem"));
  } else if (p.id.startsWith("gen:")) {
    sub = p.readyAt ? when("card.recharge", p.readyAt - now) : t("card.charges", { n: p.charges ?? 0 });
    // Ролик — один раз за цикл: после него остаётся только ускорение за кристаллы, цена падает вместе с остатком времени.
    // Бесплатное ускорение — главная кнопка карточки, пока оно есть.
    if (p.readyAt) btns.push(act.ads && !p.adUsed ? b("speedAd", t("card.free"), "video", undefined, "ad free") : null, b("speed", t("card.speed"), "gem", g.speedupPrice(i), "gem"));
    // Пока ящик отдыхает, карточка говорит, чем заняться: первое доступное дело по порядку важности.
    // Рядом с «Вернуть» строке места нет. В узкой колонке телефона на боку остаётся начало фразы: хвост после «|» прячется,
    // а другой ящик назван картинкой — его имя видно там, где карточка шире (.tail в style.css). В узкой карточке телефона
    // стоя строки нет совсем: там совет приходит сообщением.
    if (p.readyAt && g.s.ftue.done && !slot) {
      const a = g.restAdvice(i), other = a.kind === "gen" ? g.cell(a.index)?.p : null;
      if (a.kind !== "none") {
        const [head = "", tail = ""] = t(`rest.${a.kind}`, { name: "|" }).split("|");
        advice = other ? [head, item(other.id), el("span", { class: "tail" }, pieceName(other.id)), tail] : [head, tail ? el("span", { class: "tail" }, tail) : null];
      }
    }
  } else if (p.id.startsWith("chest:")) {
    const wait = (p.opensAt ?? 0) > now;
    sub = wait ? when("card.recharge", p.opensAt! - now) : "";
    btns.push(wait ? b("skip", t("card.skip"), "gem", g.chestSkipPrice(i), "gem") : b("open", t("card.open"), undefined, undefined, "cta"));
  } else if (isChainItem(p.id)) {
    const [chain, lv] = p.id.split(".") as [string, string], cfg = B.chains[chain]!, max = Number(lv) >= cfg.levels;
    // Предмет ждёт заказ: карточка говорит об этом, а «Продать» сначала переспрашивает.
    const needed = !cfg.collect && !!g.neededBy(i);
    sub = needed ? t("card.needed") : max ? t("card.max") : t("card.level", { n: lv });
    if (cfg.collect) btns.push(b("collect", t("card.collect"), undefined, undefined, "cta"));
    else if (needed && act.ask) { name = t("card.needed"); sub = t("card.sellSure"); btns.push(b("keep", t("card.keep"), undefined, undefined, "keep"), b("sellSure", t("card.sell"), "coin", g.sellPrice(p.id), "sure")); }
    else btns.push(b("store", t("card.store"), "storage", undefined, "roomy"), b("sell", t("card.sell"), "coin", g.sellPrice(p.id)));
  }
  // Выбран другой предмет: его кнопки остаются, возврат продажи — стрелкой рядом.
  if (undo) btns.push(el("button", { class: "mini undo", "aria-label": t("card.undo"), onclick: (e) => act.do("undo", e) }, icon("back")));
  else if (act.gap) btns.push(el("span", { class: "gap" }));
  const tight = p.readyAt || p.bubbleUntil || p.opensAt;
  const cls = tight ? slot ? "grow txt tight short" : "grow txt tight" : web ? "grow txt free" : "grow txt", words = name.split(" ").flatMap((w, k) => [k ? " " : null, el("span", {}, w)]);
  // У предмета цепочки название — кнопка: значок «i» рядом с уровнем открывает всю цепочку. Вопрос про продажу кнопкой не делаем.
  const info = isChainItem(p.id) && !web && !(act.ask && name !== pieceName(p.id));
  const txt = info ? el("button", { class: `${cls} info`, "aria-label": `${t("card.info")}: ${name}`, onclick: (e) => act.do("info", e) }, el("b", {}, ...words), el("small", {}, sub, el("i", { class: "i", "aria-hidden": "true" }, "i")))
    : el("span", { class: cls }, el("b", {}, ...words), el("small", {}, sub), advice ? el("small", { class: "adv" }, ...advice) : null);
  return [item(p.id, "pic"), txt, el("span", { class: "btns" }, ...btns)];
}

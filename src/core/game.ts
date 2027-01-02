import {
  balance as B, TASKS, isChainItem, isChest, isGenerator, parseItem, xpForLevel,
  type FlatTask, type Reward,
} from "./config";
import { Rng } from "./rng";
import {
  CELLS, COLS, CellState, FTUE_STEPS, ROWS,
  type Cell, type Currency, type Difficulty, type GameEvent, type Order, type Piece, type RestAdvice, type RestMoves,
  type Purchase, type SaveData, type CharacterId, type RacePhase, type RaceRival, type RaceRow, type RaceState,
} from "./types";

export const SAVE_VERSION = 1;
/** Счёт шагов обучения версии 0.3. Сохранение без этой отметки считало шаги по-старому: save.ts пересчитывает их. */
export const FTUE_V = 2;
const SEC = 1000, HOUR = 3600 * SEC, DAY = 24 * HOUR;
const WHO: CharacterId[] = ["mark", "vera", "alice", "vera", "mark"];

/** За что энергию выдают целиком, даже выше потолка: покупка, конец главы, два задания дня, досмотренный ролик. */
const WHOLE = new Set(["iap", "chapter", "daily_milestone", "rewarded", "daily_box_x2"]);
export const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const neighbours = (i: number): number[] => {
  const x = i % COLS, y = Math.floor(i / COLS), out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < COLS - 1) out.push(i + 1);
  if (y > 0) out.push(i - COLS);
  if (y < ROWS - 1) out.push(i + COLS);
  return out;
};

type Undo = { index: number; piece: Piece; coins: number; until: number };

export class Game {
  s: SaveData;
  private rng: Rng;
  private listeners: ((e: GameEvent) => void)[] = [];
  private undoState: Undo | null = null;
  private combo = 0;
  private lastMergeAt = 0;
  /** uid пузыря, за который сейчас смотрят ролик: он не лопнет, пока ролик идёт. */
  held = 0;
  /** Номер гонки, о конце которой уже сообщено событием: в сохранение не идёт. */
  private raceOver = 0;

  constructor(save: SaveData | null, private clock: () => number, seed = 1) {
    this.s = save ?? createSave(clock(), seed);
    this.rng = new Rng(this.s.seed);
    // Ящик, потерянный в битом сохранении, возвращается сразу: без него заказы просят то, чего не добыть.
    if (save) this.checkUnlocks(); else this.setupBoard();
    this.tick();
  }

  on(cb: (e: GameEvent) => void): () => void {
    this.listeners.push(cb);
    return () => { this.listeners = this.listeners.filter((x) => x !== cb); };
  }
  private emit(e: GameEvent) { for (const l of this.listeners) l(e); }

  /** Время игры не идёт назад: см. guardClock(). */
  get now(): number { return Math.max(this.clock(), this.s.lastSeenAt); }

  // ───────── начало игры ─────────

  private setupBoard() {
    const zoneOf = (ch: string) => Number(ch);
    this.s.board = B.board.map.join("").split("").map((ch): Cell => {
      if (ch === ".") return { s: CellState.Open, p: null };
      if (ch === "w") return { s: CellState.Web, p: this.make(this.rng.pick(B.board.webItems)) };
      if (ch === "c") return { s: CellState.Crate, p: this.make(this.rng.pick(B.board.crateItems)) };
      const crate = this.rng.next() < B.board.zoneCrateShare;
      return {
        s: CellState.Locked, z: zoneOf(ch), zs: crate ? CellState.Crate : CellState.Web,
        p: this.make(this.rng.pick(B.board.crateItems)),
      };
    });
    // Под названной паутиной лежит названный предмет: уроку про паутину всегда есть что показать.
    for (const { at, id } of B.board.preset) this.s.board[at[0]! + at[1]! * COLS]!.p = this.make(id);
    for (const { at, id } of B.board.start) {
      const p = this.make(id);
      if (isGenerator(id)) p.charges = this.genCap(p);
      this.s.board[at[0]! + at[1]! * COLS] = { s: CellState.Open, p };
    }
    this.trainingOrders();
    this.commit(false);
  }
  /**
   * Обучающие заказы из balance.json: по одному на слот, занятые слоты не трогаем. Заказ со step встаёт на панель
   * с началом своего шага обучения (без step — с первого): выдаются заказы шагов from…until. Возвращает номер последнего.
   */
  private trainingOrders(from = 1, until = from): number {
    let last = 0;
    B.ftue.orders.forEach(({ step = 1, ...o }, slot) => {
      if (step < from || step > until || this.s.orders.some((x) => x.slot === slot)) return;
      this.s.orders.push({ ...o, items: [...o.items], id: (last = ++this.s.orderSeq), slot, diff: "easy" });
    });
    return last;
  }

  private make(id: string): Piece { return { uid: ++this.s.uidSeq, id }; }

  /**
   * Состояние изменилось. mine — это ход игрока. То, что случилось само, ходом не считается: иначе копия, которую
   * никто не трогал, считалась бы свежее сыгранной на другом устройстве и стёрла бы её (pickSave).
   */
  private commit(mine = true) {
    this.s.seed = this.rng.state;
    if (mine) { this.s.turns++; this.s.savedAt = this.now; }
    this.emit({ t: "saved", mine });
  }
  /** Игрок сменил настройку: это тоже его ход. */
  touched() { this.commit(); }

  // ───────── время ─────────

  /** Часы перевели назад: сдвигаем таймеры, чтобы остаток ожидания сохранился. */
  private guardClock() {
    const t = this.clock();
    const back = this.s.lastSeenAt - t;
    if (back > 60 * SEC) {
      const s = this.s;
      s.energyAt -= back;
      const shift = (p?: Piece | null) => {
        if (!p) return;
        if (p.readyAt) p.readyAt -= back;
        if (p.opensAt) p.opensAt -= back;
        if (p.bubbleUntil) p.bubbleUntil -= back;
      };
      s.board.forEach((c) => shift(c.p));
      s.storage.items.forEach(shift);
      s.pending.forEach(shift);
      s.orders.forEach((o) => { if (o.expiresAt) o.expiresAt -= back; });
      s.daily.nextBonusAt -= back;
      // Иначе после «вперёд и обратно» ежедневное закрыто до даты из будущего. Отметки остаются.
      const today = dayKey(t);
      if (s.daily.day > today) s.daily.day = today;
      if (s.calendar.lastDay > today) s.calendar.lastDay = today;
      if (s.purchases.starterOfferAt > t) s.purchases.starterOfferAt = t;
      if (this.undoState) this.undoState.until -= back;
      // Гонка: остаток времени и пауза до следующей сохраняются, счёт соседей не меняется.
      for (const k of ["startAt", "endAt", "nextAt"] as const) if (s.race[k]) s.race[k] -= back;
      s.lastSeenAt = t;
    } else {
      s_max(this.s, t);
    }
  }

  /** Вызывается раз в секунду и перед каждым действием. */
  tick() {
    this.guardClock();
    const s = this.s, t = this.now;
    // энергия
    if (s.wallet.energy >= B.energy.cap) s.energyAt = t;
    else {
      const gained = Math.floor((t - s.energyAt) / (B.energy.regenSec * SEC));
      if (gained > 0) {
        const add = Math.min(gained, B.energy.cap - s.wallet.energy);
        s.wallet.energy += add;
        s.energyAt = s.wallet.energy >= B.energy.cap ? t : s.energyAt + gained * B.energy.regenSec * SEC;
        this.emit({ t: "wallet", cur: "energy", delta: add, reason: "regen" });
      }
    }
    // генераторы и пузыри
    s.board.forEach((c, i) => {
      const p = c.p;
      if (!p) return;
      if (p.readyAt && p.readyAt <= t) this.refill(i, p);
      if (p.bubbleUntil && p.bubbleUntil <= t && p.uid !== this.held) {
        this.emit({ t: "remove", index: i, how: "pop" });
        c.p = this.make(B.bubble.popItem);
        this.found(c.p.id);
        this.emit({ t: "place", index: i, piece: c.p, how: "pop" });
      }
    });
    if (this.undoState && this.undoState.until <= t) this.clearUndo();
    this.rollDay();
    this.tickOrders();
    this.tickRace();
  }

  energyNextIn(): number {
    if (this.s.wallet.energy >= B.energy.cap) return 0;
    return Math.max(0, this.s.energyAt + B.energy.regenSec * SEC - this.now);
  }
  energyFullIn(): number {
    const miss = B.energy.cap - this.s.wallet.energy;
    return miss <= 0 ? 0 : this.energyNextIn() + (miss - 1) * B.energy.regenSec * SEC;
  }

  private rollDay() {
    const s = this.s, day = dayKey(this.now);
    if (s.daily.day === day) return;
    // День сменился только вперёд: строки YYYY-MM-DD сравниваются как даты.
    if (s.daily.day && day < s.daily.day) return;
    s.daily = {
      day, boxClaimed: false, boxDoubled: false, rewardedEnergy: 0, gemEnergyBuys: 0, bonusOrders: 0,
      nextBonusAt: Math.max(s.daily.nextBonusAt, this.now + B.orders.bonus.firstAfterSec * SEC),
      tasks: [], milestones: 0, shopRefreshes: 0, offers: [],
    };
    const pool = [...B.dailyTasks.pool];
    while (s.daily.tasks.length < B.dailyTasks.perDay && pool.length) {
      const [drawn] = pool.splice(this.rng.int(0, pool.length - 1), 1);
      // После финала чинить нечего: задание на ремонт заменяется заданием на заказы гостей (dailyTasks.afterFinale).
      const d = this.guestsOpen() ? B.dailyTasks.afterFinale[drawn!.id] ?? drawn! : drawn!;
      if (d.id === "repair" && !this.nextTask()) continue;
      s.daily.tasks.push({ id: d.id, goal: d.goal, progress: 0, done: false });
    }
    this.rollOffers();
    this.emit({ t: "daily" });
    this.commit(false);
  }

  private dailyProgress(id: string, n = 1) {
    const s = this.s;
    const task = s.daily.tasks.find((x) => x.id === id);
    if (!task || task.done) return;
    task.progress = Math.min(task.goal, task.progress + n);
    if (task.progress >= task.goal) {
      task.done = true;
      this.grant(B.dailyTasks.reward, "daily_task");
      const doneCount = s.daily.tasks.filter((x) => x.done).length;
      const ms = B.dailyTasks.milestones[s.daily.milestones];
      if (ms && doneCount >= ms.at) {
        s.daily.milestones++;
        this.grant(ms.reward, "daily_milestone");
      }
      this.emit({ t: "toast", key: "toast.dailyDone" });
    }
    this.emit({ t: "daily" });
  }

  // ───────── кошелёк ─────────

  private earn(cur: Currency, n: number, reason: string, at?: number) {
    if (n <= 0) return;
    const w = this.s.wallet;
    const before = w[cur];
    // Потолок не режет купленное за деньги и награды, которые приходят сами: подождать, пока энергия потратится, они не могут.
    w[cur] = cur === "energy" && !WHOLE.has(reason) ? Math.max(before, Math.min(B.energy.hardCap, before + n)) : before + n;
    this.emit({ t: "wallet", cur, delta: w[cur] - before, reason, at });
  }
  private spend(cur: Currency, n: number, reason: string): boolean {
    const w = this.s.wallet;
    if (w[cur] < n) return false;
    if (cur === "energy" && w.energy >= B.energy.cap) this.s.energyAt = this.now;
    w[cur] -= n;
    if (n > 0) this.emit({ t: "wallet", cur, delta: -n, reason });
    return true;
  }
  /** Огоньки маяка: в шапке их нет, поэтому у них своё событие, а не wallet. */
  private lights(n: number, reason: string) {
    if (!n) return;
    this.s.wallet.lights += n;
    this.emit({ t: "lights", delta: n, reason });
  }
  /**
   * Награду, за которую заплачено или которая бывает один раз, игрок берёт сам и в любое время. Если её энергия
   * не поместится под потолок, правила просят сначала потратить, а не выдают часть молча.
   */
  private fits(r: Reward): boolean {
    if (!r.energy || this.energyFits(r.energy)) return true;
    this.emit({ t: "toast", key: "energy.noRoom" });
    return false;
  }
  private grant(r: Reward, reason: string) {
    if (r.energy) this.earn("energy", r.energy, reason);
    if (r.coins) this.earn("coins", r.coins, reason);
    if (r.gems) this.earn("gems", r.gems, reason);
    // Звёзды нужны только для ремонтов: после финала звезда из награды приходит огоньком, а не копится без дела.
    if (r.stars) { if (this.guestsOpen()) this.lights(r.stars, reason); else this.earn("stars", r.stars, reason); }
    if (r.chest) this.give(this.make(`chest:${r.chest}`));
    if (r.noAds) this.s.purchases.noAds = true;
  }

  private addXp(n: number) {
    const p = this.s.player;
    p.xp += n;
    while (p.level < B.levels.max && p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      const gems = this.rng.int(B.levels.gems[0]!, B.levels.gems[1]!);
      this.earn("gems", gems, "level");
      const e = this.s.wallet.energy;
      this.earn("energy", Math.max(0, B.energy.cap - e) + B.levels.energy, "level");
      // Запас сначала восстановлен, потом добавлена награда. Под потолок она могла поместиться не вся: окно назовёт то, что пришло.
      this.emit({ t: "level", level: p.level, gems, energy: this.s.wallet.energy - Math.max(e, B.energy.cap) });
      const gift = B.generatorLevels.gifts[String(p.level)];
      if (gift && this.hasGenerator(gift)) this.give(this.newGenerator(gift));
    }
    this.checkUnlocks();
    this.emit({ t: "xp" });
  }

  // ───────── поле ─────────

  cell(i: number): Cell | undefined { return this.s.board[i]; }
  /** Свободная открытая клетка, ближайшая к from. */
  freeCell(from: number): number {
    let best = -1, bd = Infinity;
    const fx = from % COLS, fy = Math.floor(from / COLS);
    this.s.board.forEach((c, i) => {
      if (c.s !== CellState.Open || c.p) return;
      const d = Math.hypot((i % COLS) - fx, Math.floor(i / COLS) - fy);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** Положить награду на поле; если места нет — в очередь подарков. */
  private give(p: Piece) {
    const i = this.freeCell(Math.floor(CELLS / 2));
    this.found(p.id);
    if (i < 0) { this.s.pending.push(p); this.emit({ t: "pending" }); this.emit({ t: "toast", key: "toast.gift" }); return; }
    this.s.board[i]!.p = p;
    this.emit({ t: "place", index: i, piece: p, how: "pending" });
    this.chestTip(p);
  }
  /** Сундук лёг на поле, а игрок ещё ни одного не открывал: говорим, как открыть. */
  private chestTip(p: Piece) {
    if (isChest(p.id) && !this.s.stats.chests) this.emit({ t: "toast", key: "toast.chestHint" });
  }
  /**
   * Подсказка про сундук всё ещё нужна: он лежит на поле нетронутым, а игрок ни одного не открывал.
   * Считается по сохранению, поэтому не теряется, если игру закрыли раньше, чем подсказку показали.
   */
  chestTipDue(): boolean {
    return !this.s.stats.chests && this.s.board.some((c) => c.s === CellState.Open && !!c.p && isChest(c.p.id) && !c.p.opensAt);
  }
  placePending(): boolean {
    this.tick();
    const i = this.freeCell(Math.floor(CELLS / 2));
    if (!this.s.pending.length) return false;
    if (i < 0) { this.emit({ t: "toast", key: "toast.boardFull" }); return false; }
    this.clearUndo();
    const p = this.s.pending.shift()!;
    this.s.board[i]!.p = p;
    this.emit({ t: "place", index: i, piece: p, how: "pending" });
    this.emit({ t: "pending" });
    this.chestTip(p);
    this.commit();
    return true;
  }

  /** Можно ли слить a в b (b может быть под паутиной). */
  canMerge(a: number, b: number): boolean {
    const ca = this.s.board[a], cb = this.s.board[b];
    if (a === b || !ca?.p || !cb?.p) return false;
    if (ca.s !== CellState.Open || (cb.s !== CellState.Open && cb.s !== CellState.Web)) return false;
    if (ca.p.bubbleUntil || cb.p.bubbleUntil || ca.p.id !== cb.p.id) return false;
    if (isChest(ca.p.id)) return false;
    if (isGenerator(ca.p.id)) {
      const l = ca.p.lvl ?? 1;
      return l === (cb.p.lvl ?? 1) && l < B.generatorLevels.max;
    }
    const { chain, level } = parseItem(ca.p.id);
    return level < B.chains[chain]!.levels;
  }

  /** Перетаскивание from → to: мердж, перенос или обмен. */
  drop(from: number, to: number): "merge" | "move" | "swap" | "reject" {
    this.tick();
    const a = this.s.board[from], b = this.s.board[to];
    const reject = (reason: Extract<GameEvent, { t: "reject" }>["reason"]) => {
      this.emit({ t: "reject", from, reason });
      return "reject" as const;
    };
    if (!a?.p || a.s !== CellState.Open || !b || from === to) return reject("same");
    if (a.p.bubbleUntil) return reject("bubble");
    if (this.canMerge(from, to)) { this.merge(from, to); return "merge"; }
    if (b.s === CellState.Web) return reject("web");
    if (b.s !== CellState.Open) return reject("locked");
    if (b.p?.bubbleUntil) return reject("bubble");
    this.clearUndo();
    if (!b.p) {
      b.p = a.p; a.p = null;
      this.emit({ t: "move", from, to });
      this.commit();
      return "move";
    }
    [a.p, b.p] = [b.p, a.p];
    this.emit({ t: "swap", a: from, b: to });
    this.commit();
    return "swap";
  }

  private merge(from: number, to: number) {
    const s = this.s, a = s.board[from]!, b = s.board[to]!, src = a.p!, dst = b.p!, t = this.now;
    this.clearUndo();
    const wasWeb = b.s === CellState.Web;
    let piece: Piece, top: boolean, isNew = false;
    if (isGenerator(src.id)) {
      const lvl = (src.lvl ?? 1) + 1;
      piece = { uid: ++s.uidSeq, id: src.id, lvl };
      piece.charges = Math.min(this.genCap(piece), (src.charges ?? 0) + (dst.charges ?? 0) + B.generatorLevels.extraCharges);
      top = lvl >= B.generatorLevels.max;
    } else {
      const { chain, level } = parseItem(src.id);
      piece = this.make(`${chain}.${level + 1}`);
      top = level + 1 >= B.chains[chain]!.levels;
      isNew = this.found(piece.id);
    }
    a.p = null;
    b.p = piece;
    b.s = CellState.Open;
    this.combo = t - this.lastMergeAt <= 1500 ? this.combo + 1 : 0;
    this.lastMergeAt = t;
    s.stats.merges++;
    this.emit({ t: "merge", from, to, piece, combo: this.combo, top, isNew });
    // first — самая первая снятая паутина и самый первый открытый ящик за игру: экран их подчёркивает.
    if (wasWeb) this.emit({ t: "cell", index: to, how: "web", first: ++s.stats.webs === 1 });
    for (const n of neighbours(to)) {
      const c = s.board[n]!;
      if (c.s !== CellState.Crate) continue;
      c.s = CellState.Open;
      if (c.p) this.found(c.p.id);
      this.emit({ t: "cell", index: n, how: "crate", first: ++s.stats.crates === 1 });
    }
    this.maybeBubble(from, to, piece);
    this.dailyProgress("merge");
    this.advanceFtue();
    this.chargeBeam(to);
    this.commit();
  }

  // ───────── луч маяка ─────────

  /** Сколько заряда нужно на выстрел. */
  get beamNeed(): number { return B.lighthouseBeam.threshold; }
  /** Каждое слияние добавляет заряд. Шкала полна — маяк бьёт лучом в поле, если есть куда и обучение это уже разрешило. */
  private chargeBeam(from: number) {
    const s = this.s, need = this.beamNeed;
    s.beam.charge = Math.min(need, s.beam.charge + B.lighthouseBeam.chargePerMerge);
    this.emit({ t: "beam", phase: "charge", from, charge: s.beam.charge, full: s.beam.charge >= need });
    this.fireBeam();
  }
  /**
   * Куда ударит луч: в паутину, без паутины — в ящик, а на открытом поле — в предмет первого уровня. Из нескольких
   * берёт ближний к середине поля: там он нужнее, и выбор не зависит от случая. Закрытые зоны луч не трогает.
   */
  beamTarget(): { index: number; how: "web" | "crate" | "up" } | null {
    const b = this.s.board, mx = (COLS - 1) / 2, my = (ROWS - 1) / 2;
    const near = (ok: (c: Cell) => boolean) => {
      let best = -1, d = Infinity;
      b.forEach((c, i) => { const v = Math.hypot((i % COLS) - mx, Math.floor(i / COLS) - my); if (ok(c) && v < d) { d = v; best = i; } });
      return best;
    };
    const web = near((c) => c.s === CellState.Web);
    if (web >= 0) return { index: web, how: "web" };
    const crate = near((c) => c.s === CellState.Crate);
    if (crate >= 0) return { index: crate, how: "crate" };
    const first = (collect: boolean) => near((c) => {
      if (c.s !== CellState.Open || !c.p || c.p.bubbleUntil || !isChainItem(c.p.id)) return false;
      const { chain, level } = parseItem(c.p.id);
      return level === 1 && !!B.chains[chain]!.collect === collect;
    });
    // Монеты и кристаллы на поле — в последнюю очередь: предмет цепочки ближе к заказу.
    const up = first(false) >= 0 ? first(false) : first(true);
    return up >= 0 ? { index: up, how: "up" } : null;
  }
  private fireBeam(): boolean {
    const s = this.s, cfg = B.lighthouseBeam;
    if (s.beam.charge < cfg.threshold || (!s.ftue.done && s.ftue.step < cfg.firstAfterStep)) return false;
    const hit = this.beamTarget();
    if (!hit) return false; // бить некуда: заряд ждёт
    const c = s.board[hit.index]!;
    s.beam.charge = 0; s.beam.shots++;
    if (hit.how === "up") {
      const { chain, level } = parseItem(c.p!.id);
      c.p = this.make(`${chain}.${level + 1}`);
    } else c.s = CellState.Open;
    if (c.p) this.found(c.p.id);
    this.emit({ t: "beam", phase: "fire", index: hit.index, how: hit.how, piece: c.p ?? undefined });
    return true;
  }

  /**
   * Клетка для пузыря: ближайшая свободная к результату слияния, но не вплотную к предмету, который ждёт
   * заказ, если есть другая. Полное поле — пузыря нет: единственную клетку, которую освободило само
   * слияние (from), он не занимает, иначе слияние ничего бы не дало.
   */
  bubbleCell(from: number, at: number): number {
    const b = this.s.board, wanted = this.wanted();
    const ax = at % COLS, ay = Math.floor(at / COLS), dist = (i: number) => Math.hypot((i % COLS) - ax, Math.floor(i / COLS) - ay);
    const free = b.map((_, i) => i).filter((i) => b[i]!.s === CellState.Open && !b[i]!.p).sort((x, y) => dist(x) - dist(y) || x - y);
    if (!free.some((i) => i !== from)) return -1;
    const waits = (i: number) => { const c = b[i]!; return c.s === CellState.Open && !!c.p && !c.p.bubbleUntil && wanted.has(c.p.id); };
    return free.find((i) => !neighbours(i).some(waits)) ?? free[0]!;
  }
  private maybeBubble(from: number, at: number, piece: Piece) {
    if (!B.ads.bubblesEnabled || !this.s.ftue.done || isGenerator(piece.id)) return;
    const { chain, level } = parseItem(piece.id);
    if (level < B.bubble.minLevel || B.chains[chain]!.collect) return;
    if (this.rng.next() >= B.bubble.chance) return;
    const i = this.bubbleCell(from, at);
    if (i < 0) return;
    const p: Piece = { ...this.make(piece.id), bubbleUntil: this.now + B.bubble.lifeSec * SEC };
    this.s.board[i]!.p = p;
    this.emit({ t: "bubble", index: i, piece: p });
  }
  bubblePrice(i: number): number {
    const p = this.s.board[i]?.p;
    return p?.bubbleUntil ? B.bubble.gemPrices[parseItem(p.id).level - 1]! : 0;
  }
  /** Выкупить пузырь. how = "ad" вызывается только после досмотренного ролика. */
  buyBubble(i: number, how: "gems" | "ad", uid?: number): boolean {
    const p = this.s.board[i]?.p;
    if (!p?.bubbleUntil || (uid !== undefined && p.uid !== uid)) return false;
    if (how === "gems" && !this.spend("gems", this.bubblePrice(i), "bubble")) return false;
    delete p.bubbleUntil;
    this.emit({ t: "place", index: i, piece: p, how: "bubble" });
    this.commit();
    return true;
  }

  /** Ролик за пузырь досмотрен, а пузыря уже нет: предмет приходит всё равно, на поле или в очередь подарков. */
  owed(id: string) { this.give(this.make(id)); this.commit(); }

  // ───────── генераторы ─────────

  genCap(p: Piece): number {
    return B.generators[p.id.slice(4)]!.charges + ((p.lvl ?? 1) - 1) * B.generatorLevels.extraCharges;
  }
  private newGenerator(id: string): Piece {
    const p = this.make(`gen:${id}`);
    p.charges = this.genCap(p);
    return p;
  }
  private allPieces(): Piece[] {
    return [...this.s.board.map((c) => c.p), ...this.s.pending].filter((p): p is Piece => !!p);
  }
  hasGenerator(id: string): boolean { return this.allPieces().some((p) => p.id === `gen:${id}`); }
  private refill(i: number, p: Piece) {
    p.charges = this.genCap(p);
    delete p.readyAt;
    delete p.adUsed;
    this.emit({ t: "gen", index: i, piece: p, state: "ready" });
  }

  /**
   * Все генераторы на поле отдыхают: какой вернётся первым и через сколько. null — есть хоть один
   * с зарядами (или генераторов нет): ждать нечего.
   */
  restIn(): { index: number; ms: number } | null {
    let best: { index: number; ms: number } | null = null;
    for (const [i, c] of this.s.board.entries()) {
      if (c.s !== CellState.Open || !c.p || !isGenerator(c.p.id)) continue;
      if (!c.p.readyAt) return null;
      const ms = Math.max(0, c.p.readyAt - this.now);
      if (!best || ms < best.ms) best = { index: i, ms };
    }
    return best;
  }

  /**
   * Чем заняться, пока ящик отдыхает. skip — клетка ящика, о котором спрашивают: он сам в «другие ящики» не идёт.
   * pairs — пары, которые игра советует (заказам хватит своего), loose — все пары, какие вообще можно соединить.
   */
  restMoves(skip = -1): RestMoves {
    const board = this.s.board, open = CellState.Open, gens: number[] = [];
    // То же, что спрашивает tapGenerator: без энергии или без свободной клетки ящик ответит отказом, звать к нему нельзя.
    const tap = this.s.wallet.energy >= 1 && this.freeCells() > 0;
    let other = this.s.pending.length > 0 && this.freeCells() > 0, charged = 0;
    for (const [i, c] of board.entries()) {
      const p = c.p;
      if (c.s !== open || !p || p.bubbleUntil) continue;
      if (isGenerator(p.id)) { if (i !== skip && !p.readyAt && (p.charges ?? 0) > 0) { charged++; if (tap) gens.push(i); } }
      // Сундук, который можно открыть или начать открывать, и то, что собирают нажатием, — тоже дело.
      else if (isChest(p.id)) other ||= !(p.opensAt && p.opensAt > this.now);
      else if (isChainItem(p.id) && B.chains[parseItem(p.id).chain]?.collect) other = true;
    }
    // Пара к лежащему в хранилище: достать и соединить.
    const kept = this.s.storage.items, top = (id: string) => { const { chain, level } = parseItem(id); return level >= B.chains[chain]!.levels; };
    if (!other && this.freeCells() > 0) other = kept.some((p, k) => isChainItem(p.id) && !top(p.id) &&
      (kept.some((q, j) => j !== k && q.id === p.id) || board.some((c) => c.p?.id === p.id && !c.p.bubbleUntil && (c.s === open || c.s === CellState.Web))));
    return {
      orders: this.s.orders.filter((o) => !!this.orderCells(o)).length, pairs: this.pairs(true), loose: this.pairs(false), gens, charged, tap,
      repair: this.canRepair() || this.canWelcomeGuests(), box: this.s.ftue.done && !this.s.daily.boxClaimed, calendar: this.s.ftue.done && this.calendarReady(),
      book: this.s.ftue.done && (this.s.collection.found.length > this.s.collection.claimed.length || this.albumChains().length > 0 || this.albumReady()), other,
    };
  }
  /**
   * Первое доступное дело по порядку важности: готовый заказ, пара, другой ящик с зарядами, ремонт, подарок в магазине,
   * подарок календаря. idle — на поле и в усадьбе делать нечего. stuck — и дело только в том, что все ящики отдыхают:
   * наполнится ближайший — можно играть. Без энергии или при полном поле ускорение ящика хода не даст, это не stuck.
   */
  restAdvice(skip = -1): RestAdvice {
    const m = this.restMoves(skip);
    const kind = m.orders ? "order" : m.pairs ? "pair" : m.gens.length ? "gen" : m.repair ? "manor" : m.box ? "shop" : m.calendar ? "calendar" : "none";
    const idle = !m.orders && !m.loose && !m.gens.length && !m.repair && !m.other;
    return { kind, index: kind === "gen" ? m.gens[0]! : -1, idle, stuck: idle && m.tap && !!this.restIn(), moves: m };
  }
  /** Сколько разных пар можно соединить прямо сейчас. safe — только те, после которых заказам хватит своего: те же, что зовёт hint. */
  pairs(safe = false): number {
    const board = this.s.board, open = CellState.Open, web = CellState.Web, lists = new Map<string, number[]>();
    for (let i = 0; i < board.length; i++) {
      const c = board[i]!, p = c.p;
      if (!p || p.bubbleUntil || (c.s !== open && c.s !== web)) continue;
      const key = (p.lvl ?? 1) > 1 ? p.id + ":" + p.lvl : p.id, list = lists.get(key);
      if (list) list.push(i); else lists.set(key, [i]);
    }
    let n = 0;
    for (const list of lists.values()) {
      const from = list.find((i) => board[i]!.s === open);
      if (list.length < 2 || from === undefined || !this.canMerge(from, list[0] === from ? list[1]! : list[0]!)) continue;
      // Две открытые тратят две свободные фишки, открытая с паутиной — одну: паутина заказам и так не достаётся.
      const opens = list.filter((i) => board[i]!.s === open).length, spare = safe ? opens - this.asked(board[from]!.p!.id) : 2;
      if ((opens >= 2 && spare >= 2) || (opens < list.length && spare >= 1)) n++;
    }
    return n;
  }

  tapGenerator(i: number): boolean {
    this.tick();
    const p = this.s.board[i]?.p;
    if (!p || !isGenerator(p.id) || this.s.board[i]!.s !== CellState.Open) return false;
    if (p.readyAt || !p.charges) { this.emit({ t: "gen", index: i, piece: p, state: "empty" }); return false; }
    const to = this.freeCell(i);
    if (to < 0) { this.emit({ t: "gen", index: i, piece: p, state: "full" }); return false; }
    if (this.s.wallet.energy < 1) {
      this.s.stats.energyEmpty++;
      // Набор за деньги не предлагается, пока идёт обучение, и в первые сутки: сначала игра, потом покупки.
      const calm = this.s.ftue.done && this.now - this.s.stats.firstSeenAt >= (B.shop.products.starter!.offerAfterHours ?? 0) * 3600 * SEC;
      if (calm && !this.s.purchases.starter && !this.s.purchases.starterOfferAt) this.s.purchases.starterOfferAt = this.now;
      this.emit({ t: "gen", index: i, piece: p, state: "noEnergy" });
      this.commit(false); // отказ — не ход: иначе пустые нажатия перевесили бы ходы с другого устройства
      return false;
    }
    this.clearUndo();
    this.spend("energy", 1, "tap");
    this.s.stats.taps++;
    p.charges--;
    const cfg = B.generators[p.id.slice(4)]!;
    // Пока идёт обучение, ящик даёт только первый предмет своего списка: два гвоздя — это молоток, а не случай.
    const item = this.make(this.s.ftue.done ? this.rng.weighted(this.dropTable(p)).item : cfg.drops[0]!.item);
    this.s.board[to]!.p = item;
    this.found(item.id);
    this.emit({ t: "spawn", from: i, to, piece: item });
    if (p.charges <= 0) {
      p.readyAt = this.now + cfg.rechargeSec * SEC;
      this.emit({ t: "gen", index: i, piece: p, state: "empty", drained: true });
    }
    this.dailyProgress("tap");
    this.advanceFtue();
    this.commit();
    return true;
  }
  /** Уровень генератора сдвигает шансы от 1-го уровня ко 2-му и 3-му. */
  dropTable(p: Piece) {
    const { drops, chain } = B.generators[p.id.slice(4)]!;
    const up = (p.lvl ?? 1) - 1;
    if (!up) return drops;
    const [to2, to3] = B.generatorLevels.shift as [number, number];
    return [
      ...drops.map((d) => ({
        item: d.item,
        p: d.item === `${chain}.1` ? d.p - up * (to2 + to3) : d.item === `${chain}.2` ? d.p + up * to2 : d.p,
      })),
      { item: `${chain}.3`, p: up * to3 },
    ];
  }
  speedupPrice(i: number): number {
    const p = this.s.board[i]?.p;
    return p?.readyAt ? Math.max(1, Math.ceil((p.readyAt - this.now) / SEC / B.generatorSpeedup.secPerGem)) : 0;
  }
  speedup(i: number, how: "gems" | "ad"): boolean {
    this.tick();
    const p = this.s.board[i]?.p;
    if (!p?.readyAt) return false;
    if (how === "ad" && p.adUsed) return false;
    if (how === "gems" && !this.spend("gems", this.speedupPrice(i), "generator")) return false;
    this.refill(i, p);
    // Ролик даётся один раз за цикл: следующий пустой запас ускоряется только кристаллами
    // или ожиданием, после полной перезарядки по времени отметка снимается в refill().
    if (how === "ad") p.adUsed = true;
    this.commit();
    return true;
  }

  private checkUnlocks() {
    const chapter = this.chapter();
    for (const [id, g] of Object.entries(B.generators)) {
      const open = (!g.unlock.level || this.s.player.level >= g.unlock.level) &&
        (!g.unlock.chapter || chapter >= g.unlock.chapter);
      if (!open || this.hasGenerator(id)) continue;
      this.give(this.newGenerator(id));
      this.emit({ t: "unlock", what: "generator", id });
    }
  }

  // ───────── продажа, сбор, сундуки, хранилище ─────────

  sellPrice(id: string): number {
    if (!isChainItem(id)) return 0;
    const { chain, level } = parseItem(id);
    return B.chains[chain]!.collect ? 0 : B.sell[level - 1]!;
  }
  /** Заказ, который ждёт предмет с клетки i: такой предмет просят, а лишнего такого же на поле нет. */
  neededBy(i: number): Order | null {
    const b = this.s.board, c = b[i], id = c?.p?.id;
    if (!id || c.s !== CellState.Open || c.p!.bubbleUntil || !this.wanted().has(id)) return null;
    const have = b.filter((x) => x.s === CellState.Open && x.p?.id === id && !x.p.bubbleUntil).length;
    return have > this.asked(id) ? null : this.s.orders.find((o) => o.items.includes(id)) ?? null;
  }
  /** Сколько таких предметов просят все заказы на панели. */
  private asked(id: string): number { return this.s.orders.reduce((n, o) => n + o.items.filter((x) => x === id).length, 0); }
  /** Продать предмет. То, что ждёт заказ, продаётся только с подтверждением (sure): без него игра переспрашивает. */
  sell(i: number, sure = false): boolean {
    this.tick();
    const c = this.s.board[i];
    if (!c?.p || c.s !== CellState.Open || c.p.bubbleUntil) return false;
    const coins = this.sellPrice(c.p.id);
    if (!coins) return false;
    const needed = !!this.neededBy(i);
    if (needed && !sure) { this.emit({ t: "ask", what: "sell", index: i }); return false; }
    this.undoState = { index: i, piece: c.p, coins, until: this.now + B.undoSec * SEC };
    c.p = null;
    this.emit({ t: "remove", index: i, how: "sell", needed });
    this.earn("coins", coins, "sell", i);
    this.dailyProgress("sell");
    this.emit({ t: "undo", available: true });
    this.commit();
    return true;
  }
  get undoLeft(): number { return this.undoState ? Math.max(0, this.undoState.until - this.now) : 0; }
  undo(): boolean {
    this.tick();
    const u = this.undoState;
    if (!u) return false;
    const i = this.s.board[u.index]!.p ? this.freeCell(u.index) : u.index;
    // Награда могла занять последнюю клетку, а монеты — уйти: причину называем настоящую.
    if (i < 0 || this.s.wallet.coins < u.coins) { this.emit({ t: "toast", key: i < 0 ? "toast.boardFull" : "toast.noCoins" }); return false; }
    this.spend("coins", u.coins, "undo");
    this.s.board[i]!.p = u.piece;
    this.emit({ t: "place", index: i, piece: u.piece, how: "undo" });
    this.clearUndo();
    // Продажи не было: иначе задание дня «продать пять» выполнял бы один и тот же предмет.
    const task = this.s.daily.tasks.find((x) => x.id === "sell");
    if (task && !task.done && task.progress > 0) { task.progress--; this.emit({ t: "daily" }); }
    this.commit();
    return true;
  }
  private clearUndo() {
    if (!this.undoState) return;
    this.undoState = null;
    this.emit({ t: "undo", available: false });
  }

  /** Монеты и кристаллы на поле превращаются в валюту. */
  collect(i: number): boolean {
    this.tick();
    const c = this.s.board[i];
    if (!c?.p || c.s !== CellState.Open || !isChainItem(c.p.id)) return false;
    const { chain, level } = parseItem(c.p.id);
    const cfg = B.chains[chain]!.collect;
    if (!cfg) return false;
    this.clearUndo();
    c.p = null;
    this.emit({ t: "remove", index: i, how: "collect" });
    this.earn(cfg.cur, cfg.amounts[level - 1]!, "collect", i);
    this.dailyProgress("collect");
    this.commit();
    return true;
  }

  /** Сундук: первый вызов запускает таймер (если он есть), после таймера — открывает. */
  openChest(i: number): "opened" | "started" | "waiting" | "busy" | "none" {
    this.tick();
    const c = this.s.board[i];
    if (!c?.p || c.s !== CellState.Open || !isChest(c.p.id)) return "none";
    const cfg = B.chests[c.p.id.slice(6)]!;
    if (cfg.openSec > 0) {
      if (!c.p.opensAt) {
        if (this.s.board.some((x) => x.p?.opensAt && x.p.opensAt > this.now)) return "busy";
        c.p.opensAt = this.now + cfg.openSec * SEC;
        this.emit({ t: "gen", index: i, piece: c.p, state: "empty" });
        this.commit();
        return "started";
      }
      if (c.p.opensAt > this.now) return "waiting";
    }
    this.clearUndo();
    c.p = null;
    this.s.stats.chests++;
    this.emit({ t: "remove", index: i, how: "open" });
    for (let k = 0; k < cfg.drops; k++) {
      const p = this.make(this.rng.weighted(cfg.table).item);
      const to = this.freeCell(i);
      this.found(p.id);
      if (to < 0) this.s.pending.push(p);
      else {
        this.s.board[to]!.p = p;
        this.emit({ t: "place", index: to, piece: p, how: "chest" });
      }
    }
    this.emit({ t: "pending" });
    this.commit();
    return "opened";
  }
  chestSkipPrice(i: number): number {
    const p = this.s.board[i]?.p;
    return p?.opensAt && p.opensAt > this.now
      ? Math.max(1, Math.ceil((p.opensAt - this.now) / SEC / B.generatorSpeedup.secPerGem)) : 0;
  }
  skipChest(i: number): boolean {
    const price = this.chestSkipPrice(i);
    if (!price || !this.spend("gems", price, "chest")) return false;
    this.s.board[i]!.p!.opensAt = this.now;
    this.openChest(i);
    return true;
  }

  canStore(i: number): boolean {
    const c = this.s.board[i];
    return !!c?.p && c.s === CellState.Open && !c.p.bubbleUntil && !isGenerator(c.p.id) && !(c.p.opensAt && c.p.opensAt > this.now);
  }
  /** Поле заполнено: сначала советуем хранилище, продажу — только когда в нём нет места. */
  fullAdvice(): "store" | "sell" { return this.s.storage.items.length < this.s.storage.slots ? "store" : "sell"; }
  store(i: number): boolean {
    this.tick();
    const c = this.s.board[i];
    if (!c?.p || !this.canStore(i)) return false;
    if (this.s.storage.items.length >= this.s.storage.slots) {
      this.emit({ t: "toast", key: "toast.storageFull" });
      return false;
    }
    this.clearUndo();
    this.s.storage.items.push(c.p);
    c.p = null;
    this.emit({ t: "remove", index: i, how: "store" });
    this.emit({ t: "storage" });
    this.commit();
    return true;
  }
  takeOut(k: number): boolean {
    this.tick();
    const p = this.s.storage.items[k];
    if (!p) return false;
    const i = this.freeCell(CELLS - 4);
    if (i < 0) { this.emit({ t: "toast", key: "toast.boardFull" }); return false; }
    this.clearUndo();
    this.s.storage.items.splice(k, 1);
    this.s.board[i]!.p = p;
    this.emit({ t: "place", index: i, piece: p, how: "storage" });
    this.emit({ t: "storage" });
    this.commit();
    return true;
  }
  slotPrice(): { cur: "coins" | "gems"; n: number } | null {
    const S = B.storage, k = this.s.storage.slots - S.start;
    if (this.s.storage.slots >= S.max) return null;
    return k < S.coinPrices.length
      ? { cur: "coins", n: S.coinPrices[k]! }
      : { cur: "gems", n: S.gemPrices[k - S.coinPrices.length]! };
  }
  buySlot(): boolean {
    const price = this.slotPrice();
    if (!price || !this.spend(price.cur, price.n, "storage")) return false;
    this.clearUndo();
    this.s.storage.slots++;
    this.emit({ t: "storage" });
    this.commit();
    return true;
  }

  // ───────── заказы ─────────

  openChains(): string[] {
    const open = Object.entries(B.generators).filter(([id]) => this.hasGenerator(id)).map(([, g]) => g.chain);
    return open.length ? open : [B.generators.toolbox!.chain];
  }
  /**
   * Сколько слотов обычных заказов открыто сейчас. Ступени заданы в balance.json (orders.slotUnlock):
   * каждая открывается названным ремонтом. До первой ступени обычных заказов нет.
   */
  orderSlots(): number {
    const done = this.s.manor.done;
    return B.orders.slotUnlock.reduce((n, u) => (done.includes(u.after) ? Math.max(n, Math.min(u.slots, B.orders.slots)) : n), 0);
  }
  private tickOrders() {
    const s = this.s, t = this.now;
    // Срочный заказ истёк. Список пересобирается, только когда есть что убрать: tick идёт перед каждым действием.
    let changed = false;
    for (const o of s.orders) if (o.expiresAt && o.expiresAt <= t) changed = true;
    if (changed) s.orders = s.orders.filter((o) => !o.expiresAt || o.expiresAt > t);
    // До первого ремонта на панели только обучающие заказы, новые не выдаются: не отвлекаем от
    // первого ремонта. Дальше слоты открываются ступенями, см. orderSlots(). Заказ в слоте, который
    // ещё не открыт (сохранение до этого правила), остаётся до сдачи и больше не пополняется.
    const slots = this.orderSlots();
    // Обучающие заказы пропали (битое сохранение), а на ремонт не хватает: без них звёзд не добыть.
    if (!slots && !this.canRepair() && !s.orders.some((o) => o.stars > 0)) {
      const n = s.orders.length;
      this.trainingOrders(1, s.ftue.step + 1);
      changed ||= s.orders.length !== n;
    }
    // Режим гостей открыт: заказы, оставшиеся со времён ремонта (и из сохранения до обновления), просят
    // то же, что просили, но вместо звёзд дают огоньки. Игрок сразу видит заказы гостей и ничего не теряет.
    if (this.guestsOpen()) {
      for (const o of s.orders) {
        if (o.lights) continue;
        o.lights = B.guests.lights[o.diff] ?? B.guests.lights.easy;
        o.stars = 0;
        changed = true;
      }
      // Звёзды, оставшиеся от ремонтов, тратить больше не на что, и на экране их уже нет: каждая становится огоньком.
      const left = s.wallet.stars;
      if (left > 0) { this.spend("stars", left, "guests"); this.lights(left, "stars"); changed = true; }
    }
    for (let slot = 0; slot < slots; slot++) {
      if (s.orders.some((o) => o.slot === slot)) continue;
      s.orders.push(this.makeOrder(slot));
      changed = true;
    }
    const bonus = B.orders.bonus;
    if (s.ftue.done && s.daily.bonusOrders < bonus.perDay && t >= s.daily.nextBonusAt &&
      !s.orders.some((o) => o.slot === B.orders.slots)) {
      const o = this.makeOrder(B.orders.slots);
      s.orders.push({ ...o, coins: o.coins * bonus.multiplier, xp: o.xp * bonus.multiplier, expiresAt: t + bonus.lifeSec * SEC });
      s.daily.bonusOrders++;
      s.daily.nextBonusAt = t + bonus.minGapSec * SEC;
      changed = true;
    }
    if (changed) {
      s.orders.sort((a, b) => a.slot - b.slot);
      this.emit({ t: "orders" });
      this.commit(false);
    }
  }

  private pickDiff(slot: number): Difficulty {
    const cap = this.levelCap();
    const hasHard = this.s.orders.some((o) => o.diff === "hard");
    const m = B.orders.mix;
    const options: { d: Difficulty; p: number }[] = [{ d: "easy", p: m.easy }];
    if (cap > B.orders.medium.levels[0]!) options.push({ d: "medium", p: m.medium });
    if (cap > B.orders.hard.levels[0]! && !hasHard && slot < B.orders.slots) options.push({ d: "hard", p: m.hard });
    return this.rng.weighted(options).d;
  }
  /** Потолок уровня предметов в заказах растёт с уровнем игрока. */
  levelCap(): number { return Math.min(8, 4 + Math.floor((this.s.player.level - 1) / 2)); }

  private makeOrder(slot: number): Order {
    const s = this.s;
    let diff = this.pickDiff(slot);
    const cfg = B.orders[diff];
    const used = new Set(s.orders.flatMap((o) => o.items));
    // Гости просят предметы на уровень выше обычного, но не выше длины цепочки: заказ всегда собирается
    // из того, что дают открытые генераторы.
    const guests = this.guestsOpen(), up = guests ? B.guests.levelUp : 0;
    const cap = this.levelCap() + up;
    const items: string[] = [];
    let cost = 0;
    const chains = this.openChains();
    const want = this.rng.int(cfg.items[0]!, cfg.items[1]!);
    for (let tries = 0; items.length < want && tries < 40; tries++) {
      const chain = this.rng.pick(chains);
      const len = B.chains[chain]!.levels;
      const lo = Math.min(cfg.levels[0]! + up, len), hi = Math.min(cfg.levels[1]! + up, cap, len);
      const target = Math.round(this.averageLevel(chain)) + this.rng.int(1, 2) + up;
      const level = Math.max(lo, Math.min(hi, target));
      const id = `${chain}.${level}`;
      const c = 2 ** (level - 1);
      if (used.has(id) || items.includes(id) || cost + c > 160) {
        // Занято соседним заказом: пробуем другой уровень той же сложности.
        const alt = `${chain}.${this.rng.int(lo, Math.max(lo, hi))}`;
        const ac = 2 ** (parseItem(alt).level - 1);
        if (used.has(alt) || items.includes(alt) || cost + ac > 160) continue;
        items.push(alt); cost += ac;
        continue;
      }
      items.push(id); cost += c;
    }
    if (!items.length) {
      // Все подходящие предметы уже просят: берём любой свободный уровень 2..cap.
      diff = "easy";
      const free = chains.flatMap((ch) => Array.from({ length: Math.min(cap, B.chains[ch]!.levels) - 1 }, (_, k) => `${ch}.${k + 2}`))
        .filter((id) => !used.has(id));
      items.push(free.length ? this.rng.pick(free) : `${chains[0]}.2`);
      cost = 2 ** (parseItem(items[0]!).level - 1);
    }
    // Награда внутри диапазона сложности растёт с трудоёмкостью заказа.
    const range = B.orders[diff];
    const maxCost = diff === "easy" ? 8 : diff === "medium" ? 64 : 160;
    const k = Math.min(1, cost / maxCost);
    const lerp = (r: number[]) => Math.round(r[0]! + (r[1]! - r[0]!) * k);
    const story = slot === 0 && !!this.nextTask();
    const stars = guests ? 0 : Math.max(
      diff === "hard" ? lerp(range.stars) : 0,
      story ? (diff === "easy" ? B.orders.storyStars[0]! : B.orders.storyStars[1]!) : 0,
    );
    const o: Order = {
      id: ++s.orderSeq, slot, who: WHO[s.orderSeq % WHO.length]!, items, diff,
      coins: lerp(range.coins), xp: lerp(range.xp), stars,
    };
    if (guests) o.lights = B.guests.lights[diff];
    return o;
  }
  private averageLevel(chain: string): number {
    const lv = this.s.board
      .filter((c) => c.s === CellState.Open && c.p && !c.p.bubbleUntil && isChainItem(c.p.id))
      .map((c) => parseItem(c.p!.id)).filter((x) => x.chain === chain).map((x) => x.level);
    return lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 1;
  }

  /** Клетки, из которых можно собрать заказ; null — чего-то не хватает. */
  orderCells(o: Order): number[] | null {
    // Простые циклы: бот и панель заказов спрашивают это перед каждым действием.
    const used: number[] = [], board = this.s.board, open = CellState.Open;
    for (const id of o.items) {
      let i = -1;
      for (let k = 0; k < board.length && i < 0; k++) {
        const c = board[k]!;
        if (c.s === open && c.p?.id === id && !c.p.bubbleUntil && !used.includes(k)) i = k;
      }
      if (i < 0) return null;
      used.push(i);
    }
    return used;
  }
  /**
   * Сколько предметов первого уровня не хватает до заказа. Готовые предметы и всё, что из лежащего
   * на поле можно слить в нужный, уже учтены; пузыри и закрытые клетки не считаются.
   */
  orderGap(o: Order): number {
    const have = this.s.board.filter((c) => c.s === CellState.Open && c.p && !c.p.bubbleUntil && isChainItem(c.p.id)).map((c) => c.p!.id);
    const take = (id: string) => { const k = have.indexOf(id); if (k >= 0) have.splice(k, 1); return k >= 0; };
    let gap = 0;
    for (const id of [...o.items].sort((a, b) => parseItem(b).level - parseItem(a).level)) {
      if (take(id)) continue;
      const { chain, level } = parseItem(id);
      let need = 2 ** (level - 1);
      for (let l = level - 1; l >= 1 && need > 0; l--) while (need >= 2 ** (l - 1) && take(`${chain}.${l}`)) need -= 2 ** (l - 1);
      gap += need;
    }
    return gap;
  }
  /** Близкая цель: заказ, до которого осталось несколько нажатий на генератор. Окно энергии называет её. */
  nearOrder(): { who: Order["who"]; left: number } | null {
    let best: { who: Order["who"]; left: number } | null = null;
    for (const o of this.s.orders) {
      const left = this.orderGap(o);
      if (left >= 1 && left <= B.energy.nearGoal && (!best || left < best.left)) best = { who: o.who, left };
    }
    return best;
  }
  /** Предметы, которые просит хотя бы один заказ (для галочек на поле). */
  wanted(): Set<string> { return new Set(this.s.orders.flatMap((o) => o.items)); }

  deliver(orderId: number): boolean {
    this.tick();
    const s = this.s, o = s.orders.find((x) => x.id === orderId);
    if (!o) return false;
    const cells = this.orderCells(o);
    if (!cells) return false;
    this.clearUndo();
    for (const i of cells) {
      s.board[i]!.p = null;
      this.emit({ t: "remove", index: i, how: "order" });
    }
    s.orders = s.orders.filter((x) => x.id !== orderId);
    s.stats.orders++;
    this.emit({ t: "order", order: o, cells });
    this.earn("coins", o.coins, "order");
    this.earn("stars", o.stars, "order");
    if (o.lights) { this.lights(o.lights, "order"); this.dailyProgress("guests"); }
    this.racePoints(o);
    this.addXp(o.xp);
    this.dailyProgress("order");
    this.advanceFtue();
    this.tickOrders();
    this.emit({ t: "orders" });
    this.commit();
    return true;
  }

  // ───────── усадьба ─────────

  nextTask(): FlatTask | null { return TASKS[this.s.manor.done.length] ?? null; }
  /** Текущая глава; после финала остаётся последняя. */
  chapter(): number { return this.nextTask()?.chapter ?? B.chapters.at(-1)!.id; }
  canRepair(): boolean {
    const t = this.nextTask();
    return !!t && this.s.wallet.stars >= t.stars && this.s.wallet.coins >= t.coins;
  }
  repair(taskId: string): boolean {
    this.tick();
    const task = this.nextTask(), s = this.s;
    // Проверка id защищает от двойного нажатия: второе попало бы в следующую задачу.
    if (!task || task.id !== taskId || !this.canRepair()) return false;
    this.clearUndo();
    this.spend("stars", task.stars, "repair");
    this.spend("coins", task.coins, "repair");
    s.manor.done.push(task.id);
    const next = this.nextTask();
    const zoneDone = next?.zone !== task.zone;
    const chapterDone = next?.chapter !== task.chapter;
    this.emit({ t: "task", taskId: task.id, zoneId: task.zone, chapter: task.chapter, zoneDone, chapterDone });
    if (!next) this.emit({ t: "unlock", what: "guests", id: "guests" });
    for (const [z, trigger] of Object.entries(B.board.zoneUnlocks)) if (trigger === task.id) this.openZone(Number(z));
    this.addXp(B.taskXp);
    if (chapterDone) this.grant(B.chapters.find((c) => c.id === task.chapter)!.reward, "chapter");
    this.checkUnlocks();
    this.dailyProgress("repair");
    this.advanceFtue();
    this.tickOrders();
    this.commit();
    return true;
  }
  private openZone(z: number) {
    this.s.board.forEach((c, i) => {
      if (c.s !== CellState.Locked || c.z !== z) return;
      c.s = c.zs ?? CellState.Crate;
      delete c.z; delete c.zs;
      this.emit({ t: "cell", index: i, how: "zone" });
    });
    this.emit({ t: "unlock", what: "zone", id: String(z) });
  }

  sceneSeen(id: string) {
    if (this.s.story.seen.includes(id)) return;
    this.s.story.seen.push(id);
    this.commit();
  }

  // ───────── маяк принимает гостей ─────────

  /** Режим после финала: ремонтов не осталось. Открыт и у того, кто закончил усадьбу до обновления. */
  guestsOpen(): boolean { return !this.nextTask(); }
  /** Цена следующего уровня гостеприимства в огоньках: растёт с уровнем до потолка. */
  guestPrice(): number {
    const p = B.guests.price;
    return Math.min(p.cap, p.base + p.step * this.s.guests.level);
  }
  /** Награда за следующий уровень гостеприимства: награды идут по кругу, поэтому цель есть всегда. */
  guestReward(): Reward {
    const r = B.guests.rewards;
    return r[this.s.guests.level % r.length]!;
  }
  canWelcomeGuests(): boolean { return this.guestsOpen() && this.s.wallet.lights >= this.guestPrice(); }
  /** Принять гостей: огоньки списаны, уровень гостеприимства поднят, награда выдана. null — не хватило огоньков или места для энергии. */
  welcomeGuests(): Reward | null {
    this.tick();
    const reward = this.guestReward();
    if (!this.canWelcomeGuests() || !this.fits(reward)) return null;
    this.lights(-this.guestPrice(), "guests");
    this.s.guests.level++;
    this.grant(reward, "guests");
    this.emit({ t: "guests", level: this.s.guests.level, reward });
    this.commit();
    return reward;
  }

  // ───────── гонка заказов ─────────

  /** run — идёт; over — закончилась, итог ждёт игрока; none — гонки нет. */
  racePhase(): RacePhase {
    const r = this.s.race;
    return !r.n || r.claimed ? "none" : this.now < r.endAt ? "run" : "over";
  }
  /** Сколько осталось до конца гонки, мс. */
  raceLeft(): number { return this.racePhase() === "run" ? this.s.race.endAt - this.now : 0; }
  /** Гонки открыты: обучение пройдено и глава из balance.json (race.afterChapter) закончена. */
  raceUnlocked(): boolean {
    if (!this.s.ftue.done) return false;
    const first = TASKS.findIndex((t) => t.chapter > B.race.afterChapter);
    return this.s.manor.done.length >= (first < 0 ? TASKS.length : first);
  }
  /** Через сколько начнётся следующая гонка, мс: 0 — идёт или начнётся с ближайшим tick; -1 — гонки ещё закрыты. */
  raceNextIn(): number {
    if (!this.raceUnlocked()) return -1;
    return this.racePhase() === "none" ? Math.max(0, this.s.race.nextAt - this.now) : 0;
  }
  /**
   * Счёт соседа. Чистая функция времени, очков игрока и состояния гонки: сам сосед набирает к концу
   * гонки power × par очков; если игрок ушёл вперёд, держится на доле follow × power от его очков;
   * впереди игрока не больше чем на lead. Ниже уже показанного счёт не опускается.
   */
  private rivalScore(x: RaceRival, at: number): number {
    const r = this.s.race, span = r.endAt - r.startAt;
    const k = span > 0 ? Math.max(0, Math.min(1, (at - r.startAt) / span)) : 1;
    const own = x.power * r.par * k, chase = x.power * B.race.follow * r.points;
    // 1e-9: 0.6 × 20 не должно стать 11 из-за двоичной дроби.
    return Math.max(x.pts, Math.min(Math.floor(Math.max(own, chase) + 1e-9), r.points + x.lead));
  }
  /** Таблица гонки: игрок (id "me") и соседи по убыванию очков. При равенстве игрок выше, соседи — в порядке списка. */
  raceTable(): RaceRow[] {
    const r = this.s.race;
    if (!r.n) return [];
    const at = Math.min(this.now, r.endAt);
    const rows = [{ id: "me", me: true, points: r.points }, ...r.rivals.map((x) => ({ id: x.id, me: false, points: this.rivalScore(x, at) }))];
    // Сортировка устойчивая: игрок стоит первым и остаётся выше соседей с тем же счётом.
    return rows.sort((a, b) => b.points - a.points).map((x, i) => ({ ...x, place: i + 1 }));
  }
  /** Место игрока в текущей или последней гонке; 0 — гонок ещё не было. */
  racePlace(): number { return this.raceTable().find((x) => x.me)?.place ?? 0; }
  /** Награда за место: только первым местам из balance.json. */
  raceReward(place = this.racePlace()): Reward | null { return B.race.rewards[place - 1] ?? null; }
  /** Закрыть законченную гонку: награда за место выдаётся один раз. null — забирать нечего. */
  claimRace(): { place: number; reward: Reward | null } | null {
    this.tick();
    if (this.racePhase() !== "over") return null;
    const place = this.racePlace(), reward = this.raceReward(place);
    this.s.race.claimed = true;
    if (reward) this.grant(reward, "race");
    this.emit({ t: "race", phase: "claim", place, reward });
    this.commit();
    return { place, reward };
  }
  /** Норма новой гонки: в первой — из balance.json, дальше — сколько очков игрок набрал в прошлой. */
  private racePar(): number {
    const r = this.s.race, P = B.race.par;
    return r.n ? Math.round(Math.max(P.min, Math.min(P.max, r.points * B.race.parShare))) : P.first;
  }
  private startRace() {
    const s = this.s, R = B.race, t = this.now, n = s.race.n + 1;
    // Сила соседей — от генератора игры, но отдельной веткой: основная последовательность не сдвигается,
    // и заказы с находками после старта гонки те же, что были бы без неё.
    const rng = new Rng((this.rng.state ^ Math.imul(n, 0x9e3779b1)) >>> 0);
    const rivals = R.rivals.map((id): RaceRival => ({
      id, power: Math.round((R.power[0]! + (R.power[1]! - R.power[0]!) * rng.next()) * 100) / 100, lead: rng.int(1, R.lead), pts: 0,
    }));
    s.race = { n, startAt: t, endAt: t + R.hours * HOUR, nextAt: t + R.everyDays * DAY, par: this.racePar(), points: 0, rivals, claimed: false };
    this.raceOver = 0;
    this.emit({ t: "race", phase: "start" });
    this.commit(false);
  }
  private tickRace() {
    const r = this.s.race, t = this.now;
    if (!r.n || r.claimed) {
      if (t >= r.nextAt && this.raceUnlocked()) this.startRace();
      return;
    }
    const at = Math.min(t, r.endAt);
    let moved = false;
    for (const x of r.rivals) {
      const v = this.rivalScore(x, at);
      if (v !== x.pts) { x.pts = v; moved = true; }
    }
    if (moved) this.emit({ t: "race", phase: "score" });
    if (t >= r.endAt && this.raceOver !== r.n) {
      this.raceOver = r.n;
      this.emit({ t: "race", phase: "end", place: this.racePlace(), reward: this.raceReward() });
      this.commit(false);
    }
  }
  /** Очки за сданный заказ, пока гонка идёт. */
  private racePoints(o: Order) {
    if (this.racePhase() !== "run") return;
    this.s.race.points += B.race.points[o.diff] ?? B.race.points.easy;
    for (const x of this.s.race.rivals) x.pts = this.rivalScore(x, this.now);
    this.emit({ t: "race", phase: "score" });
  }

  // ───────── FTUE ─────────

  /**
   * Обучение — строгая очередь из FTUE_STEPS шагов; step — сколько из них пройдено. Следующий шаг начинается, только
   * когда пройден предыдущий, а сделанное раньше времени в зачёт шага не идёт: ящик с энергией и паутину видит каждый.
   * 1 первое слияние, 2 собрано то, что просит первый заказ, 3 заказ сдан, 4 первый ремонт, 5 ящик и энергия,
   * 6 паутина или ящик-коробка, 7 второй ремонт. Номер пройденного шага уходит событием ftue.
   */
  private advanceFtue() {
    const s = this.s, f = s.ftue;
    while (!f.done && this.ftuePassed(f.step + 1)) {
      f.step++;
      // Что считает следующий шаг, считается с этой минуты.
      f.mark = f.step === 4 ? s.stats.taps : f.step === 5 ? s.stats.webs + s.stats.crates : 0;
      // Заказ, ждавший этого шага, встаёт на панель. Ради него шаг про ящик соберёт предмет.
      f.order = this.trainingOrders(f.step + 1) || f.order;
      // Первый выстрел луча — сразу после урока про паутину: заряд к нему уже полон.
      if (f.step === B.lighthouseBeam.firstAfterStep && !s.beam.shots) s.beam.charge = this.beamNeed;
      if (f.step >= FTUE_STEPS) {
        f.done = true; f.mark = f.order = 0;
        this.emit({ t: "unlock", what: "shop", id: "shop" });
      }
      this.emit({ t: "ftue", step: f.step });
    }
  }
  /** Шаг n обучения выполнен? Смотрит только на свой шаг: очередь держит advanceFtue. */
  private ftuePassed(n: number): boolean {
    const s = this.s, f = s.ftue, fixed = s.manor.done.length, sold = s.stats.orders >= 1 || fixed >= 1;
    switch (n) {
      // Кто сдал заказ или починил крыльцо, первые шаги уже прошёл, даже если счётчик слияний в сохранении испорчен.
      case 1: return s.stats.merges >= 1 || sold;
      case 2: return sold || B.ftue.orders[0]!.items.every((id) => s.collection.found.includes(id));
      case 3: return sold;
      case 4: return fixed >= 1;
      case 5: return this.ftueTapsLeft() === 0 && this.ftueOrderReady();
      // Открывать нечего — урок не нужен: без этого шаг не прошёл бы никогда.
      case 6: return s.stats.webs + s.stats.crates > f.mark || !s.board.some((c) => c.s === CellState.Web || c.s === CellState.Crate);
      default: return s.manor.done.length >= 2;
    }
  }
  /** Шаг обучения, который идёт сейчас: 1…FTUE_STEPS, после обучения — 0. */
  ftueNow(): number { return this.s.ftue.done ? 0 : this.s.ftue.step + 1; }
  /** Сколько раз ещё нажать на ящик на шаге про ящик и энергию. */
  ftueTapsLeft(): number { return Math.max(0, B.ftue.genTaps - (this.s.stats.taps - this.s.ftue.mark)); }
  /** Заказ, ради которого шаг 5 собирает предмет, уже можно сдать — или он сдан. */
  private ftueOrderReady(): boolean {
    const o = this.s.orders.find((x) => x.id === this.s.ftue.order);
    return !o || !!this.orderCells(o);
  }
  /**
   * Вступление — только нетронутой игре: ни слияния, ни ремонта, ни нажатия на ящик, ни сданного заказа. Игроку прежней
   * версии, который успел хоть что-то сделать, оно не показывается.
   */
  get introDue(): boolean { const s = this.s; return !s.stats.merges && !s.manor.done.length && !s.stats.taps && !s.stats.orders && !s.ftue.tips.includes("intro"); }
  /** Вступление показано и закрыто: второй раз его не будет, даже если игрок ничего не успел сделать. */
  introSeen() { if (!this.s.ftue.tips.includes("intro")) { this.s.ftue.tips.push("intro"); this.commit(false); } }
  /** Подсказка после обучения показывается один раз: true — её ещё не было, и теперь она отмечена. */
  tipOnce(id: string): boolean {
    const tips = this.s.ftue.tips;
    // Про луч маяка говорим и в обучении: первый выстрел приходит прямо в нём.
    if ((!this.s.ftue.done && id !== "beam") || tips.includes(id)) return false;
    tips.push(id);
    this.commit(false); // подсказку показала игра: ходом это не считается
    return true;
  }
  /** Свободных клеток на открытом поле. */
  freeCells(): number { return this.s.board.reduce((n, c) => n + (c.s === CellState.Open && !c.p ? 1 : 0), 0); }

  // ───────── коллекция ─────────

  private found(id: string): boolean {
    if (!isChainItem(id) || this.s.collection.found.includes(id)) return false;
    this.s.collection.found.push(id);
    this.emit({ t: "collection", id });
    return true;
  }
  /** Сколько кристаллов дадут за эти находки. */
  collectionGems(ids: string[]): number { return ids.reduce((n, id) => n + B.collection.gems[parseItem(id).level - 1]!, 0); }
  claimCollection(id: string): boolean {
    const c = this.s.collection;
    if (!c.found.includes(id) || c.claimed.includes(id)) return false;
    c.claimed.push(id);
    this.earn("gems", this.collectionGems([id]), "collection");
    this.emit({ t: "collection", id });
    this.commit();
    return true;
  }
  /** Альбом: сколько предметов цепочки найдено из скольких («5/8» в книге коллекций). */
  chainProgress(chain: string): { found: number; total: number } {
    const total = B.chains[chain]?.levels ?? 0;
    return { found: this.s.collection.found.filter((id) => parseItem(id).chain === chain).length, total };
  }
  /** Цепочки, собранные целиком, за которые награда ещё не взята. */
  albumChains(): string[] {
    return Object.keys(B.chains).filter((c) => !this.s.collection.chains.includes(c) && this.chainDone(c));
  }
  private chainDone(chain: string): boolean {
    const p = this.chainProgress(chain);
    return p.total > 0 && p.found >= p.total;
  }
  /** Награда за цепочку, собранную целиком: один раз. */
  claimChain(chain: string): boolean {
    const c = this.s.collection;
    if (c.chains.includes(chain) || !this.chainDone(chain) || !this.fits(B.collection.chain)) return false;
    c.chains.push(chain);
    this.grant(B.collection.chain, "album");
    this.emit({ t: "album", chain, reward: B.collection.chain });
    this.commit();
    return true;
  }
  /** Все цепочки собраны, а награда за альбом ещё не взята. */
  albumReady(): boolean {
    return !this.s.collection.album && Object.keys(B.chains).every((c) => this.chainDone(c));
  }
  /** Награда за весь альбом: один раз. */
  claimAlbum(): boolean {
    if (!this.albumReady() || !this.fits(B.collection.album)) return false;
    this.s.collection.album = true;
    this.grant(B.collection.album, "album");
    this.emit({ t: "album", chain: null, reward: B.collection.album });
    this.commit();
    return true;
  }

  // ───────── энергия, ежедневное, магазин ─────────

  energyGemPrice(): number {
    const p = B.energy.gemPrices;
    return p[Math.min(this.s.daily.gemEnergyBuys, p.length - 1)]!;
  }
  /** Влезет ли пополнение целиком: частично не продаём и ролик зря не показываем. */
  energyFits(n: number): boolean { return this.s.wallet.energy + n <= B.energy.hardCap; }
  /**
   * Запас почти полон: энергию за кристаллы не продаём. Выше обычного запаса она не копится сама, и купленное
   * впрок съело бы то, что пришло бы бесплатно. Порог — energy.gemGuard, и в любом случае покупка должна поместиться.
   */
  energyGemGuard(): boolean { return this.s.wallet.energy >= B.energy.gemGuard || !this.energyFits(B.energy.gemAmount); }
  buyEnergy(): boolean {
    this.tick();
    if (this.energyGemGuard()) return false;
    if (!this.spend("gems", this.energyGemPrice(), "energy")) return false;
    this.s.daily.gemEnergyBuys++;
    this.earn("energy", B.energy.gemAmount, "gems");
    this.commit();
    return true;
  }
  rewardedEnergyLeft(): number { return Math.max(0, B.energy.rewardedPerDay - this.s.daily.rewardedEnergy); }
  /** owed — ролик уже досмотрен: награда положена, даже если, пока он открывался, последнюю за день взяли другим. */
  rewardedEnergy(owed = false): boolean {
    this.tick();
    if (!owed && !this.rewardedEnergyLeft()) return false;
    this.s.daily.rewardedEnergy++;
    this.earn("energy", B.energy.rewardedAmount, "rewarded");
    this.commit();
    return true;
  }
  claimBox(): boolean {
    this.tick();
    if (this.s.daily.boxClaimed || !this.fits(B.dailyBox)) return false;
    this.s.daily.boxClaimed = true;
    this.grant(B.dailyBox, "daily_box");
    this.emit({ t: "daily" });
    this.commit();
    return true;
  }
  /** day — день, когда начали ролик: если он закончился после полуночи, награда всё равно положена. */
  doubleBox(day = this.s.daily.day): boolean {
    const d = this.s.daily;
    if (day === d.day) {
      if (!d.boxClaimed || d.boxDoubled) return false;
      d.boxDoubled = true;
    }
    this.grant(B.dailyBox, "daily_box_x2");
    this.emit({ t: "daily" });
    this.commit();
    return true;
  }
  /** Сколько подарков недели уже взято. После финала неделя на следующий день начинается заново: подарок есть каждый день. */
  calendarTaken(): number {
    const c = this.s.calendar;
    return c.claimed >= B.calendar.length && this.guestsOpen() && c.lastDay < dayKey(this.now) ? 0 : c.claimed;
  }
  calendarReady(): boolean { return this.calendarTaken() < B.calendar.length && this.s.calendar.lastDay < dayKey(this.now); }
  claimCalendar(): Reward | null {
    this.tick();
    if (!this.calendarReady()) return null;
    const k = this.calendarTaken(), r = B.calendar[k]!;
    if (!this.fits(r)) return null;
    this.s.calendar.claimed = k + 1;
    this.s.calendar.lastDay = dayKey(this.now);
    this.grant(r, "calendar");
    this.emit({ t: "daily" });
    this.commit();
    return r;
  }

  private rollOffers() {
    const S = B.shop, chains = this.openChains();
    const offers = this.s.daily.offers = [] as SaveData["daily"]["offers"];
    for (let tries = 0; offers.length < S.offers && tries < 60; tries++) {
      const chain = this.rng.pick(chains);
      const level = Math.min(this.rng.int(S.offerLevels[0]!, S.offerLevels[1]!), this.levelCap() + 1, B.chains[chain]!.levels);
      const item = `${chain}.${level}`;
      if (offers.some((o) => o.item === item)) continue;
      const gems = S.offerGems[level - 1]!;
      offers.push(gems ? { item, cur: "gems", price: gems, sold: false }
        : { item, cur: "coins", price: S.offerCoinsPerLevel[level - 1]!, sold: false });
    }
  }
  buyOffer(k: number): boolean {
    this.tick();
    const o = this.s.daily.offers[k];
    if (!o || o.sold || !this.spend(o.cur, o.price, "shop")) return false;
    o.sold = true;
    this.clearUndo();
    this.give(this.make(o.item));
    this.emit({ t: "daily" });
    this.commit();
    return true;
  }
  /** Первое обновление за день — за ролик, дальше за монеты. */
  refreshOffers(how: "ad" | "coins"): boolean {
    this.tick();
    if (how === "ad" ? this.s.daily.shopRefreshes > 0 : !this.spend("coins", B.shop.refreshCoins, "shop_refresh")) return false;
    this.clearUndo();
    this.s.daily.shopRefreshes++;
    this.rollOffers();
    this.emit({ t: "daily" });
    this.commit();
    return true;
  }

  starterLeft(): number {
    const p = this.s.purchases;
    if (p.starter || !p.starterOfferAt) return 0;
    return Math.max(0, p.starterOfferAt + B.shop.products.starter!.offerHours! * 3600 * SEC - this.now);
  }
  /** Выдать покупку. Один токен выдаётся один раз, даже если площадка вернёт его снова. */
  applyPurchase(p: Purchase): boolean {
    const cfg = B.shop.products[p.productId];
    const seen = this.s.purchases.processed;
    if (!cfg || seen.includes(p.token)) return false;
    seen.push(p.token);
    if (seen.length > 1000) seen.splice(0, seen.length - 1000); // помним дольше журнала, иначе сверка копий выдаст старое снова
    const log = this.s.purchases.log;
    log.push({ productId: p.productId, token: p.token });
    if (log.length > 200) log.splice(0, log.length - 200);
    this.grant(cfg.gives, "iap");
    // Любая покупка отключает рекламу между делами.
    this.s.purchases.noAds = true;
    if (p.productId === "starter") this.s.purchases.starter = true;
    this.emit({ t: "daily" });
    this.commit();
    return true;
  }

  // ───────── подсказка ─────────

  /**
   * Пара для мерджа; паутина в приоритете, она открывает поле.
   * safe — только пары, после которых заказам хватит того, что они просят: игра сама не зовёт слить нужное.
   * where — куда кладём: только на открытую клетку или только в паутину (так ведут шаги обучения).
   */
  hint(safe = false, where?: typeof CellState.Open | typeof CellState.Web): [number, number] | null {
    const board = this.s.board, open = CellState.Open, web = CellState.Web, crate = CellState.Crate;
    // Одинаковые фишки одного уровня собираются в списки; списки идут в порядке своей первой клетки.
    const first = new Map<string, number>(), lists = new Map<string, number[]>();
    for (let i = 0; i < board.length; i++) {
      const c = board[i]!, p = c.p;
      if (!p || p.bubbleUntil || (c.s !== open && c.s !== web)) continue;
      // Уровень выше первого бывает только у генераторов.
      const key = (p.lvl ?? 1) > 1 ? p.id + ":" + p.lvl : p.id, f = first.get(key);
      if (f === undefined) { first.set(key, i); continue; }
      const list = lists.get(key);
      if (list) list.push(i); else lists.set(key, [f, i]);
    }
    if (!lists.size) return null;
    const done = this.s.ftue.done;
    let best: [number, number] | null = null, score = -1;
    for (const list of [...lists.values()].sort((x, y) => x[0]! - y[0]!)) {
      // В списке фишки одинаковые, и сливаются они все или никакие (сундуки и верх цепочки — никакие): хватает одной
      // проверки. Внутри списка пара годится, если первая фишка лежит на открытой клетке.
      const from = list.find((i) => board[i]!.s === open);
      if (from === undefined || !this.canMerge(from, list[0] === from ? list[1]! : list[0]!)) continue;
      // Сколько таких предметов можно отдать на слияние, чтобы заказам хватило: паутина своих не тратит.
      const id = board[from]!.p!.id, spare = safe ? list.filter((i) => board[i]!.s === open).length - this.asked(id) : 2;
      for (const a of list) for (const b of list) {
        if (a === b || board[a]!.s !== open || spare < (board[b]!.s === open ? 2 : 1) || (where !== undefined && board[b]!.s !== where)) continue;
        const w = board[b]!.s === web ? 10 : 0;
        let v: number;
        if (done) {
          v = w;
          for (const n of neighbours(b)) if (board[n]!.s === crate) v++;
        } else {
          // В обучении ведём по соседним открытым предметам: паутина и ящики подождут.
          v = 20 - Math.hypot((a % COLS) - (b % COLS), Math.floor(a / COLS) - Math.floor(b / COLS)) - w;
          // Урок про паутину: лучше та, рядом с которой ящик, — он откроется тем же слиянием.
          if (where === web && neighbours(b).some((n) => board[n]!.s === crate)) v += COLS + ROWS;
        }
        if (v > score) { score = v; best = [a, b]; }
      }
    }
    return best;
  }
}

function s_max(s: SaveData, t: number) { if (t > s.lastSeenAt) s.lastSeenAt = t; }

/** Гонок ещё не было. */
export const noRace = (): RaceState => ({ n: 0, startAt: 0, endAt: 0, nextAt: 0, par: 0, points: 0, rivals: [], claimed: true });

export function createSave(now: number, seed: number): SaveData {
  return {
    v: SAVE_VERSION, savedAt: now, turns: 0, uidSeq: 0, orderSeq: 0, seed: seed >>> 0,
    player: { level: 1, xp: 0 },
    wallet: { ...B.start },
    energyAt: now, lastSeenAt: now,
    board: [], storage: { slots: B.storage.start, items: [] }, pending: [],
    orders: [], orderCycle: 0,
    manor: { done: [] }, story: { seen: [] },
    collection: { found: [], claimed: [], chains: [], album: false },
    guests: { level: 0 },
    race: noRace(),
    daily: {
      day: "", boxClaimed: false, boxDoubled: false, rewardedEnergy: 0, gemEnergyBuys: 0, bonusOrders: 0,
      nextBonusAt: 0, tasks: [], milestones: 0, shopRefreshes: 0, offers: [],
    },
    calendar: { claimed: 0, lastDay: "" },
    ftue: { step: 0, done: false, v: FTUE_V, mark: 0, order: 0, tips: [] },
    beam: { charge: 0, shots: 0 },
    purchases: { noAds: false, starter: false, starterOfferAt: 0, processed: [], log: [] },
    stats: { firstSeenAt: now, sessions: 0, merges: 0, webs: 0, crates: 0, taps: 0, orders: 0, playSec: 0, interstitials: 0, energyEmpty: 0, chests: 0 },
    settings: { music: true, sfx: true },
  };
}

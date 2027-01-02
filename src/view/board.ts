import { CanvasTextMetrics, Container, Graphics, RenderLayer, Sprite, Text, TextStyle } from "pixi.js";
import { isChainItem, isChest, isGenerator, isTopPiece, parseItem } from "../core/config";
import type { Game } from "../core/game";
import { CELLS, COLS, CellState, ROWS, type GameEvent, type Piece } from "../core/types";
import { tappedAt } from "../ui/dom";
import type { Fx, Pt } from "./fx";
import { GLOW_PAD, type Stage } from "./stage";
import { ease, lerp, tween, type Tween } from "./tween";

type Layout = { x: number; y: number; cell: number; pad: number; w: number; h: number };
/** Обучение: всё закрытое на VEIL ближе к цвету поля, чтобы взгляд держался на центре; потом контраст возвращается за VEIL_OUT_MS. */
const VEIL = 0.22, VEIL_OUT_MS = 350, VEIL_WAIT_MS = 420, SAND = 0xd3bb95;
/** Сколько шагов обучения вуаль лежит: до урока про паутину. */
const VEIL_STEPS = 5;
/** Первое открытие края: один тёплый свет под предметом, столько длится и настолько ярок. */
const REVEAL_MS = 450, REVEAL_ALPHA = 0.8;
/** Отклик предмета: сжатие при нажатии, возврат с мягким отскоком, отметка клетки, куда нельзя, и сближение пары в подсказке. */
const PRESS_MS = 90, PRESS = 0.06, BACK_MS = 180, BACK_OVER = 0.22, DENY_MS = 260, DENY = 0xa8432e, HINT_PULL = 0.08;
/**
 * Возврат с отскоком: ease.back, ослабленный так, чтобы предмет перелетал своё место не дальше cap px, как бы далеко его ни унесли.
 * У кривой 1 + (s + 1)(t − 1)³ + s(t − 1)² перелёт равен 4s³ / 27(s + 1)² пути; s = 1,4 — это ease.back.
 */
const backWithin = (dist: number, cap: number) => {
  const over = (s: number) => (4 * s ** 3) / (27 * (s + 1) ** 2);
  if (over(1.4) * dist <= cap) return ease.back;
  let lo = 0, hi = 1.4;
  for (let i = 0; i < 16; i++) { const s = (lo + hi) / 2; if (over(s) * dist < cap) lo = s; else hi = s; }
  return (t: number) => 1 + (lo + 1) * (t - 1) ** 3 + lo * (t - 1) ** 2;
};

class PieceView extends Container {
  body = new Container();
  shadow: Sprite;
  glow?: Sprite;
  icon: Sprite;
  extra = new Container();
  index = -1;
  move?: Tween;
  pulse?: Tween;
  /** Плашка таймера и цифры на ней. */
  timer?: Container;
  clock?: Text;
  constructor(readonly piece: Piece, st: Stage, public cell: number) {
    super();
    const gen = isGenerator(piece.id), chest = isChest(piece.id);
    this.shadow = st.sprite(st.shadow, 1);
    this.shadow.width = cell * (gen ? 0.95 : 0.8); this.shadow.height = cell * 0.34; this.shadow.position.set(cell * 0.03, cell * 0.33);
    this.icon = st.sprite(st.items.tex(piece.id), cell * (gen ? 1.06 : chest ? 0.98 : 0.94));
    if (isTopPiece(piece.id)) {
      // Верх цепочки: мягкий золотой свет по силуэту, не шире пятой части клетки и не ярче 40 %. Он стоит на месте.
      this.glow = st.sprite(st.items.glow(piece.id), cell * 0.94 * (1 + GLOW_PAD * 2)); this.glow.tint = 0xffae1f; this.glow.alpha = 0.4;
      this.body.addChild(this.glow);
    }
    this.body.addChild(this.icon, this.extra);
    this.addChild(this.shadow, this.body);
  }
}

export interface BoardHooks {
  select(i: number): void;
  tap(i: number, double: boolean): void;
  /** Палец над кнопкой хранилища? outside — предмет уже за полем. p = null — перетаскивание кончилось. */
  overOutside(i: number, p: Pt | null, outside: boolean): boolean;
  dropOutside(i: number): boolean;
  busy(): boolean;
  pick(): void; put(): void; back(): void;
  /** Луч маяка: вспыхнул фонарь (shine) и луч дошёл до клетки (web, crate или up — что он там сделал). */
  beam?(what: "shine" | "web" | "crate" | "up" | "done"): void;
}

export class BoardView {
  root = new Container();
  private tiles = new Graphics();
  private locks = new Container();
  private marks = new Graphics();
  private halo: Sprite;
  /** Свет верхних уровней: рисуется под всеми предметами, чтобы не падать на соседей и их галочки. */
  private glows = new RenderLayer();
  private pieces = new Container();
  private over = new Container();
  /** Вуаль обучения лежит над замками, ящиками и паутиной; предмет в руке — над ней. */
  private veil = new Graphics();
  private held = new Container();
  private veilKey = "";
  private calm: boolean | null = null;
  private calmTween?: Tween;
  private light: Sprite;
  private lightTween?: Tween;
  /** Отметка «сюда нельзя» лежит над ящиками и вуалью, иначе на закрытой клетке её не видно. */
  private deny = new Graphics();
  private denyTween?: Tween;
  /** Шкала луча маяка на верхней кромке поля: фонарь, свет за ним и деления по числу слияний. */
  private gauge = new Graphics();
  private lamp: Sprite; private lampGlow: Sprite;
  private lampTween?: Tween;
  /** Заряд на шкале: деление загорается, когда искра долетела, поэтому он отстаёт от заряда в игре. */
  private charge = 0;
  /** Искры и луч идут по очереди: луч ждёт последнюю искру. */
  private beamLine: Promise<void> = Promise.resolve();
  /** Клетки, которые луч уже открыл в игре, а на экране ещё нет: ящик или паутина ждут, пока он дойдёт. */
  private beamHold = new Map<number, "web" | "crate">();
  /** Предмет, который луч улучшит: прежний вид стоит на месте, новый (по номеру фишки) спрятан до луча. */
  private rising = new Map<number, PieceView>();
  /** Раскладка сменилась: анимации, начатые до неё, своё уже не дорисовывают. */
  private epoch = 0;
  /** Сколько раз луч дошёл до клетки: для проверок. */
  beams = 0;
  /** Выстрел луча ждёт своей очереди или летит. */
  private flying = 0;
  get beaming() { return this.flying > 0; }
  /** Сколько раз поле подчеркнуло первое открытие края. */
  reveals = 0;
  private views = new Map<number, PieceView>();
  private covers = new Map<number, Sprite>();
  private L: Layout = { x: 0, y: 0, cell: 50, pad: 5, w: 0, h: 0 };
  selected = -1;
  private drag: { i: number; v: PieceView; sx: number; sy: number; moved: boolean; lift: number; target: number; out: boolean; id: number } | null = null;
  private lastTap = { i: -1, t: 0 };
  private hover = -1;
  private hintPair: PieceView[] = [];
  private hand: Sprite;
  private handTween?: Tween;
  private tileKey = "";

  constructor(private st: Stage, private fx: Fx, private g: Game, private hit: HTMLElement, private hooks: BoardHooks) {
    this.halo = st.sprite(st.ring, 10); this.halo.tint = 0xf2b84b; this.halo.visible = false;
    this.hand = st.sprite(st.items.tex("hand"), 10); this.hand.visible = false; this.hand.anchor.set(0.22, 0.12);
    this.light = st.sprite(st.soft, 10); this.light.tint = 0xfff3d0; this.light.visible = false;
    this.lampGlow = st.sprite(st.soft, 10); this.lampGlow.tint = 0xffd873; this.lampGlow.alpha = 0;
    this.lamp = st.sprite(st.ui.tex("lights"), 10);
    this.charge = g.s.beam.charge;
    this.root.addChild(this.tiles, this.light, this.locks, this.marks, this.halo, this.glows, this.pieces, this.over, this.veil, this.deny, this.gauge, this.lampGlow, this.lamp, this.held);
    st.board.addChild(this.root);
    st.fx.addChild(this.hand);
    hit.addEventListener("pointerdown", this.down);
    hit.addEventListener("pointermove", this.move);
    hit.addEventListener("pointerup", this.up);
    hit.addEventListener("pointercancel", this.cancel);
    hit.addEventListener("lostpointercapture", this.cancel);
    hit.addEventListener("pointerleave", () => { this.hover = -1; this.drawMarks(); });
  }
  get dragging() { return !!this.drag?.moved; }

  layout(l: Layout) {
    this.abortDrag(); this.stopHint();
    this.lightTween?.cancel(); this.light.visible = false;
    this.denyTween?.cancel(); this.deny.visible = false;
    this.L = l;
    this.root.position.set(l.x, l.y);
    for (const v of this.views.values()) { this.stop(v); v.destroy({ children: true }); }
    this.views.clear();
    this.covers.forEach((c) => c.destroy()); this.covers.clear();
    // Луч в пути дорисовывать не на чем: поле сразу встаёт таким, как в игре.
    this.epoch++; this.beamHold.clear();
    for (const v of this.rising.values()) v.destroy({ children: true });
    this.rising.clear();
    this.charge = this.g.s.beam.charge; this.lampTween?.cancel(); this.lamp.scale.set(1);
    this.tileKey = "";
    this.sync();
    this.drawBeam();
  }
  /** Центр клетки в координатах поля. */
  private at(i: number): Pt { const { cell, pad } = this.L; return { x: pad + (i % COLS + 0.5) * cell, y: pad + (Math.floor(i / COLS) + 0.5) * cell }; }
  /** Центр клетки в координатах фрейма: для частиц и перелётов. */
  global(i: number): Pt { const p = this.at(i); return { x: p.x + this.L.x, y: p.y + this.L.y }; }
  get cell() { return this.L.cell; }
  private indexAt(x: number, y: number): number {
    const { cell, pad } = this.L, c = Math.floor((x - pad) / cell), r = Math.floor((y - pad) / cell);
    return c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : r * COLS + c;
  }

  // ───────── отрисовка ─────────

  /** Приводит картинку к состоянию игры; анимации событий ставятся до него. */
  sync() {
    const { cell } = this.L, seen = new Set<number>();
    this.drawTiles();
    this.drawVeil();
    this.g.s.board.forEach((c, i) => {
      const cover = this.covers.get(i), held = this.beamHold.get(i);
      const want = held ?? (c.s === CellState.Crate ? "crate" : c.s === CellState.Web ? "web" : "");
      if (cover && cover.label !== want) { cover.destroy(); this.covers.delete(i); }
      if (want && !this.covers.has(i)) {
        const s = this.st.sprite(this.st.items.tex(want), cell * (want === "crate" ? 0.96 : 1)); s.label = want;
        const p = this.at(i); s.position.set(p.x, p.y); this.over.addChild(s); this.covers.set(i, s);
      }
      if (!c.p || c.s === CellState.Locked || c.s === CellState.Crate || held === "crate") return;
      seen.add(c.p.uid);
      let v = this.views.get(c.p.uid);
      if (!v) { v = this.create(c.p, i); if (this.rising.has(c.p.uid)) v.visible = false; }
      if (v.index !== i) {
        const p = this.at(i);
        if (v.index >= 0 && this.drag?.v !== v) this.glide(v, p, 150); else if (this.drag?.v !== v) v.position.set(p.x, p.y);
        v.index = i;
      }
      const web = c.s === CellState.Web || held === "web";
      v.icon.tint = web ? 0x9d958c : v.piece.readyAt || (v.piece.opensAt ?? 0) > this.g.now ? 0xa39c94 : 0xffffff;
      v.shadow.visible = !web;
      if (v.glow) v.glow.visible = c.s === CellState.Open && !web && !v.piece.bubbleUntil; // под паутиной и в пузыре предмет ещё не ваш
      v.icon.alpha = web ? 0.72 : 1;
    });
    for (const [uid, v] of this.views) if (!seen.has(uid)) { this.views.delete(uid); this.stop(v); v.destroy({ children: true }); }
    this.drawMarks();
    this.tickTimers();
    this.st.touch();
  }
  private stop(v: PieceView) { v.move?.cancel(); v.pulse?.cancel(); if (this.drag?.v === v) this.drag = null; }
  private create(p: Piece, i: number): PieceView {
    const v = new PieceView(p, this.st, this.L.cell), at = this.at(i);
    v.position.set(at.x, at.y); v.index = i;
    if (p.bubbleUntil) this.addBubble(v);
    this.lay(v); this.views.set(p.uid, v);
    return v;
  }
  private addBubble(v: PieceView) {
    const r = this.L.cell * 0.47, g = new Graphics();
    g.circle(0, 0, r).fill({ color: 0xd9c8ff, alpha: 0.28 }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.85 });
    g.ellipse(-r * 0.4, -r * 0.48, r * 0.26, r * 0.14).fill({ color: 0xffffff, alpha: 0.85 });
    // Дуга блика начинается со своей точки: без moveTo от центра пузыря к ней шла бы прямая черта.
    g.moveTo(r * 0.84 * Math.cos(0.5), r * 0.84 * Math.sin(0.5)).arc(0, 0, r * 0.84, 0.5, 1.5).stroke({ width: 2, color: 0x9fe0dc, alpha: 0.7 });
    v.icon.scale.set(v.icon.scale.x * 0.78); v.shadow.visible = false;
    v.extra.addChild(g);
  }
  private glide(v: PieceView, to: Pt, ms: number, e = ease.out): Tween {
    v.move?.cancel(); v.alpha = 1;
    const x = v.x, y = v.y;
    return (v.move = tween(ms, (k) => { v.position.set(lerp(x, to.x, k), lerp(y, to.y, k)); }, e));
  }
  /** Предмет лежит на поле, выше остальных: его свет — в общем слое под всеми. */
  private lay(v: PieceView) { this.pieces.addChild(v); if (v.glow) this.glows.attach(v.glow); }
  /** Предмет в руке: над полем, и свет идёт вместе с ним. */
  private raise(v: PieceView) { this.held.addChild(v); if (v.glow) this.glows.detach(v.glow); }
  /** Предмет из руки долетел: возвращается в общий слой, под ящики и паутину. */
  private land(v: PieceView, t: Tween) {
    void t.done.then(() => { if (!v.destroyed && v.parent === this.held && this.drag?.v !== v) this.lay(v); });
  }

  private drawTiles() {
    const { cell, pad, w, h } = this.L, b = this.g.s.board;
    const key = cell + ":" + b.map((c) => (c.s === CellState.Locked ? c.z : "-")).join("");
    if (key === this.tileKey) return;
    this.tileKey = key;
    const g = this.tiles.clear(), r = Math.min(14, cell * 0.24);
    g.roundRect(-3, -1, w + 6, h + 6, r + 5).fill({ color: 0x6b4a33, alpha: 0.28 });
    g.roundRect(-3, -3, w + 6, h + 6, r + 5).fill(0x9c6b43);
    g.roundRect(-1.5, -1.5, w + 3, h + 3, r + 3).stroke({ width: 1.5, color: 0xc99a63, alpha: 0.9 });
    g.roundRect(pad - 1.5, pad - 1.5, w - pad * 2 + 3, h - pad * 2 + 3, r).fill(0xd3bb95);
    this.locks.removeChildren().forEach((c) => c.destroy());
    const zones = new Map<number, number[]>();
    b.forEach((c, i) => {
      const x = pad + (i % COLS) * cell, y = pad + Math.floor(i / COLS) * cell, odd = ((i % COLS) + Math.floor(i / COLS)) % 2;
      if (c.s === CellState.Locked) {
        g.roundRect(x + 0.75, y + 0.75, cell - 1.5, cell - 1.5, 7).fill(odd ? 0xb9a68c : 0xc1ae94);
        zones.set(c.z!, [...(zones.get(c.z!) ?? []), i]);
      } else {
        g.roundRect(x + 0.75, y + 0.75, cell - 1.5, cell - 1.5, 7).fill(odd ? 0xe0cbaa : 0xead9be);
      }
    });
    // Один замок на связный кусок зоны: россыпь замков превратила бы поле в шум.
    for (const list of zones.values()) for (const part of clusters(list)) {
      const cx = part.reduce((a, i) => a + (i % COLS), 0) / part.length, cy = part.reduce((a, i) => a + Math.floor(i / COLS), 0) / part.length;
      const mid = part.reduce((a, i) => (Math.hypot((i % COLS) - cx, Math.floor(i / COLS) - cy) < Math.hypot((a % COLS) - cx, Math.floor(a / COLS) - cy) ? i : a));
      const s = this.st.sprite(this.st.items.tex("lock"), cell * 0.62), p = this.at(mid);
      s.position.set(p.x, p.y); s.alpha = 0.9; this.locks.addChild(s);
    }
  }

  /**
   * Пока идёт обучение, закрытые зоны, ящики и паутина приглушены: одна вуаль цвета поля, замки под ней читаются.
   * Обучение кончилось — контраст возвращается плавно и только когда поле на экране, иначе игрок этого не увидит.
   */
  private drawVeil() {
    // С урока про паутину вуали нет: приглушать то, чему учим, незачем.
    const { cell, pad } = this.L, b = this.g.s.board, f = this.g.s.ftue, on = !f.done && f.step < VEIL_STEPS, v = this.veil;
    if (on || this.calm === null) { this.calmTween?.cancel(); this.calm = on; v.alpha = on ? VEIL : 0; v.visible = on; }
    else if (this.calm && this.st.board.visible) {
      this.calm = false;
      this.calmTween = tween(VEIL_OUT_MS, (k) => { v.alpha = VEIL * (1 - k); v.visible = k < 1; }, ease.inOut, VEIL_WAIT_MS);
    }
    const key = v.visible ? cell + ":" + b.map((c) => (c.s === CellState.Open ? "-" : "x")).join("") : "";
    if (key === this.veilKey) return;
    this.veilKey = key;
    v.clear();
    if (!key.includes("x")) return;
    b.forEach((c, i) => { if (c.s !== CellState.Open) v.rect(pad + (i % COLS) * cell, pad + Math.floor(i / COLS) * cell, cell, cell); });
    v.fill(SAND);
    this.st.touch();
  }

  drawMarks() {
    const g = this.marks.clear(), { cell, pad } = this.L, b = this.g.s.board;
    const box = (i: number) => [pad + (i % COLS) * cell + 1.5, pad + Math.floor(i / COLS) * cell + 1.5, cell - 3, cell - 3, 7] as const;
    if (this.hover >= 0 && !this.drag && b[this.hover]?.s !== CellState.Locked) g.roundRect(...box(this.hover)).fill({ color: 0xffffff, alpha: 0.28 });
    const sel = this.selected;
    if (sel >= 0 && b[sel]?.p && b[sel]!.s === CellState.Open) g.roundRect(...box(sel)).fill({ color: 0xfff1cf, alpha: 0.75 }).stroke({ width: 2.5, color: 0xf2b84b });
    else this.selected = -1;
    const wanted = this.g.wanted();
    for (const v of this.views.values()) {
      const old = v.extra.getChildByLabel("check"), need = b[v.index]?.s === CellState.Open && !v.piece.bubbleUntil && wanted.has(v.piece.id);
      if (need && !old) {
        const s = this.st.sprite(this.st.ui.tex("check"), cell * 0.36); s.label = "check"; s.position.set(cell * 0.31, cell * 0.31); v.extra.addChild(s);
      } else if (!need && old) old.destroy();
    }
    this.st.touch();
  }

  /** Сколько осталось, словами игры: приложение подставляет свой формат. */
  timeText: (ms: number) => string = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  /**
   * Таймеры перезарядки, сундуков и пузырей: цифры на плашке у нижнего края клетки. Вызывается раз в
   * секунду. Цифры не мельче 14 px; ширина плашки считается по нулям, чтобы она не дёргалась каждую секунду.
   */
  tickTimers() {
    const now = this.g.now, { cell } = this.L, size = Math.round(Math.max(14, Math.min(22, cell * 0.28)));
    for (const v of this.views.values()) {
      const p = v.piece;
      const left = p.readyAt ? p.readyAt - now : (p.opensAt ?? 0) > now ? p.opensAt! - now : p.bubbleUntil ? p.bubbleUntil - now : 0;
      if (left <= 0) { if (v.timer) { v.timer.destroy({ children: true }); v.timer = v.clock = undefined; this.st.touch(); } continue; }
      const text = this.timeText(left);
      if (v.clock?.text === text) continue;
      const long = v.clock?.text.length !== text.length;
      if (!v.timer || !v.clock) {
        v.timer = v.extra.addChild(new Container()); v.timer.label = "timer";
        v.timer.addChild(new Graphics());
        v.clock = v.timer.addChild(new Text({ text, resolution: 3, style: new TextStyle({ fontFamily: "Nunito Variable, Nunito, sans-serif", fontWeight: "900", fontSize: size, fill: 0x3b2a1e }) }));
        v.clock.anchor.set(0.5);
      }
      v.clock.text = text;
      if (long) {
        // На мелкой клетке «12:34» шире самой клетки: буквы и поля ставим теснее.
        const tight = text.length > 4 && cell < 56;
        v.clock.style.letterSpacing = tight ? -1 : 0;
        const w = CanvasTextMetrics.measureText(text.replace(/\d/g, "0"), v.clock.style).width + (tight ? 3 : 9), h = size + 4;
        (v.timer.getChildAt(0) as Graphics).clear().roundRect(-w / 2, -h / 2, w, h, tight ? 6 : h / 2).fill({ color: 0xfff8ec, alpha: 0.96 }).stroke({ width: 1.5, color: 0x4a3326 });
        v.timer.scale.set(Math.min(1, cell / (w + 1.5))); // запас на невозможное: часы и минуты шире клетки
        v.timer.position.set(0, cell / 2 - h / 2 - 1);
      }
      this.st.touch();
    }
  }

  // ───────── события игры ─────────

  handle(e: GameEvent) {
    const cell = this.L.cell;
    switch (e.t) {
      case "spawn": case "place": {
        const to = e.t === "spawn" ? e.to : e.index;
        if (e.t === "place") { const old = this.views.get(e.piece.uid); if (old) { this.views.delete(e.piece.uid); this.stop(old); old.destroy({ children: true }); } }
        const v = this.create(e.piece, to), p = this.at(to);
        const from = e.t === "spawn" ? this.at(e.from) : e.how === "chest" && this.chestAt ? this.chestAt : { x: p.x, y: p.y - cell * 0.5 };
        if (e.t === "spawn") { const gv = [...this.views.values()].find((x) => x.index === e.from); if (gv) this.kick(gv); }
        const h = e.t === "spawn" || e.how === "chest" ? cell * 0.9 : 0;
        v.position.set(from.x, from.y);
        this.lay(v);
        if (this.st.reduced) { this.appear(v, p); break; }
        v.move = tween(250, (k) => {
          const a = Math.min(1, k / 0.72), land = k > 0.72 ? (k - 0.72) / 0.28 : 0;
          v.position.set(lerp(from.x, p.x, ease.out(a)), lerp(from.y, p.y, a) - Math.sin(Math.PI * a) * h);
          const sq = Math.sin(Math.PI * land) * 0.14;
          v.body.scale.set(lerp(0.5, 1, a) + sq, lerp(0.5, 1, a) - sq);
        }, ease.linear);
        break;
      }
      case "merge": {
        const p = this.at(e.to), gp = this.global(e.to);
        this.revealed = false;
        // Старые фишки доживают на слое эффектов, новая появляется следом.
        for (const v of [...this.views.values()]) if (v.index === e.from || v.index === e.to) {
          this.views.delete(v.piece.uid); this.stop(v);
          const x = v.x, y = v.y;
          tween(80, (k) => { v.position.set(lerp(x, p.x, k), lerp(y, p.y, k)); v.body.scale.set(lerp(1, 0.85, k)); }, ease.in).done.then(() => v.destroy({ children: true }));
        }
        const v = this.create(e.piece, e.to);
        v.visible = false;
        if (this.st.reduced) this.appear(v, p, 78);
        else v.move = tween(170, (k) => { v.visible = true; v.body.scale.set(k * (e.top ? 1.04 : 1), k); }, ease.pop, 78);
        const chain = isChainItem(e.piece.id) ? parseItem(e.piece.id).chain : "tools";
        tween(1, () => {}, ease.linear, 78).done.then(() => {
          this.fx.merge(gp, cell, chain, e.top);
          if (e.isNew) this.fx.label(this.newText(), { x: gp.x, y: gp.y - cell * 0.5 }, cell * 0.34);
        });
        break;
      }
      case "cell": {
        const c = this.covers.get(e.index); if (c) { c.destroy(); this.covers.delete(e.index); }
        if (e.how === "crate") this.fx.chips(this.global(e.index), cell);
        // Поле впервые расширилось: один мягкий свет на открытой клетке. Паутина и ящик за одно слияние — один свет, не два.
        if (e.first && !this.revealed) { this.revealed = true; this.reveal(e.index); }
        this.drawVeil();
        break;
      }
      case "remove": {
        this.chestAt = e.how === "open" ? this.at(e.index) : null;
        if (e.how === "pop") this.fx.pop(this.global(e.index), cell);
        break;
      }
      case "bubble": {
        const v = this.create(e.piece, e.index);
        if (this.st.reduced) { this.appear(v, this.at(e.index), 200); break; }
        v.move = tween(260, (k) => v.body.scale.set(k), ease.pop, 200); v.body.scale.set(0);
        break;
      }
      case "gen": {
        const v = this.views.get(e.piece.uid);
        if (v && (e.state !== "empty" || e.piece.charges)) this.kick(v);
        if (v && e.state === "ready") this.fx.flash(this.global(e.index), cell, 0xc9f0cf);
        break;
      }
      case "beam": {
        if (e.phase === "charge") {
          // Искра летит от слияния в фонарь; деление загорается, когда она долетела.
          const at = this.epoch, charge = e.charge;
          this.beamLine = Promise.all([this.beamLine, this.fx.spark(this.global(e.from), this.beamAt(), cell * 0.36, 90)]).then(() => {
            if (at !== this.epoch) return;
            // Луч уже выстрелил этим же слиянием — шкала покажет полный заряд до самого выстрела.
            this.charge = charge; this.blink();
          });
          break;
        }
        // Игра клетку уже открыла, а на экране её откроет луч: ящик, паутина или прежний предмет ждут его.
        if (e.how === "up") { const old = [...this.views.values()].find((v) => v.index === e.index); if (old && e.piece) { this.views.delete(old.piece.uid); this.stop(old); this.rising.set(e.piece.uid, old); } }
        else this.beamHold.set(e.index, e.how);
        const at = this.epoch, over = () => { this.flying--; this.hooks.beam?.("done"); };
        // Выстрел в пути, пока не погас луч: в это время рука обучения ждёт. Луч погас (или дорисовывать его стало не на
        // чем — экран повернули) — теперь о нём можно сказать, не закрывая его самого.
        this.flying++;
        this.beamLine = this.beamLine.then(() => (at === this.epoch ? this.shoot(e.index, e.how, e.piece?.uid ?? -1) : undefined)).then(over, over);
        break;
      }
      case "swap": case "move": case "reject": break;
    }
  }

  // ───────── луч маяка ─────────

  /** Где лежит шкала: фонарь на границе клеток, чтобы закрывать только их углы; у края экрана (телефон на боку) опускается. */
  private beamBox() {
    const { cell, pad, y } = this.L, h = Math.round(Math.max(8, Math.min(14, cell * 0.2))), lamp = Math.round(Math.max(20, Math.min(32, cell * 0.44)));
    const x = pad + cell * 2, w = cell * 3, cy = Math.max((pad - 4.5) / 2, 1 - y + h / 2);
    return { x, w, cy, h, lamp, ly: Math.max(cy + lamp * 0.14, 1 - y + lamp / 2) };
  }
  /** Фонарь маяка в координатах фрейма: сюда летят искры, отсюда идёт луч. */
  beamAt(): Pt { const b = this.beamBox(); return { x: this.L.x + b.x, y: this.L.y + b.ly }; }
  /** Вся шкала в координатах фрейма: для подсветки и проверок. */
  beamRect() { const b = this.beamBox(); return { x: this.L.x + b.x - b.lamp / 2, y: this.L.y + b.ly - b.lamp / 2, w: b.w + b.lamp / 2, h: b.lamp }; }
  /** Заряд, который показывает шкала. */
  get beamShown() { return this.charge; }
  private drawBeam() {
    const g = this.gauge.clear(), { x, w, cy, h, lamp, ly } = this.beamBox(), n = this.g.beamNeed, k = Math.min(1, this.charge / n);
    const x0 = x + lamp * 0.34, seg = (w - lamp * 0.34 - 3) / n;
    g.roundRect(x, cy - h / 2, w, h, h / 2).fill(0x4a3326).stroke({ width: 1.5, color: 0xc99a63 });
    for (let i = 0; i < n; i++) g.roundRect(x0 + i * seg + 1, cy - h / 2 + 2.5, seg - 2, h - 5, (h - 5) / 2).fill(i < this.charge ? 0xffc94a : 0x7a5a3f);
    this.lamp.position.set(x, ly); this.lamp.width = this.lamp.height = lamp;
    // Чем полнее шкала, тем ярче свет за фонарём.
    this.lampGlow.position.set(x, ly); this.lampGlow.width = this.lampGlow.height = lamp * (1.5 + k); this.lampGlow.alpha = this.charge ? 0.3 + 0.5 * k : 0;
    this.st.touch();
  }
  /** Искра долетела: фонарь коротко отзывается. */
  private blink() {
    this.lampTween?.cancel(); this.drawBeam(); // размер фонаря снова обычный: прежний отклик мог не закончиться
    if (this.st.reduced) return;
    const base = this.lamp.scale.x;
    this.lampTween = tween(200, (k) => this.lamp.scale.set(base * (1 + 0.16 * Math.sin(Math.PI * k))), ease.linear);
  }
  /** Выстрел: фонарь вспыхивает, луч идёт к клетке, и только когда он дошёл, паутина или ящик исчезают, а предмет становится лучше. */
  private shoot(i: number, how: "web" | "crate" | "up", uid: number): Promise<void> {
    const cell = this.L.cell, at = this.epoch;
    this.charge = this.g.beamNeed; this.drawBeam();
    this.hooks.beam?.("shine");
    this.fx.flash(this.beamAt(), cell * 0.9, 0xffe2a0);
    return this.fx.beam(this.beamAt(), this.global(i), cell, () => {
      if (at !== this.epoch) return;
      this.beams++;
      this.charge = this.g.s.beam.charge; this.drawBeam();
      if (this.beamHold.delete(i)) {
        const c = this.covers.get(i); if (c) { c.destroy(); this.covers.delete(i); }
        if (how === "crate") this.fx.chips(this.global(i), cell);
      }
      this.rise(uid);
      this.hooks.beam?.(how);
      this.sync();
    });
  }
  /** Луч дошёл до предмета: прежний уходит, улучшенный появляется на его месте. */
  private rise(uid: number) {
    const old = this.rising.get(uid); if (!old) return;
    this.rising.delete(uid); old.destroy({ children: true });
    const v = this.views.get(uid); if (!v) return;
    v.visible = true;
    if (this.st.reduced) return;
    v.move?.cancel(); v.move = tween(170, (k) => v.body.scale.set(k), ease.pop);
  }
  private chestAt: Pt | null = null;
  private revealed = false;
  /** Свет лежит на плитках под предметом и чуть шире клетки: без частиц, не на весь экран; при «меньше движения» не растёт. */
  private reveal(i: number) {
    const s = this.light, p = this.at(i), cell = this.L.cell;
    this.reveals++;
    this.lightTween?.cancel();
    s.position.set(p.x, p.y); s.alpha = 0; s.visible = true;
    this.lightTween = tween(REVEAL_MS, (v) => {
      s.width = s.height = cell * (this.st.reduced ? 2.1 : lerp(1.6, 2.4, ease.out(v)));
      s.alpha = REVEAL_ALPHA * (v < 0.15 ? v / 0.15 : 1 - (v - 0.15) / 0.85);
      s.visible = v < 1;
    }, ease.linear);
  }
  newText: () => string = () => "";
  /** «Меньше движения»: предмет проявляется на своём месте, без дуги и отскока. */
  private appear(v: PieceView, p: Pt, delay = 0) {
    v.position.set(p.x, p.y); v.alpha = 0;
    v.move = tween(120, (k) => { v.visible = true; v.alpha = k; }, ease.out, delay);
  }
  private kick(v: PieceView) {
    if (this.st.reduced) return;
    v.pulse?.finish();
    v.pulse = tween(130, (k) => { const s = Math.sin(Math.PI * k) * 0.1; v.body.scale.set(1 + s, 1 - s); }, ease.linear);
  }

  // ───────── ввод ─────────

  /** Точка касания в координатах поля. Фрейм бывает увеличен, поэтому делим на его масштаб. */
  private local(e: PointerEvent): Pt { const r = this.hit.getBoundingClientRect(), k = r.width / this.hit.offsetWidth || 1; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; }
  private down = (e: PointerEvent) => {
    if (e.button || this.drag || this.hooks.busy()) return;
    const p = this.local(e), i = this.indexAt(p.x, p.y), c = this.g.cell(i);
    this.stopHint(); this.stopHand();
    if (!c || c.s === CellState.Locked || c.s === CellState.Crate || !c.p) { this.select(-1); if (c && c.s !== CellState.Open) this.hooks.select(i); return; }
    if (c.s === CellState.Web) { this.select(-1); this.hooks.select(i); return; }
    this.rise(c.p.uid); // луч до предмета ещё не дошёл, а игрок его уже берёт
    const v = this.views.get(c.p.uid);
    if (!v) return;
    this.hit.setPointerCapture(e.pointerId);
    v.move?.finish(); v.pulse?.finish();
    this.lay(v);
    this.drag = { i, v, sx: p.x, sy: p.y, moved: false, lift: e.pointerType === "mouse" ? 6 : 40, target: -1, out: false, id: e.pointerId };
    this.select(i);
    // Нажатие: лёгкое сжатие и возврат за 90 мс. Доигрывает само, даже если палец уже убрали.
    v.pulse = this.st.reduced ? undefined : tween(PRESS_MS, (k) => v.body.scale.set(1 - PRESS * Math.sin(Math.PI * k)), ease.linear);
  };
  private move = (e: PointerEvent) => {
    const p = this.local(e), d = this.drag;
    if (!d) {
      if (e.pointerType === "mouse") { const h = this.indexAt(p.x, p.y); if (h !== this.hover) { this.hover = h; this.drawMarks(); } }
      return;
    }
    if (e.pointerId !== d.id) return;
    // Пока предмет в руке, подсветки под курсором нет, но место курсора помним: иначе после броска светилась бы старая клетка.
    if (e.pointerType === "mouse") this.hover = this.indexAt(p.x, p.y);
    if (!d.moved) {
      if (Math.hypot(p.x - d.sx, p.y - d.sy) < 7) return;
      if (d.v.piece.bubbleUntil) return;
      d.moved = true;
      this.raise(d.v);
      this.hooks.pick();
      d.v.pulse?.finish();
      const v = d.v;
      v.pulse = tween(90, (k) => { v.body.scale.set(lerp(1, 1.13, k)); v.shadow.alpha = lerp(1, 0.6, k); }, ease.out);
    }
    // Предмет идёт над пальцем; тень остаётся ниже и показывает высоту.
    let x = p.x, y = p.y - d.lift;
    const { cell } = this.L;
    let target = this.indexAt(x, y), magnet = -1, best = cell * 0.6;
    for (let k = 0; k < CELLS; k++) {
      if (k === d.i) continue;
      const q = this.at(k), dist = Math.hypot(q.x - x, q.y - y);
      if (dist < best && this.g.canMerge(d.i, k)) { best = dist; magnet = k; }
    }
    if (magnet >= 0) { const q = this.at(magnet); target = magnet; x = lerp(x, q.x, 0.45); y = lerp(y, q.y, 0.45); }
    d.v.position.set(x, y);
    d.v.shadow.y = cell * 0.33 + d.lift * 0.35;
    // Палец на кнопке хранилища важнее клетки: предмет висит на 40 px выше и иначе всегда попадал бы в нижний ряд.
    d.out = this.hooks.overOutside(d.i, { x: p.x + this.L.x, y: p.y + this.L.y }, target < 0);
    if (d.out) { target = magnet = -1; d.v.position.set(p.x, p.y - d.lift); }
    if (d.target !== target) { this.growTarget(d.target, false); d.target = target; this.growTarget(magnet, true); }
    this.halo.visible = target >= 0 && target !== d.i && (magnet >= 0 || this.canPlace(target));
    if (this.halo.visible) { const q = this.at(target); this.halo.position.set(q.x, q.y); this.halo.width = this.halo.height = cell * (magnet >= 0 ? 1.12 : 0.9); this.halo.alpha = magnet >= 0 ? 0.95 : 0.35; }
    this.st.touch();
  };
  private canPlace(i: number) { const c = this.g.cell(i); return c?.s === CellState.Open && !c.p?.bubbleUntil; }
  private growTarget(i: number, on: boolean) {
    const uid = this.g.cell(i)?.p?.uid, v = uid === undefined ? undefined : this.views.get(uid);
    if (!v || v === this.drag?.v) return;
    v.pulse?.cancel();
    const from = v.body.scale.x;
    v.pulse = tween(90, (k) => v.body.scale.set(lerp(from, on ? 1.08 : 1, k)), ease.out);
  }
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    this.halo.visible = false;
    this.growTarget(d.target, false);
    if (!d.moved) {
      const t = tappedAt(e), dbl = this.lastTap.i === d.i && t - this.lastTap.t < 380;
      this.lastTap = { i: dbl ? -1 : d.i, t };
      this.st.touch();
      this.hooks.tap(d.i, dbl);
      return;
    }
    const lifted = d.v.body.scale.x;
    d.v.pulse?.cancel(); d.v.body.scale.set(1); d.v.shadow.alpha = 1; d.v.shadow.y = this.L.cell * 0.33;
    this.hooks.overOutside(-1, null, false);
    if (d.out && this.hooks.dropOutside(d.i)) return;
    const merge = d.target >= 0 && this.g.canMerge(d.i, d.target);
    const r = d.target < 0 || d.target === d.i ? "reject" : this.g.drop(d.i, d.target);
    if (r === "reject") {
      // Предмет вернулся: мягкий отскок за 180 мс, не дальше пятой части клетки за своё место.
      // Клетка, куда нельзя, коротко отмечается; поле и соседи не двигаются.
      if (d.target >= 0 && d.target !== d.i) this.refuse(d.target);
      const home = this.at(d.i);
      this.land(d.v, this.glide(d.v, home, BACK_MS, this.st.reduced ? ease.out : backWithin(Math.hypot(d.v.x - home.x, d.v.y - home.y), this.L.cell * BACK_OVER)));
      this.settle(d.v, lifted, BACK_MS);
      this.hooks.back();
    } else {
      if (!merge) { this.hooks.put(); this.land(d.v, this.glide(d.v, this.at(d.target), 110)); this.settle(d.v, lifted, 110); }
      this.select(d.target);
    }
  };
  /** Предмет опускается из руки: размер возвращается вместе с полётом, а не скачком. */
  private settle(v: PieceView, from: number, ms: number) {
    if (this.st.reduced || from <= 1) return;
    v.body.scale.set(from);
    v.pulse = tween(ms, (k) => v.body.scale.set(lerp(from, 1, k)), ease.out);
  }
  /** Сюда нельзя: рамка на клетке гаснет за 260 мс. Только прозрачность, поэтому работает и при «меньше движения». */
  private refuse(i: number) {
    const { cell, pad } = this.L, g = this.deny.clear();
    g.roundRect(pad + (i % COLS) * cell + 1.5, pad + Math.floor(i / COLS) * cell + 1.5, cell - 3, cell - 3, 7).fill({ color: DENY, alpha: 0.14 }).stroke({ width: 2.5, color: DENY, alpha: 0.85 });
    this.denyTween?.cancel();
    g.alpha = 1; g.visible = true;
    this.denyTween = tween(DENY_MS, (k) => { g.alpha = 1 - k; g.visible = k < 1; }, ease.in);
  }
  private cancel = (e: PointerEvent) => { if (this.drag?.id === e.pointerId) this.abortDrag(); };
  /** Поворот экрана, реклама, потеря фокуса: предмет возвращается на место. */
  abortDrag() {
    const d = this.drag; if (!d) return;
    this.drag = null; this.halo.visible = false; this.growTarget(d.target, false); this.hooks.overOutside(-1, null, false);
    d.v.pulse?.cancel(); d.v.body.scale.set(1); d.v.shadow.alpha = 1; d.v.shadow.y = this.L.cell * 0.33;
    this.land(d.v, this.glide(d.v, this.at(d.i), 160));
  }
  select(i: number) { this.selected = i; this.drawMarks(); this.hooks.select(i); }

  // ───────── подсказки ─────────

  /** Пара для слияния качается и тянется друг к другу; один предмет (ящик с зарядами) качается на месте. */
  showHint(pair: number[]) {
    if (this.hintPair.length || this.drag) return;
    const vs = pair.map((i) => this.views.get(this.g.cell(i)?.p?.uid ?? -1)).filter((v): v is PieceView => !!v);
    this.hintPair = vs;
    // Пара качается в такт и тянется друг к другу на 3–5 px (по размеру клетки): видно, что именно можно соединить. Тень остаётся на месте.
    const reach = Math.min(5, Math.max(3, this.L.cell * HINT_PULL));
    const pull = vs.map((v, i) => { const o = vs[1 - i]; if (!o) return { x: 0, y: 0 }; const dx = o.x - v.x, dy = o.y - v.y, l = Math.hypot(dx, dy) || 1; return { x: (dx / l) * reach, y: (dy / l) * reach }; });
    const beat = () => {
      if (this.hintPair !== vs) return;
      let last!: Tween;
      vs.forEach((v, i) => {
        if (v.destroyed) return;
        last = v.pulse = tween(900, (k) => {
          if (v.destroyed) return;
          const s = Math.sin(Math.PI * k), calm = this.st.reduced;
          // «Меньше движения»: пара остаётся на месте и мягко меняет прозрачность.
          v.body.alpha = calm ? 1 - 0.45 * s : 1;
          v.body.scale.set(calm ? 1 : 1 + 0.06 * s); v.body.rotation = calm ? 0 : Math.sin(Math.PI * 4 * k) * 0.05 * s;
          v.body.position.set(calm ? 0 : pull[i]!.x * s, calm ? 0 : pull[i]!.y * s);
        }, ease.linear);
      });
      void last?.done.then(() => { if (this.hintPair === vs) setTimeout(beat, 500); });
    };
    beat();
  }
  stopHint() {
    const vs = this.hintPair; this.hintPair = [];
    for (const v of vs) if (!v.destroyed) { v.pulse?.cancel(); v.body.scale.set(1); v.body.rotation = 0; v.body.position.set(0, 0); v.body.alpha = 1; }
    this.st.touch();
  }
  /** Рука-указатель для первых шагов: ведёт от точки к точке или нажимает на месте. */
  showHand(from: Pt, to: Pt | null) {
    this.stopHand();
    const h = this.hand, size = Math.max(52, this.L.cell * 1.05);
    h.width = h.height = size; h.visible = true; this.st.fx.addChild(h);
    const run = () => {
      const tw = (this.handTween = tween(to ? 1500 : 1000, (k) => {
        if (to) {
          const m = ease.inOut(Math.min(1, Math.max(0, (k - 0.18) / 0.55)));
          h.position.set(lerp(from.x, to.x, m), lerp(from.y, to.y, m));
          h.alpha = k < 0.12 ? k / 0.12 : k > 0.85 ? (1 - k) / 0.15 : 1;
        } else { h.position.set(from.x, from.y + Math.sin(Math.PI * k) * 7); h.alpha = 1; }
      }, ease.linear));
      void tw.done.then(() => { if (this.handTween === tw && h.visible) run(); });
    };
    run();
  }
  get handShown() { return this.hand.visible; }
  /** Рука ушла: вместе с ней уходит подсветка шага. */
  handGone: () => void = () => {};
  stopHand() { const t = this.handTween; this.handTween = undefined; t?.cancel(); if (this.hand.visible) this.handGone(); this.hand.visible = false; this.st.touch(); }
}

/** Связные части зоны (по сторонам клеток). */
function clusters(list: number[]): number[][] {
  const left = new Set(list), out: number[][] = [];
  while (left.size) {
    const first = left.values().next().value as number, part = [first]; left.delete(first);
    for (let k = 0; k < part.length; k++) {
      const i = part[k]!, x = i % COLS;
      for (const n of [x > 0 ? i - 1 : -1, x < COLS - 1 ? i + 1 : -1, i - COLS, i + COLS]) if (left.has(n)) { left.delete(n); part.push(n); }
    }
    out.push(part);
  }
  return out;
}

import { Graphics, Sprite, Text, Texture } from "pixi.js";
import type { Stage } from "./stage";
import { ease, lerp, tween } from "./tween";

export interface Pt { x: number; y: number }
interface P { s: Sprite; vx: number; vy: number; g: number; life: number; age: number; spin: number; size: number }

/** Цвет и форма частиц по цепочке: искры, лепестки, крошки. */
const CHAIN_FX: Record<string, { tex: "spark" | "petal" | "dot"; colors: number[] }> = {
  tools: { tex: "spark", colors: [0xffd27a, 0xf2b84b, 0xfff1cf] },
  garden: { tex: "petal", colors: [0xf39ab0, 0xffd1dc, 0x8bc46a] },
  kitchen: { tex: "dot", colors: [0xe9b872, 0xfff1cf, 0xc98a4b] },
  sea: { tex: "dot", colors: [0x9fe0dc, 0xffffff, 0x5fa8a3] },
  textile: { tex: "petal", colors: [0xe8745b, 0xf7b7a5, 0xb98adf] },
  light: { tex: "spark", colors: [0xffe9a8, 0xffd27a, 0xffffff] },
  coins: { tex: "spark", colors: [0xf2b84b, 0xffe9a8, 0xffffff] },
  gems: { tex: "spark", colors: [0xc6adf5, 0x8e6bd1, 0xffffff] },
};

/** Искра слияния летит к фонарю столько; луч живёт BEAM_MS и доходит до клетки за долю BEAM_REACH этого времени. */
export const SPARK_MS = 380, BEAM_MS = 900, BEAM_REACH = 0.28;
/** Слои луча: ширина у фонаря и у клетки в долях клетки, сила и цвет. */
const BEAM_LAYERS = [[0.09, 0.62, 0.24, 0xffc94a], [0.06, 0.4, 0.42, 0xffd873], [0.03, 0.18, 0.9, 0xfff6d8]] as const;

let haloTex: Texture | null = null;
/** Мягкое кольцо света: прозрачная середина, тёплая полоса у края. */
export function halo(): Texture {
  if (haloTex) return haloTex;
  const size = 128, c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!, g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, a] of [[0, 0], [0.6, 0], [0.76, 0.4], [0.83, 1], [0.9, 0.4], [1, 0]] as const) g.addColorStop(o, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return (haloTex = Texture.from(c));
}

export class Fx {
  private pool: Sprite[] = [];
  private live: P[] = [];
  constructor(private st: Stage) {
    st.onFrame((dt) => this.step(dt / 1000));
  }
  private take(t: Texture): Sprite {
    const s = this.pool.pop() ?? new Sprite();
    s.texture = t; s.anchor.set(0.5); s.alpha = 1; s.rotation = 0; s.tint = 0xffffff; s.visible = true; s.blendMode = "normal";
    this.st.fx.addChild(s);
    return s;
  }
  private give(s: Sprite) { s.removeFromParent(); if (this.pool.length < 160) this.pool.push(s); }
  private step(dt: number): boolean {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]!;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { this.give(p.s); this.live.splice(i, 1); continue; }
      p.vy += p.g * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - 1.2 * dt;
      p.s.x += p.vx * dt; p.s.y += p.vy * dt; p.s.rotation += p.spin * dt;
      p.s.alpha = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      p.s.width = p.s.height = p.size * (1 - k * 0.45);
    }
    return this.live.length > 0;
  }
  private emit(at: Pt, n: number, tex: Texture, colors: number[], o: { speed: number; size: number; life: number; g?: number; spread?: number; up?: number }) {
    for (let i = 0; i < n && this.live.length < 220; i++) {
      const s = this.take(tex), a = (i / n) * Math.PI * 2 + Math.random() * 0.6, v = o.speed * (0.6 + Math.random() * 0.6);
      s.position.set(at.x + (Math.random() - 0.5) * (o.spread ?? 6), at.y + (Math.random() - 0.5) * (o.spread ?? 6));
      s.tint = colors[i % colors.length]!;
      const size = o.size * (0.7 + Math.random() * 0.6);
      s.width = s.height = size;
      this.live.push({ s, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up ?? 0), g: o.g ?? 0, life: o.life * (0.8 + Math.random() * 0.4), age: 0, spin: (Math.random() - 0.5) * 7, size });
    }
  }
  merge(at: Pt, cell: number, chain: string, top: boolean) {
    const f = CHAIN_FX[chain] ?? CHAIN_FX.tools!;
    const n = this.st.reduced ? 3 : top ? 12 : 8;
    this.emit(at, n, this.st[f.tex], f.colors, { speed: cell * 2.6, size: cell * 0.24, life: 0.36, g: cell * 4 });
    this.flash(at, cell, top ? 0xffe2a0 : 0xfff3d6);
  }
  flash(at: Pt, cell: number, color: number) {
    const r = this.take(this.st.ring); r.position.set(at.x, at.y); r.tint = color;
    tween(300, (v) => { r.width = r.height = cell * lerp(0.6, 1.75, v); r.alpha = (1 - v) * 0.85; }).done.then(() => this.give(r));
  }
  chips(at: Pt, cell: number) {
    this.emit(at, this.st.reduced ? 3 : 9, this.st.petal, [0x9c6b43, 0xc99a63, 0x7a5030], { speed: cell * 2.4, size: cell * 0.2, life: 0.45, g: cell * 9, up: cell });
    this.emit(at, this.st.reduced ? 1 : 4, this.st.dot, [0xe8d6b8], { speed: cell * 0.9, size: cell * 0.6, life: 0.5 });
  }
  pop(at: Pt, cell: number) { this.emit(at, this.st.reduced ? 3 : 8, this.st.dot, [0xd9c8ff, 0xffffff], { speed: cell * 2, size: cell * 0.16, life: 0.3 }); }
  dust(at: Pt, rx: number, ry: number) {
    const n = this.st.reduced ? 6 : 26;
    for (let i = 0; i < n; i++) {
      const s = this.take(this.st.dot), a = Math.random() * 6.28, r = Math.sqrt(Math.random());
      const x = at.x + Math.cos(a) * rx * r, y = at.y + Math.sin(a) * ry * r, size = rx * (0.35 + Math.random() * 0.5);
      s.tint = i % 3 ? 0xd8cdbd : 0xb9ab98;
      const dx = (x - at.x) * 0.5, up = ry * (0.25 + Math.random() * 0.5);
      tween(700, (v) => { s.position.set(x + dx * v, y - up * v); s.width = s.height = size * (0.4 + v * 0.9); s.alpha = Math.sin(Math.PI * v) * 0.72; }, ease.out, Math.random() * 220)
        .done.then(() => this.give(s));
      s.alpha = 0;
    }
  }
  glow(at: Pt, rx: number, ry: number) {
    const s = this.take(this.st.dot); s.position.set(at.x, at.y); s.tint = 0xffdf9a; s.blendMode = "add"; s.alpha = 0;
    tween(520, (v) => { s.width = rx * lerp(1.6, 4.4, v); s.height = ry * lerp(1.6, 4.4, v); s.alpha = Math.sin(Math.PI * Math.min(1, v * 1.02)) * 0.95; }).done.then(() => this.give(s));
  }
  /** Обычный ремонт: восемь тёплых искр поднимаются от обновлённого. Конфетти — только за целое место. */
  sparks(at: Pt, rx: number, ry: number, area: { x: number; y: number; w: number; h: number }) {
    if (this.st.reduced) return;
    const n = 8, colors = [0xffe2a0, 0xfff1cf, 0xf2b84b];
    for (let i = 0; i < n && this.live.length < 220; i++) {
      const s = this.take(this.st.spark), a = (i / n) * Math.PI * 2 + Math.random() * 0.5, r = 0.55 + Math.random() * 0.4, size = 11 + Math.random() * 6;
      // искры рождаются внутри картинки места, даже если то, что чинили, стоит у её края
      s.position.set(Math.min(area.x + area.w - 10, Math.max(area.x + 10, at.x + Math.cos(a) * rx * r)), Math.min(area.y + area.h - 10, Math.max(area.y + 24, at.y + Math.sin(a) * ry * r)));
      s.tint = colors[i % 3]!; s.width = s.height = size;
      this.live.push({ s, vx: Math.cos(a) * 14, vy: -26 - Math.random() * 22, g: -18, life: 0.6 + Math.random() * 0.25, age: 0, spin: (Math.random() - 0.5) * 2.4, size });
    }
  }
  confetti(area: { x: number; y: number; w: number; h: number }) {
    const n = this.st.reduced ? 8 : 34, colors = [0xf2b84b, 0xe8745b, 0x5fa8a3, 0xfff1cf, 0xf39ab0];
    for (let i = 0; i < n && this.live.length < 220; i++) {
      const s = this.take(this.st.petal), size = 9 + Math.random() * 8;
      s.position.set(area.x + Math.random() * area.w, area.y + Math.random() * area.h * 0.35); s.tint = colors[i % 5]!; s.width = s.height = size;
      this.live.push({ s, vx: (Math.random() - 0.5) * 70, vy: -50 - Math.random() * 70, g: 190, life: 1.5 + Math.random() * 0.6, age: 0, spin: (Math.random() - 0.5) * 9, size });
    }
  }
  /** Награда летит дугой к счётчику; onHit — на каждый прилёт. */
  fly(tex: Texture, from: Pt, to: Pt, n: number, size: number, onHit: (i: number, last: boolean) => void) {
    if (this.st.reduced) {
      const s = this.take(tex); s.position.set(to.x, to.y); s.width = s.height = size; s.alpha = 0;
      void tween(320, (t) => { s.alpha = Math.sin(Math.PI * t); }, ease.linear).done.then(() => { this.give(s); onHit(0, true); });
      return;
    }
    const count = Math.max(1, Math.min(7, n));
    let landed = 0; // полёты разной длины: последней считаем ту иконку, что долетела последней, а не вылетела последней
    for (let i = 0; i < count; i++) {
      const s = this.take(tex); s.position.set(from.x, from.y); s.alpha = 0;
      const sx = from.x + (Math.random() - 0.5) * 34, sy = from.y + (Math.random() - 0.5) * 26;
      const cx = (sx + to.x) / 2 + (Math.random() - 0.5) * 80, cy = Math.min(sy, to.y) - 60 - Math.random() * 50;
      tween(560 + Math.random() * 160, (t) => {
        const u = 1 - t;
        s.position.set(u * u * sx + 2 * u * t * cx + t * t * to.x, u * u * sy + 2 * u * t * cy + t * t * to.y);
        s.width = s.height = size * (t < 0.2 ? 0.6 + t * 2.5 : 1.1 - 0.35 * t); s.alpha = Math.min(1, t * 8);
      }, ease.inOut, i * 50).done.then(() => { this.give(s); onHit(i, ++landed === count); });
    }
  }
  /** Предмет летит в карточку заказа, хранилище или книгу. */
  flyOne(tex: Texture, from: Pt, to: Pt, size: number, end: number, ms = 360, delay = 0): Promise<void> {
    if (this.st.reduced) return Promise.resolve();
    const s = this.take(tex); s.position.set(from.x, from.y); s.width = s.height = size;
    return tween(ms, (t) => {
      s.position.set(lerp(from.x, to.x, t), lerp(from.y, to.y, t) - Math.sin(Math.PI * t) * 36);
      s.width = s.height = lerp(size, end, t); s.alpha = t > 0.85 ? (1 - t) / 0.15 : 1;
    }, ease.inOut, delay).done.then(() => this.give(s));
  }
  /** Искра слияния летит в фонарь маяка: одна, по пологой дуге. При «меньше движения» не летит. */
  spark(from: Pt, to: Pt, size: number, delay = 0): Promise<void> {
    if (this.st.reduced) return Promise.resolve();
    const s = this.take(this.st.spark), lift = Math.min(36, Math.hypot(to.x - from.x, to.y - from.y) * 0.16);
    s.tint = 0xffc94a; s.position.set(from.x, from.y); s.alpha = 0;
    return tween(SPARK_MS, (t) => {
      s.position.set(lerp(from.x, to.x, t), lerp(from.y, to.y, t) - Math.sin(Math.PI * t) * lift);
      s.width = s.height = size * (1 - 0.4 * t); s.alpha = Math.min(1, t * 6); s.rotation = t * 2.2;
    }, ease.inOut, delay).done.then(() => this.give(s));
  }
  /**
   * Луч маяка: золотой клин от фонаря до клетки и тёплое пятно там, куда он попал. Три слоя разной ширины дают мягкий край.
   * hit зовётся один раз, когда луч дошёл (и если анимацию оборвали — тоже). «Меньше движения»: луч не растёт, а проступает и гаснет.
   */
  beam(from: Pt, to: Pt, cell: number, hit: () => void): Promise<void> {
    const g = new Graphics(), spot = this.take(this.st.soft), calm = this.st.reduced;
    this.st.fx.addChild(g);
    spot.tint = 0xffd873; spot.position.set(to.x, to.y); spot.alpha = 0;
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const draw = (k: number, a: number) => {
      g.clear();
      const ex = from.x + dx * k, ey = from.y + dy * k;
      for (const [w0, w1, alpha, color] of BEAM_LAYERS) {
        const a0 = cell * w0, a1 = cell * lerp(w0, w1, k);
        g.poly([from.x + nx * a0, from.y + ny * a0, ex + nx * a1, ey + ny * a1, ex - nx * a1, ey - ny * a1, from.x - nx * a0, from.y - ny * a0]).fill({ color, alpha: alpha * a });
      }
    };
    let done = false;
    const land = () => { if (!done) { done = true; hit(); } };
    return tween(calm ? 420 : BEAM_MS, (v) => {
      const reach = calm ? 1 : ease.out(Math.min(1, v / BEAM_REACH)), glow = Math.max(0, (v - BEAM_REACH) / (1 - BEAM_REACH));
      draw(reach, calm ? 0.8 * (1 - v) : v < 0.6 ? 1 : 1 - (v - 0.6) / 0.4);
      if (calm || v >= BEAM_REACH) land();
      spot.width = spot.height = cell * (calm ? 1.6 : lerp(1, 2.1, ease.out(glow)));
      spot.alpha = calm ? 0.6 * (1 - v) : v < BEAM_REACH ? 0 : Math.sin(Math.PI * Math.min(1, glow)) * 0.8;
    }, ease.linear).done.then(() => { land(); g.destroy(); this.give(spot); });
  }
  label(text: string, at: Pt, size: number) {
    const s = new Text({ text, resolution: 3, style: { fontFamily: "Nunito Variable, Nunito, sans-serif", fontWeight: "900", fontSize: size, fill: 0xfff8ec, stroke: { color: 0x4a3326, width: size * 0.28, join: "round" } } });
    s.anchor.set(0.5); s.position.set(at.x, at.y); this.st.fx.addChild(s);
    tween(760, (v) => { if (!this.st.reduced) { s.y = at.y - 26 * ease.out(Math.min(1, v * 1.6)); s.scale.set(v < 0.2 ? ease.back(v / 0.2) : 1); } s.alpha = v > 0.75 ? (1 - v) / 0.25 : 1; }, ease.linear).done.then(() => s.destroy());
  }
}

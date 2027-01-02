// Поломки отдельными слоями. У мест из zone-damage.json нарисованного «до» пока нет: есть прежняя тусклая картинка, целая
// и в паутине. Разрушенное «до» для них собирается в игре: с тусклой картинки снимается паутина, и поверх кладётся по слою
// на каждый ремонт — его поломка. Слой режется по куску своего ремонта (owners в ruin.ts), поэтому дальше место идёт ровно
// как нарисованное (compose): починили — в куске картинка «после», остальное сломано.
// Слой поломки — файл художника (папка и имя — в zone-damage.json, формат — в docs/ruins-assets.md). Пока файла нет, поломку
// рисует код по списку мазков из того же zone-damage.json: дыры, трещины, доски, грязь, осколки. Это временная замена арта.
import { Rng } from "../core/rng";
import cfg from "../config/zone-damage.json";
import { pixels, webEraser } from "./cobweb";
import { HOLD_OUT, owners, type RuinPixels, type RuinRegion } from "./ruin";

type P = [number, number];
/**
 * Мазок. Координаты и размеры — в долях картинки места (0…1), углы — в градусах.
 * k — вид: hole, crack, plank, stain, shards, rubble, tear, tilt, cover, glass, weeds.
 * Форма: pts — многоугольник, иначе овал at + r (и rot). c, c2 — краски, a — плотность, n — сколько штук.
 */
export interface Mark {
  k: string; at?: P; r?: P; to?: P; pts?: P[]; rot?: number; n?: number; c?: string | string[]; c2?: string; a?: number;
  /** Толщина трещины или разрыва, размер осколка, камня, пучка травы. */
  w?: number;
  /** tilt: сдвиг куска и точка, вокруг которой он повёрнут. cover: откуда взять краску (from) и куда она перетекает (to). */
  by?: P; piv?: P; from?: P;
  /** hole: что видно внутри — lath (дранка), brick (кладка). jag — насколько рваный край. */
  fill?: string; jag?: number; nail?: boolean; both?: boolean;
}
export const DAMAGE = cfg as unknown as { dir: string; file: string; zones: Record<string, Record<string, Mark[]> | undefined> };
/** Файл художника для поломки, если он лежит в папке. have — что лежит в папке: список подставляет сборка (vite.config.ts). */
export function artFile(zone: string, task: string, have: readonly string[] = __DAMAGE_ART__): string | null {
  const f = DAMAGE.file.replace("{zone}", zone).replace("{task}", task);
  return have.includes(f) ? `${DAMAGE.dir}/${f}` : null;
}

const INK = "#241814", TAU = Math.PI * 2, rad = (d = 0) => (d * Math.PI) / 180;
interface Pen { x: CanvasRenderingContext2D; w: number; h: number; s: number; rnd: () => number; base: CanvasImageSource; pick: (q: P) => string }
const at = (p: Pen, q: P): P => [q[0] * p.w, q[1] * p.h];
const list = (c: string | string[] | undefined, d: string[]) => (c ? (Array.isArray(c) ? c : [c]) : d);
const rgba = (hex: string, a: number) => { const v = parseInt(hex.slice(1), 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
function trace(x: CanvasRenderingContext2D, pts: P[], close = true) { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (close) x.closePath(); }
/** Неровный контур: каждое ребро делится на шаги и сдвигается поперёк. */
function rough(p: Pen, pts: P[], amp: number, step: number, close = true): P[] {
  const out: P[] = [], n = pts.length, m = close ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) { const t = j / k, o = j ? (p.rnd() - 0.5) * 2 * amp : 0; out.push([a[0] + dx * t - (dy / len) * o, a[1] + dy * t + (dx / len) * o]); }
  }
  if (!close) out.push(pts[n - 1]!);
  return out;
}
function shape(p: Pen, m: Mark, n = 18, wob = 0): P[] {
  if (m.pts) return m.pts.map((q) => at(p, q));
  const [cx, cy] = at(p, m.at ?? [0.5, 0.5]), rx = (m.r?.[0] ?? 0.05) * p.w, ry = (m.r?.[1] ?? 0.05) * p.h, c = Math.cos(rad(m.rot)), s = Math.sin(rad(m.rot)), out: P[] = [];
  // Овал, который не похож на овал: три волны по контуру со случайным началом.
  const f = [p.rnd() * TAU, p.rnd() * TAU, p.rnd() * TAU];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = 1 + wob * (0.2 * Math.sin(2 * a + f[0]!) + 0.14 * Math.sin(3 * a + f[1]!) + 0.09 * Math.sin(5 * a + f[2]!)), u = Math.cos(a) * rx * k, v = Math.sin(a) * ry * k; out.push([cx + u * c - v * s, cy + u * s + v * c]); }
  return out;
}
const middle = (pts: P[]): P => [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
/** Случайная точка внутри овала мазка. */
function inside(p: Pen, m: Mark): P {
  const [cx, cy] = at(p, m.at ?? [0.5, 0.5]), a = p.rnd() * TAU, d = Math.sqrt(p.rnd());
  return [cx + Math.cos(a) * d * (m.r?.[0] ?? 0.05) * p.w, cy + Math.sin(a) * d * (m.r?.[1] ?? 0.05) * p.h];
}

const draw: Record<string, (p: Pen, m: Mark) => void> = {
  /** Дыра с рваным краем: темнота, а в ней дранка или кладка. Нижний край ловит свет. */
  hole(p, m) {
    const { x, s } = p, pts = rough(p, shape(p, m, 22, m.jag ?? 1), (m.jag ?? 1) * 4 * s, 11 * s), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), dark = list(m.c, ["#120d0c"])[0]!;
    const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, dark); g.addColorStop(1, m.c ? dark : "#2b211c");
    x.save(); trace(x, pts); x.globalAlpha = m.a ?? 1; x.fillStyle = g; x.fill(); x.globalAlpha = 1; x.clip();
    if (m.fill === "lath") for (let y = y0 + 4 * s; y < y1; y += 13 * s) { x.fillStyle = "#4a3b31"; x.fillRect(x0, y, x1 - x0, 7 * s); x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(x0, y + 5.5 * s, x1 - x0, 1.5 * s); }
    if (m.fill === "brick") {
      x.fillStyle = "#6a4a40"; x.fillRect(x0, y0, x1 - x0, y1 - y0); x.fillStyle = "#33241f";
      for (let y = y0, row = 0; y < y1; y += 12 * s, row++) { x.fillRect(x0, y, x1 - x0, 1.8 * s); for (let bx = x0 + (row % 2 ? 13 : 0) * s; bx < x1; bx += 26 * s) x.fillRect(bx, y, 1.8 * s, 12 * s); }
    }
    // тень от верхнего края ложится внутрь
    x.translate(0, 5 * s); trace(x, pts); x.lineJoin = "round"; x.strokeStyle = "rgba(0,0,0,.55)"; x.lineWidth = 10 * s; x.stroke();
    x.restore();
    trace(x, pts); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 3 * s; x.stroke();
    // свет только на нижней кромке: там видна толщина стены, доски, ткани
    const mid = (y0 + y1) / 2; x.strokeStyle = m.c2 ?? "#988d82"; x.lineWidth = 2.2 * s; x.lineCap = "round";
    for (let i = 0; i < pts.length; i++) { const a = pts[i]!, b = pts[(i + 1) % pts.length]!; if (a[1] < mid || b[1] < mid) continue; x.beginPath(); x.moveTo(a[0], a[1] - 2.4 * s); x.lineTo(b[0], b[1] - 2.4 * s); x.stroke(); }
  },
  /** Трещина от at к to с ветками. */
  crack(p, m) {
    const { x, s } = p, wd = (m.w ?? 0.005) * p.w;
    const line = (a: P, b: P, wide: number, deep: number) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), pts = rough(p, [a, b], Math.min(len * 0.07, 8 * s), 9 * s, false), k = pts.length - 1;
      x.lineCap = "round";
      for (const [color, off] of [["rgba(255,255,255,.2)", 1.3 * s], [list(m.c, ["#1c1411"])[0]!, 0]] as const) {
        x.strokeStyle = color;
        for (let i = 0; i < k; i++) { x.lineWidth = Math.max(0.9 * s, wide * (1 - (i / k) * 0.8)); x.beginPath(); x.moveTo(pts[i]![0] + off, pts[i]![1] + off); x.lineTo(pts[i + 1]![0] + off, pts[i + 1]![1] + off); x.stroke(); }
      }
      if (deep > 0) for (let j = 0; j < (m.n ?? 2); j++) {
        const from = pts[1 + Math.floor(p.rnd() * Math.max(1, k - 2))]!, ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + (p.rnd() < 0.5 ? -1 : 1) * (0.5 + p.rnd() * 0.6), l = len * (0.25 + p.rnd() * 0.25);
        line(from, [from[0] + Math.cos(ang) * l, from[1] + Math.sin(ang) * l], wide * 0.6, deep - 1);
      }
    };
    line(at(p, m.at!), at(p, m.to!), wd, 1);
  },
  /** Сломанная доска: r — половина длины и половина ширины (обе в долях ширины картинки). */
  plank(p, m) {
    const { x, s } = p, [cx, cy] = at(p, m.at!), L = (m.r?.[0] ?? 0.08) * p.w, W = (m.r?.[1] ?? 0.012) * p.w;
    const end = (x0: number, dir: number, torn: boolean): P[] => { if (!torn) return [[x0, -W], [x0, W]]; const out: P[] = []; for (let i = 0; i <= 4; i++) out.push([x0 + dir * (i % 2 ? -0.9 : 0.3) * W * (0.5 + p.rnd()), -W + (2 * W * i) / 4]); return out; };
    const pts = [...end(L, 1, true), ...end(-L, -1, !!m.both).reverse()];
    x.save(); x.translate(cx, cy); x.rotate(rad(m.rot));
    x.save(); x.translate(3 * s, 4 * s); trace(x, pts); x.fillStyle = "rgba(0,0,0,.4)"; x.fill(); x.restore();
    trace(x, pts); x.fillStyle = list(m.c, ["#6b5445"])[0]!; x.fill();
    x.save(); x.clip();
    x.fillStyle = "rgba(255,255,255,.1)"; x.fillRect(-L * 1.2, -W, L * 2.4, W * 0.5);
    x.strokeStyle = "rgba(0,0,0,.25)"; x.lineWidth = 1.2 * s;
    for (let i = 0; i < 3; i++) { const y = (p.rnd() - 0.5) * 1.5 * W; x.beginPath(); x.moveTo(-L, y); x.lineTo(L, y + (p.rnd() - 0.5) * W * 0.5); x.stroke(); }
    x.restore();
    trace(x, pts); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 1.9 * s; x.stroke();
    if (m.nail) { x.fillStyle = "#2a2220"; for (const nx of [-L * 0.82, L * 0.7]) { x.beginPath(); x.arc(nx, 0, 1.8 * s, 0, TAU); x.fill(); } }
    x.restore();
  },
  /** Пятно: грязь, сырость, копоть; плотное и тёмное — погасший свет. */
  stain(p, m) {
    const { x } = p, [cx, cy] = at(p, m.at!), rx = (m.r?.[0] ?? 0.05) * p.w, ry = (m.r?.[1] ?? 0.05) * p.h, col = list(m.c, ["#1f1712"])[0]!, a = m.a ?? 0.5;
    const blob = (bx: number, by: number, br: number, k: number) => { const g = x.createRadialGradient(bx, by, 0, bx, by, br); g.addColorStop(0, rgba(col, a * k)); g.addColorStop(0.62, rgba(col, a * k * 0.75)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.beginPath(); x.arc(bx, by, br, 0, TAU); x.fill(); };
    x.save(); x.translate(cx, cy); x.rotate(rad(m.rot)); x.scale(1, ry / rx);
    blob(0, 0, rx, 1);
    for (let i = 0; i < (m.n ?? 6); i++) { const g = p.rnd() * TAU, d = Math.sqrt(p.rnd()) * rx * 0.65; blob(Math.cos(g) * d, Math.sin(g) * d, rx * (0.22 + p.rnd() * 0.25), 0.6); }
    x.restore();
  },
  /** Осколки: стекло, фарфор, штукатурка. */
  shards(p, m) {
    const { x, s } = p, size = (m.w ?? 0.016) * p.w, cols = list(m.c, ["#a9b6ba", "#8b9a9f"]);
    for (let i = 0; i < (m.n ?? 8); i++) {
      const [cx, cy] = inside(p, m), r0 = p.rnd() * TAU, pts: P[] = [];
      for (let j = 0; j < 3; j++) { const g = r0 + (j / 3) * TAU + (p.rnd() - 0.5) * 0.9, d = size * (0.45 + p.rnd() * 0.6); pts.push([cx + Math.cos(g) * d, cy + Math.sin(g) * d * 0.7]); }
      x.save(); x.translate(1.5 * s, 2 * s); trace(x, pts); x.fillStyle = "rgba(0,0,0,.35)"; x.fill(); x.restore();
      trace(x, pts); x.fillStyle = cols[i % cols.length]!; x.fill(); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 1.2 * s; x.stroke();
      x.strokeStyle = "rgba(255,255,255,.45)"; x.lineWidth = s; x.beginPath(); x.moveTo(pts[0]![0], pts[0]![1]); x.lineTo((pts[0]![0] + pts[1]![0]) / 2, (pts[0]![1] + pts[1]![1]) / 2); x.stroke();
    }
  },
  /** Куча обломков: камни, кирпич, щепа. Внизу шире, кверху уже. */
  rubble(p, m) {
    const { x, s } = p, [cx, cy] = at(p, m.at!), rx = (m.r?.[0] ?? 0.06) * p.w, ry = (m.r?.[1] ?? 0.03) * p.h, size = (m.w ?? 0.026) * p.w, cols = list(m.c, ["#6d645d", "#80766d", "#585049"]);
    x.save(); x.translate(cx, cy + ry * 0.5); x.scale(1, ry / rx); const g = x.createRadialGradient(0, 0, 0, 0, 0, rx * 1.15); g.addColorStop(0, "rgba(0,0,0,.5)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx * 1.15, 0, TAU); x.fill(); x.restore();
    const bits = Array.from({ length: m.n ?? 9 }, () => { const v = p.rnd(); return { x: cx + (p.rnd() * 2 - 1) * rx * (1 - v * 0.7), y: cy + ry * (1 - 2 * v), r: size * (0.55 + p.rnd() * 0.6) * (1 - v * 0.3) }; }).sort((a, b) => a.y - b.y);
    bits.forEach((b, i) => {
      const n = 5 + Math.floor(p.rnd() * 2), r0 = p.rnd() * TAU, pts: P[] = [];
      for (let j = 0; j < n; j++) { const a = r0 + (j / n) * TAU, d = b.r * (0.7 + p.rnd() * 0.45); pts.push([b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * 0.75]); }
      trace(x, pts); x.fillStyle = cols[i % cols.length]!; x.fill();
      x.save(); x.clip(); x.fillStyle = "rgba(255,255,255,.14)"; x.fillRect(b.x - b.r * 1.3, b.y - b.r * 1.3, b.r * 2.6, b.r * 1.1); x.restore();
      trace(x, pts); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 1.6 * s; x.stroke();
    });
  },
  /** Разрыв ткани от at к to: тёмная прореха с бахромой; n — сколько клочьев набивки торчит. */
  tear(p, m) {
    const { x, s } = p, a = at(p, m.at!), b = at(p, m.to!), wd = (m.w ?? 0.012) * p.w, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const spine = rough(p, [a, b], len * 0.05, 8 * s, false), k = spine.length - 1, up: P[] = [], down: P[] = [];
    spine.forEach((q, i) => { const half = wd * Math.sin((Math.PI * i) / k) ** 0.7; up.push([q[0] + nx * half * (0.45 + p.rnd() * 0.8), q[1] + ny * half * (0.45 + p.rnd() * 0.8)]); down.push([q[0] - nx * half * (0.45 + p.rnd() * 0.8), q[1] - ny * half * (0.45 + p.rnd() * 0.8)]); });
    const pts = [...up, ...[...down].reverse()];
    trace(x, pts); x.fillStyle = list(m.c, ["#211814"])[0]!; x.fill(); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 1.8 * s; x.stroke();
    // бахрома: короткие нитки наружу от края
    x.strokeStyle = m.c2 ?? "#b9ae9e"; x.lineWidth = 1.1 * s; x.lineCap = "round";
    for (const [edge, dir] of [[up, 1], [down, -1]] as const) for (let i = 1; i < k; i++) for (let j = 0; j < 2; j++) {
      const q = edge[i]!, n2 = edge[i + 1] ?? q, t = p.rnd(), ox = q[0] + (n2[0] - q[0]) * t, oy = q[1] + (n2[1] - q[1]) * t, l = (2.5 + p.rnd() * 4.5) * s, lean = (p.rnd() - 0.5) * 0.9;
      x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + (nx * dir + ny * lean) * l, oy + (ny * dir - nx * lean) * l); x.stroke();
    }
    for (let i = 0; i < (m.n ?? 0); i++) {
      const q = spine[1 + Math.floor(p.rnd() * Math.max(1, k - 1))]!, r = wd * (0.35 + p.rnd() * 0.3);
      x.beginPath(); for (let j = 0; j < 3; j++) { const g = p.rnd() * TAU, ox = q[0] + Math.cos(g) * r * 0.6, oy = q[1] + Math.sin(g) * r * 0.5; x.moveTo(ox + r * 0.7, oy); x.arc(ox, oy, r * 0.7, 0, TAU); }
      x.strokeStyle = INK; x.lineWidth = 2 * s; x.stroke(); x.fillStyle = "#c4bbab"; x.fill();
    }
  },
  /** Кусок самой картинки, повёрнутый и сдвинутый: покосившееся, сорванное с петли, опрокинутое. */
  tilt(p, m) {
    const { x, s } = p, pts = shape(p, m), piv = m.piv ? at(p, m.piv) : middle(pts), by = m.by ?? [0, 0];
    x.save(); x.translate(piv[0] + by[0] * p.w, piv[1] + by[1] * p.h); x.rotate(rad(m.rot)); x.translate(-piv[0], -piv[1]);
    x.save(); x.translate(3 * s, 5 * s); trace(x, pts); x.fillStyle = "rgba(0,0,0,.4)"; x.fill(); x.restore();
    x.save(); trace(x, pts); x.clip(); x.drawImage(p.base, 0, 0, p.w, p.h); if (m.a) { x.fillStyle = rgba(list(m.c, ["#15100e"])[0]!, m.a); x.fillRect(0, 0, p.w, p.h); } x.restore();
    if (m.c2 !== "none") { trace(x, pts); x.lineJoin = "round"; x.strokeStyle = m.c2 ?? INK; x.lineWidth = 1.7 * s; x.stroke(); }
    x.restore();
  },
  /**
   * Закрасить краской самой картинки: её берут в точке from; задано to — краска плавно переходит в ту, что там.
   * n — сколько швов досок провести внутри (под углом rot): так видно пол там, где с него что-то сорвано.
   */
  cover(p, m) {
    const { x, s } = p, pts = rough(p, shape(p, m.n ? { ...m, rot: 0 } : m, 22, m.jag ?? 0.4), (m.jag ?? 0.4) * 4 * s, 12 * s);
    let paint: string | CanvasGradient = list(m.c, [p.pick(m.from ?? middleOf(m))])[0]!;
    if (!m.c && m.from && m.to) { const a = at(p, m.from), b = at(p, m.to), g = x.createLinearGradient(a[0], a[1], b[0], b[1]); g.addColorStop(0, p.pick(m.from)); g.addColorStop(1, p.pick(m.to)); paint = g; }
    x.save(); x.fillStyle = paint; x.strokeStyle = paint; x.lineJoin = "round";
    for (const [lw, al] of [[9, 0.35], [4, 0.7]] as const) { x.globalAlpha = al * (m.a ?? 1); x.lineWidth = lw * s; trace(x, pts); x.stroke(); }
    x.globalAlpha = m.a ?? 1; trace(x, pts); x.fill();
    if (m.n) {
      const mid = middle(pts), c = Math.cos(rad(m.rot)), sn = Math.sin(rad(m.rot)), far = p.w; x.clip(); x.globalAlpha = 1; x.strokeStyle = "rgba(0,0,0,.38)"; x.lineWidth = 1.6 * s;
      for (let i = 0; i < m.n; i++) { const o = (i - (m.n - 1) / 2) * 30 * s; x.beginPath(); x.moveTo(mid[0] - sn * o - c * far, mid[1] + c * o - sn * far); x.lineTo(mid[0] - sn * o + c * far, mid[1] + c * o + sn * far); x.stroke(); }
    }
    // c2 — кромка того, что сорвано (ковёр, обои): тень от неё внутрь и светлый край
    if (m.c2) { x.globalAlpha = 1; trace(x, pts); x.clip(); x.translate(0, 4 * s); trace(x, pts); x.strokeStyle = "rgba(0,0,0,.45)"; x.lineWidth = 8 * s; x.stroke(); }
    x.restore();
    if (m.c2) { trace(x, pts); x.lineJoin = "round"; x.strokeStyle = INK; x.lineWidth = 3 * s; x.stroke(); x.strokeStyle = m.c2; x.lineWidth = 1.3 * s; x.stroke(); }
  },
  /** Выбитое стекло: темнота в проёме и зубья стекла по краям. */
  glass(p, m) {
    const { x, s } = p, pts = shape(p, m, 14), mid = middle(pts), step = (m.w ?? 0.022) * p.w;
    x.save(); trace(x, pts); x.fillStyle = rgba(list(m.c, ["#1a2026"])[0]!, m.a ?? 0.92); x.fill(); x.clip();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!, b = pts[(i + 1) % pts.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / step));
      for (let j = 0; j < k; j++) {
        if (p.rnd() < 0.18) continue;
        const t0 = j / k, t1 = (j + 0.6 + p.rnd() * 0.6) / k, tm = (t0 + t1) / 2 + (p.rnd() - 0.5) * 0.5 / k, deep = 0.12 + p.rnd() * 0.42;
        const q0: P = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], q1: P = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1], e: P = [a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm];
        trace(x, [q0, q1, [e[0] + (mid[0] - e[0]) * deep, e[1] + (mid[1] - e[1]) * deep]]);
        x.fillStyle = rgba(m.c2 ?? "#93a6ac", 0.78); x.fill(); x.strokeStyle = "rgba(226,236,238,.55)"; x.lineWidth = s; x.stroke();
      }
    }
    x.restore();
  },
  /** Сорняки: пучки травы в щелях и по краям. */
  weeds(p, m) {
    const { x, s } = p, size = (m.w ?? 0.03) * p.w, cols = list(m.c, ["#56633f", "#6b7748", "#465236"]);
    const tufts = Array.from({ length: m.n ?? 6 }, () => inside(p, m)).sort((a, b) => a[1] - b[1]);
    x.lineCap = "round";
    tufts.forEach(([bx, by], i) => {
      for (let j = 0; j < 6; j++) {
        const lean = (p.rnd() - 0.5) * 1.5, hgt = size * (0.55 + p.rnd() * 0.65);
        for (const [color, wide] of [[INK, 3.6 * s], [cols[(i + j) % cols.length]!, 2.1 * s]] as const) { x.strokeStyle = color; x.lineWidth = wide; x.beginPath(); x.moveTo(bx + (j - 2.5) * s * 1.6, by); x.quadraticCurveTo(bx + lean * hgt * 0.2, by - hgt * 0.6, bx + lean * hgt * 0.7, by - hgt); x.stroke(); }
      }
    });
  },
};
const middleOf = (m: Mark): P => (m.pts ? [m.pts.reduce((a, q) => a + q[0], 0) / m.pts.length, m.pts.reduce((a, q) => a + q[1], 0) / m.pts.length] : m.at ?? [0.5, 0.5]);
/** Виды мазков, которые умеет рисовать игра: по этому списку мазки конфига проверяет tests/ruin.test.ts. */
export const KINDS = Object.keys(draw);

/** Нарисовать поломку одного ремонта на прозрачном холсте. base — тусклая картинка места без паутины, C — её точки. */
export function paint(x: CanvasRenderingContext2D, base: CanvasImageSource, C: Uint8ClampedArray, w: number, h: number, zone: string, task: string): void {
  let seed = 2166136261; for (const ch of `${zone}.${task}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rng = new Rng(seed);
  const pick = (q: P) => {
    let r = 0, g = 0, b = 0, n = 0; const cx = Math.round(q[0] * w), cy = Math.round(q[1] * h), d = Math.max(1, Math.round(w / 256));
    for (let y = cy - d; y <= cy + d; y++) for (let u = cx - d; u <= cx + d; u++) { if (u < 0 || y < 0 || u >= w || y >= h) continue; const i = (y * w + u) * 4; r += C[i]!; g += C[i + 1]!; b += C[i + 2]!; n++; }
    return n ? `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})` : "#000";
  };
  const pen: Pen = { x, w, h, s: w / 768, rnd: () => rng.next(), base, pick };
  for (const m of DAMAGE.zones[zone]?.[task] ?? []) { x.save(); draw[m.k]?.(pen, m); x.restore(); }
}

const LUM = (a: Uint8ClampedArray, i: number) => 0.299 * a[i]! + 0.587 * a[i + 1]! + 0.114 * a[i + 2]!;
/** Яркость нити паутины: краска WEB_RGB из ruin.ts. */
const WEB_LUM = 235.4;
/**
 * Паутина отдельным слоем, как у нарисованных мест: O — картинка с паутиной, C — она же без неё. Байт на точку: сколько
 * краски паутины положить на чистую картинку, чтобы вышла прежняя яркость.
 */
export function webMask(O: Uint8ClampedArray, C: Uint8ClampedArray): Uint8Array {
  const n = O.length >> 2, out = new Uint8Array(n);
  for (let k = 0, i = 0; k < n; k++, i += 4) { const c = LUM(C, i), d = LUM(O, i) - c; if (d > 6) out[k] = Math.min(255, Math.round((255 * d) / Math.max(1, WEB_LUM - c))); }
  return out;
}
/**
 * Подгонка цвета «до» → «после» (3×4), какую для нарисованных мест пишет нарезка арта: наименьшие квадраты по точкам двух
 * картинок. Посчитать не вышло (картинка одного цвета) — краски остаются как есть.
 */
export function fitTone(C: Uint8ClampedArray, N: Uint8ClampedArray, step = 7): number[] {
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), B = Array.from({ length: 3 }, () => [0, 0, 0, 0]), v = [0, 0, 0, 1];
  for (let i = 0; i + 3 < C.length; i += 4 * step) {
    v[0] = C[i]!; v[1] = C[i + 1]!; v[2] = C[i + 2]!;
    for (let a = 0; a < 4; a++) { for (let b = 0; b < 4; b++) A[a]![b]! += v[a]! * v[b]!; for (let c = 0; c < 3; c++) B[c]![a]! += v[a]! * N[i + c]!; }
  }
  for (let a = 0; a < 3; a++) A[a]![a]! += 1e-3 * (A[3]![3]! || 1); // чуть устойчивости, когда краски картинки лежат почти на одной прямой
  const out: number[] = [];
  for (let c = 0; c < 3; c++) {
    const M = A.map((row, a) => [...row, B[c]![a]!]);
    for (let a = 0; a < 4; a++) {
      let best = a; for (let b = a + 1; b < 4; b++) if (Math.abs(M[b]![a]!) > Math.abs(M[best]![a]!)) best = b;
      [M[a], M[best]] = [M[best]!, M[a]!];
      const d = M[a]![a]!; if (!(Math.abs(d) > 1e-9)) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      for (let b = 0; b < 4; b++) { if (b === a) continue; const f = M[b]![a]! / d; for (let k = a; k < 5; k++) M[b]![k]! -= f * M[a]![k]!; }
    }
    for (let a = 0; a < 4; a++) out.push(M[a]![4]! / M[a]![a]!);
  }
  return out.every((n) => Number.isFinite(n)) ? out : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
}
export interface Box { x: number; y: number; w: number; h: number }
/** Прямоугольник, за который кусок ремонта t не выходит. */
export function reach(reg: RuinRegion, w: number, h: number): Box {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (const q of [reg, ...(reg.also ?? [])]) { x0 = Math.min(x0, (q.x - q.rx * HOLD_OUT) * w); x1 = Math.max(x1, (q.x + q.rx * HOLD_OUT) * w); y0 = Math.min(y0, (q.y - q.ry * HOLD_OUT) * h); y1 = Math.max(y1, (q.y + q.ry * HOLD_OUT) * h); }
  const x = Math.max(0, Math.floor(x0)), y = Math.max(0, Math.floor(y0));
  return { x, y, w: Math.max(1, Math.min(w, Math.ceil(x1)) - x), h: Math.max(1, Math.min(h, Math.ceil(y1)) - y) };
}
/**
 * Положить слой поломки D (RGBA, размером с box) на картинку C. Слой режется по куску своего ремонта t: там, где точка
 * принадлежит ему меньше чем наполовину, слоя нет — иначе после ремонта от поломки остался бы след у соседа.
 */
export function lay(C: Uint8ClampedArray, D: Uint8ClampedArray, w: number, h: number, box: Box, own: (u: number, v: number, o: Float32Array) => void, n: number, t: number): void {
  const o = new Float32Array(n);
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    const j = (y * box.w + x) * 4, al = D[j + 3]!;
    if (!al) continue;
    own((box.x + x + 0.5) / w, (box.y + y + 0.5) / h, o);
    const a = (al / 255) * Math.min(1, Math.max(0, o[t]! * 2 - 1));
    if (a <= 0) continue;
    const i = ((box.y + y) * w + box.x + x) * 4;
    C[i] = C[i]! + (D[j]! - C[i]!) * a; C[i + 1] = C[i + 1]! + (D[j + 1]! - C[i + 1]!) * a; C[i + 2] = C[i + 2]! + (D[j + 2]! - C[i + 2]!) * a;
  }
}

/**
 * Точки разрушенного места из двух прежних картинок: «до» без паутины и с поломками всех ремонтов, паутина отдельным слоем,
 * подгонка цвета. tasks — имена ремонтов по порядку, regions — их куски, art — файл художника для ремонта или null.
 */
export async function wreck(old: CanvasImageSource, neu: CanvasImageSource, w: number, h: number, zone: string, tasks: string[], regions: RuinRegion[], art: (task: string) => Promise<CanvasImageSource | null>): Promise<RuinPixels> {
  const nap = () => new Promise<void>((r) => setTimeout(r));
  const N = pixels(neu, w, h), base = document.createElement("canvas"); base.width = w; base.height = h;
  const bx = base.getContext("2d", { willReadFrequently: true })!; bx.drawImage(old, 0, 0, w, h);
  const O = bx.getImageData(0, 0, w, h).data;
  // Нити ищутся на картинке 768 px, как и у мест по-старому: толщина нити в правилах поиска задана в пикселях.
  const eraser = await webEraser(old, neu, Math.min(768, w), Math.min(768, h));
  let C = O, web: Uint8Array | null = null;
  if (eraser) { bx.drawImage(eraser, 0, 0, w, h); C = bx.getImageData(0, 0, w, h).data; web = webMask(O, C); }
  await nap();
  const clean = new Uint8ClampedArray(C), tone = fitTone(C, N), own = owners(regions), layer = document.createElement("canvas"); layer.width = w; layer.height = h;
  const lx = layer.getContext("2d", { willReadFrequently: true })!;
  // Файлы художника просим все сразу: по одному шесть запросов на медленной сети шли бы вшестеро дольше.
  const files = await Promise.all(tasks.map((task) => art(task).catch(() => null)));
  for (let t = 0; t < tasks.length; t++) {
    const box = reach(regions[t]!, w, h), file = files[t];
    lx.clearRect(0, 0, w, h);
    if (file) lx.drawImage(file, 0, 0, w, h); else paint(lx, base, clean, w, h, zone, tasks[t]!);
    lay(C, lx.getImageData(box.x, box.y, box.w, box.h).data, w, h, box, own, tasks.length, t);
    await nap();
  }
  return { w, h, old: C, neu: N, web, regions, tone };
}

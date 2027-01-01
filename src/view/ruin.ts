// Место, у которого картинка «до» нарисована со сломанными предметами, а не получена затемнением картинки «после».
// Просто проявлять «после» поверх «до» здесь нельзя: целая скамья проступила бы сквозь сломанную. Поэтому картинка места
// после каждого ремонта собирается по точкам: починенное берётся с «после», ещё не починенное остаётся с «до» и светлеет
// вместе со всем местом, не меняя формы. Числа и формула те же, что в tools/art/ruins.py (compose): проверка масок и
// лист art/checks/zones_repairs.jpg считают ровно это.
import { Texture } from "pixi.js";
import ruined from "../config/zone-ruined.json";
import { pixels } from "./cobweb";

type Spot = { x: number; y: number; rx: number; ry: number };
export type RuinRegion = Spot & { also?: Spot[] };
/** Места с разрушенным видом «до» и подгонка цвета «до» → «после» (3×4) для каждого; пишет tools/art/build_scenes.py. */
export const RUINED: Record<string, { tone: number[] } | undefined> = ruined;

/** Доли радиуса куска: до HOLD_IN предмет держится целиком, к HOLD_OUT сходит на нет. */
export const HOLD_IN = 1, HOLD_OUT = 1.175;
/** Свет вокруг починенного, как у остальных мест: целиком до LIGHT_IN, к краю куска сходит на нет. */
const LIGHT_IN = 0.646;
/** Ширина перехода между соседними кусками. */
const OWN = 0.04;
const WEB_RGB = [229.5, 237.15, 242.25] as const;
const SLICE_MS = 6, BAND = 64;

export interface RuinPixels {
  w: number; h: number;
  /** «До» и «после», RGBA. */
  old: Uint8ClampedArray; neu: Uint8ClampedArray;
  /** Паутина отдельным слоем: байт непрозрачности на точку. */
  web: Uint8Array | null;
  /** Куски ремонтов места, по порядку ремонтов. */
  regions: RuinRegion[];
  tone: number[];
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
/** Обратная матрица 3×3 к цветной части подгонки: краски «после» → краски «до». */
function invert(T: number[]): number[] {
  const [a, b, c, , d, e, f, , g, h, i] = T as [number, number, number, number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
  return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
}
const ramp = (r: number, a: number, b: number) => { if (r <= a) return 1; if (r >= b) return 0; const t = (b - r) / (b - a); return t * t * (3 - 2 * t); };

/**
 * Картинка места: done — какие ремонты сделаны, warm — насколько потеплело всё место (0…1), web — сколько осталось паутины.
 * Вокруг починенного светло, как у остальных мест: в середине куска картинка «после» целиком, к краю — в тоне всего места.
 * Точка, которую накрывают два куска, принадлежит тому предмету, к центру которого она ближе; маленький предмет на большом
 * (горшок у ступеней) главнее. Считает строки [y0, y1) в out (RGBA).
 */
export function compose(src: RuinPixels, done: boolean[], warm: number, web: number, out: Uint8ClampedArray, y0 = 0, y1 = src.h): void {
  const { w, h, old: O, neu: N, web: W, tone: T } = src, n = src.regions.length;
  const spots: { t: number; x: number; y: number; ix: number; iy: number; s: number }[] = [];
  src.regions.forEach((reg, t) => { for (const q of [reg, ...(reg.also ?? [])]) spots.push({ t, x: q.x, y: q.y, ix: 1 / q.rx, iy: 1 / q.ry, s: (q.rx * q.ry) ** 0.25 }); });
  const r = new Float32Array(n), e = new Float32Array(n), far = HOLD_OUT * HOLD_OUT, I = invert(T);
  for (let y = y0; y < y1; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, k = y * w + x, i = k * 4;
      let near = false;
      for (let t = 0; t < n; t++) r[t] = Infinity;
      for (const q of spots) {
        const dx = (u - q.x) * q.ix, dy = (v - q.y) * q.iy, d2 = dx * dx + dy * dy;
        if (d2 >= far) continue;
        const d = Math.sqrt(d2);
        if (d < r[q.t]!) { r[q.t] = d; e[q.t] = d * q.s; near = true; }
      }
      // light — свет от починенного, fresh — доля точки, где стоит починенное, held — где ещё сломанное
      let light = 0, fresh = 0, held = 0;
      if (near) for (let t = 0; t < n; t++) {
        const rt = r[t]!;
        if (rt >= HOLD_OUT) continue;
        let own = ramp(rt, HOLD_IN, HOLD_OUT);
        for (let o = 0; o < n && own > 0; o++) {
          if (o === t || r[o]! >= HOLD_OUT) continue;
          const d = Math.min(1, Math.max(0, (e[o]! - e[t]! + OWN) / (2 * OWN)));
          own *= 1 - ramp(r[o]!, HOLD_IN, HOLD_OUT) * (1 - d * d * (3 - 2 * d));
        }
        if (done[t]) { if (own > fresh) fresh = own; const l = rt <= LIGHT_IN ? 1 : (HOLD_OUT - rt) / (HOLD_OUT - LIGHT_IN); if (l > light) light = l; }
        else if (own > held) held = own;
      }
      const a = warm + (1 - warm) * light, n0 = N[i]!, n1 = N[i + 1]!, n2 = N[i + 2]!;
      // Тусклый вид точки — «до», яркий — «после». Там, где рисунки разные, берётся один рисунок в двух красках:
      // на починенном — «после», притушенное до красок «до»; на сломанном — «до», высветленное до красок «после».
      let d0 = O[i]!, d1 = O[i + 1]!, d2 = O[i + 2]!, R = n0, G = n1, B = n2;
      if (held > 0) {
        R += (clamp(T[0]! * d0 + T[1]! * d1 + T[2]! * d2 + T[3]!) - R) * held;
        G += (clamp(T[4]! * d0 + T[5]! * d1 + T[6]! * d2 + T[7]!) - G) * held;
        B += (clamp(T[8]! * d0 + T[9]! * d1 + T[10]! * d2 + T[11]!) - B) * held;
      }
      if (fresh > 0) {
        const p0 = n0 - T[3]!, p1 = n1 - T[7]!, p2 = n2 - T[11]!;
        const b0 = clamp(I[0]! * p0 + I[1]! * p1 + I[2]! * p2), b1 = clamp(I[3]! * p0 + I[4]! * p1 + I[5]! * p2), b2 = clamp(I[6]! * p0 + I[7]! * p1 + I[8]! * p2);
        d0 += (b0 - d0) * fresh; d1 += (b1 - d1) * fresh; d2 += (b2 - d2) * fresh;
      }
      R = d0 + a * (R - d0); G = d1 + a * (G - d1); B = d2 + a * (B - d2);
      if (W && web > 0) {
        // на починенном паутины нет
        const wa = (W[k]! / 255) * web * (1 - fresh);
        if (wa > 0) { R += wa * (WEB_RGB[0] - R); G += wa * (WEB_RGB[1] - G); B += wa * (WEB_RGB[2] - B); }
      }
      out[i] = R; out[i + 1] = G; out[i + 2] = B; out[i + 3] = 255;
    }
  }
}

/**
 * Какая доля точки принадлежит каждому ремонту: правило то же, что в compose (held и fresh там — это оно). Нужно тем, кто
 * кладёт поломку отдельным слоем (src/view/damage.ts): слой режется по этой доле, и чужой ремонт его не чинит. Меняете
 * правило в compose — меняйте и здесь; что они совпадают, держит tests/ruin.test.ts.
 */
export function owners(regions: RuinRegion[]): (u: number, v: number, own: Float32Array) => void {
  const n = regions.length, spots: { t: number; x: number; y: number; ix: number; iy: number; s: number }[] = [];
  regions.forEach((reg, t) => { for (const q of [reg, ...(reg.also ?? [])]) spots.push({ t, x: q.x, y: q.y, ix: 1 / q.rx, iy: 1 / q.ry, s: (q.rx * q.ry) ** 0.25 }); });
  const r = new Float32Array(n), e = new Float32Array(n), far = HOLD_OUT * HOLD_OUT;
  return (u, v, own) => {
    for (let t = 0; t < n; t++) { r[t] = Infinity; own[t] = 0; }
    for (const q of spots) {
      const dx = (u - q.x) * q.ix, dy = (v - q.y) * q.iy, d2 = dx * dx + dy * dy;
      if (d2 >= far) continue;
      const d = Math.sqrt(d2);
      if (d < r[q.t]!) { r[q.t] = d; e[q.t] = d * q.s; }
    }
    for (let t = 0; t < n; t++) {
      if (r[t]! >= HOLD_OUT) continue;
      let o = ramp(r[t]!, HOLD_IN, HOLD_OUT);
      for (let k = 0; k < n && o > 0; k++) {
        if (k === t || r[k]! >= HOLD_OUT) continue;
        const d = Math.min(1, Math.max(0, (e[k]! - e[t]! + OWN) / (2 * OWN)));
        o *= 1 - ramp(r[k]!, HOLD_IN, HOLD_OUT) * (1 - d * d * (3 - 2 * d));
      }
      own[t] = o;
    }
  };
}

/** Разрушенное место в памяти: точки обеих картинок и собранные состояния. */
export class Ruin {
  private made = new Map<string, Promise<Texture>>();
  private ready = new Map<string, Texture>();
  private dead = false;
  constructor(readonly px: RuinPixels) {}
  static read(old: Texture, neu: Texture, web: Texture | null, regions: RuinRegion[], tone: number[]): Ruin {
    const w = old.source.pixelWidth, h = old.source.pixelHeight, img = (t: Texture) => pixels(t.source.resource as CanvasImageSource, w, h);
    let mask: Uint8Array | null = null;
    if (web) { const p = img(web); mask = new Uint8Array(w * h); for (let k = 0; k < mask.length; k++) mask[k] = p[k * 4]!; }
    return new Ruin({ w, h, old: img(old), neu: img(neu), web: mask, regions, tone });
  }
  /** Картинка места после ремонтов done. Считается один раз, полосами: игра в это время рисует кадры. */
  state(done: boolean[], warm: number, web: number): Promise<Texture> {
    const key = done.map((d) => (d ? 1 : 0)).join("");
    let p = this.made.get(key);
    if (p) { this.made.delete(key); this.made.set(key, p); return p; } // недавно спрошенное — в конец очереди на выброс
    p = this.paint(done, warm, web).then((t) => { if (this.dead || this.made.get(key) !== p) { t.destroy(true); throw new Error("ruin dropped"); } this.ready.set(key, t); return t; });
    this.made.set(key, p);
    return p;
  }
  private async paint(done: boolean[], warm: number, web: number): Promise<Texture> {
    const { w, h } = this.px, c = document.createElement("canvas"); c.width = w; c.height = h;
    const cx = c.getContext("2d")!, img = cx.createImageData(w, h);
    let since = performance.now();
    for (let y = 0; y < h; y += BAND) {
      compose(this.px, done, warm, web, img.data, y, Math.min(h, y + BAND));
      if (performance.now() - since >= SLICE_MS) { await new Promise<void>((r) => setTimeout(r)); since = performance.now(); }
    }
    cx.putImageData(img, 0, 0);
    const t = Texture.from(c); t.source.scaleMode = "linear";
    return t;
  }
  /** Держим не больше keep готовых картинок; те, что на экране (busy), не трогаем. */
  trim(keep: number, busy: (Texture | null)[]) {
    for (const key of [...this.made.keys()]) {
      if (this.ready.size <= keep) break;
      const t = this.ready.get(key);
      if (!t || busy.includes(t)) continue;
      this.ready.delete(key); this.made.delete(key); t.destroy(true);
    }
  }
  drop() { this.dead = true; for (const t of this.ready.values()) t.destroy(true); this.ready.clear(); this.made.clear(); }
}

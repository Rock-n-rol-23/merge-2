import { describe, expect, it } from "vitest";
import balance from "../src/config/balance.json";
import regions from "../src/config/zone-regions.json";
import ruined from "../src/config/zone-ruined.json";
import { compose, HOLD_OUT, type RuinPixels, type RuinRegion } from "../src/view/ruin";

/**
 * Разрушенное место собирается по точкам (src/view/ruin.ts). Здесь — правила этой сборки на маленькой картинке:
 * починенное берётся с «после», сломанное остаётся рисунком «до», пока его не починят, паутина уходит с починенного.
 */
const W = 96, H = 96;
/** Два куска рядом и пустой угол: левый — первый ремонт, правый — второй. */
const REG: RuinRegion[] = [{ x: 0.3, y: 0.5, rx: 0.14, ry: 0.2 }, { x: 0.7, y: 0.5, rx: 0.14, ry: 0.2 }];
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
/** «После» светлее «до» в 1,5 раза + 20: такую же подгонку цвета пишет сборка картинок. */
const TONE = [1.5, 0, 0, 20, 0, 1.5, 0, 20, 0, 0, 1.5, 20];
function scene(tone = IDENT, web = false): RuinPixels {
  const old = new Uint8ClampedArray(W * H * 4), neu = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i / W) | 0, o = 40 + ((x * 7 + y * 3) % 50), n = 150 + ((x * 5 + y * 11) % 60);
    old.set([o, o + 10, o + 20, 255], i * 4); neu.set([n, n - 20, n - 40, 255], i * 4);
  }
  return { w: W, h: H, old, neu, web: web ? new Uint8Array(W * H).fill(255) : null, regions: REG, tone };
}
const at = (a: Uint8ClampedArray, u: number, v: number) => { const i = (Math.floor(v * H) * W + Math.floor(u * W)) * 4; return [a[i]!, a[i + 1]!, a[i + 2]!]; };
const run = (src: RuinPixels, done: boolean[], warm: number, web = 0) => { const out = new Uint8ClampedArray(W * H * 4); compose(src, done, warm, web, out); return out; };
const near = (a: number[], b: number[], eps = 1) => a.every((v, i) => Math.abs(v - b[i]!) <= eps);

describe("картинка разрушенного места", () => {
  it("без ремонтов это картинка «до», после всех — картинка «после»", () => {
    const s = scene();
    expect([...run(s, [false, false], 0)]).toEqual([...s.old]);
    expect([...run(s, [true, true], 1)]).toEqual([...s.neu]);
  });
  it("починенное берётся с «после» целиком, даже пока всё место ещё тусклое", () => {
    const s = scene(), out = run(s, [true, false], 0.14);
    expect(near(at(out, 0.3, 0.5), at(s.neu, 0.3, 0.5))).toBe(true);
    expect(near(at(out, 0.3, 0.4), at(s.neu, 0.3, 0.4))).toBe(true);
  });
  it("сломанное не проступает починенным: его точки не зависят от картинки «после»", () => {
    const a = scene(TONE), b = scene(TONE);
    // на «после» в правом куске нарисовано другое — на сборке, где правый ремонт не сделан, этого не видно
    for (let i = 0; i < W * H; i++) if (i % W > W * 0.6 && i % W < W * 0.8) b.neu.set([255, 0, 255], i * 4);
    for (const warm of [0, 0.14, 0.44, 0.75]) expect(at(run(a, [true, false], warm), 0.7, 0.5)).toEqual(at(run(b, [true, false], warm), 0.7, 0.5));
    // а когда его починят — видно
    expect(near(at(run(b, [true, true], 1), 0.7, 0.5), [255, 0, 255])).toBe(true);
  });
  it("сломанное светлеет вместе с местом, не меняя рисунка", () => {
    const s = scene(TONE), o = at(s.old, 0.7, 0.5), bright = o.map((v) => Math.min(255, v * 1.5 + 20));
    expect(near(at(run(s, [false, false], 0), 0.7, 0.5), o)).toBe(true);
    expect(near(at(run(s, [true, false], 0.5), 0.7, 0.5), o.map((v, i) => v + 0.5 * (bright[i]! - v)), 1.5)).toBe(true);
  });
  it("вдали от кусков место теплеет ровно на свою долю", () => {
    const s = scene(), o = at(s.old, 0.05, 0.05), n = at(s.neu, 0.05, 0.05);
    expect(near(at(run(s, [true, false], 0.3), 0.05, 0.05), o.map((v, i) => v + 0.3 * (n[i]! - v)), 1.5)).toBe(true);
  });
  it("паутина лежит на непочиненном и уходит с починенного", () => {
    const s = scene(IDENT, true), web = [229.5, 237.15, 242.25];
    expect(near(at(run(s, [false, false], 0, 1), 0.05, 0.05), web, 1.5)).toBe(true);
    const out = run(s, [true, false], 0.14, 0.55);
    expect(near(at(out, 0.3, 0.5), at(s.neu, 0.3, 0.5))).toBe(true);
    const o = at(run(scene(), [true, false], 0.14, 0), 0.7, 0.5);
    expect(near(at(out, 0.7, 0.5), o.map((v, i) => v + 0.55 * (web[i]! - v)), 1.5)).toBe(true);
    expect(near(at(run(s, [true, false], 0.14, 0), 0.7, 0.5), o)).toBe(true);
  });
  it("картинку можно собирать полосами: результат тот же", () => {
    const s = scene(TONE, true), whole = run(s, [true, false], 0.29, 0.55), parts = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y += 17) compose(s, [true, false], 0.29, 0.55, parts, y, Math.min(H, y + 17));
    expect([...parts]).toEqual([...whole]);
  });
});

describe("разрушенные места в настройках", () => {
  const zones = balance.chapters.flatMap((c) => c.zones);
  it("у каждого места из zone-ruined.json есть подгонка цвета и кусок на каждый ремонт", () => {
    expect(Object.keys(ruined).length).toBeGreaterThan(0);
    for (const [id, cfg] of Object.entries(ruined)) {
      const zone = zones.find((z) => z.id === id);
      expect(zone, id).toBeTruthy();
      expect(cfg.tone.length, id).toBe(12);
      expect(cfg.tone.every((v) => Number.isFinite(v)), id).toBe(true);
      for (const [task] of zone!.tasks) expect((regions as Record<string, Record<string, RuinRegion>>)[id]?.[task as string], `${id}.${task}`).toBeTruthy();
    }
  });
  it("середина куска каждого ремонта принадлежит ему самому: соседний ремонт его не чинит", () => {
    for (const id of Object.keys(ruined)) {
      const zone = zones.find((z) => z.id === id)!, regs = zone.tasks.map(([t]) => (regions as Record<string, Record<string, RuinRegion>>)[id]![t as string]!);
      const n = 64, blank = new Uint8ClampedArray(n * n * 4), white = new Uint8ClampedArray(n * n * 4).fill(255);
      const src: RuinPixels = { w: n, h: n, old: blank, neu: white, web: null, regions: regs, tone: IDENT };
      regs.forEach((q, t) => {
        // починено всё, кроме этого ремонта: середина его куска остаётся «до»
        const out = new Uint8ClampedArray(n * n * 4); compose(src, regs.map((_, i) => i !== t), 0, 0, out);
        const i = (Math.min(n - 1, Math.floor(q.y * n)) * n + Math.min(n - 1, Math.floor(q.x * n))) * 4;
        expect(out[i], `${id}: ремонт ${zone.tasks[t]![0]}`).toBeLessThan(40);
      });
    }
    expect(HOLD_OUT).toBeGreaterThan(1);
  });
});

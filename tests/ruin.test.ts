import { describe, expect, it } from "vitest";
import balance from "../src/config/balance.json";
import regions from "../src/config/zone-regions.json";
import ruined from "../src/config/zone-ruined.json";
import damage from "../src/config/zone-damage.json";
import { artFile, fitTone, KINDS, lay, reach, webMask } from "../src/view/damage";
import { compose, HOLD_OUT, owners, type RuinPixels, type RuinRegion } from "../src/view/ruin";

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

/**
 * Места без нарисованного «до» (zone-damage.json): поломка каждого ремонта — отдельный слой поверх прежней картинки
 * (src/view/damage.ts). Здесь — правила, по которым слой режется и из чего собирается место; сам рисунок проверяет сценарий wreck.
 */
describe("слои поломок", () => {
  const zones = balance.chapters.filter((c) => !("draft" in c && c.draft)).flatMap((c) => c.zones), REGS = regions as Record<string, Record<string, RuinRegion>>;
  const regsOf = (id: string) => zones.find((z) => z.id === id)!.tasks.map(([t]) => REGS[id]![t as string]!);
  const n = 64;

  it("доля точки у ремонта та же, что в compose: слой поломки и ремонт делят картинку одинаково", () => {
    const blank = new Uint8ClampedArray(n * n * 4), white = new Uint8ClampedArray(n * n * 4).fill(255), own = new Float32Array(6);
    for (const zone of zones) {
      const regs = regsOf(zone.id), at = owners(regs), src: RuinPixels = { w: n, h: n, old: blank, neu: white, web: null, regions: regs, tone: IDENT };
      regs.forEach((_, t) => {
        // починено всё, кроме t, место тёплое целиком: точка тёмная ровно настолько, насколько принадлежит t
        const out = new Uint8ClampedArray(n * n * 4); compose(src, regs.map((_, i) => i !== t), 1, 0, out);
        let worst = 0;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { at((x + 0.5) / n, (y + 0.5) / n, own); worst = Math.max(worst, Math.abs(255 * (1 - own[t]!) - out[(y * n + x) * 4]!)); }
        expect(worst, `${zone.id}: ремонт ${zone.tasks[t]![0]}`).toBeLessThanOrEqual(1);
      });
    }
  });
  it("слой лежит в своём куске, соседей не трогает, а после своего ремонта от него не остаётся следа", () => {
    for (const zone of zones) {
      const regs = regsOf(zone.id), at = owners(regs), own = new Float32Array(regs.length);
      regs.forEach((q, t) => {
        const C = new Uint8ClampedArray(n * n * 4); for (let i = 3; i < C.length; i += 4) C[i] = 255;
        const box = reach(q, n, n), D = new Uint8ClampedArray(box.w * box.h * 4); for (let i = 0; i < D.length; i += 4) { D[i] = 255; D[i + 3] = 255; }
        lay(C, D, n, n, box, at, regs.length, t);
        let mine = 0, alien = 0;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { at((x + 0.5) / n, (y + 0.5) / n, own); const red = C[(y * n + x) * 4]!; if (own[t]! > 0.999) mine = Math.max(mine, 255 - red); if (own[t]! < 0.5) alien = Math.max(alien, red); }
        expect(mine, `${zone.id}.${zone.tasks[t]![0]}: в своём куске слой лежит целиком`).toBeLessThanOrEqual(1);
        expect(alien, `${zone.id}.${zone.tasks[t]![0]}: в чужом куске слоя нет`).toBe(0);
        // починили только t: красного слоя на картинке почти нет (на узкой кромке куска — не больше восьмой доли)
        const white = new Uint8ClampedArray(n * n * 4).fill(255), out = new Uint8ClampedArray(n * n * 4);
        compose({ w: n, h: n, old: C, neu: white, web: null, regions: regs, tone: IDENT }, regs.map((_, i) => i === t), 0, 0, out);
        let left = 0; for (let i = 0; i < out.length; i += 4) left = Math.max(left, out[i]! - out[i + 1]!);
        expect(left, `${zone.id}.${zone.tasks[t]![0]}: след слоя после ремонта`).toBeLessThanOrEqual(34);
      });
    }
  });
  it("подгонка цвета находит преобразование, которым «после» получено из «до»", () => {
    const T = [1.6, 0.2, -0.1, 12, 0.1, 1.4, 0.05, 8, -0.05, 0.15, 1.3, 20], C = new Uint8ClampedArray(4000 * 4), N = new Uint8ClampedArray(4000 * 4);
    for (let k = 0, s = 7; k < 4000; k++) {
      const c = [0, 0, 0].map(() => { s = (s * 1103515245 + 12345) >>> 0; return 20 + (s >>> 16) % 100; });
      C.set([...c, 255], k * 4); N.set([0, 1, 2].map((i) => T[i * 4]! * c[0]! + T[i * 4 + 1]! * c[1]! + T[i * 4 + 2]! * c[2]! + T[i * 4 + 3]!).concat(255), k * 4);
    }
    fitTone(C, N, 1).forEach((v, i) => expect(Math.abs(v - T[i]!), `коэффициент ${i}`).toBeLessThan(i % 4 === 3 ? 2 : 0.03));
    // одноцветная картинка: преобразование не единственное, но свою краску оно переводит куда надо
    const flat = fitTone(new Uint8ClampedArray(400).fill(90), new Uint8ClampedArray(400).fill(200));
    for (let c = 0; c < 3; c++) expect(Math.abs(90 * (flat[c * 4]! + flat[c * 4 + 1]! + flat[c * 4 + 2]!) + flat[c * 4 + 3]! - 200), `канал ${c}`).toBeLessThan(3);
  });
  it("паутина, снятая в отдельный слой, возвращается с прежней яркостью", () => {
    const C = new Uint8ClampedArray([80, 90, 100, 255, 80, 90, 100, 255, 60, 60, 60, 255]), O = new Uint8ClampedArray([200, 205, 210, 255, 82, 91, 101, 255, 60, 60, 60, 255]);
    const m = webMask(O, C), lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b, a = m[0]! / 255;
    expect(m[1]).toBe(0); expect(m[2]).toBe(0);
    expect(Math.abs(lum(80 + a * (229.5 - 80), 90 + a * (237.15 - 90), 100 + a * (242.25 - 100)) - lum(200, 205, 210))).toBeLessThan(1.5);
  });
  it("у каждого места игры есть разрушенное «до»: нарисованное или слоями, но не оба сразу", () => {
    for (const z of zones) expect(Number(z.id in ruined) + Number(z.id in damage.zones), z.id).toBe(1);
    for (const id of Object.keys(damage.zones)) expect(zones.some((z) => z.id === id), id).toBe(true);
    expect(damage.file).toContain("{zone}"); expect(damage.file).toContain("{task}"); expect(damage.dir).toMatch(/^[\w/-]+$/);
  });
  it("файл художника в папке слоёв подменяет рисунок из кода: сборка видит файл, игра берёт его по имени места и ремонта", async () => {
    // Список папки читает та же функция, что и сборка (vite.config.ts); путь в игре собирает artFile.
    const { damageArt } = await import("../tools/damage-art.mjs" as string) as { damageArt: (dir: string | URL) => string[] };
    // Типов Node в проверке типов игры нет, поэтому модули Node берём без них.
    const node = (name: string) => import(/* @vite-ignore */ name) as Promise<Record<string, (...a: unknown[]) => string>>;
    const { mkdtempSync, writeFileSync, rmSync } = await node("node:fs"), { tmpdir } = await node("node:os"), { join } = await node("node:path");
    const dir = mkdtempSync(join(tmpdir(), "damage-"));
    try {
      expect(damageArt(join(dir, "нет-такой"))).toEqual([]);
      expect(damageArt(dir)).toEqual([]);
      for (const f of ["living_sofa.webp", "pier_boat.webp", ".DS_Store", "заметки.txt"]) writeFileSync(join(dir, f), "");
      const have = damageArt(dir);
      expect(have).toEqual(["living_sofa.webp", "pier_boat.webp"]);
      expect(artFile("living", "sofa", have)).toBe(`${damage.dir}/living_sofa.webp`);
      expect(artFile("pier", "boat", have)).toBe(`${damage.dir}/pier_boat.webp`);
      // файла нет — поломку рисует код
      expect(artFile("living", "carpet", have)).toBeNull();
      expect(artFile("living", "sofa", [])).toBeNull();
    } finally { rmSync(dir, { recursive: true, force: true }); }
    // в самой игре список тот, что лежит в папке сейчас
    expect(__DAMAGE_ART__).toEqual(damageArt(new URL(`../public/assets/${damage.dir}/`, import.meta.url)));
  });
  it("у каждого ремонта своя поломка: мазки известных видов, и хотя бы один лежит в куске этого ремонта", () => {
    type M = { k: string; at?: number[]; to?: number[]; pts?: number[][] };
    for (const [id, tasks] of Object.entries(damage.zones as unknown as Record<string, Record<string, M[]>>)) {
      const zone = zones.find((z) => z.id === id)!, at = owners(regsOf(id)), own = new Float32Array(zone.tasks.length);
      expect(Object.keys(tasks).sort(), id).toEqual(zone.tasks.map(([t]) => t as string).sort());
      zone.tasks.forEach(([task], t) => {
        const marks = tasks[task as string]!, name = `${id}.${task}`;
        expect(marks.length, name).toBeGreaterThanOrEqual(2);
        let inside = 0;
        for (const m of marks) {
          expect(KINDS, `${name}: мазок ${m.k}`).toContain(m.k);
          const pts = m.pts ?? [m.at!, ...(m.to ? [m.to] : [])];
          for (const q of pts) { expect(q.length === 2 && q.every((v) => v >= 0 && v <= 1), `${name}: точка ${JSON.stringify(q)}`).toBe(true); }
          const mid = [pts.reduce((a, q) => a + q[0]!, 0) / pts.length, pts.reduce((a, q) => a + q[1]!, 0) / pts.length];
          at(mid[0]!, mid[1]!, own); if (own[t]! > 0.5) inside++;
        }
        expect(inside, `${name}: мазков в своём куске`).toBeGreaterThanOrEqual(2);
      });
    }
  });
});

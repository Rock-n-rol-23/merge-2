// Воронка первой игры: какие события в неё попадают, что переживает запись в хранилище и что отдаёт отчёт.
// То, что сводка лежит в localStorage и цела после перезагрузки страницы, проверяет сквозной сценарий funnel.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FUNNEL_COUNTS, FUNNEL_KEY, FUNNEL_STEPS, funnelApply, newFunnel, readFunnel, type AnalyticsEvent, type Funnel } from "../src/services/analytics";

const ev = (name: string, params: AnalyticsEvent["params"] = {}, at = 1000): AnalyticsEvent => ({ name, at, params: { platform: "standalone", version: "0.3.0", ...params } });
const play = (list: [string, AnalyticsEvent["params"]?, number?][], f: Funnel = newFunnel(0)) => list.reduce((acc, [n, p, at]) => funnelApply(acc, ev(n, p, at)), f);

describe("воронка", () => {
  it("ключ хранилища и набор вех — как в задании", () => {
    expect(FUNNEL_KEY).toBe("lighthouse-manor.funnel");
    expect([...FUNNEL_STEPS]).toEqual(["intro_done", "ftue_step_1", "ftue_step_2", "ftue_step_3", "ftue_step_4", "ftue_step_5", "ftue_step_6", "ftue_step_7", "first_repair", "second_repair"]);
    expect([...FUNNEL_COUNTS]).toEqual(["sessions", "orders_done", "energy_empty", "rewarded_complete", "interstitial_shown", "purchases"]);
  });

  it("первая игра по шагам: вехи ставятся один раз и по порядку, счётчики растут", () => {
    const f = play([
      ["session_start", {}, 10], ["ftue_step", { step: 0 }, 10], ["intro_done", {}, 4000],
      ["ftue_step", { step: 1 }, 9000], ["ftue_step", { step: 2 }, 15000], ["order_complete", {}, 20000], ["ftue_step", { step: 3 }, 20000],
      ["repair", { task: "porch.steps" }, 30000], ["ftue_step", { step: 4 }, 30000], ["ftue_step", { step: 5 }, 50000], ["order_complete", {}, 52000],
      ["ftue_step", { step: 6 }, 70000], ["repair", { task: "porch.door" }, 90000], ["ftue_step", { step: 7 }, 90000],
      ["energy_empty", {}, 200000], ["energy_empty", {}, 300000],
    ]);
    expect(f.startedAt).toBe(10);
    expect(f.steps).toEqual({ intro_done: 4000, ftue_step_1: 9000, ftue_step_2: 15000, ftue_step_3: 20000, ftue_step_4: 30000, ftue_step_5: 50000, ftue_step_6: 70000, ftue_step_7: 90000, first_repair: 30000, second_repair: 90000 });
    expect(f.counts).toEqual({ sessions: 1, orders_done: 2, energy_empty: 2, rewarded_complete: 0, interstitial_shown: 0, purchases: 0 });
    expect(f.repairs).toBe(2);
    expect(f.version).toBe("0.3.0");
    expect(f.platform).toBe("standalone");
    expect(f.updatedAt).toBe(300000);
  });

  it("повтор вехи время не переписывает; третий ремонт вехой не считается", () => {
    const f = play([["ftue_step", { step: 1 }, 100], ["ftue_step", { step: 1 }, 900], ["intro_done", {}, 50], ["intro_done", {}, 60], ["repair", {}, 1], ["repair", {}, 2], ["repair", {}, 3]]);
    expect(f.steps.ftue_step_1).toBe(100);
    expect(f.steps.intro_done).toBe(50);
    expect([f.steps.first_repair, f.steps.second_repair, f.repairs]).toEqual([1, 2, 3]);
  });

  it("сводка, начатая посреди старой игры: двадцатый ремонт не называется первым", () => {
    const f = play([["repair", { task: "kitchen.stove", n: 20 }, 100], ["repair", { task: "kitchen.sink", n: 21 }, 200]]);
    expect(f.steps.first_repair).toBeUndefined();
    expect(f.steps.second_repair).toBeUndefined();
    expect(f.repairs).toBe(21);
  });

  it("реклама и покупки: досмотренный ролик, показанная вставка и удачная покупка считаются, остальное нет", () => {
    const f = play([
      ["ad_complete", { type: "rewarded", result: "rewarded" }], ["ad_complete", { type: "rewarded", result: "closed" }], ["ad_complete", { type: "rewarded", result: "late" }],
      ["ad_error", { type: "rewarded" }], ["ad_start", { type: "rewarded" }],
      ["ad_complete", { type: "interstitial", result: "shown" }], ["ad_complete", { type: "interstitial", result: "skipped" }],
      ["iap_start", {}], ["iap_fail", {}], ["iap_success", {}],
    ]);
    expect(f.counts.rewarded_complete).toBe(2);
    expect(f.counts.interstitial_shown).toBe(1);
    expect(f.counts.purchases).toBe(1);
  });

  it("событие не из воронки сводку не трогает: тот же объект, записи в хранилище не будет", () => {
    const f = newFunnel(5);
    for (const n of ["merge", "sell_warn", "level_up", "currency_source", "error", "beam_fire", "ftue_hook"]) expect(funnelApply(f, ev(n))).toBe(f);
    expect(funnelApply(f, ev("ftue_step", { step: 9 }))).toBe(f);
    expect(funnelApply(f, ev("ftue_step", { step: "x" }))).toBe(f);
  });

  it("новая игра (шаг 0) начинает сводку заново", () => {
    const old = play([["ftue_step", { step: 1 }, 100], ["order_complete", {}, 200], ["repair", {}, 300]]);
    const f = funnelApply(old, ev("ftue_step", { step: 0 }, 5000));
    expect(f.startedAt).toBe(5000);
    expect(f.steps).toEqual({});
    expect(f.counts.orders_done).toBe(0);
    expect(f.counts.sessions).toBe(1);
    expect(f.repairs).toBe(0);
  });

  it("сводка переживает запись и чтение: что записали, то и прочли", () => {
    const f = play([["session_start", {}, 1], ["intro_done", {}, 2], ["ftue_step", { step: 1 }, 3], ["repair", {}, 4], ["iap_success", {}, 5]], newFunnel(1, "0.3.0", "standalone"));
    expect(readFunnel(JSON.parse(JSON.stringify(f)), 999)).toEqual(f);
  });

  it("битая, чужая и устаревшая запись читается как пустая сводка, а не роняет игру", () => {
    for (const raw of [null, undefined, 5, "x", [], {}, { v: 2 }, { v: 1, steps: "nope", counts: 7 }]) {
      const f = readFunnel(raw, 77);
      expect(f.v).toBe(1);
      expect(f.counts.sessions).toBe(0);
      expect(f.steps).toEqual({});
    }
    const odd = readFunnel({ v: 1, startedAt: -5, steps: { intro_done: "soon", ftue_step_1: 12, hack: 1 }, counts: { orders_done: 2.9, purchases: -1, sessions: Infinity }, repairs: "many", version: 7 }, 77);
    expect(odd.startedAt).toBe(77);
    expect(odd.steps).toEqual({ ftue_step_1: 12 });
    expect(odd.counts).toEqual({ sessions: 0, orders_done: 2, energy_empty: 0, rewarded_complete: 0, interstitial_shown: 0, purchases: 0 });
    expect(odd.repairs).toBe(0);
    expect(odd.version).toBe("");
  });
});

describe("воронка в хранилище", () => {
  beforeEach(() => { vi.resetModules(); vi.unstubAllGlobals(); });
  const storage = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), map: m }; };
  const load = async () => { vi.stubGlobal("__PLATFORM__", "standalone"); vi.stubGlobal("__VERSION__", "0.3.0"); return import("../src/services/analytics"); };

  it("событие воронки сразу пишется в localStorage, а после «перезагрузки» сводка продолжается с того же места", async () => {
    const ls = storage(); vi.stubGlobal("localStorage", ls);
    let a = await load();
    a.track("session_start"); a.track("ftue_step", { step: 0 }); a.track("intro_done"); a.track("ftue_step", { step: 1 }); a.track("merge", { n: 1 });
    const saved = JSON.parse(ls.map.get(a.FUNNEL_KEY)!);
    expect(Object.keys(saved.steps)).toEqual(["intro_done", "ftue_step_1"]);
    // Перезагрузка: модуль загружен заново, память пуста, хранилище то же.
    vi.resetModules(); a = await load();
    expect(Object.keys(a.getFunnel().steps)).toEqual(["intro_done", "ftue_step_1"]);
    a.track("session_start"); a.track("ftue_step", { step: 2 });
    const again = JSON.parse(ls.map.get(a.FUNNEL_KEY)!);
    expect(Object.keys(again.steps)).toEqual(["intro_done", "ftue_step_1", "ftue_step_2"]);
    expect(again.counts.sessions).toBe(2);
    expect(again.steps.intro_done).toBe(saved.steps.intro_done);
  });

  it("хранилища нет или оно отказывает: событие не теряется и игра не падает", async () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); } });
    const a = await load();
    expect(() => { a.track("intro_done"); a.track("ftue_step", { step: 1 }); }).not.toThrow();
    expect(Object.keys(a.getFunnel().steps)).toEqual(["intro_done", "ftue_step_1"]);
  });

  it("отчёт: сводка, секунды до каждой вехи, последняя веха и события; личных данных в нём нет", async () => {
    vi.stubGlobal("localStorage", storage());
    const a = await load();
    a.track("ftue_step", { step: 0 }); a.track("intro_done"); a.track("ftue_step", { step: 1 }); a.track("order_complete", { coins: 10 });
    const r = a.funnelReport();
    expect(r.game).toBe("lighthouse-manor");
    expect(r.lastStep).toBe("ftue_step_1");
    expect(r.reachedAfterSec.intro_done).toBeGreaterThanOrEqual(0);
    expect(r.reachedAfterSec.ftue_step_7).toBeNull();
    expect(r.events.map((e) => e.name)).toEqual(["ftue_step", "intro_done", "ftue_step", "order_complete"]);
    expect(r.funnel.counts.orders_done).toBe(1);
    expect(JSON.stringify(r)).not.toMatch(/http|@|email|userAgent|location|referrer/i);
  });
});

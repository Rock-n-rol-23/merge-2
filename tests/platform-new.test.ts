import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveData } from "../src/core/types";
import { AD_MAX_MS, AD_START_TIMEOUT_MS, CALL_TIMEOUT_MS, INIT_TIMEOUT_MS, browserLang, normalizeLang } from "../src/platform/base";
import { GameDistributionAdapter } from "../src/platform/gamedistribution";
import { metricaSink } from "../src/platform/metrica";
import { StandaloneAdapter } from "../src/platform/standalone";
import { VkAdapter } from "../src/platform/vk";

// Живых SDK здесь нет: площадку изображают поддельные vkBridge и gdsdk, написанные по документации.
const never = () => new Promise<never>(() => {});
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("window", {});
  vi.stubGlobal("location", { search: "", origin: "https://example.test", pathname: "/game/", href: "https://example.test/game/?vk_user_id=1&sign=x" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("язык площадки", () => {
  it.each([
    ["pt", "pt"], ["pt-BR", "pt"], ["pt_PT", "pt"], ["PT-br", "pt"],
    ["ru", "ru"], ["ru-RU", "ru"], ["be", "ru"], ["kk", "ru"], ["uk", "ru"], ["uz", "ru"],
    ["en", "en"], ["en_US", "en"], ["es", "en"], ["de-DE", "en"], ["", "en"], [undefined, "en"], [7, "en"],
  ])("%s → %s", (code, lang) => expect(normalizeLang(code)).toBe(lang));

  it("обычная сборка берёт первый язык браузера, а без него — английский", () => {
    const lang = (nav: unknown) => { vi.stubGlobal("navigator", nav); return new StandaloneAdapter().getLanguage(); };
    expect(lang({ languages: ["pt-BR", "en"], language: "en" })).toBe("pt");
    expect(lang({ language: "ru-RU" })).toBe("ru");
    expect(lang({ languages: [], language: "pt-PT" })).toBe("pt");
    expect(lang({})).toBe("en");
    vi.stubGlobal("navigator", undefined);
    expect(browserLang()).toBe("en");
  });
});

type Answer = (params: Record<string, unknown>) => unknown;
/** Поддельный VK Bridge с хранилищем: длинное значение обрезает молча, как настоящий. */
function fakeVk(over: Record<string, Answer> = {}) {
  const store = new Map<string, string>(), sent: string[] = [], listeners: Array<(e: unknown) => void> = [];
  const base: Record<string, Answer> = {
    VKWebAppInit: () => ({ result: true }),
    VKWebAppCheckNativeAds: () => ({ result: true }),
    VKWebAppShowNativeAds: () => ({ result: true }),
    VKWebAppStorageSet: ({ key, value }) => {
      expect(key).toMatch(/^[a-zA-Z_\-0-9]{1,100}$/);
      const v = String(value);
      store.set(String(key), JSON.stringify(v).length > 2236 ? v.slice(0, 1000) : v);
      return { result: true };
    },
    VKWebAppStorageGet: ({ keys }) => ({ keys: (keys as string[]).map((key) => ({ key, value: store.get(key) ?? "" })) }),
  };
  const on = { ...base, ...over };
  (window as unknown as { vkBridge: unknown }).vkBridge = {
    send: async (method: string, params: Record<string, unknown> = {}) => { sent.push(method); return on[method]!(params); },
    subscribe: (cb: (e: unknown) => void) => listeners.push(cb),
  };
  return { store, sent, on, base, emit: (type: string) => listeners.forEach((cb) => cb({ detail: { type } })) };
}
async function vk(over: Record<string, Answer> = {}) {
  const fake = fakeVk(over), pf = new VkAdapter();
  await pf.init();
  await tick();
  return { pf, ...fake };
}
/** Сохранение заданной длины с кавычками и кириллицей. */
const save = (turns: number, items: number) => ({ v: 3, turns, name: "Маяк", items: Array.from({ length: items }, (_, i) => ({ id: `item"${i}` })) }) as unknown as SaveData;

describe("ВКонтакте: реклама", () => {
  it("просмотр засчитан — награда ровно одна, и игра на время ролика стоит", async () => {
    let done = (_: unknown) => {};
    const { pf } = await vk({ VKWebAppShowNativeAds: () => new Promise((r) => { done = r; }) });
    const give = vi.fn(), log: string[] = [];
    pf.onPause(() => log.push("pause")); pf.onResume(() => log.push("resume"));
    expect(pf.hasRewarded()).toBe(true);
    const ad = pf.showRewarded("energy", give);
    await tick();
    expect(log).toEqual(["pause"]); expect(give).not.toHaveBeenCalled();
    done({ result: true }); done({ result: true });
    expect(await ad).toBe("rewarded");
    expect(give).toHaveBeenCalledTimes(1); expect(log).toEqual(["pause", "resume"]);
  });

  it.each<[string, Answer, string]>([
    ["ответ false", () => ({ result: false }), "closed"],
    ["отказ", () => Promise.reject(new Error("no")), "closed"],
    ["пустой ответ", () => undefined, "closed"],
    ["вызов бросил ошибку", () => { throw new Error("no"); }, "closed"],
  ])("%s — награды нет", async (_name, show, answer) => {
    const { pf } = await vk({ VKWebAppShowNativeAds: show }), give = vi.fn();
    expect(await pf.showRewarded("energy", give)).toBe(answer);
    expect(give).not.toHaveBeenCalled();
  });

  it("площадка молчит — игра продолжается в срок, а опоздавшая награда приходит один раз", async () => {
    let done = (_: unknown) => {};
    const { pf } = await vk({ VKWebAppShowNativeAds: () => new Promise((r) => { done = r; }) });
    const give = vi.fn(), resumed = vi.fn(), ended = vi.fn();
    pf.onResume(resumed);
    void pf.showRewarded("energy", give).then(ended);
    await tick(AD_MAX_MS - 1); expect(ended).not.toHaveBeenCalled();
    await tick(2); expect(ended).toHaveBeenCalledWith("closed");
    expect(resumed).toHaveBeenCalledTimes(1); expect(give).not.toHaveBeenCalled();
    done({ result: true }); await tick();
    expect(give).toHaveBeenCalledTimes(1);
  });

  it("проверка рекламы молчит — кнопки нет, показ кончается в срок и ролик не запускается", async () => {
    const { pf, sent } = await vk({ VKWebAppCheckNativeAds: never }), ended = vi.fn(), give = vi.fn();
    expect(pf.hasRewarded()).toBe(false);
    void pf.showRewarded("energy", give).then(ended);
    await tick(CALL_TIMEOUT_MS + 1);
    expect(ended).toHaveBeenCalledWith("error"); expect(give).not.toHaveBeenCalled();
    expect(sent).not.toContain("VKWebAppShowNativeAds");
  });

  it("реклама между делами: показана, нет в наличии", async () => {
    const { pf, on } = await vk(), seen = vi.fn();
    expect(await pf.showInterstitial("repair", seen)).toBe("shown"); expect(seen).toHaveBeenCalledTimes(1);
    on.VKWebAppCheckNativeAds = () => ({ result: false });
    expect(await pf.showInterstitial("repair", seen)).toBe("skipped"); expect(seen).toHaveBeenCalledTimes(1);
  });

  it("не ответила на запуск — SDK нет; покупок нет никогда", async () => {
    fakeVk({ VKWebAppInit: never });
    const pf = new VkAdapter(), init = pf.init();
    await tick(INIT_TIMEOUT_MS + 1); await init;
    expect(pf.sdkOk).toBe(false); expect(pf.supportsPurchases()).toBe(false);
    expect(await pf.purchase("noads")).toEqual({ ok: false, reason: "unsupported" });
  });

  it("свёрнутое приложение ставит игру на паузу; язык — из адреса", async () => {
    const { pf, emit } = await vk(), log: string[] = [];
    pf.onPause(() => log.push("pause")); pf.onResume(() => log.push("resume"));
    emit("VKWebAppViewHide"); emit("VKWebAppViewRestore");
    expect(log).toEqual(["pause", "resume"]);
    for (const [code, lang] of [["pt", "pt"], ["ua", "ru"], ["kz", "ru"], ["es", "en"]]) {
      vi.stubGlobal("location", { search: `?vk_language=${code}` });
      expect(pf.getLanguage()).toBe(lang);
    }
  });
});

describe("ВКонтакте: облако", () => {
  it("длинное сохранение возвращается целым, и каждый кусок короче предела", async () => {
    const { pf, store } = await vk(), data = save(5, 700);
    expect(JSON.stringify(data).length).toBeGreaterThan(6000);
    expect(await pf.saveSave(data, true)).toBe(true);
    for (const v of store.values()) expect(v.length).toBeLessThanOrEqual(2000);
    expect(await new VkAdapterOn().loadSave()).toEqual({ ok: true, save: data });
  });

  it("пустое облако — это пусто, а отказ и молчание — «не прочитано»", async () => {
    const { pf, on } = await vk();
    expect(await pf.loadSave()).toEqual({ ok: true, save: null });
    on.VKWebAppStorageGet = () => ({ keys: [] });
    expect(await pf.loadSave()).toEqual({ ok: true, save: null });
    on.VKWebAppStorageGet = () => Promise.reject(new Error("flood"));
    expect(await pf.loadSave()).toEqual({ ok: false });
    on.VKWebAppStorageGet = never;
    const r = pf.loadSave(); await tick(CALL_TIMEOUT_MS + 1);
    expect(await r).toEqual({ ok: false });
  });

  it("кусков обещано четыре, а лежит три — такое сохранение не загружается", async () => {
    const { pf, store } = await vk();
    let items = 100; while (JSON.stringify(JSON.stringify(save(1, items))).length < 7000) items++;
    await pf.saveSave(save(1, items), true);
    expect([...store.keys()].sort()).toEqual(["save_0_0", "save_0_1", "save_0_2", "save_0_3", "save_meta"]);
    store.delete("save_0_3");
    expect(await pf.loadSave()).toEqual({ ok: false });
  });

  it("короткая запись после длинной и длинная после короткой не смешиваются", async () => {
    const { pf } = await vk();
    for (const data of [save(1, 700), save(2, 650), save(3, 2), save(4, 1), save(5, 700)]) {
      expect(await pf.saveSave(data, true)).toBe(true);
      expect(await new VkAdapterOn().loadSave()).toEqual({ ok: true, save: data });
    }
  });

  it("запись оборвалась — в облаке остаётся прежняя игра, и следующая запись проходит", async () => {
    const { pf, on, base } = await vk();
    await pf.saveSave(save(1, 700), true); await pf.saveSave(save(2, 700), true);
    let left = 2;
    on.VKWebAppStorageSet = (p) => (left-- > 0 ? base.VKWebAppStorageSet!(p) : Promise.reject(new Error("flood")));
    expect(await pf.saveSave(save(3, 700), true)).toBe(false);
    expect(await new VkAdapterOn().loadSave()).toEqual({ ok: true, save: save(2, 700) });
    on.VKWebAppStorageSet = base.VKWebAppStorageSet!;
    expect(await pf.saveSave(save(4, 700), true)).toBe(true);
    expect(await new VkAdapterOn().loadSave()).toEqual({ ok: true, save: save(4, 700) });
  });

  it("последняя копия испорчена — загружается предыдущая, и запись продолжается с неё", async () => {
    const { pf, store } = await vk();
    await pf.saveSave(save(1, 700), true); await pf.saveSave(save(2, 700), true);
    store.delete("save_1_1");
    const again = new VkAdapterOn();
    expect(await again.loadSave()).toEqual({ ok: true, save: save(1, 700) });
    expect(await again.saveSave(save(3, 700), true)).toBe(true);
    expect(await pf.loadSave()).toEqual({ ok: true, save: save(3, 700) });
  });

  it("страницу закрывают посреди записи — всё уходит сразу и целым", async () => {
    const { pf, on, base } = await vk();
    await pf.saveSave(save(1, 700), true);
    on.VKWebAppStorageSet = (p) => new Promise((r) => setTimeout(() => r(base.VKWebAppStorageSet!(p)), 50));
    const first = pf.saveSave(save(2, 700), true); await tick(60);
    const last = pf.saveSave(save(3, 700), false, true); await tick(200);
    expect(await first).toBe(false); expect(await last).toBe(true);
    expect(await new VkAdapterOn().loadSave()).toEqual({ ok: true, save: save(3, 700) });
  });

  it("час игры с записью каждые десять секунд укладывается в тысячу вызовов", async () => {
    const { pf, sent } = await vk();
    sent.length = 0;
    for (let i = 0; i < 360; i++) { void pf.saveSave(save(i, 400)); await tick(10_000); }
    const calls = sent.filter((m) => m.startsWith("VKWebAppStorage")).length;
    expect(calls).toBeGreaterThan(100); expect(calls).toBeLessThan(1000);
  });
});
/** Та же площадка, открытая заново: о прошлых записях адаптер ничего не помнит. */
class VkAdapterOn extends VkAdapter {
  constructor() { super(); (this as unknown as { bridge: unknown }).bridge = (window as unknown as { vkBridge: unknown }).vkBridge; }
}

describe("GameDistribution", () => {
  async function gd(showAd: () => unknown = never, preloadAd: () => unknown = () => Promise.resolve()) {
    vi.stubEnv("VITE_GD_GAME_ID", "test-id");
    const sdk = { showAd: vi.fn(showAd), preloadAd: vi.fn(preloadAd) };
    Object.assign(window, { gdsdk: sdk });
    const pf = new GameDistributionAdapter();
    await pf.init();
    const options = (window as unknown as { GD_OPTIONS: { gameId: string; onEvent(e: { name: string }): void } }).GD_OPTIONS;
    const emit = (name: string) => options.onEvent({ name }), log: string[] = [];
    pf.onPause(() => log.push("pause")); pf.onResume(() => log.push("resume"));
    return { pf, sdk, emit, log, options };
  }

  it("без номера игры SDK нет, и в сеть никто не ходит", async () => {
    vi.stubEnv("VITE_GD_GAME_ID", "");
    const createElement = vi.fn(); vi.stubGlobal("document", { createElement });
    const pf = new GameDistributionAdapter(); await pf.init();
    expect(pf.sdkOk).toBe(false); expect(createElement).not.toHaveBeenCalled(); expect(pf.hasRewarded()).toBe(false);
  });

  it("скрипт загрузился, а gdsdk не появился — SDK нет", async () => {
    vi.stubEnv("VITE_GD_GAME_ID", "test-id");
    const script: { onload?: () => void; id?: string } = {};
    vi.stubGlobal("document", { createElement: () => script, head: { appendChild: () => script.onload!() } });
    const pf = new GameDistributionAdapter(); await pf.init();
    expect(script.id).toBe("gamedistribution-jssdk"); expect(pf.sdkOk).toBe(false);
  });

  it("награда — только от события и один раз, хотя оно пришло дважды", async () => {
    const { pf, emit, log, options } = await gd(), give = vi.fn();
    expect(pf.sdkOk).toBe(true); expect(options.gameId).toBe("test-id");
    const ad = pf.showRewarded("energy", give);
    emit("SDK_GAME_PAUSE"); expect(log).toEqual(["pause"]);
    emit("SDK_REWARDED_WATCH_COMPLETE"); emit("SDK_REWARDED_WATCH_COMPLETE");
    expect(give).toHaveBeenCalledTimes(1);
    emit("SDK_GAME_START");
    expect(await ad).toBe("rewarded"); expect(log).toEqual(["pause", "resume"]);
    emit("SDK_REWARDED_WATCH_COMPLETE");
    expect(give).toHaveBeenCalledTimes(1);
  });

  it("событие пришло после закрытия ролика — награда всё равно есть", async () => {
    const { pf, emit } = await gd(), give = vi.fn(), ad = pf.showRewarded("energy", give);
    emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START"); await tick(100); emit("SDK_REWARDED_WATCH_COMPLETE"); await tick(500);
    expect(await ad).toBe("rewarded"); expect(give).toHaveBeenCalledTimes(1);
  });

  it("ответ без события награды не даёт: рекламы не было или её закрыли", async () => {
    const { pf, sdk, emit } = await gd(() => Promise.resolve()), give = vi.fn();
    expect(await pf.showRewarded("energy", give)).toBe("error");
    sdk.showAd.mockImplementation(never);
    const ad = pf.showRewarded("energy", give);
    emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START"); await tick(500);
    expect(await ad).toBe("closed"); expect(give).not.toHaveBeenCalled();
  });

  it("ролик закрыли раньше времени, и showAd ответил уже после закрытия — это «закрыл», а не ошибка", async () => {
    for (const answer of ["yes", "no"] as const) {
      let ok = (_?: unknown) => {}, fail = (_: unknown) => {};
      const { pf, emit, log } = await gd(() => new Promise((yes, no) => { ok = yes; fail = no; })), give = vi.fn();
      const ad = pf.showRewarded("energy", give);
      emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START");
      if (answer === "yes") ok(); else fail("closed early");
      await tick(500);
      expect([answer, await ad]).toEqual([answer, "closed"]); expect(give).not.toHaveBeenCalled(); expect(log).toEqual(["pause", "resume"]);
      // Реклама между делами в том же порядке: показ засчитан.
      const seen = vi.fn(), mid = pf.showInterstitial("after_repair", seen);
      emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START");
      if (answer === "yes") ok(); else fail("closed early");
      expect([answer, await mid]).toEqual([answer, "shown"]); expect(seen).toHaveBeenCalledTimes(1);
    }
  });

  it("досмотрел, а showAd ответил после закрытия — награда одна и ошибки нет", async () => {
    let ok = (_?: unknown) => {};
    const { pf, emit } = await gd(() => new Promise((yes) => { ok = yes; })), give = vi.fn(), ad = pf.showRewarded("energy", give);
    emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START"); ok(); await tick(100); emit("SDK_REWARDED_WATCH_COMPLETE"); await tick(500);
    expect(await ad).toBe("rewarded"); expect(give).toHaveBeenCalledTimes(1);
  });

  it("showAd отказал: до события, после него — награда не больше одной", async () => {
    let fail = (_: unknown) => {};
    const { pf, emit } = await gd(() => new Promise((_, no) => { fail = no; })), give = vi.fn();
    let ad = pf.showRewarded("energy", give);
    emit("SDK_GAME_PAUSE"); emit("SDK_REWARDED_WATCH_COMPLETE"); fail("late");
    expect(await ad).toBe("rewarded"); emit("SDK_REWARDED_WATCH_COMPLETE");
    expect(give).toHaveBeenCalledTimes(1);
    const second = vi.fn(); ad = pf.showRewarded("energy", second); fail("The advertisement was requested too soon.");
    expect(await ad).toBe("error"); expect(second).not.toHaveBeenCalled();
    emit("SDK_REWARDED_WATCH_COMPLETE"); emit("SDK_REWARDED_WATCH_COMPLETE");
    expect(second).toHaveBeenCalledTimes(1); expect(give).toHaveBeenCalledTimes(1);
  });

  it("событие без запроса и под рекламой между делами награды не даёт", async () => {
    const { pf, emit } = await gd(), seen = vi.fn();
    emit("SDK_REWARDED_WATCH_COMPLETE");
    const ad = pf.showInterstitial("repair", seen);
    emit("SDK_GAME_PAUSE"); emit("SDK_REWARDED_WATCH_COMPLETE"); expect(seen).not.toHaveBeenCalled();
    emit("SDK_GAME_START");
    expect(await ad).toBe("shown"); expect(seen).toHaveBeenCalledTimes(1);
  });

  it("площадка молчит — игра не ждёт вечно: ни начала ролика, ни его конца", async () => {
    const { pf, emit, log } = await gd(), ended = vi.fn(), give = vi.fn();
    void pf.showRewarded("energy", give).then(ended);
    await tick(AD_START_TIMEOUT_MS + 1); expect(ended).toHaveBeenLastCalledWith("error");
    void pf.showRewarded("energy", give).then(ended);
    emit("SDK_GAME_PAUSE"); await tick(AD_MAX_MS + 1);
    expect(ended).toHaveBeenLastCalledWith("closed"); expect(log).toEqual(["pause", "resume"]); expect(give).not.toHaveBeenCalled();
  });

  it("пауза и продолжение без рекламы; предзагрузка после готовности; ролика нет — кнопки нет", async () => {
    const { pf, sdk, emit, log } = await gd(never, () => Promise.reject(new Error("no ad")));
    emit("SDK_GAME_START"); expect(log).toEqual([]);
    emit("SDK_GAME_PAUSE"); emit("SDK_GAME_PAUSE"); emit("SDK_GAME_START"); expect(log).toEqual(["pause", "resume"]);
    expect(pf.hasRewarded()).toBe(true); expect(sdk.preloadAd).not.toHaveBeenCalled();
    emit("SDK_READY"); await tick();
    expect(sdk.preloadAd).toHaveBeenCalledWith("rewarded"); expect(pf.hasRewarded()).toBe(false);
  });
});

describe("Метрика", () => {
  const event = (name: string) => ({ name, at: 1, params: { n: 1 } });
  type Queue = { ym?: { a: ArrayLike<unknown>[] } };

  it("скрипт появляется с первым событием и один раз; адрес уходит без параметров", () => {
    const scripts: { src?: string }[] = [];
    vi.stubGlobal("document", { createElement: () => ({ remove() {} }), head: { appendChild: (s: { src?: string }) => scripts.push(s) } });
    const sink = metricaSink("123");
    expect(scripts).toHaveLength(0); expect((window as Queue).ym).toBeUndefined();
    sink(event("a")); sink(event("b"));
    expect(scripts.map((s) => s.src)).toEqual(["https://mc.yandex.ru/metrika/tag.js"]);
    const calls = (window as Queue).ym!.a.map((x) => Array.from(x));
    expect(calls[0]).toEqual([123, "init", expect.objectContaining({ defer: true, webvisor: false, clickmap: false, url: "https://example.test/game/" })]);
    expect(calls.slice(1)).toEqual([[123, "reachGoal", "a", { n: 1 }], [123, "reachGoal", "b", { n: 1 }]]);
    expect(JSON.stringify(calls)).not.toContain("vk_user_id");
    for (let i = 0; i < 500; i++) sink(event("c"));
    expect((window as Queue).ym!.a.length).toBe(100);
  });

  it("нет документа, скрипт не загрузился, номер пустой — тишина без ошибок", async () => {
    vi.stubGlobal("document", undefined);
    const sink = metricaSink("123");
    expect(() => sink(event("a"))).not.toThrow(); await tick();
    expect(() => sink(event("b"))).not.toThrow(); expect((window as Queue).ym!.a).toHaveLength(0);
    vi.stubGlobal("window", undefined);
    expect(() => { metricaSink("5")(event("a")); metricaSink("")(event("a")); }).not.toThrow();
  });
});

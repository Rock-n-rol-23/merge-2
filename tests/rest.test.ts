// Отдых ящиков: что игра советует, пока ящик наполняется, и когда делать совсем нечего.
import { describe, expect, it } from "vitest";
import { balance as B, TASKS } from "../src/core/config";
import { CellState, type GameEvent, type Order } from "../src/core/types";
import { Clock, empty, ftue, game, put } from "./helpers";
import { playToEnd } from "./bot";

const order = (id: number, items: string[]): Order => ({ id, slot: id % 4, who: "mark", items, diff: "easy", coins: 5, xp: 2, stars: 1 });
/** Чистое поле после обучения: один ящик с одним зарядом, заказы просят то, чего нет, подарки взяты, на ремонт не хватает. */
function rested() {
  const r = empty(), g = r.g;
  g.s.ftue = ftue(7);
  g.s.orders = [order(1, ["garden.8"])];
  Object.assign(g.s.wallet, { energy: 50, stars: 0, coins: 0 });
  g.s.daily.boxClaimed = true; g.s.calendar.lastDay = "9999-12-31"; g.s.collection.claimed = [...g.s.collection.found];
  g.s.storage.items = []; g.s.pending = [];
  put(g, 30, "gen:toolbox", { charges: 0, readyAt: r.clock.t + 480_000 });
  return r;
}

describe("пока ящик отдыхает", () => {
  it("делать нечего: совета нет, ходов нет совсем", () => {
    const { g } = rested(), a = g.restAdvice(30);
    expect(a.kind).toBe("none");
    expect(a.stuck).toBe(true);
    expect(a.idle).toBe(true);
    expect(a.moves).toMatchObject({ orders: 0, pairs: 0, loose: 0, gens: [], charged: 0, tap: true, repair: false, box: false, calendar: false, other: false });
  });
  it("порядок важности: готовый заказ, пара, другой ящик, ремонт, подарок в магазине, календарь", () => {
    const { g } = rested();
    g.s.calendar.lastDay = "";
    expect(g.restAdvice(30).kind).toBe("calendar");
    g.s.daily.boxClaimed = false;
    expect(g.restAdvice(30).kind).toBe("shop");
    // Подарки ходом не считаются: окно «Генераторы отдыхают» всё равно положено, в нём на них ссылки.
    expect(g.restAdvice(30).stuck).toBe(true);
    const t = g.nextTask()!; g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins;
    expect(g.restAdvice(30)).toMatchObject({ kind: "manor", stuck: false });
    put(g, 40, "gen:shed", { charges: 3 });
    expect(g.restAdvice(30)).toMatchObject({ kind: "gen", index: 40, stuck: false });
    put(g, 10, "garden.3"); put(g, 11, "garden.3");
    expect(g.restAdvice(30)).toMatchObject({ kind: "pair", stuck: false });
    put(g, 12, "garden.8");
    expect(g.restAdvice(30)).toMatchObject({ kind: "order", stuck: false });
    expect(g.restAdvice(30).moves).toMatchObject({ orders: 1, pairs: 1, loose: 1, gens: [40], repair: true, box: true, calendar: true });
  });
  it("сам ящик, о котором спрашивают, в «другие ящики» не идёт; отдыхающий сосед — тоже", () => {
    const { g, clock } = rested();
    g.s.board[30]!.p = null; put(g, 30, "gen:toolbox", { charges: 4 });
    expect(g.restAdvice(30).moves.gens).toEqual([]);
    expect(g.restAdvice().moves.gens).toEqual([30]);
    put(g, 41, "gen:shed", { charges: 0, readyAt: clock.t + 60_000 });
    expect(g.restAdvice(30).moves.gens).toEqual([]);
  });
  it("пара, которую игра не советует (её ждёт заказ), всё равно ход: окна нет, но и совета «соединяйте» нет", () => {
    const { g } = rested();
    put(g, 10, "tools.2"); put(g, 11, "tools.2");
    g.s.orders = [order(1, ["tools.2"]), order(2, ["tools.2"])];
    const a = g.restAdvice(30);
    expect(a.moves).toMatchObject({ orders: 2, pairs: 0, loose: 1 });
    g.s.orders = [order(1, ["tools.2", "tools.2", "garden.8"])];
    expect(g.restAdvice(30)).toMatchObject({ kind: "none", stuck: false });
  });
  it("прочие дела на поле — тоже ходы: сундук, сбор монет, подарок в очереди, пара к лежащему в хранилище", () => {
    const chest = Object.keys(B.chests)[0]!, coin = Object.entries(B.chains).find(([, c]) => c.collect)![0];
    for (const make of [
      (g: ReturnType<typeof rested>["g"]) => put(g, 5, `chest:${chest}`),
      (g: ReturnType<typeof rested>["g"]) => put(g, 5, `${coin}.1`),
      (g: ReturnType<typeof rested>["g"]) => { g.s.pending.push({ uid: ++g.s.uidSeq, id: "tools.1" }); },
      (g: ReturnType<typeof rested>["g"]) => { put(g, 5, "tools.2"); g.s.storage.items.push({ uid: ++g.s.uidSeq, id: "tools.2" }); },
    ]) {
      const { g } = rested(); make(g);
      expect(g.restAdvice(30).stuck).toBe(false);
    }
    // Сундук, который ещё открывается, и одинокий предмет в хранилище делом не считаются.
    const a = rested(); put(a.g, 5, `chest:${chest}`, { opensAt: a.clock.t + 60_000 }); a.g.s.storage.items.push({ uid: ++a.g.s.uidSeq, id: "tools.2" });
    expect(a.g.restAdvice(30).stuck).toBe(true);
  });
  it("пока хоть один ящик с зарядами, «ходов нет» не бывает; в паутине пара считается", () => {
    const { g } = rested();
    put(g, 44, "gen:shed", { charges: 1 });
    expect(g.restAdvice().stuck).toBe(false);
    const b = rested().g;
    put(b, 10, "tools.1"); put(b, 11, "tools.1"); b.s.board[11]!.s = CellState.Web;
    expect(b.restAdvice(30)).toMatchObject({ kind: "pair", stuck: false });
  });
  // Ящик, который ответит отказом, не советуем, а окно «Генераторы отдыхают» предлагает ускорить ящик, только если это даст ход.
  /** Поле заполнено разными предметами так, что пар нет: свободных клеток не остаётся. */
  const fill = (g: ReturnType<typeof rested>["g"]) => {
    const ids = Object.entries(B.chains).filter(([, c]) => !c.collect).flatMap(([chain, c]) => Array.from({ length: c.levels }, (_, k) => `${chain}.${k + 1}`)).filter((id) => id !== "garden.8");
    // Разных предметов меньше, чем клеток: остаток — предметы последнего уровня, они не соединяются.
    const top = `tools.${B.chains.tools!.levels}`;
    let k = 0;
    for (const [i, c] of g.s.board.entries()) if (!c.p) put(g, i, ids[k++] ?? top);
    expect(g.freeCells()).toBe(0);
    expect(g.pairs(false)).toBe(0);
  };
  it("энергии нет: другой ящик с зарядами не советуем — нажатие на него откроет окно энергии", () => {
    const { g } = rested();
    put(g, 40, "gen:shed", { charges: 5 });
    expect(g.restAdvice(30)).toMatchObject({ kind: "gen", index: 40, idle: false });
    g.s.wallet.energy = 0;
    const a = g.restAdvice(30);
    expect(a).toMatchObject({ kind: "none", index: -1, idle: true, stuck: false });
    // Для аналитики заряженный ящик по-прежнему посчитан: «ящиков нет» и «нет энергии» — разное.
    expect(a.moves).toMatchObject({ gens: [], charged: 1, tap: false });
    expect(g.tapGenerator(40)).toBe(false);
    g.s.wallet.energy = 1;
    expect(g.restAdvice(30)).toMatchObject({ kind: "gen", index: 40 });
    expect(g.tapGenerator(40)).toBe(true);
  });
  it("поле полно: другой ящик с зарядами не советуем — нажатие ответит «Поле заполнено»", () => {
    const { g } = rested();
    put(g, 40, "gen:shed", { charges: 5 }); fill(g);
    const a = g.restAdvice(30);
    expect(a).toMatchObject({ kind: "none", idle: true, stuck: false });
    expect(a.moves).toMatchObject({ gens: [], charged: 1, tap: false });
    const seen: string[] = []; g.on((e: GameEvent) => { if (e.t === "gen") seen.push(e.state); });
    expect(g.tapGenerator(40)).toBe(false);
    expect(seen).toEqual(["full"]);
    // Клетка освободилась — ящик снова дело.
    g.s.board[5]!.p = null;
    expect(g.restAdvice(30)).toMatchObject({ kind: "gen", index: 40, idle: false });
  });
  it("все ящики отдыхают, а энергии нет или поле полно: окно не положено — ускоренный ящик всё равно не сработает", () => {
    const a = rested().g;
    expect(a.restAdvice(30)).toMatchObject({ idle: true, stuck: true });
    a.s.wallet.energy = 0;
    expect(a.restAdvice(30)).toMatchObject({ kind: "none", idle: true, stuck: false });
    // Ускорили бы — а нажатие всё равно ответило бы отказом: именно поэтому окно ускорение не предлагает.
    a.s.wallet.gems = 99;
    expect(a.speedup(30, "gems")).toBe(true);
    expect(a.tapGenerator(30)).toBe(false);
    const b = rested().g; fill(b);
    expect(b.restAdvice(30)).toMatchObject({ kind: "none", idle: true, stuck: false });
    // Готовый заказ и пара — дела и без энергии, и при полном поле.
    const c = rested().g; c.s.wallet.energy = 0; put(c, 12, "garden.8");
    expect(c.restAdvice(30)).toMatchObject({ kind: "order", idle: false, stuck: false });
    const d = rested().g; fill(d); d.s.board[5]!.p = null; d.s.board[6]!.p = null; put(d, 5, "tools.3"); put(d, 6, "tools.3");
    expect(d.freeCells()).toBe(0);
    expect(d.restAdvice(30)).toMatchObject({ idle: false, stuck: false });
    expect(d.restAdvice(30).moves.loose).toBeGreaterThan(0);
  });
  it("совет ничего не меняет в игре", () => {
    const { g } = rested(); put(g, 10, "garden.3"); put(g, 11, "garden.3");
    const before = JSON.stringify(g.s);
    g.restAdvice(30); g.restMoves(); g.pairs(true); g.pairs(false);
    expect(JSON.stringify(g.s)).toBe(before);
  });
  it("событие «опустел» помечено только в тот миг, когда ящик отдал последний заряд", () => {
    const { g } = rested(), seen: string[] = [];
    g.s.board[30]!.p = null; put(g, 30, "gen:toolbox", { charges: 2 });
    g.on((e: GameEvent) => { if (e.t === "gen" && e.state === "empty") seen.push(e.drained ? "опустел" : "пустой"); });
    expect(g.tapGenerator(30)).toBe(true);
    expect(seen).toEqual([]);
    expect(g.tapGenerator(30)).toBe(true);
    expect(seen).toEqual(["опустел"]);
    expect(g.tapGenerator(30)).toBe(false);
    expect(seen).toEqual(["опустел", "пустой"]);
    expect(g.cell(30)!.p!.readyAt).toBe(g.now + B.generators.toolbox!.rechargeSec * 1000);
  });
  it("одноразовая подсказка об отдыхе — после обучения и один раз; сохранение её помнит", () => {
    const { g } = game();
    expect(g.s.ftue.done).toBe(false);
    expect(g.tipOnce("rest")).toBe(false);
    g.s.ftue = ftue(7);
    expect(g.tipOnce("rest")).toBe(true);
    expect(g.tipOnce("rest")).toBe(false);
    expect(g.s.ftue.tips).toContain("rest");
  });
  it("числа отдыха в балансе: пара качается раньше обычной подсказки", () => {
    expect(B.generatorRest.hintSec).toBe(1.5);
    expect(B.generatorRest.hintSec).toBeLessThan(B.hintSec);
    expect(B.generatorRest.windowGapSec).toBeGreaterThan(0);
  });
});

describe("счёт пар и подсказка пары согласны", () => {
  it("по всей игре бота: пары есть ровно тогда, когда подсказка находит пару", () => {
    const clock = new Clock(), { g } = game(11, clock);
    let checked = 0, withPairs = 0;
    g.on((e: GameEvent) => {
      if (e.t !== "spawn" && e.t !== "merge" && e.t !== "order") return;
      if (checked++ % 7) return;
      const safe = g.pairs(true), loose = g.pairs(false);
      expect(safe > 0).toBe(!!g.hint(true));
      expect(loose > 0).toBe(!!g.hint(false));
      expect(loose).toBeGreaterThanOrEqual(safe);
      if (loose) withPairs++;
    });
    playToEnd(g, clock, { maxDays: 3, sessionsPerDay: 4, reserveDays: 0 });
    expect(checked).toBeGreaterThan(500);
    expect(withPairs).toBeGreaterThan(50);
    expect(TASKS.length).toBe(54);
  });
});

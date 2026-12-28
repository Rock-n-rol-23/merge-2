import { describe, expect, it } from "vitest";
import { TASKS, balance as B, parseItem } from "../src/core/config";
import { Game, neighbours } from "../src/core/game";
import { pickSave, sanitizeSave } from "../src/core/save";
import { CellState, type GameEvent } from "../src/core/types";
import { ACTION_SEC, playToEnd, type BotMetrics } from "./bot";
import baseline from "./bot-baseline.json";
import oldSaves from "./fixtures/save-0.1.0.json";
import { Clock, empty, game, put, table } from "./helpers";

const SEEDS = [1, 2, 3, 4, 5];
/** База метрик бота, снятая до правок: с ней сравниваются инварианты «не хуже текущего». */
const BASE = baseline.seeds as Record<string, BotMetrics | undefined>;
/** «Один заказ» в действиях: самый трудоёмкий простой заказ — тапы, мерджи и сдача. */
const ONE_ORDER = 2 ** B.orders.easy.levels[1]!;
/** Столько секунд с начала игры сундук не должен появляться: он отвлёк бы от первого ремонта (MECH-01, п. 7). */
const QUIET_SEC = 90;
/**
 * Доля времени без генератора считается выросшей, если прибавила больше одного процентного пункта.
 * Меньшие сдвиги — шум от числа сессий: после MECH-01 было 0,3 % → 0,4 % без единой правки генераторов.
 */
const SHARE_STEP = 0.01;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const f1 = (n: number) => n.toFixed(1), pct = (n: number) => `${Math.round(n * 100)} %`;
/** Строки таблицы метрик (MECH-05): название и как показать значение одного прохождения. */
const METRICS: [string, (m: BotMetrics) => string][] = [
  ["Действий до 1-го ремонта (из них заказов)", (m) => `${m.actionsToFirstRepair} (${m.ordersToFirstRepair})`],
  ["Действий до porch.door (из них заказов)", (m) => `${m.actionsToDoor} (${m.ordersToDoor})`],
  ["Заказов сразу: старт / после 1-го / после 2-го ремонта", (m) => `${m.slotsStart} / ${m.slotsAfterFirst} / ${m.slotsAfterSecond}`],
  ["Меньше всего заказов на панели", (m) => `${m.ordersMin}`],
  ["Первый сундук: после скольких ремонтов (на какой минуте)", (m) => (m.firstChestSec < 0 ? "нет" : `${m.firstChestRepairs} (${f1(m.firstChestSec / 60)})`)],
  ["Сессия, мин: медиана (от–до)", (m) => `${f1(m.sessionMedianMin)} (${f1(m.sessionShortestMin)}–${f1(m.sessionLongestMin)})`],
  ["Сессий всего (оборвано перезарядкой генераторов)", (m) => `${m.sessions} (${m.sessionsEndedByRecharge})`],
  ["Без генератора, доля времени сессий", (m) => `${f1(m.noGeneratorShare * 100)} %`],
  ["Поле полно, раз", (m) => `${m.fullBoard}`],
  ["Тупиков", (m) => `${m.deadlocks}`],
  ["Продано нужного заказам, раз", (m) => `${m.soldWanted}`],
  ["Финал, день", (m) => f1(m.finaleDay)],
  ["Запас контента после финала, дней", (m) => `${m.contentReserveDays}`],
  ["Нет энергии при готовом генераторе, раз в день", (m) => f1(m.energyShortPerDay)],
  ["Из них заказ со звёздами близко", (m) => pct(m.nearGoalShare)],
];
function metricsReport(runs: Record<string, BotMetrics>): string {
  const head = ["", ...SEEDS.map((s) => `сид ${s}`)];
  const now = METRICS.map(([name, show]) => [name, ...SEEDS.map((s) => show(runs[s]!))]);
  const out = [`Метрики бота: без покупок и рекламы, 4 сессии в день, одно действие — ${ACTION_SEC} с`, table([head, ...now])];
  if (SEEDS.every((s) => BASE[s])) {
    const was = METRICS.map(([name, show]) => [name, ...SEEDS.map((s) => show(BASE[s]!))]);
    const diff = was.filter((r, k) => r.join() !== now[k]!.join());
    out.push(diff.length ? "База до правок (tests/bot-baseline.json), строки с отличиями:\n" + table([head, ...diff]) : "С базой до правок (tests/bot-baseline.json) совпадает");
  }
  return out.join("\n");
}

describe("поле", () => {
  it("сливает одинаковые, переносит и меняет местами", () => {
    const { g } = empty();
    put(g, 0, "tools.1"); put(g, 1, "tools.1"); put(g, 5, "garden.2");
    expect(g.drop(0, 1)).toBe("merge");
    expect(g.s.board[1]!.p!.id).toBe("tools.2");
    expect(g.s.board[0]!.p).toBeNull();
    expect(g.drop(1, 9)).toBe("move");
    expect(g.drop(9, 5)).toBe("swap");
    expect(g.s.board[5]!.p!.id).toBe("tools.2");
    expect(g.s.board[9]!.p!.id).toBe("garden.2");
  });
  it("верх цепочки не сливается, а меняется местами", () => {
    const { g } = empty();
    put(g, 0, "tools.8"); put(g, 1, "tools.8");
    expect(g.canMerge(0, 1)).toBe(false);
    expect(g.drop(0, 1)).toBe("swap");
  });
  it("паутина: не двигается, освобождается мерджем; ящик рядом открывается", () => {
    const { g } = empty();
    put(g, 10, "tools.1"); put(g, 11, "tools.1"); g.s.board[11]!.s = CellState.Web;
    put(g, 12, "garden.1"); g.s.board[12]!.s = CellState.Crate;
    expect(g.drop(11, 20)).toBe("reject");
    expect(g.drop(10, 12)).toBe("reject");
    expect(g.drop(10, 11)).toBe("merge");
    expect(g.s.board[11]!.s).toBe(CellState.Open);
    expect(g.s.board[12]!.s).toBe(CellState.Open);
  });
  it("первая снятая паутина и первый открытый ящик отмечены, следующие — нет", () => {
    const { g } = empty();
    const seen: string[] = [];
    g.on((e) => { if (e.t === "cell") seen.push(`${e.how}:${e.first ? "первый" : "ещё"}`); });
    put(g, 10, "tools.1"); put(g, 11, "tools.1"); g.s.board[11]!.s = CellState.Web;
    g.s.board[12]!.s = CellState.Crate; g.s.board[4]!.s = CellState.Crate;
    g.drop(10, 11);
    expect(seen.sort()).toEqual(["crate:ещё", "crate:первый", "web:первый"]);
    seen.length = 0;
    put(g, 30, "tools.1"); put(g, 31, "tools.1"); g.s.board[31]!.s = CellState.Web; g.s.board[32]!.s = CellState.Crate;
    g.drop(30, 31);
    expect(seen.sort()).toEqual(["crate:ещё", "web:ещё"]);
    expect([g.s.stats.webs, g.s.stats.crates]).toEqual([2, 3]);
  });
  it("бросок на себя, за поле и из пустой клетки ничего не ломает", () => {
    const { g } = empty();
    put(g, 0, "tools.1");
    for (const [a, b] of [[0, 0], [0, 99], [0, -1], [3, 4], [-1, 0]] as const) expect(g.drop(a, b)).toBe("reject");
    expect(g.s.board[0]!.p!.id).toBe("tools.1");
  });
});

describe("продажа и отмена", () => {
  it("отмена возвращает предмет и монеты, но только 5 секунд и один раз", () => {
    const { g, clock } = empty();
    put(g, 3, "tools.4");
    expect(g.sell(3)).toBe(true);
    expect(g.s.wallet.coins).toBe(B.sell[3]);
    expect(g.undo()).toBe(true);
    expect(g.undo()).toBe(false);
    expect(g.s.wallet.coins).toBe(0);
    expect(g.s.board[3]!.p!.id).toBe("tools.4");
    g.sell(3); clock.add(6);
    expect(g.undo()).toBe(false);
  });
  it("предмет, который ждёт заказ, продаётся только с подтверждением, лишний такой же — сразу", () => {
    const { g } = empty(); // заказы обучения: Марк ждёт tools.3, Вера — tools.2
    put(g, 3, "tools.3"); put(g, 4, "garden.3");
    const asked: number[] = [], sold: boolean[] = [];
    g.on((e: GameEvent) => { if (e.t === "ask") asked.push(e.index); if (e.t === "remove" && e.how === "sell") sold.push(!!e.needed); });
    expect(g.neededBy(3)?.who).toBe("mark"); expect(g.neededBy(4)).toBeNull();
    expect(g.sell(3)).toBe(false); // игра переспрашивает и ничего не меняет
    expect(asked).toEqual([3]); expect(g.s.board[3]!.p!.id).toBe("tools.3"); expect(g.s.wallet.coins).toBe(0); expect(g.undoLeft).toBe(0);
    expect(g.sell(4)).toBe(true); // заказам не нужен: без вопросов
    put(g, 5, "tools.3"); // второй такой же — один из двух лишний
    expect(g.neededBy(3)).toBeNull(); expect(g.sell(5)).toBe(true);
    expect(g.neededBy(3)).not.toBeNull(); // остался один: снова нужен
    put(g, 6, "tools.3", { bubbleUntil: g.now + 60_000 }); g.s.board[7]!.s = CellState.Web; put(g, 7, "tools.3");
    expect(g.neededBy(3)).not.toBeNull(); // в пузыре и под паутиной — не запас
    const coins = g.s.wallet.coins;
    expect(g.sell(3, true)).toBe(true); expect(g.s.wallet.coins).toBe(coins + B.sell[2]!);
    expect(asked).toEqual([3]); expect(sold).toEqual([false, false, true]);
    expect(g.undo()).toBe(true); expect(g.s.board[3]!.p!.id).toBe("tools.3"); // подтверждённую продажу тоже можно вернуть
  });
  it("сундук, монеты и предмет в пузыре не продаются даже с подтверждением", () => {
    const { g, clock } = empty();
    put(g, 1, "chest:wood"); put(g, 2, "tools.4", { bubbleUntil: clock.t + 60_000 }); put(g, 3, "coins.2"); put(g, 4, "gen:shed", { charges: 3 });
    for (const i of [1, 2, 3, 4, 5]) { expect(g.sell(i)).toBe(false); expect(g.sell(i, true)).toBe(false); }
    expect(g.s.wallet.coins).toBe(0); expect(g.undoLeft).toBe(0);
    expect([1, 2, 3, 4].map((i) => g.s.board[i]!.p!.id)).toEqual(["chest:wood", "tools.4", "coins.2", "gen:shed"]);
  });
  it("отмена доступна ровно 5 секунд или до следующего действия", () => {
    const { g, clock } = empty();
    put(g, 30, "gen:toolbox", { charges: 9 });
    const acts: [string, () => unknown][] = [
      ["перенос", () => g.drop(10, 11)], ["слияние", () => g.drop(10, 13)], ["нажатие на генератор", () => g.tapGenerator(30)],
      ["хранилище", () => g.store(10)], ["сбор монет", () => g.collect(12)], ["новая продажа", () => g.sell(13)],
    ];
    for (const [name, act] of acts) {
      g.s.board.forEach((c, i) => { if (i !== 30) c.p = null; }); g.s.storage.items = [];
      put(g, 3, "sea.4"); put(g, 10, "sea.2"); put(g, 12, "coins.1"); put(g, 13, "sea.2");
      expect(g.sell(3)).toBe(true); expect(g.undoLeft).toBe(B.undoSec * 1000);
      expect(act(), name).toBeTruthy();
      if (name === "новая продажа") { expect(g.undo()).toBe(true); expect(g.s.board[13]!.p!.id).toBe("sea.2"); expect(g.s.board[3]!.p).toBeNull(); continue; } // вернуть можно только последнюю
      expect(g.undoLeft, name).toBe(0); expect(g.undo(), name).toBe(false);
    }
    put(g, 3, "sea.4"); g.sell(3);
    clock.add(B.undoSec - 0.1); g.tick(); expect(g.undoLeft).toBeGreaterThan(0);
    clock.add(0.1); g.tick(); expect(g.undoLeft).toBe(0); expect(g.undo()).toBe(false);
  });
  it("генератор не продаётся и не кладётся в хранилище", () => {
    const { g } = empty();
    put(g, 3, "gen:toolbox", { charges: 5 });
    expect(g.sell(3)).toBe(false);
    expect(g.store(3)).toBe(false);
  });
});

describe("генератор и энергия", () => {
  it("тап тратит 1 энергию и 1 заряд, пустой уходит на перезарядку", () => {
    const { g, clock } = empty();
    put(g, 30, "gen:toolbox", { charges: 2 });
    expect(g.tapGenerator(30)).toBe(true);
    expect(g.s.wallet.energy).toBe(99);
    expect(g.tapGenerator(30)).toBe(true);
    expect(g.tapGenerator(30)).toBe(false);
    expect(g.s.wallet.energy).toBe(98);
    clock.add(481); g.tick();
    expect(g.s.board[30]!.p!.charges).toBe(40);
  });
  it("на полном поле и без энергии ничего не списывает", () => {
    const { g } = empty();
    for (let i = 0; i < 63; i++) put(g, i, "sea.1");
    put(g, 30, "gen:toolbox", { charges: 2 });
    expect(g.tapGenerator(30)).toBe(false);
    expect(g.s.wallet.energy).toBe(100);
    g.s.board[0]!.p = null; g.s.wallet.energy = 0;
    expect(g.tapGenerator(30)).toBe(false);
    expect(g.s.board[30]!.p!.charges).toBe(2);
  });
  it("энергия с нуля полна за 200 минут и не растёт выше капа по времени", () => {
    const { g, clock } = empty();
    g.s.wallet.energy = 0; g.s.energyAt = clock.t;
    clock.add(119); g.tick(); expect(g.s.wallet.energy).toBe(0);
    clock.add(1); g.tick(); expect(g.s.wallet.energy).toBe(1);
    clock.add(198 * 60); g.tick(); expect(g.s.wallet.energy).toBe(100);
    clock.add(86400); g.tick(); expect(g.s.wallet.energy).toBe(100);
  });
  it("окно энергии называет близкий заказ: сколько предметов первого уровня до него осталось", () => {
    const { g } = empty();
    const order = (id: number, who: "mark" | "vera", items: string[]) => ({ id, slot: id, who, items, diff: "easy" as const, coins: 5, xp: 1, stars: 1 });
    g.s.orders = [order(0, "mark", ["tools.3"])];
    expect(g.orderGap(g.s.orders[0]!)).toBe(4);
    expect(g.nearOrder()).toBeNull(); // четыре нажатия — это ещё не «близко»
    put(g, 0, "tools.2");
    expect(g.nearOrder()).toEqual({ who: "mark", left: 2 });
    put(g, 1, "tools.1");
    expect(g.nearOrder()).toEqual({ who: "mark", left: 1 });
    put(g, 2, "tools.1");
    expect(g.orderGap(g.s.orders[0]!)).toBe(0);
    expect(g.nearOrder()).toBeNull(); // всё лежит на поле, осталось слить: энергия не нужна
    // Предмет старше нужного не делится, пузырь и чужая цепочка не считаются, один предмет не идёт в счёт дважды.
    g.s.board.forEach((c) => (c.p = null));
    g.s.orders = [order(0, "mark", ["tools.2", "tools.2"]), order(1, "vera", ["garden.2"])];
    put(g, 0, "tools.4"); put(g, 1, "tools.2"); put(g, 2, "tools.1", { bubbleUntil: g.now + 60_000 }); put(g, 3, "garden.1");
    expect(g.orderGap(g.s.orders[0]!)).toBe(2);
    expect(g.nearOrder()).toEqual({ who: "vera", left: 1 }); // из двух близких называем ближайший
    g.s.board[5]!.s = CellState.Web; put(g, 5, "garden.1");
    expect(g.orderGap(g.s.orders[1]!)).toBe(1); // под паутиной не считается
  });
  it("набор за деньги не предлагают в обучении и в первые сутки", () => {
    const { g, clock } = empty();
    put(g, 0, "gen:toolbox", { charges: 5 });
    const dry = () => { g.s.wallet.energy = 0; g.s.energyAt = clock.t; g.tapGenerator(0); };
    g.s.ftue = { step: 2, done: false }; dry();
    expect(g.s.purchases.starterOfferAt).toBe(0);
    g.s.ftue = { step: 7, done: true }; dry();
    expect(g.s.purchases.starterOfferAt).toBe(0); // обучение пройдено, но сутки ещё не прошли
    expect(g.starterLeft()).toBe(0);
    clock.add(B.shop.products.starter!.offerAfterHours! * 3600); dry();
    expect(g.s.purchases.starterOfferAt).toBe(g.now);
    expect(g.starterLeft()).toBe(B.shop.products.starter!.offerHours! * 3600 * 1000);
  });
  it("перевод часов назад не даёт и не отнимает энергию", () => {
    const { g, clock } = empty();
    g.s.wallet.energy = 10; g.s.energyAt = clock.t;
    clock.add(60); g.tick();
    const left = g.energyNextIn();
    clock.add(-5 * 3600); g.tick();
    expect(g.s.wallet.energy).toBe(10);
    expect(Math.abs(g.energyNextIn() - left)).toBeLessThan(2000);
  });
  it("ускорение за кристаллы дешевеет вместе с остатком времени, списывается цена на момент нажатия", () => {
    const { g, clock } = empty();
    put(g, 30, "gen:beach", { charges: 1 }); g.tapGenerator(30);
    const per = B.generatorSpeedup.secPerGem, full = B.generators.beach!.rechargeSec;
    expect(g.speedupPrice(30)).toBe(Math.ceil(full / per));
    const seen = [g.speedupPrice(30)];
    for (let t = 30; t < full; t += 30) { clock.add(30); seen.push(g.speedupPrice(30)); }
    expect(seen.every((v, i) => !i || v <= seen[i - 1]!)).toBe(true); // только вниз
    expect(seen.at(-1)).toBe(1); expect(new Set(seen).size).toBe(Math.ceil(full / per)); // 5, 4, 3, 2, 1
    g.s.wallet.gems = 3;
    expect(g.speedup(30, "gems")).toBe(true);
    expect(g.s.wallet.gems).toBe(2); expect(g.s.board[30]!.p!.charges).toBe(B.generators.beach!.charges); expect(g.speedupPrice(30)).toBe(0);
  });
  it("когда отдыхают все генераторы, известно, какой вернётся первым", () => {
    const { g, clock } = empty();
    expect(g.restIn()).toBeNull(); // генераторов нет: ждать нечего
    put(g, 30, "gen:toolbox", { charges: 1 }); put(g, 31, "gen:shed", { charges: 1 });
    g.tapGenerator(31);
    expect(g.restIn()).toBeNull(); // у ящика ещё есть заряд
    clock.add(200); g.tapGenerator(30);
    const shed = B.generators.shed!.rechargeSec, box = B.generators.toolbox!.rechargeSec;
    expect(shed - 200).toBeLessThan(box); // сарай опустел раньше и вернётся первым, хотя отдыхает дольше
    expect(g.restIn()).toEqual({ index: 31, ms: (shed - 200) * 1000 });
    g.s.board[31]!.s = CellState.Web;
    expect(g.restIn()).toEqual({ index: 30, ms: box * 1000 }); // под паутиной не в счёт
    g.s.board[31]!.s = CellState.Open;
    clock.add(shed - 200); g.tick();
    expect(g.restIn()).toBeNull(); expect(g.s.board[31]!.p!.charges).toBe(B.generators.shed!.charges);
  });
  it("ритм по боту: за первые семь минут сессии все генераторы разом пустеют редко", () => {
    // Бот делает действие за 1,2 с — это быстрый игрок. Второй проход вдвое спокойнее.
    class Paced extends Clock { constructor(private k: number) { super(); } add(sec: number) { super.add(sec < 60 ? sec * this.k : sec); } }
    const WINDOW = 7 * 60_000, report: string[] = [], share: number[] = [];
    for (const k of [1, 2]) {
      let sessions = 0, later = 0, lost = 0; const waits: number[] = [];
      for (const seed of [1, 2, 3]) {
        const clock = new Paced(k), { g } = game(seed, clock);
        let last = -Infinity, from = 0, hit = false;
        g.on((e: GameEvent) => {
          if (e.t !== "saved") return;
          if (clock.t - last > 3600e3) { sessions++; from = clock.t; hit = false; }
          last = clock.t;
          // Стена: энергия есть, а нажать не на что. Считаем первый такой момент сессии.
          const rest = hit || g.s.wallet.energy < 1 ? null : g.restIn();
          if (!rest) return;
          hit = true;
          const at = clock.t - from;
          if (at > WINDOW) { later++; return; }
          waits.push(rest.ms / 1000); lost += Math.min(WINDOW - at, rest.ms); // игрок остался до седьмой минуты
        });
        expect(playToEnd(g, clock).done).toBe(TASKS.length);
      }
      waits.sort((a, b) => a - b); share.push(waits.length / sessions);
      report.push(`действие за ${(1.2 * k).toFixed(1)} с: сессий ${sessions}; энергия есть, а все генераторы отдыхают — в первые 7 минут в ${(100 * waits.length / sessions).toFixed(0)} % сессий (ближайший вернётся через ${waits.length ? Math.round(waits[waits.length >> 1]!) : 0} с), это ${(100 * lost / (sessions * WINDOW)).toFixed(1)} % времени семиминутной сессии; позже седьмой минуты — ещё в ${(100 * later / sessions).toFixed(0)} % сессий`);
    }
    console.log("ритм генераторов\n" + report.join("\n"));
    // Быстрый игрок упирается в стену примерно в каждой шестой сессии, спокойный — ни в одной. Порог сторожит,
    // чтобы не стало хуже: тогда разводить rechargeSec или заряды.
    expect(share[0], report[0]).toBeLessThanOrEqual(0.25);
    expect(share[1], report[1]).toBeLessThanOrEqual(0.1);
  }, 60000);
  it("ролик ускоряет перезарядку один раз за цикл", () => {
    const { g } = empty();
    put(g, 30, "gen:toolbox", { charges: 1 });
    g.tapGenerator(30);
    expect(g.speedup(30, "ad")).toBe(true);
    g.s.board[30]!.p!.charges = 1; g.tapGenerator(30);
    expect(g.speedup(30, "ad")).toBe(false);
  });
  it("два генератора сливаются в уровень 2, сумма шансов остаётся 1", () => {
    const { g } = empty();
    put(g, 1, "gen:toolbox", { charges: 5 }); put(g, 2, "gen:toolbox", { charges: 5 });
    expect(g.drop(1, 2)).toBe("merge");
    const p = g.s.board[2]!.p!;
    expect(p.lvl).toBe(2);
    expect(g.dropTable({ ...p, lvl: 3 }).reduce((a, d) => a + d.p, 0)).toBeCloseTo(1);
  });
  it("энергия за ролик: не больше 5 раз в день", () => {
    const { g, clock } = empty();
    g.s.wallet.energy = 0;
    for (let i = 0; i < 5; i++) expect(g.rewardedEnergy()).toBe(true);
    expect(g.rewardedEnergy()).toBe(false);
    clock.add(86400); g.tick();
    expect(g.rewardedEnergy()).toBe(true);
  });
});

describe("заказы и ремонт", () => {
  it("двойная сдача и двойной ремонт не проходят", () => {
    const { g } = empty();
    put(g, 0, "tools.3");
    const o = g.s.orders[0]!;
    expect(g.deliver(o.id)).toBe(true);
    expect(g.deliver(o.id)).toBe(false);
    expect(g.s.wallet.stars).toBe(1);
    expect(g.repair("porch.steps")).toBe(true);
    g.s.wallet.stars = 5;
    expect(g.repair("porch.steps")).toBe(false);
    expect(g.s.manor.done).toEqual(["porch.steps"]);
  });
  it("заказы не повторяют предметы, просят только открытые цепочки, сложный один", () => {
    for (let seed = 1; seed < 60; seed++) {
      const { g } = game(seed);
      g.s.player.level = 1 + (seed % 14);
      g.s.manor.done.push("porch.steps"); g.s.ftue.done = true; g.s.orders = [];
      g.tick();
      const ids = g.s.orders.flatMap((o) => o.items);
      expect(new Set(ids).size).toBe(ids.length);
      const open = g.openChains();
      ids.forEach((id) => { expect(open).toContain(parseItem(id).chain); expect(parseItem(id).level).toBeLessThanOrEqual(B.chains[parseItem(id).chain]!.levels); });
      expect(g.s.orders.filter((o) => o.diff === "hard").length).toBeLessThanOrEqual(1);
      expect(g.s.orders[0]!.stars).toBeGreaterThan(0);
    }
  });
  it("бонусный заказ исчезает через 30 минут", () => {
    const { g, clock } = game();
    g.s.manor.done.push("porch.steps"); g.s.ftue.done = true;
    clock.add(700); g.tick();
    expect(g.s.orders.some((o) => o.slot === 3)).toBe(true);
    clock.add(1801); g.tick();
    expect(g.s.orders.some((o) => o.slot === 3)).toBe(false);
  });
});

describe("пузырь, хранилище, сундук, покупки", () => {
  it("пузырь лопается через 60 секунд и оставляет монетку", () => {
    const { g, clock } = empty();
    put(g, 4, "tools.4", { bubbleUntil: clock.t + 60000 });
    expect(g.drop(4, 5)).toBe("reject");
    clock.add(61); g.tick();
    expect(g.s.board[4]!.p!.id).toBe("coins.1");
    expect(g.buyBubble(4, "ad")).toBe(false);
  });
  it("хранилище: лимит, покупка ячеек до 20", () => {
    const { g } = empty();
    for (let i = 0; i < 6; i++) put(g, i, "tools.1");
    for (let i = 0; i < 5; i++) expect(g.store(i)).toBe(true);
    expect(g.store(5)).toBe(false);
    expect(g.takeOut(9)).toBe(false);
    g.s.wallet.coins = g.s.wallet.gems = 1e5;
    let n = 0; while (g.buySlot()) n++;
    expect(n).toBe(15);
    expect(g.s.storage.slots).toBe(20);
  });
  /** Пузырь появляется с шансом из баланса; для проверки правил ставим шанс 1. */
  const always = <T,>(f: () => T): T => { const was = B.bubble.chance; B.bubble.chance = 1; try { return f(); } finally { B.bubble.chance = was; } };
  const wants = (items: string[]) => [{ id: 1, slot: 0, who: "mark" as const, items, diff: "easy" as const, coins: 5, xp: 1, stars: 1 }];
  it("пузырь встаёт рядом с результатом слияния, но не вплотную к предмету из заказа, если есть другая клетка", () => {
    const start = (items: string[]) => {
      const { g } = empty(); g.s.ftue = { step: 7, done: true }; g.s.orders = wants(items);
      const seen: number[] = []; g.on((e: GameEvent) => { if (e.t === "bubble") seen.push(e.index); });
      put(g, 30, "tools.3"); put(g, 31, "tools.3");
      return { g, seen };
    };
    const far = (a: number, b: number) => Math.hypot((a % 7) - (b % 7), Math.floor(a / 7) - Math.floor(b / 7));
    // Заказам ничего из этого не нужно: ближайшая свободная клетка.
    let { g, seen } = start(["garden.5"]);
    always(() => g.drop(30, 31));
    expect(seen).toHaveLength(1); expect(far(seen[0]!, 31)).toBe(1);
    expect(g.s.board[seen[0]!]!.p).toMatchObject({ id: "tools.4", bubbleUntil: g.now + B.bubble.lifeSec * 1000 });
    // Результат слияния ждёт заказ: пузырь рядом, но не вплотную к нему.
    ({ g, seen } = start(["tools.4"]));
    always(() => g.drop(30, 31));
    expect(seen).toHaveLength(1); expect(far(seen[0]!, 31)).toBeCloseTo(Math.SQRT2);
    expect(neighbours(seen[0]!).some((n) => g.s.board[n]!.p?.id === "tools.4")).toBe(false);
    // Свободны только клетки вплотную к нужному предмету: пузырь всё равно появляется.
    ({ g, seen } = start(["tools.4"]));
    for (let i = 0; i < 63; i++) if (![30, 31, 32].includes(i)) put(g, i, "sea.5");
    always(() => g.drop(30, 31));
    expect(seen).toHaveLength(1); expect([30, 32]).toContain(seen[0]);
    // Пузырь не закрывает нужный предмет и сам заказу не засчитывается.
    expect(g.s.board[31]!.p).toMatchObject({ id: "tools.4" }); expect(g.orderCells(g.s.orders[0]!)).toEqual([31]);
  });
  it("судьба пузыря видна по событиям: появился, выкуплен или лопнул — из них считаются доли", () => {
    const { g, clock } = empty(); g.s.ftue = { step: 7, done: true }; g.s.orders = []; g.s.wallet.gems = 100;
    let shown = 0, kept = 0, popped = 0;
    g.on((e: GameEvent) => { if (e.t === "bubble") shown++; if (e.t === "place" && e.how === "bubble") kept++; if (e.t === "remove" && e.how === "pop") popped++; });
    const at: number[] = []; g.on((e: GameEvent) => { if (e.t === "bubble") at.push(e.index); });
    always(() => { put(g, 30, "tools.3"); put(g, 31, "tools.3"); g.drop(30, 31); put(g, 40, "sea.3"); put(g, 41, "sea.3"); g.drop(40, 41); });
    expect([shown, kept, popped]).toEqual([2, 0, 0]);
    expect(g.buyBubble(at[0]!, "gems")).toBe(true); expect(g.s.wallet.gems).toBe(100 - B.bubble.gemPrices[3]!);
    clock.add(B.bubble.lifeSec); g.tick();
    expect([shown, kept, popped]).toEqual([2, 1, 1]);
    expect(g.s.board[at[0]!]!.p).toMatchObject({ id: "tools.4" }); expect(g.s.board[at[0]!]!.p!.bubbleUntil).toBeUndefined();
    expect(g.s.board[at[1]!]!.p!.id).toBe(B.bubble.popItem);
  });
  it("на полном поле пузыря нет: слияние освобождает клетку, и она остаётся свободной", () => {
    const { g } = empty(); g.s.ftue = { step: 7, done: true }; g.s.orders = [];
    for (let i = 0; i < 63; i++) put(g, i, "sea.5");
    put(g, 30, "tools.3"); put(g, 31, "tools.3"); put(g, 40, "tools.4"); put(g, 41, "tools.4");
    const seen: number[] = []; g.on((e: GameEvent) => { if (e.t === "bubble") seen.push(e.index); });
    expect(always(() => g.drop(30, 31))).toBe("merge");
    expect(seen).toEqual([]); expect(g.s.board[31]!.p!.id).toBe("tools.4"); expect(g.s.board[30]!.p).toBeNull(); expect(g.s.stats.merges).toBe(1);
    // Теперь свободная клетка есть и до слияния: пузырь появляется, шанс тот же.
    expect(always(() => g.drop(40, 41))).toBe("merge");
    expect(seen).toHaveLength(1); expect([30, 40]).toContain(seen[0]);
    expect(g.s.board.filter((c) => !c.p)).toHaveLength(1);
  });
  it("полное поле: сначала совет убрать в хранилище, продать — только когда в нём нет места", () => {
    const { g } = empty();
    for (let i = 0; i < 63; i++) put(g, i, "sea.1");
    put(g, 30, "gen:toolbox", { charges: 5 });
    const said: string[] = []; g.on((e: GameEvent) => { if (e.t === "gen" && e.state === "full") said.push(g.fullAdvice()); });
    expect(g.tapGenerator(30)).toBe(false); expect(said).toEqual(["store"]);
    for (let i = 0; i < B.storage.start; i++) { expect(g.store(i)).toBe(true); put(g, i, "sea.1"); }
    expect(g.tapGenerator(30)).toBe(false); expect(said.at(-1)).toBe("sell"); // хранилище заполнено
    g.s.wallet.coins = B.storage.coinPrices[0]!; expect(g.buySlot()).toBe(true);
    expect(g.fullAdvice()).toBe("store"); // купили ячейку — снова хранилище
  });
  it("цена и валюта следующей ячейки известны до покупки: сначала монеты, потом кристаллы", () => {
    const { g } = empty(), S = B.storage;
    expect(g.slotPrice()).toEqual({ cur: "coins", n: S.coinPrices[0] });
    g.s.wallet.coins = S.coinPrices[0]! - 1;
    expect(g.buySlot()).toBe(false); expect(g.s.storage.slots).toBe(S.start); expect(g.s.wallet.coins).toBe(S.coinPrices[0]! - 1);
    g.s.wallet.coins = 1e5; g.s.wallet.gems = 0;
    for (const n of S.coinPrices) { expect(g.slotPrice()).toEqual({ cur: "coins", n }); expect(g.buySlot()).toBe(true); }
    expect(g.slotPrice()).toEqual({ cur: "gems", n: S.gemPrices[0] }); expect(g.buySlot()).toBe(false); // монеты кристаллы не заменяют
    g.s.storage.slots = S.max; expect(g.slotPrice()).toBeNull();
  });
  it("по боту: первая ячейка за монеты покупается в первый день, тупиков нет", () => {
    const report: string[] = [];
    for (const seed of [1, 2, 3]) {
      const clock = new Clock(), { g } = game(seed, clock);
      let asks = 0, sells = 0, needed = 0, shown = 0, kept = 0, popped = 0;
      g.on((e: GameEvent) => {
        if (e.t === "ask") asks++;
        if (e.t === "remove" && e.how === "sell") { sells++; if (e.needed) needed++; }
        if (e.t === "bubble") shown++; if (e.t === "place" && e.how === "bubble") kept++; if (e.t === "remove" && e.how === "pop") popped++;
      });
      // Первый день — четыре сессии. После каждой покупаем ячейки на то, что останется сверх ближайшего ремонта.
      let slots = 0, first = 0; const coins: number[] = [];
      for (let k = 1; k <= 4; k++) {
        playToEnd(g, clock, { maxDays: 0, sessionsPerDay: 4, reserveDays: 0 });
        coins.push(g.s.wallet.coins);
        for (let p = g.slotPrice(); p?.cur === "coins" && g.s.wallet.coins - p.n >= (g.nextTask()?.coins ?? 0) && g.buySlot(); p = g.slotPrice()) { slots++; first ||= k; }
      }
      const r = playToEnd(g, clock);
      report.push(`seed ${seed}: монет после сессий первого дня ${coins.join(" / ")}; ячеек за монеты в первый день ${slots} (первая — в сессии ${first}); продаж ${sells}, из них нужного заказам ${needed}, переспросов ${asks}; пузырей ${shown}, выкуплено ${kept}, лопнуло ${popped}; ремонтов ${r.done}/${TASKS.length}`);
      expect(slots, report.at(-1)).toBeGreaterThanOrEqual(1);
      // Этот бот не продаёт вовсе (продаж 0): поле у него не заполняется даже с занятым хранилищем. Поэтому ноль
      // проданного нужного здесь ничего не говорит о правиле — его проверяет бот-продавец в следующем тесте.
      expect(needed, report.at(-1)).toBe(0);
      expect(r.done, report.at(-1)).toBe(TASKS.length);
    }
    console.log("хранилище, продажа и пузыри (этот бот не продаёт; пузыри он не выкупает, их доля — из аналитики)\n" + report.join("\n"));
  }, 60000);
  it("по боту-продавцу: задание «продать 5» он закрывает самым дорогим — нужное заказам уходит только без подтверждения", () => {
    // Повод продавать даёт сама игра: ежедневное задание «продать 5 предметов». Продавец перед сессией продаёт самое
    // дорогое на поле и на заказы не смотрит. sure = false — как нажимает игрок: на вопрос он не отвечает «Продать».
    // sure = true — то же самое без правила: так игра вела себя, пока не переспрашивала.
    const play = (seed: number, sure: boolean) => {
      const clock = new Clock(), { g } = game(seed, clock), start = clock.t;
      let asks = 0, sells = 0, needed = 0;
      g.on((e: GameEvent) => { if (e.t === "ask") asks++; if (e.t === "remove" && e.how === "sell") { sells++; if (e.needed) needed++; } });
      while (g.nextTask() && clock.t - start <= 60 * 86400e3) {
        g.tick();
        const task = g.s.daily.tasks.find((x) => x.id === "sell");
        if (task && !task.done) {
          const dear = g.s.board.map((c, i) => ({ i, coins: c.s === CellState.Open && c.p ? g.sellPrice(c.p.id) : 0 })).filter((x) => x.coins).sort((a, b) => b.coins - a.coins);
          for (const { i } of dear) { if (task.done) break; g.sell(i, sure); }
        }
        playToEnd(g, clock, { maxDays: 0, sessionsPerDay: 4, reserveDays: 0 }); // одна сессия и пауза до следующей
      }
      return { asks, sells, needed, done: g.s.manor.done.length, days: (clock.t - start) / 86400e3 };
    };
    const goal = B.dailyTasks.pool.find((x) => x.id === "sell")!.goal, report: string[] = [], seeds = [1, 2, 3, 4, 5, 6];
    const sum = { sells: 0, asks: 0, blind: 0 };
    for (const seed of seeds) {
      const asked = play(seed, false), blind = play(seed, true);
      const line = (r: typeof asked) => `продаж ${r.sells}, из них нужного заказам ${r.needed}, переспросов ${r.asks}, ремонтов ${r.done}/${TASKS.length} за ${r.days.toFixed(1)} дн.`;
      report.push(`seed ${seed}: с подтверждением — ${line(asked)}; без него — ${line(blind)}`);
      expect(asked.needed, report.at(-1)).toBe(0); // без ответа «Продать» нужное не уходит
      expect(asked.done, report.at(-1)).toBe(TASKS.length); // вопрос не создаёт тупик
      expect(blind.asks, report.at(-1)).toBe(0);
      sum.sells += asked.sells; sum.asks += asked.asks; sum.blind += blind.needed;
    }
    // Замер не пустой: бот действительно продаёт, натыкается на нужное заказу, и без правила оно уходило бы.
    // Суммы по всем прогонам, а не по каждому: в отдельной игре задание «продать» может выпасть редко.
    expect(sum.sells, report.join("\n")).toBeGreaterThanOrEqual(goal * seeds.length);
    expect(sum.asks, report.join("\n")).toBeGreaterThan(0);
    expect(sum.blind, report.join("\n")).toBeGreaterThan(0);
    report.push(`всего: с подтверждением продаж ${sum.sells}, нужного заказам 0, переспросов ${sum.asks}; без подтверждения нужного заказам продано ${sum.blind}`);
    console.log("продажа по боту-продавцу\n" + report.join("\n"));
  }, 60000);
  it("одновременно открывается один сундук с таймером", () => {
    const { g, clock } = empty();
    put(g, 0, "chest:gold"); put(g, 1, "chest:gold");
    expect(g.openChest(0)).toBe("started");
    expect(g.openChest(1)).toBe("busy");
    expect(g.openChest(0)).toBe("waiting");
    clock.add(1801);
    expect(g.openChest(0)).toBe("opened");
  });
  it("одна покупка выдаётся один раз и отключает interstitial", () => {
    const { g } = empty();
    const p = { productId: "gems1", token: "t1" };
    expect(g.applyPurchase(p)).toBe(true);
    expect(g.applyPurchase(p)).toBe(false);
    expect(g.s.wallet.gems).toBe(60);
    expect(g.s.purchases.noAds).toBe(true);
    expect(g.applyPurchase({ productId: "nope", token: "t2" })).toBe(false);
  });
  it("купленная энергия выдаётся целиком, за кристаллы — только если влезает", () => {
    const { g } = empty();
    g.s.wallet.energy = 60; g.applyPurchase({ productId: "energy2", token: "e2" });
    expect(g.s.wallet.energy).toBe(360);
    g.s.wallet = { energy: 199, coins: 0, gems: 50, stars: 0 };
    expect(g.buyEnergy()).toBe(false); expect(g.s.wallet.gems).toBe(50);
    g.s.wallet.energy = 100; expect(g.buyEnergy()).toBe(true); expect(g.s.wallet.energy).toBe(200);
  });
  it("оплаченное переходит в победившую копию ровно один раз", () => {
    const a = game(1).g, b = game(2).g;
    a.s.manor.done = ["porch.steps"];
    b.applyPurchase({ productId: "gems5", token: "T" }); b.applyPurchase({ productId: "starter", token: "S" });
    const was = { ...a.s.wallet }, win = pickSave(a.s, b.s)!;
    expect(win).toBe(a.s);
    expect(win.wallet.gems).toBe(was.gems + 1500 + 80); expect(win.wallet.energy).toBe(was.energy + 200);
    expect(win.pending.map((p) => p.id)).toContain("chest:gold"); expect(win.purchases.starter).toBe(true);
    pickSave(a.s, b.s); expect(a.s.wallet.gems).toBe(was.gems + 1580);
    expect(a.applyPurchase({ productId: "gems5", token: "T" })).toBe(false);
    const back = sanitizeSave(JSON.parse(JSON.stringify({ ...a.s, purchases: { ...a.s.purchases, log: [...a.s.purchases.log, 7, { token: 1 }, { token: "x", productId: "нет" }] } })), 1)!;
    expect(back.purchases.log).toEqual(a.s.purchases.log);
  });
  it("после двухсот покупок сверка копий не выдаёт старую второй раз", () => {
    const a = game(1).g;
    for (let i = 0; i < 200; i++) a.applyPurchase({ productId: "gems1", token: `t${i}` });
    const cloud = structuredClone(a.s); a.applyPurchase({ productId: "gems1", token: "t200" });
    a.s.savedAt = cloud.savedAt + 1; const gems = a.s.wallet.gems;
    expect(pickSave(a.s, cloud)!.wallet.gems).toBe(gems);
  });
  it("ролик за удвоение коробки засчитан, даже если закончился после полуночи", () => {
    const { g, clock } = empty();
    g.claimBox(); const day = g.s.daily.day, gems = g.s.wallet.gems;
    clock.add(86400); g.tick();
    expect(g.doubleBox()).toBe(false); expect(g.doubleBox(day)).toBe(true);
    expect(g.s.wallet.gems).toBe(gems + (B.dailyBox.gems ?? 0)); expect(g.s.daily.boxClaimed).toBe(false);
  });
  it("пузырь не лопается, пока за него смотрят ролик", () => {
    const { g, clock } = empty();
    put(g, 4, "tools.4", { bubbleUntil: clock.t + 2500 }); const uid = g.s.board[4]!.p!.uid;
    g.held = uid; clock.add(30); g.tick(); g.held = 0;
    expect(g.buyBubble(4, "ad", uid)).toBe(true); expect(g.s.board[4]!.p!.id).toBe("tools.4");
  });
  it("часы вперёд и обратно: ежедневное снова доступно на следующий день", () => {
    const { g, clock } = empty();
    clock.add(30 * 86400); g.tick(); g.claimBox(); g.claimCalendar();
    clock.add(-30 * 86400); g.tick(); expect(g.s.daily.boxClaimed).toBe(true); expect(g.calendarReady()).toBe(false);
    clock.add(86400); g.tick(); expect(g.s.daily.boxClaimed).toBe(false); expect(g.calendarReady()).toBe(true);
  });
  it("календарь: один раз в день, семь наград", () => {
    const { g, clock } = empty();
    expect(g.claimCalendar()).toBeTruthy();
    expect(g.claimCalendar()).toBeNull();
    for (let i = 0; i < 9; i++) { clock.add(86400); g.claimCalendar(); }
    expect(g.s.calendar.claimed).toBe(7);
  });
});

describe("сохранение", () => {
  it("переживает JSON и продолжает с того же места", () => {
    const { g, clock } = game(3);
    g.drop(30, 31);
    const s = sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!;
    expect(s.board).toEqual(JSON.parse(JSON.stringify(g.s.board)).map((c: object) => ({ p: null, ...c })).map((c: { p: { id: string; lvl?: number } | null }) =>
      c.p?.id.startsWith("gen:") ? { ...c, p: { lvl: 1, ...c.p } } : c));
    expect(s.wallet).toEqual(g.s.wallet);
    expect(new Game(s, clock.now).s.manor).toEqual(g.s.manor);
  });
  it("мусор не роняет игру", () => {
    const { g, clock } = game(3);
    for (const bad of [null, 1, "x", [], {}, { v: 1 }, { v: 99, board: [] }, { v: 1, board: [1, 2] }]) expect(sanitizeSave(bad, clock.t)).toBeNull();
    const broken = JSON.parse(JSON.stringify(g.s));
    broken.board[0] = { s: 9, p: { id: "tools.99" } }; broken.board[1] = null; broken.wallet = { coins: "много", gems: -5 };
    broken.orders = [{ id: 1 }, null]; broken.daily = "?"; broken.manor = { done: ["lighthouse.lamp"] };
    const s = sanitizeSave(broken, clock.t)!;
    expect(s.wallet).toEqual({ energy: 100, coins: 0, gems: 0, stars: 0 });
    expect(s.manor.done).toEqual([]);
    expect(() => new Game(s, clock.now).tick()).not.toThrow();
  });
  it("сохранение без счётчиков паутины и ящиков: в обучении с нуля, после обучения первое открытие уже было", () => {
    const { g, clock } = game(3);
    const old = JSON.parse(JSON.stringify(g.s)); delete old.stats.webs; delete old.stats.crates;
    expect(sanitizeSave(old, clock.t)!.stats).toMatchObject({ webs: 0, crates: 0 });
    old.ftue = { step: 7, done: true };
    expect(sanitizeSave(old, clock.t)!.stats).toMatchObject({ webs: 1, crates: 1 });
    old.stats.webs = 0; old.stats.crates = 5;
    expect(sanitizeSave(old, clock.t)!.stats).toMatchObject({ webs: 0, crates: 5 });
  });
  it("конфликт копий: больший прогресс, при равном — позднее", () => {
    const a = game(1).g.s, b = game(2).g.s;
    a.savedAt = 5; b.savedAt = 6; expect(pickSave(a, b)).toBe(b);
    b.savedAt = 5; b.player.level = 4; expect(pickSave(a, b)).toBe(b);
    expect(pickSave(null, a)).toBe(a);
    // Новая игра после сбоя облака позже по времени, но старый прогресс и «без рекламы» важнее.
    a.manor.done = ["porch.steps", "porch.door"]; b.savedAt = 99; b.purchases.noAds = true;
    expect(pickSave(a, b)).toBe(a); expect(pickSave(b, a)).toBe(a); expect(a.purchases.noAds).toBe(true);
  });
});

describe("первые минуты", () => {
  /** Обычные заказы без срочного: сколько их и в каких слотах. */
  const regular = (g: Game) => g.s.orders.filter((o) => o.slot < B.orders.slots);
  const slotsOf = (g: Game) => regular(g).map((o) => o.slot).sort();
  /** Сдать заказ: нужные предметы кладём на свободные клетки. */
  const give = (g: Game, slot: number) => {
    const o = g.s.orders.find((x) => x.slot === slot)!;
    for (const id of o.items) put(g, g.freeCell(31), id);
    expect(g.deliver(o.id)).toBe(true);
  };
  const fix = (g: Game, id: string) => { expect(g.nextTask()!.id).toBe(id); expect(g.repair(id)).toBe(true); };

  it("слоты заказов по этапам: два обучающих, после первого ремонта два, после второго три, срочный — после обучения", () => {
    const { g, clock } = game(5);
    // До сдачи первого заказа: два обучающих из balance.json, обычных слотов нет.
    expect(g.orderSlots()).toBe(0);
    expect(g.s.orders.map((o) => o.items)).toEqual(B.ftue.orders.map((o) => o.items));
    expect(g.s.orders).toHaveLength(2);
    // Сдали один: второй остался, новых до ремонта нет, а звёзд на первый ремонт уже хватает.
    give(g, 0);
    clock.add(30); g.tick();
    expect(g.s.orders).toHaveLength(1);
    expect(g.canRepair()).toBe(true);
    // После первого ремонта: два слота. Оставшийся обучающий заказ занимает один из них.
    fix(g, "porch.steps");
    expect(g.orderSlots()).toBe(2);
    expect(slotsOf(g)).toEqual([0, 1]);
    expect(regular(g).some((o) => o.stars > 0), "есть заказ со звёздами").toBe(true);
    // Срочного заказа до конца обучения нет, сколько ни жди.
    clock.add(B.orders.bonus.firstAfterSec + 3600); g.tick();
    expect(slotsOf(g)).toEqual([0, 1]);
    expect(g.s.orders).toHaveLength(2);
    // Сданный слот пополняется, третий не появляется.
    give(g, 1);
    expect(slotsOf(g)).toEqual([0, 1]);
    // После второго ремонта: три слота.
    fix(g, "porch.door");
    expect(g.orderSlots()).toBe(3);
    expect(slotsOf(g)).toEqual([0, 1, 2]);
    // Обучение закончится с первым нажатием на генератор; после этого приходит срочный заказ.
    expect(g.s.ftue.done).toBe(false);
    expect(g.tapGenerator(g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"))).toBe(true);
    for (let i = 0; i < 9 && g.s.stats.merges < 3; i++) { const h = g.hint(); expect(h).toBeTruthy(); g.drop(...h!); }
    expect(g.s.ftue.done).toBe(true);
    // Два шага: если между ними сменился день, срочный заказ придёт через firstAfterSec после полуночи.
    clock.add(B.orders.bonus.firstAfterSec + 3600); g.tick();
    clock.add(B.orders.bonus.firstAfterSec + 1); g.tick();
    expect(g.s.orders.some((o) => o.slot === B.orders.slots)).toBe(true);
    expect(slotsOf(g)).toEqual([0, 1, 2]);
  });
  it("все три слота открыты: заказы не повторяют предметы, просят только открытые цепочки, сложный один", () => {
    // Тот же набор проверок, что в «заказы и ремонт», но после второго ремонта, когда заполняются все слоты.
    for (let seed = 1; seed < 60; seed++) {
      const { g } = game(seed);
      g.s.player.level = 1 + (seed % 14);
      g.s.manor.done.push("porch.steps", "porch.door"); g.s.ftue.done = true; g.s.orders = [];
      g.tick();
      expect(regular(g)).toHaveLength(B.orders.slots);
      const ids = g.s.orders.flatMap((o) => o.items);
      expect(new Set(ids).size).toBe(ids.length);
      const open = g.openChains();
      ids.forEach((id) => { expect(open).toContain(parseItem(id).chain); expect(parseItem(id).level).toBeLessThanOrEqual(B.chains[parseItem(id).chain]!.levels); });
      expect(g.s.orders.filter((o) => o.diff === "hard").length).toBeLessThanOrEqual(1);
      expect(g.s.orders[0]!.stars).toBeGreaterThan(0);
    }
  });
  it("ступени слотов берутся из balance.json, а не из кода", () => {
    const was = B.orders.slotUnlock;
    try {
      B.orders.slotUnlock = [{ after: "porch.door", slots: 1 }, { after: "porch.railing", slots: 3 }];
      const { g } = game(5);
      give(g, 0); fix(g, "porch.steps");
      expect(g.orderSlots()).toBe(0);
      expect(g.s.orders).toHaveLength(1);
      give(g, 1); fix(g, "porch.door");
      expect(slotsOf(g)).toEqual([0]);
      g.s.wallet = { ...g.s.wallet, stars: 9, coins: 99 }; fix(g, "porch.railing");
      expect(slotsOf(g)).toEqual([0, 1, 2]);
    } finally { B.orders.slotUnlock = was; }
  });
  it("первый ремонт — после любого одного обучающего заказа, второй — после двух", () => {
    for (const first of [0, 1]) {
      const { g } = game(3);
      give(g, first);
      fix(g, "porch.steps");
      expect(regular(g).some((o) => o.stars > 0), "после первого ремонта есть заказ со звёздами").toBe(true);
      give(g, 1 - first);
      fix(g, "porch.door");
      expect(g.s.stats.orders).toBe(2);
    }
    // Сдали оба до ремонта: панель в игре пуста, но чинить уже можно, а после ремонта заказы приходят.
    const { g } = game(3);
    give(g, 0); give(g, 1);
    expect(g.s.orders).toHaveLength(0);
    expect(g.canRepair()).toBe(true);
    fix(g, "porch.steps");
    expect(slotsOf(g)).toEqual([0, 1]);
    expect(g.s.orders[0]!.stars).toBeGreaterThan(0);
    fix(g, "porch.door");
  });
  it("стартовое поле: три мерджа без генератора дают предмет первого заказа", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { g } = game(seed);
      for (let i = 0; i < 3; i++) { const h = g.hint(); expect(h, `seed ${seed}: пары нет`).toBeTruthy(); expect(g.drop(...h!)).toBe("merge"); }
      expect(g.s.stats.taps).toBe(0);
      expect(g.orderCells(g.s.orders[0]!), `seed ${seed}: первый заказ не собран`).toBeTruthy();
    }
  });
  it("старое сохранение: заказы не пропадают и не двоятся", () => {
    const old = (g: Game) => { const raw = JSON.parse(JSON.stringify(g.s)); delete raw.stats.chests; return raw; };
    const ids = (g: Game) => g.s.orders.map((o) => `${o.slot}:${o.id}`);
    // Сохранение прежней версии посреди обучения: один ремонт и уже три заказа.
    const a = game(4), mid = [0, 1, 2].map((slot) => ({ id: 10 + slot, slot, who: "mark" as const, items: [`tools.${slot + 2}`], diff: "easy" as const, coins: 5, xp: 4, stars: slot ? 0 : 1 }));
    a.g.s.manor.done = ["porch.steps"]; a.g.s.orders = mid; a.g.s.orderSeq = 12;
    const s1 = sanitizeSave(old(a.g), a.clock.t)!;
    expect(s1.stats.chests).toBe(0);
    const g1 = new Game(s1, a.clock.now);
    a.clock.add(60); g1.tick();
    expect(ids(g1)).toEqual(["0:10", "1:11", "2:12"]);
    // Третий слот ещё не открыт: его заказ можно сдать, но новый на его место не придёт.
    give(g1, 2);
    expect(slotsOf(g1)).toEqual([0, 1]);
    give(g1, 0);
    expect(slotsOf(g1)).toEqual([0, 1]);
    expect(new Set(g1.s.orders.map((o) => o.id)).size).toBe(2);
    // Обучение пройдено: всё остаётся как было.
    const b = game(4);
    b.g.s.manor.done = TASKS.slice(0, 7).map((t) => t.id); b.g.s.ftue = { step: 7, done: true };
    b.clock.add(700); b.g.tick();
    expect(b.g.s.orders).toHaveLength(4);
    const before = ids(b.g), s2 = sanitizeSave(old(b.g), b.clock.t)!, g2 = new Game(s2, b.clock.now);
    b.clock.add(60); g2.tick();
    expect(ids(g2)).toEqual(before);
    expect(g2.s.orders).toEqual(JSON.parse(JSON.stringify(b.g.s.orders)));
  });
  it("настоящие сохранения версии 0.1.0 открываются без потерь и доходят до финала", () => {
    for (const [name, raw] of [["посреди обучения", oldSaves.mid], ["после обучения", oldSaves.after]] as const) {
      expect("chests" in raw.stats, "в старом сохранении счётчика сундуков ещё нет").toBe(false);
      const clock = new Clock(raw.lastSeenAt);
      const s = sanitizeSave(JSON.parse(JSON.stringify(raw)), clock.t)!;
      expect(s.stats.chests, name).toBe(0);
      const g = new Game(s, clock.now);
      clock.add(1); g.tick();
      // Ничего не пропало и не задвоилось: заказы, кошелёк, ремонты, поле, хранилище.
      expect(g.s.orders, name).toEqual(raw.orders);
      expect(g.s.wallet, name).toEqual(raw.wallet);
      expect(g.s.manor, name).toEqual(raw.manor);
      expect(g.s.player, name).toEqual(raw.player);
      expect(g.s.board.map((c) => c.p?.id ?? null), name).toEqual(raw.board.map((c: { p?: { id: string } | null }) => c.p?.id ?? null));
      expect(g.s.storage.items.length + g.s.pending.length, name).toBe(raw.storage.items.length + raw.pending.length);
      const r = playToEnd(g, clock);
      expect(r.done, name).toBe(TASKS.length);
      expect(r.fullStuck, name).toBe(0);
    }
  });
  it("сохранение без заказов и без звёзд: обучающие заказы возвращаются, игрок не застревает", () => {
    const { g, clock } = game(6);
    const raw = JSON.parse(JSON.stringify(g.s)); raw.orders = [{ id: 1 }, null];
    const g2 = new Game(sanitizeSave(raw, clock.t)!, clock.now);
    expect(g2.s.orders.map((o) => o.items)).toEqual(B.ftue.orders.map((o) => o.items));
    clock.add(60); g2.tick();
    expect(g2.s.orders).toHaveLength(2);
    // Один сдан и звезда на руках: заказ не возвращается, иначе звёзды копились бы без ремонта.
    give(g2, 0);
    clock.add(60); g2.tick();
    expect(g2.s.orders).toHaveLength(1);
    fix(g2, "porch.steps");
  });
  it("первый сундук: не раньше первого ремонта, не позже конца главы 1, с подсказкой до первого открытия", () => {
    const { g, clock } = game(8);
    const hints: string[] = [];
    g.on((e: GameEvent) => { if (e.t === "toast") hints.push(e.key); });
    const chests = () => [...g.s.board.map((c) => c.p), ...g.s.pending].filter((p) => p?.id.startsWith("chest:")).length;
    // Всё, что можно забрать с первой минуты, сундука не даёт.
    g.claimCalendar(); g.claimBox();
    expect(chests()).toBe(0);
    // Глава 1 пройдена — сундук на поле и подсказка, как его открыть.
    const ch1 = TASKS.filter((t) => t.chapter === 1);
    for (const t of ch1) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(chests()).toBe(0); expect(g.repair(t.id)).toBe(true); }
    expect(chests()).toBe(1);
    expect(hints.filter((k) => k === "toast.chestHint")).toHaveLength(1);
    // Пока игрок не открыл ни одного сундука, подсказка приходит с каждым; после — больше нет.
    const at = g.s.board.findIndex((c) => c.p?.id.startsWith("chest:"));
    expect(g.openChest(at)).toBe("opened");
    expect(g.s.stats.chests).toBe(1);
    clock.add(3 * 86400); for (let d = 0; d < 4; d++) { clock.add(86400); g.claimCalendar(); }
    expect(g.s.calendar.claimed).toBe(5);
    expect(chests()).toBe(1);
    expect(hints.filter((k) => k === "toast.chestHint")).toHaveLength(1);
  });
  it("подсказка про первый сундук считается по сохранению: перезапуск её не теряет", () => {
    const { g, clock } = game(8);
    expect(g.chestTipDue(), "сундука ещё нет").toBe(false);
    for (const t of TASKS.filter((x) => x.chapter === 1)) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); }
    expect(g.chestTipDue()).toBe(true);
    // Игру закрыли до того, как подсказку показали: новая игра из того же сохранения знает, что она нужна.
    const again = new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now);
    expect(again.chestTipDue()).toBe(true);
    // Сундук убрали в хранилище: на поле его нет, говорить не о чем. Вернули и открыли — подсказка больше не нужна.
    const at = again.s.board.findIndex((c) => c.p?.id.startsWith("chest:"));
    expect(again.store(at)).toBe(true);
    expect(again.chestTipDue()).toBe(false);
    expect(again.takeOut(0)).toBe(true);
    expect(again.chestTipDue()).toBe(true);
    expect(again.openChest(again.s.board.findIndex((c) => c.p?.id.startsWith("chest:")))).toBe("opened");
    expect(again.chestTipDue()).toBe(false);
    // Сундук с таймером уже запущен: игрок понял, как его открывать.
    const t = empty();
    put(t.g, 4, "chest:gold");
    expect(t.g.chestTipDue()).toBe(true);
    expect(t.g.openChest(4)).toBe("started");
    expect(t.g.chestTipDue()).toBe(false);
  });
  it("старое сохранение без счётчика сундуков: открывавшему сундуки подсказка не повторяется", () => {
    const old = (g: Game) => { const raw = JSON.parse(JSON.stringify(g.s)); delete raw.stats.chests; return raw; };
    const chestAt = (g: Game) => g.s.board.findIndex((c) => c.p?.id.startsWith("chest:"));
    const load = (raw: unknown, clock: Clock) => {
      const g = new Game(sanitizeSave(raw, clock.t)!, clock.now), hints: string[] = [];
      g.on((e: GameEvent) => { if (e.t === "toast") hints.push(e.key); });
      return { g, hints };
    };
    const ch1 = TASKS.filter((t) => t.chapter === 1);
    // Глава 1 пройдена на прежней версии.
    const a = game(8);
    for (const t of ch1) { a.g.s.wallet.stars = t.stars; a.g.s.wallet.coins = t.coins; a.g.repair(t.id); }
    const kept = old(a.g);
    a.g.s.board[chestAt(a.g)]!.p = null;
    const opened = old(a.g);
    // Сундук из награды уже открыт: счётчик это знает, новый сундук приходит без подсказки.
    const was = load(opened, a.clock);
    expect(was.g.s.stats.chests).toBe(1);
    expect(was.g.chestTipDue()).toBe(false);
    for (let d = 0; d < 4; d++) { a.clock.add(86400); was.g.claimCalendar(); }
    expect(chestAt(was.g)).toBeGreaterThanOrEqual(0);
    expect(was.hints).not.toContain("toast.chestHint");
    // Сундук из награды так и лежит: игрок его не открывал, подсказка ему нужна.
    const still = load(kept, a.clock);
    expect(still.g.s.stats.chests).toBe(0);
    expect(still.g.chestTipDue()).toBe(true);
    // Сундук из подарков недели и из покупки считаются так же; лежащий в хранилище или в очереди не открыт.
    const b = game(9);
    b.g.s.calendar.claimed = 4; b.g.s.purchases.log = [{ productId: "starter", token: "s" }];
    expect(sanitizeSave(old(b.g), b.clock.t)!.stats.chests).toBe(2);
    b.g.s.storage.items.push({ uid: ++b.g.s.uidSeq, id: "chest:wood" }); b.g.s.pending.push({ uid: ++b.g.s.uidSeq, id: "chest:gold" });
    expect(sanitizeSave(old(b.g), b.clock.t)!.stats.chests).toBe(0);
    // Счётчик в сохранении есть — ему верим, даже если он ноль.
    const c = game(9);
    c.g.s.calendar.claimed = 4;
    expect(sanitizeSave(JSON.parse(JSON.stringify(c.g.s)), c.clock.t)!.stats.chests).toBe(0);
  });
  it("сундук из очереди подарков: подсказка приходит, когда он лёг на поле", () => {
    const { g } = empty();
    const hints: string[] = [];
    g.on((e: GameEvent) => { if (e.t === "toast") hints.push(e.key); });
    for (let i = 0; i < 63; i++) put(g, i, "sea.1");
    g.applyPurchase({ productId: "starter", token: "s" });
    expect(g.s.pending.map((p) => p.id)).toEqual(["chest:gold"]);
    expect(hints).not.toContain("toast.chestHint");
    g.s.board[5]!.p = null;
    expect(g.placePending()).toBe(true);
    expect(hints).toContain("toast.chestHint");
  });
});

describe("прохождение", () => {
  it("FTUE: три мерджа, генератор, заказ, ремонт, тайна", () => {
    const { g } = game(11);
    const steps: number[] = [];
    g.on((e: GameEvent) => { if (e.t === "ftue") steps.push(e.step); });
    for (let i = 0; i < 3; i++) { const h = g.hint()!; expect(h).toBeTruthy(); g.drop(...h); }
    expect(g.s.ftue.step).toBe(3);
    g.tapGenerator(g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"));
    expect(g.s.ftue.step).toBe(4);
    expect(steps).toEqual([1, 2, 3, 4]);
  });
  it("бот проходит все три главы без покупок и рекламы", () => {
    const report: string[] = [], runs: Record<string, BotMetrics> = {};
    for (const seed of SEEDS) {
      const { r, g } = botRun(seed);
      runs[seed] = r.metrics;
      report.push(`seed ${seed}: дней ${r.days.toFixed(1)}, задач ${r.done}/${TASKS.length}, главы с дня ${Object.values(r.chapterStart).map((d) => d.toFixed(1)).join(" / ")}, ур. ${g.s.player.level}, заказов ${g.s.stats.orders}, тапов ${g.s.stats.taps}, монет ${g.s.wallet.coins}, крист. ${g.s.wallet.gems}, тупиков ${r.fullStuck}`);
      expect(r.done, report.at(-1)).toBe(TASKS.length);
      expect(g.nextTask()).toBeNull();
      expect(g.s.board.every((c) => c.s !== CellState.Locked)).toBe(true);
    }
    console.log(report.join("\n") + "\n\n" + metricsReport(runs));
    // Чтобы снять базу заново: BOT_BASELINE=1 npm test, строку из вывода — в tests/bot-baseline.json, причину — в PR.
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;
    if (env?.BOT_BASELINE) console.log("BOT_BASELINE " + JSON.stringify(runs, (_, v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)));
    checkRuns(runs, BASE);
  }, 60000);
  it("проверка метрик бота падает, когда любая метрика с инвариантом стала хуже базы", () => {
    const runs: Record<string, BotMetrics> = {};
    for (const seed of SEEDS) runs[seed] = botRun(seed).r.metrics;
    expect(() => checkRuns(runs, BASE)).not.toThrow();
    const ch1 = TASKS.filter((t) => t.chapter === 1).length;
    /** Что испортить в одном прохождении и какой проверкой это должно быть поймано. */
    const worse: [string, (m: BotMetrics, was: BotMetrics) => Partial<BotMetrics>, RegExp][] = [
      ["поле полно чаще базы", (_, was) => ({ fullBoard: was.fullBoard + 1 }), /поле полно чаще/],
      ["тупик", () => ({ deadlocks: 1 }), /тупики/],
      ["продан предмет, нужный заказу", () => ({ soldWanted: 1 }), /нужный заказу/],
      ["без генератора дольше базы", (_, was) => ({ noGeneratorShare: was.noGeneratorShare + 2 * SHARE_STEP }), /без генератора/],
      ["первый ремонт дальше", (_, was) => ({ actionsToFirstRepair: was.actionsToFirstRepair + 1 }), /до первого ремонта стало больше/],
      ["до porch.door на два заказа дольше", (_, was) => ({ ordersToDoor: was.ordersToDoor + 2 }), /заказов до porch\.door/],
      ["до porch.door дольше, чем на один заказ, в действиях", (_, was) => ({ actionsToDoor: was.actionsToDoor + ONE_ORDER + 1 }), /действий до porch\.door/],
      ["три слота сразу после первого ремонта", () => ({ slotsAfterFirst: B.orders.slots }), /слоты заказов по этапам/],
      ["пустая панель заказов", () => ({ ordersMin: 0 }), /панель заказов пустела/],
      ["сундук до первого ремонта", () => ({ firstChestRepairs: 0 }), /сундук до первого ремонта/],
      ["сундука нет до конца главы 1", () => ({ firstChestRepairs: ch1 + 1 }), /позже конца главы 1/],
      ["сундук в первые секунды", () => ({ firstChestSec: QUIET_SEC - 1 }), /сундук в первые/],
    ];
    for (const seed of SEEDS) for (const [name, spoil, caught] of worse) {
      const bad = { ...runs, [seed]: { ...runs[seed]!, ...spoil(runs[seed]!, BASE[seed]!) } };
      expect(() => checkRuns(bad, BASE), `seed ${seed}: «${name}» не поймано`).toThrow(caught);
    }
    // То, что нашла независимая проверка: метрики выросли, а тест оставался зелёным.
    const found = { ...runs, 1: { ...runs[1]!, fullBoard: 500, soldWanted: 77, noGeneratorShare: 0.9 } };
    expect(() => checkRuns(found, BASE)).toThrow(/поле полно чаще/);
    // Каждый сид в своём допуске, а в среднем до porch.door стало дольше, чем на один заказ.
    const slower: Record<string, BotMetrics> = {};
    for (const seed of SEEDS) slower[seed] = { ...runs[seed]!, actionsToDoor: BASE[seed]!.actionsToDoor + ONE_ORDER };
    expect(() => checkRuns(slower, BASE)).toThrow(/в среднем/);
    // Базы нет — проверка не проходит молча.
    expect(() => checkRuns(runs, { ...BASE, 3: undefined })).toThrow(/нет базы/);
  }, 60000);
});

/** Одно прохождение бота на сид: считается один раз, им пользуются оба теста выше. */
const botRuns = new Map<number, { r: ReturnType<typeof playToEnd>; g: Game }>();
function botRun(seed: number) {
  let run = botRuns.get(seed);
  if (!run) {
    const clock = new Clock();
    const { g } = game(seed, clock);
    botRuns.set(seed, (run = { r: playToEnd(g, clock), g }));
  }
  return run;
}

/**
 * Инварианты одного прохождения против базы (MECH-05, MECH-01). Каждая строка таблицы требований,
 * у которой есть инвариант, проверяется здесь; тест «проверка метрик бота падает…» портит метрики
 * по одной и следит, чтобы ни одна проверка не пропала.
 */
function checkRun(m: BotMetrics, was: BotMetrics | undefined, at: string) {
  expect(was, `${at}: в tests/bot-baseline.json нет базы`).toBeTruthy();
  expect(m.deadlocks, `${at}: тупики`).toBe(0);
  // Полное поле: не растёт. Продажи нужного заказам: ноль.
  expect(m.fullBoard, `${at}: поле полно чаще, чем в базе`).toBeLessThanOrEqual(was!.fullBoard);
  expect(m.soldWanted, `${at}: продан предмет, нужный заказу`).toBe(0);
  expect(m.noGeneratorShare, `${at}: доля времени без генератора выросла`).toBeLessThanOrEqual(was!.noGeneratorShare + SHARE_STEP);
  expect(m.actionsToFirstRepair, `${at}: действий до первого ремонта стало больше`).toBeLessThanOrEqual(was!.actionsToFirstRepair);
  expect(m.ordersToDoor, `${at}: заказов до porch.door больше базы больше чем на один`).toBeLessThanOrEqual(was!.ordersToDoor + 1);
  expect(m.actionsToDoor, `${at}: действий до porch.door больше базы больше чем на один заказ`).toBeLessThanOrEqual(was!.actionsToDoor + ONE_ORDER);
  // Первые минуты (MECH-01): слоты заказов по этапам, панель не пустеет, сундук не раньше первого ремонта и не позже конца главы 1.
  expect([m.slotsStart, m.slotsAfterFirst, m.slotsAfterSecond], `${at}: слоты заказов по этапам`).toEqual([B.ftue.orders.length, ...B.orders.slotUnlock.map((u) => u.slots)]);
  expect(m.ordersMin, `${at}: панель заказов пустела`).toBeGreaterThanOrEqual(1);
  expect(m.firstChestRepairs, `${at}: сундук до первого ремонта`).toBeGreaterThanOrEqual(1);
  expect(m.firstChestRepairs, `${at}: первый сундук позже конца главы 1`).toBeLessThanOrEqual(TASKS.filter((t) => t.chapter === 1).length);
  expect(m.firstChestSec, `${at}: сундук в первые ${QUIET_SEC} секунд`).toBeGreaterThanOrEqual(QUIET_SEC);
}
/** Все сиды против базы и то, что видно только в среднем. */
function checkRuns(runs: Record<string, BotMetrics>, base: Record<string, BotMetrics | undefined>) {
  for (const seed of SEEDS) checkRun(runs[seed]!, base[seed], `seed ${seed}`);
  // Допуск ONE_ORDER на сид — самый дорогой простой заказ, а обычный стоит в разы меньше. Поэтому в среднем
  // по сидам путь до porch.door не должен вырасти больше чем на один заказ по средней цене заказа в базе.
  const was = SEEDS.map((s) => base[s]!), usual = mean(was.map((b) => b.actionsToDoor)) / mean(was.map((b) => b.ordersToDoor));
  expect(mean(SEEDS.map((s) => runs[s]!.actionsToDoor)), "в среднем по сидам до porch.door больше чем на один обычный заказ дольше").toBeLessThanOrEqual(mean(was.map((b) => b.actionsToDoor)) + usual);
}

import { describe, expect, it, vi } from "vitest";
import balanceRaw from "../src/config/balance.json";
import { TASKS, balance as B, parseItem, xpForLevel } from "../src/core/config";
import { Game, neighbours } from "../src/core/game";
import { ahead, pickSave, sanitizeSave } from "../src/core/save";
import { CELLS, CellState, type Cell, type GameEvent, type Order } from "../src/core/types";
import { ACTION_SEC, RESERVE_DAYS, playToEnd, type BotMetrics } from "./bot";
import baseline from "./bot-baseline.json";
import oldSaves from "./fixtures/save-0.1.0.json";
import { Clock, empty, ftue, game, put, reopen, table } from "./helpers";

const SEEDS = [1, 2, 3, 4, 5];
/** База метрик бота, снятая до правок: с ней сравниваются инварианты «не хуже текущего». */
const BASE = baseline.seeds as unknown as Record<string, BotMetrics | undefined>; // чисел про игру после финала в базе нет: она снята раньше, чем они появились
/** «Один заказ» в действиях: самый трудоёмкий простой заказ — тапы, мерджи и сдача. */
const ONE_ORDER = 2 ** B.orders.easy.levels[1]!;
/** Столько секунд с начала игры сундук не должен появляться: он отвлёк бы от первого ремонта. */
const QUIET_SEC = 90;
/**
 * Доля времени без генератора считается выросшей, если прибавила больше 0,2 процентного пункта.
 * Меньшие сдвиги — шум от числа сессий: после ступеней заказов было 0,3 % → 0,4 % без единой правки генераторов.
 */
const SHARE_STEP = 0.002;
/**
 * Монеты за заказы и покупки энергии сравниваются с базой в среднем по сидам и в обе стороны: молча не должно стать ни
 * строже, ни щедрее. Запасы — по замеру на 300 сидах: дальше 12 % по монетам и 6 % по покупкам энергии уходит среднее
 * одной случайной пятёрки из десяти тысяч, а у сидов 1–5 это 0,6 и 0,3 %. Плата, вдвое другая, сдвигает монеты на 35 % и
 * больше. Вдвое меньше кристаллов за уровень или энергия на 30 % дороже сдвигают покупки на 10–13 %: предел 10 %
 * пропускал бы такое через раз.
 */
const INCOME_STEP = { orderCoinsPerDay: 0.15, energyBuysPerDay: 0.07 };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const f1 = (n: number) => n.toFixed(1), pct = (n: number) => `${Math.round(n * 100)} %`;
/** Следующий ремонт: звёзд и монет даём ровно столько, сколько он стоит. */
const fixNext = (g: Game) => { const t = g.nextTask()!; g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); };
/** Строки таблицы метрик: название и как показать значение одного прохождения. */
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
  ["Запас контента: дней после финала, в которые выполнена хотя бы одна цель", (m) => `${m.contentReserveDays}`],
  ["После финала: сыграно дней (заказов гостей в день)", (m) => after(m, () => `${m.reservePlayedDays} (${f1(m.guestOrders / Math.max(1, m.reservePlayedDays))})`)],
  ["Гостеприимство: уровень (дольше всего без уровня, дней)", (m) => after(m, () => `${m.guestLevel} (${f1(m.guestGapDays)})`)],
  ["Гонок за игру (мест: 1-е / 2-е / 3-е / ниже)", (m) => after(m, () => `${m.races} (${m.racePlaces.slice(0, 3).join(" / ")} / ${m.racePlaces.slice(3).reduce((a, n) => a + n, 0)})`)],
  ["Альбом: наград за цепочки (весь альбом)", (m) => after(m, () => `${m.albumChains} (${m.albumDone ? "да" : "нет"})`)],
  ["После финала: поле полно, раз (продано нужного)", (m) => after(m, () => `${m.reserveFullBoard} (${m.reserveSoldWanted})`)],
  ["Нет энергии при готовом генераторе, раз в день", (m) => f1(m.energyShortPerDay)],
  ["Из них заказ со звёздами близко", (m) => pct(m.nearGoalShare)],
  ["Первая неделя: монет в день за заказы", (m) => `${Math.round(m.orderCoinsPerDay)}`],
  ["Первая неделя: покупок энергии в день на заработанные кристаллы", (m) => f1(m.energyBuysPerDay)],
];
/** Строки про игру после финала: в базе, снятой раньше, этих чисел ещё нет. */
function after(m: BotMetrics, show: () => string): string { return m.reservePlayedDays === undefined ? "—" : show(); }
function metricsReport(runs: Record<string, BotMetrics>): string {
  const head = ["", ...SEEDS.map((s) => `сид ${s}`)];
  const now = METRICS.map(([name, show]) => [name, ...SEEDS.map((s) => show(runs[s]!))]);
  const out = [`Метрики бота: без покупок и рекламы, 4 сессии в день, одно действие — ${ACTION_SEC} с, после финала ещё ${RESERVE_DAYS} дней`, table([head, ...now])];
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
  it("«продал — вернул» по кругу не выполняет задание дня, пять настоящих продаж выполняют", () => {
    const { g } = empty(), task = () => g.s.daily.tasks[0]!;
    g.s.daily.tasks = [{ id: "sell", goal: 5, progress: 0, done: false }];
    put(g, 3, "garden.2");
    for (let i = 0; i < 6; i++) { expect(g.sell(3)).toBe(true); expect(task().progress).toBe(1); expect(g.undo()).toBe(true); }
    expect(task()).toMatchObject({ progress: 0, done: false });
    for (let i = 0; i < 5; i++) { put(g, 3, "garden.2"); expect(g.sell(3)).toBe(true); }
    expect(task()).toMatchObject({ progress: 5, done: true });
    const coins = g.s.wallet.coins; expect(g.undo()).toBe(true); // награда уже выдана: задание остаётся выполненным
    expect(task()).toMatchObject({ progress: 5, done: true }); expect(g.s.wallet.coins).toBe(coins - B.sell[1]!);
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
    // Часы перевели назад, пока видно «Вернуть»: остаток прежний, а не час.
    put(g, 3, "sea.4"); g.sell(3); clock.add(1); g.tick(); clock.add(-3600); g.tick(); expect(g.undoLeft).toBe((B.undoSec - 1) * 1000);
  });
  it("подарок, предмет из хранилища и покупка в лавке — тоже следующее действие; причину отказа игра называет настоящую", () => {
    const { g } = empty(), said: string[] = [];
    g.on((e: GameEvent) => { if (e.t === "toast") said.push(e.key); });
    const full = () => { g.s.board.forEach((_, i) => put(g, i, "sea.7")); g.s.wallet.coins = 500; g.s.wallet.gems = 500; expect(g.sell(3)).toBe(true); expect(g.undoLeft).toBeGreaterThan(0); };
    const acts: [string, () => unknown][] = [
      ["подарок", () => { g.s.pending = [{ uid: 900, id: "chest:wood" }]; return g.placePending(); }],
      ["из хранилища", () => { g.s.storage.items = [{ uid: 901, id: "sea.1" }]; return g.takeOut(0); }],
      ["покупка", () => g.buyOffer(g.s.daily.offers.findIndex((o) => !o.sold))],
      ["ячейка хранилища", () => g.buySlot()], ["новая витрина за монеты", () => g.refreshOffers("coins")],
    ];
    for (const [name, act] of acts) { full(); expect(act(), name).toBe(true); expect(g.undoLeft, name).toBe(0); if (name !== "ячейка хранилища" && name !== "новая витрина за монеты") expect(g.s.board.every((c) => c.p), name).toBe(true); }
    // Награда заняла последнюю клетку сама, без действия игрока: вернуть некуда, и дело не в монетах.
    const why = () => { said.length = 0; expect(g.undo()).toBe(false); return said.join(); };
    full(); put(g, 3, "coins.1"); expect(why()).toBe("toast.boardFull");
    full(); g.s.wallet.coins = 0; expect(why()).toBe("toast.noCoins");
  });
  it("подсказка бездействия не зовёт слить то, что ждёт заказ", () => {
    const { g } = empty();
    g.s.orders = [{ ...game(1).g.s.orders[0]!, items: ["kitchen.4", "tools.5"] }];
    put(g, 10, "kitchen.4"); put(g, 11, "kitchen.4");
    expect(g.hint()).toEqual([10, 11]); expect(g.hint(true)).toBeNull(); // слили бы оба — заказ остался бы без своего
    put(g, 12, "kitchen.4"); expect(g.hint(true)).not.toBeNull(); // третий лишний: пару отдать можно
    g.s.board[12]!.s = CellState.Web; g.s.ftue.done = true;
    expect(g.hint(true)).toEqual([10, 12]); // под паутиной — не свой: на слияние уходит один, второй ждёт заказ
    g.s.board[11]!.p = null; expect(g.hint(true)).toBeNull();
    put(g, 20, "sea.1"); put(g, 21, "sea.1"); expect(g.hint(true)).toEqual([20, 21]);
  });
  it("генератор не продаётся; в хранилище не кладутся генератор, пузырь и сундук, который ещё открывается", () => {
    const { g } = empty();
    put(g, 3, "gen:toolbox", { charges: 5 }); put(g, 4, "tools.4", { bubbleUntil: g.now + 60_000 }); put(g, 5, "chest:gold"); g.openChest(5);
    expect(g.sell(3)).toBe(false);
    for (const i of [3, 4, 5]) expect([g.canStore(i), g.store(i), !!g.s.board[i]!.p], g.s.board[i]!.p?.id).toEqual([false, false, true]);
    expect(g.s.storage.items).toEqual([]);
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
  it("кто часто заглядывает в игру, копит столько же энергии: начатая единица не пропадает", () => {
    const { g, clock } = empty(), sec = B.energy.regenSec, visit = sec * 1.5; // единица за две минуты, заходы каждые три
    g.s.wallet.energy = 0; g.s.energyAt = clock.t;
    clock.add(visit); g.tick();
    expect(g.s.wallet.energy).toBe(1); expect(g.energyNextIn()).toBe((sec / 2) * 1000); // половина второй уже есть: ждать минуту, а не две
    for (let t = visit; t < B.energy.cap * sec; t += visit) { clock.add(visit); g.tick(); }
    expect(g.s.wallet.energy).toBe(B.energy.cap); // полный запас за те же 200 минут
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
  it("набор за деньги не предлагают в обучении, в первые сутки и после покупки", () => {
    const { g, clock } = empty();
    put(g, 0, "gen:toolbox", { charges: 5 });
    const dry = () => { g.s.wallet.energy = 0; g.s.energyAt = clock.t; g.tapGenerator(0); };
    g.s.ftue = ftue(2); dry();
    expect(g.s.purchases.starterOfferAt).toBe(0);
    g.s.ftue = ftue(7); dry();
    expect(g.s.purchases.starterOfferAt).toBe(0); // обучение пройдено, но сутки ещё не прошли
    expect(g.starterLeft()).toBe(0);
    clock.add(B.shop.products.starter!.offerAfterHours! * 3600); dry();
    expect(g.s.purchases.starterOfferAt).toBe(g.now);
    expect(g.starterLeft()).toBe(B.shop.products.starter!.offerHours! * 3600 * 1000);
    expect(g.applyPurchase({ productId: "starter", token: "S" })).toBe(true); expect(g.starterLeft()).toBe(0);
    dry(); expect([g.starterLeft(), reopen(g, clock).starterLeft()]).toEqual([0, 0]); // энергия снова кончилась, игру перезапустили — второй раз платить не зовут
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
  it("перевод часов назад не удлиняет ожидание: генератор, сундук, пузырь и срочный заказ — в свой срок", () => {
    const urgent = (g: Game) => g.s.orders.some((o) => o.slot === B.orders.slots), R = B.orders.bonus;
    /** Чего ждём, сколько секунд, как началось и что видно, когда срок вышел. */
    const waits: [string, number, (g: Game) => void, (g: Game) => boolean][] = [
      ["генератор наполнился", B.generators.toolbox!.rechargeSec, (g) => { put(g, 30, "gen:toolbox", { charges: 1 }); g.tapGenerator(30); }, (g) => g.tapGenerator(30)],
      ["сундук открылся", B.chests.gold!.openSec, (g) => { put(g, 30, "chest:gold"); g.openChest(30); }, (g) => g.openChest(30) === "opened"],
      ["пузырь лопнул", B.bubble.lifeSec, (g) => put(g, 30, "tools.4", { bubbleUntil: g.now + B.bubble.lifeSec * 1000 }), (g) => g.s.board[30]!.p!.id === B.bubble.popItem],
      ["срочный заказ пришёл", R.firstAfterSec, (g) => { g.s.ftue.done = true; }, urgent],
      ["срочный заказ истёк", R.lifeSec, (g) => g.s.orders.push({ ...g.s.orders[0]!, id: 99, slot: B.orders.slots, expiresAt: g.now + R.lifeSec * 1000 }), (g) => !urgent(g)],
    ];
    for (const [name, sec, start, over] of waits) {
      const { g, clock } = empty();
      start(g); clock.add(20); g.tick(); clock.add(-5 * 3600); g.tick();
      clock.add(sec - 21); g.tick(); expect(over(g), `${name} раньше срока`).toBe(false);
      clock.add(1); g.tick(); expect(over(g), `${name} в срок`).toBe(true);
    }
    // Сундук, который уже можно открыть, остаётся готовым и в хранилище.
    const { g, clock } = empty(); put(g, 30, "chest:gold"); g.openChest(30); clock.add(B.chests.gold!.openSec); expect(g.store(30)).toBe(true);
    clock.add(-5 * 3600); g.tick(); expect(g.takeOut(0)).toBe(true); expect(g.openChest(g.s.board.findIndex((c) => c.p?.id === "chest:gold"))).toBe("opened");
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
  it("ролик ускоряет перезарядку один раз за цикл", () => {
    const { g } = empty();
    put(g, 30, "gen:toolbox", { charges: 1 });
    g.tapGenerator(30);
    expect(g.speedup(30, "ad")).toBe(true);
    g.s.board[30]!.p!.charges = 1; g.tapGenerator(30);
    expect(g.speedup(30, "ad")).toBe(false);
  });
  it("два генератора сливаются в уровень 2, сумма шансов остаётся 1; из двух пустых выходит рабочий", () => {
    const { g } = empty();
    put(g, 1, "gen:toolbox", { charges: 5 }); put(g, 2, "gen:toolbox", { charges: 5 });
    expect(g.drop(1, 2)).toBe("merge");
    const p = g.s.board[2]!.p!;
    expect(p.lvl).toBe(2);
    expect(g.dropTable({ ...p, lvl: 3 }).reduce((a, d) => a + d.p, 0)).toBeCloseTo(1);
    for (const i of [30, 31]) { put(g, i, "gen:shed", { charges: 1 }); expect([g.tapGenerator(i), g.tapGenerator(i)]).toEqual([true, false]); }
    expect(g.drop(30, 31)).toBe("merge"); for (let n = 1; n <= B.generatorLevels.extraCharges; n++) expect(g.tapGenerator(31), `нажатие ${n}`).toBe(true);
  });
  it("энергия за кристаллы: за день цена из balance.json только растёт, но не выше, чем за деньги; назавтра снова первая", () => {
    const { g, clock } = empty(), list = B.energy.gemPrices, last = list.at(-1)!, P = B.shop.products, rub = (id: string) => parseFloat(P[id]!.fallback.ru);
    const buy = () => { Object.assign(g.s.wallet, { gems: 5000, energy: 0 }); expect([g.buyEnergy(), g.s.wallet.energy]).toEqual([true, B.energy.gemAmount]); return 5000 - g.s.wallet.gems; };
    const paid = Array.from({ length: list.length + 2 }, buy);
    expect(paid).toEqual([...list, last, last]); expect(paid.every((v, i) => !i || v >= paid[i - 1]!)).toBe(true);
    // Столько кристаллов продают за те же деньги, что и такое же пополнение: просить больше нечестно.
    const fair = P.gems1!.gives.gems! * (rub("energy1") / rub("gems1")) * (B.energy.gemAmount / P.energy1!.gives.energy!);
    expect(last, `за деньги то же пополнение стоит ${fair} кристаллов`).toBeLessThanOrEqual(fair);
    clock.add(86400); g.tick(); expect(buy()).toBe(list[0]);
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
  it("бонусный заказ ждёт все 30 минут и только потом исчезает", () => {
    const { g, clock } = game();
    g.s.manor.done.push("porch.steps"); g.s.ftue.done = true;
    clock.add(700); g.tick();
    expect(g.s.orders.some((o) => o.slot === 3)).toBe(true);
    clock.add(1799); g.tick();
    expect(g.s.orders.some((o) => o.slot === 3)).toBe(true);
    clock.add(2); g.tick();
    expect(g.s.orders.some((o) => o.slot === 3)).toBe(false);
  });
  it("срочных заказов в день ровно столько, сколько в balance.json, и каждый платит больше любого обычного той же сложности: и монет, и опыта", () => {
    const { g, clock } = game(7, new Clock(new Date(2027, 0, 4).getTime())), came: Record<string, number> = {}; let last = 0; // от местной полуночи: сутки целые в любом поясе
    g.s.manor.done.push("porch.steps"); g.s.ftue.done = true;
    for (let t = 0; t < 4 * 86400; t += 600) { // четверо суток, взгляд на панель каждые десять минут
      clock.add(600); g.tick();
      const o = g.s.orders.find((x) => x.slot === B.orders.slots);
      if (!o || o.id === last) continue;
      last = o.id; came[g.s.daily.day] = (came[g.s.daily.day] ?? 0) + 1;
      expect(o.coins).toBeGreaterThan(B.orders[o.diff].coins[1]!); expect(o.xp).toBeGreaterThan(B.orders[o.diff].xp[1]!);
    }
    expect(Object.values(came)).toEqual(Array(4).fill(B.orders.bonus.perDay)); // назавтра счёт начинается заново
  });
  it("опыт сверх нужного переходит в следующий уровень, а большой награды хватает сразу на два", () => {
    const { g } = empty(), o = g.s.orders[0]!; put(g, 0, o.items[0]!);
    o.xp = xpForLevel(1) + xpForLevel(2) + 7;
    expect(g.deliver(o.id)).toBe(true); expect(g.s.player).toEqual({ level: 3, xp: 7 });
  });
  it("каждое задание дня закрывается своим делом и платит один раз, сколько ни продолжай", () => {
    const acts: Record<string, (g: Game) => unknown> = {
      merge: (g) => { put(g, 10, "sea.1"); put(g, 11, "sea.1"); g.drop(10, 11); }, tap: (g) => { put(g, 30, "gen:toolbox", { charges: 2 }); g.s.wallet.energy = 9; g.tapGenerator(30); },
      order: (g) => { const o = g.s.orders[0]!; for (const id of o.items) put(g, g.freeCell(31), id); g.deliver(o.id); },
      sell: (g) => { put(g, 3, "garden.2"); g.sell(3); }, repair: fixNext, collect: (g) => { put(g, 4, "coins.1"); g.collect(4); },
    };
    for (const { id, goal } of B.dailyTasks.pool) {
      const { g } = empty(), task = { id, goal, progress: 0, done: false }; let paid = 0;
      g.s.manor.done = ["porch.steps", "porch.door"]; g.s.daily.tasks = [task]; g.on((e: GameEvent) => { if (e.t === "wallet" && e.reason === "daily_task") paid += e.delta; });
      for (let n = 1; n <= goal + 3; n++) {
        g.s.board.forEach((c) => { c.p = null; }); acts[id]!(g);
        expect([task.done, paid], `${id}: сделано ${n} из ${goal}`).toEqual(n < goal ? [false, 0] : [true, B.dailyTasks.reward.coins]);
      }
    }
  });
  it("за каждую главу — своя награда из balance.json, и приходит она с последним ремонтом главы", () => {
    const { g } = game(9), got: Record<string, number | string> = {}; g.s.player.level = B.levels.max; // уровни больше не растут: их награды счёту не мешают
    g.on((e: GameEvent) => { if (e.t === "wallet" && e.reason === "chapter") got[e.cur] = e.delta; if (e.t === "place" && e.piece.id.startsWith("chest:")) got.chest = e.piece.id.slice(6); });
    TASKS.forEach((t, k) => {
      for (const key of Object.keys(got)) delete got[key];
      g.s.wallet.energy = 0; g.s.board.forEach((c) => { if (c.s === CellState.Open) c.p = null; }); fixNext(g);
      expect(got, t.id).toEqual(TASKS[k + 1]?.chapter === t.chapter ? {} : B.chapters.find((c) => c.id === t.chapter)!.reward);
    });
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
  it("хранилище: лимит, достаётся тот предмет, на который нажали, покупка ячеек до 20", () => {
    const { g } = empty();
    for (let i = 0; i < 6; i++) put(g, i, `sea.${i + 1}`);
    for (let i = 0; i < 5; i++) expect(g.store(i)).toBe(true);
    expect(g.store(5)).toBe(false);
    expect(g.takeOut(9)).toBe(false); expect(g.takeOut(2)).toBe(true); // нажали на третий: он на поле, остальные лежат как лежали
    expect(g.s.storage.items.map((p) => p.id)).toEqual(["sea.1", "sea.2", "sea.4", "sea.5"]); expect(g.s.board.filter((c) => c.p?.id === "sea.3")).toHaveLength(1);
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
      const { g } = empty(); g.s.ftue = ftue(7); g.s.orders = wants(items);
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
    const { g, clock } = empty(); g.s.ftue = ftue(7); g.s.orders = []; g.s.wallet.gems = 100;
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
    const { g } = empty(); g.s.ftue = ftue(7); g.s.orders = [];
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
  it("сундук за кристаллы открывается сразу: цена — по остатку ожидания, без кристаллов он ждёт дальше", () => {
    const { g, clock } = empty(), C = B.chests.gold!, half = C.openSec / 2, price = Math.ceil(half / B.generatorSpeedup.secPerGem); put(g, 0, "chest:gold");
    expect(g.skipChest(0)).toBe(false); g.openChest(0); clock.add(half); expect(g.chestSkipPrice(0)).toBe(price); // пока таймер не запущен, платить не за что
    g.s.wallet.gems = price - 1; expect([g.skipChest(0), g.openChest(0), g.s.wallet.gems]).toEqual([false, "waiting", price - 1]);
    g.s.wallet.gems = price; expect([g.skipChest(0), g.s.wallet.gems]).toEqual([true, 0]);
    const lies = g.s.board.flatMap((c) => c.p ?? []); expect(lies).toHaveLength(C.drops); expect(lies.some((p) => p.id === "chest:gold")).toBe(false);
  });
  it("на полном поле подарки ждут в очереди: ничего не пропадает, каждый выдаётся один раз, второй такой же ящик не приходит", () => {
    const { g, clock } = empty(), queue = (x = g) => x.s.pending.map((p) => p.id); for (let i = 0; i < CELLS; i++) put(g, i, "sea.7");
    put(g, 31, "gen:toolbox", { charges: 5 }); put(g, 30, "chest:wood"); expect(g.openChest(30)).toBe("opened");
    const got = [g.s.board[30]!.p!, ...g.s.pending].map((p) => p.uid); expect(got).toHaveLength(B.chests.wood!.drops); // один лёг на место сундука, остальные ждут
    // Новый уровень открыл сарай, и ему места тоже нет. Ни следующие ремонты, ни перезапуск второго не приносят.
    g.s.player.xp = xpForLevel(1) - 1; for (let k = 0; k < 3; k++) fixNext(g);
    expect(queue().filter((id) => id === "gen:shed")).toHaveLength(1); expect(queue(reopen(g, clock))).toEqual(queue());
    expect(g.placePending()).toBe(false);
    for (let left = got.length; left > 0; left--) { g.s.board[left]!.p = null; expect(g.placePending()).toBe(true); expect(g.s.pending).toHaveLength(left - 1); }
    g.s.board[9]!.p = null; expect(g.placePending()).toBe(false); expect(got.map((uid) => g.s.board.filter((c) => c.p?.uid === uid).length)).toEqual(got.map(() => 1));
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
  it("купленная энергия выдаётся целиком, и награды её не срезают; за кристаллы — только пока запас не почти полон", () => {
    const { g } = empty();
    g.s.wallet.energy = 60; g.applyPurchase({ productId: "energy2", token: "e2" });
    expect(g.s.wallet.energy).toBe(360);
    const o = g.s.orders[0]!; put(g, 0, o.items[0]!); o.xp = xpForLevel(1); expect(g.deliver(o.id)).toBe(true);
    expect([g.s.player.level, g.s.wallet.energy]).toEqual([2, 360]); // за новый уровень тоже дают энергию, а запас уже выше потолка
    g.s.wallet = { energy: 199, coins: 0, gems: 50, stars: 0, lights: 0 };
    expect(g.buyEnergy()).toBe(false); expect(g.s.wallet.gems).toBe(50);
    // С 0.3 кристаллы защищены: от energy.gemGuard и выше энергию за них не продаём, полный запас в том числе.
    for (const energy of [100, B.energy.gemGuard]) { g.s.wallet.energy = energy; expect(g.energyGemGuard()).toBe(true); expect(g.buyEnergy()).toBe(false); expect(g.s.wallet).toMatchObject({ energy, gems: 50 }); }
    g.s.wallet.energy = B.energy.gemGuard - 1; expect(g.energyGemGuard()).toBe(false);
    expect(g.buyEnergy()).toBe(true); expect(g.s.wallet.energy).toBe(B.energy.gemGuard - 1 + B.energy.gemAmount); expect(g.s.wallet.gems).toBeLessThan(50);
  });
  it("оплаченное переходит в победившую копию ровно один раз", () => {
    const a = game(1).g, b = game(2).g;
    a.s.manor.done = ["porch.steps"]; a.s.turns = 9;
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
  it("подарок дня удваивается за ролик один раз: второй ролик в тот же день ничего не даёт", () => {
    const { g, clock } = empty();
    expect(g.doubleBox()).toBe(false); // подарок ещё не взят: удваивать нечего
    for (const day of [1, 2]) {
      expect(g.claimBox()).toBe(true); expect(g.doubleBox()).toBe(true);
      expect([g.doubleBox(), g.doubleBox(g.s.daily.day)]).toEqual([false, false]);
      expect(g.s.wallet.coins, `монет к концу дня ${day}`).toBe(2 * day * B.dailyBox.coins);
      clock.add(86400);
    }
  });
  it("подарок дня и подарок недели берут раз в день, а день сменяется в полночь по часам игрока, где бы он ни жил", () => {
    try {
      for (const [zone, hours] of [["Asia/Vladivostok", 10], ["America/Los_Angeles", -8], ["Asia/Kolkata", 5.5]] as const) {
        vi.stubEnv("TZ", zone); expect(new Date(2027, 0, 4).getTimezoneOffset(), `${zone}: пояс не сменился, проверка пустая`).toBe(-hours * 60);
        const clock = new Clock(new Date(2027, 0, 4).getTime()), { g } = game(7, clock), take = () => { g.s.wallet.energy = 0; return [g.claimBox(), !!g.claimCalendar()]; };
        expect([take(), take()], `${zone}: первый день`).toEqual([[true, true], [false, false]]); // энергия на нуле: подаркам всегда есть место
        clock.t = new Date(2027, 0, 5).getTime() - 1000; expect(take(), `${zone}: 23:59:59`).toEqual([false, false]);
        clock.add(1); expect([take(), take()], `${zone}: полночь`).toEqual([[true, true], [false, false]]);
      }
    } finally { vi.unstubAllEnvs(); }
  });
  it("пузырь не лопается, пока за него смотрят ролик", () => {
    const { g, clock } = empty();
    put(g, 4, "tools.4", { bubbleUntil: clock.t + 2500 }); const uid = g.s.board[4]!.p!.uid;
    g.held = uid; clock.add(30); g.tick(); g.held = 0;
    expect(g.buyBubble(4, "ad", uid)).toBe(true); expect(g.s.board[4]!.p!.id).toBe("tools.4");
  });
  it("выкупается только тот пузырь, за который нажали: если на его клетке уже другой, кристаллы на месте", () => {
    const { g, clock } = empty(), price = B.bubble.gemPrices[7]!; g.s.wallet.gems = 100;
    const bubble = (id: string) => { put(g, 4, id, { bubbleUntil: g.now + B.bubble.lifeSec * 1000 }); return g.s.board[4]!.p!.uid; };
    const first = bubble("tools.4"); clock.add(B.bubble.lifeSec); g.tick(); expect(g.collect(4)).toBe(true); // лопнул, монетку забрали
    const next = bubble("sea.8"); // на том же месте новый, и он дороже
    for (const how of ["ad", "gems"] as const) { expect(g.buyBubble(4, how, first), how).toBe(false); expect(g.bubblePrice(4), how).toBe(price); }
    expect(g.s.wallet.gems).toBe(100);
    expect(g.buyBubble(4, "gems", next)).toBe(true); expect(g.s.wallet.gems).toBe(100 - price);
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
    for (let i = 0; i < 9; i++) { clock.add(86400); g.s.wallet.energy = B.energy.cap; g.claimCalendar(); } // за день игрок тратит то, что получил сверх запаса
    expect(g.s.calendar.claimed).toBe(7);
  });
  it("подарок и коробка дня ждут, пока их энергия поместится: молча она не пропадает", () => {
    const { g, clock } = empty(), box = B.dailyBox.energy!, k = B.calendar.findIndex((r) => r.energy), gift = B.calendar[k]!.energy!, said: string[] = [];
    g.on((e) => { if (e.t === "toast") said.push(e.key); });
    g.tick(); g.s.calendar = { claimed: k, lastDay: "2000-01-01" };
    g.s.wallet.energy = B.energy.hardCap - box + 1; expect(g.claimBox()).toBe(false); expect(g.s.daily.boxClaimed).toBe(false);
    g.s.wallet.energy = B.energy.hardCap - gift + 1; expect(g.claimCalendar()).toBeNull(); expect(g.calendarReady()).toBe(true);
    expect(said).toEqual(["energy.noRoom", "energy.noRoom"]); expect(g.s.wallet.energy).toBe(B.energy.hardCap - gift + 1);
    g.s.wallet.energy = B.energy.hardCap - gift; expect(g.claimCalendar()).toEqual(B.calendar[k]); expect(g.s.wallet.energy).toBe(B.energy.hardCap);
    g.s.wallet.energy = B.energy.hardCap - box; expect(g.claimBox()).toBe(true); expect(g.s.wallet.energy).toBe(B.energy.hardCap);
    // Утром, с полным запасом, помещаются оба подарка подряд, каким бы ни был день недели.
    for (let i = 0; i < B.calendar.length; i++) { clock.add(86400); g.s.wallet.energy = B.energy.cap; g.s.calendar = { claimed: i, lastDay: "2000-01-01" }; expect([g.claimBox(), g.claimCalendar()]).toEqual([true, B.calendar[i]]); }
  });
  it("перелёт на запад не даёт второй подарок за ту же дату, а дата из далёкого будущего подарки не закрывает", () => {
    const { g, clock } = empty(), key = (days: number) => new Date(clock.t + days * 864e5).toISOString().slice(0, 10), again = (days: number) => { const raw = JSON.parse(JSON.stringify(g.s)); raw.daily.day = raw.calendar.lastDay = key(days); const h = new Game(sanitizeSave(raw, clock.t)!, clock.now); h.tick(); return [h.claimBox(), !!h.claimCalendar()]; };
    expect([g.claimBox(), !!g.claimCalendar()]).toEqual([true, true]);
    expect([again(0), again(1), again(2)]).toEqual([[false, false], [false, false], [true, true]]);
  });
  it("лавка: за проданное второй раз не платят; полки наполняются за ролик один раз в день, дальше — за монеты", () => {
    const { g, clock } = empty(), left = () => g.s.daily.offers.filter((o) => !o.sold).length;
    const buyAll = () => {
      g.s.wallet.coins = g.s.wallet.gems = 500; g.s.daily.offers.forEach((_, k) => expect(g.buyOffer(k)).toBe(true)); expect(left()).toBe(0);
      const had = { ...g.s.wallet }; expect(g.buyOffer(0)).toBe(false); expect(g.s.wallet).toEqual(had);
    };
    buyAll(); expect(g.refreshOffers("ad")).toBe(true); expect(left()).toBe(B.shop.offers);
    buyAll(); expect(g.refreshOffers("ad")).toBe(false); expect(left()).toBe(0); // второй ролик в тот же день полки не наполняет
    g.s.wallet.coins = B.shop.refreshCoins; expect(g.refreshOffers("coins")).toBe(true); expect(left()).toBe(B.shop.offers);
    expect(g.s.wallet.coins).toBe(0); expect(g.refreshOffers("coins")).toBe(false); // снова за монеты, а их больше нет
    clock.add(86400); g.tick(); expect(g.refreshOffers("ad")).toBe(true); // назавтра ролик опять доступен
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
  it("перезапуск ничего не забывает: купленные ячейки, взятые кристаллы за находки, просмотренные сцены, звук, язык и «меньше движения»", () => {
    const { g, clock } = game(3), id = "tools.2"; g.drop(30, 31); // слияние открыло tools.2
    const gems = g.s.wallet.gems + B.collection.gems[1]!, claim = (x: Game) => [x.claimCollection("sea.8"), x.claimCollection(id), x.s.wallet.gems];
    expect(claim(g)).toEqual([false, true, gems]); expect(claim(g)).toEqual([false, false, gems]); // кристаллы — только за найденное и один раз
    g.s.wallet.coins = B.storage.coinPrices[0]!; expect(g.buySlot()).toBe(true); g.sceneSeen("porch.steps"); Object.assign(g.s.settings, { sfx: false, lang: "en", reducedMotion: true });
    const again = reopen(g, clock); expect(claim(again)).toEqual([false, false, gems]);
    expect([again.s.storage.slots, again.s.story.seen, again.s.settings]).toEqual([B.storage.start + 1, ["porch.steps"], { music: true, sfx: false, lang: "en", reducedMotion: true }]);
    // Целое сохранение загрузка не меняет ни в одном поле, и после финала тоже. Только уровень генератора записан явно.
    const whole = (s: unknown) => JSON.parse(JSON.stringify(s), (_, v) => (v?.charges === undefined ? v : { lvl: 1, ...v }));
    for (const s of [g.s, botRun(1).g.s]) expect(sanitizeSave(JSON.parse(JSON.stringify(s)), s.lastSeenAt)).toEqual(whole(s));
  });
  it("счётчик номеров испорчен: новый заказ и новый предмет занятый номер не берут — сдаёшь один заказ, остальные на месте", () => {
    const { g, clock } = game(3); g.s.manor.done = ["porch.steps", "porch.door"]; g.s.orderSeq = g.s.uidSeq = 0;
    const again = reopen(g, clock), [first, ...rest] = again.s.orders; expect(rest).toHaveLength(B.orders.slots - 1); // третий заказ пришёл уже после загрузки
    expect(again.tapGenerator(again.s.board.findIndex((c) => c.p?.id === "gen:toolbox"))).toBe(true);
    const uids = again.s.board.flatMap((c) => c.p?.uid ?? []); expect(new Set(uids).size).toBe(uids.length);
    for (const id of first!.items) put(again, again.freeCell(31), id);
    expect(again.deliver(first!.id)).toBe(true); for (const o of rest) expect(again.s.orders, `место ${o.slot}`).toContain(o);
  });
  it("мусор не роняет игру", () => {
    const { g, clock } = game(3);
    for (const bad of [null, 1, "x", [], {}, { v: 1 }, { v: 99, board: [] }, { v: 1, board: [1, 2] }]) expect(sanitizeSave(bad, clock.t)).toBeNull();
    const broken = JSON.parse(JSON.stringify(g.s));
    broken.board[0] = { s: 9, p: { id: "tools.99" } }; broken.board[1] = null; broken.wallet = { coins: "много", gems: -5 };
    broken.orders = [{ id: 1 }, null]; broken.daily = "?"; broken.manor = { done: ["lighthouse.lamp"] };
    const s = sanitizeSave(broken, clock.t)!;
    expect(s.wallet).toEqual({ energy: 100, coins: 0, gems: 0, stars: 0, lights: 0 });
    expect(s.manor.done).toEqual([]);
    expect(() => new Game(s, clock.now).tick()).not.toThrow();
  });
  it("паутина, под которой пропал предмет, после загрузки — свободная клетка: слить там нечего, сама она не открылась бы", () => {
    const { g, clock } = game(3), web = g.s.board.findIndex((c) => c.s === CellState.Web);
    for (const lost of [null, "?", { uid: 5, id: "tools.99" }]) {
      const raw = JSON.parse(JSON.stringify(g.s)); raw.board[web].p = lost;
      const again = new Game(sanitizeSave(raw, clock.t)!, clock.now);
      expect(again.drop(30, web), JSON.stringify(lost)).toBe("move"); expect(again.s.board[web]!.p!.id).toBe("tools.1");
    }
    // То же под замком: ремонт его снимает, и паутины без предмета под ним нет.
    const shut = g.s.board.findIndex((c) => c.s === CellState.Locked && c.zs === CellState.Web), raw = JSON.parse(JSON.stringify(g.s)); expect(shut).toBeGreaterThan(-1); raw.board[shut].p = null;
    const again = new Game(sanitizeSave(raw, clock.t)!, clock.now);
    while (again.s.board[shut]!.s === CellState.Locked) { const t = again.nextTask()!; again.s.wallet.stars = t.stars; again.s.wallet.coins = t.coins; again.repair(t.id); }
    expect(again.s.board[shut]!.s).not.toBe(CellState.Web);
  });
  it("испорчено любое одно поле: сохранение чинится, игра идёт дальше, генераторы оживают", () => {
    // Настоящие сохранения посреди игры и после финала. Каждое поле по очереди заменяется мусором; в списках хватает одной записи каждого вида.
    const mid = new Clock(), early = game(2, mid); playToEnd(early.g, mid, { maxDays: 2, sessionsPerDay: 4, reserveDays: 0 });
    early.g.s.pending.push({ uid: 9001, id: "chest:wood" }); early.g.s.storage.items.push({ uid: 9002, id: "sea.1" });
    early.g.applyPurchase({ productId: "starter", token: "S" });
    const late = botRun(1), saves: [string, unknown][] = [["глава 1–2", early.g.s], ["после финала", late.g.s]];
    const kind = (x: unknown) => { const c = x as { s?: number; id?: unknown; p?: { id: string } | null } | null; return typeof x + (c?.s ?? "") + String(c?.p?.id ?? c?.id ?? "").split(/[.:]/)[0]; };
    const paths = (x: unknown, at: string[] = []): string[][] => {
      if (typeof x !== "object" || x === null) return [at];
      const seen = new Set<string>(), keys = Object.entries(x).filter(([, v]) => !Array.isArray(x) || (!seen.has(kind(v)) && !!seen.add(kind(v)))).map(([k]) => k);
      return [...(at.length ? [at] : []), ...keys.flatMap((k) => paths((x as Record<string, unknown>)[k], [...at, k]))];
    };
    const bad: string[] = [], zones = B.board.map.join(""); let runs = 0;
    for (const [name, src] of saves) {
      const text = JSON.stringify(src), t = (src as { savedAt: number }).savedAt;
      for (const path of paths(JSON.parse(text))) for (const junk of [null, "x", "9999-12-31", -1, 0.5, 1, 99, 1e5 + 0.5, 1e18, {}, [], [null], ["chest:wood"]]) {
        const raw = JSON.parse(text), last = path.at(-1)!; let to = raw; for (const k of path.slice(0, -1)) to = to[k]; to[last] = junk;
        const clock = new Clock(t), s = sanitizeSave(raw, clock.t), at = `${name}: ${path.join(".")} = ${JSON.stringify(junk)}`; runs++;
        if (!s) { if (path[0] !== "v" && path.join() !== "board") bad.push(`${at} — сохранение выброшено`); continue; }
        try {
          if (s.manor.done.length > 1 && !s.ftue.done) bad.push(`${at} — обучение началось заново`);
          if (s.board.some((c, i) => c.s === CellState.Locked && String(c.z) !== zones[i])) bad.push(`${at} — клетка приписана к чужому месту`);
          if (last === "z" && s.board[Number(path[1])]!.s !== CellState.Locked) bad.push(`${at} — закрытая клетка открылась до ремонта`);
          if (s.orders.some((o) => o.items.some((id) => !B.chains[parseItem(id).chain]))) bad.push(`${at} — заказ просит сундук`);
          // Каждая покупка отключает рекламу. Пока цел журнал, купленное не пропадает и второй раз не выдаётся.
          if (s.purchases.log.length && (!s.purchases.noAds || !s.purchases.starter || !s.purchases.processed.includes("S"))) bad.push(`${at} — купленное пропало`);
          const g = new Game(s, clock.now), gens = () => g.s.board.flatMap((c, i) => (c.s === CellState.Open && c.p?.id.startsWith("gen:") ? [i] : []));
          g.tick(); if (![g.energyGemPrice(), g.slotPrice()?.n ?? 1, g.guestPrice(), ...g.s.daily.offers.map((o) => o.price)].every((x) => x > 0)) bad.push(`${at} — пропала цена`);
          for (let day = 0; day < 2; day++) {
            g.tick(); for (const i of gens()) g.tapGenerator(i); for (let n = 0; n < 4; n++) { const h = g.hint(); if (h) g.drop(...h); }
            for (const o of [...g.s.orders]) g.deliver(o.id); g.sell(g.s.board.findIndex((c) => c.s === CellState.Open && !!c.p && !c.p.id.includes(":")), true); g.undo();
            g.placePending(); g.takeOut(0); g.claimBox(); g.claimCalendar(); g.buyOffer(0); g.refreshOffers("coins"); g.claimAlbum(); g.claimRace(); g.welcomeGuests(); const n = g.nextTask(); if (n) g.repair(n.id);
            clock.add(20 * 86400);
          }
          g.tick();
          if (!gens().length || gens().some((i) => !(g.s.board[i]!.p!.charges! > 0))) bad.push(`${at} — генератор не ожил`);
          g.s.wallet.energy = 0; clock.add(86400); g.tick(); if (g.s.wallet.energy < B.energy.cap) bad.push(`${at} — энергия не копится`);
          if (!g.claimBox()) bad.push(`${at} — подарок дня закрыт`); if (g.s.calendar.claimed < B.calendar.length && !g.claimCalendar()) bad.push(`${at} — календарь закрыт`);
          if (g.s.daily.nextBonusAt > clock.t + B.orders.bonus.minGapSec * 1000) bad.push(`${at} — срочных заказов больше не будет`);
          if (!g.s.ftue.done) bad.push(`${at} — обучение не кончилось`);
          const key = (c: Cell) => B.board.zoneUnlocks[c.z!], uids = [...g.s.board.map((c) => c.p), ...g.s.storage.items, ...g.s.pending].flatMap((p) => (p ? [p.uid] : []));
          if (g.s.board.some((c) => c.s === CellState.Locked && (!key(c) || g.s.manor.done.includes(key(c)!)))) bad.push(`${at} — клетка закрыта навсегда`);
          if (new Set(uids).size !== uids.length || uids.some((u) => !Number.isInteger(u) || u < 1)) bad.push(`${at} — номера предметов повторяются`);
          const lost = Object.entries(B.generators).filter(([id, x]) => (x.unlock.level ?? 0) <= g.s.player.level && (x.unlock.chapter ?? 0) <= g.chapter() && !g.hasGenerator(id));
          if (lost.length) bad.push(`${at} — пропал ящик ${lost[0]![0]}`);
          // Заказы из сохранения и те, что придут после: номер каждому выдаёт счётчик, он тоже мог быть испорчен.
          for (const fresh of [false, true]) { if (fresh) { g.s.orders.length = 0; g.tick(); } const os = g.s.orders; if (!os.length || os.length > B.orders.slots + 1 || new Set(os.map((o) => o.slot)).size !== os.length || new Set(os.map((o) => o.id)).size !== os.length || os.some((o) => !o.who || !Number.isInteger(o.id))) bad.push(`${at} — ${fresh ? "новый " : ""}заказ без лица, лишний или с чужим номером`); }
          const nan = JSON.stringify(g.s, (_, v) => (typeof v === "number" && !Number.isFinite(v) ? "НЕ ЧИСЛО" : v)); if (nan.includes("НЕ ЧИСЛО")) bad.push(`${at} — в сохранении не число`);
        } catch (e) { bad.push(`${at} — ${String(e).slice(0, 90)}`); }
      }
    }
    expect(runs).toBeGreaterThan(1500);
    expect(bad.length, bad.slice(0, 12).join("\n")).toBe(0);
  }, 60000);
  it("ящик с инструментами под паутиной, в коробке или под замком в испорченном сохранении стоит открыто и работает", () => {
    for (const s of [CellState.Web, CellState.Crate, CellState.Locked]) {
      const { g, clock } = game(5), at = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), raw = JSON.parse(JSON.stringify(g.s)); expect(at).toBeGreaterThan(-1); raw.board[at].s = s;
      const again = new Game(sanitizeSave(raw, clock.t)!, clock.now), taps = again.s.stats.taps; again.tapGenerator(at);
      expect([again.s.board[at]!.s, again.s.board[at]!.p!.id, again.s.stats.taps - taps]).toEqual([CellState.Open, "gen:toolbox", 1]);
    }
  });
  it("два ремонта сделаны, а уроков про ящик и паутину не было: после перезагрузки обучение продолжается и кончается ими", () => {
    const { g, clock } = game(5); for (let k = 0; k < 2; k++) { const t = g.nextTask()!; g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; g.repair(t.id); }
    Object.assign(g.s.stats, { merges: 5, orders: 2, taps: 0 }); g.s.ftue = ftue(3);
    const again = new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now); expect(again.s.ftue).toMatchObject({ step: 3, done: false });
    const box = again.s.board.findIndex((c) => c.p?.id === "gen:toolbox");
    again.tapGenerator(box); expect(again.s.ftue).toMatchObject({ step: 4, done: false }); // первый ремонт засчитан, урок про ящик начался с этого нажатия
    again.tapGenerator(box); again.tapGenerator(box); expect(again.s.ftue).toMatchObject({ step: 5, done: false });
    const web = again.hint(true, CellState.Web)!; expect(web).toBeTruthy(); again.drop(...web);
    expect(again.s.ftue).toMatchObject({ step: 7, done: true });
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
  it("испорчен шаг обучения: оно всё равно кончается вторым ремонтом", () => {
    for (const step of [99, 1e18, 7, -1]) {
      const { g, clock } = game(3), raw = JSON.parse(JSON.stringify(g.s)); raw.ftue.step = step;
      const again = new Game(sanitizeSave(raw, clock.t)!, clock.now); playToEnd(again, clock, { maxDays: 0.2, sessionsPerDay: 4, reserveDays: 0 });
      expect([step, again.s.manor.done.length > 1, again.s.ftue.done]).toEqual([step, true, true]);
    }
  });
  it("конфликт копий: больший прогресс, при равном — позднее", () => {
    const a = game(1).g.s, b = game(2).g.s;
    a.savedAt = 5; b.savedAt = 6; expect(pickSave(a, b)).toBe(b);
    b.savedAt = 5; b.player.level = 4; expect(pickSave(a, b)).toBe(b);
    expect(pickSave(null, a)).toBe(a);
    // Новая игра после сбоя облака: сыграно в ней больше и позже, но старый прогресс и «без рекламы» важнее.
    a.manor.done = ["porch.steps", "porch.door"]; b.savedAt = 99; b.purchases.noAds = true; b.turns = 500; b.stats.firstSeenAt += 7;
    expect(pickSave(a, b)).toBe(a); expect(pickSave(b, a)).toBe(a); expect(a.purchases.noAds).toBe(true);
    // Ни там, ни там ничего не починили: остаётся та, где сыграли больше.
    a.manor.done = []; a.player.level = 4; expect(pickSave(a, b)).toBe(b); expect(pickSave(b, a)).toBe(b);
  });
  it("конфликт копий: при равном прогрессе — где сыграно больше, даже если в старой копии успели нажать позже", () => {
    const { g, clock } = game(3), phone = structuredClone(g.s), laptop = structuredClone(g.s);
    phone.turns += 68; phone.savedAt = clock.t + 1000;
    laptop.turns += 1; laptop.savedAt = clock.t + 3600e3; // облако ответило поздно, игрок уже нажал на ящик
    expect(pickSave(laptop, phone)).toBe(phone); expect(pickSave(phone, laptop)).toBe(phone);
  });
  it("конфликт копий: один ремонт в проснувшейся игре не стирает вечер на телефоне", () => {
    const { g, clock } = game(3); g.s.manor.done = ["porch.steps"]; g.s.player.level = 3;
    const copy = (turns: number, at: number) => { const c = structuredClone(g.s); c.turns += turns; c.savedAt = clock.t + at; return c; };
    const phone = copy(150, 1000), pc = copy(1, 3600e3); pc.manor.done.push("porch.door"); pc.player.level = 4;
    pc.purchases.log.push({ productId: "gems1", token: "t1" });
    // Первым же касанием после паузы сделали ремонт. Когда бы ни сравнили — сразу или после перезапуска, — вечер цел.
    expect(pickSave(pc, phone)).toBe(phone); expect(pickSave(phone, pc)).toBe(phone); expect(phone.purchases.log.map((p) => p.token)).toEqual(["t1"]);
    // Здесь сыграли больше, чем там, — остаётся эта игра. В облаке наша же прежняя запись: ремонт на месте.
    const evening = { ...pc, turns: pc.turns + 200 }; expect(pickSave(evening, phone)).toBe(evening); expect(pickSave(pc, copy(0, 0))).toBe(pc);
    // Чужая игра, где нажимали много, а прошли меньше.
    const other = copy(5000, 9e6); other.manor.done = []; other.stats.firstSeenAt += 5; expect(pickSave(pc, other)).toBe(pc); expect(pickSave(other, pc)).toBe(pc);
  });
  it("конфликт копий: любой ход игрока делает его копию новее, что бы это ни было", () => {
    // Счётчики слияний, нажатий и заказов здесь стоят на месте, а потерять это нельзя: подарок, коробку, ролик, покупку в лавке.
    const { g: start, clock } = game(6); start.s.ftue = ftue(7); start.s.manor.done = TASKS.slice(0, 8).map((t) => t.id); start.s.player.level = 6;
    start.s.wallet = { energy: 50, coins: 5000, gems: 500, stars: 9, lights: 0 }; start.tick();
    const twin = (s = start.s) => new Game(structuredClone(s), clock.now), empty = (g: Game) => g.s.board.findIndex((c) => !c.s && !c.p);
    const acts: Record<string, (g: Game) => boolean> = {
      "коробка дня": (g) => g.claimBox(), "подарок недели": (g) => !!g.claimCalendar(), "ролик за энергию": (g) => g.rewardedEnergy(true),
      "энергия за кристаллы": (g) => g.buyEnergy(), "покупка в лавке": (g) => g.buyOffer(g.s.daily.offers.findIndex((o) => !o.sold)),
      "ремонт": (g) => g.repair(g.nextTask()!.id), "перенос предмета": (g) => { const from = g.s.board.findIndex((c) => !c.s && c.p); g.drop(from, empty(g)); return true; },
      "настройка": (g) => { g.touched(); return true; },
    };
    for (const [what, act] of Object.entries(acts)) {
      const phone = twin(), pc = twin(), was = phone.s.turns;
      expect([what, act(phone)]).toEqual([what, true]); expect([what, phone.s.turns > was]).toEqual([what, true]);
      expect([what, ahead(phone.s, pc.s) > 0, pickSave(pc.s, phone.s) === phone.s, pickSave(phone.s, pc.s) === phone.s]).toEqual([what, true, true, true]);
      // На компьютере никто ничего не делал: открыли, прошёл час, наступил новый день — копия остаётся старой.
      const idle = new Game(structuredClone(start.s), () => clock.t + 30 * 3600e3); for (let i = 0; i < 5; i++) idle.tick();
      expect([what, idle.s.turns, pickSave(idle.s, phone.s) === phone.s]).toEqual([what, was, true]);
      // На компьютере стучали по ящику без энергии: отказ — не ход, ремонт и подарки с телефона он не перевесит.
      const deaf = twin(); deaf.s.wallet.energy = 0; deaf.s.energyAt = clock.t; const box = deaf.s.board.findIndex((c) => c.p?.id === "gen:toolbox"); delete deaf.s.board[box]!.p!.readyAt; deaf.s.board[box]!.p!.charges = 9;
      for (let i = 0; i < 9; i++) expect(deaf.tapGenerator(box)).toBe(false);
      expect([what, deaf.s.stats.energyEmpty > 0, deaf.s.turns, pickSave(deaf.s, phone.s) === phone.s]).toEqual([what, true, was, true]);
    }
  });
  it("досмотренный ролик оплачен целиком: удвоенная коробка у потолка энергии и пузырь, который уже лопнул", () => {
    const { g } = game(6); g.s.ftue = ftue(7); g.tick(); expect(g.claimBox()).toBe(true);
    g.s.wallet.energy = B.energy.hardCap - 5; expect(g.doubleBox()).toBe(true); expect(g.s.wallet.energy).toBe(B.energy.hardCap - 5 + B.dailyBox.energy!);
    const was = g.s.turns, have = () => g.s.board.filter((c) => c.p?.id === "tools.5" && !c.p.bubbleUntil).length + g.s.pending.filter((p) => p.id === "tools.5").length;
    expect(have()).toBe(0); g.owed("tools.5"); expect([have(), g.s.pending.length, g.s.turns > was]).toEqual([1, 0, true]);
    // Поле занято: предмет ждёт в очереди подарков.
    g.s.board.forEach((c) => { if (!c.s && !c.p) c.p = { uid: ++g.s.uidSeq, id: "sea.1" }; }); g.owed("tools.5"); expect([have(), g.s.pending.length]).toEqual([2, 1]);
  });
  it("ходы считаются и у сохранений до 0.2.0, а испорченный счётчик их не отнимает", () => {
    const now = 1_797_800_000_000; expect(game(1).g.s.turns).toBe(0); // начало игры — ещё не ход
    for (const [name, raw] of [["посреди обучения", oldSaves.mid], ["после обучения", oldSaves.after]] as const) {
      const s = sanitizeSave(raw, now)!, seen = raw.stats.merges + raw.stats.taps + raw.stats.orders + raw.manor.done.length;
      expect([name, s.turns, s.stats.firstSeenAt]).toEqual([name, seen, raw.stats.firstSeenAt]);
      for (const turns of [-5, 0, "7", null, NaN, 1.5]) expect([name, turns, sanitizeSave({ ...raw, turns }, now)!.turns]).toEqual([name, turns, seen]);
      const kept = sanitizeSave({ ...raw, turns: seen + 40 }, now)!; expect(kept.turns).toBe(seen + 40);
      // Копия, сыгранная новой версией дальше, выигрывает у той, что осталась старой.
      expect(pickSave(s, kept)).toBe(kept); expect(pickSave(kept, s)).toBe(kept);
    }
  });
  it("то, что случилось само, копию новее не делает: игра, которую никто не трогал, не стирает ход с другого устройства", () => {
    const { g, clock } = game(5), HOUR = 3600;
    g.s.ftue = ftue(7); g.s.manor.done = TASKS.filter((t) => t.chapter === 1).map((t) => t.id); g.tick();
    const twin = () => { const c = new Clock(clock.t); return { c, g: new Game(structuredClone(g.s), c.now) }; }, phone = twin(), laptop = twin();
    // На телефоне взяли подарок дня: ремонты, уровень и счётчики ходов у копий равны, решает время хода.
    phone.c.add(HOUR); expect(phone.g.claimBox()).toBe(true);
    const mine: boolean[] = [], seen = new Set<string>();
    laptop.g.on((e) => { if (e.t === "saved") mine.push(e.mine); else seen.add(e.t === "race" ? `race:${e.phase}` : e.t); });
    const idle = (days: number) => { for (let k = 0; k < days * 24 * 6; k++) { laptop.c.add(HOUR / 6); laptop.g.tick(); } };
    idle(3); expect([...seen]).toEqual(expect.arrayContaining(["daily", "orders", "race:end"])); // дни сменялись, срочные заказы приходили, гонка кончилась
    expect(mine.length).toBeGreaterThan(10); expect(mine).not.toContain(true);
    expect(pickSave(laptop.g.s, phone.g.s)).toBe(phone.g.s); expect(pickSave(phone.g.s, laptop.g.s)).toBe(phone.g.s);
    // Ход на компьютере после этого снова делает его копию свежей.
    laptop.g.claimRace(); expect(mine.at(-1)).toBe(true); expect(pickSave(phone.g.s, laptop.g.s)).toBe(laptop.g.s);
    // Награда забрана, следующая гонка начинается сама — и это тоже не ход.
    const at = laptop.g.s.savedAt; mine.length = 0; idle(2); expect([...seen]).toContain("race:start"); expect(mine).not.toContain(true); expect(laptop.g.s.savedAt).toBe(at);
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

  it("слоты заказов по этапам: обучающие по одному, после первого ремонта два, после второго три, срочный — после обучения", () => {
    const { g, clock } = game(5);
    // До сдачи первого заказа на панели один обучающий, обычных слотов нет. Второй ждёт своего шага: иначе его сдали бы первым же молотком.
    expect(g.orderSlots()).toBe(0);
    expect(g.s.orders.map((o) => o.items)).toEqual([B.ftue.orders[0]!.items]);
    // Сдали первый: на его место сразу встал второй обучающий, панель не пустеет, а звёзд на первый ремонт уже хватает.
    give(g, 0);
    clock.add(30); g.tick();
    expect(g.s.orders.map((o) => [o.slot, o.items])).toEqual([[1, B.ftue.orders[1]!.items]]);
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
    // Обучение закончится уроками про ящик и паутину; после этого приходит срочный заказ.
    expect(g.s.ftue.done).toBe(false);
    for (let k = 0; k < B.ftue.genTaps; k++) expect(g.tapGenerator(g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"))).toBe(true);
    const web = g.hint(true, CellState.Web); expect(web).toBeTruthy(); g.drop(...web!);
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
  it("первый ремонт — после первого обучающего заказа, второй — после второго", () => {
    {
      const { g } = game(3);
      give(g, 0);
      fix(g, "porch.steps");
      expect(regular(g).some((o) => o.stars > 0), "после первого ремонта есть заказ со звёздами").toBe(true);
      give(g, 1);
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
    b.g.s.manor.done = TASKS.slice(0, 7).map((t) => t.id); b.g.s.ftue = ftue(7);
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
      expect(g.s.wallet, name).toEqual({ ...raw.wallet, lights: 0 }); // огоньков в версии 0.1.0 ещё не было: начинаются с нуля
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
    // Возвращаются заказы, до которых обучение уже дошло: в самом начале это один первый.
    expect(g2.s.orders.map((o) => o.items)).toEqual([B.ftue.orders[0]!.items]);
    clock.add(60); g2.tick();
    expect(g2.s.orders).toHaveLength(1);
    // Он сдан и звезда на руках: заказ не возвращается, иначе звёзды копились бы без ремонта. На панели — следующий обучающий.
    give(g2, 0);
    clock.add(60); g2.tick();
    expect(g2.s.orders.map((o) => o.items)).toEqual([B.ftue.orders[1]!.items]);
    fix(g2, "porch.steps");
    // Заказы пропали уже после первого ремонта, звёзд нет: возвращаются обычные заказы со звёздами, игрок не застревает.
    const lost = JSON.parse(JSON.stringify(g2.s)); lost.orders = []; lost.wallet.stars = 0;
    const g3 = new Game(sanitizeSave(lost, clock.t)!, clock.now);
    expect(g3.s.orders.some((o) => o.stars > 0)).toBe(true);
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
    clock.add(3 * 86400); for (let d = 0; d < 4; d++) { clock.add(86400); g.s.wallet.energy = 0; g.claimCalendar(); }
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
    for (let d = 0; d < 4; d++) { a.clock.add(86400); was.g.s.wallet.energy = 0; was.g.claimCalendar(); }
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

describe("после финала", () => {
  const DAY = 86400;
  /**
   * Игра сразу после последнего ремонта: все задачи сделаны через repair(), обучение пройдено.
   * Поле расчищено, на нём только генераторы: предметы для заказов проверки кладут руками.
   */
  const finished = (seed = 7) => {
    const r = game(seed), g = r.g;
    g.s.ftue = ftue(7);
    for (const t of TASKS) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); }
    const gens = [...g.s.board.map((c) => c.p), ...g.s.pending].filter((p) => p?.id.startsWith("gen:"));
    g.s.board = Array.from({ length: CELLS }, (_, i) => ({ s: CellState.Open, p: gens[i] ?? null }));
    g.s.pending = [];
    return r;
  };
  /** Сдать заказ: нужные предметы кладём на свободные клетки. */
  const give = (g: Game, o: Order) => {
    for (const id of o.items) put(g, g.freeCell(31), id);
    expect(g.deliver(o.id)).toBe(true);
  };
  const events = (g: Game) => { const list: GameEvent[] = []; g.on((e) => list.push(e)); return list; };
  const chests = (g: Game, kind: string) => [...g.s.board.map((c) => c.p), ...g.s.pending].filter((p) => p?.id === `chest:${kind}`).length;
  /** Что добавила награда: кошелёк и сундуки до и после. */
  const gained = (g: Game, act: () => void) => {
    const w = { ...g.s.wallet }, wood = chests(g, "wood"), gold = chests(g, "gold");
    act();
    const out: Record<string, number | string> = {};
    for (const k of ["energy", "coins", "gems", "stars"] as const) if (g.s.wallet[k] !== w[k]) out[k] = g.s.wallet[k] - w[k];
    if (chests(g, "wood") > wood) out.chest = "wood";
    if (chests(g, "gold") > gold) out.chest = "gold";
    return out;
  };

  it("режим гостей открывается последним ремонтом: заказы сразу дают огоньки, а не звёзды", () => {
    const { g } = game(9);
    g.s.ftue = ftue(7);
    const seen = events(g);
    for (const t of TASKS.slice(0, -1)) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); }
    expect(g.guestsOpen()).toBe(false);
    expect(g.canWelcomeGuests()).toBe(false);
    expect(g.s.orders.every((o) => !o.lights), "до финала огоньков в заказах нет").toBe(true);
    expect(g.s.orders[0]!.stars, "сюжетный заказ даёт звёзды").toBeGreaterThan(0);
    expect(seen.some((e) => e.t === "unlock" && e.what === "guests")).toBe(false);
    const items = g.s.orders.map((o) => o.items), last = TASKS.at(-1)!;
    g.s.wallet.stars = last.stars; g.s.wallet.coins = last.coins;
    expect(g.repair(last.id)).toBe(true);
    expect(g.nextTask()).toBeNull();
    expect(g.guestsOpen()).toBe(true);
    expect(g.chapter()).toBe(B.chapters.at(-1)!.id);
    expect(seen.filter((e) => e.t === "unlock" && e.what === "guests")).toHaveLength(1);
    // Заказы, что были на панели, просят то же самое, но платят огоньками: игрок ничего не теряет.
    expect(g.s.orders.map((o) => o.items)).toEqual(items);
    for (const o of g.s.orders) { expect(o.lights).toBe(B.guests.lights[o.diff]); expect(o.stars).toBe(0); }
  });
  it("звёзды, оставшиеся после последнего ремонта, становятся огоньками: тратить их больше не на что", () => {
    const { g } = game(9), last = TASKS.at(-1)!;
    g.s.ftue = ftue(7);
    for (const t of TASKS.slice(0, -1)) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); }
    g.s.wallet.stars = last.stars + 3; g.s.wallet.coins = last.coins;
    const seen = events(g); expect(g.repair(last.id)).toBe(true);
    expect(g.s.wallet.stars).toBe(0); expect(g.s.wallet.lights).toBe(3 + (B.chapters.at(-1)!.reward.stars ?? 0));
    expect(seen.reduce((n, e) => n + (e.t === "wallet" && e.cur === "stars" ? e.delta : 0), 0), "события сходятся с кошельком").toBe(-last.stars - 3);
    expect(seen.reduce((n, e) => n + (e.t === "lights" ? e.delta : 0), 0)).toBe(g.s.wallet.lights);
  });
  it("календарь после финала начинается заново на следующий день, а до финала неделя одна", () => {
    const { g, clock } = finished(4), week = () => B.calendar.map(() => { clock.add(DAY); g.s.wallet.energy = 0; return g.claimCalendar(); });
    expect(week()).toEqual(B.calendar);
    // В тот же день видно, что все семь получены, и второго подарка нет.
    expect([g.calendarTaken(), g.calendarReady(), g.claimCalendar()]).toEqual([B.calendar.length, false, null]);
    clock.add(DAY); g.tick(); expect([g.calendarTaken(), g.calendarReady()]).toEqual([0, true]);
    expect(week()).toEqual(B.calendar);
    const early = empty(); early.g.s.calendar = { claimed: B.calendar.length, lastDay: "2000-01-01" };
    expect([early.g.calendarTaken(), early.g.calendarReady(), early.g.claimCalendar()]).toEqual([B.calendar.length, false, null]);
  });
  it("заказы гостей: огоньки по сложности, без звёзд, на уровень выше обычного и только из открытых цепочек", () => {
    const up = B.guests.levelUp, top: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
    let urgent = 0;
    for (let seed = 1; seed < 40; seed++) {
      const { g, clock } = finished(seed);
      // У части игроков нет двух последних генераторов: их цепочки просить нельзя.
      const few = seed % 3 === 0;
      if (few) for (const c of g.s.board) if (c.p && ["gen:pantry", "gen:wardrobe"].includes(c.p.id)) c.p = null;
      const open = g.openChains();
      expect(open.length).toBe(few ? 4 : Object.keys(B.generators).length);
      for (let k = 0; k < 4; k++) {
        g.s.orders = []; clock.add(3 * 3600); g.tick();
        expect(g.s.orders.filter((o) => o.slot < B.orders.slots)).toHaveLength(B.orders.slots);
        urgent += g.s.orders.filter((o) => o.slot === B.orders.slots).length;
        for (const o of g.s.orders) {
          expect(o.lights, `seed ${seed}: огоньки`).toBe(B.guests.lights[o.diff]);
          expect(o.stars, `seed ${seed}: звёзд нет`).toBe(0);
          expect(o.coins).toBeGreaterThan(0);
          for (const id of o.items) {
            const { chain, level } = parseItem(id), len = B.chains[chain]!.levels, cfg = B.orders[o.diff];
            expect(open, `seed ${seed}: ${id} не собрать`).toContain(chain);
            expect(level, `seed ${seed}: ${id} ниже обычного + ${up}`).toBeGreaterThanOrEqual(Math.min(cfg.levels[0]! + up, len));
            expect(level, `seed ${seed}: ${id} выше потолка`).toBeLessThanOrEqual(Math.min(cfg.levels[1]! + up, len));
            top[o.diff] = Math.max(top[o.diff]!, level);
          }
        }
        const ids = g.s.orders.flatMap((o) => o.items);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
    expect(urgent, "срочные заказы после финала тоже приходят и тоже с огоньками").toBeGreaterThan(0);
    // Уровень действительно выше: у обычных простых и средних заказов потолок на единицу меньше.
    expect(top.easy).toBe(B.orders.easy.levels[1]! + up);
    expect(top.medium).toBe(B.orders.medium.levels[1]! + up);
  });
  it("огоньки: заказ гостей начисляет, уровень гостеприимства списывает; цена растёт до потолка, награды идут по кругу", () => {
    const { g } = finished(3);
    const P = B.guests.price, R = B.guests.rewards, seen = events(g);
    expect(g.s.wallet.lights).toBe(0);
    expect(g.s.guests.level).toBe(0);
    // Заказ: огоньки по сложности, звёзды не меняются.
    const o = g.s.orders[0]!, stars = g.s.wallet.stars;
    give(g, o);
    expect(g.s.wallet.lights).toBe(o.lights);
    expect(g.s.wallet.stars).toBe(stars);
    expect(seen.filter((e) => e.t === "lights")).toEqual([{ t: "lights", delta: o.lights, reason: "order" }]);
    expect(seen.some((e) => e.t === "wallet" && (e.cur as string) === "lights"), "огоньки не идут событием wallet").toBe(false);
    // Не хватает огоньков — ничего не происходит.
    g.s.wallet.lights = g.guestPrice() - 1;
    expect(g.canWelcomeGuests()).toBe(false);
    expect(g.welcomeGuests()).toBeNull();
    expect(g.s.guests.level).toBe(0);
    expect(g.s.wallet.lights).toBe(P.base - 1);
    // Уровни: цена base + step за каждый взятый, не выше cap; награды по кругу и действительно выдаются.
    seen.length = 0;
    for (let level = 0; level < R.length * 2 + 20; level++) {
      const price = Math.min(P.cap, P.base + P.step * level), reward = R[level % R.length]!;
      expect(g.guestPrice(), `цена уровня ${level + 1}`).toBe(price);
      expect(g.guestReward()).toEqual(reward);
      g.s.wallet.lights = price + 2; g.s.wallet.energy = 0;
      g.s.board.forEach((c) => { if (c.p?.id.startsWith("chest:")) c.p = null; });
      expect(gained(g, () => expect(g.welcomeGuests()).toEqual(reward)), `награда уровня ${level + 1}`).toEqual(reward);
      expect(g.s.wallet.lights).toBe(2);
      expect(g.s.guests.level).toBe(level + 1);
    }
    expect(P.base + P.step * (g.s.guests.level - 1), "потолок цены в этой проверке достигнут").toBeGreaterThan(P.cap);
    expect(g.guestPrice()).toBe(P.cap);
    const ups = seen.filter((e) => e.t === "guests");
    expect(ups).toHaveLength(g.s.guests.level);
    expect(ups.at(-1)).toMatchObject({ level: g.s.guests.level });
    expect(seen.filter((e) => e.t === "lights").every((e) => e.t === "lights" && e.delta < 0 && e.reason === "guests")).toBe(true);
    // До финала огоньки не тратятся, даже если они есть.
    const early = game(3).g;
    early.s.wallet.lights = 999;
    expect(early.canWelcomeGuests()).toBe(false);
    expect(early.welcomeGuests()).toBeNull();
    expect(early.s.wallet.lights).toBe(999);
  });
  it("энергия награды не пропадает у потолка: пока она не помещается целиком, ни огоньки, ни награда не тратятся", () => {
    const { g } = finished(5), seen = events(g), cap = B.energy.hardCap, R = B.guests.rewards;
    const asked = () => seen.filter((e) => e.t === "toast" && e.key === "energy.noRoom").length;
    g.s.wallet.lights = 500; g.s.guests.level = 0; g.s.wallet.energy = cap - R[0]!.energy! + 1;
    expect(gained(g, () => expect(g.welcomeGuests()).toBeNull())).toEqual({});
    expect([g.s.wallet.lights, g.s.guests.level, asked()]).toEqual([500, 0, 1]);
    // Потратил единицу — та же награда выдана целиком, запас ровно под потолок.
    g.s.wallet.energy--;
    expect(gained(g, () => expect(g.welcomeGuests()).toEqual(R[0]))).toEqual(R[0]);
    expect(g.s.wallet.energy).toBe(cap);
    // Награда без энергии берётся и при полном запасе.
    expect(gained(g, () => expect(g.welcomeGuests()).toEqual(R[1]))).toEqual(R[1]);
    expect(asked()).toBe(1);
    // То же с коллекцией: награда остаётся за игроком, пока энергии некуда деться.
    g.s.collection.found = Object.keys(B.chains).flatMap((c) => Array.from({ length: g.chainProgress(c).total }, (_, i) => `${c}.${i + 1}`));
    expect([g.claimChain("tools"), g.claimAlbum(), asked()]).toEqual([false, false, 3]);
    expect([g.s.collection.chains, g.s.collection.album]).toEqual([[], false]);
    g.s.wallet.energy = 0;
    expect(gained(g, () => expect(g.claimChain("tools")).toBe(true))).toEqual(B.collection.chain);
    expect(gained(g, () => expect(g.claimAlbum()).toBe(true))).toEqual(B.collection.album);
  });
  it("гонка: начинается не раньше конца главы 1 и конца обучения, соседи — персонажи из balance.json", () => {
    const ch1 = TASKS.filter((t) => t.chapter <= B.race.afterChapter);
    const fix = (g: Game, list: typeof TASKS) => { for (const t of list) { g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; expect(g.repair(t.id)).toBe(true); } };
    // Обучение пройдено, а глава 1 ещё нет.
    const a = game(4);
    a.g.s.ftue = ftue(7);
    fix(a.g, ch1.slice(0, -1));
    a.clock.add(DAY); a.g.tick();
    expect(a.g.racePhase()).toBe("none");
    expect(a.g.raceNextIn()).toBe(-1);
    expect(a.g.raceTable()).toEqual([]);
    expect(a.g.racePlace()).toBe(0);
    expect(a.g.claimRace()).toBeNull();
    // Глава 1 пройдена, а обучение ещё нет (ремонты сделаны, но игрок ни разу не слил и не нажал на генератор).
    const b = game(4);
    fix(b.g, ch1);
    b.clock.add(DAY); b.g.tick();
    expect(b.g.s.ftue.done).toBe(false);
    expect(b.g.racePhase()).toBe("none");
    // Оба условия выполнены: гонка начинается сама.
    const seen = events(a.g);
    fix(a.g, ch1.slice(-1));
    a.clock.add(1); a.g.tick();
    expect(a.g.racePhase()).toBe("run");
    expect(seen.filter((e) => e.t === "race" && e.phase === "start")).toHaveLength(1);
    const r = a.g.s.race;
    expect(r.n).toBe(1);
    expect(r.endAt - r.startAt).toBe(B.race.hours * 3600 * 1000);
    expect(r.nextAt - r.startAt).toBe(B.race.everyDays * DAY * 1000);
    expect(r.par).toBe(B.race.par.first);
    expect(r.rivals.map((x) => x.id)).toEqual(B.race.rivals);
    for (const x of r.rivals) {
      expect(x.power).toBeGreaterThanOrEqual(B.race.power[0]!); expect(x.power).toBeLessThanOrEqual(B.race.power[1]!);
      expect(x.lead).toBeGreaterThanOrEqual(1); expect(x.lead).toBeLessThanOrEqual(B.race.lead);
    }
    expect(a.g.raceLeft()).toBe(r.endAt - a.g.now);
    expect(a.g.raceNextIn()).toBe(0);
    expect(a.g.raceTable().map((x) => x.points)).toEqual([0, 0, 0, 0, 0]);
    expect(a.g.racePlace(), "все на нуле: игрок первый").toBe(1);
    // Сила соседей берётся из генератора игры: та же игра — те же соседи, другой сид — другие. Основная
    // последовательность случайных чисел при этом не сдвигается.
    const [c, c2, d] = [game(4), game(4), game(5)];
    for (const x of [c, c2, d]) { x.g.s.ftue = ftue(7); fix(x.g, ch1); }
    const seed = c.g.s.seed;
    for (const x of [c, c2, d]) { x.clock.add(1); x.g.tick(); expect(x.g.racePhase()).toBe("run"); }
    expect(c2.g.s.race.rivals).toEqual(c.g.s.race.rivals);
    expect(d.g.s.race.rivals).not.toEqual(c.g.s.race.rivals);
    expect(c.g.s.seed, "старт гонки не тратит случайные числа игры").toBe(seed);
  });
  it("гонка: очки за заказы по сложности; счёт соседей не убывает и не уходит в отрыв; при равенстве игрок выше", () => {
    for (const pace of [0, 1, 4, 12]) {
      const { g, clock } = finished(11 + pace);
      clock.add(1); g.tick();
      expect(g.racePhase()).toBe("run");
      const r = g.s.race, last: Record<string, number> = {};
      let mine = 0;
      // Игрок сдаёт pace заказов каждые два часа; смотрим таблицу каждые полчаса до конца гонки и ещё день после.
      for (let step = 0; step < (B.race.hours + 24) * 2; step++) {
        clock.add(1800); g.tick();
        if (step % 4 === 0 && g.racePhase() === "run") for (let k = 0; k < pace; k++) {
          const o = g.s.orders[k % g.s.orders.length]!;
          mine += B.race.points[o.diff];
          give(g, o);
          expect(r.points, "очки игрока").toBe(mine);
        }
        const table = g.raceTable(), me = table.find((x) => x.me)!;
        expect(table).toHaveLength(B.race.rivals.length + 1);
        expect(table.map((x) => x.place)).toEqual([1, 2, 3, 4, 5]);
        expect(me.points).toBe(mine);
        for (let k = 1; k < table.length; k++) expect(table[k]!.points, "таблица по убыванию").toBeLessThanOrEqual(table[k - 1]!.points);
        // При равных очках игрок стоит выше соседа.
        expect(me.place).toBe(1 + table.filter((x) => !x.me && x.points > mine).length);
        expect(g.racePlace()).toBe(me.place);
        for (const x of table) {
          if (x.me) continue;
          const rival = r.rivals.find((q) => q.id === x.id)!;
          expect(x.points, `${x.id}: счёт убыл`).toBeGreaterThanOrEqual(last[x.id] ?? 0);
          expect(x.points, `${x.id}: ушёл в отрыв`).toBeLessThanOrEqual(mine + Math.min(rival.lead, B.race.lead));
          // Сосед не отстаёт безнадёжно: держит свою долю от очков игрока.
          expect(x.points, `${x.id}: отстал`).toBeGreaterThanOrEqual(Math.floor(rival.power * B.race.follow * mine + 1e-9));
          last[x.id] = x.points;
        }
      }
      expect(g.racePhase()).toBe("over");
      // После конца гонки заказы очков не дают, счёт соседей застыл.
      const frozen = g.raceTable();
      give(g, g.s.orders[0]!);
      clock.add(5 * DAY); g.tick();
      expect(g.raceTable()).toEqual(frozen);
      // Кто не играл — соседи впереди, но не дальше lead; кто играл много — первый.
      if (pace === 0) expect(frozen.filter((x) => !x.me).every((x) => x.points >= 1 && x.points <= B.race.lead)).toBe(true);
      if (pace === 12) expect(g.racePlace()).toBe(1);
    }
    // Равенство очков: игрок выше; места и награды — по balance.json.
    const { g, clock } = finished(2);
    clock.add(1); g.tick();
    g.s.race.points = 10;
    [12, 10, 10, 3].forEach((pts, k) => Object.assign(g.s.race.rivals[k]!, { pts, power: 0.01 }));
    expect(g.raceTable().map((x) => [x.me ? "me" : x.id, x.points, x.place])).toEqual([
      [B.race.rivals[0], 12, 1], ["me", 10, 2], [B.race.rivals[1], 10, 3], [B.race.rivals[2], 10, 4], [B.race.rivals[3], 3, 5],
    ]);
    expect(g.racePlace()).toBe(2);
    expect(g.raceReward()).toEqual(B.race.rewards[1]);
    expect([1, 2, 3, 4, 5].map((place) => g.raceReward(place))).toEqual([...B.race.rewards, ...Array.from({ length: 5 - B.race.rewards.length }, () => null)]);
  });
  it("гонка: награда за место один раз, следующая гонка — через everyDays дней и по очкам прошлой", () => {
    const { g, clock } = finished(6);
    clock.add(1); g.tick();
    const seen = events(g), start = g.s.race.startAt;
    for (let k = 0; k < 30; k++) give(g, g.s.orders[0]!);
    const points = g.s.race.points;
    expect(points).toBeGreaterThan(B.race.par.first * B.race.power[1]!);
    expect(g.claimRace(), "гонка ещё идёт").toBeNull();
    clock.add(B.race.hours * 3600); g.tick(); g.tick();
    expect(g.racePhase()).toBe("over");
    expect(g.raceLeft()).toBe(0);
    expect(seen.filter((e) => e.t === "race" && e.phase === "end")).toEqual([{ t: "race", phase: "end", place: 1, reward: B.race.rewards[0] }]);
    // Пока итог не забран, новая гонка не начинается, сколько ни жди: награда не пропадёт.
    clock.add(3 * B.race.everyDays * DAY); g.tick();
    expect(g.racePhase()).toBe("over");
    expect(g.s.race.n).toBe(1);
    g.s.wallet.energy = 0;
    g.s.board.forEach((c) => { if (c.p?.id.startsWith("chest:")) c.p = null; });
    let got: ReturnType<Game["claimRace"]> = null;
    expect(gained(g, () => { got = g.claimRace(); })).toEqual(B.race.rewards[0]);
    expect(got).toEqual({ place: 1, reward: B.race.rewards[0] });
    expect(seen.filter((e) => e.t === "race" && e.phase === "claim")).toEqual([{ t: "race", phase: "claim", place: 1, reward: B.race.rewards[0] }]);
    expect(g.s.race.claimed).toBe(true);
    expect(g.racePhase()).toBe("none");
    // После загрузки сохранения награду тоже не забрать второй раз.
    const again = new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now);
    expect(gained(again, () => expect(again.claimRace()).toBeNull()), "после загрузки награды нет").toEqual({});
    expect(gained(g, () => expect(g.claimRace()).toBeNull()), "второй раз награды нет").toEqual({});
    expect(seen.filter((e) => e.t === "race" && e.phase === "claim")).toHaveLength(1);
    // Следующая гонка: срок от старта прошлой уже прошёл, она начинается сразу; норма — очки игрока в прошлой.
    expect(g.racePhase()).toBe("run");
    expect(g.s.race.n).toBe(2);
    expect(g.s.race.points).toBe(0);
    expect(g.s.race.par).toBe(Math.max(B.race.par.min, Math.min(B.race.par.max, Math.round(points * B.race.parShare))));
    expect(g.s.race.startAt).toBeGreaterThanOrEqual(start + B.race.everyDays * DAY * 1000);
    // Игрок не сдал ни одного заказа: место ниже призовых, награды нет, гонка закрывается, следующая — в срок.
    const second = g.s.race.startAt;
    clock.add(B.race.hours * 3600 + 1); g.tick();
    expect(g.racePlace()).toBe(B.race.rivals.length + 1);
    expect(gained(g, () => { got = g.claimRace(); })).toEqual({});
    expect(got).toEqual({ place: B.race.rivals.length + 1, reward: null });
    expect(g.racePhase()).toBe("none");
    expect(g.raceNextIn()).toBe(second + B.race.everyDays * DAY * 1000 - g.now);
    clock.add(g.raceNextIn() / 1000 - 60); g.tick();
    expect(g.racePhase()).toBe("none");
    clock.add(61); g.tick();
    expect(g.racePhase()).toBe("run");
    expect(g.s.race.n).toBe(3);
    expect(g.s.race.par, "после пропущенной гонки норма — нижняя").toBe(B.race.par.min);
  });
  it("гонка переживает сохранение, загрузку и перевод часов назад", () => {
    const { g, clock } = finished(8);
    clock.add(1); g.tick();
    for (let k = 0; k < 5; k++) give(g, g.s.orders[0]!);
    clock.add(10 * 3600); g.tick();
    const table = g.raceTable(), left = g.raceLeft(), race = JSON.parse(JSON.stringify(g.s.race));
    expect(table.some((x) => !x.me && x.points > 0)).toBe(true);
    // Сохранение и загрузка: та же гонка, та же таблица, дальше идёт так же.
    const copy = new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now);
    expect(copy.s.race).toEqual(race);
    expect(copy.racePhase()).toBe("run");
    expect(copy.raceTable()).toEqual(table);
    // Часы перевели на пять часов назад: остаток гонки тот же, счёт не убыл, время в игре назад не идёт.
    clock.add(-5 * 3600); g.tick();
    expect(g.racePhase()).toBe("run");
    expect(Math.abs(g.raceLeft() - left)).toBeLessThan(2000);
    expect(g.raceTable()).toEqual(table);
    clock.add(3600); g.tick();
    const later = g.raceTable();
    for (const x of later) expect(x.points).toBeGreaterThanOrEqual(table.find((q) => q.id === x.id)!.points);
    // Гонка заканчивается в свой срок по новым часам, итог забирается один раз.
    clock.add(left / 1000 - 3600 + 2); g.tick();
    expect(g.racePhase()).toBe("over");
    expect(g.claimRace()).not.toBeNull();
    expect(g.claimRace()).toBeNull();
    // Пауза до следующей гонки тоже не сокращается и не растёт от перевода часов.
    const wait = g.raceNextIn();
    expect(wait).toBeGreaterThan(0);
    clock.add(-DAY); g.tick();
    expect(Math.abs(g.raceNextIn() - wait)).toBeLessThan(2000);
    // Битая гонка в сохранении не роняет игру: считается, что гонок ещё не было.
    for (const bad of ["x", 7, null, [], { n: 2 }, { n: 1, startAt: 5, endAt: 5, rivals: [{ id: B.race.rivals[0] }] }, { n: 1, startAt: 1, endAt: 9, rivals: [{ id: "никто" }, 3] }]) {
      const s = sanitizeSave({ ...JSON.parse(JSON.stringify(g.s)), race: bad }, clock.t)!;
      expect(s.race).toEqual({ n: 0, startAt: 0, endAt: 0, nextAt: 0, par: 0, points: 0, rivals: [], claimed: true });
      expect(() => new Game(s, clock.now).tick()).not.toThrow();
    }
  });
  it("альбом: прогресс цепочки, награда за цепочку и за весь альбом — по одному разу", () => {
    const { g, clock } = empty();
    const seen = events(g), all = Object.entries(B.chains);
    const find = (chain: string, upTo: number) => { for (let l = 1; l <= upTo; l++) if (!g.s.collection.found.includes(`${chain}.${l}`)) g.s.collection.found.push(`${chain}.${l}`); };
    expect(g.chainProgress("tools")).toEqual({ found: 0, total: 8 });
    expect(g.chainProgress("нет такой")).toEqual({ found: 0, total: 0 });
    // Предметы находятся в игре: мердж открывает следующий уровень.
    put(g, 0, "tools.1"); put(g, 1, "tools.1");
    g.s.collection.found.push("tools.1");
    g.drop(0, 1);
    expect(g.chainProgress("tools")).toEqual({ found: 2, total: 8 });
    find("tools", 5); find("garden", 3);
    expect(g.chainProgress("tools")).toEqual({ found: 5, total: 8 });
    expect(g.chainProgress("garden")).toEqual({ found: 3, total: 8 });
    expect(g.albumChains()).toEqual([]);
    expect(g.claimChain("tools"), "цепочка не собрана").toBe(false);
    expect(g.claimChain("нет такой")).toBe(false);
    // Цепочка собрана целиком: награда один раз.
    find("tools", 8); find("gems", B.chains.gems!.levels);
    expect(g.albumChains()).toEqual(["tools", "gems"]);
    g.s.wallet.energy = 0;
    expect(gained(g, () => expect(g.claimChain("tools")).toBe(true))).toEqual(B.collection.chain);
    expect(gained(g, () => expect(g.claimChain("tools")).toBe(false)), "второй раз награды нет").toEqual({});
    expect(g.albumChains()).toEqual(["gems"]);
    expect(seen.filter((e) => e.t === "album")).toEqual([{ t: "album", chain: "tools", reward: B.collection.chain }]);
    // После загрузки сохранения взятая награда остаётся взятой, невзятая — доступной.
    const copy = new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now);
    expect(copy.claimChain("tools")).toBe(false);
    expect(copy.albumChains()).toEqual(["gems"]);
    expect(copy.claimChain("gems")).toBe(true);
    // Весь альбом: пока не хватает хоть одного предмета, награды нет.
    for (const [chain, cfg] of all) find(chain, cfg.levels);
    g.s.collection.found = g.s.collection.found.filter((id) => id !== "sea.4");
    expect(g.albumReady()).toBe(false);
    expect(g.claimAlbum()).toBe(false);
    g.s.collection.found.push("sea.4");
    expect(g.albumReady()).toBe(true);
    expect(g.albumChains()).toEqual(all.map(([chain]) => chain).filter((chain) => chain !== "tools"));
    g.s.wallet.energy = 0;
    g.s.board.forEach((c) => { if (c.p?.id.startsWith("chest:")) c.p = null; });
    expect(gained(g, () => expect(g.claimAlbum()).toBe(true))).toEqual(B.collection.album);
    expect(g.albumReady()).toBe(false);
    expect(gained(g, () => expect(g.claimAlbum()).toBe(false)), "альбом второй раз не награждается").toEqual({});
    expect(seen.filter((e) => e.t === "album").at(-1)).toEqual({ t: "album", chain: null, reward: B.collection.album });
    // Награда за альбом не отменяет наград за цепочки, и каждая всё равно одна.
    for (const [chain] of all) expect(g.claimChain(chain)).toBe(chain !== "tools");
    expect(g.albumChains()).toEqual([]);
    expect(seen.filter((e) => e.t === "album")).toHaveLength(all.length + 1);
    expect(new Game(sanitizeSave(JSON.parse(JSON.stringify(g.s)), clock.t)!, clock.now).claimAlbum()).toBe(false);
  });
  it("задание дня: до финала — ремонт, после финала вместо него заказы гостей", () => {
    const swap = B.dailyTasks.afterFinale.repair!;
    const ids = (g: Game) => g.s.daily.tasks.map((x) => x.id);
    // До финала: задания на заказы гостей нет, задание на ремонт встречается.
    const a = game(5);
    let repairs = 0;
    for (let d = 0; d < 30; d++) { a.clock.add(DAY); a.g.tick(); expect(ids(a.g)).not.toContain(swap.id); expect(ids(a.g)).toHaveLength(B.dailyTasks.perDay); if (ids(a.g).includes("repair")) repairs++; }
    expect(repairs).toBeGreaterThan(0);
    // После финала: ремонта в заданиях нет, на его месте — заказы гостей; заданий по-прежнему столько же.
    const { g, clock } = finished(5);
    let guests = 0;
    for (let d = 0; d < 30; d++) {
      clock.add(DAY); g.tick();
      expect(ids(g)).not.toContain("repair");
      expect(ids(g)).toHaveLength(B.dailyTasks.perDay);
      expect(new Set(ids(g)).size).toBe(B.dailyTasks.perDay);
      if (ids(g).includes(swap.id)) guests++;
    }
    expect(guests).toBeGreaterThan(0);
    // Задание выполняется заказами гостей и даёт обычную награду задания.
    for (let d = 0; d < 30 && !ids(g).includes(swap.id); d++) { clock.add(DAY); g.tick(); }
    const task = g.s.daily.tasks.find((x) => x.id === swap.id)!;
    expect(task).toEqual({ id: swap.id, goal: swap.goal, progress: 0, done: false });
    const seen = events(g);
    for (let k = 1; k <= swap.goal; k++) { give(g, g.s.orders[0]!); expect(task.progress).toBe(k); }
    expect(task.done).toBe(true);
    expect(seen.some((e) => e.t === "toast" && e.key === "toast.dailyDone")).toBe(true);
    give(g, g.s.orders[0]!);
    expect(task.progress, "сверх цели не считается").toBe(swap.goal);
  });
  it("звезда за задания дня: до финала — звезда, после финала — огонёк, потому что звёзды больше не нужны", () => {
    const M = B.dailyTasks.milestones, at = M.findIndex((m) => m.reward.stars), stars = M[at]!.reward.stars!;
    expect(at, "в balance.json есть награда дня со звездой").toBeGreaterThanOrEqual(0);
    for (const over of [false, true]) {
      const { g } = over ? finished(6) : game(6), seen = events(g), had = { ...g.s.wallet };
      // Все задания дня, кроме одного, уже сделаны; последнее закрывает заказ или слияние.
      g.s.daily.milestones = at;
      g.s.daily.tasks = Array.from({ length: M[at]!.at }, (_, i) => ({ id: i ? "tap" : "sell", goal: 1, progress: i ? 1 : 0, done: !!i }));
      const cell = g.s.board.findIndex((c) => c.s === 0 && !c.p?.id.startsWith("gen:"));
      g.s.board[cell]!.p = { uid: ++g.s.uidSeq, id: "tools.3" };
      expect(g.sell(cell, true)).toBe(true);
      expect(g.s.daily.milestones, "награда дня выдана").toBe(at + 1);
      expect(g.s.wallet.stars - had.stars).toBe(over ? 0 : stars);
      expect(g.s.wallet.lights - had.lights).toBe(over ? stars : 0);
      expect(seen.filter((e) => e.t === "lights")).toEqual(over ? [{ t: "lights", delta: stars, reason: "daily_milestone" }] : []);
    }
  });
  it("глава 4 — заготовка: выключена и в игру не входит", () => {
    const draft = balanceRaw.chapters.find((c) => "draft" in c && c.draft)!;
    expect(draft, "в balance.json есть место под главу 4").toBeTruthy();
    expect(draft.id).toBe(4);
    expect(B.chapters.map((c) => c.id)).toEqual([1, 2, 3]);
    expect(TASKS).toHaveLength(54);
    expect(TASKS.some((t) => t.chapter === draft.id || draft.zones.some((z) => z.id === t.zone))).toBe(false);
    const { g } = finished(4);
    expect(g.nextTask()).toBeNull();
    expect(g.chapter()).toBe(3);
    expect(g.guestsOpen()).toBe(true);
  });
  it("глава 4 — заготовка: если её включить, ничего не падает", async () => {
    // Сохранение игрока, который закончил три главы и уже принимает гостей.
    const old = finished(4);
    give(old.g, old.g.s.orders[0]!);
    old.g.s.wallet.lights = B.guests.price.base + 3; old.g.s.wallet.energy = 0;
    expect(old.g.welcomeGuests()).not.toBeNull();
    const save = JSON.parse(JSON.stringify(old.g.s));
    // Тот же balance.json, но выключатель снят: так глава будет включена, когда появятся арт и сюжет.
    vi.resetModules();
    vi.doMock("../src/config/balance.json", async (orig) => {
      const b = structuredClone(((await orig()) as { default: typeof balanceRaw }).default);
      for (const c of b.chapters) delete (c as { draft?: boolean }).draft;
      return { default: b };
    });
    try {
      const cfg = await import("../src/core/config"), { Game: Game4 } = await import("../src/core/game"), save4 = await import("../src/core/save");
      const draft = balanceRaw.chapters.find((c) => "draft" in c && c.draft)!;
      const extra = draft.zones.flatMap((z) => z.tasks.map(([id]) => `${z.id}.${id}`));
      expect(cfg.balance.chapters.map((c) => c.id)).toEqual([1, 2, 3, 4]);
      expect(cfg.TASKS).toHaveLength(54 + extra.length);
      expect(cfg.TASKS.slice(54).map((t) => [t.id, t.chapter])).toEqual(extra.map((id) => [id, 4]));
      // Новая игра: главы идут по порядку, конец главы 3 — уже не финал, финал — конец главы 4.
      const clock = new Clock(), g = new Game4(null, clock.now, 4), seen: GameEvent[] = [];
      g.s.ftue = ftue(7);
      g.on((e) => seen.push(e));
      const chestsNow = () => [...g.s.board.map((c) => c.p), ...g.s.pending].filter((p) => p?.id.startsWith("chest:")).length;
      for (const t of cfg.TASKS) {
        expect(g.nextTask()!.id).toBe(t.id);
        expect(g.chapter()).toBe(t.chapter);
        expect(g.guestsOpen()).toBe(false);
        g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins;
        const had = chestsNow(), last = cfg.TASKS.filter((x) => x.chapter === t.chapter).at(-1)!.id === t.id;
        expect(g.repair(t.id)).toBe(true);
        // Конец каждой главы: событие с chapterDone (по нему экран играет сцену конца главы) и награда главы.
        expect(seen.filter((e) => e.t === "task").at(-1)).toMatchObject({ taskId: t.id, chapter: t.chapter, chapterDone: last });
        if (last && cfg.balance.chapters.find((c) => c.id === t.chapter)!.reward.chest) expect(chestsNow()).toBe(had + 1);
        clock.add(60); g.tick();
      }
      expect(g.nextTask()).toBeNull();
      expect(g.chapter()).toBe(4);
      expect(g.guestsOpen()).toBe(true);
      expect(seen.filter((e) => e.t === "unlock" && e.what === "guests")).toHaveLength(1);
      expect(g.s.orders.every((o) => !!o.lights && o.stars === 0)).toBe(true);
      // Старое сохранение с тремя главами: ремонты и нажитое у гостей на месте, режим гостей ждёт конца главы 4,
      // заказы снова дают звёзды — игрок не застрял.
      const s = save4.sanitizeSave(save, old.clock.t)!;
      expect(s.manor.done).toHaveLength(54);
      const g2 = new Game4(s, old.clock.now);
      expect(g2.nextTask()!.id).toBe(extra[0]);
      expect(g2.chapter()).toBe(4);
      expect(g2.guestsOpen()).toBe(false);
      expect(g2.canWelcomeGuests()).toBe(false);
      expect(g2.s.guests.level).toBe(1);
      expect(g2.s.wallet.lights).toBe(old.g.s.wallet.lights);
      const slot0 = g2.s.orders.find((o) => o.slot === 0)!;
      for (const id of slot0.items) g2.s.board[g2.freeCell(31)]!.p = { uid: ++g2.s.uidSeq, id };
      expect(g2.deliver(slot0.id)).toBe(true);
      expect(g2.s.wallet.lights, "уже выданный заказ гостей платит огоньками").toBe(old.g.s.wallet.lights + slot0.lights!);
      const next = g2.s.orders.find((o) => o.slot === 0)!;
      expect(next.stars, "новый сюжетный заказ даёт звёзды").toBeGreaterThan(0);
      expect(next.lights).toBeUndefined();
      for (const id of extra) { const t = g2.nextTask()!; expect(t.id).toBe(id); g2.s.wallet.stars = t.stars; g2.s.wallet.coins = t.coins; expect(g2.repair(id)).toBe(true); }
      expect(g2.guestsOpen()).toBe(true);
      expect(g2.s.guests.level, "гостеприимство не сбросилось").toBe(1);
    } finally {
      vi.doUnmock("../src/config/balance.json");
      vi.resetModules();
    }
    expect(TASKS).toHaveLength(54);
  });
  it("битое время гонки чинится: она всё равно закончится, и следующая начнётся в срок", () => {
    const { g, clock } = finished(5);
    g.tick();
    expect(g.racePhase()).toBe("run");
    const save = JSON.parse(JSON.stringify(g.s)) as Record<string, unknown> & { race: Record<string, number> }, H = 3600e3;
    for (const spoil of [{ endAt: 1e300 }, { nextAt: 1e300 }, { startAt: 1e15, endAt: 1e15 + 5, nextAt: 1e15 + 9 }, { startAt: 9e15, endAt: 9.1e15 }]) {
      const s = sanitizeSave({ ...save, race: { ...save.race, ...spoil } }, clock.t)!;
      expect(s, JSON.stringify(spoil)).toBeTruthy();
      expect(s.race.endAt - clock.t, `${JSON.stringify(spoil)}: гонка кончится в срок`).toBeLessThanOrEqual(B.race.hours * H);
      expect(s.race.nextAt - clock.t, `${JSON.stringify(spoil)}: следующая начнётся в срок`).toBeLessThanOrEqual(B.race.everyDays * 24 * H);
    }
    // Целое сохранение от этой починки не меняется.
    expect(sanitizeSave(save, clock.t)!.race).toEqual(save.race);
  });
  it("старые сохранения: новые поля получают значения по умолчанию, мусор в них чинится", () => {
    for (const [name, raw] of [["посреди обучения", oldSaves.mid], ["после обучения", oldSaves.after]] as const) {
      for (const key of ["guests", "race"]) expect(key in raw, `${name}: в сохранении 0.1.0 поля ${key} ещё нет`).toBe(false);
      expect("lights" in raw.wallet || "chains" in raw.collection || "album" in raw.collection).toBe(false);
      const clock = new Clock(raw.lastSeenAt), s = sanitizeSave(JSON.parse(JSON.stringify(raw)), clock.t)!;
      expect(s.wallet.lights, name).toBe(0);
      expect(s.guests, name).toEqual({ level: 0 });
      expect(s.race, name).toEqual({ n: 0, startAt: 0, endAt: 0, nextAt: 0, par: 0, points: 0, rivals: [], claimed: true });
      expect(s.collection.chains, name).toEqual([]);
      expect(s.collection.album, name).toBe(false);
      expect(s.collection.found, name).toEqual(raw.collection.found);
      const g = new Game(s, clock.now);
      clock.add(1); g.tick();
      expect(g.guestsOpen(), name).toBe(false);
      expect(g.s.orders.every((o) => !("lights" in o)), `${name}: до финала заказы прежние`).toBe(true);
      expect(g.racePhase(), name).toBe("none");
    }
    // Мусор в новых полях: сохранение чинится, а не роняет игру.
    const { g, clock } = finished(3);
    const broken = JSON.parse(JSON.stringify(g.s));
    broken.wallet.lights = -5; broken.guests = { level: "много" }; broken.race = "?";
    broken.collection.chains = ["tools", "tools", 7, "нет такой"]; broken.collection.album = "да";
    broken.orders[0].lights = "много"; broken.orders[1].lights = 99; broken.orders[2].diff = "страшный";
    const s = sanitizeSave(broken, clock.t)!;
    expect(s.wallet.lights).toBe(0);
    expect(s.guests).toEqual({ level: 0 });
    expect(s.race.n).toBe(0);
    expect(s.collection.chains).toEqual(["tools"]);
    expect(s.collection.album).toBe(false);
    expect("lights" in s.orders[0]!).toBe(false);
    expect(s.orders[1]!.lights).toBe(10);
    expect(s.orders[2]!.diff).toBe("easy");
    expect(() => new Game(s, clock.now).tick()).not.toThrow();
    // Конфликт копий после финала: при равных ремонтах и уровне побеждает та, где гостеприимство выше.
    const x = finished(3).g.s, y = finished(3).g.s;
    x.player.level = y.player.level; x.guests.level = 3; x.savedAt = 5; y.savedAt = 9;
    expect(pickSave(x, y)).toBe(x); expect(pickSave(y, x)).toBe(x);
  });
  it("сохранение с пройденной главой 3, сделанное до обновления: игрок сразу видит заказы гостей", () => {
    const { g, clock } = finished(12);
    clock.add(700); g.tick();
    // Так сохранение выглядело в 0.1.0: огоньков, гостеприимства, гонки и наград альбома в нём нет,
    // заказы после финала давали звёзды только за трудные.
    const raw = JSON.parse(JSON.stringify(g.s));
    delete raw.wallet.lights; delete raw.guests; delete raw.race; delete raw.collection.chains; delete raw.collection.album;
    for (const o of raw.orders) { delete o.lights; o.stars = o.diff === "hard" ? 2 : 0; }
    raw.wallet.stars = 4;
    const items = raw.orders.map((o: Order) => o.items);
    expect(items.length).toBeGreaterThanOrEqual(B.orders.slots);
    const s = sanitizeSave(JSON.parse(JSON.stringify(raw)), clock.t)!;
    expect(s.manor.done).toHaveLength(TASKS.length);
    const g2 = new Game(s, clock.now);
    // Без единого действия игрока: режим открыт, заказы те же, но уже с огоньками.
    expect(g2.guestsOpen()).toBe(true);
    expect(g2.s.orders.map((o) => o.items)).toEqual(items);
    for (const o of g2.s.orders) { expect(o.lights).toBe(B.guests.lights[o.diff]); expect(o.stars).toBe(0); }
    // Ничего не потеряно: кошелёк, поле, уровень, найденные предметы. Звёзды, которые негде потратить, стали огоньками.
    expect(g2.s.wallet).toEqual({ ...raw.wallet, stars: 0, lights: 4 });
    expect(g2.s.player).toEqual(raw.player);
    expect(g2.s.board.map((c) => c.p?.id ?? null)).toEqual(raw.board.map((c: { p?: { id: string } | null }) => c.p?.id ?? null));
    expect(g2.s.collection.found).toEqual(raw.collection.found);
    expect(g2.s.guests.level).toBe(0);
    // Дальше всё работает: заказ даёт огоньки, их хватает на первый уровень гостеприимства, гонка начинается.
    for (let k = 0; k < B.guests.price.base && !g2.canWelcomeGuests(); k++) give(g2, g2.s.orders[0]!);
    expect(g2.s.wallet.lights).toBeGreaterThanOrEqual(B.guests.price.base);
    g2.s.wallet.energy = 0; // у этого сохранения полный запас, а награда — энергия: частично её не выдают
    expect(g2.welcomeGuests()).toEqual(B.guests.rewards[0]);
    expect(g2.s.guests.level).toBe(1);
    expect(g2.racePhase()).toBe("run");
    // Цепочки, собранные до обновления, сразу дают награду альбома.
    for (const chain of g2.albumChains()) expect(g2.claimChain(chain)).toBe(true);
  });
});

describe("прохождение", () => {
  // Шаги обучения с версии 0.3 проверяет tests/ftue.test.ts: их стало семь, и считаются они иначе.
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
      ["после финала цели кончились", () => ({ reservePlayedDays: RESERVE_DAYS - 1 }), /цели кончились раньше/],
      ["день после финала без цели", () => ({ contentReserveDays: RESERVE_DAYS - 1 }), /без единой выполненной цели/],
      ["заказы гостей не сдаются", () => ({ guestOrders: 0 }), /заказы гостей не сдаются/],
      ["гостеприимство стоит", () => ({ guestLevel: 0 }), /гостеприимство не растёт/],
      ["итоги гонок не забраны", () => ({ races: 0 }), /итоги гонок/],
      ["места в гонках не сходятся", (m) => ({ races: m.races + 1 }), /места в гонках/],
      ["награды альбома не забраны", () => ({ albumChains: 0 }), /награды альбома/],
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
    // Доход и цены сравниваются только в среднем: у одного сида такой сдвиг бывает и сам по себе.
    for (const [key, caught] of [["orderCoinsPerDay", /монет в день за заказы/], ["energyBuysPerDay", /покупок энергии/]] as const) for (const k of [1 - 1.5 * INCOME_STEP[key], 1 + 1.5 * INCOME_STEP[key]]) {
      const off = Object.fromEntries(SEEDS.map((s) => [s, { ...runs[s]!, [key]: BASE[s]![key] * k }]));
      expect(() => checkRuns(off, BASE), `${key} × ${k}: не поймано`).toThrow(caught);
    }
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
    botRuns.set(seed, (run = { r: playToEnd(g, clock, { maxDays: 60, sessionsPerDay: 4, reserveDays: RESERVE_DAYS }), g }));
  }
  return run;
}

/**
 * Инварианты одного прохождения против базы. Каждая строка таблицы требований,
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
  // Первые минуты: слоты заказов по этапам, панель не пустеет, сундук не раньше первого ремонта и не позже конца главы 1.
  expect([m.slotsStart, m.slotsAfterFirst, m.slotsAfterSecond], `${at}: слоты заказов по этапам`).toEqual([B.ftue.orders.filter((o) => !o.step).length, ...B.orders.slotUnlock.map((u) => u.slots)]);
  expect(m.ordersMin, `${at}: панель заказов пустела`).toBeGreaterThanOrEqual(1);
  expect(m.firstChestRepairs, `${at}: сундук до первого ремонта`).toBeGreaterThanOrEqual(1);
  expect(m.firstChestRepairs, `${at}: первый сундук позже конца главы 1`).toBeLessThanOrEqual(TASKS.filter((t) => t.chapter === 1).length);
  expect(m.firstChestSec, `${at}: сундук в первые ${QUIET_SEC} секунд`).toBeGreaterThanOrEqual(QUIET_SEC);
  // Запас контента: после финала бот играет ещё RESERVE_DAYS дней, и в каждый из них выполняет
  // хотя бы одну цель: заказ гостей, уровень гостеприимства, задание дня, награду альбома или гонки.
  expect(m.reservePlayedDays, `${at}: после финала цели кончились раньше срока`).toBe(RESERVE_DAYS);
  expect(m.contentReserveDays, `${at}: после финала есть дни без единой выполненной цели`).toBeGreaterThanOrEqual(RESERVE_DAYS);
  expect(m.guestOrders, `${at}: заказы гостей не сдаются`).toBeGreaterThanOrEqual(RESERVE_DAYS);
  expect(m.guestLevel, `${at}: гостеприимство не растёт`).toBeGreaterThanOrEqual(B.guests.rewards.length);
  expect(m.races, `${at}: итоги гонок не забираются`).toBeGreaterThan(0);
  expect(m.racePlaces.reduce((a, n) => a + n, 0), `${at}: места в гонках`).toBe(m.races);
  expect(m.albumChains, `${at}: награды альбома не забираются`).toBeGreaterThan(0);
}
/** Все сиды против базы и то, что видно только в среднем. */
function checkRuns(runs: Record<string, BotMetrics>, base: Record<string, BotMetrics | undefined>) {
  for (const seed of SEEDS) checkRun(runs[seed]!, base[seed], `seed ${seed}`);
  // Допуск ONE_ORDER на сид — самый дорогой простой заказ, а обычный стоит в разы меньше. Поэтому в среднем
  // по сидам путь до porch.door не должен вырасти больше чем на один заказ по средней цене заказа в базе.
  const was = SEEDS.map((s) => base[s]!), usual = mean(was.map((b) => b.actionsToDoor)) / mean(was.map((b) => b.ordersToDoor));
  expect(mean(SEEDS.map((s) => runs[s]!.actionsToDoor)), "в среднем по сидам до porch.door больше чем на один обычный заказ дольше").toBeLessThanOrEqual(mean(was.map((b) => b.actionsToDoor)) + usual);
  // Доход и цены: ходов бота они не меняют, поэтому вдвое меньшую плату за заказ или вдвое большую цену другие метрики не видят.
  for (const [key, name] of [["orderCoinsPerDay", "монет в день за заказы"], ["energyBuysPerDay", "покупок энергии в день на заработанные кристаллы"]] as const) {
    const now = mean(SEEDS.map((s) => runs[s]![key])), before = mean(was.map((b) => b[key]));
    expect(Math.abs(now / before - 1), `первая неделя, в среднем по сидам: ${name} ${now.toFixed(2)}, а в базе ${before.toFixed(2)}`).toBeLessThanOrEqual(INCOME_STEP[key]);
  }
}

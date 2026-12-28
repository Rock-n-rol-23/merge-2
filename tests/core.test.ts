import { describe, expect, it } from "vitest";
import { TASKS, balance as B, parseItem } from "../src/core/config";
import { Game } from "../src/core/game";
import { pickSave, sanitizeSave } from "../src/core/save";
import { CellState, type GameEvent } from "../src/core/types";
import { ACTION_SEC, playToEnd, type BotMetrics } from "./bot";
import baseline from "./bot-baseline.json";
import { Clock, empty, game, put, table } from "./helpers";

const SEEDS = [1, 2, 3, 4, 5];
/** База метрик бота, снятая до правок: с ней сравниваются инварианты «не хуже текущего». */
const BASE = baseline.seeds as Record<string, BotMetrics | undefined>;
/** «Один заказ» в действиях: самый трудоёмкий простой заказ — тапы, мерджи и сдача. */
const ONE_ORDER = 2 ** B.orders.easy.levels[1]!;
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
  ["Без генератора, доля времени сессий", (m) => pct(m.noGeneratorShare)],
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
  it("перевод часов назад не даёт и не отнимает энергию", () => {
    const { g, clock } = empty();
    g.s.wallet.energy = 10; g.s.energyAt = clock.t;
    clock.add(60); g.tick();
    const left = g.energyNextIn();
    clock.add(-5 * 3600); g.tick();
    expect(g.s.wallet.energy).toBe(10);
    expect(Math.abs(g.energyNextIn() - left)).toBeLessThan(2000);
  });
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
      const clock = new Clock();
      const { g } = game(seed, clock);
      const r = playToEnd(g, clock);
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
    for (const seed of SEEDS) {
      const m = runs[seed]!, was = BASE[seed], at = `seed ${seed}`;
      expect(was, `${at}: в tests/bot-baseline.json нет базы`).toBeTruthy();
      expect(m.deadlocks, `${at}: тупики`).toBe(0);
      expect(m.actionsToFirstRepair, `${at}: действий до первого ремонта стало больше`).toBeLessThanOrEqual(was!.actionsToFirstRepair);
      expect(m.ordersToDoor, `${at}: до porch.door больше чем на один заказ дольше`).toBeLessThanOrEqual(was!.ordersToDoor + 1);
      expect(m.actionsToDoor, `${at}: до porch.door больше чем на один заказ дольше`).toBeLessThanOrEqual(was!.actionsToDoor + ONE_ORDER);
    }
  }, 60000);
});

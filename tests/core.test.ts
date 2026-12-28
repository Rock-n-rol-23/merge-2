import { describe, expect, it } from "vitest";
import { TASKS, balance as B, parseItem } from "../src/core/config";
import { Game, neighbours } from "../src/core/game";
import { pickSave, sanitizeSave } from "../src/core/save";
import { CellState, type GameEvent } from "../src/core/types";
import { playToEnd } from "./bot";
import { Clock, empty, game, put } from "./helpers";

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
        playToEnd(g, clock, { maxDays: 0, sessionsPerDay: 4 });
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
        playToEnd(g, clock, { maxDays: 0, sessionsPerDay: 4 }); // одна сессия и пауза до следующей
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
    const report: string[] = [];
    for (const seed of [1, 2, 3, 4, 5]) {
      const clock = new Clock();
      const { g } = game(seed, clock);
      const r = playToEnd(g, clock);
      report.push(`seed ${seed}: дней ${r.days.toFixed(1)}, задач ${r.done}/${TASKS.length}, главы с дня ${Object.values(r.chapterStart).map((d) => d.toFixed(1)).join(" / ")}, ур. ${g.s.player.level}, заказов ${g.s.stats.orders}, тапов ${g.s.stats.taps}, монет ${g.s.wallet.coins}, крист. ${g.s.wallet.gems}, тупиков ${r.fullStuck}`);
      expect(r.done, report.at(-1)).toBe(TASKS.length);
      expect(g.nextTask()).toBeNull();
      expect(g.s.board.every((c) => c.s !== CellState.Locked)).toBe(true);
    }
    console.log(report.join("\n"));
  }, 60000);
});

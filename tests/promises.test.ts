import { describe, expect, it } from "vitest";
import { TASKS, balance as B, parseItem, xpForLevel } from "../src/core/config";
import type { Game } from "../src/core/game";
import { CELLS, type GameEvent } from "../src/core/types";
import { Clock, empty, game, put, reopen } from "./helpers";

/**
 * Прямые проверки без бота: сколько обещано или оплачено, столько и приходит, а перезапуск этого не меняет.
 * Числа берутся из balance.json: правка баланса эти тесты не роняет, поломка правила роняет.
 */
const clear = (g: Game) => g.s.board.forEach((c) => { c.p = null; });
/** Срочный заказ пришёл, а всё нужное для него уже лежит на поле. */
const urgent = () => {
  const { g, clock } = empty(); g.s.manor.done.push("porch.steps"); g.s.ftue.done = true; clock.add(B.orders.bonus.firstAfterSec + 60); g.tick();
  const o = g.s.orders.find((x) => x.slot === B.orders.slots)!; clear(g); for (const id of o.items) put(g, g.freeCell(31), id);
  return { g, o };
};
const everything = Object.entries(B.chains).flatMap(([chain, x]) => Array.from({ length: x.levels }, (_, i) => `${chain}.${i + 1}`));

describe("сколько обещано, столько и приходит", () => {
  it("энергию, которую подарили без спроса, потолок не режет: два задания дня и конец главы", () => {
    const day = B.dailyTasks.milestones.findIndex((m) => m.reward.energy), last = TASKS.filter((t) => t.chapter === 1).at(-1)!, before = TASKS.slice(0, TASKS.indexOf(last));
    expect(day).toBeGreaterThanOrEqual(0);
    for (const had of [0, B.energy.hardCap - 1, B.energy.hardCap]) {
      const { g, clock } = empty(); g.s.wallet.energy = had; g.s.daily.milestones = day;
      g.s.daily.tasks = Array.from({ length: B.dailyTasks.milestones[day]!.at }, (_, i) => ({ id: i ? "tap" : "sell", goal: 1, progress: i ? 1 : 0, done: !!i }));
      put(g, 3, "garden.2"); expect(g.sell(3, true)).toBe(true);
      const paid = had + B.dailyTasks.milestones[day]!.reward.energy!; expect(g.s.wallet.energy, `было ${had}, сделаны задания дня`).toBe(paid);
      expect(reopen(g, clock).s.wallet.energy, "и после перезапуска").toBe(paid);
      const f = empty().g; f.s.player.level = B.levels.max; f.s.manor.done = before.map((t) => t.id); Object.assign(f.s.wallet, { energy: had, stars: last.stars, coins: last.coins });
      expect(f.repair(last.id)).toBe(true); expect(f.s.wallet.energy, `было ${had}, глава кончилась`).toBe(had + B.chapters[0]!.reward.energy!);
    }
  });
  it("энергия за ролик приходит вся", () => { const { g } = empty(); g.s.wallet.energy = 0; expect(g.rewardedEnergy()).toBe(true); expect(g.s.wallet.energy).toBe(B.energy.rewardedAmount); });
  it("лавка отдаёт тот товар, на который нажали", () => {
    const { g } = empty(); g.s.wallet.coins = 9; g.s.daily.offers = ["tools.2", "sea.3", "garden.4"].map((item) => ({ item, cur: "coins" as const, price: 1, sold: false }));
    expect(g.buyOffer(2)).toBe(true); expect([...g.s.board.flatMap((c) => c.p?.id ?? []), ...g.s.pending.map((p) => p.id)]).toEqual(["garden.4"]);
  });
  it("срочный заказ платит столько монет и опыта, сколько написано на карточке", () => {
    const { g, o } = urgent(), told = { coins: o.coins, xp: o.xp }; let paid = 0; g.s.player = { level: B.levels.max - 1, xp: 0 };
    g.on((e: GameEvent) => { if (e.t === "wallet" && e.cur === "coins" && e.reason === "order") paid += e.delta; });
    expect(g.deliver(o.id)).toBe(true); expect({ coins: paid, xp: g.s.player.xp }).toEqual(told);
  });
  it("монеты и кристаллы с поля: сумма — по уровню предмета", () => {
    for (const cur of ["coins", "gems"] as const) B.chains[cur]!.collect!.amounts.forEach((n, k) => {
      const { g } = empty(), was = g.s.wallet[cur]; put(g, 3, `${cur}.${k + 1}`); expect(g.collect(3)).toBe(true); expect(g.s.wallet[cur] - was, `${cur}.${k + 1}`).toBe(n);
    });
  });
  it("кристаллы за находку — по её уровню", () => {
    for (const id of ["sea.1", "sea.5", "sea.8"]) { const { g } = empty(), was = g.s.wallet.gems; g.s.collection.found.push(id); expect(g.claimCollection(id)).toBe(true); expect(g.s.wallet.gems - was, id).toBe(B.collection.gems[parseItem(id).level - 1]); }
  });
  it("за новый уровень приходит от и до из balance.json, а не всегда одно и то же", () => {
    const [min, max] = B.levels.gems as [number, number], got = new Set<number>();
    for (let seed = 1; seed < 60; seed++) { const { g } = empty(seed), o = g.s.orders[0]!, was = g.s.wallet.gems; put(g, 0, o.items[0]!); o.xp = xpForLevel(1); expect(g.deliver(o.id)).toBe(true); got.add(g.s.wallet.gems - was); }
    expect([Math.min(...got), Math.max(...got)]).toEqual([min, max]);
  });
  it("новый уровень восстанавливает запас энергии и добавляет награду, а окно называет ровно то, что поместилось сверх запаса", () => {
    const { cap, hardCap } = B.energy;
    for (const had of [0, cap - 1, cap, hardCap - 5, hardCap]) {
      const { g } = empty(), o = g.s.orders[0]!; let told = -1; g.on((e: GameEvent) => { if (e.t === "level") told = e.energy; }); put(g, 0, o.items[0]!); o.xp = xpForLevel(1); g.s.wallet.energy = had;
      expect(g.deliver(o.id)).toBe(true); const now = Math.min(hardCap, Math.max(had, cap) + B.levels.energy); expect([g.s.wallet.energy, told], `было ${had}`).toEqual([now, now - Math.max(had, cap)]);
    }
  });
  it("первый уровень стоит xpBase опыта, каждый следующий — в xpGrowth раз дороже", () => {
    const { xpBase, xpGrowth, max } = B.levels; expect(xpForLevel(1)).toBe(xpBase);
    for (let l = 2; l < max; l++) expect(Math.abs(xpForLevel(l) - xpBase * xpGrowth ** (l - 1)), `уровень ${l}`).toBeLessThanOrEqual(1);
  });
  it("из сундука падает разное, а ящик следующего уровня чаще даёт предметы выше первого", () => {
    const seen = new Set<string>(); for (let seed = 1; seed < 30; seed++) { const { g } = empty(seed); put(g, 5, "chest:wood"); g.openChest(5); g.s.board.forEach((c) => c.p && seen.add(c.p.id)); }
    expect(seen.size).toBeGreaterThan(2);
    const { g } = empty(); put(g, 1, "gen:toolbox", { charges: 5 }); const p = g.s.board[1]!.p!, good = (lvl: number) => g.dropTable({ ...p, lvl }).filter((d) => parseItem(d.item).level > 1).reduce((a, d) => a + d.p, 0);
    for (let lvl = 2; lvl <= B.generatorLevels.max; lvl++) {
      expect(good(lvl), `уровень ${lvl}`).toBeGreaterThan(good(lvl - 1)); expect(g.dropTable({ ...p, lvl }).find((d) => d.item === "tools.3")?.p, `уровень ${lvl}: предмет третьего уровня`).toBeCloseTo((lvl - 1) * B.generatorLevels.shift[1]!);
    }
  });
  it("обычный предмет с пузырём не сливается: сначала пузырь выкупают", () => {
    const { g } = empty(); put(g, 4, "tools.4", { bubbleUntil: g.now + 60_000 }); put(g, 5, "tools.4");
    expect(g.drop(5, 4)).not.toBe("merge"); expect(g.drop(4, 5)).not.toBe("merge"); expect(g.s.board.filter((c) => c.p?.id === "tools.5")).toHaveLength(0);
  });
  it("набор новичка ждёт столько часов, сколько обещал, и новая пустая энергия срок не продлевает", () => {
    const { g, clock } = empty(), S = B.shop.products.starter!, all = S.offerHours! * 3600e3; put(g, 0, "gen:toolbox", { charges: 9 }); g.s.ftue = { step: 7, done: true }; clock.add(S.offerAfterHours! * 3600);
    const dry = () => { g.s.wallet.energy = 0; g.s.energyAt = clock.t; g.tapGenerator(0); };
    dry(); expect(g.starterLeft()).toBe(all); clock.add(20 * 3600); dry(); expect(g.starterLeft()).toBe(all - 20 * 3600e3);
    clock.add(-30 * 3600); g.tick(); expect(g.starterLeft(), "часы перевели назад — дольше обещанного набор не висит").toBeLessThanOrEqual(all); clock.add(30 * 3600);
    clock.add(all / 1000 + 1); expect(g.starterLeft()).toBe(0); dry(); expect(g.starterLeft(), "кончился — значит кончился").toBe(0);
  });
  it("кто играет только вечером, видит за вечер столько срочных заказов, сколько вмещают паузы между ними", () => {
    const U = B.orders.bonus, hours = 5, { g, clock } = game(7, new Clock(new Date(2027, 0, 4, 18).getTime())), days: number[] = []; g.s.manor.done.push("porch.steps"); g.s.ftue.done = true;
    for (let day = 0; day < 4; day++) {
      clock.t = new Date(2027, 0, 4 + day, 18).getTime(); let last = 0, n = 0;
      for (let t = 0; t <= hours * 3600; t += 60) { g.tick(); const o = g.s.orders.find((x) => x.slot === B.orders.slots); if (o && o.id !== last) { last = o.id; n++; } clock.add(60); }
      days.push(n);
    }
    expect(days).toEqual(days.map(() => Math.min(U.perDay, 1 + Math.floor((hours * 3600 - U.firstAfterSec) / U.minGapSec))));
  });
});

describe("перезапуск ничего не отнимает и не выдаёт второй раз", () => {
  it("купленное остаётся: энергия выше потолка и все ячейки хранилища", () => {
    const { g, clock } = empty(); g.s.wallet.energy = 60; expect(g.applyPurchase({ productId: "energy2", token: "e" })).toBe(true); g.s.wallet.coins = g.s.wallet.gems = 1e5; while (g.buySlot());
    const again = reopen(g, clock); expect(g.s.wallet.energy).toBe(60 + B.shop.products.energy2!.gives.energy!);
    expect([again.s.wallet, again.s.storage.slots]).toEqual([g.s.wallet, g.s.storage.slots]); expect(g.s.storage.slots).toBe(B.storage.max);
  });
  it("проданное в лавке не возвращается на полку, награда за альбом одна, ролик ускоряет ящик один раз за перезарядку", () => {
    const { g, clock } = empty(); g.s.wallet.coins = g.s.wallet.gems = 900; expect(g.buyOffer(0)).toBe(true); clear(g); g.s.pending = [];
    g.s.wallet.energy = 0; g.s.collection.found = [...everything]; expect(g.claimAlbum()).toBe(true); clear(g); g.s.pending = [];
    put(g, 30, "gen:toolbox", { charges: 1 }); g.s.wallet.energy = 9; g.tapGenerator(30); expect(g.speedup(30, "ad")).toBe(true); g.s.board[30]!.p!.readyAt = g.now + 600_000;
    const again = reopen(g, clock); again.s.wallet.energy = 0; expect([again.buyOffer(0), again.claimAlbum(), again.speedup(30, "ad")]).toEqual([false, false, false]);
  });
  it("сундук, который открывался, открывается дальше и поспевает в срок", () => {
    const { g, clock } = empty(), sec = B.chests.gold!.openSec; put(g, 5, "chest:gold"); expect(g.openChest(5)).toBe("started"); clock.add(sec / 3);
    const again = reopen(g, clock); expect(again.openChest(5)).toBe("waiting"); clock.add((sec * 2) / 3 + 1); expect(again.openChest(5)).toBe("opened");
  });
  it("выключенная музыка и отказ от «меньше движения» остаются", () => {
    const { g, clock } = empty(); Object.assign(g.s.settings, { music: false, reducedMotion: false }); expect(reopen(g, clock).s.settings).toMatchObject({ music: false, reducedMotion: false });
  });
  it("просмотренная сцена сохраняется сразу, а не со следующим ходом", () => {
    const { g } = empty(); let saved = 0; g.on((e: GameEvent) => { if (e.t === "saved") saved++; }); g.sceneSeen("porch.steps"); expect(saved).toBe(1);
  });
  it("полное поле и очередь подарков: ни один предмет не пропал и не удвоился", () => {
    const { g, clock } = empty(); for (let i = 0; i < CELLS; i++) put(g, i, "sea.7"); put(g, 31, "gen:toolbox", { charges: 5 }); put(g, 30, "chest:gold"); g.openChest(30); clock.add(B.chests.gold!.openSec + 1); expect(g.openChest(30)).toBe("opened");
    const ids = (x: Game) => [...x.s.board.flatMap((c) => c.p?.uid ?? []), ...x.s.pending.map((p) => p.uid)]; const all = ids(g); expect(new Set(all).size).toBe(all.length); expect(ids(reopen(g, clock))).toEqual(all);
  });
});

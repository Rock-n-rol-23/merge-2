import { balance as B, isChainItem, isChest, isGenerator, parseItem } from "../src/core/config";
import type { Game } from "../src/core/game";
import { CellState } from "../src/core/types";
import type { Clock } from "./helpers";

/**
 * Бот играет через публичные методы Game, как человек без покупок и рекламы:
 * сливает, сдаёт заказы, чинит, а без энергии ждёт до следующей сессии.
 */
export function playToEnd(g: Game, clock: Clock, opts = { maxDays: 60, sessionsPerDay: 4 }) {
  const start = clock.t;
  const perStars: Record<number, number> = {};
  let fullStuck = 0;
  while (g.nextTask()) {
    const day = (clock.t - start) / 86400e3;
    if (day > opts.maxDays) break;
    session(g, clock, () => { const c = g.chapter(); perStars[c] ??= day; });
    if (!g.nextTask()) break;
    clock.add((24 * 3600) / opts.sessionsPerDay);
    g.tick();
  }
  return { days: (clock.t - start) / 86400e3, done: g.s.manor.done.length, chapterStart: perStars, fullStuck };

  function session(g: Game, clock: Clock, mark: () => void) {
    g.claimBox(); g.claimCalendar();
    for (let guard = 0; guard < 6000; guard++) {
      mark();
      clock.add(1.2);
      const t = g.nextTask();
      if (t && g.canRepair() && g.repair(t.id)) continue;
      const ready = g.s.orders.find((o) => g.orderCells(o));
      if (ready && g.deliver(ready.id)) continue;
      const h = g.hint();
      if (h) { g.drop(h[0], h[1]); continue; }
      const board = g.s.board;
      const money = board.findIndex((c) => c.s === CellState.Open && c.p && isChainItem(c.p.id) && B.chains[parseItem(c.p.id).chain]!.collect);
      if (money >= 0 && g.collect(money)) continue;
      const chest = board.findIndex((c) => c.s === CellState.Open && c.p && isChest(c.p.id) && !(c.p.opensAt && c.p.opensAt > clock.t));
      if (chest >= 0 && ["opened", "started"].includes(g.openChest(chest))) continue;
      if (g.freeCell(31) < 0) { if (!makeRoom(g)) { fullStuck++; return; } continue; }
      if (g.s.pending.length && g.placePending()) continue;
      // Генератор цепочки, которую просит самый дешёвый заказ со звёздами.
      const need = [...g.s.orders].sort((a, b) => b.stars - a.stars).flatMap((o) => o.items)
        .filter((id) => !board.some((c) => c.s === CellState.Open && c.p?.id === id)).map((id) => parseItem(id).chain);
      const gens = board.map((c, i) => ({ p: c.p, i, s: c.s })).filter((x) => x.p && isGenerator(x.p.id) && !x.p.readyAt && x.p.charges);
      gens.sort((a, b) => rank(a.p!.id) - rank(b.p!.id));
      function rank(id: string) { const k = need.indexOf(B.generators[id.slice(4)]!.chain); return k < 0 ? 99 : k; }
      if (!gens.length || g.s.wallet.energy < 1) {
        if (g.s.wallet.energy < 1 && g.s.wallet.gems >= g.energyGemPrice() && g.s.daily.gemEnergyBuys < 1 && g.buyEnergy()) continue;
        return;
      }
      if (!g.tapGenerator(gens[0]!.i)) return;
    }
  }
}

function makeRoom(g: Game): boolean {
  const wanted = g.wanted();
  const items = g.s.board.map((c, i) => ({ i, c })).filter(({ c }) => c.s === CellState.Open && c.p && isChainItem(c.p.id) && !c.p.bubbleUntil)
    .sort((a, b) => parseItem(a.c.p!.id).level - parseItem(b.c.p!.id).level);
  const victim = items.find(({ c }) => !wanted.has(c.p!.id)) ?? items[0];
  if (!victim) return false;
  return g.store(victim.i) || g.sell(victim.i) || g.collect(victim.i);
}

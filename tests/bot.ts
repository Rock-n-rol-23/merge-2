import { balance as B, isChainItem, isChest, isGenerator, parseItem } from "../src/core/config";
import type { Game } from "../src/core/game";
import { CellState, type GameEvent, type Order } from "../src/core/types";
import type { Clock } from "./helpers";

/** Темп бота: одно действие занимает столько игровых секунд. */
export const ACTION_SEC = 1.2;

/** Метрики одного прохождения (MECH-05). Все числа считаются из публичного состояния игры и её событий. */
export interface BotMetrics {
  /** Мерджи + тапы + сдачи заказов до ремонта porch.steps. */
  actionsToFirstRepair: number;
  ordersToFirstRepair: number;
  /** То же до второго ремонта, porch.door (первый клиффхэнгер). */
  actionsToDoor: number;
  ordersToDoor: number;
  /** Больше всего обычных заказов сразу: до первого ремонта, после первого, после второго. */
  slotsStart: number;
  slotsAfterFirst: number;
  slotsAfterSecond: number;
  /** Меньше всего заказов на панели за всю игру: 0 значит, что панель пустела. */
  ordersMin: number;
  /** Первый сундук: сколько ремонтов сделано к этому моменту и сколько игровых секунд прошло; -1 — сундука не было. */
  firstChestRepairs: number;
  firstChestSec: number;
  sessions: number;
  /** Длина сессии в минутах: от входа до нулевой энергии, пустых генераторов или выхода. */
  sessionMedianMin: number;
  sessionShortestMin: number;
  sessionLongestMin: number;
  /** Доля времени сессий, когда все открытые генераторы на перезарядке. */
  noGeneratorShare: number;
  /** Сессии, которые оборвала перезарядка генераторов, хотя энергия ещё была. */
  sessionsEndedByRecharge: number;
  /** Сколько раз не было свободной клетки и пришлось освобождать место. */
  fullBoard: number;
  /** Поле полно, а убрать нечего: игрок застрял. */
  deadlocks: number;
  /** Продажи предметов, которые просит активный заказ. */
  soldWanted: number;
  /** Игровой день последнего ремонта. */
  finaleDay: number;
  /** Сколько дней подряд после финала у игрока есть выполнимая цель. */
  contentReserveDays: number;
  /** Сколько раз за день генератор готов, а энергии нет. */
  energyShortPerDay: number;
  /** Доля таких нехваток, когда заказ со звёздами можно собрать за одну порцию энергии за ролик. */
  nearGoalShare: number;
}

/**
 * Есть ли у игрока выполнимая цель. Сейчас цель одна — следующий ремонт, поэтому после финала
 * запас контента равен нулю. Новые цели после финала (MECH-03) добавляются сюда.
 */
export const hasGoal = (g: Game) => !!g.nextTask();

/**
 * Бот играет через публичные методы Game, как человек без покупок и рекламы:
 * сливает, сдаёт заказы, чинит, а без энергии ждёт до следующей сессии.
 */
export function playToEnd(g: Game, clock: Clock, opts = { maxDays: 60, sessionsPerDay: 4, reserveDays: 45 }) {
  const start = clock.t;
  const perStars: Record<number, number> = {};
  let fullStuck = 0;
  const sec = () => (clock.t - start) / 1000;
  const acts = () => g.s.stats.merges + g.s.stats.taps + g.s.stats.orders;
  const regular = () => g.s.orders.filter((o) => o.slot < B.orders.slots).length;
  const m: BotMetrics = {
    actionsToFirstRepair: -1, ordersToFirstRepair: -1, actionsToDoor: -1, ordersToDoor: -1,
    slotsStart: regular(), slotsAfterFirst: 0, slotsAfterSecond: 0, ordersMin: g.s.orders.length,
    firstChestRepairs: -1, firstChestSec: -1,
    sessions: 0, sessionMedianMin: 0, sessionShortestMin: 0, sessionLongestMin: 0,
    noGeneratorShare: 0, sessionsEndedByRecharge: 0, fullBoard: 0, deadlocks: 0, soldWanted: 0,
    finaleDay: -1, contentReserveDays: 0, energyShortPerDay: 0, nearGoalShare: 0,
  };
  const lengths: number[] = [];
  let noGenSec = 0, playSec = 0, shortages = 0, near = 0;
  const off = g.on((e: GameEvent) => {
    if (e.t === "task") {
      const n = g.s.manor.done.length;
      if (n === 1) { m.actionsToFirstRepair = acts(); m.ordersToFirstRepair = g.s.stats.orders; }
      if (n === 2) { m.actionsToDoor = acts(); m.ordersToDoor = g.s.stats.orders; }
      if (!g.nextTask()) m.finaleDay = sec() / 86400;
    }
    const chest = (e.t === "place" && isChest(e.piece.id)) || (e.t === "pending" && g.s.pending.some((p) => isChest(p.id)));
    if (chest && m.firstChestSec < 0) { m.firstChestSec = sec(); m.firstChestRepairs = g.s.manor.done.length; }
  });
  /** Что видит игрок перед очередным действием: сколько заказов на панели на этом этапе. */
  const look = () => {
    const n = regular(), done = g.s.manor.done.length;
    if (done === 0) m.slotsStart = Math.max(m.slotsStart, n);
    else if (done === 1) m.slotsAfterFirst = Math.max(m.slotsAfterFirst, n);
    else if (done === 2) m.slotsAfterSecond = Math.max(m.slotsAfterSecond, n);
    m.ordersMin = Math.min(m.ordersMin, g.s.orders.length);
  };
  const rest = () => { clock.add((24 * 3600) / opts.sessionsPerDay); g.tick(); };
  while (g.nextTask()) {
    const day = (clock.t - start) / 86400e3;
    if (day > opts.maxDays) break;
    session(day);
    if (!g.nextTask()) break;
    rest();
  }
  const days = (clock.t - start) / 86400e3;
  // Запас контента: играем дальше, пока есть цель. Сейчас после финала её нет, и цикл не начинается.
  for (; m.contentReserveDays < opts.reserveDays && hasGoal(g); m.contentReserveDays++) {
    for (let k = 0; k < opts.sessionsPerDay; k++) { rest(); session((clock.t - start) / 86400e3); }
  }
  off();
  lengths.sort((a, b) => a - b);
  m.sessions = lengths.length;
  m.sessionMedianMin = (lengths[lengths.length >> 1] ?? 0) / 60;
  m.sessionShortestMin = (lengths[0] ?? 0) / 60;
  m.sessionLongestMin = (lengths.at(-1) ?? 0) / 60;
  m.noGeneratorShare = playSec ? noGenSec / playSec : 0;
  m.deadlocks = fullStuck;
  m.energyShortPerDay = days ? shortages / days : 0;
  m.nearGoalShare = shortages ? near / shortages : 0;
  return { days, done: g.s.manor.done.length, chapterStart: perStars, fullStuck, metrics: m };

  function session(day: number) {
    const t0 = clock.t;
    const why = play(day);
    const len = (clock.t - t0) / 1000;
    lengths.push(len); playSec += len;
    if (why === "recharge") m.sessionsEndedByRecharge++;
  }
  /** Одна сессия. Возвращает причину выхода. */
  function play(day: number): "energy" | "recharge" | "stuck" | "other" {
    g.claimBox(); g.claimCalendar();
    for (let guard = 0; guard < 6000; guard++) {
      { const c = g.chapter(); perStars[c] ??= day; }
      clock.add(ACTION_SEC);
      look();
      const board = g.s.board;
      const open = board.filter((c) => c.s === CellState.Open && c.p && isGenerator(c.p.id));
      if (open.length && open.every((c) => c.p!.readyAt && c.p!.readyAt > clock.t)) noGenSec += ACTION_SEC;
      const t = g.nextTask();
      if (t && g.canRepair() && g.repair(t.id)) continue;
      const ready = g.s.orders.find((o) => g.orderCells(o));
      if (ready && g.deliver(ready.id)) continue;
      const h = g.hint();
      if (h) { g.drop(h[0], h[1]); continue; }
      const money = board.findIndex((c) => c.s === CellState.Open && c.p && isChainItem(c.p.id) && B.chains[parseItem(c.p.id).chain]!.collect);
      if (money >= 0 && g.collect(money)) continue;
      const chest = board.findIndex((c) => c.s === CellState.Open && c.p && isChest(c.p.id) && !(c.p.opensAt && c.p.opensAt > clock.t));
      if (chest >= 0 && ["opened", "started"].includes(g.openChest(chest))) continue;
      if (g.freeCell(31) < 0) {
        m.fullBoard++;
        const room = makeRoom(g);
        if (!room) { fullStuck++; return "stuck"; }
        if (room === "soldWanted") m.soldWanted++;
        continue;
      }
      if (g.s.pending.length && g.placePending()) continue;
      // Генератор цепочки, которую просит самый дешёвый заказ со звёздами.
      const need = [...g.s.orders].sort((a, b) => b.stars - a.stars).flatMap((o) => o.items)
        .filter((id) => !board.some((c) => c.s === CellState.Open && c.p?.id === id)).map((id) => parseItem(id).chain);
      const gens = board.map((c, i) => ({ p: c.p, i, s: c.s })).filter((x) => x.p && isGenerator(x.p.id) && !x.p.readyAt && x.p.charges);
      gens.sort((a, b) => rank(a.p!.id) - rank(b.p!.id));
      function rank(id: string) { const k = need.indexOf(B.generators[id.slice(4)]!.chain); return k < 0 ? 99 : k; }
      if (!gens.length || g.s.wallet.energy < 1) {
        const short = gens.length > 0;
        if (short) { shortages++; if (nearGoal(g)) near++; }
        if (g.s.wallet.energy < 1 && g.s.wallet.gems >= g.energyGemPrice() && g.s.daily.gemEnergyBuys < 1 && g.buyEnergy()) continue;
        return short ? "energy" : "recharge";
      }
      if (!g.tapGenerator(gens[0]!.i)) return "other";
    }
    return "other";
  }
}

/** Освободить клетку: убрать в хранилище, а если оно полно — продать. */
function makeRoom(g: Game): false | "stored" | "sold" | "soldWanted" | "collected" {
  const wanted = g.wanted();
  const items = g.s.board.map((c, i) => ({ i, c })).filter(({ c }) => c.s === CellState.Open && c.p && isChainItem(c.p.id) && !c.p.bubbleUntil)
    .sort((a, b) => parseItem(a.c.p!.id).level - parseItem(b.c.p!.id).level);
  const victim = items.find(({ c }) => !wanted.has(c.p!.id)) ?? items[0];
  if (!victim) return false;
  const needed = wanted.has(victim.c.p!.id);
  if (g.store(victim.i)) return "stored";
  if (g.sell(victim.i)) return needed ? "soldWanted" : "sold";
  return g.collect(victim.i) ? "collected" : false;
}

/**
 * Сколько предметов первого уровня не хватает до заказа (оценка). Предмет уровня n стоит 2^(n-1)
 * таких предметов; в счёт идут только предметы той же цепочки ниже нужного уровня.
 */
export function missingUnits(g: Game, o: Order): number {
  const open = g.s.board.filter((c) => c.s === CellState.Open && c.p && !c.p.bubbleUntil && isChainItem(c.p.id)).map((c) => c.p!.id);
  const left = [...open], needByChain = new Map<string, { units: number; top: number }>();
  for (const id of o.items) {
    const k = left.indexOf(id);
    if (k >= 0) { left.splice(k, 1); continue; }
    const { chain, level } = parseItem(id), n = needByChain.get(chain) ?? { units: 0, top: 0 };
    n.units += 2 ** (level - 1); n.top = Math.max(n.top, level);
    needByChain.set(chain, n);
  }
  let miss = 0;
  for (const [chain, n] of needByChain) {
    const have = left.map(parseItem).filter((x) => x.chain === chain && x.level < n.top).reduce((a, x) => a + 2 ** (x.level - 1), 0);
    miss += Math.max(0, n.units - have);
  }
  return miss;
}
/** Цель близко: заказ со звёздами собирается за одну порцию энергии за ролик. */
function nearGoal(g: Game): boolean {
  return g.s.orders.some((o) => o.stars > 0 && missingUnits(g, o) <= B.energy.rewardedAmount);
}

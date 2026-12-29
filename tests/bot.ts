import { balance as B, isChainItem, isChest, isGenerator, parseItem } from "../src/core/config";
import { Game } from "../src/core/game";
import { CellState, type GameEvent, type Order } from "../src/core/types";
import type { Clock } from "./helpers";

/** Темп бота: одно действие занимает столько игровых секунд. */
export const ACTION_SEC = 1.2;
/** Сколько игровых дней бот играет после финала, когда считает запас контента (MECH-03). */
export const RESERVE_DAYS = 30;
/** За сколько первых дней считается доход. До финала проходит от трёх до десяти дней, и среднее за такой срок гуляло бы сильнее. */
export const INCOME_DAYS = 7;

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
  /** Запас контента: сколько дней после финала (из reserveDays сыгранных) выполнена хотя бы одна цель. */
  contentReserveDays: number;
  /** Сколько дней после финала сыграно. */
  reservePlayedDays: number;
  /** Заказов гостей сдано после финала. */
  guestOrders: number;
  /** Уровень гостеприимства к концу игры. */
  guestLevel: number;
  /** Самый долгий перерыв между уровнями гостеприимства, дней. */
  guestGapDays: number;
  /** Гонок закончено за всю игру и сколько раз игрок занял каждое место (с первого). */
  races: number;
  racePlaces: number[];
  /** Наград альбома забрано: цепочки и весь альбом. */
  albumChains: number;
  albumDone: boolean;
  /** После финала: сколько раз не было свободной клетки и сколько раз продано нужное заказу. */
  reserveFullBoard: number;
  reserveSoldWanted: number;
  /** Сколько раз за день генератор готов, а энергии нет. */
  energyShortPerDay: number;
  /** Доля таких нехваток, когда заказ со звёздами можно собрать за одну порцию энергии за ролик. */
  nearGoalShare: number;
  /** За первую неделю: сколько монет в день приносят заказы и сколько раз в день на заработанные кристаллы можно купить энергию. */
  orderCoinsPerDay: number;
  energyBuysPerDay: number;
}

/**
 * Есть ли у игрока выполнимая цель: следующий ремонт, а после финала — заказы гостей маяка,
 * уровни гостеприимства, гонка и альбом (MECH-03).
 */
export const hasGoal = (g: Game) => !!g.nextTask() || g.guestsOpen();
/**
 * Цель выполнена: сдан заказ гостей, взят уровень гостеприимства, выполнено задание дня,
 * получена награда альбома или гонки. По этим событиям считается запас контента.
 */
export const isGoal = (e: GameEvent) =>
  (e.t === "order" && !!e.order.lights) || e.t === "guests" || e.t === "album" || (e.t === "race" && e.phase === "claim" && !!e.reward) ||
  (e.t === "toast" && e.key === "toast.dailyDone");

/**
 * Бот играет через публичные методы Game, как человек без покупок и рекламы:
 * сливает, сдаёт заказы, чинит, а без энергии ждёт до следующей сессии.
 */
export function playToEnd(g: Game, clock: Clock, opts = { maxDays: 60, sessionsPerDay: 4, reserveDays: 0 }) {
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
    reservePlayedDays: 0, guestOrders: 0, guestLevel: 0, guestGapDays: 0, races: 0, racePlaces: B.race.rivals.map(() => 0).concat(0),
    albumChains: 0, albumDone: false, reserveFullBoard: 0, reserveSoldWanted: 0,
    orderCoinsPerDay: 0, energyBuysPerDay: 0,
  };
  const lengths: number[] = [];
  let noGenSec = 0, playSec = 0, shortages = 0, near = 0;
  /** Монеты за заказы и все кристаллы за первые INCOME_DAYS дней. */
  let coins = 0, gems = 0;
  /** Целей выполнено за текущий день после финала и когда взят прошлый уровень гостеприимства. */
  let goals = 0, levelAt = -1;
  /** Идёт игра после финала: прежние метрики считаются только до него, чтобы сравниваться с базой. */
  let after = false;
  const off = g.on((e: GameEvent) => {
    if (isGoal(e)) goals++;
    if (e.t === "order" && e.order.lights) m.guestOrders++;
    if (e.t === "guests") { if (levelAt >= 0) m.guestGapDays = Math.max(m.guestGapDays, (sec() - levelAt) / 86400); levelAt = sec(); }
    if (e.t === "race" && e.phase === "claim") { m.races++; m.racePlaces[e.place! - 1]!++; }
    if (e.t === "album") { if (e.chain) m.albumChains++; else m.albumDone = true; }
    if (e.t === "wallet" && e.delta > 0 && sec() < INCOME_DAYS * 86400) { if (e.cur === "gems") gems += e.delta; else if (e.cur === "coins" && e.reason === "order") coins += e.delta; }
    if (e.t === "task") {
      const n = g.s.manor.done.length;
      if (n === 1) { m.actionsToFirstRepair = acts(); m.ordersToFirstRepair = g.s.stats.orders; }
      if (n === 2) { m.actionsToDoor = acts(); m.ordersToDoor = g.s.stats.orders; }
      if (!g.nextTask()) m.finaleDay = sec() / 86400;
    }
    const chest = (e.t === "place" && isChest(e.piece.id)) || (e.t === "pending" && g.s.pending.some((p) => isChest(p.id)));
    if (chest && m.firstChestSec < 0) { m.firstChestSec = sec(); m.firstChestRepairs = g.s.manor.done.length; }
  });
  /**
   * Поле перед очередным действием, по номеру вида фишки (kindOf): сколько таких на открытых клетках без пузырей,
   * сколько под паутиной, лежит ли такая на открытой клетке вообще (вместе с пузырями).
   */
  const have = new Uint8Array(KINDS), webs = new Uint8Array(KINDS), shown = new Uint8Array(KINDS);
  /** Что ещё видно на поле: монета или кристалл, сундук, который можно открыть, свободная клетка, пара для слияния, готовые генераторы. */
  let money = -1, chest = -1, free = false, twins = false, noGen = false;
  /** Готовые генераторы в порядке клеток: клетка и вид. */
  const genAt: number[] = [], genKind: number[] = [];
  /** Вид фишки по её uid: id фишки не меняется, а искать его в таблице на каждой клетке дорого. 0 — ещё не знаем. */
  const seenKind = new Uint8Array(1 << 17);
  /**
   * Один проход по полю вместо десятка отдельных: бот смотрит на поле перед каждым действием, и от этого зависит
   * время всего прогона. Решения те же, что при отдельных проходах. После вызова игры, который не стал действием
   * (заказ успел истечь, сундук занят), время в игре уже прошло — поле осматривается заново.
   */
  const scan = () => {
    const board = g.s.board, now = clock.t;
    let genOpen = 0, genBusy = 0;
    money = chest = -1; free = twins = false; genAt.length = genKind.length = 0;
    have.fill(0); webs.fill(0); shown.fill(0);
    for (let i = 0; i < board.length; i++) {
      const c = board[i]!, p = c.p, st = c.s;
      if (!p) { free ||= st === OPEN; continue; }
      let k = seenKind[p.uid] ?? 0;
      if (k) k--; else { k = kindOf(p.id); if (p.uid < seenKind.length) seenKind[p.uid] = k + 1; }
      const what = WHAT[k]!;
      // Пара для слияния — две одинаковые фишки без пузыря, одна на открытой клетке, вторая на открытой или под паутиной.
      if (!p.bubbleUntil && (st === OPEN || st === WEB)) {
        if (st === OPEN) have[k]!++; else webs[k]!++;
        if (MERGES[k] && have[k]! > 0 && have[k]! + webs[k]! > 1) twins = true;
      }
      if (what === GEN) {
        if (st === OPEN) { genOpen++; if (p.readyAt && p.readyAt > now) genBusy++; }
        if (!p.readyAt && p.charges) { genAt.push(i); genKind.push(k); }
        continue;
      }
      if (st !== OPEN) continue;
      shown[k] = 1;
      if (what === CHEST) { if (chest < 0 && !(p.opensAt && p.opensAt > now)) chest = i; } else if (money < 0 && what === MONEY) money = i;
    }
    noGen = genOpen > 0 && genBusy === genOpen;
  };
  /** Заказ собран: каждого предмета хватает. То же самое считает g.orderCells(), только заново обходя поле. */
  const collected = (o: Order) => {
    for (let k = 0; k < o.items.length; k++) {
      let n = 1;
      for (let j = 0; j < k; j++) if (o.items[j] === o.items[k]) n++;
      if (have[kindOf(o.items[k]!)]! < n) return false;
    }
    return true;
  };
  /** Что видит игрок перед очередным действием: сколько заказов на панели на этом этапе. */
  const look = () => {
    const done = g.s.manor.done.length;
    if (done === 0) m.slotsStart = Math.max(m.slotsStart, regular());
    else if (done === 1) m.slotsAfterFirst = Math.max(m.slotsAfterFirst, regular());
    else if (done === 2) m.slotsAfterSecond = Math.max(m.slotsAfterSecond, regular());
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
  // Запас контента: после финала играем ещё reserveDays дней тем же темпом и считаем дни,
  // в которые выполнена хотя бы одна цель. Нет цели — дальше играть незачем, счёт останавливается.
  after = true;
  if (!g.nextTask()) for (levelAt = sec(); m.reservePlayedDays < opts.reserveDays && hasGoal(g); m.reservePlayedDays++) {
    goals = 0;
    for (let k = 0; k < opts.sessionsPerDay; k++) { rest(); session((clock.t - start) / 86400e3); }
    if (goals) m.contentReserveDays++;
  }
  m.guestLevel = g.s.guests.level;
  // Последний уровень взят давно: перерыв длится до сих пор.
  if (m.reservePlayedDays) m.guestGapDays = Math.max(m.guestGapDays, (sec() - levelAt) / 86400);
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
  const week = Math.min(INCOME_DAYS, sec() / 86400) || 1; // 1 — бот не сыграл ни дня: делить не на что
  m.orderCoinsPerDay = coins / week;
  m.energyBuysPerDay = energyBuys(gems / week, clock);
  return { days, done: g.s.manor.done.length, chapterStart: perStars, fullStuck, metrics: m };

  function session(day: number) {
    const t0 = clock.t;
    const why = play(day);
    const len = (clock.t - t0) / 1000;
    if (after) return;
    lengths.push(len); playSec += len;
    if (why === "recharge") m.sessionsEndedByRecharge++;
  }
  /** Одна сессия. Возвращает причину выхода. */
  function play(day: number): "energy" | "recharge" | "stuck" | "other" {
    g.claimBox(); g.claimCalendar();
    // Награды альбома и итог гонки игрок забирает, как только заходит.
    for (const chain of g.albumChains()) g.claimChain(chain);
    g.claimAlbum(); g.claimRace();
    for (let guard = 0; guard < 6000; guard++) {
      { const c = g.chapter(); if (perStars[c] === undefined) perStars[c] = day; }
      clock.add(ACTION_SEC);
      look();
      scan();
      if (!after && noGen) noGenSec += ACTION_SEC;
      const t = g.nextTask();
      if (t && g.canRepair() && g.repair(t.id)) continue;
      // После финала огоньки идут на уровни гостеприимства.
      if (!t && g.canWelcomeGuests() && g.welcomeGuests()) continue;
      const ready = g.s.orders.find(collected);
      if (ready) { if (g.deliver(ready.id)) continue; scan(); }
      // Если пары одинаковых фишек нет, g.hint() вернул бы null: звать его незачем.
      const h = twins ? g.hint() : null;
      if (h) { g.drop(h[0], h[1]); continue; }
      if (money >= 0 && g.collect(money)) continue;
      if (chest >= 0) { if (["opened", "started"].includes(g.openChest(chest))) continue; scan(); }
      if (!free) {
        if (after) m.reserveFullBoard++; else m.fullBoard++;
        const room = makeRoom(g);
        if (!room) { fullStuck++; return "stuck"; }
        if (room === "soldWanted") { if (after) m.reserveSoldWanted++; else m.soldWanted++; }
        continue;
      }
      if (g.s.pending.length && g.placePending()) continue;
      // Генератор цепочки, которую просит самый дешёвый заказ со звёздами (после финала — с огоньками):
      // заказы по порядку важности, их предметы, которых на поле ещё нет, и первый генератор нужной цепочки.
      need.length = 0;
      for (const o of g.s.orders.slice().sort(byWorth)) for (const id of o.items) { const k = kindOf(id); if (!shown[k]) need.push(CHAIN[k]!); }
      let gen = -1, rank = Infinity;
      for (let n = 0; n < genAt.length; n++) {
        const at = need.indexOf(CHAIN[genKind[n]!]!), r = at < 0 ? 99 : at;
        if (r < rank) { rank = r; gen = genAt[n]!; }
      }
      if (gen < 0 || g.s.wallet.energy < 1) {
        const short = gen >= 0;
        if (short && !after) { shortages++; if (nearGoal(g)) near++; }
        if (g.s.wallet.energy < 1 && g.s.wallet.gems >= g.energyGemPrice() && g.s.daily.gemEnergyBuys < 1 && g.buyEnergy()) continue;
        return short ? "energy" : "recharge";
      }
      if (!g.tapGenerator(gen)) return "other";
    }
    return "other";
  }
}

/**
 * Виды фишек по номерам: бот смотрит на всё поле перед каждым действием, и разбирать строку id каждый раз дорого.
 * По каждому id один раз запоминается, что это (генератор, сундук, монета или кристалл, предмет) и какой цепочки.
 */
const ITEM = 0, GEN = 1, CHEST = 2, MONEY = 3, KINDS = 255;
/** Цепочки предметов, которых ждут заказы и которых на поле ещё нет: заполняется перед каждым нажатием на генератор. */
const need: string[] = [];
/** Порядок заказов для бота: сначала со звёздами, после финала — сначала те, что проще. */
const byWorth = (a: Order, b: Order) => b.stars - a.stars || (a.lights ?? 0) - (b.lights ?? 0);
const OPEN = CellState.Open, WEB = CellState.Web;
/** По номеру вида: что это, какой цепочки и сливается ли (сундуки и верх цепочки — нет). */
const KIND = new Map<string, number>(), WHAT: number[] = [], CHAIN: string[] = [], MERGES: boolean[] = [];
function kindOf(id: string): number {
  let k = KIND.get(id);
  if (k !== undefined) return k;
  KIND.set(id, (k = WHAT.length));
  if (k >= KINDS) throw new Error("бот: видов фишек больше, чем места в счётчиках");
  const chain = isGenerator(id) ? B.generators[id.slice(4)]!.chain : isChest(id) ? "" : parseItem(id).chain;
  CHAIN.push(chain);
  WHAT.push(isGenerator(id) ? GEN : isChest(id) ? CHEST : B.chains[chain]!.collect ? MONEY : ITEM);
  MERGES.push(isGenerator(id) || (!isChest(id) && parseItem(id).level < B.chains[chain]!.levels));
  return k;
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
/**
 * Сколько раз за день можно купить энергию на столько кристаллов. Покупки настоящие, в отдельной игре: цена растёт
 * с каждой. Та, на которую не хватило, считается долей, чтобы число не прыгало из-за одного кристалла.
 */
function energyBuys(gems: number, clock: Clock): number {
  const g = new Game(null, clock.now), w = g.s.wallet;
  w.gems = gems; w.energy = 0;
  let n = 0;
  for (; n < 100 && g.buyEnergy(); n++) w.energy = 0;
  return n + w.gems / g.energyGemPrice();
}
/** Цель близко: заказ со звёздами (после финала — с огоньками) собирается за одну порцию энергии за ролик. */
function nearGoal(g: Game): boolean {
  return g.s.orders.some((o) => (o.stars > 0 || !!o.lights) && missingUnits(g, o) <= B.energy.rewardedAmount);
}

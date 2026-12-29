import { TASKS, balance as B, isChainItem, isChest, isGenerator, isKnownPiece } from "./config";
import { SAVE_VERSION, createSave, dayKey } from "./game";
import { CELLS, CellState, type Cell, type CharacterId, type DailyTaskState, type Difficulty, type Order, type Piece, type Purchase, type RaceRival, type SaveData, type ShopOffer } from "./types";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const num = (x: unknown, def: number, min = 0, max = 1e9) =>
  typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def;
const int = (x: unknown, def: number, min = 0, max = 1e9) => Math.floor(num(x, def, min, max));
/** Номер предмета или заказа: целый, с единицы. Любой другой — 0, такому номер выдаётся заново. */
const serial = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 && x < 1e9 ? x : 0);
/** Номера не повторяются: по ним экран находит картинку предмета, а нажатие — заказ. Возвращает последний выданный. */
function renumber<K extends string>(list: Record<K, number>[], key: K, last: number): number {
  const used = new Set([0]);
  last = Math.max(last, ...list.map((x) => x[key]));
  for (const x of list) { if (used.has(x[key])) x[key] = ++last; used.add(x[key]); }
  return last;
}
const strings = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === "string"))] : []);

/**
 * Срок из сохранения — не дальше, чем велит balance.json, считая от последнего входа. Иначе с битым временем пустой ящик
 * не наполнился бы никогда. Минута сверху — запас на то, что срок ставится чуть позже отметки входа.
 */
const until = (x: unknown, seen: number, sec: number) => Math.min(num(x, 0, 0, Number.MAX_SAFE_INTEGER), seen + (sec + 60) * 1000);

function piece(x: unknown, seen: number): Piece | null {
  if (!isObj(x) || !isKnownPiece(x.id)) return null;
  const p: Piece = { uid: serial(x.uid), id: x.id };
  if (isGenerator(p.id)) {
    p.lvl = Math.round(num(x.lvl, 1, 1, B.generatorLevels.max));
    p.charges = Math.round(num(x.charges, 0, 0, 200));
    if (x.adUsed === true) p.adUsed = true;
  }
  const longest = { readyAt: B.generators[p.id.slice(4)]?.rechargeSec, opensAt: B.chests[p.id.slice(6)]?.openSec, bubbleUntil: B.bubble.lifeSec };
  for (const k of ["readyAt", "opensAt", "bubbleUntil"] as const) { const sec = longest[k], t = sec === undefined ? 0 : until(x[k], seen, sec); if (t) p[k] = t; }
  // Пустой генератор без срока перезарядки не ожил бы никогда: пусть наполнится сразу.
  if (isGenerator(p.id) && !p.charges && !p.readyAt) p.readyAt = 1;
  return p;
}

/**
 * Сохранение приходит из localStorage или облака, поэтому ему не доверяем:
 * чужие предметы, NaN и пропавшие поля чинятся, непригодное целиком — null.
 */
export function sanitizeSave(raw: unknown, now: number): SaveData | null {
  if (!isObj(raw) || typeof raw.v !== "number" || raw.v > SAVE_VERSION) return null;
  if (!Array.isArray(raw.board) || raw.board.length !== CELLS) return null;
  const d = createSave(now, 1);
  const s: SaveData = { ...d };
  const T = Number.MAX_SAFE_INTEGER;
  s.savedAt = num(raw.savedAt, 0, 0, T);
  s.seed = num(raw.seed, 1, 0, 4294967295) >>> 0;
  const seen = s.lastSeenAt = num(raw.lastSeenAt, now, 0, T);
  s.energyAt = Math.min(num(raw.energyAt, now, 0, T), seen + 60_000);
  s.orderCycle = int(raw.orderCycle, 0);
  const pl = isObj(raw.player) ? raw.player : {};
  s.player = { level: Math.round(num(pl.level, 1, 1, B.levels.max)), xp: num(pl.xp, 0) };
  const w = isObj(raw.wallet) ? raw.wallet : {};
  s.wallet = {
    energy: Math.floor(num(w.energy, B.energy.cap, 0, 100000)), coins: Math.floor(num(w.coins, 0)),
    gems: Math.floor(num(w.gems, 0)), stars: Math.floor(num(w.stars, 0)),
    // В сохранениях до 0.2.0 огоньков нет: начинаем с нуля.
    lights: Math.floor(num(w.lights, 0)),
  };
  // Ремонт идёт строго по порядку: берём непрерывное начало списка.
  const done = strings(isObj(raw.manor) ? raw.manor.done : []);
  s.manor = { done: [] };
  for (const t of TASKS) { if (!done.includes(t.id)) break; s.manor.done.push(t.id); }
  s.board = raw.board.map((c, i): Cell => {
    if (!isObj(c)) return { s: CellState.Open, p: null };
    const p = piece(c.p, seen);
    // Ящик, из которого достают предметы, всегда стоит открыто: под паутиной до него не добраться, а новый игра не выдаст.
    const st = p && isGenerator(p.id) ? CellState.Open : ([0, 1, 2, 3] as const).find((v) => v === c.s) ?? CellState.Open;
    const cell: Cell = { s: st, p };
    if (st === CellState.Locked) {
      // Зона клетки известна из balance.json, а не из сохранения. Её ремонт уже сделан или зоны здесь нет — клетка
      // не открылась бы никогда, поэтому открывается сразу.
      const z = Number(ZONES[i]), key = B.board.zoneUnlocks[z];
      cell.zs = c.zs === 1 && p ? 1 : 2; // паутина без предмета не открылась бы никогда и после ремонта
      if (key && !s.manor.done.includes(key)) cell.z = z; else { cell.s = key ? cell.zs : CellState.Open; delete cell.zs; }
    }
    // Паутина без предмета не открылась бы никогда.
    if (cell.s === CellState.Web && !p) cell.s = CellState.Open;
    return cell;
  });
  const st = isObj(raw.storage) ? raw.storage : {};
  s.storage = {
    slots: Math.round(num(st.slots, B.storage.start, B.storage.start, B.storage.max)),
    items: (Array.isArray(st.items) ? st.items : []).map((x) => piece(x, seen)).filter((p): p is Piece => !!p),
  };
  s.pending = (Array.isArray(raw.pending) ? raw.pending : []).map((x) => piece(x, seen)).filter((p): p is Piece => !!p);
  // Место на панели у каждого заказа своё; последнее — для срочного. На место негодного заказа придёт новый.
  const slots = Array.from({ length: B.orders.slots + 1 }, (_, i) => i);
  s.orders = (Array.isArray(raw.orders) ? raw.orders : []).filter((o): o is Order & Record<string, unknown> => {
    if (!isObj(o) || !Array.isArray(o.items) || !o.items.length || !o.items.every((x) => isKnownPiece(x) && isChainItem(x))) return false;
    const at = slots.indexOf(o.slot as number);
    if (at >= 0) slots.splice(at, 1);
    return at >= 0;
  }).map((o) => {
    const out = { ...o, id: serial(o.id), coins: num(o.coins, 5), xp: num(o.xp, 4), stars: num(o.stars, 0, 0, 10) };
    // По сложности считаются огоньки и очки гонки: неизвестная сложность — простая.
    if (!DIFFS.includes(o.diff)) out.diff = "easy";
    if (!WHO.includes(o.who)) out.who = "alice";
    const lights = Math.floor(num(o.lights, 0, 0, 10));
    if (lights > 0) out.lights = lights; else delete out.lights;
    if (o.expiresAt !== undefined) out.expiresAt = until(o.expiresAt, seen, B.orders.bonus.lifeSec);
    return out;
  });
  s.story = { seen: strings(isObj(raw.story) ? raw.story.seen : []) };
  const col = isObj(raw.collection) ? raw.collection : {};
  s.collection = {
    found: strings(col.found).filter(isKnownPiece), claimed: strings(col.claimed).filter(isKnownPiece),
    chains: strings(col.chains).filter((c) => c in B.chains), album: col.album === true,
  };
  s.guests = { level: Math.round(num(isObj(raw.guests) ? raw.guests.level : 0, 0, 0, 1e6)) };
  s.race = race(raw.race, d.race, seen);
  for (const k of ["daily", "calendar", "ftue", "purchases", "stats", "settings"] as const) {
    const src = raw[k];
    if (isObj(src)) Object.assign(s[k], pickKnown(src, d[k] as unknown as Record<string, unknown>, k === "settings"));
  }
  // Обучение кончается вторым ремонтом. С испорченной отметкой оно шло бы вечно: без лавки, гонок и срочных заказов.
  // Кто ни разу не нажал на ящик с инструментами, доучивается: подсказка про ящик ему ещё нужна.
  // Шаг дальше последнего — тоже порча: настоящий шаг правила посчитают сами после первого же действия.
  if (s.manor.done.length >= 2 && s.stats.taps > 0) s.ftue.done = true;
  if (!s.ftue.done && s.ftue.step > 6) s.ftue.step = 0;
  // Сохранение старше счётчиков паутины и ящиков: после обучения первое открытие края уже было, акцент не повторяем.
  const old = isObj(raw.stats) ? raw.stats : {};
  if (s.ftue.done) for (const k of ["webs", "crates"] as const) if (typeof old[k] !== "number") s.stats[k] = 1;
  s.purchases.log = (s.purchases.log as unknown[]).filter((x): x is Purchase & Record<string, unknown> =>
    isObj(x) && typeof x.token === "string" && typeof x.productId === "string" && !!B.shop.products[x.productId])
    .map((x) => ({ productId: x.productId, token: x.token }));
  // Что записано в журнале, то куплено, даже если отметки испорчены: второй раз не выдаём, купленное не отбираем.
  s.purchases.processed = strings([...s.purchases.processed, ...s.purchases.log.map((x) => x.token)]);
  s.purchases.noAds ||= s.purchases.log.length > 0;
  s.purchases.starter ||= s.purchases.log.some((x) => x.productId === "starter");
  // День из будущего или не дата вовсе закрыл бы подарки навсегда: такая отметка снимается. Завтрашний день — не порча:
  // игрок улетел на запад, и его «сегодня» там ещё не наступило. Второй подарок за ту же дату не выдаётся.
  const latest = dayKey(Math.min(Math.max(now, seen) + 86_400_000, 8e15)), day = (x: string) => (/^\d{4}-\d\d-\d\d$/.test(x) && x <= latest ? x : "");
  s.daily.day = day(s.daily.day); s.calendar.lastDay = day(s.calendar.lastDay);
  s.daily.nextBonusAt = until(s.daily.nextBonusAt, seen, Math.max(B.orders.bonus.minGapSec, B.orders.bonus.firstAfterSec));
  s.purchases.starterOfferAt = Math.min(s.purchases.starterOfferAt, seen + 60_000);
  // Задания дня и предложения лавки: испорченная строка пропадает до завтра, остальные работают.
  s.daily.tasks = (s.daily.tasks as unknown[]).filter((x): x is DailyTaskState & Record<string, unknown> => isObj(x) && DAILY.has(x.id as string))
    .map((x) => ({ id: x.id, goal: num(x.goal, 1, 1), progress: num(x.progress, 0), done: x.done === true }));
  s.daily.offers = (s.daily.offers as unknown[]).filter((x): x is ShopOffer & Record<string, unknown> => isObj(x) && isKnownPiece(x.item) && num(x.price, 0) > 0 && (x.cur === "coins" || x.cur === "gems"))
    .map((x) => ({ item: x.item, cur: x.cur, price: x.price, sold: x.sold === true }));
  s.calendar.claimed = Math.round(num(s.calendar.claimed, 0, 0, B.calendar.length));
  // Сохранение до счётчика открытых сундуков: считаем его по тому, что игрок точно получил.
  if (!isObj(raw.stats) || typeof raw.stats.chests !== "number") s.stats.chests = openedChests(s);
  s.uidSeq = renumber([...s.board.map((c) => c.p), ...s.storage.items, ...s.pending].filter((p): p is Piece => !!p), "uid", int(raw.uidSeq, 0));
  s.orderSeq = renumber(s.orders, "id", int(raw.orderSeq, 0));
  return s;
}

/**
 * Сколько сундуков игрок уже открыл, если счётчика в сохранении ещё нет. Сундуки дают награды за главы,
 * подарки недели и покупки; те, что не лежат на поле, в хранилище или в очереди подарков, открыты.
 * Оценка снизу: открывшему сундук подсказка «как открыть» больше не приходит, остальным придёт.
 */
function openedChests(s: SaveData): number {
  const done = new Set(s.manor.done);
  const got = B.chapters.filter((c) => c.reward.chest && TASKS.filter((t) => t.chapter === c.id).every((t) => done.has(t.id))).length
    + B.calendar.slice(0, s.calendar.claimed).filter((r) => r.chest).length
    + s.purchases.log.filter((p) => B.shop.products[p.productId]?.gives.chest).length;
  const left = [...s.board.map((c) => c.p), ...s.storage.items, ...s.pending].filter((p) => p && isChest(p.id)).length;
  return Math.max(0, got - left);
}

/** Поле из balance.json одной строкой: цифра — номер зоны, в которой лежит клетка. */
const ZONES = B.board.map.join("");
const DIFFS: readonly Difficulty[] = ["easy", "medium", "hard"];
const WHO: readonly CharacterId[] = ["alice", "mark", "vera", "gleb"];
/** Все задания дня: и обычные, и те, что заменяют их после финала. */
const DAILY = new Set([...B.dailyTasks.pool, ...Object.values(B.dailyTasks.afterFinale)].map((d) => d.id));

/** Гонка из сохранения. Нет её (сохранение до 0.2.0) или она битая — гонок ещё не было, первая начнётся сама. */
function race(x: unknown, def: SaveData["race"], seen: number): SaveData["race"] {
  if (!isObj(x)) return def;
  // Начаться позже, чем игру видели в последний раз, гонка не могла, а длится она и ждёт следующую не дольше, чем
  // велит balance.json. Иначе с битым временем она шла бы вечно или больше никогда не началась.
  const T = Number.MAX_SAFE_INTEGER, HOUR = 3600e3, n = Math.round(num(x.n, 0)), startAt = Math.min(num(x.startAt, 0, 0, T), seen);
  const endAt = Math.min(num(x.endAt, 0, 0, T), startAt + B.race.hours * HOUR), nextAt = Math.min(num(x.nextAt, 0, 0, T), startAt + B.race.everyDays * 24 * HOUR);
  const rivals = (Array.isArray(x.rivals) ? x.rivals : []).filter(isObj).map((r): RaceRival => ({
    id: typeof r.id === "string" ? r.id : "", power: num(r.power, 1, 0, 2), lead: Math.round(num(r.lead, 1, 0, 100)), pts: Math.floor(num(r.pts, 0)),
  })).filter((r, i, all) => B.race.rivals.includes(r.id) && all.findIndex((q) => q.id === r.id) === i);
  if (n < 1 || !rivals.length || endAt <= startAt) return def;
  return {
    n, startAt, endAt, nextAt, par: num(x.par, B.race.par.first, 0, 1e6),
    points: Math.floor(num(x.points, 0)), rivals, claimed: x.claimed === true,
  };
}

/** Копирует только известные поля с совпадающим типом. Числа здесь — счётчики и сроки: целые и не меньше нуля. */
function pickKnown(src: Record<string, unknown>, def: Record<string, unknown>, extra: boolean) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k in def) {
      if (typeof v === typeof def[k] && Array.isArray(v) === Array.isArray(def[k]) && !(typeof v === "number" && !Number.isFinite(v))) out[k] = typeof v === "number" ? Math.max(0, Math.floor(v)) : v;
    } else if (extra && ((k === "lang" && (v === "ru" || v === "en")) || (k === "reducedMotion" && typeof v === "boolean"))) out[k] = v;
  }
  return out;
}

/** Оплаченное не пропадает: чего в победившей копии нет, то доначисляем. */
function carry(s: SaveData, p: Purchase) {
  const give = B.shop.products[p.productId]?.gives;
  if (!give || s.purchases.processed.includes(p.token)) return;
  s.purchases.processed.push(p.token); s.purchases.log.push(p);
  s.wallet.energy += give.energy ?? 0; s.wallet.coins += give.coins ?? 0; s.wallet.gems += give.gems ?? 0;
  if (give.chest) s.pending.push({ uid: ++s.uidSeq, id: `chest:${give.chest}` });
}

/** Сколько сыграно: слияния, нажатия на ящики и сданные заказы. */
const played = (s: SaveData) => s.stats.merges + s.stats.taps + s.stats.orders;
/** Все крупные ходы: сыгранное, ремонты и гостеприимство. */
const moves = (s: SaveData) => played(s) + s.manor.done.length + s.guests.level;
/** Насколько далеко ушла копия: ремонты, уровень, гостеприимство, сыгранное, время последнего хода. Сравнивается слева направо. */
export type Rank = readonly number[];
export const rankOf = (s: SaveData): Rank => [s.manor.done.length, s.player.level, s.guests.level, played(s), s.savedAt];
const ahead = (a: Rank, b: Rank): number => { const i = a.findIndex((v, k) => v !== b[k]); return i < 0 ? 0 : a[i]! - b[i]!; };

/**
 * Конфликт копий. Ремонты, уровень, гостеприимство и счётчики ходов в одной игре только растут, поэтому у более
 * поздней копии их не меньше. Если меньше — это другая, начатая заново игра (сбой облака, новое устройство), и
 * сравнение по одному времени стёрло бы настоящий прогресс. Ходы стоят раньше времени: облако может ответить, когда
 * игрок уже нажал что-то в старой копии. При равенстве — та, где последний ход позже.
 *
 * base — какой была игра a до паузы, пока её не трогали. Копия b ушла дальше неё — значит, играли на другом устройстве, и
 * тогда важнее, где с тех пор сделано больше: один ремонт в проснувшейся копии не должен стереть вечер на телефоне.
 */
export function pickSave(a: SaveData | null, b: SaveData | null, base?: Rank): SaveData | null {
  if (!a || !b) return a ?? b;
  let d = ahead(rankOf(b), rankOf(a));
  if (d < 0 && base && ahead(rankOf(b), base) > 0 && moves(b) > moves(a)) d = 1;
  const [win, lose] = d > 0 ? [b, a] : [a, b];
  for (const p of lose.purchases.log) carry(win, p);
  win.purchases.noAds ||= lose.purchases.noAds;
  win.purchases.starter ||= lose.purchases.starter;
  return win;
}

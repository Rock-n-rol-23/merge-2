import raw from "../config/balance.json";
import type { CharacterId, Difficulty, Reward } from "./types";

export type { Reward };
export interface Drop { item: string; p: number }
export interface ChainCfg {
  generator: string | null;
  levels: number;
  collect?: { cur: "coins" | "gems"; amounts: number[] };
}
export interface GeneratorCfg {
  chain: string;
  charges: number;
  rechargeSec: number;
  unlock: { level?: number; chapter?: number };
  drops: Drop[];
}
export interface OrderCfg {
  items: number[]; levels: number[]; coins: number[]; xp: number[]; stars: number[];
}
export type TaskCfg = [id: string, stars: number, coins?: number];
export interface ChapterCfg {
  id: number;
  /** Заготовка будущей главы: пока стоит true, глава в игру не входит. */
  draft?: boolean;
  zones: { id: string; tasks: TaskCfg[] }[];
  reward: Reward;
}
export interface ProductCfg {
  /** Цена, пока площадка не прислала свою. Для языка без своей строки берётся английская. */
  fallback: { ru: string; en: string; pt?: string };
  gives: Reward;
  offerHours?: number;
  /** Сколько часов от первого запуска набор не предлагается вовсе. */
  offerAfterHours?: number;
}

type Raw = typeof raw;
export interface Balance extends Omit<Raw, "chains" | "generators" | "orders" | "chapters" | "calendar" | "ftue" | "shop" | "dailyTasks" | "chests" | "board" | "generatorLevels" | "collection" | "guests" | "race"> {
  chains: Record<string, ChainCfg>;
  generators: Record<string, GeneratorCfg>;
  generatorLevels: { max: number; extraCharges: number; shift: number[]; gifts: Record<string, string> };
  orders: {
    slots: number;
    /** Ступени открытия слотов: после ремонта after обычных заказов становится slots. */
    slotUnlock: { after: string; slots: number }[];
    mix: Record<Difficulty, number>;
    storyStars: number[];
    bonus: { perDay: number; lifeSec: number; minGapSec: number; firstAfterSec: number; multiplier: number };
  } & Record<Difficulty, OrderCfg>;
  /** Главы, которые входят в игру: заготовки (draft) сюда не попадают. */
  chapters: ChapterCfg[];
  /** Альбом: кристаллы за предмет по уровням, награда за цепочку целиком и за все цепочки. */
  collection: { gems: number[]; chain: Reward; album: Reward };
  /** «Маяк принимает гостей»: режим после последнего ремонта. */
  guests: {
    /** Огоньки за заказ по сложности. */
    lights: Record<Difficulty, number>;
    /** На сколько уровней заказы гостей выше обычных. */
    levelUp: number;
    /** Цена уровня гостеприимства: base + step за каждый взятый уровень, не выше cap. */
    price: { base: number; step: number; cap: number };
    /** Награды за уровни, идут по кругу. */
    rewards: Reward[];
  };
  /** Гонка заказов: игрок и соседи-персонажи. */
  race: {
    hours: number;
    /** От старта одной гонки до старта следующей. */
    everyDays: number;
    /** Первая гонка — после конца этой главы и конца обучения. */
    afterChapter: number;
    points: Record<Difficulty, number>;
    /** Прозвища соседей: тексты race.rival.<id>. */
    rivals: string[];
    /** Сила соседа: от и до. */
    power: number[];
    /** Норма гонки (очки соседа с силой 1): в первой гонке first, дальше — очки игрока в прошлой × parShare, от min до max. */
    par: { first: number; min: number; max: number };
    parShare: number;
    /** Когда игрок впереди, сосед держит эту долю своей силы от очков игрока. */
    follow: number;
    /** Сосед впереди игрока не больше чем на столько очков. */
    lead: number;
    /** Награды за 1-е, 2-е, 3-е место. */
    rewards: Reward[];
  };
  calendar: Reward[];
  chests: Record<string, { openSec: number; drops: number; table: Drop[] }>;
  dailyTasks: {
    perDay: number;
    pool: { id: string; goal: number }[];
    /** Когда ремонтов не осталось, задание с этим id заменяется названным. */
    afterFinale: Record<string, { id: string; goal: number }>;
    reward: Reward;
    milestones: { at: number; reward: Reward }[];
  };
  board: {
    map: string[];
    zoneUnlocks: Record<string, string>;
    zoneCrateShare: number;
    start: { at: number[]; id: string }[];
    /** Что лежит в названных клетках с паутиной и ящиками с самого начала: урок про паутину не зависит от случая. */
    preset: { at: number[]; id: string }[];
    webItems: string[];
    crateItems: string[];
  };
  /** orders[k].step — с какого шага обучения заказ на панели (без него — с самого начала). genTaps — сколько нажатий на ящик просит шаг 5. */
  ftue: { genTaps: number; orders: { who: CharacterId; items: string[]; coins: number; xp: number; stars: number; step?: number }[] };
  shop: {
    refreshCoins: number; offers: number; offerLevels: number[];
    offerCoinsPerLevel: number[]; offerGems: number[];
    products: Record<string, ProductCfg>;
  };
}

/**
 * Глава с "draft": true — место под будущую главу: в игру она не входит, пока выключатель не снят
 * в balance.json. Остальной код видит только balance.chapters и TASKS и про заготовки не знает.
 */
export const balance = { ...raw, chapters: (raw.chapters as unknown as ChapterCfg[]).filter((c) => !c.draft) } as unknown as Balance;

export interface FlatTask { id: string; zone: string; chapter: number; stars: number; coins: number }
/** Все задачи ремонта в порядке сюжета. */
export const TASKS: FlatTask[] = balance.chapters.flatMap((c) =>
  c.zones.flatMap((z) =>
    z.tasks.map(([id, stars, coins]) => ({ id: `${z.id}.${id}`, zone: z.id, chapter: c.id, stars, coins: coins ?? 0 })),
  ),
);

export const isGenerator = (id: string) => id.startsWith("gen:");
export const isChest = (id: string) => id.startsWith("chest:");
export const isChainItem = (id: string) => !isGenerator(id) && !isChest(id);

export function parseItem(id: string): { chain: string; level: number } {
  const i = id.lastIndexOf(".");
  return { chain: id.slice(0, i), level: Number(id.slice(i + 1)) };
}
/** Верх цепочки: последний и предпоследний уровень, какой бы длины она ни была. */
export function isTopPiece(id: string): boolean {
  if (!isChainItem(id)) return false;
  const { chain, level } = parseItem(id);
  return level >= balance.chains[chain]!.levels - 1;
}
export function isKnownPiece(id: unknown): id is string {
  if (typeof id !== "string") return false;
  if (isGenerator(id)) return id.slice(4) in balance.generators;
  if (isChest(id)) return id.slice(6) in balance.chests;
  const { chain, level } = parseItem(id);
  const cfg = balance.chains[chain];
  return !!cfg && Number.isInteger(level) && level >= 1 && level <= cfg.levels;
}
export const xpForLevel = (level: number) =>
  Math.round(balance.levels.xpBase * Math.pow(balance.levels.xpGrowth, level - 1));

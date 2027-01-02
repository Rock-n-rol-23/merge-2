// Общие типы игры. Логика в src/core не знает ни про DOM, ни про PixiJS:
// её можно гонять в тестах и на сервере.

export type Lang = "ru" | "en" | "pt";
export const LANGS: readonly Lang[] = ["ru", "en", "pt"];

export const COLS = 7;
/** Шагов в обучении: 1 первое слияние, 2 отвёртка, 3 заказ, 4 первый ремонт, 5 ящик и энергия, 6 паутина, 7 второй ремонт. */
export const FTUE_STEPS = 7;
export const ROWS = 9;
export const CELLS = COLS * ROWS;

/** Состояние клетки поля. */
export const CellState = {
  Open: 0,
  /** Паутина: предмет виден, не двигается, освобождается мерджем. */
  Web: 1,
  /** Ящик: предмет скрыт, открывается мерджем на соседней клетке. */
  Crate: 2,
  /** Закрытая зона: открывается сюжетом (номер зоны в поле z). */
  Locked: 3,
} as const;
export type CellStateT = (typeof CellState)[keyof typeof CellState];

/**
 * Фишка на поле. id:
 *  - предмет цепочки: "tools.3" (цепочка.уровень, уровень с 1);
 *  - генератор: "gen:toolbox";
 *  - сундук: "chest:wood" | "chest:gold".
 */
export interface Piece {
  uid: number;
  id: string;
  /** Генератор: оставшиеся заряды. */
  charges?: number;
  /** Генератор: время (мс), когда закончится перезарядка; 0 или нет поля — готов. */
  readyAt?: number;
  /** Генератор: rewarded-ускорение уже использовано в этом цикле. */
  adUsed?: boolean;
  /** Генератор: уровень (по умолчанию 1), растёт при слиянии двух одинаковых. */
  lvl?: number;
  /** Сундук с таймером: время (мс), когда его можно открыть. */
  opensAt?: number;
  /** Пузырь: время (мс), когда лопнет. */
  bubbleUntil?: number;
}

export interface Cell {
  s: CellStateT;
  /** Номер закрытой зоны (для s = Locked). */
  z?: number;
  /** Во что превратится клетка зоны после открытия: 1 паутина, 2 ящик, 0 открытая. */
  zs?: CellStateT;
  p?: Piece | null;
}

export type Difficulty = "easy" | "medium" | "hard";

export interface Order {
  id: number;
  /** 0..2 — постоянные слоты, 3 — бонусный. Слот 0 — сюжетный: всегда даёт звёзды. */
  slot: number;
  who: CharacterId;
  items: string[];
  diff: Difficulty;
  coins: number;
  xp: number;
  stars: number;
  /** Заказ гостей маяка (после финала): огоньки вместо звёзд. У обычных заказов поля нет. */
  lights?: number;
  /** Бонусный заказ: время (мс), когда исчезнет. */
  expiresAt?: number;
}

export type CharacterId = "alice" | "mark" | "vera" | "gleb";

export interface Wallet {
  energy: number;
  coins: number;
  gems: number;
  stars: number;
  /** Огоньки маяка: валюта после финала, тратится на уровни гостеприимства. В шапке её нет. */
  lights: number;
}
/** Валюты шапки: об их изменении сообщает событие wallet. Огоньки идут отдельным событием lights. */
export type Currency = Exclude<keyof Wallet, "lights">;

/** Награда: что выдаётся за задание, уровень, место в гонке, цепочку альбома. */
export interface Reward {
  energy?: number;
  coins?: number;
  gems?: number;
  stars?: number;
  chest?: string;
  noAds?: boolean;
}

/** Сосед в гонке заказов: персонаж игры, а не живой игрок. Его счёт показывает Game.raceTable(). */
export interface RaceRival {
  /** Прозвище: ключ текста race.rival.<id>. */
  id: string;
  /** Сила: доля от нормы гонки, которую сосед набирает сам к её концу. Выдаётся при старте. */
  power: number;
  /** На сколько очков сосед может быть впереди игрока. */
  lead: number;
  /** Последний показанный счёт: ниже него счёт не опускается. */
  pts: number;
}
/** Гонка заказов. Сервера нет: всё состояние лежит в сохранении. */
export interface RaceState {
  /** Номер гонки, с 1; 0 — гонок ещё не было. */
  n: number;
  /** Начало и конец текущей или последней гонки, мс; 0 — гонки нет. */
  startAt: number;
  endAt: number;
  /** Когда можно начать следующую, мс. */
  nextAt: number;
  /** Норма: сколько очков набирает за гонку сосед с силой 1. Задаётся при старте: по очкам игрока в прошлой гонке. */
  par: number;
  /** Очки игрока. */
  points: number;
  rivals: RaceRival[];
  /** Итог последней гонки показан и награда выдана. */
  claimed: boolean;
}
export type RacePhase = "none" | "run" | "over";
export interface RaceRow { id: string; me: boolean; points: number; place: number }

export interface DailyTaskState {
  id: string;
  progress: number;
  goal: number;
  done: boolean;
}

export interface ShopOffer {
  item: string;
  cur: "coins" | "gems";
  price: number;
  sold: boolean;
}

export interface SaveData {
  /** Версия схемы сохранения. */
  v: number;
  /** Время последнего хода игрока, мс. То, что случилось само (новый день, срочный заказ, гонка), его не двигает. */
  savedAt: number;
  /** Сколько ходов игрок сделал за всю игру. То, что случилось само, не в счёт. */
  turns: number;
  uidSeq: number;
  orderSeq: number;
  seed: number;
  player: { level: number; xp: number };
  wallet: Wallet;
  /** Отметка времени, от которой считается восстановление энергии. */
  energyAt: number;
  /** Последнее увиденное время: защита от перевода часов назад. */
  lastSeenAt: number;
  board: Cell[];
  storage: { slots: number; items: Piece[] };
  /** Награды, которым не хватило места на поле. */
  pending: Piece[];
  orders: Order[];
  orderCycle: number;
  manor: { done: string[] };
  story: { seen: string[] };
  collection: {
    found: string[];
    claimed: string[];
    /** Цепочки, за которые награда альбома уже выдана. */
    chains: string[];
    /** Награда за весь альбом выдана. */
    album: boolean;
  };
  /** «Маяк принимает гостей»: сколько уровней гостеприимства взято. */
  guests: { level: number };
  race: RaceState;
  daily: {
    day: string;
    boxClaimed: boolean;
    boxDoubled: boolean;
    rewardedEnergy: number;
    gemEnergyBuys: number;
    bonusOrders: number;
    nextBonusAt: number;
    tasks: DailyTaskState[];
    milestones: number;
    shopRefreshes: number;
    offers: ShopOffer[];
  };
  calendar: { claimed: number; lastDay: string };
  /**
   * Обучение. step — сколько шагов пройдено (всего их FTUE_STEPS), v — счёт шагов версии 0.3: в сохранениях старше его нет.
   * mark — счётчик на начало шага: сколько раз нажали на ящик (шаг 5) или сколько паутин и ящиков открыто (шаг 6);
   * сделанное раньше в зачёт шага не идёт. order — номер заказа, ради которого шаг 5 собирает молоток.
   * tips — подсказки после обучения, показанные по одному разу.
   */
  ftue: { step: number; done: boolean; v: number; mark: number; order: number; tips: string[] };
  /** Луч маяка: заряд копится слияниями, shots — сколько раз луч сработал. */
  beam: { charge: number; shots: number };
  purchases: { noAds: boolean; starter: boolean; starterOfferAt: number; processed: string[];
    /** Журнал выданного: по нему купленное переносится, если победила другая копия сохранения. */
    log: Purchase[] };
  stats: {
    /** Когда игру начали. У всех её копий одно и то же: по нему видно, что на телефоне и на компьютере одна игра. */
    firstSeenAt: number;
    sessions: number;
    merges: number;
    /** Сколько паутин снято и ящиков открыто: первое открытие края поле подчёркивает. */
    webs: number;
    crates: number;
    taps: number;
    orders: number;
    playSec: number;
    interstitials: number;
    energyEmpty: number;
    /** Сколько сундуков открыто: пока ни одного, новый сундук приходит с подсказкой. */
    chests: number;
  };
  settings: { music: boolean; sfx: boolean; lang?: Lang; reducedMotion?: boolean };
}

/** События логики для слоя отображения и аналитики. */
/** Чем заняться, пока ящик отдыхает (Game.restMoves). */
export interface RestMoves {
  /** Заказы, которые можно сдать сейчас. */
  orders: number;
  /** Пары, которые игра советует соединить, и все пары, какие вообще можно соединить. */
  pairs: number; loose: number;
  /** Клетки других ящиков, которыми можно воспользоваться прямо сейчас: остались заряды и нажатие сработает (tap). */
  gens: number[];
  /** Сколько других ящиков с зарядами всего: и тех, на которые сейчас не нажать. Для аналитики. */
  charged: number;
  /** Нажатие на наполненный ящик сейчас сработало бы: есть энергия и свободная клетка. Иначе игра ответит отказом. */
  tap: boolean;
  /** Хватает звёзд на ремонт (после финала — огоньков на гостей). */
  repair: boolean;
  /** Ждут подарки: коробка дня в магазине, день календаря, находки в коллекции. */
  box: boolean; calendar: boolean; book: boolean;
  /** Прочие дела на поле: сундук, сбор, подарок в очереди, пара к лежащему в хранилище. */
  other: boolean;
}
export interface RestAdvice {
  kind: "order" | "pair" | "gen" | "manor" | "shop" | "calendar" | "none";
  /** Клетка ящика с зарядами, когда kind = gen; иначе −1. */
  index: number;
  /** Делать нечего: ни заказа, ни пары, ни другого ящика, ни ремонта, ни прочих дел на поле. */
  idle: boolean;
  /**
   * Делать нечего, и дело только в ящиках: наполнится ближайший — можно играть. Тогда уместно окно «Генераторы отдыхают».
   * Когда нет энергии или поле полно, ускорение ящика хода не даст, и окно его не предлагает.
   */
  stuck: boolean;
  moves: RestMoves;
}

export type GameEvent =
  | { t: "spawn"; from: number; to: number; piece: Piece }
  | { t: "merge"; from: number; to: number; piece: Piece; combo: number; top: boolean; isNew: boolean }
  | { t: "move"; from: number; to: number }
  | { t: "swap"; a: number; b: number }
  | { t: "reject"; from: number; reason: "locked" | "same" | "max" | "web" | "bubble" | "generator" }
  | { t: "cell"; index: number; how: "web" | "crate" | "zone"; first?: boolean }
  | { t: "remove"; index: number; how: "sell" | "collect" | "order" | "store" | "pop" | "open"; needed?: boolean }
  /** Игра переспрашивает: предмет ждёт заказ, продать его можно только с подтверждением. */
  | { t: "ask"; what: "sell"; index: number }
  | { t: "place"; index: number; piece: Piece; how: "undo" | "storage" | "pending" | "chest" | "bubble" | "pop" }
  | { t: "bubble"; index: number; piece: Piece }
  /** drained — ящик опустел этим самым нажатием; без него «empty» значит нажатие по уже пустому. */
  | { t: "gen"; index: number; piece: Piece; state: "empty" | "ready" | "noEnergy" | "full"; drained?: true }
  | { t: "wallet"; cur: Currency; delta: number; reason: string; at?: number }
  | { t: "orders" }
  | { t: "order"; order: Order; cells: number[] }
  | { t: "level"; level: number; gems: number; energy: number }
  | { t: "xp" }
  | { t: "task"; taskId: string; zoneId: string; chapter: number; zoneDone: boolean; chapterDone: boolean }
  | { t: "unlock"; what: "generator" | "zone" | "shop" | "guests"; id: string }
  /** Огоньки маяка изменились: delta > 0 — получены (reason "order" или "daily_milestone"), < 0 — потрачены ("guests"). */
  | { t: "lights"; delta: number; reason: string }
  /** Взят уровень гостеприимства: level — новый уровень, reward уже выдана. */
  | { t: "guests"; level: number; reward: Reward }
  /** Гонка заказов: началась, изменился счёт, закончилась (place — место игрока), итог забран. */
  | { t: "race"; phase: "start" | "score" | "end" | "claim"; place?: number; reward?: Reward | null }
  /** Награда альбома выдана: chain — цепочка, null — весь альбом. */
  | { t: "album"; chain: string | null; reward: Reward }
  | { t: "storage" }
  | { t: "pending" }
  | { t: "collection"; id: string }
  | { t: "daily" }
  | { t: "toast"; key: string; vars?: Record<string, string | number> }
  | { t: "undo"; available: boolean }
  | { t: "ftue"; step: number }
  /**
   * Луч маяка. charge — слияние в клетке from добавило заряд (full — шкала полна). fire — луч ударил в клетку index:
   * снял паутину (web), открыл ящик (crate) или поднял предмет на уровень (up, piece — новый предмет).
   */
  | { t: "beam"; phase: "charge"; from: number; charge: number; full: boolean }
  | { t: "beam"; phase: "fire"; index: number; how: "web" | "crate" | "up"; piece?: Piece }
  /** Состояние изменилось. mine — это сделал игрок; иначе само: новый день, срочный заказ, гонка. */
  | { t: "saved"; mine: boolean };

export interface Product {
  id: string;
  /** Цена строкой, как её отдаёт площадка: "149 ₽", "25 YAN", "$1.99". */
  price: string;
  title?: string;
}
export interface Purchase {
  productId: string;
  /** Токен покупки площадки: по нему покупка подтверждается и не выдаётся дважды. */
  token: string;
}
export type PurchaseResult =
  | { ok: true; purchase: Purchase }
  | { ok: false; reason: "cancelled" | "unsupported" | "error" };

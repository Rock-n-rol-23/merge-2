// Обучение из семи шагов и луч маяка: правила игры без экрана.
import { describe, expect, it } from "vitest";
import { balance as B } from "../src/core/config";
import { Game, neighbours } from "../src/core/game";
import { sanitizeSave } from "../src/core/save";
import { CELLS, COLS, CellState, FTUE_STEPS, type GameEvent } from "../src/core/types";
import { playToEnd } from "./bot";
import { Clock, empty, ftue, game, put, reopen } from "./helpers";
import OLD from "./fixtures/saves-0.2.0-ftue.json";

const box = (g: Game) => g.s.board.findIndex((c) => c.p?.id === "gen:toolbox");
const watch = (g: Game) => { const steps: number[] = []; g.on((e: GameEvent) => { if (e.t === "ftue") steps.push(e.step); }); return steps; };
/** Слить пару, которую показала бы рука: на открытой клетке или в паутине. */
const pair = (g: Game, where: typeof CellState.Open | typeof CellState.Web = CellState.Open) => { const h = g.hint(true, where); expect(h, "пары нет").toBeTruthy(); expect(g.drop(...h!)).toBe("merge"); };
const deliver = (g: Game) => { const o = g.s.orders.find((x) => g.orderCells(x)); expect(o, "готового заказа нет").toBeTruthy(); expect(g.deliver(o!.id)).toBe(true); };
const repair = (g: Game) => { expect(g.canRepair()).toBe(true); expect(g.repair(g.nextTask()!.id)).toBe(true); };
const tap = (g: Game, n = 1) => { for (let k = 0; k < n; k++) expect(g.tapGenerator(box(g))).toBe(true); };
const closed = (g: Game) => g.s.stats.webs + g.s.stats.crates;

describe("обучение: семь шагов по очереди", () => {
  it("по подсказкам: шаги идут с первого по седьмой, ящик с энергией и паутина не пропущены", () => {
    let withCrate = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { g } = game(seed), steps = watch(g), at = `seed ${seed}`;
      expect([g.ftueNow(), g.s.orders.map((o) => o.items)], at).toEqual([1, [B.ftue.orders[0]!.items]]);
      // 1: первое слияние. 2: отвёртка для первого заказа — без единого нажатия на ящик.
      pair(g); expect(steps, at).toEqual([1]);
      pair(g); expect(steps, at).toEqual([1]);
      pair(g); expect(steps, at).toEqual([1, 2]);
      expect(g.s.stats.taps, at).toBe(0);
      // 3: заказ сдан, на его место встал второй обучающий. 4: первый ремонт.
      deliver(g); expect(steps, at).toEqual([1, 2, 3]);
      expect(g.s.orders.map((o) => o.items), at).toEqual([B.ftue.orders[1]!.items]);
      repair(g); expect(steps, at).toEqual([1, 2, 3, 4]);
      // 5: ящик и энергия — два нажатия и молоток второму заказу. Одних нажатий мало.
      expect([g.ftueNow(), g.ftueTapsLeft()], at).toEqual([5, B.ftue.genTaps]);
      tap(g); expect([g.ftueTapsLeft(), g.s.ftue.step], at).toEqual([B.ftue.genTaps - 1, 4]);
      tap(g); expect([g.ftueTapsLeft(), g.s.ftue.step], at).toEqual([0, 4]);
      expect(g.s.wallet.energy, at).toBe(B.start.energy - B.ftue.genTaps);
      pair(g); expect(steps, at).toEqual([1, 2, 3, 4, 5]);
      // 6: паутина. У предмета под паутиной есть пара на открытом поле — запасной гвоздь; ящик рядом с ней открывается.
      const was = { webs: g.s.stats.webs, crates: g.s.stats.crates }, to = g.hint(true, CellState.Web)![1];
      const crate = neighbours(to).some((n) => g.s.board[n]!.s === CellState.Crate);
      if (crate) withCrate++;
      expect(g.s.beam.shots, at).toBe(0);
      pair(g, CellState.Web);
      expect(steps, at).toEqual([1, 2, 3, 4, 5, 6]);
      expect([g.s.stats.webs, g.s.stats.crates > was.crates], at).toEqual([was.webs + 1, crate]);
      // Сразу за уроком — первый выстрел луча.
      expect(g.s.beam.shots, at).toBe(1);
      // 7: второй ремонт, обучение позади.
      expect(g.s.ftue.done, at).toBe(false);
      deliver(g); repair(g);
      expect(steps, at).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect([g.s.ftue.done, g.ftueNow(), g.s.manor.done], at).toEqual([true, 0, ["porch.steps", "porch.door"]]);
    }
    // Подпись шага обещает, что соседний ящик откроется: рука выбирает паутину, рядом с которой он есть.
    expect(withCrate).toBe(40);
  });
  it("второй заказ не сдать раньше первого: его нет на панели, пока не сдан первый", () => {
    const { g } = game(3);
    pair(g); // молоток, который раньше сразу уходил Вере
    expect(g.s.orders.some((o) => g.orderCells(o))).toBe(false);
    expect(g.canRepair()).toBe(false);
  });
  it("сделанное раньше времени в зачёт не идёт: ящик и паутину всё равно показываем", () => {
    const { g } = game(9), steps = watch(g);
    // Игрок, который жмёт всё подряд: ящик до первого слияния и гвоздь в паутину вместо соседнего гвоздя.
    tap(g, 3);
    pair(g, CellState.Web);
    expect(closed(g)).toBeGreaterThan(0);
    expect(steps).toEqual([1]);
    for (let k = 0; k < 9 && g.s.ftue.step < 2; k++) pair(g);
    deliver(g); repair(g);
    expect(steps).toEqual([1, 2, 3, 4]);
    // Ящик: нажатия до шага не считаются.
    expect(g.ftueTapsLeft()).toBe(B.ftue.genTaps);
    tap(g, B.ftue.genTaps);
    for (let k = 0; k < 9 && g.s.ftue.step < 5; k++) pair(g);
    expect(steps).toEqual([1, 2, 3, 4, 5]);
    // Паутина: снятая до шага не считается, нужна ещё одна. Пары может не быть — тогда ящик даёт гвоздь.
    const before = closed(g);
    for (let k = 0; k < 9 && !g.hint(true, CellState.Web); k++) tap(g);
    pair(g, CellState.Web);
    expect(closed(g)).toBeGreaterThan(before);
    expect(steps).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("второй ремонт раньше урока про паутину обучение не заканчивает", () => {
    const { g } = game(4), steps = watch(g);
    pair(g); pair(g); pair(g); deliver(g); repair(g);
    tap(g, B.ftue.genTaps); pair(g);
    deliver(g); repair(g);
    expect([g.s.manor.done.length, g.s.ftue.done, steps]).toEqual([2, false, [1, 2, 3, 4, 5]]);
    // Лавка, срочные заказы и пузыри ждут конца обучения, сколько бы ни прошло.
    const again = reopen(g, new Clock(g.now));
    expect(again.s.ftue).toMatchObject({ step: 5, done: false });
    const s2 = watch(again);
    for (let k = 0; k < 9 && !again.hint(true, CellState.Web); k++) tap(again);
    pair(again, CellState.Web);
    expect([again.s.ftue.done, s2]).toEqual([true, [6, 7]]);
  });
  it("пока идёт обучение, ящик даёт только гвозди, после него — что выпадет", () => {
    const { g } = empty(5); g.s.orders = [];
    put(g, 0, "gen:toolbox", { charges: 40 });
    for (let k = 0; k < 30; k++) g.tapGenerator(0);
    expect(new Set(g.s.board.filter((c) => c.p && c.p.id !== "gen:toolbox").map((c) => c.p!.id))).toEqual(new Set([B.generators.toolbox!.drops[0]!.item]));
    const b = empty(5); b.g.s.orders = []; b.g.s.ftue = ftue(FTUE_STEPS);
    put(b.g, 0, "gen:toolbox", { charges: 40 });
    for (let k = 0; k < 30; k++) b.g.tapGenerator(0);
    expect(new Set(b.g.s.board.filter((c) => c.p && c.p.id !== "gen:toolbox").map((c) => c.p!.id)).size).toBeGreaterThan(1);
  });
  it("стартовое поле: под названной паутиной лежат гвозди, и у каждой рядом ящик", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { g } = game(seed);
      for (const { at, id } of B.board.preset) {
        const i = at[0]! + at[1]! * COLS, c = g.s.board[i]!;
        expect([c.s, c.p?.id], `seed ${seed}, клетка ${at}`).toEqual([CellState.Web, id]);
      }
      expect(g.s.board.filter((c) => c.s === CellState.Open && c.p?.id === "tools.1")).toHaveLength(5);
      // Уроку про паутину есть что показать с первой секунды.
      expect(g.hint(true, CellState.Web)).toBeTruthy();
    }
  });
  it("открывать нечего — урок про паутину не держит обучение", () => {
    const { g } = game(2);
    pair(g); pair(g); pair(g); deliver(g); repair(g);
    for (const c of g.s.board) if (c.s === CellState.Web || c.s === CellState.Crate) c.s = CellState.Open;
    tap(g, B.ftue.genTaps); pair(g);
    expect(g.s.ftue.step).toBe(6);
  });
  it("сохранение прежней версии посреди обучения: шаг пересчитан по сделанному, уроки не пропущены и не повторены", () => {
    const old = (g: Game, step: number) => { const raw = JSON.parse(JSON.stringify(g.s)); raw.ftue = { step, done: false }; delete raw.beam; return raw; };
    const load = (raw: unknown, clock: Clock) => new Game(sanitizeSave(raw, clock.t)!, clock.now);
    // Ничего не сделано.
    const a = game(6); expect(load(old(a.g, 0), a.clock).s.ftue).toMatchObject({ step: 0, done: false, v: 2 });
    // Прежняя версия: один молоток, заказ Веры сдан, первый ремонт сделан — и ни одного нажатия на ящик.
    const b = game(6); pair(b.g); b.g.s.stats.orders = 1; b.g.s.manor.done = ["porch.steps"];
    const g1 = load(old(b.g, 5), b.clock);
    expect(g1.s.ftue).toMatchObject({ step: 4, done: false, mark: 0 });
    expect(g1.s.beam).toEqual({ charge: 0, shots: 0 });
    expect(g1.ftueTapsLeft()).toBe(B.ftue.genTaps);
    // То же, но на ящик уже нажимали: урок про ящик прежняя версия дала, остаётся паутина.
    const c = game(6); pair(c.g); c.g.s.stats.orders = 1; c.g.s.stats.taps = 4; c.g.s.manor.done = ["porch.steps"];
    const g2 = load(old(c.g, 6), c.clock);
    expect(g2.s.ftue).toMatchObject({ step: 5, done: false });
    // Оба ремонта сделаны и на ящик нажимали: прежнее обучение пройдено целиком, новое не начинается.
    const d = game(6); d.g.s.stats.taps = 4; d.g.s.manor.done = ["porch.steps", "porch.door"];
    expect(load(old(d.g, 6), d.clock).s.ftue).toMatchObject({ step: FTUE_STEPS, done: true });
  });
  it("настоящие сохранения 0.2.0 из разных мест обучения: ничего не потеряно, шаг — по сделанному, обучение доигрывается", () => {
    // Сохранения сделаны правилами версии 0.2.0 (код из main, `tests/fixtures/saves-0.2.0-ftue.json`), а не собраны из новой игры:
    // там четыре гвоздя на старте, два заказа сразу и прежний счёт шагов.
    type Old = { savedAt: number; lastSeenAt: number; board: { s: number; p: { id: string } | null }[]; wallet: { energy: number; coins: number; gems: number; stars: number }; manor: { done: string[] }; stats: { merges: number; taps: number; orders: number }; orders: { id: number }[] };
    const want: Record<string, number> = { "новая": 0, "один молоток": 1, "отвёртка готова": 2, "первый заказ сдан": 3, "первый ремонт без ящика": 4, "после ремонта нажимали на ящик": 5, "второй заказ сдан": 5, "второй ремонт": FTUE_STEPS, "поле полно после первого ремонта": 5, "энергии нет после нажатий на ящик": 5 };
    const saves = Object.entries(OLD as unknown as Record<string, Old>);
    expect(saves.length).toBe(13);
    for (const [name, raw] of saves) {
      const kind = name.replace(/, сид \d+$/, ""), clock = new Clock(Math.max(raw.savedAt, raw.lastSeenAt) + 60_000);
      const g = new Game(sanitizeSave(JSON.parse(JSON.stringify(raw)), clock.t)!, clock.now), s = g.s;
      // Шаг пересчитан по сделанному: кто не нажимал на ящик, урок про него ещё увидит; урок про паутину увидит каждый, кто не доучился.
      expect([name, s.ftue.step, s.ftue.done, s.ftue.v]).toEqual([name, want[kind], want[kind] === FTUE_STEPS, 2]);
      expect([name, g.introDue]).toEqual([name, kind === "новая"]);
      // Перенос ничего не тронул: поле, кошелёк, ремонты, счётчики и заказы на месте.
      expect([name, s.board.map((c) => [c.s, c.p?.id ?? null])]).toEqual([name, raw.board.map((c) => [c.s, c.p?.id ?? null])]);
      expect([name, s.wallet.coins, s.wallet.gems, s.wallet.stars, s.manor.done, s.stats.merges, s.stats.taps, s.stats.orders]).toEqual([name, raw.wallet.coins, raw.wallet.gems, raw.wallet.stars, raw.manor.done, raw.stats.merges, raw.stats.taps, raw.stats.orders]);
      expect([name, s.wallet.energy >= raw.wallet.energy, raw.orders.every((o) => s.orders.some((x) => x.id === o.id))]).toEqual([name, true, true]);
      expect([name, s.beam]).toEqual([name, { charge: 0, shots: 0 }]);
      // И с любого места бот доигрывает обучение до конца: полное поле и пустая энергия не запирают.
      const r = playToEnd(g, clock, { maxDays: 1, sessionsPerDay: 4, reserveDays: 0 });
      expect([name, s.ftue.done, s.manor.done.length >= 2, r.fullStuck]).toEqual([name, true, true, 0]);
    }
  });
  it("испорченные отметки шага не роняют игру и не дают его перескочить", () => {
    const { g, clock } = game(3); pair(g); pair(g); pair(g); deliver(g); repair(g);
    for (const [mark, order, tips] of [[1e9, -5, "x"], [-3, 1e9, [1, "shop", "shop"]], ["a", null, null]] as const) {
      const raw = JSON.parse(JSON.stringify(g.s)); Object.assign(raw.ftue, { mark, order, tips });
      const s = sanitizeSave(raw, clock.t)!;
      expect(s.ftue.mark).toBeLessThanOrEqual(s.stats.taps);
      expect(s.ftue.mark).toBeGreaterThanOrEqual(0);
      expect(s.ftue.tips.every((x) => typeof x === "string")).toBe(true);
      expect(new Game(s, clock.now).ftueNow()).toBe(5);
    }
  });
  it("вступление — только нетронутой игре и один раз", () => {
    const fresh = game(6).g; expect(fresh.introDue).toBe(true);
    fresh.introSeen(); expect(fresh.introDue).toBe(false);
    // Игрок прежней версии успел только нажать на ящик или сдать заказ: это уже не новая игра.
    const tapped = game(6).g; tap(tapped); expect(tapped.introDue).toBe(false);
    const merged = game(6).g; pair(merged); expect(merged.introDue).toBe(false);
    const sold = game(6).g; sold.s.stats.orders = 1; expect(sold.introDue).toBe(false);
    const built = game(6).g; built.s.manor.done = ["porch.steps"]; expect(built.introDue).toBe(false);
  });
  it("подсказки после обучения показываются по одному разу и ходом не считаются", () => {
    const { g, clock } = game(3);
    expect(g.tipOnce("shop")).toBe(false); // пока идёт обучение, подсказок нет
    g.s.ftue = ftue(FTUE_STEPS);
    const turns = g.s.turns;
    expect([g.tipOnce("shop"), g.tipOnce("shop"), g.tipOnce("storage")]).toEqual([true, false, true]);
    expect(g.s.turns).toBe(turns);
    expect(reopen(g, clock).tipOnce("shop")).toBe(false);
  });
});

describe("луч маяка", () => {
  const need = B.lighthouseBeam.threshold;
  /** Поле после обучения: пары гвоздей для слияний и то, во что бить. */
  const field = (seed = 7) => { const r = empty(seed); r.g.s.orders = []; r.g.s.ftue = ftue(FTUE_STEPS); return r; };
  const merge = (g: Game, a: number, b: number) => { put(g, a, "garden.3"); put(g, b, "garden.3"); expect(g.drop(a, b)).toBe("merge"); g.s.board[b]!.p = null; };
  const fires = (g: Game) => { const out: Extract<GameEvent, { t: "beam"; phase: "fire" }>[] = []; g.on((e: GameEvent) => { if (e.t === "beam" && e.phase === "fire") out.push(e); }); return out; };

  it("заряд копится по одному за слияние и срабатывает на пороге из balance.json", () => {
    const { g } = field(), shots = fires(g), charges: number[] = [];
    g.on((e: GameEvent) => { if (e.t === "beam" && e.phase === "charge") charges.push(e.charge); });
    g.s.board[40]!.s = CellState.Web; put(g, 40, "tools.2");
    for (let k = 1; k < need; k++) { merge(g, 0, 1); expect([g.s.beam.charge, shots.length]).toEqual([k * B.lighthouseBeam.chargePerMerge, 0]); }
    merge(g, 0, 1);
    expect(charges).toEqual(Array.from({ length: need }, (_, k) => k + 1));
    expect(shots).toEqual([{ t: "beam", phase: "fire", index: 40, how: "web", piece: g.s.board[40]!.p }]);
    expect([g.s.board[40]!.s, g.s.board[40]!.p!.id, g.s.beam]).toEqual([CellState.Open, "tools.2", { charge: 0, shots: 1 }]);
    expect(g.s.collection.found).toContain("tools.2");
  });
  it("сначала паутина, без неё ящик, на открытом поле — предмет первого уровня; закрытые зоны луч не трогает", () => {
    const { g } = field(), shots = fires(g);
    const round = () => { g.s.beam.charge = need - 1; merge(g, 0, 1); return shots.at(-1)!; };
    g.s.board[10]!.s = CellState.Crate; put(g, 10, "tools.1");
    g.s.board[45]!.s = CellState.Web; put(g, 45, "tools.3");
    g.s.board[62]!.s = CellState.Locked; g.s.board[62]!.z = 2; g.s.board[62]!.zs = CellState.Web; put(g, 62, "tools.1");
    expect([round().how, round().how]).toEqual(["web", "crate"]);
    expect([g.s.board[45]!.s, g.s.board[10]!.s]).toEqual([CellState.Open, CellState.Open]);
    // Всё открыто: гвоздь из ящика становится молотком. Монета подождёт, пока есть предмет цепочки.
    g.s.board[10]!.p = null; g.s.board[45]!.p = null;
    put(g, 20, "coins.1"); put(g, 5, "tools.1");
    const up = round();
    expect([up.how, up.index, g.s.board[5]!.p!.id, g.s.board[20]!.p!.id]).toEqual(["up", 5, "tools.2", "coins.1"]);
    expect(round()).toMatchObject({ how: "up", index: 20 });
    expect(g.s.board[20]!.p!.id).toBe("coins.2");
    // Бить некуда: заряд ждёт полным и не теряется.
    g.s.board[5]!.p = null; g.s.board[20]!.p = null;
    const n = shots.length; g.s.beam.charge = need - 1; merge(g, 0, 1); merge(g, 0, 1);
    expect([shots.length, g.s.beam.charge]).toEqual([n, need]);
    expect(g.s.board[62]!.s).toBe(CellState.Locked);
    put(g, 30, "sea.1"); merge(g, 0, 1);
    expect([shots.length, g.s.board[30]!.p!.id, g.s.beam.charge]).toEqual([n + 1, "sea.2", 0]);
  });
  it("из нескольких паутин луч выбирает ближнюю к середине поля", () => {
    const { g } = field(), shots = fires(g);
    for (const i of [0, 24, CELLS - 1]) { g.s.board[i]!.s = CellState.Web; put(g, i, "tools.2"); }
    g.s.beam.charge = need - 1; merge(g, 8, 9);
    expect(shots[0]!.index).toBe(24);
  });
  it("в обучении заряд копится с первого слияния, а луч ждёт конца урока про паутину", () => {
    const { g } = game(8), shots = fires(g);
    pair(g); expect(g.s.beam.charge).toBe(1);
    g.s.beam.charge = need; // даже полная шкала раньше времени не стреляет
    pair(g); pair(g); deliver(g); repair(g); tap(g, B.ftue.genTaps); pair(g);
    expect([shots.length, g.s.beam.charge]).toEqual([0, need]);
    pair(g, CellState.Web);
    expect([g.s.ftue.step, shots.length, g.s.beam.charge]).toEqual([6, 1, 0]);
    expect(["web", "crate"]).toContain(shots[0]!.how);
  });
  it("заряд переживает перезагрузку, испорченный — в пределах шкалы", () => {
    const { g, clock } = field();
    merge(g, 0, 1); merge(g, 0, 1);
    expect(reopen(g, clock).s.beam).toEqual({ charge: 2, shots: 0 });
    for (const bad of [{ charge: 1e9, shots: -4 }, { charge: "x" }, null, []]) {
      const raw = JSON.parse(JSON.stringify(g.s)); raw.beam = bad;
      const s = sanitizeSave(raw, clock.t)!;
      expect(s.beam.charge).toBeGreaterThanOrEqual(0); expect(s.beam.charge).toBeLessThanOrEqual(need); expect(s.beam.shots).toBeGreaterThanOrEqual(0);
    }
  });
  it("по боту: луч ускоряет каждую главу не больше чем на 15 %, тупиков нет", () => {
    // Мерим каждую главу отдельно: в сумме за игру главы гасят друг друга, и ускорение первой было бы не видно.
    // Разброс между прогонами большой (хвост медленных игр), поэтому сидов 96: на первых 24 глава 1 выходила быстрее на 17 %,
    // на 1000 — на 8 % по дням [95 %: 1…14] и на 6 % по нажатиям, главы 2 и 3 — в пределах ±4 %. Медианы луч не меняет вовсе:
    // он подрезает хвост неудачных игр. Полный замер: BEAM_SEEDS=1000 npx vitest run tests/ftue.test.ts -t "по боту" (две минуты).
    const N = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BEAM_SEEDS) || 96;
    const run = (seed: number, beam: boolean) => {
      const was = { ...B.lighthouseBeam };
      try {
        // Без луча: шкала не наполняется никогда, и выстрела после урока тоже нет.
        if (!beam) Object.assign(B.lighthouseBeam, { threshold: Infinity, firstAfterStep: 99 });
        const { g, clock } = game(seed), t0 = clock.t, marks = [{ days: 0, taps: 0, orders: 0 }];
        let chapter = g.chapter();
        // Отметка в миг, когда глава сменилась, и ещё одна — когда сделан последний ремонт.
        g.on(() => {
          const c = g.chapter(), last = g.s.manor.done.length === 54 && marks.length === B.chapters.filter((x) => !x.draft).length;
          if (c !== chapter || last) { chapter = c; marks.push({ days: (clock.t - t0) / 86_400_000, taps: g.s.stats.taps, orders: g.s.stats.orders }); }
        });
        const r = playToEnd(g, clock, { maxDays: 40, sessionsPerDay: 4, reserveDays: 0 });
        expect([seed, beam, r.done, r.fullStuck]).toEqual([seed, beam, 54, 0]);
        return { shots: g.s.beam.shots, chapters: marks.slice(1).map((m, i) => ({ days: m.days - marks[i].days, taps: m.taps - marks[i].taps, orders: m.orders - marks[i].orders })) };
      } finally { Object.assign(B.lighthouseBeam, was); }
    };
    const seeds = Array.from({ length: N }, (_, k) => k + 1), on = seeds.map((s) => run(s, true)), off = seeds.map((s) => run(s, false));
    const mean = (list: number[]) => list.reduce((a, x) => a + x, 0) / list.length;
    expect(off.every((x) => x.shots === 0)).toBe(true);
    expect(on.every((x) => x.shots > 0)).toBe(true);
    expect([...on, ...off].every((x) => x.chapters.length === 3)).toBe(true);
    const lines: string[] = [];
    for (const c of [0, 1, 2]) {
      const row = (["days", "taps", "orders"] as const).map((k) => ({ k, on: mean(on.map((x) => x.chapters[c][k])), off: mean(off.map((x) => x.chapters[c][k])) }));
      lines.push(`глава ${c + 1}: ` + row.map((r) => `${r.k} ${r.on.toFixed(r.k === "days" ? 2 : 0)} / ${r.off.toFixed(r.k === "days" ? 2 : 0)} (${((r.on / r.off - 1) * 100).toFixed(1)} %)`).join(", "));
      // Темп главы: дни игры, нажатия на ящики и сданные заказы. Ни по одной мере луч не ускоряет главу больше чем на 15 %.
      for (const r of row) expect(r.on / r.off, `глава ${c + 1}, ${r.k}: с лучом быстрее больше чем на 15 %`).toBeGreaterThanOrEqual(0.85);
    }
    console.log(`луч маяка по боту, с лучом / без луча, в среднем по ${N} сидам; выстрелов за игру ${mean(on.map((x) => x.shots)).toFixed(0)}\n  ` + lines.join("\n  "));
  }, 600_000);
});

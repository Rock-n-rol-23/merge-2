// Проверка конфигов при сборке: схема (ajv) плюс связи между файлами.
import { readFileSync, readdirSync } from "node:fs";
import Ajv from "ajv";
const read = (p) => JSON.parse(readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8"));
const b = read("config/balance.json"), story = read("config/story.json"), regions = safe("config/zone-regions.json");
const ru = { ...read("i18n/content.ru.json"), ...(safe("i18n/ui.ru.json") ?? {}) };
const en = { ...read("i18n/content.en.json"), ...(safe("i18n/ui.en.json") ?? {}) };
const pt = { ...read("i18n/content.pt.json"), ...(safe("i18n/ui.pt.json") ?? {}) };
/** Все языки игры: ключи у них одни и те же. */
const langs = { ru, en, pt };
function safe(p) { try { return read(p); } catch (e) { if (e.code === "ENOENT") return null; throw e; } }
const errors = [];
const need = (ok, msg) => { if (!ok) errors.push(msg); };

const pos = { type: "integer", minimum: 1 }, nn = { type: "number", minimum: 0 }, p01 = { type: "number", minimum: 0, maximum: 1 };
const drops = { type: "array", minItems: 1, items: { type: "object", required: ["item", "p"], properties: { item: { type: "string" }, p: p01 }, additionalProperties: false } };
const order = { type: "object", required: ["items", "levels", "coins", "xp", "stars"], additionalProperties: { type: "array", items: nn, minItems: 2, maxItems: 2 } };
// Ступени открытия слотов заказов: после ремонта after обычных заказов становится slots.
const slotUnlock = { type: "array", minItems: 1, items: { type: "object", required: ["after", "slots"], properties: { after: { type: "string" }, slots: pos }, additionalProperties: false } };
const schema = {
  type: "object",
  required: ["version", "chains", "generators", "energy", "orders", "bubble", "sell", "storage", "collection", "chests", "calendar", "dailyTasks", "chapters", "board", "ads", "shop", "levels", "start"],
  properties: {
    chains: { type: "object", additionalProperties: { type: "object", required: ["generator", "levels"], properties: { generator: { type: ["string", "null"] }, levels: { type: "integer", minimum: 2, maximum: 8 }, collect: { type: "object", required: ["cur", "amounts"], properties: { cur: { enum: ["coins", "gems"] }, amounts: { type: "array", items: pos } } } }, additionalProperties: false } },
    generators: { type: "object", additionalProperties: { type: "object", required: ["chain", "charges", "rechargeSec", "unlock", "drops"], properties: { chain: { type: "string" }, charges: pos, rechargeSec: pos, unlock: { type: "object" }, drops }, additionalProperties: false } },
    energy: { type: "object", required: ["cap", "hardCap", "regenSec", "rewardedAmount", "rewardedPerDay", "gemAmount", "gemPrices", "nearGoal"], properties: { cap: pos, hardCap: pos, regenSec: pos, nearGoal: pos, gemPrices: { type: "array", items: pos, minItems: 1 } } },
    orders: { type: "object", required: ["slots", "slotUnlock", "mix", "easy", "medium", "hard", "bonus"], properties: { slots: pos, slotUnlock, easy: order, medium: order, hard: order, mix: { type: "object", additionalProperties: p01 } } },
    sell: { type: "array", items: pos, minItems: 8 },
    collection: { type: "object", properties: { gems: { type: "array", items: pos, minItems: 8 } } },
    chapters: { type: "array", minItems: 1, items: { type: "object", required: ["id", "zones", "reward"] } },
    board: { type: "object", properties: { map: { type: "array", minItems: 9, maxItems: 9, items: { type: "string", pattern: "^[.wc1-4]{7}$" } } } },
    calendar: { type: "array", minItems: 7, maxItems: 7 },
  },
};
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
if (!ajv.validate(schema, b)) for (const e of ajv.errors) errors.push(`balance${e.instancePath} ${e.message}`);

// После финала: огоньки и гостеприимство, гонка заказов, награды альбома, место под следующую главу.
const reward = { type: "object", minProperties: 1, properties: { energy: pos, coins: pos, gems: pos, stars: pos, chest: { type: "string" }, noAds: { type: "boolean" } }, additionalProperties: false };
const byDiff = { type: "object", required: ["easy", "medium", "hard"], properties: { easy: pos, medium: pos, hard: pos }, additionalProperties: false };
const pair = { type: "array", items: { type: "number", exclusiveMinimum: 0 }, minItems: 2, maxItems: 2 };
const word = { type: "string", pattern: "^\\w+$" };
// Задача ремонта: [имя, звёзды] или [имя, звёзды, монеты].
const task = { type: "array", oneOf: [{ items: [word, pos], minItems: 2, maxItems: 2 }, { items: [word, pos, nn], minItems: 3, maxItems: 3 }] };
const finale = {
  type: "object",
  required: ["guests", "race", "collection", "dailyTasks", "start", "chapters"],
  properties: {
    start: { type: "object", required: ["energy", "coins", "gems", "stars", "lights"], additionalProperties: nn },
    guests: { type: "object", required: ["lights", "levelUp", "price", "rewards"], properties: { comment: { type: "string" }, lights: byDiff, levelUp: { type: "integer", minimum: 0, maximum: 2 }, price: { type: "object", required: ["base", "step", "cap"], properties: { base: pos, step: { type: "integer", minimum: 0 }, cap: pos }, additionalProperties: false }, rewards: { type: "array", minItems: 1, items: reward } }, additionalProperties: false },
    race: { type: "object", required: ["hours", "everyDays", "afterChapter", "points", "rivals", "power", "par", "parShare", "follow", "lead", "rewards"], properties: { comment: { type: "string" }, hours: pos, everyDays: pos, afterChapter: pos, points: byDiff, rivals: { type: "array", minItems: 1, uniqueItems: true, items: word }, power: pair, par: { type: "object", required: ["first", "min", "max"], properties: { first: pos, min: pos, max: pos }, additionalProperties: false }, parShare: { type: "number", exclusiveMinimum: 0 }, follow: p01, lead: pos, rewards: { type: "array", minItems: 1, items: reward } }, additionalProperties: false },
    collection: { type: "object", required: ["gems", "chain", "album"], properties: { chain: reward, album: reward } },
    dailyTasks: { type: "object", required: ["pool", "afterFinale"], properties: { afterFinale: { type: "object", additionalProperties: { type: "object", required: ["id", "goal"], properties: { id: { type: "string" }, goal: pos }, additionalProperties: false } } } },
    chapters: { type: "array", items: { type: "object", properties: { id: pos, draft: { type: "boolean" }, comment: { type: "string" }, zones: { type: "array", minItems: 1, items: { type: "object", required: ["id", "tasks"], properties: { id: word, tasks: { type: "array", minItems: 1, items: task } }, additionalProperties: false } }, reward }, additionalProperties: false } },
  },
};
if (!ajv.validate(finale, b)) for (const e of ajv.errors) errors.push(`balance${e.instancePath} ${e.message}`);
// Заготовка главы ("draft": true) в игру не входит: связи, сцены и тексты проверяются только у включённых глав.
// node tools/validate-config.mjs --drafts проверяет так, будто заготовки включены, и показывает, чего им не хватает.
const withDrafts = process.argv.includes("--drafts"), drafts = b.chapters.filter((c) => c.draft).map((c) => c.id);
b.chapters.forEach((c, k) => {
  need(c.id === k + 1, `chapters: глава ${c.id} стоит ${k + 1}-й, номера идут по порядку с 1`);
  need(c.draft || !b.chapters.slice(0, k).some((x) => x.draft), `chapters: глава ${c.id} включена, а перед ней заготовка`);
});
if (!withDrafts) b.chapters = b.chapters.filter((c) => !c.draft);
need(b.chapters.length >= 1, "chapters: нет ни одной включённой главы");

const known = (id) => { const m = /^(\w+)\.(\d+)$/.exec(id); return !!m && b.chains[m[1]] && +m[2] >= 1 && +m[2] <= b.chains[m[1]].levels; };
for (const [id, g] of Object.entries(b.generators)) {
  need(b.chains[g.chain]?.generator === id, `генератор ${id}: цепочка ${g.chain} не ссылается на него`);
  need(Math.abs(g.drops.reduce((a, d) => a + d.p, 0) - 1) < 1e-6, `генератор ${id}: сумма шансов не 1`);
  g.drops.forEach((d) => need(known(d.item), `генератор ${id}: нет предмета ${d.item}`));
}
for (const [id, c] of Object.entries(b.chests)) c.table.forEach((d) => need(known(d.item), `сундук ${id}: нет предмета ${d.item}`));
[...b.board.webItems, ...b.board.crateItems, b.bubble.popItem, ...b.ftue.orders.flatMap((o) => o.items)].forEach((i) => need(known(i), `нет предмета ${i}`));
need(Math.abs(Object.values(b.orders.mix).reduce((a, x) => a + x, 0) - 1) < 1e-6, "orders.mix: сумма не 1");
// Обучение: шаги идут по очереди, поэтому поле и заказы первых минут заданы числом, а не случаем.
{
  const cellAt = ([x, y]) => b.board.map[y]?.[x], spot = (x) => Array.isArray(x.at) && x.at.length === 2;
  const first = b.ftue.orders[0], nails = b.board.start.filter((x) => x.id === "tools.1").length, [, want] = /^tools\.(\d+)$/.exec(first?.items[0] ?? "") ?? [];
  need(Number.isInteger(b.ftue.genTaps) && b.ftue.genTaps >= 1 && b.ftue.genTaps <= 5, "ftue.genTaps: от 1 до 5 нажатий на ящик");
  b.ftue.orders.forEach((o, i) => need(o.step === undefined || (Number.isInteger(o.step) && o.step >= 2 && o.step <= 7), `ftue.orders[${i}].step: шаг от 2 до 7`));
  need(first && first.step === undefined, "ftue.orders: первый заказ стоит на панели с самого начала (без step)");
  need(b.ftue.orders.every((o, i, a) => !i || (o.step ?? 1) >= (a[i - 1].step ?? 1)), "ftue.orders: заказы идут в порядке шагов");
  // Первый заказ собирается из стартовых предметов без ящика, и после него остаётся пара для урока про паутину.
  need(want && nails >= 2 ** (want - 1) + 1, `board.start: гвоздей ${nails}, а на «${first?.items[0]}» и урок про паутину нужно ${2 ** ((want ?? 1) - 1) + 1}`);
  need(Array.isArray(b.board.preset) && b.board.preset.length >= 1, "board.preset: нужен хотя бы один предмет под паутиной для урока");
  for (const x of b.board.preset ?? []) { need(spot(x) && cellAt(x.at) === "w", `board.preset: клетка ${x.at} — не паутина`); need(known(x.id), `board.preset: нет предмета ${x.id}`); }
  need((b.board.preset ?? []).some((x) => x.id === "tools.1"), "board.preset: под паутиной нужен гвоздь — пара к тому, что остался после первого заказа");
  for (const x of b.board.start) need(spot(x) && cellAt(x.at) === ".", `board.start: клетка ${x.at} закрыта`);
  const rest = b.generatorRest;
  need(rest && rest.hintSec >= 0.5 && rest.hintSec <= b.hintSec, "generatorRest.hintSec: от 0,5 с до hintSec — пара качается раньше обычной подсказки, но не под пальцем");
  need(rest && rest.windowGapSec >= 0 && rest.windowGapSec <= 600, "generatorRest.windowGapSec: от 0 до 600 с между показами окна «Генераторы отдыхают»");
  need(rest && rest.followSec >= 5 && rest.followSec <= 300, "generatorRest.followSec: от 5 до 300 с — сколько ждём, что игрок сделает подсказанное");
  const beam = b.lighthouseBeam;
  need(beam && Number.isInteger(beam.chargePerMerge) && beam.chargePerMerge >= 1, "lighthouseBeam.chargePerMerge: целое от 1");
  need(beam && Number.isInteger(beam.threshold) && beam.threshold >= beam.chargePerMerge && beam.threshold <= 20, "lighthouseBeam.threshold: от chargePerMerge до 20 (шкала рисует столько делений)");
  need(beam && Number.isInteger(beam.firstAfterStep) && beam.firstAfterStep >= 0 && beam.firstAfterStep <= 7, "lighthouseBeam.firstAfterStep: шаг обучения от 0 до 7");
  need(Number.isInteger(b.energy.gemGuard) && b.energy.gemGuard > 0 && b.energy.gemGuard <= b.energy.cap, "energy.gemGuard: от 1 до energy.cap");
  need(Number.isInteger(b.tips?.storageFree) && b.tips.storageFree >= 0 && b.tips.storageFree < 10, "tips.storageFree: от 0 до 9 свободных клеток");
}
need(b.storage.start + b.storage.coinPrices.length + b.storage.gemPrices.length === b.storage.max, "storage: цен не столько, сколько ячеек");
const tasks = b.chapters.flatMap((c) => c.zones.flatMap((z) => z.tasks.map(([t]) => `${z.id}.${t}`)));
need(new Set(tasks).size === tasks.length, "повтор задачи ремонта");
Object.values(b.board.zoneUnlocks).forEach((t) => need(tasks.includes(t), `zoneUnlocks: нет задачи ${t}`));
for (const id of Object.keys(story.scenes)) need(tasks.includes(id) || /^ch\d\.end$/.test(id), `сцена ${id}: нет такой задачи`);
// У каждой включённой главы есть сцена конца: без записи в story.chapterEnd глава закончилась бы молча.
for (const c of b.chapters) need(story.scenes[story.chapterEnd?.[c.id]], `глава ${c.id}: в story.json нет сцены конца главы (chapterEnd.${c.id} и сама сцена)`);
// Сундуки в наградах существуют.
const rewards = { "collection.chain": b.collection.chain, "collection.album": b.collection.album, dailyBox: b.dailyBox, "dailyTasks.reward": b.dailyTasks.reward };
b.guests.rewards.forEach((r, k) => (rewards[`guests.rewards[${k}]`] = r));
b.race.rewards.forEach((r, k) => (rewards[`race.rewards[${k}]`] = r));
b.chapters.forEach((c) => (rewards[`chapters ${c.id}`] = c.reward));
b.calendar.forEach((r, k) => (rewards[`calendar[${k}]`] = r));
b.dailyTasks.milestones.forEach((m, k) => (rewards[`dailyTasks.milestones[${k}]`] = m.reward));
for (const [where, r] of Object.entries(rewards)) need(!r?.chest || r.chest in b.chests, `${where}: нет сундука ${r?.chest}`);
// Гостеприимство: цена не убывает и упирается в потолок, поэтому следующий уровень всегда достижим.
need(b.guests.price.cap >= b.guests.price.base, "guests.price: потолок ниже начальной цены");
// Огоньков за заказ не больше 10: столько хранит заказ в сохранении (src/core/save.ts), как и звёзд.
need(Math.max(...Object.values(b.guests.lights)) <= 10, "guests.lights: больше 10 огоньков за заказ сохранение не хранит");
// Гонка: соседей хватает на все призовые места, следующая не начинается раньше конца прошлой, а сосед,
// который догоняет игрока, его не обгоняет (иначе первое место не взять, сколько ни играй).
need(b.race.rewards.length <= b.race.rivals.length + 1, "race.rewards: призовых мест больше, чем участников");
need(!b.race.rivals.includes("me"), 'race.rivals: имя "me" занято игроком в таблице гонки');
need(b.race.everyDays * 24 >= b.race.hours, "race: следующая гонка начинается раньше, чем кончается прошлая");
need(b.race.power[0] <= b.race.power[1], "race.power: сначала меньшее, потом большее");
need(b.race.par.min <= b.race.par.first && b.race.par.first <= b.race.par.max, "race.par: first должно лежать между min и max");
need(b.race.power[1] * b.race.follow < 1, "race: power × follow должно быть меньше 1, иначе догоняющий сосед всегда впереди");
need(b.chapters.some((c) => c.id === b.race.afterChapter), `race.afterChapter: нет главы ${b.race.afterChapter}`);
// Задания дня: замена после финала называет задание из набора и не совпадает с ним.
const daily = b.dailyTasks.pool.map((d) => d.id);
need(b.dailyTasks.perDay <= daily.length, `dailyTasks.perDay: заданий на день ${b.dailyTasks.perDay}, а придумано ${daily.length}`);
b.dailyTasks.milestones.forEach((m) => need(m.at <= b.dailyTasks.perDay, `dailyTasks.milestones: награда за ${m.at} заданий, а в день их ${b.dailyTasks.perDay}: получить её нельзя`));
for (const [from, to] of Object.entries(b.dailyTasks.afterFinale)) need(daily.includes(from) && !daily.includes(to.id), `dailyTasks.afterFinale: ${from} → ${to.id}: первого нет в наборе или второе в нём уже есть`);
need(b.dailyTasks.afterFinale.repair, "dailyTasks.afterFinale: после финала задание на ремонт должно на что-то заменяться");

// Первые минуты. Слоты заказов открываются по ходу сюжета и доходят до orders.slots.
const steps = b.orders.slotUnlock ?? [], cost = b.chapters.flatMap((c) => c.zones.flatMap((z) => z.tasks.map(([, stars, coins]) => ({ stars, coins: coins ?? 0 }))));
steps.forEach((u, k) => {
  need(tasks.includes(u.after), `orders.slotUnlock: нет задачи ${u.after}`);
  need(u.slots <= b.orders.slots, `orders.slotUnlock: после ${u.after} слотов ${u.slots}, а всего их ${b.orders.slots}`);
  if (k) need(tasks.indexOf(u.after) > tasks.indexOf(steps[k - 1].after) && u.slots > steps[k - 1].slots, `orders.slotUnlock: ступень ${u.after} должна идти позже предыдущей и открывать больше слотов`);
});
need(steps.at(-1)?.slots === b.orders.slots, "orders.slotUnlock: последняя ступень должна открывать все orders.slots");
// Пока обычных заказов нет, звёзды дают только обучающие: их должно хватить до первой ступени, иначе игрок застрянет.
const train = b.ftue.orders, sum = (list, k) => list.reduce((a, x) => a + x[k], 0), upTo = (n) => cost.slice(0, n);
need(train.length >= 1 && train.length <= b.orders.slots, "ftue.orders: обучающих заказов должно быть от одного до orders.slots");
const first = tasks.indexOf(steps[0]?.after) + 1;
need(sum(train, "stars") >= sum(upTo(first), "stars") && sum(train, "coins") >= sum(upTo(first), "coins"), `ftue.orders: наград не хватает на ремонты до ${steps[0]?.after}, а других заказов до него нет`);
// Первый ремонт — после одного любого обучающего заказа, второй — после двух.
need(train.every((o) => o.stars >= cost[0].stars && o.coins >= cost[0].coins), `ftue.orders: одного заказа должно хватать на первый ремонт (${tasks[0]})`);
need(sum(train, "stars") >= sum(upTo(2), "stars") && sum(train, "coins") >= sum(upTo(2), "coins"), `ftue.orders: двух заказов должно хватать на второй ремонт (${tasks[1]})`);
// Первый сундук — награда не позже конца главы 1; то, что можно забрать в первую минуту, сундуков не даёт.
need(b.chapters[0].reward.chest in b.chests, "первый сундук: награда главы 1 должна давать сундук");
need(b.energy.cap + (b.dailyBox.energy ?? 0) + Math.max(...b.calendar.map((r) => r.energy ?? 0)) <= b.energy.hardCap, "подарок и коробка дня: их энергия помещается вместе с полным запасом, иначе утром их нельзя забрать");
need(!b.calendar[0].chest && !b.dailyBox.chest, "первый сундук: подарок первого дня и ежедневная коробка не дают сундук, он отвлёк бы от первого ремонта");

const keys = [];
for (const [c, cfg] of Object.entries(b.chains)) { keys.push(`chain.${c}`); for (let l = 1; l <= cfg.levels; l++) keys.push(`item.${c}.${l}`); }
Object.keys(b.generators).forEach((g) => keys.push(`gen.${g}`));
Object.keys(b.chests).forEach((g) => keys.push(`chest.${g}`));
tasks.forEach((t) => keys.push(`task.${t}`));
b.race.rivals.forEach((r) => keys.push(`race.rival.${r}`));
[...daily, ...Object.values(b.dailyTasks.afterFinale).map((d) => d.id)].forEach((d) => keys.push(`tasks.${d}`));
b.chapters.forEach((c) => { keys.push(`chapter.${c.id}.title`, `chapter.${c.id}.cliff`); c.zones.forEach((z) => keys.push(`zone.${z.id}`)); });
for (const [s, lines] of Object.entries(story.scenes)) lines.forEach((l, i) => { keys.push(`story.${s}.${i}`, `char.${l.who}`); });
const slots = (v) => [...String(v).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
for (const [l, d] of Object.entries(langs)) {
  for (const k of keys) need(d[k], `${l}: нет ключа ${k}`);
  // Ключи у всех языков одни, пустых строк нет, и подстановки ({n}, {name}) те же, что в русской строке.
  for (const k of Object.keys(ru)) need(k in d, `${l}: нет ключа ${k}`);
  for (const [k, v] of Object.entries(d)) {
    need(k in ru, `ru: нет ключа ${k} (есть в ${l})`);
    need(typeof v === "string" && v.trim() !== "", `${l}: пустая строка ${k}`);
    if (k in ru) need(slots(v) === slots(ru[k]), `${l}: в строке ${k} подстановки {${slots(v)}}, а в русской {${slots(ru[k])}}`);
    if (k.startsWith("story.")) need([...v].length <= 90, `${l}: ${k} длиннее 90 знаков`);
  }
}
if (regions) for (const t of tasks) { const [z, o] = t.split("."); const r = regions[z]?.[o]; need(r && [r, ...(r.also ?? [])].every((q) => [q.x, q.y, q.rx, q.ry].every((v) => v >= 0 && v <= 1)), `zone-regions: нет области ${t}`); }
// Слои поломок (zone-damage.json): место и ремонт существуют, у ремонта есть мазки, файл художника назван по месту и ремонту.
// У каждого ремонта игры должно быть разрушенное «до» — нарисованное (zone-ruined.json) или слоем: иначе место покажется целым.
const damage = safe("config/zone-damage.json"), drawn = safe("config/zone-ruined.json") ?? {};
if (damage) {
  need(typeof damage.dir === "string" && /^[\w/-]+$/.test(damage.dir), "zone-damage: dir — папка внутри public/assets, без точек и пробелов");
  need(typeof damage.file === "string" && damage.file.includes("{zone}") && damage.file.includes("{task}"), "zone-damage: в имени файла file нужны {zone} и {task}");
  for (const [z, list] of Object.entries(damage.zones ?? {})) {
    need(!(z in drawn), `zone-damage: у места ${z} уже есть нарисованное «до» (zone-ruined.json) — слои поломок ему не нужны`);
    for (const [o, marks] of Object.entries(list)) {
      need(tasks.includes(`${z}.${o}`), `zone-damage: нет ремонта ${z}.${o}`);
      need(Array.isArray(marks) && marks.length > 0 && marks.every((m) => m && typeof m.k === "string"), `zone-damage: у ${z}.${o} нет мазков или у мазка нет вида k`);
    }
  }
  for (const t of tasks) { const [z, o] = t.split("."); need(z in drawn || damage.zones?.[z]?.[o], `zone-damage: у ремонта ${t} нет поломки — место показалось бы целым`); }
}

// Строки интерфейса и код сходятся в обе стороны: опечатка в ключе показала бы игроку сам ключ, а забытую строку
// переводили бы зря. Составные ключи (`gen.${id}`) подходят по началу и концу.
const ui = Object.keys(safe("i18n/ui.ru.json") ?? {}), src = new URL("../src/", import.meta.url), heads = new Set(ui.map((k) => k.split(".")[0]));
const code = readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8")).join("\n");
const said = new Set([...code.matchAll(/["'`]([a-z]+(?:\.[a-zA-Z0-9]+)+)["'`]/g)].map((m) => m[1])), made = [...code.matchAll(/`([a-zA-Z]+\.[a-zA-Z.]*)\$\{[^}]*\}([a-zA-Z.]*)`/g)];
for (const k of ui) need(said.has(k) || made.some(([, a, z]) => k.startsWith(a) && k.endsWith(z)), `ui: строка ${k} нигде не показана — покажите её или удалите`);
for (const k of said) need(!heads.has(k.split(".")[0]) || k in ru, `ui: код показывает ${k}, а такой строки нет`);

if (errors.length) { console.error(`Конфиги: ${errors.length} ошибок\n- ` + errors.slice(0, 40).join("\n- ")); process.exit(1); }
if (drafts.length) console.log(withDrafts ? `Заготовки глав проверены как включённые: ${drafts.join(", ")}` : `Заготовки глав (в игру не входят): ${drafts.join(", ")}`);
console.log(`Конфиги в порядке: задач ${tasks.length}, сцен ${Object.keys(story.scenes).length}, языков ${Object.keys(langs).length}, ключей ${Object.keys(ru).length}${regions ? "" : " (zone-regions.json ещё нет)"}`);

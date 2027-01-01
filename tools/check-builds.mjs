// Сборки площадок из списка «Нельзя сломать»: npm run builds [-- yandex crazygames poki].
// Каждая собирается своей командой из package.json, в её папке лежит index.html, код ходит к SDK своей площадки
// и не несёт чужих (правило 9 в AGENTS.md), а вес укладывается в те же пределы, что у основной сборки.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Адрес SDK, по которому сборку площадки отличают от остальных: из src/platform/<площадка>.ts. */
const SDK = { yandex: "/sdk.js", crazygames: "sdk.crazygames.com/crazygames-sdk-v3.js", poki: "game-cdn.poki.com/scripts/v2/poki-sdk.js" };
/** Чего в этих трёх сборках быть не должно вовсе: SDK площадок, которые собираются своими командами. */
const FOREIGN = { vk: "unpkg.com/@vkontakte/vk-bridge", gamedistribution: "html5.api.gamedistribution.com" };
/** Счётчик Метрики подключается, только если при сборке задан VITE_YM_ID: без него игра наружу не ходит. */
const METRICA = "mc.yandex.ru/metrika";
const want = process.argv.slice(2), names = want.length ? want : Object.keys(SDK);
const unknown = names.filter((n) => !Object.hasOwn(SDK, n));
if (unknown.length) { console.error(`Нет такой площадки: ${unknown.join(", ")}. Есть: ${Object.keys(SDK).join(" ")}`); process.exit(1); }

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error("  ✗ " + msg); } };
for (const name of names) {
  const dir = `dist-${name}`, t = Date.now();
  console.log(name);
  // Ошибки типов tsc пишет в обычный вывод: он нужен, только если сборка упала.
  const built = spawnSync(npm, ["run", "--silent", `build:${name}`], { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
  ok(built.status === 0, `npm run build:${name} кончилась с кодом ${built.status}`);
  if (built.status !== 0) { console.error(built.stdout); continue; }
  ok(existsSync(join(dir, "index.html")), `в ${dir} нет index.html`);
  const files = [];
  (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dir);
  const code = files.filter((f) => /\.(js|html)$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
  ok(code.includes(SDK[name]), `в сборке ${name} нет адреса её SDK (${SDK[name]})`);
  for (const [other, src] of Object.entries(SDK)) if (other !== name) ok(!code.includes(src), `в сборке ${name} остался SDK чужой площадки: ${other}`);
  for (const [other, src] of Object.entries(FOREIGN)) ok(!code.includes(src), `в сборке ${name} остался SDK чужой площадки: ${other}`);
  if (!process.env.VITE_YM_ID) ok(!code.includes(METRICA), `в сборке ${name} есть адрес Метрики, хотя VITE_YM_ID не задан`);
  const weight = spawnSync(process.execPath, ["tools/weight.mjs", dir], { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
  ok(weight.status === 0, `вес сборки ${name} вышел за пределы`);
  console.log(`  ${weight.stdout.trim()}, ${((Date.now() - t) / 1000).toFixed(0)} с`);
}
console.log(fails ? `\nНе прошло: ${fails}` : `\nСборки собраны: ${names.join(", ")}`);
process.exit(fails ? 1 : 0);

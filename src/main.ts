import "@fontsource-variable/nunito/index.css";
import "./style.css";
import { App } from "./app";
import { LANGS, type Lang } from "./core/types";
import { setLang, t } from "./i18n";
import { createPlatform } from "./platform";
import { addSink, installErrorTracking } from "./services/analytics";
import type { Regions } from "./view/manor";
import * as Tween from "./view/tween";

installErrorTracking();
const q = new URLSearchParams(location.search), debug = q.has("debug");
if (debug) addSink((e) => console.debug("[analytics]", e.name, e.params));
// Метрика — только если при сборке задан номер счётчика, и только на своей странице и в Яндекс Играх. Без номера её кода
// в сборке нет вовсе, и игра никуда наружу не ходит. В VK она выключена: в адресе страницы там номер игрока.
if (import.meta.env.VITE_YM_ID && (__PLATFORM__ === "standalone" || __PLATFORM__ === "yandex")) void import("./platform/metrica").then((m) => addSink(m.metricaSink(import.meta.env.VITE_YM_ID!))).catch(() => {});

async function boot() {
  const pf = await createPlatform();
  const forced = LANGS.find((l) => l === q.get("lang")) as Lang | undefined;
  setLang(forced ?? pf.getLanguage());
  if (debug && q.has("reset")) { localStorage.removeItem("lighthouse-manor.save"); localStorage.removeItem("lighthouse-manor.funnel"); }
  const regions = Object.values(import.meta.glob("./config/zone-regions.json", { eager: true, import: "default" }))[0] as Regions | undefined;
  await document.fonts.load('800 16px "Nunito Variable"', "Аа").catch(() => {});
  // Отчёт воронки файлом: на своей странице или в отладке, и только по ?analytics=1.
  const report = q.get("analytics") === "1" && (__PLATFORM__ === "standalone" || debug);
  const app = new App(pf, document.getElementById("app")!, regions ?? {}, forced, report);
  await app.start();
  if (debug) Object.assign(window, { __game: app, __tween: Tween });
  document.getElementById("splash")?.remove();
  pf.ready();
}
boot().catch((e) => {
  console.error(e);
  const s = document.getElementById("splash") ?? document.body.appendChild(document.createElement("div"));
  const b = document.createElement("button");
  b.className = "btn cta"; b.textContent = t("error.reload"); b.onclick = () => location.reload();
  s.replaceChildren(Object.assign(document.createElement("h1"), { textContent: t("error.title") }), Object.assign(document.createElement("p"), { textContent: t("error.text") }), b);
});

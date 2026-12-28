import "@fontsource-variable/nunito/index.css";
import "./style.css";
import { App } from "./app";
import { setLang, t } from "./i18n";
import { createPlatform } from "./platform";
import { addSink, installErrorTracking } from "./services/analytics";
import type { Regions } from "./view/manor";
import * as Tween from "./view/tween";

installErrorTracking();
const q = new URLSearchParams(location.search), debug = q.has("debug");
if (debug) addSink((e) => console.debug("[analytics]", e.name, e.params));

async function boot() {
  const pf = await createPlatform();
  const forced = q.get("lang") === "en" ? "en" : q.get("lang") === "ru" ? "ru" : undefined;
  setLang(forced ?? pf.getLanguage());
  document.title = t("game.title");
  if (debug && q.has("reset")) localStorage.removeItem("lighthouse-manor.save");
  const regions = Object.values(import.meta.glob("./config/zone-regions.json", { eager: true, import: "default" }))[0] as Regions | undefined;
  await document.fonts.load('800 16px "Nunito Variable"', "Аа").catch(() => {});
  const app = new App(pf, document.getElementById("app")!, regions ?? {}, forced);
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

import type { Lang } from "../core/types";
import ruC from "./content.ru.json";
import enC from "./content.en.json";
import ruU from "./ui.ru.json";
import enU from "./ui.en.json";
import ptC from "./content.pt.json";
import ptU from "./ui.pt.json";

/** Тире не начинает строку: пробел перед ним неразрывный. */
const glue = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).map(([k, s]) => [k, s.replace(/ —/g, "\u00a0—")]));
const dict: Record<Lang, Record<string, string>> = { ru: glue({ ...ruC, ...ruU }), en: glue({ ...enC, ...enU }), pt: glue({ ...ptC, ...ptU }) };
let lang: Lang = "ru";

export function setLang(l: Lang) { lang = l; if (typeof document !== "undefined") document.documentElement.lang = l; }
export const getLang = () => lang;
export function t(key: string, vars?: Record<string, string | number>): string {
  const s = dict[lang][key] ?? dict.en[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? "")) : s;
}
/** Название фишки: предмет, генератор или сундук. */
export const pieceName = (id: string) =>
  id.startsWith("gen:") ? t(`gen.${id.slice(4)}`) : id.startsWith("chest:") ? t(`chest.${id.slice(6)}`) : t(`item.${id}`);
export function fmtTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 86400) return t("time.d", { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600) });
  if (s >= 3600) return t("time.h", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
  return t("time.m", { m: Math.floor(s / 60), s: String(s % 60).padStart(2, "0") });
}

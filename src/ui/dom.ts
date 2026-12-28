import type { Atlas } from "../view/stage";

type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;
/** Маленький конструктор DOM: текст всегда через textContent, без innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | false | undefined)[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (k === "class") n.className = String(v);
    else n.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c) n.append(c);
  return n;
}
let items: Atlas, ui: Atlas;
export function setAtlases(i: Atlas, u: Atlas) { items = i; ui = u; }
/** Иконка интерфейса или предмет из атласа; рисованная, не шрифтовая. */
export const icon = (name: string, cls = "") => el("i", { class: `ic ${cls}`, style: ui.css(name), "aria-hidden": "true" });
export const item = (id: string, cls = "") => el("i", { class: `ic ${cls}`, style: items.css(id), "aria-hidden": "true" });
/** Центр элемента в координатах фрейма до увеличения: там же рисует холст. */
export const center = (n: Element, host: HTMLElement) => {
  const a = n.getBoundingClientRect(), b = host.getBoundingClientRect(), k = b.width / host.offsetWidth || 1;
  return { x: (a.left + a.width / 2 - b.left) / k, y: (a.top + a.height / 2 - b.top) / k };
};
export const bump = (n: Element, reduced = false) => {
  if (reduced) return;
  n.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 180, easing: "ease-out" });
};

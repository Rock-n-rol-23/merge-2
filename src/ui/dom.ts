import { ASSET, type Atlas } from "../view/stage";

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
/**
 * Картинка не пришла: просим её снова, сам браузер второй попытки не делает. Адрес каждый раз новый: прежний запрос мог
 * повиснуть, и браузер ждал бы его ответа, а не просил заново; битый ответ мог остаться в кэше.
 */
export const reask = (n: HTMLImageElement) => {
  if (n.complete && n.naturalWidth) return;
  const [src = "", own] = n.src.split("?"), last = tries.get(src) ?? 0, no = last > Number(own ?? 0) ? last : last + 1;
  tries.set(src, no);
  n.src = `${src}?${no}`;
};
/** Каким запросом картинку просили в последний раз. Реплики и карточки сменяются, а новый портрет сразу берёт этот адрес, а не битый. */
const tries = new Map<string, number>();
/**
 * Картинка, которая добивается своего сама. Не загрузилась — её место пустое, а не рамка с битой картинкой, пока она не
 * придёт. Через 3 секунды она просит себя снова, потом через 6 и так далее, но не реже раза в минуту. Молчит дольше 8 секунд — запрос
 * повис, его бросают; на медленной сети следующему дают вдвое больше. kept — узел ещё вернётся на экран, даже если его сняли.
 */
const picture = (src: string, cls: string, kept = false) => {
  let pause = 3000, patience = 8000, timer = 0; const no = tries.get(new URL(src, document.baseURI).href);
  const later = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(ask, ms); };
  const ask = () => {
    if ((n.complete && n.naturalWidth) || !(kept || n.isConnected)) return;
    reask(n); patience = Math.min(patience * 2, 120_000); later(patience);
  };
  const n = el("img", { class: cls, src: no ? `${src}?${no}` : src, alt: "", draggable: "false", onload: () => { n.style.visibility = ""; }, onerror: () => {
    n.style.visibility = "hidden";
    later(pause); pause = Math.min(pause * 2, 60_000);
  } });
  later(patience);
  return n;
};
/** Портрет персонажа. */
export const portrait = (who: string, mood: string, cls = "", kept = false) => picture(ASSET(`portraits/${who}_${mood}.webp`), cls, kept);
/** Картинка места на кнопке. */
export const place = (src: string) => picture(src, "place", true);
/** Центр элемента в координатах фрейма до увеличения: там же рисует холст. */
export const center = (n: Element, host: HTMLElement) => {
  const a = n.getBoundingClientRect(), b = host.getBoundingClientRect(), k = b.width / host.offsetWidth || 1;
  return { x: (a.left + a.width / 2 - b.left) / k, y: (a.top + a.height / 2 - b.top) / k };
};
/**
 * Когда палец нажал на самом деле, по часам performance.now(). На занятом телефоне обработчик опаздывает: считая от него,
 * второе касание двойного нажатия придёт уже «после» защиты и купит ещё раз или отменит продажу. Метке события верим,
 * только если она похожа на правду: у старых WebView там бывает ноль или другие часы, и кнопка перестала бы отвечать.
 * Метка старше трёх секунд — это либо страница всё это время висела, либо часы разошлись (телефон спал). Различает их
 * пульс: пока страница висит, он молчит. Верим старой метке, только если пульса после касания не было или он был один,
 * только что, после долгого молчания: страница отвисла, и её таймер успел раньше касания.
 */
export const tappedAt = (e: Event) => {
  const now = performance.now(), t = e.timeStamp;
  if (t <= 0 || t > now) return now;
  return now - t < 3000 || alive < t + 1000 || (hung.from < t + 1000 && now - hung.to < 1000) ? t : now;
};
/** Когда страница в последний раз была свободна и когда она в последний раз молчала дольше секунды. Пульс запускает dropGhosts; пока его нет, старым меткам не верим. */
let alive = Infinity;
const hung = { from: Infinity, to: 0 };
const GHOST_MS = 500, GHOST_PX = 28, BEAT_MS = 900, GUARD_MAX = 1500, WAIT_MS = 5000, SAME_MS = 4;
/**
 * Второе касание двойного нажатия, которое пришло уже в другую кнопку: экран успел смениться, а палец целился в прежнюю.
 * Такое касание ничего не делает. Повтор по той же кнопке, реплике, ячейке или полю работает сразу; клавиатуры это не касается.
 * at — когда было прошлое касание. Экран, окно или разговор появились позже него (грузилась картинка, окно ждало паузы) —
 * отсчёт ведут от первого кадра, который игрок увидел (fresh): до него палец ещё метит в старую кнопку.
 * Палец, который стучит, остановиться сразу не может: по ящику бьют раз в 0,3–0,6 с, энергия кончается, окно открывается
 * прямо под ударом, и следующий купил бы энергию за кристаллы. Поэтому отброшенное касание продлевает защиту на шаг, с
 * которым игрок стучит, с запасом (×1,4), но не дальше полутора секунд от первого кадра (shown): потом кнопка обязана
 * отвечать. Реже раза в 0,9 с — это уже не стук, а отдельные касания: их защита не продлевает.
 */
export const dropGhosts = () => {
  let screen = 0;
  /** Экран сменился. more — на сколько мс защита длиннее обычной: разговор листают ритмично, и он кончается прямо под ударом. */
  const s = { at: -1e9, shown: -1e9, fresh(more = 0) { screen++; s.at = Infinity; requestAnimationFrame(() => setTimeout(() => { s.shown = performance.now(); if (s.at === Infinity) s.at = s.shown + more; })); } };
  type Tap = { x: number; y: number; on: Element | "slots"; screen: number };
  /** Во что попали. Ячейки хранилища перерисовываются после каждого касания, поэтому узнаём их по имени, а не по узлу. */
  const hit = (e: Event): Tap["on"] => { const n = e.target as Element; return n.closest?.(".slots") ? "slots" : n.closest?.(".dialog") ?? n.closest?.("button") ?? n; };
  const near = (a: Tap, e: PointerEvent) => Math.hypot(e.clientX - a.x, e.clientY - a.y) < GHOST_PX;
  /** Пальцев может быть несколько: у каждого своё касание. null — касание отброшено. */
  const downs = new Map<number, Tap | null>();
  let last: Tap | null = null;
  /**
   * Отпущенные касания, щелчки которых ещё не пришли: tap — само касание (null — отброшенное), t — метка события, at — когда
   * его обработали. Когда страница висит, Chrome отдаёт оба касания двойного нажатия раньше обоих щелчков, и последнее
   * касание для первого щелчка уже чужое. Щелчок несёт метку времени своего касания (Chrome) или более позднюю (Safari),
   * поэтому его касание — последнее из тех, что не позже щелчка. Номеру касания не верим: в Firefox и у пера он у всех один,
   * в старом Safari у щелчка свой. Касание без щелчка (поле, погашенная кнопка, палец съехал) чужой щелчок так не заберёт:
   * у следующего щелчка есть своё касание, и оно позже. Щелчок забирает только своё: остальные щелчки могут быть ещё в пути.
   */
  let ups: { tap: Tap | null; t: number; at: number }[] = [];
  alive = performance.now(); setInterval(() => { const now = performance.now(); if (now - alive > 1000) { hung.from = alive; hung.to = now; } alive = now; }, 250);
  let was = -1e9; // когда было прошлое касание, принятое или отброшенное: из него виден шаг стука
  let dead = false; // последнее касание отброшено
  addEventListener("pointerdown", (e) => {
    const T = tappedAt(e), beat = T - was, on = hit(e), ghost = !!last && T - s.at < GHOST_MS && near(last, e) && on !== last.on;
    was = T; dead = ghost;
    downs.set(e.pointerId, ghost ? null : { x: e.clientX, y: e.clientY, on, screen });
    const now = performance.now(); ups = ups.filter((u) => now - u.at < WAIT_MS); // щелчка так и не было
    if (!ghost) return;
    e.stopImmediatePropagation();
    if (beat < BEAT_MS) s.at = Math.max(s.at, Math.min(T + beat * 1.4, s.shown + GUARD_MAX) - GHOST_MS);
  }, true);
  // Отброшенное касание не уводит и фокус: иначе Enter перестал бы листать разговор, который открылся под пальцем.
  addEventListener("mousedown", (e) => { if (dead) e.preventDefault(); }, true);
  addEventListener("pointerup", (e) => {
    const d = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    if (d !== undefined) ups.push({ tap: d, t: e.timeStamp, at: performance.now() });
    if (d && near(d, e)) { last = d; if (s.at !== Infinity) s.at = tappedAt(e); } // перетаскивание касанием не считается
  }, true);
  addEventListener("pointercancel", (e) => { downs.delete(e.pointerId); }, true);
  addEventListener("click", (e) => {
    // Экран сменился между касанием и щелчком: щелчок пришёл в кнопку, которой под пальцем ещё не было.
    if (!e.detail) return; // клавиша или el.click(): касания у такого щелчка нет, чужое он не забирает
    let k = ups.length - 1; while (k >= 0 && ups[k].t > e.timeStamp + SAME_MS) k--;
    if (k < 0) k = ups.length - 1; // часы щелчка другие (старый WebView): его касание — последнее, как было всегда
    const tap = ups.splice(k, 1)[0]?.tap;
    const late = !!tap && tap.screen !== screen && hit(e) !== tap.on;
    if (tap === null || late) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  return s;
};
/**
 * Держат ли сейчас нажатой кнопку внутри root. Пока держат, перерисовывать её нельзя: нажатие пропало бы вместе с кнопкой.
 * :active тут не годится: на сенсорном экране он живёт ещё до 0,7 с после касания, и ответ опаздывал бы на столько же.
 * released — кнопку отпустили мимо, отложенную перерисовку можно сделать.
 */
export const holding = (root: HTMLElement, released: () => void) => {
  const s = { held: false }; let timer = 0;
  const free = (ms: number) => { if (!s.held) return; clearTimeout(timer); timer = window.setTimeout(() => { s.held = false; released(); }, ms); };
  root.addEventListener("pointerdown", () => { clearTimeout(timer); s.held = true; });
  root.addEventListener("click", () => { clearTimeout(timer); s.held = false; }, true);
  for (const k of ["pointerup", "pointercancel"] as const) addEventListener(k, () => free(120));
  // Пробел нажимает кнопку, когда его отпускают. Отпустили уже в другой программе — ждём не дольше четырёх секунд.
  root.addEventListener("keydown", (e) => { if (e.key === " " && !s.held) { s.held = true; free(4000); } });
  addEventListener("keyup", (e) => { if (e.key === " ") free(120); });
  return s;
};
/**
 * Изменились одни цифры — меняем их на месте. Карточка с таймером обновляется каждую секунду, и новая кнопка каждый раз
 * теряла бы фокус, а щелчок на занятом телефоне приходился бы в уже снятую. false — это другая карточка, её собирают заново.
 */
export const retime = (root: HTMLElement, kids: Node[]): boolean => {
  const next = el("div", {}, ...kids), shape = (n: HTMLElement) => n.innerHTML.replace(/\d+/g, "0");
  if (shape(root) !== shape(next)) return false;
  const nodes = (n: HTMLElement) => { const w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), out: Node[] = []; while (w.nextNode()) out.push(w.currentNode); return out; };
  const fresh = nodes(next);
  nodes(root).forEach((n, i) => {
    const f = fresh[i]!;
    if (n instanceof Element) for (const a of (f as Element).attributes) { if (n.getAttribute(a.name) !== a.value) n.setAttribute(a.name, a.value); }
    else if (n.nodeValue !== f.nodeValue) n.nodeValue = f.nodeValue;
  });
  return true;
};
const pulsed = new WeakMap<Element, { at: number; a: Animation }>();
/**
 * Короткий отклик масштабом: 1 → to → 1 за ms. На один элемент — не чаще раза в gap мс; новый отклик снимает прежний,
 * поэтому серия прилётов не складывается в дрожь. Ввод не занимает. false — отклика не было.
 */
export const pulse = (n: Element, reduced = false, to = 1.12, ms = 160, gap = 0): boolean => {
  if (reduced) return false;
  const now = performance.now(), last = pulsed.get(n);
  if (last && now - last.at < gap) return false;
  last?.a.cancel();
  pulsed.set(n, { at: now, a: n.animate([{ transform: "scale(1)" }, { transform: `scale(${to})`, offset: 0.4 }, { transform: "scale(1)" }], { duration: ms, easing: "ease-out" }) });
  return true;
};
export const bump = (n: Element, reduced = false) => {
  if (reduced) return;
  n.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 180, easing: "ease-out" });
};

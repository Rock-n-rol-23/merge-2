// Сквозные прогоны в настоящем браузере, мышью и касаниями: npm run play [-- имя ...]
// Имена: ftue guide restart rotate abuse taps fingers tabs touchwin greedy pace edges feel board cloud money devices leave copies net adfail windows energy screens desk timers room undo coach answers ads finale after talk warm restore ruin wreck rest perf intro steps beam funnel langs chain ready guard. Снимки — в art/tmp/shots (в git не идут).
import { chromium, firefox, webkit } from "playwright";
import { createServer } from "vite";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// Длинный сценарий можно делить на независимые части: «talk:1/3» возьмёт каждый третий экран, начиная с первого.
const args = process.argv.slice(2).map((x) => x.split(":")), want = args.map(([n]) => n), PART = new Map(args.filter(([, k]) => k).map(([n, k]) => [n, k.split("/").map(Number)])), divided = new Set();
const part = (name, list) => { divided.add(name); const [k, n] = PART.get(name) ?? [1, 1]; return list.filter((_, i) => i % n === k - 1); };
const shots = new URL("../../art/tmp/shots/", import.meta.url).pathname.replaceAll("%20", " ");
mkdirSync(shots, { recursive: true });
const server = await createServer({ cacheDir: `node_modules/.vite-e2e-${process.pid}`, server: { port: 5190 + Math.floor(Math.random() * 400), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const base = process.env.GAME_URL ?? server.resolvedUrls.local[0];
// SOFT=1 рисует процессором, как сервер GitHub: так воспроизводятся падения, которых нет на компьютере с видеокартой.
// ENGINE=webkit (Safari) или ENGINE=firefox — те же сценарии в другом браузере; fingers, touchwin и perf умеет только Chromium.
const ENGINE = process.env.ENGINE ?? "chromium", GL = process.env.SOFT ? ["--use-angle=swiftshader", "--disable-gpu"] : ["--use-angle=default", "--enable-gpu"];
const browser = await { chromium, firefox, webkit }[ENGINE].launch(ENGINE === "chromium" ? { args: GL } : {});
// Игра берёт язык у браузера. Проверки написаны по-русски, поэтому браузер проверок русский, пока сценарий не назвал другой язык.
{ const make = browser.newContext.bind(browser); browser.newContext = (o = {}) => make({ locale: "ru-RU", ...o }); }
let fails = 0, checks = 0;
// Без видеокарты (сервер GitHub, там задано CI) игра рисуется процессором в 6 кадров: ждём дольше, скорость не судим.
// Safari называет себя «Apple GPU» и там, поэтому одного имени видеокарты мало.
const soft = await (async () => { const p = await browser.newPage(); const r = await p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl"), e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : "нет WebGL"; }); await p.close(); return process.env.CI || /swiftshader|llvmpipe|software|нет WebGL/i.test(r) ? r : ""; })();
const K = soft ? 6 : 1;
// SLOW=2 ещё и замедляет процессор страницы вдвое (только Chromium): так ищут проверки, которые ждут миллисекунды вместо события.
// Сам SOFT=1 на компьютере идёт с той же скоростью, что сервер GitHub: timers 101 и 87 с, restore 134 и 105 с. SLOW — запас сверх того.
const SLOW = Number(process.env.SLOW) || 0;
// LAG=300: опаздывает сама проверка. Каждое её ожидание, касание и клавиша приходят позже на случайные 0–300 мс, как с занятого
// сервера GitHub. Игра при этом быстрая, поэтому упавшее почти всегда ошибка проверки: она мерила миллисекунды сервера, а не игру.
const LAG = Number(process.env.LAG) || 0;
if (LAG) {
  const p = await browser.newPage({ hasTouch: true });
  for (const [o, names] of [[p, ["waitForTimeout"]], [p.mouse, ["click", "dblclick", "down", "up"]], [p.touchscreen, ["tap"]], [p.keyboard, ["press"]], [p.locator("body"), ["click", "dblclick", "focus"]]])
    for (const n of names) { const proto = Object.getPrototypeOf(o), was = proto[n]; proto[n] = async function (...a) { await new Promise((f) => setTimeout(f, Math.random() * LAG)); return was.apply(this, a); }; }
  await p.close();
}
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error("  ✗ " + msg); } };

/**
 * toasts — запоминать каждое сообщение, которое появлялось на экране, хоть на миг: window.__toasts.
 * intro — оставить вступление новой игры на экране; без этого проверка закрывает его кнопкой, как игрок, и начинает с поля.
 */
async function open({ w = 375, h = 667, touch = false, params = "", save, ctx, lang = "ru", toasts = false, dpr, intro = false, url = base } = {}) {
  // Большое окно двойной плотности сервер без видеокарты рисует по секунде на кадр: там плотность обычная.
  ctx ??= await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr ?? (K > 1 && w * h > 7e5 ? 1 : 2), hasTouch: touch, ...(ENGINE === "firefox" ? {} : { isMobile: touch }), locale: LOCALE[lang] ?? "en-US" });
  const page = await ctx.newPage();
  page.errors = []; page.setDefaultTimeout(8000 * K); page.setDefaultNavigationTimeout(60000); // первую страницу Vite собирает на ходу: на загруженной машине это дольше восьми секунд
  if (SLOW > 1 && ENGINE === "chromium") await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: SLOW });
  page.on("pageerror", (e) => page.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  if (save) await page.addInitScript((s) => { if (!sessionStorage.seeded) { localStorage.setItem("lighthouse-manor.save", s); sessionStorage.seeded = "1"; } }, JSON.stringify(save));
  // __downs — моменты касаний; __order — последние касания и щелчки как есть: что, метка → когда дошло. Видно, если проверка упала.
  await page.addInitScript(() => { window.__downs = []; window.__order = []; for (const k of ["pointerdown", "pointerup", "click"]) addEventListener(k, (e) => { if (k === "pointerdown") window.__downs.push(e.timeStamp); window.__order = [...window.__order.slice(-7), `${k.replace("pointer", "")}#${e.pointerId} ${Math.round(e.timeStamp)}→${Math.round(performance.now())}`]; }, true); });
  if (toasts) await page.addInitScript(() => { window.__toasts = []; const met = new WeakSet(); new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) for (const x of n.matches(".toast") ? [n] : n.querySelectorAll(".toast")) if (!met.has(x)) { met.add(x); window.__toasts.push(x.textContent); } }).observe(document, { childList: true, subtree: true }); });
  await page.goto(`${url}?debug=1&lang=${lang}${params}`);
  await page.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K });
  await page.waitForTimeout(350);
  if (!intro) await skipIntro(page);
  return page;
}
const LOCALE = { ru: "ru-RU", en: "en-US", pt: "pt-BR" };
/**
 * Вступление новой игры закрываем клавишей Enter, как игрок за компьютером. Кнопкой не закрываем: игра помнит, куда пришлось
 * прошлое касание, и первые полсекунды после смены экрана отбросила бы нажатие проверки в то же место. Кнопку и касание проверяет intro.
 */
async function skipIntro(page) {
  for (let i = 0; i < 20 && await page.locator(".intro:not(.out)").count(); i++) { await page.keyboard.press("Enter"); await page.waitForTimeout(60); }
  await page.locator(".intro").waitFor({ state: "detached", timeout: 5000 * K }).catch(() => {});
}
const S = (p, f, a) => p.evaluate(f, a);
const state = (p) => S(p, () => JSON.parse(JSON.stringify(window.__game.g.s)));
const pos = (p, i) => S(p, (k) => { const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(), z = g.L.scale; return { x: q.x * z + f.left, y: q.y * z + f.top }; }, i);
async function drag(p, a, b, steps = 6) { const A = await pos(p, a), B = await pos(p, b); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(B.x, B.y + 6, { steps }); await p.mouse.up(); await p.waitForTimeout(60); }
const tap = async (p, i) => { const A = await pos(p, i); await p.mouse.click(A.x, A.y); };
/**
 * Нажатие в одну и ту же точку, время которого называет сама проверка: hit(когда), по часам Date.now(). Занятый сервер шлёт его
 * позже, чем просили, а игра считает по метке нажатия, как с настоящего экрана. Задать метку можно только в Chromium, в других
 * браузерах время настоящее. Касание в движке Safari здесь создаёт сама страница, уже когда освободится, поэтому там нажимаем мышью.
 */
const striker = async (p, x, y, touch = true) => {
  if (ENGINE !== "chromium") return () => (touch && ENGINE !== "webkit" ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const cdp = (p.cdp ??= await p.context().newCDPSession(p)), one = { x, y, button: "left", clickCount: 1 };
  return (at = Date.now()) => { const send = (kind, type, o) => cdp.send(`Input.dispatch${kind}Event`, { type, timestamp: at / 1000, ...o });
    return Promise.all(touch ? [send("Touch", "touchStart", { touchPoints: [{ x, y }] }), send("Touch", "touchEnd", { touchPoints: [] })] : [send("Mouse", "mouseMoved", { x, y }), send("Mouse", "mousePressed", one), send("Mouse", "mouseReleased", one)]); };
};
/**
 * Два касания подряд, между ними ровно gap мс. busy — сколько миллисекунд страница занята сразу после первого касания, как
 * слабый телефон: второе касание это время ждёт в очереди. touch = false — то же мышью. Возвращает, сколько прошло между
 * касаниями на самом деле.
 */
const tapTwice = async (p, x, y, gap, busy = 0, touch = true) => {
  if (busy) await S(p, (ms) => addEventListener("click", () => setTimeout(() => { const t = performance.now(); while (performance.now() - t < ms); }), { once: true, capture: true }), busy);
  const hit = await striker(p, x, y, touch), t0 = Date.now(), first = hit(t0); await p.waitForTimeout(gap); await Promise.all([first, hit(t0 + gap)]); return S(p, () => window.__downs.at(-1) - window.__downs.at(-2));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Страница встаёт по-настоящему: её главный поток ждёт ответа на синхронный запрос (window.__stall в странице), и ни касания,
 * ни таймеры не идут, пока проверка не ответит. Возвращает функцию, которая ждёт этот запрос: route.fulfill() отпускает страницу.
 */
const stalled = async (p) => { let got; const held = new Promise((r) => (got = r)); await p.route("**/__stall*", (route) => got(route), { times: 1 }); return () => held; };
/** То же, но если второе касание опоздало, игра не при чём: возвращаем всё как было (again) и пробуем ещё, до пяти раз. */
const tapPair = async (p, at, gap, again) => { for (let k = 0; ; k++) { const q = await at(), real = await tapTwice(p, ...q, gap); if (real < gap + 60 || k > 3) return q; await again(); } };
/** Прямоугольник элемента. Окно перерисовывается раз в секунду, поэтому замер повторяем, пока элемент не окажется на месте. */
const rect = async (p, sel) => { for (let i = 0; i < 50; i++) { const b = await p.locator(sel).first().boundingBox({ timeout: 300 * K }).catch(() => null); if (b) return b; await p.waitForTimeout(100); } throw new Error("нет на экране: " + sel); };
const shot = (p, n) => p.screenshot({ path: `${shots}${n}.jpg`, type: "jpeg", quality: 82, scale: "css" });
const gen = (p) => S(p, () => window.__game.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"));
async function endTalk(p) { for (let i = 0; i < 12; i++) { const d = p.locator(".dialog"); if (!(await d.isVisible())) return; const b = d.locator("button"); if (await b.count()) await b.first().click({ force: true }).catch(() => {}); await p.waitForTimeout(120); } }
/** Готовое сохранение: бот внутри страницы доводит игру до нужного места. */
async function grow(p, until) {
  await S(p, (n) => {
    const a = window.__game, g = a.g; g.s.wallet.energy = 100;
    while (g.s.manor.done.length < n) { const t = g.nextTask(); if (!t) break; g.s.wallet.stars = t.stars; g.s.wallet.coins = Math.max(g.s.wallet.coins, t.coins); g.repair(t.id); }
    for (const k of Object.keys(a.constructor ? {} : {})) void k;
    g.s.story.seen = [...g.s.manor.done, "ch1.end", "ch2.end", "ch3.end"]; Object.assign(g.s.ftue, { step: 7, done: true }); a.queue.length = 0; a.persist();
  }, until);
}
/** Текст не вылезает, кнопки не мельче 44 px, ничего не выходит за фрейм. */
const audit = async (p, scope) => { await still(p, ".frame"); const look = () => S(p, (sel) => {
  const bad = [], f = document.querySelector(".frame").getBoundingClientRect();
  for (const n of document.querySelectorAll(sel + " *")) {
    if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || n.closest("[inert]")) continue;
    const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
    if (!r.width) continue;
    const inScroll = n.closest(".scroll");
    // В скобках размер в вёрстке, без увеличения и сдвига: видно, мала кнопка сама или её в этот миг сжимает анимация окна.
    if (n.tagName === "BUTTON" && !n.disabled && (r.width < 43.5 || r.height < 43.5)) bad.push(`мелкая кнопка ${n.className} ${r.width.toFixed(0)}×${r.height.toFixed(0)} (в вёрстке ${n.offsetWidth}×${n.offsetHeight})`);
    if (n.tagName === "BUTTON" && !n.disabled && !inScroll) { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (t && !n.contains(t) && !t.closest(".modal")) bad.push(`кнопка закрыта: ${n.className} — ${t.className || t.tagName}`); }
    if (!inScroll && (r.left < f.left - 7 || r.right > f.right + 7 || r.bottom > f.bottom + 2) && n.tagName !== "IMG") bad.push(`за краем: ${n.className || n.tagName} ${n.textContent.slice(0, 20)}`);
    const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (own && parseFloat(cs.fontSize) < 14) bad.push(`мелкий текст ${cs.fontSize}: ${n.textContent}`);
    if (n.matches(".go,.reward,.price,.btn")) { const k = [...n.children].filter((x) => x.getBoundingClientRect().width).map((x) => x.getBoundingClientRect()); if (k.some((q) => q.left < r.left - 1 || q.right > r.right + 1)) bad.push(`обрезано: ${n.textContent}`); }
    if (n.classList.contains("num")) { const c = n.closest(".chip").getBoundingClientRect(), q = n.getBoundingClientRect(); if (q.right > c.right - 2) bad.push(`число вылезло: ${n.textContent}`); }
    if (own && n.scrollWidth > n.clientWidth + 1 && cs.display !== "inline" && n.clientWidth) bad.push(`не влез: ${n.textContent.slice(0, 40)}`);
  }
  return [...new Set(bad)];
}, scope);
  // Окно въезжает и уезжает с увеличением, и замер посреди пути видит кнопку 44 px как 43. Мелкая кнопка — находка, только если
  // она осталась мелкой, когда размеры встали: ждём этого события и меряем заново.
  let bad = await look(); if (bad.some((x) => x.startsWith("мелкая кнопка"))) { await steady(p, scope); bad = await look(); }
  return bad; };
/** Размеры кнопок три кадра подряд одни и те же (не дольше двух секунд): окно доехало, нажатие отпущено. */
const steady = (p, scope) => S(p, (sel) => new Promise((res) => { let was = "", same = 0; const t0 = performance.now();
  const tick = () => { const now = [...document.querySelectorAll(sel + " button")].slice(0, 16).map((n) => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join(); }).join("|");
    same = now === was ? same + 1 : 0; was = now; if (same >= 3 || performance.now() - t0 > 2000) res(); else requestAnimationFrame(tick); }; tick(); }), scope);
/** Карточка следующей задачи на экране усадьбы: название, цена, целиком ли она во фрейме и не закрыта ли чем-то (края, название, цена, кнопка). */
const taskCard = (p) => S(p, () => { const n = document.querySelector(".mpanel .task"), f = document.querySelector(".frame").getBoundingClientRect(), r = n.getBoundingClientRect(), price = n.querySelector(".rws .rw"), mid = (e) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; }, cx = r.left + r.width / 2, cy = r.top + r.height / 2, pts = [[cx, r.top + 3], [cx, r.bottom - 3], [r.left + 3, cy], [r.right - 3, cy], mid(n.querySelector("b")), mid(price), mid(n.querySelector("button"))]; return { title: n.querySelector("b").textContent, price: price?.textContent ?? "", star: !!price?.querySelector(".ic"), inside: r.top >= f.top - 1 && r.left >= f.left - 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1, clear: pts.every(([x, y]) => n.contains(document.elementFromPoint(x, y))), shown: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) }; });

/**
 * Диалог и панель задачи. Меряем настоящие прямоугольники с экрана, поэтому раскладка может быть любой;
 * размеры приводим к пикселям фрейма на случай, если он растянут через transform.
 */
/** Средняя яркость куска экрана, 0…1: снимок уменьшается до 64×64 прямо в странице. */
const lum = async (p, clip) => { const b64 = (await p.screenshot({ clip, type: "png" })).toString("base64"); return S(p, async (b64) => { const raw = atob(b64), u = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
  const im = await createImageBitmap(new Blob([u], { type: "image/png" })), c = new OffscreenCanvas(64, 64), x = c.getContext("2d"); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (d.length / 4) / 255; }, b64); };
const overlap = (p) => S(p, () => {
  const fr = document.querySelector(".frame"), f = fr.getBoundingClientRect(), k = f.width / fr.offsetWidth || 1, R = (n) => n.getBoundingClientRect();
  const alpha = (n) => { let a = 1; for (let x = n; x && x !== document.documentElement; x = x.parentElement) a *= parseFloat(getComputedStyle(x).opacity); return a; };
  const seen = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && alpha(n) > 0.05 && R(n).width > 0;
  const cross = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const d = document.querySelector(".dialog"), face = d.querySelector(".face"), bubble = d.querySelector(".bubble"), end = d.querySelector(".end"), panel = document.querySelector(".mpanel"), scene = R(document.querySelector(".scenehit")), pr = R(panel);
  const front = [["портрет", face], ["реплика", bubble], ["карточка главы", end]].filter(([, n]) => n), parts = [...panel.querySelectorAll(".task,.btn,.zones")].filter(seen), bad = [];
  for (const n of parts) for (const [name, x] of front) { const sq = cross(R(n), R(x)) / k / k; if (sq > 0.5) bad.push(name + " закрывает ." + n.className.split(" ")[0] + " на " + Math.round(sq) + " px²"); }
  const btn = panel.querySelector(".btn"), m = { bad, hidden: !parts.length, dead: panel.inert || getComputedStyle(panel).pointerEvents === "none", right: d.classList.contains("right"), night: d.classList.contains("night"), tbc: !!end,
    text: (bubble ?? end).textContent, focus: document.activeElement === (bubble ?? end.querySelector("button")), side: pr.left >= scene.right - 1 || pr.right <= scene.left + 1,
    corner: "vista" in document.body.dataset ? { x: 10, y: innerHeight / 2 } : { x: f.left + 24 * k, y: f.top + 24 * k }, under: btn ? { x: R(btn).x + R(btn).width / 2, y: R(btn).y + R(btn).height / 2 } : null };
  if (face) {
    const a = R(face), b = R(bubble);
    Object.assign(m, { gap: (f.bottom - b.bottom) / k, lap: (a.bottom - b.top) / k, rise: (scene.bottom - a.top) / scene.height, size: a.height / k, loaded: face.complete && face.naturalWidth > 0,
      out: Math.max(f.left - a.left, a.right - f.right, f.left - b.left, b.right - f.right, f.top - a.top) / k,
      onScene: a.left >= scene.left - 1 && a.right <= scene.right + 1 && b.left >= scene.left - 1 && b.right <= scene.right + 1 && a.top >= scene.top - 1 });
  }
  if (end) { const e = R(end); m.cut = Math.max(f.left - e.left, e.right - f.right, f.top - e.top, e.bottom - f.bottom) / k; }
  return m;
});
/** Где на картинах горит фонарь маяка (первая точка) и где по дороге идёт луч: доли ширины и высоты. */
const LAMP = { night_wide: [[0.243, 0.205], [0.34, 0.205], [0.42, 0.2], [0.55, 0.18], [0.7, 0.16]], night: [[0.358, 0.173], [0.46, 0.168], [0.55, 0.165], [0.7, 0.15]], coast: [[0.894, 0.25]] };
/** Шар на крыше маяка: выше него у маяка ничего нет. Виден шар — фонарь не срезан краем окна. */
const ROOF = { night_wide: 0.086, night: 0.062, coast: 0.133 };
/** Картина под ночным разговором и карточкой главы: цела ли она, закрывает ли экран, видны ли фонарь и луч, не мутная ли. */
const scenePic = (p) => S(p, async ([LAMP, ROOF]) => {
  const bad = [], data = document.body.dataset, vista = "vista" in data, d = document.querySelector(".dialog"), R = (n) => n.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const image = async (n) => { const im = new Image(); im.src = /url\("(.+?)"\)/.exec(getComputedStyle(n).backgroundImage)?.[1] ?? ""; await im.decode().catch(() => {}); return { w: im.naturalWidth, h: im.naturalHeight, name: /(\w+?)(2x)?\.webp/.exec(im.src)?.[1] ?? "нет картины" }; };
  if (vista && data.pic === "coast") {
    // Закат на большом экране: дом слева и маяк справа сходятся и закрывают окно вдвоём, пропорции прежние.
    const ns = [".l", ".r"].map((s) => document.querySelector(".scenery " + s)), [l, r] = ns.map(R); let blur = 0;
    for (const [i, n] of ns.entries()) { const im = await image(n), q = [l, r][i]; blur = Math.max(blur, q.width / im.w * devicePixelRatio); if (Math.abs(q.width / q.height / (im.w / im.h) - 1) > 0.01) bad.push(im.name + " сплющена"); }
    if (Math.abs(l.left) > 1.5 || Math.abs(W - r.right) > 1.5) bad.push(`картины стоят не у краёв окна, дом или маяк обрезан: ${l.left.toFixed(0)}, ${(W - r.right).toFixed(0)}`);
    if (W / H < 2.2 && l.right < r.left) bad.push("между картинами щель " + (r.left - l.right).toFixed(0) + " px");
    return { bad, vista, blur };
  }
  const n = vista ? document.querySelector(".scenery .n") : d, im = await image(n), cs = getComputedStyle(n), r = R(n), k = Math.max(r.width / im.w, r.height / im.h), [px, py] = cs.backgroundPosition.split(" ").map((v) => parseFloat(v) / 100);
  if (cs.backgroundSize !== "cover") bad.push("картина растянута: " + cs.backgroundSize);
  if (vista && (parseFloat(cs.opacity) < 0.99 || r.left > 0.5 || r.top > 0.5 || r.right < W - 0.5 || r.bottom < H - 0.5)) bad.push("картина не закрывает окно, прозрачность " + cs.opacity);
  const front = [...d.querySelectorAll(".face,.bubble,.end")].map(R);
  const [lamp, ...ray] = (LAMP[im.name] ?? [[-1, -1]]).map(([x, y]) => { const X = r.left + (r.width - im.w * k) * px + x * im.w * k, Y = r.top + (r.height - im.h * k) * py + y * im.h * k;
    return X < Math.max(0, r.left) + 6 || X > Math.min(W, r.right) - 6 || Y < Math.max(0, r.top) + 6 || Y > Math.min(H, r.bottom) - 6 ? `за краем: ${X.toFixed(0)}, ${Y.toFixed(0)}` : front.some((q) => X > q.left && X < q.right && Y > q.top && Y < q.bottom) ? "закрыт карточкой или портретом" : ""; });
  const roof = r.top + (r.height - im.h * k) * py + (ROOF[im.name] ?? -1) * im.h * k - Math.max(0, r.top); if (roof < 0) bad.push(`крыша маяка срезана на ${(-roof).toFixed(0)} px`);
  if (lamp) bad.push("фонарь " + lamp); if (ray.length && ray.filter((v) => !v).length < ray.length / 2) bad.push("луча почти не видно: " + ray.map((v) => v || "видно").join(", "));
  return { bad, vista, blur: k * devicePixelRatio };
}, [LAMP, ROOF]);
/** Ждём, пока в разговоре (или в другом месте экрана) всё встанет на место. Стрелка в реплике качается всегда, поэтому бесконечные анимации не в счёт. */
const still = (p, sel = ".dialog") => p.waitForFunction((sel) => document.querySelector(sel).getAnimations({ subtree: true }).every((a) => a.playState !== "running" || a.effect.getComputedTiming().iterations === Infinity), sel, { timeout: 4000 * K }).catch(() => {});
/** Пролистать сцену до конца, проверяя каждую реплику. Касаемся в разных местах: угол экрана, место спрятанной кнопки, сама реплика. */
async function talkThrough(p, tag, name) {
  const got = { left: 0, right: 0, night: 0, tbc: 0, hidden: 0, vista: 0 };
  for (let i = 0; i < 14 && await p.locator(".dialog").isVisible(); i++) {
    // Меряем стоячую картинку: на занятой машине портрет за 340 мс может не успеть въехать (14 px снизу).
    await p.waitForTimeout(340); await still(p);
    const m = await overlap(p), at = tag + ", реплика " + i; await shot(p, name + "-" + i);
    got[m.tbc ? "tbc" : m.right ? "right" : "left"]++; if (m.night) got.night++; if (m.hidden) got.hidden++;
    if (m.night || m.tbc) {
      // Маяк с горящим фонарём — то, ради чего глава кончается ночью. На большом экране картина занимает всё окно и не мутнеет.
      await p.waitForTimeout(550); const pic = await scenePic(p), big = await S(p, () => window.__game.L.air > 0); if (pic.vista) got.vista++;
      ok(!pic.bad.length && pic.vista === big && pic.blur <= 1.7, `${at}: картина — ${pic.bad.join("; ") || "цела"}, во всё окно ${pic.vista}, увеличена в ${pic.blur.toFixed(2)} раза`);
    }
    ok(!m.bad.length, at + ": " + m.bad.join("; ")); ok(m.focus, at + ": фокус на кнопке реплики"); if (m.hidden) ok(m.dead, at + ": спрятанная панель ловит нажатия");
    if (m.tbc) { const bad = await audit(p, ".dialog"); ok(m.cut <= 0.5 && !bad.length, at + ": карточка главы обрезана на " + m.cut.toFixed(0) + " px " + bad.join(" | ")); }
    else {
      ok(m.loaded && m.size >= 120, at + ": портрет виден, " + m.size.toFixed(0) + " px"); ok(Math.abs(m.gap - 16) <= 1, at + ": реплика в " + m.gap.toFixed(1) + " px от низа, нужно 16");
      ok(m.lap > -0.5 && m.lap <= 12.5, at + ": портрет заходит на реплику на " + m.lap.toFixed(1) + " px"); ok(m.out <= 0.5, at + ": диалог вышел за край фрейма на " + m.out.toFixed(1) + " px");
      if (m.side && !m.night) ok(m.onScene, at + ": панель сбоку, а диалог не на картинке зоны"); else if (!m.side) ok(m.rise <= 0.355, at + ": портрет поднялся на " + (m.rise * 100).toFixed(0) + " % высоты картинки, можно 35");
    }
    const q = m.tbc ? null : i % 3 === 0 || m.night ? m.corner : i % 3 === 1 ? m.under : null;
    if (q) await p.mouse.click(q.x, q.y); else await p.locator(m.tbc ? ".dialog .end button" : ".dialog .bubble").click();
    ok(await soon(p, (was) => { const d = document.querySelector(".dialog"); return d.hidden || (d.querySelector(".bubble") ?? d.querySelector(".end")).textContent !== was; }, m.text), at + ": касание " + (q ? "мимо реплики " : "") + "не перелистнуло"); await p.waitForTimeout(120);
  }
  // После диалога карточка задачи и кнопка снова видны целиком.
  await p.waitForTimeout(500); if (K > 1) await soon(p, () => parseFloat(getComputedStyle(document.querySelector(".mpanel")).opacity) > 0.99);
  const back = await S(p, () => { const fr = document.querySelector(".frame").getBoundingClientRect(), pn = document.querySelector(".mpanel"), ns = [pn.querySelector(".task"), pn.querySelector(".btn")];
    return { talk: !document.querySelector(".dialog").hidden, op: parseFloat(getComputedStyle(pn).opacity), dead: pn.inert || getComputedStyle(pn).pointerEvents === "none",
      whole: ns.every((n) => { if (!n || !n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.left >= fr.left - 1 && r.right <= fr.right + 1 && r.top >= fr.top - 1 && r.bottom <= fr.bottom + 1; }) }; });
  const bad = await audit(p, ".mpanel"); ok(!back.talk && back.op > 0.99 && !back.dead && back.whole && !bad.length, tag + ": после диалога панель задачи не вернулась целой " + JSON.stringify(back) + " " + bad.join(" | "));
  return got;
}

/**
 * Картинка места без сжатия: ровно то, что видно в рамке сцены. Кольцо света на том, что чинят следующим, дышит, поэтому на время
 * снимка оно спрятано: сравнивается сама картина. Что кольцо на месте, проверяет сценарий ruin.
 */
const sceneShot = async (p) => {
  const r = await S(p, async () => { window.__game.manor.hush(true); await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); const b = document.querySelector(".scenehit").getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; });
  const shot = (await p.screenshot({ type: "png", clip: r })).toString("base64"); await S(p, () => window.__game.manor.hush(false)); return shot;
};
/**
 * Серия снимков сцены. changed[i] — доля пикселей, заметно изменившихся между снимками i и i+1: больше 12/255 хотя бы в одном канале.
 * web[i] — доля пикселей в углах, где живёт паутина, которые на снимке i светлее, чем на последнем, больше чем на 22: так выглядит нить.
 */
const compare = (p, shots) => S(p, async (list) => {
  const I = []; for (const s of list) { const bmp = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext("2d"); x.drawImage(bmp, 0, 0); I.push(x.getImageData(0, 0, bmp.width, bmp.height)); }
  const W = I[0].width, H = I[0].height, Z = I.at(-1).data, lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], changed = [], web = [];
  if (I.some((q) => q.width !== W || q.height !== H)) return { changed: I.map(() => NaN), web: I.map(() => NaN) };
  for (let n = 0; n < I.length; n++) {
    const A = I[n].data, B = I[n + 1]?.data; let c = 0, wb = 0, area = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; if (B && (Math.abs(A[i] - B[i]) > 12 || Math.abs(A[i + 1] - B[i + 1]) > 12 || Math.abs(A[i + 2] - B[i + 2]) > 12)) c++;
      const u = x / W, v = y / H; if ((u < 0.2 || u > 0.8) && (v < 0.2 || v > 0.8)) { area++; if (lum(A, i) - lum(Z, i) > 22) wb++; }
    }
    if (B) changed.push(c / W / H); web.push(wb / area);
  }
  return { changed, web };
}, shots);
/**
 * Паутина на месте с нарисованной разрухой. Мерка web из compare там не годится: она ищет то, что светлее готовой картинки, а
 * сломанное отличается от починенного не только нитями (пустой горшок светлее куста, в битом окне видно небо). Поэтому нити ищем
 * там, где они лежат: по слою паутины самой игры. Возвращает для каждого снимка, на сколько нить в среднем светлее фона рядом с ней.
 */
const threads = (p, zone, shots) => S(p, async ([zone, list]) => {
  const load = async (src) => createImageBitmap(await (await fetch(src)).blob()), first = await load("data:image/png;base64," + list[0]), W = first.width, H = first.height;
  const mc = new OffscreenCanvas(W, H), mx = mc.getContext("2d"); mx.drawImage(await load(window.__game.manor.url(zone + "_web")), 0, 0, W, H); const M = mx.getImageData(0, 0, W, H).data, step = Math.max(2, Math.round(W / 150)), out = [];
  for (const s of list) {
    const c = new OffscreenCanvas(W, H), cx = c.getContext("2d"); cx.drawImage(await load("data:image/png;base64," + s), 0, 0); const D = cx.getImageData(0, 0, W, H).data, lum = (i) => 0.299 * D[i] + 0.587 * D[i + 1] + 0.114 * D[i + 2]; let sum = 0, n = 0;
    for (let y = step; y < H - step; y++) for (let x = step; x < W - step; x++) {
      const i = (y * W + x) * 4; if (M[i] < 110) continue; let bg = 0, k = 0;
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const j = ((y + dy) * W + x + dx) * 4; if (M[j] < 24) { bg += lum(j); k++; } }
      if (k >= 2) { sum += lum(i) - bg / k; n++; }
    }
    out.push(n > 200 ? sum / n : NaN);
  }
  return out;
}, [zone, shots]);
/** Наступило ли событие за ms миллисекунд. Сервер без видеокарты рисует кадр до секунды: там ждём до десяти секунд, скорость не судим. */
const soon = (p, fn, arg, ms = 400) => p.waitForFunction(fn, arg, { timeout: K > 1 ? 1e4 : ms, polling: 16 }).then(() => true, () => false);
// Игрок жмёт «Усадьбу» с поля. Вход ждём событием, а не 700 мс: картинку разрушенного места игра собирает дольше, чем качала
// прежнюю, и на сервере второе нажатие приходилось на кнопку, которая уже скрылась вместе с полем, — оно стояло до конца срока.
// Ответ: true — усадьба открылась, false — нажали, а она не открылась (это сбой игры), null — нажать не вышло: переход уже
// случился или поверх поля успело открыться окно, цикл игрока разберётся с ним следующим шагом.
const visit = async (p) => {
  await p.waitForFunction(() => !window.__game.going, null, { timeout: 15000 * K }).catch(() => {});
  if ((await S(p, () => window.__game.screen)) !== "board") return null;
  if (!(await p.locator(".n-manor").click({ timeout: 3000 * K }).then(() => true, () => false))) return null;
  return soon(p, () => window.__game.screen === "manor" && !window.__game.going, null, 6000);
};
/** Дождаться того, что видно снаружи страницы: запись в облако, покупку. Не дольше ms, на медленном сервере в K раз дольше. */
const until = async (cond, ms = 5000) => { for (const end = Date.now() + ms * K; !(await cond()) && Date.now() < end; ) await new Promise((r) => setTimeout(r, 20)); };
const frames2 = (p) => S(p, () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const WORDS = JSON.parse(readFileSync(new URL("../../src/i18n/content.ru.json", import.meta.url), "utf8"));
/** Строки интерфейса на языке lang, баланс и версия — как в игре. */
const UIS = {}, UI = (lang) => (UIS[lang] ??= JSON.parse(readFileSync(new URL(`../../src/i18n/ui.${lang}.json`, import.meta.url), "utf8")));
const BAL = JSON.parse(readFileSync(new URL("../../src/config/balance.json", import.meta.url), "utf8")), PKG = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
/**
 * Окно открыто и уже слушает. Первые полсекунды после появления нового слоя игра отбрасывает нажатие в то же место, куда пришлось
 * прошлое (второе касание двойного щелчка), а проверка открывает окно сама и нажать может куда угодно: ждём дольше этой защиты.
 */
const openWin = async (p, kind) => { await S(p, (k) => { const a = window.__game; a.queue.length = 0; if (a.win.isOpen) a.win.close(); a.open(k); }, kind); await p.waitForSelector(`.modal:not([hidden]) .win.w-${kind}`, { timeout: 4000 * K }); await p.waitForTimeout(560); };
/** Окно закрыто и убрано с экрана. */
const shut = async (p) => { await S(p, () => window.__game.win.close()); await p.waitForFunction(() => document.querySelector(".modal").hidden, null, { timeout: 4000 * K }).catch(() => {}); };
/** Долистать разговор до конца: реплики и карточка главы. Ждёт, пока экран не освободится, а не миллисекунды. */
async function talkOut(p) {
  for (let i = 0; i < 60; i++) {
    if (await soon(p, () => { const d = document.querySelector(".dialog"); return !d || d.hidden; }, null, 1200)) { if (await soon(p, () => { const a = window.__game, d = document.querySelector(".dialog"); return (!d || d.hidden) && !a.manor.playing; }, null, 1500)) return; continue; }
    await p.locator(".dialog button").first().click({ force: true, timeout: 1500 * K }).catch(() => {}); await p.waitForTimeout(140);
  }
}
/** Места и их ремонты в порядке сюжета — из баланса, как в игре. */
/** Места, у которых картинка «до» нарисована со сломанными предметами. */
const RUINED = JSON.parse(readFileSync(new URL("../../src/config/zone-ruined.json", import.meta.url), "utf8"));
const ZONES = JSON.parse(readFileSync(new URL("../../src/config/balance.json", import.meta.url), "utf8")).chapters.filter((c) => !c.draft).flatMap((c) => c.zones.map((z) => ({ id: z.id, tasks: z.tasks.map(([t]) => z.id + "." + t) })));
/**
 * Кадр посреди анимации. Страница получает window.__grab(): холст на фоне цвета поля, как картинка. Сценарий сам двигает часы
 * анимаций и снимает кадр в том же шаге, поэтому он не зависит от скорости машины. save кладёт кадр рядом со снимками.
 */
const grabber = (p) => S(p, () => { window.__grab = () => { const a = window.__game, c = a.st.app.canvas, o = document.createElement("canvas"), x = o.getContext("2d"); o.width = c.width; o.height = c.height; a.st.app.render(); x.fillStyle = "#efdcbb"; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o.toDataURL("image/jpeg", 0.85); }; });
const save = (n, pic) => { if (pic) writeFileSync(`${shots}${n}.jpg`, Buffer.from(pic.split(",")[1], "base64")); };
/**
 * Приборы для проверки отклика. __anim — все отклики масштабом на элементах вёрстки (кто, когда, до какого размера, сколько мс);
 * __dings — когда прозвенел прилёт награды; __touch — касания поля прямо в странице, чтобы между касанием и замером не прошло ни кадра.
 */
const probes = (p) => S(p, () => {
  const a = window.__game, log = (window.__anim = []), was = Element.prototype.animate, hit = document.querySelector(".hit");
  Element.prototype.animate = function (kf, o) { log.push({ el: this, t: performance.now(), ms: typeof o === "number" ? o : o?.duration, peak: Math.max(...[].concat(kf).map((k) => +(/scale\(([\d.]+)\)/.exec(k.transform ?? "")?.[1] ?? 1))) }); return was.call(this, kf, o); };
  const dings = (window.__dings = []), ding = a.audio.ding.bind(a.audio); const calls = (window.__dingCalls = []); a.audio.ding = (k) => { const before = a.audio.lastDing; calls.push(performance.now()); ding(k); if (a.audio.lastDing !== before) dings.push(performance.now()); };
  hit.setPointerCapture = () => {};
  const at = (i) => { const q = a.board.global(i), f = document.querySelector(".frame").getBoundingClientRect(), z = a.L.scale; return { x: q.x * z + f.left, y: q.y * z + f.top + 6 * z }; };
  // После каждого касания отсчёт бездействия снова отодвинут: подсказка и очередь окон не вмешаются в замер, сколько бы ни шёл снимок.
  const ev = (type, pt) => { hit.dispatchEvent(new PointerEvent(type, { clientX: pt.x, clientY: pt.y, pointerId: 7, pointerType: "mouse", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true, cancelable: true })); a.lastInput = performance.now() + 6e4; };
  window.__touch = { at, ev, view: (i) => [...a.board.views.values()].find((v) => v.index === i), drag: (i, j) => { const A = at(i), B = at(j); ev("pointerdown", A); ev("pointermove", { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }); ev("pointermove", B); ev("pointerup", B); } };
});
/** Рука и подсказка бездействия молчат: снимок и замер не зависят от того, где они в эту секунду. */
const hush = (p) => S(p, () => { const a = window.__game; a.lastInput = performance.now() + 6e4; a.board.stopHand(); a.board.stopHint(); });
/**
 * Контраст по снимку поля: разброс яркости точек в закрытых клетках (edge), в открытых (center) и в клетках с замком (locks).
 * Снимок делает браузер, расшифровывает и считает сама страница.
 */
async function contrast(p) {
  const box = await S(p, () => { const a = window.__game, f = document.querySelector(".frame").getBoundingClientRect(), z = a.L.scale, b = a.L.board; return { x: f.left + b.x * z, y: f.top + b.y * z, width: b.w * z, height: b.h * z }; });
  const png = (await p.screenshot({ clip: box, type: "png" })).toString("base64");
  return S(p, async ({ png, width }) => {
    const a = window.__game, img = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext("2d"); cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, img.width, img.height).data, { cell, pad } = a.L.board, k = (img.width / width) * a.L.scale, b = a.g.s.board;
    const spread = (cells) => { let n = 0, s1 = 0, s2 = 0;
      for (const i of cells) { const x0 = Math.ceil((pad + (i % 7) * cell) * k) + 2, x1 = Math.floor((pad + (i % 7 + 1) * cell) * k) - 2, y0 = Math.ceil((pad + Math.floor(i / 7) * cell) * k) + 2, y1 = Math.floor((pad + (Math.floor(i / 7) + 1) * cell) * k) - 2;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * img.width + x) * 4, l = 0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]; n++; s1 += l; s2 += l * l; } }
      return n ? Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2)) : 0; };
    const all = [...b.keys()];
    return { edge: spread(all.filter((i) => b[i].s !== 0)), center: spread(all.filter((i) => b[i].s === 0)), locks: a.board.locks.children.map((l) => spread([a.board.indexAt(l.x, l.y)])) };
  }, { png, width: box.width });
}

const tests = {
  async ftue() {
    const p = await open(); const t0 = Date.now();
    for (let i = 0; i < 3; i++) { const h = await S(p, () => window.__game.g.hint()); await drag(p, ...h); await p.waitForTimeout(150); if (i === 1) await shot(p, "ftue-merge"); }
    let s = await state(p); ok(s.stats.merges === 3, "три мерджа мышью"); ok(s.board.some((c) => c.p?.id === "tools.3" && !c.s), "отвёртка для первого заказа готова");
    await tap(p, await gen(p)); await p.waitForTimeout(400); s = await state(p); ok(s.stats.taps === 1 && s.wallet.energy === 99, "тап по генератору тратит 1 энергию");
    const card = p.locator(".order.ready").first(); ok(await card.isVisible(), "готовый заказ зелёный");
    await card.dblclick(); await p.waitForTimeout(1200); s = await state(p); ok(s.stats.orders === 1 && s.wallet.stars === 1, `двойное нажатие сдаёт заказ один раз (${s.stats.orders})`);
    await shot(p, "ftue-order");
    // После сдачи обучающего заказа панель не пустеет: второй заказ на месте, новых до ремонта нет, рядом подсказка, куда идти.
    const panel = await S(p, () => [...document.querySelectorAll(".orders > .order")].filter((n) => !n.inert).map((n) => (n.classList.contains("tip") ? "подсказка «" + n.textContent + "»" : "заказ"))); ok(s.orders.length === 1 && panel.filter((x) => x === "заказ").length === 1, `после первого заказа виден один оставшийся заказ: ${panel.join(", ")}`); ok(panel.includes("подсказка «Почините крыльцо»"), `рядом с заказом подсказка «Почините крыльцо»: ${panel.join(", ")}`);
    await p.locator(".n-manor").click(); await p.waitForTimeout(700); await shot(p, "manor-before");
    await p.locator(".repair").dblclick(); await p.waitForTimeout(900); await shot(p, "restore-1"); await p.waitForTimeout(700); await shot(p, "restore-2");
    await p.waitForSelector(".dialog:visible", { timeout: 6000 * K }); s = await state(p); ok(s.manor.done.length === 1, "двойное нажатие чинит один раз");
    ok(Date.now() - t0 < 60000 * K, "первый ремонт быстрее минуты действий"); await shot(p, "dialog"); ok((await audit(p, ".dialog")).length === 0, "диалог: " + (await audit(p, ".dialog")));
    // После первого ремонта и диалога следующая задача «Починить дверь» видна целиком и показывает цену в звёздах.
    await endTalk(p); await p.waitForTimeout(350); const door = await taskCard(p);
    ok(door.title === "Починить дверь" && door.shown && door.inside && door.clear, `после первого ремонта и диалога карточка «Починить дверь» видна целиком: ${JSON.stringify(door)}`); ok(door.star && door.price === "0/1", `карточка показывает цену в звёздах: «${door.price}»`);
    await endTalk(p); await p.waitForTimeout(300); await shot(p, "manor-after"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async restart() {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 }); let p = await open({ ctx });
    const h = await S(p, () => window.__game.g.hint()); await drag(p, ...h); const a = await state(p);
    await p.reload(); await p.waitForFunction(() => window.__game?.hud); let b = await state(p);
    ok(JSON.stringify(a.board.map((c) => c.p?.id)) === JSON.stringify(b.board.map((c) => c.p?.id)), "перезагрузка сохраняет поле");
    // Закрыли вкладку сразу после ремонта, посреди анимации: ремонт и сцена не теряются.
    await S(p, () => { window.__game.g.s.wallet.stars = 1; window.__game.g.s.stats.merges = 3; }); await S(p, () => window.__game.goManor()); await p.waitForTimeout(400);
    await p.locator(".repair").click(); await p.waitForTimeout(300); await p.reload(); await p.waitForFunction(() => window.__game?.hud); b = await state(p);
    ok(b.manor.done.length === 1, "ремонт пережил перезагрузку"); await p.waitForSelector(".dialog:visible", { timeout: 5000 * K }).then(() => ok(true), () => ok(false, "сцена не продолжилась")); 
    // Предмет в руке при потере фокуса и повороте.
    await endTalk(p); await p.waitForTimeout(200); await S(p, () => window.__game.goBoard()); await p.waitForTimeout(500);
    const i = await S(p, () => window.__game.g.s.board.findIndex((c) => c.s === 0 && c.p)); const q = await pos(p, i); await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 40, q.y - 90, { steps: 4 });
    await p.setViewportSize({ width: 667, height: 375 }); await p.waitForTimeout(400); await p.mouse.up(); const id = (await state(p)).board[i].p?.id; ok(!!id, "предмет не пропал при повороте с пальцем на экране");
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; "));
    // Битое сохранение.
    await S(p, () => { window.__game.wipe(); localStorage.setItem("lighthouse-manor.save", "{\"v\":1,\"board\":[1,2"); }); await p.reload(); await p.waitForFunction(() => window.__game?.hud); ok((await state(p)).stats.merges === 0, "битое сохранение не роняет игру"); await ctx.close();
    // Настоящие сохранения прежней версии (до ступеней слотов заказов и счётчика сундуков) открываются без потерь.
    const saves = JSON.parse(readFileSync(new URL("../fixtures/save-0.1.0.json", import.meta.url), "utf8")), reg = (list) => list.filter((o) => o.slot < 3).map((o) => `${o.slot}:${o.id}:${o.items}`).join(" ");
    for (const name of ["mid", "after"]) {
      const old = saves[name], q = await open({ save: old }), now = await state(q), cards = await S(q, () => [...document.querySelectorAll(".orders > .order")].filter((n) => !n.inert).length);
      ok(now.manor.done.length === old.manor.done.length && reg(now.orders) === reg(old.orders) && cards === 3, `старое сохранение (${name}): ремонты и все три заказа на месте: ${reg(now.orders)}, карточек ${cards}`);
      ok(now.wallet.stars === old.wallet.stars && now.wallet.coins === old.wallet.coins && now.wallet.gems === old.wallet.gems && now.player.level === old.player.level, `старое сохранение (${name}): кошелёк и уровень те же`);
      ok(now.stats.chests === 0 && q.errors.length === 0, `старое сохранение (${name}): новое поле получило значение по умолчанию, ошибок нет: ${q.errors.join("; ")}`); await q.context().close();
    }
    // Игру закрыли между последним ремонтом главы 1 и возвратом на поле: сундук остался, и подсказка, как его открыть, не пропала.
    const ctx2 = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 }); p = await open({ ctx: ctx2 }); await grow(p, 17);
    await S(p, () => { const a = window.__game, g = a.g, t = g.nextTask(); g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch1.end"); g.s.wallet.stars = t.stars; g.s.wallet.coins = Math.max(g.s.wallet.coins, t.coins); a.persist(); return a.goManor(); }); await p.waitForTimeout(400);
    await p.locator(".repair").click(); await p.waitForTimeout(300); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); let st = await state(p);
    ok(st.manor.done.length === 18 && st.board.some((c) => c.p?.id.startsWith("chest:")) && st.stats.chests === 0, `конец главы 1 пережил перезагрузку: ремонтов ${st.manor.done.length}, сундук на поле, ни одного ещё не открывали`);
    const told = p.locator(".toast", { hasText: "Нажмите на него дважды" }); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K }); ok(!(await told.count()), "пока идёт сцена, подсказка про сундук не лежит поверх неё");
    for (let i = 0; i < 6 && await p.locator(".dialog").isVisible(); i++) { await endTalk(p); await p.waitForTimeout(300); }
    ok(!(await told.count()), "на экране усадьбы подсказки про сундук ещё нет"); await S(p, () => window.__game.goBoard());
    await told.waitFor({ timeout: 6000 * K }).then(() => ok(true), () => ok(false, "после перезагрузки посреди конца главы 1 подсказка про первый сундук пропала")); await shot(p, "chest-hint-reload"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx2.close();
  },
  async guide() {
    // Первый вход без ?lang: язык берётся у браузера, здесь он русский. Другие языки и порядок выбора проверяет langs.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, locale: "ru-RU" }); const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
    await p.goto(`${base}?debug=1`); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300); await skipIntro(p);
    const tip = () => p.locator(".coach p").innerText(); ok(/на такой же/.test(await tip()), "первая подсказка словами и по-русски: " + (await tip())); await shot(p, "coach-0"); ok(!(await audit(p, ".bottom")).length, "подсказка: " + (await audit(p, ".bottom")));
    // Замок и ящик объясняют себя и во время обучения, а потом карточка снова говорит, что делать.
    for (const [s, want] of [[3, /после ремонта/], [2, /рядом/]]) { await tap(p, await S(p, (s) => window.__game.g.s.board.findIndex((c) => c.s === s), s)); await p.waitForTimeout(250); const says = await p.locator(".card").innerText(); await until(async () => (await p.locator(".coach p").count()) > 0, 4000); ok(want.test(says) && /на такой же/.test(await tip()), `закрытая клетка в обучении: «${says}», потом «${await tip()}»`); }
    // Подсказку ведёт шаг, а не последнее нажатие: после первого слияния она говорит про второй молоток, и ящик, нажатый раньше времени, шага не меняет.
    { const q = await open({ lang: "ru" }), says = () => q.locator(".coach p").innerText(); await drag(q, ...(await S(q, () => window.__game.g.hint(false, 0)))); await q.waitForTimeout(250); const after = await says(); await tap(q, await gen(q)); await q.waitForTimeout(300); const later = await says(), step = await S(q, () => window.__game.g.ftueNow()); ok(/молоток/.test(after) && /ещё два гвоздя/.test(after) && later === after && step === 2, `после слияния «${after}», после ящика шаг ${step} и «${later}»`); await q.context().close(); }
    // Пары берём те же, что показывает рука: гвоздь с открытым гвоздём. Три слияния — отвёртка для Марка.
    const seen = [await tip()]; for (let i = 0; i < 3; i++) { await drag(p, ...(await S(p, () => window.__game.g.hint(false, 0)))); await p.waitForTimeout(200); seen.push(await tip()); }
    ok(new Set(seen).size === 4, "каждый шаг обучения говорит своё: " + seen.join(" / ")); await tap(p, await gen(p)); await p.waitForTimeout(300); ok(/зелёную карточку/.test(await tip()), "готовый заказ: подсказка про карточку"); await shot(p, "coach-order");
    // Рука показывает то же, о чём говорит текст: на каждом шаге до первого ремонта.
    const where = () => S(p, () => { const a = window.__game, h = a.board.hand, f = document.querySelector(".frame").getBoundingClientRect(), near = (n) => { if (!n) return false; const b = n.getBoundingClientRect(); return Math.hypot(h.x + f.left - b.x - b.width / 2, h.y + f.top - b.y - b.height / 2) < 14; }; const g = a.board.global(a.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); return { on: h.visible, manor: near(document.querySelector(".n-manor")), order: near(document.querySelector(".order.ready")), gen: Math.hypot(h.x - g.x, h.y - g.y) < 14 }; });
    const agree = async (what) => { await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 5000 * K }).catch(() => {}); await p.waitForTimeout(250); const t = await tip(), q = await where(), want = /Усадьба/.test(t) ? q.manor : /зелёную/.test(t) ? q.order : /Нажима|Нажмите на ящик/.test(t) ? q.gen : !q.manor && !q.order && !q.gen; ok(q.on && want, `${what}: текст «${t}», рука ${JSON.stringify(q)}`); };
    await agree("заказ готов");
    await p.locator(".order.ready").first().click(); await p.waitForTimeout(3000);
    await agree("после первого заказа");
    ok(/Усадьба/.test(await tip()), "звёзды есть: подсказка про усадьбу"); await agree("пора чинить");
    await p.locator(".ask").click(); await p.waitForTimeout(320); ok(await p.locator(".w-guide").isVisible(), "«?» открывает инструкцию"); await p.keyboard.press("Escape"); await p.waitForTimeout(220);
    // Продали во время обучения: «Вернуть» видно, потом подсказка возвращается.
    const sold = await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "sea.3" }; a.refresh(); g.sell(i); return g.undoLeft; }); await p.waitForTimeout(150); ok(sold > 0 && await p.locator(".card .undo").isVisible(), "после продажи в обучении есть «Вернуть»"); await p.waitForSelector(".coach", { timeout: 9000 * K }).then(() => ok(true), () => ok(false, "подсказка не вернулась после продажи"));
    // Из меню и на английском.
    await p.locator(".hud .round").click(); await p.waitForTimeout(320); await p.locator(".w-menu .btn", { hasText: "Как играть" }).click(); await p.waitForTimeout(350); ok(await p.locator(".w-guide").isVisible(), "инструкция открывается из меню"); await p.locator(".w-guide .cta").click(); await p.waitForTimeout(250); ok(!(await p.locator(".modal:visible").count()), "«Играть» закрывает инструкцию");
    // Новость ждала, пока открыто меню, а язык за это время сменили: она выходит уже на новом. Подписи для диктора — тоже.
    await S(p, () => window.__game.g.emit({ t: "toast", key: "toast.dailyDone" })); await p.locator(".hud .round").click(); await p.waitForTimeout(700); await S(p, () => window.__game.g.emit({ t: "unlock", what: "generator", id: "stove" })); await p.locator(".lang", { hasText: "English" }).click(); await p.keyboard.press("Escape"); const news = (was) => p.waitForFunction((was) => { const x = document.querySelector(".toast")?.textContent; return x && x !== was && x; }, was, { timeout: 8000 * K }).then((h) => h.jsonValue(), () => ""), late = await news(""), next = await news(late), labels = await S(p, () => [...document.querySelectorAll(".chip,.hud .round,.hud .level,.gift")].map((n) => n.getAttribute("aria-label")).join()); ok(late === "Task complete" && next && !/[а-яё]/i.test(next + labels), `после смены языка новости «${late}» и «${next}», подписи: ${labels}`); ok(/Manor/.test(await tip()), "язык подсказки меняется сразу"); await p.reload(); await p.waitForFunction(() => window.__game?.hud); ok((await S(p, () => document.title)) === "Lighthouse Manor", "выбранный язык запоминается");
    // Рука после поворота и после «Назад» показывает туда, куда надо.
    await p.setViewportSize({ width: 640, height: 360 }); await p.waitForTimeout(2600); const hand = await S(p, () => { const a = window.__game, h = a.board.hand, b = document.querySelector(".n-manor").getBoundingClientRect(); return h.visible && Math.hypot(h.x - b.x - b.width / 2, h.y - b.y - b.height / 2) < 12; }); ok(hand, "после поворота рука на кнопке «Усадьба»");
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
    // Заказ сдан, звезда на руках, а пара на поле ещё есть (ящик нажат раньше времени). Панель, подсказка внизу и рука зовут в одно место — в усадьбу, а не к следующей паре.
    const q = await open(), say = () => q.locator(".coach p").innerText(), handAt = (sel) => S(q, (x) => { const h = window.__game.board.hand, f = document.querySelector(".frame").getBoundingClientRect(), b = document.querySelector(x).getBoundingClientRect(); return h.visible && Math.hypot(h.x + f.left - b.x - b.width / 2, h.y + f.top - b.y - b.height / 2) < 14; }, sel);
    for (let i = 0; i < 3; i++) { await drag(q, ...(await S(q, () => window.__game.g.hint(false, 0)))); await q.waitForTimeout(200); }
    await tap(q, await gen(q)); await q.waitForTimeout(250); await q.locator(".order.ready").first().click(); await q.waitForTimeout(900);
    const early = await S(q, () => { const g = window.__game.g; return { step: g.s.ftue.step, can: g.canRepair(), pair: !!g.hint(false, 0), panel: document.querySelector(".order.tip")?.textContent ?? "" }; });
    ok(early.step === 3 && early.can && early.pair && early.panel === "Почините крыльцо", `заказ Марка сдан: чинить можно, пара на поле ещё есть, на панели «${early.panel}» (${JSON.stringify(early)})`);
    ok(/Усадьба/.test(await say()), `панель зовёт чинить крыльцо, и подсказка внизу говорит то же: «${await say()}»`); await shot(q, "coach-early");
    await q.waitForFunction(() => window.__game.board.handShown, null, { timeout: 5000 * K }).catch(() => {}); await q.waitForTimeout(250); ok(await handAt(".n-manor"), "рука показывает на кнопку «Усадьба»");
    // После первого ремонта обучение ведёт к ящику и энергии, и к усадьбе больше не зовёт.
    await q.locator(".order.tip").click(); await q.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 5000 * K }); await q.waitForTimeout(400); await q.locator(".repair").click(); await q.waitForSelector(".dialog:visible", { timeout: 8000 * K }); await endTalk(q); await q.waitForTimeout(300); await S(q, () => window.__game.goBoard()); await q.waitForTimeout(600);
    ok((await state(q)).manor.done.length === 1 && /Нажмите на ящик/.test(await say()) && (await S(q, () => window.__game.g.ftueNow())) === 5 && !(await q.locator(".order.tip").count()), `после первого ремонта обучение ведёт к ящику и энергии: «${await say()}»`); ok(q.errors.length === 0, "ошибки: " + q.errors.join("; ")); await q.context().close();
  },
  /** Игра отвечает на каждое нажатие: закрытая клетка говорит, как её открыть, второе касание ничего не портит, медленная сеть не похожа на поломку. */
  async answers() {
    const go = part("answers", ["sizes", "names", "empty", "first", "offer", "sell", "keys", "late", "slow", "turn"]);
    const TOLD = { ru: { 3: /после ремонта/, 2: /предметы рядом/, 1: /с таким же/ }, en: { 3: /after a repair/, 2: /next to it/, 1: /matching item/ } };
    /** Что написано на карточке предмета и помещается ли текст. */
    const card = (p) => S(p, () => { const c = document.querySelector(".card"), b = c.getBoundingClientRect(), n = c.querySelector(".hint, .txt, .coach p"), r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect();
      return { text: n.textContent, fits: q.left >= b.left - 1 && q.right <= b.right + 1 && q.top >= b.top - 1 && q.bottom <= b.bottom + 1 && [n, ...n.querySelectorAll("small, b")].every((x) => x.scrollWidth <= x.clientWidth + 1) }; });
    if (go.includes("sizes")) for (const [w, h, lang] of [[360, 640, "ru"], [360, 640, "en"], [640, 360, "ru"], [640, 360, "en"], [768, 1024, "ru"], [1440, 900, "en"]]) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`; await grow(p, 2); await hush(p);
      for (const s of [3, 2, 1]) { await tap(p, await S(p, (s) => window.__game.g.s.board.findIndex((c) => c.s === s), s)); await p.waitForTimeout(80); const c = await card(p); ok(TOLD[lang][s].test(c.text) && c.fits, `${at}: нажали на ${["", "паутину", "ящик", "замок"][s]}, карточка говорит «${c.text}»${c.fits ? "" : ", текст не помещается"}`); }
      await tap(p, await S(p, () => window.__game.g.s.board.findIndex((c) => c.s === 0 && !c.p))); await p.waitForTimeout(80); ok(/Выберите|Pick/.test((await card(p)).text), `${at}: пустая клетка — обычная подсказка`);
      await tap(p, await gen(p)); await p.waitForTimeout(80); ok(/Ящик с|Toolbox/.test((await card(p)).text), `${at}: после замка и паутины предмет выбирается как обычно`);
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    if (go.includes("names")) for (const lang of ["ru", "en"]) {
      // Название и подпись читаются целиком у любого предмета: на поле, в пузыре, у ящика с зарядами и без, у сундука до открытия и во время.
      const p = await open({ lang, params: "&demo=1" }); await grow(p, 9); await hush(p); const bad = []; let n = 0;
      for (const [w, h] of [[360, 640], [375, 667], [390, 844], [560, 560], [600, 580], [640, 360], [704, 600], [720, 780], [768, 1024], [800, 600], [1024, 768], [1440, 900]]) {
        await p.setViewportSize({ width: w, height: h }); await frames2(p); await p.waitForTimeout(300 * K);
        const r = await S(p, async () => { const a = window.__game, g = a.g, { balance: B } = await import("/src/core/config.ts"), i = g.s.board.findIndex((c) => c.s === 0 && !c.p), out = []; let n = 0; a.board.selected = i;
          const look = (x) => { g.s.board[i].p = { uid: 8e5, ...x }; a.drawCard(); n++; const t = [...document.querySelectorAll(".card .txt b, .card .txt small")]; if (!t.length) out.push("нет названия " + x.id); for (const e of t) if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 6) out.push(e.textContent); }; // в Safari буквы выше строки на 3 px; обрезанная строка — это 14 px
          for (const [id, c] of Object.entries(B.chains)) for (let lv = 1; lv <= c.levels; lv++) { look({ id: `${id}.${lv}` }); look({ id: `${id}.${lv}`, bubbleUntil: g.now + 59e3 }); }
          for (const id of Object.keys(B.generators)) { look({ id: "gen:" + id, lvl: 1, charges: 12 }); look({ id: "gen:" + id, lvl: 1, charges: 0, readyAt: g.now + 899e3 }); }
          for (const id of Object.keys(B.chests)) { look({ id: "chest:" + id }); look({ id: "chest:" + id, opensAt: g.now + 7199e3 }); }
          g.s.board[i].p = null; a.board.selected = -1; a.refresh(); return { n, out: [...new Set(out)] }; }); n += r.n; if (r.out.length) bad.push(`${w}×${h}: ${r.out.slice(0, 4).join(", ")}`);
      }
      ok(n > 1200 && !bad.length, `${lang}: на карточке обрезаны названия, проверено ${n}: ${bad.slice(0, 5).join(" | ")}`); ok(!p.errors.length, `${lang}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    if (go.includes("empty")) {
      // Обучение, а ящик опустел: подсказка не зовёт нажимать на него впустую, рука показывает на ящик, а его карточка говорит, сколько ждать.
      const p = await open(); await S(p, () => { const a = window.__game, g = a.g; g.s.ftue.step = 4; g.s.orders = []; g.s.board.forEach((c) => { if (c.s === 0 && c.p && !c.p.id.startsWith("gen")) c.p = null; if (c.p?.id === "gen:toolbox") { c.p.charges = 0; c.p.readyAt = g.now + 333000; } }); a.refresh(); }); await p.waitForTimeout(250);
      const say = await card(p); await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 5000 * K }).catch(() => {}); await p.waitForTimeout(250); const box = await gen(p), to = await S(p, (i) => { const b = window.__game.board, q = b.global(i); return b.hand.visible ? Math.hypot(b.hand.x - q.x, b.hand.y - q.y) : 999; }, box);
      ok(/наполняется/.test(say.text) && say.fits && to < 14, `ящик пуст: подсказка «${say.text}», рука мимо ящика на ${to.toFixed(0)} px`); await tap(p, box); await p.waitForTimeout(120); const c = await card(p); ok(/\d:\d\d/.test(c.text) && await p.locator(".card .mini", { hasText: "Ускорить" }).isVisible(), `ящик пуст: на его карточке время и «Ускорить»: «${c.text}»`); await p.context().close();
    }
    // Второе число — телефон занят почти секунду после первого касания. Второе доходит до игры поздно, но оно всё равно второе.
    if (go.includes("first")) for (const [gap, busy] of [[70, 0], [200, 0], [400, 0], [90, 900]]) {
      // Первый готовый заказ (три слияния — отвёртка Марку) коснулись дважды: он сдан, экран прежний. Подсказка, вставшая на его место, работает чуть позже.
      const p = await open({ touch: true }); for (let k = 0; k < 3; k++) { await drag(p, ...(await S(p, () => window.__game.g.hint(false, 0)))); await soon(p, (n) => window.__game.g.s.stats.merges === n, k + 1, 2000); } await p.waitForTimeout(250); const b = await rect(p, ".order.ready"), x = b.x + b.width / 2, y = b.y + b.height / 2; await tapTwice(p, x, y, gap, busy); await p.waitForTimeout(700);
      const s = await S(p, () => ({ screen: window.__game.screen, orders: window.__game.g.s.stats.orders })); ok(s.screen === "board" && s.orders === 1, `первый заказ, два касания через ${gap} мс, телефон занят ${busy} мс: экран ${s.screen}, сдано ${s.orders}`);
      await p.locator(".order.tip").click(); await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 5000 * K }).then(() => ok(true), () => ok(false, "подсказка «Почините крыльцо» не ведёт в усадьбу")); await p.context().close();
    }
    if (go.includes("offer")) for (const busy of [0, 900]) {
      // Два касания предложения в лавке: куплено одно, ложного «Не хватает монет» нет.
      const p = await open({ toasts: true, touch: true }); await grow(p, 6); await hush(p); await S(p, () => { window.__game.g.s.wallet.coins = 3000; window.__game.g.s.wallet.gems = 3000; window.__game.open("shop"); }); await p.waitForTimeout(700); await S(p, () => document.querySelector(".offer:not([disabled])").scrollIntoView({ block: "center" })); await p.waitForTimeout(350); const b = await rect(p, ".offer:not([disabled])");
      await S(p, () => { window.__toasts.length = 0; }); await tapTwice(p, b.x + b.width / 2, b.y + b.height / 2, 110, busy); await p.waitForTimeout(300); const r = await S(p, () => ({ sold: window.__game.g.s.daily.offers.filter((o) => o.sold).length, said: window.__toasts.filter((x) => /Не хватает/.test(x.text ?? x)) })); ok(r.sold === 1 && !r.said.length, `два касания предложения в лавке, телефон занят ${busy} мс: куплено ${r.sold}, сообщений о нехватке ${r.said.length}`); await p.context().close();
    }
    if (go.includes("sell")) {
      // Занятый телефон, двойное касание «Продать»: предмет продан один раз, второе касание не нажало «Вернуть», вставшее на то же место.
      const p = await open({ touch: true }); await grow(p, 6); await hush(p); const i = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet.coins = 0; g.s.orders = []; const i = g.s.board.findIndex((c) => c.s === 0 && !c.p?.id.startsWith("gen")); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "sea.5" }; a.refresh(); return i; });
      await p.waitForTimeout(200); await tap(p, i); await p.waitForTimeout(900); const b = await rect(p, ".card .mini:not(.roomy)"); await tapTwice(p, b.x + b.width / 2, b.y + b.height / 2, 120, 900); await p.waitForTimeout(500); const r = await S(p, (i) => ({ here: !!window.__game.g.s.board[i].p, coins: window.__game.g.s.wallet.coins, undo: window.__game.g.undoLeft > 0 }), i);
      ok(!r.here && r.coins === 8 && r.undo, `два касания «Продать», телефон занят 900 мс: предмет ${r.here ? "вернулся" : "продан"}, монет ${r.coins}, «Вернуть» ${r.undo ? "ждёт" : "пропало"}`); await p.context().close();
    }
    if (go.includes("keys")) {
      // Клавиатура: из окна и из разговора Tab не уводит на кнопки под ними, а Escape возвращает фокус туда, откуда окно открыли.
      const p = await open({ w: 1440, h: 900 }); await grow(p, 6); await hush(p);
      const walk = async (inside, n) => { const out = new Set(); for (let i = 0; i < n; i++) { await p.keyboard.press("Tab"); const at = await S(p, (s) => { const a = document.activeElement; return a && a !== document.body && !a.closest(s) ? String(a.className || a.tagName) : ""; }, inside); if (at) out.add(at); } return [...out]; };
      await S(p, () => document.querySelector(".hud .round").focus()); await p.keyboard.press("Enter"); await p.waitForSelector(".w-menu"); await p.waitForTimeout(350); const under = await walk(".modal", 24); await shot(p, "answers-tab"); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      const back = await S(p, () => document.activeElement === document.querySelector(".hud .round")); ok(!under.length && back, `Tab в меню: под окно ушло ${JSON.stringify(under)}, после Escape фокус на кнопке меню: ${back}`);
      // Лавка с клавиатуры: купленный товар гаснет, а фокус переходит на соседний, и следующий Enter покупает его.
      await S(p, () => { const a = window.__game; a.g.s.wallet.coins = a.g.s.wallet.gems = 5000; a.g.s.daily.offers.forEach((o) => { o.sold = false; }); a.open("shop"); }); await p.waitForTimeout(350); await S(p, () => document.querySelector(".offer").focus());
      const held = []; for (let i = 0; i < 3; i++) { await p.keyboard.press("Enter"); await soon(p, (i) => window.__game.g.s.daily.offers[i].sold, i); await p.waitForTimeout(700); held.push(await S(p, () => { const a = document.activeElement; return [a.closest(".win") && a !== document.body && a.tagName === "BUTTON" && !a.disabled ? [...document.querySelectorAll(".offer")].indexOf(a) : "потерян", window.__game.g.s.daily.offers.filter((o) => o.sold).length].join(); })); }
      ok(held.join(" ") === "1,1 2,2 -1,3", `лавка с клавиатуры: фокус и число купленных после каждого Enter: ${held.join(" ")}`); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      // Удержанный Enter — одна покупка, а не вся витрина и не три порции энергии.
      await S(p, () => { const a = window.__game, s = a.g.s; s.daily.offers.forEach((o) => { o.sold = false; }); Object.assign(s.wallet, { coins: 5000, gems: 5000, energy: 0 }); a.refresh(); a.open("shop"); }); await p.waitForTimeout(400); await p.locator(".offer").first().focus(); const hold = async () => { for (let i = 0; i < 10; i++) { await p.keyboard.down("Enter"); await p.waitForTimeout(170); } await p.keyboard.up("Enter"); }; await hold(); const sold = await S(p, () => window.__game.g.s.daily.offers.filter((o) => o.sold).length); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 0; a.g.s.energyAt = a.g.now; a.open("energy"); }); await p.waitForTimeout(400); await p.locator(".w-energy .btn", { hasText: "100" }).last().focus(); await hold(); const juice = (await state(p)).wallet.energy; ok(sold === 1 && juice === 100, `Enter держали 1,7 с: товаров куплено ${sold}, энергии ${juice}`); await S(p, () => { const a = window.__game; a.win.close(); a.g.s.wallet.energy = 80; a.refresh(); }); await p.waitForTimeout(250);
      // Удержанный пробел покупает, когда его отпустят, и один раз: окно, которое раз в секунду обновляет цифры, не убирает кнопку из-под клавиши.
      await S(p, () => { const a = window.__game; a.g.s.daily.offers.forEach((o) => { o.sold = false; }); a.open("shop"); }); await p.waitForTimeout(400); await p.locator(".offer").first().focus(); for (let i = 0; i < 9; i++) { await p.keyboard.down("Space"); await p.waitForTimeout(170); } await p.keyboard.up("Space"); await p.waitForTimeout(200); const spaced = await S(p, () => window.__game.g.s.daily.offers.map((o) => !!o.sold).join()); ok(/^true(,false)+$/.test(spaced), `пробел держали 1,5 с: куплено ${spaced}`);
      const clock = await S(p, async () => { const was = document.querySelector(".w-shop .scroll"); await new Promise((r) => setTimeout(r, 1600)); return was !== document.querySelector(".w-shop .scroll"); }); ok(clock, "пробел отпустили — окно снова обновляется"); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "porch.steps"); return a.goManor().then(() => { void a.playScenes(); }); }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); const below = await walk(".dialog", 10); await endTalk(p); await p.waitForTimeout(300);
      const live = await S(p, () => ({ talk: !document.querySelector(".dialog").hidden, off: [".hud", ".mhead", ".mpanel"].filter((s) => document.querySelector(s).inert), field: [".orders", ".bottom"].filter((s) => !document.querySelector(s).inert) }));
      ok(!below.length && !live.talk && !live.off.length && !live.field.length, `Tab в разговоре: под него ушло ${JSON.stringify(below)}; после разговора не слушают ${JSON.stringify(live)}`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    if (go.includes("late")) {
      // Занятый телефон отдаёт кадр с меткой времени раньше начала счёта: число в шапке растёт, а не уходит на миг в минус.
      const p = await open(); await grow(p, 6); await hush(p); await soon(p, () => !window.__game.hud.counters.coins.hold, null, 5000); // пока награды за ремонты летят, число стоит намеренно
      const r = await S(p, async (K) => { const a = window.__game, raf = window.requestAnimationFrame.bind(window), num = document.querySelector(".chip.coins .num"), seen = []; a.g.s.wallet.coins = 0; a.refresh();
        window.requestAnimationFrame = (f) => raf((t) => f(t - 400)); a.g.s.wallet.coins = 9000; a.refresh(); for (const end = performance.now() + 5000 * K; performance.now() < end && seen.at(-1) !== 9000; ) { await new Promise(raf); seen.push(+num.textContent); } window.requestAnimationFrame = raf; const late = { low: Math.min(...seen), end: seen.at(-1), n: seen.length };
        // Экран обновляется на каждом кадре, а счёт всё равно идёт треть секунды, а не ползёт.
        a.g.s.wallet.coins = 0; a.refresh(); await new Promise(raf); a.g.s.wallet.coins = 9000; a.refresh(); const t0 = performance.now(); while (performance.now() - t0 < 8000 * K && +num.textContent !== 9000) { await new Promise(raf); a.refresh(); } return { ...late, ms: Math.round(performance.now() - t0) }; }, K);
      ok(r.low >= 0 && r.end === 9000, `опоздавший кадр: монеты в шапке от ${r.low} до ${r.end}, кадров ${r.n}`); ok(r.ms < 800 * K, `счёт монет при постоянных обновлениях экрана: ${r.ms} мс`); await p.context().close();
    }
    if (go.includes("slow")) {
      // Картинка места ещё качается: кнопка «Усадьба» показывает, что нажатие принято; повторное нажатие и предмет в руке ничего не ломают.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU" }); let slow = 0; await ctx.route(/\/zones\//, async (r) => { slow++; await new Promise((f) => setTimeout(f, 2500 * K)); await r.continue().catch(() => {}); });
      const p = await open({ ctx }), busy = () => S(p, () => document.querySelector(".n-manor").getAttribute("aria-busy")); await p.locator(".n-manor").click(); await p.waitForTimeout(400); const wait = await busy(), before = await S(p, () => window.__game.screen); await shot(p, "answers-slow"); await p.locator(".n-manor").click();
      const from = await S(p, () => window.__game.g.s.board.findIndex((c) => c.s === 0 && c.p && !c.p.id.startsWith("gen"))), a = await pos(p, from); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 30, a.y + 30, { steps: 3 });
      await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 9000 * K }).catch(() => {}); await p.mouse.up(); await p.waitForTimeout(500);
      const end = await S(p, (i) => { const g = window.__game; return { screen: g.screen, drag: g.board.dragging, home: !!g.g.s.board[i].p }; }, from); ok(slow > 0 && wait === "true" && before === "board", `медленная сеть: через 0,4 с после «Усадьба» кнопка показывает ожидание: ${wait}, экран ${before}`); ok(end.screen === "manor" && !end.drag && end.home && (await busy()) === null, `медленная сеть: усадьба открылась, предмет из руки на месте: ${JSON.stringify(end)}`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await ctx.close();
    }
    if (go.includes("turn")) for (const [w, h, W, H] of [[1440, 900, 900, 1200], [375, 667, 667, 375]]) {
      // Окно изменилось посреди перехода в усадьбу: картинка места стоит на своём месте. А пока игрок думает, на поле ничего не прыгает без конца.
      // Ждём, пока движение кончится (st.idle): до первого кадра перехода картинка тоже стоит ровно на месте.
      const p = await open({ w, h }); await grow(p, 6); await hush(p); await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 9; a.refresh(); }); await p.waitForTimeout(200);
      const idle = await S(p, () => ({ ready: document.querySelector(".n-manor").classList.contains("ready"), endless: document.getAnimations().filter((a) => a.effect.getTiming().iterations === Infinity && a.effect.target?.checkVisibility()).map((a) => a.animationName + " " + a.effect.target.className) })); ok(idle.ready && !idle.endless.length, `${w}×${h}: звёзд хватает на ремонт, бесконечных движений нет: ${idle.endless.join(", ")}`);
      await p.locator(".n-manor").click(); await p.waitForTimeout(60); await p.setViewportSize({ width: W, height: H }); await soon(p, () => { const a = window.__game, r = a.manor.root; return a.screen === "manor" && a.st.idle && r.alpha === 1 && Math.abs(r.x - a.L.scene.x) < 0.6 && Math.abs(r.y - a.L.scene.y) < 0.6; }, null, 3000); await p.waitForTimeout(120); const d = await S(p, () => { const a = window.__game, r = a.manor.root; return { screen: a.screen, dx: r.x - a.L.scene.x, dy: r.y - a.L.scene.y, alpha: r.alpha }; }); ok(d.screen === "manor" && Math.abs(d.dx) < 0.6 && Math.abs(d.dy) < 0.6 && d.alpha === 1, `${w}×${h} → ${W}×${H} посреди перехода: картинка места сдвинута на ${d.dx.toFixed(1)}, ${d.dy.toFixed(1)}`); await p.context().close();
    }
  },
  /** Касание, которое пришло не туда: экран сменился под пальцем, поле полно, сеть или реклама молчит. Ничего лишнего не случилось, и игра это объяснила. */
  async taps() {
    const go = part("taps", ["360", "sell", "ru", "375", "768", "en", "net", "rhythm", "talk"]);
    const mid = async (p, sel) => { const b = await rect(p, sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
    /** Какая кнопка сейчас под точкой: без неё проверка второго касания была бы пустой. */
    const under = (p, [x, y]) => S(p, ([x, y]) => { const n = document.elementFromPoint(x, y); return n?.closest("button")?.className || n?.className || ""; }, [x, y]);
    const press = (p, [x, y]) => (ENGINE === "webkit" ? p.mouse.click(x, y) : p.touchscreen.tap(x, y));
    /**
     * Касания и щелчки по одному, в том порядке, в каком их отдаёт занятый телефон. Шаг — [что, номер, место, метка времени]; число — подождать; "manor" — дождаться
     * первого кадра усадьбы, метки дальше считаются от него; ["busy", мс] — страница это время висит; "key" — щелчок без касания, как от клавиши. own — щелчок несёт номер своего касания (Chrome, Safari с 18.2);
     * false — как в старом Safari: щелчок «от мыши» с номером 1. Возвращает, во что пришли щелчки.
     */
    const feed = (p, steps, own = true, kind = "touch") => S(p, async ([steps, own, kind]) => {
      let t0 = performance.now(); const hits = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), a = window.__game;
      for (const step of steps) {
        if (typeof step === "number") { await wait(step); continue; }
        if (step === "key") { document.body.click(); continue; }
        if (step[0] === "busy") { const till = performance.now() + step[1]; while (performance.now() < till); continue; }
        if (step === "manor") { for (let i = 0; i < 500 && !(a.screen === "manor" && performance.now() > a.ghosts.at + 150); i++) await wait(20); t0 = a.ghosts.at; continue; }
        const [what, id, where, at] = step, click = what === "click", other = click && !own, r = typeof where === "string" && [...document.querySelectorAll(where)].find((n) => n.checkVisibility()).getBoundingClientRect();
        const [x, y] = r ? [r.left + r.width / 2, r.top + r.height / 2] : where, n = document.elementFromPoint(x, y), e = new PointerEvent(click ? what : "pointer" + what, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: other ? 1 : id, pointerType: other ? "mouse" : kind, detail: click ? 1 : 0 });
        if (at !== undefined) Object.defineProperty(e, "timeStamp", { value: t0 + at }); if (click) hits.push(n.closest("button")?.className ?? n.className); n.dispatchEvent(e);
      }
      return hits;
    }, [steps, own, kind]);
    for (const [w, h] of [[360, 640], [375, 667], [768, 1024]].filter(([w]) => go.includes(String(w)))) {
      const p = await open({ w, h, touch: true }), at = `${w}×${h}`; await grow(p, 8); await hush(p);
      // Кнопка «Усадьба», а под ней после перехода — плитка другого места. Второе касание её не открывает, следующее, осознанное, открывает.
      for (const gap of [60, 200, 400]) {
        await p.waitForTimeout(500); const q = await tapPair(p, () => mid(p, ".n-manor"), gap, async () => { await p.waitForTimeout(1200); await S(p, () => window.__game.goBoard()); await hush(p); await p.waitForTimeout(700); }); await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 5000 * K }).catch(() => {}); await p.waitForTimeout(600);
        const v = await S(p, () => ({ now: window.__game.viewZone, due: window.__game.zoneNow(), order: window.__order.join(", ") })), hit = await under(p, q); ok(/\bzone\b/.test(hit) && !/\bon\b/.test(hit) && v.now === v.due, `${at}: два касания «Усадьба» через ${gap} мс, под пальцем «${hit}»: открыто ${v.now}, а ремонт в ${v.due}. События: ${v.order}`);
        if (gap === 400) { await press(p, q); await p.waitForTimeout(300); ok((await S(p, () => window.__game.viewZone)) !== v.due, `${at}: осознанное касание плитки другое место открывает`); }
        await S(p, () => window.__game.goBoard()); await hush(p);
      }
      // Страница зависла. Chrome тогда отдаёт оба касания двойного нажатия раньше обоих щелчков, а касание, которое ждало дольше трёх секунд, приходит со старой меткой.
      const now = () => S(p, () => ({ now: window.__game.viewZone, due: window.__game.zoneNow(), screen: window.__game.screen, order: window.__order.join(", ") })), home = async () => { await S(p, () => window.__game.goBoard()); await hush(p); await p.waitForTimeout(900); };
      const landed = async () => { await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 5000 * K }).catch(() => {}); await p.waitForTimeout(600); return now(); };
      const toManor = async () => { await S(p, () => window.__game.goManor()); return soon(p, () => window.__game.screen === "manor" && window.__game.viewZone === window.__game.zoneNow(), null, 5000); };
      if (ENGINE === "chromium") {
        // По-настоящему: главный поток стоит на синхронном запросе, касания идут как с экрана.
        await S(p, () => { window.__stall = (q = "") => { const x = new XMLHttpRequest(); x.open("GET", "/__stall" + q, false); try { x.send(); } catch { /* запрос отпустили */ } }; });
        for (const [n, gap] of [[2, 60], [2, 400], [9, 150]]) {
          await home(); const hit = await striker(p, ...(await mid(p, ".n-manor"))), held = await stalled(p); await S(p, () => { setTimeout(() => window.__stall()); });
          const route = await held(), t0 = Date.now(), all = []; for (let k = 0; k < n; k++) { all.push(hit(t0 + k * gap)); await sleep(gap); } await sleep(250); await route.fulfill({ status: 204 }); await Promise.all(all); const v = await landed();
          ok(v.screen === "manor" && v.now === v.due, `${at}: страница стояла, касаний «Усадьбы» ${n}, через ${gap} мс: открыто ${v.now}, а ремонт в ${v.due}. События: ${v.order}`);
        }
        await home(); const hit = await striker(p, ...(await mid(p, ".n-manor"))), held = await stalled(p);
        await S(p, () => { const a = window.__game, tick = () => { if (a.screen === "manor" && a.ghosts.at !== Infinity) window.__stall("?f=" + Math.round(performance.timeOrigin + a.ghosts.at)); else setTimeout(tick, 4); }; tick(); });
        const one = hit(Date.now()), route = await held(), shown = Number(new URL(route.request().url()).searchParams.get("f")), two = hit(shown + 100); await sleep(3300); await route.fulfill({ status: 204 }); await Promise.all([one, two]); const v = await landed();
        ok(v.screen === "manor" && v.now === v.due, `${at}: усадьба показалась, страница встала на 3,3 с, второе касание пришло после: открыто ${v.now}, а ремонт в ${v.due}. События: ${v.order}`);
      }
      // То же событиями самой проверки, в любом браузере. Щелчок несёт метку времени своего касания; номер у касаний разный (Chrome) или один (Firefox, перо).
      for (const gap of [300, 1300]) for (const [one, two] of [[71, 72], [7, 7]]) {
        await home(); const c = await mid(p, ".n-manor"), hits = await feed(p, [["down", one, c, 0], ["up", one, c, 1], gap, ["down", two, c, gap], ["up", two, c, gap + 1], ["click", one, c, 1], "manor", ["click", two, c]]); await p.waitForTimeout(500); const v = await now();
        ok(v.screen === "manor" && /n-manor/.test(hits[0]) && /\bzone\b/.test(hits[1]) && v.now === v.due, `${at}: второе касание «Усадьба» через ${gap} мс, номера касаний ${one} и ${two}, оба щелчка опоздали и пришли в «${hits.join("» и «")}»: открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Метки щелчков позже обоих касаний (так их ставит Safari). И отдельно: между щелчками нажали клавишу, касания у неё нет, и чужого она не забирает.
      for (const key of [false, true]) {
        await home(); const c = await mid(p, ".n-manor"), hits = await feed(p, [["down", 71, c, 0], ["up", 71, c, 1], 300, ["down", 72, c, 300], ["up", 72, c, 301], 50, key ? ["click", 71, c, 1] : ["click", 71, c], "manor", ...(key ? ["key"] : []), ["click", 72, c]], key); await p.waitForTimeout(500); const v = await now();
        ok(v.screen === "manor" && /\bzone\b/.test(hits[1]) && v.now === v.due, `${at}: два касания «Усадьба», ${key ? "между щелчками нажали клавишу" : "метки щелчков позже обоих касаний"}: открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Второе касание дошло через 3,4 с и 6 с. Страница либо висела, либо просто не успевала: таймеры шли, а касание ждало в очереди.
      for (const [why, late] of [["висела", ["busy", 3400]], ["не успевала", 3400], ["не успевала", 6000]]) {
        await home(); const c = await mid(p, ".n-manor"), hits = await feed(p, [["down", 71, c, 0], ["up", 71, c, 1], ["click", 71, c, 1], "manor", late, ["down", 72, c, 300], ["up", 72, c, 301], ["click", 72, c, 301]]); await p.waitForTimeout(500); const v = await now();
        ok(v.screen === "manor" && /\bzone\b/.test(hits[1]) && v.now === v.due, `${at}: страница ${why} ${(late[1] ?? late) / 1000} с, второе касание «Усадьба» дошло после: открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Щелчки опоздали у двух касаний в разных местах: первое отброшено, второе настоящее. Каждый щелчок узнаёт своё.
      {
        await home(); const c = await mid(p, ".n-manor"), go = ".btn.cta", hits = await feed(p, [["down", 73, c], ["up", 73, c], ["click", 73, c], "manor", ["down", 74, c, 100], ["up", 74, c, 101], 700, ["down", 75, go, 750], ["up", 75, go, 751], ["click", 74, c, 101], ["click", 75, go, 751]]);
        await soon(p, () => window.__game.screen === "board", null, 1500); const v = await now(); ok(/\bzone\b/.test(hits[1]) && /cta/.test(hits[2]) && v.screen === "board" && v.now === v.due, `${at}: щелчки отброшенного касания и «К заказам» пришли вместе: экран ${v.screen}, открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Второе касание съехало пальцем на 36 px. Щелчок от него всё равно приходит (iPhone), и плитку он не открывает.
      for (const own of [true, false]) {
        await home(); const c = await mid(p, ".n-manor"), far = [c[0] + 36, c[1]], hits = await feed(p, [["down", 76, c, 0], ["up", 76, c, 1], ["click", 76, c, 1], "manor", ["down", 77, c, 100], ["up", 77, far, 150], ["click", 77, far, 150]], own); await p.waitForTimeout(500); const v = await now();
        ok(/\bzone\b/.test(hits[1]) && v.screen === "manor" && v.now === v.due, `${at}: второе касание съехало на 36 px, щелчок (номер ${own ? "свой" : "другой"}) пришёл в «${hits[1]}»: открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Палец лежал на «Усадьбе», пока экран менялся, и поднялся уже над плиткой. iPhone щёлкает и после долгого нажатия: плитка не открывается.
      for (const own of [true, false]) {
        await home(); const c = await mid(p, ".n-manor"); await feed(p, [["down", 87, c, 0], 700]); await S(p, () => window.__game.goManor()); const hits = await feed(p, ["manor", 300, ["up", 87, c], ["click", 87, c]], own); await p.waitForTimeout(400); const v = await now();
        ok(/\bzone\b/.test(hits[0]) && v.screen === "manor" && v.now === v.due, `${at}: палец лежал на «Усадьбе» и поднялся над «${hits[0]}», номер щелчка ${own ? "свой" : "другой"}: открыто ${v.now}, а ремонт в ${v.due}`);
      }
      // Касание, за которым щелчка не было (палец задержался, мышь съехала, кнопка исчезла), чужой щелчок не забирает: на новом экране всё отвечает с первого раза.
      for (const [why, kind, id, hold, pause, there] of [["палец задержался", "touch", 81, 700, 0], ["мышь съехала", "mouse", 1, 0, 0], ["кнопка исчезла давно", "touch", 83, 0, 3100], ["кнопка исчезла только что", "touch", 84, 0, 0, ".btn.cta"]]) for (const own of kind === "mouse" ? [true] : [true, false]) {
        await home(); const c = await mid(p, ".n-manor"); await feed(p, [["down", id, c, 0], hold, ["up", id, c, hold], pause], true, kind); const there0 = await toManor(), q = there ?? c, next = kind === "mouse" ? 1 : 85;
        const hits = await feed(p, ["manor", 700, ["down", next, q], ["up", next, q], ["click", next, q]], own, kind);
        ok(there0 && await soon(p, (there) => there ? window.__game.screen === "board" : window.__game.viewZone !== window.__game.zoneNow(), there, 1500), `${at}: ${why}, и следующее касание «${hits[0]}» (номер щелчка ${own ? "свой" : "другой"}) не сработало: ${JSON.stringify(await now())}`);
      }
      // Пять касаний без щелчка в одной точке (поле в Safari щелчка не даёт), потом под пальцем другой экран. Осознанное касание через полторы секунды срабатывает с первого раза.
      for (const own of [true, false]) {
        await home(); const c = await mid(p, ".n-manor"); await feed(p, [0, 1, 2, 3, 4].flatMap((k) => [["down", 90 + k, c], ["up", 90 + k, c], 120])); const there = await toManor(), hits = await feed(p, ["manor", 1500, ["down", 96, c], ["up", 96, c], ["click", 96, c]], own);
        ok(there && await soon(p, () => window.__game.viewZone !== window.__game.zoneNow(), null, 1500), `${at}: пять касаний без щелчка, потом осознанное касание «${hits[0]}» (номер щелчка ${own ? "свой" : "другой"}) не сработало: ${JSON.stringify(await now())}`);
      }
      // Firefox и перо: номер у всех касаний один. Погашенная плитка щелчка не даёт, а кнопки после неё отвечают с первого раза.
      {
        await home(); const there = await toManor(), off = ".zone[disabled]", dim = await p.locator(off).count(); if (dim) await feed(p, [0, 1, 2, 3].flatMap(() => [["down", 7, off], ["up", 7, off], 150]));
        const went = []; for (const [sel, want] of [[".btn.cta", "board"], [".n-manor", "manor"], [".btn.cta", "board"]]) { await p.waitForTimeout(900); await feed(p, [["down", 7, sel], ["up", 7, sel], ["click", 7, sel]]); went.push(await soon(p, (want) => window.__game.screen === want, want, 3000)); }
        ok(there && dim > 0 && went.every(Boolean), `${at}: у всех касаний один номер, после четырёх касаний погашенной плитки (их ${dim}) переходы ответили с первого раза: ${went.join(", ")}`);
      }
      await home();
      // Окно открылось под пальцем: второе касание его не закрывает и ничего в нём не нажимает. Крестик: второе касание не открывает меню под ним.
      for (const gap of [150, 320, 400]) {
        const shut = async () => { await S(p, () => { const a = window.__game; if (a.win.isOpen) a.win.close(); }); await hush(p); await p.waitForTimeout(700); };
        await p.waitForTimeout(600); await tapPair(p, () => mid(p, ".n-shop"), gap, async () => { await p.waitForTimeout(600); await shut(); }); await p.waitForTimeout(400); const v = await S(p, () => ({ kind: window.__game.win.kind, buying: window.__game.buying })); ok(v.kind === "shop" && !v.buying, `${at}: два касания «Лавка» через ${gap} мс: окно ${v.kind}, покупка ${v.buying ? "началась" : "не началась"}`);
        await p.waitForTimeout(300); const x = await tapPair(p, () => mid(p, ".win .x"), gap, async () => { await p.waitForTimeout(600); await shut(); await S(p, () => window.__game.open("shop")); await p.waitForTimeout(900); }); await p.waitForTimeout(400); const after = await S(p, () => window.__game.win.kind), hit = await under(p, x); if (w === 360) ok(/round/.test(hit), `${at}: под крестиком лавки кнопка меню: «${hit}»`);
        ok(after === null, `${at}: два касания крестика через ${gap} мс: открыто ${after}`); await S(p, () => { const a = window.__game; if (a.win.isOpen) a.win.close(); }); await hush(p);
      }
      if (w === 360) {
        // Часы страницы ушли вперёд меток касаний (телефон спал): на 5 с, потом ещё на 40 и на две минуты. Кнопки и окна отвечают как обычно.
        await S(p, () => { const a = window.__game; if (a.win.isOpen) a.win.close(); a.goBoard(); }); await hush(p); await p.waitForTimeout(900);
        for (const shift of [5000, 40000, 120000]) {
          await S(p, (shift) => { const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window); performance.now = () => real() + shift; window.requestAnimationFrame = (f) => raf((t) => f(t + shift)); }, shift);
          const c = await mid(p, ".n-manor"); await press(p, c); await soon(p, () => window.__game.screen === "manor", null, 3000); await p.waitForTimeout(1200); await press(p, c); const tile = await soon(p, () => window.__game.viewZone !== window.__game.zoneNow(), null, 1500);
          await S(p, () => window.__game.open("menu")); await p.waitForTimeout(900); await press(p, await mid(p, ".win .x")); const shut = await soon(p, () => window.__game.win.kind === null, null, 1500); ok(tile && shut, `${at}: часы ушли ещё на ${shift / 1000} с: плитка ${tile ? "открылась" : "молчит"}, крестик ${shut ? "закрыл окно" : "молчит"}`);
          await S(p, () => { const a = window.__game; if (a.win.isOpen) a.win.close(); a.goBoard(); }); await hush(p); await p.waitForTimeout(900);
        }
      }
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    if (go.includes("sell")) for (const gap of [150, 400, 500]) {
      // Неторопливое двойное касание «Продать»: предмет продан один раз. «Вернуть» после этого работает.
      const p = await open({ touch: true }); await grow(p, 6); await hush(p); const put = () => S(p, () => { const a = window.__game, g = a.g; g.s.wallet.coins = 0; g.s.orders = []; g.undoState = null; const i = g.s.board.findIndex((c) => c.s === 0 && !c.p?.id.startsWith("gen")); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "sea.5" }; a.board.select(-1); a.refresh(); return i; }), i = await put(), look = () => S(p, (i) => ({ here: !!window.__game.g.s.board[i].p, coins: window.__game.g.s.wallet.coins }), i);
      await tap(p, i); await p.waitForTimeout(800); await tapPair(p, () => mid(p, ".card .mini:not(.roomy)"), gap, async () => { await p.waitForTimeout(1200); await put(); await p.waitForTimeout(300); await tap(p, i); await p.waitForTimeout(800); }); await p.waitForTimeout(500); let v = await look(); ok(!v.here && v.coins === 8, `«Продать» дважды через ${gap} мс: предмет ${v.here ? "вернулся" : "продан"}, монет ${v.coins}`);
      if (soft) await S(p, () => { const u = window.__game.g.undoState; if (u) u.until += 6e4; }); // пять секунд «Вернуть» на медленном сервере уходят на саму проверку
      await press(p, await mid(p, ".card .undo")); await soon(p, (i) => !!window.__game.g.s.board[i].p, i, 300); v = await look(); ok(v.here && v.coins === 0, `и «Вернуть» после этого возвращает: предмет ${v.here ? "на месте" : "пропал"}, монет ${v.coins}`); await p.context().close();
    }
    /** Шаг по часам: удар № k+1 приходится ровно на start + (k + 1) · gap, сколько бы ни занимали вопросы к странице между ударами. */
    const beat = (p, start, k, gap) => p.waitForTimeout(Math.max(0, start + (k + 1) * gap - Date.now()));
    if (go.includes("rhythm")) for (const [w, h, touch] of [[390, 844, true], [1440, 900, false]]) {
      // Игрок стучит по ящику, энергия кончается, и окно энергии открывается прямо под пальцем. Удары, которые он не успел остановить, не тратят кристаллы и не включают ролик.
      const p = await open({ w, h, touch, params: "&demo=1" }), at = `${w}×${h}`; await grow(p, 6); await hush(p);
      await S(p, () => { window.__game.g.nearOrder = () => null; }); // строка «ждёт заказ» то есть, то нет, и кнопки ездили бы
      const ready = (energy, cell) => S(p, ([energy, cell]) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.board.forEach((c) => { c.s = 0; c.p = null; }); g.s.orders = []; g.s.pending = []; g.s.wallet = { energy, coins: 0, gems: 100, stars: 0, lights: 0 }; g.s.energyAt = g.now;
        if (cell >= 0) g.s.board[cell].p = { uid: ++g.s.uidSeq, id: "gen:toolbox", charges: 40 }; a.board.select(-1); a.lastInput = performance.now() + 6e4; a.refresh(); }, [energy, cell]);
      const look = () => S(p, () => ({ gems: window.__game.g.s.wallet.gems, energy: window.__game.g.s.wallet.energy, win: window.__game.win.kind, ad: window.__game.ads.busy }));
      for (const what of ["gem", "ad"]) {
        // Какая клетка поля лежит под кнопкой окна: туда и ставим ящик.
        await ready(0, -1); await S(p, () => window.__game.open("energy")); await p.waitForTimeout(500);
        const spot = await S(p, async (sel) => { await Promise.all(document.querySelector(".win").getAnimations().map((x) => x.finished.catch(() => {}))); // окно доехало до места
          const a = window.__game, b = document.querySelector(sel).getBoundingClientRect(), f = document.querySelector(".frame").getBoundingClientRect(), z = a.L.scale, half = (a.board.global(1).x - a.board.global(0).x) * z / 2 - 3;
          // Середина кнопки может прийтись на край клетки: тогда берём точку кнопки рядом.
          for (const dy of [0, -8, 8, -14, 14]) for (const dx of [0, -14, 14, -28, 28]) { const x = b.left + b.width / 2 + dx, y = b.top + b.height / 2 + dy; for (let i = 0; i < 63; i++) { const q = a.board.global(i); if (Math.abs(q.x * z + f.left - x) < half && Math.abs(q.y * z + f.top - y) < half) return { i, x, y }; } } return null; }, `.w-energy .btn.${what}`);
        ok(!!spot, `${at}: под кнопкой «${what}» окна энергии есть клетка поля`); if (!spot) continue;
        const hit = await striker(p, spot.x, spot.y, touch);
        /** n ударов раз в gap мс, не дожидаясь ответа страницы: на третьем энергии уже нет, окно открывается, и остальные попадают в него. */
        const drum = async (n, gap) => { await ready(2, spot.i); await p.waitForTimeout(700); const all = [], start = Date.now(); for (let k = 0; k < n; k++) { all.push(hit(start + k * gap)); await beat(p, start, k, gap); } await Promise.all(all); await soon(p, () => window.__game.win.isOpen); return look(); };
        let v; for (const [n, gap] of [[6, 430], [5, 600]]) { v = await drum(n, gap); ok(v.win === "energy" && v.gems === 100 && v.energy < 2 && !v.ad, `${at}: стучали по ящику раз в ${gap} мс, под пальцем открылась кнопка «${what}», ударили ещё ${n - 3} раза: ${JSON.stringify(v)}`); }
        await p.waitForTimeout(soft ? 2500 : 900); await hit(); await soon(p, () => window.__game.g.s.wallet.energy >= 100 || window.__game.ads.busy, null, 400); v = await look();
        ok(what === "gem" ? v.gems === 90 && v.energy >= 100 : v.ad, `${at}: палец остановился, и нажатие «${what}» сработало: ${JSON.stringify(v)}`);
        if (what === "ad") { await p.locator("body>[role=dialog] button").first().click(); await soon(p, () => !window.__game.ads.busy); }
        // Кнопка не глохнет надолго: через полторы секунды отвечает, даже если стучать не переставали.
        else if (!soft) { v = await drum(12, 430); ok(v.gems < 100, `${at}: стучат дальше — через полторы секунды кнопка отвечает: ${JSON.stringify(v)}`); }
      }
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    if (go.includes("talk")) for (const [w, h, touch] of [[390, 844, true], [1440, 900, false]]) {
      // Разговор листают, постукивая по экрану. Он кончился, и под пальцем оказалась «Починить»: удары, которые не успели остановить, звёзд не тратят.
      const p = await open({ w, h, touch }), at = `${w}×${h}`; await grow(p, 7); await hush(p); await S(p, () => { const a = window.__game; Object.assign(a.g.s.wallet, { stars: 30, coins: 5000 }); return a.goManor(); }); await p.waitForTimeout(700);
      // Второй щелчок пришёл уже в разговор: реплику он не листает и фокус с неё не уводит, Enter читает дальше.
      {
        const hit = await striker(p, ...(await mid(p, ".scenehit")), touch), said = () => S(p, () => document.querySelector(".dialog .bubble p")?.textContent);
        await S(p, () => addEventListener("pointerup", () => setTimeout(() => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "porch.steps"); void a.playScenes(); }), { once: true }));
        const t0 = Date.now(), first = hit(t0); await p.waitForTimeout(250); await Promise.all([first, hit(t0 + 250)]); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); await p.waitForTimeout(150);
        const was = await said(), on = await S(p, () => document.activeElement?.className); await p.keyboard.press("Enter"); await soon(p, (was) => document.querySelector(".dialog .bubble p")?.textContent !== was, was); const now = await said();
        ok(on === "bubble" && !!now && now !== was, `${at}: второй щелчок пришёл в разговор: фокус на «${on}», по Enter «${was}» → «${now}»`); await endTalk(p); await p.waitForTimeout(700);
      }
      const b = await rect(p, ".repair"), hit = await striker(p, b.x + b.width / 2, b.y + b.height / 2, touch), talking = () => p.locator(".dialog").isVisible();
      await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "porch.steps"); void a.playScenes(); }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); await p.waitForTimeout(700);
      let lines = 0; const all = [], start = Date.now(); for (let extra = 0; extra < 2 && lines < 20; lines++) { all.push(hit(start + lines * 600)); await p.waitForTimeout(350); if (!(await talking())) extra++; await beat(p, start, lines, 600); } await Promise.all(all); await p.waitForTimeout(100);
      const look = () => S(p, () => ({ done: window.__game.g.s.manor.done.length, stars: window.__game.g.s.wallet.stars, talk: !document.querySelector(".dialog").hidden })); let v = await look(); ok(lines > 2 && v.done === 7 && v.stars === 30 && !v.talk, `${at}: разговор пролистали за ${lines - 1} касаний и ударили ещё раз: ${JSON.stringify(v)}`);
      await p.waitForTimeout(soft ? 2500 : 900); await hit(); await soon(p, () => window.__game.g.s.manor.done.length === 8, null, 1500); v = await look(); ok(v.done === 8, `${at}: палец остановился, и «Починить» сработала: ${JSON.stringify(v)}`); ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    for (const lang of ["ru", "en"].filter((l) => go.includes(l))) {
      const ru = lang === "ru", p = await open({ touch: true, toasts: true, lang, params: "&demo=1" }), said = () => S(p, () => { const x = window.__toasts.map((x) => x.text ?? x); window.__toasts.length = 0; document.querySelector(".toasts").replaceChildren(); return x; }); await grow(p, 9); await hush(p);
      /** Чистое поле; fill — занять все свободные клетки. Отдаёт открытые клетки. */
      const board = (fill) => S(p, (fill) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet = { energy: 50, coins: 5000, gems: 500, stars: 0, lights: 0 }; g.s.pending = []; g.s.orders = []; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; c.s = 0; if (fill && !c.p) c.p = { uid: ++g.s.uidSeq, id: "sea.3" }; });
        g.s.storage = { slots: 6, items: [] }; a.queue.length = 0; a.board.select(-1); a.lastInput = performance.now() + 6e4; a.refresh(); window.__toasts.length = 0; return g.s.board.map((c, i) => (c.p ? -1 : i)).filter((i) => i >= 0); }, fill);
      // Лавка: два разных товара подряд куплены оба, один и тот же дважды — один раз.
      await board(false); await S(p, () => window.__game.open("shop")); await p.waitForTimeout(500); await S(p, () => document.querySelector(".offer").scrollIntoView({ block: "center" })); await p.waitForTimeout(400);
      // Меряем одним вызовом: лавка раз в секунду перерисовывается, и между двумя вызовами кнопки могли смениться.
      const two = await S(p, () => [...document.querySelectorAll(".offer")].slice(0, 2).map((n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })); for (const q of two) { await press(p, q); await p.waitForTimeout(120); } await soon(p, () => window.__game.g.s.daily.offers.slice(0, 2).every((o) => o.sold)); await p.waitForTimeout(350);
      let v = await S(p, () => ({ sold: window.__game.g.s.daily.offers.map((o) => o.sold), here: window.__game.g.s.board.filter((c) => c.p && !c.p.id.startsWith("gen")).length })); ok(v.sold[0] && v.sold[1] && v.here === 2, `${lang}: два разных товара подряд куплены: ${JSON.stringify(v)}`);
      // Полное поле: покупка не пропала молча, подарок не закрывает предмет в углу. Место появилось — подарок снова крупный и нажимается.
      await board(true); await S(p, () => { const a = window.__game; a.g.s.daily.offers.forEach((o) => { o.sold = false; }); a.open("shop"); }); await p.waitForTimeout(500); await S(p, () => document.querySelector(".offer").scrollIntoView({ block: "center" })); await p.waitForTimeout(400); await press(p, await mid(p, ".offer")); await p.waitForTimeout(400);
      let s = await said(); ok(s.some((x) => (ru ? /ждёт свободной клетки/ : /waiting for a free cell/).test(x)), `${lang}: покупка на полном поле объяснена: ${JSON.stringify(s)}`); await S(p, () => window.__game.win.close()); await p.waitForTimeout(500); await hush(p);
      const corner = 62; await press(p, await mid(p, ".gift")); await p.waitForTimeout(200); v = await S(p, () => ({ sel: window.__game.board.selected, left: window.__game.g.s.pending.length, gift: document.querySelector(".gift").getBoundingClientRect().width })); await shot(p, `taps-gift-${lang}`); ok(v.sel === corner && v.left === 1 && v.gift > 20 && v.gift < 32, `${lang}: на полном поле предмет в углу выбирается, подарок виден: ${JSON.stringify(v)}`);
      await S(p, () => { const a = window.__game; a.g.s.board[0].p = null; a.refresh(); }); await p.waitForTimeout(600); await press(p, await mid(p, ".gift")); await p.waitForTimeout(300); v = await S(p, () => ({ left: window.__game.g.s.pending.length, here: !!window.__game.g.s.board[0].p })); ok(!v.left && v.here, `${lang}: место появилось, подарок лёг на поле: ${JSON.stringify(v)}`);
      // Хранилище: двойное касание достаёт один предмет. Ящик с инструментами и сундук, который открывается, туда не убрать, и игра говорит об этом.
      const free = await board(false); await S(p, () => { const a = window.__game, g = a.g; g.s.storage.items = ["sea.1", "sea.2", "sea.3"].map((id) => ({ uid: ++g.s.uidSeq, id })); a.open("storage"); }); await p.waitForTimeout(700); const cell = await mid(p, ".slots .slot"); await tapTwice(p, ...cell, 110); await p.waitForTimeout(400); ok((await state(p)).storage.items.length === 2, `${lang}: двойное касание ячейки достаёт один предмет, осталось ${(await state(p)).storage.items.length}`);
      await press(p, cell); await p.waitForTimeout(320); await press(p, cell); await p.waitForTimeout(300); ok((await state(p)).storage.items.length === 0, `${lang}: два неторопливых касания достают два предмета, осталось ${(await state(p)).storage.items.length}`); await board(false);
      await S(p, (i) => { const a = window.__game, g = a.g; g.s.board[i].p = { uid: ++g.s.uidSeq, id: "chest:wood", opensAt: g.now + 5e5 }; a.refresh(); }, free[3]); await p.waitForTimeout(150);
      for (const [name, i] of [["ящик с инструментами", await gen(p)], ["сундук, который открывается,", free[3]]]) {
        await said(); const A = await pos(p, i), id = (await state(p)).board[i].p.id, [X, Y] = await mid(p, ".n-storage");
        await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move((A.x + X) / 2, (A.y + Y) / 2, { steps: 4 }); await p.mouse.move(X, Y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(350); s = await said(); v = await state(p); ok(v.board[i].p?.id === id && !v.storage.items.length && s.some((x) => (ru ? /не убрать/ : /can’t go/).test(x)), `${lang}: ${name} на кнопке хранилища — вернулся, сказано ${JSON.stringify(s)}`);
      }
      // Срок вышел в самый миг нажатия «Ускорить»: игра не говорит, что не хватает кристаллов. А когда их правда мало — говорит.
      for (const [left, poor] of [[-1, false], [9e5, true]]) {
        await board(false); await S(p, ([i, left]) => { const a = window.__game, g = a.g; g.s.wallet.gems = 0; g.s.board[i].p = { uid: ++g.s.uidSeq, id: "chest:wood", opensAt: g.now + 9e5 }; a.refresh(); a.board.select(i); a.drawCard(); a.cardLock = 0; g.s.board[i].p.opensAt = g.now + left; document.querySelector(".card .mini").click(); }, [free[3], left]); await p.waitForTimeout(150); s = await said(); ok(s.some((x) => (ru ? /Не хватает кристаллов/ : /gems/i).test(x)) === poor, `${lang}: ${poor ? "кристаллов нет, срок не вышел" : "срок вышел в миг нажатия"}: сказано ${JSON.stringify(s)}`);
      }
      // Число на кнопке «Забрать» в альбоме — это кристаллы, столько их и приходит.
      await board(false); await S(p, () => { const a = window.__game, c = a.g.s.collection; c.found = ["sea.1", "sea.5", "tools.3", "tools.8"]; c.claimed = []; c.chains = []; a.open("book"); }); await p.waitForTimeout(700); const told = Number((await p.locator(".w-book .sec .btn").first().innerText()).replace(/\D/g, "")), had = (await state(p)).wallet.gems; await p.locator(".w-book .sec .btn").first().click(); await p.waitForTimeout(250); const got = (await state(p)).wallet.gems - had; ok(told === got && got > 4, `${lang}: в альбоме обещано ${told} кристаллов, пришло ${got}`);
      // Новый уровень называет энергию, которая пришла на самом деле. Удвоить коробку зря не предлагают: энергии некуда деться, кнопка серая и с причиной.
      for (const [e, want] of [[30, "+50"], [195, "+5"], [200, ""]]) { await board(false); await S(p, (e) => { const a = window.__game, g = a.g; g.s.wallet.energy = e; g.s.player.level = 4; g.s.player.xp = 1e4; g.addXp(0); g.s.player.xp = 0; a.queue.splice(1); a.queue.shift()?.(); }, e); await p.waitForTimeout(400); const rw = await p.locator(".w-level .rw").allInnerTexts(); ok(rw.length === (want ? 2 : 1) && (!want || rw[0] === want), `${lang}: уровень при энергии ${e}: в окне ${JSON.stringify(rw)}, пришло ${want || "ничего"}`); }
      const spend = ru ? /Потратьте/ : /Spend/;
      for (const got of [true, false]) for (const [e, off] of [[195, true], [60, false]]) { await board(false); await S(p, ([e, got]) => { const a = window.__game, g = a.g; g.s.wallet.energy = e; g.s.daily.boxClaimed = got; g.s.daily.boxDoubled = false; a.open("shop"); }, [e, got]); await p.waitForTimeout(450); const b = p.locator(".w-shop .box").first(), why = await b.innerText(); if (off && got) await shot(p, `taps-box-${lang}`); ok((await b.locator(".btn").isDisabled()) === off && spend.test(why) === off, `${lang}: коробка ${got ? "второй раз" : "дня"} при энергии ${e}: «${why.replace(/\s+/g, " ")}»`); }
      // Подарок недели с энергией: при большом запасе он ждёт и говорит почему, а потраченная энергия открывает его целиком.
      for (const [e, off] of [[150, true], [120, false]]) { await board(false); await S(p, (e) => { const a = window.__game, g = a.g; g.s.wallet.energy = e; g.s.calendar = { claimed: 5, lastDay: "2000-01-01" }; a.open("calendar"); }, e); await p.waitForTimeout(700); const b = p.locator(".days ~ .btn"), why = await p.locator(".w-calendar").innerText(), shut = await b.isDisabled(); if (off) await shot(p, `taps-gift-${lang}`); else await b.click(); await p.waitForTimeout(200); const w = (await state(p)).wallet.energy; ok(shut === off && spend.test(why) === off && w === (off ? e : e + 80), `${lang}: подарок недели при энергии ${e}: ${shut ? "ждёт" : "взят"}, энергии стало ${w}`); }
      ok(!p.errors.length, `${lang}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
    if (!go.includes("net")) return;
    {
      // Портреты не загрузились: ни в разговоре, ни в окне энергии, ни у заказов нет битых картинок, реплика на месте.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU" }); let slow = false, asked = 0; await ctx.route(/\/portraits\//, async (r) => { if (slow) { asked++; await new Promise((s) => setTimeout(s, 900)); } await r.abort().catch(() => {}); }); const p = await open({ ctx }); await grow(p, 6); await hush(p);
      const broken = (sel) => S(p, (sel) => [...document.querySelectorAll(sel)].map((n) => `${n.complete && n.naturalWidth ? "цел" : "битый"} ${n.checkVisibility({ visibilityProperty: true }) ? "виден" : "спрятан"}`), sel), gone = async (sel) => { await until(async () => { const all = await broken(sel); return all.length > 0 && all.every((x) => x === "битый спрятан"); }, 3000); return broken(sel); }, cards = await gone(".order .who");
      // Через три секунды портрет просят снова. Пока ответа нет, его место всё ещё пустое.
      slow = true; await until(async () => asked > 0, 9000); await p.waitForTimeout(60); const anew = await broken(".order .who"); slow = false; ok(asked > 0 && anew.length && anew.every((x) => x === "битый спрятан"), `портрет просят снова (${asked}): у заказов ${anew.join(", ")}`);
      await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "porch.steps"); return a.goManor().then(() => { void a.playScenes(); }); }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); await p.waitForTimeout(400); const face = await gone(".dialog .face"), line = await p.locator(".dialog .bubble").isVisible(); await shot(p, "taps-noface"); await endTalk(p); await p.waitForTimeout(300);
      await S(p, () => { const a = window.__game, g = a.g; a.goBoard(); g.s.wallet.energy = 0; g.s.energyAt = g.now; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; }); g.s.board.find((c) => c.s === 0 && !c.p).p = { uid: ++g.s.uidSeq, id: "tools.1" };
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k ? "tools.5" : "tools.2"], diff: "easy", coins: 7, xp: 3, stars: 1 })); a.refresh(); a.open("energy"); }); await p.waitForTimeout(400); const goal = await gone(".w-energy .goal img");
      ok(cards.length && face.length && goal.length && [...cards, ...face, ...goal].every((x) => x === "битый спрятан") && line, `портретов нет: у заказов ${cards.join(", ")}; в разговоре ${face.join(", ")}, реплика ${line ? "видна" : "пропала"}; в окне энергии ${goal.join(", ")}`); await ctx.close();
    }
    {
      // Сеть пропала до загрузки места: усадьба открывается и говорит об этом, а картинка встаёт сама, когда сеть вернулась.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU" }); let off = false; await ctx.route(/\/zones\//, (r) => (off ? r.abort() : r.continue())); const p = await open({ ctx, toasts: true }); await grow(p, 6); await hush(p); off = true; await p.locator(".n-manor").click(); await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 9000 * K }).catch(() => {}); await p.waitForTimeout(400);
      const pic = () => S(p, () => ({ want: window.__game.viewZone, on: window.__game.manor.zone, screen: window.__game.screen })); let v = await pic(); const s = await S(p, () => window.__toasts.map((x) => x.text ?? x)); ok(v.screen === "manor" && v.on !== v.want && s.some((x) => /Нет связи/.test(x)), `сети нет: экран ${v.screen}, нужно место ${v.want}, на экране ${v.on || "пусто"}, сказано ${JSON.stringify(s)}`); await p.waitForTimeout(3300); const n = (await S(p, () => window.__toasts.length)); ok(n === s.length, "пока сети нет, игра об этом не твердит");
      off = false; await p.waitForFunction(() => window.__game.manor.zone === window.__game.viewZone, null, { timeout: 7000 * K }).catch(() => {}); v = await pic(); ok(v.on === v.want, `сеть вернулась: картинка места встала сама: ${JSON.stringify(v)}`); await ctx.close();
    }
    {
      // Медленная сеть. Усадьба открылась через секунду, и нетерпеливый игрок в этот миг нажал ещё раз туда же: другое место не открылось.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU" }); let gate = null, go = () => {}; const shut = () => { gate = new Promise((f) => { go = f; }); }; await ctx.route(/\/zones\//, async (r) => { await gate; await r.continue().catch(() => {}); }); const p = await open({ ctx }); await grow(p, 8); await hush(p); shut(); const q = await mid(p, ".n-manor");
      const again = (lag) => S(p, ([x, y, lag]) => new Promise((res) => { const a = window.__game, hit = () => { const n = document.elementFromPoint(x, y); for (const type of ["pointerdown", "pointerup", "click"]) n.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 5, detail: 1, bubbles: true, cancelable: true })); return n.closest("button")?.className ?? ""; };
        a.swap = (to) => { delete a.swap; a.swap(to); setTimeout(() => { const on = hit(); res({ on, now: a.viewZone, due: a.zoneNow() }); }, lag ? 0 : 80); for (const end = performance.now() + lag; performance.now() < end; ); }; hit(); }), [...q, lag]);
      const same = (v, at) => ok(/\bzone\b/.test(v.on) && !/\bon\b/.test(v.on) && v.now === v.due, `${at}, повторное касание «Усадьба» попало в «${v.on}»: открыто ${v.now}, ремонт в ${v.due}`);
      const late = again(0); await p.waitForTimeout(900); go(); same(await late, "медленная сеть");
      // Занятый телефон: экран уже сменился, а его первый кадр пришёл через 0,7 с. Палец всё это время метил в «Усадьбу».
      await p.waitForTimeout(700); await S(p, () => window.__game.goBoard()); await p.waitForTimeout(700); same(await again(700), "долгий первый кадр");
      // Палец коснулся ещё старой кнопки, экран сменился, и щелчок браузер прислал уже новой.
      await p.waitForTimeout(700); await S(p, () => window.__game.goBoard()); await p.waitForTimeout(700);
      same(await S(p, ([x, y]) => new Promise((res) => { const a = window.__game, send = (type) => { const n = document.elementFromPoint(x, y); n.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 6, detail: 1, bubbles: true, cancelable: true })); return n.closest("button")?.className ?? ""; };
        a.swap = (to) => { delete a.swap; send("pointerdown"); send("pointerup"); a.swap(to); const on = send("click"); res({ on, now: a.viewZone, due: a.zoneNow() }); }; for (const type of ["pointerdown", "pointerup", "click"]) send(type); }), q), "экран сменился между касанием и щелчком");
      // Место выбрано, а его картинка ещё в пути: «Починить» показывает, что нажатие принято, и ремонт виден целиком.
      await S(p, () => { const a = window.__game, g = a.g; while (g.nextTask().zone === a.viewZone) { const t = g.nextTask(); g.s.wallet.stars = t.stars; g.s.wallet.coins = 9999; g.repair(t.id); } g.s.wallet.stars = 9; g.s.wallet.coins = 9999; g.s.story.seen = [...g.s.manor.done]; a.queue.length = 0; a.drawManor(); }); await p.waitForTimeout(600); shut(); const n = (await state(p)).manor.done.length, due = await S(p, () => window.__game.zoneNow());
      await p.locator(".zone:not([disabled])").last().click(); await p.locator(".repair").click(); await p.waitForTimeout(400); const wait = await S(p, () => ({ busy: document.querySelector(".repair")?.getAttribute("aria-busy"), done: window.__game.g.s.manor.done.length, on: window.__game.manor.shown })); ok(wait.busy === "true" && wait.done === n && wait.on !== due, `картинка места в пути: «Починить» показывает ожидание: ${JSON.stringify(wait)}`); go();
      await until(() => S(p, () => window.__game.manor.playing)); const end = await S(p, () => ({ done: window.__game.g.s.manor.done.length, on: window.__game.manor.shown, playing: window.__game.manor.playing })); ok(end.done === n + 1 && end.on === due && end.playing, `картинка пришла: ремонт пошёл на своём месте: ${JSON.stringify(end)}`); ok(!p.errors.length, "медленная сеть: ошибки " + p.errors.join("; ")); await ctx.close();
    }
  },
  /** Сеть пропала, повисла или еле тянет: звёзды целы, названо то место, которое на картинке, а ожидание видно. */
  async net() {
    const go = part("net", ["away", "hang", "slow", "talk", "tiles", "faces", "broken"]), NAME = Object.fromEntries(ZONES.map((z) => [z.id, WORDS[`zone.${z.id}`]]));
    /** Картинками мест управляет проверка: net.mode — on, off (сети нет) или hang (запрос висит без ответа), net.slow — задержка, мс. net.seen — что и когда просили. net.faces — то же для портретов. */
    const room = async ({ w = 375, h = 667, faces = "on" } = {}) => {
      const net = { mode: "on", slow: 0, seen: [], faces, atlas: [] }, ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w > 1000 ? 1 : 2, locale: "ru-RU" });
      ctx.on("request", (r) => { if (r.url().includes("/atlas/")) net.atlas.push(r.url().split("/atlas/")[1]); });
      await ctx.route(/\/zones\//, async (r) => { const { mode, slow } = net; net.seen.push([mode, r.request().url().split("/zones/")[1]]); if (mode === "off") return r.abort(); if (mode === "hang") return; await net.gate; if (slow) await new Promise((f) => setTimeout(f, slow)); if (net.junk?.(r)) return r.fulfill({ status: 200, contentType: "image/webp", body: "битый файл" }); await r.continue().catch(() => {}); });
      await ctx.route(/\/portraits\//, (r) => { net.asked = (net.asked ?? 0) + 1; const plain = !r.request().url().includes("?"); return net.faces === "off" ? r.abort() : net.faces === "hang" || (net.faces === "stuck" && plain) ? undefined : net.faces === "junk" && plain ? r.fulfill({ status: 200, contentType: "image/webp", body: "битый файл" }) : r.continue().catch(() => {}); });
      const p = await open({ ctx, toasts: true }); p.net = net; return p;
    };
    const look = (p) => S(p, () => { const a = window.__game; return { screen: a.screen, name: document.querySelector(".mhead h1")?.textContent, on: document.querySelector(".zone.on")?.dataset.zone, busy: document.querySelector(".zone[aria-busy]")?.dataset.zone ?? "", shown: a.manor.shown, done: a.g.s.manor.done.length, stars: a.g.s.wallet.stars, playing: a.manor.playing, said: window.__toasts.at(-1) ?? "" }; });
    const at = (v, zone) => v.shown === zone && v.on === zone && v.name === NAME[zone], enter = async (p) => { await p.locator(".n-manor").click(); await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 15000 * K }); await p.waitForTimeout(450); };
    /** Крыльцо готово и открыто, следующий ремонт на кухне, а её картинки ещё нет. */
    const porch = async (o) => { const p = await room(o); await grow(p, 5); await hush(p); await enter(p); await grow(p, 6); await S(p, () => { const a = window.__game; Object.assign(a.g.s.wallet, { stars: 30, coins: 9999 }); a.drawManor(); }); await hush(p); return p; };
    await Promise.all(go.map(async (what) => {
      if (what === "away") {
        const p = await porch(); p.net.mode = "off"; for (let i = 0; i < 4; i++) { await p.locator(".repair").click(); await p.waitForTimeout(700); }
        let v = await look(p); ok(v.done === 6 && v.stars === 30 && !v.playing && at(v, "porch") && /Звёзды целы/.test(v.said), `сети нет, «Починить» нажали 4 раза: звёзды и ремонты на месте, игра говорит почему: ${JSON.stringify(v)}`);
        await S(p, () => window.__game.goBoard()); await p.waitForTimeout(400); await enter(p); v = await look(p); ok(at(v, "porch") && /Нет связи/.test(v.said), `сети нет, вошли в усадьбу заново: название, плитка и картинка — одно место: ${JSON.stringify(v)}`);
        await p.waitForTimeout(300); p.net.mode = "on"; await S(p, () => dispatchEvent(new Event("online"))); await soon(p, () => window.__game.manor.shown === "kitchen", null, 1200); v = await look(p); ok(at(v, "kitchen"), `сеть вернулась: кухня открылась сразу: ${JSON.stringify(v)}`);
        await p.locator(".repair").click(); await soon(p, () => window.__game.manor.playing); v = await look(p); ok(v.done === 7 && v.shown === "kitchen" && v.playing, `и ремонт пошёл на кухне: ${JSON.stringify(v)}`); ok(!p.errors.filter((e) => !/ERR_FAILED/.test(e)).length, "без сети: ошибки " + p.errors.join("; ")); await p.context().close();
      }
      if (what === "hang") {
        // Запрос висит без ответа: игра не ждёт его вечно, а как только сеть вернулась, просит заново, не дожидаясь срока.
        const p = await porch(); await S(p, () => window.__game.goBoard()); await p.waitForTimeout(400); p.net.mode = "hang"; const t0 = Date.now(); await p.locator(".n-manor").click(); const wait = await soon(p, () => document.querySelector(".n-manor").getAttribute("aria-busy") === "true", null, 600);
        const open = await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 14000 + 6000 * K }).then(() => true, () => false), sec = (Date.now() - t0) / 1000; await p.waitForTimeout(400); let v = await look(p); ok(wait && open && at(v, "porch") && /Нет связи/.test(v.said), `запрос картинки повис: кнопка ${wait ? "" : "НЕ "}ждала, усадьба ${open ? "" : "НЕ "}открылась через ${sec.toFixed(1)} с: ${JSON.stringify(v)}`); if (!open) { await p.context().close(); return; }
        await p.locator(".repair").click(); const busy = await soon(p, () => document.querySelector(".repair")?.getAttribute("aria-busy") === "true", null, 600); p.net.mode = "on"; await S(p, () => dispatchEvent(new Event("online")));
        const quick = await soon(p, () => window.__game.manor.playing, null, 2500); v = await look(p); ok(busy && quick && v.done === 7 && v.shown === "kitchen", `сеть вернулась, пока «Починить» ${busy ? "" : "НЕ "}ждала: ремонт пошёл ${quick ? "" : "НЕ "}сразу: ${JSON.stringify(v)}`); await p.context().close();
      }
      if (what === "slow") {
        // Название, подсветка и картинка меняются разом; нажатая плитка тем временем показывает ожидание.
        const p = await room(); await grow(p, 14); await hush(p); await enter(p); ok(at(await look(p), "garden"), "открыт сад"); await S(p, (NAME) => { window.__mix = []; const f = () => { const on = document.querySelector(".zone.on")?.dataset.zone, name = document.querySelector(".mhead h1").textContent, pic = window.__game.manor.shown; if (on !== pic || name !== NAME[pic]) window.__mix.push([name, on, pic].join()); requestAnimationFrame(f); }; f(); }, NAME);
        const late = 1200 * Math.min(K, 3);
        p.net.slow = late; await p.locator(".zone[data-zone=kitchen]").click(); await soon(p, () => document.querySelector(".zone[aria-busy]"), null, 500); let v = await look(p); ok(at(v, "garden") && v.busy === "kitchen", `картинка кухни едет: на экране ещё сад, плитка кухни ждёт: ${JSON.stringify(v)}`); await soon(p, () => window.__game.manor.shown === "kitchen", null, 4000); await p.waitForTimeout(100); v = await look(p);
        ok(at(v, "kitchen") && !v.busy, `картинка приехала: ${JSON.stringify(v)}`); const mix = await S(p, () => window.__mix); ok(!mix.length, `название, плитка и картинка разошлись на ${mix.length} кадров: ${mix[0]}`); await p.context().close();
        // Передумали за долю секунды: нажали кухню и тут же вернулись в сад. Плитка кухни не ждёт того, чего уже не просят.
        const t = await room(); await grow(t, 14); await hush(t); await enter(t); t.net.slow = late; await S(t, async () => { const z = (n) => document.querySelector(`.zone[data-zone=${n}]`); z("kitchen").click(); await new Promise((r) => setTimeout(r, 60)); z("garden").click(); }); await t.waitForTimeout(700); v = await look(t); await t.waitForTimeout(late); const end = await look(t); ok(at(v, "garden") && !v.busy && at(end, "garden") && !end.busy, `кухня и сразу сад: ${JSON.stringify(v)}, потом ${JSON.stringify(end)}`); await t.context().close();
        // Окно открыли, пока картинка ехала: ремонт под окном не начинается.
        const q = await porch(); q.net.slow = late; await q.locator(".repair").click(); await q.waitForTimeout(400); await S(q, () => window.__game.open("shop")); await soon(q, () => window.__game.manor.shown === "kitchen", null, 4000); await q.waitForTimeout(300); v = await look(q); ok(v.done === 6 && v.stars === 30 && !v.playing, `открыли магазин, пока картинка ехала: под окном не чиним: ${JSON.stringify(v)}`);
        await q.keyboard.press("Escape"); await q.waitForTimeout(350); await q.locator(".repair").click(); await soon(q, () => window.__game.manor.playing); v = await look(q); ok(v.done === 7 && v.playing, `окно закрыли, «Починить» работает: ${JSON.stringify(v)}`); await q.context().close();
        // Сети нет, а место другое: остаётся прежнее, и названо оно же.
        const r = await room(); await grow(r, 14); await hush(r); await enter(r); r.net.mode = "off"; await r.locator(".zone[data-zone=kitchen]").click(); await soon(r, () => /Нет связи/.test(window.__toasts.at(-1) ?? ""), null, 400); v = await look(r); ok(at(v, "garden") && !v.busy && /Нет связи/.test(v.said), `сети нет, нажали кухню: на экране и в названии сад: ${JSON.stringify(v)}`); r.net.mode = "on"; await soon(r, () => window.__game.manor.shown === "kitchen", null, 5000); v = await look(r); ok(at(v, "kitchen"), `сеть вернулась, браузер об этом промолчал: кухня открылась сама: ${JSON.stringify(v)}`); await r.context().close();
      }
      if (what === "talk") {
        // Игру закрыли в разговоре после последнего ремонта на крыльце: он продолжается на крыльце, и только потом открывается кухня.
        const p = await room(); await grow(p, 6); const cut = () => S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "porch.flowers"); a.persist(); }), back = async () => { await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); };
        await cut(); await back(); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); let v = await look(p); ok(v.screen === "manor" && at(v, "porch"), `разговор продолжился на своём месте: ${JSON.stringify(v)}`); await endTalk(p); await soon(p, () => window.__game.manor.shown === "kitchen", null, 4000); v = await look(p); ok(at(v, "kitchen"), `после разговора открылось место следующего ремонта: ${JSON.stringify(v)}`);
        // Медленная сеть, игрок сам нажал «Усадьба» раньше, чем начался разговор: поверх поля он не идёт.
        await p.addInitScript(() => { window.__over = 0; const f = () => { const d = document.querySelector(".dialog"); if (d && !d.hidden && window.__game?.screen !== "manor") window.__over++; requestAnimationFrame(f); }; f(); }); await cut(); let open; p.net.gate = new Promise((f) => { open = f; }); await back(); await p.locator(".n-manor").click(); await p.waitForTimeout(700); open(); // картинка едет, пока «Усадьбу» не нажмут
        const talk = await p.waitForSelector(".dialog:visible", { timeout: 9000 * K }).then(() => true, () => false); v = await look(p); const over = await S(p, () => window.__over); ok(talk && !over && v.screen === "manor" && at(v, "porch"), `«Усадьба» нажата раньше разговора: он идёт в усадьбе, а не поверх поля (${over} кадров): ${JSON.stringify(v)}`); await p.context().close();
      }
      if (what === "tiles") {
        // Плитки мест и плитка усадьбы у поля без сети пустые. Вернулась — они просятся заново, хотя сама картинка места давно на месте.
        const tiles = async (mode) => { const p = await room({ w: 1440, h: 900 }); await grow(p, 3); await hush(p); await p.waitForTimeout(600); p.net.mode = mode; await enter(p); return p; }, bare = (p) => S(p, () => [...document.querySelectorAll(".zone .place")].filter((n) => !n.naturalWidth).map((n) => n.src.split("/").at(-1)));
        const [p, q, r] = await Promise.all([tiles("off"), tiles("off"), tiles("hang")]), lost = await bare(p), stuck = await bare(r); r.net.mode = "on"; let left; const v = await look(p); ok(lost.length > 1 && at(v, "porch"), `сети нет: место на экране, а плитки не загрузились: ${lost.join(", ")}`);
        p.net.mode = "on"; await S(p, () => dispatchEvent(new Event("online"))); await until(async () => !(await bare(p)).length, 1500); left = await bare(p); ok(!left.length, `сеть вернулась: плитки просятся сразу, пустые: ${left.join(", ")}`);
        // Сети опять нет, а плитки рисуются заново: загруженное не пропадает и больше не просится.
        p.net.mode = "off"; p.net.seen.length = 0; await S(p, () => { const a = window.__game; a.strip.key = ""; a.drawManor(); }); await p.waitForTimeout(300); left = await bare(p); ok(!left.length && !p.net.seen.length, `плитки нарисованы заново без сети: пустые ${left.join(", ")}, просили ${p.net.seen.join(" ")}`); await p.context().close();
        // Браузер о связи промолчал: плитки просятся сами.
        q.net.mode = "on"; await until(async () => !(await bare(q)).length, 5000); left = await bare(q); ok(!left.length, `браузер не сообщил, что сеть вернулась: плитки пустые: ${left.join(", ")}`); await q.context().close();
        // Запросы повисли, ответа не будет. Через восемь секунд плитки просятся заново, и старый запрос этому не мешает.
        await until(async () => !(await bare(r)).length, 12000); left = await bare(r); ok(stuck.length > 1 && !left.length, `запросы повисли (${stuck.join(", ")}): плитки пустые: ${left.join(", ")}`); await r.context().close();
      }
      if (what === "faces") {
        // Браузер держит файлы прежней сборки ещё минут десять. Список значков от новой игры и картинка от старой — это чужие значки, поэтому в адресах версия.
        { const p = await room(), v = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version, urls = p.net.atlas; await until(async () => urls.length >= 4, 3000); ok(urls.length >= 4 && urls.every((u) => u.endsWith(`?v=${v}`)), `атласы просят с версией ${v}: ${urls.join(", ")}`); await p.context().close(); }
        // По старому адресу портрет битый или висит. Окно энергии перерисовывается раз в секунду, а портрет в нём всё равно приходит и не просит картинку каждую секунду; у нового заказа, в разговоре и после повторного открытия окна он на месте сразу.
        await Promise.all(["junk", "stuck"].map(async (faces) => { const p = await room({ faces }); await grow(p, 3); await S(p, () => { const a = window.__game, g = a.g; g.s.orders = [{ id: 921, slot: 0, who: "vera", items: ["tools.2"], diff: "easy", coins: 5, xp: 3, stars: 1 }]; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; }); g.s.board.find((c) => c.s === 0 && !c.p).p = { uid: ++g.s.uidSeq, id: "tools.1" }; g.s.wallet.energy = 0; g.s.energyAt = g.now; a.refresh(); a.open("energy"); });
          const seen = () => S(p, () => { const n = document.querySelector(".w-energy .goal img"); return !!n && n.complete && n.naturalWidth > 0 && getComputedStyle(n).visibility === "visible"; }), n0 = p.net.asked; await until(seen, faces === "junk" ? 6000 : 12000); await p.waitForTimeout(1500); const stays = await seen(), asked = p.net.asked - n0; await S(p, () => window.__game.win.close()); await p.waitForTimeout(250); await S(p, () => window.__game.open("energy")); await p.waitForTimeout(250); const again = await seen();
          ok(stays && again && asked <= 5, `портрет в окне энергии, старый адрес «${faces}»: виден ${stays}, после повторного открытия ${again}, запросов ${asked}`);
          await S(p, () => { const a = window.__game; a.win.close(); a.g.s.orders = [{ id: 922, slot: 0, who: "vera", items: ["tools.3"], diff: "easy", coins: 5, xp: 3, stars: 1 }]; a.refresh(); }); await p.waitForTimeout(900); const fresh = await S(p, () => { const n = window.__game.orders.card(922)?.querySelector("img"); return n ? `${n.src.split("/").at(-1)} ${n.complete && n.naturalWidth ? "виден" : "пусто"}` : "нет карточки"; }); ok(/\?\d+ виден/.test(fresh), `новый заказ того же человека, старый адрес «${faces}»: ${fresh}`); await p.context().close(); }));
        // Портреты у заказов не пришли или повисли, а о том, что сеть вернулась, браузер промолчал: портреты просятся сами.
        const bare = (p) => S(p, () => [...document.querySelectorAll(".order img")].filter((n) => !n.naturalWidth).map((n) => n.src.split("/").at(-1)));
        await Promise.all(["off", "hang"].map(async (faces) => { const p = await room({ faces }); await p.waitForTimeout(500); const lost = await bare(p), all = await p.locator(".order img").count(); p.net.faces = "on"; await until(async () => !(await bare(p)).length, faces === "off" ? 6000 : 12000); const left = await bare(p); ok(all >= 1 && lost.length === all && !left.length, `портреты, сеть «${faces}»: пустых было ${lost.length} из ${all}, осталось ${left.length}`); await p.context().close(); }));
      }
      if (what === "broken") {
        // Сервер один раз ответил битым файлом. Браузер мог его запомнить, поэтому второй запрос идёт мимо кэша, и сразу.
        const p = await porch(); let junk = 1; p.net.junk = (r) => /kitchen_new/.test(r.request().url()) && junk-- > 0; await S(p, () => { const real = window.fetch; window.__asked = []; window.fetch = (url, o) => { if (/kitchen_new/.test(url)) window.__asked.push(o?.cache); return real(url, o); }; });
        await p.locator(".repair").click(); await soon(p, () => window.__game.manor.playing, null, 3000); const v = await look(p), asked = await S(p, () => window.__asked); ok(v.done === 7 && v.playing && !/Нет связи/.test(v.said) && asked.join() === "default,reload", `битый ответ: ремонт пошёл со второго запроса: ${asked.join()}, ${JSON.stringify(v)}`); await p.context().close();
      }
    }));
  },
  async rotate() {
    // Экран меняется в любой момент ремонта: сцена доигрывает, игра отвечает.
    for (const at of part("rotate", [200, 1300, 1700, 2100, 2500, 2900])) {
      const p = await open(); await grow(p, at === 2500 ? 5 : 1); await S(p, () => { window.__game.g.s.wallet = { energy: 9, coins: 999, gems: 9, stars: 9 }; return window.__game.goManor(); }); await p.waitForTimeout(400);
      await p.locator(".repair").click(); await p.waitForTimeout(at); await p.setViewportSize(at % 200 === 100 ? { width: 667, height: 375 } : { width: 375, height: 611 }); await p.waitForTimeout(300); await p.setViewportSize({ width: 375, height: 667 });
      await p.waitForFunction(() => !window.__game.manor.playing, null, { timeout: 7000 * K }).then(() => ok(true), () => ok(false, `поворот через ${at} мс остановил ремонт`)); await p.waitForTimeout(400); await endTalk(p); await p.waitForTimeout(500);
      await p.locator(".mhead .round").click({ timeout: 3000 * K }).catch(() => {}); await p.waitForTimeout(300); ok((await S(p, () => window.__game.screen)) === "board", `после поворота через ${at} мс «Назад» работает`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    // Подсказка бездействия переживает поворот.
    const p = await open(); await grow(p, 3); await S(p, () => { const g = window.__game.g; g.s.orders = []; g.s.board.forEach((c, i) => { if (c.s === 0 && !c.p) c.p = i % 2 ? { uid: ++g.s.uidSeq, id: "sea.1" } : null; }); window.__game.refresh(); });
    await p.waitForFunction(() => window.__game.board.hintPair.length, null, { timeout: 9000 * K }); await p.setViewportSize({ width: 667, height: 375 }); await p.waitForTimeout(5200); ok(await S(p, () => { const h = window.__game.board.hintPair; return h.length && h.every((v) => !v.destroyed); }), "подсказка вернулась после поворота"); await p.context().close();
  },
  async abuse() {
    // Проверки идут молча: под тестом игра не открывает звуковую карту, хотя весь код звука работает. У игрока звук подключён к колонкам.
    for (const own of [true, false]) {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); await ctx.addInitScript((own) => { if (!own) Object.defineProperty(navigator, "webdriver", { get: () => false }); window.__live = 0; window.__out = [];
        // Настоящий выход подменён: сама эта проверка тоже не должна звучать.
        window.AudioContext = class extends OfflineAudioContext { constructor() { super(1, 1, 44100); window.__live++; } get state() { return "running"; } resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } };
        const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { if (to instanceof AudioDestinationNode) window.__out.push(this.constructor.name); return c.call(this, to, ...r); }; }, own);
      const q = await open({ ctx }); await q.mouse.click(180, 300); await q.waitForTimeout(150); const [live, out] = await S(q, () => [window.__live, window.__out.join()]);
      ok(live === (own ? 0 : 1) && out === "DynamicsCompressorNode", `${own ? "под тестом звуковая карта закрыта, звук собран" : "у игрока звук подключён к колонкам"}: открыта ${live} раз, к выходу подключён ${out}`);
      if (own) { const [bad, bars] = await S(q, () => { const a = window.__game.audio, bad = [], run = (n, f) => { try { f(); } catch (e) { bad.push(n + ": " + e.message); } };
        for (const k of ["pick", "put", "back", "tap", "empty", "crate", "web", "sell", "order", "pop", "chest", "dust", "restore", "level", "ui"]) run(k, () => a[k]());
        for (let i = 0; i < 9; i++) run("merge", () => a.merge(i, i === 7)); for (const k of ["coins", "gems", "stars", "energy"]) run("ding", () => { a.lastDing = -1e9; a.ding(k); });
        for (let i = 0; i < 48; i++) run("music", () => { a.nextBar = 1.4; a.schedule(); }); return [bad, a.bar]; });
        ok(!bad.length && bars >= 48, `все звуки и ${bars} тактов музыки собираются без ошибок: ${[...new Set(bad)].join("; ")}`); }
      await q.context().close();
    }
    const p = await open(); await grow(p, 6);
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s === 0 && !c.p) c.p = { uid: ++g.s.uidSeq, id: ["sea.1", "garden.3", "kitchen.2"][i % 3] }; }); g.s.board.forEach((c) => { if (c.s === 2) c.s = 0; }); window.__game.refresh(); });
    await S(p, () => { const n = (window.__tips = { born: 0, most: 0 }), box = document.querySelector(".toasts"); new MutationObserver((list) => { for (const m of list) for (const x of m.addedNodes) if (/Поле заполнено/.test(x.textContent)) n.born++; n.most = Math.max(n.most, box.children.length); }).observe(box, { childList: true }); });
    const e = (await state(p)).wallet.energy, gi = await gen(p), t0 = Date.now(); for (let i = 0; i < 8; i++) await tap(p, gi); await p.waitForTimeout(200); const tips = await S(p, () => window.__tips), spent = (Date.now() - t0) / 1000;
    ok((await state(p)).wallet.energy === e, "полное поле энергию не тратит"); ok(tips.most === 1 && tips.born >= 1 && tips.born <= 1 + Math.floor(spent / 1.6), `одна подсказка, а не восемь: за ${spent.toFixed(1)} с появлялась ${tips.born} раз, вместе видно ${tips.most}`); await shot(p, "full-board");
    await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 0; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; }); window.__game.refresh(); });
    await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }).then(() => ok(true), () => ok(false, "окно энергии не открылось")); await p.waitForTimeout(300); await shot(p, "energy");
    await p.keyboard.press("Escape"); await p.waitForTimeout(250); for (let i = 0; i < 6; i++) await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.keyboard.press("Escape"); await p.waitForTimeout(1300); ok(!(await p.locator(".modal:visible").count()), "шесть тапов без энергии — одно окно"); await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.waitForTimeout(250);
    // Двойной щелчок покупает один раз и не попадает в другую кнопку, которая встала на то же место.
    await S(p, () => { window.__game.g.s.wallet.gems = 100; window.__game.g.s.wallet.energy = 0; window.__game.win.refresh(); }); const buy = await rect(p, ".w-energy .btn.gem"); const twice = async (b, ms) => { await tapTwice(p, b.x + b.width / 2, b.y + b.height / 2, ms, 0, false); await p.waitForTimeout(80); };
    await twice(buy, 200); let w = (await state(p)).wallet; ok(w.gems === 90 && w.energy === 100, `двойное нажатие на энергию — одна покупка: ${w.gems} и ${w.energy}`); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    const spot = await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "chest:gold" }; a.refresh(); return i; }); await p.waitForTimeout(100); await tap(p, spot); await p.waitForTimeout(100);
    await twice(await rect(p, ".card .mini.cta"), 200); let s2 = await state(p); ok(s2.wallet.gems === 90 && s2.board[spot].p?.opensAt > 0, "двойное нажатие «Открыть» не тратит кристаллы"); ok(/через/.test(await p.locator(".card .txt").innerText()), "у сундука виден срок"); 
    // Пузырь с тканью: её цепочка здесь ещё закрыта, заказы её не просят, и продажа ниже не упирается в вопрос «нужен заказу».
    await S(p, (i) => { const a = window.__game; a.g.s.board[i].p = { uid: ++a.g.s.uidSeq, id: "textile.4", bubbleUntil: a.g.now + 59000 }; a.board.select(-1); a.refresh(); }, spot); await p.waitForTimeout(100); await tap(p, spot); await p.waitForTimeout(100); await twice(await rect(p, ".card .mini.gem"), 200); s2 = await state(p); ok(s2.board[spot].p?.id === "textile.4" && !s2.board[spot].p.bubbleUntil, "выкупленный предмет не продался вторым нажатием");
    // После продажи другой предмет продаётся сразу, а возврат остаётся рядом.
    const two = await S(p, (i) => { const a = window.__game, g = a.g, j = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[j].p = { uid: ++g.s.uidSeq, id: "sea.3" }; a.refresh(); return j; }, spot); await p.waitForTimeout(750); await shot(p, "abuse-sell"); await p.locator(".card .mini", { hasText: "Продать" }).click(); await p.waitForTimeout(80); await tap(p, two); await p.waitForTimeout(100); ok(await p.locator(".card .mini.undo").isVisible() && await p.locator(".card .mini", { hasText: "Продать" }).isVisible(), "после продажи видны и «Продать», и возврат");
    // Хранилище нажатиями, без перетаскивания.
    await p.locator(".n-storage").click(); await p.waitForTimeout(320); await p.locator(".w-storage .cta").click(); await p.waitForTimeout(150); s2 = await state(p); ok(!s2.board[two].p && s2.storage.items.some((x) => x.id === "sea.3"), "выбранный предмет убирается кнопкой в окне хранилища"); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 0; a.board.select(-1); a.refresh(); }); await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.waitForTimeout(250);
    // Ролик: закрыт раньше — награды нет, досмотрен — есть.
    const ad = p.locator(".w-energy .btn.ad"); await ad.click(); await p.waitForTimeout(400); await shot(p, "ad"); await S(p, () => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); await p.waitForTimeout(150); ok((await S(p, () => window.__game.audio.ctx?.state)) !== "running", "во время ролика тишина, даже если окно вернуло фокус");
    const close = p.locator("body > div button, [data-ad] button").last(); await close.click(); await p.waitForTimeout(600); ok((await state(p)).wallet.energy === 0, "закрытый ролик не награждает");
    await ad.click(); await p.waitForTimeout(4200); ok((await state(p)).wallet.energy >= 25, "досмотренный ролик даёт энергию"); await p.keyboard.press("Escape");
    // 80 случайных перетаскиваний, в том числе мимо поля.
    await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 200; for (let i = 0; i < 30; i++) g.tapGenerator(g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); });
    for (let i = 0; i < 80; i++) { const a = Math.floor(Math.random() * 63), A = await pos(p, a); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(Math.random() * 375, Math.random() * 667, { steps: 2 }); await p.mouse.up(); if (await p.locator(".modal:visible").count()) await p.keyboard.press("Escape"); }
    // Последний предмет ещё летит на место: на медленной машине дольше, чем 0,4 с. Ждём, пока все встанут; не встанут — это ошибка.
    const match = () => S(p, () => { const a = window.__game, want = a.g.s.board.filter((c) => c.p && (c.s === 0 || c.s === 1)).length; return { want, got: a.board.views.size, off: [...a.board.views.values()].filter((v) => { const q = a.board.at(v.index); return Math.hypot(v.x - q.x, v.y - q.y) > 1; }).length }; });
    await p.waitForTimeout(400); await until(async () => { const m = await match(); return m.want === m.got && !m.off; }); const same = await match();
    ok(same.want === same.got && !same.off, "картинка совпала с логикой: " + JSON.stringify(same)); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async fingers() {
    // Настоящие касания: предмет висит на 40 px выше пальца, поэтому кнопка хранилища легко «промахивается».
    for (const [w, h] of [[360, 640], [375, 667], [375, 812], [667, 375]]) {
      const p = await open({ w, h, touch: true }); await grow(p, 6); const cdp = await p.context().newCDPSession(p);
      const touch = async (a, b) => { const at = (q) => [{ x: q.x, y: q.y }]; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(a) }); for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at({ x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }) }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(80); };
      const clean = () => S(p, () => { const a = window.__game, g = a.g; g.s.board.forEach((c, i) => { if (!c.p?.id.startsWith("gen")) c.p = null; if (c.s !== 3 || i >= 56) c.s = 0; }); g.s.board[37].p = { uid: ++g.s.uidSeq, id: "sea.3" }; g.s.storage.items = []; a.refresh(); });
      const box = await rect(p, ".n-storage");
      for (const part of [0.35, 0.5, 0.8]) { await clean(); await p.waitForTimeout(60); await touch(await pos(p, 37), { x: box.x + box.width / 2, y: box.y + box.height * part }); const s = await state(p); ok(s.storage.items.length === 1 && !s.board[37].p, `${w}×${h}: палец на ${part * 100} % кнопки убирает предмет в хранилище`); }
      for (const cell of [60, 61, 62]) { await clean(); await p.waitForTimeout(60); const q = await pos(p, cell); await touch(await pos(p, 37), { x: q.x, y: q.y + 40 }); const s = await state(p); ok(s.board[cell].p?.id === "sea.3", `${w}×${h}: нижний ряд рядом с кнопкой доступен, клетка ${cell}`); }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async touchwin() {
    for (const [w, h] of [[360, 640], [640, 360]]) {
      const p = await open({ w, h, touch: true }); await grow(p, 6); const cdp = await p.context().newCDPSession(p);
      await S(p, () => { const g = window.__game.g; g.s.wallet = { energy: 50, coins: 5000, gems: 500, stars: 0 }; window.__game.refresh(); });
      for (const sel of [".n-storage", ".n-shop", ".hud .round", ".chip.energy"]) { const b = await rect(p, sel), x = b.x + b.width / 2, y = b.y + b.height / 2, was = JSON.stringify((await state(p)).wallet); await tapTwice(p, x, y, 120, 0, false); await p.waitForTimeout(350); ok(await S(p, () => window.__game.win.isOpen) && JSON.stringify((await state(p)).wallet) === was, `${w}×${h}: двойное нажатие на ${sel} открывает окно и ничего не покупает`); await p.keyboard.press("Escape"); await p.waitForTimeout(250); }
      // Палец ведут медленно, дольше секунды: таймеры окна не должны сбрасывать прокрутку.
      await S(p, () => window.__game.open("shop")); await p.waitForTimeout(350); const x = w / 2, ev = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const from = h * 0.8, far = Math.min(200, h * 0.5); await ev("touchStart", from); for (let i = 1; i <= 24; i++) { await ev("touchMove", from - far * i / 24); await p.waitForTimeout(100); } const top = await S(p, () => document.querySelector(".scroll").scrollTop); await ev("touchEnd"); ok(top > far * 0.75, `${w}×${h}: медленная прокрутка пальцем дошла до ${top.toFixed(0)} из ${far.toFixed(0)}`);
      const text = await p.locator(".w-shop").innerText(); await p.waitForTimeout(2400); ok(await S(p, () => { const a = window.__game.win, sc = document.querySelector(".scroll"); return new Promise((r) => setTimeout(() => r(document.querySelector(".scroll") !== sc && a.isOpen), 1600)); }) && text.length > 20, `${w}×${h}: после прокрутки окно снова обновляется`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(300);
      // Карточка предмета отвечает на касание сразу: вопрос о продаже, «Вернуть» и сам возврат не ждут, пока браузер снимет нажатие с кнопки (на сенсорном экране это до 0,7 с).
      const [need, plain] = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet.coins = 0; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; }); g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.4"], diff: "easy", coins: 7, xp: 3, stars: 1 }];
        const free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0); ["tools.4", "sea.5"].forEach((id, k) => { g.s.board[free[k]].p = { uid: ++g.s.uidSeq, id }; }); a.board.select(-1); a.refresh(); return free; });
      const SELL = ".card .mini:not(.roomy):not(.undo)", finger = async (q, hold = 80) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [q] }); await p.waitForTimeout(hold); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }, mid = async (sel) => { const b = await rect(p, sel); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      /** Касание кнопки: через сколько миллисекунд после отпускания пальца карточка показала want. */
      const answer = async (sel, want) => { await S(p, (want) => { window.__ans = new Promise((res) => { let up = 0; const c = document.querySelector(".card"), o = new MutationObserver(() => { if (up && c.querySelector(want)) { o.disconnect(); res(Math.round(performance.now() - up)); } }); addEventListener("pointerup", () => { up = performance.now(); }, { capture: true, once: true }); o.observe(c, { childList: true, subtree: true }); setTimeout(() => res(9999), 3000); }); }, want); await finger(await mid(sel)); return S(p, () => window.__ans); };
      await finger(await pos(p, need)); await p.waitForTimeout(900); const t1 = await answer(SELL, ".mini.sure"); await p.waitForTimeout(800); const t2 = await answer(".card .mini.sure", ".mini.undo"), sold = !(await state(p)).board[need].p; await p.waitForTimeout(620); await finger(await mid(".card .mini.undo")); await p.waitForTimeout(150);
      console.log(`  ${w}×${h}: карточка отвечает на касание через ${t1} и ${t2} мс`); ok(Math.max(t1, t2) <= 100 * K, `${w}×${h}: карточка отвечает на касание через ${t1} и ${t2} мс, нужно до 100`); ok(sold && (await state(p)).board[need].p?.id === "tools.4", `${w}×${h}: «Вернуть» через 0,6 с после продажи возвращает предмет`);
      // Двойное касание «Продать»: предмет продан один раз, второе касание не попадает в «Вернуть», вставшее рядом.
      await p.waitForTimeout(800); await finger(await pos(p, plain)); await p.waitForTimeout(900); const q = await mid(SELL), send = (type) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [q] }), sent = []; for (const [type, ms] of [["touchStart", 50], ["touchEnd", 110], ["touchStart", 50], ["touchEnd", 0]]) { sent.push(send(type)); await p.waitForTimeout(ms); } await Promise.all(sent); await p.waitForTimeout(250); const s2 = await state(p); ok(!s2.board[plain].p && s2.wallet.coins === 8, `${w}×${h}: двойное касание «Продать» продаёт один раз и не возвращает: монет ${s2.wallet.coins}`);
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  /** Подсказка обучения в каждом окне: текст целиком, «?» не выезжает за карточку. */
  async coach() {
    const sizes = [[360, 640], [375, 667], [390, 844], [640, 360], [667, 375], [740, 360], [844, 390], [560, 560], [600, 580], [704, 600], [700, 560], [720, 780], [760, 560], [760, 700], [768, 1024], [800, 600], [820, 640], [820, 1180], [900, 700], [960, 720], [1000, 768], [1000, 1000], [1024, 600], [1024, 768], [1024, 800], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
    for (const lang of ["ru", "en", "pt"]) {
      const p = await open({ lang }), bad = [], texts = Object.entries(JSON.parse(readFileSync(new URL(`../../src/i18n/ui.${lang}.json`, import.meta.url), "utf8"))).filter(([k]) => k.startsWith("coach.") && k !== "coach.porch").map(([, v]) => v); ok(texts.length >= 8, `${lang}: тексты обучения на месте, ${texts.length}`);
      for (const [w, h] of sizes) { await p.setViewportSize({ width: w, height: h }); await frames2(p); await p.waitForTimeout(60 * K);
        bad.push(...await S(p, ([texts, at]) => { const n = document.querySelector(".coach p"), b = document.querySelector(".coach .ask"), was = n.textContent, out = [];
          for (const text of texts) { n.textContent = text; n.className = text.length > 60 ? "long" : ""; const c = document.querySelector(".card").getBoundingClientRect(), m = document.querySelector(".n-manor").getBoundingClientRect(), r = n.getBoundingClientRect(), a = b.getBoundingClientRect(); if (c.right > m.left + 1 && c.left < m.right - 1 && c.bottom > m.top + 1) out.push(`${at}: карточка наехала на «Усадьбу»`); if (a.width < 43.5 || a.left < c.left - 1 || a.right > c.right + 1 || a.top < c.top - 1 || a.bottom > c.bottom + 1 || !b.contains(document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2))) out.push(`${at}: «?» не помещается рядом с «${text}»`); if (r.top < c.top - 1 || r.bottom > c.bottom + 1 || r.left < c.left - 1 || r.right > c.right + 1 || (r.right > a.left + 1 && r.bottom > a.top + 1) || n.scrollWidth > n.clientWidth + 1) out.push(`${at}: не влезает «${text}»`); }
          n.textContent = was; n.className = was.length > 60 ? "long" : ""; return out; }, [texts, `${w}×${h} ${lang}`])); }
      ok(!bad.length, `подсказка обучения: ${bad.length} из ${sizes.length * texts.length}: ${bad.slice(0, 6).join(" | ")}`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async greedy() {
    // Игрок жмёт всё, что светится, а не идёт по порядку: подсказка не просит невозможного и обучение доходит до конца.
    await Promise.all([[360, 640], [640, 360]].map(async ([w, h]) => {
      const p = await open({ w, h }); let acts = 0, done = false;
      for (const end = Date.now() + 60_000 * K; acts < 90 && !done && Date.now() < end; ) {
        const s = await S(p, () => { const a = window.__game, g = a.g; return { tip: document.querySelector(".coach p")?.textContent ?? "", playing: a.manor.playing, win: a.win.isOpen, talk: a.inDialog, screen: a.screen, can: g.canRepair(), ready: !!a.orders.ready, pair: g.hint(), done: g.s.ftue.done }; });
        if (s.done) { done = true; break; }
        if (s.talk) { await endTalk(p); continue; }
        if (s.playing) { await p.waitForTimeout(400); continue; }
        if (s.win) { await p.keyboard.press("Escape"); await p.waitForTimeout(250); continue; }
        if (s.screen === "manor") { if (s.can) await p.locator(".repair").click(); else await p.locator(".mhead .round").click(); await p.waitForTimeout(600); continue; }
        acts++;
        if (/пар|такой же/.test(s.tip) && !s.pair) ok(false, `${w}×${h}: подсказка «${s.tip}», а пары на поле нет`);
        if (s.ready) { await p.locator(".order.ready").first().click(); await p.waitForTimeout(900); continue; }
        if (s.can) { if ((await visit(p)) === false) ok(false, `${w}×${h}: «Усадьба» нажата, а усадьба не открылась`); continue; }
        if (s.pair) { await drag(p, ...s.pair); await p.waitForTimeout(200); continue; }
        ok(/ящик/.test(s.tip), `${w}×${h}: пар нет, подсказка ведёт к ящику: «${s.tip}»`);
        await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 4000 * K }).catch(() => {}); await p.waitForTimeout(200);
        ok(await S(p, () => { const a = window.__game, h = a.board.hand, q = a.board.global(a.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); return h.visible && Math.hypot(h.x - q.x, h.y - q.y) < 14; }), `${w}×${h}: рука тоже на ящике`);
        await tap(p, await gen(p)); await p.waitForTimeout(250);
      }
      ok(done, `${w}×${h}: обучение пройдено за ${acts} действий`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }));
  },
  async pace() {
    // Первые минуты нового игрока, который жмёт то, что светится, на телефоне стоя и на боку. Сроки из требований: первый ремонт к 90-й секунде, письмо под дверью к 4-й минуте.
    // Время считаем по действиям, а не по часам: ACT секунд на каждое действие игрока, LINE на реплику, ремонт идёт столько, сколько идёт на экране.
    const ACT = 3, LINE = 4;
    await Promise.all([[375, 667, "ru", 1], [360, 640, "ru", 2], [640, 360, "en", 3]].map(async ([w, h, lang, seed]) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: lang === "ru" ? "ru-RU" : "en-US" });
      // Одинаковое начало при каждом прогоне: случайность страницы идёт от номера, а не от часов.
      await ctx.addInitScript((n) => { let x = n; Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647; }, seed * 7919);
      const p = await open({ ctx, lang }), at = `${w}×${h} №${seed}`, most = [0, 0, 0];
      let sec = 0, acts = 0, t1 = 0, a1 = 0, t2 = 0, least = 9, tip = "", tipGo = false, chest = false, door = null, stars = null;
      let coach = null;
      for (let i = 0; i < 200 && !t2; i++) {
        const s = await S(p, () => { const a = window.__game, g = a.g; return { done: g.s.manor.done.length, seen: g.s.story.seen.includes("porch.door"), playing: a.manor.playing, win: a.win.isOpen, talk: a.inDialog, screen: a.screen, can: g.canRepair(), ready: !!a.orders.ready, pair: g.hint(), chest: [...g.s.board.map((c) => c.p), ...g.s.pending].some((x) => x?.id.startsWith("chest:")), stars: g.s.orders.some((o) => o.stars > 0), cards: [...document.querySelectorAll(".orders > .order:not(.tip)")].filter((n) => !n.inert).length, tip: document.querySelector(".order.tip")?.textContent ?? "" }; });
        chest ||= s.chest;
        if (s.seen) { t2 = sec; break; }
        if (s.playing) { await p.waitForTimeout(300); sec += 0.3; continue; }
        if (s.done === 1 && !t1) { t1 = sec; a1 = acts; }
        if (s.talk) { await p.locator(".dialog button").first().click({ force: true }).catch(() => {}); await p.waitForTimeout(150); sec += LINE; continue; }
        acts++; sec += ACT;
        if (s.win) { await p.keyboard.press("Escape"); await p.waitForTimeout(250); continue; }
        if (s.screen === "manor") {
          // После первого ремонта и диалога следующая задача видна целиком и показывает цену в звёздах.
          if (s.done === 1 && !door) { await p.waitForTimeout(350); door = await taskCard(p); for (let k = 0; K > 1 && k < 30 && !door.shown; k++) { await p.waitForTimeout(200); door = await taskCard(p); } if (seed === 1) await shot(p, "pace-door"); }
          if (s.can) await p.locator(".repair").click(); else await p.locator(".mhead .round").click(); await p.waitForTimeout(600); continue;
        }
        const k = Math.min(s.done, 2); most[k] = Math.max(most[k], s.cards); least = Math.min(least, s.cards + (s.tip ? 1 : 0));
        if (s.done === 1) stars ??= s.stars;
        if (s.tip && !tip) { tip = s.tip; await p.waitForTimeout(400); const bad = await audit(p, ".orders"); ok(!bad.length, `${at}: подсказка на панели заказов: ${bad.join(" | ")}`); await shot(p, `pace-tip-${w}`); }
        if (s.tip && coach === null) coach = await S(p, () => document.querySelector(".coach p")?.textContent ?? "");
        if (s.ready) { await p.locator(".order.ready").first().click(); await p.waitForTimeout(900); continue; }
        if (s.can && s.tip) { if (!(await p.locator(".order.tip").click({ timeout: 3000 * K }).then(() => true, () => false))) continue; tipGo = await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 5000 * K }).then(() => true, () => false); await p.waitForTimeout(400); continue; }
        if (s.can) { if ((await visit(p)) === false) ok(false, `${at}: «Усадьба» нажата, а усадьба не открылась`); continue; }
        if (s.pair) { await drag(p, ...s.pair); await p.waitForTimeout(200); continue; }
        await tap(p, await gen(p)); await p.waitForTimeout(250);
      }
      console.log(`  ${at}: до первого ремонта действий: ${a1}, около ${Math.round(t1)} с; до письма под дверью действий: ${acts}, около ${Math.round(t2)} с (${ACT} с на действие, ${LINE} с на реплику)`);
      ok(t1 > 0 && t1 <= 90, `${at}: первый ремонт к 90-й секунде: ${Math.round(t1)} с`); ok(t2 > 0 && t2 <= 240, `${at}: письмо под дверью к 4-й минуте: ${Math.round(t2)} с`);
      ok(tip === (lang === "ru" ? "Почините крыльцо" : "Repair the porch"), `${at}: после обучающего заказа на панели подсказка: «${tip}»`); ok(tipGo, `${at}: подсказка ведёт в усадьбу`);
      ok((lang === "ru" ? /Усадьба/ : /Manor/).test(coach ?? ""), `${at}: пока на панели «${tip}», подсказка внизу зовёт туда же: «${coach}»`);
      ok(door?.title === (lang === "ru" ? "Починить дверь" : "Repair the door") && door.shown && door.inside && door.clear, `${at}: после первого ремонта и диалога следующая задача видна целиком: ${JSON.stringify(door)}`); ok(!!door?.star && /^\d+\/1$/.test(door.price), `${at}: задача показывает цену в звёздах: «${door?.price}»`);
      await endTalk(p); await p.waitForTimeout(300); await S(p, () => window.__game.goBoard()); await p.waitForTimeout(600); most[2] = await S(p, () => [...document.querySelectorAll(".orders > .order:not(.tip)")].filter((n) => !n.inert).length);
      ok(stars === true, `${at}: после первого ремонта на панели есть заказ со звёздами`);
      ok(least >= 1, `${at}: панель заказов не пустеет: меньше всего карточек ${least}`); ok(most[0] === 1 && most[1] === 2 && most[2] === 3, `${at}: заказ сразу один (Марк; заказ Веры ждёт урока про ящик), после первого ремонта 2, после второго 3: ${most.join(" / ")}`);
      ok(!chest, `${at}: сундук в первые минуты не появляется`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
    }));
    // Первый сундук приходит с подсказкой, как его открыть. Подсказка не врёт: двойное нажатие открывает. После этого она больше не нужна.
    const p = await open({ w: 360, h: 640 }); await grow(p, 6); const hint = p.locator(".toast", { hasText: "Нажмите на него дважды" });
    const bring = () => S(p, () => { const a = window.__game, g = a.g; g.s.pending.push({ uid: ++g.s.uidSeq, id: "chest:wood" }); g.placePending(); return g.s.board.findIndex((c) => c.p?.id === "chest:wood"); });
    const at = await bring(); await hint.waitFor({ timeout: 5000 * K }).then(() => ok(true), () => ok(false, "с первым сундуком нет подсказки, как его открыть")); await shot(p, "chest-hint"); const bad = await audit(p, ".toasts"); ok(!bad.length, "подсказка про сундук: " + bad.join(" | "));
    const q = await pos(p, at); await p.mouse.dblclick(q.x, q.y); await p.waitForTimeout(500); let st = await state(p); ok(!st.board.some((c) => c.p?.id === "chest:wood") && st.stats.chests === 1, "двойное нажатие открывает сундук");
    await p.waitForFunction(() => !document.querySelector(".toast"), null, { timeout: 8000 * K }).catch(() => {}); await bring(); await p.waitForTimeout(1500); ok(!(await hint.count()), "после первого открытого сундука подсказка не повторяется"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  /** Пока идёт обучение, края поля тише центра; потом контраст возвращается; первое открытие края подчёркнуто один раз. */
  async edges() {
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }), at = `${w}×${h}`; await hush(p); await p.waitForTimeout(250);
      const closed = (await state(p)).board.filter((c) => c.s !== 0).length; ok(closed <= 53, `${at}: закрытых клеток на старте ${closed} из 63, стало не больше прежних 53`);
      const v0 = await S(p, () => { const b = window.__game.board; return { a: b.veil.alpha, on: b.veil.visible, locks: b.locks.children.length, dim: Math.min(...b.locks.children.map((l) => l.alpha)) }; });
      ok(v0.on && v0.a >= 0.15 && v0.a <= 0.25, `${at}: в обучении закрытое приглушено на 15–25 %: ${JSON.stringify(v0)}`); ok(v0.locks > 0 && v0.dim >= 0.9, `${at}: замки зон на месте и сами не бледнеют: ${JSON.stringify(v0)}`);
      await shot(p, `start-${w}x${h}`); const dim = await contrast(p);
      // Обучение кончилось: контраст возвращается плавно, за 300–400 мс. Часы анимаций двигаем сами, по 10 мс, чтобы не зависеть от скорости машины.
      const fade = await S(p, async () => { const a = window.__game, v = a.board.veil, top = v.alpha; Object.assign(a.g.s.ftue, { step: 7, done: true }); a.refresh(); await new Promise((r) => setTimeout(r, 0)); let ms = 0, wait = 0, smooth = true, last = v.alpha;
        for (let i = 0; i < 300 && v.visible; i++) { window.__tween.advance(10); if (v.alpha > last + 1e-9 || last - v.alpha > top * 0.12) smooth = false; last = v.alpha; if (v.alpha < top - 1e-9) ms += 10; else wait += 10; } return { ms, wait, smooth, on: v.visible, end: v.alpha }; });
      ok(!fade.on && fade.end === 0 && fade.smooth && fade.ms >= 300 && fade.ms <= 400, `${at}: после обучения контраст возвращается плавно за 300–400 мс: ${JSON.stringify(fade)}`);
      await hush(p); await p.waitForTimeout(200); const full = await contrast(p), ratio = dim.edge / full.edge; await shot(p, `start-open-${w}x${h}`);
      ok(ratio >= 0.75 && ratio <= 0.85, `${at}: по снимку контраст краёв в обучении — ${(ratio * 100).toFixed(1)} % обычного (ждали 75–85 %)`);
      ok(Math.abs(dim.center / full.center - 1) < 0.02, `${at}: центр поля не приглушён: ${(dim.center / full.center).toFixed(3)}`);
      ok(dim.locks.length > 0 && dim.locks.every((x, i) => x / full.locks[i] > 0.7), `${at}: замки в обучении читаются: ${dim.locks.map((x, i) => (x / full.locks[i]).toFixed(2)).join(" ")}`);
      console.log(`  ${at}: контраст краёв в обучении ${dim.edge.toFixed(1)}, после ${full.edge.toFixed(1)} — ${(ratio * 100).toFixed(1)} %; закрытых клеток ${closed} из 63`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    // Первое открытие края: паутина и ящик рядом за одно слияние дают один свет на клетке, а не два; дальше — без него.
    for (const calm of [false, true]) {
      const p = await open(), at = calm ? "меньше движения" : "обычный режим"; await hush(p); await grabber(p);
      if (calm) await S(p, () => { const a = window.__game; a.g.s.settings.reducedMotion = true; a.applySettings(); });
      const pair = () => S(p, () => { const a = window.__game, g = a.g, b = g.s.board, near = (i) => [i % 7 ? i - 1 : -1, i % 7 < 6 ? i + 1 : -1, i - 7, i + 7].some((n) => b[n]?.s === 2);
        const webs = [...b.keys()].filter((i) => b[i].s === 1 && b[i].p), i = webs.find(near) ?? webs[0], free = b.findIndex((c) => c.s === 0 && !c.p); b[free].p = { uid: ++g.s.uidSeq, id: b[i].p.id }; a.refresh(); return [free, i, near(i)]; });
      const [from, to, crate] = await pair(); await p.waitForTimeout(120);
      // Слияние и свет считаем по шагам: 450 мс, не шире двух с половиной клеток, без роста при «меньше движения».
      const lit = await S(p, async ([from, to]) => { const a = window.__game, cell = a.L.board.cell; a.g.drop(from, to); const s = a.board.light; if (!s.visible) return null; let ms = 0, top = 0, wide = 0, grow = 0, w0 = 0, pic = "";
        for (let i = 1; i <= 100; i++) { window.__tween.advance(10); if (i === 9) pic = window.__grab(); if (s.alpha > 1e-3) ms = i * 10; top = Math.max(top, s.alpha); wide = Math.max(wide, s.width / cell); w0 ||= s.width; grow = Math.max(grow, s.width / w0); } return { ms, top, wide, grow, n: a.board.reveals, open: a.g.s.board[to].s, hole: a.board.veilKey.split(":")[1][to], veil: a.board.veil.visible, pic }; }, [from, to]);
      save(`edge-light${calm ? "-calm" : ""}`, lit?.pic); if (lit) delete lit.pic;
      ok(lit && lit.n === 1 && lit.ms >= 300 && lit.ms <= 500 && lit.top > 0.3 && lit.top <= 0.85 && lit.wide <= 2.5, `${at}: первое открытие края — один короткий свет на клетке${crate ? ", хотя открылись и паутина, и ящик" : ""}: ${JSON.stringify(lit)}`);
      ok(lit && (calm ? lit.grow < 1.001 : lit.grow > 1.15), `${at}: свет ${calm ? "не растёт" : "мягко расходится"}: ${lit?.grow.toFixed(2)}`);
      ok(lit && lit.open === 0 && lit.hole === "-" && lit.veil, `${at}: открытая клетка сразу выходит из-под вуали, остальной край остаётся приглушённым: ${JSON.stringify(lit)}`);
      // Настоящим перетаскиванием: вторая паутина открывается уже без света.
      const [f2, t2] = await pair(); await p.waitForTimeout(120); await drag(p, f2, t2); await shot(p, `edge-open${calm ? "-calm" : ""}`); await p.waitForTimeout(300);
      const after = await S(p, () => ({ n: window.__game.board.reveals, s: window.__game.g.s.stats })); ok(after.s.webs === 2 && after.n === 1, `${at}: следующая паутина открывается без света: снято ${after.s.webs}, света ${after.n}`);
      if (!calm) {
        // Обучение закончилось на экране усадьбы: вуаль ждёт, пока поле не вернётся на экран.
        await S(p, () => window.__game.goManor()); await p.waitForFunction(() => window.__game.screen === "manor", null, { timeout: 6000 * K }); await p.waitForTimeout(450);
        const kept = await S(p, async () => { const a = window.__game; Object.assign(a.g.s.ftue, { step: 7, done: true }); a.refresh(); await new Promise((r) => setTimeout(r, 0)); for (let i = 0; i < 120; i++) window.__tween.advance(10); return a.board.veil.alpha; });
        ok(kept >= 0.15, `пока открыта усадьба, вуаль не уходит: ${kept}`); await S(p, () => window.__game.goBoard());
        await p.waitForFunction(() => !window.__game.board.veil.visible, null, { timeout: 5000 * K }).then(() => ok(true), () => ok(false, "после возврата на поле вуаль не ушла"));
      }
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
  },
  /** Отклик счётчика на прилёт, кнопки «Усадьба» на звезду, готовый заказ, нажатие, возврат, отказ, подсказка пары. Ввод ничем не занят. */
  async feel() {
    // Телефон в обоих режимах движения, затем самый узкий телефон, телефон на боку и компьютер: отклик не зависит от раскладки.
    for (const [calm, w, h] of [[false, 375, 667], [true, 375, 667], [false, 360, 640], [false, 740, 360], [false, 1440, 900]]) {
      const p = await open({ w, h }), at = `${w}×${h}${calm ? ", меньше движения" : ""}`, tag = (calm ? "-calm" : "") + (w === 375 ? "" : `-${w}x${h}`); await grow(p, 6); await grabber(p); await probes(p);
      if (calm) await S(p, () => { const a = window.__game; a.g.s.settings.reducedMotion = true; a.applySettings(); });
      // Тишина перед замером: ни руки, ни подсказки, ни окна уровня из очереди.
      const quiet = async () => { await hush(p); await S(p, () => { const a = window.__game; a.queue.length = 0; if (a.win.isOpen) a.win.close(); }); };
      const c = await S(p, () => { const a = window.__game, g = a.g, b = g.s.board, t = g.nextTask(), give = Math.min(2, t.stars);
        // Паутину и ящики убираем, закрытые зоны остаются: нужно место для предметов и клетка, куда нельзя.
        b.forEach((x) => { if (x.s === 1 || x.s === 2) x.s = 0; if (x.s === 0 && !x.p?.id.startsWith("gen")) x.p = null; });
        const free = [...b.keys()].filter((i) => b[i].s === 0 && !b[i].p), put = (id) => { const i = free.shift(); b[i].p = { uid: ++g.s.uidSeq, id }; return i; };
        const r = { a: put("tools.2"), b: put("tools.2"), c: put("sea.1"), d: put("sea.1"), e: put("garden.2"), f: put("kitchen.1"), g: put("kitchen.1"), h1: put("textile.1"), h2: put("textile.1"), sell: put("tools.6"), lock: b.findLastIndex((x) => x.s === 3), cell: a.L.board.cell };
        g.s.wallet.stars = t.stars - give; g.s.wallet.coins = Math.max(g.s.wallet.coins, t.coins); g.s.player.xp = 0; // три очка опыта за заказ уровень не поднимут: окно уровня замеру не мешает
        // Все места заказов заняты, иначе игра добавит свой заказ.
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k ? "light.6" : "tools.3"], diff: "easy", coins: 10, xp: 3, stars: k ? 0 : give }));
        a.g.on((e) => { if (e.t === "merge") window.__merge = { flights: a.flights, n: g.s.stats.merges }; });
        a.board.select(-1); a.refresh(); return r; });
      await quiet(); await p.waitForTimeout(900);

      // 1. Заказ на глазах становится выполнимым: свечение по контуру 500–700 мс, один пульс «Доставить» до 1,06, галочка на предмете.
      const was = await S(p, () => { const a = window.__game; return { ready: a.orders.card(901).classList.contains("ready"), manor: a.manorBtn.classList.contains("ready"), lits: a.orders.lits }; });
      ok(!was.ready && !was.manor, `${at}: до слияния заказ не готов и кнопка «Усадьба» спокойна: ${JSON.stringify(was)}`);
      // Соединяем прямо в странице и читаем в том же кадре, где карточка засветилась: под медленной отрисовкой свечение иначе успевает погаснуть до замера.
      const lit = await S(p, async ({ i, j }) => { window.__touch.drag(j, i); const a = window.__game, card = a.orders.card(901); let frames = 0;
        while (!card.classList.contains("lit") && frames < 30) { frames++; await new Promise((r) => requestAnimationFrame(r)); }
        const go = card.querySelector(".go"), glow = card.getAnimations().find((x) => x.animationName === "lit"), beat = go?.getAnimations().find((x) => !x.animationName);
        const r = { frames, cls: card.classList.contains("lit"), ready: card.classList.contains("ready"), glow: glow?.effect.getTiming().duration ?? 0, lits: a.orders.lits, go: window.__anim.filter((x) => x.el === go).map((x) => [x.peak, x.ms]), check: !!window.__touch.view(i)?.extra.getChildByLabel("check"), tick: !!card.querySelector(".want.have .tick") };
        if (glow) { glow.pause(); glow.currentTime = 210; } if (beat) { beat.pause(); beat.currentTime = 104; }
        r.shadow = getComputedStyle(card).boxShadow;
        // Свечению нужно место: ни один контейнер с обрезкой не подходит к карточке ближе 3 px. Свечение на паузе, поэтому замер повторяем, если раскладка в этот кадр ещё не устоялась.
        const clipped = () => { for (let q = card.getBoundingClientRect(), n = card.parentElement; n; n = n.parentElement) { const b = n.getBoundingClientRect(); if (getComputedStyle(n).overflow !== "visible" && (q.left - 3 < b.left || q.top - 3 < b.top || q.right + 3 > b.right || q.bottom + 3 > b.bottom)) return `${n.className || n.tagName}: карточка ${[q.left, q.top, q.right, q.bottom].map(Math.round)}, контейнер ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`; if (n.classList.contains("frame")) break; } return ""; };
        r.clip = clipped(); for (let k = 0; r.clip && k < 20; k++) { await new Promise((f) => requestAnimationFrame(f)); r.clip = clipped(); }
        document.querySelector(".toasts").style.display = "none"; return r; }, { i: c.b, j: c.a });
      await shot(p, `feel-order-ready${tag}`); await S(p, () => { for (const x of document.getAnimations()) if (x.playState === "paused") x.play(); document.querySelector(".toasts").style.display = ""; });
      ok(lit.ready && lit.cls && lit.lits === was.lits + 1 && lit.glow >= 500 && lit.glow <= 700 && /14px 4px/.test(lit.shadow) && !lit.clip, `${at}: готовый заказ светится по контуру 500–700 мс, свечение не обрезано: ${JSON.stringify(lit)}`);
      ok(calm ? lit.go.length === 0 : lit.go.length === 1 && Math.abs(lit.go[0][0] - 1.06) < 1e-3 && lit.go[0][1] <= 300, `${at}: «Доставить» ${calm ? "не двигается" : "пульсирует один раз до 1,06"}: ${JSON.stringify(lit.go)}`);
      ok(lit.check && lit.tick, `${at}: предмет заказа отмечен галочкой на поле и в карточке`);
      await quiet(); await p.waitForFunction(() => !window.__game.orders.card(901).classList.contains("lit"), null, { timeout: 6000 * K }); await p.waitForTimeout(700);
      const rest = await S(p, () => { const a = window.__game, card = a.orders.card(901), go = card.querySelector(".go"); return { cls: card.classList.contains("lit"), go: window.__anim.filter((x) => x.el === go).length, nudge: a.orders.root.classList.contains("nudge"), lits: a.orders.lits }; });
      ok(!rest.cls && rest.go === (calm ? 0 : 1) && !rest.nudge && rest.lits === lit.lits, `${at}: дальше карточка спокойна до подсказки бездействия: ${JSON.stringify(rest)}`);

      // 2. Звезда летит к кнопке «Усадьба»: «готово» кнопка показывает, когда звезда долетела; каждая звезда — отклик 1 → 1,12 → 1.
      await S(p, () => { window.__anim.length = 0; window.__dings.length = 0; window.__merge = null; window.__hits = window.__game.hud.counters.coins.hits; });
      // Заказ сдаём и следующую пару соединяем в одном такте страницы: ввод не занят, пока награды летят.
      // Перед замером пропускаем отложенную перерисовку шапки: звёзды уже в кошельке, но ещё в полёте.
      const fly = await S(p, async ({ i, j }) => { const a = window.__game; document.querySelector(".order.ready").click(); await null; await null; const r = { flights: a.flights, manor: a.manorBtn.classList.contains("ready"), can: a.g.canRepair() }; window.__touch.drag(i, j); return { ...r, merge: window.__merge }; }, { i: c.c, j: c.d });
      ok(fly.can && fly.flights > 0 && !fly.manor, `${at}: пока звезда летит, кнопка «Усадьба» ещё не «готово»: ${JSON.stringify(fly)}`);
      ok(fly.merge?.flights > 0, `${at}: слияние принято, пока награды ещё летят: ${JSON.stringify(fly.merge)}`);
      await quiet(); await p.waitForFunction(() => { const a = window.__game; return a.flights === 0 && a.hud.counters.coins.hold === 0; }, null, { timeout: 6000 * K }); await p.waitForTimeout(120);
      const star = await S(p, () => { const a = window.__game, of = (n) => window.__anim.filter((x) => x.el === n), m = of(a.manorBtn), k = of(a.hud.counters.coins.root), gaps = (l) => l.slice(1).map((x, i) => Math.round(x.t - l[i].t));
        return { ready: a.manorBtn.classList.contains("ready"), text: a.manorBtn.querySelector(".stars span").textContent, stars: a.g.s.wallet.stars, manor: m.map((x) => [x.peak, x.ms]), mg: gaps(m), coins: k.map((x) => [x.peak, x.ms]), cg: gaps(k), hits: a.hud.counters.coins.hits - window.__hits }; });
      await shot(p, `feel-manor-ready${tag}`);
      ok(star.ready && star.text.startsWith(String(star.stars)), `${at}: звезда долетела — кнопка «Усадьба» готова и показывает ${star.text}`);
      const spring = (l) => l.length > 0 && l.every(([peak, ms]) => Math.abs(peak - 1.12) < 1e-3 && ms >= 140 && ms <= 180);
      ok(calm ? !star.manor.length && !star.coins.length : spring(star.manor) && spring(star.coins) && star.hits === star.coins.length, `${at}: ${calm ? "без отскоков" : "кнопка и счётчик отпружинили 1 → 1,12 → 1 за 140–180 мс"}: ${JSON.stringify(star)}`);
      ok([...star.mg, ...star.cg].every((x) => x >= 80), `${at}: отклики не чаще раза в 80 мс: ${[...star.mg, ...star.cg]}`);

      // 3. Один поток монет: отклик счётчика совпадает со звоном, число растёт после прилёта.
      const settled = () => p.waitForFunction(() => { const a = window.__game, k = a.hud.counters.coins; return k.hold === 0 && k.shown === a.g.s.wallet.coins; }, null, { timeout: 6000 * K });
      await settled(); await p.waitForTimeout(300); await S(p, (i) => { const a = window.__game; window.__anim.length = 0; window.__dings.length = 0; window.__dingCalls.length = 0; window.__shown = a.hud.counters.coins.shown; a.g.sell(i); }, c.sell);
      const mid = await S(p, () => { const k = window.__game.hud.counters.coins; return k.hold > 0 && k.shown === window.__shown; }); await p.waitForTimeout(calm ? 120 : 380); await shot(p, `feel-coins${tag}`);
      await settled(); await p.waitForTimeout(200);
      const coin = await S(p, () => { const a = window.__game, k = window.__anim.filter((x) => x.el === a.hud.counters.coins.root), d = window.__dingCalls;
        return { n: k.length, dings: window.__dings.length, off: k.map((x) => Math.round(Math.min(...d.map((t) => Math.abs(t - x.t))) * 10) / 10), gaps: k.slice(1).map((x, i) => Math.round(x.t - k[i].t)), grew: Math.round(a.hud.counters.coins.shown - window.__shown) }; });
      ok(mid && coin.grew === 11, `${at}: число ждёт прилёта и потом вырастает на 11: ${JSON.stringify(coin)}`);
      ok(calm ? coin.n === 0 && coin.dings === 1 : coin.n >= 1 && Math.abs(coin.n - coin.dings) <= 1 && coin.off.every((x) => x < 5) && coin.gaps.every((x) => x >= 80), `${at}: ${calm ? "монета проявилась у счётчика, отскока нет" : "отклик счётчика приходит вместе со звоном прилёта, не чаще раза в 80 мс"}: ${JSON.stringify(coin)}`);

      // 4. Нажатие: сжатие и возврат за 80–100 мс; доигрывает, даже если палец убрали сразу. Часы анимаций двигаем сами, по 10 мс.
      await quiet(); await p.waitForTimeout(450);
      const press = await S(p, (i) => { const a = window.__game, T = window.__touch, v = T.view(i), seq = []; let pic = ""; T.ev("pointerdown", T.at(i));
        for (let k = 1; k <= 14; k++) { window.__tween.advance(10); seq.push(v.body.scale.x); if (k === 4) pic = window.__grab(); } T.ev("pointerup", T.at(i));
        return { min: Math.min(...seq), ms: (seq.findIndex((x, k) => k > 1 && Math.abs(x - 1) < 1e-9) + 1) * 10, sel: a.board.selected === i, pic }; }, c.e);
      save(`feel-press${tag}`, press.pic); delete press.pic;
      ok(press.sel && (calm ? press.min === 1 : press.min >= 0.93 && press.min <= 0.95 && press.ms >= 80 && press.ms <= 100), `${at}: нажатие — ${calm ? "выделение без сжатия" : "сжатие и возврат за 80–100 мс"}: ${JSON.stringify(press)}`);
      await p.waitForTimeout(450);
      const quick = await S(p, (i) => { const T = window.__touch, v = T.view(i), seq = []; T.ev("pointerdown", T.at(i)); window.__tween.advance(20); T.ev("pointerup", T.at(i)); for (let k = 1; k <= 10; k++) { window.__tween.advance(10); seq.push(v.body.scale.x); } return { min: Math.min(...seq), end: seq.at(-1) }; }, c.e);
      ok(calm ? quick.min === 1 : quick.min < 0.96 && Math.abs(quick.end - 1) < 1e-9, `${at}: палец убрали через 20 мс — сжатие доиграло: ${JSON.stringify(quick)}`);

      // 5. Отпустили мимо поля: предмет возвращается с мягким отскоком за 150–200 мс, размер опускается плавно, клетки не отмечаются.
      await p.waitForTimeout(450);
      const back = await S(p, (i) => { const a = window.__game, T = window.__touch, v = T.view(i), o = { x: v.x, y: v.y }, from = T.at(i), out = { x: from.x, y: document.querySelector(".hit").getBoundingClientRect().top - 30 }, seq = []; let pic = "";
        T.ev("pointerdown", from); T.ev("pointermove", { x: from.x, y: (from.y + out.y) / 2 }); T.ev("pointermove", out); for (let k = 0; k < 10; k++) window.__tween.advance(10);
        const lifted = v.body.scale.x, hand = v.parent === a.board.held, far = { x: v.x, y: v.y }; T.ev("pointerup", out);
        for (let k = 1; k <= 26; k++) { window.__tween.advance(10); seq.push({ d: Math.hypot(v.x - o.x, v.y - o.y), past: ((v.x - o.x) * (o.x - far.x) + (v.y - o.y) * (o.y - far.y)) / Math.hypot(o.x - far.x, o.y - far.y), s: v.body.scale.x }); if (k === 12) pic = window.__grab(); }
        return { lifted, hand, first: seq[0].s, smooth: seq.every((x, k) => !k || x.s <= seq[k - 1].s + 1e-9), over: Math.max(...seq.map((x) => x.past)), ms: (seq.findLastIndex((x) => x.d > 0.01) + 2) * 10, end: seq.at(-1).s, deny: a.board.deny.visible, id: a.g.s.board[i].p?.id, pic }; }, c.e);
      save(`feel-back${tag}`, back.pic); delete back.pic; await p.waitForTimeout(60);
      ok(back.id === "garden.2" && back.hand && back.ms >= 150 && back.ms <= 200 && !back.deny && back.end === 1, `${at}: предмет вернулся на место за 150–200 мс, клетки не отмечены: ${JSON.stringify(back)}`);
      ok(calm ? back.over < 0.01 : back.over > 0.5 && back.over <= c.cell * 0.22 + 0.1 && back.lifted > 1.1 && back.first > 1.05 && back.smooth, `${at}: ${calm ? "без отскока" : "мягкий отскок, размер опускается плавно"}: ${JSON.stringify(back)}`);
      ok(await S(p, (i) => { const a = window.__game; return window.__touch.view(i).parent === a.board.pieces; }, c.e), `${at}: после возврата предмет снова в общем слое`);

      // 6. Недопустимая клетка: короткая отметка на ней, поле и соседи не двигаются, а игрок через 20 мс уже соединяет другую пару.
      const no = await S(p, ({ i, lock, f, g }) => { const a = window.__game, T = window.__touch, b = a.board, v = T.view(i), root = b.root, st = a.st.board, pose = () => [root.x, root.y, root.rotation, root.scale.x, st.x, st.y, st.rotation, st.scale.x].join();
        const base = pose(), others = [...b.views.values()].filter((x) => ![i, f, g].includes(x.index)).map((x) => [x, x.x, x.y]), seq = [], o = { x: v.x, y: v.y }; let still = true, merged = 0, pic = "", over = 0;
        T.drag(i, lock); const far = { x: v.x, y: v.y }, dist = Math.hypot(o.x - far.x, o.y - far.y); const box = b.deny.getLocalBounds(), want = b.at(lock), miss = Math.hypot(box.x + box.width / 2 - want.x, box.y + box.height / 2 - want.y);
        for (let k = 1; k <= 32; k++) { window.__tween.advance(10); seq.push(b.deny.visible ? b.deny.alpha : 0); over = Math.max(over, ((v.x - o.x) * (o.x - far.x) + (v.y - o.y) * (o.y - far.y)) / dist); if (pose() !== base || others.some(([x, px, py]) => x.x !== px || x.y !== py)) still = false; if (k === 5) pic = window.__grab();
          if (k === 2) { const m = a.g.s.stats.merges; T.drag(f, g); merged = a.g.s.stats.merges - m; } }
        return { first: seq[0], ms: (seq.findLastIndex((x) => x > 0) + 2) * 10, still, merged, miss, over, dist, home: Math.hypot(v.x - o.x, v.y - o.y), id: a.g.s.board[i].p?.id, cell: a.g.s.board[lock].s, pic }; }, { i: c.e, lock: c.lock, f: c.f, g: c.g });
      save(`feel-deny${tag}`, no.pic); delete no.pic;
      ok(no.id === "garden.2" && no.cell !== 0 && no.first > 0.9 && no.miss < 2 && no.ms >= 150 && no.ms <= 300, `${at}: отказ — отметка на клетке гаснет за 150–300 мс, предмет на месте: ${JSON.stringify(no)}`);
      ok(no.still, `${at}: поле и соседние предметы при отказе не двигаются`);
      // Издалека предмет возвращается с тем же небольшим отскоком: не дальше пятой части клетки, хотя путь в несколько клеток.
      ok(no.dist > c.cell * 3 && no.home < 0.01 && (calm ? no.over < 0.01 : no.over > c.cell * 0.12 && no.over <= c.cell * 0.22 + 0.1), `${at}: возврат через ${(no.dist / c.cell).toFixed(1)} клетки — отскок ${no.over.toFixed(1)} px при клетке ${c.cell.toFixed(0)} px`); ok(no.merged === 1, `${at}: через 20 мс после отказа следующее слияние принято (ввод не занят): ${no.merged}`);
      // То же настоящей мышью: отказ и сразу слияние.
      const m0 = (await state(p)).stats.merges; await drag(p, c.e, c.lock); await drag(p, c.h1, c.h2); ok((await state(p)).stats.merges === m0 + 1 && (await state(p)).board[c.e].p?.id === "garden.2", `${at}: мышью — отказ, предмет на месте, следующее слияние сразу`);

      // 7. Подсказка: пара качается в такт и тянется друг к другу на 3–5 px; при «меньше движения» — только прозрачность.
      await quiet(); await p.waitForTimeout(500);
      const hint = await S(p, () => { const a = window.__game, b = a.board, g = a.g, free = [...g.s.board.keys()].filter((i) => g.s.board[i].s === 0 && !g.s.board[i].p); for (const i of [free[0], free.at(-1)]) g.s.board[i].p = { uid: ++g.s.uidSeq, id: "light.1" }; b.sync();
        b.stopHint(); b.showHint([free[0], free.at(-1)]); const [u, v] = b.hintPair, dx = v.x - u.x, dy = v.y - u.y, l = Math.hypot(dx, dy), seq = []; let pic = "";
        for (let k = 1; k <= 90; k++) { window.__tween.advance(10); seq.push({ u: Math.hypot(u.body.x, u.body.y), v: Math.hypot(v.body.x, v.body.y), to: (u.body.x * dx + u.body.y * dy) / l, back: -(v.body.x * dx + v.body.y * dy) / l, ru: u.body.rotation, rv: v.body.rotation, s: u.body.scale.x, al: u.body.alpha, al2: v.body.alpha }); if (k === 45) pic = window.__grab(); }
        b.stopHint(); const max = (f) => Math.max(...seq.map(f)), min = (f) => Math.min(...seq.map(f));
        return { pull: [max((x) => x.u), max((x) => x.v)], toward: min((x) => Math.min(x.to, x.back)) > -1e-9 && max((x) => x.to) > 3 && max((x) => x.back) > 3, sync: seq.every((x) => Math.abs(x.u - x.v) < 1e-9 && x.ru === x.rv && x.al === x.al2), sway: max((x) => Math.abs(x.ru)), scale: max((x) => x.s), dim: min((x) => x.al), end: seq.at(-1).u, rest: [u.body.x, u.body.y, u.body.alpha, u.body.scale.x, u.body.rotation].join(), pic }; });
      save(`feel-hint${tag}`, hint.pic); delete hint.pic;
      ok(hint.sync && hint.end < 1e-6 && hint.rest === "0,0,1,1,0", `${at}: пара в подсказке движется в такт и возвращается на место: ${JSON.stringify(hint)}`);
      ok(calm ? hint.pull.every((x) => x === 0) && hint.sway === 0 && hint.scale === 1 && hint.dim >= 0.5 && hint.dim <= 0.7 : hint.toward && hint.pull.every((x) => x > 2.999 && x < 5.001) && hint.sway > 0.02 && hint.dim === 1, `${at}: ${calm ? "только мягкая прозрачность" : "пара тянется друг к другу на 3–5 px"}: ${JSON.stringify(hint)}`);
      console.log(`  ${at}: ${calm ? "нажатие без сжатия" : `нажатие до ${press.min.toFixed(2)} за ${press.ms} мс`}; возврат ${back.ms} мс, отскок ${back.over.toFixed(1)} px, издалека ${no.over.toFixed(1)} px (клетка ${c.cell.toFixed(0)} px); отказ ${no.ms} мс; подсказка ${hint.pull[0].toFixed(1)} px; свечение ${lit.glow} мс; откликов счётчика на 11 монет — ${coin.n}`);
      // Сдан заказ: карточка тает там, где стояла, новая встаёт на её место, а соседние всё это время не сжимаются и не сдвигаются.
      const swap = await S(p, async () => { const a = window.__game, g = a.g; g.s.orders = [["vera", ["tools.2"]], ["mark", ["garden.2", "tools.4"]], ["vera", ["sea.2"]]].map(([who, items], k) => ({ id: 971 + k, slot: k, who, items, diff: "easy", coins: 7, xp: 0, stars: 1 })); g.s.board.find((x) => x.s === 0 && !x.p).p = { uid: ++g.s.uidSeq, id: "tools.2" }; a.refresh(); await new Promise((f) => setTimeout(f, 700));
        const cards = () => [...document.querySelectorAll(".order")], box = (n) => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight].join(), old = cards(), near = () => old.slice(1).map(box).join(" "), was = near(), slot = box(old[0]), t0 = performance.now(); let off = "", most = 0, left = ""; old[0].click();
        while (performance.now() - t0 < 900) { await new Promise(requestAnimationFrame); most = Math.max(most, cards().length); if (old[0].isConnected && box(old[0]) !== slot) left = box(old[0]); if (near() !== was) off ||= `${was} → ${near()}`; } return { off, left, most, now: cards().map(box).join(" ") === [slot, was].join(" ") }; });
      ok(!swap.off && !swap.left && swap.now && (calm || swap.most === 4), `${at}: сдача заказа не двигает соседние карточки: ${JSON.stringify(swap)}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
  },
  /** Верх цепочек светится, галочка на нём читается; подсветка под курсором не мешает тащить; звезда летит в счётчик. */
  async board() {
    const { chains } = JSON.parse(readFileSync(new URL("../../src/config/balance.json", import.meta.url), "utf8")), all = Object.entries(chains).flatMap(([id, c]) => Array.from({ length: c.levels }, (_, i) => [`${id}.${i + 1}`, i + 2 >= c.levels]));
    for (const [w, h] of [[375, 667], [360, 640], [1440, 900]]) {
      const p = await open({ w, h }), at = `${w}×${h}`; await hush(p);
      const cells = await S(p, (ids) => { const a = window.__game, g = a.g; g.s.ftue.done = true; g.s.board.forEach((c) => { c.s = 0; c.p = null; }); ids.forEach((id, i) => { g.s.board[i].p = { uid: ++g.s.uidSeq, id }; });
        g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.8", "sea.8"], diff: "hard", coins: 9, xp: 9, stars: 2 }, { id: 902, slot: 1, who: "vera", items: ["garden.8", "coins.5"], diff: "hard", coins: 9, xp: 9, stars: 2 }, { id: 903, slot: 2, who: "alice", items: ["kitchen.7", "gems.4", "light.6"], diff: "hard", coins: 9, xp: 9, stars: 2 }];
        a.refresh(); a.board.select(-1); a.board.stopHint?.(); return ids.length; }, all.map(([id]) => id));
      await p.waitForTimeout(500); await S(p, () => { const b = window.__game.board; b.stopHand(); b.stopHint(); });
      const glow = await S(p, () => [...window.__game.board.views.values()].map((v) => [v.piece.id, !!v.glow?.visible, v.glow ? v.glow.width / v.icon.width : 0, v.glow?.alpha ?? 0]));
      const wrong = all.filter(([id, top]) => glow.find(([g]) => g === id)?.[1] !== top).map(([id]) => id); ok(cells === 53 && !wrong.length, `${at}: светятся два верхних уровня каждой цепочки и только они, не так: ${wrong.join(" ")}`);
      ok(glow.every(([, on, size, a]) => !on || (size <= 1.401 && a <= 0.401)), `${at}: свет не шире пятой части клетки и не ярче 40 %`);
      // Один и тот же кадр со светом и без него: свет виден у края предмета, гаснет в пределах пятой части клетки, галочку и сам предмет не трогает.
      const shotOf = async (on) => { await S(p, (on) => { const a = window.__game; for (const v of a.board.views.values()) if (v.glow) v.glow.visible = on; a.st.touch(); }, on); await frames2(p); await p.waitForTimeout(60); return (await p.screenshot({ type: "png" })).toString("base64"); };
      const A = await shotOf(true), B = await shotOf(false); await shotOf(true); await shot(p, `board-tops-${at}`);
      const d = await S(p, async ([A, B, vw]) => { const px = async (b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), im = await createImageBitmap(new Blob([u], { type: "image/png" })), c = new OffscreenCanvas(im.width, im.height), x = c.getContext("2d"); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); };
        const a = await px(A), b = await px(B), g = window.__game, f = document.querySelector(".frame").getBoundingClientRect(), z = g.L.scale, k = a.width / vw, cell = g.L.board.cell * z * k, out = [];
        const diff = (x, y) => { const i = (Math.round(y) * a.width + Math.round(x)) * 4; return Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]); };
        for (const v of g.board.views.values()) { if (!v.glow) continue; const q = g.board.global(v.index), cx = (f.left + q.x * z) * k, cy = (f.top + q.y * z) * k; let near = 0, check = 0; const has = !!v.extra.getChildByLabel("check");
          for (let y = -cell * 0.5; y <= cell * 0.5; y += 1.5) for (let x = -cell * 0.5; x <= cell * 0.5; x += 1.5) near = Math.max(near, diff(cx + x, cy + y));
          for (let y = -0.14; y <= 0.14; y += 0.02) for (let x = -0.14; x <= 0.14; x += 0.02) if (Math.hypot(x, y) <= 0.14) check = Math.max(check, diff(cx + (0.31 + x) * cell, cy + (0.31 + y) * cell)); // галочка — круг радиусом 0,15 клетки
          out.push({ id: v.piece.id, near, check: has ? check : -1 }); }
        return out; }, [A, B, w]);
      ok(d.length === 16 && d.every((x) => x.near >= 24), `${at}: свет виден у каждого верхнего уровня: ${d.filter((x) => x.near < 24).map((x) => x.id + " " + x.near).join(", ")}`);
      const marks = d.filter((x) => x.check >= 0); ok(marks.length === 7 && marks.every((x) => x.check <= 3), `${at}: галочка на светящихся предметах та же, что без света: ${marks.map((x) => x.id + " " + x.check).join(", ")}`);
      if (w === 1440) {
        // Подсветка клетки под курсором: есть при наведении, нет в руке, после броска — на новом месте; закрытые клетки не светятся.
        const lit = () => S(p, () => { const b = window.__game.board; return { hover: b.hover, drag: b.dragging }; }), P = (i) => pos(p, i);
        const free = await S(p, () => window.__game.g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0)), from = 8, to = free.at(-1), a = await P(from), b = await P(to);
        const spot = async (i) => { const q = await P(i), c = 6; return lum(p, { x: q.x - 22, y: q.y - 34, width: c, height: c }); };
        await p.mouse.move(5, 5); await p.waitForTimeout(80); const dark = await spot(to); await p.mouse.move(b.x, b.y); await p.waitForTimeout(80); const light = await spot(to); ok((await lit()).hover === to && light > dark + 0.01, `${at}: клетка под курсором светлее: ${dark.toFixed(3)} → ${light.toFixed(3)}`);
        const id = await S(p, (i) => window.__game.g.s.board[i].p.id, from); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 }); await p.mouse.move(b.x, b.y + 6, { steps: 5 }); const held = await lit(); await p.mouse.up(); await p.waitForTimeout(350);
        const got = await S(p, (i) => window.__game.g.s.board[i].p?.id, to), after = await lit(); ok(held.drag && got === id && after.hover === to, `${at}: предмет с подсветкой под курсором перетащен: ${id} → ${got}, подсветка на клетке ${after.hover}, ждали ${to}`);
        await S(p, () => { const a = window.__game; a.g.s.board[62].s = 3; a.refresh(); }); await p.mouse.move(5, 5); const l0 = await spot(62), c = await P(62); await p.mouse.move(c.x, c.y); await p.waitForTimeout(80); ok(Math.abs((await spot(62)) - l0) < 0.005, `${at}: закрытая клетка под курсором не светится`);
      }
      // Звезда за заказ летит в счётчик звёзд на кнопке «Усадьба», а не в середину кнопки.
      await S(p, () => { const a = window.__game, fly = a.fx.fly.bind(a.fx); a.fx.fly = (tex, from, to, ...rest) => { if (rest[0] && a.g.s.wallet) (window.__to ??= []).push(to); return fly(tex, from, to, ...rest); }; window.__to = []; a.g.earn("stars", 1, "test"); });
      const miss = await S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), r = document.querySelector(".n-manor .stars").getBoundingClientRect(), z = window.__game.L.scale, to = window.__to[0]; return to ? Math.hypot(to.x * z + f.left - r.x - r.width / 2, to.y * z + f.top - r.y - r.height / 2) : 999; });
      ok(miss < 4, `${at}: звезда летит в счётчик, промах ${miss.toFixed(1)} px`);
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
  },
  async tabs() {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } }), a = await open({ ctx }); await grow(a, 3); const b = await open({ ctx });
    await a.waitForSelector(".asleep", { timeout: 4000 * K }).then(() => ok(true), () => ok(false, "старая вкладка не уснула"));
    await grow(b, 20); await S(b, () => window.__game.g.applyPurchase({ productId: "gems5", token: "t-1" })); const want = (await state(b)).wallet.gems; await b.close();
    await S(a, () => { window.__game.g.s.wallet.coins++; window.__game.persist(true); }); await a.evaluate(() => dispatchEvent(new Event("pagehide")));
    const saved = await S(a, () => JSON.parse(localStorage.getItem("lighthouse-manor.save"))); ok(saved.manor.done.length === 20 && saved.wallet.gems === want, `старая вкладка не затёрла новую: ${saved.manor.done.length} ремонтов, ${saved.wallet.gems} кристаллов`);
    await shot(a, "asleep"); await a.locator(".asleep button").click(); await a.waitForFunction(() => window.__game?.hud); ok((await state(a)).manor.done.length === 20, "«Играть здесь» продолжает с последнего места"); ok(a.errors.length === 0, "ошибки: " + a.errors.join("; ")); await ctx.close();
  },
  /** Деньги и два устройства с одной игрой — на том же подставном SDK: отдельно, чтобы идти параллельно с облаком. */
  money: () => tests.cloud("money"),
  devices: () => tests.cloud("devices"),
  leave: () => tests.cloud("leave"),
  /** Копии одной игры на двух устройствах разошлись: какая остаётся. */
  copies: () => tests.cloud("copies"),
  async cloud(what = "cloud") {
    // Сборка под Яндекс с подставным SDK: облако живёт в самом тесте, как на сервере площадки.
    const ya = await createServer({ mode: "yandex", cacheDir: `node_modules/.vite-e2e-ya-${process.pid}`, server: { port: 5600 + Math.floor(Math.random() * 300), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" }); await ya.listen();
    const url = ya.resolvedUrls.local[0]; let cloud = {}, failReads = 0, blankReads = 0, reads = 0, shown = 0, onRead = null, bought = [], consumed = [], catalog = [{ id: "gems1", price: "99 YAN", priceValue: "99", priceCurrencyCode: "YAN" }];
    let seq = 0, lag = [], failWrites = false, slow = {}, buys = []; const start = async (ctx, opt = {}) => {
      ctx ??= await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" });
      const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e))); if (opt.noLocal) await p.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("закрыто"); }; });
      if (opt.local) await p.addInitScript((s) => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; localStorage.setItem("lighthouse-manor.save", s); } }, JSON.stringify(opt.local));
      if (what === "leave") await p.exposeFunction("srvAd", () => { shown++; }); await p.exposeFunction("srvGet", () => { reads++; if (failReads > 0) { failReads--; return "fail"; } if (blankReads > 0) { blankReads--; return "{}"; } const got = JSON.stringify(cloud); onRead?.(); return got; }); await p.exposeFunction("srvSet", (d) => { if (failWrites) return "fail"; const ms = lag.shift(); if (ms) return new Promise((r) => setTimeout(() => { cloud = JSON.parse(d); r(); }, ms)); cloud = JSON.parse(d); }); await p.exposeFunction("srvBuy", (id) => new Promise((r) => buys.push((lost) => { const x = { productID: id, purchaseToken: "b" + ++seq }; bought.push(x); r(lost ? "fail" : x); }))); await p.exposeFunction("srvSlow", () => slow);
      await p.exposeFunction("srvPurchases", () => bought); await p.exposeFunction("srvConsume", (t) => { consumed.push(t); bought = bought.filter((x) => x.purchaseToken !== t); }); await p.exposeFunction("srvCatalog", () => catalog);
      await p.route("**/sdk.js", (r) => r.fulfill({ contentType: "text/javascript", body: `const zz=(ms)=>new Promise(r=>setTimeout(r,ms||0));window.YaGames={init:async()=>(await zz((await srvSlow()).init),{features:{},environment:{i18n:{lang:"ru"}},adv:${what === "leave" ? "{showRewardedVideo:({callbacks:c})=>{srvAd();c.onOpen&&c.onOpen();setTimeout(()=>{c.onRewarded&&c.onRewarded();c.onClose&&c.onClose()},200)}}" : "{}"},serverTime:()=>Date.now(),getPlayer:async()=>({getData:async()=>{await zz((await srvSlow()).data);const r=await srvGet();if(r==="fail")throw new Error("сеть");return JSON.parse(r)},setData:async(d)=>{if(await srvSet(JSON.stringify(d))==="fail")throw new Error("сеть")}}),getPayments:async()=>(await zz((await srvSlow()).pay),{getCatalog:()=>srvCatalog(),getPurchases:()=>srvPurchases(),consumePurchase:(t)=>srvConsume(t),purchase:async(o)=>{const x=await srvBuy(o.id);if(x==="fail")throw new Error("сеть");return x}})})}` }));
      await p.goto(url + "?debug=1&lang=ru"); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await skipIntro(p); return p;
    };
    let p = await start(); await grow(p, 20); await S(p, () => { window.__game.g.s.wallet.gems = 1500; window.__game.persist(true); }); await until(() => cloud.save?.manor.done.length === 20 && cloud.save.wallet.gems === 1500, 8000); ok(cloud.save?.manor.done.length === 20, "прогресс дошёл до облака"); const good = structuredClone(cloud); await p.context().close();
    // Та же игра на другом устройстве: столько-то нажатий сделано после good, последнее — через after мс от этой минуты.
    const played = (taps, after = 1000) => { const c = structuredClone(good); c.save.turns += taps + (taps >> 1); c.save.stats.taps += taps; c.save.stats.merges += taps >> 1; c.save.wallet.coins += taps * 3; c.save.savedAt = Date.now() + after; return c; };
    const kept = (other) => cloud.save.stats.taps === other.save.stats.taps && cloud.save.wallet.coins === other.save.wallet.coins, idle = (p) => until(async () => !(await S(p, () => window.__game.pf.writing || window.__game.pf.saveTimer)), 9000);
    // Опоздавшее облако: 5 с до сверки, 4,2 с ответа, перезагрузка и ещё 3,5 с ожидания облака. Замерено 13,3–14,4 с, поэтому предел с запасом.
    const joined = async (p, other, what) => { await p.waitForFunction((n) => window.__game?.hud && window.__game.g.s.stats.taps === n, other.save.stats.taps, { timeout: 30000 * K }).then(() => ok(true), () => ok(false, `${what}: игра не продолжилась с хода на другом устройстве`)); ok(kept(other), `${what}: ход с другого устройства в облаке цел`); };
    /** Прошло sec секунд без касаний, игрок нажал на ящик, а через after мс свернул (hide) или закрыл (close) игру. asking — облако в этот миг ещё не ответило. */
    const act = (p, { sec = 0, after = 0, out = "" } = {}) => S(p, async ([ms, after, out]) => {
      const a = window.__game, g = a.g; if (ms) { a.lastInput -= ms; a.readAt -= ms; a.cloudAt -= ms; } dispatchEvent(new PointerEvent("pointerdown"));
      g.s.wallet.energy = 50; for (const c of g.s.board) if (c.s === 0 && c.p && !c.p.id.startsWith("gen")) c.p = null; if (!g.tapGenerator(g.s.board.findIndex((c) => c.s === 0 && c.p?.id.startsWith("gen:") && !c.p.readyAt))) throw new Error("ящик не сработал");
      await new Promise((r) => setTimeout(r, after)); const now = { taps: g.s.stats.taps, asking: a.syncing || a.retry > 0, moving: a.moving };
      if (out) { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); if (out === "close") dispatchEvent(new Event("pagehide")); } return now;
    }, [sec * 1000, after, out]);
    const back = (p) => S(p, () => { Object.defineProperty(document, "hidden", { value: false, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }), sent = async (v, what, ms = 4000) => { await until(() => cloud.save.stats.taps === v.taps, ms); ok(cloud.save.stats.taps === v.taps, `${what}: в облаке ${cloud.save.stats.taps} нажатий, в игре ${v.taps}`); }, room = () => browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" });
    let phone, v; const over = async (p) => { ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close(); slow = {}; failReads = blankReads = 0; failWrites = false; };
    // Игрок заработал звёзды, но место ещё не починил. На телефоне с этой минуты играли весь вечер.
    const rich = structuredClone(good); Object.assign(rich.save.wallet, { stars: 9, coins: 9000 }); const evening = () => { const c = played(120); Object.assign(c.save.wallet, { stars: 9, coins: 9360 }); return c; };
    if (what === "devices") {
    const repairFirst = async (nap) => {
      cloud = structuredClone(rich); p = await start(); await idle(p); await p.locator(".n-manor").click(); await p.waitForSelector(".repair:visible"); await p.waitForTimeout(500); await idle(p); phone = evening(); cloud = structuredClone(phone); slow = { data: 700 };
      const done = await S(p, (nap) => { const a = window.__game, b = document.querySelector(".repair"); if (nap) a.beat -= 864e5; else { a.lastInput -= 60000; a.readAt -= 60000; } b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); b.click(); return a.g.s.manor.done.length; }, nap); ok(done === 21, "первое касание сделало ремонт");
      await joined(p, phone, nap ? "ремонт сразу после сна" : "ремонт первым касанием"); ok(await p.locator(".toasts", { hasText: "с последнего сохранения" }).waitFor({ timeout: 6000 * K }).then(() => true, () => false), "игра объяснила, почему открылась заново");
    };
    const cases = {
      // Игра открыта, но её никто не трогает: срочный заказ приходит сам, в облако он не идёт. Закрыли, ничего не сделав, — тоже.
      untouched: async () => {
        p = await start(); await idle(p); phone = played(30); cloud = structuredClone(phone);
        await S(p, () => { const a = window.__game, s = a.g.s; a.cloudAt = 0; s.orders = s.orders.filter((o) => o.slot < 3); s.daily.bonusOrders = 0; s.daily.nextBonusAt = 0; a.g.tick(); }); ok(await S(p, () => window.__game.g.s.orders.some((o) => o.slot === 3) && JSON.parse(localStorage.getItem("lighthouse-manor.save")).orders.some((o) => o.slot === 3)), "срочный заказ пришёл сам и записан на этом устройстве");
        await p.waitForTimeout(4200); ok(kept(phone), "игру никто не трогал: срочный заказ не стёр ход с другого устройства"); await S(p, () => dispatchEvent(new Event("pagehide"))); await p.waitForTimeout(600); ok(kept(phone), "закрыли, ничего не сделав: облако не тронуто");
        // Вернулись к ней через минуту и нажали: облако сначала перечитано.
        await S(p, () => { const a = window.__game; a.lastInput -= 60000; a.readAt -= 60000; }); await p.mouse.click(4, 4); await joined(p, phone, "вернулись через минуту");
      },
      // Компьютер проспал сутки: наступил новый день, гонка и заказы сменились сами.
      slept: async () => {
        cloud = structuredClone(good); p = await start(); await idle(p); phone = played(50, 82800e3); cloud = structuredClone(phone); await S(p, () => { const a = window.__game; a.offset += 864e5; a.beat -= 864e5; }); await joined(p, phone, "компьютер проснулся через сутки");
      },
      // Первое же касание после паузы — ремонт. Прогресса здесь стало больше, но на телефоне играли весь вечер. То же, когда компьютер спал: нажали раньше, чем сработал таймер.
      first: () => repairFirst(false),
      woken: () => repairFirst(true),
      // Облако ответило поздно, а игрок в старой копии уже сделал ремонт.
      lateRepair: async () => {
        phone = evening(); cloud = structuredClone(phone); slow = { data: 4200 }; p = await start(undefined, { local: rich.save }); await S(p, () => { const g = window.__game.g; g.repair(g.nextTask().id); }); ok((await state(p)).manor.done.length === 21, "облако опоздало: игрок успел сделать ремонт"); await joined(p, phone, "облако опоздало, а ремонт сделан");
      },
      // Облако ответило поздно, а игрок уже сделал ход в старой копии: сыгранное на другом устройстве дороже одного нажатия.
      lateTap: async () => {
        phone = played(40, -60000); cloud = structuredClone(phone); slow = { data: 4200 }; p = await start(undefined, { local: good.save }); ok((await state(p)).stats.taps === good.save.stats.taps, "облако опоздало: игра открылась со старой копией"); await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 50; g.tapGenerator(g.s.board.findIndex((c) => c.s === 0 && c.p?.id.startsWith("gen:") && !c.p.readyAt)); }); await joined(p, phone, "облако опоздало");
      },
      // Запись не удалась (площадка сама пробует дважды), а игрок больше ничего не делает: через десять секунд игра пишет снова.
      offline: async () => {
        const earn = (p, n, now = true) => S(p, ([n, now]) => { const a = window.__game; if (now) a.cloudAt = 0; a.g.earn("coins", n, "test"); a.g.commit(); }, [n, now]), coins = () => cloud.save.wallet.coins - good.save.wallet.coins, unsent = async (n, what) => { await p.waitForTimeout(300); await idle(p); ok(coins() === n, what); };
        cloud = structuredClone(good); p = await start(); await idle(p); failWrites = true; await earn(p, 77); await unsent(0, "сеть пропала: запись не дошла"); failWrites = false; await until(() => coins() === 77, 14000); ok(coins() === 77, "сеть вернулась: ход дошёл до облака сам");
        // Запись при уходе не дошла, игрок вернулся через пару секунд: она уходит, не дожидаясь следующего хода.
        const hidden = (v) => S(p, (v) => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
        await earn(p, 5, false); failWrites = true; await hidden(true); await unsent(77, "ушли без сети: запись не дошла"); failWrites = false; await S(p, () => { window.__game.cloudAt = 0; }); await hidden(false); await until(() => coins() === 82, 4000); ok(coins() === 82, "вернулись: запись дошла сама");
        // Язык и настройки — тоже ход игрока.
        await idle(p); await S(p, () => { window.__game.cloudAt = 0; }); await p.locator(".hud .round").click(); await p.waitForTimeout(700); await p.locator(".lang", { hasText: "English" }).click(); await until(() => cloud.save.settings.lang === "en", 4000); ok(cloud.save.settings.lang === "en", "выбранный язык дошёл до облака"); await p.keyboard.press("Escape");
        await idle(p); await S(p, () => { const a = window.__game; a.cloudAt = 0; a.g.s.settings.sfx = false; a.applySettings(); }); await until(() => cloud.save.settings.sfx === false, 4000); ok(cloud.save.settings.sfx === false, "настройка дошла до облака");
        // Сеть пропала надолго, а на телефоне за это время сыграли: перед повтором облако перечитано.
        await idle(p); failWrites = true; await earn(p, 9); await unsent(82, "сеть снова пропала: запись не дошла"); phone = played(90); cloud = structuredClone(phone); await S(p, () => { const a = window.__game; a.lastInput -= 60000; a.readAt -= 60000; }); failWrites = false; await joined(p, phone, "сеть вернулась через минуту");
      },
    };
    for (const [, run] of part("devices", Object.entries(cases))) { await run(); await over(p); }
    } else if (what === "leave") {
    // Ушли и вернулись. Ход, сделанный сразу после паузы, до облака доходит, а вечер на телефоне при этом цел.
    // Обычная игра: второй ход подряд ждёт своей очереди и уходит сам. Свернули — уходит сразу.
    p = await start(); await act(p); await idle(p); await S(p, () => { window.__game.cloudAt = Date.now() - 8500; }); v = await act(p); ok(cloud.save.stats.taps < v.taps, "второй ход подряд ждёт очереди"); await sent(v, "ход дождался очереди и ушёл сам"); await idle(p); v = await act(p, { out: "hide" }); await sent(v, "свернули сразу после хода", 1500);
    await back(p); await idle(p);
    // После паузы облако перечитывают. Свернули раньше, чем оно ответило: ход записан, как только ответ пришёл, и дальше скрытая игра молчит.
    slow = { data: 1200 }; v = await act(p, { sec: 60, after: 100, out: "hide" }); ok(v.asking, "облако ещё отвечает"); await sent(v, "свернули, пока облако отвечало"); await idle(p); phone = played(70); cloud = structuredClone(phone); await S(p, () => window.__game.persist(true)); await p.waitForTimeout(400); ok(kept(phone), "свёрнутая игра больше не пишет"); await over(p);
    // То же, но закрыли совсем, а хранилище браузера закрыто: кроме облака, ходу остаться негде.
    cloud = structuredClone(good); let ctx = await room(); p = await start(ctx, { noLocal: true }); await idle(p); slow = { data: 1500 }; v = await act(p, { sec: 60, after: 100, out: "close" }); ok(v.asking, "облако ещё отвечает"); await p.close(); await sent(v, "закрыли, пока облако отвечало"); slow = {}; p = await start(ctx, { noLocal: true }); ok((await state(p)).stats.taps === v.taps, "открыли снова: ход на месте"); await over(p);
    // Чтение после паузы сорвалось. Игра повторяет его через секунду, а не через десять; закрыли раньше — ход уходит при закрытии.
    cloud = structuredClone(good); p = await start(); await idle(p); failReads = 1; await act(p, { sec: 60, after: 200 }); await act(p); v = await act(p); await sent(v, "сеть моргнула на чтении", 3500); await idle(p); failReads = 1; v = await act(p, { sec: 60, after: 200, out: "close" }); await p.close(); await sent(v, "сеть моргнула, и игру закрыли"); await p.context().close(); failReads = 0;
    // Не трогали пять минут: на телефоне могли сыграть много. Не глядя не пишем, ход остаётся на этом устройстве.
    cloud = structuredClone(good); ctx = await room(); p = await start(ctx); await idle(p); phone = played(60); cloud = structuredClone(phone); slow = { data: 1500 }; v = await act(p, { sec: 300, after: 100, out: "close" }); ok(v.asking, "облако ещё отвечает"); await p.close(); await new Promise((r) => setTimeout(r, 700)); ok(kept(phone), "закрыли после долгой паузы: ход с телефона цел"); await ctx.close(); slow = {};
    // Уже известно, что на телефоне ушли дальше: игра ждёт, пока закроют лавку. Закрыли всю страницу — телефон цел.
    cloud = structuredClone(good); p = await start(); await idle(p); await S(p, () => window.__game.open("shop")); phone = played(80); cloud = structuredClone(phone); await act(p, { sec: 60 }); await p.waitForFunction(() => window.__game.moving, null, { timeout: 8000 * K }); v = await act(p, { out: "close" }); await p.waitForTimeout(400); ok(v.moving && kept(phone), "в облаке ушли дальше, страницу закрыли: ход с телефона цел"); await over(p);
    // То же узнали, когда игра была свёрнута. Вернулись и закрыли, не дождавшись второго ответа.
    cloud = structuredClone(good); p = await start(); await idle(p); phone = played(80); cloud = structuredClone(phone); slow = { data: 500 }; v = await act(p, { sec: 60, after: 50, out: "hide" }); await until(async () => !(await S(p, () => window.__game.syncing))); slow = { data: 1500 }; await back(p); v = await act(p, { after: 50, out: "close" }); await p.waitForTimeout(300); ok(v.asking && kept(phone), "вернулись и закрыли: ход с телефона цел"); await over(p);
    // Картинки грузятся долго, а на телефоне в это время доигрывают: открывшаяся игра без хода в облако не пишет.
    cloud = structuredClone(good); phone = played(25); ctx = await room(); await ctx.route("**/assets/**", async (r) => { await new Promise((s) => setTimeout(s, 900)); await r.continue().catch(() => {}); }); let at = 0; onRead = () => { onRead = null; setTimeout(() => { cloud = structuredClone(phone); at = Date.now(); }, 200); }; p = await start(ctx); ok(at > 0, "на телефоне доиграли, пока грузились картинки"); await p.waitForTimeout(500); await idle(p); ok(kept(phone), "игра только открылась: ход с телефона цел"); await over(p);
    // Лавка открыта, облако перечитывают: наборы за деньги стоят на месте, а оплаченное в эту секунду выдано один раз.
    cloud = structuredClone(good); bought = []; consumed = []; buys = []; p = await start(); await idle(p); await until(() => S(p, () => window.__game.catalog.length > 0)); await S(p, () => window.__game.open("shop")); await p.waitForTimeout(300); slow = { data: 1500 }; await act(p, { sec: 60 }); const shop = await S(p, () => { const a = window.__game; a.win.render(); return { asking: a.syncing, text: document.querySelector(".w-shop").innerText }; }); ok(shop.asking && /YAN/.test(shop.text), "облако перечитывают: наборы за деньги на месте");
    const gems = (await state(p)).wallet.gems; await S(p, () => { void window.__game.buy("gems1"); }); await until(() => buys.length); buys[0](); await until(() => consumed.length, 6000); await p.waitForTimeout(300); ok(consumed.length === 1 && cloud.save.wallet.gems === gems + 50 && (await state(p)).wallet.gems === gems + 50, `оплатили, пока облако отвечало: подтверждена ${consumed.length} раз, кристаллов ${gems} → ${cloud.save.wallet.gems}`); await over(p);
    // Первое касание после паузы — ролик. Играли здесь же — ролик идёт и награда выдана. Играли на телефоне — ролик не тратится, открывается та игра.
    for (const [other, ms] of [[false, 500], [true, 500], [true, 4000]]) {
      cloud = structuredClone(good); cloud.save.wallet.energy = 10; p = await start(); await idle(p); await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 10; a.open("energy"); }); await p.waitForTimeout(400); phone = played(50); if (other) cloud = structuredClone(phone); shown = 0; slow = { data: ms }; await S(p, () => { const a = window.__game; a.lastInput -= 6e4; a.readAt -= 6e4; }); await p.locator(".w-energy .ad").first().click();
      if (other) { await joined(p, phone, `ролик первым касанием, а играли на телефоне, облако отвечает ${ms} мс`); ok(shown === 0, `ролик не показан зря: ${shown}`); } else { await until(async () => (await state(p)).wallet.energy > 20); ok(shown === 1 && (await state(p)).wallet.energy > 20, `ролик первым касанием: показан ${shown} раз, энергии ${(await state(p)).wallet.energy}`); } await over(p);
    }
    // Облако недоступно, а игру сворачивают и открывают: повтор чтения один, а не по одному на каждое возвращение.
    cloud = structuredClone(good); p = await start(); await idle(p); failReads = 1e9; for (let i = 0; i < 6; i++) { await S(p, () => { window.__game.hiddenAt -= 6e4; }); await act(p, { out: "hide" }); await S(p, () => { window.__game.hiddenAt -= 6e4; }); await back(p); await p.waitForTimeout(60); } await p.waitForTimeout(200); reads = 0; await p.waitForTimeout(4000); ok(reads >= 1 && reads <= 4, `облако недоступно, игру шесть раз свернули: за 4 с чтений ${reads}`);
    // Свёрнутая игра недолго пробует дописать ход и перестаёт.
    await S(p, () => { window.__game.fails = 4; }); await act(p, { out: "hide" }); const calm = () => S(p, () => !window.__game.syncing && !window.__game.retry); await until(calm, 3000); ok(await calm(), "свёрнутая игра не спрашивает облако без конца"); await over(p);
    } else if (what === "copies") {
    // Копии одной игры разошлись: остаётся та, где сделано больше ходов, — сразу, после перезапуска и после сна.
    const fix = (p) => S(p, () => { const g = window.__game.g; dispatchEvent(new PointerEvent("pointerdown")); return g.repair(g.nextTask().id) && g.s.manor.done.length; }), nap = (p, hours) => S(p, (ms) => { const a = window.__game; for (const k of ["lastInput", "readAt", "cloudAt", "beat"]) a[k] -= ms; }, hours * 36e5);
    const skew = (p, ms) => S(p, (ms) => { const real = window.__real ??= Date.now.bind(Date); Date.now = () => real() + ms; }, ms), whole = (p, n) => p.waitForFunction((n) => window.__game?.hud && window.__game.g.s.manor.done.length === n, n, { timeout: 25000 * K }).then(() => true, () => false);
    const cases = {
      // После часа отдыха первым касанием — ремонт, и страницу сразу закрыли. Открыли снова: сверка идёт уже при запуске.
      reopened: async () => { cloud = structuredClone(rich); const ctx = await room(); p = await start(ctx); await idle(p); phone = evening(); cloud = structuredClone(phone); slow = { data: 1500 }; await S(p, () => { const a = window.__game; for (const k of ["lastInput", "readAt", "cloudAt"]) a[k] -= 36e5; }); ok(await fix(p) === 21, "первое касание сделало ремонт"); await S(p, () => dispatchEvent(new Event("pagehide"))); await p.close(); ok(kept(phone), "закрыли раньше ответа: вечер в облаке цел"); slow = {}; p = await start(ctx); await joined(p, phone, "закрыли с ремонтом и открыли снова"); },
      // Ремонт сделан, а до облака не дошёл: ноутбук закрыли через три секунды. Утром его никто не трогал.
      unsent: async () => { cloud = structuredClone(rich); p = await start(); await idle(p); await S(p, () => { window.__game.cloudAt = Date.now(); }); ok(await fix(p) === 21 && cloud.save.manor.done.length === 20, "ремонт сделан и в облако ещё не ушёл"); phone = evening(); cloud = structuredClone(phone); await nap(p, 8); await joined(p, phone, "ноутбук уснул с неотправленным ремонтом"); },
      // Наоборот: вечер без сети сыграли здесь, а на телефоне починили одно место.
      longer: async () => { cloud = structuredClone(rich); p = await start(); await idle(p); failWrites = true; await S(p, () => { const g = window.__game.g; for (let i = 0; i < 90; i++) { g.earn("coins", 1, "test"); g.commit(); } }); phone = structuredClone(rich); phone.save.turns++; phone.save.manor.done = await S(p, () => window.__game.g.s.manor.done.concat([window.__game.g.nextTask().id])); phone.save.savedAt = Date.now() + 9e6; cloud = phone; await p.waitForTimeout(300); await idle(p); failWrites = false; await nap(p, 8); await until(() => cloud.save.wallet.coins === 9090, 14000); const s = await state(p); ok(cloud.save.wallet.coins === 9090 && s.manor.done.length === 20 && s.wallet.stars === 9, `вечер без сети цел: в облаке ${cloud.save.wallet.coins} монет, починено ${s.manor.done.length}`); },
      // На телефоне взяли подарок, коробку и посмотрели ролик: ни слияний, ни нажатий на ящик. Здесь один раз нажали на ящик, и позже.
      gifts: async () => { cloud = structuredClone(good); p = await start(); await idle(p); phone = structuredClone(good); phone.save.turns += 3; phone.save.wallet.coins += 777; phone.save.savedAt = Date.now() - 5000; cloud = structuredClone(phone); slow = { data: 600 }; await act(p, { sec: 60 }); await joined(p, phone, "на телефоне взяли подарки"); },
      // Проснувшуюся игру никто не трогал. Пока ехал ответ облака, на телефоне сделали ход: писать поверх нечего.
      idle: async () => { cloud = structuredClone(good); p = await start(); await idle(p); phone = played(40); slow = { data: 600 }; let read = false; onRead = () => { onRead = null; read = true; cloud = structuredClone(phone); }; await S(p, () => { window.__game.offset += 864e5; }); await nap(p, 24); await until(() => read); await p.waitForTimeout(1500); await idle(p); ok(read && kept(phone), "проснулась и сама ничего не записала"); },
      // Часы перевели на час вперёд и вернули. Облако читается и пишется сразу, а не через час.
      clock: async () => {
        cloud = structuredClone(good); p = await start(); await idle(p); await skew(p, 36e5); v = await act(p); await sent(v, "часы ушли вперёд"); await idle(p); await skew(p, 0); await act(p); v = await act(p); await sent(v, "часы вернули назад: ход дошёл", 14000); await idle(p);
        // Вернули, пока никто не играл: сверка прошла, писать было нечего. Ход после неё тоже не ждёт, пока часы догонят.
        await skew(p, 36e5); v = await act(p); await sent(v, "часы опять вперёд", 14000); await idle(p); await skew(p, 0); await p.waitForTimeout(1600); await idle(p); await S(p, () => { window.__game.cloudAt = 0; }); v = await act(p); await sent(v, "часы вернули в тишине: ход дошёл", 6000); await idle(p);
        await skew(p, 36e5); v = await act(p); await sent(v, "часы снова вперёд", 14000); await idle(p); await skew(p, 0); phone = played(90); cloud = structuredClone(phone); await S(p, () => { window.__game.lastInput -= 6e4; }); await p.mouse.click(4, 4); await joined(p, phone, "часы вернули, а играли на телефоне");
      },
      // Облако ответило «пусто», хотя игра в нём есть. Новая игра поверх неё не ложится: ни сама, ни после первого хода.
      blank: async () => { for (const move of [false, true]) { cloud = structuredClone(good); blankReads = 1; p = await start(); ok((await state(p)).manor.done.length === 0, "облако пустое: игра началась заново"); if (move) await drag(p, ...(await S(p, () => window.__game.g.hint()))); const home = await whole(p, 20); ok(home && cloud.save.manor.done.length === 20, `${move ? "сделали ход" : "не трогали"}: прежняя игра вернулась ${home}, в облаке починено ${cloud.save.manor.done.length}`); if (!move) await over(p); } },
      // Новичок: облако было пустым, и первый ход туда записан. Вечером он играл на планшете, а облако здесь ответило «пусто» — один раз или три подряд. Вечер цел.
      evening: async () => { const was = cloud; for (const n of [1, 3]) { cloud = {}; p = await start(); await drag(p, ...(await S(p, () => window.__game.g.hint()))); await until(() => cloud.save, 14000); await idle(p); const tablet = structuredClone(cloud); tablet.save.turns += 300; tablet.save.stats.taps += 300; tablet.save.wallet.coins += 900; tablet.save.savedAt = Date.now() + 1000; cloud = structuredClone(tablet); blankReads = n;
        await nap(p, 1); await drag(p, ...(await S(p, () => window.__game.g.hint()))); await until(async () => (await state(p).catch(() => null))?.stats.taps >= 300, 20000); const taps = (await state(p)).stats.taps; ok(taps >= 300 && cloud.save.stats.taps >= 300 && !blankReads, `вечер на планшете, облако ответило «пусто» ${n} раз: нажатий здесь ${taps}, в облаке ${cloud.save.stats.taps}, ждали 300`); await over(p); } cloud = was; p = await start(); },
      // Новое устройство, облако отвечает четыре секунды: игрок успел выбрать английский и выключить музыку. Приходит его игра, а выбор остаётся.
      liked: async () => { cloud = structuredClone(good); slow = { data: 4000 }; p = await start(); await p.locator(".hud .round").click(); await p.waitForTimeout(700); await p.locator(".lang", { hasText: "English" }).click(); await p.locator(".w-menu .toggle[role=switch]").first().click(); await p.waitForTimeout(100); const mine = (await state(p)).settings; await p.keyboard.press("Escape"); const home = await whole(p, 20), s = (await state(p)).settings; ok(home && mine.lang === "en" && !mine.music && s.lang === "en" && !s.music && s.sfx, `выбрано до ответа облака: ${JSON.stringify(mine)}, в пришедшей игре ${JSON.stringify(s)}`); },
      // Облако и правда пустое: новичок. Пока он ничего не сделал, писать нечего; первый ход в облако доходит.
      fresh: async () => { const was = cloud; cloud = {}; p = await start(); await p.waitForTimeout(7000); ok(!cloud.save, "новая игра без единого хода в облако не ушла"); await drag(p, ...(await S(p, () => window.__game.g.hint()))); await until(() => cloud.save, 14000); ok(cloud.save?.turns === 1 && cloud.save.stats.merges === 1, `первый ход новичка дошёл до облака: ${JSON.stringify([cloud.save?.turns, cloud.save?.stats.merges])}`); await until(() => cloud.save); cloud.save ??= was.save; },
      // На этом устройстве лежит старая копия, на другом сделали ещё 300 ходов. При запуске облако дважды подряд отвечает «пусто»: старая копия поверх вечера не ложится.
      stale: async () => { const far = played(200); cloud = structuredClone(far); blankReads = 2; p = await start(null, { local: good.save }); await until(async () => (await state(p).catch(() => null))?.stats.taps === far.save.stats.taps, 20000); const taps = (await state(p)).stats.taps; ok(kept(far) && taps === far.save.stats.taps && !blankReads, `старая копия, при запуске облако дважды ответило «пусто»: нажатий здесь ${taps}, в облаке ${cloud.save.stats.taps}, ждали ${far.save.stats.taps}`); },
      // Система просит меньше движения, а игрок когда-то выбрал в игре обычное: опоздавшее облако возвращает его выбор. Музыку выключили здесь, а потом включили на планшете: остаётся поздний выбор.
      chosen: async () => { cloud = structuredClone(good); cloud.save.settings.reducedMotion = false; slow = { data: 4200 }; p = await start(await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU", reducedMotion: "reduce" })); const home = await whole(p, 20); slow = {}; const calm = (await state(p)).settings.reducedMotion; ok(home && calm === false, `опоздавшее облако: «меньше движения» ${calm}, игрок выбирал false`);
        await p.waitForTimeout(700); await p.locator(".hud .round").click(); await p.waitForTimeout(700); await p.locator(".w-menu .toggle[role=switch]").first().click(); await p.waitForTimeout(100); await p.keyboard.press("Escape"); await until(() => cloud.save.settings.music === false, 14000); const here = cloud.save.settings.music; await idle(p);
        const tablet = structuredClone(cloud); tablet.save.turns += 300; tablet.save.stats.taps += 300; tablet.save.settings.music = true; tablet.save.savedAt = Date.now() + 1000; cloud = structuredClone(tablet); await nap(p, 1); await drag(p, ...(await S(p, () => window.__game.g.hint()))); await until(async () => (await state(p).catch(() => null))?.stats.taps >= tablet.save.stats.taps, 20000); const s = await state(p);
        ok(here === false && s.stats.taps >= tablet.save.stats.taps && s.settings.music === true, `музыку здесь выключили (${here}), на планшете включили: теперь ${s.settings.music}`); },
    };
    for (const [, run] of part("copies", Object.entries(cases))) { await run(); await over(p); }
    } else if (what === "cloud") {
    // Чистое устройство, один сбой чтения.
    failReads = 1; p = await start(); ok((await state(p)).manor.done.length === 20, "один сбой чтения: повтор нашёл прогресс"); await p.context().close();
    // Облако лежит дольше: играть можно, писать нельзя, потом прогресс возвращается сам.
    failReads = 2; p = await start(); ok((await state(p)).manor.done.length === 0, "облако недоступно: игра всё равно открылась"); const h = await S(p, () => window.__game.g.hint()); await drag(p, ...h); await S(p, () => window.__game.persist(true)); await p.waitForTimeout(3800);
    ok(cloud.save.manor.done.length === 20, "непрочитанное облако не затёрто"); await p.waitForFunction(() => window.__game?.g.s.manor.done.length === 20, null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "прогресс из облака не вернулся")); ok((await state(p)).wallet.gems === 1500, "кристаллы на месте"); await p.context().close();
    // Вернулись из фона, а на другом устройстве ушли вперёд.
    p = await start(); const hide = (v) => S(p, (v) => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
    await hide(true); await p.waitForTimeout(3800); const ahead = structuredClone(good); ahead.save.manor.done = await S(p, () => window.__game.g.s.manor.done.concat([window.__game.g.nextTask().id])); ahead.save.turns++; ahead.save.savedAt = Date.now(); cloud = ahead;
    await S(p, () => { window.__game.hiddenAt -= 60000; window.__game.g.s.wallet.coins++; window.__game.persist(true); }); await p.waitForTimeout(3800); ok(cloud.save.manor.done.length === 21, "фоновая вкладка не пишет в облако"); await hide(false);
    await p.waitForFunction(() => window.__game?.g.s.manor.done.length === 21, null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "после возвращения не подхватил прогресс с другого устройства")); await p.context().close();
    // Покупки: незнакомый товар не подтверждаем, знакомый выдаём один раз, без каталога не продаём.
    bought = [{ productID: "unknown_pack", purchaseToken: "u1" }, { productID: "gems1", purchaseToken: "g1" }]; p = await start(); await until(() => consumed.includes("g1")); ok(!consumed.includes("u1") && consumed.includes("g1"), "незнакомая покупка ждёт, знакомая выдана: " + consumed); ok((await state(p)).wallet.gems === 1550, "кристаллы за покупку выданы один раз");
    await S(p, () => window.__game.open("shop")); await p.waitForTimeout(200); let txt = await p.locator(".w-shop").innerText(); ok(/YAN/.test(txt) && !/₽/.test(txt), "в магазине цены площадки, а не рубли"); await p.context().close();
    catalog = []; p = await start(); await S(p, () => window.__game.open("shop")); await p.waitForTimeout(200); txt = await p.locator(".w-shop").innerText(); ok(!/₽|YAN/.test(txt), "без каталога площадки покупок нет"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    catalog = [{ id: "gems1", price: "99 YAN" }];
    // Медленная сеть.
    slow = { init: 3800, pay: 3000 }; bought = [{ productID: "gems1", purchaseToken: "s1" }]; p = await start(); ok((await S(p, () => window.__game.pf.id)) === "yandex" && (await state(p)).manor.done.length > 9, "медленный SDK не выбрасывает в аварийный режим"); await p.waitForFunction(() => window.__game.g.s.purchases.processed.includes("s1"), null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "опоздавшие платежи не выдали покупку")); await p.context().close();
    // Сравниваем с обычным стартом в ту же минуту: занятая машина замедляет оба одинаково, лишним остаётся только ожидание облака, 3,5 с.
    slow = {}; let t0 = Date.now(); p = await start(); const usual = Date.now() - t0; await p.context().close(); slow = { data: 60000 }; t0 = Date.now(); p = await start(); const silent = Date.now() - t0; ok(silent - usual < 4200 * K, `молчащее облако: первый экран за ${silent} мс, обычный старт — ${usual} мс`); slow = {};
    // Во время ролика и оплаты игра не перезагружается.
    ok(await S(p, async () => { const a = window.__game; let hit = 0; a.ads.busy = a.ads.asked = true; a.queue.push(() => { hit++; }); a.lastInput = -1e9; await new Promise((r) => setTimeout(r, 700)); const calm = !hit; a.ads.busy = a.ads.asked = false; await new Promise((r) => setTimeout(r, 700)); return calm && hit === 1; }), "очередь ждёт конца ролика"); await p.context().close();
    // Проснулись со старой неотправленной записью.
    const old = structuredClone(cloud); p = await start(); await until(async () => !(await S(p, () => window.__game.pf.writing))); // стартовая запись уже ушла, новая встаёт в очередь на три секунды
    await S(p, () => { const a = window.__game; a.g.s.wallet.coins++; a.pf.lastSaveAt = Date.now(); a.pf.saveSave(structuredClone(a.g.s)); a.pf.queuedAt -= 60000; a.beat -= 60000; }); old.save.wallet.coins = 77777; old.save.savedAt = Date.now() + 5000; cloud = old; await p.waitForTimeout(4200); ok(cloud.save.wallet.coins === 77777, "старая запись после сна не затёрла облако"); await p.context().close();
    } else {
    // Деньги. Оплата закончилась, когда игру уже открыли во второй вкладке: выдаёт живая вкладка.
    catalog = [{ id: "gems1", price: "99 YAN" }]; bought = []; consumed = []; buys = []; let ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); const A = await start(ctx); await S(A, () => { void window.__game.buy("gems1"); }); await until(() => buys.length);
    const B = await start(ctx), had = (await state(B)).wallet.gems; await A.waitForSelector(".asleep", { timeout: 4000 * K }); buys[0](); await A.waitForTimeout(500); ok(!consumed.length, "уснувшая вкладка покупку не подтверждает"); await S(B, () => window.__game.purchasesInit(true)); await until(() => consumed.length); ok((await state(B)).wallet.gems === had + 50 && consumed.length === 1, "живая вкладка выдала покупку"); await ctx.close();
    // Облако не приняло запись: покупка остаётся за площадкой и второй раз не выдаётся.
    bought = [{ productID: "gems1", purchaseToken: "w1" }]; consumed = []; failWrites = true; ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); const g00 = cloud.save.wallet.gems; p = await start(ctx, { noLocal: true }); await until(async () => (await state(p)).wallet.gems > g00); await p.waitForTimeout(300); const g1 = (await state(p)).wallet.gems; ok(!consumed.length, "без записи в облако покупка не подтверждена"); failWrites = false; await p.close(); p = await start(ctx, { noLocal: true }); await until(() => consumed.includes("w1")); ok(g1 === g00 + 50 && (await state(p)).wallet.gems === g1 && consumed.includes("w1") && cloud.save.wallet.gems === g1, "после перезапуска выдана один раз и записана"); await ctx.close();
    // Телефон купил, а на компьютере прогресс дальше: победившая копия получает оплаченное.
    ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); p = await start(ctx); await S(p, () => { const a = window.__game; a.cloudOk = false; const g = a.g, t = g.nextTask(); g.s.wallet.stars = t.stars; g.s.wallet.coins += t.coins; g.repair(t.id); a.persist(); }); const pc = await state(p); await p.close();
    bought = [{ productID: "gems1", purchaseToken: "m1" }]; const ph = await start(); await until(() => consumed.includes("m1")); await ph.context().close(); p = await start(ctx); await until(async () => (await state(p)).wallet.gems === pc.wallet.gems + 50); const both = await state(p); ok(both.manor.done.length === pc.manor.done.length && both.wallet.gems === pc.wallet.gems + 50, `прогресс с компьютера и покупка с телефона: ${both.manor.done.length}, ${both.wallet.gems} против ${pc.wallet.gems}`); await ctx.close();
    // Хранилище закрыто, а облако каждый раз медленное: одна перезагрузка, а не круг.
    slow = { data: 4000 }; let loads = 0; ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); ctx.on("page", (q) => q.on("domcontentloaded", () => loads++)); const deep = cloud.save.manor.done.length; p = await start(ctx, { noLocal: true }); await p.waitForFunction((n) => window.__game?.g?.s.manor.done.length === n, deep, { timeout: 25000 * K }).then(() => ok(true), () => ok(false, "медленное облако без хранилища: прогресс не пришёл")); await p.waitForTimeout(12000); ok(loads <= 2 && (await state(p)).manor.done.length === deep, `страница открывалась ${loads} раз`); ok(await S(p, () => history.state === null), "копия из истории вкладки одноразовая: при возврате не затрёт облако"); slow = {}; await ctx.close();
    // Площадка молчит на запись: магазин и окна работают, запись уходит следующей.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); lag = [6e4]; await S(p, () => { void window.__game.buy("gems1"); }); await until(() => buys.length); buys[0](); await until(async () => !(await S(p, () => window.__game.buying))); await p.waitForTimeout(300); ok(!(await S(p, () => window.__game.buying)) && !consumed.length, "молчащая запись не держит магазин и не подтверждает покупку"); await p.context().close(); lag = [];
    // Опоздавшая обычная запись не ложится поверх купленного.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); const g0 = (await state(p)).wallet.gems; lag = [Math.min(1500 * K, 5000)]; await S(p, () => { window.__game.persist(true); void window.__game.buy("gems1"); }); await until(() => buys.length, 500); buys[0](); await p.waitForTimeout(600); ok(!consumed.length, "покупка ждёт своей очереди на запись"); await until(() => consumed.length, 4000); await p.waitForTimeout(200); ok(consumed.length === 1 && cloud.save.wallet.gems === g0 + 50, "в облаке осталась покупка, а не старая запись"); await p.context().close();
    // Окно оплаты держали дольше минуты: облако сначала перечитано, покупка выдана один раз, записана и подтверждена.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); const g2 = (await state(p)).wallet.gems; await S(p, () => { void window.__game.buy("gems1"); }); await until(() => buys.length); await S(p, () => { const a = window.__game; a.lastInput -= 60000; a.readAt -= 60000; }); buys[0](); await until(() => consumed.length, 6000); await p.waitForTimeout(300); ok(consumed.length === 1 && cloud.save.wallet.gems === g2 + 50 && (await state(p)).wallet.gems === g2 + 50, `долгая оплата: подтверждена ${consumed.length} раз, кристаллов ${g2} → ${cloud.save.wallet.gems}`); await p.context().close();
    // Окно оплаты закрылось, а площадка промолчала. Игрок коснулся игры: окна снова открываются, купить можно снова, а поздний ответ выдаёт купленное.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); const g3 = (await state(p)).wallet.gems, order = () => S(p, () => { void window.__game.buy("gems1"); }), busy = () => S(p, () => { const a = window.__game; return { buying: !!a.buying, hush: [...a.hush], frozen: a.st.frozen, win: a.win.kind ?? "" }; }); await order(); await until(() => buys.length); await p.waitForTimeout(1700); const mute = await busy();
    await p.mouse.click(187, 250); await until(async () => !(await busy()).buying, 2000); await S(p, () => { const a = window.__game; a.lastInput = -1e9; a.queue.push(() => a.open("tasks")); }); await until(async () => (await busy()).win === "tasks", 2500); const back = await busy(); ok(mute.buying && mute.hush.includes("platform") && !back.buying && !back.hush.length && !back.frozen && back.win === "tasks", `окно оплаты промолчало: было ${JSON.stringify(mute)}, после касания ${JSON.stringify(back)}`);
    await S(p, () => window.__game.win.close()); await order(); await until(() => buys.length === 2, 2000); ok(buys.length === 2, "после молчания площадки купить можно снова"); buys[1]?.(); await until(() => consumed.length === 1, 6000); buys[0](); await until(() => consumed.length === 2, 6000); await p.waitForTimeout(300); ok((await state(p)).wallet.gems === g3 + 100 && consumed.length === 2 && !(await busy()).buying, `новая и поздняя покупки выданы по разу: кристаллов ${g3} → ${(await state(p)).wallet.gems}, подтверждено ${consumed}`);
    // Деньги списаны, а ответ потерялся: игра сама спрашивает площадку и выдаёт купленное.
    await order(); await until(() => buys.length === 3, 2000); buys[2](true); await until(async () => (await state(p)).wallet.gems === g3 + 150, 9000); await until(() => consumed.length === 3, 4000); await p.waitForTimeout(300); ok((await state(p)).wallet.gems === g3 + 150 && consumed.length === 3, `ответ оплаты потерялся: кристаллов ${(await state(p)).wallet.gems}, ждали ${g3 + 150}, подтверждено ${consumed.length}`); await p.context().close();
    // Игру закрыли посреди записи: последнее состояние уходит сразу, а не ждёт очереди.
    p = await start(); await p.waitForTimeout(300); const c0 = (await state(p)).wallet.coins; lag = [Math.min(1500 * K, 5000)]; await S(p, () => { const a = window.__game; a.persist(true); a.g.earn("coins", 200, "test"); a.g.commit(); dispatchEvent(new Event("pagehide")); }); await until(() => cloud.save.wallet.coins === c0 + 200, 1000); ok(cloud.save.wallet.coins === c0 + 200, `закрыли посреди записи: в облаке ${cloud.save.wallet.coins}, ждали ${c0 + 200}`);
ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    await ya.close(); rmSync(`node_modules/.vite-e2e-ya-${process.pid}`, { recursive: true, force: true });
  },
  adfail: () => tests.ads("adfail"),
  /** Реклама между делами на подставной площадке: сразу после сцены или магазина и никогда посреди хода, даже если картинки или сама площадка медленные. */
  async ads(what = "ads") {
    const ya = await createServer({ mode: "yandex", cacheDir: `node_modules/.vite-e2e-ads-${process.pid}`, server: { port: 5950 + Math.floor(Math.random() * 40), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" }); await ya.listen();
    /** delay — за сколько площадка открывает рекламу (меньше нуля — молчит), slow — задержка картинок мест. Всё, что делала реклама, лежит в window.__ad. */
    const start = async ({ delay, slow = 0 }) => {
      const p = await (await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" })).newPage(), net = { slow: 0 }; p.errors = []; p.setDefaultTimeout(8000 * K); p.on("pageerror", (e) => p.errors.push(String(e)));
      await p.addInitScript((delay) => { window.__ad = { delay, calls: 0, opened: [] }; }, delay);
      // Начала рекламы игра ждёт 30 с. Здесь этот срок сжат до 0,9 с, остальные таймеры прежние.
      if (what === "adfail") await p.addInitScript(() => { const set = window.setTimeout; window.setTimeout = (f, ms, ...a) => set(f, ms === 30000 ? window.__ad?.patience ?? 900 : ms, ...a); });
      await p.route("**/assets/zones/**", async (r) => { if (net.slow) await new Promise((s) => setTimeout(s, net.slow)); await r.continue().catch(() => {}); });
      await p.route("**/sdk.js", (r) => r.fulfill({ contentType: "text/javascript", body: `window.YaGames={init:async()=>({features:{},environment:{i18n:{lang:"ru"}},serverTime:()=>Date.now(),getPlayer:async()=>({getData:async()=>({}),setData:async()=>{}}),getPayments:async()=>{throw new Error("нет")},
        adv:{showRewardedVideo:({callbacks:c})=>{const w=window.__ad;w.asked=(w.asked??0)+1;if(w.steps){let t=0,d;for(const[e,ms]of w.steps)setTimeout(()=>{if(e==="open"){d=cover();c.onOpen()}if(e==="pop")window.__game.g.s.board.forEach(x=>{if(x.p?.bubbleUntil)x.p.bubbleUntil=window.__game.g.now});if(e==="reward")c.onRewarded();if(e==="close"){d&&d.remove();c.onClose()}},t+=ms);return}if(w.video<0){setTimeout(()=>c.onError&&c.onError("нет роликов"),-w.video);return}const play=()=>{const d=w.long&&cover(),fin=()=>{d&&d.remove();c.onRewarded&&c.onRewarded();if(w.lost!==true)setTimeout(()=>c.onClose&&c.onClose(),w.lost??0)};c.onOpen&&c.onOpen();if(w.long==="hand")w.end=fin;else setTimeout(fin,w.long??200)};if(w.hand)w.go=play;else setTimeout(play,w.video??0)},showFullscreenAdv:({callbacks:c})=>{const w=window.__ad,a=window.__game;w.calls++;if(w.delay<0)return;const show=()=>{const d=cover();w.opened.push({screen:a.screen,drag:!!a.board.dragging,talk:a.inDialog,win:a.win.isOpen});c.onOpen&&c.onOpen();setTimeout(()=>{d.remove();if(w.lost!==true)setTimeout(()=>c.onClose&&c.onClose(true),w.lost??0)},w.long??500)};if(w.hand)w.go=show;else setTimeout(show,w.delay)}}})};const cover=()=>{const d=document.createElement("div");d.id="ad";d.style.cssText="position:fixed;inset:0;z-index:99999;background:#123";document.body.append(d);return d}` }));
      await p.goto(ya.resolvedUrls.local[0] + "?debug=1&lang=ru"); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(350); await skipIntro(p); await grow(p, 5); net.on = () => { net.slow = slow; }; p.net = net; return p;
    };
    const ad = (p) => S(p, () => ({ ...window.__ad, screen: window.__game.screen, zone: window.__game.viewZone })), long = (p) => S(p, () => { window.__game.ads.sessionStart -= 2e5; });
    /** Последний ремонт крыльца со сценой и разговором до конца: разговор только что закрылся. */
    const finish = async (p) => { await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 9; a.g.s.story.seen = a.g.s.story.seen.filter((x) => a.g.s.manor.done.includes(x)); return a.goManor(); }); await p.waitForTimeout(500); p.net.on(); await p.locator(".repair").click(); await p.waitForTimeout(1100); await p.locator(".scenehit").click({ force: true });
      await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); for (let i = 0; i < 14 && await p.locator(".dialog").isVisible(); i++) { await p.locator(".dialog button").first().click({ force: true }).catch(() => {}); await p.waitForTimeout(60); } };
    /** Игрок торопится: через ms после разговора жмёт туда, где на экране усадьбы кнопка возврата к полю. */
    const back = async (p, ms) => { const b = await rect(p, ".mhead .round"); await p.waitForTimeout(ms); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(80); };
    const calm = (v) => v.opened.every((o) => !o.drag && !o.talk && !o.win), end = async () => { await ya.close(); rmSync(`node_modules/.vite-e2e-ads-${process.pid}`, { recursive: true, force: true }); };
    /** Энергия кончилась, ящик полон, поле свободно. */
    const dry = (p) => S(p, () => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet.energy = 0; g.s.energyAt = g.now; g.s.daily.rewardedEnergy = 0; const x = g.s.board.find((c) => c.p?.id === "gen:toolbox").p; x.charges = 9; delete x.readyAt; g.s.board.forEach((c) => { if (c.s === 0 && c.p && !c.p.id.startsWith("gen")) c.p = null; }); a.refresh(); });
    if (what === "adfail") {
      const plan = (p, o) => S(p, (o) => { Object.assign(window.__ad, o); }, o), over = (p, ms = 6000) => p.waitForFunction(() => window.__ad.was && !document.getElementById("ad"), null, { timeout: ms * K }).then(() => true, () => false), seen = (p) => S(p, () => { window.__ad.was = false; new MutationObserver(() => { if (document.getElementById("ad")) window.__ad.was = true; }).observe(document.body, { childList: true }); });
      const v = (p) => S(p, () => { const a = window.__game; return { energy: a.g.s.wallet.energy, taken: a.g.s.daily.rewardedEnergy, hush: [...a.hush], busy: a.ads.busy, frozen: a.st.frozen, win: a.win.kind ?? "", screen: a.screen, said: document.querySelector(".toast")?.textContent ?? "" }; }), quiet = (x) => !x.hush.length && !x.busy && !x.frozen, ask = ".w-energy .btn.ad";
      const video = async (p) => { await dry(p); await S(p, () => window.__game.open("energy")); await p.waitForTimeout(450); await p.locator(ask).click(); };
      await Promise.all([async () => {
        // Ролик досмотрен и закрылся, а площадка об этом не сказала. Награда уже пришла, а звук и окна возвращает первое же касание.
        const p = await start({ delay: -1 }); await seen(p); await plan(p, { video: 100, long: 1800, lost: true }); await video(p); await over(p); await p.waitForTimeout(150); const deaf = await v(p); ok(deaf.busy && deaf.hush.includes("platform") && deaf.energy === 25, `площадка промолчала о закрытии, награда уже здесь: ${JSON.stringify(deaf)}`);
        await p.locator(".w-energy h2").click(); await until(async () => quiet(await v(p)), 1500); let now = await v(p); ok(now.energy === 25 && now.taken === 1 && quiet(now), `игрок коснулся игры: звук и окна вернулись, награда одна: ${JSON.stringify(now)}`);
        // Сказала, но на две секунды позже: награда уже выдана касанием, второй раз она не приходит. Касание в первый миг ролика — ещё не признак, что он закрыт.
        const again = async (o) => { await plan(p, o); await S(p, () => { window.__game.g.s.wallet.energy = 0; window.__game.win.refresh(); }); await p.waitForTimeout(700); await p.locator(ask).click(); }, touch = () => S(p, () => { for (const type of ["pointerdown", "pointerup"]) document.querySelector(".w-energy h2").dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 9, clientX: 5, clientY: 5 })); });
        await again({ lost: 2000, long: 1700 }); await p.waitForTimeout(500); await touch(); await p.waitForTimeout(100); now = await v(p); ok(now.busy && now.hush.includes("platform") && now.energy === 0, `касание через полсекунды после начала ролика его не обрывает: ${JSON.stringify(now)}`); await until(async () => !(await S(p, () => document.getElementById("ad"))), 3000); await p.waitForTimeout(100); await touch(); await until(async () => (await v(p)).energy > 0, 1500); await p.waitForTimeout(2400); now = await v(p); ok(now.energy === 25 && now.taken === 2 && quiet(now), `площадка сказала о закрытии после касания: награда одна: ${JSON.stringify(now)}`);
        await again({ lost: 0, long: 300 }); await until(async () => { const x = await v(p); return x.energy === 25 && quiet(x); }, 3000); now = await v(p); ok(now.energy === 25 && now.taken === 3 && quiet(now), `следующий ролик работает: ${JSON.stringify(now)}`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }, async () => {
        // То же с рекламой между делами: касание «к полю» и возвращает игру, и уводит на поле.
        const p = await start({ delay: 60 }); await seen(p); await long(p); await plan(p, { long: 1800, lost: true }); await finish(p); await over(p); await p.waitForTimeout(150); const deaf = await v(p); await back(p, 0); await p.waitForTimeout(500); let now = await v(p); ok(deaf.hush.includes("platform") && now.screen === "board" && quiet(now), `реклама закрылась молча: было ${JSON.stringify(deaf)}, после касания ${JSON.stringify(now)}`);
        await dry(p); await tap(p, await gen(p)); await p.waitForFunction(() => window.__game.win.kind === "energy", null, { timeout: 4000 * K }).then(() => ok(true), () => ok(false, "после молчаливого закрытия окна не открываются")); await p.context().close();
      }, async () => {
        // Площадка открыла ролик, когда игра его уже не ждала и сказала «недоступен»: под ним ничего не открывается, а награда приходит.
        const p = await start({ delay: -1 }); await seen(p); await plan(p, { video: 1700, long: 1500 }); await video(p); await until(async () => /недоступен/.test((await v(p)).said), 2500); let now = await v(p); ok(/недоступен/.test(now.said) && now.energy === 0 && !now.busy, `площадка молчит дольше срока: ${JSON.stringify(now)}`); await S(p, () => window.__game.win.close());
        await p.waitForFunction(() => window.__ad.was, null, { timeout: 5000 * K }); await S(p, () => { const a = window.__game; a.lastInput = -1e9; a.queue.push(() => a.open("tasks")); }); await p.waitForTimeout(700); const under = await v(p), shown = await S(p, () => !!document.getElementById("ad")); if (shown) ok(!under.win && under.hush.includes("platform"), `поздний ролик на экране: окна под ним не открываются: ${JSON.stringify(under)}`);
        await over(p); await until(async () => (await v(p)).win === "tasks", 2500); now = await v(p); ok(now.energy === 25 && now.taken === 1 && now.win === "tasks" && quiet(now), `поздний ролик досмотрен: награда пришла один раз, окно открылось после него: ${JSON.stringify(now)}`); await p.context().close();
      }, async () => {
        // Площадка говорит о просмотре в любом порядке. Награда приходит один раз и сразу, как он засчитан.
        const p = await start({ delay: -1 }); await dry(p); await S(p, () => window.__game.open("energy")); await p.waitForTimeout(450);
        const run = async (steps, taken = 0) => { await plan(p, { steps }); await S(p, (n) => { const a = window.__game; a.g.s.wallet.energy = 0; a.g.s.daily.rewardedEnergy = n; a.win.refresh(); }, taken); await p.waitForTimeout(700); await p.locator(ask).click(); }, total = (steps) => steps.reduce((n, [, ms]) => n + ms, 0);
        for (const [name, steps] of Object.entries({ "награда после закрытия": [["open", 50], ["close", 300], ["reward", 150]], "награда раньше открытия": [["reward", 50], ["open", 100], ["close", 300]], "награда дважды": [["open", 50], ["reward", 200], ["reward", 30], ["close", 50]] })) {
          await run(steps); await p.waitForTimeout(total(steps) + 100); await until(async () => { const x = await v(p); return x.energy > 0 && quiet(x); }, 1500); const now = await v(p); ok(now.energy === 25 && now.taken === 1 && quiet(now), `${name}: ${JSON.stringify(now)}`);
        }
        // Пять роликов за день уже оплачены, а шестой игрок досмотрел: он тоже оплачен.
        await run([["open", 50], ["reward", 500], ["close", 50]], 4); await S(p, () => { window.__game.g.s.daily.rewardedEnergy = 5; }); await until(async () => { const x = await v(p); return x.energy > 0 && quiet(x); }, 3000); let now = await v(p); ok(now.energy === 25 && now.taken === 6, `ролик сверх дневного предела досмотрен: ${JSON.stringify(now)}`);
        // О закрытии не сказали, а мыши у игрока нет. Клавиша в первые 45 секунд ролика ничего не значит, потом возвращает игру.
        await run([["open", 50], ["reward", 300]]); await until(async () => (await v(p)).energy === 25, 2000); await p.waitForTimeout(1700); await p.keyboard.press("Shift"); await p.waitForTimeout(100); const early = await v(p); await S(p, () => { window.__game.pf.hub.since -= 5e4; }); await p.keyboard.press("Shift"); await until(async () => quiet(await v(p)), 1500); now = await v(p); ok(early.busy && early.hush.includes("platform") && quiet(now) && now.energy === 25, `клавиша сразу: ${JSON.stringify(early)}, через 45 с: ${JSON.stringify(now)}`);
        // Просмотр засчитан, а об открытии не сказали. Игрок закрыл страницу вместе с роликом: награда уже записана.
        await S(p, () => document.getElementById("ad")?.remove()); await run([["reward", 100]]); await until(async () => (await v(p)).energy === 25, 2000); now = await v(p); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); const s = await state(p); ok(now.energy === 25 && now.hush.includes("platform") && s.wallet.energy >= 25 && s.daily.rewardedEnergy === 1, `засчитан без открытия: ${JSON.stringify(now)}, после перезагрузки энергии ${s.wallet.energy}, роликов ${s.daily.rewardedEnergy}`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }, async () => {
        // Пока ролик открывался, ящик передвинули — награда находит его и там. Наполнился сам — игра говорит об этом.
        const p = await start({ delay: -1 }), ask = async () => { await S(p, () => { window.__ad.hand = true; window.__ad.go = null; }); await p.locator(".card .mini.ad").click(); await p.waitForFunction(() => window.__ad.go); }, go = () => S(p, () => window.__ad.go()); const empty = (ms) => S(p, (ms) => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), x = g.s.board[i].p; x.charges = 0; x.readyAt = g.now + ms; delete x.adUsed; a.refresh(); a.board.select(i); a.drawCard(); return i; }, ms), box = () => S(p, () => { const b = window.__game.g.s.board, i = b.findIndex((c) => c.p?.id === "gen:toolbox"); return { i, charges: b[i].p.charges, waits: !!b[i].p.readyAt }; });
        await dry(p); const i = await empty(9e5), j = await S(p, () => window.__game.g.s.board.findIndex((c) => c.s === 0 && !c.p)); await p.waitForTimeout(720); await ask(); await drag(p, i, j); const moved = await box(); await go(); await until(async () => !(await box()).waits, 2500); let b = await box(); ok(moved.i === j && moved.waits && b.charges > 0 && !b.waits, `ящик передвинули, пока открывался ролик: ${JSON.stringify(moved)} → ${JSON.stringify(b)}`);
        await empty(9e5); await p.waitForTimeout(720); await ask(); await S(p, () => { const a = window.__game; a.g.s.board.find((c) => c.p?.id === "gen:toolbox").p.readyAt = a.g.now + 50; }); await until(async () => !(await box()).waits, 3000); await go(); await until(async () => /заряды уже вернулись/.test((await v(p)).said), 2500); const now = await v(p); b = await box(); ok(/заряды уже вернулись/.test(now.said) && b.charges > 0, `ящик наполнился сам, пока шёл ролик: ${JSON.stringify(b)}, сказано «${now.said}»`); await p.context().close();
      }, async () => {
        // Магазин с клавиатуры. Пока ролик открывается, идёт и сразу после него, пробел и Enter ничего не покупают: фокус не уходит на платный товар, а под роликом клавиши молчат.
        const p = await start({ delay: -1 }); await seen(p); await S(p, () => { const a = window.__game, g = a.g; Object.assign(g.s.ftue, { step: 7, done: true }); Object.assign(g.s.wallet, { gems: 500, coins: 5000, energy: 20 }); g.tick(); g.claimBox(); g.s.daily.shopRefreshes = 1; a.refresh(); a.open("shop"); }); await p.waitForTimeout(450); // соседняя кнопка — «Обновить» за монеты
        const purse = () => S(p, () => { const s = window.__game.g.s; return { gems: s.wallet.gems, coins: s.wallet.coins, sold: s.daily.offers.filter((o) => o.sold).length, win: window.__game.win.kind ?? "", on: document.activeElement.className }; }), same = (a, b) => a.gems === b.gems && a.coins === b.coins && a.sold === b.sold, press = async (...keys) => { for (const k of keys) { await p.keyboard.press(k); await p.waitForTimeout(90); } };
        const was = await purse(), e0 = (await v(p)).energy; await plan(p, { patience: 30000, hand: true, long: "hand" }); await p.locator(".w-shop .btn.ad").first().focus(); await press("Enter"); await p.waitForTimeout(700); await press("Enter", "Space"); const wait = await purse(); ok(same(was, wait) && /ad/.test(wait.on) && (await S(p, () => window.__ad.asked)) === 1, `ролик открывается, жмут Enter и пробел: ${JSON.stringify(wait)}`);
        await S(p, () => window.__ad.go()); await p.waitForFunction(() => window.__ad.end, null, { timeout: 5000 * K }); await p.waitForTimeout(100); await press("Space", "Tab", "Enter", "Space", "Escape"); const under = await purse(); ok(same(was, under) && under.win === "shop", `под роликом клавиши молчат: ${JSON.stringify(under)}`);
        await S(p, () => window.__ad.end()); await over(p); await until(async () => quiet(await v(p)), 2500); await p.waitForTimeout(700); await press("Space", "Enter"); const now = await purse(); ok(now.sold === was.sold && now.gems >= was.gems && now.coins >= was.coins && now.win === "shop" && (await v(p)).energy > e0, `ролик кончился, лишний пробел ничего не купил: ${JSON.stringify(now)}, энергии ${e0} → ${(await v(p)).energy}`); ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }, async () => {
        // Пузырь лопнул, а ролик за него всё-таки досмотрен: площадка сказала «закрыто» раньше, чем «засчитано», или открыла ролик поздно. Предмет приходит, и один раз.
        const p = await start({ delay: -1 }); await dry(p); const have = () => S(p, () => { const s = window.__game.g.s; return s.board.filter((c) => c.p?.id === "tools.5" && !c.p.bubbleUntil).length + s.pending.filter((x) => x.id === "tools.5").length; });
        for (const [name, steps] of Object.entries({ "закрыто раньше, чем засчитано": [["open", 50], ["pop", 1000], ["close", 500], ["reward", 500]], "ролик открылся поздно": [["pop", 1100], ["open", 1100], ["reward", 400], ["close", 100]], "как обычно": [["open", 50], ["pop", 1000], ["reward", 500], ["close", 50]] })) {
          const n = await have(); await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "tools.5", bubbleUntil: g.now + 6e5 }; a.refresh(); a.board.select(i); a.drawCard(); }); await plan(p, { steps }); await p.locator(".card .mini.ad").click(); await until(async () => (await have()) > n, 5000); await p.waitForTimeout(500); const got = (await have()) - n; ok(got === 1, `пузырь за ролик, ${name}: пришло ${got}`); await p.waitForTimeout(500);
        }
        ok(!p.errors.length, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }, async () => {
        // Реклама между делами открылась, когда игрок уже чинит дальше: сцена и сообщение под ней стоят и потом продолжаются.
        const p = await start({ delay: 0 }); await seen(p); await long(p); await plan(p, { long: soft ? 5000 : 2500, hand: true }); await finish(p); await p.waitForFunction(() => { const a = window.__game; return a.manor.shown === a.viewZone && a.viewZone !== "porch" && a.hold.hidden; }, null, { timeout: 6000 * K }); const n = (await state(p)).manor.done.length;
        await S(p, () => { const log = (window.__under = []), f = () => { const l = window.__game.manor.live; if (document.getElementById("ad") && l) log.push([l.cam, l.v, l.tone].join()); requestAnimationFrame(f); }; f(); }); await p.locator(".repair").click(); await p.waitForFunction(() => window.__ad.go && window.__game.manor.live, null, { timeout: 6000 * K }); await S(p, () => window.__ad.go()); await p.waitForFunction(() => window.__ad.was, null, { timeout: 6000 * K }); await S(p, () => window.__game.toast("Сообщение под рекламой")); await over(p); const said = (await v(p)).said, log = await S(p, () => window.__under);
        ok(log.length > 10 && new Set(log).size <= 2, `под рекламой сцена ремонта стоит: ${log.length} кадров, разных ${new Set(log).size}`); ok(said === "Сообщение под рекламой", `сообщение дождалось конца рекламы: «${said}»`); await p.waitForFunction(() => !window.__game.manor.playing, null, { timeout: 9000 * K }).then(() => ok(true), () => ok(false, "после рекламы сцена не продолжилась")); ok((await state(p)).manor.done.length === n + 1 && !p.errors.length, "ремонт засчитан один раз, ошибок нет: " + p.errors.join("; ")); await p.context().close();
      }].map((f) => f()));
      await end(); return;
    }
    for (const [name, delay, slow] of [["картинки следующего места идут 2,5 с", 60, 2500], ["площадка открывает рекламу 0,8 с", 800, 0]]) {
      const p = await start({ delay, slow }); await long(p); await finish(p); await back(p, 150); await p.waitForTimeout(1100); const v = await ad(p); await p.waitForTimeout(700);
      ok(v.calls === 1 && v.opened.length === 1 && v.opened[0].screen === "manor" && calm(v), `${name}: реклама открылась один раз и ещё в усадьбе: ${JSON.stringify(v)}`);
      if (slow) await p.waitForFunction((z) => window.__game.viewZone === z && window.__game.manor.zone === z, ZONES[1].id, { timeout: 6000 * K }).then(() => ok(true), () => ok(false, `${name}: после рекламы не открылось следующее место`));
      await back(p, 0); await p.waitForTimeout(500); const w = await ad(p); ok(w.screen === "board" && w.calls === 1, `${name}: после рекламы игрок уходит на поле, второй рекламы нет: ${JSON.stringify(w)}`);
      ok(p.errors.length === 0, `${name}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    // Площадка молчит: игра ждёт её не дольше 1,2 с.
    let p = await start({ delay: -1 }); await long(p); await finish(p); await back(p, 1500); await p.waitForTimeout(400); let v = await ad(p); ok(v.calls === 1 && v.screen === "board", "площадка молчит: через полторы секунды кнопка возврата работает: " + JSON.stringify(v));
    {
      // Она всё ещё молчит, а энергия кончилась: окно энергии открывается, как обычно. Ролик в нём сейчас не показать, и игра это говорит.
      const ask = ".w-energy .btn.ad", say = () => p.locator(".toast").first().innerText().catch(() => ""), btn = () => S(p, (s) => { const b = document.querySelector(s); return b ? { text: b.textContent, off: b.disabled || b.getAttribute("aria-disabled") === "true" } : null; }, ask), energy = () => S(p, () => window.__game.g.s.wallet.energy);
      await dry(p); await tap(p, await gen(p)); await p.waitForFunction(() => window.__game.win.kind === "energy", null, { timeout: 4000 * K }).then(() => ok(true), () => ok(false, "площадка молчит, энергии нет: окно энергии не открылось")); await p.waitForTimeout(400);
      await p.locator(ask).click(); await soon(p, () => /недоступна|недоступен|не загрузил/i.test(document.querySelector(".toast:not(.out)")?.textContent ?? ""), null, 2500); ok(/недоступна|недоступен|не загрузил/i.test(await say()) && (await energy()) === 0, `площадка молчит, просят ролик: сказано «${await say()}»`); await S(p, () => window.__game.win.close());
      await p.context().close();
      // Ролик открывается не сразу: кнопка в окне и на карточке предмета это показывает. Нет ролика — кнопка снова на месте.
      p = await start({ delay: 60 }); await S(p, () => { window.__ad.video = 900; }); await dry(p); await S(p, () => window.__game.open("energy")); await p.waitForTimeout(450); await p.locator(ask).click(); await p.waitForTimeout(200); let b = await btn(); ok(b?.off && /Открываем/.test(b.text), `ролик открывается: на кнопке ${JSON.stringify(b)}`);
      await until(async () => (await energy()) === 25 && !/Открываем/.test((await btn())?.text ?? "")); b = await btn(); ok((await energy()) === 25 && !!b && !/Открываем/.test(b.text), `ролик досмотрен: энергия ${await energy()}, на кнопке ${JSON.stringify(b)}`);
      await S(p, () => { window.__ad.video = -500; window.__game.g.s.wallet.energy = 0; window.__game.win.refresh(); }); await p.waitForTimeout(400); await p.locator(ask).click(); await soon(p, () => (document.querySelector(".toast:not(.out)")?.textContent ?? "").length > 5, null, 4000); b = await btn(); ok(b && !b.off && !/Открываем/.test(b.text) && (await energy()) === 0 && (await say()).length > 5, `ролика нет: кнопка снова работает: ${JSON.stringify(b)}, сказано «${await say()}»`);
      await S(p, () => { window.__ad.video = 900; const a = window.__game, g = a.g; a.win.close(); const i = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), x = g.s.board[i].p; x.charges = 0; x.readyAt = g.now + 9e5; delete x.adUsed; a.refresh(); a.board.select(i); a.drawCard(); }); await p.waitForTimeout(700);
      const mini = () => S(p, () => { const n = document.querySelector(".card .mini.ad"); return n ? { text: n.textContent, off: n.disabled, busy: n.getAttribute("aria-busy"), says: n.getAttribute("aria-label") } : null; }); await p.locator(".card .mini.ad").click(); await p.waitForTimeout(200); b = await mini(); ok(b?.off && b.busy === "true" && /Открываем/.test(b.says), `ролик для ящика открывается: на карточке ${JSON.stringify(b)}`);
      await until(async () => !(await S(p, () => window.__game.g.s.board.find((c) => c.p?.id === "gen:toolbox").p.readyAt))); ok(!(await mini()) && (await S(p, () => window.__game.g.s.board.find((c) => c.p?.id === "gen:toolbox").p.charges)) > 0, "после ролика ящик снова полон, кнопки ролика на карточке нет");
      ok(p.errors.length === 0, "ролики: ошибки " + p.errors.join("; ")); await p.context().close();
    }
    // Первые три минуты рекламы нет, и ждать нечего.
    p = await start({ delay: 60 }); await finish(p); await back(p, 60); await p.waitForTimeout(400); v = await ad(p); ok(v.calls === 0 && v.screen === "board", "первые три минуты: рекламы нет, экран сразу слушает: " + JSON.stringify(v));
    // Выход из магазина: игрок тут же тянется к предмету. Пока площадка открывает рекламу, предмет в руку не берётся.
    await long(p); await S(p, () => { window.__ad.delay = 600; window.__game.open("shop"); }); await p.waitForTimeout(400); const [a, b] = await S(p, () => window.__game.g.hint()), A = await pos(p, a), B = await pos(p, b);
    await p.keyboard.press("Escape"); await p.waitForTimeout(250); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(B.x, B.y, { steps: 4 }); await p.waitForTimeout(700); await p.mouse.up(); v = await ad(p); ok(v.calls === 1 && v.opened.length === 1 && v.opened[0].screen === "board" && calm(v), "выход из магазина: реклама не накрыла предмет в руке: " + JSON.stringify(v));
    await p.waitForTimeout(700); const m0 = (await state(p)).stats.merges; await drag(p, ...(await S(p, () => window.__game.g.hint()))); ok((await state(p)).stats.merges === m0 + 1, "после рекламы поле снова слушает");
    // Второй раз подряд рекламы нет, после любой покупки — тоже.
    const shop = async () => { await S(p, () => window.__game.open("shop")); await p.waitForTimeout(350); await p.keyboard.press("Escape"); await p.waitForTimeout(400); return (await ad(p)).calls; };
    ok((await shop()) === 1, "второй рекламы подряд нет"); await S(p, () => { const a = window.__game; a.ads.lastInterstitial = -Infinity; a.g.s.purchases.noAds = true; }); ok((await shop()) === 1, "после покупки рекламы между делами нет"); await S(p, () => { window.__game.g.s.purchases.noAds = false; }); ok((await shop()) === 2, "без покупки она бы открылась: проверка не пустая");
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close(); await end();
  },
  async windows() {
    for (const [w, h, lang] of part("windows", [[360, 640, "ru"], [375, 667, "en"], [1280, 800, "ru"], [1440, 900, "en"], [1440, 900, "ru"], [740, 360, "ru"], [740, 360, "en"], [667, 375, "ru"]])) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      await S(p, () => { const g = window.__game.g; g.s.wallet = { energy: 87, coins: 123456, gems: 98765, stars: 88 }; g.s.collection.found = ["tools.1", "tools.2", "garden.1", "sea.8", "light.6"]; g.s.storage.items = [{ uid: 9e5, id: "sea.8" }]; g.s.purchases.starterOfferAt = g.now; g.tick(); window.__game.refresh(); });
      for (const k of ["energy", "shop", "storage", "menu", "book", "tasks", "calendar", "level", "guide"]) {
        await S(p, (k) => window.__game.open(k, { level: 12, gems: 7, energy: 20 }), k); await p.waitForTimeout(320); const bad = await audit(p, ".win"); ok(!bad.length, `${k} ${w}×${h} ${lang}: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `win-${k}-${w}-${lang}`);
        const box = await rect(p, ".scroll"); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.wheel(0, 9000);
        const end = await soon(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), w = document.querySelector(".win").getBoundingClientRect(), n = document.querySelector(".scroll").lastElementChild.getBoundingClientRect(); return w.top >= f.top && w.bottom <= f.bottom + 1 && n.bottom <= w.bottom + 1; }); ok(end, `${k} ${w}×${h} ${lang}: до низа окна не добраться`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    // Ролик открывается: на кнопке другое слово, а окно не шире экрана; в узкой карточке предмета видны и время, и всё название.
    for (const [w, h, lang] of part("windows", [[360, 640, "ru"], [360, 640, "en"], [375, 667, "ru"], [375, 667, "en"], [390, 844, "ru"], [390, 844, "en"], [412, 915, "ru"], [640, 360, "ru"]])) {
      const p = await open({ w, h, lang, params: "&demo=1" }), at = `${w}×${h} ${lang}`; await grow(p, 6); await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 3; a.g.claimBox(); a.open("shop"); }); await p.waitForTimeout(350);
      const wide = async (when) => { const v = await S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), n = document.querySelector(".win").getBoundingClientRect(); return { left: n.left - f.left, right: f.right - n.right, btn: document.querySelector(".win .btn.ad").textContent.trim() }; }); ok(v.left >= 8 && v.right >= 8, `${at}, ${when}: окно магазина у края: слева ${v.left.toFixed(0)}, справа ${v.right.toFixed(0)}, на кнопке «${v.btn}»`); };
      await wide("можно удвоить коробку"); await p.locator(".win .btn.ad").first().click(); ok(await soon(p, () => window.__game.ads.asked && document.querySelector(".win .btn.ad").getAttribute("aria-disabled") === "true"), `${at}: кнопка в лавке не показала, что ролик открывается`); await wide("ролик открывается"); await shot(p, `win-shop-wait-${w}-${lang}`);
      const own = async (scope) => { await S(p, () => { for (const n of document.querySelectorAll("body>[role=dialog]")) n.style.display = "none"; }); const bad = await audit(p, scope); ok(!bad.length, `${at}, ролик открывается, ${scope}: ${bad.slice(0, 5).join(" | ")}`); await S(p, () => { for (const n of document.querySelectorAll("body>[role=dialog]")) n.style.display = "flex"; }); };
      // Ролик-заглушка сам кончается через три секунды. На перегруженной машине осмотр окна идёт дольше — тогда закрывать уже нечего.
      const shut = () => p.locator("body>[role=dialog] button").click({ timeout: 2500 }).catch(() => {});
      await own(".win"); await shut(); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      for (const id of ["gen:toolbox", "gen:beach"]) {
        // Ящик пуст, заряжаться ему ещё две минуты: на карточке название, время и две кнопки.
        await S(p, (id) => { const a = window.__game, g = a.g, b = g.s.board; let i = b.findIndex((c) => c.p?.id === id); if (i < 0) { i = b.findIndex((c) => c.s === 0 && !c.p); b[i].p = { uid: ++g.s.uidSeq, id, charges: 0 }; } Object.assign(b[i].p, { charges: 0, readyAt: g.now + 119e3 }); delete b[i].p.adUsed; a.refresh(); a.board.select(i); a.drawCard(); }, id); await p.waitForTimeout(720);
        const card = () => S(p, () => { const c = document.querySelector(".card"), m = c.querySelector(".mini.ad"), cut = (n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2; return { cut: [...c.querySelectorAll(".txt b,.txt small")].filter(cut).map((n) => n.textContent), width: Math.round(m.getBoundingClientRect().width), busy: m.getAttribute("aria-busy"), off: m.disabled, text: m.textContent }; });
        const before = await card(); await p.locator(".card .mini.ad").click(); await soon(p, () => document.querySelector(".card .mini.ad")?.disabled); const now = await card(); if (id === "gen:toolbox") await shot(p, `card-wait-${w}-${lang}`);
        ok(now.busy === "true" && now.off && now.width === before.width && now.cut.length <= before.cut.length, `${at}, ${id}: ролик открывается, а карточка сдвинулась или потеряла слова: было ${JSON.stringify(before)}, стало ${JSON.stringify(now)}`); await shut(); await p.waitForTimeout(250);
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  /** Окно энергии в момент нехватки: близкий заказ назван, три выбора видны, недоступный серый и с причиной. */
  async energy() {
    /** Что из выбора игрока спрятано под сгибом: заказ, до которого осталось чуть-чуть, три кнопки и их причины. Прокрутка окна не заметна, поэтому спрятанного быть не должно. */
    const folded = (p) => S(p, () => { const s = document.querySelector(".w-energy .scroll"), b = s.getBoundingClientRect(); return s.scrollTop ? ["окно прокручено"] : [...document.querySelectorAll(".w-energy .goal,.w-energy .opt .btn,.w-energy .opt small")].filter((n) => { const r = n.getBoundingClientRect(); return n.checkVisibility() && (r.top < b.top - 1 || r.bottom > b.bottom + 1); }).map((n) => n.textContent.trim()); });
    for (const [w, h, lang] of part("energy", [[360, 640, "ru"], [375, 667, "en"], [740, 360, "ru"], [1440, 900, "en"], [640, 360, "ru"], [667, 375, "en"], [844, 390, "ru"], [640, 360, "en"]])) for (const ads of [true, false]) {
      const p = await open({ w, h, lang, params: ads ? "&demo=1" : "&demo=0" }), at = `${w}×${h} ${lang}${ads ? "" : " без рекламы"}`; await grow(p, 6);
      const set = (o) => S(p, (o) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet.energy = 0; g.s.energyAt = g.now; g.s.wallet.gems = o.gems; g.s.daily.rewardedEnergy = o.watched; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; });
        if (o.near) g.s.board[g.s.board.findIndex((c) => c.s === 0 && !c.p)].p = { uid: ++g.s.uidSeq, id: "tools.1" }; // Все места заказов заняты, иначе игра добавит свой заказ, и «близким» окажется он.
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k || !o.near ? "tools.5" : "tools.2"], diff: "easy", coins: 7, xp: 3, stars: 1 })); a.refresh(); a.open("energy"); }, o);
      const look = () => S(p, () => { const q = (s) => document.querySelector(".w-energy " + s), all = [...document.querySelectorAll(".w-energy .opt .btn")]; return { goal: q(".goal")?.textContent ?? "", first: all[0]?.className ?? "", ad: q(".btn.ad") ? { off: q(".btn.ad").disabled, why: q(".btn.ad").parentElement.querySelector("small")?.textContent ?? "" } : null, wait: !!all.find((b) => !b.matches(".ad,.gem")), gem: { off: q(".btn.gem").disabled, why: q(".btn.gem").parentElement.querySelector("small")?.textContent ?? "" }, packs: !!q(".packs") }; });
      await set({ gems: 100, watched: 0, near: true }); await p.waitForTimeout(350); let v = await look(), bad = await audit(p, ".win"); await shot(p, `energy-near-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, близкий заказ: ${bad.slice(0, 5).join(" | ")}`); let hid = await folded(p); ok(!hid.length, `${at}, близкий заказ: без прокрутки не видно «${hid.join("», «")}»`);
      ok(/Марк|Mark/.test(v.goal) && /1/.test(v.goal), `${at}: близкий заказ назван: «${v.goal}»`);
      ok(v.wait && !v.gem.off && (ads ? v.ad && !v.ad.off && /\bad\b/.test(v.first) : !v.ad && /cta/.test(v.first)), `${at}: ${ads ? "ролик главный, " : "ролика нет, главный — подождать, "}кристаллы и ожидание на месте: ${JSON.stringify(v)}`);
      await set({ gems: 3, watched: 5, near: false }); await p.waitForTimeout(350); v = await look(); bad = await audit(p, ".win"); await shot(p, `energy-dry-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, всё недоступно: ${bad.slice(0, 5).join(" | ")}`); hid = await folded(p); ok(!hid.length, `${at}, всё недоступно: без прокрутки не видно «${hid.join("», «")}»`);
      ok(!v.goal && /cta/.test(v.first) && v.gem.off && /7/.test(v.gem.why) && (ads ? v.ad?.off && /закончились|No more/.test(v.ad.why) : !v.ad), `${at}: далёкий заказ не назван, недоступное серое и с причиной: ${JSON.stringify(v)}`);
      if (ads) { const b = await rect(p, ".w-energy .btn.ad"); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(300); }
      const g0 = await rect(p, ".w-energy .btn.gem"); await p.mouse.click(g0.x + g0.width / 2, g0.y + g0.height / 2); await p.waitForTimeout(300);
      let s = await state(p); ok(s.wallet.energy === 0 && s.wallet.gems === 3, `${at}: серые кнопки ничего не дают: энергия ${s.wallet.energy}, кристаллы ${s.wallet.gems}`);
      await p.locator(".w-energy .opt .btn.cta").click(); ok(await soon(p, () => document.querySelector(".modal").hidden) && (await state(p)).wallet.energy === 0, `${at}: «Подождать» закрывает окно и ничего не меняет`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
  },
  async screens() {
    // Стоя панель усадьбы занята до низа: под плитками мест нет пустой полосы — ни с картинками на плитках, ни без них.
    for (const [w, h] of (PART.get("screens")?.[0] ?? 1) === 1 ? [[360, 640], [390, 844], [412, 915]] : []) {
      const p = await open({ w, h }); await grow(p, 6); await S(p, () => window.__game.goManor()); await p.waitForSelector(".mpanel .zone"); await still(p, ".mpanel");
      const v = await S(p, () => { const a = window.__game, pn = document.querySelector(".mpanel"), R = (n) => n.getBoundingClientRect(), z = [...pn.querySelectorAll(".zone")].map(R), t = R(pn.querySelector(".task")), f = R(document.querySelector(".frame"));
        return { mode: a.L.mode, under: Math.round(f.bottom - Math.max(...z.map((q) => q.bottom))), between: Math.round(Math.min(...z.map((q) => q.top)) - t.bottom), low: Math.round(Math.min(...z.map((q) => q.height))) }; });
      ok(v.mode === "portrait" && v.under >= 0 && v.under <= 10 && v.between <= 10 && v.low >= 48, `усадьба стоя ${w}×${h}: плитки мест доходят до низа экрана ${JSON.stringify(v)}`); await shot(p, `manor-fill-${w}x${h}`); await p.context().close();
    }
    for (const [w, h, lang] of part("screens", [[360, 640, "ru"], [375, 667, "ru"], [360, 800, "ru"], [375, 812, "en"], [768, 1024, "ru"], [1024, 768, "en"], [1280, 800, "ru"], [1440, 900, "ru"], [1920, 1080, "en"], [2000, 1250, "ru"], [844, 390, "ru"], [740, 360, "ru"], [667, 375, "en"], [640, 360, "ru"], [560, 560, "ru"], [600, 580, "en"], [760, 560, "ru"], [800, 600, "en"], [1440, 900, "en"], [740, 360, "en"]])) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      // Пятый гвоздь обучения к двадцатому ремонту давно потрачен: без него на открытом поле есть свободная клетка под предмет заказа.
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 100, coins: 12345, gems: 999, stars: 3 }; g.s.board.find((c) => c.s === 0 && c.p?.id === "tools.1").p = null; const free = g.s.board.map((c, i) => [c, i]).filter(([c]) => c.s === 0 && !c.p).map(([, i]) => i);
        ["tools.5", "tools.7", "tools.8", "garden.6", "garden.8", "kitchen.5", "kitchen.7", "sea.4", "sea.8", "textile.5", "light.6", "coins.4", "gems.4", "chest:gold"].forEach((id, k) => { if (free[k] !== undefined) g.s.board[free[k]].p = { uid: ++g.s.uidSeq, id }; });
        g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.8", "sea.8", "garden.6"], diff: "hard", coins: 60, xp: 9, stars: 2 }, { id: 902, slot: 1, who: "vera", items: ["kitchen.6", "textile.6"], diff: "medium", coins: 30, xp: 9, stars: 0 }, { id: 903, slot: 2, who: "alice", items: ["tools.5"], diff: "easy", coins: 7, xp: 3, stars: 2 }, { id: 904, slot: 3, who: "vera", items: ["light.6", "tools.5"], diff: "medium", coins: 60, xp: 9, stars: 0, expiresAt: g.now + 9e5 }];
        a.refresh(); a.board.select(free[2]); });
      await p.waitForTimeout(700); let bad = await audit(p, ".frame"); ok(!bad.length, `поле ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `board-${w}x${h}`);
      const over = await S(p, () => [...document.querySelectorAll(".order")].some((o) => { const r = [...o.querySelectorAll(".want")].map((x) => x.getBoundingClientRect()); return r.some((q, i) => i && r[i - 1].right - q.left > 6 && r[i - 1].bottom - q.top > 6); })); ok(!over, `предметы заказа не налезают ${w}×${h}`); const cut = await S(p, () => Math.max(...[...document.querySelectorAll(".order")].flatMap((o) => { const b = o.getBoundingClientRect(), r = o.querySelector(".reward,.go").getBoundingClientRect(); return [...o.querySelectorAll(".want")].map((x) => { const q = x.getBoundingClientRect(); return Math.max(b.top - q.top, q.bottom - r.top); }); }))); ok(cut <= 1, `предметы заказа целиком в карточке ${w}×${h}: ${cut.toFixed(1)}`); ok((await p.locator(".order.ready .word").first().isVisible()), `слово «Доставить» видно ${w}×${h}`);
      for (const kind of ["rest", "bubble", "chest"]) {
        const i = await S(p, (kind) => { const a = window.__game, g = a.g; const k = kind === "rest" ? g.s.board.findIndex((c) => c.p?.id === "gen:toolbox") : g.s.board.findIndex((c) => c.s === 0 && c.p && !c.p.id.startsWith("gen") && c.p.id !== "tools.5"), pc = g.s.board[k].p; if (kind === "rest") { pc.charges = 0; pc.readyAt = g.now + 299000; } else g.s.board[k].p = kind === "bubble" ? { uid: ++g.s.uidSeq, id: "tools.6", bubbleUntil: g.now + 59000 } : { uid: ++g.s.uidSeq, id: "chest:gold", opensAt: g.now + 1.7e6 }; a.refresh(); a.board.select(k); return k; }, kind); await p.waitForTimeout(80);
        const txt = await S(p, () => { const n = document.querySelector(".card .txt small"), b = document.querySelector(".card .txt b"); return { cut: n.scrollWidth - n.clientWidth, w: b.clientWidth, t: n.textContent }; }); ok(txt.cut <= 1 && txt.w > 60 && /\d:\d\d/.test(txt.t), `карточка ${kind} ${w}×${h} ${lang}: ${JSON.stringify(txt)}`); if (w === 360 || w === 844) await shot(p, `card-${kind}-${w}`);
        if (kind === "rest") await S(p, (i) => { const pc = window.__game.g.s.board[i].p; delete pc.readyAt; pc.charges = 40; window.__game.refresh(); }, i);
      }
      await S(p, () => { window.__game.board.select(-1); window.__game.refresh(); });
      ok(await p.locator(".order.ready").count() > 0, "есть готовый заказ"); await S(p, () => { const g = window.__game.g; g.s.orders.pop(); window.__game.refresh(); }); await p.waitForFunction(() => document.querySelectorAll(".order").length === 3, null, { timeout: 5000 * K }); await p.waitForTimeout(100); bad = await audit(p, ".frame"); ok(!bad.length, `три заказа ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(700); bad = await audit(p, ".frame"); ok(!bad.length, `усадьба ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `manor-${w}x${h}`);
      // Места главы: картинками, где под карточкой есть высота, иначе строкой вкладок, и тогда под ней не остаётся пустоты. Плитка нажимается и не пересоздаётся.
      await grow(p, 27); await S(p, () => { const a = window.__game; a.viewZone = "bedroom"; a.drawManor(); document.querySelectorAll(".zone").forEach((n) => { n.mark = 1; }); }); await p.waitForTimeout(120); bad = await audit(p, ".frame"); ok(!bad.length, `усадьба, середина главы ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`);
      const row = await S(p, () => { const f = document.querySelector(".frame"), b = f.getBoundingClientRect(), k = b.width / f.offsetWidth, z = [...document.querySelectorAll(".zone")].map((n) => n.getBoundingClientRect()); return { pics: f.classList.contains("pics"), h: Math.round(Math.min(...z.map((r) => r.height)) / k), gap: Math.round((b.bottom - Math.max(...z.map((r) => r.bottom))) / k), cut: Math.round(Math.max(...[...document.querySelectorAll(".zone")].map((n) => { const s = n.querySelector("span"), a = n.getBoundingClientRect(), q = s.getBoundingClientRect(); return Math.max(s.scrollWidth - s.clientWidth, a.left + 3 - q.left, q.right + 3 - a.right); }))) }; });
      ok(row.gap >= 4 && row.cut <= 0 && (row.pics ? row.h >= 72 : row.h >= 47 && row.gap <= 100), `места главы ${w}×${h}: ${JSON.stringify(row)}`);
      const zoneOn = () => S(p, () => { const z = [...document.querySelectorAll(".zone")]; return [window.__game.viewZone, z.every((n) => n.mark), z.findIndex((n) => n.classList.contains("on")), z.indexOf(document.activeElement)].join(); });
      const turned = (want) => soon(p, (want) => { const z = [...document.querySelectorAll(".zone")]; return [window.__game.viewZone, z.findIndex((n) => n.classList.contains("on"))].join() === want; }, want, 1500);
      await p.locator(".zone").first().click(); await turned("living,0"); ok((await zoneOn()).startsWith("living,true,0"), `плитка места ${w}×${h}: открыто другое место, плитки те же: ${await zoneOn()}`);
      // С клавиатуры: фокус остаётся на нажатой плитке. Щелчком проверять нельзя: Safari фокус на кнопку не ставит.
      await p.locator(".zone").nth(1).focus(); await p.keyboard.press("Enter"); await turned("bedroom,1"); ok(await zoneOn() === "bedroom,true,1,1", `плитка места с клавиатуры ${w}×${h}: ${await zoneOn()}`); if (row.pics) await shot(p, `manor-pics-${w}x${h}`);
      if (w === 375 && h === 667) {
        // Плитки мест не отстают от игры: язык сменился — сменились названия, ремонт сделан — вырос счёт.
        const names = () => S(p, () => [...document.querySelectorAll(".zone>span")].map((n) => n.textContent).join()), count = () => p.locator(".zone small").nth(1).innerText();
        ok(await names() === "Гостиная,Спальня,Библиотека", "места по-русски: " + await names()); await p.locator(".hud .round").click(); await p.waitForTimeout(700); await p.locator(".lang", { hasText: "English" }).click(); await p.keyboard.press("Escape"); await p.waitForTimeout(250); ok(await names() === "Living Room,Bedroom,Library", "места после смены языка: " + await names());
        const was = await count(); await S(p, () => { const a = window.__game, t = a.g.nextTask(); a.g.s.wallet.stars = t.stars; a.g.s.wallet.coins = 9999; a.refresh(); a.drawManor(); }); await p.locator(".repair").click(); await p.waitForFunction(() => !window.__game.manor.playing && window.__game.g.s.manor.done.length === 28, null, { timeout: 9000 * K }); await p.waitForTimeout(150); ok(was === "3/6" && await count() === "4/6", `счёт места после ремонта: ${was} → ${await count()}`);
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  /** Планшет и компьютер: игра лежит карточкой с воздухом вокруг и увеличена, поэтому касания, рука и хранилище считаются с учётом масштаба. */
  async desk() {
    for (const [w, h, mode, dpr] of part("desk", [[1440, 900, "wide"], [2000, 1250, "wide"], [1024, 768, "wide"], [2560, 1440, "wide"], [820, 1180, "portrait"], [1000, 1400, "portrait"], [800, 600, "wide"], [1031, 580, "wide"], [760, 560, "wide"], [1920, 1080, "wide", 1]])) {
      const p = await open({ w, h, dpr }), L = await S(p, () => window.__game.L), f = await rect(p, ".frame"), at = `${w}×${h}`;
      ok(L.mode === mode, `${at}: раскладка ${L.mode}, ждали ${mode}`);
      ok(L.air >= (Math.min(w, h) >= 700 ? 14 : 4) && f.x >= L.air - 1 && f.y >= L.air - 1 && f.x + f.width <= w - L.air + 1 && f.y + f.height <= h - L.air + 1, `${at}: вокруг игры воздух ${L.air} px, фрейм ${Math.round(f.x)},${Math.round(f.y)} ${Math.round(f.width)}×${Math.round(f.height)}`);
      const cell = L.board.cell * L.scale; ok(cell <= 181 && (mode !== "wide" || L.board.h * L.scale >= (h - L.air * 2) * 0.9 || cell > 176 || f.width >= w - L.air * 2 - 8), `${at}: поле занимает высоту окна или игра — всю его ширину, клетка ${cell.toFixed(0)} px`);
      // Побережье по бокам не спорит с игрой: карточка игры заметно светлее обеих полос.
      if (f.x >= 60) { const game = await lum(p, { x: f.x + 8, y: f.y + 8, width: f.width - 16, height: f.height - 16 }), left = await lum(p, { x: 0, y: 0, width: f.x - 4, height: h }), right = await lum(p, { x: f.x + f.width + 4, y: 0, width: w - f.x - f.width - 4, height: h }); ok(game - Math.max(left, right) >= 0.15, `${at}: яркость игры ${game.toFixed(2)}, побережья ${left.toFixed(2)} и ${right.toFixed(2)}`); }
      // Просторные колонки (заказы списком, плитка усадьбы) — только когда им хватает ширины; в тесном окне они как на телефоне на боку.
      const roomy = await S(p, () => document.body.classList.contains("desk")); ok(roomy === (mode === "wide" && L.orders.w >= 190), `${at}: просторные колонки ${roomy} при ширине колонки ${L.orders.w}`);
      const tight = await audit(p, ".frame"); ok(!tight.length, `${at}: ${tight.slice(0, 5).join(" | ")}`); await shot(p, `desk-${w}x${h}`);
      const sharp = await S(p, () => { const c = document.querySelector(".stage"), r = c.getBoundingClientRect(); return c.width / r.width; }); ok(sharp >= 0.99, `${at}: холст не мутнее экрана: ${sharp.toFixed(2)} точки на пиксель`);
      // Предмет на клетке рисуется не крупнее, чем он есть в атласе (с запасом на 40 %): на крупной клетке атлас берётся вдвое больше.
      const art = await S(p, () => window.__game.st.items.json.cell), px = cell * await S(p, () => devicePixelRatio), need = px * 0.9; ok(art * 0.9 * 1.4 >= need, `${at}: атлас ${art} px на клетку в ${need.toFixed(0)} точек`); ok((art === 320) === (px > 200), `${at}: крупный атлас только для крупной клетки (${art})`);
      const side = await S(p, () => { const n = document.querySelector(".scenery .l"), cs = getComputedStyle(n), r = n.getBoundingClientRect(); return { img: cs.backgroundImage, left: r.left, right: r.right, h: r.height }; });
      ok(/side_l/.test(side.img) && side.left <= 0 && side.right >= f.x && Math.abs(side.h - h) < 1, `${at}: картина слева закрывает полосу до игры: ${JSON.stringify(side).slice(0, 160)}`);
      // Побережье не мутнее экрана: растянутая больше чем в 1,4 раза картина после старта сменяется копией вдвое крупнее, а где хватает обычной — лишнего не качаем.
      const wide = await S(p, () => innerHeight * devicePixelRatio / 1531), thick = f.x >= 80; await p.waitForFunction(() => window.__game.late, null, { timeout: 6000 * K }); await p.waitForTimeout(100);
      const coast = await S(p, () => ({ twice: /side_l2x/.test(getComputedStyle(document.querySelector(".scenery .l")).backgroundImage), got: performance.getEntriesByType("resource").filter((r) => /2x\.webp/.test(r.name) && /\/bg\//.test(r.name)).length }));
      ok(coast.twice === (thick && wide > 1.4) && !coast.got === !coast.twice, `${at}: побережье растянуто в ${wide.toFixed(2)} раза, полоса ${Math.round(f.x)} px, крупная копия ${coast.twice ? "стоит" : "не нужна"}, скачано ${coast.got}`);
      for (let i = 0; i < 3; i++) { await drag(p, ...(await S(p, () => window.__game.g.hint()))); await p.waitForTimeout(150); }
      ok((await state(p)).stats.merges === 3, `${at}: три слияния мышью, получилось ${(await state(p)).stats.merges}`);
      await tap(p, await gen(p)); await p.waitForTimeout(300); ok((await state(p)).wallet.energy < 100, `${at}: нажатие на ящик тратит энергию`);
      // Рука обучения стоит на готовом заказе: холст и вёрстка сходятся и при увеличении.
      await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 6000 * K }).catch(() => {}); await p.waitForTimeout(250);
      const off = await S(p, () => { const a = window.__game, hd = a.board.hand, fr = document.querySelector(".frame").getBoundingClientRect(), n = document.querySelector(".order.ready"), z = a.L.scale; if (!n || !hd.visible) return -1; const b = n.getBoundingClientRect(); return Math.hypot(hd.x * z + fr.left - b.x - b.width / 2, hd.y * z + fr.top - b.y - b.height / 2) / z; });
      ok(off >= 0 && off < 14, `${at}: рука на готовом заказе, промах ${off.toFixed(1)} px`); await shot(p, `desk-${w}x${h}`);
      await grow(p, 20); await p.reload(); await p.waitForFunction(() => window.__game?.hud); await p.waitForTimeout(500); await endTalk(p);
      // Выбранный предмет: картинка, «Убрать» и «Продать» целиком в карточке; в просторной колонке у хранилища и магазина видны подписи.
      const spot = await S(p, () => { const a = window.__game, g = a.g, id = ["sea.2", "garden.2", "tools.2", "textile.2"].find((x) => !g.s.orders.some((o) => o.items.includes(x))), i = g.s.board.findIndex((c) => c.s === 0 && !c.p?.id.startsWith("gen")); g.s.board[i].p = { uid: ++g.s.uidSeq, id }; a.refresh(); return i; });
      await p.waitForTimeout(150); await tap(p, spot); await p.waitForTimeout(200);
      const card = await S(p, () => { const c = document.querySelector(".card"), b = c.getBoundingClientRect(), wide = (n) => { if (!n?.checkVisibility()) return 0; const r = n.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1 ? Math.round(r.width) : -1; }, [store, sell] = c.querySelectorAll(".mini"), tag = (s) => { const n = document.querySelector(s + " span"); return !!n?.checkVisibility() && n.getBoundingClientRect().width > 20; };
        return { pic: wide(c.querySelector(".pic")), store: wide(store), roomy: !!store?.matches(".roomy"), sell: wide(sell), names: tag(".n-storage") && tag(".n-shop") }; });
      // Просторные колонки заняты сверху донизу: три заказа, карточка предмета и усадьба не оставляют пустого места больше 8 % высоты.
      if (roomy) { await S(p, () => { const a = window.__game; a.g.s.orders = [["vera", ["tools.3"]], ["mark", ["garden.2", "tools.4"]], ["vera", ["sea.2", "garden.3", "tools.2"]]].map(([who, items], k) => ({ id: 951 + k, slot: k, who, items, diff: "easy", coins: 12, xp: 3, stars: 1 })); a.refresh(); }); await p.waitForTimeout(500);
        const hole = await S(p, () => { const L = window.__game.L, z = L.scale, y0 = document.querySelector(".frame").getBoundingClientRect().top, of = (r, sel) => { const top = y0 + r.y * z, end = top + r.h * z; let at = top, big = 0; for (const b of [...document.querySelectorAll(sel)].map((n) => n.getBoundingClientRect()).sort((a, b) => a.top - b.top)) { big = Math.max(big, b.top - at); at = Math.max(at, b.bottom); } return Math.round(Math.max(big, end - at) / (r.h * z) * 100); }, w = [...document.querySelectorAll(".order .want")].map((n) => n.getBoundingClientRect().height / z); return { left: of(L.orders, ".order"), right: of(L.bottom, ".card,.nav"), want: Math.round(Math.min(...w)), who: Math.round(document.querySelector(".order .who").getBoundingClientRect().height / z) }; });
        const cut = await audit(p, ".orders"); ok(hole.left <= 8 && hole.right <= 8 && hole.want >= 38 && hole.who >= 80 && !cut.length, `${at}: пустого в колонках слева ${hole.left} %, справа ${hole.right} %, портрет ${hole.who}, самый мелкий предмет заказа ${hole.want}: ${cut.slice(0, 3).join(" | ")}`); await shot(p, `desk-full-${w}x${h}`); }
      ok(card.pic >= (roomy ? 48 : 36) && card.roomy && card.store >= 44 && card.sell >= 44 && card.names === roomy, `${at}: карточка предмета — картинка, «Убрать», «Продать», подписи хранилища и магазина ${roomy ? "видны" : "скрыты"}: ${JSON.stringify(card)}`); await shot(p, `desk-card-${w}x${h}`);
      const kept = (await state(p)).storage.items.length; await p.locator(".card .mini.roomy").click(); await p.waitForTimeout(500); ok((await state(p)).storage.items.length === kept + 1, `${at}: «Убрать» кладёт предмет в хранилище`);
      // Предмет бросают на кнопку хранилища.
      const it = await S(p, () => { const g = window.__game.g; return g.s.board.findIndex((c, i) => c.s === 0 && c.p && g.canStore(i)); });
      if (it >= 0) { const A = await pos(p, it), b = await rect(p, ".n-storage"), n0 = (await state(p)).storage.items.length; await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7, { steps: 8 }); await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(500); ok((await state(p)).storage.items.length === n0 + 1, `${at}: предмет лёг в хранилище`); } else ok(false, `${at}: нет предмета, который можно убрать`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(800); const bad = await audit(p, ".frame"); ok(!bad.length, `${at} усадьба: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `desk-manor-${w}x${h}`);
      // Картинка места не мутнее сцены: крупная (1254 px) берётся там, где сцена на экране больше девятисот точек, и только там.
      const zpx = await S(p, () => window.__game.manor.texNew.source.pixelWidth), dots = L.scene.w * L.scale * await S(p, () => devicePixelRatio); ok((zpx === 1254) === (dots > 900), `${at}: картинка места ${zpx} px на сцену в ${dots.toFixed(0)} точек`);
      if (zpx === 1254 && w === 2560) {
        // Крупные картинки не копятся: после обхода всех мест в памяти не больше трёх, а место на экране цело.
        const walk = await S(p, async (zs) => { const a = window.__game, m = a.manor; for (const z of [...zs, zs[0]]) { await m.show(z, a.g.s.manor.done); await new Promise((r) => setTimeout(r, 60)); }
          return { zones: zs.length, kept: m.cache.size, px: m.texNew.source.pixelWidth, alive: !m.texNew.source.destroyed && !!m.texNew.source.resource, zone: m.zone }; }, ZONES.map((z) => z.id));
        ok(walk.zones === 9 && walk.kept <= 6 && walk.px === 1254 && walk.alive && walk.zone === "porch", `${at}: обход мест ${JSON.stringify(walk)}`); await p.waitForTimeout(300); await shot(p, `desk-manor-walk-${w}x${h}`);
      }
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
  },
  /** Пустой генератор и пузырь: цифры таймера на самом предмете, в карточке сразу оба способа и цена, которая падает со временем. */
  async timers() {
    /** Цифры таймеров на холсте: текст, размер букв и насколько плашка вылезла за свою клетку. */
    const clocksOf = (p) => S(p, () => { const a = window.__game, b = a.board; return Object.fromEntries([...b.views.values()].filter((v) => v.clock).map((v) => { const r = v.timer.getBounds(), q = b.global(v.index), c = b.cell / 2; return [v.index, { text: v.clock.text, size: v.clock.style.fontSize, out: Math.max(q.x - c - r.minX, r.maxX - q.x - c, q.y - c - r.minY, r.maxY - q.y - c), shown: v.timer.visible && v.visible && v.alpha > 0.9 }]; })); });
    const fine = (c, re) => !!c && re.test(c.text) && c.size >= 14 && c.out <= 1 && c.shown;
    /** Карточка: подпись и кнопки — размер, не вылезли ли из карточки и фрейма, не закрыты ли. */
    const cardOf = (p) => S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), c = document.querySelector(".card").getBoundingClientRect(); return { name: document.querySelector(".card .txt b")?.textContent ?? "", sub: document.querySelector(".card .txt small")?.textContent ?? "", btns: [...document.querySelectorAll(".card .mini")].map((b) => { const r = b.getBoundingClientRect(); return { cls: b.className, text: b.textContent, ok: r.width >= 43.5 && r.height >= 43.5 && r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; }) }; });
    for (const [w, h, lang, ads] of [[360, 640, "ru", true], [360, 640, "en", true], [640, 360, "ru", true], [640, 360, "en", true], [360, 640, "ru", false]]) {
      const p = await open({ w, h, lang, params: ads ? "" : "&demo=0" }), at = `${w}×${h} ${lang}${ads ? "" : " без рекламы"}`, ru = lang === "ru"; await grow(p, 6);
      const sent = []; p.on("console", (m) => { const x = m.text(); if (x.startsWith("[analytics]")) sent.push(x.split(" ")[1]); });
      // На поле ящик с двумя зарядами и сарай, который уже отдыхает и вернётся раньше ящика. Одноразовая подсказка о том, чем
      // заняться, пока ящик отдыхает, уже была (её проверяет сценарий rest): здесь — обычное сообщение о ближайшем ящике.
      const at0 = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 50, coins: 0, gems: 20, stars: 0 }; if (!g.s.ftue.tips.includes("rest")) g.s.ftue.tips.push("rest");
        g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [["tools.4", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
        const box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0), shed = free.at(-1);
        Object.assign(g.s.board[box].p, { charges: 2, lvl: 1 }); delete g.s.board[box].p.readyAt; delete g.s.board[box].p.adUsed;
        g.s.board[shed].p = { uid: ++g.s.uidSeq, id: "gen:shed", charges: 0, readyAt: g.now + 125000 };
        // С 0.4.0 игра отвечает на пустой ящик по-разному: делать нечего совсем — окно «Генераторы отдыхают», есть что соединить
        // или сдать — совет (их проверяет rest). Здесь нужно третье, сообщение о ближайшем ящике: на поле лежит монета, которую
        // можно собрать (дело есть, совета нет), а из ящика выходят гвоздь и молоток — не пара.
        g.s.board[free.at(-2)].p = { uid: ++g.s.uidSeq, id: "coins.1" };
        { const draw = g.rng.weighted.bind(g.rng); let n = 0; g.rng.weighted = (list) => (n < 2 ? list[n++] : draw(list)); }
        a.board.select(-1); a.refresh(); return { box, shed }; });
      const clocks = () => clocksOf(p), card = () => cardOf(p);
      const pass = (ms) => S(p, (ms) => { const a = window.__game; a.offset += ms; a.g.tick(); a.refresh(); }, ms);
      await tap(p, at0.box); await p.waitForTimeout(300); await tap(p, at0.box);
      let s = await state(p); ok(s.board[at0.box].p.readyAt > 0 && s.wallet.energy === 48, `${at}: ящик опустел после двух нажатий`);
      // Опустел последний: подсказка называет того, кто вернётся первым, и время.
      const said = await p.waitForFunction((src) => { const t = document.querySelector(".toast:not(.out)")?.textContent ?? ""; return new RegExp(src).test(t) ? t : ""; }, ru ? "Сарай.*новые предметы через 2:0\\d" : "Shed.*new items in 2:0\\d", { timeout: 4000 * K, polling: 16 }).then((h) => h.jsonValue(), () => ""); ok((ru ? /Сарай.*новые предметы через 2:0\d/ : /Shed.*new items in 2:0\d/).test(said), `${at}: подсказка про ближайший генератор: «${said}»`);
      await p.waitForFunction(([box, shed]) => { const b = window.__game.board, one = (i) => { const v = [...b.views.values()].find((x) => x.index === i); if (!v?.clock || !v.timer?.visible || v.alpha <= 0.9) return false; const r = v.timer.getBounds(), q = b.global(i), c = b.cell / 2; return Math.max(q.x - c - r.minX, r.maxX - q.x - c, q.y - c - r.minY, r.maxY - q.y - c) <= 1 && /^(8:00|7:5\d|2:0\d)$/.test(v.clock.text); }; return one(box) && one(shed); }, [at0.box, at0.shed], { timeout: 8000 * K }).catch(() => {});
      let c = await clocks(); ok(fine(c[at0.box], /^(8:00|7:5\d)$/) && fine(c[at0.shed], /^2:0\d$/), `${at}: на пустых генераторах цифры таймера: ${JSON.stringify(c)}`);
      let v = await card(), bad = await audit(p, ".bottom"); await shot(p, `timers-gen-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, карточка пустого генератора: ${bad.slice(0, 5).join(" | ")}`);
      const adB = () => v.btns.find((b) => /\bad\b/.test(b.cls)), gemB = () => v.btns.find((b) => /\bgem\b/.test(b.cls));
      ok(/(8:00|7:5\d)/.test(v.sub) && gemB()?.ok && /3$/.test(gemB().text) && (ads ? adB()?.ok : !adB()) && v.btns.length === (ads ? 2 : 1), `${at}: в карточке срок и сразу ${ads ? "ролик и кристаллы" : "кристаллы, ролика нет"}: ${JSON.stringify(v)}`);
      // Время идёт: сарай вернулся, цена за кристаллы падает вместе с остатком.
      await pass(130000); await p.waitForTimeout(250); c = await clocks(); v = await card(); s = await state(p);
      ok(!c[at0.shed] && s.board[at0.shed].p.charges > 0 && fine(c[at0.box], /^5:[45]\d$/) && /2$/.test(gemB().text), `${at}: через 130 с сарай готов, ускорение ящика стоит 2: ${JSON.stringify([c, v.btns])}`);
      await pass(200000); await p.waitForTimeout(250); v = await card(); ok(/1$/.test(gemB().text) && /2:[23]\d/.test(v.sub), `${at}: ещё через 200 с цена 1: ${JSON.stringify(v)}`);
      if (ads && w === 360 && ru) {
        // Ролик ускоряет один раз за цикл: после него в карточке остаются только кристаллы.
        await p.locator(".card .mini.ad").click(); await p.waitForTimeout(3700); s = await state(p); c = await clocks();
        ok(!s.board[at0.box].p.readyAt && s.board[at0.box].p.charges === 40 && !c[at0.box], `${at}: досмотренный ролик вернул заряды и убрал таймер`);
        await S(p, (i) => { const a = window.__game; a.g.s.board[i].p.charges = 1; a.refresh(); }, at0.box); await tap(p, at0.box); await p.waitForTimeout(500);
      } else await S(p, (i) => { const a = window.__game; a.g.s.board[i].p.adUsed = true; a.refresh(); }, at0.box);
      await p.waitForTimeout(200); v = await card(); ok(!adB() && gemB()?.ok && v.btns.length === 1, `${at}: ролик в этом цикле уже был — остаются кристаллы: ${JSON.stringify(v.btns)}`);
      // Таймер идёт, а кнопка остаётся той же самой: фокус с неё не уходит, и щелчок не попадает в уже снятую.
      const was = v.sub; await S(p, () => { const b = (window.__mini = document.querySelector(".card .mini.gem")); b.focus({ focusVisible: false }); }); await soon(p, (was) => document.querySelector(".card .txt small").textContent !== was, was, 1500); await p.waitForTimeout(1100); const kept = await S(p, () => ({ same: document.querySelector(".card .mini.gem") === window.__mini, focus: document.activeElement === window.__mini, sub: document.querySelector(".card .txt small").textContent })); ok(kept.same && kept.focus && kept.sub !== was, `${at}: время на карточке идёт («${was}» → «${kept.sub}»), кнопка та же, фокус на ней: ${JSON.stringify(kept)}`);
      const price = Number(/(\d+)$/.exec(gemB().text)[1]), had = (await state(p)).wallet.gems; await p.waitForTimeout(750); await p.locator(".card .mini.gem").click(); await p.waitForTimeout(300); s = await state(p);
      ok(s.wallet.gems === had - price && !s.board[at0.box].p.readyAt && s.board[at0.box].p.charges === 40, `${at}: ускорение за кристаллы списало ${price} и вернуло заряды (было ${had}, стало ${s.wallet.gems})`);
      // Пузырь: цифры на нём самом, в карточке оба способа сразу, без окна.
      const bub = await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "tools.5", bubbleUntil: g.now + 60000 }; a.board.select(-1); a.refresh(); return i; });
      await p.waitForTimeout(250); c = await clocks(); ok(fine(c[bub], /^(1:00|0:5\d)$/), `${at}: на пузыре идёт таймер: ${JSON.stringify(c[bub])}`);
      await tap(p, bub); await p.waitForTimeout(250); v = await card(); bad = await audit(p, ".bottom"); await shot(p, `timers-bubble-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, карточка пузыря: ${bad.slice(0, 5).join(" | ")}`);
      ok(/0:5\d|1:00/.test(v.sub) && gemB()?.ok && /9$/.test(gemB().text) && (ads ? adB()?.ok : !adB()) && v.btns.length === (ads ? 2 : 1) && !(await S(p, () => window.__game.win.isOpen)), `${at}: у пузыря сразу ${ads ? "ролик и кристаллы" : "кристаллы"}, окна нет: ${JSON.stringify(v)}`);
      await pass(61000); await p.waitForTimeout(300); s = await state(p); c = await clocks(); ok(s.board[bub].p?.id === "coins.1" && !c[bub], `${at}: через минуту пузырь лопнул, таймер исчез`);
      // Самые длинные таймеры игры — пять знаков: пляжная сумка 15 минут, золотой сундук 30. Плашка остаётся в своей клетке.
      const long = await S(p, () => { const a = window.__game, g = a.g, free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0), bag = free[0], chest = free[1];
        g.s.board[bag].p = { uid: ++g.s.uidSeq, id: "gen:beach", charges: 0, readyAt: g.now + 899500 }; g.s.board[chest].p = { uid: ++g.s.uidSeq, id: "chest:gold", opensAt: g.now + 1799500 }; a.refresh(); return { bag, chest }; });
      await p.waitForTimeout(250); c = await clocks(); await shot(p, `timers-long-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(fine(c[long.bag], /^1[45]:\d\d$/) && fine(c[long.chest], /^(29|30):\d\d$/), `${at}: пятизначные таймеры не мельче 14 px и не шире клетки: ${JSON.stringify([c[long.bag], c[long.chest]])}`);
      console.log(`  ${at}: клетка ${await S(p, () => window.__game.board.cell.toFixed(1))} px, пятизначные плашки не доходят до края клетки на ${[c[long.bag], c[long.chest]].map((x) => (-x.out).toFixed(1)).join(" и ")} px`);
      await S(p, (long) => { const a = window.__game; a.g.s.board[long.bag].p = null; a.g.s.board[long.chest].p = null; a.refresh(); }, long);
      // Настоящее слияние: пузырь встаёт рядом с результатом, но не вплотную к предмету, который ждёт заказ.
      const born = await S(p, () => { const a = window.__game, g = a.g, b = g.s.board; let hit = null; const off = g.on((e) => { if (e.t === "bubble") hit = e.index; });
        const at = b.findIndex((c, i) => i % 7 > 0 && i % 7 < 6 && [0, -1, 1, -7, 7, -8, -6, 6, 8].every((d) => b[i + d]?.s === 0 && !b[i + d].p)); let tries = 0;
        for (; at >= 0 && tries < 600 && hit === null; tries++) { b[at].p = { uid: ++g.s.uidSeq, id: "tools.3" }; b[at - 1].p = { uid: ++g.s.uidSeq, id: "tools.3" }; g.drop(at - 1, at); if (hit === null) b[at].p = null; }
        off(); a.board.select(-1); a.refresh(); return { at, hit, tries }; });
      await p.waitForTimeout(700); c = await clocks(); for (let k = 0; K > 1 && k < 30 && !(c[born.hit]?.out <= 1); k++) { await p.waitForTimeout(200); c = await clocks(); } await shot(p, `timers-born-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(born.hit !== null && [-8, -6, 6, 8].includes(born.hit - born.at) && fine(c[born.hit], /^(1:00|0:5\d)$/), `${at}: пузырь рядом с результатом слияния, но не вплотную к нему, и с таймером: ${JSON.stringify(born)} ${JSON.stringify(c[born.hit])}`);
      // Выкуп за кристаллы: предмет остаётся на поле, пузырь и таймер исчезают. Судьба пузырей уходит в аналитику.
      await S(p, () => { const a = window.__game; a.g.s.wallet.gems = 30; a.cardLock = 0; }); await tap(p, born.hit); await p.waitForTimeout(250); await p.locator(".card .mini.gem").click(); await p.waitForTimeout(250); s = await state(p); c = await clocks();
      ok(s.board[born.hit].p?.id === "tools.4" && !s.board[born.hit].p.bubbleUntil && s.wallet.gems === 24 && !c[born.hit], `${at}: пузырь выкуплен за 6 кристаллов, таймера нет: ${JSON.stringify(s.board[born.hit].p)}, ${s.wallet.gems}`);
      ok(["bubble_offer", "bubble_pop", "bubble_buy"].every((n) => sent.includes(n)), `${at}: появление, выкуп и хлопок пузыря ушли в аналитику: ${[...new Set(sent)].join(", ")}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
    // Другие экраны из списка приёмки: таймеры на предметах и карточка пустого генератора, когда рядом ещё и «Вернуть».
    for (const [w, h] of [[375, 667], [375, 812], [740, 360], [1440, 900]]) {
      // Один из экранов — с системной настройкой «меньше движения»: таймеры и карточка от движения не зависят.
      const calm = h === 667, ctx = calm ? await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: "reduce", locale: "ru-RU" }) : undefined;
      const p = await open({ w, h, ctx }), at = `${w}×${h}${calm ? " меньше движения" : ""}`; await grow(p, 6);
      ok((await S(p, () => window.__game.reduced)) === calm, `${at}: настройка движения ${calm ? "включена" : "выключена"}`);
      const q = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 50, coins: 0, gems: 20, stars: 0 }; g.s.orders = [];
        g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
        const box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0), [bub, chest, junk] = [free[0], free.at(-1), free[3]], put = (i, id, x = {}) => { g.s.board[i].p = { uid: ++g.s.uidSeq, id, ...x }; };
        Object.assign(g.s.board[box].p, { charges: 0, readyAt: g.now + 479500 }); put(bub, "tools.5", { bubbleUntil: g.now + 59500 }); put(chest, "chest:gold", { opensAt: g.now + 1799500 }); put(junk, "sea.3");
        // На поле монета, которую можно собрать: иначе делать нечего совсем, и по нажатию на пустой ящик игра с 0.4.0 открывает
        // окно «Генераторы отдыхают» поверх карточки (его проверяет rest), а здесь проверяется сама карточка.
        put(free[5], "coins.1");
        a.board.select(-1); a.refresh(); g.sell(junk); return { box, bub, chest, cell: a.board.cell }; });
      await p.waitForTimeout(250); await tap(p, q.box); await p.waitForTimeout(300);
      const c = await clocksOf(p), v = await cardOf(p), bad = await audit(p, ".bottom"); await shot(p, `timers-more-${w}x${h}`);
      ok(fine(c[q.box], /^(8:00|7:5\d)$/) && fine(c[q.bub], /^(1:00|0:5\d)$/) && fine(c[q.chest], /^(29|30):\d\d$/), `${at} (клетка ${q.cell.toFixed(0)} px): таймеры на генераторе, пузыре и сундуке: ${JSON.stringify(c)}`);
      ok(v.btns.length === 3 && v.btns.every((x) => x.ok) && /undo/.test(v.btns[2].cls) && /7:5\d|8:00/.test(v.sub), `${at}: ролик, кристаллы и «Вернуть» целиком в карточке: ${JSON.stringify(v)}`);
      ok(!bad.length, `${at}, карточка пустого генератора с «Вернуть»: ${bad.slice(0, 5).join(" | ")}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
  },
  /** Место на поле: подсказка сначала про хранилище, цена ячейки видна до покупки, вопрос перед продажей нужного заказу, «Вернуть» все пять секунд. */
  async room() {
    for (const [w, h, lang] of part("room", [[360, 640, "ru"], [360, 640, "en"], [640, 360, "ru"], [640, 360, "en"]])) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, ru = lang === "ru"; await grow(p, 6);
      const sent = []; p.on("console", (m) => { const x = m.text(); if (x.startsWith("[analytics]")) sent.push(x.split(" ")[1]); });
      const SELL = ru ? "Продать" : "Sell", gi = await gen(p);
      /** Кнопки карточки не слушают 0,7 с после нажатия (защита от двойного касания, её проверяет abuse и вопрос ниже). Здесь её не ждём, а снимаем. */
      const unlock = () => S(p, () => { window.__game.cardLock = window.__game.undoLock = window.__game.ghosts.at = 0; });
      /** Чистое поле с известными заказами: Марк ждёт tools.4. fill — занять все свободные клетки. */
      const board = (fill) => S(p, (fill) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet = { energy: 50, coins: 49, gems: 0, stars: 0 };
        g.s.board.forEach((c, i) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; if (fill && c.s === 0 && !c.p) c.p = { uid: ++g.s.uidSeq, id: ["sea.3", "sea.5", "kitchen.4"][i % 3] }; });
        const box = g.s.board.find((c) => c.p?.id === "gen:toolbox").p; Object.assign(box, { charges: 30 }); delete box.readyAt; delete box.adUsed;
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [["tools.4", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
        g.s.storage = { slots: 5, items: [] }; a.board.select(-1); a.refresh(); return g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0); }, fill);
      const place = (i, id, extra = {}) => S(p, ([i, id, extra]) => { const a = window.__game, g = a.g; g.s.board[i].p = { uid: ++g.s.uidSeq, id, ...extra }; a.refresh(); }, [i, id, extra]);
      const toast = (src) => p.waitForFunction((src) => { const t = document.querySelector(".toast:not(.out)")?.textContent ?? ""; return src && !new RegExp(src).test(t) ? "" : t; }, src, { timeout: 4000 * K, polling: 16 }).then((h) => h.jsonValue(), () => "");
      /** Кнопки карточки: размер, внутри карточки и фрейма, не закрыты и не налезают друг на друга. */
      const card = () => S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), c = document.querySelector(".card").getBoundingClientRect(), all = [...document.querySelectorAll(".card .mini")].map((b) => ({ b, r: b.getBoundingClientRect() }));
        return { name: document.querySelector(".card .txt b")?.textContent ?? "", sub: document.querySelector(".card .txt small")?.textContent ?? "", left: window.__game.g.undoLeft, btns: all.map(({ b, r }) => ({ cls: b.className, text: b.textContent, w: Math.round(r.width), h: Math.round(r.height),
          ok: r.width >= 43.5 && r.height >= 43.5 && r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && all.every((o) => o.b === b || o.r.right <= r.left + 1 || o.r.left >= r.right - 1 || o.r.bottom <= r.top + 1 || o.r.top >= r.bottom - 1) })) }; });
      const undo = (v) => v.btns.find((b) => /\bundo\b/.test(b.cls)), press = async (sel, text) => { await p.locator(sel, text ? { hasText: text } : undefined).first().click(); await p.waitForTimeout(160); };
      // 1. Поле заполнено: сначала совет про хранилище, про продажу — только когда в нём нет места.
      await board(true); await tap(p, gi); let said = await toast(ru ? "Поле заполнено.*хранилищ" : "board is full.*storage");
      ok((ru ? /Поле заполнено.*хранилищ/ : /board is full.*storage/).test(said) && !/Продайте|Sell/.test(said), `${at}: полное поле, в хранилище есть место — совет про хранилище: «${said}»`);
      let bad = await audit(p, ".toasts"); ok(!bad.length, `${at}, подсказка: ${bad.join(" | ")}`); await shot(p, `room-full-${w}-${lang}`);
      await S(p, () => { const a = window.__game, g = a.g; g.s.storage.items = Array.from({ length: g.s.storage.slots }, () => ({ uid: ++g.s.uidSeq, id: "sea.2" })); a.refresh(); }); await tap(p, gi); said = await toast(ru ? "хранилище заполнены.*Продайте" : "storage are full.*Sell");
      ok((ru ? /хранилище заполнены.*Продайте/ : /storage are full.*Sell/).test(said), `${at}: хранилище тоже заполнено — совет продать: «${said}»`); ok((await state(p)).wallet.energy === 50, `${at}: полное поле энергию не тратит`);
      // 2. Окно хранилища: цена следующей ячейки и её валюта видны до покупки.
      await S(p, () => { const a = window.__game; a.g.s.storage.items = []; a.refresh(); }); await press(".n-storage"); await p.waitForTimeout(350);
      const buy = () => S(p, () => { const b = document.querySelector(".w-storage .slot-buy"); return b ? { text: b.textContent, cls: b.className, icon: !!b.querySelector(".ic")?.getBoundingClientRect().width, off: b.disabled } : null; });
      let b = await buy(); bad = await audit(p, ".win"); await shot(p, `room-storage-${w}-${lang}`);
      ok(!bad.length, `${at}, окно хранилища: ${bad.slice(0, 5).join(" | ")}`);
      ok(b && /50$/.test(b.text) && /\bcoin\b/.test(b.cls) && b.icon, `${at}: до покупки видно, что ячейка стоит 50 монет: ${JSON.stringify(b)}`);
      await press(".w-storage .slot-buy"); let s = await state(p); ok(s.storage.slots === 5 && s.wallet.coins === 49 && (ru ? /Не хватает монет/ : /Not enough coins/).test(await toast(ru ? "Не хватает монет" : "Not enough coins")), `${at}: монет не хватает — ячейка не куплена, причина названа`);
      await S(p, () => { const a = window.__game; a.g.s.wallet.coins = 50; a.win.refresh(); }); await p.waitForTimeout(650); await press(".w-storage .slot-buy"); s = await state(p); await p.waitForTimeout(650); b = await buy();
      ok(s.storage.slots === 6 && s.wallet.coins === 0 && /80$/.test(b.text), `${at}: за 50 монет куплена одна ячейка, следующая стоит 80: ${s.storage.slots}, ${s.wallet.coins}, ${JSON.stringify(b)}`);
      await S(p, () => { const a = window.__game; a.g.s.storage.slots = 12; a.win.refresh(); }); await p.waitForTimeout(120); b = await buy(); ok(b && /20$/.test(b.text) && /\bgem\b/.test(b.cls) && b.icon, `${at}: дальние ячейки — за кристаллы, это видно: ${JSON.stringify(b)}`);
      await S(p, () => { const a = window.__game; a.g.s.storage.slots = 20; a.win.refresh(); }); await p.waitForTimeout(120); ok(!(await buy()) && (ru ? /Все ячейки открыты/ : /All slots are open/).test(await p.locator(".w-storage").innerText()), `${at}: все ячейки открыты — кнопки покупки нет`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      // 3. Предмет ждёт заказ: карточка говорит об этом, «Продать» сначала переспрашивает.
      const free = await board(false), A = free[0], B = free[1], C = free[2], D = free[3]; await S(p, () => { window.__game.g.s.wallet.coins = 0; });
      await place(A, "tools.4"); await place(B, "sea.3"); await p.waitForTimeout(120); await tap(p, A); await p.waitForTimeout(200); let v = await card();
      ok((ru ? /Для заказа/ : /For an order/).test(v.sub), `${at}: карточка предупреждает, что предмет нужен заказу: «${v.sub}»`);
      const sellAt = await rect(p, ".card .mini:not(.roomy):not(.undo)"); await tapTwice(p, sellAt.x + sellAt.width / 2, sellAt.y + sellAt.height / 2, 150, 0, false); await p.waitForTimeout(200);
      s = await state(p); v = await card(); bad = await audit(p, ".bottom"); await shot(p, `room-ask-${w}-${lang}`);
      ok(s.board[A].p?.id === "tools.4" && s.wallet.coins === 0, `${at}: двойное нажатие «Продать» нужный заказу предмет не продаёт`);
      ok(!bad.length, `${at}, вопрос про продажу: ${bad.slice(0, 5).join(" | ")}`);
      ok((ru ? /Продать\?/ : /Sell it\?/).test(v.sub) && v.btns.length === 2 && v.btns.every((x) => x.ok) && /keep/.test(v.btns[0].cls) && /sure/.test(v.btns[1].cls) && /5$/.test(v.btns[1].text), `${at}: карточка переспрашивает, два ответа видны целиком: ${JSON.stringify(v)}`);
      await unlock(); await press(".card .mini.keep"); s = await state(p); v = await card(); ok(s.board[A].p?.id === "tools.4" && !v.btns.some((x) => /sure/.test(x.cls)), `${at}: «Оставить» возвращает обычную карточку, предмет на месте`);
      // Пока висит вопрос, заказ ушёл (сдан или сменился): вопрос снимается сам.
      await unlock(); await press(".card .mini", SELL); const sure = () => p.locator(".card .mini.sure").count(), asked = await sure();
      await S(p, () => { const a = window.__game, g = a.g; window.__orders = g.s.orders; g.s.orders = g.s.orders.filter((o) => !o.items.includes("tools.4")); a.refresh(); }); await p.waitForTimeout(80); const gone = !(await sure());
      await S(p, () => { const a = window.__game; a.g.s.orders = window.__orders; a.refresh(); }); await p.waitForTimeout(80);
      ok(asked && gone && !(await sure()), `${at}: заказ ушёл — вопрос про продажу снят и сам не возвращается: ${asked}, ${gone}`);
      await unlock(); await press(".card .mini", SELL); await unlock(); await press(".card .mini.sure"); s = await state(p); v = await card();
      ok(!s.board[A].p && s.wallet.coins === 5 && undo(v)?.ok, `${at}: после подтверждения предмет продан, «Вернуть» на месте: ${JSON.stringify(v.btns)}`);
      await unlock(); await press(".card .mini.undo"); s = await state(p); ok(s.board[A].p?.id === "tools.4" && s.wallet.coins === 0, `${at}: проданное с подтверждением тоже возвращается`);
      ok(sent.filter((n) => n === "sell_needed").length === 1 && sent.filter((n) => n === "sell_warn").length === 3, `${at}: в аналитике три вопроса и одна продажа нужного: ${sent.filter((n) => /^sell_/.test(n)).join(", ")}`);
      // Второй такой же на поле — один из двух лишний: продаётся без вопросов.
      await place(C, "tools.4"); await unlock(); await tap(p, C); await p.waitForTimeout(200); v = await card(); ok(!(ru ? /заказ/ : /order/).test(v.sub), `${at}: лишний такой же предмет не помечен как нужный: «${v.sub}»`);
      await press(".card .mini", SELL); s = await state(p); ok(!s.board[C].p && s.wallet.coins === 5, `${at}: лишний продаётся сразу`);
      // 4. «Вернуть» видно все пять секунд, не мельче 44 px, что бы ни было выбрано.
      const sellJunk = async () => { await place(B, "sea.3"); await unlock(); await tap(p, B); await p.waitForTimeout(150); await press(".card .mini", SELL); };
      // По настоящим часам — на двух экранах; на остальных часы игры переводятся вперёд.
      const real = (w === 360) === ru, wait = (ms) => real ? p.waitForTimeout(ms) : S(p, (ms) => { const a = window.__game; a.offset += ms; a.g.tick(); a.refresh(); }, ms);
      await sellJunk(); const seen = []; for (const ms of [0, 1500, 1500, 1200]) { await wait(ms); v = await card(); seen.push({ left: v.left, undo: undo(v) ?? null }); }
      if (!real) await wait(900);
      ok(seen[0].left > 4000 && seen.every((x) => x.left < 400 || x.undo?.ok), `${at}: «Вернуть» на месте, пока идёт время: ${JSON.stringify(seen)}`);
      await p.waitForFunction(() => !window.__game.g.undoLeft && !document.querySelector(".card .undo"), null, { timeout: 4000 * K }).then(() => ok(true), () => ok(false, `${at}: через пять секунд «Вернуть» не исчезло`));
      const kinds = { "обычный предмет": () => place(C, "sea.6"), "нужный заказу, вопрос": async () => { await tap(p, A); await p.waitForTimeout(120); await press(".card .mini", SELL); }, "пустой генератор": () => place(C, "gen:shed", { charges: 0, readyAt: Date.now() + 500000 }), "пузырь": () => place(C, "tools.5", { bubbleUntil: Date.now() + 59000 }), "сундук с таймером": () => place(C, "chest:gold", { opensAt: Date.now() + 1.7e6 }) };
      for (const [kind, prep] of Object.entries(kinds)) {
        await S(p, (C) => { const a = window.__game; a.g.s.board[C].p = null; a.refresh(); }, C); await sellJunk(); await S(p, () => { const u = window.__game.g.undoState; if (u) u.until += 8000; window.__game.refresh(); }); // здесь важны размеры, пять секунд проверены выше
        await unlock(); await prep(); if (!/вопрос/.test(kind)) { await p.waitForTimeout(100); await tap(p, C); } await p.waitForTimeout(250); v = await card();
        ok(v.left > 1500 && undo(v)?.ok && v.btns.filter((x) => x.w).every((x) => x.ok) && v.btns.filter((x) => x.w).length >= 2, `${at}: выбран ${kind} — «Вернуть» видно целиком, кнопки не налезают: ${JSON.stringify(v)}`); await shot(p, `room-undo-${Object.keys(kinds).indexOf(kind)}-${w}-${lang}`);
        bad = await audit(p, ".bottom"); ok(!bad.length, `${at}, ${kind} и «Вернуть»: ${bad.slice(0, 5).join(" | ")}`);
      }
      // «До следующего действия»: слияние снимает отмену сразу.
      await S(p, (C) => { const a = window.__game; a.g.s.board[C].p = null; a.refresh(); }, C); await place(C, "sea.2"); await place(D, "sea.2"); await sellJunk(); v = await card(); ok(!!undo(v), `${at}: после продажи есть «Вернуть»`);
      await drag(p, C, D); await p.waitForTimeout(300); v = await card(); s = await state(p); ok(s.board[D].p?.id === "sea.3" && !v.left && !undo(v), `${at}: после слияния «Вернуть» исчезло: ${JSON.stringify(v.btns)}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
  },
  async undo() {
    // «Вернуть» стоит на месте всё время отмены: карточка не сужается под пальцем, на месте кнопки не появляется магазин.
    for (const [w, h, lang] of part("undo", [[360, 640, "ru"], [375, 812, "ru"], [360, 640, "en"], [640, 360, "ru"]])) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, SELL = lang === "ru" ? "Продать" : "Sell", tall = h > w; await grow(p, 6);
      /** Чистое поле: Марк ждёт tools.4. На поле она, четыре лишних предмета и ящик. Задания дня выполнены: их награда не мешает считать монеты. */
      const [A, B, C, D, E] = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 50, coins: 0, gems: 20, stars: 0 }; for (const t of g.s.daily.tasks) t.done = true;
        g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
        g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.4"], diff: "easy", coins: 7, xp: 3, stars: 1 }];
        const free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0).slice(0, 5);
        ["tools.4", "sea.3", "sea.5", "sea.6", "garden.2"].forEach((id, k) => { g.s.board[free[k]].p = { uid: ++g.s.uidSeq, id }; }); a.board.select(-1); a.refresh(); return free; });
      await p.waitForTimeout(200);
      const press = async (sel, text) => { await p.locator(sel, text ? { hasText: text } : undefined).first().click(); await p.waitForTimeout(60); };
      /** Где стоит «Вернуть», видны ли хранилище с магазином, широка ли карточка. */
      const look = () => S(p, () => { const r = (q) => { const b = document.querySelector(q)?.getBoundingClientRect(); return b?.width ? { l: Math.round(b.left), r: Math.round(b.right), x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, a = window.__game;
        return { undo: r(".card .mini.undo"), nav: !!r(".n-storage") && !!r(".n-shop"), wide: document.querySelector(".bottom").classList.contains("focus"), left: a.g.undoLeft, open: a.win.isOpen, coins: a.g.s.wallet.coins }; });
      /** Все места, где кнопка побывала за ms миллисекунд. */
      const watch = async (ms) => { const seen = new Set(), t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await look(); seen.add(v.undo ? `${v.undo.l}–${v.undo.r}` : "нет"); await p.waitForTimeout(40); } return [...seen]; };
      /** Нажатие в точку через ms после того, как «Вернуть» исчезло. Отсчёт и замер идут внутри страницы: занятая машина их не растянет. Отдаёт, во что попало, где в этот миг «Продать» и виден ли магазин. */
      const lateTap = (q, ms) => S(p, ([q, ms, SELL]) => { window.__late = new Promise((done) => { const wait = () => { if (document.querySelector(".card .mini.undo")) return void requestAnimationFrame(wait); setTimeout(() => {
        const n = document.elementFromPoint(q.x, q.y), b = n?.closest("button") ?? n, r = [...document.querySelectorAll(".card .mini")].find((x) => x.textContent.startsWith(SELL))?.getBoundingClientRect();
        const out = { hit: String(b?.className ?? ""), sell: r?.width ? `${Math.round(r.left)}–${Math.round(r.right)}` : "нет", nav: !!document.querySelector(".n-shop")?.getBoundingClientRect().width }; b?.click(); done(out); }, ms); }; wait(); }); }, [q, ms, SELL]);
      const sellAt = () => S(p, (SELL) => { const r = [...document.querySelectorAll(".card .mini")].find((x) => x.textContent.startsWith(SELL))?.getBoundingClientRect(); return r?.width ? { l: Math.round(r.left), r: Math.round(r.right), x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }, SELL);
      /** Проверка не прошла и открылось окно или пропал предмет: закрываем и ставим предмет заново, чтобы остальные проверки тоже отработали. */
      const mend = async (i, id) => { if ((await look()).open) { await p.keyboard.press("Escape"); await p.waitForTimeout(350); } await S(p, ([i, id]) => { const a = window.__game; if (a.g.s.board[i].p?.id !== id) { a.g.s.board[i].p = { uid: ++a.g.s.uidSeq, id }; a.refresh(); } }, [i, id]); };
      /** Время отмены выходит: на одном экране ждём по настоящим часам, на остальных переводим часы игры. */
      const expire = async () => { if (w === 360 && lang === "ru") await p.waitForFunction(() => !document.querySelector(".card .mini.undo"), null, { timeout: 9000 * K }); else await S(p, () => { const a = window.__game; a.offset += 6000; a.g.tick(); a.refresh(); }); return S(p, () => window.__late); };
      // 1. Продажа нужного заказу, с подтверждением: кнопка встаёт один раз; нажатие туда, где игрок её увидел, возвращает предмет.
      await tap(p, A); await p.waitForTimeout(150); await press(".card .mini", SELL); await p.waitForTimeout(750); // защита от двойного касания проходит сама
      await press(".card .mini.sure"); let u = (await look()).undo, seen = await watch(1300); await shot(p, `undo-sure-${w}-${lang}`);
      ok(!!u && seen.length === 1, `${at}: после подтверждённой продажи «Вернуть» стоит на месте: ${seen.join(" → ")}`);
      await p.mouse.click(u.x, u.y); await p.waitForTimeout(250); let s = await state(p), v = await look();
      ok(s.board[A].p?.id === "tools.4" && v.coins === 0 && !v.open, `${at}: нажатие туда, где «Вернуть» появилось, возвращает предмет: на клетке ${s.board[A].p?.id ?? "пусто"}, окно ${v.open ? "открылось" : "закрыто"}`);
      // 2. Вторая продажа подряд: то же самое.
      await mend(A, "tools.4"); await p.waitForTimeout(800); await tap(p, B); await p.waitForTimeout(120); await press(".card .mini", SELL); await tap(p, C); await p.waitForTimeout(120); await press(".card .mini", SELL);
      u = (await look()).undo; seen = await watch(1300); ok(!!u && seen.length === 1, `${at}: после второй продажи подряд «Вернуть» стоит на месте: ${seen.join(" → ")}`);
      await p.mouse.click(u.x, u.y); await p.waitForTimeout(250); s = await state(p); v = await look();
      ok(s.board[C].p?.id === "sea.5" && !s.board[B].p && !v.open, `${at}: после второй продажи нажатие на то же место возвращает второй предмет: на клетке ${s.board[C].p?.id ?? "пусто"}, окно ${v.open ? "открылось" : "закрыто"}`);
      // 3. Три продажи подряд с паузами: хранилище и магазин уходят один раз и не мелькают, карточка не меняет ширину туда-сюда.
      await mend(C, "sea.5"); await p.waitForTimeout(900); ok(!(await look()).wide, `${at}: отмена использована — карточка снова обычной ширины`);
      await S(p, () => { window.__flips = []; const b = document.querySelector(".bottom"); new MutationObserver(() => { const f = b.classList.contains("focus"); if ((window.__flips.at(-1) ?? false) !== f) window.__flips.push(f); }).observe(b, { attributes: true, attributeFilter: ["class"] }); });
      /** Две кнопки стоят на одном месте: нажатие в середину одной попадает в другую. */
      const same = (a, b) => !!a && !!b && a.x > b.l && a.x < b.r && b.x > a.l && b.x < a.r, span = (a) => a ? `${a.l}–${a.r}` : "нет";
      const stood = [];
      for (const i of [C, D, E]) { await tap(p, i); await p.waitForTimeout(120); const arrow = (await look()).undo; await press(".card .mini", SELL); await p.waitForTimeout(800); stood.push(arrow, (await look()).undo); }
      const flips = await S(p, () => window.__flips); u = stood[5]; await shot(p, `undo-row-${w}-${lang}`);
      ok(flips.length <= 1 && !flips.includes(false), `${at}: три продажи подряд — карточка расширилась не больше одного раза и не сужалась: ${JSON.stringify(flips)}`);
      ok(span(stood[3]) === span(stood[5]) && same(stood[2], stood[3]) && same(stood[4], stood[5]) && same(stood[4], stood[3]), `${at}: «Вернуть» после второй и третьей продажи на одном месте, стрелка возврата там же: ${stood.map(span).join(", ")}`);
      // 4. Время вышло, пока выбран другой предмет: место «Вернуть» 0,7 с пустует, «Продать» рядом не переезжает. Нажатие через 0,12 с ничего не продаёт и не открывает магазин.
      await S(p, (B) => { const a = window.__game; a.g.s.board[B].p = { uid: ++a.g.s.uidSeq, id: "sea.2" }; a.refresh(); }, B); await p.waitForTimeout(100); await tap(p, B); await p.waitForTimeout(150);
      v = await look(); ok(same(v.undo, u) && v.left > 0, `${at}: выбран другой предмет — стрелка возврата там же, где стояло «Вернуть»: ${span(v.undo)} и ${span(u)}`);
      const had = v.coins, stay = await sellAt(); await lateTap(v.undo, 120); let hit = await expire(); await shot(p, `undo-late-${w}-${lang}`); await p.waitForTimeout(150); s = await state(p); v = await look();
      ok(s.board[B].p?.id === "sea.2" && v.coins === had && !v.open && !/\bnav\b|\bmini\b/.test(hit.hit), `${at}: время вышло, нажатие через 0,12 с на место «Вернуть» попадает в пустое место: «${hit.hit}», окно ${v.open ? "открылось" : "закрыто"}, монет ${v.coins}`);
      ok(!!stay && hit.sell === `${stay.l}–${stay.r}`, `${at}: «Продать» в этот миг стоит где стояла, а не на месте «Вернуть»: ${hit.sell} и ${stay?.l}–${stay?.r}`);
      ok(!tall || !hit.nav, `${at}: и магазин ещё не встал на место кнопки`);
      await mend(B, "sea.2"); await p.waitForTimeout(900); v = await look(); ok(!v.wide && v.nav && await p.locator(".card .mini", { hasText: SELL }).isVisible(), `${at}: через секунду карточка обычной ширины, хранилище и магазин на месте`);
      // 5. То же после продажи с подтверждением, когда ничего не выбрано: кнопка стояла на месте магазина.
      await tap(p, A); await p.waitForTimeout(150); await press(".card .mini", SELL); await p.waitForTimeout(750); await press(".card .mini.sure"); u = (await look()).undo; ok(!!u && (await look()).coins === had + 5, `${at}: нужный заказу продан с подтверждением`);
      await p.waitForTimeout(800); await lateTap(u, 120); hit = await expire(); await p.waitForTimeout(150); v = await look(); s = await state(p); // 0,8 с: защита самого нажатия «Продать» уже прошла
      ok(!s.board[A].p && v.coins === had + 5 && !v.open && !/\bnav\b/.test(hit.hit) && (!tall || !hit.nav), `${at}: время вышло, нажатие через 0,12 с туда, где стояло «Вернуть», не открывает магазин: попало в «${hit.hit}»`);
      await mend(B, "sea.2"); await p.waitForTimeout(900); v = await look(); ok(!v.wide && v.nav && !v.undo, `${at}: через секунду хранилище и магазин вернулись`);
      // 6. Соседняя кнопка в эти 0,7 с работает: она не сдвигалась, глушить её незачем. Продаём, выбираем другой предмет, ждём — и сразу жмём его «Продать».
      await tap(p, B); await p.waitForTimeout(120); await press(".card .mini", SELL); await mend(C, "sea.5"); await p.waitForTimeout(100); await tap(p, C); await p.waitForTimeout(150);
      const mine = await sellAt(), was = (await look()).coins; await lateTap(mine, 120); hit = await expire(); await p.waitForTimeout(150); s = await state(p); v = await look();
      ok(/\bmini\b/.test(hit.hit) && !s.board[C].p && v.coins === was + 8 && !!v.undo, `${at}: время прошлой отмены вышло — «Продать» выбранного предмета срабатывает с первого нажатия: попало в «${hit.hit}», монет ${v.coins} при ${was}`);
      await p.waitForTimeout(800); ok(same((await look()).undo, v.undo), `${at}: и новое «Вернуть» стоит на месте`);
      // 7. Предмет потянули и отпустили на месте: карточка сразу такая же, как до касания, а не меняется сама со следующей секундой.
      await mend(D, "sea.6"); await mend(E, "garden.2"); await p.waitForTimeout(100); await tap(p, E); await p.waitForTimeout(120); await press(".card .mini", SELL); if (K > 1) await S(p, () => { window.__game.g.undoState.until += 5000; }); await tap(p, D); await p.waitForTimeout(150); // на медленном сервере шаги ниже дольше пяти секунд
      const before = (await look()).undo, q = await pos(p, D); await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 24, q.y - 24, { steps: 3 }); await p.waitForTimeout(120); await p.mouse.move(q.x, q.y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(120);
      seen = await watch(1200); s = await state(p); v = await look();
      ok(s.board[D].p?.id === "sea.6" && v.left > 0 && seen.length === 1 && seen[0] === span(before), `${at}: предмет потянули и вернули — стрелка возврата сразу на прежнем месте и сама не переезжает: ${seen.join(" → ")} при ${span(before)}, отмене осталось ${v.left} мс`);
      // 8. Вопрос о продаже ушёл сам (заказ сдан или сменился): 0,7 с карточка не сужается и не слушает нажатия — на месте «Оставить» не оказывается ни «Убрать», ни хранилище.
      await S(p, () => { const a = window.__game; a.offset += 6000; a.g.tick(); a.refresh(); }); await mend(A, "tools.4"); await p.waitForTimeout(800); await tap(p, A); await p.waitForTimeout(150); await press(".card .mini", SELL); await p.waitForTimeout(750);
      const keep = await S(p, () => { const r = document.querySelector(".card .mini.keep")?.getBoundingClientRect(); return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }), kept = (await state(p)).storage.items.length; ok(!!keep, `${at}: игра переспросила про продажу нужного заказу`);
      const gone = await S(p, (q) => new Promise((done) => { const a = window.__game; a.g.s.orders = []; a.refresh(); setTimeout(() => { const n = document.elementFromPoint(q.x, q.y), b = n?.closest("button") ?? n; b?.click(); done(String(b?.className ?? "")); }, 120); }), keep ?? { x: 0, y: 0 });
      await p.waitForTimeout(200); s = await state(p); v = await look();
      ok(s.board[A].p?.id === "tools.4" && s.storage.items.length === kept && !v.open && !/\bnav\b/.test(gone), `${at}: заказ ушёл, нажатие через 0,12 с на место «Оставить» ничего не убирает, не продаёт и не открывает: попало в «${gone}», на клетке ${s.board[A].p?.id ?? "пусто"}, в хранилище ${s.storage.items.length}, окно ${v.open ? "открылось" : "закрыто"}`);
      const bad = await audit(p, ".bottom"); ok(!bad.length, `${at}, нижняя панель: ${bad.slice(0, 5).join(" | ")}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
  },
  async finale() {
    const p = await open(); await grow(p, 53); await S(p, () => { const g = window.__game.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch3.end"); g.s.wallet.stars = 9; return window.__game.goManor(); }); await p.waitForTimeout(500);
    await p.locator(".repair").click(); await p.waitForTimeout(1600); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K });
    for (let i = 0; i < 12 && !(await p.locator(".dialog.tbc").count()); i++) { await p.locator(".dialog button").click(); await p.waitForTimeout(120); }
    ok(await p.locator(".dialog.tbc").isVisible(), "финал главы 3 показан"); await shot(p, "finale"); await endTalk(p); await p.waitForTimeout(400); ok((await state(p)).manor.done.length === 54, "54 ремонта"); await shot(p, "all-done");
    await S(p, () => window.__game.goBoard()); await p.waitForTimeout(400); ok((await state(p)).orders.length >= 3, "после финала заказы продолжаются");
    // Календарь после финала идёт по кругу: сегодня взяты все семь, завтра неделя начинается с первого дня.
    const week = async (day) => { await S(p, (day) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet.energy = 0; g.s.calendar = { claimed: 7, lastDay: day ?? g.s.daily.day }; a.open("calendar"); }, day); await p.waitForTimeout(400); return look(); }, look = () => S(p, () => { const d = [...document.querySelectorAll(".days .day")]; return `взято ${d.filter((x) => x.classList.contains("got")).length}, сегодня ${d.findIndex((x) => x.classList.contains("today")) + 1}, ${document.querySelector(".days ~ *").textContent}`; });
    const full = await week(null); ok(full === "взято 7, сегодня 0, Следующий подарок завтра", "неделя взята: " + full); const next = await week("2000-01-01"); ok(next === "взято 0, сегодня 1, Забрать", "следующий день: " + next);
    await p.locator(".days ~ .cta").click(); await p.waitForTimeout(400); const first = await look(); ok(first === "взято 1, сегодня 0, Следующий подарок завтра" && (await state(p)).calendar.claimed === 1, "первый подарок новой недели: " + first); await S(p, () => window.__game.win.close()); await p.waitForTimeout(400);
    // Ночная сцена главы 1.
    await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "ch1.end"); void a.goManor().then(() => a.playScenes()); }); await p.waitForSelector(".dialog.night", { timeout: 4000 * K }); await p.waitForTimeout(500); await shot(p, "night"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  /** После финала: гости за огоньки, гонка заказов, награды альбома, вступление один раз, старое сохранение. */
  async after() {
    const mine = part("after", ["ход", [360, 640, "ru"], [640, 360, "ru"], "гонка", [375, 667, "en"], [1440, 900, "ru"], "альбом", [740, 360, "en"], [768, 1024, "en"], "старое", [800, 600, "ru"], [1920, 1080, "en"]]);
    const events = (p, name) => S(p, (n) => window.__analytics.filter((e) => e.name === n).length, name);
    /** Какие значки из списка видны внутри элемента. */
    const icons = (p, sel) => S(p, (sel) => { const ui = window.__game.st.ui, at = (n) => { const x = document.createElement("i"); x.style.cssText = ui.css(n); return x.style.backgroundPosition; }, all = Object.fromEntries(["star", "lights", "flag", "cup", "rosette"].map((n) => [at(n), n])); return [...document.querySelectorAll(sel + " .ic")].filter((x) => x.checkVisibility()).map((x) => all[x.style.backgroundPosition]).filter(Boolean); }, sel);
    const twice = async (p, sel) => { const b = await rect(p, sel); await p.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(250); };
    const run = (p, o = {}) => S(p, (o) => { const a = window.__game, g = a.g, N = g.now, H = 3600e3; if (a.win.isOpen) a.win.close(); g.s.race = { n: o.n ?? 3, startAt: N - 20 * H, endAt: N + (o.left ?? 28 * H), nextAt: N + (o.next ?? 76 * H), par: 10, points: o.points ?? 12, rivals: [["bosun", 14], ["gull", 11], ["skipper", 9], ["shell", 6]].map(([id, pts]) => ({ id, power: 0.6, lead: 2, pts: o.rivals ?? pts })), claimed: false }; a.queue.length = 0; a.toastQueue.length = 0; a.refresh(); }, o);
    /** Срочный заказ в худшем виде, обычный и готовый: награда не обрезана, время не закрывает ни её, ни лицо, ни предметы. */
    const urgent = async (p, at) => { for (const [items, diff, coins, lights] of [[["sea.4"], "easy", 24, 1], [["light.5", "garden.6"], "medium", 60, 2], [["tools.8", "textile.7", "sea.8"], "hard", 120, 3]]) for (const ready of [false, true]) {
      const m = await S(p, async ([items, diff, coins, lights, ready]) => { const a = window.__game, g = a.g, all = ["tools.8", "textile.7", "sea.8", "sea.4", "light.5", "garden.6"]; for (const c of g.s.board) if (c.s === 0 && all.includes(c.p?.id)) c.p = null; if (ready) for (const id of items) g.s.board.find((c) => c.s === 0 && !c.p?.id.startsWith("gen") && !items.includes(c.p?.id)).p = { uid: ++g.s.uidSeq, id };
        g.s.orders = [["easy", ["tools.3"], 9, 1], ["medium", ["sea.6", "kitchen.5"], 28, 2], ["hard", ["garden.7", "light.6"], 55, 3]].map(([diff, items, coins, lights], k) => ({ id: 901 + k, slot: k, who: ["vera", "mark", "boris"][k], items, diff, coins, xp: 3, stars: 0, lights })).concat({ id: ++g.s.uidSeq, slot: 3, who: "mark", items, diff, coins, xp: 3, stars: 0, lights, expiresAt: g.now + 1743e3 }); a.queue.length = 0; a.refresh();
        for (let i = 0; i < 2; i++) { await new Promise((r) => requestAnimationFrame(r)); for (const x of document.getAnimations()) try { x.finish(); } catch { x.cancel(); } }
        const c = document.querySelector(".order.bonus:not([inert])"), box = c.getBoundingClientRect(), z = box.width / c.offsetWidth, row = c.querySelector(".reward,.go"), rg = document.createRange(); rg.selectNodeContents(row); const r = rg.getBoundingClientRect(), t = c.querySelector(".ttl"), tr = t.getBoundingClientRect(), who = c.querySelector(".who"), hit = (n) => { const b = n.getBoundingClientRect(); return Math.max(0, Math.min(tr.right, b.right) - Math.max(tr.left, b.left)) * Math.max(0, Math.min(tr.bottom, b.bottom) - Math.max(tr.top, b.top)) / (b.width * b.height || 1); };
        return { edge: Math.min(r.left - box.left, box.right - r.right) / z, row: Math.max(0, Math.min(tr.right, r.right) - Math.max(tr.left, r.left)) * Math.max(0, Math.min(tr.bottom, r.bottom) - Math.max(tr.top, r.top)), items: Math.max(...[...c.querySelectorAll(".want")].map(hit)), who: who.checkVisibility() ? hit(who) : 0, time: t.textContent, inside: Math.min(tr.left - box.left, box.right - tr.right, tr.top - box.top, box.bottom - tr.bottom) / z }; }, [items, diff, coins, lights, ready]);
      ok(m.edge >= 1 && m.row === 0 && m.items <= 0.2 && m.who <= 0.15 && m.inside >= 1 && /^29:0\d$/.test(m.time), `${at}, срочный заказ на ${items.length}${ready ? ", готов" : ""}: до края ${m.edge.toFixed(1)}, время закрывает предмет на ${Math.round(m.items * 100)} %, лицо на ${Math.round(m.who * 100)} %, награду на ${m.row.toFixed(0)}`); } };
    /** Чистая усадьба после финала: заказы гостей по одному предмету, вступление уже видели. */
    const finished = async (p, o = {}) => { await grow(p, 54); await S(p, (o) => { const a = window.__game, g = a.g; g.s.story.seen.push("guests"); Object.assign(g.s.wallet, { energy: 50, coins: 100, gems: 10, stars: 0, lights: 0 }, o.wallet); g.s.guests.level = o.level ?? 0; g.s.collection.claimed = g.s.collection.found.slice(); a.queue.length = 0; a.toastQueue.length = 0; a.toasts.replaceChildren(); a.refresh(); }, o); await p.waitForTimeout(700); };

    if (mine.includes("ход")) {
      const p = await open(); await grow(p, 3); await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(350);
      ok(!(await p.locator(".race,.w-tasks .next").count()) && !(await p.locator(".level.racing").count()), "до конца главы 1 гонки на экране нет"); await S(p, () => window.__game.win.close());
      // Карточки с наградой-звездой лежат на панели, когда игрок делает последний ремонт.
      await grow(p, 53); await S(p, () => { const a = window.__game, g = a.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch3.end"); g.s.race.nextAt = g.now + 9e8; g.s.race.claimed = true; g.s.wallet.stars = 9; g.s.wallet.lights = 0;
        g.s.orders = ["easy", "medium", "hard"].map((diff, k) => ({ id: 901 + k, slot: k, who: "vera", items: [["tools.5", "tools.6", "tools.7"][k]], diff, coins: 7, xp: 3, stars: 1 })); a.queue.length = 0; a.refresh(); return a.goManor(); }); await p.waitForTimeout(500); await until(async () => (await p.locator(".orders .order").count()) === 3); // прежние карточки ушли
      ok((await icons(p, ".orders .order")).join() === "star,star,star" && (await icons(p, ".purse")).join() === "star", "до финала заказы платят звёздами");
      await p.locator(".repair").click(); await p.waitForTimeout(1600); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K });
      // Карточка встаёт под тем же пальцем, которым листали разговор: быстрые повторные касания её не закрывают, иначе вступление пропало бы навсегда.
      const cards = [], early = [], quick = () => S(p, async () => { const d = document.querySelector(".dialog"), at = () => d.querySelector("button"); let seen = null; at().click(); for (const ms of [0, 90, 210]) { await new Promise((r) => setTimeout(r, ms)); if (!d.hidden && d.classList.contains("tbc")) seen ??= +getComputedStyle(at()).opacity; at().click(); } return seen; });
      for (let i = 0; i < 14 && (await p.locator(".dialog").isVisible()); i++) { if (await p.locator(".dialog.tbc").count()) { const card = await p.locator(".dialog .end").innerText(); cards.push(card); await p.waitForTimeout(1100 * K); await shot(p, "after-card-" + cards.length); } const seen = await quick(); if (seen !== null) early.push(seen); await p.waitForTimeout(60); }
      ok(early.join() === "0,0", "кнопка каждой карточки появляется позже самой карточки: " + early.join());
      ok(cards.length === 2 && /Продолжение следует/.test(cards[0]) && /принимает гостей/.test(cards[1]), "после последнего ремонта две карточки: конец главы и гости: " + JSON.stringify(cards));
      await p.waitForTimeout(400); let s = await state(p); ok(s.manor.done.length === 54 && s.story.seen.includes("guests"), "54 ремонта, вступление отмечено");
      ok(/Гостеприимство: 0/.test(await p.locator(".guests").innerText()) && /3\/8/.test(await p.locator(".guests").innerText()) && (await icons(p, ".purse")).join() === "lights" && s.wallet.stars === 0, "на месте задачи — гости: уровень 0, три оставшиеся звезды стали огоньками 3/8, в шапке фонарь"); await shot(p, "after-manor");
      await p.locator(".guests .btn").click(); await p.waitForTimeout(450); s = await state(p);
      ok((await icons(p, ".orders .order")).join() === "lights,lights,lights" && s.orders.map((o) => o.lights).join() === "1,2,3" && s.orders.every((o) => !o.stars), "заказы, что уже были на панели, сразу обещают огоньки: " + JSON.stringify(await icons(p, ".orders .order"))); await shot(p, "after-board");
      const count = () => p.locator(".n-manor .stars").innerText(); ok((await count()).trim() === "3/8", "на кнопке усадьбы огоньки до уровня: " + (await count()));
      // Трудный заказ: три огонька долетают до счётчика на кнопке, и только тогда меняется число.
      await S(p, () => { const a = window.__game, g = a.g; g.s.board[g.s.board.findIndex((c) => c.s === 0 && !c.p?.id.startsWith("gen"))].p = { uid: ++g.s.uidSeq, id: "tools.7" }; a.refresh(); }); await p.waitForTimeout(200); await p.locator(".order.ready").click(); const soon = (await count()).trim(); await p.waitForTimeout(1500 * K); s = await state(p);
      ok(s.wallet.lights === 6 && s.wallet.stars === 0 && soon === "3/8" && (await count()).trim() === "6/8", `заказ дал 3 огонька, число сменилось, когда они долетели: ${soon} → ${await count()}`);
      // Хватает на два уровня: двойное нажатие берёт один, следующее — второй.
      await S(p, () => { const a = window.__game; a.g.s.wallet.lights = 19; a.g.s.wallet.energy = 50; a.g.s.wallet.coins = 100; a.refresh(); }); ok(await p.locator(".n-manor.ready").count(), "хватает огоньков — кнопка усадьбы зовёт"); await p.locator(".n-manor").click(); await p.waitForTimeout(500);
      await twice(p, ".welcome"); s = await state(p); ok(s.guests.level === 1 && s.wallet.lights === 11 && s.wallet.energy >= 80 && s.wallet.energy <= 81 && s.wallet.coins === 100, `двойное нажатие — один уровень и одна награда: уровень ${s.guests.level}, огоньков ${s.wallet.lights}, энергия ${s.wallet.energy}`);
      await p.waitForTimeout(700); await twice(p, ".welcome"); s = await state(p); ok(s.guests.level === 2 && s.wallet.lights === 1 && s.wallet.coins === 250 && (await S(p, () => window.__game.screen)) === "manor", `второй уровень: монет ${s.wallet.coins}; второе нажатие не увело на поле, хотя кнопка стала «К заказам»`);
      ok(/Гостеприимство: 2/.test(await p.locator(".guests").innerText()) && /1\/12/.test(await p.locator(".guests").innerText()), "карточка показывает новый уровень и новую цену"); await shot(p, "after-level");
      ok((await events(p, "guests_open")) === 1 && (await events(p, "guests_level")) === 2, "события аналитики: гости открыты один раз, уровней два");
      // Энергия награды не помещается: огоньки не списаны, игра просит сначала потратить. Место появилось — та же награда выдана целиком.
      await S(p, () => { const a = window.__game; a.g.s.guests.level = 4; a.g.s.wallet.lights = 20; a.g.s.wallet.energy = 171; a.toasts.replaceChildren(); a.refresh(); a.drawManor(); }); await p.waitForTimeout(700); await p.locator(".welcome").click(); s = await state(p);
      ok(s.guests.level === 4 && s.wallet.lights === 20 && s.wallet.energy === 171 && /Потратьте часть энергии/.test(await p.locator(".toasts").innerText()), `50 энергии к 171 не помещаются: огоньки целы (${s.wallet.lights}), уровень прежний, сказано почему`);
      await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 150; a.refresh(); }); await p.locator(".welcome").click(); s = await state(p); ok(s.guests.level === 5 && s.wallet.lights === 4 && s.wallet.energy === 200, `место есть — награда целиком: энергия ${s.wallet.energy}`);
      // После финала звезда за задания дня приходит огоньком, и окно обещает именно его.
      await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(350); ok((await icons(p, ".w-tasks .miles")).join() === "lights", "награды за задания дня обещают огонёк, а не звезду: " + (await icons(p, ".w-tasks .miles")).join()); await S(p, () => window.__game.win.close());
      ok(!p.errors.length, "ход: ошибки " + p.errors.slice(0, 3).join(" | ")); await p.context().close();
    }

    if (mine.includes("гонка")) for (const calm of [false, true]) {
      const ctx = calm ? await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, reducedMotion: "reduce", locale: "ru-RU" }) : undefined, p = await open({ ctx }), at = calm ? "гонка, меньше движения" : "гонка"; await finished(p); await run(p); const began = await events(p, "race_start");
      ok((await icons(p, ".level")).join() === "flag", at + ": на кружке уровня флажок"); await p.locator(".level").click(); await p.waitForTimeout(400);
      // Окно перерисовывается каждую секунду, поэтому строки ищем и читаем одним разом.
      const table = () => S(p, () => [...document.querySelectorAll(".race li")].map((n) => n.innerText.replace(/\s+/g, " ").trim())); let rows = await table();
      ok(rows.length === 5 && /^1 Боцман 14 12/.test(rows[0]) && /^2 Вы 12 6/.test(rows[1]) && (await p.locator(".race li.me").innerText()).includes("Вы"), at + ": пять строк, свои очки выделены: " + JSON.stringify(rows)); ok(!/игрок|онлайн|соперник/i.test(await p.locator(".race").innerText()), at + ": не выдаёт соседей за живых игроков"); await shot(p, calm ? "after-race-calm" : "after-race");
      // Последний час: время в открытом окне идёт по секундам.
      await run(p, { left: 1800e3 }); await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(200); const clock = () => p.locator(".race .left").innerText(), t0 = await clock(); await p.waitForTimeout(2300); const t1 = await clock(); ok(/^\s*(30:00|29:5\d)\s*$/.test(t0) && t1 !== t0, `${at}: время в открытом окне идёт: ${t0} → ${t1}`);
      // Время вышло при открытом окне: таблица сама становится итогом, награда — один раз.
      await run(p, { left: 1200 }); await S(p, () => window.__game.open("tasks")); await p.waitForSelector(".race .btn", { timeout: 5000 * K }); let s = await state(p); const gems = s.wallet.gems, chests = s.board.filter((c) => c.p?.id.startsWith("chest")).length + s.pending.length;
      await p.waitForSelector(".level.dotted", { timeout: 1500 * K }).catch(() => {});
      ok(/Гонка окончена/.test(await p.locator(".race").innerText()) && /Ваше место: 2/.test(await p.locator(".race").innerText()) && (await p.locator(".level.dotted").count()) === 1, at + ": итог виден без перезахода, на кружке уровня точка"); await shot(p, calm ? "after-race-over-calm" : "after-race-over");
      await S(p, () => { window.__game.win.close(); window.__game.open("menu"); }); await p.waitForTimeout(350); ok(await p.locator(".tiles button:nth-child(2) .dot").count(), at + ": итог ждёт — в меню точка у «Заданий»"); await p.locator(".tiles button").nth(1).click(); await p.waitForTimeout(400);
      await twice(p, ".race .btn"); s = await state(p); ok(s.wallet.gems === gems + 6 && s.board.filter((c) => c.p?.id.startsWith("chest")).length + s.pending.length === chests + 1 && s.race.claimed, `${at}: двойное нажатие — одна награда за второе место: кристаллы ${gems} → ${s.wallet.gems}`);
      ok(!(await p.locator(".race").count()) && /Следующая гонка/.test(await p.locator(".w-tasks .next").innerText()) && !(await p.locator(".level.racing").count()), at + ": после итога видно, когда следующая, флажок снят"); await shot(p, calm ? "after-race-next-calm" : "after-race-next");
      // Новость «Гонка окончена» ждала, пока закроют окно. Итог уже забран, поэтому звать за ним некуда.
      const told = () => p.locator(".toasts").innerText(), called = async () => { for (let i = 0; i < 6; i++) { if (/Гонка окончена/.test(await told())) return true; await p.waitForTimeout(200); } return false; };
      await p.locator(".win .x").click(); ok(!(await called()), at + ": итог забран — игра за ним больше не зовёт");
      // Гонка кончилась на поле: сообщение видно. Окно открыли, пока оно висит, итог забрали — сообщение не возвращается.
      await run(p, { n: 8, left: 900 }); await p.waitForFunction(() => /Гонка окончена/.test(document.querySelector(".toasts").textContent), null, { timeout: 5000 * K }).then(() => ok(true, ""), () => ok(false, at + ": о конце гонки сказано на поле"));
      await p.locator(".level").click(); await p.waitForTimeout(400); ok(!(await told()), at + ": сообщение не лежит поверх окна"); await p.locator(".race .btn").click(); await p.waitForTimeout(150); await p.locator(".win .x").click(); ok(!(await called()), at + ": сообщение, прочитанное на поле, после награды не возвращается");
      // Последнее место: награды нет, но закрыть гонку нужно, иначе следующая не начнётся.
      await run(p, { left: -1, next: 1500, points: 1, rivals: 9 }); await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(400); const g0 = (await state(p)).wallet.gems; ok(/Ваше место: 5/.test(await p.locator(".race").innerText()), at + ": пятое место названо"); await p.locator(".race .btn").click();
      await p.waitForFunction(() => window.__game.g.racePhase() === "run", null, { timeout: 6000 * K }); s = await state(p); ok(s.race.n === 4 && s.wallet.gems === g0, `${at}: гонка закрыта без награды, началась следующая: ${s.race.n}`); await p.waitForTimeout(1200);
      await p.locator(".win .x").click(); await p.waitForFunction(() => /Началась гонка/.test(document.querySelector(".toasts").textContent), null, { timeout: 5000 * K }).then(() => ok(true, ""), () => ok(false, at + ": о новой гонке сказано на поле"));
      ok((await events(p, "race_claim")) === 3 && (await events(p, "race_start")) === began + 1, at + ": события аналитики"); ok(!p.errors.length, at + ": ошибки " + p.errors.slice(0, 3).join(" | ")); await p.context().close();
    }

    if (mine.includes("альбом")) {
      const p = await open(); await finished(p); await S(p, () => { const a = window.__game, c = a.g.s.collection; c.found = ["tools.1", "tools.2", "tools.3", "tools.4", "tools.5", "tools.6", "tools.7", "garden.1", "garden.2"]; c.claimed = c.found.slice(); c.chains = []; c.album = false; a.g.s.calendar.lastDay = a.g.s.daily.day; a.refresh(); });
      const side = (k) => p.locator(".chain .sec").nth(k).innerText().then((x) => x.replace(/\s+/g, " ")); await S(p, () => window.__game.open("book")); await p.waitForTimeout(350); ok(/7\/8/.test(await side(0)) && /2\/8/.test(await side(1)) && !(await p.locator(".chain .btn").count()), "в книге счёт цепочек: " + (await side(0)) + ", " + (await side(1)));
      await S(p, () => { const a = window.__game; a.win.close(); a.g.s.collection.found.push("tools.8"); a.g.s.collection.claimed.push("tools.8"); a.refresh(); a.open("menu"); }); await p.waitForTimeout(350); ok((await p.locator(".tiles button:first-child .dot").count()) && (await p.locator(".hud .round.dotted").count()), "собранная цепочка отмечена точкой в меню и на кнопке меню"); await p.locator(".tiles button").first().click(); await p.waitForTimeout(400); await shot(p, "after-book");
      let s = await state(p); const e0 = s.wallet.energy, had = s.board.filter((c) => c.p?.id.startsWith("chest")).length + s.pending.length; await twice(p, ".chain .btn"); s = await state(p);
      ok(s.wallet.energy - e0 >= 20 && s.wallet.energy - e0 <= 21 && s.board.filter((c) => c.p?.id.startsWith("chest")).length + s.pending.length === had + 1 && s.collection.chains.join() === "tools" && (await icons(p, ".chain .sec")).join() === "rosette", `награда за цепочку один раз, на её месте розетка: энергия ${e0} → ${s.wallet.energy}`);
      await S(p, () => { const a = window.__game, c = a.g.s.collection; a.win.close(); c.found = Object.entries({ tools: 8, garden: 8, kitchen: 7, sea: 8, textile: 7, light: 6, coins: 5, gems: 4 }).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}.${i + 1}`)); c.claimed = c.found.slice(); a.refresh(); a.open("book"); }); await p.waitForTimeout(350);
      const b0 = (await state(p)).wallet.gems; await twice(p, ".w-book .scroll>.btn.cta"); s = await state(p); ok(s.wallet.gems === b0 + 20 && s.collection.album && !(await p.locator(".w-book .scroll>.btn.cta").count()) && (await p.locator(".mile.got").count()) === 1, `награда за весь альбом один раз: кристаллы ${b0} → ${s.wallet.gems}`); await S(p, () => { const a = window.__game; a.g.s.collection.chains = Object.keys({ tools: 1, garden: 1, kitchen: 1, sea: 1, textile: 1, light: 1, coins: 1, gems: 1 }); a.refresh(); }); ok(!(await p.locator(".hud .round.dotted").count()), "всё забрано — точки на кнопке меню нет"); await shot(p, "after-album");
      ok((await events(p, "album_reward")) === 2, "альбом: события аналитики"); ok(!p.errors.length, "альбом: ошибки " + p.errors.slice(0, 3).join(" | ")); await p.context().close();
    }

    if (mine.includes("старое")) {
      // Сохранение версии 0.1.0 с пройденной главой 3: новых полей в нём нет, заказы обещают звёзды.
      let p = await open(); await grow(p, 54); const old = await state(p); await p.context().close(); for (const k of ["guests", "race"]) delete old[k]; delete old.wallet.lights; delete old.collection.chains; delete old.collection.album; for (const o of old.orders) { delete o.lights; o.stars = 1; } old.story.seen = old.story.seen.filter((x) => x !== "guests");
      p = await open({ save: old, toasts: true }); await p.waitForSelector(".dialog.tbc:visible", { timeout: 8000 * K }).catch(() => {}); ok(/принимает гостей/.test(await p.locator(".dialog .end").innerText().catch(() => "")), "старое сохранение: вступление показано само"); const over = await S(p, () => window.__toasts); ok(!over.length && !(await p.locator(".toasts").innerText()), "старое сохранение: новость о гонке не мелькает перед вступлением и не лежит на нём: " + over.join()); await p.waitForTimeout(1100 * K); await shot(p, "after-old");
      await p.locator(".dialog button").click(); await p.waitForTimeout(500); ok(/Гостеприимство: 0/.test(await p.locator(".guests").innerText()), "старое сохранение: карточка гостей на месте"); await p.locator(".guests .btn").click(); await p.waitForTimeout(450);
      ok((await icons(p, ".orders .order")).every((x) => x === "lights") && (await state(p)).orders.every((o) => o.lights > 0 && !o.stars), "старое сохранение: заказы платят огоньками");
      await p.waitForFunction(() => window.__toasts.some((x) => /Началась гонка/.test(x)), null, { timeout: 5000 * K }).then(() => ok(true, ""), () => ok(false, "старое сохранение: о гонке сказано на поле, после вступления"));
      // Гонка кончилась, пока игра была закрыта: при входе об этом сказано; итог забрали — при следующем входе тихо.
      const enter = async () => { await S(p, () => window.__game.persist(true)); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(1500); return (await S(p, () => window.__toasts)).filter((x) => /Гонка окончена/.test(x)).length; };
      await S(p, () => { const g = window.__game.g, r = g.s.race; r.endAt = g.now + 1; r.points = 99; g.s.stats.chests = 1; }); ok((await enter()) === 1, "гонка кончилась при закрытой игре: при входе сказано один раз"); await p.locator(".level").click(); await p.waitForTimeout(400); await p.locator(".race .btn").click(); await p.waitForTimeout(200); await p.locator(".win .x").click(); await p.waitForTimeout(300); ok((await enter()) === 0, "итог забран: при следующем входе не напоминаем");
      await S(p, () => window.__game.persist(true)); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(1500); ok(!(await p.locator(".dialog").isVisible()) && (await S(p, () => window.__game.screen)) === "board", "после перезагрузки вступления больше нет");
      ok(!p.errors.length, "старое сохранение: ошибки " + p.errors.slice(0, 3).join(" | ")); await p.context().close();
    }

    // Все новые места на разных экранах с большими числами: ничего не обрезано, не мелко и не закрыто.
    for (const [w, h, lang] of mine.filter(Array.isArray)) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, look = async (sel, name) => { const bad = await audit(p, sel); ok(!bad.length, `${at}, ${name}: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `after-${name}-${w}x${h}-${lang}`); };
      await finished(p, { wallet: { energy: 100, coins: 987654, gems: 98765, lights: 9999 }, level: 250 }); await run(p, { points: 999 }); await S(p, () => { const a = window.__game; a.g.s.race.rivals.forEach((x, i) => { x.pts = 1000 - i; }); a.refresh(); }); await p.waitForTimeout(300); await look(".frame", "board"); await urgent(p, at); await shot(p, `after-urgent-${w}x${h}-${lang}`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(600); await look(".frame", "manor"); const inside = await S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), r = document.querySelector(".mpanel").lastElementChild.getBoundingClientRect(), t = document.querySelector(".guests").getBoundingClientRect(); return { low: r.bottom - f.bottom, lines: Math.round(document.querySelector(".guests b").getBoundingClientRect().height / parseFloat(getComputedStyle(document.querySelector(".guests b")).lineHeight)), h: t.height }; }); ok(inside.low <= 1 && inside.lines <= 2, `${at}: панель целиком на экране, название не длиннее двух строк: ${JSON.stringify(inside)}`);
      await S(p, () => { const a = window.__game; a.g.s.wallet.lights = 3; a.refresh(); a.drawManor(); }); await look(".frame", "manor-wait");
      await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(350); await look(".win", "race"); await run(p, { left: -1, points: 999 }); await S(p, () => window.__game.open("tasks")); await p.waitForTimeout(350); await look(".win", "race-over");
      await S(p, () => { const a = window.__game, c = a.g.s.collection; a.win.close(); c.found = Object.entries({ tools: 8, garden: 8, kitchen: 7, sea: 8, textile: 7, light: 6, coins: 5, gems: 4 }).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}.${i + 1}`)); c.claimed = c.found.slice(); a.refresh(); a.open("book"); }); await p.waitForTimeout(350); await look(".win", "book");
      await S(p, () => { const a = window.__game; a.win.close(); a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "guests"); void a.playScenes(); }); await p.waitForSelector(".dialog.tbc:visible", { timeout: 4000 * K }); await p.waitForTimeout(250); await look(".dialog", "intro"); const room = await S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), r = document.querySelector(".dialog .end").getBoundingClientRect(); return Math.min(r.top - f.top, f.bottom - r.bottom); }); ok(room >= 6, `${at}: карточка вступления целиком на экране, до края ${room.toFixed(0)} px`);
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
  },
  async talk() {
    // Портрет и реплика не закрывают карточку задачи, после диалога она на месте. Алиса слева, Марк справа, ночная сцена и карточка конца главы 1.
    const mine = part("talk", [[360, 640, "ru"], [375, 667, "ru"], [375, 812, "en"], [740, 360, "ru"], [1440, 900, "ru"], [640, 360, "en"], [820, 1180, "ru"], [1024, 768, "en"], [2560, 1080, "ru"], [1000, 1000, "en"], [690, 829, "ru"], "поворот"]);
    for (const [w, h, lang] of mine.filter(Array.isArray)) {
      const tag = w + "×" + h + " " + lang, skip = async (p) => { await p.locator(".repair").click(); await p.waitForTimeout(1100); await p.locator(".scenehit").click({ force: true }); await p.waitForTimeout(350); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); };
      const p = await open({ w, h, lang }); await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }); await p.waitForTimeout(400); await skip(p);
      let got = await talkThrough(p, tag, "talk-" + w + "x" + h); ok(got.left && got.right, tag + ": первый ремонт — реплики слева и справа " + JSON.stringify(got));
      ok((await state(p)).manor.done.length === 1 && (await S(p, () => window.__game.screen)) === "manor", tag + ": касания в диалоге ничего не нажали под ним");
      await grow(p, 17); await S(p, () => { const a = window.__game, g = a.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch1.end"); g.s.wallet = { energy: 9, coins: 999, gems: 9, stars: 9 }; a.viewZone = a.zoneNow(); return a.manor.show(a.viewZone, g.s.manor.done).then(() => a.drawManor()); }); await p.waitForTimeout(400); await skip(p);
      got = await talkThrough(p, tag + ", конец главы 1", "talk-end-" + w + "x" + h); ok(got.night && got.tbc === 1, tag + ": ночная сцена и карточка главы показаны " + JSON.stringify(got));
      ok(!(await S(p, () => "vista" in document.body.dataset)), tag + ": после карточки главы игра снова в рамке");
      await grow(p, 36); await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "ch2.end"); a.viewZone = a.zoneNow(); void a.manor.show(a.viewZone, a.g.s.manor.done).then(() => { a.drawManor(); return a.playScenes(); }); }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K });
      got = await talkThrough(p, tag + ", конец главы 2", "talk-end2-" + w + "x" + h); ok(got.tbc === 1 && !got.night, tag + ": карточка главы 2 на закате показана " + JSON.stringify(got));
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    // Поворот посреди разговора. Диалог встаёт по новой раскладке, а не остаётся в старой; реплика та же.
    if (mine.includes("поворот")) {
      const p = await open({ w: 375, h: 667 }); await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }); await p.waitForTimeout(400);
      await p.locator(".repair").click(); await p.waitForTimeout(1100); await p.locator(".scenehit").click({ force: true }); await p.waitForTimeout(350); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K });
      const settle = async () => { await p.waitForTimeout(450); await still(p); return overlap(p); };
      const m0 = await settle(); ok(!m0.side && !m0.bad.length, "поворот: до поворота панель снизу " + JSON.stringify(m0.bad));
      await p.setViewportSize({ width: 740, height: 360 }); const m1 = await settle(); await shot(p, "talk-rotate-wide");
      ok(m1.side && m1.onScene && !m1.bad.length && m1.out <= 0.5 && m1.lap <= 12.5 && Math.abs(m1.gap - 16) <= 1 && m1.text === m0.text, "поворот набок посреди разговора: диалог на картинке места, реплика та же " + JSON.stringify({ side: m1.side, onScene: m1.onScene, bad: m1.bad, out: m1.out, lap: m1.lap, gap: m1.gap }));
      await p.setViewportSize({ width: 375, height: 667 }); const m2 = await settle(); await shot(p, "talk-rotate-back");
      ok(!m2.side && !m2.bad.length && m2.out <= 0.5 && m2.rise <= 0.355 && Math.abs(m2.gap - 16) <= 1 && m2.text === m0.text, "поворот обратно посреди разговора: " + JSON.stringify({ side: m2.side, bad: m2.bad, out: m2.out, rise: m2.rise, gap: m2.gap }));
      await p.setViewportSize({ width: 1440, height: 900 }); const m3 = await settle(); ok(m3.side && m3.onScene && !m3.bad.length && m3.out <= 0.5 && m3.text === m0.text, "окно развернули на большой экран посреди разговора: " + JSON.stringify({ side: m3.side, onScene: m3.onScene, bad: m3.bad, out: m3.out }));
      const got = await talkThrough(p, "после поворотов", "talk-rotate-end"); ok(got.left + got.right >= 1 && (await state(p)).manor.done.length === 1, "поворот: разговор дочитан, ремонт один " + JSON.stringify(got));
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async warm() {
    // После каждого из 54 ремонтов заметно меняется не меньше 18 % картинки места, после первого в месте — не меньше 25 %. Паутины к третьему ремонту нет.
    // Сравниваются готовые картинки места до и после ремонта; что сцена ремонта приходит ровно к ним, проверяет сценарий restore.
    // Снимки для приёмки глазами: крыльцо после каждого ремонта (warm-porch-0…6) и каждое место до и после первого (warm-<место>-0 и -1).
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }); await grow(p, 0); await S(p, () => window.__game.goManor()); await p.waitForTimeout(500); const low = [], out = [];
      for (const z of ZONES) {
        const shots = []; for (let n = 0; n <= z.tasks.length; n++) { await S(p, ([zone, done]) => window.__game.manor.preload(zone).then(() => window.__game.manor.show(zone, done)), [z.id, z.tasks.slice(0, n)]); await frames2(p); if (soft) await p.waitForTimeout(400); shots.push(await sceneShot(p)); if (w === 375 && (z.id === "porch" || n < 2)) await shot(p, "warm-" + z.id + "-" + n); }
        const d = await compare(p, shots); out.push(z.id + " " + d.changed.map((v) => (v * 100).toFixed(0)).join(" "));
        d.changed.forEach((v, i) => { const need = i ? 0.18 : 0.25; if (!(v >= need)) low.push(z.tasks[i] + " " + (v * 100).toFixed(1) + " % из " + need * 100); });
        if (RUINED[z.id]) { const th = await threads(p, z.id, shots); ok(th[0] >= 8 && Math.abs(th[3]) <= 2.5 && Math.abs(th.at(-1)) <= 2.5, w + "×" + h + " " + z.id + ": нити паутины до ремонтов светлее фона на " + th[0].toFixed(1) + ", после третьего — на " + th[3].toFixed(1) + ", в готовом месте — на " + th.at(-1).toFixed(1) + "; нужно не меньше 8 и потом не больше 2,5"); }
        else ok(d.web[0] > 0.02 && d.web[3] < 0.004, w + "×" + h + " " + z.id + ": паутина до ремонтов занимает " + (d.web[0] * 100).toFixed(1) + " % углов, после третьего — " + (d.web[3] * 100).toFixed(2) + " %, должно быть меньше 0,4");
      }
      console.log("  " + w + "×" + h + ", изменилось после ремонтов 1–6, %: " + out.join("; "));
      ok(!low.length, w + "×" + h + ": ремонт почти не виден — " + low.join(", ")); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    // Слой без паутины считается в игре и может опоздать к картинке: вход в усадьбу сразу после загрузки, вкладка другого места.
    // Тогда он проявляется за 300 мс, а не встаёт рывком, и картинка в итоге та же, что с готовым слоем.
    // Так идёт место, у которого разрушенное «до» собрать не вышло: оно показывается по-старому, затемнённой картинкой «после».
    // У мест с нарисованной разрухой (zone-ruined.json) и со слоями поломок (zone-damage.json) паутина приходит вместе с картинкой,
    // считать и ждать там нечего: их проверяют сценарии ruin и wreck. Поэтому здесь сборка разрушенного места выключена.
    const p = await open(); await grow(p, 0); await S(p, () => window.__game.goManor()); await p.waitForTimeout(500); const z = ZONES.find((x) => !RUINED[x.id]), done = z.tasks.slice(0, 3);
    const seen = await S(p, ([zone, list, limit]) => new Promise((res) => { const m = window.__game.manor, out = [], t0 = performance.now(); m.ruins.set(zone, Promise.resolve(null));
      const tick = () => { const on = m.zone === zone, a = m.clean ? m.clean.alpha : -1; if (on) out.push(+a.toFixed(3)); if ((on && a > 0.999) || performance.now() - t0 > limit) res(out); else requestAnimationFrame(tick); };
      void m.show(zone, list); requestAnimationFrame(tick); }), [z.id, done, 8000 * K]);
    const from = seen.findIndex((a) => a >= 0), fade = from < 0 ? [] : seen.slice(from), mid = new Set(fade.filter((a) => a > 0.01 && a < 0.99)).size;
    ok(from > 0, "паутина: слой должен был опоздать к картинке, иначе проверять нечего " + JSON.stringify(seen.slice(0, 6)));
    ok(fade.length > 0 && fade[0] <= 0.5 && fade.at(-1) >= 0.999 && mid >= 3 && fade.every((a, i) => !i || a >= fade[i - 1]), "паутина: опоздавший слой встал рывком, прозрачность по кадрам " + JSON.stringify(fade.slice(0, 12)));
    await frames2(p); const late = await sceneShot(p); await S(p, ([zone, list]) => window.__game.manor.show(zone, list), [z.id, done]); await frames2(p); if (soft) await p.waitForTimeout(400);
    const same = await compare(p, [late, await sceneShot(p)]); ok(same.changed[0] < 0.003, "паутина: после проявления картинка отличается от обычной на " + (same.changed[0] * 100).toFixed(2) + " % пикселей");
    console.log("  опоздавший слой без паутины: " + from + " кадров без него, проявление по кадрам " + fade.slice(0, 8).join(" "));
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async restore() {
    // На живой сцене: первый ремонт без пропуска, пауза на любование перед разговором, искры вместо конфетти.
    // Пропуск, «меньше движения» (и из системы, и из настроек игры) и перезагрузка посреди сцены приходят к той же картинке.
    const first = (p) => S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }).then(() => p.waitForTimeout(500));
    // Хронометраж внутри страницы: сцена идёт, пока интерфейс притушен (.cinema); дальше ждём появления разговора.
    const watch = (p) => S(p, () => { const a = window.__game, m = (window.__marks = { confetti: 0, sparks: 0 }), fr = document.querySelector(".frame"), d = document.querySelector(".dialog");
      for (const k of ["confetti", "sparks"]) { const f = a.fx[k].bind(a.fx); a.fx[k] = (...x) => { m[k]++; return f(...x); }; }
      new MutationObserver(() => { const t = performance.now(); if (fr.classList.contains("cinema")) m.start ??= t; else if (m.start) m.end ??= t; }).observe(fr, { attributes: true, attributeFilter: ["class"] });
      new MutationObserver(() => { if (m.end && !d.hidden) m.talk ??= performance.now(); }).observe(d, { attributes: true, attributeFilter: ["hidden"] }); });
    // Обучение притушает экран вокруг кнопки, на которую показывает рука, и картину места тоже. Здесь сравнивается сама картина:
    // перед снимком рука и затемнение убраны и до следующего нажатия не возвращаются. Что они на месте, проверяет steps.
    const calm = async (p) => { await S(p, () => { const a = window.__game; a.lastInput = performance.now() + 6e4; a.board.stopHand(); a.spot.hide(true); }); await frames2(p); };
    const marks = (p) => S(p, () => window.__marks), settled = async (p) => { await endTalk(p); await calm(p); await p.waitForTimeout(600); return sceneShot(p); };
    let ref;
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }), tag = w + "×" + h; await first(p); await watch(p); await calm(p); const before = await sceneShot(p); await shot(p, "restore-before-" + w);
      await p.locator(".repair").click(); await p.waitForFunction(() => window.__marks.end, null, { timeout: 9000 * K });
      let after = await sceneShot(p); const late = await S(p, () => !document.querySelector(".dialog").hidden); await shot(p, "restore-admire-" + w);
      ok(!late || !!soft, tag + ": снимок после сцены не успел до разговора"); await p.waitForFunction(() => window.__marks.talk, null, { timeout: 6000 * K }); const m = await marks(p);
      if (late) after = await settled(p); // без видеокарты снимок дольше паузы: берём ту же картинку после разговора
      const d = await compare(p, [before, after]); ok(d.changed[0] >= 0.25, tag + ": после «Починить ступени» заметно изменилось " + (d.changed[0] * 100).toFixed(1) + " % сцены, нужно 25");
      ok(m.talk - m.end >= 800 && m.talk - m.end <= 1200 + 200 * K, tag + ": разговор появился через " + Math.round(m.talk - m.end) + " мс после сцены, нужно 800–1200");
      ok(m.sparks === 1 && m.confetti === 0, tag + ": обычный ремонт — искры без конфетти " + JSON.stringify(m)); console.log("  " + tag + ": сцена " + Math.round(m.end - m.start) + " мс, пауза " + Math.round(m.talk - m.end) + " мс, изменилось " + (d.changed[0] * 100).toFixed(1) + " % картинки");
      if (!ref) ref = await settled(p); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    const same = async (p, name) => { const d = await compare(p, [ref, await settled(p)]); ok(d.changed[0] < 0.003, name + ": итоговая картинка отличается от обычной сцены на " + (d.changed[0] * 100).toFixed(2) + " % пикселей"); };
    // Пропуск касанием после 1 с, потом касание пропускает и паузу.
    let p = await open(); await first(p); await watch(p); await p.locator(".repair").click(); await p.waitForTimeout(1150); const t0 = Date.now(); await p.locator(".scenehit").click({ force: true });
    await p.waitForFunction(() => window.__marks.end, null, { timeout: 3000 * K }); ok(Date.now() - t0 < 700 * K, "пропуск: сцена кончилась через " + (Date.now() - t0) + " мс после касания");
    await p.mouse.click(20, 20); await p.waitForFunction(() => window.__marks.talk, null, { timeout: 900 * K }).then(() => ok(true), () => ok(false, "касание не пропустило паузу на любование")); let m = await marks(p); ok(m.talk - m.end < 700 * K, "пауза пропущена за " + Math.round(m.talk - m.end) + " мс");
    await same(p, "пропуск");
    // Второй ремонт вживую, тоже с пропуском: сцена приходит ровно к той картинке, какой место показывается готовым (её по всем 54 ремонтам сверяет warm).
    await S(p, () => { const a = window.__game, t = a.g.nextTask(), m = window.__marks; a.g.s.wallet.stars = t.stars; a.g.s.wallet.coins = Math.max(a.g.s.wallet.coins, t.coins); m.start = m.end = m.talk = undefined; a.drawManor(); });
    await p.locator(".repair").click(); await p.waitForTimeout(1150); await p.locator(".scenehit").click({ force: true }); await p.waitForFunction(() => window.__marks.talk, null, { timeout: 6000 * K }); const live2 = await settled(p);
    ok((await state(p)).manor.done.length === 2, "второй ремонт сделан"); await S(p, () => { const a = window.__game; return a.manor.show("porch", a.g.s.manor.done); }); await calm(p); if (soft) await p.waitForTimeout(400);
    const d2 = await compare(p, [live2, await sceneShot(p)]); ok(d2.changed[0] < 0.003, "второй ремонт: картинка после живой сцены отличается от готовой на " + (d2.changed[0] * 100).toFixed(2) + " % пикселей");
    // Последний ремонт места: конфетти, а не искры.
    await grow(p, 5); await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 9; window.__marks.confetti = window.__marks.sparks = 0; return a.manor.show("porch", a.g.s.manor.done).then(() => a.drawManor()); }); await p.waitForTimeout(300);
    await p.locator(".repair").click(); await p.waitForTimeout(1150); await p.locator(".scenehit").click({ force: true }); await p.waitForFunction(() => !window.__game.manor.playing, null, { timeout: 4000 * K }); m = await marks(p);
    ok(m.confetti === 1 && m.sparks === 0, "место готово целиком — конфетти " + JSON.stringify(m)); await endTalk(p); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    // «Меньше движения»: без наезда и полётов, проявление за 300–400 мс, пауза на месте. Сначала из системы, потом из настроек игры.
    for (const sys of [true, false]) {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU", reducedMotion: sys ? "reduce" : "no-preference" }), name = sys ? "prefers-reduced-motion" : "настройка «Меньше движения»";
      p = await open({ ctx }); if (!sys) await S(p, () => { const a = window.__game; a.g.s.settings.reducedMotion = true; a.applySettings(); }); ok(await S(p, () => window.__game.st.reduced), name + ": режим включён");
      await first(p); await watch(p); await S(p, () => { const a = window.__game, m = window.__marks; m.zoom = 1; const tick = () => { m.zoom = Math.max(m.zoom, a.manor.world.scale.x); if (!m.end) requestAnimationFrame(tick); }; tick(); });
      await p.locator(".repair").click(); await p.waitForFunction(() => window.__marks.talk, null, { timeout: 6000 * K }); m = await marks(p);
      // Игра засчитывает не больше 50 мс за кадр: 350 мс — это семь кадров, а без видеокарты кадр идёт до трети секунды.
      ok(m.end - m.start >= 300 && m.end - m.start <= (soft ? 2400 : 520), name + ": проявление заняло " + Math.round(m.end - m.start) + " мс, нужно 300–400"); ok(m.zoom < 1.001 && !m.sparks && !m.confetti, name + ": без наезда и полётов " + JSON.stringify(m));
      ok(m.talk - m.end >= 800 && m.talk - m.end <= 1200 + 200 * K, name + ": пауза на любование " + Math.round(m.talk - m.end) + " мс"); await same(p, name); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
    }
    // Перезагрузка посреди сцены: ремонт на месте, картинка та же.
    p = await open(); await first(p); await p.locator(".repair").click(); await p.waitForTimeout(900); await p.reload(); await p.waitForFunction(() => window.__game?.hud); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K });
    await same(p, "перезагрузка посреди сцены"); ok((await state(p)).manor.done.length === 1, "ремонт пережил перезагрузку"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    // Клавиатура. Enter, пробел и Escape закрывают паузу на любование, но реплику, которая открывается следом, не листают: её ещё не видели.
    // Удержанная клавиша листает одну реплику, а не все подряд. Tab паузу не трогает, и фокус после неё стоит на реплике.
    const say = JSON.parse(readFileSync(new URL("../../src/i18n/content.ru.json", import.meta.url), "utf8")), told = (p) => S(p, () => ({ ...window.__marks, lines: window.__told, focus: document.activeElement === document.querySelector(".dialog .bubble") }));
    const listen = (p) => S(p, () => { const d = document.querySelector(".dialog"), l = (window.__told = []), m = window.__marks;
      new MutationObserver(() => { const t = d.hidden ? "" : d.querySelector(".bubble p")?.textContent; if (t && l.at(-1) !== t) l.push(t); }).observe(d, { childList: true, attributes: true, attributeFilter: ["hidden"] });
      addEventListener("keydown", () => { if (m.end) m.key ??= performance.now(); }, true); });
    const held = async (p, k) => { await p.keyboard.down(k); for (let i = 0; i < 3; i++) { await p.waitForTimeout(40); await p.keyboard.down(k); } await p.keyboard.up(k); };
    for (const key of ["Enter", "Space", "Escape", "Enter, удержан", "Tab"]) {
      p = await open(); await first(p); await watch(p); await listen(p); const tag = "клавиша " + key;
      // Enter — как у игрока с одной клавиатурой: «Починить» нажато клавишей, сцена досмотрена. В остальных прогонах сцену пропускает касание: пауза после неё та же.
      if (key === "Enter") { await p.locator(".repair").focus(); await p.keyboard.press("Enter"); } else { await p.locator(".repair").click(); await p.waitForTimeout(1150); await p.locator(".scenehit").click({ force: true }); }
      await p.waitForFunction(() => window.__marks.end, null, { timeout: 9000 * K });
      if (key === "Enter, удержан") await held(p, "Enter"); else await p.keyboard.press(key);
      await p.waitForFunction(() => window.__marks.talk, null, { timeout: 6000 * K }); await p.waitForTimeout(400); m = await told(p); const pause = Math.round(m.talk - m.end);
      if (m.key > m.talk) ok(!!soft, tag + ": нажатие не успело в паузу, проверка не состоялась"); // без видеокарты страница может не успеть за секунду
      else {
        if (key === "Tab") ok(pause >= 800, tag + ": пауза должна остаться, а прошла за " + pause + " мс"); else ok(pause < 700 * K, tag + ": пауза пропущена за " + pause + " мс");
        ok(m.lines.length === 1 && m.lines[0] === say["story.porch.steps.0"], tag + ": на экране должна остаться первая реплика, а показаны " + JSON.stringify(m.lines)); ok(m.focus, tag + ": фокус на кнопке реплики");
        if (key === "Space") await p.keyboard.press("Space"); else await held(p, "Enter");
        await p.waitForTimeout(250); m = await told(p); ok(m.lines.length === 2 && m.lines[1] === say["story.porch.steps.1"], tag + ": следующее нажатие листает одну реплику, а показаны " + JSON.stringify(m.lines));
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async ruin() {
    // Глава 1 «до» нарисована сломанной. На картине места кольцо света показывает, что чинят следующим; в карточке задачи —
    // вырезка этого предмета и цена. «Починить» — пыль и щепки, потом открывается починенное, а остальное остаётся сломанным.
    const UI = Object.fromEntries(["ru", "en", "pt"].map((l) => [l, JSON.parse(readFileSync(new URL(`../../src/i18n/ui.${l}.json`, import.meta.url), "utf8"))]));
    const TXT = Object.fromEntries(["ru", "en", "pt"].map((l) => [l, JSON.parse(readFileSync(new URL(`../../src/i18n/content.${l}.json`, import.meta.url), "utf8"))]));
    const combos = [[375, 667], [390, 844], [844, 390], [1440, 900]].flatMap(([w, h]) => ["ru", "en", "pt"].map((lang) => [w, h, lang]));
    for (const [w, h, lang] of part("ruin", combos)) {
      const p = await open({ w, h, lang }), tag = `${w}×${h} ${lang}`, first = w === 375 && lang === "ru";
      // Картинку разрушенного крыльца игра собирает в фоне сразу после старта: первое нажатие «Усадьба» сборку не ждёт.
      const built = await S(p, async (n) => { const m = window.__game.manor, nap = () => new Promise((f) => setTimeout(f, 50)); let k = 0;
        for (; k < n && !m.ruins.has("porch"); k++) await nap();
        const r = await m.ruins.get("porch"); if (!r) return -1;
        for (; k < n && !r.ready.size; k++) await nap();
        window.__built = [...r.ready.values()][0];
        return r.ready.size; }, 200 * K);
      ok(built === 1, `${tag}: картинка разрушенного крыльца собрана до первого входа в усадьбу (${built})`);
      await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); });
      ok(await S(p, () => !!window.__built && window.__game.manor.texState === window.__built), `${tag}: на экране усадьбы — та самая картинка, что собрана заранее`);
      await p.waitForTimeout(500);
      const calm = async () => { await S(p, () => { const a = window.__game; a.lastInput = performance.now() + 6e4; a.board.stopHand(); a.spot.hide(true); }); await frames2(p); }; await calm();
      const look = () => S(p, () => {
        const a = window.__game, m = a.manor, g = m.glints[0], reg = a.regions.porch, fix = document.querySelector(".task .fix"), cost = document.querySelector(".task .lbl"), box = (n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        const next = a.g.nextTask(), obj = next?.id.split(".")[1], q = reg[obj];
        return { ruined: !!m.ruin, clean: !!m.clean, glints: m.glints.length, on: !!g && g.visible && g.alpha > 0.05, at: g ? { x: g.x / m.r.w, y: g.y / m.r.h } : null, q, obj, alpha: g?.alpha ?? 0,
          fix: fix ? { ...box(fix), img: fix.querySelector("img")?.src ?? "", drawn: (fix.querySelector("img")?.naturalWidth ?? 0) > 0 } : null, cost: cost?.textContent ?? "", costPx: cost ? parseFloat(getComputedStyle(cost).fontSize) : 0, price: document.querySelector(".task .rw")?.textContent ?? "", name: document.querySelector(".task b")?.textContent ?? "",
          // Слова карточки не только есть в разметке, но и видны: у каждого есть размер, и оно лежит внутри карточки.
          seen: [".task b", ".task .lbl", ".task .rw", ".task .fix .hole"].map((s) => { const n = document.querySelector(s), c = document.querySelector(".task").getBoundingClientRect(), q = n?.getBoundingClientRect(); return !!q && q.width > 8 && q.height > 8 && q.left >= c.left - 1 && q.right <= c.right + 1 && q.top >= c.top - 1 && q.bottom <= c.bottom + 1 && getComputedStyle(n).visibility !== "hidden"; }),
          card: box(document.querySelector(".task")), view: { w: innerWidth, h: innerHeight }, wide: document.documentElement.scrollWidth - innerWidth };
      });
      let v = await look();
      ok(v.ruined && !v.clean, tag + ": крыльцо собрано из нарисованной разрухи, слоя-ластика паутины нет " + JSON.stringify({ ruined: v.ruined, clean: v.clean }));
      ok(v.obj === "steps" && v.glints === 1 && v.on && Math.abs(v.at.x - v.q.x) < 0.01 && Math.abs(v.at.y - v.q.y) < 0.01, tag + ": кольцо света стоит на ступенях: " + JSON.stringify({ obj: v.obj, n: v.glints, on: v.on, at: v.at }));
      // Кольцо дышит: за два с небольшим вдоха его яркость проходит и низ, и верх. Ждём событие, а не миллисекунды.
      const breath = await S(p, () => new Promise((done) => { const g = window.__game.manor.glints[0]; let lo = 1, hi = 0; const t0 = performance.now(), tick = () => { lo = Math.min(lo, g.alpha); hi = Math.max(hi, g.alpha); if (hi - lo > 0.3 || performance.now() - t0 > 9000) done({ lo, hi }); else requestAnimationFrame(tick); }; tick(); }));
      ok(breath.hi - breath.lo > 0.3 && breath.lo >= 0.15 && breath.hi <= 0.7, tag + ": кольцо мягко дышит, яркость " + breath.lo.toFixed(2) + "…" + breath.hi.toFixed(2));
      ok(v.fix && /porch_old/.test(v.fix.img) && v.fix.drawn && v.seen.every(Boolean) && v.fix.w >= 44 && v.fix.h >= 44 && v.cost === UI[lang]["manor.price"] && v.costPx >= 14 && /1\/1/.test(v.price) && v.name.replace(/\u00a0/g, " ") === TXT[lang]["task.porch.steps"], tag + ": карточка задачи показывает, что чинят, и цену: " + JSON.stringify({ fix: v.fix, seen: v.seen, cost: v.cost, px: v.costPx, price: v.price, name: v.name }));
      ok(v.wide <= 0 && v.card.x >= 0 && v.card.x + v.card.w <= v.view.w + 0.5 && v.card.y + v.card.h <= v.view.h + 0.5, tag + ": карточка задачи целиком на экране " + JSON.stringify(v.card));
      // Сколько точек внутри куска и вне всех кусков изменилось после ремонта: чинится своё, чужое остаётся сломанным.
      const before = await sceneShot(p); await shot(p, `ruin-before-${w}-${lang}`);
      await S(p, () => { const a = window.__game, m = (window.__marks = { chips: 0, dust: 0, sparks: 0, hidden: 0, frames: 0, scene: 0, stale: 0, was: document.querySelector(".mpanel .task b").textContent }); for (const k of ["chips", "dust", "sparks"]) { const f = a.fx[k].bind(a.fx); a.fx[k] = (...x) => { m[k]++; return f(...x); }; }
        const tick = () => { if (a.manor.playing) { m.frames++; if (!a.manor.glints.length) m.hidden++; const pn = document.querySelector(".mpanel"); if (document.querySelector(".frame").classList.contains("cinema")) m.scene++; else return requestAnimationFrame(tick); if (pn.querySelector(".task b")?.textContent === m.was || getComputedStyle(pn).opacity < 0.99) m.stale++; } if (!m.end) requestAnimationFrame(tick); }; tick(); });
      await p.locator(".repair").click(); await p.waitForFunction(() => window.__game.manor.playing, null, { timeout: 4000 * K }).catch(() => {});
      await p.waitForFunction(() => !window.__game.manor.playing && window.__game.g.s.manor.done.length === 1, null, { timeout: 12000 * K }); await S(p, () => { window.__marks.end = 1; });
      const m = await S(p, () => window.__marks); ok(m.chips === 1 && m.dust === 1 && m.sparks === 1, tag + ": ремонт — пыль и щепки, потом золотые искры " + JSON.stringify(m));
      ok(m.frames > 0 && m.hidden === m.frames, tag + ": пока идёт ремонт, кольца света нет: " + m.hidden + " кадров из " + m.frames);
      ok(m.scene > 0 && !m.stale, tag + ": пока идёт сцена ремонта, карточка уже показывает следующую задачу и не бледнеет: прежняя или бледная " + m.stale + " кадров из " + m.scene);
      await endTalk(p); await calm(); await p.waitForTimeout(600); const after = await sceneShot(p); await shot(p, `ruin-after-${w}-${lang}`);
      const fit = await audit(p, ".mpanel"); ok(!fit.length, `${tag}, панель задачи: ${fit.slice(0, 4).join(" | ")}`);
      const share = await S(p, async ([a, b, regs]) => {
        const load = async (s) => createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()), A = await load(a), B = await load(b), W = A.width, H = A.height, px = (im) => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d"); x.drawImage(im, 0, 0); return x.getImageData(0, 0, W, H).data; }, P = px(A), Q = px(B);
        const inside = (q, u, v, k) => [q, ...(q.also ?? [])].some((s) => ((u - s.x) / s.rx) ** 2 + ((v - s.y) / s.ry) ** 2 < k * k), out = {};
        for (const [name, q] of Object.entries(regs)) { let n = 0, hit = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!inside(q, x / W, y / H, 0.75)) continue; const i = (y * W + x) * 4; n++; if (Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) > 90) hit++; } out[name] = n ? hit / n : 0; }
        return out;
      }, [before, after, await S(p, () => window.__game.regions.porch)]);
      ok(share.steps >= 0.5 && share.steps > 2 * Math.max(share.bench, share.door, share.lantern), tag + ": после ремонта ступеней сильно изменились ступени, а не скамья, дверь и фонарь: " + Object.entries(share).map(([k, x]) => k + " " + (x * 100).toFixed(0) + " %").join(", "));
      v = await look(); ok(v.obj === "door" && v.glints === 1 && Math.abs(v.at.x - v.q.x) < 0.01 && Math.abs(v.at.y - v.q.y) < 0.01 && /porch_old/.test(v.fix?.img ?? ""), tag + ": кольцо и вырезка перешли на дверь: " + JSON.stringify({ obj: v.obj, n: v.glints, at: v.at }));
      if (!first) { ok(p.errors.length === 0, tag + ": ошибки: " + p.errors.join("; ")); await p.context().close(); continue; }
      // Другое место главы тоже разрушенное, и место следующей главы тоже (его поломки лежат слоями — сценарий wreck); кольца там нет.
      // Не собралось разрушенное (слои поломок не посчитались) — место идёт по-старому, затемнённой картинкой, без кольца и без ошибок.
      const other = await S(p, async () => { const a = window.__game, m = a.manor, out = {}; for (const z of ["kitchen", "garden", "living"]) { await m.preload(z); await m.show(z, []); out[z] = { ruined: !!m.ruin, glints: m.glints.length }; }
        const proto = CanvasRenderingContext2D.prototype, read = proto.getImageData; proto.getImageData = () => { throw new Error("точки картинки не прочитались"); };
        try { await m.show("bedroom", []); } finally { proto.getImageData = read; } out.plain = { ruined: !!m.ruin, glints: m.glints.length, shown: m.shown, built: await m.ruins.get("bedroom") }; m.ruins.delete("bedroom");
        await m.show("porch", a.g.s.manor.done); out.back = { ruined: !!m.ruin, glints: m.glints.length }; return out; });
      ok(other.kitchen.ruined && other.garden.ruined && other.living.ruined && !other.plain.ruined && other.plain.built === null && other.plain.shown === "bedroom" && [other.kitchen, other.garden, other.living, other.plain].every((x) => x.glints === 0) && other.back.ruined && other.back.glints === 1, tag + ": кухня, сад и гостиная разрушенные, несобранное место по-старому, кольцо только там, где следующий ремонт: " + JSON.stringify(other));
      ok(p.errors.length === 0, tag + ": ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    if (!part("ruin", combos).some(([w, , lang]) => w === 375 && lang === "ru")) return;
    // «Меньше движения»: кольцо стоит, но не дышит. Слой паутины не пришёл — место показано без него, игра не падает.
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU", reducedMotion: "reduce" }); let p = await open({ ctx });
    await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }); await p.waitForTimeout(500);
    const quiet = await S(p, () => new Promise((done) => { const g = window.__game.manor.glints[0]; if (!g) return done(null); let lo = 1, hi = 0, n = 0; const tick = () => { lo = Math.min(lo, g.alpha); hi = Math.max(hi, g.alpha); if (++n > 40) done({ lo, hi }); else requestAnimationFrame(tick); }; tick(); }));
    ok(quiet && quiet.hi - quiet.lo < 0.01 && quiet.lo > 0.2, "«меньше движения»: кольцо света стоит на месте и не дышит: " + JSON.stringify(quiet)); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    p = await open(); await p.route(/porch_web/, (r) => r.abort());
    const bare = await S(p, async () => { const a = window.__game, m = a.manor; m.ruins.clear(); m.cache.delete("porch_web"); a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; await a.goManor(); await new Promise((r) => setTimeout(r, 500)); return { shown: m.shown, ruined: !!m.ruin, screen: a.screen }; });
    ok(bare.shown === "porch" && bare.screen === "manor" && bare.ruined, "слой паутины не пришёл — место показано без него: " + JSON.stringify(bare)); await p.context().close();
  },
  async wreck() {
    // Главы 2–3: нарисованного «до» ещё нет, поломка каждого ремонта лежит отдельным слоем (zone-damage.json, src/view/damage.ts).
    // Место выглядит разрушенным, кольцо зовёт к следующей поломке, ремонт чинит своё, остальное остаётся сломанным.
    // Слой поломки подменяется файлом художника. Телефон, телефон на боку и большой экран в три колонки, мышью.
    const DMG = JSON.parse(readFileSync(new URL("../../src/config/zone-damage.json", import.meta.url), "utf8")), combos = [[390, 844, "ru"], [1920, 1080, "ru"], [844, 390, "en"], [375, 667, "pt"]];
    // Доля заметно разных точек между двумя снимками сцены: в куске каждого ремонта (in) и вне всех кусков (out). red — доля точек второго снимка цвета подставного файла (пурпурный: такого в картинах нет).
    const shares = (p, a, b, regs, limit = 60) => S(p, async ([a, b, regs, limit]) => {
      const load = async (s) => createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()), A = await load(a), B = await load(b), W = A.width, H = A.height, px = (im) => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d"); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; }, P = px(A), Q = px(B);
      const inside = (q, u, v, k) => [q, ...(q.also ?? [])].some((s) => ((u - s.x) / s.rx) ** 2 + ((v - s.y) / s.ry) ** 2 < k * k), out = { in: {}, red: {}, out: 0, redOut: 0 }; let far = 0, hit = 0, red = 0;
      const differ = (i) => Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) > limit, isRed = (i) => Q[i] - Q[i + 1] > 100 && Q[i + 2] - Q[i + 1] > 100;
      for (const [name, q] of Object.entries(regs)) { let n = 0, d = 0, r = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!inside(q, x / W, y / H, 0.75)) continue; const i = (y * W + x) * 4; n++; if (differ(i)) d++; if (isRed(i)) r++; } out.in[name] = n ? d / n : 0; out.red[name] = n ? r / n : 0; }
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (Object.values(regs).some((q) => inside(q, x / W, y / H, 1.2))) continue; const i = (y * W + x) * 4; far++; if (differ(i)) hit++; if (isRed(i)) red++; }
      out.out = far ? hit / far : 0; out.redOut = far ? red / far : 0; return out;
    }, [a, b, regs, limit]);
    const pct = (o) => Object.entries(o).map(([k, x]) => k + " " + (x * 100).toFixed(0) + " %").join(", ");
    for (const [w, h, lang] of part("wreck", combos)) {
      const p = await open({ w, h, lang }), tag = `${w}×${h} ${lang}`, desk = w >= 1200;
      await grow(p, 18); await S(p, () => { const a = window.__game, t = a.g.nextTask(); a.g.s.wallet.stars = t.stars; a.g.s.wallet.coins = Math.max(a.g.s.wallet.coins, t.coins); return a.goManor(); });
      const there = await p.waitForFunction(() => window.__game.screen === "manor" && window.__game.manor.shown === "living", null, { timeout: 20000 * K }).then(() => true, () => false);
      ok(there, tag + ": после главы 1 усадьба открывается на гостиной"); if (!there) { await p.context().close(); continue; }
      // Экран усадьбы проявляется: снимок раньше вышел бы полупрозрачным. Ждём конец перехода, а не миллисекунды.
      await p.waitForFunction(() => !window.__game.going, null, { timeout: 15000 * K }).catch(() => {}); await still(p, ".frame"); await p.waitForTimeout(500);
      const calm = async () => { await S(p, () => { const a = window.__game; a.lastInput = performance.now() + 6e4; a.board.stopHand(); a.spot.hide(true); }); await frames2(p); }; await calm();
      const look = () => S(p, () => {
        const a = window.__game, m = a.manor, g = m.glints[0], next = a.g.nextTask(), [zone, obj] = next.id.split("."), img = document.querySelector(".task .fix img"), L = a.L, box = (n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        return { zone, obj, shown: m.shown, ruined: !!m.ruin, wrecked: m.wrecked(zone), clean: !!m.clean, glints: m.glints.length, on: !!g && g.visible && g.alpha > 0.05, at: g ? { x: g.x / m.r.w, y: g.y / m.r.h } : null, q: a.regions[zone][obj],
          img: (img?.src ?? "").slice(0, 5), drawn: (img?.naturalWidth ?? 0) > 0, seen: img ? getComputedStyle(img).opacity : "", mode: L.mode, wide: document.documentElement.scrollWidth - innerWidth, tall: document.documentElement.scrollHeight - innerHeight,
          scene: box(document.querySelector(".scenehit")), panel: box(document.querySelector(".mpanel")), card: box(document.querySelector(".task")), view: { w: innerWidth, h: innerHeight }, cursor: document.querySelector(".repair") ? getComputedStyle(document.querySelector(".repair")).cursor : "" };
      });
      // Вырезка в карточке — из собранной картинки со сломанным предметом: её ждём событием, она приходит вслед за картиной места.
      await p.waitForFunction(() => { const i = document.querySelector(".task .fix img"); return !!i && i.src.startsWith("blob:") && i.naturalWidth > 0 && getComputedStyle(i).opacity === "1"; }, null, { timeout: 15000 * K }).catch(() => {});
      let v = await look();
      ok(v.ruined && v.wrecked && !v.clean, tag + ": гостиная собрана разрушенной, как места главы 1 " + JSON.stringify({ ruined: v.ruined, wrecked: v.wrecked, clean: v.clean }));
      ok(v.obj === "fireplace" && v.glints === 1 && v.on && Math.abs(v.at.x - v.q.x) < 0.01 && Math.abs(v.at.y - v.q.y) < 0.01, tag + ": кольцо света стоит на камине: " + JSON.stringify({ obj: v.obj, n: v.glints, on: v.on, at: v.at }));
      ok(v.img === "blob:" && v.drawn && v.seen === "1", tag + ": в карточке задачи — вырезка сломанного камина из собранной картинки " + JSON.stringify({ img: v.img, drawn: v.drawn, seen: v.seen }));
      ok(v.wide <= 0 && v.card.x >= 0 && v.card.x + v.card.w <= v.view.w + 0.5 && v.card.y + v.card.h <= v.view.h + 0.5 && v.scene.x >= 0 && v.scene.x + v.scene.w <= v.view.w + 0.5 && v.scene.y >= 0 && v.scene.y + v.scene.h <= v.view.h + 0.5, tag + ": картина и карточка целиком на экране " + JSON.stringify({ scene: v.scene, card: v.card, wide: v.wide }));
      if (desk) {
        // Большой экран. На поле три колонки — заказы, поле, карточка; в усадьбе на их месте картина и панель задачи. Никто ни на кого
        // не наезжает и не выходит за фрейм; на экране картина и панель стоят там, где посчитала раскладка. Мышь над картиной ничего не ломает.
        const cols = await S(p, () => { const L = window.__game.L, f = document.querySelector(".frame").getBoundingClientRect(), k = f.width / L.frame.w; return { mode: L.mode, orders: L.orders, board: L.board, bottom: L.bottom, scene: L.scene, panel: L.panel, frame: L.frame, fx: f.x, k }; }), apart = (a, b) => a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5, fits = (c) => c.w >= 170 && c.x >= 0 && c.x + c.w <= cols.frame.w + 0.5;
        ok(cols.mode === "wide" && apart(cols.orders, cols.board) && apart(cols.board, cols.bottom) && [cols.orders, cols.board, cols.bottom].every(fits) && apart(cols.scene, cols.panel) && [cols.scene, cols.panel].every(fits), tag + ": три колонки поля и картина с панелью не наезжают друг на друга " + JSON.stringify(cols));
        ok(Math.abs(v.scene.x - (cols.fx + cols.scene.x * cols.k)) <= 2 && Math.abs(v.scene.w - cols.scene.w * cols.k) <= 2 && v.panel.x >= v.scene.x + v.scene.w - 1, tag + ": картина стоит в своей колонке, панель задачи — справа от неё " + JSON.stringify({ scene: v.scene, panel: v.panel }));
        await p.mouse.move(v.scene.x + v.scene.w * v.q.x, v.scene.y + v.scene.h * v.q.y, { steps: 6 }); await p.mouse.move(v.card.x + v.card.w / 2, v.card.y + v.card.h / 2, { steps: 6 }); await frames2(p);
        const hov = await look(); ok(hov.cursor === "pointer" && hov.glints === 1 && hov.obj === "fireplace" && hov.shown === "living", tag + ": мышь над картиной и карточкой — кольцо на месте, кнопка ремонта под курсором-рукой " + JSON.stringify({ cursor: hov.cursor, n: hov.glints }));
      }
      const regs = await S(p, () => window.__game.regions.living), before = await sceneShot(p); await shot(p, `wreck-before-${w}-${lang}`);
      // Та же гостиная без поломок: вместо каждого слоя — пустой файл художника. Так проверяется и сама подмена слоя файлом.
      const swap = (how) => S(p, async (how) => {
        const a = window.__game, m = a.manor, dot = (c) => { const k = document.createElement("canvas"); k.width = k.height = 8; if (c) { const x = k.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 8, 8); } return k.toDataURL("image/png"); };
        window.__art ??= m.art; m.art = how === "own" ? window.__art : how === "blank" ? () => dot("") : (zone, task) => (task === "fireplace" ? dot("#ff00ff") : window.__art(zone, task));
        m.ruins.delete("living"); await m.show("living", how === "red+fix" ? [...a.g.s.manor.done, "living.fireplace"] : a.g.s.manor.done); return !!m.ruin;
      }, how).then(async (r) => { await calm(); if (soft) await p.waitForTimeout(400); return r; });
      ok(await swap("blank"), tag + ": место с пустыми слоями собралось"); const bare = await sceneShot(p); await shot(p, `wreck-bare-${w}-${lang}`);
      let d = await shares(p, bare, before, regs);
      ok(Object.values(d.in).every((x) => x >= 0.05) && d.out <= 0.002, tag + ": у каждого ремонта гостиной своя заметная поломка, вне кусков картинка та же: " + pct(d.in) + "; вне кусков " + (d.out * 100).toFixed(2) + " %");
      await swap("red"); const red = await sceneShot(p); d = await shares(p, bare, red, regs);
      ok(d.red.fireplace >= 0.5 && d.redOut <= 0.001 && Object.entries(d.red).every(([k, x]) => k === "fireplace" || x <= 0.1), tag + ": файл художника лёг на место поломки камина и не вышел за его кусок: " + pct(d.red) + "; вне кусков " + (d.redOut * 100).toFixed(2) + " %");
      await swap("red+fix"); await shot(p, `wreck-redfix-${w}-${lang}`); d = await shares(p, bare, await sceneShot(p), regs); ok(d.red.fireplace <= 0.02, tag + ": после ремонта камина слоя его поломки нет: красного " + (d.red.fireplace * 100).toFixed(1) + " %");
      await swap("own"); d = await shares(p, before, await sceneShot(p), regs, 36); ok(Object.values(d.in).every((x) => x <= 0.003) && d.out <= 0.003, tag + ": собранная заново картинка та же самая: " + pct(d.in));
      // Ремонт мышью или касанием: пыль и щепки, чинится камин, остальное остаётся сломанным, кольцо переходит на диван.
      await S(p, () => { const a = window.__game, m = (window.__marks = { chips: 0, dust: 0, sparks: 0 }); for (const k of ["chips", "dust", "sparks"]) { const f = a.fx[k].bind(a.fx); a.fx[k] = (...x) => { m[k]++; return f(...x); }; } });
      await p.locator(".repair").click(); await p.waitForFunction(() => window.__game.manor.playing, null, { timeout: 4000 * K }).catch(() => {});
      await p.waitForFunction(() => !window.__game.manor.playing && window.__game.g.s.manor.done.length === 19, null, { timeout: 12000 * K });
      const m = await S(p, () => window.__marks); ok(m.chips === 1 && m.dust === 1 && m.sparks === 1, tag + ": ремонт — пыль и щепки, потом золотые искры " + JSON.stringify(m));
      await endTalk(p); await calm(); await p.waitForTimeout(600); const after = await sceneShot(p); await shot(p, `wreck-after-${w}-${lang}`);
      d = await shares(p, before, after, regs, 90);
      ok(d.in.fireplace >= 0.5 && d.in.fireplace > 2 * Math.max(d.in.sofa, d.in.bookcase, d.in.carpet), tag + ": после ремонта сильно изменился камин, а не диван, шкаф и ковёр: " + pct(d.in));
      v = await look(); ok(v.obj === "sofa" && v.glints === 1 && Math.abs(v.at.x - v.q.x) < 0.01 && Math.abs(v.at.y - v.q.y) < 0.01 && v.ruined, tag + ": кольцо перешло на диван: " + JSON.stringify({ obj: v.obj, n: v.glints, at: v.at }));
      ok(await swap("blank"), tag + ": место после ремонта с пустыми слоями собралось"); d = await shares(p, await sceneShot(p), after, regs); await swap("own");
      ok(d.in.fireplace <= 0.01 && ["sofa", "carpet", "bookcase", "drapes", "chandelier"].every((k) => d.in[k] >= 0.05), tag + ": камин починен, остальные пять поломок на месте: " + pct(d.in));
      const fit = await audit(p, ".mpanel"); ok(!fit.length, `${tag}, панель задачи: ${fit.slice(0, 4).join(" | ")}`);
      ok(p.errors.length === 0, tag + ": ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    if (!part("wreck", combos).some(([w]) => w === 390)) return;
    // Все шесть мест глав 2–3 по точкам собранной картинки «до»: у каждого из 36 ремонтов своя поломка, вне кусков поломок нет.
    const p = await open({ w: 390, h: 844 });
    const all = await S(p, async (zones) => {
      const a = window.__game, m = a.manor, own = m.art, blank = document.createElement("canvas").toDataURL("image/png"), out = {};
      const bake = async (z) => { m.ruins.delete(z); m.want = z; await m.preload(z, []); return (await m.ruins.get(z))?.px ?? null; };
      const inside = (q, u, v, k) => [q, ...(q.also ?? [])].some((s) => ((u - s.x) / s.rx) ** 2 + ((v - s.y) / s.ry) ** 2 < k * k);
      for (const z of zones) {
        m.art = own; const A = await bake(z); m.art = () => blank; const B = await bake(z); m.art = own; m.ruins.delete(z);
        if (!A || !B) { out[z] = null; continue; }
        const W = A.w, H = A.h, P = A.old, Q = B.old, regs = a.regions[z], res = { in: {}, out: 0, web: !!A.web, tone: A.tone.every((x) => Number.isFinite(x)) }; let far = 0, hit = 0;
        const differ = (i) => Math.abs(P[i] - Q[i]) + Math.abs(P[i + 1] - Q[i + 1]) + Math.abs(P[i + 2] - Q[i + 2]) > 60;
        for (const [name, q] of Object.entries(regs)) { let n = 0, d = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!inside(q, x / W, y / H, 0.75)) continue; n++; if (differ((y * W + x) * 4)) d++; } res.in[name] = n ? d / n : 0; }
        for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (Object.values(regs).some((q) => inside(q, x / W, y / H, 1.2))) continue; far++; if (differ((y * W + x) * 4)) hit++; }
        res.out = far ? hit / far : 0; out[z] = res;
      }
      return out;
    }, Object.keys(DMG.zones));
    for (const [z, r] of Object.entries(all)) {
      ok(!!r && r.web && r.tone, z + ": место собрано, паутина снята в отдельный слой, подгонка цвета посчитана " + JSON.stringify(r && { web: r.web, tone: r.tone }));
      if (r) ok(Object.keys(r.in).length === 6 && Object.values(r.in).every((x) => x >= 0.04) && r.out <= 0.002, z + ": у каждого ремонта своя заметная поломка, вне кусков её нет: " + pct(r.in) + "; вне кусков " + (r.out * 100).toFixed(2) + " %");
    }
    console.log("  доля точек куска, которую меняет поломка: " + Object.entries(all).map(([z, r]) => z + " — " + (r ? pct(r.in) : "нет")).join("; "));
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    // Сцена ремонта просит следующее место только загрузить (preload без списка починенного): место со слоями поломок при этом
    // не собирается — сборка отняла бы у сцены кадры. Со списком — собирается заранее, как места главы 1.
    let q = await open({ w: 390, h: 844 });
    const lazy = await S(q, async () => { const m = window.__game.manor; m.ruins.delete("library"); await m.preload("library"); const idle = m.ruins.has("library"); await m.preload("library", []); const r = await m.ruins.get("library"); return { idle, built: !!r, ready: r?.ready.size ?? 0 }; });
    ok(!lazy.idle && lazy.built && lazy.ready === 1, "загрузка места посреди сцены его не собирает, а заранее по списку починенного — собирает: " + JSON.stringify(lazy));
    // Картинки места не приехали к первой отрисовке карточки: вырезка пуста (целый предмет не показан), спрашивает снова и встаёт сама.
    // Плитка места, которое чинят, берёт ту же собранную картинку; закрытое место дальше по главе ради плитки не собирается.
    await grow(q, 18); await S(q, () => { const a = window.__game, m = a.manor, real = m.before.bind(m); let n = 0; window.__asks = () => n; m.before = (z) => { n++; return window.__came ? real(z) : Promise.resolve(null); }; return a.goManor(); });
    await q.waitForFunction(() => window.__game.screen === "manor" && !!document.querySelector(".task .fix img"), null, { timeout: 20000 * K });
    const early = await S(q, () => { const i = document.querySelector(".task .fix img"), v = { src: i.src.slice(0, 5), seen: getComputedStyle(i).opacity, asks: window.__asks() }; window.__came = true; return v; });
    const got = await q.waitForFunction(() => { const i = document.querySelector(".task .fix img"); return i.src.startsWith("blob:") && i.naturalWidth > 0 && getComputedStyle(i).opacity === "1"; }, null, { timeout: 12000 * K }).then(() => true, () => false);
    ok(early.seen === "0" && early.src !== "blob:" && early.asks >= 1 && got, "вырезка в карточке: пока собранной картинки нет — пусто, потом она встаёт сама " + JSON.stringify({ early, got, asks: await S(q, () => window.__asks()) }));
    const tiles = await q.waitForFunction(() => document.querySelector('.zone[data-zone="living"] .place')?.src.startsWith("blob:"), null, { timeout: 12000 * K }).then(() => S(q, () => Object.fromEntries([...document.querySelectorAll(".zone")].map((b) => [b.dataset.zone, [...b.querySelectorAll(".place")].map((n) => n.src.slice(0, 5)).join("+")]))), () => null);
    ok(!!tiles && tiles.living === "blob:" && tiles.bedroom !== "blob:" && !(await S(q, () => window.__game.manor.ruins.has("bedroom"))), "плитка гостиной — собранная сломанная картинка, спальня ради плитки не собирается: " + JSON.stringify(tiles));
    ok(q.errors.length === 0, "ошибки: " + q.errors.join("; ")); await q.context().close();
  },
  async rest() {
    // Ящик опустел. Игра сразу показывает, чем заняться: готовый заказ, пара, другой ящик, ремонт — подсветкой и строкой в
    // карточке ящика; первый раз в жизни игрока говорит об этом сообщением. Делать нечего — окно «Генераторы отдыхают».
    const UI = Object.fromEntries(["ru", "en", "pt"].map((l) => [l, JSON.parse(readFileSync(new URL(`../../src/i18n/ui.${l}.json`, import.meta.url), "utf8"))]));
    const NAMES = Object.fromEntries(["ru", "en", "pt"].map((l) => [l, JSON.parse(readFileSync(new URL(`../../src/i18n/content.${l}.json`, import.meta.url), "utf8"))]));
    const MIN = { ru: "8 мин", en: "8m", pt: "8 min" };
    /** Поле: только ящик с одним зарядом и то, что названо. Заказы просят то, чего нет; подарков и ремонта нет. */
    const CHAINS = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL("../../src/config/balance.json", import.meta.url), "utf8")).chains).map(([k, c]) => [k, c.levels]));
    /** Слова как на экране: игра ставит неразрывные пробелы, а хвост фразы после «|» в узкой карточке прячет, но из текста не убирает. */
    const plain = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", "");
    const lay = (p, o = {}) => S(p, (o) => {
      const a = window.__game, g = a.g; Object.assign(g.s.wallet, { energy: o.energy ?? 50, coins: 0, gems: o.gems ?? 20, stars: 0 }); g.s.energyAt = g.now;
      g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
      g.s.storage.items = []; g.s.pending = []; g.s.daily.boxClaimed = !o.box; g.s.calendar.lastDay = o.calendar ? "" : "9999-12-31";
      // Коллекция собрана и награды взяты: новая находка из ящика не добавляет в окно ссылку на неё.
      const all = Object.entries(o.chains).flatMap(([c, n]) => Array.from({ length: n }, (_, k) => `${c}.${k + 1}`)); Object.assign(g.s.collection, { found: [...all], claimed: [...all], chains: Object.keys(o.chains), album: true });
      g.s.ftue.tips = g.s.ftue.tips.filter((x) => x !== "rest"); if (o.told) g.s.ftue.tips.push("rest");
      g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k === 0 && o.order ? o.order : ["garden.8", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
      const box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0);
      Object.assign(g.s.board[box].p, { charges: 1, lvl: 1 }); delete g.s.board[box].p.readyAt; delete g.s.board[box].p.adUsed;
      // Из ящика выпадает гвоздь, а не монета (3 % случаев): монету собирают нажатием, и это уже дело — окна бы не было.
      g.rng.weighted = (list) => list[0];
      // Предметы кладём подальше от ящика: его последний предмет ляжет рядом с ним и пару им не составит.
      const far = free.slice().reverse(), put = (o.items ?? []).map((x) => { const i = far.shift(); g.s.board[i].p = { uid: ++g.s.uidSeq, ...x, ...(x.rest ? { charges: 0, readyAt: g.now + x.rest } : {}) }; delete g.s.board[i].p.rest; return i; });
      if (o.repair) { const t = g.nextTask(); g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; }
      // Поле заполнено так, что свободна одна клетка — под последний предмет из ящика; пар нет, заказам ничего не подходит.
      if (o.fill) { const ids = all.filter((id) => !/^(coins|gems)\./.test(id) && !["tools.1", "garden.6", "garden.7", "garden.8"].includes(id)), top = `tools.${o.chains.tools}`;
        g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0).slice(1).forEach((i, k) => { g.s.board[i].p = { uid: ++g.s.uidSeq, id: ids[k] ?? top }; }); }
      a.restSeenAt = -1e9; a.restHint = null; a.eagerUntil = 0; a.queue.length = 0; a.toastQueue.length = 0; if (a.win.isOpen) a.win.close(); document.querySelector(".toasts").replaceChildren();
      if (window.__laid) for (const k of Object.keys(window.__laid)) delete window.__laid[k];
      window.__analytics.length = 0; a.board.select(-1); a.refresh(); return { box, put };
    }, { ...o, chains: CHAINS });
    const events = (p, name) => S(p, (n) => window.__analytics.filter((e) => e.name === n).map((e) => e.params), name);
    /** Совет, чем заняться: строкой в карточке ящика, где ей хватает места, иначе сообщением над карточкой. */
    const adviceOf = (p) => S(p, () => { const n = document.querySelector(".card .txt .adv"); if (n && n.offsetParent) return { where: "card", text: n.innerText }; return { where: "toast", text: document.querySelector(".toast:not(.out)")?.textContent ?? "" }; });
    const cardOf = (p) => S(p, () => ({ adv: document.querySelector(".card .txt .adv")?.textContent ?? "", sub: document.querySelector(".card .txt small")?.textContent ?? "", btns: [...document.querySelectorAll(".card .mini")].map((b) => ({ cls: b.className, text: b.textContent })) }));
    const cross = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
    const watch = (p) => S(p, () => { const laid = (window.__laid = {}), box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }, norm = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", "");
      const snap = (n) => { if (!n?.isConnected || n.classList.contains("out")) return; const play = n.style.animation; n.style.animation = "none"; laid[norm(n.textContent)] = { text: n.textContent, toast: box(n), orders: box(document.querySelector(".orders")), go: [...document.querySelectorAll(".orders .go")].map(box), bottom: box(document.querySelector(".bottom")), mode: document.querySelector(".frame").dataset.mode, view: { w: innerWidth, h: innerHeight } }; n.style.animation = play; };
      const scan = () => snap(document.querySelector(".toast:not(.out)"));
      window.__laidObs?.disconnect(); window.__laidObs = new MutationObserver(scan); window.__laidObs.observe(document.querySelector(".toasts"), { childList: true, subtree: true }); scan(); });
    const laid = async (p, text) => { await soon(p, (t) => !!window.__laid?.[t], plain(text), 3000); return S(p, (t) => window.__laid?.[t] ?? null, plain(text)); };
    const said = (p, text, ms = 2500) => p.waitForFunction((t) => { const norm = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", ""), n = document.querySelector(".card .txt .adv"); if (n && n.offsetParent && norm(n.innerText) === t) return "card"; if (norm(document.querySelector(".toast:not(.out)")?.textContent) === t || window.__laid?.[t]) return "toast"; return ""; }, plain(text), { timeout: K > 1 ? 1e4 : ms, polling: 16 }).then((h) => h.jsonValue(), () => "");
    const adviceNow = async (p, text) => { const where = await said(p, text); if (where === "card") return adviceOf(p); const rec = await laid(p, text); return { where: where || "toast", text: rec?.text ?? "" }; };
    const winOf = (p) => S(p, () => { const w = document.querySelector(".modal:not([hidden]) .win.w-rest"); if (!w) return null; const r = w.getBoundingClientRect(), rest = window.__game.g.restIn(), s = rest ? Math.max(0, Math.ceil(rest.ms / 1000)) : 0, left = rest ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : ""; return { title: w.querySelector("h2").textContent, timer: w.querySelector(".huge")?.textContent ?? "", left, leftMs: rest?.ms ?? 0, first: w.querySelector(".hero p")?.textContent ?? "", note: [...w.querySelectorAll("p.dim")].at(-1)?.textContent ?? "", ad: w.querySelector(".btn.ad")?.textContent ?? null, gem: w.querySelector(".btn.gem")?.textContent ?? null, gemOff: !!w.querySelector(".btn.gem")?.disabled, tiles: [...w.querySelectorAll(".tile span")].map((x) => x.textContent), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, wide: document.documentElement.scrollWidth - innerWidth, fits: w.querySelector(".scroll").scrollHeight <= w.querySelector(".scroll").clientHeight + 1 }; });
    const sameTime = (a, b) => { const sec = (x) => { const m = /^(\d+):(\d\d)$/.exec(x ?? ""); return m ? +m[1] * 60 + +m[2] : NaN; }; return Number.isFinite(sec(a)) && Math.abs(sec(a) - sec(b)) <= 2; };
    const opened = (p) => p.waitForSelector(".modal:not([hidden]) .win.w-rest", { timeout: 6000 * K }).then(() => true, () => false);
    /**
     * Окно встало поверх ящика, на который только что нажали. Касание в то же место в первые полсекунды после смены экрана
     * игра отбрасывает как второе нажатие двойного щелчка, поэтому перед нажатием в окне ждём саму защиту, а не
     * миллисекунды: под нагрузкой окно встаёт позже.
     */
    const past = (p) => p.waitForFunction(() => { const g = window.__game.ghosts; return g.at !== Infinity && performance.now() - g.at > 600; }, null, { timeout: 8000 * K }).catch(() => {});
    const combos = [[375, 667], [390, 844], [844, 390], [1440, 900]].flatMap(([w, h]) => ["ru", "en", "pt"].map((lang) => [w, h, lang]));
    for (const [w, h, lang] of part("rest", combos)) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, T = UI[lang], full = w === 375 && lang === "ru"; await grow(p, 6); await watch(p);
      if (lang === "ru" || w === 375) await p.waitForTimeout(1600); // награды за ремонты долетают до счётчиков: на снимках для приёмки их быть не должно
      // 1. Есть готовый заказ: первое опустошение — сообщение с временем из настроек ящика, заказ подсвечен, в карточке строка.
      let L = await lay(p, { order: "tools.3", items: [{ id: "tools.3" }] }); await tap(p, L.box);
      const tip = T["tip.rest"].replace("{t}", MIN[lang]);
      let r = await laid(p, tip), c = await cardOf(p), ev = await events(p, "gen_empty");
      ok(!!r, `${at}: после последнего заряда появилось сообщение`);
      ok(r && plain(r.text) === plain(tip), `${at}: первое опустошение — подсказка со временем отдыха из настроек: «${r?.text}»`);
      ok(r && !cross(r.toast, r.orders) && r.go.every((g) => !cross(r.toast, g)), `${at}: сообщение не закрывает панель заказов и кнопки «Сдать»: ${JSON.stringify(r && { toast: r.toast, orders: r.orders })}`);
      if (h > w) ok(r && Math.abs(r.bottom.t - r.toast.b - 8) <= 1, `${at}: сообщение лежит над нижней панелью в 8 px от неё: зазор ${r && (r.bottom.t - r.toast.b).toFixed(1)}`);
      ok(r && r.toast.l >= 0 && r.toast.r <= r.view.w + 0.5 && r.toast.t >= 0, `${at}: сообщение целиком на экране`);
      ok(ev.length === 1 && ev[0].id === "toolbox" && ev[0].ready_orders === 1 && ev[0].pairs === 0 && ev[0].other_gens === 0, `${at}: событие gen_empty с тем, что было доступно: ${JSON.stringify(ev)}`);
      ok(await S(p, () => document.querySelector(".orders").classList.contains("nudge") && !!document.querySelector(".orders .ready")), `${at}: готовый заказ подсвечен`);
      // Строка совета — в карточке, где она помещается; в узкой карточке телефона стоя название ящика обрезать нельзя, и совет
      // приходит сообщением над карточкой: сразу, если подсказка уже была, а после первой подсказки — по нажатию на пустой ящик.
      const where = h > w ? "toast" : "card"; let adv = await adviceOf(p);
      ok(/7:5\d|8:00/.test(c.sub) && (where === "card" ? adv.where === "card" && plain(adv.text) === plain(T["rest.order"]) : adv.where === "toast"), `${at}: в карточке ящика время${where === "card" ? ` и строка «${T["rest.order"]}»` : ", строки совета в узкой карточке нет"}: ${JSON.stringify([c, adv])}`);
      const name = await S(p, () => { const b = document.querySelector(".card .txt b"); return { w: b.clientWidth, cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 6 }; });
      ok(name.w > 60 && !name.cut, `${at}: название ящика в карточке видно целиком: ${JSON.stringify(name)}`);
      const free = c.btns.find((b) => /\bfree\b/.test(b.cls)), gem = c.btns.find((b) => /\bgem\b/.test(b.cls));
      ok(T["rest.ad"] === T["card.free"], `${at}: подпись ролика в окне и на карточке одна: «${T["card.free"]}»`);
      ok(free && free.text.startsWith(T["card.free"]) && gem && gem.text.startsWith(T["card.speed"]) && /3$/.test(gem.text) && c.btns.length === 2, `${at}: в карточке «${T["card.free"]}» за ролик и «${T["card.speed"]}» с ценой: ${JSON.stringify(c.btns)}`);
      let bad = await audit(p, ".bottom"); ok(!bad.length, `${at}, карточка отдыхающего ящика: ${bad.slice(0, 4).join(" | ")}`);
      if (lang === "ru" || w === 375) await shot(p, `rest-hint-${w}-${lang}`);
      if (where === "toast") {
        await tap(p, L.box); r = await laid(p, T["rest.order"]); adv = { where: "toast", text: r?.text ?? "" };
        ok(adv.where === "toast" && plain(adv.text) === plain(T["rest.order"]), `${at}: нажатие на пустой ящик — сообщение «${T["rest.order"]}»: ${JSON.stringify(adv)}`);
        ok(r && !cross(r.toast, r.orders) && r.go.every((g) => !cross(r.toast, g)) && Math.abs(r.bottom.t - r.toast.b - 8) <= 1, `${at}: сообщение с советом лежит над карточкой и не закрывает заказы: ${JSON.stringify(r && { toast: r.toast, orders: r.orders, bottom: r.bottom })}`);
        ok((await events(p, "gen_empty")).length === 1, `${at}: нажатие на пустой ящик не считается новым опустошением`);
        if (lang === "ru" || w === 375) await shot(p, `rest-advice-${w}-${lang}`);
      }
      // Сданный заказ после подсказки — событие «игрок сделал подсказанное».
      await p.locator(".orders .ready .go").first().click(); await soon(p, () => window.__analytics.some((e) => e.name === "gen_recharge_action"), null, 3000); ev = await events(p, "gen_recharge_action");
      ok(ev.length === 1 && ev[0].action === "order" && ev[0].from === "hint", `${at}: сданный заказ записан как действие по подсказке: ${JSON.stringify(ev)}`);
      // 2. Ходов нет совсем: окно с живым временем до первого ящика, ускорением и подписью. Подсказку о делах оно не тратит.
      L = await lay(p, { items: [{ id: "gen:shed", rest: 125000 }] }); await tap(p, L.box);
      ok(await opened(p), `${at}: ходов нет — открылось окно «${T["rest.title"]}»: ${await S(p, () => JSON.stringify([window.__game.g.restAdvice(), window.__game.queue.length, window.__game.win.kind]))}`); await p.waitForTimeout(350);
      await soon(p, () => { const t = document.querySelector(".w-rest .huge")?.textContent ?? "", r = window.__game.g.restIn(); if (!r) return false; const s = Math.max(0, Math.ceil(r.ms / 1000)), left = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; const sec = (x) => { const m = /^(\d+):(\d\d)$/.exec(x); return m ? +m[1] * 60 + +m[2] : NaN; }; return Math.abs(sec(t) - sec(left)) <= 2; }, null, 3000);
      let v = await winOf(p); const shed = NAMES[lang]["gen.shed"];
      ok(v && plain(v.title) === plain(T["rest.title"]) && sameTime(v.timer, v.left) && v.leftMs > 0 && v.leftMs <= 125000 && plain(v.first) === plain(T["rest.first"].replace("{name}", shed)) && plain(v.note) === plain(T["rest.pause"]), `${at}: в окне заголовок, ближайший ящик и время до него, подпись: ${JSON.stringify(v)}`);
      ok(v && v.ad?.includes(T["card.free"]) && v.gem?.startsWith(T["card.speed"]) && /1$/.test(v.gem) && !v.gemOff && v.tiles.length === 0, `${at}: в окне «${T["card.free"]}» за ролик и «${T["card.speed"]}» с ценой, подарков нет — ссылок нет: ${JSON.stringify(v)}`);
      ok(v && v.inside && v.wide <= 0 && v.fits, `${at}: окно целиком на экране, ничего не прокручивается ни по горизонтали, ни внутри окна: ${JSON.stringify(v && { inside: v.inside, wide: v.wide, fits: v.fits })}`);
      bad = await audit(p, ".win"); ok(!bad.length, `${at}, окно «Генераторы отдыхают»: ${bad.slice(0, 4).join(" | ")}`); await shot(p, `rest-window-${w}-${lang}`);
      const was = v?.timer; ok(await soon(p, (was) => document.querySelector(".w-rest .huge")?.textContent !== was, was, 2500), `${at}: время в окне идёт`);
      ev = await events(p, "no_moves_modal"); const told = await S(p, () => window.__game.g.s.ftue.tips.includes("rest"));
      ok(ev.length === 1 && !told && (await events(p, "gen_empty")).length === 1, `${at}: событие no_moves_modal одно, подсказка о делах не потрачена: ${JSON.stringify(ev)}`);
      if (!full) { ok(p.errors.length === 0, `${at}: ошибки: ${p.errors.join("; ")}`); await p.context().close(); continue; }
      // Закрыли, ничего не выбрав, — «подождать». Сразу же нажали на пустой ящик — окно не возвращается, пока не пройдёт пауза.
      await p.locator(".w-rest .x").click({ force: true }); await soon(p, () => !document.querySelector(".modal:not([hidden]) .win.w-rest"), null, 3000); ev = await events(p, "gen_recharge_action");
      ok(ev.length === 1 && ev[0].action === "wait" && ev[0].from === "window", `${at}: закрытое окно записано как «подождать»: ${JSON.stringify(ev)}`);
      await tap(p, L.box); await p.waitForTimeout(900); ok(!(await winOf(p)), `${at}: нажатие на пустой ящик сразу после окна его не возвращает`);
      await S(p, () => { window.__game.restSeenAt = -1e9; }); await tap(p, L.box); ok(await opened(p), `${at}: после паузы нажатие на пустой ящик снова открывает окно`); await p.waitForTimeout(350);
      // Ускорение за кристаллы: ближайший ящик наполнен, окно закрылось само.
      const gems = (await state(p)).wallet.gems; await past(p); await p.locator(".w-rest .btn.gem").click({ force: true });
      ok(await soon(p, () => !document.querySelector(".modal:not([hidden]) .win.w-rest"), null, 1500), `${at}: после ускорения окно закрылось`); let s = await state(p); ev = await events(p, "gen_recharge_action");
      ok(s.wallet.gems === gems - 1 && s.board[L.put[0]].p.charges > 0 && !s.board[L.put[0]].p.readyAt && ev.at(-1).action === "gems" && ev.at(-1).from === "window", `${at}: кристаллы списаны, сарай наполнен, действие записано: ${JSON.stringify(ev.at(-1))}`);
      // Ролик из окна; ждут подарки — в окне ссылки на них. Кристаллов не хватает — кнопка ждёт и говорит сколько.
      L = await lay(p, { box: true, calendar: true, gems: 0 }); await tap(p, L.box); ok(await opened(p), `${at}: окно с подарками открылось`); await p.waitForTimeout(350);
      await soon(p, () => { const t = document.querySelector(".w-rest .huge")?.textContent ?? "", r = window.__game.g.restIn(); if (!r) return false; const s = Math.max(0, Math.ceil(r.ms / 1000)), left = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; const sec = (x) => { const m = /^(\d+):(\d\d)$/.exec(x); return m ? +m[1] * 60 + +m[2] : NaN; }; return Math.abs(sec(t) - sec(left)) <= 2; }, null, 3000); v = await winOf(p);
      ok(v && v.tiles.join() === [T["menu.calendar"], T["nav.shop"]].join() && v.gemOff && sameTime(v.timer, v.left) && v.leftMs > 0 && v.leftMs <= 480000 && v.inside && v.fits, `${at}: в окне ссылки на календарь и магазин, кристаллов нет — кнопка ждёт, всё на виду: ${JSON.stringify(v)}`);
      bad = await audit(p, ".win"); ok(!bad.length, `${at}, окно со ссылками: ${bad.slice(0, 4).join(" | ")}`); await shot(p, "rest-window-links");
      await past(p); await p.locator(".w-rest .btn.ad").click({ force: true }); ok(await soon(p, () => { const a = window.__game; return !a.g.restIn() && !a.win.isOpen; }, null, 9000), `${at}: досмотренный ролик из окна наполнил ящик и закрыл окно: ${await S(p, () => JSON.stringify({ win: window.__game.win.kind, open: window.__game.win.isOpen, rest: !!window.__game.g.restIn(), sent: window.__analytics.filter((e) => e.name === "gen_recharge_action").map((e) => e.params?.action ?? e.action) }))}`);
      ev = await events(p, "gen_recharge_action"); ok(ev.at(-1)?.action === "ad" && ev.at(-1)?.from === "window", `${at}: ролик из окна записан: ${JSON.stringify(ev.at(-1))}`);
      L = await lay(p, { box: true }); await tap(p, L.box); ok(await opened(p), `${at}: окно с подарком в магазине`);
      await past(p); await p.locator(".w-rest .tile").click({ force: true });
      ok(await soon(p, () => !!document.querySelector(".modal:not([hidden]) .win.w-shop"), null, 1500), `${at}: ссылка из окна ведёт в магазин`); ev = await events(p, "gen_recharge_action"); ok(ev.at(-1)?.action === "shop", `${at}: переход записан: ${JSON.stringify(ev.at(-1))}`);
      await S(p, () => window.__game.win.close()); await p.waitForTimeout(250);
      // 3. Пара для слияния: строка в карточке, пара качается через полторы секунды, а не через четыре. Подсказка уже была — сообщение обычное.
      L = await lay(p, { told: true, items: [{ id: "garden.3" }, { id: "garden.3" }] });
      await S(p, () => { const a = window.__game, m = (window.__rest = {}), tick = () => { if (a.board.hintPair.length) m.at = performance.now() - a.lastInput; else requestAnimationFrame(tick); }; tick(); });
      // Совет сообщением живёт меньше двух секунд, а пара качается через полторы: читаем его, когда он появился, а не после
      // ожидания пары — на занятом сервере к тому времени сообщение уже ушло с экрана.
      await tap(p, L.box); adv = await adviceNow(p, T["rest.pair"]);
      c = await cardOf(p); ev = await events(p, "gen_empty");
      await p.waitForFunction(() => window.__rest.at !== undefined, null, { timeout: 8000 * K }).catch(() => {}); const wig = await S(p, () => ({ at: window.__rest.at, n: window.__game.board.hintPair.length }));
      ok(wig.n === 2 && wig.at >= 1250 && wig.at <= (K > 1 ? 3400 : 1900), `${at}: пара закачалась через ${Math.round(wig.at)} мс после нажатия, нужно около 1500`);
      ok(adv.where === where && plain(adv.text) === plain(T["rest.pair"]) && ev[0]?.pairs === 1 && ev[0]?.ready_orders === 0, `${at}: совет «${plain(T["rest.pair"])}» (${where === "card" ? "в карточке" : "сообщением"}), в событии одна пара: ${JSON.stringify([adv, ev])}`);
      const drag2 = await S(p, () => { const a = window.__game; return a.board.hintPair.map((v) => v.index); }); await drag(p, drag2[0], drag2[1]); await p.waitForTimeout(250); ev = await events(p, "gen_recharge_action");
      ok(ev.length === 1 && ev[0].action === "merge" && ev[0].from === "hint", `${at}: слияние после подсказки записано: ${JSON.stringify(ev)}`);
      // 4. Другой ящик с зарядами: он качается сразу, в карточке его имя.
      L = await lay(p, { told: true, items: [{ id: "gen:shed", charges: 5 }] }); await tap(p, L.box); adv = await adviceNow(p, T["rest.gen"].replace("{name}", shed)); c = await cardOf(p);
      const other = await S(p, () => window.__game.board.hintPair.map((v) => v.index)); ev = await events(p, "gen_empty");
      ok(other.length === 1 && other[0] === L.put[0] && adv.where === where && plain(adv.text) === plain(T["rest.gen"].replace("{name}", shed)) && ev[0]?.other_gens === 1, `${at}: другой ящик качается, совет «${adv.text}» (${adv.where}): ${JSON.stringify([other, ev])}`);
      bad = await audit(p, ".bottom"); ok(!bad.length, `${at}, карточка со строкой про другой ящик: ${bad.slice(0, 4).join(" | ")}`);
      // 5. Хватает на ремонт: строка про усадьбу, окна нет. Нажатие на уже пустой ящик событие gen_empty не повторяет.
      L = await lay(p, { told: true, repair: true }); await tap(p, L.box); c = await cardOf(p);
      if (where === "toast") {
        // Про ремонт и подарки сообщение приходит по нажатию на пустой ящик: когда опустел последний, сначала сказано, когда он вернётся.
        await soon(p, (name) => Object.values(window.__laid ?? {}).some((x) => x.text.includes(name) && /8:00|7:5\d/.test(x.text)), NAMES[lang]["gen.toolbox"], 3000);
        const first = { text: (await S(p, (name) => Object.values(window.__laid ?? {}).find((x) => x.text.includes(name))?.text ?? "", NAMES[lang]["gen.toolbox"])) }; ok(/8:00|7:5\d/.test(first.text) && first.text.includes(NAMES[lang]["gen.toolbox"]), `${at}: опустел последний ящик — сообщение, когда он вернётся: «${first.text}»`);
        await tap(p, L.box); adv = await adviceNow(p, T["rest.manor"]);
      } else adv = await adviceNow(p, T["rest.manor"]);
      ok(adv.where === where && plain(adv.text) === plain(T["rest.manor"]) && !(await winOf(p)), `${at}: можно чинить — совет «${adv.text}» (${adv.where}), окна нет`);
      await p.waitForTimeout(700); await tap(p, L.box); await p.waitForTimeout(300); ok((await events(p, "gen_empty")).length === 1, `${at}: нажатие на пустой ящик не считается новым опустошением`);
      // 6. Ускорение ящика должно давать ход. Кончилась энергия или поле полно — нажатие на ящик ответит отказом, поэтому
      // окно «Генераторы отдыхают» не открывается, а другой ящик с зарядами игра не советует. Говорит только, когда ящик вернётся.
      const quiet = async (tag, o, rest) => {
        L = await lay(p, { told: true, ...o });
        // Сообщение живёт полторы секунды, а окна ждём дольше (под нагрузкой оно встаёт позже): страница сама записывает всё, что было сказано.
        await S(p, () => { const box = document.querySelector(".toasts"), said = (window.__said = []); window.__saidObs?.disconnect(); window.__saidObs = new MutationObserver(() => { const t = box.querySelector(".toast")?.textContent; if (t && said.at(-1) !== t) said.push(t); }); window.__saidObs.observe(box, { childList: true, subtree: true, characterData: true }); });
        await tap(p, L.box); await soon(p, (i) => !!window.__game.g.cell(i).p.readyAt, L.box, 1500); await p.waitForTimeout(K > 1 ? 2500 : 900);
        const q = await S(p, () => { const a = window.__game, g = a.g, m = g.restAdvice(); window.__saidObs.disconnect(); return { win: a.win.isOpen ? a.win.kind : "", queued: a.queue.includes(a.askRest), said: window.__said, hint: a.board.hintPair.length, energy: g.s.wallet.energy, free: g.freeCells(), stuck: m.stuck, idle: m.idle, gens: m.moves.gens.length }; });
        ev = await events(p, "gen_empty");
        ok(!q.win && !q.queued && !(await winOf(p)) && (await events(p, "no_moves_modal")).length === 0, `${at}, ${tag}: окно «${T["rest.title"]}» не открылось: ${JSON.stringify(q)}`);
        ok(q.hint === 0 && q.gens === 0 && ev.length === 1 && ev[0].other_gens === (o.items ? 1 : 0) && !q.said.some((t) => plain(t) === plain(T["rest.gen"].replace("{name}", shed))), `${at}, ${tag}: другой ящик игра не советует и не качает, а в событии он посчитан: ${JSON.stringify([q, ev])}`);
        ok(rest ? q.said.length === 1 && /8:00|7:5\d/.test(q.said[0]) && q.said[0].includes(NAMES[lang]["gen.toolbox"]) : q.said.length === 0, `${at}, ${tag}: ${rest ? "сказано, когда ящик вернётся" : "сообщения нет"}: ${JSON.stringify(q.said)}`);
        return q;
      };
      let q = await quiet("энергия кончилась на последнем заряде", { energy: 1 }, true); ok(q.energy === 0 && q.idle && !q.stuck, `${at}: энергии нет — делать нечего, но окно не положено: ${JSON.stringify(q)}`);
      await p.waitForTimeout(700); await tap(p, L.box); await p.waitForTimeout(K > 1 ? 2500 : 900); ok(!(await winOf(p)) && (await events(p, "no_moves_modal")).length === 0, `${at}: нажатие на пустой ящик без энергии окно тоже не открывает`);
      q = await quiet("энергии нет, у сарая заряды", { energy: 1, items: [{ id: "gen:shed", charges: 5 }] }, false); ok(q.energy === 0, `${at}: энергия потрачена: ${JSON.stringify(q)}`);
      q = await quiet("поле заполнено последним предметом", { fill: true }, true); ok(q.free === 0 && q.idle && !q.stuck, `${at}: поле полно — окно не положено: ${JSON.stringify(q)}`);
      q = await quiet("поле полно, у сарая заряды", { fill: true, items: [{ id: "gen:shed", charges: 5 }] }, false); ok(q.free === 0, `${at}: поле полно: ${JSON.stringify(q)}`);
      // Ящик наполнился сам, пока окно открыто: окно закрывает игра. Игрок ничего не выбирал — «подождать» не пишется.
      L = await lay(p, { told: true }); await tap(p, L.box); ok(await opened(p), `${at}: окно открылось перед тем, как ящик наполнится`);
      await S(p, (i) => { const g = window.__game.g; g.s.board[i].p.readyAt = g.now + 300; }, L.box);
      ok(await soon(p, () => !window.__game.win.isOpen && !window.__game.g.restIn(), null, 4000), `${at}: ящик наполнился — окно закрылось само`); await p.waitForTimeout(300); ev = await events(p, "gen_recharge_action");
      ok(ev.length === 0, `${at}: окно закрыла игра — выбор игрока не записан: ${JSON.stringify(ev)}`);
      L = await lay(p, { told: true, repair: true }); await tap(p, L.box); await p.waitForTimeout(700);
      // Ускорение из карточки записано тоже.
      await p.waitForTimeout(500); await p.locator(".card .mini.gem").click(); await p.waitForTimeout(300); ev = await events(p, "gen_recharge_action");
      ok(ev.some((e) => e.action === "gems" && e.from === "card"), `${at}: ускорение из карточки записано: ${JSON.stringify(ev)}`);
      ok(p.errors.length === 0, `${at}: ошибки: ${p.errors.join("; ")}`); await p.context().close();
    }
    if (!part("rest", combos).some(([w, , lang]) => w === 375 && lang === "ru")) return;
    // Площадка без роликов: подсказка не обещает ролик, в карточке и в окне его нет.
    let p = await open({ params: "&demo=0" }); await grow(p, 6); await watch(p); let L = await lay(p, { order: "tools.3", items: [{ id: "tools.3" }] }); await tap(p, L.box);
    let hint = (await laid(p, UI.ru["tip.restNoAd"].replace("{t}", MIN.ru)))?.text ?? "", c = await cardOf(p);
    ok(plain(hint) === plain(UI.ru["tip.restNoAd"].replace("{t}", MIN.ru)) && c.btns.length === 1 && /\bgem\b/.test(c.btns[0].cls), `без роликов: подсказка без ролика «${hint}», в карточке только кристаллы ${JSON.stringify(c.btns)}`);
    L = await lay(p, {}); await tap(p, L.box); ok(await opened(p), "без роликов: окно открылось"); await p.waitForTimeout(350); let v = await winOf(p);
    ok(v && v.ad === null && /\bcta\b/.test(await S(p, () => document.querySelector(".w-rest .btn.gem").className)), `без роликов: в окне только кристаллы, и это главная кнопка: ${JSON.stringify(v)}`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    // Телефон на боку, самые низкие экраны: окно со ссылками и «не хватает кристаллов» видно целиком, прокручивать нечего.
    for (const [w, h] of [[640, 360], [667, 375]]) {
      p = await open({ w, h }); await grow(p, 6); L = await lay(p, { box: true, calendar: true, gems: 0 }); await tap(p, L.box); ok(await opened(p), `${w}×${h}: окно открылось`); await p.waitForTimeout(350); v = await winOf(p);
      ok(v && v.inside && v.fits && v.wide <= 0 && v.tiles.length === 2 && v.gemOff && !!v.ad, `${w}×${h}: окно со ссылками видно целиком, без прокрутки: ${JSON.stringify(v)}`);
      const bad = await audit(p, ".win"); ok(!bad.length, `${w}×${h}, окно «Генераторы отдыхают» на боку: ${bad.slice(0, 4).join(" | ")}`); await shot(p, `rest-window-${w}x${h}-links`);
      ok(p.errors.length === 0, `${w}×${h}: ошибки: ${p.errors.join("; ")}`); await p.context().close();
    }
    // В обучении окно и подсказка не появляются: там ведёт рука. Событие всё равно пишется.
    p = await open(); await S(p, () => { const a = window.__game, g = a.g, box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"); g.s.board[box].p.charges = 1; window.__analytics.length = 0; window.__box = box; a.refresh(); });
    await tap(p, await S(p, () => window.__box)); await p.waitForTimeout(1200); const learn = await S(p, () => ({ done: window.__game.g.s.ftue.done, win: window.__game.win.isOpen, tips: window.__game.g.s.ftue.tips, rest: !!window.__game.g.cell(window.__box).p.readyAt, n: window.__analytics.filter((e) => e.name === "gen_empty").length }));
    ok(!learn.done && learn.rest && !learn.win && !learn.tips.includes("rest") && learn.n === 1, `обучение: ящик опустел — окна и одноразовой подсказки нет, событие записано: ${JSON.stringify(learn)}`); await p.context().close();
  },
  async perf() {
    const p = await open(); await grow(p, 20); const cdp = await p.context().newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s !== 3) { c.s = 0; if (!c.p?.id.startsWith("gen")) c.p = { uid: ++g.s.uidSeq, id: "tools.1" }; } }); window.__game.refresh(); }); await p.waitForTimeout(500);
    const r = await S(p, async () => { const a = window.__game, dts = []; let last = performance.now(), on = true; const f = (t) => { dts.push(t - last); last = t; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); for (let i = 0; i < 25; i++) { const h = a.g.hint(); if (h) a.g.drop(...h); await new Promise((r) => setTimeout(r, 120)); } on = false; dts.sort((x, y) => x - y); return { med: dts[dts.length >> 1], p95: dts[Math.floor(dts.length * 0.95)], max: dts.at(-1) }; });
    console.log(`  процессор ×4 медленнее, 25 мерджей подряд: кадр ${r.med.toFixed(1)} мс, 95 % — ${r.p95.toFixed(1)} мс, худший — ${r.max.toFixed(0)} мс`); if (soft) console.log(`  видеокарты нет (${soft}): скорость на этой машине не оценивается`); else ok(r.p95 < 25, "95 % кадров быстрее 25 мс"); await p.context().close();
  },
  // ───────── 0.3.0: вступление, шаги обучения, луч маяка, воронка, языки, цепочка ─────────
  async intro() {
    // Новая игра встречает вступлением: картинка, Алиса, одна фраза и одна кнопка. Всё помещается, под ним ничего не нажимается.
    for (const [w, h, lang] of part("intro", [[375, 667, "ru"], [375, 667, "pt"], [844, 390, "pt"], [360, 640, "en"], [640, 360, "ru"], [390, 844, "en"], [1440, 900, "pt"]])) {
      const p = await open({ w, h, lang, intro: true }), at = `${w}×${h} ${lang}`, U = UI(lang), it = p.locator(".intro");
      ok(await it.isVisible(), `${at}: вступление на экране`);
      ok((await it.locator(".words p").textContent()) === U["intro.line"].replace(/ —/g, "\u00a0—") && (await it.locator(".btn").textContent()) === U["intro.go"], `${at}: фраза и кнопка на языке игрока`);
      ok(await soon(p, () => { const i = document.querySelector(".intro img"); return i.complete && i.naturalWidth > 0 && [...document.querySelectorAll(".intro img")].every((x) => x.complete && x.naturalWidth > 0); }, null, 4000), `${at}: картинка маяка и портрет загрузились`);
      const bad = await audit(p, ".intro"); ok(!bad.length, `${at}: вступление — ${bad.join("; ")}`);
      const box = await S(p, () => { const r = (q) => document.querySelector(q).getBoundingClientRect(), f = r(".frame"), v = r(".intro .view"), t = r(".intro .words"), b = r(".intro .btn"), over = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1;
        return { inside: [v, t, b].every((q) => q.left >= f.left - 0.5 && q.right <= f.right + 0.5 && q.top >= f.top - 0.5 && q.bottom <= f.bottom + 0.5), lap: over(v, t) || over(v, b) || over(t, b), pic: Math.round(Math.min(v.width, v.height)), btn: Math.round(b.height), font: parseFloat(getComputedStyle(document.querySelector(".intro .words p")).fontSize), scroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight }; });
      ok(box.inside && !box.lap && !box.scroll, `${at}: картинка, слова и кнопка во фрейме и не наезжают друг на друга: ${JSON.stringify(box)}`);
      ok(box.pic >= 120 && box.btn >= 44 && box.font >= 14, `${at}: картинка не мельче 120 px (${box.pic}), кнопка от 44 (${box.btn}), текст от 14 (${box.font})`);
      // Пока вступление на экране, обучение ждёт: ни руки, ни затемнения, поле под ним не слушает.
      const q = await pos(p, await gen(p)); await p.mouse.move(q.x, q.y);
      const under = await S(p, ([x, y]) => { const a = window.__game, n = document.elementFromPoint(x, y); return { hand: a.board.handShown, spot: a.spot.shown, top: !!n?.closest(".intro"), done: window.__analytics.some((e) => e.name === "intro_done"), taps: a.g.s.stats.taps }; }, [q.x, q.y]);
      ok(!under.hand && !under.spot && under.top && !under.done && under.taps === 0, `${at}: под вступлением игра ждёт: ${JSON.stringify(under)}`);
      await shot(p, `intro-${w}x${h}-${lang}`);
      await it.locator(".btn").click();
      ok(await soon(p, () => !document.querySelector(".intro:not(.out)") && window.__analytics.filter((e) => e.name === "intro_done").length === 1, null, 1500), `${at}: кнопка закрывает вступление, событие intro_done одно`);
      // Первый шаг сразу: рука и подсветка приходят без обычной паузы, подсказка говорит про первое слияние.
      ok(await soon(p, () => window.__game.board.handShown && window.__game.spot.shown, null, 900), `${at}: рука и подсветка первого шага появились сразу`);
      ok((await S(p, () => document.querySelector(".coach p")?.textContent)) === U["coach.s1"].replace(/ —/g, "\u00a0—"), `${at}: подсказка первого шага`);
      const seen = await S(p, () => window.__game.g.s.ftue.tips.includes("intro")); ok(seen, `${at}: вступление отмечено показанным`);
      // Перезагрузка: второй раз вступления нет, хотя игрок ещё ничего не сделал.
      await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
      ok(!(await p.locator(".intro").count()) && (await state(p)).stats.merges === 0, `${at}: после перезагрузки вступления нет`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    if (!PART.has("intro") || PART.get("intro")[0] === 1) {
      // Закрывают его кнопка, касание в любом месте, Enter, пробел и Escape. Каждый раз — одно событие и сразу первый шаг.
      for (const how of ["tap", "Enter", " ", "Escape"]) {
        const p = await open({ intro: true });
        if (how === "tap") await p.mouse.click(40, 60); else await p.keyboard.press(how === " " ? "Space" : how);
        ok(await soon(p, () => !document.querySelector(".intro:not(.out)") && window.__analytics.filter((e) => e.name === "intro_done").length === 1, null, 1500), `вступление закрывается: ${how === "tap" ? "касание в любом месте" : how === " " ? "пробел" : how}`);
        ok((await state(p)).stats.merges === 0 && (await state(p)).stats.taps === 0, `${how}: закрытие вступления ничего не нажало под ним`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }
      // Касание, начатое до вступления (игрок стучал по заставке), его не закрывает. Время касания задаёт только Chromium.
      // Метка касания — за 100 мс до того, как вступление появилось: страница запоминает этот миг сама.
      if (ENGINE === "chromium") {
        const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU" });
        await ctx.addInitScript(() => { new MutationObserver(() => { if (!window.__introAt && document.querySelector(".intro")) window.__introAt = performance.now(); }).observe(document, { childList: true, subtree: true }); });
        const p = await open({ ctx, intro: true }), hit = await striker(p, 190, 500, false), t = await S(p, () => ({ now: performance.now(), born: window.__introAt }));
        await hit(Date.now() - (t.now - t.born + 100)); await p.waitForTimeout(250);
        ok(t.born > 100 && await p.locator(".intro:not(.out)").count() === 1 && !(await S(p, () => window.__analytics.some((e) => e.name === "intro_done"))), `касание, начатое до вступления, его не закрыло (вступление появилось на ${Math.round(t.born)} мс)`);
        await hit(); ok(await soon(p, () => !document.querySelector(".intro:not(.out)"), null, 1500), "новое касание закрыло"); await ctx.close();
      }
      // Игрок с сохранением вступления не видит: ни посреди обучения, ни после него.
      const saves = JSON.parse(readFileSync(new URL("../fixtures/save-0.1.0.json", import.meta.url), "utf8"));
      for (const name of ["mid", "after"]) {
        const p = await open({ save: saves[name], intro: true }); await p.waitForTimeout(300);
        ok(!(await p.locator(".intro").count()) && !(await S(p, () => window.__analytics.some((e) => e.name === "intro_done"))), `сохранение прежней версии (${name}): вступления нет`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
      }
      // «Меньше движения»: вступление то же, закрывается так же.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, reducedMotion: "reduce", locale: "ru-RU" }), p = await open({ ctx, intro: true });
      await p.locator(".intro .btn").click(); ok(await soon(p, () => !document.querySelector(".intro") && window.__game.board.handShown, null, 1500), "меньше движения: вступление закрылось, рука на месте"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
    }
  },
  async steps() {
    // Семь шагов обучения подряд, мышью, как игрок. Шаг про ящик с энергией и шаг про паутину не проскакиваются.
    for (const [w, h, lang] of part("steps", [[375, 667, "ru"], [844, 390, "pt"], [360, 640, "en"]])) {
      const p = await open({ w, h, lang, toasts: true }), at = `${w}×${h} ${lang}`, U = UI(lang), say = (k) => U[k].replace(/ —/g, "\u00a0—");
      const now = () => S(p, () => window.__game.g.ftueNow()), coach = () => S(p, () => document.querySelector(".coach p")?.textContent ?? "");
      const reached = (n) => soon(p, (k) => window.__game.g.ftueNow() === k, n, 3000);
      /** Рука и подсветка на месте, подсказка помещается в карточку, а окна подсветки лежат на том, о чём она говорит. */
      const lit = async (what, cells = [], sels = []) => {
        ok(await soon(p, () => window.__game.board.handShown && window.__game.spot.shown, null, 3500), `${at}, ${what}: рука и подсветка появились`);
        const r = await S(p, ([cells, sels]) => { const a = window.__game, k = a.L.scale, f = document.querySelector(".frame").getBoundingClientRect(), holes = a.spot.holes;
          const inside = (x, y) => holes.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
          const dom = (q) => { const n = document.querySelector(q); if (!n) return false; const b = n.getBoundingClientRect(); return inside((b.left + b.width / 2 - f.left) / k, (b.top + b.height / 2 - f.top) / k); };
          const t = document.querySelector(".coach p"), c = t?.closest(".card")?.getBoundingClientRect(), b = t?.getBoundingClientRect(), ask = document.querySelector(".coach .ask")?.getBoundingClientRect();
          return { cells: cells.every((i) => { const q = a.board.global(i); return inside(q.x, q.y); }), sels: sels.map((q) => dom(q)), tip: !t || dom(".coach p"),
            fits: !t || (b.top >= c.top - 1 && b.bottom <= c.bottom + 1 && b.left >= c.left - 1 && t.scrollWidth <= t.clientWidth + 1 && (!ask || b.right <= ask.left + 1)), font: t ? parseFloat(getComputedStyle(t).fontSize) : 14, holes: holes.length }; }, [cells, sels]);
        ok(r.cells && r.sels.every(Boolean), `${at}, ${what}: подсветка лежит на цели (клетки ${r.cells}, остальное ${r.sels.join()}, окон ${r.holes})`);
        ok(r.tip && r.fits && r.font >= 14, `${at}, ${what}: подсказка подсвечена и помещается в карточку, буквы ${r.font} px${r.tip && r.fits ? "" : ` (подсвечена: ${r.tip}, помещается: ${r.fits})`}`);
      };
      const pair = (web) => S(p, (w) => (w ? window.__game.g.hint(true, 1) : window.__game.g.hint(false, 0)), web);
      const toolbox = await gen(p);
      // Шаг 1: гвоздь на гвоздь.
      ok((await now()) === 1 && (await coach()) === say("coach.s1"), `${at}: шаг 1, подсказка «${await coach()}»`);
      let pr = await pair(false); await lit("шаг 1", pr); await shot(p, `steps-1-${w}x${h}-${lang}`);
      // Затемнение уходит в миг касания, а через 1,3 с покоя возвращается уже к следующему шагу. Медленный сервер смотрит позже и
      // видит второе: поэтому страница сама записывает, что было в первом кадре после касания.
      await S(p, () => { window.__dimGone = null; addEventListener("pointerdown", () => requestAnimationFrame(() => { window.__dimGone = !window.__game.spot.shown; }), { capture: true, once: true }); });
      await drag(p, ...pr); ok(await reached(2), `${at}: первое слияние — шаг 2`);
      ok(await soon(p, () => window.__dimGone !== null, null, 1200) && (await S(p, () => window.__dimGone)) === true, `${at}: с касанием затемнение ушло`);
      // Шаг 2: ещё два слияния до отвёртки. Сначала «ещё два гвоздя», потом «два молотка».
      ok((await coach()) === say("coach.s2a"), `${at}: шаг 2 — второй молоток: «${await coach()}»`);
      pr = await pair(false); await lit("шаг 2", pr); await drag(p, ...pr);
      ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent === t, say("coach.s2b"), 2500), `${at}: шаг 2 — два молотка: «${await coach()}»`);
      pr = await pair(false); await drag(p, ...pr); ok(await reached(3), `${at}: отвёртка собрана — шаг 3`);
      // Шаг 3: заказ Марка. Нажатие на ящик сейчас — не урок: оно тратит энергию, но в счёт шага 5 не идёт.
      ok(await soon(p, () => !!document.querySelector(".order.ready"), null, 2500) && (await coach()) === say("coach.order"), `${at}: шаг 3, заказ собран: «${await coach()}»`);
      await lit("шаг 3", [], [".order.ready"]);
      await tap(p, toolbox); ok(await soon(p, () => window.__game.g.s.stats.taps === 1, null, 1500) && (await now()) === 3, `${at}: раннее нажатие на ящик шаг не двигает`);
      let s = await state(p); ok(s.orders.length === 1 && s.orders[0].who === "mark", `${at}: до сдачи заказа Марка другого заказа на панели нет: ${s.orders.map((o) => o.who)}`);
      await p.locator(".order.ready").click(); ok(await reached(4), `${at}: заказ сдан — шаг 4`);
      s = await state(p); ok(s.orders.some((o) => o.who === "vera" && o.items.join() === "tools.2") && s.wallet.stars === 1, `${at}: заказ Веры на панели, звезда есть: ${s.orders.map((o) => o.who + ":" + o.items)}`);
      // Шаг 4: «Усадьба», потом «Починить».
      ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent === t, say("coach.repair"), 2500), `${at}: шаг 4 зовёт в усадьбу: «${await coach()}»`);
      await lit("шаг 4, поле", [], [".n-manor"]);
      await p.locator(".n-manor").click(); await p.waitForSelector(".repair", { timeout: 6000 * K });
      ok(await soon(p, () => { const a = window.__game, b = document.querySelector(".repair").getBoundingClientRect(), f = document.querySelector(".frame").getBoundingClientRect(), k = a.L.scale, x = (b.left + b.width / 2 - f.left) / k, y = (b.top + b.height / 2 - f.top) / k; return a.board.handShown && a.spot.shown && a.spot.holes.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h); }, null, 4000), `${at}: в усадьбе рука и подсветка на «Починить»`);
      await shot(p, `steps-4-${w}x${h}-${lang}`);
      await p.locator(".repair").click(); await p.waitForSelector(".dialog:visible", { timeout: 15000 * K });
      ok((await now()) === 5, `${at}: первый ремонт — шаг 5`); await talkOut(p);
      // После разговора рука ведёт обратно: чинить пока не на что, кнопка задачи — «К заказам».
      ok(await soon(p, () => { const a = window.__game, b = document.querySelector(".mpanel .task .btn"); return a.screen === "manor" && !!b && !b.classList.contains("repair") && a.board.handShown && a.spot.shown; }, null, 5000), `${at}: после ремонта рука на «К заказам»`);
      // Возвращение на поле на шаге 5: подсветка встаёт через 0,3 с, и сообщение «Задание выполнено», которое ждало в усадьбе,
      // её не задерживает и не гасит. Страница сама отмечает, когда вернулись, когда зажглась подсветка и было ли при этом сообщение.
      // Миг возвращения берём у самой игры (boardAt), а не по кадрам: на сервере кадр идёт четверть секунды, отсчёт начинался бы
      // с опозданием и 300 мс выглядели бы как 60. Что это именно нынешнее возвращение, видно по тому, что оно позже начала слежки.
      const backWatch = (key) => S(p, ([key, text]) => { const a = window.__game, m = (window[key] = { t0: performance.now() }); a.toast(text, true);
        const tick = () => { const t = performance.now(), on = a.spot.shown && a.board.handShown, toast = !!document.querySelector(".toast:not(.out)");
          if (a.screen === "board" && a.boardAt >= m.t0) { m.back ??= a.boardAt; if (toast) m.toasts = (m.toasts ?? 0) + 1; if (on && m.lit === undefined) { m.lit = t - m.back; m.with = toast; } if (m.lit !== undefined && toast && !on) m.lost = (m.lost ?? 0) + 1; if (m.toasts && !toast) m.gone = true; }
          if (!m.gone || m.lit === undefined) requestAnimationFrame(tick); }; tick(); }, [key, say("toast.dailyDone")]);
      const backLit = async (key, step) => {
        ok(await soon(p, () => window.__game.screen === "board", null, 4000), `${at}: шаг ${step}, вернулись на поле`);
        await p.waitForFunction((key) => window[key].gone && window[key].lit !== undefined, key, { timeout: 9000 * K }).catch(() => {}); const m = await S(p, (key) => window[key], key);
        ok(m.lit >= 280 && m.lit <= (K > 1 ? 4000 : 900), `${at}: шаг ${step}, подсветка зажглась через ${Math.round(m.lit)} мс после возвращения на поле, нужно около 300`);
        ok(m.toasts > 0 && m.with === true && !m.lost, `${at}: шаг ${step}, сообщение «${say("toast.dailyDone")}» подсветку не задержало и не погасило: ${JSON.stringify(m)}`);
      };
      await backWatch("__s5"); await p.locator(".mpanel .task .btn").click(); await backLit("__s5", 5);
      // Шаг 5, обязательный: ящик и энергия. Подсвечены ящик и счётчик энергии; раннее нажатие не засчитано.
      ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent.replace(/\s+/g, " ") === t, say("coach.s5").replace("⚡", "").replace(/\s+/g, " "), 3000), `${at}: шаг 5, подсказка про ящик и энергию: «${await coach()}»`);
      ok(await S(p, () => !!document.querySelector(".coach p .ic")), `${at}: в подсказке значок энергии игры`);
      const left = await S(p, () => window.__game.g.ftueTapsLeft()), need = BAL.ftue.genTaps; ok(left === need, `${at}: шаг 5 просит ${need} нажатия, осталось ${left}`);
      await lit("шаг 5", [toolbox], [".chip.energy"]); await shot(p, `steps-5-${w}x${h}-${lang}`);
      const e0 = await S(p, () => { const g = window.__game.g; g.s.energyAt = g.now; return g.s.wallet.energy; }); // часы восстановления с нуля: долгий разговор на медленном сервере не добавит энергию посреди счёта
      for (let k = 0; k < need; k++) { await tap(p, toolbox); ok(await soon(p, (n) => window.__game.g.s.stats.taps === n, 2 + k, 2000), `${at}: нажатие ${k + 1} на ящик`); }
      s = await state(p); ok(e0 - s.wallet.energy === need && (await now()) === 5, `${at}: ${need} нажатия — ${need} энергии, шаг ещё 5: нужен молоток Вере`);
      ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent === t, say("coach.s5b"), 2500), `${at}: шаг 5 просит собрать молоток: «${await coach()}»`);
      pr = await pair(false); await lit("шаг 5, пара", pr); await drag(p, ...pr); ok(await reached(6), `${at}: молоток для Веры — шаг 6`);
      // Шаг 6, обязательный: паутина. Рука ведёт открытый предмет к такому же в паутине, рядом с которой ящик.
      ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent === t, say("coach.s6"), 3000), `${at}: шаг 6, подсказка про паутину: «${await coach()}»`);
      // То же на шаге 6: игрок заглянул в усадьбу и вернулся, а на поле его встречает сообщение — подсветка встаёт через 0,3 с и не гаснет.
      // Сообщений на экране и в очереди нет ни до прогулки, ни после: недочитанную новость игра вернула бы на поле второй раз,
      // а проверка ниже («одно за раз» при выстреле луча) считает сообщением первое, что увидит.
      const hushed = () => p.waitForFunction(() => !document.querySelector(".toasts").firstElementChild && !window.__game.toastQueue.length, null, { timeout: 15000 * K }).catch(() => {});
      await hushed(); await S(p, () => { void window.__game.goManor(); }); ok(await soon(p, () => window.__game.screen === "manor" && !window.__game.going, null, 6000), `${at}: шаг 6, зашли в усадьбу`); await p.waitForTimeout(300);
      await backWatch("__s6"); await S(p, () => window.__game.goBoard()); await backLit("__s6", 6); ok((await now()) === 6, `${at}: прогулка в усадьбу шаг не сдвинула`); await hushed();
      pr = await pair(true); s = await state(p);
      const near = (i) => [i - 7, i + 7, i % 7 ? i - 1 : -1, i % 7 < 6 ? i + 1 : -1].filter((j) => j >= 0 && j < 63);
      ok(!!pr && s.board[pr[0]].s === 0 && s.board[pr[1]].s === 1 && s.board[pr[0]].p.id === s.board[pr[1]].p.id && near(pr[1]).some((j) => s.board[j].s === 2), `${at}: шаг 6 показывает пару «открытый — в паутине» у ящика: ${JSON.stringify(pr)}`);
      await lit("шаг 6", pr); await shot(p, `steps-6-${w}x${h}-${lang}`);
      // Одно за раз: от выстрела луча до ухода сообщения о нём рука и затемнение не появляются (иначе сообщение легло бы на заказ под рукой).
      await S(p, () => { const a = window.__game, w = (window.__calm = { fired: false, said: false, gone: false, early: 0, both: 0 }); const tick = () => { const on = !!document.querySelector(".toasts").firstElementChild, hand = a.board.handShown || a.spot.shown;
        if (a.g.s.beam.shots > 0) w.fired = true; if (on) w.said = true; else if (w.said) { w.gone = true; return; }
        if (w.fired && hand) { if (w.said) w.both++; else w.early++; } requestAnimationFrame(tick); }; tick(); });
      const webs0 = s.stats.webs + s.stats.crates; await drag(p, ...pr);
      ok(await reached(7), `${at}: паутина снята — шаг 7`); s = await state(p);
      ok(s.stats.webs + s.stats.crates > webs0 && s.board[pr[1]].s === 0, `${at}: паутина снята слиянием, счётчик вырос`);
      // Сразу за уроком — первый выстрел луча маяка: заряд долит, луч снимает ещё одну паутину.
      ok(s.beam.shots === 1, `${at}: первый выстрел луча сразу после шага 6 (выстрелов ${s.beam.shots})`);
      ok(await soon(p, () => window.__game.board.beams === 1, null, 4000), `${at}: луч дошёл до клетки`);
      ok(await soon(p, (t) => window.__toasts.includes(t), U["toast.beamFirst"], 6000), `${at}: о луче сказано один раз`);
      ok(await soon(p, () => window.__calm.gone, null, 15000), `${at}: сообщение о луче ушло`);
      const calm = await S(p, () => window.__calm); ok(calm.fired && calm.early === 0 && calm.both === 0, `${at}: пока летит луч и пока сообщение о нём на экране, руки и затемнения нет: ${JSON.stringify(calm)}`);
      ok(await soon(p, () => window.__game.board.handShown && window.__game.spot.shown, null, 6000), `${at}: сообщение ушло — рука и подсветка показывают на заказ`);
      // Шаг 7: заказ Веры, второй ремонт, сцена с загадкой маяка.
      ok(await soon(p, () => !!document.querySelector(".order.ready"), null, 3000), `${at}: заказ Веры собран`);
      await p.locator(".order.ready").first().click(); ok(await soon(p, () => window.__game.g.canRepair(), null, 3000) && (await now()) === 7, `${at}: звезда на второй ремонт есть, шаг 7`);
      await p.locator(".n-manor").click(); await p.waitForSelector(".repair", { timeout: 6000 * K }); await p.locator(".repair").click();
      await p.waitForSelector(".dialog:visible", { timeout: 15000 * K }); await talkOut(p);
      s = await state(p); ok(s.ftue.done && s.ftue.step === 7 && s.manor.done.join() === "porch.steps,porch.door", `${at}: второй ремонт — обучение закончено: ${JSON.stringify(s.ftue)}, ${s.manor.done}`);
      await soon(p, () => window.__analytics.some((e) => e.name === "ftue_hook"), null, 3000);
      const ev = await S(p, () => window.__analytics.filter((e) => ["ftue_step", "intro_done", "ftue_hook"].includes(e.name)).map((e) => (e.name === "ftue_step" ? e.params.step : e.name)));
      ok(ev.join() === "0,intro_done,1,2,3,4,5,6,7,ftue_hook", `${at}: события шагов по порядку и по одному разу: ${ev.join()}`);
      // После обучения затемнения и руки нет, магазин открыт, а первый вход в него один раз говорит про бесплатную коробку.
      if ((await S(p, () => window.__game.screen)) === "manor") { await S(p, () => window.__game.goBoard()); await soon(p, () => window.__game.screen === "board", null, 4000); }
      await p.waitForTimeout(600); ok(!(await S(p, () => window.__game.spot.shown || window.__game.board.handShown)), `${at}: после обучения ни руки, ни затемнения`);
      await S(p, () => { const a = window.__game; a.queue.length = 0; if (a.win.isOpen) a.win.close(); window.__toasts.length = 0; a.open("shop"); });
      ok(await soon(p, (t) => window.__toasts.includes(t), U["toast.tipShop"], 2500), `${at}: первый вход в магазин — подсказка про бесплатную коробку`);
      await S(p, () => { const a = window.__game; a.win.close(); window.__toasts.length = 0; a.open("shop"); }); await p.waitForTimeout(500);
      ok(!(await S(p, (t) => window.__toasts.includes(t), U["toast.tipShop"])), `${at}: второй раз подсказки про коробку нет`);
      // Поле почти полно: один раз — подсказка про хранилище.
      await S(p, () => { const a = window.__game, g = a.g; a.win.close(); a.toastQueue.length = 0; document.querySelector(".toasts").replaceChildren(); window.__toasts.length = 0; let n = 9e5; const free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0); free.slice(3).forEach((i, k) => { g.s.board[i].p = { uid: ++n, id: `garden.${1 + (k % 5)}` }; }); a.board.sync(); a.refresh(); });
      ok(await soon(p, (t) => window.__toasts.includes(t), U["toast.tipStorage"], 4000), `${at}: осталось три свободные клетки — подсказка про хранилище`);
      ok((await state(p)).ftue.tips.join() === "intro,beam,shop,storage", `${at}: разовые подсказки записаны: ${(await state(p)).ftue.tips}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    if (!PART.has("steps") || PART.get("steps")[0] === 1) {
      // Поле полно, а пары к паутине нет: ящик ответил бы отказом, поэтому рука и подсказка ведут на пару, которая освободит клетку.
      const p = await open({ w: 375, h: 667 }), RU = UI("ru"), say = (k) => RU[k].replace(/ —/g, "\u00a0—"), coach = () => S(p, () => document.querySelector(".coach p")?.textContent ?? "");
      const set = (step, taps) => S(p, ([step, taps]) => { const a = window.__game, g = a.g, junk = ["sea.5", "sea.6", "sea.7", "garden.5", "garden.6", "garden.7", "kitchen.5", "kitchen.6", "kitchen.7", "coins.4"]; let k = 0;
        g.s.manor.done = ["porch.steps"]; g.s.stats.taps = taps; Object.assign(g.s.ftue, { step, done: false, mark: g.s.stats.webs + g.s.stats.crates });
        // Все открытые клетки заняты: две одинаковые вещи (пара) и разные, к которым пары в паутине нет.
        for (const c of g.s.board) if (c.s === 0 && !c.p?.id.startsWith("gen:")) { c.p = { uid: ++g.s.uidSeq, id: k < 2 ? "sea.4" : junk[(k - 2) % junk.length] }; k++; }
        a.board.sync(); a.lastInput = 0; a.refresh();
        return { now: g.ftueNow(), free: g.freeCells(), web: !!g.hint(true, 1), pair: g.hint(false, 0), box: g.s.board.findIndex((c) => c.p?.id === "gen:toolbox") }; }, [step, taps]);
      // Окно подсветки — прямоугольник со скруглением: клетка «светится», если её центр лежит в одном из окон.
      const lit = (i) => S(p, (i) => { const a = window.__game, c = a.board.global(i); return a.spot.shown && a.spot.holes.some((h) => c.x >= h.x && c.x <= h.x + h.w && c.y >= h.y && c.y <= h.y + h.h); }, i);
      for (const [step, taps, key] of [[5, 9, "coach.collect"], [4, 0, "coach.s5b"]]) {
        const st = await set(step, taps);
        ok(st.now === step + 1 && st.free === 0 && !st.web && !!st.pair, `шаг ${step + 1}, поле полно: пары к паутине нет, открытая пара есть: ${JSON.stringify(st)}`);
        ok(await soon(p, (t) => document.querySelector(".coach p")?.textContent === t, say(key), 4000), `шаг ${step + 1}, поле полно: подсказка зовёт соединить, а не нажать на ящик: «${await coach()}»`);
        ok(await soon(p, () => window.__game.spot.shown, null, 6000) && (await lit(st.pair[0])) && !(await lit(st.box)), `шаг ${step + 1}, поле полно: подсветка лежит на паре, а не на ящике`);
        await hush(p);
      }
      ok(p.errors.length === 0, `полное поле в обучении: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
  },
  async beam() {
    // Луч маяка: слияния заряжают шкалу, на пороге луч снимает паутину, без паутины открывает ящик, на открытом поле улучшает предмет.
    const NEED = BAL.lighthouseBeam.threshold, RU = UI("ru");
    /** Пара одинаковых предметов на свободных клетках; прежние предметы с открытых клеток убраны. Места на поле мало, поэтому пара одна. */
    const lay = (p, id = "sea.1") => S(p, (id) => { const a = window.__game, g = a.g; g.s.board.forEach((c) => { if (c.s === 0 && c.p && !c.p.id.startsWith("gen")) c.p = null; }); const free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0).slice(0, 2); free.forEach((i) => { g.s.board[i].p = { uid: ++g.s.uidSeq, id }; }); a.board.sync(); a.refresh(); return free; }, id);
    for (const calm of part("beam", [false, true])) {
      const ctx = calm ? await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, reducedMotion: "reduce", locale: "ru-RU" }) : undefined, p = await open({ ctx, toasts: true }), at = calm ? "меньше движения" : "луч";
      await grow(p, 2); await hush(p);
      ok((await S(p, () => window.__game.board.beamShown)) === 0 && (await state(p)).beam.charge === 0, `${at}: шкала пуста в начале`);
      const box = await S(p, () => { const a = window.__game, r = a.board.beamRect(), b = a.L.board, f = a.L.frame; return { in: r.x >= 0 && r.y >= -0.5 && r.x + r.w <= f.w && r.y + r.h <= f.h, top: Math.round(r.y - b.y), wide: +(r.w / b.cell).toFixed(1), tall: Math.round(r.h) }; });
      ok(box.in && Math.abs(box.top) <= 14 && box.wide >= 2 && box.tall >= 14, `${at}: шкала у верхнего края поля, во фрейме, шириной от двух клеток: ${JSON.stringify(box)}`);
      // Каждое слияние — один заряд: искра долетела — деление загорелось.
      const merge = async (n) => { const c = await lay(p); await drag(p, c[0], c[1]); return soon(p, (n) => window.__game.g.s.beam.charge === n && window.__game.board.beamShown === n, n, 3000); };
      for (let k = 1; k <= 5; k++) ok(await merge(k), `${at}: слияние ${k} — заряд ${k}, шкала показывает ${await S(p, () => window.__game.board.beamShown)}`);
      ok((await S(p, () => document.querySelector(".sr[role=img]").getAttribute("aria-label"))) === RU["beam.state"].replace("{n}", "5").replace("{max}", String(NEED)), `${at}: шкала названа для экранного диктора`);
      // Перезагрузка заряд не теряет.
      if (!calm) { await S(p, () => window.__game.persist()); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300); await hush(p); ok((await state(p)).beam.charge === 5 && (await S(p, () => window.__game.board.beamShown)) === 5, `${at}: заряд пережил перезагрузку`); }
      for (let k = 6; k < NEED; k++) await merge(k);
      ok((await state(p)).beam.charge === NEED - 1 && (await state(p)).beam.shots === 0, `${at}: за слияние до порога луч молчит`);
      // Слияние на пороге: игра паутину уже сняла, а на экране она ждёт луча и исчезает, когда он дошёл.
      const last = await lay(p), fire = await S(p, ([a0, b0]) => { const a = window.__game, g = a.g, t = g.beamTarget(), was = g.s.stats.webs; g.merge(a0, b0); return { t, state: g.s.board[t.index].s, cover: a.board.covers.has(t.index), shots: g.s.beam.shots, charge: g.s.beam.charge, counted: g.s.stats.webs - was, ev: window.__analytics.filter((e) => e.name === "beam_fire").map((e) => e.params.how) }; }, last);
      ok(fire.t.how === "web" && fire.state === 0 && fire.shots === 1 && fire.charge === 0 && fire.counted === 0, `${at}: на пороге луч снял паутину, заряд обнулён, в счёт снятых игроком это не идёт: ${JSON.stringify(fire)}`);
      ok(fire.cover && fire.ev.join() === "web", `${at}: пока луч летит, паутина на экране; событие beam_fire одно`);
      // Снимок в миг, когда луч дошёл до клетки: он ещё в полную силу.
      if (!calm) { await p.waitForFunction(() => window.__game.board.beams === 1, null, { polling: "raf", timeout: 5000 * K }).catch(() => {}); await shot(p, "beam-fire-375x667"); }
      ok(await soon(p, (i) => window.__game.board.beams === 1 && !window.__game.board.covers.has(i), fire.t.index, 5000), `${at}: луч дошёл — паутины на экране нет`);
      ok(await soon(p, () => window.__game.board.beamShown === 0, null, 3000), `${at}: шкала после выстрела пуста`);
      ok(await soon(p, (t) => window.__toasts.filter((x) => x === t).length === 1, RU["toast.beamFirst"], 8000), `${at}: о первом выстреле сказано один раз`);
      // Паутины нет — луч открывает ящик; закрытых клеток нет — улучшает предмет первого уровня. Поворот посреди луча ничего не ломает.
      const next = async (prep, how, turn) => {
        await S(p, (prep) => { const a = window.__game, g = a.g; if (prep === "noweb") g.s.board.forEach((c) => { if (c.s === 1) { c.s = 0; c.p = null; } }); if (prep === "open") g.s.board.forEach((c) => { if (c.s === 1 || c.s === 2) { c.s = 0; c.p = null; } }); g.s.beam.charge = g.beamNeed - 1; a.board.layout(a.L.board); a.refresh(); }, prep);
        // Пару берём из второго уровня: луч улучшает первый уровень, и мишенью должен стать посторонний предмет, а не сама пара.
        const c = await lay(p, "sea.2"), r = await S(p, ([a0, b0, how]) => { const a = window.__game, g = a.g; let spare = -1;
          if (how === "up") { spare = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[spare].p = { uid: ++g.s.uidSeq, id: "garden.1" }; a.board.sync(); }
          const n = window.__analytics.filter((e) => e.name === "beam_fire").length, was = g.s.board.map((c) => c.s); g.merge(a0, b0);
          const held = [...a.board.beamHold.keys()]; return { ev: window.__analytics.filter((e) => e.name === "beam_fire").slice(n).map((e) => e.params.how), held, was: held.map((i) => was[i]), now: held.map((i) => g.s.board[i].s), spare: spare >= 0 ? g.s.board[spare].p?.id : "", rising: a.board.rising.size, charge: g.s.beam.charge }; }, [...c, how]);
        if (how === "crate") ok(r.ev.join() === "crate" && r.held.length === 1 && r.was[0] === 2 && r.now[0] === 0 && r.charge === 0, `${at}: паутины нет — луч открыл ящик, на экране он ждёт луча: ${JSON.stringify(r)}`);
        else ok(r.ev.join() === "up" && r.spare === "garden.2" && r.rising === 1 && r.charge === 0, `${at}: закрытых клеток нет — луч улучшил предмет первого уровня, прежний вид ждёт луча: ${JSON.stringify(r)}`);
        if (turn) { await p.setViewportSize({ width: 667, height: 375 }); await frames2(p); ok((await S(p, () => window.__game.board.beamHold.size + window.__game.board.rising.size)) === 0, `${at}: поворот посреди луча — поле сразу такое, как в игре`); await p.setViewportSize({ width: 375, height: 667 }); await frames2(p); }
        else ok(await soon(p, () => window.__game.board.beamHold.size + window.__game.board.rising.size === 0, null, 5000), `${at}: луч дошёл, ждать больше нечего`);
        // Предмет, который дало само слияние, появляется через 78 мс: при «меньше движения» луч доходит раньше него, поэтому ждём, а не смотрим сразу.
        const look = () => { const a = window.__game, g = a.g, shown = new Set([...a.board.views.entries()].filter(([, v]) => v.visible).map(([uid]) => uid)); return { covers: g.s.board.every((c, i) => a.board.covers.has(i) === (c.s === 1 || c.s === 2)), pieces: g.s.board.every((c) => !c.p || c.s !== 0 || shown.has(c.p.uid)) }; };
        await p.waitForFunction(`(() => { const r = (${look})(); return r.covers && r.pieces; })()`, null, { timeout: 3000 * K }).catch(() => {});
        const same = await S(p, look);
        ok(same.covers && same.pieces, `${at}: после луча (${how}) ящики, паутина и предметы на экране совпадают с игрой: ${JSON.stringify(same)}`);
      };
      await next("noweb", "crate", false); await next("open", "up", !calm);
      // Целей нет вовсе: заряд ждёт полным и не теряется.
      const c = await lay(p, "sea.3"), wait = await S(p, ([a0, b0]) => { const g = window.__game.g; g.s.beam.charge = g.beamNeed - 1; const shots = g.s.beam.shots; g.merge(a0, b0); return { charge: g.s.beam.charge, need: g.beamNeed, fired: g.s.beam.shots - shots, target: g.beamTarget() }; }, c);
      ok(wait.fired === 0 && wait.charge === wait.need && wait.target === null, `${at}: стрелять не во что — заряд ждёт полным: ${JSON.stringify(wait)}`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    if (!PART.has("beam") || PART.get("beam")[0] === 1) {
      // Большой экран: луч виден, шкала на месте. В справке есть раздел про луч на трёх языках.
      const p = await open({ w: 1440, h: 900, toasts: true }); await grow(p, 2); await hush(p);
      const c = await lay(p), r = await S(p, ([a0, b0]) => { const a = window.__game, g = a.g; g.s.beam.charge = g.beamNeed - 1; a.board.layout(a.L.board); g.merge(a0, b0); return g.s.beam.shots; }, c);
      await p.waitForFunction(() => window.__game.board.beams === 1, null, { polling: "raf", timeout: 5000 * K }).catch(() => {}); await shot(p, "beam-fire-1440x900"); ok(r === 1 && await soon(p, () => window.__game.board.beams === 1, null, 5000), "1440×900: луч выстрелил и дошёл"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
      {
        // Телефон повернули, пока луч летит: дорисовывать его не на чем, поле сразу встаёт таким, как в игре, шкала — тоже, а о первом луче всё равно сказано.
        const q = await open({ w: 390, h: 844, toasts: true }); await grow(q, 2); await hush(q);
        const c2 = await lay(q); await S(q, ([a0, b0]) => { const a = window.__game, g = a.g; g.s.beam.charge = g.beamNeed - 1; a.board.layout(a.L.board); g.merge(a0, b0); }, c2);
        await q.waitForFunction((n) => window.__game.board.beamShown === n && window.__game.g.s.beam.charge === 0, NEED, { polling: "raf", timeout: 5000 * K }).catch(() => {});
        await q.setViewportSize({ width: 844, height: 390 });
        const look = () => { const a = window.__game, g = a.g, shown = new Set([...a.board.views.entries()].filter(([, v]) => v.visible).map(([uid]) => uid)); return a.L.frame.w > a.L.frame.h && a.board.beamShown === g.s.beam.charge && g.s.board.every((c, i) => a.board.covers.has(i) === (c.s === 1 || c.s === 2)) && g.s.board.every((c) => !c.p || c.s !== 0 || shown.has(c.p.uid)); };
        ok(await q.waitForFunction(look, null, { timeout: 5000 * K }).then(() => true, () => false), "поворот посреди луча: поле и шкала совпадают с игрой");
        ok((await state(q)).beam.shots === 1 && await soon(q, (t) => window.__toasts.filter((x) => x === t).length === 1, RU["toast.beamFirst"], 8000), "поворот посреди луча: выстрел засчитан, о первом луче сказано один раз");
        ok(q.errors.length === 0, `поворот посреди луча: ошибки ${q.errors.join("; ")}`); await q.context().close();
      }
      for (const lang of ["ru", "en", "pt"]) {
        const q = await open({ lang }); await grow(q, 2); await openWin(q, "guide");
        const U = UI(lang), text = (await q.locator(".modal").textContent()).replace(/\u00a0/g, " "); ok(text.includes(U["guide.beam"]) && text.includes(U["guide.beam.text"].replace("{n}", String(NEED))), `${lang}: в справке есть раздел «${U["guide.beam"]}»`);
        const bad = await audit(q, ".modal"); ok(!bad.length, `${lang}: справка — ${bad.join("; ")}`); ok(q.errors.length === 0, `${lang}: ошибки ${q.errors.join("; ")}`); await q.context().close();
      }
    }
  },
  async funnel() {
    // Воронка лежит в localStorage и переживает перезагрузку; отчёт выгружается файлом только по ?analytics=1.
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, locale: "ru-RU", acceptDownloads: true });
    let p = await open({ ctx, params: "&analytics=1", intro: true });
    const read = () => S(p, () => JSON.parse(localStorage.getItem("lighthouse-manor.funnel") ?? "null"));
    let f = await read(); ok(f && f.v === 1 && f.counts.sessions === 1 && Object.keys(f.steps).length === 0 && f.version === PKG.version && f.platform === "standalone", `новая игра: сводка заведена: ${JSON.stringify(f)}`);
    await skipIntro(p); await soon(p, () => !!JSON.parse(localStorage.getItem("lighthouse-manor.funnel")).steps.intro_done, null, 2000);
    for (let k = 0; k < 3; k++) { const h = await S(p, () => window.__game.g.hint(false, 0)); await drag(p, ...h); await soon(p, (n) => window.__game.g.s.stats.merges === n, k + 1, 2000); }
    await p.locator(".order.ready").click(); await soon(p, () => window.__game.g.ftueNow() === 4, null, 3000);
    f = await read(); ok(Object.keys(f.steps).join() === "intro_done,ftue_step_1,ftue_step_2,ftue_step_3" && f.counts.orders_done === 1, `три шага и заказ записаны: ${Object.keys(f.steps)}, заказов ${f.counts.orders_done}`);
    ok(f.steps.intro_done <= f.steps.ftue_step_1 && f.steps.ftue_step_1 <= f.steps.ftue_step_2 && f.steps.ftue_step_2 <= f.steps.ftue_step_3 && f.startedAt <= f.steps.intro_done, "время вех идёт по порядку");
    const before = JSON.stringify(f.steps);
    // Перезагрузка: сводка та же, сеанс второй, новые вехи дописываются к прежним.
    await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
    f = await read(); ok(JSON.stringify(f.steps) === before && f.counts.sessions === 2 && f.counts.orders_done === 1, `после перезагрузки сводка цела: ${Object.keys(f.steps)}, сеансов ${f.counts.sessions}`);
    await p.locator(".n-manor").click(); await p.waitForSelector(".repair", { timeout: 6000 * K }); await p.locator(".repair").click(); await p.waitForSelector(".dialog:visible", { timeout: 15000 * K });
    f = await read(); ok(f.steps.ftue_step_4 && f.steps.first_repair && !f.steps.second_repair && f.repairs === 1 && f.steps.ftue_step_3 === JSON.parse(before).ftue_step_3, `первый ремонт дописан к прежним вехам: ${Object.keys(f.steps)}`);
    await talkOut(p);
    // Счётчики: пустая энергия считается каждый раз.
    await S(p, () => { const a = window.__game; if (a.screen === "manor") return a.goBoard(); }); await soon(p, () => window.__game.screen === "board", null, 4000);
    await S(p, () => { window.__game.g.s.wallet.energy = 0; window.__game.refresh(); }); await tap(p, await gen(p)); await soon(p, () => JSON.parse(localStorage.getItem("lighthouse-manor.funnel")).counts.energy_empty === 1, null, 2500);
    f = await read(); ok(f.counts.energy_empty === 1, `нет энергии — счётчик ${f.counts.energy_empty}`);
    await S(p, () => { const a = window.__game; if (a.win.isOpen) a.win.close(); });
    // Отчёт: кнопка в меню есть только с ?analytics=1, файл — JSON со сводкой, вехами в секундах и событиями.
    await S(p, () => window.__game.open("menu")); await p.waitForSelector(".modal .report");
    const bad = await audit(p, ".modal"); ok(!bad.length, "меню с кнопкой отчёта: " + bad.join("; "));
    const [file] = await Promise.all([p.waitForEvent("download", { timeout: 8000 * K }), p.locator(".modal .report").click()]);
    const body = JSON.parse(readFileSync(await file.path(), "utf8"));
    ok(/^lighthouse-manor-funnel-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), `имя файла отчёта: ${file.suggestedFilename()}`);
    ok(body.game === "lighthouse-manor" && body.lastStep === "first_repair" && body.funnel.counts.sessions === 2 && body.reachedAfterSec.ftue_step_1 >= 0 && body.reachedAfterSec.ftue_step_7 === null && body.events.length > 3, `отчёт: последняя веха ${body.lastStep}, событий ${body.events.length}`);
    ok(!/https?:|@|userAgent|referrer/.test(JSON.stringify(body)), "в отчёте нет адресов и данных о человеке");
    const out = await S(p, () => performance.getEntriesByType("resource").map((r) => r.name).filter((u) => !u.startsWith(location.origin))); ok(!out.length, "игра никуда наружу не ходит: " + out.join(", "));
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
    // Без ?analytics=1 кнопки отчёта нет, а сводка всё равно ведётся. Новая игра начинает сводку заново.
    p = await open(); await S(p, () => window.__game.open("menu")); await p.waitForSelector(".modal .lang");
    ok(!(await p.locator(".modal .report").count()) && !!(await S(p, () => localStorage.getItem("lighthouse-manor.funnel"))), "без ?analytics=1: кнопки нет, сводка ведётся");
    const h = await S(p, () => { window.__game.win.close(); return window.__game.g.hint(false, 0); }); await drag(p, ...h); await soon(p, () => !!JSON.parse(localStorage.getItem("lighthouse-manor.funnel")).steps.ftue_step_1, null, 2000);
    await S(p, () => window.__game.wipe()); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
    const again = await S(p, () => JSON.parse(localStorage.getItem("lighthouse-manor.funnel"))); ok(Object.keys(again.steps).length === 0 && again.counts.sessions === 1, `новая игра — сводка заново: ${JSON.stringify(again.steps)}`);
    // Битая запись в хранилище игру не роняет.
    await S(p, () => localStorage.setItem("lighthouse-manor.funnel", "{\"v\":1,\"steps\":[1,2")); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
    ok((await S(p, () => JSON.parse(localStorage.getItem("lighthouse-manor.funnel")).counts.sessions)) === 1 && p.errors.length === 0, "битая сводка читается как пустая: " + p.errors.join("; ")); await p.context().close();
  },
  async langs() {
    // Португальский (Бразилия): выбирается в меню, сохраняется, длинные строки не обрезаны; язык по умолчанию — язык браузера.
    const PT = UI("pt"), go = part("langs", ["switch", "fit:375", "fit:844", "default"]);
    if (go.includes("switch")) {
      const p = await open({ lang: "ru" }); await grow(p, 3);
      await openWin(p, "menu");
      ok((await p.locator(".modal .lang").allTextContents()).join("|") === "Русский|English|Português (BR)", "в меню три языка: " + (await p.locator(".modal .lang").allTextContents()).join("|"));
      let bad = await audit(p, ".modal"); ok(!bad.length, "меню по-русски: " + bad.join("; "));
      await p.locator(".modal .lang", { hasText: "Português" }).click();
      ok(await soon(p, (t) => document.querySelector(".modal h2")?.textContent === t, PT["menu.title"], 2000) && (await S(p, () => window.__game.g.s.settings.lang)) === "pt", "нажали «Português (BR)» — меню и сохранение на португальском");
      const m = await p.locator(".modal").textContent(); ok(m.includes("Ligado") && m.includes(PT["menu.music"]) && (await S(p, () => document.documentElement.lang)) === "pt", "настройки: «Ligado», язык страницы pt");
      await p.locator(".modal .toggle[role=switch]").first().click(); ok(await soon(p, () => document.querySelector(".modal").textContent.includes("Desligado"), null, 2000), "выключенный переключатель — «Desligado»");
      bad = await audit(p, ".modal"); ok(!bad.length, "меню по-португальски: " + bad.join("; ")); await shot(p, "langs-menu-pt");
      await shut(p); await S(p, () => window.__game.persist());
      ok((await p.locator(".n-manor").textContent()).includes(PT["nav.manor"]), "кнопки поля перевелись сразу");
      // Перезагрузка без ?lang: язык берётся из сохранения, заставка названа по-португальски.
      const url = p.url().replace(/&?lang=\w+/, ""); await p.goto(url); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
      ok((await S(p, () => window.__game.g.s.settings.lang)) === "pt" && (await p.locator(".n-manor").textContent()).includes(PT["nav.manor"]) && (await p.title()) === "Mansão do Farol", `после перезагрузки игра на португальском, вкладка «${await p.title()}»`);
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    for (const [w, h] of [[375, 667], [844, 390]]) {
      if (!go.includes(`fit:${w}`)) continue;
      // Длинные португальские строки на телефоне стоя и на боку: поле, окна, усадьба, карточки.
      const p = await open({ w, h, lang: "pt" }), at = `${w}×${h} pt`;
      let bad = [...await audit(p, ".hud"), ...await audit(p, ".orders"), ...await audit(p, ".bottom")]; ok(!bad.length, `${at}, поле в обучении: ${bad.join("; ")}`);
      await grow(p, 6); await hush(p); await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 100; a.g.s.wallet.gems = 80; a.refresh(); }); await p.waitForTimeout(300);
      bad = [...await audit(p, ".hud"), ...await audit(p, ".orders"), ...await audit(p, ".bottom")]; ok(!bad.length, `${at}, поле: ${bad.join("; ")}`); await shot(p, `langs-board-${w}x${h}-pt`);
      for (const kind of ["menu", "energy", "shop", "storage", "book", "tasks", "calendar", "guide"]) {
        await openWin(p, kind);
        bad = await audit(p, ".modal"); ok(!bad.length, `${at}, окно ${kind}: ${bad.slice(0, 4).join("; ")}`);
        if (kind === "energy") { const b = await S(p, () => { const n = [...document.querySelectorAll(".modal .btn")].find((x) => x.querySelector(".ic") && /100/.test(x.textContent)); return { off: n?.disabled || n?.getAttribute("aria-disabled") === "true", text: document.querySelector(".modal").textContent }; }); ok(b.off && b.text.includes(PT["energy.almostFull"]), `${at}: при полном запасе энергия за кристаллы не продаётся — «${PT["energy.almostFull"]}»`); await shot(p, `langs-energy-${w}x${h}-pt`); }
      }
      await shut(p);
      // Цепочка из заказа.
      await p.locator(".order:not(.ready) .want").first().click(); await p.waitForSelector(".modal:not([hidden]) .chainrow"); bad = await audit(p, ".modal"); ok(!bad.length, `${at}, цепочка: ${bad.join("; ")}`);
      const row = await S(p, () => { const r = document.querySelector(".chainrow").getBoundingClientRect(), w = document.querySelector(".win .scroll").getBoundingClientRect(), tops = new Set([...document.querySelectorAll(".chainrow .step:not(.gen)")].map((n) => Math.round(n.getBoundingClientRect().top))); return { fits: r.left >= w.left - 1 && r.right <= w.right + 1, rows: tops.size }; });
      ok(row.fits && row.rows === 1, `${at}: цепочка — одна строка в окне: ${JSON.stringify(row)}`); await shut(p);
      await S(p, () => window.__game.goManor()); await p.waitForSelector(".mpanel .task"); await p.waitForTimeout(500); bad = [...await audit(p, ".mpanel"), ...await audit(p, ".mhead")]; ok(!bad.length, `${at}, усадьба: ${bad.join("; ")}`);
      ok(!(await S(p, () => document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1)), `${at}: прокрутки страницы нет`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
    if (go.includes("default")) {
      // Без ?lang и без сохранения язык берётся у браузера: pt-BR и pt-PT — португальский, ru и kk — русский, остальное — английский.
      for (const [locale, lang, title] of [["pt-BR", "pt", "Mansão do Farol"], ["pt-PT", "pt", "Mansão do Farol"], ["ru-RU", "ru", "Усадьба у маяка"], ["kk-KZ", "ru", "Усадьба у маяка"], ["de-DE", "en", "Lighthouse Manor"], ["en-US", "en", "Lighthouse Manor"]]) {
        const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale }), p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
        await p.goto(`${base}?debug=1`); const splash = await p.evaluate(() => document.querySelector("#splash h1")?.textContent ?? document.title);
        await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K });
        const got = await p.evaluate(() => ({ lang: document.documentElement.lang, go: document.querySelector(".intro .btn")?.textContent, saved: window.__game.g.s.settings.lang ?? null }));
        ok(got.go === UI(lang)["intro.go"] && got.lang === lang && splash === title, `браузер ${locale}: игра на ${lang}, заставка «${splash}», кнопка «${got.go}»`);
        ok(got.saved === null, `браузер ${locale}: язык браузера выбором игрока не считается и в сохранение не пишется`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
      }
      // ?lang=pt сильнее языка браузера.
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }), p = await ctx.newPage(); await p.goto(`${base}?debug=1&lang=pt`); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K });
      ok((await p.locator(".intro .btn").textContent()) === PT["intro.go"] && (await p.title()) === "Mansão do Farol", "?lang=pt: игра и заставка на португальском"); await ctx.close();
    }
  },
  async chain() {
    // Цепочка предмета открывается из несобранного заказа и из карточки предмета; собранный заказ по нажатию сдаётся, как раньше.
    // Заодно: каждый атлас скачан один раз, а одиночный предмет в заказе не оставляет пустого места.
    const RU = UI("ru");
    for (const [w, h] of part("chain", [[375, 667], [844, 390], [1440, 900]])) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: K > 1 && w * h > 7e5 ? 1 : 2, locale: "ru-RU" }), at = `${w}×${h}`, got = [];
      ctx.on("request", (r) => { if (/atlas\/.*\.(webp|png|avif)/.test(r.url())) got.push(r.url().split("/").pop().split("?")[0]); });
      const p = await open({ ctx });
      // Атласы: по одной загрузке на картинку, сколько бы мест их ни показывало (поле, заказы, окна).
      await openWin(p, "guide"); await shut(p);
      const twice = got.filter((u, i) => got.indexOf(u) !== i); ok(got.length >= 2 && !twice.length, `${at}: каждый атлас скачан один раз: ${got.join(", ")}`);
      // Заказ Марка из одного предмета: рядом с предметом название, а где ему тесно — предмет стоит по центру.
      const one = await S(p, () => { const c = document.querySelector(".order.n1"), r = c.getBoundingClientRect(), w = c.querySelector(".wants").getBoundingClientRect(), i = c.querySelector(".want").getBoundingClientRect(), t = c.querySelector(".what"), tr = t.getBoundingClientRect(), shown = t.checkVisibility() && tr.width > 0;
        return { card: Math.round(r.width), icon: Math.round(i.width), name: shown ? t.textContent : "", font: shown ? parseFloat(getComputedStyle(t).fontSize) : 14, cut: shown && (t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 6), off: Math.round(Math.abs((i.left + i.right) / 2 - (w.left + w.right) / 2)), inside: !shown || (tr.left >= r.left && tr.right <= r.right + 0.5 && tr.bottom <= r.bottom + 0.5), tall: r.height > 165 }; });
      ok(one.tall || one.name || one.off <= 2, `${at}: одиночный предмет заказа — с названием или по центру: ${JSON.stringify(one)}`);
      ok(!one.cut && one.inside && one.font >= 14 && one.icon >= 38, `${at}: название в заказе не обрезано и в карточке, 14 px и крупнее, предмет от 38 px: ${JSON.stringify(one)}`);
      await shot(p, `chain-order-${w}x${h}`);
      // Несобранный заказ: нажатие на предмет открывает цепочку, заказ не сдаётся.
      await p.locator(".order:not(.ready) .want").first().click(); ok(await soon(p, () => !!document.querySelector(".modal:not([hidden]) .chainrow"), null, 2500), `${at}: нажатие на предмет несобранного заказа открыло цепочку`);
      const row = await S(p, () => { const steps = [...document.querySelectorAll(".chainrow .step:not(.gen)")], r = document.querySelector(".chainrow").getBoundingClientRect(), w = document.querySelector(".win .scroll").getBoundingClientRect();
        return { title: document.querySelector(".win h2").textContent, gens: document.querySelectorAll(".chainrow .step.gen").length, n: steps.length, need: steps.findIndex((n) => n.classList.contains("need")) + 1, mine: steps.findIndex((n) => n.classList.contains("mine")) + 1, unknown: steps.filter((n) => n.classList.contains("unknown")).length, rows: new Set(steps.map((n) => Math.round(n.getBoundingClientRect().top))).size, fits: r.left >= w.left - 1 && r.right <= w.right + 1, cell: Math.round(steps[0].getBoundingClientRect().width), legend: document.querySelector(".legend")?.textContent ?? "", labels: steps.map((n) => n.getAttribute("aria-label")) }; });
      ok(row.title === WORDS["chain.tools"] && row.gens === 1 && row.n === BAL.chains.tools.levels && row.need === 3 && row.mine === 1, `${at}: цепочка инструментов: ящик, ${row.n} уровней, заказу нужен 3-й, у игрока 1-й: ${JSON.stringify({ ...row, labels: undefined })}`);
      ok(row.rows === 1 && row.fits && row.cell >= 28, `${at}: цепочка — одна строка в окне, клетка ${row.cell} px`);
      ok(row.unknown === row.n - 2 && row.labels[2].includes(WORDS["item.tools.3"]) && row.labels[2].includes(RU["chain.need"]) && row.labels[0].includes(RU["chain.have"]) && row.labels[1].includes(RU["book.unknown"]), `${at}: нужный заказу уровень виден, ненайденные — силуэтами: ${row.labels.slice(0, 3).join(" | ")}`);
      ok(row.legend.includes(RU["chain.have"]) && row.legend.includes(RU["chain.need"]), `${at}: под строкой подписи к цветам: «${row.legend}»`);
      const bad = await audit(p, ".modal"); ok(!bad.length, `${at}: окно цепочки — ${bad.join("; ")}`); await shot(p, `chain-${w}x${h}`);
      ok((await state(p)).stats.orders === 0, `${at}: заказ при этом не сдан`);
      await p.keyboard.press("Escape"); ok(await soon(p, () => document.querySelector(".modal").hidden, null, 2000), `${at}: Escape закрывает цепочку`);
      // С клавиатуры: Enter на карточке несобранного заказа открывает цепочку недостающего предмета, заказ не сдаётся.
      await p.waitForTimeout(560); await S(p, () => document.querySelector(".order:not(.ready):not(.tip)").focus()); await p.keyboard.press("Enter");
      ok(await soon(p, () => !!document.querySelector(".modal:not([hidden]) .chainrow .step.need"), null, 2500) && (await state(p)).stats.orders === 0, `${at}: Enter на несобранном заказе открыл цепочку нужного предмета`);
      await p.keyboard.press("Escape"); await soon(p, () => document.querySelector(".modal").hidden, null, 2000); await p.waitForTimeout(560);
      // Собранный заказ: нажатие на предмет в нём сдаёт заказ, цепочка не открывается.
      for (let k = 0; k < 3; k++) { const q = await S(p, () => window.__game.g.hint(false, 0)); await drag(p, ...q); await soon(p, (n) => window.__game.g.s.stats.merges === n, k + 1, 2000); }
      await p.waitForSelector(".order.ready .want"); await p.locator(".order.ready .want").first().click();
      ok(await soon(p, () => window.__game.g.s.stats.orders === 1, null, 3000) && (await S(p, () => document.querySelector(".modal").hidden)), `${at}: нажатие на предмет собранного заказа сдаёт заказ, цепочка не открывается`);
      // Карточка предмета (после обучения она на месте подсказки): «i» у названия открывает цепочку с этим предметом.
      await grow(p, 3); await hush(p);
      const nail = await S(p, () => window.__game.g.s.board.findIndex((c) => c.s === 0 && c.p?.id === "tools.1")); await tap(p, nail);
      ok(await soon(p, () => !!document.querySelector(".card .txt.info"), null, 2500), `${at}: у предмета в карточке название — кнопка цепочки`);
      const info = await S(p, () => { const n = document.querySelector(".card .txt.info"), b = n.getBoundingClientRect(), i = n.querySelector(".i"); return { w: Math.round(b.width), h: Math.round(b.height), badge: !!i && i.checkVisibility(), label: n.getAttribute("aria-label") ?? "" }; });
      ok(info.h >= 43.5 && info.w >= 43.5 && info.badge && info.label.includes(RU["card.info"]), `${at}: кнопка цепочки от 44 px, значок «i» виден, подписана: ${JSON.stringify(info)}`);
      const low = await audit(p, ".bottom"); ok(!low.length, `${at}: карточка предмета — ${low.join("; ")}`);
      await p.locator(".card .txt.info").click(); ok(await soon(p, () => document.querySelector(".modal:not([hidden]) .chainrow .step.cur b")?.textContent === "1", null, 2500), `${at}: «i» открыл цепочку, текущий уровень отмечен`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await ctx.close();
    }
  },
  async ready() {
    const twice = (log) => log.some((x, i) => i && x === log[i - 1]);
    const hide = (p, on) => S(p, (on) => { Object.defineProperty(document, "hidden", { value: on, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, on);
    const snap = (p) => S(p, () => { const a = window.__game; return { hush: [...a.hush], frozen: !!a.st.frozen, paused: !!a.audio.paused, hidden: document.hidden, win: a.win.kind ?? "", screen: a.screen, dialog: !!a.inDialog, play: [...(window.__sdk?.play ?? [])], ready: window.__sdk?.ready ?? 0, load: [...(window.__sdk?.load ?? [])], ads: a.ads.available, adBtns: document.querySelectorAll(".btn.ad, .mini.ad").length }; });
    const boot = async (mode, mock, extra = {}) => {
      const env = extra.basic ? { CG_BASIC: "1" } : {};
      const prev = process.env.CG_BASIC; if (extra.basic) process.env.CG_BASIC = "1"; else delete process.env.CG_BASIC;
      const srv = await createServer({ mode, cacheDir: `node_modules/.vite-e2e-ready-${mode}-${extra.basic ? "b" : "f"}-${process.pid}`, server: { port: 6100 + Math.floor(Math.random() * 80), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error", define: extra.basic ? { __CG_BASIC__: "true" } : undefined });
      await srv.listen();
      if (prev === undefined) delete process.env.CG_BASIC; else process.env.CG_BASIC = prev;
      const p = await (await browser.newContext({ viewport: extra.w ? { width: extra.w, height: extra.h } : { width: 375, height: 667 }, locale: extra.lang === "en" ? "en-US" : "ru-RU" })).newPage();
      p.errors = []; p.setDefaultTimeout(8000 * K); p.on("pageerror", (e) => p.errors.push(String(e)));
      await p.addInitScript(() => { window.__sdk = { ready: 0, play: [], load: [], ads: 0 }; });
      await p.route(mock.url, (r) => r.fulfill({ contentType: "text/javascript", body: mock.body }));
      await p.goto(srv.resolvedUrls.local[0] + `?debug=1&lang=${extra.lang ?? "ru"}`);
      await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K });
      return { p, srv };
    };
    const shut = async ({ p, srv }, mode, basic) => { ok(!p.errors.length, `${mode}${basic ? " basic" : ""}: ошибки ${p.errors.join("; ")}`); await p.context().close(); await srv.close(); rmSync(`node_modules/.vite-e2e-ready-${mode}-${basic ? "b" : "f"}-${process.pid}`, { recursive: true, force: true }); };

    const yaMock = { url: "**/sdk.js", body: `window.YaGames={init:async()=>({features:{LoadingAPI:{ready(){window.__sdk.ready++}},GameplayAPI:{start(){window.__sdk.play.push("start")},stop(){window.__sdk.play.push("stop")}}},environment:{i18n:{lang:"ru"}},serverTime:()=>Date.now(),getPlayer:async()=>({getData:async()=>({}),setData:async()=>{}}),getPayments:async()=>{throw new Error("нет")},adv:{showRewardedVideo:({callbacks:c})=>{window.__sdk.ads++;c.onOpen&&c.onOpen();setTimeout(()=>{c.onRewarded&&c.onRewarded();c.onClose&&c.onClose()},400)},showFullscreenAdv:({callbacks:c})=>{window.__sdk.ads++;c.onOpen&&c.onOpen();setTimeout(()=>c.onClose&&c.onClose(true),400)}}})}` };
    const cgMock = { url: "**/crazygames-sdk-v3.js", body: `window.CrazyGames={SDK:{environment:"local",init:async()=>{},game:{loadingStart(){window.__sdk.load.push("start")},loadingStop(){window.__sdk.ready++;window.__sdk.load.push("stop")},gameplayStart(){window.__sdk.play.push("start")},gameplayStop(){window.__sdk.play.push("stop")},settings:{muteAudio:false},addSettingsChangeListener(){}},ad:{requestAd(type,cb){window.__sdk.ads++;cb.adStarted&&cb.adStarted();setTimeout(()=>cb.adFinished&&cb.adFinished(),400)}},data:{getItem(){return null},setItem(){}},user:{systemInfo:{locale:"ru"}}}}` };
    const pokiMock = { url: "**/poki-sdk.js", body: `window.PokiSDK={init:async()=>{},gameLoadingFinished(){window.__sdk.ready++},gameplayStart(){window.__sdk.play.push("start")},gameplayStop(){window.__sdk.play.push("stop")},commercialBreak:async(on)=>{on&&on();await new Promise(r=>setTimeout(r,400))},rewardedBreak:async(on)=>{window.__sdk.ads++;on&&on();await new Promise(r=>setTimeout(r,400));return true}}` };

    {
      const g = await boot("yandex", yaMock, { lang: "ru" }); const { p } = g;
      let v = await snap(p); ok(v.ready === 1, `Яндекс: LoadingAPI.ready один раз при готовности, сейчас ${v.ready}`);
      ok(v.dialog && !v.play.includes("start"), `Яндекс: на вступлении геймплей ещё не начат: ${v.play.join(",")}`);
      await skipIntro(p); await p.waitForTimeout(200); v = await snap(p);
      ok(v.play.at(-1) === "start" && !twice(v.play), `Яндекс: после «Начать ремонт» gameplayStart, без двойных вызовов: ${v.play.join(",")}`);
      await p.keyboard.press("p"); await p.waitForTimeout(350); v = await snap(p);
      ok(v.win === "menu" && v.play.at(-1) === "stop" && !twice(v.play), `Яндекс: P открывает меню и gameplayStop: ${JSON.stringify({ win: v.win, play: v.play })}`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(350); v = await snap(p);
      ok(!v.win && v.play.at(-1) === "start" && !twice(v.play), `Яндекс: Escape закрывает меню и gameplayStart: ${v.play.join(",")}`);
      const sound0 = await S(p, () => ({ music: window.__game.g.s.settings.music, sfx: window.__game.g.s.settings.sfx }));
      await p.keyboard.press("m"); await p.waitForTimeout(80); const sound1 = await S(p, () => ({ music: window.__game.g.s.settings.music, sfx: window.__game.g.s.settings.sfx }));
      ok(sound1.music === !sound0.music && sound1.sfx === !sound0.sfx, `M переключает звук: ${JSON.stringify(sound0)} → ${JSON.stringify(sound1)}`);
      await p.keyboard.press("m");
      await hide(p, true); await p.waitForTimeout(80); v = await snap(p);
      ok(v.hush.includes("hidden") && v.paused && v.play.at(-1) === "stop" && !twice(v.play), `Яндекс: вкладка скрыта — звук и геймплей стоят: ${JSON.stringify(v)}`);
      await hide(p, false); await p.waitForTimeout(80); v = await snap(p);
      ok(!v.hush.includes("hidden") && !v.paused && v.play.at(-1) === "start" && !twice(v.play), `Яндекс: вкладка снова видна — звук и геймплей вернулись: ${JSON.stringify(v)}`);
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet.energy = 0; g.s.energyAt = g.now; a.refresh(); a.open("energy"); });
      await p.waitForTimeout(400); await p.locator(".w-energy .btn.ad").click(); await p.waitForTimeout(80); v = await snap(p);
      ok(v.frozen && v.hush.includes("platform") && v.paused && v.play.at(-1) === "stop" && !twice(v.play), `Яндекс: ролик ставит игру и звук на паузу: ${JSON.stringify(v)}`);
      await p.waitForTimeout(500); v = await snap(p);
      ok(!v.frozen && !v.hush.includes("platform") && v.ready === 1 && !twice(v.play), `Яндекс: после ролика игра продолжается, ready по-прежнему один: ${JSON.stringify({ frozen: v.frozen, ready: v.ready, play: v.play })}`);
      await shot(p, "ready-yandex"); await shut(g, "yandex");
    }
    {
      const g = await boot("poki", pokiMock); const { p } = g;
      let v = await snap(p); ok(v.ready === 1, `Poki: gameLoadingFinished один раз, сейчас ${v.ready}`);
      ok(!v.play.includes("start"), `Poki: до первого действия gameplayStart нет: ${v.play.join(",")}`);
      await skipIntro(p); await p.waitForTimeout(200); v = await snap(p);
      ok(v.play.at(-1) === "start" && !twice(v.play), `Poki: после первого действия gameplayStart: ${v.play.join(",")}`);
      await hide(p, true); await p.waitForTimeout(80); v = await snap(p);
      ok(v.paused && v.play.at(-1) === "stop" && !twice(v.play), `Poki: вкладка скрыта: ${JSON.stringify({ paused: v.paused, play: v.play })}`);
      await hide(p, false); await p.waitForTimeout(80); v = await snap(p);
      ok(!v.paused && v.play.at(-1) === "start" && !twice(v.play), `Poki: вкладка видна: ${v.play.join(",")}`);
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet.energy = 0; g.s.energyAt = g.now; a.refresh(); a.open("energy"); });
      await p.waitForTimeout(400); await p.locator(".w-energy .btn.ad").click(); await p.waitForTimeout(80); v = await snap(p);
      ok(v.frozen && v.paused && v.play.at(-1) === "stop" && !twice(v.play), `Poki: ролик — пауза: ${JSON.stringify({ frozen: v.frozen, play: v.play })}`);
      await p.waitForTimeout(500); v = await snap(p);
      ok(!v.frozen && v.ready === 1 && !twice(v.play), `Poki: после ролика без двойных stop/start: ${v.play.join(",")}`);
      await shut(g, "poki");
    }
    {
      const g = await boot("crazygames", cgMock); const { p } = g;
      let v = await snap(p); ok(v.ready === 1 && v.load.includes("start") && v.load.includes("stop"), `CrazyGames: loadingStart/Stop, ready один: ${JSON.stringify(v.load)} ready=${v.ready}`);
      await skipIntro(p); await p.waitForTimeout(200); v = await snap(p);
      ok(v.play.at(-1) === "start" && !twice(v.play), `CrazyGames Full: gameplayStart: ${v.play.join(",")}`);
      ok(v.ads, "CrazyGames Full: ролики доступны");
      await hide(p, true); await p.waitForTimeout(80); v = await snap(p);
      ok(v.paused && v.play.at(-1) === "stop" && !twice(v.play), `CrazyGames: вкладка скрыта: ${v.play.join(",")}`);
      await hide(p, false); await p.waitForTimeout(80);
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet.energy = 0; g.s.energyAt = g.now; a.refresh(); a.open("energy"); });
      await p.waitForTimeout(400); ok(await p.locator(".w-energy .btn.ad").count() === 1, "CrazyGames Full: кнопка ролика на месте");
      await p.locator(".w-energy .btn.ad").click(); await p.waitForTimeout(80); v = await snap(p);
      ok(v.frozen && v.paused && v.play.at(-1) === "stop" && !twice(v.play), `CrazyGames: ролик — пауза: ${v.play.join(",")}`);
      await p.waitForTimeout(500); v = await snap(p); ok(!v.frozen && !twice(v.play) && v.ready === 1, `CrazyGames: после ролика: ${v.play.join(",")}`);
      await shut(g, "crazygames");
    }
    {
      const g = await boot("crazygames", cgMock, { basic: true }); const { p } = g;
      await skipIntro(p); await grow(p, 6);
      await S(p, () => { const a = window.__game, g = a.g; Object.assign(g.s.ftue, { step: 7, done: true }); g.s.wallet.energy = 0; g.s.energyAt = g.now; a.refresh(); a.open("energy"); });
      await p.waitForTimeout(450);
      let v = await snap(p); const ads = await S(p, () => ({ available: window.__game.ads.available, rewarded: window.__game.pf.hasRewarded(), labels: [...document.querySelectorAll("button")].map((b) => b.textContent).filter((t) => /ролик|видео|реклам|бесплатн/i.test(t ?? "")) }));
      ok(!ads.available && !ads.rewarded && ads.labels.length === 0 && (await p.locator(".btn.ad, .mini.ad").count()) === 0, `CrazyGames Basic: кнопок ролика нет: ${JSON.stringify(ads)} energy=${JSON.stringify(v)}`);
      await shot(p, "ready-cg-basic");
      await S(p, () => window.__game.win.close()); await p.waitForTimeout(200);
      await S(p, () => { const a = window.__game, g = a.g; Object.assign(g.s.wallet, { gems: 50, coins: 500, energy: 20 }); g.s.ftue.done = true; a.refresh(); a.open("shop"); });
      await p.waitForTimeout(400);
      ok((await p.locator(".btn.ad, .mini.ad").count()) === 0, "CrazyGames Basic: в магазине нет кнопок ролика");
      const asked = await S(p, () => window.__sdk.ads); ok(asked === 0, `CrazyGames Basic: SDK рекламы не вызывался (${asked})`);
      await shut(g, "crazygames", true);
    }
  },
  /**
   * Список «Нельзя сломать» версии 0.4: по одной короткой проверке на пункт, на экранах из списка — телефон 390×844 и
   * 375×667, компьютер 1280×800 и 1920×1080, по-русски и по-английски. Номер в квадратных скобках — пункт списка:
   * [1] крыльцо разрушено, а не затемнено, ремонт чинит своё; [2] кольцо света, вырезка поломки и «Цена»; [3] подсказка первого
   * отдыха ящика и порядок советов; [4] ролик на отдыхающем ящике и окно «Генераторы отдыхают»; [5] сообщения не закрывают
   * заказы; [6] рука и подсветка на шагах 5 и 6, семь шагов, перезагрузка; [7] компьютер: три колонки, берег по бокам, без
   * прокрутки, мышь; [8] ремонт за звёзды и монеты; [9] реклама между делами по часам; [10] в консоли нет ошибок — в конце
   * каждой части. Пункт [11], сборки площадок, проверяет tools/check-builds.mjs. Подробности каждого пункта разбирают свои
   * сценарии (ruin, rest, steps, desk, ads), а этот держит список целиком: упавшая строка называет пункт.
   */
  async guard() {
    const every = [[390, 844], [375, 667], [1280, 800], [1920, 1080]].flatMap((s) => ["ru", "en"].map((l) => [...s, l]));
    /** Каждый экран по разу, языки чередуются. */
    const once = [[390, 844, "ru"], [375, 667, "en"], [1280, 800, "en"], [1920, 1080, "ru"]];
    const NAMES = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/content.${lang}.json`, import.meta.url), "utf8"));
    /** Слова как на экране: игра ставит неразрывные пробелы, а «|» в строке — место, где узкая карточка прячет хвост фразы. */
    const plain = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", "");
    const end = async (p, at) => { ok(p.errors.length === 0, `${at} [10]: в консоли ошибки: ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close(); };
    /** Рука и подсказка бездействия убраны, затемнение снято: снимок картины от них не зависит. */
    const calm = async (p) => { await S(p, () => { const a = window.__game; a.lastInput = performance.now() + 6e4; a.board.stopHand(); a.spot.hide(true); }); await frames2(p); };

    /** Снимок картины места, когда она встала: два снимка подряд совпали. После входа в усадьбу и после сцены ремонта она ещё движется. */
    const steadyShot = async (p) => { let was = await sceneShot(p); for (let k = 0; k < 14; k++) { await p.waitForTimeout(150); const now = await sceneShot(p), moved = (await compare(p, [was, now])).changed[0]; if (moved < 0.002) return now; was = now; } return was; };

    // [1] и [2]. Крыльцо до ремонта нарисовано сломанным; ремонт ступеней чинит ступени, остальное остаётся сломанным.
    const ruin = async (w, h, lang) => {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, U = UI(lang), N = NAMES(lang), porch = ZONES.find((z) => z.id === "porch").tasks;
      await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); });
      ok(await soon(p, () => { const a = window.__game; return a.screen === "manor" && !a.going && !!a.manor.ruin && a.manor.glints.length === 1 && !!document.querySelector(".task .fix img")?.naturalWidth; }, null, 6000), `${at} [1]: усадьба открылась, картина крыльца собрана`);
      await calm(p);
      const look = () => S(p, () => {
        const a = window.__game, m = a.manor, g = m.glints[0], next = a.g.nextTask(), obj = next?.id.split(".")[1], q = a.regions.porch[obj], card = document.querySelector(".task"), c = card.getBoundingClientRect(), f = document.querySelector(".frame").getBoundingClientRect();
        // Слово, вырезка и цена не только есть в разметке, но и видны: у каждого есть размер, и оно лежит внутри карточки.
        const seen = (s) => { const n = card.querySelector(s), b = n?.getBoundingClientRect(); return !!b && b.width > 8 && b.height > 8 && b.left >= c.left - 1 && b.right <= c.right + 1 && b.top >= c.top - 1 && b.bottom <= c.bottom + 1 && n.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
        const img = card.querySelector(".fix img"), fix = card.querySelector(".fix")?.getBoundingClientRect(), lbl = card.querySelector(".lbl"), rw = [...card.querySelectorAll(".rws .rw")];
        return { ruined: !!m.ruin, eraser: !!m.clean, obj, rings: m.glints.length, lit: !!g && g.visible && g.alpha > 0.05, off: g && q ? Math.hypot(g.x / m.r.w - q.x, g.y / m.r.h - q.y) : 9,
          // Вырезка — вся картина «до», увеличенная вокруг точки: какой кусок попал в окошко, видно по тому, что лежит в его середине.
          thumb: { src: (img?.src ?? "").split("/").pop(), drawn: (img?.naturalWidth ?? 0) > 0, seen: seen(".fix .hole"), side: fix ? Math.min(fix.width, fix.height) / a.L.scale : 0,
            // miss — насколько середина куска ремонта далека от края окошка: меньше единицы — она в окошке (у края картины окошко сдвинуто внутрь).
            miss: (() => { if (!img || !q) return 9; const b = img.getBoundingClientRect(), h = card.querySelector(".fix .hole").getBoundingClientRect(); return +Math.max(Math.abs(b.left + q.x * b.width - h.left - h.width / 2) / (h.width / 2), Math.abs(b.top + q.y * b.height - h.top - h.height / 2) / (h.height / 2)).toFixed(3); })(), mid: img ? [0, 1].map((k) => { const b = img.getBoundingClientRect(), h = card.querySelector(".fix .hole").getBoundingClientRect(); return +(k ? (h.top + h.height / 2 - b.top) / b.height : (h.left + h.width / 2 - b.left) / b.width).toFixed(3); }) : [], zoom: img ? img.getBoundingClientRect().width / card.querySelector(".fix .hole").getBoundingClientRect().width : 0 },
          label: lbl?.textContent ?? "", labelSeen: seen(".lbl"), labelPx: lbl ? parseFloat(getComputedStyle(lbl).fontSize) : 0, price: rw.map((n) => n.textContent), star: !!rw[0]?.querySelector(".ic"), priceSeen: seen(".rws .rw"), name: card.querySelector("b")?.textContent ?? "",
          whole: c.left >= f.left - 1 && c.right <= f.right + 1 && c.top >= f.top - 1 && c.bottom <= f.bottom + 1 };
      });
      let v = await look();
      ok(v.ruined && !v.eraser, `${at} [1]: крыльцо до ремонта — нарисованная разруха, а не затемнённая готовая картина: ${JSON.stringify({ ruined: v.ruined, eraser: v.eraser })}`);
      ok(v.obj === "steps" && v.rings === 1 && v.lit && v.off < 0.01, `${at} [2]: кольцо света одно и стоит на следующем ремонте (ступени): ${JSON.stringify({ obj: v.obj, rings: v.rings, lit: v.lit, off: +v.off.toFixed(3) })}`);
      ok(/porch_old/.test(v.thumb.src) && v.thumb.drawn && v.thumb.seen && v.thumb.side >= 44 && v.thumb.zoom > 1.2 && v.thumb.miss < 0.7, `${at} [2]: в карточке вырезка поломки из картины «до», в окошке — ступени: ${JSON.stringify(v.thumb)}`);
      const stepsMid = v.thumb.mid;
      ok(v.label === U["manor.price"] && v.labelSeen && v.labelPx >= 14 && v.price.length === 1 && v.price[0] === "1/1" && v.star && v.priceSeen && v.whole && plain(v.name) === plain(N["task.porch.steps"]), `${at} [2]: в карточке «${U["manor.price"]}» и цена со звездой: ${JSON.stringify({ label: v.label, seen: v.labelSeen, px: v.labelPx, price: v.price, star: v.star, whole: v.whole, name: v.name })}`);
      const before = await steadyShot(p);
      await p.locator(".repair").click();
      await p.waitForFunction(() => !window.__game.manor.playing && window.__game.g.s.manor.done.length === 1, null, { timeout: 15000 * K });
      await endTalk(p); await soon(p, () => !window.__game.manor.playing && !window.__game.inDialog, null, 3000); await calm(p); await still(p, ".mpanel");
      v = await look();
      ok(v.obj === "door" && v.rings === 1 && v.off < 0.01 && /porch_old/.test(v.thumb.src) && v.thumb.miss < 0.7 && Math.hypot(v.thumb.mid[0] - stepsMid[0], v.thumb.mid[1] - stepsMid[1]) > 0.1 && plain(v.name) === plain(N["task.porch.door"]), `${at} [2]: после ремонта кольцо и вырезка перешли на дверь: ${JSON.stringify({ obj: v.obj, rings: v.rings, off: +v.off.toFixed(3), name: v.name, thumb: v.thumb, was: stepsMid })}`);
      const after = await steadyShot(p);
      // Готовое крыльцо — для сравнения: то, что починено, с ним совпадает, а что не починено — нет.
      await S(p, (all) => window.__game.manor.show("porch", all), porch); await frames2(p); const full = await steadyShot(p);
      const d = await S(p, async ([shots, regs]) => {
        const load = async (s) => createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()), ims = await Promise.all(shots.map(load)), W = ims[0].width, H = ims[0].height;
        const [A, B, F] = ims.map((im) => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d"); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; });
        const inside = (q, u, v, k) => [q, ...(q.also ?? [])].some((s) => ((u - s.x) / s.rx) ** 2 + ((v - s.y) / s.ry) ** 2 < k * k), names = Object.keys(regs);
        const areas = { around: (u, v) => names.every((k) => !inside(regs[k], u, v, 1.3)), ...Object.fromEntries(names.map((k) => [k, (u, v) => inside(regs[k], u, v, 0.75)])) };
        const solve = (G, r) => { const M = G.map((row, i) => [...row, r[i]]); for (let i = 0; i < 4; i++) { let p = i; for (let j = i + 1; j < 4; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; [M[i], M[p]] = [M[p], M[i]]; for (let j = 0; j < 4; j++) if (j !== i) { const k = M[j][i] / M[i][i]; for (let c = i; c < 5; c++) M[j][c] -= k * M[i][c]; } } return M.map((row, i) => row[4] / row[i]); };
        /**
         * Насколько в этом куске картина P — другой рисунок, чем Q, а не тот же рисунок другим тоном: от 0 до 1. Тон места меняется
         * с каждым ремонтом, поэтому точки прямо не сравнить. Для куска подбирается лучшая перекраска Q (своя смесь трёх цветов и
         * сдвиг на каждый цвет, как tone в zone-ruined.json), и считается, какую долю разброса цвета в P она не объясняет.
         * Затемнённая или перекрашенная картина объясняется почти целиком; нарисованная заново — нет.
         */
        const redrawn = (P, Q, where) => { const G = Array.from({ length: 4 }, () => [0, 0, 0, 0]), R = Array.from({ length: 3 }, () => [0, 0, 0, 0]), sum = [0, 0, 0], sq = [0, 0, 0]; let n = 0;
          for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!where(x / W, y / H)) continue; const i = (y * W + x) * 4, v = [Q[i] / 255, Q[i + 1] / 255, Q[i + 2] / 255, 1]; n++;
            for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) G[a][b] += v[a] * v[b];
            for (let c = 0; c < 3; c++) { const p = P[i + c] / 255; sum[c] += p; sq[c] += p * p; for (let a = 0; a < 4; a++) R[c][a] += v[a] * p; } }
          let left = 0, all = 0; for (let c = 0; c < 3; c++) { const T = solve(G, R[c]); left += sq[c] - T.reduce((s, t, a) => s + t * R[c][a], 0); all += sq[c] - sum[c] * sum[c] / n; }
          return all > 0 ? Math.max(0, Math.min(1, left / all)) : 0; };
        const over = (P, Q) => Object.fromEntries(Object.entries(areas).map(([k, where]) => [k, redrawn(P, Q, where)]));
        return { ruined: over(A, F), fixed: over(B, A), left: over(B, F) };
      }, [[before, after, full], await S(p, () => window.__game.regions.porch)]);
      const others = Object.keys(d.fixed).filter((k) => k !== "steps" && k !== "around"), pct = (o) => Object.entries(o).map(([k, x]) => `${k === "around" ? "вокруг" : k} ${(x * 100).toFixed(0)} %`).join(", ");
      // Затемнённая картина была бы готовой картиной другого тона — вся, точка в точку, и перекраска объяснила бы её целиком.
      // Здесь в куске каждого ремонта рисунок другой. На компьютере с видеокартой: ступени 74 %, дверь 73 %, перила 49 %, фонарь 77 %,
      // скамья 79 %, цветы 85 %; вокруг поломок до первого ремонта лежит паутина, поэтому «вокруг» судим после него (18–20 %).
      ok(["steps", ...others].every((k) => d.ruined[k] >= 0.35), `${at} [1]: крыльцо до ремонта разрушено, а не затемнено — в куске каждого ремонта нарисовано другое, чем на готовом крыльце: ${pct(d.ruined)}`);
      // Ремонт ступеней: ступени 56 %, остальное до 13 %.
      ok(d.fixed.steps >= 0.4 && others.every((k) => d.fixed[k] <= 0.25) && d.fixed.around <= 0.25, `${at} [1]: ремонт ступеней перерисовал ступени и только их: ${pct(d.fixed)}`);
      // После него: ступени 6 %, несломанное вокруг 18–20 %, остальные поломки от 42 %.
      ok(d.left.steps <= 0.15 && d.left.around <= 0.3 && others.every((k) => d.left[k] >= 0.3), `${at} [1]: ступени теперь как на готовом крыльце, остальное ещё сломано — отличия от готового: ${pct(d.left)}`);
      await end(p, at);
    };

    // [3], [4], [5]. Ящик опустел: сообщение первого отдыха, совет по порядку важности, ролик в карточке, окно, когда делать нечего.
    const CHAINS = Object.fromEntries(Object.entries(BAL.chains).map(([k, c]) => [k, c.levels])), MIN = { ru: "8 мин", en: "8m" };
    /**
     * Поле: ящик с одним зарядом и только то, что названо. order — собранный заказ, pair — пара для слияния, gen — второй ящик
     * с зарядами, repair — хватает на ремонт, gift — подарок в магазине, asleep — второй ящик тоже отдыхает, told — подсказка
     * первого отдыха уже была.
     */
    const lay = (p, o = {}) => S(p, (o) => {
      const a = window.__game, g = a.g; Object.assign(g.s.wallet, { energy: 50, coins: 0, gems: 20, stars: 0 }); g.s.energyAt = g.now;
      g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
      g.s.storage.items = []; g.s.pending = []; g.s.daily.boxClaimed = !o.gift; g.s.calendar.lastDay = "9999-12-31";
      // Коллекция собрана и награды взяты: находка из ящика не становится ещё одним делом.
      const all = Object.entries(o.chains).flatMap(([c, n]) => Array.from({ length: n }, (_, k) => `${c}.${k + 1}`)); Object.assign(g.s.collection, { found: [...all], claimed: [...all], chains: Object.keys(o.chains), album: true });
      g.s.ftue.tips = g.s.ftue.tips.filter((x) => x !== "rest"); if (o.told) g.s.ftue.tips.push("rest");
      g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k === 0 && o.order ? "tools.3" : ["garden.8", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
      const box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), far = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0).reverse();
      Object.assign(g.s.board[box].p, { charges: 1, lvl: 1 }); delete g.s.board[box].p.readyAt; delete g.s.board[box].p.adUsed;
      g.rng.weighted = (list) => list[0]; // из ящика выпадает гвоздь, а не монета: монету собирают нажатием, и это уже дело
      const items = [...(o.order ? [{ id: "tools.3" }] : []), ...(o.pair ? [{ id: "garden.3" }, { id: "garden.3" }] : []), ...(o.gen ? [{ id: "gen:shed", charges: 5 }] : []), ...(o.asleep ? [{ id: "gen:shed", charges: 0, readyAt: g.now + 125000 }] : [])];
      for (const x of items) g.s.board[far.shift()].p = { uid: ++g.s.uidSeq, ...x };
      if (o.repair) { const t = g.nextTask(); g.s.wallet.stars = t.stars; g.s.wallet.coins = t.coins; }
      a.restSeenAt = -1e9; a.restHint = null; a.eagerUntil = 0; a.queue.length = 0; a.toastQueue.length = 0; if (a.win.isOpen) a.win.close(); document.querySelector(".toasts").replaceChildren();
      a.board.select(-1); a.board.sync(); a.refresh(); return box;
    }, { ...o, chains: CHAINS });
    /**
     * Где лежат сообщение, панель заказов, её карточки и кнопки «Сдать». Короткое сообщение живёт полторы секунды, и медленный
     * сервер посмотрел бы на него слишком поздно, поэтому страница сама записывает каждое сообщение в тот кадр, когда оно встало
     * на место: window.__laid, по тексту.
     */
    const watch = (p) => S(p, () => { const laid = (window.__laid = {}), box = (n) => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }, norm = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", "");
      const tick = () => { const n = document.querySelector(".toast:not(.out)"); if (n && !n.getAnimations().some((a) => a.playState === "running")) laid[norm(n.textContent)] = { text: n.textContent, toast: box(n), orders: box(document.querySelector(".orders")), cards: [...document.querySelectorAll(".orders .order,.orders .go")].map(box), view: { w: innerWidth, h: innerHeight } }; requestAnimationFrame(tick); }; tick(); });
    const laid = async (p, text) => { await soon(p, (t) => !!window.__laid[t], plain(text), 3000); return S(p, (t) => window.__laid[t] ?? null, plain(text)); };
    const cross = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
    const clear = (r) => !!r && !cross(r.toast, r.orders) && r.cards.every((c) => !cross(r.toast, c)) && r.toast.l >= 0 && r.toast.t >= 0 && r.toast.r <= r.view.w + 0.5 && r.toast.b <= r.view.h + 0.5;
    const rest = async (w, h, lang) => {
      const p = await open({ w, h, lang, params: "&demo=1" }), at = `${w}×${h} ${lang}`, U = UI(lang), N = NAMES(lang), phone = h > w; await grow(p, 6); await watch(p);
      /** Совет на экране: строкой в карточке ящика (card), а где ей нет места — сообщением над карточкой (toast). Нет совета — пустая строка. */
      const said = (text, ms = 2500) => p.waitForFunction((t) => { const norm = (x) => String(x ?? "").replace(/\u00a0/g, " ").replace("|", ""), n = document.querySelector(".card .txt .adv"); return !!n && !!n.offsetParent && norm(n.innerText) === t ? "card" : norm(document.querySelector(".toast:not(.out)")?.textContent) === t ? "toast" : ""; }, plain(text), { timeout: K > 1 ? 1e4 : ms, polling: 16 }).then((x) => x.jsonValue(), () => "");
      // Первый отдых в жизни игрока, и доступно всё сразу: сообщение с временем отдыха, а совет — про самое важное, про заказ.
      const tip = U["tip.rest"].replace("{t}", MIN[lang]);
      let box = await lay(p, { order: true, pair: true, gen: true, repair: true, gift: true }); await tap(p, box);
      let r = await laid(p, tip);
      ok(!!r && (lang !== "ru" || plain(r.text).startsWith("Ящик отдыхает 8 мин")), `${at} [3]: ящик опустел — подсказка первого отдыха со временем из настроек ящика «${plain(tip)}»: на экране было ${await S(p, () => JSON.stringify(Object.keys(window.__laid)))}`);
      ok(clear(r) && r.cards.length >= 5, `${at} [5]: подсказка отдыха не закрывает заказы и лежит на экране целиком: ${JSON.stringify(r && { toast: r.toast, orders: r.orders, cards: r.cards.length })}`);
      // Ролик за отдыхающий ящик — в карточке ящика: кнопка видна, не мельче 44 px и ничем не закрыта.
      const free = await S(p, () => { const n = document.querySelector(".card .mini.free"); if (!n) return null; const b = n.getBoundingClientRect(), z = window.__game.L.scale, top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { text: n.textContent, w: Math.round(b.width / z), h: Math.round(b.height / z), seen: n.checkVisibility({ visibilityProperty: true, opacityProperty: true }), open: !!top && n.contains(top), off: n.disabled }; });
      ok(free && free.text.startsWith(U["card.free"]) && free.w >= 44 && free.h >= 44 && free.seen && free.open && !free.off, `${at} [4]: на отдыхающем ящике кнопка ролика «${U["card.free"]}»: ${JSON.stringify(free)}`);
      // Порядок важности: заказ, слияние, другой ящик, ремонт, награда. Каждый раз доступно и всё, что ниже по списку.
      const ladder = [["order", "rest.order", { order: true, pair: true, gen: true, repair: true, gift: true }], ["pair", "rest.pair", { pair: true, gen: true, repair: true, gift: true }], ["gen", "rest.gen", { gen: true, repair: true, gift: true }], ["manor", "rest.manor", { repair: true, gift: true }], ["shop", "rest.shop", { gift: true }]];
      for (const [kind, key, o] of ladder) {
        const text = U[key].replace("{name}", N["gen.shed"]);
        if (kind !== "order") { box = await lay(p, { ...o, told: true }); await tap(p, box); await soon(p, (i) => !!window.__game.g.cell(i).p.readyAt, box, 2000); }
        const core = await S(p, () => { const m = window.__game.g.restAdvice(); return { kind: m.kind, idle: m.idle, stuck: m.stuck }; });
        if (kind === "shop") {
          // Остался только подарок: на поле и в усадьбе делать нечего, поэтому игра открывает окно «Генераторы отдыхают»,
          // а награда в нём — ссылка на магазин.
          const opened = await p.waitForSelector(".modal:not([hidden]) .win.w-rest .tile", { timeout: 6000 * K }).then(() => true, () => false), tiles = await S(p, () => [...document.querySelectorAll(".w-rest .tile span")].map((x) => x.textContent));
          ok(core.kind === kind && core.stuck && opened && tiles.join() === U["nav.shop"], `${at} [3]: доступна только награда — совет последний по важности, в окне ссылка «${U["nav.shop"]}»: ${JSON.stringify({ core, tiles })}`);
          await shut(p); continue;
        }
        // На телефоне стоя строка совета в карточку не помещается: совет приходит сообщением, а после сообщения о времени
        // отдыха — по нажатию на пустой ящик. Поэтому, если совета ещё нет, нажимаем на ящик, как сделал бы игрок.
        let where = await said(text, 1800);
        for (let k = 0; !where && k < 2; k++) { await p.waitForTimeout(700); await tap(p, box); where = await said(text, 2500); }
        const win = await S(p, () => window.__game.win.kind ?? "");
        ok(core.kind === kind && !core.stuck && where === (phone ? "toast" : "card") && !win, `${at} [3]: доступно ${Object.keys(o).join(", ")} — совет «${plain(text)}» (${kind}) ${phone ? "сообщением" : "строкой в карточке"}: ${JSON.stringify({ core, where, win })}`);
        if (where === "toast") { r = await laid(p, text); ok(clear(r), `${at} [5]: сообщение «${plain(text)}» не закрывает заказы: ${JSON.stringify(r && { toast: r.toast, orders: r.orders })}`); }
      }
      // Самое длинное сообщение игры на этом языке тоже не ложится на заказы.
      const long = Object.entries(U).filter(([k, x]) => /^(toast|tip)\./.test(k) && !x.includes("{")).map(([, x]) => x).sort((a, b) => b.length - a.length)[0];
      box = await lay(p, { order: true, told: true }); await S(p, (t) => window.__game.toast(t, true), long); r = await laid(p, long);
      ok(clear(r) && r.cards.length >= 5, `${at} [5]: самое длинное сообщение (${long.length} букв) не закрывает заказы и кнопку «Сдать»: ${JSON.stringify(r && { toast: r.toast, orders: r.orders, cards: r.cards.length })}`);
      // Ходов нет совсем, все ящики отдыхают: окно «Генераторы отдыхают» с ускорением за ролик.
      box = await lay(p, { asleep: true, told: true }); await tap(p, box);
      ok(await p.waitForSelector(".modal:not([hidden]) .win.w-rest", { timeout: 6000 * K }).then(() => true, () => false), `${at} [4]: ходов нет — открылось окно «${U["rest.title"]}»: ${await S(p, () => { const m = window.__game.g.restAdvice(); return JSON.stringify({ kind: m.kind, idle: m.idle, stuck: m.stuck }); })}`);
      await still(p, ".modal");
      const win = await S(p, () => { const n = document.querySelector(".modal:not([hidden]) .win.w-rest"); if (!n) return null; const b = n.getBoundingClientRect(), ad = n.querySelector(".btn.ad"); return { title: n.querySelector("h2").textContent, ad: ad?.textContent ?? null, adOn: !!ad && !ad.disabled, timer: n.querySelector(".huge")?.textContent ?? "", inside: b.left >= -0.5 && b.top >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5, wide: document.documentElement.scrollWidth - innerWidth }; });
      ok(win && plain(win.title) === plain(U["rest.title"]) && /^\d:\d\d$/.test(win.timer) && win.inside && win.wide <= 0, `${at} [4]: окно «${U["rest.title"]}» с временем до ближайшего ящика, целиком на экране: ${JSON.stringify(win)}`);
      ok(U["rest.ad"] === U["card.free"] && win?.ad?.includes(U["card.free"]) && win.adOn, `${at} [4]: с ?demo=1 в окне есть «${U["card.free"]}», та же подпись, что на карточке: ${JSON.stringify({ ad: win?.ad, rest: U["rest.ad"], card: U["card.free"] })}`);
      await shut(p);
      // Ролик из карточки досмотрен: ящик снова полон. Перед нажатием ждём защиту от двойного касания: ящик нажат только что.
      box = await lay(p, { order: true, told: true }); await tap(p, box); await p.waitForSelector(".card .mini.free", { timeout: 4000 * K }).catch(() => {}); await p.waitForTimeout(560);
      await p.locator(".card .mini.free").click({ timeout: 4000 * K }).catch(() => {});
      ok(await soon(p, (i) => { const x = window.__game.g.cell(i).p; return x.charges > 0 && !x.readyAt; }, box, 9000), `${at} [4]: ролик из карточки досмотрен — ящик наполнен: ${await S(p, (i) => JSON.stringify(window.__game.g.cell(i).p), box)}`);
      await end(p, at);
    };

    // [6]. Обучение из семи шагов мышью; на шагах 5 и 6 рука и подсветка стоят на цели и возвращаются после простоя; перезагрузка.
    const ftue = async (w, h, lang) => {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`;
      const now = () => S(p, () => window.__game.g.ftueNow()), reached = (n) => soon(p, (k) => window.__game.g.ftueNow() === k, n, 4000);
      const pair = (web) => S(p, (w) => (w ? window.__game.g.hint(true, 1) : window.__game.g.hint(false, 0)), web);
      const merge = async () => { const n = (await state(p)).stats.merges; await drag(p, ...(await pair(false))); return soon(p, (n) => window.__game.g.s.stats.merges === n + 1, n, 3000); };
      /** Рука и подсветка на экране, и окна подсветки лежат на том, о чём урок: клетки поля и элементы панелей. Ответ — чего не хватает. */
      const lit = async (cells, sels = []) => {
        if (!(await soon(p, () => window.__game.board.handShown && window.__game.spot.shown, null, 5000))) return S(p, () => `рука ${window.__game.board.handShown}, подсветка ${window.__game.spot.shown}`);
        // Рука встаёт на место кадром позже, чем появляется: ждём её у цели, а не меряем первый кадр.
        await soon(p, (cells) => { const a = window.__game, hd = a.board.hand, pts = cells.map((i) => a.board.global(i)), m = a.L.board.cell; return !pts.length || (hd.x >= Math.min(...pts.map((q) => q.x)) - m && hd.x <= Math.max(...pts.map((q) => q.x)) + m && hd.y >= Math.min(...pts.map((q) => q.y)) - m && hd.y <= Math.max(...pts.map((q) => q.y)) + m); }, cells, 2500);
        return S(p, ([cells, sels]) => { const a = window.__game, k = a.L.scale, f = document.querySelector(".frame").getBoundingClientRect(), holes = a.spot.holes, inside = (x, y) => holes.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
          // Сама рука — у цели: на клетке урока, а для пары — на пути от одной клетки к другой (с запасом в клетку: она качается).
          const hd = a.board.hand, pts = cells.map((i) => a.board.global(i)), m = a.L.board.cell, away = pts.length && !(hd.x >= Math.min(...pts.map((q) => q.x)) - m && hd.x <= Math.max(...pts.map((q) => q.x)) + m && hd.y >= Math.min(...pts.map((q) => q.y)) - m && hd.y <= Math.max(...pts.map((q) => q.y)) + m);
          return [...(away ? [`рука в стороне от цели: ${Math.round(hd.x)}, ${Math.round(hd.y)} при цели ${pts.map((q) => Math.round(q.x) + ", " + Math.round(q.y)).join(" и ")}`] : []), ...cells.filter((i) => { const q = a.board.global(i); return !inside(q.x, q.y); }).map((i) => "клетка " + i + " не подсвечена"), ...sels.filter((s) => { const n = document.querySelector(s); if (!n) return true; const b = n.getBoundingClientRect(); return !inside((b.left + b.width / 2 - f.left) / k, (b.top + b.height / 2 - f.top) / k); }).map((s) => s + " не подсвечен")].join(", "); }, [cells, sels]);
      };
      /**
       * Простой. Игрок нажал на ящик — рука и затемнение уходят: он занят. Дальше он ничего не трогает, и они возвращаются сами,
       * к тому же уроку. Что рука уходила, страница отмечает сама: медленный сервер посмотрел бы слишком поздно.
       */
      const idle = async (step, cells, sels) => {
        await S(p, () => { window.__gone = false; const a = window.__game, t0 = performance.now(), tick = () => { if (!a.board.handShown && !a.spot.shown) window.__gone = true; else if (performance.now() - t0 < 6000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
        const n = (await state(p)).stats.taps; await tap(p, toolbox);
        ok(await soon(p, (n) => window.__game.g.s.stats.taps === n + 1, n, 2500) && await soon(p, () => window.__gone, null, 2500), `${at} [6]: шаг ${step}, игрок нажал на ящик — рука и затемнение ушли`);
        const back = await lit(await cells(), sels); ok(!back && (await now()) === step, `${at} [6]: шаг ${step}, простой — рука и подсветка вернулись сами к тому же уроку${back ? ": " + back : ""}`);
      };
      const toolbox = await gen(p);
      ok((await now()) === 1, `${at} [6]: новая игра начинается с шага 1`);
      ok(await merge() && await reached(2), `${at} [6]: шаг 1 — первое слияние`);
      ok(await merge() && await merge() && await reached(3), `${at} [6]: шаг 2 — отвёртка собрана`);
      ok(await soon(p, () => !!document.querySelector(".order.ready"), null, 3000), `${at} [6]: шаг 3 — заказ собран`);
      await p.locator(".order.ready").first().click(); ok(await reached(4), `${at} [6]: шаг 3 — заказ сдан`);
      await p.locator(".n-manor").click(); await p.waitForSelector(".repair", { timeout: 8000 * K }); await p.locator(".repair").click();
      await p.waitForSelector(".dialog:visible", { timeout: 15000 * K }); ok((await now()) === 5, `${at} [6]: шаг 4 — первый ремонт`); await talkOut(p);
      await p.waitForSelector(".mpanel .task .btn:not(.repair)", { timeout: 6000 * K }); await p.locator(".mpanel .task .btn").click();
      ok(await soon(p, () => window.__game.screen === "board" && !window.__game.going, null, 6000), `${at} [6]: шаг 5 — вернулись на поле`);
      // Шаг 5: ящик и энергия.
      let miss = await lit([toolbox], [".chip.energy"]); ok(!miss, `${at} [6]: шаг 5 — рука и подсветка на ящике и счётчике энергии${miss ? ": " + miss : ""}`);
      await idle(5, () => [toolbox], [".chip.energy"]);
      // Перезагрузка посреди обучения: шаг тот же, рука и подсветка снова на месте.
      const mid = await state(p); await p.waitForTimeout(400); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(350); await skipIntro(p);
      let s = await state(p); ok((await now()) === 5 && s.manor.done.join() === mid.manor.done.join() && s.stats.merges === mid.stats.merges, `${at} [6]: перезагрузка на шаге 5 — тот же шаг, ремонт и слияния на месте: шаг ${await now()}, ${s.manor.done}, слияний ${s.stats.merges}`);
      miss = await lit([toolbox], [".chip.energy"]); ok(!miss, `${at} [6]: шаг 5 после перезагрузки — рука и подсветка снова на ящике${miss ? ": " + miss : ""}`);
      // Одно нажатие из нужных уже сделано до перезагрузки; остальные — сейчас.
      const taps = s.stats.taps, left = await S(p, () => window.__game.g.ftueTapsLeft()); ok(left === BAL.ftue.genTaps - 1, `${at} [6]: шаг 5 — нажатие на ящик до перезагрузки засчитано, осталось ${left}`);
      for (let k = 0; k < left; k++) { await tap(p, toolbox); ok(await soon(p, (n) => window.__game.g.s.stats.taps === n, taps + k + 1, 2500), `${at} [6]: шаг 5 — ещё нажатие на ящик`); }
      ok(await merge() && await reached(6), `${at} [6]: шаг 5 — молоток собран`);
      // Шаг 6: паутина. Пара «открытый предмет — такой же в паутине».
      await p.waitForFunction(() => !document.querySelector(".toasts").firstElementChild && !window.__game.toastQueue.length, null, { timeout: 15000 * K }).catch(() => {});
      const web = await pair(true); s = await state(p);
      ok(!!web && s.board[web[0]].s === 0 && s.board[web[1]].s === 1, `${at} [6]: шаг 6 — есть пара с предметом в паутине: ${JSON.stringify(web)}`);
      miss = await lit(web); ok(!miss, `${at} [6]: шаг 6 — рука и подсветка на паре с паутиной${miss ? ": " + miss : ""}`);
      await idle(6, () => pair(true), []);
      await drag(p, ...(await pair(true))); ok(await reached(7), `${at} [6]: шаг 6 — паутина снята`);
      // Шаг 7: заказ Веры и второй ремонт. Луч маяка стреляет сам; ждём, пока заказ станет собранным.
      ok(await soon(p, () => !!document.querySelector(".order.ready"), null, 8000), `${at} [6]: шаг 7 — заказ собран`);
      await p.locator(".order.ready").first().click(); ok(await soon(p, () => window.__game.g.canRepair(), null, 4000), `${at} [6]: шаг 7 — звезда на второй ремонт`);
      await p.waitForFunction(() => !window.__game.going && !window.__game.board.beaming, null, { timeout: 8000 * K }).catch(() => {});
      await p.locator(".n-manor").click(); await p.waitForSelector(".repair", { timeout: 8000 * K }); await p.locator(".repair").click();
      await p.waitForSelector(".dialog:visible", { timeout: 15000 * K }); await talkOut(p);
      s = await state(p); ok(s.ftue.done && s.ftue.step === 7 && s.manor.done.join() === "porch.steps,porch.door", `${at} [6]: семь шагов пройдены, обучение закончено: ${JSON.stringify(s.ftue)}, ${s.manor.done}`);
      const ev = await S(p, () => window.__analytics.filter((e) => e.name === "ftue_step").map((e) => e.params.step));
      ok(ev.join() === "5,6,7", `${at} [6]: после перезагрузки шаги 5, 6 и 7 отмечены по одному разу, пройденные до неё не повторились: ${ev.join()}`);
      // Перезагрузка после обучения: сохранение то же до предмета на поле.
      const sign = (s) => JSON.stringify({ done: s.manor.done, ftue: s.ftue, stars: s.wallet.stars, coins: s.wallet.coins, gems: s.wallet.gems, merges: s.stats.merges, orders: s.stats.orders, board: s.board.map((c) => [c.s, c.p?.id ?? ""]) });
      await p.waitForFunction(() => !window.__game.manor.playing && !window.__game.going, null, { timeout: 8000 * K }).catch(() => {}); await p.waitForTimeout(400);
      const was = sign(await state(p)); await p.reload(); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(350);
      ok(!(await p.locator(".intro:not(.out)").count()), `${at} [6]: после перезагрузки вступление новой игры не показано`);
      const got = sign(await state(p)); ok(got === was, `${at} [6]: сохранение пережило перезагрузку${got === was ? "" : ": было " + was.slice(0, 300) + " стало " + got.slice(0, 300)}`);
      // В обучении рука приходит через 1,3 с покоя: смотрим позже этого срока, а не сразу.
      await p.waitForFunction(() => performance.now() - window.__game.lastInput > 2200, null, { timeout: 8000 * K }).catch(() => {});
      ok(!(await S(p, () => window.__game.spot.shown || window.__game.board.handShown)), `${at} [6]: после обучения ни руки, ни затемнения и после двух секунд покоя`);
      await end(p, at);
    };

    // [8]. Ремонт стоит звёзды, а часть ремонтов — ещё и монеты.
    const TASKS = BAL.chapters.filter((c) => !c.draft).flatMap((c) => c.zones.flatMap((z) => z.tasks.map(([t, stars, coins = 0]) => ({ id: z.id + "." + t, stars, coins })))), paid = TASKS.findIndex((t) => t.coins > 0);
    const cost = async (w, h, lang) => {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`;
      ok(TASKS.length === 54 && TASKS.every((t) => Number.isInteger(t.stars) && t.stars >= 1) && paid > 0 && TASKS.some((t) => t.coins === 0), `${at} [8]: в балансе каждый из 54 ремонтов стоит звёзды, часть — ещё и монеты (с монетами ${TASKS.filter((t) => t.coins > 0).length})`);
      const card = () => S(p, () => { const n = document.querySelector(".mpanel .task"), rw = [...n.querySelectorAll(".rws .rw")]; return { two: !!n.querySelector(".rws.two"), price: rw.map((x) => x.textContent), miss: rw.map((x) => x.classList.contains("miss")), seen: rw.every((x) => x.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && x.getBoundingClientRect().width > 8), icons: rw.map((x) => !!x.querySelector(".ic")), repair: !!n.querySelector(".repair"), next: window.__game.g.nextTask().id, can: window.__game.g.canRepair() }; });
      const wallet = () => S(p, () => ({ ...window.__game.g.s.wallet }));
      // Что списано, записывает сама игра: после ремонта в кошелёк приходят награды, и по остатку монет цену не узнать.
      await S(p, () => { const g = window.__game.g, spend = g.spend.bind(g); window.__spent = []; g.spend = (kind, n, why) => { if (why === "repair") window.__spent.push(`${kind} ${n}`); return spend(kind, n, why); }; });
      const spent = () => S(p, () => window.__spent.splice(0).join(", "));
      // Первый ремонт — только звёзды: монеты при нём не уходят.
      await S(p, (t) => { const a = window.__game; a.g.s.wallet.stars = t.stars + 2; a.g.s.wallet.coins = 50; a.g.s.stats.merges = 3; return a.goManor(); }, TASKS[0]);
      // Панель усадьбы въезжает вместе с экраном: цену смотрим, когда она уже видна.
      const shown = () => soon(p, () => { const n = document.querySelector(".mpanel .task .rws .rw"); return !!n && n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !window.__game.going; }, null, 4000);
      await p.waitForSelector(".repair", { timeout: 8000 * K }); await shown(); let c = await card();
      ok(c.next === TASKS[0].id && !c.two && c.price.join() === `${TASKS[0].stars + 2}/${TASKS[0].stars}` && c.seen && c.icons.every(Boolean), `${at} [8]: ${TASKS[0].id} — в карточке цена только в звёздах: ${JSON.stringify(c)}`);
      await p.locator(".repair").click(); await p.waitForFunction(() => window.__game.g.s.manor.done.length === 1, null, { timeout: 8000 * K }); let m = await wallet();
      let paidFor = await spent(); ok(m.stars === 2 && m.coins >= 50 && paidFor === `stars ${TASKS[0].stars}, coins 0`, `${at} [8]: ${TASKS[0].id} — ушли ${TASKS[0].stars} зв., монеты целы: списано «${paidFor}», в кошельке ${JSON.stringify({ stars: m.stars, coins: m.coins })}`);
      await p.waitForSelector(".dialog:visible", { timeout: 15000 * K }).catch(() => {}); await talkOut(p);
      // Первый ремонт с монетами: звёзд хватает, монет на одну меньше — чинить нельзя, цена в монетах помечена.
      const t = TASKS[paid]; await grow(p, paid);
      const show = (coins) => S(p, async ([t, coins]) => { const a = window.__game; a.g.s.wallet.stars = t.stars; a.g.s.wallet.coins = coins; a.queue.length = 0; if (a.screen !== "manor") await a.goManor(); a.drawManor(); a.refresh(); window.__spent.length = 0; }, [t, coins]);
      await show(t.coins - 1); await soon(p, (id) => window.__game.screen === "manor" && !window.__game.going && !!document.querySelector(".mpanel .task .rws.two") && window.__game.g.nextTask().id === id, t.id, 6000); await shown(); c = await card();
      ok(c.next === t.id && c.two && c.price.join() === `${t.stars}/${t.stars},${t.coins}` && c.icons.every(Boolean) && c.seen, `${at} [8]: ${t.id} — в карточке цена в звёздах и в монетах: ${JSON.stringify(c)}`);
      ok(!c.can && !c.repair && c.miss.join() === "false,true", `${at} [8]: ${t.id} — звёзд хватает, монет нет: кнопки «Починить» нет, монеты помечены: ${JSON.stringify(c)}`);
      await show(t.coins + 5); await p.waitForSelector(".repair", { timeout: 6000 * K }).catch(() => {}); c = await card();
      ok(c.can && c.repair && c.miss.join() === "false,false", `${at} [8]: ${t.id} — монет хватает: можно чинить: ${JSON.stringify(c)}`);
      await p.locator(".repair").click({ timeout: 4000 * K }).catch(() => {}); await p.waitForFunction((n) => window.__game.g.s.manor.done.length === n + 1, paid, { timeout: 8000 * K }).catch(() => {}); m = await wallet();
      paidFor = await spent(); ok(m.stars === 0 && m.coins < t.coins + 5 && paidFor === `stars ${t.stars}, coins ${t.coins}` && (await state(p)).manor.done.at(-1) === t.id, `${at} [8]: ${t.id} — ушли ${t.stars} зв. и ${t.coins} монет: списано «${paidFor}», в кошельке ${JSON.stringify({ stars: m.stars, coins: m.coins })}`);
      await p.waitForFunction(() => !window.__game.manor.playing, null, { timeout: 15000 * K }).catch(() => {}); await talkOut(p);
      await end(p, at);
    };

    // [7]. Компьютер: заказы, поле, карточка с видом усадьбы — три колонки; берег по бокам; окно не прокручивается; мышь.
    const desk = async (w, h, lang) => {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`;
      await p.waitForFunction(() => { const n = document.querySelector(".n-manor .place"); return !!n && n.complete && n.naturalWidth > 0; }, null, { timeout: 8000 * K }).catch(() => {});
      // Карточка заказа и вид усадьбы появляются плавно: колонки меряем, когда они уже видны и стоят на месте.
      await soon(p, () => [".orders .order", ".card", ".n-manor", ".n-manor .place"].every((s) => document.querySelector(s)?.checkVisibility({ visibilityProperty: true, opacityProperty: true })), null, 4000); await still(p, ".frame");
      const c = await S(p, async () => {
        const a = window.__game, L = a.L, z = L.scale, f = document.querySelector(".frame").getBoundingClientRect(), vis = (n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }), R = (v) => +v.toFixed(1), box = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return { l: R(b.left), t: R(b.top), r: R(b.right), b: R(b.bottom), w: R(b.width), seen: vis(n) }; };
        const pic = document.querySelector(".n-manor .place"), side = async (s) => { const n = document.querySelector(".scenery " + s), b = n.getBoundingClientRect(), src = /url\("(.+?)"\)/.exec(getComputedStyle(n).backgroundImage)?.[1] ?? "", im = new Image(); im.src = src; await im.decode().catch(() => {}); return { src: src.split("/").pop(), drawn: im.naturalWidth > 0, l: R(b.left), r: R(b.right), h: R(b.height), seen: vis(n) }; };
        return { mode: L.mode, roomy: document.body.classList.contains("desk"), frame: { l: R(f.left), t: R(f.top), r: R(f.right), b: R(f.bottom) }, board: { l: R(f.left + L.board.x * z), r: R(f.left + (L.board.x + L.board.w) * z), t: R(f.top + L.board.y * z), b: R(f.top + (L.board.y + L.board.h) * z) },
          orders: box(".orders"), order: box(".orders .order"), bottom: box(".bottom"), card: box(".card"), manor: box(".n-manor"), pic: pic ? { ...box(".n-manor .place"), drawn: pic.complete && pic.naturalWidth > 0 } : null, left: await side(".l"), right: await side(".r"), view: { w: innerWidth, h: innerHeight } };
      });
      const within = (a, b) => !!a && !!b && a.l >= b.l - 1 && a.r <= b.r + 1 && a.t >= b.t - 1 && a.b <= b.b + 1;
      ok(c.mode === "wide" && c.roomy, `${at} [7]: раскладка компьютера: ${c.mode}, просторные колонки ${c.roomy}`);
      ok(c.orders?.seen && c.order?.seen && c.bottom?.seen && c.orders.r <= c.board.l + 1 && c.board.r <= c.bottom.l + 1 && c.orders.w >= 150 && c.bottom.w >= 150 && within(c.order, c.orders) && [c.orders, c.board, c.bottom].every((x) => x.l >= c.frame.l - 1 && x.r <= c.frame.r + 1),
        `${at} [7]: три колонки слева направо — заказы, поле, карточка: ${JSON.stringify({ orders: c.orders, order: c.order, board: c.board, bottom: c.bottom, frame: c.frame })}`);
      ok(c.card?.seen && c.manor?.seen && within(c.card, c.bottom) && within(c.manor, c.bottom) && c.card.b <= c.manor.t + 1 && c.pic?.drawn && c.pic.seen && within(c.pic, c.manor) && c.pic.w >= 100, `${at} [7]: в правой колонке карточка, под ней вид усадьбы с картинкой: ${JSON.stringify({ card: c.card, manor: c.manor, pic: c.pic })}`);
      ok(/side_l/.test(c.left.src) && /side_r/.test(c.right.src) && c.left.drawn && c.right.drawn && c.left.seen && c.right.seen && c.frame.l >= 40 && c.view.w - c.frame.r >= 40 && c.left.l <= 0.5 && c.left.r >= c.frame.l - 0.5 && c.right.l <= c.frame.r + 0.5 && c.right.r >= c.view.w - 0.5 && Math.abs(c.left.h - c.view.h) < 1,
        `${at} [7]: по бокам от игры берег, обе картины загружены и закрывают полосы: ${JSON.stringify({ left: c.left, right: c.right, frame: c.frame })}`);
      // Курсор: на поле — «взять», при нажатии — «держу»; на каждой кнопке — указатель.
      const nails = await S(p, () => window.__game.g.s.board.map((c, i) => (c.s === 0 && c.p?.id === "tools.1" ? i : -1)).filter((i) => i >= 0)), A = await pos(p, nails[0]);
      const under = () => S(p, ([x, y]) => { const n = document.elementFromPoint(x, y); return { on: n?.className ?? "", cursor: n ? getComputedStyle(n).cursor : "" }; }, [A.x, A.y]);
      const buttons = (scope = "") => S(p, (scope) => [...document.querySelectorAll(scope + " button")].filter((n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !n.disabled && n.getAttribute("aria-disabled") !== "true" && !n.closest("[inert]") && n.getBoundingClientRect().width > 0).map((n) => ({ cls: n.className, cursor: getComputedStyle(n).cursor })), scope);
      const wrong = (bs) => JSON.stringify(bs.filter((b) => b.cursor !== "pointer"));
      await p.mouse.move(A.x, A.y); const over = await under(); await p.mouse.down(); const held = await under(); await p.mouse.up();
      ok(over.on === "hit" && over.cursor === "grab" && held.cursor === "grabbing", `${at} [7]: курсор на поле — grab, при нажатии — grabbing: ${JSON.stringify({ over, held })}`);
      let bs = await buttons(); ok(bs.length >= 4 && bs.every((b) => b.cursor === "pointer"), `${at} [7]: на кнопках поля курсор pointer (${bs.length} кнопок): ${wrong(bs)}`);
      // Прокрутки нет: ни полосы, ни сдвига от колеса — над полем, над заказами, над берегом и над карточкой, по обеим осям.
      const scroll = () => S(p, () => { const d = document.documentElement, f = document.querySelector(".frame").getBoundingClientRect(); return { x: scrollX, y: scrollY, dx: d.scrollLeft + document.body.scrollLeft, wide: d.scrollWidth - innerWidth, tall: d.scrollHeight - innerHeight, body: document.body.scrollWidth - innerWidth, frame: [f.left, f.top].map((v) => +v.toFixed(1)).join(), inner: [...document.querySelectorAll(".frame,.orders,.bottom,.scenery")].map((n) => n.scrollLeft + n.scrollTop).join() }; });
      const s0 = await scroll(); await S(p, () => { window.__wheels = 0; addEventListener("wheel", () => window.__wheels++, true); });
      ok(s0.wide <= 0 && s0.tall <= 0 && s0.body <= 0 && s0.x === 0 && s0.y === 0, `${at} [7]: горизонтальной прокрутки нет: ${JSON.stringify(s0)}`);
      for (const [x, y] of [[(c.board.l + c.board.r) / 2, (c.board.t + c.board.b) / 2], [(c.orders.l + c.orders.r) / 2, (c.orders.t + c.orders.b) / 2], [c.frame.l / 2, h / 2], [(c.bottom.l + c.bottom.r) / 2, (c.bottom.t + c.bottom.b) / 2], [w - 4, h - 4]]) { await p.mouse.move(x, y); await p.mouse.wheel(700, 0); await p.mouse.wheel(0, 700); await p.mouse.wheel(-300, -300); await p.keyboard.down("Shift"); await p.mouse.wheel(0, 700); await p.keyboard.up("Shift"); }
      // Колесо дошло до страницы все двадцать раз, и после последнего прошло время на саму прокрутку: она плавная и кончается не сразу.
      const wheels = await soon(p, () => window.__wheels >= 20, null, 3000); await p.waitForTimeout(400); await frames2(p); const s1 = await scroll();
      ok(wheels && JSON.stringify(s1) === JSON.stringify(s0), `${at} [7]: колесо мыши ничего не сдвинуло: было ${JSON.stringify(s0)}, стало ${JSON.stringify(s1)}, событий колеса ${await S(p, () => window.__wheels)} из 20`);
      // Мышью: гвоздь на гвоздь — молоток.
      ok(nails.length >= 2, `${at} [7]: на поле есть два гвоздя: ${nails}`);
      await drag(p, nails[0], nails[1], 10); ok(await soon(p, () => window.__game.g.s.stats.merges === 1, null, 3000), `${at} [7]: гвоздь перетащен на гвоздь мышью — слияние`);
      const s = await state(p); ok(!s.board[nails[0]].p && s.board[nails[1]].p?.id === "tools.2", `${at} [7]: на месте второго гвоздя молоток, первая клетка пуста: ${JSON.stringify([s.board[nails[0]].p, s.board[nails[1]].p])}`);
      // Кнопки усадьбы и окна — тоже с указателем; прокрутки нет и там.
      await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; return a.goManor(); }); await p.waitForSelector(".repair", { timeout: 8000 * K });
      // Панель усадьбы проявляется четверть секунды: в первый кадр она ещё прозрачна, и кнопок в ней проверка бы не увидела.
      await soon(p, () => document.querySelector(".repair").checkVisibility({ visibilityProperty: true, opacityProperty: true }), null, 3000);
      bs = await buttons(); ok(bs.some((b) => /repair/.test(b.cls)) && bs.every((b) => b.cursor === "pointer"), `${at} [7]: на кнопках усадьбы курсор pointer (${bs.length} кнопок): ${wrong(bs)}`);
      const s2 = await scroll(); ok(s2.wide <= 0 && s2.tall <= 0 && s2.x === 0 && s2.y === 0, `${at} [7]: на экране усадьбы прокрутки тоже нет: ${JSON.stringify(s2)}`);
      await openWin(p, "menu"); bs = await buttons(".modal:not([hidden]) .win");
      ok(bs.length >= 2 && bs.every((b) => b.cursor === "pointer"), `${at} [7]: на кнопках окна курсор pointer (${bs.length} кнопок): ${wrong(bs)}`);
      await shut(p); await end(p, at);
    };

    // [9]. Реклама между делами: не раньше 180 с от начала сеанса и не чаще раза в 210 с. Время подменено: страница живёт по
    // часам, которые проверка переводит вперёд; в решающий миг они стоят, поэтому граница проверена до миллисекунды.
    const ads = async (w, h, lang) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: K > 1 && w * h > 7e5 ? 1 : 2, locale: LOCALE[lang] });
      await ctx.addInitScript(() => { const real = performance.now.bind(performance), c = (window.__clock = { real, skew: 0, hold: null }); performance.now = () => c.hold ?? real() + c.skew; });
      const p = await open({ ctx, lang }), at = `${w}×${h} ${lang}`, MIN = BAL.ads.interstitialMinSessionSec * 1000, GAP = BAL.ads.interstitialCooldownSec * 1000; await grow(p, 5);
      ok(MIN === 180000 && GAP === 210000, `${at} [9]: в балансе первая реклама через ${MIN / 1000} с, пауза ${GAP / 1000} с (нужно 180 и 210)`);
      // Площадка здесь подставная: показ засчитан сразу. Спрашивает её сама игра — на естественной паузе, при выходе из магазина.
      await S(p, () => { const a = window.__game; window.__shown = []; a.ads.platform.showInterstitial = (placement, seen) => { window.__shown.push({ placement, at: Math.round(performance.now() - a.ads.sessionStart) }); seen(); return Promise.resolve("shown"); }; });
      /** Игрок вышел из магазина, когда сеансу age мс (не задано — сейчас). Ответ — сколько раз игра показала рекламу. */
      const leave = (age) => S(p, async (age) => { const a = window.__game, c = window.__clock, n = window.__shown.length; a.queue.length = 0; if (a.win.isOpen) a.win.close(); a.open("shop"); const kind = a.win.kind;
        // Часы переводятся только вперёд и дальше стоят, пока проверка их не отпустит: между шагами плана не проходит ни миллисекунды.
        if (age !== null) { const T = a.ads.sessionStart + age; if (T < performance.now()) return { shown: -1, kind, late: Math.round(performance.now() - a.ads.sessionStart) }; c.hold = T; }
        a.win.close(); await new Promise((r) => setTimeout(r, 0)); return { shown: window.__shown.length - n, kind, busy: a.ads.busy }; }, age ?? null);
      const release = () => S(p, () => { const c = window.__clock; if (c.hold !== null) { c.skew = c.hold - c.real(); c.hold = null; } });
      const plan = [[null, 0, "в начале сеанса"], [MIN - 1, 0, "за миллисекунду до 180 с"], [MIN, 1, "ровно в 180 с"], [MIN + 1, 0, "сразу после показа"], [MIN + GAP - 1, 0, "за миллисекунду до конца паузы 210 с"], [MIN + GAP, 1, "через 210 с после показа"], [MIN + GAP + 1000, 0, "через секунду после второго показа"]];
      for (const [age, want, when] of plan) { const r = await leave(age); ok(r.kind === "shop" && r.shown === want && !r.busy, `${at} [9]: выход из магазина ${when} — ${want ? "реклама показана" : "рекламы нет"}: ${JSON.stringify(r)}`); }
      await release(); const seen = await S(p, () => ({ list: window.__shown, count: window.__game.g.s.stats.interstitials }));
      ok(seen.list.length === 2 && seen.count === 2 && seen.list.every((x) => x.placement === "shop_exit") && seen.list[0].at === MIN && seen.list[1].at - seen.list[0].at === GAP, `${at} [9]: за всё время два показа, между ними ровно пауза: ${JSON.stringify(seen)}`);
      // То же нажатием игрока: пауза прошла, он закрывает магазин крестиком.
      await S(p, (ms) => { window.__clock.skew += ms; }, GAP + 1000); await openWin(p, "shop"); await p.locator(".win .x").click();
      ok(await soon(p, () => window.__shown.length === 3 && !window.__game.win.isOpen, null, 3000), `${at} [9]: пауза прошла, магазин закрыт крестиком — реклама показана: ${await S(p, () => JSON.stringify(window.__shown))}`);
      // Куплено «без рекламы»: её нет, сколько бы ни прошло.
      await S(p, (ms) => { window.__clock.skew += ms; window.__game.g.s.purchases.noAds = true; }, GAP * 3); const off = await leave(null);
      ok(off.shown === 0, `${at} [9]: куплено «без рекламы» — рекламы между делами нет: ${JSON.stringify(off)}`);
      await end(p, at);
    };

    // [4] на собранной игре. Сервер разработки включает ролик-пример сам, а в готовой сборке его включает только ?demo=1:
    // эту ветку видно лишь там. С ?demo=1 ролик есть и в карточке ящика, и в окне; без параметра и с ?demo=0 его нет нигде.
    const demo = async (w, h, lang) => {
      const { build, preview } = await import("vite"), out = `node_modules/.vite-e2e-dist-${process.pid}`, at = `${w}×${h} ${lang}, сборка`, U = UI(lang);
      // Сервер разработки, поднятый этой же проверкой, оставил NODE_ENV=development, и сборка вышла бы сборкой для разработки.
      const env = process.env.NODE_ENV; process.env.NODE_ENV = "production";
      try { await build({ mode: "production", logLevel: "error", build: { outDir: out, emptyOutDir: true } }); } finally { if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; }
      const site = await preview({ logLevel: "error", build: { outDir: out }, preview: { port: 6100 + Math.floor(Math.random() * 400), host: "127.0.0.1" } });
      try {
        for (const [params, want] of [["&demo=1", true], ["", false], ["&demo=0", false]]) {
          const p = await open({ w, h, lang, params, url: site.resolvedUrls.local[0] }), tag = `${at} ${params ? "с ?" + params.slice(1) : "без параметра"}`; await grow(p, 6);
          let box = await lay(p, { order: true, told: true }); await tap(p, box); await soon(p, (i) => !!window.__game.g.cell(i).p.readyAt, box, 2500); await p.waitForSelector(".card .mini.gem", { timeout: 4000 * K }).catch(() => {});
          const card = await S(p, () => ({ free: !!document.querySelector(".card .mini.free"), gem: !!document.querySelector(".card .mini.gem"), ads: window.__game.ads.available, dev: !!document.querySelector("script[src*='@vite/client']") }));
          ok(!card.dev && card.gem && card.free === want && card.ads === want, `${tag} [4]: на отдыхающем ящике кнопка ролика ${want ? "есть" : "не показана"}: ${JSON.stringify(card)}`);
          box = await lay(p, { asleep: true, told: true }); await tap(p, box);
          const opened = await p.waitForSelector(".modal:not([hidden]) .win.w-rest", { timeout: 6000 * K }).then(() => true, () => false), win = await S(p, () => ({ ad: !!document.querySelector(".w-rest .btn.ad"), gem: !!document.querySelector(".w-rest .btn.gem"), title: document.querySelector(".w-rest h2")?.textContent ?? "" }));
          ok(opened && plain(win.title) === plain(U["rest.title"]) && win.gem && win.ad === want, `${tag} [4]: ходов нет — окно «${U["rest.title"]}», ускорение за ролик ${want ? "есть" : "не показано"}: ${JSON.stringify(win)}`);
          await shut(p);
          if (want) {
            box = await lay(p, { order: true, told: true }); await tap(p, box); await p.waitForSelector(".card .mini.free", { timeout: 4000 * K }).catch(() => {}); await p.waitForTimeout(560);
            await p.locator(".card .mini.free").click({ timeout: 4000 * K }).catch(() => {});
            ok(await soon(p, (i) => { const x = window.__game.g.cell(i).p; return x.charges > 0 && !x.readyAt; }, box, 9000), `${tag} [4]: ролик досмотрен — ящик наполнен`);
          }
          await end(p, tag);
        }
      } finally { await site.close(); rmSync(out, { recursive: true, force: true }); }
    };

    // Части «guard:k/n» берут каждую n-ю строку списка, поэтому в каждой оказываются разные пункты и разные экраны.
    const jobs = [...every.map((x) => [ruin, x]), ...every.map((x) => [rest, x]), ...once.map((x) => [ftue, x]), ...once.map((x) => [cost, x]), ...every.filter(([w]) => w >= 1280).map((x) => [desk, x]), ...[[390, 844, "ru"], [1280, 800, "en"]].map((x) => [ads, x]), [demo, [390, 844, "ru"]]];
    // GUARD=rest — только один пункт: так ищут, что сломалось, не дожидаясь остальных. Имя с опечаткой — ошибка, а не «всё прошло».
    const only = (process.env.GUARD ?? "").split(",").filter(Boolean), known = new Set(jobs.map(([run]) => run.name)), wrong = only.filter((n) => !known.has(n));
    if (wrong.length) { fails++; console.error(`  ✗ GUARD: нет такого пункта: ${wrong.join(", ")}. Есть: ${[...known].join(" ")}`); return; }
    const mine = part("guard", jobs.filter(([run]) => !only.length || only.includes(run.name)));
    if (!mine.length) { fails++; console.error("  ✗ в этой части guard нет ни одной проверки: частей больше, чем заданий"); }
    for (const [run, [w, h, lang]] of mine) {
      const n = checks, t = Date.now();
      try { await run(w, h, lang); } catch (e) { fails++; console.error(`  ✗ ${w}×${h} ${lang}, ${run.name}: проверка упала: ${String(e).split("\n").slice(0, 8).join(" ")}`); }
      console.log(`  ${run.name} ${w}×${h} ${lang}: ${checks - n} проверок, ${((Date.now() - t) / 1000).toFixed(0)} с`);
    }
  },
};
// Имя с опечаткой — ошибка, а не «все 0 проверок прошли»: иначе неверное имя в matrix или в all.mjs осталось бы зелёным.
for (const [n, [k, of]] of PART) if (!(Number.isInteger(k) && Number.isInteger(of) && k >= 1 && k <= of)) { fails++; console.error(`✗ нет такой части: ${n}:${k}/${of}`); }
const unknown = want.filter((n) => !Object.hasOwn(tests, n)); if (unknown.length) { fails++; console.error("✗ нет сценария: " + unknown.join(", ") + ". Есть: " + Object.keys(tests).join(" ")); }
for (const [n, f] of Object.entries(tests)) {
  if (want.length && !want.includes(n)) continue;
  const c = checks, t = Date.now(); console.log(n); try { await f(); } catch (e) { fails++; console.error("  ✗ сценарий упал: " + String(e).split("\n").slice(0, 14).join(" ")); } console.log(`  ${checks - c} проверок, ${((Date.now() - t) / 1000).toFixed(0)} с`);
}
for (const n of PART.keys()) if (Object.hasOwn(tests, n) && !divided.has(n)) { fails++; console.error(`✗ сценарий ${n} на части не делится`); }
await browser.close(); await server.close(); rmSync(`node_modules/.vite-e2e-${process.pid}`, { recursive: true, force: true });
console.log(fails ? `\nНе прошло: ${fails} из ${checks}` : `\nВсе ${checks} проверок прошли`); process.exit(fails ? 1 : 0);

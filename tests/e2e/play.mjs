// Сквозные прогоны в настоящем браузере, мышью и касаниями: npm run play [-- имя ...]
// Имена: ftue guide restart rotate abuse fingers tabs touchwin greedy edges feel cloud money windows energy screens desk finale perf. Снимки — в art/tmp/shots (в git не идут).
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

const want = process.argv.slice(2), shots = new URL("../../art/tmp/shots/", import.meta.url).pathname.replaceAll("%20", " ");
mkdirSync(shots, { recursive: true });
const server = await createServer({ cacheDir: `node_modules/.vite-e2e-${process.pid}`, server: { port: 5190 + Math.floor(Math.random() * 400), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const base = process.env.GAME_URL ?? server.resolvedUrls.local[0];
// SOFT=1 рисует процессором, как сервер GitHub: так воспроизводятся падения, которых нет на компьютере с видеокартой.
const browser = await chromium.launch({ args: process.env.SOFT ? ["--use-angle=swiftshader", "--disable-gpu"] : ["--use-angle=default", "--enable-gpu"] });
let fails = 0, checks = 0;
// Без видеокарты (сервер GitHub) игра рисуется процессором в 6 кадров: ждём дольше, скорость не судим.
const soft = await (async () => { const p = await browser.newPage(); const r = await p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl"), e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : "нет WebGL"; }); await p.close(); return /swiftshader|llvmpipe|software|нет WebGL/i.test(r) ? r : ""; })();
const K = soft ? 6 : 1;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error("  ✗ " + msg); } };

async function open({ w = 375, h = 667, touch = false, params = "", save, ctx, lang = "ru" } = {}) {
  ctx ??= await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch, locale: lang === "ru" ? "ru-RU" : "en-US" });
  const page = await ctx.newPage();
  page.errors = []; page.setDefaultTimeout(8000 * K);
  page.on("pageerror", (e) => page.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text()); });
  if (save) await page.addInitScript((s) => { if (!sessionStorage.seeded) { localStorage.setItem("lighthouse-manor.save", s); sessionStorage.seeded = "1"; } }, JSON.stringify(save));
  await page.goto(`${base}?debug=1&lang=${lang}${params}`);
  await page.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K });
  await page.waitForTimeout(350);
  return page;
}
const S = (p, f, a) => p.evaluate(f, a);
const state = (p) => S(p, () => JSON.parse(JSON.stringify(window.__game.g.s)));
const pos = (p, i) => S(p, (k) => { const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(), z = g.L.scale; return { x: q.x * z + f.left, y: q.y * z + f.top }; }, i);
async function drag(p, a, b, steps = 6) { const A = await pos(p, a), B = await pos(p, b); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(B.x, B.y + 6, { steps }); await p.mouse.up(); await p.waitForTimeout(60); }
const tap = async (p, i) => { const A = await pos(p, i); await p.mouse.click(A.x, A.y); };
/** Прямоугольник элемента. Окно перерисовывается раз в секунду, поэтому замер повторяем, пока элемент не окажется на месте. */
const rect = async (p, sel) => { for (let i = 0; i < 50; i++) { const b = await p.locator(sel).first().boundingBox().catch(() => null); if (b) return b; await p.waitForTimeout(100); } throw new Error("нет на экране: " + sel); };
const shot = (p, n) => p.screenshot({ path: `${shots}${n}.jpg`, type: "jpeg", quality: 82, scale: "css" });
const gen = (p) => S(p, () => window.__game.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"));
async function endTalk(p) { for (let i = 0; i < 12; i++) { const d = p.locator(".dialog"); if (!(await d.isVisible())) return; const b = d.locator("button"); if (await b.count()) await b.first().click({ force: true }).catch(() => {}); await p.waitForTimeout(120); } }
/** Готовое сохранение: бот внутри страницы доводит игру до нужного места. */
async function grow(p, until) {
  await S(p, (n) => {
    const a = window.__game, g = a.g; g.s.wallet.energy = 100;
    while (g.s.manor.done.length < n) { const t = g.nextTask(); if (!t) break; g.s.wallet.stars = t.stars; g.s.wallet.coins = Math.max(g.s.wallet.coins, t.coins); g.repair(t.id); }
    for (const k of Object.keys(a.constructor ? {} : {})) void k;
    g.s.story.seen = [...g.s.manor.done, "ch1.end", "ch2.end", "ch3.end"]; g.s.ftue = { step: 7, done: true }; a.queue.length = 0; a.persist();
  }, until);
}
/** Текст не вылезает, кнопки не мельче 44 px, ничего не выходит за фрейм. */
const audit = (p, scope) => S(p, (sel) => {
  const bad = [], f = document.querySelector(".frame").getBoundingClientRect();
  for (const n of document.querySelectorAll(sel + " *")) {
    if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || n.closest("[inert]")) continue;
    const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
    if (!r.width) continue;
    const inScroll = n.closest(".scroll");
    if (n.tagName === "BUTTON" && !n.disabled && (r.width < 43.5 || r.height < 43.5)) bad.push(`мелкая кнопка ${n.className} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`);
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
    await p.locator(".n-manor").click(); await p.waitForTimeout(700); await shot(p, "manor-before");
    await p.locator(".repair").dblclick(); await p.waitForTimeout(900); await shot(p, "restore-1"); await p.waitForTimeout(700); await shot(p, "restore-2");
    await p.waitForSelector(".dialog:visible", { timeout: 6000 * K }); s = await state(p); ok(s.manor.done.length === 1, "двойное нажатие чинит один раз");
    ok(Date.now() - t0 < 60000, "первый ремонт быстрее минуты действий"); await shot(p, "dialog"); ok((await audit(p, ".dialog")).length === 0, "диалог: " + (await audit(p, ".dialog")));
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
  },
  async guide() {
    // Первый вход без ?lang: своя страница открывается по-русски даже в английском браузере.
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, locale: "en-US" }); const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
    await p.goto(`${base}?debug=1`); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); await p.waitForTimeout(300);
    const tip = () => p.locator(".coach p").innerText(); ok(/точно такой же/.test(await tip()), "первая подсказка словами и по-русски: " + (await tip())); await shot(p, "coach-0"); ok(!(await audit(p, ".bottom")).length, "подсказка: " + (await audit(p, ".bottom")));
    const seen = [await tip()]; for (let i = 0; i < 3; i++) { await drag(p, ...(await S(p, () => window.__game.g.hint()))); await p.waitForTimeout(200); seen.push(await tip()); }
    ok(new Set(seen).size === 4, "каждый шаг обучения говорит своё: " + seen.join(" / ")); await tap(p, await gen(p)); await p.waitForTimeout(300); ok(/зелёную карточку/.test(await tip()), "готовый заказ: подсказка про карточку"); await shot(p, "coach-order");
    await p.locator(".order.ready").first().click(); await p.waitForTimeout(3000);
    // Рука показывает то же, о чём говорит текст: на каждом шаге до первого ремонта.
    const where = () => S(p, () => { const a = window.__game, h = a.board.hand, f = document.querySelector(".frame").getBoundingClientRect(), near = (n) => { if (!n) return false; const b = n.getBoundingClientRect(); return Math.hypot(h.x + f.left - b.x - b.width / 2, h.y + f.top - b.y - b.height / 2) < 14; }; const g = a.board.global(a.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); return { on: h.visible, manor: near(document.querySelector(".n-manor")), order: near(document.querySelector(".order.ready")), gen: Math.hypot(h.x - g.x, h.y - g.y) < 14 }; });
    const agree = async (what) => { await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 5000 * K }).catch(() => {}); await p.waitForTimeout(250); const t = await tip(), q = await where(), want = /Усадьба/.test(t) ? q.manor : /зелёную/.test(t) ? q.order : /Нажима|Нажмите на ящик/.test(t) ? q.gen : !q.manor && !q.order && !q.gen; ok(q.on && want, `${what}: текст «${t}», рука ${JSON.stringify(q)}`); };
    await agree("после первого заказа");
    for (let n = 0; n < 40 && !/Усадьба/.test(await tip()); n++) { const s = await S(p, () => { const a = window.__game; return { h: a.g.hint(), ready: !!a.orders.ready }; }); if (s.ready) { await agree("заказ готов"); await p.locator(".order.ready").first().click(); await p.waitForTimeout(700); } else if (s.h) await drag(p, ...s.h); else await tap(p, await gen(p)); await p.waitForTimeout(130); }
    ok(/Усадьба/.test(await tip()), "звёзды есть: подсказка про усадьбу"); await agree("пора чинить");
    await p.locator(".ask").click(); await p.waitForTimeout(320); ok(await p.locator(".w-guide").isVisible(), "«?» открывает инструкцию"); await p.keyboard.press("Escape"); await p.waitForTimeout(220);
    // Продали во время обучения: «Вернуть» видно, потом подсказка возвращается.
    const sold = await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "sea.3" }; a.refresh(); g.sell(i); return g.undoLeft; }); await p.waitForTimeout(150); ok(sold > 0 && await p.locator(".card .undo").isVisible(), "после продажи в обучении есть «Вернуть»"); await p.waitForSelector(".coach", { timeout: 9000 * K }).then(() => ok(true), () => ok(false, "подсказка не вернулась после продажи"));
    // Из меню и на английском.
    await p.locator(".hud .round").click(); await p.waitForTimeout(320); await p.locator(".w-menu .btn", { hasText: "Как играть" }).click(); await p.waitForTimeout(350); ok(await p.locator(".w-guide").isVisible(), "инструкция открывается из меню"); await p.locator(".w-guide .cta").click(); await p.waitForTimeout(250); ok(!(await p.locator(".modal:visible").count()), "«Играть» закрывает инструкцию");
    await p.locator(".hud .round").click(); await p.waitForTimeout(700); await p.locator(".lang", { hasText: "English" }).click(); await p.keyboard.press("Escape"); await p.waitForTimeout(250); ok(/Manor/.test(await tip()), "язык подсказки меняется сразу"); await p.reload(); await p.waitForFunction(() => window.__game?.hud); ok((await S(p, () => document.title)) === "Lighthouse Manor", "выбранный язык запоминается");
    // Рука после поворота и после «Назад» показывает туда, куда надо.
    await p.setViewportSize({ width: 640, height: 360 }); await p.waitForTimeout(2600); const hand = await S(p, () => { const a = window.__game, h = a.board.hand, b = document.querySelector(".n-manor").getBoundingClientRect(); return h.visible && Math.hypot(h.x - b.x - b.width / 2, h.y - b.y - b.height / 2) < 12; }); ok(hand, "после поворота рука на кнопке «Усадьба»");
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await ctx.close();
  },
  async rotate() {
    // Экран меняется в любой момент ремонта: сцена доигрывает, игра отвечает.
    for (const at of [200, 1300, 1700, 2100, 2500, 2900]) {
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
    const p = await open(); await grow(p, 6);
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s === 0 && !c.p) c.p = { uid: ++g.s.uidSeq, id: ["sea.1", "garden.3", "kitchen.2"][i % 3] }; }); g.s.board.forEach((c) => { if (c.s === 2) c.s = 0; }); window.__game.refresh(); });
    const e = (await state(p)).wallet.energy, gi = await gen(p); for (let i = 0; i < 8; i++) await tap(p, gi); await p.waitForTimeout(200);
    ok((await state(p)).wallet.energy === e, "полное поле энергию не тратит"); ok((await p.locator(".toast", { hasText: "Поле заполнено" }).count()) === 1, "одна подсказка, а не восемь"); await shot(p, "full-board");
    await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 0; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; }); window.__game.refresh(); });
    await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }).then(() => ok(true), () => ok(false, "окно энергии не открылось")); await p.waitForTimeout(300); await shot(p, "energy");
    await p.keyboard.press("Escape"); await p.waitForTimeout(250); for (let i = 0; i < 6; i++) await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.keyboard.press("Escape"); await p.waitForTimeout(1300); ok(!(await p.locator(".modal:visible").count()), "шесть тапов без энергии — одно окно"); await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.waitForTimeout(250);
    // Двойной щелчок покупает один раз и не попадает в другую кнопку, которая встала на то же место.
    await S(p, () => { window.__game.g.s.wallet.gems = 100; window.__game.g.s.wallet.energy = 0; window.__game.win.refresh(); }); const buy = await rect(p, ".w-energy .btn.gem"); const twice = async (b, ms) => { const x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(ms); await p.mouse.click(x, y); await p.waitForTimeout(80); };
    await twice(buy, 200); let w = (await state(p)).wallet; ok(w.gems === 90 && w.energy === 100, `двойное нажатие на энергию — одна покупка: ${w.gems} и ${w.energy}`); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    const spot = await S(p, () => { const a = window.__game, g = a.g, i = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[i].p = { uid: ++g.s.uidSeq, id: "chest:gold" }; a.refresh(); return i; }); await p.waitForTimeout(100); await tap(p, spot); await p.waitForTimeout(100);
    await twice(await rect(p, ".card .mini.cta"), 200); let s2 = await state(p); ok(s2.wallet.gems === 90 && s2.board[spot].p?.opensAt > 0, "двойное нажатие «Открыть» не тратит кристаллы"); ok(/через/.test(await p.locator(".card .txt").innerText()), "у сундука виден срок"); 
    await S(p, (i) => { const a = window.__game; a.g.s.board[i].p = { uid: ++a.g.s.uidSeq, id: "tools.4", bubbleUntil: a.g.now + 59000 }; a.board.select(-1); a.refresh(); }, spot); await p.waitForTimeout(100); await tap(p, spot); await p.waitForTimeout(100); await twice(await rect(p, ".card .mini.gem"), 200); s2 = await state(p); ok(s2.board[spot].p?.id === "tools.4" && !s2.board[spot].p.bubbleUntil, "выкупленный предмет не продался вторым нажатием");
    // После продажи другой предмет продаётся сразу, а возврат остаётся рядом.
    const two = await S(p, (i) => { const a = window.__game, g = a.g, j = g.s.board.findIndex((c) => c.s === 0 && !c.p); g.s.board[j].p = { uid: ++g.s.uidSeq, id: "sea.3" }; a.refresh(); return j; }, spot); await p.waitForTimeout(750); await shot(p, "abuse-sell"); await p.locator(".card .mini", { hasText: "Продать" }).click(); await p.waitForTimeout(80); await tap(p, two); await p.waitForTimeout(100); ok(await p.locator(".card .mini.undo").isVisible() && await p.locator(".card .mini", { hasText: "Продать" }).isVisible(), "после продажи видны и «Продать», и возврат");
    // Хранилище нажатиями, без перетаскивания.
    await p.locator(".n-storage").click(); await p.waitForTimeout(320); await p.locator(".w-storage .cta").click(); await p.waitForTimeout(150); s2 = await state(p); ok(!s2.board[two].p && s2.storage.items.some((x) => x.id === "sea.3"), "выбранный предмет убирается кнопкой в окне хранилища"); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
    await S(p, () => { const a = window.__game; a.g.s.wallet.energy = 0; a.board.select(-1); a.refresh(); }); await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.waitForTimeout(250);
    // Ролик: закрыт раньше — награды нет, досмотрен — есть.
    const ad = p.locator(".w-energy .btn.ad"); await ad.click(); await p.waitForTimeout(400); await shot(p, "ad"); await S(p, () => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); await p.waitForTimeout(150); ok((await S(p, () => window.__game.audio.ctx?.state)) !== "running", "во время ролика тишина, даже если окно вернуло фокус");
    const close = p.locator("body > div button, [data-ad] button").last(); await close.click(); await p.waitForTimeout(300); ok((await state(p)).wallet.energy === 0, "закрытый ролик не награждает");
    await ad.click(); await p.waitForTimeout(4200); ok((await state(p)).wallet.energy >= 25, "досмотренный ролик даёт энергию"); await p.keyboard.press("Escape");
    // 80 случайных перетаскиваний, в том числе мимо поля.
    await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 200; for (let i = 0; i < 30; i++) g.tapGenerator(g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); });
    for (let i = 0; i < 80; i++) { const a = Math.floor(Math.random() * 63), A = await pos(p, a); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(Math.random() * 375, Math.random() * 667, { steps: 2 }); await p.mouse.up(); if (await p.locator(".modal:visible").count()) await p.keyboard.press("Escape"); }
    await p.waitForTimeout(400);
    const same = await S(p, () => { const a = window.__game, want = a.g.s.board.filter((c) => c.p && (c.s === 0 || c.s === 1)).length; return { want, got: a.board.views.size, off: [...a.board.views.values()].filter((v) => { const q = a.board.at(v.index); return Math.hypot(v.x - q.x, v.y - q.y) > 1; }).length }; });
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
      for (const sel of [".n-storage", ".n-shop", ".hud .round", ".chip.energy"]) { const b = await rect(p, sel), x = b.x + b.width / 2, y = b.y + b.height / 2, was = JSON.stringify((await state(p)).wallet); await p.mouse.click(x, y); await p.waitForTimeout(120); await p.mouse.click(x, y); await p.waitForTimeout(350); ok(await S(p, () => window.__game.win.isOpen) && JSON.stringify((await state(p)).wallet) === was, `${w}×${h}: двойное нажатие на ${sel} открывает окно и ничего не покупает`); await p.keyboard.press("Escape"); await p.waitForTimeout(250); }
      // Палец ведут медленно, дольше секунды: таймеры окна не должны сбрасывать прокрутку.
      await S(p, () => window.__game.open("shop")); await p.waitForTimeout(350); const x = w / 2, ev = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      const from = h * 0.8, far = Math.min(200, h * 0.5); await ev("touchStart", from); for (let i = 1; i <= 24; i++) { await ev("touchMove", from - far * i / 24); await p.waitForTimeout(100); } const top = await S(p, () => document.querySelector(".scroll").scrollTop); await ev("touchEnd"); ok(top > far * 0.75, `${w}×${h}: медленная прокрутка пальцем дошла до ${top.toFixed(0)} из ${far.toFixed(0)}`);
      const text = await p.locator(".w-shop").innerText(); await p.waitForTimeout(2400); ok(await S(p, () => { const a = window.__game.win, sc = document.querySelector(".scroll"); return new Promise((r) => setTimeout(() => r(document.querySelector(".scroll") !== sc && a.isOpen), 1600)); }) && text.length > 20, `${w}×${h}: после прокрутки окно снова обновляется`);
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async greedy() {
    // Игрок жмёт всё, что светится, а не идёт по порядку: подсказка не просит невозможного и обучение доходит до конца.
    await Promise.all([[360, 640], [640, 360]].map(async ([w, h]) => {
      const p = await open({ w, h }); let acts = 0, done = false;
      for (let i = 0; i < 90 && !done; i++) {
        const s = await S(p, () => { const a = window.__game, g = a.g; return { tip: document.querySelector(".coach p")?.textContent ?? "", playing: a.manor.playing, win: a.win.isOpen, talk: a.inDialog, screen: a.screen, can: g.canRepair(), ready: !!a.orders.ready, pair: g.hint(), done: g.s.ftue.done }; });
        if (s.done) { done = true; break; }
        if (s.talk) { await endTalk(p); continue; }
        if (s.playing) { await p.waitForTimeout(400); continue; }
        if (s.win) { await p.keyboard.press("Escape"); await p.waitForTimeout(250); continue; }
        if (s.screen === "manor") { if (s.can) await p.locator(".repair").click(); else await p.locator(".mhead .round").click(); await p.waitForTimeout(600); continue; }
        acts++;
        if (/пар|такой же/.test(s.tip) && !s.pair) ok(false, `${w}×${h}: подсказка «${s.tip}», а пары на поле нет`);
        if (s.ready) { await p.locator(".order.ready").first().click(); await p.waitForTimeout(900); continue; }
        if (s.can) { await p.locator(".n-manor").click(); await p.waitForTimeout(700); continue; }
        if (s.pair) { await drag(p, ...s.pair); await p.waitForTimeout(200); continue; }
        ok(/ящик/.test(s.tip), `${w}×${h}: пар нет, подсказка ведёт к ящику: «${s.tip}»`);
        await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 4000 * K }).catch(() => {}); await p.waitForTimeout(200);
        ok(await S(p, () => { const a = window.__game, h = a.board.hand, q = a.board.global(a.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox")); return h.visible && Math.hypot(h.x - q.x, h.y - q.y) < 14; }), `${w}×${h}: рука тоже на ящике`);
        await tap(p, await gen(p)); await p.waitForTimeout(250);
      }
      ok(done, `${w}×${h}: обучение пройдено за ${acts} действий`); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }));
  },
  /** DES-04: пока идёт обучение, края поля тише центра; потом контраст возвращается; первое открытие края подчёркнуто один раз. */
  async edges() {
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }), at = `${w}×${h}`; await hush(p); await p.waitForTimeout(250);
      const closed = (await state(p)).board.filter((c) => c.s !== 0).length; ok(closed <= 53, `${at}: закрытых клеток на старте ${closed} из 63, стало не больше прежних 53`);
      const v0 = await S(p, () => { const b = window.__game.board; return { a: b.veil.alpha, on: b.veil.visible, locks: b.locks.children.length, dim: Math.min(...b.locks.children.map((l) => l.alpha)) }; });
      ok(v0.on && v0.a >= 0.15 && v0.a <= 0.25, `${at}: в обучении закрытое приглушено на 15–25 %: ${JSON.stringify(v0)}`); ok(v0.locks > 0 && v0.dim >= 0.9, `${at}: замки зон на месте и сами не бледнеют: ${JSON.stringify(v0)}`);
      await shot(p, `start-${w}x${h}`); const dim = await contrast(p);
      // Обучение кончилось: контраст возвращается плавно, за 300–400 мс. Часы анимаций двигаем сами, по 10 мс, чтобы не зависеть от скорости машины.
      const fade = await S(p, async () => { const a = window.__game, v = a.board.veil, top = v.alpha; a.g.s.ftue = { step: 7, done: true }; a.refresh(); await new Promise((r) => setTimeout(r, 0)); let ms = 0, wait = 0, smooth = true, last = v.alpha;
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
        const kept = await S(p, async () => { const a = window.__game; a.g.s.ftue = { step: 7, done: true }; a.refresh(); await new Promise((r) => setTimeout(r, 0)); for (let i = 0; i < 120; i++) window.__tween.advance(10); return a.board.veil.alpha; });
        ok(kept >= 0.15, `пока открыта усадьба, вуаль не уходит: ${kept}`); await S(p, () => window.__game.goBoard());
        await p.waitForFunction(() => !window.__game.board.veil.visible, null, { timeout: 5000 * K }).then(() => ok(true), () => ok(false, "после возврата на поле вуаль не ушла"));
      }
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
    }
  },
  /** DES-05: отклик счётчика на прилёт, кнопки «Усадьба» на звезду, готовый заказ, нажатие, возврат, отказ, подсказка пары. Ввод ничем не занят. */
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
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.join("; ")}`); await p.context().close();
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
  /** Деньги на том же подставном SDK: отдельно, чтобы идти параллельно с облаком. */
  money: () => tests.cloud(true),
  async cloud(money = false) {
    // Сборка под Яндекс с подставным SDK: облако живёт в самом тесте, как на сервере площадки.
    const ya = await createServer({ mode: "yandex", cacheDir: `node_modules/.vite-e2e-ya-${process.pid}`, server: { port: 5600 + Math.floor(Math.random() * 300), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" }); await ya.listen();
    const url = ya.resolvedUrls.local[0]; let cloud = {}, failReads = 0, bought = [], consumed = [], catalog = [{ id: "gems1", price: "99 YAN", priceValue: "99", priceCurrencyCode: "YAN" }];
    let seq = 0, lag = [], failWrites = false, slow = {}, buys = []; const start = async (ctx, opt = {}) => {
      ctx ??= await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" });
      const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e))); if (opt.noLocal) await p.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("закрыто"); }; });
      await p.exposeFunction("srvGet", () => { if (failReads > 0) { failReads--; return "fail"; } return JSON.stringify(cloud); }); await p.exposeFunction("srvSet", (d) => { if (failWrites) return "fail"; const ms = lag.shift(); if (ms) return new Promise((r) => setTimeout(() => { cloud = JSON.parse(d); r(); }, ms)); cloud = JSON.parse(d); }); await p.exposeFunction("srvBuy", (id) => new Promise((r) => buys.push(() => { const x = { productID: id, purchaseToken: "b" + ++seq }; bought.push(x); r(x); }))); await p.exposeFunction("srvSlow", () => slow);
      await p.exposeFunction("srvPurchases", () => bought); await p.exposeFunction("srvConsume", (t) => { consumed.push(t); bought = bought.filter((x) => x.purchaseToken !== t); }); await p.exposeFunction("srvCatalog", () => catalog);
      await p.route("**/sdk.js", (r) => r.fulfill({ contentType: "text/javascript", body: `const zz=(ms)=>new Promise(r=>setTimeout(r,ms||0));window.YaGames={init:async()=>(await zz((await srvSlow()).init),{features:{},environment:{i18n:{lang:"ru"}},adv:{},serverTime:()=>Date.now(),getPlayer:async()=>({getData:async()=>{await zz((await srvSlow()).data);const r=await srvGet();if(r==="fail")throw new Error("сеть");return JSON.parse(r)},setData:async(d)=>{if(await srvSet(JSON.stringify(d))==="fail")throw new Error("сеть")}}),getPayments:async()=>(await zz((await srvSlow()).pay),{getCatalog:()=>srvCatalog(),getPurchases:()=>srvPurchases(),consumePurchase:(t)=>srvConsume(t),purchase:(o)=>srvBuy(o.id)})})}` }));
      await p.goto(url + "?debug=1&lang=ru"); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); return p;
    };
    let p = await start(); await grow(p, 20); await S(p, () => { window.__game.g.s.wallet.gems = 1500; window.__game.persist(true); }); await p.waitForTimeout(4200); ok(cloud.save?.manor.done.length === 20, "прогресс дошёл до облака"); const good = structuredClone(cloud); await p.context().close();
    if (!money) {
    // Чистое устройство, один сбой чтения.
    failReads = 1; p = await start(); ok((await state(p)).manor.done.length === 20, "один сбой чтения: повтор нашёл прогресс"); await p.context().close();
    // Облако лежит дольше: играть можно, писать нельзя, потом прогресс возвращается сам.
    failReads = 2; p = await start(); ok((await state(p)).manor.done.length === 0, "облако недоступно: игра всё равно открылась"); const h = await S(p, () => window.__game.g.hint()); await drag(p, ...h); await S(p, () => window.__game.persist(true)); await p.waitForTimeout(3800);
    ok(cloud.save.manor.done.length === 20, "непрочитанное облако не затёрто"); await p.waitForFunction(() => window.__game?.g.s.manor.done.length === 20, null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "прогресс из облака не вернулся")); ok((await state(p)).wallet.gems === 1500, "кристаллы на месте"); await p.context().close();
    // Вернулись из фона, а на другом устройстве ушли вперёд.
    p = await start(); const hide = (v) => S(p, (v) => { Object.defineProperty(document, "hidden", { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
    await hide(true); await p.waitForTimeout(3800); const ahead = structuredClone(good); ahead.save.manor.done = await S(p, () => window.__game.g.s.manor.done.concat([window.__game.g.nextTask().id])); ahead.save.savedAt = Date.now(); cloud = ahead;
    await S(p, () => { window.__game.hiddenAt -= 60000; window.__game.g.s.wallet.coins++; window.__game.persist(true); }); await p.waitForTimeout(3800); ok(cloud.save.manor.done.length === 21, "фоновая вкладка не пишет в облако"); await hide(false);
    await p.waitForFunction(() => window.__game?.g.s.manor.done.length === 21, null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "после возвращения не подхватил прогресс с другого устройства")); await p.context().close();
    // Покупки: незнакомый товар не подтверждаем, знакомый выдаём один раз, без каталога не продаём.
    bought = [{ productID: "unknown_pack", purchaseToken: "u1" }, { productID: "gems1", purchaseToken: "g1" }]; p = await start(); await p.waitForTimeout(600); ok(!consumed.includes("u1") && consumed.includes("g1"), "незнакомая покупка ждёт, знакомая выдана: " + consumed); ok((await state(p)).wallet.gems === 1550, "кристаллы за покупку выданы один раз");
    await S(p, () => window.__game.open("shop")); await p.waitForTimeout(200); let txt = await p.locator(".w-shop").innerText(); ok(/YAN/.test(txt) && !/₽/.test(txt), "в магазине цены площадки, а не рубли"); await p.context().close();
    catalog = []; p = await start(); await S(p, () => window.__game.open("shop")); await p.waitForTimeout(200); txt = await p.locator(".w-shop").innerText(); ok(!/₽|YAN/.test(txt), "без каталога площадки покупок нет"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    catalog = [{ id: "gems1", price: "99 YAN" }];
    // Медленная сеть.
    slow = { init: 3800, pay: 3000 }; bought = [{ productID: "gems1", purchaseToken: "s1" }]; p = await start(); ok((await S(p, () => window.__game.pf.id)) === "yandex" && (await state(p)).manor.done.length > 9, "медленный SDK не выбрасывает в аварийный режим"); await p.waitForFunction(() => window.__game.g.s.purchases.processed.includes("s1"), null, { timeout: 15000 * K }).then(() => ok(true), () => ok(false, "опоздавшие платежи не выдали покупку")); await p.context().close();
    slow = { data: 60000 }; const t0 = Date.now(); p = await start(); ok(Date.now() - t0 < 5000 * K, `молчащее облако: первый экран за ${Date.now() - t0} мс`); slow = {};
    // Во время ролика и оплаты игра не перезагружается.
    ok(await S(p, async () => { const a = window.__game; let hit = 0; a.ads.busy = true; a.queue.push(() => { hit++; }); a.lastInput = -1e9; await new Promise((r) => setTimeout(r, 700)); const calm = !hit; a.ads.busy = false; await new Promise((r) => setTimeout(r, 700)); return calm && hit === 1; }), "очередь ждёт конца ролика"); await p.context().close();
    // Проснулись со старой неотправленной записью.
    const old = structuredClone(cloud); p = await start(); await S(p, () => { const a = window.__game; a.persist(true); a.g.s.wallet.coins++; a.pf.saveSave(structuredClone(a.g.s)); a.pf.queuedAt -= 60000; a.beat -= 60000; }); await p.waitForTimeout(100); old.save.wallet.coins = 77777; old.save.savedAt = Date.now() + 5000; cloud = old; await p.waitForTimeout(4200); ok(cloud.save.wallet.coins === 77777, "старая запись после сна не затёрла облако"); await p.context().close();
    } else {
    // Деньги. Оплата закончилась, когда игру уже открыли во второй вкладке: выдаёт живая вкладка.
    catalog = [{ id: "gems1", price: "99 YAN" }]; bought = []; consumed = []; buys = []; let ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); const A = await start(ctx); await S(A, () => { void window.__game.buy("gems1"); }); await A.waitForTimeout(200);
    const B = await start(ctx), had = (await state(B)).wallet.gems; await A.waitForSelector(".asleep", { timeout: 4000 * K }); buys[0](); await A.waitForTimeout(500); ok(!consumed.length, "уснувшая вкладка покупку не подтверждает"); await S(B, () => window.__game.purchasesInit(true)); await B.waitForTimeout(300); ok((await state(B)).wallet.gems === had + 50 && consumed.length === 1, "живая вкладка выдала покупку"); await ctx.close();
    // Облако не приняло запись: покупка остаётся за площадкой и второй раз не выдаётся.
    bought = [{ productID: "gems1", purchaseToken: "w1" }]; consumed = []; failWrites = true; ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); p = await start(ctx, { noLocal: true }); await p.waitForTimeout(500); const g1 = (await state(p)).wallet.gems; ok(!consumed.length, "без записи в облако покупка не подтверждена"); failWrites = false; await p.close(); p = await start(ctx, { noLocal: true }); await p.waitForTimeout(700); ok((await state(p)).wallet.gems === g1 && consumed.includes("w1") && cloud.save.wallet.gems === g1, "после перезапуска выдана один раз и записана"); await ctx.close();
    // Телефон купил, а на компьютере прогресс дальше: победившая копия получает оплаченное.
    ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); p = await start(ctx); await S(p, () => { const a = window.__game; a.cloudOk = false; const g = a.g, t = g.nextTask(); g.s.wallet.stars = t.stars; g.s.wallet.coins += t.coins; g.repair(t.id); a.persist(); }); const pc = await state(p); await p.close();
    bought = [{ productID: "gems1", purchaseToken: "m1" }]; const ph = await start(); await ph.waitForTimeout(600); await ph.context().close(); p = await start(ctx); await p.waitForTimeout(500); const both = await state(p); ok(both.manor.done.length === pc.manor.done.length && both.wallet.gems === pc.wallet.gems + 50, `прогресс с компьютера и покупка с телефона: ${both.manor.done.length}, ${both.wallet.gems} против ${pc.wallet.gems}`); await ctx.close();
    // Хранилище закрыто, а облако каждый раз медленное: одна перезагрузка, а не круг.
    slow = { data: 4000 }; let loads = 0; ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" }); ctx.on("page", (q) => q.on("domcontentloaded", () => loads++)); const deep = cloud.save.manor.done.length; p = await start(ctx, { noLocal: true }); await p.waitForFunction((n) => window.__game?.g?.s.manor.done.length === n, deep, { timeout: 25000 * K }).then(() => ok(true), () => ok(false, "медленное облако без хранилища: прогресс не пришёл")); await p.waitForTimeout(12000); ok(loads <= 2 && (await state(p)).manor.done.length === deep, `страница открывалась ${loads} раз`); ok(await S(p, () => history.state === null), "копия из истории вкладки одноразовая: при возврате не затрёт облако"); slow = {}; await ctx.close();
    // Площадка молчит на запись: магазин и окна работают, запись уходит следующей.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); lag = [6e4]; await S(p, () => { void window.__game.buy("gems1"); }); await p.waitForTimeout(150); buys[0](); await p.waitForTimeout(500); ok(!(await S(p, () => window.__game.buying)) && !consumed.length, "молчащая запись не держит магазин и не подтверждает покупку"); await p.context().close(); lag = [];
    // Опоздавшая обычная запись не ложится поверх купленного.
    bought = []; consumed = []; buys = []; p = await start(); await p.waitForTimeout(300); const g0 = (await state(p)).wallet.gems; lag = [1500]; await S(p, () => { window.__game.persist(true); void window.__game.buy("gems1"); }); await p.waitForTimeout(200); buys[0](); await p.waitForTimeout(600); ok(!consumed.length, "покупка ждёт своей очереди на запись"); await p.waitForTimeout(1800); ok(consumed.length === 1 && cloud.save.wallet.gems === g0 + 50, "в облаке осталась покупка, а не старая запись"); await p.context().close();
    // Игру закрыли посреди записи: последнее состояние уходит сразу, а не ждёт очереди.
    p = await start(); await p.waitForTimeout(300); const c0 = (await state(p)).wallet.coins; lag = [1500]; await S(p, () => { const a = window.__game; a.persist(true); a.g.s.wallet.coins += 200; dispatchEvent(new Event("pagehide")); }); await p.waitForTimeout(250); ok(cloud.save.wallet.coins === c0 + 200, `закрыли посреди записи: в облаке ${cloud.save.wallet.coins}, ждали ${c0 + 200}`);
ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    await ya.close(); rmSync(`node_modules/.vite-e2e-ya-${process.pid}`, { recursive: true, force: true });
  },
  async windows() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "en"], [1280, 800, "ru"], [1440, 900, "en"], [740, 360, "ru"], [667, 375, "ru"]]) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      await S(p, () => { const g = window.__game.g; g.s.wallet = { energy: 87, coins: 123456, gems: 98765, stars: 88 }; g.s.collection.found = ["tools.1", "tools.2", "garden.1", "sea.8", "light.6"]; g.s.storage.items = [{ uid: 9e5, id: "sea.8" }]; g.s.purchases.starterOfferAt = g.now; g.tick(); window.__game.refresh(); });
      for (const k of ["energy", "shop", "storage", "menu", "book", "tasks", "calendar", "level", "guide"]) {
        await S(p, (k) => window.__game.open(k, { level: 12, gems: 7 }), k); await p.waitForTimeout(320); const bad = await audit(p, ".win"); ok(!bad.length, `${k} ${w}×${h} ${lang}: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `win-${k}-${w}-${lang}`);
        const box = await rect(p, ".scroll"); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.wheel(0, 9000); await p.waitForTimeout(90);
        const end = await S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), w = document.querySelector(".win").getBoundingClientRect(), n = document.querySelector(".scroll").lastElementChild.getBoundingClientRect(); return w.top >= f.top && w.bottom <= f.bottom + 1 && n.bottom <= w.bottom + 1; }); ok(end, `${k} ${w}×${h} ${lang}: до низа окна не добраться`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  /** Окно энергии в момент нехватки: близкий заказ назван, три выбора видны, недоступный серый и с причиной. */
  async energy() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "en"], [740, 360, "ru"], [1440, 900, "en"]]) for (const ads of [true, false]) {
      const p = await open({ w, h, lang, params: ads ? "&demo=1" : "&demo=0" }), at = `${w}×${h} ${lang}${ads ? "" : " без рекламы"}`; await grow(p, 6);
      const set = (o) => S(p, (o) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet.energy = 0; g.s.energyAt = g.now; g.s.wallet.gems = o.gems; g.s.daily.rewardedEnergy = o.watched; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; });
        if (o.near) g.s.board[g.s.board.findIndex((c) => c.s === 0 && !c.p)].p = { uid: ++g.s.uidSeq, id: "tools.1" }; // Все места заказов заняты, иначе игра добавит свой заказ, и «близким» окажется он.
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [k || !o.near ? "tools.5" : "tools.2"], diff: "easy", coins: 7, xp: 3, stars: 1 })); a.refresh(); a.open("energy"); }, o);
      const look = () => S(p, () => { const q = (s) => document.querySelector(".w-energy " + s), all = [...document.querySelectorAll(".w-energy .opt .btn")]; return { goal: q(".goal")?.textContent ?? "", first: all[0]?.className ?? "", ad: q(".btn.ad") ? { off: q(".btn.ad").disabled, why: q(".btn.ad").parentElement.querySelector("small")?.textContent ?? "" } : null, wait: !!all.find((b) => !b.matches(".ad,.gem")), gem: { off: q(".btn.gem").disabled, why: q(".btn.gem").parentElement.querySelector("small")?.textContent ?? "" }, packs: !!q(".packs") }; });
      await set({ gems: 100, watched: 0, near: true }); await p.waitForTimeout(350); let v = await look(), bad = await audit(p, ".win"); await shot(p, `energy-near-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, близкий заказ: ${bad.slice(0, 5).join(" | ")}`);
      ok(/Марк|Mark/.test(v.goal) && /1/.test(v.goal), `${at}: близкий заказ назван: «${v.goal}»`);
      ok(v.wait && !v.gem.off && (ads ? v.ad && !v.ad.off && /\bad\b/.test(v.first) : !v.ad && /cta/.test(v.first)), `${at}: ${ads ? "ролик главный, " : "ролика нет, главный — подождать, "}кристаллы и ожидание на месте: ${JSON.stringify(v)}`);
      await set({ gems: 3, watched: 5, near: false }); await p.waitForTimeout(350); v = await look(); bad = await audit(p, ".win"); await shot(p, `energy-dry-${w}-${lang}${ads ? "" : "-noads"}`);
      ok(!bad.length, `${at}, всё недоступно: ${bad.slice(0, 5).join(" | ")}`);
      ok(!v.goal && /cta/.test(v.first) && v.gem.off && /7/.test(v.gem.why) && (ads ? v.ad?.off && /закончились|No more/.test(v.ad.why) : !v.ad), `${at}: далёкий заказ не назван, недоступное серое и с причиной: ${JSON.stringify(v)}`);
      if (ads) { const b = await rect(p, ".w-energy .btn.ad"); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(300); }
      const g0 = await rect(p, ".w-energy .btn.gem"); await p.mouse.click(g0.x + g0.width / 2, g0.y + g0.height / 2); await p.waitForTimeout(300);
      let s = await state(p); ok(s.wallet.energy === 0 && s.wallet.gems === 3, `${at}: серые кнопки ничего не дают: энергия ${s.wallet.energy}, кристаллы ${s.wallet.gems}`);
      await p.locator(".w-energy .opt .btn.cta").click(); await p.waitForTimeout(400); ok(!(await p.locator(".modal:visible").count()) && (await state(p)).wallet.energy === 0, `${at}: «Подождать» закрывает окно и ничего не меняет`);
      ok(p.errors.length === 0, `${at}: ошибки ${p.errors.slice(0, 3).join("; ")}`); await p.context().close();
    }
  },
  async screens() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "ru"], [375, 812, "en"], [768, 1024, "ru"], [1024, 768, "en"], [1280, 800, "ru"], [1440, 900, "ru"], [1920, 1080, "en"], [2000, 1250, "ru"], [844, 390, "ru"], [740, 360, "ru"], [667, 375, "en"], [640, 360, "ru"]]) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 100, coins: 12345, gems: 999, stars: 3 }; const free = g.s.board.map((c, i) => [c, i]).filter(([c]) => c.s === 0 && !c.p).map(([, i]) => i);
        ["tools.5", "tools.7", "tools.8", "garden.6", "garden.8", "kitchen.5", "kitchen.7", "sea.4", "sea.8", "textile.5", "light.6", "coins.4", "gems.4", "chest:gold"].forEach((id, k) => { if (free[k] !== undefined) g.s.board[free[k]].p = { uid: ++g.s.uidSeq, id }; });
        g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.8", "sea.8", "garden.6"], diff: "hard", coins: 60, xp: 9, stars: 2 }, { id: 902, slot: 1, who: "vera", items: ["kitchen.6", "textile.6"], diff: "medium", coins: 30, xp: 9, stars: 0 }, { id: 903, slot: 2, who: "alice", items: ["tools.5"], diff: "easy", coins: 7, xp: 3, stars: 2 }, { id: 904, slot: 3, who: "vera", items: ["light.6", "tools.5"], diff: "medium", coins: 60, xp: 9, stars: 0, expiresAt: g.now + 9e5 }];
        a.refresh(); a.board.select(free[2]); });
      await p.waitForTimeout(700); let bad = await audit(p, ".frame"); ok(!bad.length, `поле ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `board-${w}x${h}`);
      const over = await S(p, () => [...document.querySelectorAll(".order")].some((o) => { const r = [...o.querySelectorAll(".want")].map((x) => x.getBoundingClientRect()); return r.some((q, i) => i && r[i - 1].right - q.left > 6); })); ok(!over, `предметы заказа не налезают ${w}×${h}`); const cut = await S(p, () => Math.max(...[...document.querySelectorAll(".order")].flatMap((o) => { const b = o.getBoundingClientRect(), r = o.querySelector(".reward,.go").getBoundingClientRect(); return [...o.querySelectorAll(".want")].map((x) => { const q = x.getBoundingClientRect(); return Math.max(b.top - q.top, q.bottom - r.top); }); }))); ok(cut <= 1, `предметы заказа целиком в карточке ${w}×${h}: ${cut.toFixed(1)}`); ok((await p.locator(".order.ready .word").first().isVisible()), `слово «Доставить» видно ${w}×${h}`);
      for (const kind of ["rest", "bubble", "chest"]) {
        const i = await S(p, (kind) => { const a = window.__game, g = a.g; const k = kind === "rest" ? g.s.board.findIndex((c) => c.p?.id === "gen:toolbox") : g.s.board.findIndex((c) => c.s === 0 && c.p && !c.p.id.startsWith("gen") && c.p.id !== "tools.5"), pc = g.s.board[k].p; if (kind === "rest") { pc.charges = 0; pc.readyAt = g.now + 299000; } else g.s.board[k].p = kind === "bubble" ? { uid: ++g.s.uidSeq, id: "tools.6", bubbleUntil: g.now + 59000 } : { uid: ++g.s.uidSeq, id: "chest:gold", opensAt: g.now + 1.7e6 }; a.refresh(); a.board.select(k); return k; }, kind); await p.waitForTimeout(80);
        const txt = await S(p, () => { const n = document.querySelector(".card .txt small"), b = document.querySelector(".card .txt b"); return { cut: n.scrollWidth - n.clientWidth, w: b.clientWidth, t: n.textContent }; }); ok(txt.cut <= 1 && txt.w > 60 && /\d:\d\d/.test(txt.t), `карточка ${kind} ${w}×${h} ${lang}: ${JSON.stringify(txt)}`); if (w === 360 || w === 844) await shot(p, `card-${kind}-${w}`);
        if (kind === "rest") await S(p, (i) => { const pc = window.__game.g.s.board[i].p; delete pc.readyAt; pc.charges = 40; window.__game.refresh(); }, i);
      }
      await S(p, () => { window.__game.board.select(-1); window.__game.refresh(); });
      ok(await p.locator(".order.ready").count() > 0, "есть готовый заказ"); await S(p, () => { const g = window.__game.g; g.s.orders.pop(); window.__game.refresh(); }); await p.waitForFunction(() => document.querySelectorAll(".order").length === 3, null, { timeout: 5000 * K }); await p.waitForTimeout(100); bad = await audit(p, ".frame"); ok(!bad.length, `три заказа ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(700); bad = await audit(p, ".frame"); ok(!bad.length, `усадьба ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `manor-${w}x${h}`);
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  /** Планшет и компьютер: игра лежит карточкой с воздухом вокруг и увеличена, поэтому касания, рука и хранилище считаются с учётом масштаба. */
  async desk() {
    for (const [w, h, mode] of [[1440, 900, "wide"], [2000, 1250, "wide"], [1024, 768, "wide"], [2560, 1440, "wide"], [820, 1180, "portrait"], [1000, 1400, "portrait"]]) {
      const p = await open({ w, h }), L = await S(p, () => window.__game.L), f = await rect(p, ".frame"), at = `${w}×${h}`;
      ok(L.mode === mode, `${at}: раскладка ${L.mode}, ждали ${mode}`);
      ok(L.air >= 14 && f.x >= L.air - 1 && f.y >= L.air - 1 && f.x + f.width <= w - L.air + 1 && f.y + f.height <= h - L.air + 1, `${at}: вокруг игры воздух ${L.air} px, фрейм ${Math.round(f.x)},${Math.round(f.y)} ${Math.round(f.width)}×${Math.round(f.height)}`);
      const cell = L.board.cell * L.scale; ok(cell <= 133 && (mode !== "wide" || L.board.h * L.scale >= (h - L.air * 2) * 0.9 || cell > 130), `${at}: поле занимает высоту окна, клетка ${cell.toFixed(0)} px`);
      const sharp = await S(p, () => { const c = document.querySelector(".stage"), r = c.getBoundingClientRect(); return c.width / r.width; }); ok(sharp >= 0.99, `${at}: холст не мутнее экрана: ${sharp.toFixed(2)} точки на пиксель`);
      // Предмет на клетке рисуется не крупнее, чем он есть в атласе (с запасом на 40 %): на крупной клетке атлас берётся вдвое больше.
      const art = await S(p, () => window.__game.st.items.json.cell), need = cell * 2 * 0.9; ok(art * 0.9 * 1.4 >= need, `${at}: атлас ${art} px на клетку в ${need.toFixed(0)} точек`); ok((art === 320) === (cell * 2 > 200), `${at}: крупный атлас только для крупной клетки (${art})`);
      const side = await S(p, () => { const n = document.querySelector(".scenery .l"), cs = getComputedStyle(n), r = n.getBoundingClientRect(); return { img: cs.backgroundImage, left: r.left, right: r.right, h: r.height }; });
      ok(/side_l/.test(side.img) && side.left <= 0 && side.right >= f.x && Math.abs(side.h - h) < 1, `${at}: картина слева закрывает полосу до игры: ${JSON.stringify(side).slice(0, 160)}`);
      for (let i = 0; i < 3; i++) { await drag(p, ...(await S(p, () => window.__game.g.hint()))); await p.waitForTimeout(150); }
      ok((await state(p)).stats.merges === 3, `${at}: три слияния мышью, получилось ${(await state(p)).stats.merges}`);
      await tap(p, await gen(p)); await p.waitForTimeout(300); ok((await state(p)).wallet.energy < 100, `${at}: нажатие на ящик тратит энергию`);
      // Рука обучения стоит на готовом заказе: холст и вёрстка сходятся и при увеличении.
      await p.waitForFunction(() => window.__game.board.handShown, null, { timeout: 6000 * K }).catch(() => {}); await p.waitForTimeout(250);
      const off = await S(p, () => { const a = window.__game, hd = a.board.hand, fr = document.querySelector(".frame").getBoundingClientRect(), n = document.querySelector(".order.ready"), z = a.L.scale; if (!n || !hd.visible) return -1; const b = n.getBoundingClientRect(); return Math.hypot(hd.x * z + fr.left - b.x - b.width / 2, hd.y * z + fr.top - b.y - b.height / 2) / z; });
      ok(off >= 0 && off < 14, `${at}: рука на готовом заказе, промах ${off.toFixed(1)} px`); await shot(p, `desk-${w}x${h}`);
      // Предмет бросают на кнопку хранилища.
      await grow(p, 20); await p.reload(); await p.waitForFunction(() => window.__game?.hud); await p.waitForTimeout(500); await endTalk(p);
      const it = await S(p, () => { const g = window.__game.g; return g.s.board.findIndex((c, i) => c.s === 0 && c.p && g.canStore(i)); });
      if (it >= 0) { const A = await pos(p, it), b = await rect(p, ".n-storage"), n0 = (await state(p)).storage.items.length; await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7, { steps: 8 }); await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(500); ok((await state(p)).storage.items.length === n0 + 1, `${at}: предмет лёг в хранилище`); } else ok(false, `${at}: нет предмета, который можно убрать`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(800); const bad = await audit(p, ".frame"); ok(!bad.length, `${at} усадьба: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `desk-manor-${w}x${h}`);
      ok(!p.errors.length, `${at}: ошибки ${p.errors.slice(0, 3).join(" | ")}`); await p.context().close();
    }
  },
  async finale() {
    const p = await open(); await grow(p, 53); await S(p, () => { const g = window.__game.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch3.end"); g.s.wallet.stars = 9; return window.__game.goManor(); }); await p.waitForTimeout(500);
    await p.locator(".repair").click(); await p.waitForTimeout(1600); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K });
    for (let i = 0; i < 12 && !(await p.locator(".dialog.tbc").count()); i++) { await p.locator(".dialog button").click(); await p.waitForTimeout(120); }
    ok(await p.locator(".dialog.tbc").isVisible(), "финал главы 3 показан"); await shot(p, "finale"); await endTalk(p); await p.waitForTimeout(400); ok((await state(p)).manor.done.length === 54, "54 ремонта"); await shot(p, "all-done");
    await S(p, () => window.__game.goBoard()); await p.waitForTimeout(400); ok((await state(p)).orders.length >= 3, "после финала заказы продолжаются");
    // Ночная сцена главы 1.
    await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "ch1.end"); void a.goManor().then(() => a.playScenes()); }); await p.waitForSelector(".dialog.night", { timeout: 4000 * K }); await p.waitForTimeout(500); await shot(p, "night"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async perf() {
    const p = await open(); await grow(p, 20); const cdp = await p.context().newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s !== 3) { c.s = 0; if (!c.p?.id.startsWith("gen")) c.p = { uid: ++g.s.uidSeq, id: "tools.1" }; } }); window.__game.refresh(); }); await p.waitForTimeout(500);
    const r = await S(p, async () => { const a = window.__game, dts = []; let last = performance.now(), on = true; const f = (t) => { dts.push(t - last); last = t; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); for (let i = 0; i < 25; i++) { const h = a.g.hint(); if (h) a.g.drop(...h); await new Promise((r) => setTimeout(r, 120)); } on = false; dts.sort((x, y) => x - y); return { med: dts[dts.length >> 1], p95: dts[Math.floor(dts.length * 0.95)], max: dts.at(-1) }; });
    console.log(`  процессор ×4 медленнее, 25 мерджей подряд: кадр ${r.med.toFixed(1)} мс, 95 % — ${r.p95.toFixed(1)} мс, худший — ${r.max.toFixed(0)} мс`); if (soft) console.log(`  видеокарты нет (${soft}): скорость на этой машине не оценивается`); else ok(r.p95 < 25, "95 % кадров быстрее 25 мс"); await p.context().close();
  },
};
for (const [n, f] of Object.entries(tests)) {
  if (want.length && !want.includes(n)) continue;
  const c = checks, t = Date.now(); console.log(n); try { await f(); } catch (e) { fails++; console.error("  ✗ сценарий упал: " + String(e).split("\n").slice(0, 3).join(" ")); } console.log(`  ${checks - c} проверок, ${((Date.now() - t) / 1000).toFixed(0)} с`);
}
await browser.close(); await server.close(); rmSync(`node_modules/.vite-e2e-${process.pid}`, { recursive: true, force: true });
console.log(fails ? `\nНе прошло: ${fails} из ${checks}` : `\nВсе ${checks} проверок прошли`); process.exit(fails ? 1 : 0);

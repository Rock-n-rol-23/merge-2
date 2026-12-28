// Сквозные прогоны в настоящем браузере, мышью и касаниями: npm run play [-- имя ...]
// Имена: ftue guide restart rotate abuse fingers tabs touchwin greedy cloud money windows energy screens desk timers room undo finale perf. Снимки — в art/tmp/shots (в git не идут).
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync, rmSync } from "node:fs";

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
    // Пузырь с тканью: её цепочка здесь ещё закрыта, заказы её не просят, и продажа ниже не упирается в вопрос «нужен заказу».
    await S(p, (i) => { const a = window.__game; a.g.s.board[i].p = { uid: ++a.g.s.uidSeq, id: "textile.4", bubbleUntil: a.g.now + 59000 }; a.board.select(-1); a.refresh(); }, spot); await p.waitForTimeout(100); await tap(p, spot); await p.waitForTimeout(100); await twice(await rect(p, ".card .mini.gem"), 200); s2 = await state(p); ok(s2.board[spot].p?.id === "textile.4" && !s2.board[spot].p.bubbleUntil, "выкупленный предмет не продался вторым нажатием");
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
      // На поле ящик с двумя зарядами и сарай, который уже отдыхает и вернётся раньше ящика.
      const at0 = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 50, coins: 0, gems: 20, stars: 0 };
        g.s.board.forEach((c) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; });
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [["tools.4", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
        const box = g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"), free = g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0), shed = free.at(-1);
        Object.assign(g.s.board[box].p, { charges: 2, lvl: 1 }); delete g.s.board[box].p.readyAt; delete g.s.board[box].p.adUsed;
        g.s.board[shed].p = { uid: ++g.s.uidSeq, id: "gen:shed", charges: 0, readyAt: g.now + 125000 }; a.board.select(-1); a.refresh(); return { box, shed }; });
      const clocks = () => clocksOf(p), card = () => cardOf(p);
      const pass = (ms) => S(p, (ms) => { const a = window.__game; a.offset += ms; a.g.tick(); a.refresh(); }, ms);
      await tap(p, at0.box); await p.waitForTimeout(300); await tap(p, at0.box); await p.waitForTimeout(500);
      let s = await state(p); ok(s.board[at0.box].p.readyAt > 0 && s.wallet.energy === 48, `${at}: ящик опустел после двух нажатий`);
      // Опустел последний: подсказка называет того, кто вернётся первым, и время.
      const said = await p.locator(".toast").first().innerText().catch(() => ""); ok((ru ? /Сарай.*новые предметы через 2:0\d/ : /Shed.*new items in 2:0\d/).test(said), `${at}: подсказка про ближайший генератор: «${said}»`);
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
      await p.waitForTimeout(700); c = await clocks(); await shot(p, `timers-born-${w}-${lang}${ads ? "" : "-noads"}`);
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
    for (const [w, h, lang] of [[360, 640, "ru"], [360, 640, "en"], [640, 360, "ru"], [640, 360, "en"]]) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, ru = lang === "ru"; await grow(p, 6);
      const sent = []; p.on("console", (m) => { const x = m.text(); if (x.startsWith("[analytics]")) sent.push(x.split(" ")[1]); });
      const SELL = ru ? "Продать" : "Sell", gi = await gen(p);
      /** Кнопки карточки не слушают 0,7 с после нажатия (защита от двойного касания, её проверяет abuse и вопрос ниже). Здесь её не ждём, а снимаем. */
      const unlock = () => S(p, () => { window.__game.cardLock = 0; });
      /** Чистое поле с известными заказами: Марк ждёт tools.4. fill — занять все свободные клетки. */
      const board = (fill) => S(p, (fill) => { const a = window.__game, g = a.g; if (a.win.isOpen) a.win.close(); g.s.wallet = { energy: 50, coins: 49, gems: 0, stars: 0 };
        g.s.board.forEach((c, i) => { if (c.p && c.p.id !== "gen:toolbox") c.p = null; if (c.s === 1 || c.s === 2) c.s = 0; if (fill && c.s === 0 && !c.p) c.p = { uid: ++g.s.uidSeq, id: ["sea.3", "sea.5", "kitchen.4"][i % 3] }; });
        const box = g.s.board.find((c) => c.p?.id === "gen:toolbox").p; Object.assign(box, { charges: 30 }); delete box.readyAt; delete box.adUsed;
        g.s.orders = [0, 1, 2, 3].map((k) => ({ id: 901 + k, slot: k, who: k ? "vera" : "mark", items: [["tools.4", "garden.6", "garden.7", "garden.8"][k]], diff: "easy", coins: 7, xp: 3, stars: 1 }));
        g.s.storage = { slots: 5, items: [] }; a.board.select(-1); a.refresh(); return g.s.board.map((c, i) => (c.s === 0 && !c.p ? i : -1)).filter((i) => i >= 0); }, fill);
      const place = (i, id, extra = {}) => S(p, ([i, id, extra]) => { const a = window.__game, g = a.g; g.s.board[i].p = { uid: ++g.s.uidSeq, id, ...extra }; a.refresh(); }, [i, id, extra]);
      const toast = () => p.locator(".toast").first().innerText().catch(() => "");
      /** Кнопки карточки: размер, внутри карточки и фрейма, не закрыты и не налезают друг на друга. */
      const card = () => S(p, () => { const f = document.querySelector(".frame").getBoundingClientRect(), c = document.querySelector(".card").getBoundingClientRect(), all = [...document.querySelectorAll(".card .mini")].map((b) => ({ b, r: b.getBoundingClientRect() }));
        return { name: document.querySelector(".card .txt b")?.textContent ?? "", sub: document.querySelector(".card .txt small")?.textContent ?? "", left: window.__game.g.undoLeft, btns: all.map(({ b, r }) => ({ cls: b.className, text: b.textContent, w: Math.round(r.width), h: Math.round(r.height),
          ok: r.width >= 43.5 && r.height >= 43.5 && r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.right <= f.right + 1 && r.bottom <= f.bottom + 1 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && all.every((o) => o.b === b || o.r.right <= r.left + 1 || o.r.left >= r.right - 1 || o.r.bottom <= r.top + 1 || o.r.top >= r.bottom - 1) })) }; });
      const undo = (v) => v.btns.find((b) => /\bundo\b/.test(b.cls)), press = async (sel, text) => { await p.locator(sel, text ? { hasText: text } : undefined).first().click(); await p.waitForTimeout(160); };
      // 1. Поле заполнено: сначала совет про хранилище, про продажу — только когда в нём нет места.
      await board(true); await tap(p, gi); await p.waitForTimeout(250); let said = await toast(); await shot(p, `room-full-${w}-${lang}`);
      ok((ru ? /Поле заполнено.*хранилищ/ : /board is full.*storage/).test(said) && !/Продайте|Sell/.test(said), `${at}: полное поле, в хранилище есть место — совет про хранилище: «${said}»`);
      let bad = await audit(p, ".toasts"); ok(!bad.length, `${at}, подсказка: ${bad.join(" | ")}`);
      await S(p, () => { const a = window.__game, g = a.g; g.s.storage.items = Array.from({ length: g.s.storage.slots }, () => ({ uid: ++g.s.uidSeq, id: "sea.2" })); a.refresh(); }); await tap(p, gi); await p.waitForTimeout(250); said = await toast();
      ok((ru ? /хранилище заполнены.*Продайте/ : /storage are full.*Sell/).test(said), `${at}: хранилище тоже заполнено — совет продать: «${said}»`); ok((await state(p)).wallet.energy === 50, `${at}: полное поле энергию не тратит`);
      // 2. Окно хранилища: цена следующей ячейки и её валюта видны до покупки.
      await S(p, () => { const a = window.__game; a.g.s.storage.items = []; a.refresh(); }); await press(".n-storage"); await p.waitForTimeout(350);
      const buy = () => S(p, () => { const b = document.querySelector(".w-storage .slot-buy"); return b ? { text: b.textContent, cls: b.className, icon: !!b.querySelector(".ic")?.getBoundingClientRect().width, off: b.disabled } : null; });
      let b = await buy(); bad = await audit(p, ".win"); await shot(p, `room-storage-${w}-${lang}`);
      ok(!bad.length, `${at}, окно хранилища: ${bad.slice(0, 5).join(" | ")}`);
      ok(b && /50$/.test(b.text) && /\bcoin\b/.test(b.cls) && b.icon, `${at}: до покупки видно, что ячейка стоит 50 монет: ${JSON.stringify(b)}`);
      await press(".w-storage .slot-buy"); let s = await state(p); ok(s.storage.slots === 5 && s.wallet.coins === 49 && (ru ? /Не хватает монет/ : /Not enough coins/).test(await toast()), `${at}: монет не хватает — ячейка не куплена, причина названа`);
      await S(p, () => { const a = window.__game; a.g.s.wallet.coins = 50; a.win.refresh(); }); await p.waitForTimeout(650); await press(".w-storage .slot-buy"); s = await state(p); await p.waitForTimeout(650); b = await buy();
      ok(s.storage.slots === 6 && s.wallet.coins === 0 && /80$/.test(b.text), `${at}: за 50 монет куплена одна ячейка, следующая стоит 80: ${s.storage.slots}, ${s.wallet.coins}, ${JSON.stringify(b)}`);
      await S(p, () => { const a = window.__game; a.g.s.storage.slots = 12; a.win.refresh(); }); await p.waitForTimeout(120); b = await buy(); ok(b && /20$/.test(b.text) && /\bgem\b/.test(b.cls) && b.icon, `${at}: дальние ячейки — за кристаллы, это видно: ${JSON.stringify(b)}`);
      await S(p, () => { const a = window.__game; a.g.s.storage.slots = 20; a.win.refresh(); }); await p.waitForTimeout(120); ok(!(await buy()) && (ru ? /Все ячейки открыты/ : /All slots are open/).test(await p.locator(".w-storage").innerText()), `${at}: все ячейки открыты — кнопки покупки нет`);
      await p.keyboard.press("Escape"); await p.waitForTimeout(250);
      // 3. Предмет ждёт заказ: карточка говорит об этом, «Продать» сначала переспрашивает.
      const free = await board(false), A = free[0], B = free[1], C = free[2], D = free[3]; await S(p, () => { window.__game.g.s.wallet.coins = 0; });
      await place(A, "tools.4"); await place(B, "sea.3"); await p.waitForTimeout(120); await tap(p, A); await p.waitForTimeout(200); let v = await card();
      ok((ru ? /Для заказа/ : /For an order/).test(v.sub), `${at}: карточка предупреждает, что предмет нужен заказу: «${v.sub}»`);
      const sellAt = await rect(p, ".card .mini:not(.roomy):not(.undo)"); await p.mouse.click(sellAt.x + sellAt.width / 2, sellAt.y + sellAt.height / 2); await p.waitForTimeout(150); await p.mouse.click(sellAt.x + sellAt.width / 2, sellAt.y + sellAt.height / 2); await p.waitForTimeout(200);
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
        await S(p, (C) => { const a = window.__game; a.g.s.board[C].p = null; a.refresh(); }, C); await sellJunk(); await unlock(); await prep(); if (!/вопрос/.test(kind)) { await p.waitForTimeout(100); await tap(p, C); } await p.waitForTimeout(250); v = await card();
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
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 812, "ru"], [360, 640, "en"], [640, 360, "ru"]]) {
      const p = await open({ w, h, lang }), at = `${w}×${h} ${lang}`, SELL = lang === "ru" ? "Продать" : "Sell", tall = h > w; await grow(p, 6);
      /** Чистое поле: Марк ждёт tools.4. На поле она, четыре лишних предмета и ящик. */
      const [A, B, C, D, E] = await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 50, coins: 0, gems: 20, stars: 0 };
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
      await mend(D, "sea.6"); await mend(E, "garden.2"); await p.waitForTimeout(100); await tap(p, E); await p.waitForTimeout(120); await press(".card .mini", SELL); await tap(p, D); await p.waitForTimeout(150);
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

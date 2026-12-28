// Сквозные прогоны в настоящем браузере, мышью и касаниями: npm run play [-- имя ...]
// Имена: ftue restart abuse fingers tabs cloud windows screens finale perf. Снимки — в art/tmp/shots (в git не идут).
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync, rmSync } from "node:fs";

const want = process.argv.slice(2), shots = new URL("../../art/tmp/shots/", import.meta.url).pathname.replaceAll("%20", " ");
mkdirSync(shots, { recursive: true });
const server = await createServer({ cacheDir: `node_modules/.vite-e2e-${process.pid}`, server: { port: 5190 + Math.floor(Math.random() * 400), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" });
await server.listen();
const base = process.env.GAME_URL ?? server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--use-angle=default", "--enable-gpu"] });
let fails = 0, checks = 0;
// Без видеокарты (сервер GitHub) игра рисуется процессором в 6 кадров: ждём дольше, скорость не судим.
const soft = await (async () => { const p = await browser.newPage(); const r = await p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl"), e = g?.getExtension("WEBGL_debug_renderer_info"); return g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : "нет WebGL"; }); await p.close(); return /swiftshader|llvmpipe|software|нет WebGL/i.test(r) ? r : ""; })();
const K = soft ? 6 : 1;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error("  ✗ " + msg); } };

async function open({ w = 375, h = 667, touch = false, params = "", save, ctx, lang = "ru" } = {}) {
  ctx ??= await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch, locale: lang === "ru" ? "ru-RU" : "en-US" });
  const page = await ctx.newPage();
  page.errors = [];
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
const pos = (p, i) => S(p, (k) => { const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(); return { x: q.x + f.left, y: q.y + f.top }; }, i);
async function drag(p, a, b, steps = 6) { const A = await pos(p, a), B = await pos(p, b); await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(B.x, B.y + 6, { steps }); await p.mouse.up(); await p.waitForTimeout(60); }
const tap = async (p, i) => { const A = await pos(p, i); await p.mouse.click(A.x, A.y); };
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
  async abuse() {
    const p = await open(); await grow(p, 6);
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s === 0 && !c.p) c.p = { uid: ++g.s.uidSeq, id: ["sea.1", "garden.3", "kitchen.2"][i % 3] }; }); g.s.board.forEach((c) => { if (c.s === 2) c.s = 0; }); window.__game.refresh(); });
    const e = (await state(p)).wallet.energy, gi = await gen(p); for (let i = 0; i < 8; i++) await tap(p, gi); await p.waitForTimeout(200);
    ok((await state(p)).wallet.energy === e, "полное поле энергию не тратит"); ok((await p.locator(".toast", { hasText: "Поле заполнено" }).count()) === 1, "одна подсказка, а не восемь"); await shot(p, "full-board");
    await S(p, () => { const g = window.__game.g; g.s.wallet.energy = 0; g.s.board.forEach((c) => { if (c.p && !c.p.id.startsWith("gen")) c.p = null; }); window.__game.refresh(); });
    await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }).then(() => ok(true), () => ok(false, "окно энергии не открылось")); await p.waitForTimeout(300); await shot(p, "energy");
    await p.keyboard.press("Escape"); await p.waitForTimeout(250); for (let i = 0; i < 6; i++) await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.keyboard.press("Escape"); await p.waitForTimeout(1300); ok(!(await p.locator(".modal:visible").count()), "шесть тапов без энергии — одно окно"); await tap(p, gi); await p.waitForSelector(".w-energy", { timeout: 3000 * K }); await p.waitForTimeout(250);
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
      const box = await p.locator(".n-storage").boundingBox();
      for (const part of [0.35, 0.5, 0.8]) { await clean(); await p.waitForTimeout(60); await touch(await pos(p, 37), { x: box.x + box.width / 2, y: box.y + box.height * part }); const s = await state(p); ok(s.storage.items.length === 1 && !s.board[37].p, `${w}×${h}: палец на ${part * 100} % кнопки убирает предмет в хранилище`); }
      for (const cell of [60, 61, 62]) { await clean(); await p.waitForTimeout(60); const q = await pos(p, cell); await touch(await pos(p, 37), { x: q.x, y: q.y + 40 }); const s = await state(p); ok(s.board[cell].p?.id === "sea.3", `${w}×${h}: нижний ряд рядом с кнопкой доступен, клетка ${cell}`); }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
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
  async cloud() {
    // Сборка под Яндекс с подставным SDK: облако живёт в самом тесте, как на сервере площадки.
    const ya = await createServer({ mode: "yandex", cacheDir: `node_modules/.vite-e2e-ya-${process.pid}`, server: { port: 5600 + Math.floor(Math.random() * 300), host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" }); await ya.listen();
    const url = ya.resolvedUrls.local[0]; let cloud = {}, failReads = 0, bought = [], consumed = [], catalog = [{ id: "gems1", price: "99 YAN", priceValue: "99", priceCurrencyCode: "YAN" }];
    const start = async (ctx) => {
      ctx ??= await browser.newContext({ viewport: { width: 375, height: 667 }, locale: "ru-RU" });
      const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(String(e)));
      await p.exposeFunction("srvGet", () => { if (failReads > 0) { failReads--; return "fail"; } return JSON.stringify(cloud); }); await p.exposeFunction("srvSet", (d) => { cloud = JSON.parse(d); });
      await p.exposeFunction("srvPurchases", () => bought); await p.exposeFunction("srvConsume", (t) => { consumed.push(t); bought = bought.filter((x) => x.purchaseToken !== t); }); await p.exposeFunction("srvCatalog", () => catalog);
      await p.route("**/sdk.js", (r) => r.fulfill({ contentType: "text/javascript", body: `window.YaGames={init:async()=>({features:{},environment:{i18n:{lang:"ru"}},adv:{},serverTime:()=>Date.now(),getPlayer:async()=>({getData:async()=>{const r=await srvGet();if(r==="fail")throw new Error("сеть");return JSON.parse(r)},setData:async(d)=>srvSet(JSON.stringify(d))}),getPayments:async()=>({getCatalog:()=>srvCatalog(),getPurchases:()=>srvPurchases(),consumePurchase:(t)=>srvConsume(t),purchase:()=>new Promise(()=>{})})})}` }));
      await p.goto(url + "?debug=1&lang=ru"); await p.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 * K }); return p;
    };
    let p = await start(); await grow(p, 20); await S(p, () => { window.__game.g.s.wallet.gems = 1500; window.__game.persist(true); }); await p.waitForTimeout(4200); ok(cloud.save?.manor.done.length === 20, "прогресс дошёл до облака"); const good = structuredClone(cloud); await p.context().close();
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
    await ya.close(); rmSync(`node_modules/.vite-e2e-ya-${process.pid}`, { recursive: true, force: true });
  },
  async windows() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "en"], [1280, 800, "ru"], [667, 375, "ru"]]) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      await S(p, () => { const g = window.__game.g; g.s.wallet = { energy: 87, coins: 123456, gems: 98765, stars: 88 }; g.s.collection.found = ["tools.1", "tools.2", "garden.1", "sea.8", "light.6"]; g.s.storage.items = [{ uid: 9e5, id: "sea.8" }]; g.s.purchases.starterOfferAt = g.now; g.tick(); window.__game.refresh(); });
      for (const k of ["energy", "shop", "storage", "menu", "book", "tasks", "calendar", "level"]) {
        await S(p, (k) => window.__game.open(k, { level: 12, gems: 7 }), k); await p.waitForTimeout(320); const bad = await audit(p, ".win"); ok(!bad.length, `${k} ${w}×${h} ${lang}: ${bad.slice(0, 5).join(" | ")}`); await shot(p, `win-${k}-${w}-${lang}`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
      }
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async screens() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "ru"], [375, 812, "en"], [768, 1024, "ru"], [1280, 800, "ru"], [1920, 1080, "en"], [844, 390, "ru"], [667, 375, "en"]]) {
      const p = await open({ w, h, lang }); await grow(p, 20);
      await S(p, () => { const a = window.__game, g = a.g; g.s.wallet = { energy: 100, coins: 12345, gems: 999, stars: 3 }; const free = g.s.board.map((c, i) => [c, i]).filter(([c]) => c.s === 0 && !c.p).map(([, i]) => i);
        ["tools.5", "tools.7", "tools.8", "garden.6", "garden.8", "kitchen.5", "kitchen.7", "sea.4", "sea.8", "textile.5", "light.6", "coins.4", "gems.4", "chest:gold"].forEach((id, k) => { if (free[k] !== undefined) g.s.board[free[k]].p = { uid: ++g.s.uidSeq, id }; });
        g.s.orders = [{ id: 901, slot: 0, who: "mark", items: ["tools.8", "sea.8", "garden.6"], diff: "hard", coins: 60, xp: 9, stars: 2 }, { id: 902, slot: 1, who: "vera", items: ["kitchen.6", "textile.6"], diff: "medium", coins: 30, xp: 9, stars: 0 }, { id: 903, slot: 2, who: "alice", items: ["tools.5"], diff: "easy", coins: 7, xp: 3, stars: 2 }, { id: 904, slot: 3, who: "vera", items: ["light.6", "tools.5"], diff: "medium", coins: 60, xp: 9, stars: 0, expiresAt: g.now + 9e5 }];
        a.refresh(); a.board.select(free[2]); });
      await p.waitForTimeout(700); let bad = await audit(p, ".frame"); ok(!bad.length, `поле ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `board-${w}x${h}`);
      ok(await p.locator(".order.ready").count() > 0, "есть готовый заказ"); await S(p, () => { const g = window.__game.g; g.s.orders.pop(); window.__game.refresh(); }); await p.waitForFunction(() => document.querySelectorAll(".order").length === 3, null, { timeout: 5000 * K }); await p.waitForTimeout(100); bad = await audit(p, ".frame"); ok(!bad.length, `три заказа ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`);
      await S(p, () => window.__game.goManor()); await p.waitForTimeout(700); bad = await audit(p, ".frame"); ok(!bad.length, `усадьба ${w}×${h} ${lang}: ${bad.slice(0, 6).join(" | ")}`); await shot(p, `manor-${w}x${h}`);
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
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

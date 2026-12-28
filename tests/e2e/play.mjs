// Сквозные прогоны в настоящем браузере, мышью и касаниями: npm run play [-- имя ...]
// Имена: ftue guide restart rotate abuse fingers tabs touchwin greedy cloud money windows screens finale talk warm restore perf. Снимки — в art/tmp/shots (в git не идут).
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync, readFileSync, rmSync } from "node:fs";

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
const pos = (p, i) => S(p, (k) => { const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(); return { x: q.x + f.left, y: q.y + f.top }; }, i);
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
 * Диалог и панель задачи (DES-02). Меряем настоящие прямоугольники с экрана, поэтому раскладка может быть любой;
 * размеры приводим к пикселям фрейма на случай, если он растянут через transform.
 */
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
    corner: { x: f.left + 24 * k, y: f.top + 24 * k }, under: btn ? { x: R(btn).x + R(btn).width / 2, y: R(btn).y + R(btn).height / 2 } : null };
  if (face) {
    const a = R(face), b = R(bubble);
    Object.assign(m, { gap: (f.bottom - b.bottom) / k, lap: (a.bottom - b.top) / k, rise: (scene.bottom - a.top) / scene.height, size: a.height / k, loaded: face.complete && face.naturalWidth > 0,
      out: Math.max(f.left - a.left, a.right - f.right, f.left - b.left, b.right - f.right, f.top - a.top) / k,
      onScene: a.left >= scene.left - 1 && a.right <= scene.right + 1 && b.left >= scene.left - 1 && b.right <= scene.right + 1 && a.top >= scene.top - 1 });
  }
  if (end) { const e = R(end); m.cut = Math.max(f.left - e.left, e.right - f.right, f.top - e.top, e.bottom - f.bottom) / k; }
  return m;
});
/** Пролистать сцену до конца, проверяя каждую реплику. Касаемся в разных местах: угол экрана, место спрятанной кнопки, сама реплика. */
async function talkThrough(p, tag, name) {
  const got = { left: 0, right: 0, night: 0, tbc: 0, hidden: 0 };
  for (let i = 0; i < 14 && await p.locator(".dialog").isVisible(); i++) {
    await p.waitForTimeout(340); const m = await overlap(p), at = tag + ", реплика " + i; await shot(p, name + "-" + i);
    got[m.tbc ? "tbc" : m.right ? "right" : "left"]++; if (m.night) got.night++; if (m.hidden) got.hidden++;
    ok(!m.bad.length, at + ": " + m.bad.join("; ")); ok(m.focus, at + ": фокус на кнопке реплики"); if (m.hidden) ok(m.dead, at + ": спрятанная панель ловит нажатия");
    if (m.tbc) { const bad = await audit(p, ".dialog"); ok(m.cut <= 0.5 && !bad.length, at + ": карточка главы обрезана на " + m.cut.toFixed(0) + " px " + bad.join(" | ")); }
    else {
      ok(m.loaded && m.size >= 120, at + ": портрет виден, " + m.size.toFixed(0) + " px"); ok(Math.abs(m.gap - 16) <= 1, at + ": реплика в " + m.gap.toFixed(1) + " px от низа, нужно 16");
      ok(m.lap > -0.5 && m.lap <= 12.5, at + ": портрет заходит на реплику на " + m.lap.toFixed(1) + " px"); ok(m.out <= 0.5, at + ": диалог вышел за край фрейма на " + m.out.toFixed(1) + " px");
      if (m.side && !m.night) ok(m.onScene, at + ": панель сбоку, а диалог не на картинке зоны"); else if (!m.side) ok(m.rise <= 0.355, at + ": портрет поднялся на " + (m.rise * 100).toFixed(0) + " % высоты картинки, можно 35");
    }
    const q = m.tbc ? null : i % 3 === 0 ? m.corner : i % 3 === 1 ? m.under : null;
    if (q) await p.mouse.click(q.x, q.y); else await p.locator(m.tbc ? ".dialog .end button" : ".dialog .bubble").click();
    await p.waitForTimeout(120); const next = await S(p, () => { const d = document.querySelector(".dialog"); return d.hidden ? null : (d.querySelector(".bubble") ?? d.querySelector(".end")).textContent; });
    ok(next !== m.text, at + ": касание " + (q ? "мимо реплики " : "") + "не перелистнуло");
  }
  // После диалога карточка задачи и кнопка снова видны целиком.
  await p.waitForTimeout(500);
  const back = await S(p, () => { const fr = document.querySelector(".frame").getBoundingClientRect(), pn = document.querySelector(".mpanel"), ns = [pn.querySelector(".task"), pn.querySelector(".btn")];
    return { talk: !document.querySelector(".dialog").hidden, op: parseFloat(getComputedStyle(pn).opacity), dead: pn.inert || getComputedStyle(pn).pointerEvents === "none",
      whole: ns.every((n) => { if (!n || !n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.left >= fr.left - 1 && r.right <= fr.right + 1 && r.top >= fr.top - 1 && r.bottom <= fr.bottom + 1; }) }; });
  const bad = await audit(p, ".mpanel"); ok(!back.talk && back.op > 0.99 && !back.dead && back.whole && !bad.length, tag + ": после диалога панель задачи не вернулась целой " + JSON.stringify(back) + " " + bad.join(" | "));
  return got;
}

/** Картинка места без сжатия: ровно то, что видно в рамке сцены. */
const sceneShot = async (p) => { const r = await S(p, () => { const b = document.querySelector(".scenehit").getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }); return (await p.screenshot({ type: "png", clip: r })).toString("base64"); };
/**
 * Серия снимков сцены (DES-01). changed[i] — доля пикселей, заметно изменившихся между снимками i и i+1: больше 12/255 хотя бы в одном канале.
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
const frames2 = (p) => S(p, () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Места и их ремонты в порядке сюжета — из баланса, как в игре. */
const ZONES = JSON.parse(readFileSync(new URL("../../src/config/balance.json", import.meta.url), "utf8")).chapters.flatMap((c) => c.zones.map((z) => ({ id: z.id, tasks: z.tasks.map(([t]) => z.id + "." + t) })));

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
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "en"], [1280, 800, "ru"], [667, 375, "ru"]]) {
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
  async screens() {
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "ru"], [375, 812, "en"], [768, 1024, "ru"], [1280, 800, "ru"], [1920, 1080, "en"], [844, 390, "ru"], [667, 375, "en"], [640, 360, "ru"]]) {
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
  async finale() {
    const p = await open(); await grow(p, 53); await S(p, () => { const g = window.__game.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch3.end"); g.s.wallet.stars = 9; return window.__game.goManor(); }); await p.waitForTimeout(500);
    await p.locator(".repair").click(); await p.waitForTimeout(1600); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 6000 * K });
    for (let i = 0; i < 12 && !(await p.locator(".dialog.tbc").count()); i++) { await p.locator(".dialog button").click(); await p.waitForTimeout(120); }
    ok(await p.locator(".dialog.tbc").isVisible(), "финал главы 3 показан"); await shot(p, "finale"); await endTalk(p); await p.waitForTimeout(400); ok((await state(p)).manor.done.length === 54, "54 ремонта"); await shot(p, "all-done");
    await S(p, () => window.__game.goBoard()); await p.waitForTimeout(400); ok((await state(p)).orders.length >= 3, "после финала заказы продолжаются");
    // Ночная сцена главы 1.
    await S(p, () => { const a = window.__game; a.g.s.story.seen = a.g.s.story.seen.filter((x) => x !== "ch1.end"); void a.goManor().then(() => a.playScenes()); }); await p.waitForSelector(".dialog.night", { timeout: 4000 * K }); await p.waitForTimeout(500); await shot(p, "night"); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async talk() {
    // DES-02: портрет и реплика не закрывают карточку задачи, после диалога она на месте. Алиса слева, Марк справа, ночная сцена и карточка конца главы 1.
    for (const [w, h, lang] of [[360, 640, "ru"], [375, 667, "ru"], [375, 812, "en"], [740, 360, "ru"], [1440, 900, "ru"], [640, 360, "en"]]) {
      const tag = w + "×" + h + " " + lang, skip = async (p) => { await p.locator(".repair").click(); await p.waitForTimeout(1100); await p.locator(".scenehit").click({ force: true }); await p.waitForTimeout(350); await p.locator(".scenehit").click({ force: true }); await p.waitForSelector(".dialog:visible", { timeout: 8000 * K }); };
      const p = await open({ w, h, lang }); await S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }); await p.waitForTimeout(400); await skip(p);
      let got = await talkThrough(p, tag, "talk-" + w + "x" + h); ok(got.left && got.right, tag + ": первый ремонт — реплики слева и справа " + JSON.stringify(got));
      ok((await state(p)).manor.done.length === 1 && (await S(p, () => window.__game.screen)) === "manor", tag + ": касания в диалоге ничего не нажали под ним");
      await grow(p, 17); await S(p, () => { const a = window.__game, g = a.g; g.s.story.seen = g.s.story.seen.filter((x) => x !== "ch1.end"); g.s.wallet = { energy: 9, coins: 999, gems: 9, stars: 9 }; a.viewZone = a.zoneNow(); return a.manor.show(a.viewZone, g.s.manor.done).then(() => a.drawManor()); }); await p.waitForTimeout(400); await skip(p);
      got = await talkThrough(p, tag + ", конец главы 1", "talk-end-" + w + "x" + h); ok(got.night && got.tbc === 1, tag + ": ночная сцена и карточка главы показаны " + JSON.stringify(got));
      ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
  },
  async warm() {
    // DES-01: после каждого из 54 ремонтов заметно меняется не меньше 18 % картинки места, после первого в месте — не меньше 25 %. Паутины к третьему ремонту нет.
    // Сравниваются готовые картинки места до и после ремонта; что сцена ремонта приходит ровно к ним, проверяет сценарий restore.
    // Снимки для приёмки глазами: крыльцо после каждого ремонта (warm-porch-0…6) и каждое место до и после первого (warm-<место>-0 и -1).
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }); await grow(p, 0); await S(p, () => window.__game.goManor()); await p.waitForTimeout(500); const low = [], out = [];
      for (const z of ZONES) {
        const shots = []; for (let n = 0; n <= z.tasks.length; n++) { await S(p, ([zone, done]) => window.__game.manor.preload(zone).then(() => window.__game.manor.show(zone, done)), [z.id, z.tasks.slice(0, n)]); await frames2(p); if (soft) await p.waitForTimeout(400); shots.push(await sceneShot(p)); if (w === 375 && (z.id === "porch" || n < 2)) await shot(p, "warm-" + z.id + "-" + n); }
        const d = await compare(p, shots); out.push(z.id + " " + d.changed.map((v) => (v * 100).toFixed(0)).join(" "));
        d.changed.forEach((v, i) => { const need = i ? 0.18 : 0.25; if (!(v >= need)) low.push(z.tasks[i] + " " + (v * 100).toFixed(1) + " % из " + need * 100); });
        ok(d.web[0] > 0.02 && d.web[3] < 0.004, w + "×" + h + " " + z.id + ": паутина до ремонтов занимает " + (d.web[0] * 100).toFixed(1) + " % углов, после третьего — " + (d.web[3] * 100).toFixed(2) + " %, должно быть меньше 0,4");
      }
      console.log("  " + w + "×" + h + ", изменилось после ремонтов 1–6, %: " + out.join("; "));
      ok(!low.length, w + "×" + h + ": ремонт почти не виден — " + low.join(", ")); ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
    }
    // Слой без паутины считается в игре и может опоздать к картинке: вход в усадьбу сразу после загрузки, вкладка другого места.
    // Тогда он проявляется за 300 мс, а не встаёт рывком, и картинка в итоге та же, что с готовым слоем.
    const p = await open(); await grow(p, 0); await S(p, () => window.__game.goManor()); await p.waitForTimeout(500); const z = ZONES[2], done = z.tasks.slice(0, 3);
    const seen = await S(p, ([zone, list, limit]) => new Promise((res) => { const m = window.__game.manor, out = [], t0 = performance.now();
      const tick = () => { const on = m.zone === zone, a = m.clean ? m.clean.alpha : -1; if (on) out.push(+a.toFixed(3)); if ((on && a > 0.999) || performance.now() - t0 > limit) res(out); else requestAnimationFrame(tick); };
      void m.show(zone, list); requestAnimationFrame(tick); }), [z.id, done, 8000 * K]);
    const from = seen.findIndex((a) => a >= 0), fade = from < 0 ? [] : seen.slice(from), mid = new Set(fade.filter((a) => a > 0.01 && a < 0.99)).size;
    ok(from > 0, "паутина: слой должен был опоздать к картинке, иначе проверять нечего " + JSON.stringify(seen.slice(0, 6)));
    ok(fade.length > 0 && fade[0] <= 0.5 && fade.at(-1) > 0.999 && mid >= 3 && fade.every((a, i) => !i || a >= fade[i - 1]), "паутина: опоздавший слой встал рывком, прозрачность по кадрам " + JSON.stringify(fade.slice(0, 12)));
    await frames2(p); const late = await sceneShot(p); await S(p, ([zone, list]) => window.__game.manor.show(zone, list), [z.id, done]); await frames2(p); if (soft) await p.waitForTimeout(400);
    const same = await compare(p, [late, await sceneShot(p)]); ok(same.changed[0] < 0.003, "паутина: после проявления картинка отличается от обычной на " + (same.changed[0] * 100).toFixed(2) + " % пикселей");
    console.log("  опоздавший слой без паутины: " + from + " кадров без него, проявление по кадрам " + fade.slice(0, 8).join(" "));
    ok(p.errors.length === 0, "ошибки: " + p.errors.join("; ")); await p.context().close();
  },
  async restore() {
    // DES-01 на живой сцене: первый ремонт без пропуска, пауза на любование перед разговором, искры вместо конфетти.
    // Пропуск, «меньше движения» (и из системы, и из настроек игры) и перезагрузка посреди сцены приходят к той же картинке.
    const first = (p) => S(p, () => { const a = window.__game; a.g.s.wallet.stars = 1; a.g.s.stats.merges = 3; return a.goManor(); }).then(() => p.waitForTimeout(500));
    // Хронометраж внутри страницы: сцена идёт, пока интерфейс притушен (.cinema); дальше ждём появления разговора.
    const watch = (p) => S(p, () => { const a = window.__game, m = (window.__marks = { confetti: 0, sparks: 0 }), fr = document.querySelector(".frame"), d = document.querySelector(".dialog");
      for (const k of ["confetti", "sparks"]) { const f = a.fx[k].bind(a.fx); a.fx[k] = (...x) => { m[k]++; return f(...x); }; }
      new MutationObserver(() => { const t = performance.now(); if (fr.classList.contains("cinema")) m.start ??= t; else if (m.start) m.end ??= t; }).observe(fr, { attributes: true, attributeFilter: ["class"] });
      new MutationObserver(() => { if (m.end && !d.hidden) m.talk ??= performance.now(); }).observe(d, { attributes: true, attributeFilter: ["hidden"] }); });
    const marks = (p) => S(p, () => window.__marks), settled = async (p) => { await endTalk(p); await p.waitForTimeout(600); return sceneShot(p); };
    let ref;
    for (const [w, h] of [[375, 667], [360, 640]]) {
      const p = await open({ w, h }), tag = w + "×" + h; await first(p); await watch(p); const before = await sceneShot(p); await shot(p, "restore-before-" + w);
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
    ok((await state(p)).manor.done.length === 2, "второй ремонт сделан"); await S(p, () => { const a = window.__game; return a.manor.show("porch", a.g.s.manor.done); }); await frames2(p); if (soft) await p.waitForTimeout(400);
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
      ok(m.end - m.start >= 300 && m.end - m.start <= 400 + 120 * K, name + ": проявление заняло " + Math.round(m.end - m.start) + " мс, нужно 300–400"); ok(m.zoom < 1.001 && !m.sparks && !m.confetti, name + ": без наезда и полётов " + JSON.stringify(m));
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
  async perf() {
    const p = await open(); await grow(p, 20); const cdp = await p.context().newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await S(p, () => { const g = window.__game.g; g.s.board.forEach((c, i) => { if (c.s !== 3) { c.s = 0; if (!c.p?.id.startsWith("gen")) c.p = { uid: ++g.s.uidSeq, id: "tools.1" }; } }); window.__game.refresh(); }); await p.waitForTimeout(500);
    const r = await S(p, async () => { const a = window.__game, dts = []; let last = performance.now(), on = true; const f = (t) => { dts.push(t - last); last = t; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); for (let i = 0; i < 25; i++) { const h = a.g.hint(); if (h) a.g.drop(...h); await new Promise((r) => setTimeout(r, 120)); } on = false; dts.sort((x, y) => x - y); return { med: dts[dts.length >> 1], p95: dts[Math.floor(dts.length * 0.95)], max: dts.at(-1) }; });
    console.log(`  процессор ×4 медленнее, 25 мерджей подряд: кадр ${r.med.toFixed(1)} мс, 95 % — ${r.p95.toFixed(1)} мс, худший — ${r.max.toFixed(0)} мс`); if (soft) console.log(`  видеокарты нет (${soft}): скорость на этой машине не оценивается`); else ok(r.p95 < 25, "95 % кадров быстрее 25 мс"); await p.context().close();
  },
};
// Имя с опечаткой — ошибка, а не «все 0 проверок прошли»: иначе неверное имя в matrix или в all.mjs осталось бы зелёным.
const unknown = want.filter((n) => !Object.hasOwn(tests, n)); if (unknown.length) { fails++; console.error("✗ нет сценария: " + unknown.join(", ") + ". Есть: " + Object.keys(tests).join(" ")); }
for (const [n, f] of Object.entries(tests)) {
  if (want.length && !want.includes(n)) continue;
  const c = checks, t = Date.now(); console.log(n); try { await f(); } catch (e) { fails++; console.error("  ✗ сценарий упал: " + String(e).split("\n").slice(0, 3).join(" ")); } console.log(`  ${checks - c} проверок, ${((Date.now() - t) / 1000).toFixed(0)} с`);
}
await browser.close(); await server.close(); rmSync(`node_modules/.vite-e2e-${process.pid}`, { recursive: true, force: true });
console.log(fails ? `\nНе прошло: ${fails} из ${checks}` : `\nВсе ${checks} проверок прошли`); process.exit(fails ? 1 : 0);

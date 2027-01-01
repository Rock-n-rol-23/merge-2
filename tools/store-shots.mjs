import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const store = join(root, "store");
const shots = join(root, "art/tmp/shots");
mkdirSync(join(store, "yandex/screens"), { recursive: true });
mkdirSync(join(store, "poki"), { recursive: true });
mkdirSync(shots, { recursive: true });
mkdirSync("/opt/cursor/artifacts", { recursive: true });

const server = await createServer({ server: { port: 5188, host: "127.0.0.1", hmr: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();

async function skipIntro(page) {
  for (let i = 0; i < 20 && await page.locator(".intro:not(.out)").count(); i++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(60);
  }
  await page.locator(".intro").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
}

async function open(w, h, lang, extra = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: extra.dpr ?? 2,
    locale: lang === "en" ? "en-US" : "ru-RU",
    recordVideo: extra.video ? { dir: extra.video, size: { width: w, height: h } } : undefined,
  });
  const page = await ctx.newPage();
  await page.goto(`${base}?debug=1&mute&lang=${lang}&reset=1`);
  await page.waitForFunction(() => window.__game?.hud, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  if (!extra.intro) await skipIntro(page);
  return { ctx, page };
}

async function playBit(page) {
  for (let i = 0; i < 3; i++) {
    const h = await page.evaluate(() => window.__game.g.hint());
    if (!h) break;
    const pos = async (k) => page.evaluate((k) => {
      const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(), z = g.L.scale;
      return { x: q.x * z + f.left, y: q.y * z + f.top };
    }, k);
    const A = await pos(h[0]), B = await pos(h[1]);
    await page.mouse.move(A.x, A.y);
    await page.mouse.down();
    await page.mouse.move(B.x, B.y + 6, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(180);
  }
  const gen = await page.evaluate(() => window.__game.g.s.board.findIndex((c) => c.p?.id === "gen:toolbox"));
  if (gen >= 0) {
    const A = await page.evaluate((k) => {
      const g = window.__game, q = g.board.global(k), f = document.querySelector(".frame").getBoundingClientRect(), z = g.L.scale;
      return { x: q.x * z + f.left, y: q.y * z + f.top };
    }, gen);
    await page.mouse.click(A.x, A.y);
    await page.waitForTimeout(250);
  }
}

async function shot(page, path) {
  await page.screenshot({ path, type: path.endsWith(".png") ? "png" : "jpeg", quality: path.endsWith(".png") ? undefined : 86 });
}

const jobs = [
  { w: 375, h: 812, lang: "ru", file: join(shots, "pr-375x812-ru.jpg"), play: true },
  { w: 375, h: 812, lang: "en", file: join(shots, "pr-375x812-en.jpg"), play: true },
  { w: 720, h: 1280, lang: "ru", store: join(store, "yandex/screens/mobile-ru-1.jpg"), play: true },
  { w: 720, h: 1280, lang: "en", store: join(store, "yandex/screens/mobile-en-1.jpg"), play: true },
  { w: 720, h: 1280, lang: "ru", store: join(store, "yandex/screens/mobile-ru-2.jpg"), manor: true },
  { w: 720, h: 1280, lang: "en", store: join(store, "yandex/screens/mobile-en-2.jpg"), manor: true },
  { w: 1280, h: 800, lang: "ru", file: join(shots, "pr-1280x800-ru.jpg"), play: true },
  { w: 1280, h: 800, lang: "en", file: join(shots, "pr-1280x800-en.jpg"), play: true },
  { w: 1920, h: 1080, lang: "ru", file: join(shots, "pr-1920x1080-ru.jpg"), store: join(store, "yandex/screens/desktop-ru-1.jpg"), play: true, dpr: 1 },
  { w: 1920, h: 1080, lang: "en", file: join(shots, "pr-1920x1080-en.jpg"), store: join(store, "yandex/screens/desktop-en-1.jpg"), play: true, dpr: 1 },
  { w: 1280, h: 720, lang: "ru", store: join(store, "yandex/screens/desktop-ru-2.jpg"), manor: true, dpr: 1 },
  { w: 1280, h: 720, lang: "en", store: join(store, "yandex/screens/desktop-en-2.jpg"), manor: true, dpr: 1 },
];

for (const job of jobs) {
  const { ctx, page } = await open(job.w, job.h, job.lang, { dpr: job.dpr ?? (job.w <= 800 ? 2 : 1) });
  if (job.play) await playBit(page);
  if (job.manor) {
    await page.evaluate(() => { window.__game.g.s.wallet.stars = 9; window.__game.g.s.wallet.coins = 200; window.__game.refresh(); });
    await page.locator(".n-manor").click();
    await page.waitForTimeout(700);
  }
  const overflow = await page.evaluate(() => ({ x: document.documentElement.scrollWidth > innerWidth + 1, y: document.documentElement.scrollHeight > innerHeight + 1, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }));
  if (overflow.x || overflow.y) console.error("scroll", job, overflow);
  if (job.file) await shot(page, job.file);
  if (job.store) await shot(page, job.store);
  if (job.file) await shot(page, join("/opt/cursor/artifacts", job.file.split("/").pop()));
  await ctx.close();
}

{
  const videoDir = join(root, "art/tmp/video-land");
  rmSync(videoDir, { recursive: true, force: true });
  mkdirSync(videoDir, { recursive: true });
  const { ctx, page } = await open(1280, 720, "en", { dpr: 1, video: videoDir });
  await playBit(page);
  await page.waitForTimeout(400);
  const card = page.locator(".order.ready").first();
  if (await card.count()) { await card.click(); await page.waitForTimeout(800); }
  await page.evaluate(() => { window.__game.g.s.wallet.stars = 9; window.__game.refresh(); });
  await page.locator(".n-manor").click();
  await page.waitForTimeout(900);
  if (await page.locator(".repair").count()) { await page.locator(".repair").click(); await page.waitForTimeout(1400); }
  await page.waitForTimeout(600);
  await ctx.close();
  const webm = (await import("node:fs")).readdirSync(videoDir).find((f) => f.endsWith(".webm"));
  const src = join(videoDir, webm);
  spawnSync("ffmpeg", ["-y", "-i", src, "-t", "24", "-vf", "scale=1280:720", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", join(store, "yandex/gameplay-horizontal.mp4")], { stdio: "inherit" });
}

{
  const videoDir = join(root, "art/tmp/video-poki");
  rmSync(videoDir, { recursive: true, force: true });
  mkdirSync(videoDir, { recursive: true });
  const { ctx, page } = await open(1080, 1080, "en", { dpr: 1, video: videoDir });
  await playBit(page);
  await page.waitForTimeout(800);
  await playBit(page);
  await page.waitForTimeout(800);
  await ctx.close();
  const webm = (await import("node:fs")).readdirSync(videoDir).find((f) => f.endsWith(".webm"));
  spawnSync("ffmpeg", ["-y", "-i", join(videoDir, webm), "-t", "5.5", "-vf", "scale=1080:1080,fps=50", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", join(store, "poki/thumbnail-animated.mp4")], { stdio: "inherit" });
}

await browser.close();
await server.close();
console.log("store shots written");

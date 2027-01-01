// Все сценарии: независимые — параллельно, по нескольку сразу, замер кадров — отдельно, чтобы ему никто не мешал.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
const run = (names) => new Promise((res) => { const c = spawn(process.execPath, ["tests/e2e/play.mjs", ...names]); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (code) => { console.log(out.trim() + "\n"); res(code); }); });
// Длинные сценарии поделены на независимые части по экранам. Сразу запущено не больше половины ядер: иначе машина
// не успевает и сценарии падают по времени.
const parts = (name, n) => Array.from({ length: n }, (_, i) => [`${name}:${i + 1}/${n}`]);
const GROUPS = [["restore"], ...parts("ruin", 3), ...parts("wreck", 2), ...parts("rest", 3), ...parts("devices", 3), ...parts("copies", 2), ["leave"], ...parts("net", 2), ["adfail"], ...parts("taps", 3), ["cloud"], ["money"], ["timers"], ["feel"], ...parts("talk", 5), ...parts("undo", 4), ...parts("windows", 2), ...parts("desk", 3), ...parts("screens", 2), ...parts("room", 2), ...parts("after", 4), ...parts("rotate", 2), ["ftue", "finale", "guide", "tabs", "touchwin"], ["restart", "abuse", "fingers"], ["warm"], ["pace"], ["greedy"], ...parts("energy", 2), ["edges"], ["board"], ["coach"], ...parts("answers", 2), ["ads"], ["ready"], ["intro"], ...parts("steps", 3), ["beam"], ["funnel", "chain"], ["langs"], ...parts("guard", 6)];
const jobs = Number(process.env.JOBS) || Math.max(2, Math.floor(availableParallelism() / 2)), codes = [];
// ENGINE=webkit или firefox: касания двумя пальцами и замедление процессора умеет только Chromium.
const other = !!process.env.ENGINE && process.env.ENGINE !== "chromium", queue = GROUPS.map((g) => (other ? g.filter((n) => !["touchwin", "fingers"].includes(n)) : g));
await Promise.all(Array.from({ length: jobs }, async () => { for (let g; (g = queue.shift()); ) codes.push(await run(g)); }));
if (!other) codes.push(await run(["perf"]));
process.exit(codes.some(Boolean) ? 1 : 0);

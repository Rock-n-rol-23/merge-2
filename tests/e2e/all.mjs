// Все сценарии: независимые — параллельно, по нескольку сразу, замер кадров — отдельно, чтобы ему никто не мешал.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
const run = (names) => new Promise((res) => { const c = spawn(process.execPath, ["tests/e2e/play.mjs", ...names]); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (code) => { console.log(out.trim() + "\n"); res(code); }); });
// Длинные группы идут первыми. Сразу запущено не больше половины ядер: иначе машина не успевает и сценарии падают по времени.
const GROUPS = [["undo"], ["talk"], ["desk"], ["windows"], ["timers"], ["room"], ["rotate"], ["cloud"], ["money"], ["screens"], ["restore"], ["ftue", "finale", "guide", "tabs", "touchwin"], ["restart", "abuse", "fingers"], ["feel"], ["warm"], ["pace"], ["greedy"], ["energy"], ["edges"]];
const jobs = Number(process.env.JOBS) || Math.max(2, Math.floor(availableParallelism() / 2)), queue = [...GROUPS], codes = [];
await Promise.all(Array.from({ length: jobs }, async () => { for (let g; (g = queue.shift()); ) codes.push(await run(g)); }));
codes.push(await run(["perf"]));
process.exit(codes.some(Boolean) ? 1 : 0);

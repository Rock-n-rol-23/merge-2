// Все сценарии сразу: независимые — параллельно, замер кадров — отдельно, чтобы ему никто не мешал.
import { spawn } from "node:child_process";
const run = (names) => new Promise((res) => { const c = spawn(process.execPath, ["tests/e2e/play.mjs", ...names]); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("close", (code) => { console.log(out.trim() + "\n"); res(code); }); });
const codes = await Promise.all([run(["ftue", "finale", "guide", "tabs", "touchwin"]), run(["restart", "abuse", "fingers"]), run(["greedy"]), run(["pace"]), run(["edges"]), run(["feel"]), run(["windows"]), run(["energy"]), run(["screens"]), run(["desk"]), run(["rotate"]), run(["talk"]), run(["warm"]), run(["restore"]), run(["cloud"]), run(["money"])]);
codes.push(await run(["perf"]));
process.exit(codes.some(Boolean) ? 1 : 0);

import { spawnSync } from "node:child_process";

const basic = process.argv.includes("--basic") || process.env.CG_BASIC === "1";
const outDir = basic ? "dist-crazygames-basic" : "dist-crazygames";
const env = { ...process.env, ...(basic ? { CG_BASIC: "1" } : { CG_BASIC: "" }) };

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.status) process.exit(r.status ?? 1);
};

run("npm", ["run", "validate"]);
run("npx", ["tsc", "--noEmit"]);
run("npx", ["vite", "build", "--mode", "crazygames", "--outDir", outDir]);

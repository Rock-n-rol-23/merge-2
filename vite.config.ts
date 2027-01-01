import { defineConfig, loadEnv } from "vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Одна сборка под все площадки: площадка выбирается параметром --mode
// (standalone по умолчанию, yandex, crazygames, poki, vk, gamedistribution). Пути только относительные:
// этого требуют CrazyGames и архив Яндекс Игр.
export default defineConfig(({ mode }) => {
  const platform = ["yandex", "crazygames", "poki", "vk", "gamedistribution"].includes(mode) ? mode : "standalone";
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const cgBasic = platform === "crazygames" && (process.env.CG_BASIC === "1" || process.argv.includes("--basic"));
  return {
    base: "./",
    plugins: [
      {
        // Без номера игры адаптер GameDistribution не подключает SDK: сборка вышла бы без рекламы, и заметили бы это уже на площадке.
        name: "gd-game-id",
        apply: "build" as const,
        buildStart() {
          if (platform === "gamedistribution" && !env.VITE_GD_GAME_ID)
            this.error("Сборке для GameDistribution нужен номер игры: VITE_GD_GAME_ID=<номер из кабинета площадки> npm run build:gd. Для пробной сборки подойдёт любое значение.");
        },
      },
    ],
    define: {
      __PLATFORM__: JSON.stringify(platform),
      __VERSION__: JSON.stringify(pkg.version),
      __CG_BASIC__: JSON.stringify(cgBasic),
    },
    build: {
      target: "es2020",
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 900,
    },
    // silent: false — таблицу метрик бота видно и там, где vitest по умолчанию прячет вывод прошедших тестов.
    // TZ: игровой день сменяется в местную полночь, поэтому без общего пояса бот на разных машинах играл бы по-разному.
    // testTimeout: на загруженной машине один из тестов шёл 6,2 с при обычном пределе 5 с и упал из-за нагрузки, а не из-за игры.
    test: { environment: "node", include: ["tests/**/*.test.ts"], silent: false, testTimeout: 30_000, env: { TZ: process.env.TZ || "UTC" } },
  };
});

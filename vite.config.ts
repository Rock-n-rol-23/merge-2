import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Одна сборка под все площадки: площадка выбирается параметром --mode
// (standalone по умолчанию, yandex, crazygames, poki). Пути только относительные:
// этого требуют CrazyGames и архив Яндекс Игр.
export default defineConfig(({ mode }) => {
  const platform = ["yandex", "crazygames", "poki"].includes(mode) ? mode : "standalone";
  return {
    base: "./",
    define: {
      __PLATFORM__: JSON.stringify(platform),
      __VERSION__: JSON.stringify(pkg.version),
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

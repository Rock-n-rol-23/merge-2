import { defineConfig, loadEnv } from "vite";
import { readFileSync } from "node:fs";
import { damageArt as listDamageArt } from "./tools/damage-art.mjs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
// Слои поломок от художника: положили файл в папку — сборка его увидела, и игра берёт его вместо рисунка из кода.
// Папка и имя файла заданы в src/config/zone-damage.json, формат — в docs/ruins-assets.md.
const damage = JSON.parse(readFileSync(new URL("./src/config/zone-damage.json", import.meta.url), "utf8"));
const damageArt = listDamageArt(new URL(`./public/assets/${damage.dir}/`, import.meta.url));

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
      __DAMAGE_ART__: JSON.stringify(damageArt),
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

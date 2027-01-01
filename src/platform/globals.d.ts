// Константы, которые подставляет Vite (define в vite.config.ts).
declare const __PLATFORM__: "standalone" | "yandex" | "crazygames" | "poki" | "vk" | "gamedistribution";
declare const __VERSION__: string;
declare const __CG_BASIC__: boolean;
/** Файлы художника в папке слоёв поломок (dir из src/config/zone-damage.json): что лежит на диске в миг сборки. */
declare const __DAMAGE_ART__: string[];

// Номера кабинетов: приходят из окружения сборки, в репозитории их нет.
interface ImportMetaEnv {
  /** Номер игры в кабинете GameDistribution. Без него сборка работает без SDK. */
  readonly VITE_GD_GAME_ID?: string;
  /** Номер счётчика Яндекс Метрики. Без него Метрика не подключается. */
  readonly VITE_YM_ID?: string;
}

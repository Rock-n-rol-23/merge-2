// Выбор реализации по параметру сборки. SDK-обёртки других площадок в бандл не попадают:
// ветки с чужим __PLATFORM__ вырезаются сборщиком вместе с динамическим import().
import type { PlatformAdapter } from "./adapter";
import { INIT_TIMEOUT_MS, type BaseAdapter, warn, withTimeout } from "./base";
import { StandaloneAdapter } from "./standalone";

export type { PlatformAdapter, PlatformId } from "./adapter";

export async function createPlatform(): Promise<PlatformAdapter> {
  try {
    let real: BaseAdapter | null = null;
    if (__PLATFORM__ === "yandex") real = new (await import("./yandex")).YandexAdapter();
    else if (__PLATFORM__ === "crazygames") real = new (await import("./crazygames")).CrazyGamesAdapter();
    else if (__PLATFORM__ === "poki") real = new (await import("./poki")).PokiAdapter();

    if (real) {
      const adapter = real;
      const ok = await withTimeout(
        adapter.init().then(() => adapter.sdkOk),
        INIT_TIMEOUT_MS,
        false,
      );
      if (ok) return adapter;
      warn(`${adapter.id} SDK unavailable, falling back to standalone`);
    }
  } catch (error) {
    warn("platform setup failed, falling back to standalone", error);
  }

  // Демо-реклама и демо-покупки только в standalone-сборке, не в аварийном режиме.
  const fallback = new StandaloneAdapter({ demo: __PLATFORM__ === "standalone" });
  await fallback.init();
  return fallback;
}

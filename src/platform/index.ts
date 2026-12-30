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
    else if (__PLATFORM__ === "vk") real = new (await import("./vk")).VkAdapter();
    else if (__PLATFORM__ === "gamedistribution") real = new (await import("./gamedistribution")).GameDistributionAdapter();

    if (real) {
      const adapter = real;
      const ok = await withTimeout(
        adapter.init().then(() => adapter.sdkOk),
        INIT_TIMEOUT_MS,
        false,
      );
      // SDK мог ответить в последний момент: тогда площадка рабочая, хоть init() и не успел.
      if (ok || adapter.sdkOk) return adapter;
      warn(`${adapter.id} SDK unavailable, falling back to standalone`);
    }
  } catch (error) {
    warn("platform setup failed, falling back to standalone", error);
  }

  // По требованиям в обычной сборке нет ни рекламы, ни покупок. Демо-режим: сам — при разработке,
  // в готовой сборке — по ?demo=1. В аварийном режиме площадки его нет никогда.
  const q = new URLSearchParams(location.search).get("demo");
  const fallback = new StandaloneAdapter({ demo: __PLATFORM__ === "standalone" && (import.meta.env.DEV ? q !== "0" : q === "1") });
  await fallback.init();
  return fallback;
}

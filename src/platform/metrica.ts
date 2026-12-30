// Приёмник событий для Яндекс Метрики. Подключается, только если при сборке задан номер счётчика (VITE_YM_ID);
// до первого события в сеть не ходит.
import { loadScript, warn } from "./base";

interface MetricaEvent { name: string; at: number; params: Record<string, string | number | boolean> }
type Ym = ((...args: unknown[]) => void) & { a?: unknown[]; l?: number };

// https://yandex.ru/support/metrica/code/counter-initialize.html
const TAG_SRC = "https://mc.yandex.ru/metrika/tag.js";
const LOAD_MS = 30_000;
/** Сколько вызовов хранить, пока скрипт едет: остальные теряются. */
const QUEUE_MAX = 100;

/** Счётчик в том виде, в каком его ставит официальный код: вызовы копятся в ym.a, пока скрипт их не заберёт. */
function connect(id: number): () => Ym | null {
  const host = window as unknown as { ym?: Ym };
  let dead = false;
  if (!host.ym) {
    const queue: unknown[] = [];
    const stub: Ym = function () {
      if (!dead && queue.length < QUEUE_MAX) queue.push(arguments); // скрипт ждёт именно arguments
    };
    stub.a = queue;
    stub.l = Date.now();
    host.ym = stub;
    void loadScript(TAG_SRC, LOAD_MS).then((ok) => {
      if (ok) return;
      dead = true;
      queue.length = 0;
    });
  }
  // Данных — самый минимум. В адресе страницы и в адресе, откуда пришли, площадки передают номер игрока и подпись
  // (vk_user_id, sign), поэтому адрес уходит без параметров, а откуда пришли — не уходит вовсе.
  host.ym(id, "init", {
    defer: true, webvisor: false, clickmap: false, trackLinks: false, accurateTrackBounce: false, sendTitle: false,
    disableYtm: true, url: location.origin + location.pathname, referrer: "",
  });
  return () => (dead ? null : (host.ym ?? null));
}

export function metricaSink(id: string): (e: MetricaEvent) => void {
  const counter = Number(id);
  let ym: (() => Ym | null) | null = null, off = !counter;
  return (e) => {
    if (off) return;
    try {
      ym ??= connect(counter);
      ym()?.(counter, "reachGoal", e.name, e.params);
    } catch (error) {
      off = true;
      warn("metrica is off", error);
    }
  };
}

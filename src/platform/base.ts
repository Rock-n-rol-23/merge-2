// Общее для всех адаптеров площадок: таймауты, загрузка SDK, язык, пауза.
import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";
import type { CloudLoad, PlatformAdapter, PlatformId } from "./adapter";

export const INIT_TIMEOUT_MS = 5000;
/** Сколько ждать ответа на запись и служебные запросы: молчащая площадка не должна держать игру. */
export const CALL_TIMEOUT_MS = 8000;
/** Сколько ждать начала рекламы, прежде чем считать, что SDK не ответил. */
export const AD_START_TIMEOUT_MS = 30_000;

export function warn(what: string, error?: unknown): void {
  console.warn(`[platform] ${what}`, error ?? "");
}

/** Выполнить вызов SDK, не выпуская исключение наружу. */
export function safe<T>(label: string, fn: () => T): T | undefined {
  try {
    return fn();
  } catch (error) {
    warn(label, error);
    return undefined;
  }
}

/** Отказ и превышение времени превращаются в fallback; сам не отклоняется. */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => {
      warn(`timeout ${ms} ms`);
      resolve(fallback);
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        warn("promise rejected", error);
        resolve(fallback);
      },
    );
  });
}

export function loadScript(src: string, timeoutMs: number = INIT_TIMEOUT_MS): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      const script = document.createElement("script");
      const done = (ok: boolean): void => {
        clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
        if (!ok) {
          warn(`script failed: ${src}`);
          script.remove();
        }
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), timeoutMs);
      script.onload = () => done(true);
      script.onerror = () => done(false);
      script.async = true;
      script.src = src;
      document.head.appendChild(script);
    } catch (error) {
      warn(`script failed: ${src}`, error);
      resolve(false);
    }
  });
}

const RU_FAMILY = new Set(["ru", "be", "kk", "uk", "uz"]);

/** "ru-RU", "kk", "en_US" -> "ru" | "en". */
export function normalizeLang(code: unknown): Lang {
  if (typeof code !== "string") return "en";
  return RU_FAMILY.has(code.toLowerCase().split(/[-_]/)[0] ?? "") ? "ru" : "en";
}

export function browserLang(): Lang {
  return normalizeLang(typeof navigator === "undefined" ? undefined : navigator.language);
}

export function parseSave(value: unknown): SaveData | null {
  if (typeof value !== "object" || value === null) return null;
  return typeof (value as { v?: unknown }).v === "number" ? (value as SaveData) : null;
}

/**
 * Пауза может идти сразу из нескольких источников (реклама, событие площадки):
 * подписчики получают pause при первом и resume после снятия последнего.
 */
export class PauseHub {
  private readonly pauseListeners: Array<() => void> = [];
  private readonly resumeListeners: Array<() => void> = [];
  private readonly reasons = new Set<string>();

  onPause(cb: () => void): void {
    this.pauseListeners.push(cb);
  }

  onResume(cb: () => void): void {
    this.resumeListeners.push(cb);
  }

  pause(reason: string): void {
    const first = this.reasons.size === 0;
    this.reasons.add(reason);
    if (first) for (const cb of this.pauseListeners) safe("onPause listener", cb);
  }

  resume(reason: string): void {
    if (!this.reasons.delete(reason) || this.reasons.size > 0) return;
    for (const cb of this.resumeListeners) safe("onResume listener", cb);
  }
}

/** Поведение «площадка этого не умеет»; адаптеры переопределяют нужное. */
export abstract class BaseAdapter implements PlatformAdapter {
  abstract readonly id: PlatformId;
  /** false, если SDK так и не поднялся: фабрика переключится на standalone. */
  sdkOk = false;
  protected readonly hub = new PauseHub();
  private playing = false;

  abstract init(): Promise<void>;
  ready(): void {}

  gameplayStart(): void {
    if (this.playing) return;
    this.playing = true;
    safe("gameplayStart", () => this.sdkGameplayStart());
  }

  gameplayStop(): void {
    if (!this.playing) return;
    this.playing = false;
    safe("gameplayStop", () => this.sdkGameplayStop());
  }

  protected sdkGameplayStart(): void {}
  protected sdkGameplayStop(): void {}

  getLanguage(): Lang {
    return browserLang();
  }

  hasRewarded(): boolean {
    return false;
  }

  showRewarded(_placement: string): Promise<"rewarded" | "closed" | "error"> {
    return Promise.resolve("error");
  }

  showInterstitial(_placement: string): Promise<"shown" | "skipped" | "error"> {
    return Promise.resolve("skipped");
  }

  supportsPurchases(): boolean {
    return false;
  }

  getCatalog(): Promise<Product[]> {
    return Promise.resolve([]);
  }

  purchase(_productId: string): Promise<PurchaseResult> {
    return Promise.resolve({ ok: false, reason: "unsupported" });
  }

  getPendingPurchases(): Promise<Purchase[] | null> {
    return Promise.resolve([]);
  }

  consume(_purchase: Purchase): Promise<void> {
    return Promise.resolve();
  }

  loadSave(): Promise<CloudLoad> {
    return Promise.resolve({ ok: true, save: null });
  }

  saveSave(_data: SaveData, _urgent?: boolean, _leaving?: boolean): Promise<boolean> {
    return Promise.resolve(true);
  }

  dropSave(): void {}

  onPause(cb: () => void): void {
    this.hub.onPause(cb);
  }

  onResume(cb: () => void): void {
    this.hub.onResume(cb);
  }

  serverTime(): Promise<number> {
    return Promise.resolve(Date.now());
  }

  isMuted(): boolean {
    return false;
  }
}

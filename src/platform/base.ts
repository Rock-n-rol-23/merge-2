// Общее для всех адаптеров площадок: таймауты, загрузка SDK, язык, пауза.
import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";
import type { CloudLoad, PlatformAdapter, PlatformId } from "./adapter";

export const INIT_TIMEOUT_MS = 5000;
/** Сколько ждать ответа на запись и служебные запросы: молчащая площадка не должна держать игру. */
export const CALL_TIMEOUT_MS = 8000;
/** Сколько ждать начала рекламы, прежде чем считать, что SDK не ответил. */
export const AD_START_TIMEOUT_MS = 30_000;
/** Дольше ролики не идут. Предел для площадок, которые могут не сказать, что реклама кончилась (AdPlan.limit). */
export const AD_MAX_MS = 120_000;
/** Касания в первые полторы секунды паузы не в счёт: это ещё второе касание той кнопки, что открыла рекламу. */
const AD_SETTLE_MS = 1500;
/** Клавиши доходят до игры и под рекламой, поэтому говорят о её конце, только когда любой ролик уже кончился бы. */
const AD_KEYS_MS = 45_000;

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

export function loadScript(src: string, timeoutMs: number = INIT_TIMEOUT_MS, id = ""): Promise<boolean> {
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
      if (id) script.id = id;
      script.src = src;
      document.head.appendChild(script);
    } catch (error) {
      warn(`script failed: ${src}`, error);
      resolve(false);
    }
  });
}

const RU_FAMILY = new Set(["ru", "be", "kk", "uk", "uz"]);

/** "ru-RU", "kk" -> "ru"; "pt", "pt-BR", "pt_PT" -> "pt"; остальное -> "en". */
export function normalizeLang(code: unknown): Lang {
  if (typeof code !== "string") return "en";
  const main = code.toLowerCase().split(/[-_]/)[0] ?? "";
  return RU_FAMILY.has(main) ? "ru" : main === "pt" ? "pt" : "en";
}

export function browserLang(): Lang {
  if (typeof navigator === "undefined") return "en";
  return normalizeLang(navigator.languages?.[0] ?? navigator.language);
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
  /** Когда игру в последний раз остановили. */
  since = 0;

  get paused(): boolean {
    return this.reasons.size > 0;
  }

  onPause(cb: () => void): void {
    this.pauseListeners.push(cb);
  }

  onResume(cb: () => void): void {
    this.resumeListeners.push(cb);
  }

  pause(reason: string): void {
    const first = this.reasons.size === 0;
    this.since = performance.now();
    this.reasons.add(reason);
    if (first) for (const cb of this.pauseListeners) safe("onPause listener", cb);
  }

  resume(reason: string): void {
    if (!this.reasons.delete(reason) || this.reasons.size > 0) return;
    for (const cb of this.resumeListeners) safe("onResume listener", cb);
  }

  /** Снять все причины: площадка забыла сказать, что пауза кончилась. */
  clear(): void {
    for (const reason of [...this.reasons]) this.resume(reason);
  }
}

/** Один показ рекламы и чем он может кончиться. */
export interface AdPlan<R> {
  /** Реклама не открылась. */
  failed: R;
  /** Показана целиком. */
  done: R;
  /** Закрылась, а площадка об этом не сказала. */
  gone: R;
  /** Показ засчитан. Зовётся один раз и сразу, как это стало известно: ролик ещё на экране, уже закрыт или открылся поздно. */
  counted: () => void;
  /** Сколько мс после открытия ждать закрытия; потом игра продолжается сама. Нет — ждём закрытия или касания игры. */
  limit?: number;
  /** Попросить площадку. Её обработчики говорят: открылась, просмотр засчитан, закрылась. Порядок может быть любым. */
  show(on: { open(): void; count(): void; close(result: R): void }): void;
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

  showRewarded(_placement: string, _give: () => void): Promise<"rewarded" | "closed" | "error"> {
    return Promise.resolve("error");
  }

  showInterstitial(_placement: string, _seen: () => void): Promise<"shown" | "skipped" | "error"> {
    return Promise.resolve("skipped");
  }

  private adNo = 0;
  /** Номер показа, ответа на который ждёт игра; 0 — никакого. */
  private adNow = 0;
  /** Чем кончить показы, которые сейчас на экране. */
  private readonly adsOpen = new Map<number, () => void>();

  /**
   * Показать рекламу. Верить площадке до конца нельзя: она может промолчать, открыть ролик, когда игра его уже не ждёт,
   * или не сказать, что он закрылся. Поэтому игра ждёт начала не дольше AD_START_TIMEOUT_MS; ролик, открывшийся позже,
   * всё равно ставит её на паузу; а закрытие, о котором не сказали, видно по касанию самой игры — см. touched().
   * Награда от закрытия не зависит: её приносит counted, а ответ говорит только, что игру можно продолжать.
   */
  protected runAd<R>(plan: AdPlan<R>): Promise<R> {
    if (this.adNow) return Promise.resolve(plan.failed);
    const id = (this.adNow = ++this.adNo), why = `ad${id}`;
    return new Promise<R>((resolve) => {
      let ended = false, counted = false;
      const give = (): void => {
        if (counted) return;
        counted = true;
        safe("ad counted", plan.counted);
      };
      const close = (result: R): void => {
        clearTimeout(timer);
        ended = true;
        this.adsOpen.delete(id);
        if (this.adNow === id) this.adNow = 0;
        resolve(counted ? plan.done : result); // второй ответ Promise не слышит
        this.hub.resume(why);
        if (result === plan.done) give();
      };
      let timer = setTimeout(() => close(plan.failed), AD_START_TIMEOUT_MS);
      const open = (): void => {
        clearTimeout(timer);
        if (plan.limit) timer = setTimeout(() => close(plan.gone), plan.limit);
        if (!this.adNow) this.adNow = id;
        this.adsOpen.set(id, () => close(plan.gone));
        this.hub.pause(why);
      };
      // Просмотр засчитан, а об открытии площадка не сказала: ролик на экране, и игра стоит, как под любым другим.
      const count = (): void => {
        if (!ended && !this.adsOpen.has(id)) open();
        give();
      };
      try {
        plan.show({ open, count, close });
      } catch (error) {
        warn("ad call failed", error);
        close(plan.failed);
      }
    });
  }

  touched(key = false): void {
    if (!this.hub.paused || performance.now() - this.hub.since < (key ? AD_KEYS_MS : AD_SETTLE_MS)) return;
    for (const end of [...this.adsOpen.values()]) end();
    this.hub.clear();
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
    return Promise.resolve({ ok: true, save: null, none: true });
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

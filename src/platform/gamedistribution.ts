// GameDistribution (gdsdk). Облака и покупок нет: сохранения — в localStorage самой игры, свои платежи правила площадки
// запрещают. Язык — из браузера.
import { AD_MAX_MS, BaseAdapter, loadScript, safe, warn } from "./base";

// https://github.com/GameDistribution/GD-HTML5/wiki/SDK-Implementation
const SDK_SRC = "https://html5.api.gamedistribution.com/main.min.js";
const SDK_ID = "gamedistribution-jssdk";
/** Рекламы не нашлось — снова спрашиваем не чаще. */
const LOOK_MS = 30_000;
/** Ролик закрылся, а просмотр не засчитан: порядок событий не обещан, поэтому немного ждём, прежде чем сказать «не досмотрел». */
const GRACE_MS = 300;

type AdType = "rewarded" | "interstitial";

interface GdSdk {
  showAd(type: AdType): Promise<unknown> | undefined;
  preloadAd?: (type: AdType) => Promise<unknown> | undefined;
}

/** Последний запрос рекламы. События площадки не говорят, к какому запросу относятся, поэтому относим их к нему. */
interface Request {
  type: AdType;
  opened: boolean;
  open(): void;
  count(): void;
  /** Ролик ушёл с экрана. */
  end(): void;
}

function gdSdk(): GdSdk | undefined {
  return (window as unknown as { gdsdk?: GdSdk }).gdsdk;
}

export class GameDistributionAdapter extends BaseAdapter {
  readonly id = "gamedistribution" as const;
  private sdk: GdSdk | null = null;
  private request: Request | null = null;

  async init(): Promise<void> {
    const gameId = import.meta.env.VITE_GD_GAME_ID;
    if (!gameId) {
      warn("VITE_GD_GAME_ID is empty");
      return;
    }
    // Настройки SDK читает при загрузке, поэтому они раньше скрипта.
    (window as unknown as { GD_OPTIONS?: unknown }).GD_OPTIONS = {
      gameId,
      onEvent: (event: { name?: string } | undefined) => safe("gd event", () => this.onEvent(event?.name)),
    };
    if (!gdSdk() && !(await loadScript(SDK_SRC, undefined, SDK_ID))) return;
    // Скрипт мог загрузиться, а блокировщик рекламы — не дать ему работать.
    const sdk = gdSdk();
    if (typeof sdk?.showAd !== "function") return;
    this.sdk = sdk;
    this.sdkOk = true;
    if (this.isReady) this.preload();
  }

  private isReady = false;

  private onEvent(name: string | undefined): void {
    const r = this.request;
    switch (name) {
      case "SDK_READY":
        this.isReady = true;
        this.preload();
        break;
      case "SDK_ERROR":
        warn("gd SDK_ERROR");
        break;
      case "SDK_GAME_PAUSE":
        if (r) {
          r.opened = true;
          r.open();
        } else this.hub.pause("platform");
        break;
      case "SDK_GAME_START":
        this.hub.resume("platform");
        if (r?.opened) r.end();
        break;
      // https://github.com/GameDistribution/GD-HTML5/wiki/Rewarded-Ads — награда только отсюда, ответ showAd() её не означает.
      case "SDK_REWARDED_WATCH_COMPLETE":
        if (r?.type === "rewarded") r.count();
        break;
    }
  }

  private noReward = false;
  private lookedAt = 0;

  /** Пока площадка не сказала, что ролика нет, считаем, что он есть: ответа на предзагрузку можно и не дождаться. */
  override hasRewarded(): boolean {
    if (this.noReward && performance.now() - this.lookedAt > LOOK_MS) this.preload();
    return this.sdk !== null && !this.noReward;
  }

  private preload(): void {
    const sdk = this.sdk;
    if (!sdk?.preloadAd) return;
    this.lookedAt = performance.now();
    new Promise<unknown>((resolve) => resolve(sdk.preloadAd?.("rewarded"))).then(
      () => { this.noReward = false; },
      (error: unknown) => {
        warn("preloadAd failed", error);
        this.noReward = true;
      },
    );
  }

  override showRewarded(_placement: string, give: () => void): Promise<"rewarded" | "closed" | "error"> {
    return this.showAd<"rewarded" | "closed" | "error">("rewarded", "error", "rewarded", "closed", "closed", give)
      .finally(() => this.preload());
  }

  override showInterstitial(_placement: string, seen: () => void): Promise<"shown" | "skipped" | "error"> {
    return this.showAd<"shown" | "skipped" | "error">("interstitial", "skipped", "shown", "shown", "shown", seen);
  }

  /**
   * none — ответ пришёл, а рекламы не было; ended — ролик шёл и закрылся. Ответа showAd() не ждём: он приходит и без рекламы,
   * и не приходит вовсе. Показ открывает и закрывает пара SDK_GAME_PAUSE и SDK_GAME_START.
   */
  private showAd<R>(type: AdType, none: R, done: R, ended: R, gone: R, counted: () => void): Promise<R | "error"> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve("error" as const);
    return this.runAd<R | "error">({
      failed: "error",
      done,
      gone,
      counted,
      limit: AD_MAX_MS,
      show: ({ open, count, close }) => {
        let watched = false;
        // Ролик хоть раз был на экране: тогда ответ showAd() уже ничего не решает, показ закрывает end().
        let ran = false;
        const request: Request = {
          type,
          opened: false,
          open: () => {
            ran = true;
            open();
          },
          count: () => {
            watched = true;
            count();
          },
          end: () => {
            request.opened = false;
            if (type === "rewarded" && !watched) setTimeout(() => close(ended), GRACE_MS);
            else close(ended);
          },
        };
        this.request = request;
        new Promise<unknown>((resolve) => resolve(sdk.showAd(type))).then(
          // Ответ после закрытого ролика — не «рекламы не было»: игрок закрыл его раньше времени, и об этом скажет end().
          () => { if (!ran) close(watched ? done : none); },
          (error: unknown) => {
            warn(`${type} ad error`, error);
            if (ran && !request.opened) return;
            request.opened = false;
            close("error");
          },
        );
      },
    });
  }
}

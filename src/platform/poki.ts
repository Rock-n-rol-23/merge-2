// Poki SDK. Покупок нет, сохранения — в localStorage самой игры.
import { AD_START_TIMEOUT_MS, BaseAdapter, loadScript, safe, warn, withTimeout } from "./base";

// https://developers.poki.com/guide/sdk-html5
const SDK_SRC = "https://game-cdn.poki.com/scripts/v2/poki-sdk.js";

interface PokiSdk {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  rewardedBreak(onStart?: () => void): Promise<boolean>;
}

function pokiSdk(): PokiSdk | undefined {
  return (window as unknown as { PokiSDK?: PokiSdk }).PokiSDK;
}

export class PokiAdapter extends BaseAdapter {
  readonly id = "poki" as const;
  private sdk: PokiSdk | null = null;
  private adBusy = false;

  async init(): Promise<void> {
    if (!pokiSdk() && !(await loadScript(SDK_SRC, 3000))) return;
    const sdk = pokiSdk();
    if (!sdk) return;
    // https://developers.poki.com/guide/sdk-html5 — при отказе init() (например,
    // блокировщик) документация велит всё равно запускать игру, SDK остаётся рабочим.
    await withTimeout(
      new Promise<void>((resolve) => resolve(sdk.init())),
      1500,
      undefined,
    );
    this.sdk = sdk;
    this.sdkOk = true;
  }

  // https://developers.poki.com/guide/sdk-html5
  override ready(): void {
    safe("gameLoadingFinished", () => this.sdk?.gameLoadingFinished());
  }

  protected override sdkGameplayStart(): void {
    this.sdk?.gameplayStart();
  }

  protected override sdkGameplayStop(): void {
    this.sdk?.gameplayStop();
  }

  override hasRewarded(): boolean {
    return this.sdk !== null;
  }

  // https://developers.poki.com/guide/sdk-html5 — true только если награду нужно выдать.
  override async showRewarded(_placement: string): Promise<"rewarded" | "closed" | "error"> {
    const result = await this.runBreak((sdk, onStart) => sdk.rewardedBreak(onStart));
    if (result === null) return "error";
    return result.value === true ? "rewarded" : "closed";
  }

  // https://developers.poki.com/guide/sdk-html5 — показывать ли рекламу, решает Poki.
  override async showInterstitial(_placement: string): Promise<"shown" | "skipped" | "error"> {
    const result = await this.runBreak((sdk, onStart) => sdk.commercialBreak(onStart));
    return result === null ? "error" : "shown";
  }

  /** null — вызов не удался или реклама так и не началась. */
  private runBreak<T>(call: (sdk: PokiSdk, onStart: () => void) => Promise<T>): Promise<{ value: T } | null> {
    const sdk = this.sdk;
    if (!sdk || this.adBusy) return Promise.resolve(null);
    this.adBusy = true;
    return new Promise((resolve) => {
      const done = (result: { value: T } | null): void => {
        clearTimeout(timer);
        this.adBusy = false;
        this.hub.resume("ad");
        resolve(result);
      };
      const timer = setTimeout(() => done(null), AD_START_TIMEOUT_MS);
      const onStart = (): void => {
        clearTimeout(timer);
        this.hub.pause("ad");
      };
      const fail = (error: unknown): void => {
        warn("ad break failed", error);
        done(null);
      };
      try {
        call(sdk, onStart).then((value) => done({ value }), fail);
      } catch (error) {
        fail(error);
      }
    });
  }
}

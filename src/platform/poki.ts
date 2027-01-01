// Poki SDK. Покупок нет, сохранения — в localStorage самой игры.
import { BaseAdapter, loadScript, safe, warn, withTimeout } from "./base";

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

  private toldReady = false;
  // https://developers.poki.com/guide/sdk-html5
  override ready(): void {
    if (this.toldReady) return;
    this.toldReady = true;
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
  override showRewarded(_placement: string, give: () => void): Promise<"rewarded" | "closed" | "error"> {
    return this.runBreak<"rewarded" | "closed" | "error">("rewarded", "closed", give, (sdk, open) =>
      sdk.rewardedBreak(open).then((earned) => (earned === true ? "rewarded" : "closed")),
    );
  }

  // https://developers.poki.com/guide/sdk-html5 — показывать ли рекламу, решает Poki.
  override showInterstitial(_placement: string, seen: () => void): Promise<"shown" | "skipped" | "error"> {
    return this.runBreak<"shown" | "skipped" | "error">("shown", "shown", seen, (sdk, open) =>
      sdk.commercialBreak(open).then(() => "shown"),
    );
  }

  /** "error" — вызов не удался или реклама так и не началась. */
  private runBreak<R>(done: R, gone: R, counted: () => void, call: (sdk: PokiSdk, open: () => void) => Promise<R>): Promise<R | "error"> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve("error" as const);
    return this.runAd<R | "error">({
      failed: "error",
      done,
      gone,
      counted,
      show: ({ open, close }) => {
        call(sdk, open).then(close, (error: unknown) => {
          warn("ad break failed", error);
          close("error");
        });
      },
    });
  }
}

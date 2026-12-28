// CrazyGames SDK v3. Типы сверены с https://sdk.crazygames.com/crazygames-sdk-v3.d.ts
import type { Lang, SaveData } from "../core/types";
import {
  AD_START_TIMEOUT_MS,
  BaseAdapter,
  INIT_TIMEOUT_MS,
  loadScript,
  normalizeLang,
  parseSave,
  safe,
  warn,
  withTimeout,
} from "./base";
import type { CloudLoad } from "./adapter";

// https://docs.crazygames.com/sdk/intro/
const SDK_SRC = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
const SAVE_KEY = "save";

type AdType = "midgame" | "rewarded";

interface CrazySdk {
  init(): Promise<void>;
  readonly environment: "crazygames" | "local" | "disabled" | "uninitialized";
  ad: {
    requestAd(
      type: AdType,
      callbacks: { adStarted(): void; adFinished(): void; adError(error: unknown): void },
    ): void;
  };
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart?: () => void;
    loadingStop?: () => void;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?: (cb: (settings: { muteAudio?: boolean }) => void) => void;
  };
  data: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  user: { systemInfo?: { locale?: string } };
}

function crazySdk(): CrazySdk | undefined {
  return (window as unknown as { CrazyGames?: { SDK?: CrazySdk } }).CrazyGames?.SDK;
}

type AdOutcome = { finished: true } | { finished: false; code: string };

export class CrazyGamesAdapter extends BaseAdapter {
  readonly id = "crazygames" as const;
  /** null и тогда, когда SDK выключен (чужой домен): обращение к модулям там бросает. */
  private sdk: CrazySdk | null = null;
  private muted = false;
  private adsDisabled = false;
  private adBusy = false;

  async init(): Promise<void> {
    const sdk = await withTimeout(this.connect(), INIT_TIMEOUT_MS, null);
    if (!sdk) return;
    this.sdkOk = true;
    // https://docs.crazygames.com/sdk/intro/ — environment
    if (safe("environment", () => sdk.environment) === "disabled") return;
    this.sdk = sdk;
    // https://docs.crazygames.com/sdk/game/
    safe("loadingStart", () => sdk.game.loadingStart?.());
    safe("settings", () => {
      this.muted = sdk.game.settings?.muteAudio === true;
      sdk.game.addSettingsChangeListener?.((settings) => {
        this.muted = settings.muteAudio === true;
      });
    });
  }

  private async connect(): Promise<CrazySdk | null> {
    try {
      if (!crazySdk() && !(await loadScript(SDK_SRC))) return null;
      // https://docs.crazygames.com/sdk/intro/
      const sdk = crazySdk();
      if (!sdk) return null;
      await sdk.init();
      return sdk;
    } catch (error) {
      warn("CrazyGames init failed", error);
      return null;
    }
  }

  // https://docs.crazygames.com/sdk/game/
  override ready(): void {
    safe("loadingStop", () => this.sdk?.game.loadingStop?.());
  }

  protected override sdkGameplayStart(): void {
    this.sdk?.game.gameplayStart();
  }

  protected override sdkGameplayStop(): void {
    this.sdk?.game.gameplayStop();
  }

  // https://docs.crazygames.com/sdk/user/ — для языка документация советует locale.
  override getLanguage(): Lang {
    const locale = safe("systemInfo", () => this.sdk?.user.systemInfo?.locale);
    return locale ? normalizeLang(locale) : super.getLanguage();
  }

  override isMuted(): boolean {
    return this.muted;
  }

  /** После ошибки adsDisabled (Basic Launch, детский режим) реклама не предлагается. */
  override hasRewarded(): boolean {
    return this.sdk !== null && !this.adsDisabled;
  }

  override async showRewarded(_placement: string): Promise<"rewarded" | "closed" | "error"> {
    const outcome = await this.requestAd("rewarded");
    // Отдельного «закрыл раньше времени» в SDK v3 нет: всё, кроме adFinished, — ошибка.
    return outcome.finished ? "rewarded" : "error";
  }

  override async showInterstitial(_placement: string): Promise<"shown" | "skipped" | "error"> {
    const outcome = await this.requestAd("midgame");
    if (outcome.finished) return "shown";
    return ["adsDisabled", "adCooldown", "unfilled"].includes(outcome.code) ? "skipped" : "error";
  }

  // https://docs.crazygames.com/sdk/video-ads/
  private requestAd(type: AdType): Promise<AdOutcome> {
    const sdk = this.sdk;
    if (!sdk || this.adBusy) return Promise.resolve({ finished: false, code: "other" });
    this.adBusy = true;
    return new Promise<AdOutcome>((resolve) => {
      const done = (outcome: AdOutcome): void => {
        clearTimeout(timer);
        this.adBusy = false;
        this.hub.resume("ad");
        resolve(outcome);
      };
      const timer = setTimeout(() => done({ finished: false, code: "other" }), AD_START_TIMEOUT_MS);
      try {
        sdk.ad.requestAd(type, {
          adStarted: () => {
            clearTimeout(timer);
            this.hub.pause("ad");
          },
          adFinished: () => done({ finished: true }),
          adError: (error) => {
            warn(`${type} ad error`, error);
            const code = (error as { code?: unknown } | null)?.code;
            if (code === "adsDisabled") this.adsDisabled = true;
            done({ finished: false, code: typeof code === "string" ? code : "other" });
          },
        });
      } catch (error) {
        warn("requestAd failed", error);
        done({ finished: false, code: "other" });
      }
    });
  }

  // https://docs.crazygames.com/sdk/data/
  override loadSave(): Promise<CloudLoad> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve({ ok: true, save: null });
    const raw = safe("data.getItem", () => sdk.data.getItem(SAVE_KEY));
    if (raw === undefined) return Promise.resolve({ ok: false });
    const save = raw ? safe("save parse", () => parseSave(JSON.parse(raw) as unknown)) : null;
    return Promise.resolve({ ok: true, save: save ?? null });
  }

  // https://docs.crazygames.com/sdk/data/ — лимит 1 МБ, запись SDK откладывает сам.
  override saveSave(data: SaveData): Promise<boolean> {
    return Promise.resolve(safe("data.setItem", () => { this.sdk?.data.setItem(SAVE_KEY, JSON.stringify(data)); return true; }) ?? false);
  }
}

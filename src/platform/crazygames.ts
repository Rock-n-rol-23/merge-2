// CrazyGames SDK v3. Типы сверены с https://sdk.crazygames.com/crazygames-sdk-v3.d.ts
import type { Lang, SaveData } from "../core/types";
import {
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

export class CrazyGamesAdapter extends BaseAdapter {
  readonly id = "crazygames" as const;
  /** null и тогда, когда SDK выключен (чужой домен): обращение к модулям там бросает. */
  private sdk: CrazySdk | null = null;
  private muted = false;
  private adsDisabled = false;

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
  private toldReady = false;
  override ready(): void {
    if (this.toldReady) return;
    this.toldReady = true;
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
    return !__CG_BASIC__ && this.sdk !== null && !this.adsDisabled;
  }

  override showRewarded(_placement: string, give: () => void): Promise<"rewarded" | "closed" | "error"> {
    if (__CG_BASIC__) return Promise.resolve("error");
    // Отдельного «закрыл раньше времени» в SDK v3 нет: всё, кроме adFinished, — ошибка.
    return this.requestAd<"rewarded" | "closed" | "error">("rewarded", "rewarded", () => "error", "closed", give);
  }

  override showInterstitial(_placement: string, seen: () => void): Promise<"shown" | "skipped" | "error"> {
    if (__CG_BASIC__) return Promise.resolve("skipped");
    const why = (code: string) => (["adsDisabled", "adCooldown", "unfilled"].includes(code) ? "skipped" : "error");
    return this.requestAd<"shown" | "skipped" | "error">("midgame", "shown", why, "shown", seen);
  }

  // https://docs.crazygames.com/sdk/video-ads/
  private requestAd<R>(type: AdType, done: R, fail: (code: string) => R, gone: R, counted: () => void): Promise<R> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve(fail("other"));
    return this.runAd<R>({
      failed: fail("other"),
      done,
      gone,
      counted,
      show: ({ open, close }) =>
        sdk.ad.requestAd(type, {
          adStarted: open,
          adFinished: () => close(done),
          adError: (error) => {
            warn(`${type} ad error`, error);
            const code = (error as { code?: unknown } | null)?.code;
            if (code === "adsDisabled") this.adsDisabled = true;
            close(fail(typeof code === "string" ? code : "other"));
          },
        }),
    });
  }

  // https://docs.crazygames.com/sdk/data/
  override loadSave(): Promise<CloudLoad> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve({ ok: true, save: null, none: true });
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

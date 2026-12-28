// Yandex Games SDK.
import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";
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

// https://yandex.ru/dev/games/doc/ru/sdk/sdk-about — относительный путь для игр из каталога.
const SDK_SRC = "/sdk.js";
const SAVE_KEY = "save";
// https://yandex.ru/dev/games/doc/ru/sdk/sdk-player — лимит setData: 100 запросов за 5 минут.
const SAVE_INTERVAL_MS = 3500;

interface AdvCallbacks {
  onOpen?: () => void;
  onRewarded?: () => void;
  onClose?: (wasShown?: boolean) => void;
  onError?: (error: unknown) => void;
}

interface YaPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown>>;
  setData(data: Record<string, unknown>, flush?: boolean): Promise<void>;
}

interface YaProduct {
  id: string;
  title?: string;
  price?: string;
  priceValue?: string;
  priceCurrencyCode?: string;
}

interface YaPurchase {
  productID: string;
  purchaseToken: string;
}

interface YaPayments {
  getCatalog(): Promise<YaProduct[]>;
  purchase(options: { id: string }): Promise<YaPurchase>;
  getPurchases(): Promise<YaPurchase[]>;
  consumePurchase(token: string): Promise<void>;
}

interface YaSdk {
  features: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  environment: { i18n: { lang: string } };
  adv: {
    showRewardedVideo(options: { callbacks: AdvCallbacks }): void;
    showFullscreenAdv(options: { callbacks: AdvCallbacks }): void;
  };
  getPlayer(options?: { scopes?: boolean }): Promise<YaPlayer>;
  getPayments(options?: { signed?: boolean }): Promise<YaPayments>;
  serverTime?: () => number;
  on?: (event: "game_api_pause" | "game_api_resume", cb: () => void) => void;
}

function yaGames(): { init(): Promise<YaSdk> } | undefined {
  return (window as unknown as { YaGames?: { init(): Promise<YaSdk> } }).YaGames;
}

export class YandexAdapter extends BaseAdapter {
  readonly id = "yandex" as const;
  private sdk: YaSdk | null = null;
  private payments: YaPayments | null = null;
  private player: Promise<YaPlayer | null> | null = null;
  private adBusy = false;
  private lastSaveAt = 0;
  private queuedSave: SaveData | null = null;
  private saveWaiters: Array<() => void> = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  async init(): Promise<void> {
    const sdk = await withTimeout(this.connect(), INIT_TIMEOUT_MS, null);
    if (!sdk) return;
    this.sdk = sdk;
    this.sdkOk = true;

    // https://yandex.ru/dev/games/doc/ru/sdk/sdk-events
    safe("yandex events", () => {
      sdk.on?.("game_api_pause", () => this.hub.pause("platform"));
      sdk.on?.("game_api_resume", () => this.hub.resume("platform"));
    });

    // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
    // Короткое ожидание, чтобы не упереться в общий таймаут; поздний ответ тоже примется.
    const payments = new Promise<YaPayments>((resolve) => resolve(sdk.getPayments({ signed: false }))).then(
      (value) => {
        this.payments = value;
      },
    );
    await withTimeout(payments, 1500, undefined);
  }

  private async connect(): Promise<YaSdk | null> {
    try {
      if (!yaGames() && !(await loadScript(SDK_SRC))) return null;
      // https://yandex.ru/dev/games/doc/ru/sdk/sdk-about
      return (await yaGames()?.init()) ?? null;
    } catch (error) {
      warn("YaGames.init failed", error);
      return null;
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-gameready
  override ready(): void {
    safe("LoadingAPI.ready", () => this.sdk?.features.LoadingAPI?.ready());
  }

  protected override sdkGameplayStart(): void {
    this.sdk?.features.GameplayAPI?.start();
  }

  protected override sdkGameplayStop(): void {
    this.sdk?.features.GameplayAPI?.stop();
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-environment
  override getLanguage(): Lang {
    const lang = safe("i18n.lang", () => this.sdk?.environment.i18n.lang);
    return lang ? normalizeLang(lang) : super.getLanguage();
  }

  override hasRewarded(): boolean {
    return this.sdk !== null;
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-adv
  override showRewarded(_placement: string): Promise<"rewarded" | "closed" | "error"> {
    let rewarded = false;
    return this.showAd<"rewarded" | "closed" | "error">("error", (sdk, open, close) => {
      sdk.adv.showRewardedVideo({
        callbacks: {
          onOpen: open,
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => close(rewarded ? "rewarded" : "closed"),
          onError: (error) => {
            warn("rewarded error", error);
            close(rewarded ? "rewarded" : "error");
          },
        },
      });
    });
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-adv
  override showInterstitial(_placement: string): Promise<"shown" | "skipped" | "error"> {
    return this.showAd<"shown" | "skipped" | "error">("error", (sdk, open, close) => {
      sdk.adv.showFullscreenAdv({
        callbacks: {
          onOpen: open,
          onClose: (wasShown) => close(wasShown ? "shown" : "skipped"),
          onError: (error) => {
            warn("interstitial error", error);
            close("error");
          },
        },
      });
    });
  }

  private showAd<R>(failed: R, show: (sdk: YaSdk, open: () => void, close: (result: R) => void) => void): Promise<R> {
    const sdk = this.sdk;
    if (!sdk || this.adBusy) return Promise.resolve(failed);
    this.adBusy = true;
    return new Promise<R>((resolve) => {
      const close = (result: R): void => {
        clearTimeout(timer);
        this.adBusy = false;
        this.hub.resume("ad");
        resolve(result);
      };
      const timer = setTimeout(() => close(failed), AD_START_TIMEOUT_MS);
      const open = (): void => {
        clearTimeout(timer);
        this.hub.pause("ad");
      };
      try {
        show(sdk, open, close);
      } catch (error) {
        warn("ad call failed", error);
        close(failed);
      }
    });
  }

  override supportsPurchases(): boolean {
    return this.payments !== null;
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
  override async getCatalog(): Promise<Product[]> {
    try {
      const list = (await this.payments?.getCatalog()) ?? [];
      return list.map((p) => ({
        id: p.id,
        price: p.priceValue && p.priceCurrencyCode ? `${p.priceValue} ${p.priceCurrencyCode}` : (p.price ?? ""),
        title: p.title,
      }));
    } catch (error) {
      warn("getCatalog failed", error);
      return [];
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
  override async purchase(productId: string): Promise<PurchaseResult> {
    if (!this.payments) return { ok: false, reason: "unsupported" };
    this.hub.pause("purchase");
    try {
      const p = await this.payments.purchase({ id: productId });
      return { ok: true, purchase: { productId: p.productID, token: p.purchaseToken } };
    } catch (error) {
      // SDK отклоняет промис и при закрытии окна, и при сбое оплаты.
      warn("purchase not completed", error);
      return { ok: false, reason: "cancelled" };
    } finally {
      this.hub.resume("purchase");
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
  override async getPendingPurchases(): Promise<Purchase[]> {
    try {
      const list = (await this.payments?.getPurchases()) ?? [];
      return Array.from(list, (p) => ({ productId: p.productID, token: p.purchaseToken }));
    } catch (error) {
      warn("getPurchases failed", error);
      return [];
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
  override async consume(purchase: Purchase): Promise<void> {
    try {
      await this.payments?.consumePurchase(purchase.token);
    } catch (error) {
      warn("consumePurchase failed", error);
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-player
  // (параметр scopes в текущей документации не описан — не проверено)
  private getPlayer(): Promise<YaPlayer | null> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve(null);
    this.player ??= withTimeout<YaPlayer | null>(
      new Promise<YaPlayer>((resolve) => resolve(sdk.getPlayer({ scopes: false }))),
      INIT_TIMEOUT_MS,
      null,
    ).then((player) => {
      if (!player) this.player = null; // повторим при следующем обращении
      return player;
    });
    return this.player;
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-player
  override async loadSave(): Promise<CloudLoad> {
    if (!this.sdk) return { ok: true, save: null };
    try {
      const player = await this.getPlayer();
      const data = player && (await withTimeout<Record<string, unknown> | null>(player.getData(), INIT_TIMEOUT_MS, null));
      return data ? { ok: true, save: parseSave(data[SAVE_KEY]) } : { ok: false };
    } catch (error) {
      warn("getData failed", error);
      return { ok: false };
    }
  }

  /** Частые вызовы склеиваются: в облако уходит только последнее состояние. */
  override saveSave(data: SaveData): Promise<void> {
    if (!this.sdk) return Promise.resolve();
    this.queuedSave = data;
    return new Promise<void>((resolve) => {
      this.saveWaiters.push(resolve);
      this.saveTimer ??= setTimeout(
        () => void this.flushSave(),
        Math.max(0, this.lastSaveAt + SAVE_INTERVAL_MS - Date.now()),
      );
    });
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-player
  private async flushSave(): Promise<void> {
    const data = this.queuedSave;
    const waiters = this.saveWaiters;
    this.queuedSave = null;
    this.saveWaiters = [];
    this.saveTimer = null;
    this.lastSaveAt = Date.now();
    try {
      if (data) await (await this.getPlayer())?.setData({ [SAVE_KEY]: data }, true);
    } catch (error) {
      warn("setData failed", error);
    }
    for (const resolve of waiters) resolve();
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-server-time
  override serverTime(): Promise<number> {
    const time = safe("serverTime", () => this.sdk?.serverTime?.());
    return Promise.resolve(typeof time === "number" && Number.isFinite(time) ? time : Date.now());
  }
}

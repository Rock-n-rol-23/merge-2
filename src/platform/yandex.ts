// Yandex Games SDK.
import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";
import {
  AD_START_TIMEOUT_MS,
  BaseAdapter,
  CALL_TIMEOUT_MS,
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
/** Запись, пролежавшая дольше, — след сна устройства: отправлять её поверх облака нельзя. */
const SAVE_STALE_MS = 30_000;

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
  private queuedAt = 0;
  private saveWaiters: Array<(ok: boolean) => void> = [];
  private writing = false;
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
    // Не ждём: медленные платежи не должны задерживать игру. Она спросит каталог, когда он появится.
    new Promise<YaPayments>((resolve) => resolve(sdk.getPayments({ signed: false }))).then(
      (value) => { this.payments = value; },
      (error: unknown) => warn("getPayments failed", error),
    );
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
      const list = (this.payments && (await withTimeout<YaProduct[] | null>(this.payments.getCatalog(), CALL_TIMEOUT_MS, null))) ?? [];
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
  override async getPendingPurchases(): Promise<Purchase[] | null> {
    try {
      if (!this.payments) return null;
      const list = await withTimeout<YaPurchase[] | null>(this.payments.getPurchases(), CALL_TIMEOUT_MS, null);
      if (!list) return null;
      return Array.from(list, (p) => ({ productId: p.productID, token: p.purchaseToken }));
    } catch (error) {
      warn("getPurchases failed", error);
      return null;
    }
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-purchases
  override async consume(purchase: Purchase): Promise<void> {
    try {
      if (this.payments) await withTimeout<void>(this.payments.consumePurchase(purchase.token), CALL_TIMEOUT_MS, undefined);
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
  override saveSave(data: SaveData, urgent = false, leaving = false): Promise<boolean> {
    if (!this.sdk) return Promise.resolve(false);
    this.queuedSave = data;
    this.queuedAt = Date.now();
    if (leaving && this.writing) {
      // Страницу закрывают посреди записи: очередь не дойдёт, поэтому отправляем сразу. Покупки по
      // такой записи не подтверждаем: предыдущая ещё в пути и может лечь позже.
      this.dropSave();
      return this.write(data);
    }
    return new Promise<boolean>((resolve) => {
      this.saveWaiters.push(resolve);
      if (urgent) {
        if (this.saveTimer) clearTimeout(this.saveTimer);
        void this.flushSave();
        return;
      }
      this.saveTimer ??= setTimeout(
        () => void this.flushSave(),
        Math.max(0, this.lastSaveAt + SAVE_INTERVAL_MS - Date.now()),
      );
    });
  }

  override dropSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.queuedSave = null;
    for (const resolve of this.saveWaiters.splice(0)) resolve(false);
  }

  /** Записи, которые не ответили за отведённое время, но ещё могут дойти до облака. */
  private late = 0;
  private lastSent: { data: SaveData; at: number } | null = null;

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-player
  private async write(data: SaveData): Promise<boolean> {
    try {
      const player = await this.getPlayer();
      if (!player) return false;
      const sent = { data, at: Date.now() };
      this.lastSent = sent;
      let settled = false;
      const call = player.setData({ [SAVE_KEY]: data }, true).then(() => true, (error: unknown) => { warn("setData failed", error); return false; }).finally(() => { settled = true; });
      const ok = await withTimeout(call, CALL_TIMEOUT_MS, false);
      if (!settled) {
        // Запись не ответила вовремя, но может дойти позже и лечь поверх более новой. Когда она
        // закончится, отправим последнее состояние ещё раз.
        this.late++;
        void call.then(() => {
          this.late--;
          const last = this.lastSent;
          if (last && last !== sent && Date.now() - last.at < SAVE_STALE_MS) void this.saveSave(last.data);
        });
      }
      // Пока опоздавшая запись в пути, облако может откатиться: покупку по такой записи не подтверждаем.
      return ok && this.late === 0;
    } catch (error) {
      warn("setData failed", error);
      return false;
    }
  }

  // Записи идут по одной: опоздавшая старая легла бы поверх новой, уже подтверждённой.
  private async flushSave(): Promise<void> {
    this.saveTimer = null;
    if (this.writing) return; // уйдёт следом за текущей
    this.writing = true;
    const data = Date.now() - this.queuedAt < SAVE_STALE_MS ? this.queuedSave : null;
    const waiters = this.saveWaiters;
    this.queuedSave = null;
    this.saveWaiters = [];
    this.lastSaveAt = Date.now();
    const ok = data ? await this.write(data) : false;
    this.writing = false;
    for (const resolve of waiters) resolve(ok);
    if (this.queuedSave && !this.saveTimer) void this.flushSave();
  }

  // https://yandex.ru/dev/games/doc/ru/sdk/sdk-server-time
  override serverTime(): Promise<number> {
    const time = safe("serverTime", () => this.sdk?.serverTime?.());
    return Promise.resolve(typeof time === "number" && Number.isFinite(time) ? time : Date.now());
  }
}

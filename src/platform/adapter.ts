import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";

/** Ответ облака. ok: false — прочитать не удалось; писать поверх такого облака нельзя. */
export type CloudLoad = { ok: true; save: SaveData | null } | { ok: false };

export type PlatformId = "yandex" | "crazygames" | "poki" | "standalone";

/**
 * Слой площадок. Игровая логика и интерфейс не вызывают SDK напрямую —
 * только через этот интерфейс. Реализация выбирается параметром сборки
 * (vite --mode yandex | crazygames | poki), см. src/platform/index.ts.
 *
 * Общие правила для всех реализаций:
 *  - ни один метод не бросает исключение наружу: сбой SDK превращается в
 *    "error" / null / false / пустой список и пишется в console.warn;
 *  - init() не должен висеть вечно: таймаут 5 с, после него работа без SDK
 *    (сохранения в localStorage, без рекламы и покупок);
 *  - showRewarded() возвращает "rewarded" только после полного просмотра;
 *  - на время рекламы адаптер сам вызывает onPause/onResume-подписчиков.
 */
export interface PlatformAdapter {
  readonly id: PlatformId;
  init(): Promise<void>;
  /** Игра загружена и показала первый экран. Yandex: LoadingAPI.ready(); Poki: gameLoadingFinished(). */
  ready(): void;
  /** Игрок начал играть (поле активно). Повторные вызовы подряд безопасны. */
  gameplayStart(): void;
  /** Пауза геймплея: меню, окно, диалог, реклама. */
  gameplayStop(): void;
  getLanguage(): Lang;
  /** Есть ли на площадке rewarded-реклама (false на CrazyGames Basic Launch без рекламы). */
  hasRewarded(): boolean;
  /** late — награда за ролик, который открылся, когда игра его уже не ждала. Зовётся не больше одного раза. */
  showRewarded(placement: string, late?: () => void): Promise<"rewarded" | "closed" | "error">;
  /** late — реклама всё-таки показана, но уже после ответа. */
  showInterstitial(placement: string, late?: () => void): Promise<"shown" | "skipped" | "error">;
  /** Во время паузы игрок коснулся самой игры: рекламы на экране уже нет, даже если площадка забыла это сказать. */
  touched(): void;
  supportsPurchases(): boolean;
  getCatalog(): Promise<Product[]>;
  purchase(productId: string): Promise<PurchaseResult>;
  /** Необработанные покупки (null — спросить не удалось): игра выдаёт их при запуске и подтверждает через consume(). */
  getPendingPurchases(): Promise<Purchase[] | null>;
  /** Подтвердить выдачу покупки (Yandex: payments.consumePurchase). */
  consume(purchase: Purchase): Promise<void>;
  /** Облако площадки; если его нет — ok и null (локальную копию читает сама игра). */
  loadSave(): Promise<CloudLoad>;
  /**
   * true — площадка подтвердила запись. urgent — не ждать паузы между записями (покупка).
   * leaving — страницу закрывают или прячут: отправить немедленно, очередь уже может не дойти.
   */
  saveSave(data: SaveData, urgent?: boolean, leaving?: boolean): Promise<boolean>;
  /** Забыть неотправленное: устройство проснулось, а в облаке уже может быть новее. */
  dropSave(): void;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;
  /** Серверное время площадки в мс; если недоступно — Date.now(). */
  serverTime(): Promise<number>;
  /** Площадка просит выключить звук (CrazyGames: settings.muteAudio). */
  isMuted(): boolean;
}

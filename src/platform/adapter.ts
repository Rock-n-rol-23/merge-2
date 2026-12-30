import type { Lang, Product, Purchase, PurchaseResult, SaveData } from "../core/types";

/** Ответ облака. ok: false — прочитать не удалось; писать поверх такого облака нельзя. none — облака у площадки нет вовсе. */
export type CloudLoad = { ok: true; save: SaveData | null; none?: true } | { ok: false };

export type PlatformId = "yandex" | "crazygames" | "poki" | "vk" | "gamedistribution" | "standalone";

/**
 * Слой площадок. Игровая логика и интерфейс не вызывают SDK напрямую —
 * только через этот интерфейс. Реализация выбирается параметром сборки
 * (vite --mode yandex | crazygames | poki | vk | gamedistribution), см. src/platform/index.ts.
 *
 * Общие правила для всех реализаций:
 *  - ни один метод не бросает исключение наружу: сбой SDK превращается в
 *    "error" / null / false / пустой список и пишется в console.warn;
 *  - init() не должен висеть вечно: таймаут 5 с, после него работа без SDK
 *    (сохранения в localStorage, без рекламы и покупок);
 *  - награду за ролик приносит give, и только после полного просмотра; ответ showRewarded() говорит, что ролик кончился;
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
  /**
   * give — награда. Зовётся не больше одного раза, как только площадка подтвердила просмотр: ролик может быть ещё на экране,
   * уже закрыт или открыться, когда игра его не ждала.
   */
  showRewarded(placement: string, give: () => void): Promise<"rewarded" | "closed" | "error">;
  /** seen — реклама показана: до ответа или после него, но один раз. */
  showInterstitial(placement: string, seen: () => void): Promise<"shown" | "skipped" | "error">;
  /**
   * Во время паузы игрок коснулся самой игры: рекламы на экране уже нет, даже если площадка забыла это сказать.
   * key — нажал клавишу: она доходит до игры и под рекламой, поэтому слушаем её не сразу.
   */
  touched(key?: boolean): void;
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

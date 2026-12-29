import { balance as B } from "../core/config";
import type { Game } from "../core/game";
import type { PlatformAdapter } from "../platform/adapter";
import { track } from "./analytics";

/** Реклама: правила показа живут здесь, SDK — в адаптере площадки. */
export class Ads {
  private sessionStart = performance.now();
  private lastInterstitial = -Infinity;
  /** Реклама запрошена или идёт. */
  busy = false;
  /** Её попросил сам игрок: он ждёт ролика. */
  asked = false;
  /** after — вернуть площадке верное состояние игры: после ролика может быть открыто окно. */
  constructor(private platform: PlatformAdapter, private game: Game, private isBusy: () => boolean, private after: () => void) {}

  get available() { return this.platform.hasRewarded(); }

  /**
   * Двойное нажатие второй ролик не запускает. ready — чего ждём перед показом; false — показывать уже незачем.
   * give — награда: один раз, как только площадка засчитала просмотр. Ответ — когда ролик кончился или не открылся.
   */
  async rewarded(placement: string, give: () => void, ready?: Promise<boolean>): Promise<"rewarded" | "closed" | "error"> {
    // Площадка ещё ищет рекламу между делами: ролик сейчас недоступен, и игрок об этом узнаёт.
    if (this.busy) return this.asked ? "closed" : "error";
    this.busy = this.asked = true;
    this.platform.gameplayStop();
    try {
      if (ready && !(await ready)) return "closed";
      track("ad_start", { type: "rewarded", placement });
      let told = false;
      const r = await this.platform.showRewarded(placement, () => { if (told) track("ad_complete", { type: "rewarded", placement, result: "late" }); give(); });
      told = true;
      track(r === "error" ? "ad_error" : "ad_complete", { type: "rewarded", placement, result: r });
      return r;
    } finally {
      this.busy = this.asked = false;
      this.after();
    }
  }

  canInterstitial(): boolean {
    const t = performance.now();
    return !this.busy && !this.isBusy() && !this.game.s.purchases.noAds &&
      t - this.sessionStart >= B.ads.interstitialMinSessionSec * 1000 &&
      t - this.lastInterstitial >= B.ads.interstitialCooldownSec * 1000;
  }
  /** Только на естественной паузе: после ремонта, главы, выхода из магазина. */
  async interstitial(placement: string): Promise<void> {
    if (!this.canInterstitial()) return;
    this.busy = true;
    this.platform.gameplayStop();
    try {
      const r = await this.platform.showInterstitial(placement, () => { this.lastInterstitial = performance.now(); this.game.s.stats.interstitials++; });
      track(r === "error" ? "ad_error" : "ad_complete", { type: "interstitial", placement, result: r });
    } finally {
      this.busy = false;
      this.after();
    }
  }
}

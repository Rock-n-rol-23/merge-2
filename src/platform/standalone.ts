// Без SDK: локальный запуск и свой хостинг. В demo-режиме реклама и покупки имитируются.
import type { Lang, Purchase, PurchaseResult } from "../core/types";
import { BaseAdapter, warn } from "./base";

const AD_MS = 3000;

/** Подписи демо-рекламы и демо-покупки: в готовой игре их не видно, поэтому они здесь, а не в src/i18n. */
const TEXT: Record<Lang, { ad: string; close: string; buy: string; get: string; cancel: string }> = {
  ru: { ad: "Реклама (демо)", close: "Закрыть", buy: "Демо-покупка: деньги не списываются", get: "Получить", cancel: "Отмена" },
  en: { ad: "Ad (demo)", close: "Close", buy: "Demo purchase: no money is charged", get: "Get", cancel: "Cancel" },
  pt: { ad: "Anúncio (demo)", close: "Fechar", buy: "Compra de demonstração: nada será cobrado", get: "Receber", cancel: "Cancelar" },
};

interface Overlay {
  root: HTMLDivElement;
  panel: HTMLDivElement;
  remove(): void;
}

export class StandaloneAdapter extends BaseAdapter {
  readonly id = "standalone" as const;
  private readonly demo: boolean;
  private overlayOpen = false;

  constructor(options: { demo?: boolean } = {}) {
    super();
    this.demo = options.demo ?? false;
  }

  init(): Promise<void> {
    this.sdkOk = true;
    return Promise.resolve();
  }

  override hasRewarded(): boolean {
    return this.demo;
  }

  override supportsPurchases(): boolean {
    return this.demo;
  }

  override showRewarded(_placement: string, give: () => void): Promise<"rewarded" | "closed" | "error"> {
    if (!this.demo || this.overlayOpen) return Promise.resolve("error");
    const text = TEXT[this.getLanguage()];
    return new Promise((resolve) => {
      try {
        const overlay = this.openOverlay(text.ad);
        const track = document.createElement("div");
        track.style.cssText = "height:12px;border-radius:6px;background:#ead9bd;overflow:hidden";
        const bar = document.createElement("div");
        bar.style.cssText =
          "height:100%;background:#d9822b;transform-origin:left;transform:scaleX(0);" +
          `transition:transform ${AD_MS}ms linear`;
        track.appendChild(bar);

        const finish = (result: "rewarded" | "closed"): void => {
          clearTimeout(timer);
          overlay.remove();
          resolve(result);
          if (result === "rewarded") give();
        };
        const close = button(text.close, false, () => finish("closed"));
        overlay.panel.append(track, close);
        const timer = setTimeout(() => finish("rewarded"), AD_MS);
        // Принудительный расчёт стилей, чтобы переход начался от нуля.
        void bar.offsetWidth;
        bar.style.transform = "scaleX(1)";
        close.focus();
      } catch (error) {
        warn("demo ad failed", error);
        resolve("error");
      }
    });
  }

  override purchase(productId: string): Promise<PurchaseResult> {
    if (!this.demo) return Promise.resolve({ ok: false, reason: "unsupported" });
    if (this.overlayOpen) return Promise.resolve({ ok: false, reason: "error" });
    const text = TEXT[this.getLanguage()];
    return new Promise((resolve) => {
      try {
        const overlay = this.openOverlay(text.buy);
        const finish = (result: PurchaseResult): void => {
          overlay.remove();
          resolve(result);
        };
        const get = button(text.get, true, () => {
          const token = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const purchase: Purchase = { productId, token };
          finish({ ok: true, purchase });
        });
        const cancel = button(text.cancel, false, () =>
          finish({ ok: false, reason: "cancelled" }),
        );
        overlay.panel.append(get, cancel);
        get.focus();
      } catch (error) {
        warn("demo purchase failed", error);
        resolve({ ok: false, reason: "error" });
      }
    });
  }

  private openOverlay(title: string): Overlay {
    const root = document.createElement("div");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", title);
    root.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;" +
      "justify-content:center;padding:24px;background:rgba(40,28,16,.75);touch-action:none";
    const panel = document.createElement("div");
    panel.style.cssText =
      "width:100%;max-width:320px;display:flex;flex-direction:column;gap:16px;padding:24px;" +
      "border-radius:20px;background:#fff5e1;color:#4a3420;text-align:center;" +
      "box-shadow:0 12px 40px rgba(0,0,0,.35);font:700 18px/1.35 system-ui,sans-serif";
    const heading = document.createElement("div");
    heading.textContent = title;
    panel.appendChild(heading);
    root.appendChild(panel);
    document.body.appendChild(root);
    this.overlayOpen = true;
    this.hub.pause("overlay");
    return {
      root,
      panel,
      remove: () => {
        root.remove();
        this.overlayOpen = false;
        this.hub.resume("overlay");
      },
    };
  }
}

function button(label: string, primary: boolean, onClick: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  el.style.cssText =
    "min-height:48px;border:0;border-radius:14px;cursor:pointer;font:inherit;" +
    (primary ? "background:#d9822b;color:#fff" : "background:#ead9bd;color:#4a3420");
  el.addEventListener("click", onClick, { once: true });
  return el;
}

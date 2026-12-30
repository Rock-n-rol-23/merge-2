// VK Mini Apps (VK Bridge). Покупок нет: платежи ВКонтакте подтверждает собственный сервер владельца игры
// (уведомления get_item и order_status_change), а сервера у игры нет.
import type { Lang, SaveData } from "../core/types";
import {
  AD_MAX_MS,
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

// https://dev.vk.ru/ru/bridge/getting-started — документация предупреждает, что unpkg открывается не везде.
const SDK_SRC = "https://unpkg.com/@vkontakte/vk-bridge@3.1.0/dist/browser.min.js";

// https://dev.vk.ru/ru/bridge/VKWebAppStorageSet — длинное значение площадка молча обрезает: 4096 знаков, а для строки
// в кавычках — 2236. Поэтому кусок меряем вместе с экранированием кавычек.
const CHUNK = 2000;
const META_KEY = "save_meta";
/** Лимит хранилища — 1000 вызовов в час на игрока. Запись — это несколько вызовов, и на каждый отводим столько времени. */
const CALL_COST_MS = 4500;
/** Запись, опоздавшая к своему сроку сильнее, — след сна устройства: отправлять её поверх облака нельзя. */
const SAVE_STALE_MS = 30_000;
/** Рекламы не нашлось — снова спрашиваем не чаще. */
const LOOK_MS = 30_000;

type AdFormat = "reward" | "interstitial";

interface VkBridge {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  subscribe?: (cb: (event: { detail?: { type?: string } }) => void) => void;
}

/** Где лежит сохранение: s — половина хранилища (0 или 1), n — сколько кусков, len и sum — длина и контрольная сумма. */
interface Mark { s: number; n: number; len: number; sum: string }

function vkBridge(): VkBridge | undefined {
  return (window as unknown as { vkBridge?: VkBridge }).vkBridge;
}

const chunkKey = (slot: number, i: number): string => `save_${slot}_${i}`;

function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

/** Только ASCII: чем площадка меряет длину, знаками или байтами, в документации не сказано. */
function pack(data: SaveData): string {
  return JSON.stringify(data).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function split(text: string): string[] {
  const parts: string[] = [];
  let from = 0, size = 0;
  for (let i = 0; i < text.length; i++) {
    const cost = text[i] === '"' || text[i] === "\\" ? 2 : 1;
    if (size + cost > CHUNK) {
      parts.push(text.slice(from, i));
      from = i;
      size = 0;
    }
    size += cost;
  }
  parts.push(text.slice(from));
  return parts;
}

function isMark(x: unknown): x is Mark {
  const m = x as Partial<Mark> | null;
  return typeof m === "object" && m !== null && (m.s === 0 || m.s === 1) && Number.isInteger(m.n) && m.n! > 0 && m.n! <= 400 &&
    typeof m.len === "number" && typeof m.sum === "string";
}

export class VkAdapter extends BaseAdapter {
  readonly id = "vk" as const;
  private bridge: VkBridge | null = null;

  async init(): Promise<void> {
    const bridge = await withTimeout(this.connect(), INIT_TIMEOUT_MS, null);
    if (!bridge) return;
    this.bridge = bridge;
    this.sdkOk = true;
    // https://dev.vk.ru/ru/bridge/VKWebAppViewHide — приходит только в приложениях ВКонтакте для Android и iOS;
    // в браузере свёрнутую вкладку замечает сама игра.
    safe("vk events", () =>
      bridge.subscribe?.((event) => {
        if (event.detail?.type === "VKWebAppViewHide") this.hub.pause("platform");
        else if (event.detail?.type === "VKWebAppViewRestore") this.hub.resume("platform");
      }),
    );
    this.lookForReward();
  }

  private async connect(): Promise<VkBridge | null> {
    try {
      if (!vkBridge() && !(await loadScript(SDK_SRC))) return null;
      const bridge = vkBridge();
      if (!bridge) return null;
      // Что приходит в ответ, не проверено: важно только, что ответ есть. Вне ВКонтакте его может не быть вовсе.
      await bridge.send("VKWebAppInit");
      return bridge;
    } catch (error) {
      warn("VKWebAppInit failed", error);
      return null;
    }
  }

  // https://dev.vk.ru/en/games/development/parameters — украинский и казахский здесь бывают под кодами стран.
  override getLanguage(): Lang {
    const code = safe("vk_language", () => new URLSearchParams(location.search).get("vk_language"))?.toLowerCase();
    if (!code) return super.getLanguage();
    return normalizeLang(code === "ua" ? "uk" : code === "kz" ? "kk" : code);
  }

  private rewardReady = false;
  private looking = false;
  private lookedAt = 0;

  /** Предлагать ролик можно, только когда площадка сказала, что он есть. */
  override hasRewarded(): boolean {
    if (!this.rewardReady && performance.now() - this.lookedAt > LOOK_MS) this.lookForReward();
    return this.rewardReady;
  }

  private lookForReward(): void {
    if (!this.bridge || this.looking) return;
    this.looking = true;
    this.lookedAt = performance.now();
    void this.check("reward").then((ok) => {
      this.looking = false;
      this.rewardReady = ok;
    });
  }

  /** Вызов площадки, который отвечает { result: true }. Отказ и молчание — false. */
  private ask(method: string, params: Record<string, unknown>): Promise<boolean> {
    const bridge = this.bridge;
    if (!bridge) return Promise.resolve(false);
    return new Promise<unknown>((resolve) => resolve(bridge.send(method, params))).then(
      (r) => (r as { result?: unknown } | null | undefined)?.result === true,
      (error: unknown) => {
        warn(`${method} failed`, error);
        return false;
      },
    );
  }

  // https://dev.vk.ru/ru/bridge/VKWebAppCheckNativeAds
  private check(format: AdFormat): Promise<boolean> {
    return withTimeout(this.ask("VKWebAppCheckNativeAds", { ad_format: format }), CALL_TIMEOUT_MS, false);
  }

  override showRewarded(_placement: string, give: () => void): Promise<"rewarded" | "closed" | "error"> {
    return this.showAd<"rewarded" | "closed" | "error">("reward", "error", "rewarded", "closed", "closed", give)
      .finally(() => this.lookForReward());
  }

  override showInterstitial(_placement: string, seen: () => void): Promise<"shown" | "skipped" | "error"> {
    return this.showAd<"shown" | "skipped" | "error">("interstitial", "skipped", "shown", "skipped", "shown", seen);
  }

  /**
   * https://dev.vk.ru/ru/bridge/VKWebAppShowNativeAds — ответ один, когда всё кончилось: result — показана ли реклама.
   * Об открытии площадка не говорит, поэтому игра встаёт на паузу в миг показа, а ждёт ответа не дольше AD_MAX_MS.
   * none — рекламы нет, no — ответ false: не досмотрел.
   */
  private showAd<R>(format: AdFormat, none: R, done: R, no: R, gone: R, counted: () => void): Promise<R> {
    if (!this.bridge) return Promise.resolve(none);
    return this.runAd<R>({
      failed: none,
      done,
      gone,
      counted,
      limit: AD_MAX_MS,
      show: ({ open, close }) => {
        void this.check(format).then((ready) => {
          if (!ready) return close(none);
          open();
          void this.ask("VKWebAppShowNativeAds", { ad_format: format }).then((ok) => close(ok ? done : no));
        });
      },
    });
  }

  // Облако. Сохранение длиннее одного значения, поэтому лежит кусками, а META_KEY говорит, сколько их и какая у них сумма.
  // Половин две: новая запись ложится во вторую, и META_KEY переключается на неё последним. Оборванная запись прежнюю
  // копию не портит, а лишние куски от более длинной игры никто не читает.

  /** Последняя целая копия в облаке; null — облако пустое, undefined — неизвестно, надо спросить. */
  private good: Mark | null | undefined;
  private writeNo = 0;
  /** Записи, на которые площадка ещё не ответила: опоздавшая может лечь поверх новой. */
  private flying = 0;

  // https://dev.vk.ru/ru/bridge/VKWebAppStorageGet
  private async get(keys: string[]): Promise<Map<string, string> | null> {
    const bridge = this.bridge;
    if (!bridge) return null;
    const answer = await withTimeout<unknown>(
      new Promise<unknown>((resolve) => resolve(bridge.send("VKWebAppStorageGet", { keys }))),
      CALL_TIMEOUT_MS,
      null,
    );
    const list = (answer as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(list)) return null;
    return new Map((list as Array<{ key?: unknown; value?: unknown } | null>).map((x) => [String(x?.key), String(x?.value ?? "")]));
  }

  private set(key: string, value: string): Promise<boolean> {
    this.flying++;
    const call = this.ask("VKWebAppStorageSet", { key, value }).finally(() => { this.flying--; });
    return withTimeout(call, CALL_TIMEOUT_MS, false);
  }

  override async loadSave(): Promise<CloudLoad> {
    if (!this.bridge) return { ok: true, save: null, none: true };
    const no = this.writeNo;
    const know = (mark: Mark | null): void => { if (no === this.writeNo) this.good = mark; };
    try {
      const head = await this.get([META_KEY]);
      if (!head) return { ok: false };
      // Ключа нет — в ответе пустая строка или ничего: что именно, не проверено.
      const raw = head.get(META_KEY);
      if (!raw) {
        know(null);
        return { ok: true, save: null };
      }
      const meta = JSON.parse(raw) as Mark & { p?: unknown };
      // Последняя копия оборвана — берём предыдущую: она лежит в другой половине и цела.
      for (const mark of [meta, meta.p]) {
        if (!isMark(mark)) continue;
        const parts = await this.get(Array.from({ length: mark.n }, (_, i) => chunkKey(mark.s, i)));
        if (!parts) return { ok: false };
        const text = Array.from({ length: mark.n }, (_, i) => parts.get(chunkKey(mark.s, i)) ?? "").join("");
        const save = text.length === mark.len && checksum(text) === mark.sum ? parseSave(JSON.parse(text) as unknown) : null;
        if (save) {
          know({ s: mark.s, n: mark.n, len: mark.len, sum: mark.sum });
          return { ok: true, save };
        }
        warn("cloud save is torn");
      }
    } catch (error) {
      warn("cloud load failed", error);
    }
    return { ok: false };
  }

  private lastSaveAt = -Infinity;
  private pauseMs = 0;
  private queued: SaveData | null = null;
  private dueAt = 0;
  private waiters: Array<(ok: boolean) => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing = false;

  /** Частые вызовы склеиваются: в облако уходит только последнее состояние. */
  override saveSave(data: SaveData, urgent = false, leaving = false): Promise<boolean> {
    if (!this.bridge) return Promise.resolve(false);
    if (leaving) {
      this.dropSave();
      return this.write(data, true);
    }
    this.queued = data;
    return new Promise<boolean>((resolve) => {
      this.waiters.push(resolve);
      if (urgent) {
        if (this.timer) clearTimeout(this.timer);
        this.dueAt = Date.now();
        void this.flush();
        return;
      }
      if (this.timer) return;
      const wait = Math.min(this.pauseMs, Math.max(0, this.lastSaveAt + this.pauseMs - Date.now())); // часы могли перевести назад
      this.dueAt = Date.now() + wait;
      this.timer = setTimeout(() => void this.flush(), wait);
    });
  }

  override dropSave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queued = null;
    for (const resolve of this.waiters.splice(0)) resolve(false);
  }

  // Записи идут по одной.
  private async flush(): Promise<void> {
    this.timer = null;
    if (this.writing) return; // уйдёт следом за текущей
    this.writing = true;
    const data = Date.now() - this.dueAt < SAVE_STALE_MS ? this.queued : null;
    const waiters = this.waiters.splice(0);
    this.queued = null;
    const ok = data ? await this.write(data, false) : false;
    this.writing = false;
    for (const resolve of waiters) resolve(ok);
    if (this.queued && !this.timer) void this.flush();
  }

  // https://dev.vk.ru/ru/bridge/VKWebAppStorageSet
  /** leaving — страницу закрывают: всё уходит разом, ждать ответов уже некому. */
  private async write(data: SaveData, leaving: boolean): Promise<boolean> {
    const no = ++this.writeNo;
    try {
      if (this.good === undefined && !(await this.loadSave()).ok) return false;
      if (no !== this.writeNo) return false; // пока спрашивали, началась запись новее
      const old = this.good ?? null, slot = old?.s === 0 ? 1 : 0;
      const text = pack(data), parts = split(text);
      const mark: Mark = { s: slot, n: parts.length, len: text.length, sum: checksum(text) };
      const last = JSON.stringify(old ? { ...mark, p: old } : mark);
      this.lastSaveAt = Date.now();
      this.pauseMs = (parts.length + 1) * CALL_COST_MS;
      const calls: Array<Promise<boolean>> = [];
      for (const [i, part] of parts.entries()) {
        const call = this.set(chunkKey(slot, i), part);
        if (leaving) calls.push(call);
        else if (!(await call) || no !== this.writeNo) return false;
      }
      this.good = mark;
      calls.push(this.set(META_KEY, last));
      const ok = (await Promise.all(calls)).every(Boolean);
      // Что теперь в облаке, неизвестно: перед следующей записью спросим.
      if (!ok && this.good === mark) this.good = undefined;
      return ok && this.flying === 0;
    } catch (error) {
      warn("cloud save failed", error);
      return false;
    }
  }
}

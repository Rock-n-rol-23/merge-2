// Аналитика: события копятся в очереди и уходят в подключённые приёмники.
// Приёмник (Метрика) подключается через addSink(); без него события видны в отладке (?debug=1) и лежат в кольцевом
// буфере window.__analytics. Кроме того, главные вехи первой игры складываются в сводку воронки: она лежит в
// localStorage и переживает перезагрузку. Наружу сводка не уходит: её можно только выгрузить файлом (?analytics=1).
// Список событий и полей — docs/analytics.md.
export type Params = Record<string, string | number | boolean>;
export interface AnalyticsEvent { name: string; at: number; params: Params }
type Sink = (e: AnalyticsEvent) => void;

const buffer: AnalyticsEvent[] = [];
const sinks: Sink[] = [];
const common: Params = { platform: __PLATFORM__, version: __VERSION__ };

export function track(name: string, params: Params = {}) {
  const e = { name, at: Date.now(), params: { ...common, ...params } };
  buffer.push(e);
  if (buffer.length > 500) buffer.shift();
  note(e);
  for (const s of sinks) { try { s(e); } catch { /* приёмник не должен ронять игру */ } }
}
/** Подключить приёмник; уже накопленные события он получит сразу. */
export function addSink(s: Sink) { sinks.push(s); buffer.forEach((e) => { try { s(e); } catch { /* см. выше */ } }); }

export function installErrorTracking() {
  let sent = 0;
  const send = (message: string) => { if (sent++ < 20) track("error", { message: message.slice(0, 300) }); };
  addEventListener("error", (e) => send(`${e.message} @ ${e.filename?.split("/").pop() ?? ""}:${e.lineno ?? 0}`));
  addEventListener("unhandledrejection", (e) => send(`promise: ${String((e.reason as Error)?.stack ?? e.reason)}`));
  (window as unknown as { __analytics: AnalyticsEvent[] }).__analytics = buffer;
}

// ───────── воронка ─────────

export const FUNNEL_KEY = "lighthouse-manor.funnel";
/** Вехи: когда игрок дошёл до каждой в первый раз. */
export const FUNNEL_STEPS = ["intro_done", "ftue_step_1", "ftue_step_2", "ftue_step_3", "ftue_step_4", "ftue_step_5", "ftue_step_6", "ftue_step_7", "first_repair", "second_repair"] as const;
/** Счётчики: сколько раз это случилось за всю игру. */
export const FUNNEL_COUNTS = ["sessions", "orders_done", "energy_empty", "rewarded_complete", "interstitial_shown", "purchases"] as const;
export interface Funnel {
  v: 1;
  /** Когда началась эта игра (мс) и в какой версии и на какой площадке. */
  startedAt: number; version: string; platform: string;
  /** Веха → время, когда до неё дошли в первый раз (мс). */
  steps: Partial<Record<(typeof FUNNEL_STEPS)[number], number>>;
  counts: Record<(typeof FUNNEL_COUNTS)[number], number>;
  /** Сколько ремонтов сделано: по нему ставятся вехи первого и второго. */
  repairs: number;
  updatedAt: number;
}
export const newFunnel = (at: number, version = "", platform = ""): Funnel => ({
  v: 1, startedAt: at, version, platform, steps: {}, counts: { sessions: 0, orders_done: 0, energy_empty: 0, rewarded_complete: 0, interstitial_shown: 0, purchases: 0 }, repairs: 0, updatedAt: at,
});
/** Сводка из хранилища: чужое, битое или от другой версии формата читается как пустое. */
export function readFunnel(raw: unknown, at: number): Funnel {
  const f = newFunnel(at), r = raw as Partial<Funnel> | null, num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
  if (!r || typeof r !== "object" || r.v !== 1) return f;
  if (num(r.startedAt)) f.startedAt = r.startedAt;
  if (typeof r.version === "string") f.version = r.version.slice(0, 20);
  if (typeof r.platform === "string") f.platform = r.platform.slice(0, 20);
  for (const k of FUNNEL_STEPS) { const x = (r.steps as Record<string, unknown> | undefined)?.[k]; if (num(x)) f.steps[k] = x; }
  for (const k of FUNNEL_COUNTS) { const x = (r.counts as Record<string, unknown> | undefined)?.[k]; if (num(x)) f.counts[k] = Math.floor(x); }
  if (num(r.repairs)) f.repairs = Math.floor(r.repairs);
  if (num(r.updatedAt)) f.updatedAt = r.updatedAt;
  return f;
}
/**
 * Событие → сводка. Возвращает новую сводку, если она изменилась, иначе прежнюю. Чистая функция: проверяется без браузера.
 * Новая игра (ftue_step с шагом 0) начинает сводку заново.
 */
export function funnelApply(f: Funnel, e: AnalyticsEvent): Funnel {
  const p = e.params, out: Funnel = { ...f, steps: { ...f.steps }, counts: { ...f.counts } };
  const reach = (k: (typeof FUNNEL_STEPS)[number]) => { if (out.steps[k] !== undefined) return false; out.steps[k] = e.at; return true; };
  const count = (k: (typeof FUNNEL_COUNTS)[number]) => { out.counts[k]++; return true; };
  let changed = false;
  switch (e.name) {
    case "session_start": changed = count("sessions"); break;
    case "intro_done": changed = reach("intro_done"); break;
    case "ftue_step": {
      const n = Number(p.step);
      if (n === 0) return { ...newFunnel(e.at, String(p.version ?? ""), String(p.platform ?? "")), counts: { ...newFunnel(e.at).counts, sessions: 1 } };
      const k = FUNNEL_STEPS.find((x) => x === `ftue_step_${n}`);
      if (k) changed = reach(k);
      break;
    }
    case "repair": {
      // n — какой это ремонт по счёту за всю игру. Сводка, начатая посреди старой игры, двадцатый ремонт первым не назовёт.
      const n = Number(p.n) > 0 ? Math.floor(Number(p.n)) : out.repairs + 1;
      out.repairs = Math.max(out.repairs, n); changed = true;
      if (n === 1) reach("first_repair"); else if (n === 2) reach("second_repair");
      break;
    }
    case "order_complete": changed = count("orders_done"); break;
    case "energy_empty": changed = count("energy_empty"); break;
    // Ролик досмотрен: награда пришла сразу (rewarded) или уже после того, как площадка сказала «закрыт» (late).
    case "ad_complete":
      if (p.type === "rewarded" && (p.result === "rewarded" || p.result === "late")) changed = count("rewarded_complete");
      else if (p.type === "interstitial" && p.result === "shown") changed = count("interstitial_shown");
      break;
    case "iap_success": changed = count("purchases"); break;
    default: break;
  }
  if (!changed) return f;
  if (!out.version) out.version = String(p.version ?? "");
  if (!out.platform) out.platform = String(p.platform ?? "");
  out.updatedAt = e.at;
  return out;
}
let funnel: Funnel | null = null;
const store = (): Storage | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };
function load(at: number): Funnel {
  if (funnel) return funnel;
  let raw: unknown = null;
  try { raw = JSON.parse(store()?.getItem(FUNNEL_KEY) ?? "null"); } catch { /* битая запись читается как пустая */ }
  return (funnel = readFunnel(raw, at));
}
function note(e: AnalyticsEvent) {
  const was = load(e.at), now = funnelApply(was, e);
  if (now === was) return;
  funnel = now;
  try { store()?.setItem(FUNNEL_KEY, JSON.stringify(now)); } catch { /* приватный режим или кончилось место: сводка живёт до закрытия вкладки */ }
}
/** Сводка воронки как есть. */
export const getFunnel = (): Funnel => load(Date.now());
/**
 * Отчёт для выгрузки: сводка, до каждой вехи — секунды от начала игры, и последние события из буфера.
 * Личных данных в нём нет: ни имени, ни номера игрока, ни адреса страницы.
 */
export function funnelReport() {
  const f = getFunnel(), sec = (at?: number) => (at === undefined ? null : Math.max(0, Math.round((at - f.startedAt) / 1000)));
  return {
    game: "lighthouse-manor", exportedAt: new Date().toISOString(), funnel: f,
    reachedAfterSec: Object.fromEntries(FUNNEL_STEPS.map((k) => [k, sec(f.steps[k])])),
    lastStep: [...FUNNEL_STEPS].reverse().find((k) => f.steps[k] !== undefined) ?? null,
    events: buffer.map((e) => ({ name: e.name, at: e.at, params: e.params })),
  };
}

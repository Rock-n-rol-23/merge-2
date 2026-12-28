// Аналитика: события копятся в очереди и уходят в подключённые приёмники.
// Приёмник (GameAnalytics, Метрика) подключается через addSink(); без него события
// видны в отладке (?debug=1) и лежат в кольцевом буфере window.__analytics.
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

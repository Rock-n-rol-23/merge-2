// Маленький движок анимаций: прерываемый, без зависимостей, один requestAnimationFrame.
export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
  /** Мягкий перелёт: 0 → 1,15 → 1. */
  pop: (t: number) => (t < 0.55 ? 1.15 * (1 - (1 - t / 0.55) ** 3) : 1.15 - 0.15 * ease.inOut((t - 0.55) / 0.45)),
};
export interface Tween { cancel(): void; finish(): void; done: Promise<void> }
interface Item { t0: number; dur: number; ease: Ease; step: (v: number) => void; end: () => void; alive: boolean }

const items = new Set<Item>();
let clock = 0;
/** Продвинуть все анимации; true — что-то ещё движется. */
export function advance(dtMs: number): boolean {
  clock += Math.min(dtMs, 50); // после свёрнутой вкладки не прыгаем
  for (const it of [...items]) {
    if (!it.alive || clock < it.t0) continue;
    const k = it.dur <= 0 ? 1 : Math.min(1, (clock - it.t0) / it.dur);
    // Одна упавшая анимация не должна останавливать остальные и всю отрисовку.
    try { it.step(it.ease(k)); } catch (e) { console.warn("[tween]", e); items.delete(it); it.alive = false; it.end(); continue; }
    if (k >= 1) { items.delete(it); it.alive = false; it.end(); }
  }
  return items.size > 0;
}
export const active = () => items.size > 0;
export function tween(dur: number, step: (v: number) => void, e: Ease = ease.out, delay = 0): Tween {
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const it: Item = { t0: clock + delay, dur, ease: e, step, end: resolve, alive: true };
  items.add(it);
  return {
    done,
    cancel() { if (it.alive) { it.alive = false; items.delete(it); resolve(); } },
    finish() { if (it.alive) { it.alive = false; items.delete(it); step(e(1)); resolve(); } },
  };
}
export const wait = (ms: number) => tween(ms, () => {}, ease.linear).done;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

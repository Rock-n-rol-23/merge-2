/** mulberry32: детерминированный генератор, состояние лежит в сохранении. */
export class Rng {
  constructor(public state: number) {}
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!;
  }
  weighted<T extends { p: number }>(list: readonly T[]): T {
    let r = this.next() * list.reduce((a, x) => a + x.p, 0);
    for (const x of list) if ((r -= x.p) < 0) return x;
    return list[list.length - 1]!;
  }
}

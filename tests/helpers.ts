import { Game } from "../src/core/game";
import { CELLS, CellState, type SaveData } from "../src/core/types";

export class Clock { constructor(public t = Date.UTC(2027, 0, 4, 9)) {} now = () => this.t; add(sec: number) { this.t += sec * 1000; } }
export function game(seed = 7, clock = new Clock(), save: SaveData | null = null) { return { g: new Game(save, clock.now, seed), clock }; }
/** Чистое поле без заказов: удобно ставить предметы руками. */
export function empty(seed = 7) {
  const r = game(seed);
  r.g.s.board = Array.from({ length: CELLS }, () => ({ s: CellState.Open, p: null }));
  return r;
}
export const put = (g: Game, i: number, id: string, extra = {}) => { g.s.board[i]!.p = { uid: ++g.s.uidSeq, id, ...extra }; };
/** Таблица для консоли: первая колонка слева, остальные выровнены вправо. */
export function table(rows: (string | number)[][]): string {
  const w = rows[0]!.map((_, k) => Math.max(...rows.map((r) => String(r[k] ?? "").length)));
  return rows.map((r) => r.map((c, k) => (k ? String(c).padStart(w[k]!) : String(c).padEnd(w[k]!))).join("  ").trimEnd()).join("\n");
}

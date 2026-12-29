import { expect, it } from "vitest";
import { TASKS } from "../src/core/config";
import type { GameEvent } from "../src/core/types";
import { playToEnd } from "./bot";
import { Clock, game } from "./helpers";

/** Отдельным файлом: прохождений здесь полсотни, и они идут рядом с остальными тестами, а не после них. */
it("ритм по боту: за первые семь минут сессии все генераторы разом пустеют редко", () => {
  // Бот делает действие за 1,2 с — это быстрый игрок. Второй проход вдвое спокойнее: он до стены почти не доходит, ему хватает и меньшей выборки.
  class Paced extends Clock { constructor(private k: number) { super(); } add(sec: number) { super.add(sec < 60 ? sec * this.k : sec); } }
  const WINDOW = 7 * 60_000, report: string[] = [], share: number[] = [], wait: number[] = [];
  for (const [k, seeds] of [[1, 40], [2, 12]] as const) {
    let sessions = 0, later = 0, lost = 0; const waits: number[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const clock = new Paced(k), { g } = game(seed, clock);
      let last = -Infinity, from = 0, hit = false;
      g.on((e: GameEvent) => {
        if (e.t !== "saved") return;
        if (clock.t - last > 3600e3) { sessions++; from = clock.t; hit = false; }
        last = clock.t;
        // Стена: энергия есть, а нажать не на что. Считаем первый такой момент сессии.
        const rest = hit || g.s.wallet.energy < 1 ? null : g.restIn();
        if (!rest) return;
        hit = true;
        const at = clock.t - from;
        if (at > WINDOW) { later++; return; }
        waits.push(rest.ms / 1000); lost += Math.min(WINDOW - at, rest.ms); // игрок остался до седьмой минуты
      });
      expect(playToEnd(g, clock).done).toBe(TASKS.length);
    }
    waits.sort((a, b) => a - b); share.push(waits.length / sessions); wait.push(waits[waits.length >> 1] ?? 0);
    report.push(`действие за ${(1.2 * k).toFixed(1)} с: сессий ${sessions}; энергия есть, а все генераторы отдыхают — в первые 7 минут в ${(100 * waits.length / sessions).toFixed(0)} % сессий (ближайший вернётся через ${waits.length ? Math.round(waits[waits.length >> 1]!) : 0} с), это ${(100 * lost / (sessions * WINDOW)).toFixed(1)} % времени семиминутной сессии; позже седьмой минуты — ещё в ${(100 * later / sessions).toFixed(0)} % сессий`);
  }
  console.log("ритм генераторов\n" + report.join("\n"));
  // Быстрый игрок упирается в стену в 23 % сессий (замер на 300 сидах), спокойный — почти никогда. Порог сторожит, чтобы не
  // стало хуже: тогда разводить rechargeSec или заряды. На 40 сидах доля гуляет на 1,3 пункта, а ящики на 10 % беднее дают 31 %:
  // 27 % отделяют одно от другого. Раньше сидов было три, доля гуляла на 5 пунктов, и порог 25 % ловил случай, а не баланс.
  expect(share[0], report[0]).toBeLessThanOrEqual(0.27);
  expect(share[1], report[1]).toBeLessThanOrEqual(0.1);
  // Доля времени без генератора перезарядку не видит: бот уходит, как только ящики опустели. Поэтому ожидание у стены меряем отдельно.
  expect(wait[0], report[0]).toBeLessThanOrEqual(600);
}, 60000);

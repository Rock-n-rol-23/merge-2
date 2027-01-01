// Паутина и пыль нарисованы прямо на картинке «до», отдельного слоя у них нет. Чтобы паутина гасла
// раньше серости, слой считается из двух готовых картинок: нить — это тонкое светлое и серое,
// чего нет на картинке «после». Получается прозрачный слой, который кладётся поверх «до» и закрывает
// нити тем, что под ними: местный цвет старой картинки и рисунок новой. Нового арта здесь нет.

const R = 3; // нити не толще 2·R пикселей
const CELL = 16; // сетка, по которой берётся местный цвет старой картинки
const SLICE_MS = 6; // дольше подряд не считаем: игра в это время рисует кадры

export function pixels(src: CanvasImageSource, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
/** Проход окном 2·R+1 вдоль строк или столбцов: наименьшее или наибольшее. Считает полосу линий [from, to). */
function sweep(src: Uint8Array, dst: Uint8Array, w: number, h: number, rows: boolean, min: boolean, from: number, to: number) {
  const n = rows ? w : h, step = rows ? 1 : w;
  for (let l = from; l < to; l++) {
    const base = rows ? l * w : l;
    for (let i = 0; i < n; i++) {
      const a = i < R ? 0 : i - R, b = i + R >= n ? n - 1 : i + R;
      let v = src[base + a * step]!;
      for (let j = a + 1; j <= b; j++) { const q = src[base + j * step]!; if (min ? q < v : q > v) v = q; }
      dst[base + i * step] = v;
    }
  }
}

/**
 * Слой «без паутины» для картинки «до». Считается один раз на место, по частям, чтобы не было рывка.
 * null — посчитать не вышло, тогда паутина просто бледнеет вместе с серостью.
 */
export async function webEraser(old: CanvasImageSource, neu: CanvasImageSource, w: number, h: number): Promise<HTMLCanvasElement | null> {
  try {
    // Считаем полосами и между ними отдаём время игре: на телефоне весь расчёт занимает около полусекунды.
    let since = performance.now();
    const breathe = async () => { if (performance.now() - since < SLICE_MS) return; await new Promise<void>((r) => setTimeout(r)); since = performance.now(); };
    const bands = async (lines: number, run: (from: number, to: number) => void) => { for (let a = 0; a < lines; a += 48) { run(a, Math.min(lines, a + 48)); await breathe(); } };
    const O = pixels(old, w, h); await breathe();
    const N = pixels(neu, w, h), n = w * h; await breathe();
    const lo = new Uint8Array(n), ln = new Uint8Array(n);
    await bands(h, (a, b) => {
      for (let k = a * w, i = k * 4, e = b * w; k < e; k++, i += 4) {
        lo[k] = (O[i]! * 77 + O[i + 1]! * 150 + O[i + 2]! * 29) >> 8;
        ln[k] = (N[i]! * 77 + N[i + 1]! * 150 + N[i + 2]! * 29) >> 8;
      }
    });
    // «Открытие» стирает всё тонкое и светлое; разница с исходным — сами нити и блики.
    const open = async (src: Uint8Array) => {
      let from = src;
      for (const [rows, min] of [[true, true], [false, true], [true, false], [false, false]] as const) {
        const to = new Uint8Array(n), a = from;
        await bands(rows ? h : w, (l0, l1) => sweep(a, to, w, h, rows, min, l0, l1));
        from = to;
      }
      return from;
    };
    const oo = await open(lo), on = await open(ln);
    const mask = new Uint8Array(n);
    await bands(h, (y0, y1) => {
      for (let k = y0 * w, i = k * 4, e = y1 * w; k < e; k++, i += 4) {
        const r = O[i]!, g = O[i + 1]!, b = O[i + 2]!, sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (sat >= 80) continue; // паутина и пыль серые
        const thinNew = ln[k]! - on[k]!;
        // светлее, чем это же место после ремонта, или тонкая светлая линия, которой после ремонта нет
        const m = Math.max((lo[k]! - ln[k]! - 10) / 34, (lo[k]! - oo[k]! - thinNew - 7) / 16);
        if (m <= 0) continue;
        mask[k] = Math.min(1, m) * (sat < 40 ? 1 : (80 - sat) / 40) * 255;
      }
    });
    // Края нитей сглажены: маска шире на пиксель.
    const wide = new Uint8Array(n);
    await bands(h, (y0, y1) => {
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
        let v = 0;
        for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const q = dx && dy ? mask[yy * w + xx]! * 0.7 : mask[yy * w + xx]!; if (q > v) v = q; } }
        wide[y * w + x] = v;
      }
    });
    // Местный цвет старой картинки и местная яркость новой — по чистым пикселям каждой ячейки.
    const gw = Math.ceil(w / CELL), gh = Math.ceil(h / CELL);
    let S = new Float32Array(gw * gh * 5);
    const sums = S;
    await bands(h, (y0, y1) => {
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
        const k = y * w + x; if (wide[k]! > 10) continue;
        const c = (((y / CELL) | 0) * gw + ((x / CELL) | 0)) * 5, i = k * 4;
        sums[c]! += O[i]!; sums[c + 1]! += O[i + 1]!; sums[c + 2]! += O[i + 2]!; sums[c + 3]! += ln[k]!; sums[c + 4]!++;
      }
    });
    // Ячейки, целиком закрытые паутиной, берут цвет у соседей.
    for (let pass = 0; pass < 6; pass++) {
      const T = S.slice();
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const c = (gy * gw + gx) * 5; if (S[c + 4]! >= 24) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const x = gx + dx, y = gy + dy; if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const q = (y * gw + x) * 5; if (S[q + 4]! < 24) continue;
          for (let j = 0; j < 5; j++) T[c + j]! += S[q + j]!;
        }
      }
      S = T;
    }
    const cell = (gx: number, gy: number, j: number) => { const c = (Math.min(gh - 1, Math.max(0, gy)) * gw + Math.min(gw - 1, Math.max(0, gx))) * 5; return S[c + j]! / (S[c + 4]! || 1); };
    const at = (x: number, y: number, j: number) => {
      const fx = x / CELL - 0.5, fy = y / CELL - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      return (cell(x0, y0, j) * (1 - tx) + cell(x0 + 1, y0, j) * tx) * (1 - ty) + (cell(x0, y0 + 1, j) * (1 - tx) + cell(x0 + 1, y0 + 1, j) * tx) * ty;
    };
    await breathe();
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    const cx = out.getContext("2d")!, img = cx.createImageData(w, h), Q = img.data;
    await bands(h, (y0, y1) => {
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
        const k = y * w + x, m = wide[k]!; if (m <= 10) continue;
        // рисунок берём с новой картинки, приглушённым: старая бледнее
        const i = k * 4, d = (ln[k]! - at(x, y, 3)) * 0.62;
        Q[i] = at(x, y, 0) + d; Q[i + 1] = at(x, y, 1) + d; Q[i + 2] = at(x, y, 2) + d; Q[i + 3] = m;
      }
    });
    cx.putImageData(img, 0, 0);
    return out;
  } catch (e) {
    console.warn("[cobweb]", e);
    return null;
  }
}

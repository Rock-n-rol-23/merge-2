// Чистый расчёт размеров: проверяется на матрице экранов в tools/layout-matrix.mjs.
export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout {
  mode: "portrait" | "wide";
  /** Место фрейма в окне: x и y — пиксели окна, w и h — размер фрейма до увеличения. */
  frame: Rect;
  /** Во сколько раз фрейм увеличен: на большом экране интерфейс растёт вместе с полем. */
  scale: number;
  /** Воздух между игрой и краем окна в пикселях окна. На телефоне его нет: там игра занимает весь экран. */
  air: number;
  /** Все прямоугольники ниже — в координатах фрейма до увеличения. */
  hud: Rect; orders: Rect; bottom: Rect;
  board: Rect & { cell: number; pad: number };
  /** Экран усадьбы: картинка зоны и панель задачи. */
  scene: Rect; panel: Rect;
}
export interface Insets { top: number; bottom: number; left: number; right: number }
type Inner = Omit<Layout, "scale" | "air">;
const COLS = 7, ROWS = 9;
/** Меньшая сторона, с которой экран считается просторным: планшет и компьютер, а не телефон. */
const ROOMY = 560;
/** С этой меньшей стороны воздух вокруг игры есть всегда. */
const SPACIOUS = 700;
/** Клетка крупнее не делается: дальше растёт воздух вокруг игры, а не предметы. Столько держит крупный атлас. */
const MAX_CELL = 180;
/** С воздухом вокруг клетка не бывает мельче этого: иначе воздух убирается. */
const MIN_AIRY_CELL = 45;
/**
 * Самый тонкий воздух вокруг карточки и доли клетки, ниже которых воздух не покупают: против той же игры с самым
 * тонким воздухом и против колонки во всю высоту окна (так поле стояло в версии 0.1.0).
 */
const THIN_AIR = 4, AIR_COST = 0.9, COLUMN_COST = 0.95;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function computeLayout(W: number, H: number, ins: Insets = { top: 0, bottom: 0, left: 0, right: 0 }): Layout {
  // Телефон: игра занимает экран целиком. Лёжа выбирается та из двух раскладок, где клетка крупнее;
  // при равенстве низкое окно остаётся лежачим, высокое — колонкой.
  const whole = (): Layout => {
    const p = portrait(W, H, ins), w = wide(W, H, ins);
    const lying = W > H && H < ROOMY ? w.board.cell >= p.board.cell : w.board.cell > p.board.cell;
    return { ...(lying ? w : p), scale: 1, air: 0 };
  };
  const m = Math.min(W, H);
  if (m < ROOMY) return whole();
  // Воздух растёт вместе с окном: у самой границы «телефон или простор» он тонкий, поэтому поле
  // не мельчает скачком, когда окно становится на пиксель больше.
  const full = Math.max(THIN_AIR, Math.round(clamp(m * 0.028, 14, 32) * clamp((m - 520) / 160, 0.3, 1)));
  const at = (air: number) => {
    /** Поля внутри карточки с тремя колонками: тоньше там, где тонок воздух. */
    const edge = clamp(Math.round(air * 0.7), 6, 14);
    // Высота, под которую нарисован интерфейс: на экране выше него всё увеличивается, но медленнее поля.
    const fit = (fn: (w: number, h: number, i: Insets) => Inner, base: number, shrink: number, inner = 0): Layout => {
      const aw = (W - air * 2 - ins.left - ins.right) * shrink, ah = (H - air * 2 - ins.top - ins.bottom) * shrink;
      const k = clamp(Math.sqrt(ah / base), 1, 1.5);
      const l = fn(Math.floor(aw / k), Math.floor(ah / k), { top: inner, bottom: inner, left: 0, right: 0 });
      const x = ins.left + (W - ins.left - ins.right - l.frame.w * k) / 2, y = ins.top + (H - ins.top - ins.bottom - l.frame.h * k) / 2;
      return { ...l, scale: k, air, frame: { x: Math.round(x), y: Math.round(y), w: l.frame.w, h: l.frame.h } };
    };
    const best = (shrink = 1) => {
      // У колонки свои поля сверху и снизу: шапка и нижние кнопки не упираются в скруглённые углы карточки.
      const p = fit(portrait, 900, shrink, 8), d = fit((w, h) => desk(w, h, edge), 720, shrink);
      // Побеждает раскладка, в которой клетка крупнее.
      return d.board.cell * d.scale > p.board.cell * p.scale ? d : p;
    };
    let l = best(), real = l.board.cell * l.scale;
    if (real > MAX_CELL) { l = best(MAX_CELL / real); real = l.board.cell * l.scale; }
    return { l, real };
  };
  // Воздух не отнимает поле. В тесном окне он тоньше: берётся самый широкий, при котором клетка не сильно мельче, чем
  // у колонки во всю высоту, и чем у той же игры с самым тонким воздухом. В небольшом окне и самый тонкий воздух с полями
  // карточки бывает слишком дорог — тогда игра занимает окно целиком, без воздуха.
  const thin = at(THIN_AIR), w = whole(), small = m < SPACIOUS;
  const least = Math.max(MIN_AIRY_CELL, Math.min(MAX_CELL, portrait(W, H, ins).board.cell) * COLUMN_COST, (small ? w.board.cell : thin.real) * AIR_COST);
  let pick = thin;
  for (let air = full; air > THIN_AIR; air -= 2) { const c = at(air); if (c.real >= least) { pick = c; break; } }
  if (w.board.cell > MAX_CELL) return pick.l;
  // Высокое узкое окно, где колонка упирается в ширину, — тот же телефон: игра занимает его целиком.
  const narrow = pick.l.mode === "portrait" && pick.l.frame.w * pick.l.scale > W - ins.left - ins.right - pick.l.air * 2 - 2;
  return narrow || pick.real < (small ? least : MIN_AIRY_CELL) ? w : pick.l;
}

function portrait(W: number, H: number, ins: Insets): Inner {
  // Колонка не уже 360 px, если окно это позволяет: в низком почти квадратном окне шапке и карточкам нужна ширина телефона.
  const fw = Math.min(W, Math.max(360, Math.round(H * 0.6))), fh = H;
  const top = ins.top, avail = fh - ins.top - ins.bottom;
  const pad = fw < 480 ? 5 : 8, side = fw < 480 ? 3 : 10;
  const hud = 48, minOrders = 84, minBottom = 58, gap = 2;
  const cell = Math.floor(Math.min((fw - side * 2 - pad * 2) / COLS, (avail - hud - minOrders - minBottom - gap * 2 - pad * 2) / ROWS));
  const bw = cell * COLS + pad * 2, bh = cell * ROWS + pad * 2;
  // Свободную высоту делим между заказами и нижней панелью, остаток — воздух вокруг поля.
  const free = avail - hud - bh - gap * 2 - minOrders - minBottom;
  const orders = Math.min(124, minOrders + free * 0.55), bottom = Math.min(80, minBottom + free * 0.35);
  const air = Math.max(0, avail - hud - orders - bottom - bh - gap * 2);
  const by = top + hud + orders + gap + air * 0.4;
  const x = Math.round((W - fw) / 2);
  const headH = 58, minPanel = 176;
  const sceneMax = avail - hud - headH - minPanel;
  const sw = Math.floor(Math.min(fw - 12, sceneMax));
  const sy = top + hud + headH;
  return {
    mode: "portrait",
    frame: { x, y: 0, w: fw, h: fh },
    hud: { x: 0, y: top, w: fw, h: hud },
    orders: { x: 0, y: top + hud + air * 0.15, w: fw, h: Math.floor(orders) },
    board: { x: Math.round((fw - bw) / 2), y: Math.round(by), w: bw, h: bh, cell, pad },
    bottom: { x: 0, y: Math.floor(fh - ins.bottom - bottom), w: fw, h: Math.floor(bottom) },
    scene: { x: Math.round((fw - sw) / 2), y: sy, w: sw, h: sw },
    panel: { x: 0, y: sy + sw, w: fw, h: fh - ins.bottom - sy - sw },
  };
}

/** Телефон на боку: поле по центру, заказы слева, карточка и кнопки справа. */
function wide(W: number, H: number, ins: Insets): Inner {
  const w = W - ins.left - ins.right, h = H - ins.top - ins.bottom, pad = 4, hud = 48;
  const cell = Math.floor(Math.min((h - 4 - pad * 2) / ROWS, (w - 2 * TIGHT_COL - pad * 2) / COLS));
  const bw = cell * COLS + pad * 2, bh = cell * ROWS + pad * 2;
  const col = Math.min(300, Math.floor((w - bw) / 2));
  const cx = ins.left + (w - bw) / 2;
  const s = Math.min(h - 8, w - 320);
  return {
    mode: "wide",
    frame: { x: 0, y: 0, w: W, h: H },
    hud: { x: Math.round(cx - col), y: ins.top, w: col, h: hud * 2 },
    orders: { x: Math.round(cx - col), y: ins.top + hud * 2, w: col, h: h - hud * 2 },
    board: { x: Math.round(cx), y: Math.round(ins.top + (h - bh) / 2), w: bw, h: bh, cell, pad },
    bottom: { x: Math.round(cx + bw), y: ins.top, w: col, h },
    scene: { x: ins.left + 4, y: ins.top + 4, w: s, h: s },
    panel: { x: ins.left + s + 4, y: ins.top, w: w - s - 4, h },
  };
}

/** Колонка рядом с полем: от этой ширины заказы и карточка рисуются просторно, уже — как на телефоне на боку. */
export const DESK_COL = 190;
/** Уже этого колонка не бывает: в ней помещаются счётчики шапки с трёхзначной энергией. */
const TIGHT_COL = 170;
/**
 * Планшет на боку и компьютер: та же тройка «заказы, поле, карточка», но отдельной карточкой с полями внутри.
 * В тесном окне колонки сжимаются до телефонных, а поле остаётся крупным.
 */
function desk(W: number, H: number, g = 14): Inner {
  const gap = Math.min(12, g), pad = 8, hud = 48, minCol = TIGHT_COL, maxCol = 244;
  const cell = Math.floor(Math.min((H - g * 2 - pad * 2) / ROWS, (W - g * 2 - gap * 2 - minCol * 2 - pad * 2) / COLS));
  const bw = cell * COLS + pad * 2, bh = cell * ROWS + pad * 2;
  const col = Math.min(maxCol, Math.floor((W - g * 2 - gap * 2 - bw) / 2));
  const fw = bw + (col + gap + g) * 2, fh = bh + g * 2, ih = fh - g * 2;
  const s = Math.min(ih, fw - g * 2 - gap - 320);
  return {
    mode: "wide",
    frame: { x: 0, y: 0, w: fw, h: fh },
    hud: { x: g, y: g, w: col, h: hud * 2 },
    orders: { x: g, y: g + hud * 2, w: col, h: ih - hud * 2 },
    board: { x: g + col + gap, y: g, w: bw, h: bh, cell, pad },
    bottom: { x: g + col + gap + bw + gap, y: g, w: col, h: ih },
    scene: { x: g, y: g + Math.round((ih - s) / 2), w: s, h: s },
    panel: { x: g + s + gap, y: g, w: fw - g * 2 - s - gap, h: ih },
  };
}

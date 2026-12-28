// Чистый расчёт размеров: проверяется на матрице экранов в tools/layout-matrix.mjs.
export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout {
  mode: "portrait" | "wide";
  frame: Rect;
  /** Все прямоугольники ниже — в координатах фрейма. */
  hud: Rect; orders: Rect; bottom: Rect;
  board: Rect & { cell: number; pad: number };
  /** Экран усадьбы: картинка зоны и панель задачи. */
  scene: Rect; panel: Rect;
}
export interface Insets { top: number; bottom: number; left: number; right: number }
const COLS = 7, ROWS = 9;

export function computeLayout(W: number, H: number, ins: Insets = { top: 0, bottom: 0, left: 0, right: 0 }): Layout {
  return W > H && H < 560 ? wide(W, H, ins) : portrait(W, H, ins);
}

function portrait(W: number, H: number, ins: Insets): Layout {
  const fw = Math.min(W, Math.round(H * 0.6)), fh = H;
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
function wide(W: number, H: number, ins: Insets): Layout {
  const w = W - ins.left - ins.right, h = H - ins.top - ins.bottom, pad = 4, hud = 48;
  const cell = Math.floor(Math.min((h - 4 - pad * 2) / ROWS, (w - 2 * 150 - pad * 2) / COLS));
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

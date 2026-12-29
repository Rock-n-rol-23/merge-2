// Матрица экранов: ни один размер не должен дать мелкую клетку, наезд панелей или маленькое поле.
import { computeLayout } from "../src/view/layout.ts";
const none = { top: 0, bottom: 0, left: 0, right: 0 };
const screens = [];
for (const [w, h] of [[360, 640], [375, 667], [390, 844], [412, 915], [430, 932], [320, 568], [360, 780], [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440], [800, 600], [600, 800], [1366, 768], [1536, 864], [1680, 1050], [2000, 1250], [834, 1194], [1024, 1366], [1180, 820], [1366, 1024], [1440, 2560], [3840, 2160], [5120, 1440]]) screens.push([w, h, none]);
screens.push([375, 812, { top: 44, bottom: 34, left: 0, right: 0 }]);
for (const [w, h] of [[640, 360], [667, 375], [844, 390], [932, 430], [915, 412]]) screens.push([w, h, none]);
screens.push([812, 375, { top: 0, bottom: 21, left: 44, right: 44 }]);
for (let w = 360; w <= 1000; w += 40) for (let h = 600; h <= 1300; h += 50) screens.push([w, h, none]);
// Окно браузера на компьютере: любая форма, в том числе у самой границы «телефон или простор».
for (let w = 560; w <= 2600; w += 120) for (let h = 600; h <= 1480; h += 80) screens.push([w, h, none]);
for (let w = 640; w <= 2600; w += 140) for (let h = 360; h < 600; h += 60) screens.push([w, h, none]);
// Густая сетка и сама граница «телефон или простор» (меньшая сторона 560): здесь раньше была дыра.
for (let w = 560; w <= 2600; w += 20) for (let h = 560; h <= 1500; h += 20) screens.push([w, h, none]);
for (let w = 640; w <= 2600; w += 20) for (const h of [540, 556, 559]) screens.push([w, h, none]);
for (const [w, h] of [[3840, 2160], [5120, 2880], [2160, 3840]]) screens.push([w, h, none]);
// Соседние размеры: окно выросло на 4 px, а клетка не должна заметно мельчать.
const cellAt = (w, h) => { const l = computeLayout(w, h, none); return l.board.cell * l.scale; };
let cliff = null;
for (let w = 560; w <= 2600; w += 4) for (let h = 520; h <= 1500; h += 4) {
  const c = cellAt(w, h);
  for (const [dw, dh] of [[4, 0], [0, 4]]) { const d = 1 - cellAt(w + dw, h + dh) / c; if (d > (cliff?.d ?? 0.11)) cliff = { d, at: `${w}×${h} → ${w + dw}×${h + dh}` }; }
}
screens.push([1194, 834, { top: 24, bottom: 20, left: 0, right: 0 }], [834, 1194, { top: 24, bottom: 20, left: 0, right: 0 }]);
/** Клетка колонки во всю высоту окна, как в версии 0.1.0. Воздух вокруг игры не имеет права заметно уменьшить поле. */
const column = (w, h) => { const fw = Math.min(w, Math.round(h * 0.6)), pad = fw < 480 ? 5 : 8, side = fw < 480 ? 3 : 10; return Math.min(180, Math.floor(Math.min((fw - side * 2 - pad * 2) / 7, (h - 194 - pad * 2) / 9))); };
const bad = []; const rows = [];
const inside = (r, f) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= f.w + 0.5 && r.y + r.h <= f.h + 0.5;
const cross = (a, b) => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1 && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1;
for (const [w, h, ins] of screens) {
  const l = computeLayout(w, h, ins), name = `${w}×${h}`;
  const k = l.scale, cell = l.board.cell * k, share = (l.board.h * k) / (h - ins.top - ins.bottom);
  // Колонка в почти квадратном окне ниже 600 px — тот же тесный случай, что телефон на боку.
  const min = l.mode === "wide" ? 38 : w < 360 ? 40 : h < 600 ? 38 : 44;
  const why = [];
  if (cell < min) why.push(`клетка ${cell.toFixed(1)} < ${min}`);
  if (cell > 180.5) why.push(`клетка ${cell.toFixed(1)} крупнее 180`);
  if (k < 1 || k > 1.5) why.push(`масштаб ${k}`);
  // Игра целиком в окне, а на просторном экране ещё и с воздухом до каждого края.
  const fx = l.frame.x, fy = l.frame.y, fr = fx + l.frame.w * k, fb = fy + l.frame.h * k, a = l.air;
  if (fx < a - 0.5 || fy < a - 0.5 || fr > w - a + 0.5 || fb > h - a + 0.5) why.push(`фрейм ${fx},${fy}–${fr.toFixed(0)},${fb.toFixed(0)} при воздухе ${a}`);
  if (a && Math.min(w, h) < 560) why.push(`воздух ${a} на телефоне`);
  if (!a && Math.min(w, h) >= 700 && w / h > 0.8) why.push("нет воздуха на просторном экране");
  if (a && cell < 45) why.push(`воздух отнял поле: клетка ${cell.toFixed(1)}`);
  if (Math.min(w, h) >= 560 && !ins.top && cell < column(w, h) * 0.94) why.push(`клетка ${cell.toFixed(1)} против ${column(w, h)} у колонки во всю высоту`);
  // Экранов вытянутее 1:2,22 не бывает: там поле упирается в ширину.
  // …а у предельной клетки дальше растёт воздух.
  if (share < 0.55 && h / w <= 2.225 && cell < 176) why.push(`поле ${(share * 100).toFixed(0)}% высоты`);
  for (const k of ["hud", "orders", "board", "bottom", "scene", "panel"]) if (!inside(l[k], l.frame)) why.push(`${k} вне фрейма`);
  for (const [a, b] of [["hud", "orders"], ["orders", "board"], ["board", "bottom"], ["hud", "board"], ["scene", "panel"], ["orders", "bottom"]]) if (cross(l[a], l[b])) why.push(`${a} на ${b}`);
  if (l.mode === "portrait" && l.panel.h < 170) why.push(`панель усадьбы ${l.panel.h}`);
  if (l.scene.w < 240) why.push(`сцена ${l.scene.w}`);
  if (l.mode === "wide" && a && (l.orders.w < 170 || l.bottom.w < 170 || l.panel.w < 300)) why.push(`узкая колонка: заказы ${l.orders.w}, карточка ${l.bottom.w}, панель ${l.panel.w}`);
  if (why.length) bad.push(`${name}: ${why.join(", ")}`);
  if (rows.length < 36) rows.push(`${name.padEnd(10)} ${l.mode.padEnd(8)} клетка ${cell.toFixed(0).padStart(3)}  ×${k.toFixed(2)}  поле ${(share * 100).toFixed(0)}%  игра ${Math.round(l.frame.w * k)}×${Math.round(l.frame.h * k)}  воздух ${a}  сцена ${Math.round(l.scene.w * k)}`);
}
console.log(rows.join("\n"));
if (cliff) bad.push(`клетка мельчает скачком на ${(cliff.d * 100).toFixed(0)} %: ${cliff.at}`);
if (bad.length) { console.error(`\nНе проходят ${bad.length} из ${screens.length}:\n` + bad.slice(0, 20).join("\n")); process.exit(1); }
console.log(`\nВсе ${screens.length} размеров в порядке`);

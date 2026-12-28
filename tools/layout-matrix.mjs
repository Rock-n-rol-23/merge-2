// Матрица экранов: ни один размер не должен дать мелкую клетку, наезд панелей или маленькое поле.
import { computeLayout } from "../src/view/layout.ts";
const none = { top: 0, bottom: 0, left: 0, right: 0 };
const screens = [];
for (const [w, h] of [[360, 640], [375, 667], [390, 844], [412, 915], [430, 932], [320, 568], [360, 780], [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440]]) screens.push([w, h, none]);
screens.push([375, 812, { top: 44, bottom: 34, left: 0, right: 0 }]);
for (const [w, h] of [[640, 360], [667, 375], [844, 390], [932, 430], [915, 412]]) screens.push([w, h, none]);
screens.push([812, 375, { top: 0, bottom: 21, left: 44, right: 44 }]);
for (let w = 360; w <= 1000; w += 40) for (let h = 600; h <= 1300; h += 50) screens.push([w, h, none]);
const bad = []; const rows = [];
const inside = (r, f) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= f.w + 0.5 && r.y + r.h <= f.h + 0.5;
const cross = (a, b) => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1 && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1;
for (const [w, h, ins] of screens) {
  const l = computeLayout(w, h, ins), name = `${w}×${h}`;
  const share = l.board.h / (h - ins.top - ins.bottom);
  const min = l.mode === "wide" ? 38 : w < 360 ? 40 : 44;
  const why = [];
  if (l.board.cell < min) why.push(`клетка ${l.board.cell} < ${min}`);
  // Экранов вытянутее 1:2,22 не бывает: там поле упирается в ширину.
  if (share < 0.55 && h / w <= 2.225) why.push(`поле ${(share * 100).toFixed(0)}% высоты`);
  for (const k of ["hud", "orders", "board", "bottom", "scene", "panel"]) if (!inside(l[k], l.frame)) why.push(`${k} вне фрейма`);
  for (const [a, b] of [["hud", "orders"], ["orders", "board"], ["board", "bottom"], ["hud", "board"], ["scene", "panel"], ["orders", "bottom"]]) if (cross(l[a], l[b])) why.push(`${a} на ${b}`);
  if (l.mode === "portrait" && l.panel.h < 170) why.push(`панель усадьбы ${l.panel.h}`);
  if (l.scene.w < 240) why.push(`сцена ${l.scene.w}`);
  if (why.length) bad.push(`${name}: ${why.join(", ")}`);
  if (rows.length < 23) rows.push(`${name.padEnd(10)} ${l.mode.padEnd(8)} клетка ${l.board.cell}  поле ${(share * 100).toFixed(0)}%  заказы ${l.orders.h}  низ ${l.bottom.h}  сцена ${l.scene.w}`);
}
console.log(rows.join("\n"));
if (bad.length) { console.error(`\nНе проходят ${bad.length} из ${screens.length}:\n` + bad.slice(0, 20).join("\n")); process.exit(1); }
console.log(`\nВсе ${screens.length} размеров в порядке`);

// Вес: старт (всё, что игрок скачивает до первого хода) не тяжелее 3 МБ (с 0.4.0 это предел, а не цель); вся папка не больше 100 МБ (предел Яндекс Игр).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
const dir = process.argv[2] ?? "dist";
if (!existsSync(dir)) { console.error(`Нет папки ${dir}: сначала соберите игру`); process.exit(1); }
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dir);
// Копии картин вдвое крупнее (…2x.webp) большой чёткий экран берёт уже после старта, в него они не входят.
// Со старта нужны код, шрифт, оба атласа, портреты заказчиков, первая зона и боковые картины большого экрана. PNG — запас для браузеров без WebP.
// Атлас предметов и картинки места скачиваются в одном размере: обычном или крупном (большой экран с высокой плотностью). Считаем худший случай.
const hd = files.some((f) => /atlas\/items2x\.webp$/.test(f));
const start = (p) => !(hd ? /atlas\/items\.(webp|json)$/ : /atlas\/items2x\./).test(p) && (/\.(js|css|html|woff2)$/.test(p) || /atlas\/.*\.(webp|json)$/.test(p) || /portraits\//.test(p) || (hd ? /zones\/hd\/porch_/ : /zones\/porch_/).test(p) || /zones\/lighthouse_old\./.test(p) || /bg\/side_[lr]\.webp/.test(p));
const size = (p) => (/\.(js|css|html|json)$/.test(p) ? gzipSync(readFileSync(p)).length : statSync(p).size);
const mb = (n) => (n / 1048576).toFixed(2);
let a = 0, all = 0;
for (const f of files) { const p = relative(dir, f); all += statSync(f).size; if (start(p)) a += size(f); }
console.log(`${dir}: старт ${mb(a)} МБ${hd ? " (большой экран с высокой плотностью; обычный легче)" : ""}, вся папка ${mb(all)} МБ, файлов ${files.length}`);
if (a > 3 * 1048576) { console.error("Старт тяжелее 3 МБ"); process.exit(1); }
if (all > 100 * 1048576) { console.error("Папка тяжелее 100 МБ"); process.exit(1); }

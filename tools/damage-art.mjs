// Какие файлы художника со слоями поломок лежат в папке (dir из src/config/zone-damage.json). Список читает сборка
// (vite.config.ts) и отдаёт игре: по нему игра решает, взять файл или нарисовать поломку кодом. Формат файла — docs/ruins-assets.md.
import { existsSync, readdirSync } from "node:fs";

/** Имена картинок в папке по алфавиту; папки нет — пусто. Скрытые файлы и не картинки не считаются. */
export function damageArt(dir) {
  return existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith(".") && /\.(webp|png|avif)$/i.test(f)).sort() : [];
}

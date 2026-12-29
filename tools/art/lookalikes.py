"""Пары предметов, которые путаются по силуэту на клетке 44 px.

Читает готовый атлас (public/assets/atlas/items.webp и .json), исходные листы не нужны.
Мера: доля общей площади двух силуэтов (пересечение / объединение) при размере 44 px.
1,0 — силуэты совпали; пары выше порога печатаются, худшие сверху.

Плотные предметы, занимающие почти всю клетку, дают 0,8 и выше при любых очертаниях, поэтому число
читают вместе с листом art/checks/silhouettes.png, а не вместо него.

    python tools/art/lookalikes.py             # пары одной цепочки от 0,78 и разных цепочек от 0,86
    python tools/art/lookalikes.py --max 0.88  # выйти с ошибкой, если в одной цепочке есть пара хуже
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ATLAS = Path(__file__).resolve().parents[2] / "public" / "assets" / "atlas"
SIZE = 44
SAME, OTHER = 0.78, 0.86


def masks():
    meta = json.loads((ATLAS / "items.json").read_text())
    sheet, cell = Image.open(ATLAS / meta["image"]).convert("RGBA"), meta["cell"]
    out = {}
    for name, (cx, cy) in meta["frames"].items():
        if name.startswith("gen:") or not ("." in name or name.startswith("chest:")):
            continue
        im = sheet.crop((cx * cell, cy * cell, (cx + 1) * cell, (cy + 1) * cell)).resize((SIZE, SIZE), Image.LANCZOS)
        out[name] = np.asarray(im.getchannel("A")) > 127
    return out


def pairs(m):
    names = sorted(m)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            yield (m[a] & m[b]).sum() / max(1, (m[a] | m[b]).sum()), a, b


def main():
    args = sys.argv[1:]
    limit = float(args[args.index("--max") + 1]) if "--max" in args else None
    found = sorted(pairs(masks()), reverse=True)
    same = [p for p in found if p[1].split(".")[0] == p[2].split(".")[0] and p[0] >= SAME]
    other = [p for p in found if p[1].split(".")[0] != p[2].split(".")[0] and p[0] >= OTHER]
    for title, rows, floor in (("Одна цепочка", same, SAME), ("Разные цепочки", other, OTHER)):
        print(f"{title}, совпадение силуэтов от {floor:.2f}: {len(rows)}")
        for s, a, b in rows:
            print(f"  {s:.2f}  {a:11} {b}")
    if limit is not None and same and same[0][0] > limit:
        sys.exit(f"В одной цепочке есть пара хуже {limit:.2f}")


if __name__ == "__main__":
    main()

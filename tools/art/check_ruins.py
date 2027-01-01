#!/usr/bin/env motion-python
"""Проверка разрушенных мест: совпадает ли картинка «до» с картинкой «после» и с масками ремонтов.

Run:  motion-python tools/art/check_ruins.py            (после tools/art/build_scenes.py zones)
Смотрит уже собранные public/assets/zones/<место>_{old,new,web}.webp, src/config/zone-regions.json и порядок ремонтов
из balance.json, поэтому работает и без исходников art/raw. Для каждого места из src/config/zone-ruined.json считает:
  ракурс   — сдвиг «до» относительно «после» по неизменившемуся рисунку, не больше 1,5 px из 768;
  предмет  — у каждого ремонта внутри его куска поломано не меньше 6 % площади: иначе чинить нечего;
  снаружи  — вне всех кусков формой отличается не больше 1,5 % картинки: иначе после всех ремонтов останется след.
Где куски пересекаются, точка принадлежит ближайшему предмету (ruins.owners), как в игре.
Листы для глаз: art/checks/zones_masks.jpg (куски поверх картинки «до», красным — поломка вне кусков) и
art/checks/zones_repairs.jpg (место после каждого ремонта, как его соберёт игра). Код выхода 1, если что-то не сошлось.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

import ruins

ROOT = ruins.ROOT
ZONES_DIR, CHECKS = ROOT / "public/assets/zones", ROOT / "art/checks"


def shift(a, b, keep):
    """Сдвиг a относительно b в пикселях: фазовая корреляция по рисунку без тона, изменившееся закрыто."""
    det = lambda g: ruins.detail(g, 6)
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    A, B = np.fft.fft2(det(a) * keep * win), np.fft.fft2(det(b) * keep * win)
    r = np.fft.ifft2(A * np.conj(B) / (np.abs(A * np.conj(B)) + 1e-6)).real
    r = np.fft.fftshift(r)
    y, x = np.unravel_index(np.argmax(r), r.shape)
    cy, cx = r.shape[0] // 2, r.shape[1] // 2
    # до долей пикселя: центр тяжести вокруг вершины
    ys, xs = slice(max(y - 2, 0), y + 3), slice(max(x - 2, 0), x + 3)
    p = np.clip(r[ys, xs], 0, None)
    gy, gx = np.mgrid[ys, xs]
    return float((gx * p).sum() / p.sum() - cx), float((gy * p).sum() / p.sum() - cy)


def check(zone, tone):
    old = np.asarray(Image.open(ZONES_DIR / f"{zone}_old.webp").convert("RGB"))
    new = np.asarray(Image.open(ZONES_DIR / f"{zone}_new.webp").convert("RGB"))
    web = np.asarray(Image.open(ZONES_DIR / f"{zone}_web.webp").convert("L"))
    h, w = old.shape[:2]
    regs, order = ruins.regions()[zone], ruins.tasks(zone)
    dmg = ruins.damage(old, new, tone)
    own = ruins.owners(regs, order, h, w)
    inside = np.zeros((h, w), bool)
    for t in order:
        inside |= own[t][0] <= 1
    bad, lines = [], []
    dx, dy = shift(ruins.lum(old.astype(np.float32)), ruins.lum(new.astype(np.float32)), (dmg < .1).astype(np.float32))
    ok = np.hypot(dx, dy) <= 1.5
    lines.append(f"  ракурс: сдвиг {dx:+.2f}, {dy:+.2f} px {'' if ok else '— БОЛЬШЕ 1,5'}")
    if not ok:
        bad.append("ракурс")
    for t in order:
        mine = (own[t][0] <= 1) & (own[t][1] > .5)
        part = float(dmg[mine].mean()) if mine.any() else 0.0
        ok = part >= .06
        lines.append(f"  {t}: поломано {part * 100:.0f} % куска {'' if ok else '— МЕНЬШЕ 6 %'}")
        if not ok:
            bad.append(t)
    out = float((dmg[~inside] > .5).sum()) / (w * h)
    ok = out <= .015
    lines.append(f"  вне кусков: {out * 100:.2f} % картинки {'' if ok else '— БОЛЬШЕ 1,5 %'}")
    if not ok:
        bad.append("вне кусков")
    print(f"{zone}: {'в порядке' if not bad else 'НЕ СОШЛОСЬ: ' + ', '.join(bad)}")
    print("\n".join(lines))
    # Лист с кусками: картинка «до» с паутиной, эллипсы ремонтов, красным — поломка вне кусков и в чужих кусках.
    shown = ruins.compose(old, new, web, regs, order, [], tone).astype(np.float32)
    red = (dmg > .5) & ~inside
    shown[red] = shown[red] * .35 + np.array([255, 40, 40]) * .65
    sheet = Image.fromarray(shown.astype(np.uint8))
    d = ImageDraw.Draw(sheet)
    for i, t in enumerate(order):
        for q in [regs[t], *regs[t].get("also", [])]:
            d.ellipse([(q["x"] - q["rx"]) * w, (q["y"] - q["ry"]) * h, (q["x"] + q["rx"]) * w, (q["y"] + q["ry"]) * h], outline=(255, 226, 160), width=2)
            d.text((q["x"] * w - 4, q["y"] * h - 6), str(i + 1), fill=(255, 255, 255))
    steps = [Image.fromarray(ruins.compose(old, new, web, regs, order, order[:n], tone)) for n in range(len(order) + 1)]
    return not bad, sheet, steps


if __name__ == "__main__":
    ruined = json.loads((ROOT / "src/config/zone-ruined.json").read_text())
    if not ruined:
        print("Разрушенных мест нет: src/config/zone-ruined.json пуст, все места идут по-старому.")
        sys.exit(0)
    good, masks, rows = True, [], []
    for z, cfg in ruined.items():
        ok, sheet, steps = check(z, cfg["tone"])
        good &= ok
        masks.append(sheet.resize((512, 512), Image.LANCZOS))
        rows.append([s.resize((256, 256), Image.LANCZOS) for s in steps])
    CHECKS.mkdir(parents=True, exist_ok=True)
    m = Image.new("RGB", (len(masks) * 520 - 8, 512), "black")
    for i, s in enumerate(masks):
        m.paste(s, (i * 520, 0))
    m.save(CHECKS / "zones_masks.jpg", quality=86)
    cols = max(len(r) for r in rows)
    r = Image.new("RGB", (cols * 260 - 4, len(rows) * 260 - 4), "black")
    for y, row in enumerate(rows):
        for x, s in enumerate(row):
            r.paste(s, (x * 260, y * 260))
    r.save(CHECKS / "zones_repairs.jpg", quality=86)
    sys.exit(0 if good else 1)

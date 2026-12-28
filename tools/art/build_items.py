#!/usr/bin/env python3
"""Slice the painted sheets in art/raw/ into the item and UI atlases.

Run:  motion-python tools/art/build_items.py        (needs numpy, scipy, pillow)
      motion-python tools/art/build_items.py --partial   (skip sheets not drawn yet)

Output: public/assets/atlas/{items,ui}.{webp,png,json} and art/checks/*.
Deterministic: same sheets in, same files out. Atlas order = order of the tables below,
filled left to right, top to bottom.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
RAW, ATLAS, CHECKS = ROOT / "art/raw", ROOT / "public/assets/atlas", ROOT / "art/checks"

OUTLINE = (0x4A, 0x33, 0x26)
OUTLINE_PX = 2.0          # outer contour thickness at cell scale
HAZE_ALPHA = 24           # anything fainter is generator haze
JOIN_PX = 10              # detached parts closer than this belong to one object
CELL_COLORS = ("#EAD9BE", "#E0CBAA")


def chain(name, first, last):
    return [f"{name}.{i}" for i in range(first, last + 1)]


# sheet -> (columns, rows, frame names in reading order as they appear on the sheet)
ITEM_SHEETS = {
    "chain_tools": (4, 2, chain("tools", 1, 8)),
    "chain_garden": (4, 2, chain("garden", 1, 8)),
    "chain_kitchen": (4, 2, chain("kitchen", 1, 7)),
    "chain_sea": (4, 2, chain("sea", 1, 8)),
    "chain_textile": (4, 2, chain("textile", 1, 7)),
    "chain_light": (3, 2, chain("light", 1, 6)),
    "chain_valuables": (3, 3, chain("coins", 1, 5) + chain("gems", 1, 4)),
    "generators": (3, 2, ["gen:toolbox", "gen:shed", "gen:stove", "gen:beach", "gen:wardrobe", "gen:pantry"]),
    "props": (4, 2, ["crate", "web", "chest:wood", "chest:gold", "giftbox", "lock", "hand", "sign"]),
}
UI_SHEETS = {
    "ui_icons": (5, 4, ["energy", "coin", "gem", "star", "manor", "storage", "shop", "settings", "book", "calendar",
                        "check", "video", "hammer", "clock", "music", "sound", "tasks", "plus", "close", "back"]),
    # Режим после финала: огонёк маяка, кубок и флажок гонки заказов, розетка за собранную цепочку.
    "ui_icons2": (2, 2, ["lights", "cup", "flag", "rosette"]),
}
# Redrawn single items: these replace the frames of the same name, atlas order does not change.
FIX_SHEETS = {"fixes": (2, 1, ["garden.5", "kitchen.3"])}
# Правки силуэта без перерисовки: отражение, поворот в градусах (по часовой — со знаком минус), масштаб.
# Гвоздь отражён и поставлен почти стоймя: на мелкой клетке его отличают от отвёртки по наклону.
TWEAKS = {"tools.1": {"flip": True, "rot": -30}}
CHAINS = [("tools", 8), ("garden", 8), ("kitchen", 7), ("sea", 8), ("textile", 7), ("light", 6), ("coins", 5), ("gems", 4)]


def find_objects(alpha, expected, rows, sheet):
    """Label map with exactly `expected` objects plus their labels in reading order."""
    mask = alpha >= HAZE_ALPHA
    grown = ndi.distance_transform_edt(~mask) <= JOIN_PX
    labels, n = ndi.label(grown, structure=np.ones((3, 3)))
    labels[~mask] = 0
    ids = np.arange(1, n + 1)
    area = ndi.sum(mask, labels, ids)
    peak = ndi.maximum(alpha, labels, ids)
    ref = np.median(np.sort(area)[-expected:])
    main = [int(i) for i in ids if area[i - 1] >= 0.08 * ref and peak[i - 1] >= 200]
    # Small leftovers: a solid part near an object joins it, a speck or a haze blob goes away.
    dist, near = ndi.distance_transform_edt(~np.isin(labels, main), return_indices=True)
    for i in ids:
        if int(i) in main or area[i - 1] == 0:
            continue
        part = labels == i
        d = np.where(part, dist, np.inf)
        y, x = np.unravel_index(np.argmin(d), d.shape)
        solid = area[i - 1] >= 40 and peak[i - 1] >= 200 and d[y, x] <= 40
        labels[part] = labels[near[0][y, x], near[1][y, x]] if solid else 0
    if len(main) != expected:
        raise SystemExit(f"FAIL {sheet}: found {len(main)} objects, expected {expected}")
    boxes = ndi.find_objects(labels)
    centre = {i: ((boxes[i - 1][0].start + boxes[i - 1][0].stop) / 2, (boxes[i - 1][1].start + boxes[i - 1][1].stop) / 2) for i in main}
    # Rows: split the sorted y centres at the widest gaps.
    by_y = sorted(main, key=lambda i: centre[i][0])
    gaps = np.diff([centre[i][0] for i in by_y])
    cuts = sorted(np.argsort(gaps)[len(gaps) - (rows - 1):] + 1)
    order = [i for row in np.split(np.array(by_y), cuts) for i in sorted(row.tolist(), key=lambda i: centre[i][1])]
    return labels, order, boxes


def resize_rgba(px, size):
    """LANCZOS in premultiplied alpha, so transparent pixels never bleed colour into the edge."""
    f = px.astype(np.float32)
    a = f[..., 3:] / 255
    f[..., :3] *= a
    ch = [np.asarray(Image.fromarray(f[..., k]).resize(size, Image.LANCZOS)) for k in range(4)]
    out = np.stack(ch, -1)
    a = np.clip(out[..., 3:], 0, 255)
    rgb = np.where(a > 0.5, out[..., :3] * 255 / np.maximum(a, 0.5), 0)
    return np.clip(np.concatenate([rgb, a], -1), 0, 255)


def add_outline(cell, width=OUTLINE_PX):
    """Composite a dilated OUTLINE silhouette under the sprite; 4x supersampled for a soft edge."""
    h, w = cell.shape[:2]
    big = np.asarray(Image.fromarray(cell[..., 3].astype(np.float32)).resize((w * 4, h * 4), Image.BICUBIC))
    big = ndi.gaussian_filter(big, 3)  # rounds off pixel-level bumps, keeps the contour smooth
    d = ndi.distance_transform_edt(big < 128) / 4
    ring = np.clip((width - d) * 2 + 0.5, 0, 1).reshape(h, 4, w, 4).mean((1, 3))[..., None]
    a = cell[..., 3:] / 255
    out_a = a + ring * (1 - a)
    rgb = (cell[..., :3] * a + np.array(OUTLINE, np.float32) * ring * (1 - a)) / np.maximum(out_a, 1e-4)
    return np.concatenate([np.where(out_a > 0, rgb, 0), out_a * 255], -1)


def key_web(px):
    """Cobweb: keep only bright threads. Opacity follows brightness, colour is a plain light grey."""
    lum = px[..., :3].astype(np.float32).mean(-1)
    a = np.clip((lum - 110) / 90, 0, 1) * px[..., 3]
    # Threads are ~3 px on the sheet and would fade at cell scale: thicken them by 2 px a side.
    a = np.pad(a, 4)
    a = ndi.gaussian_filter(ndi.grey_dilation(a, footprint=np.hypot(*np.mgrid[-2:3, -2:3]) < 2.5), 0.6)[4:-4, 4:-4]
    out = np.empty_like(px, dtype=np.float32)
    out[..., :3] = np.clip(lum, 225, 255)[..., None]
    out[..., 3] = a
    return out


def cut_sheet(sheet, spec, fit, cell, table, outline=OUTLINE_PX):
    cols, rows, names = spec
    px = np.array(Image.open(RAW / f"{sheet}.png").convert("RGBA"))
    labels, order, boxes = find_objects(px[..., 3], len(names), rows, sheet)
    frames = {}
    for name, i in zip(names, order):
        box = boxes[i - 1]
        crop = px[box].copy()
        crop[labels[box] != i] = 0
        crop[..., 3][crop[..., 3] >= 250] = 255
        tweak = TWEAKS.get(name, {})
        if tweak.get("flip"):
            crop = crop[:, ::-1].copy()
        if tweak.get("rot"):
            crop = np.array(Image.fromarray(crop).rotate(tweak["rot"], Image.BICUBIC, expand=True))
        if name == "web":
            crop = key_web(crop)
        h, w = crop.shape[:2]
        k = fit * tweak.get("scale", 1) / max(w, h)
        size = (max(1, round(w * k)), max(1, round(h * k)))
        out = np.zeros((cell, cell, 4), np.float32)
        x, y = (cell - size[0]) // 2, (cell - size[1]) // 2
        out[y:y + size[1], x:x + size[0]] = resize_rgba(crop, size)
        if name != "web":
            out = add_outline(out, outline)
        frames[name] = Image.fromarray(np.round(out).astype(np.uint8))
        table.append((name, sheet, f"{box[1].start},{box[0].start} {w}x{h}", f"{size[0]}x{size[1]}"))
    return frames


def pack(name, frames, cell, cols, png=True):
    rows = -(-len(frames) // cols)
    atlas = Image.new("RGBA", (cols * cell, rows * cell))
    pos = {}
    for n, (frame, im) in enumerate(frames.items()):
        pos[frame] = [n % cols, n // cols]
        atlas.paste(im, (n % cols * cell, n // cols * cell))
    atlas.save(ATLAS / f"{name}.webp", quality=90, method=6)
    if png:
        atlas.save(ATLAS / f"{name}.png", optimize=True)
    meta = {"image": f"{name}.webp", "fallback": f"{name}.png" if png else f"{name}.webp", "cell": cell, "cols": cols, "rows": rows, "frames": pos}
    (ATLAS / f"{name}.json").write_text(json.dumps(meta, indent=1) + "\n")
    kb = {e: (ATLAS / f"{name}.{e}").stat().st_size / 1024 for e in (("webp", "png") if png else ("webp",))}
    print(f"{name}: {atlas.width}x{atlas.height}, {len(frames)} frames, " + ", ".join(f"{e} {v:.0f} KB" for e, v in kb.items()))


def contact(frames, path, cols, tile=120):
    font = ImageFont.load_default(12)
    rows = -(-len(frames) // cols)
    out = Image.new("RGB", (cols * tile, rows * (tile + 16)), "#FFF8EA")
    d = ImageDraw.Draw(out)
    for n, (name, im) in enumerate(frames.items()):
        c, r = n % cols, n // cols
        x, y = c * tile, r * (tile + 16)
        d.rectangle((x, y, x + tile - 1, y + tile - 1), fill=CELL_COLORS[(c + r) % 2])
        t = im.resize((tile, tile), Image.LANCZOS)
        out.paste(t, (x, y), t)
        d.text((x + 3, y + tile + 1), name, fill="#3B2A1E", font=font)
    out.save(path, quality=85)


def chain_strips(frames):
    s, gap = 44, 8
    size = (8 * (s + gap) + gap, len(CHAINS) * (s + gap) + gap)
    sil, gray = Image.new("RGB", size, "white"), Image.new("RGB", size, "white")
    for r, (name, count) in enumerate(CHAINS):
        for c in range(count):
            im = frames.get(f"{name}.{c + 1}")
            if im is None:
                continue
            xy = (gap + c * (s + gap), gap + r * (s + gap))
            t = im.resize((s, s), Image.LANCZOS)
            sil.paste(Image.new("RGB", (s, s), "#3B2A1E"), xy, t.getchannel("A"))
            cell = Image.new("RGB", (s, s), CELL_COLORS[(c + r) % 2])
            cell.paste(t, (0, 0), t)
            gray.paste(cell.convert("L").convert("RGB"), xy)
    sil.save(CHECKS / "silhouettes.png", optimize=True)
    gray.save(CHECKS / "gray_44.png", optimize=True)


def main():
    partial = "--partial" in sys.argv
    if not RAW.is_dir() or not any(RAW.glob("*.png")):
        sys.exit("Нет исходных листов art/raw: они хранятся только у владельца. Атлас не тронут.")
    ATLAS.mkdir(parents=True, exist_ok=True)
    CHECKS.mkdir(parents=True, exist_ok=True)
    table, items, ui, big = [], {}, {}, {}
    for group, sheets, fit, cell in ((items, ITEM_SHEETS, 144, 160), (items, FIX_SHEETS, 144, 160), (ui, UI_SHEETS, 112, 128)):
        for sheet, spec in sheets.items():
            if partial and not (RAW / f"{sheet}.png").exists():
                print(f"skip {sheet}: not drawn")
                continue
            group.update(cut_sheet(sheet, spec, fit, cell, table))
            # Те же предметы вдвое крупнее: для больших экранов с высокой плотностью пикселей.
            if group is items:
                big.update(cut_sheet(sheet, spec, fit * 2, cell * 2, [], OUTLINE_PX * 2))
    print(f"{'frame':14}{'sheet':18}{'source x,y wxh':22}content")
    for row in table:
        print(f"{row[0]:14}{row[1]:18}{row[2]:22}{row[3]}")
    pack("items", items, 160, 10)
    pack("items2x", big, 320, 10, png=False)
    if ui:
        pack("ui", ui, 128, 5)
    contact({**items, **{f"ui {k}": v for k, v in ui.items()}}, CHECKS / "contact_items.jpg", 10)
    chain_strips(items)


if __name__ == "__main__":
    main()

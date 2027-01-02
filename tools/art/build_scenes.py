#!/usr/bin/env motion-python
"""Zones, portraits and backgrounds: art/raw/*.png -> public/assets/{zones,portraits,bg}/*.webp

Run:  motion-python tools/art/build_scenes.py [zones|portraits|bg]     (ART_RAW=/path/to/raw: sources from another folder)
Needs Python 3.12 with numpy, scipy, pillow, and swiftc on macOS for the double-size backgrounds. Deterministic: every random choice is seeded by name.
Also writes check sheets into art/checks/. A missing source is reported and skipped (exit code 1).

The "before" view of a zone. If art/raw/zone_<z>_old.png exists, it is the ruined picture, drawn in the same camera as
zone_<z>.png, and goes into <z>_old.webp as it is; the cobwebs for it are a separate layer, <z>_web.webp, and the zone is
listed in src/config/zone-ruined.json with the colour fit the game needs. Without that file the old view is neglect(new),
as before. tools/art/ruin_prep.py makes zone_<z>_old.png from a rough draft, tools/art/check_ruins.py checks the masks.
"""
import json
import os
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
RAW, CHECKS, OUT = Path(os.environ.get("ART_RAW", ROOT / "art/raw")), ROOT / "art/checks", ROOT / "public/assets"
RUINED = ROOT / "src/config/zone-ruined.json"
WEB_RGB = (.90, .93, .95)

ZONES = ["porch", "kitchen", "garden", "living", "bedroom", "library", "terrace", "pier", "lighthouse"]
MOODS = {
    "alice": ["surprise", "resolve", "worry"],
    "mark": ["calm", "shy", "worry"],
    "vera": ["joy", "surprise", "sly"],
    "gleb": ["smug", "annoyed", "confused"],
}
ZONE_PX, PORTRAIT_PX = 768, 384
# Места для большого экрана: сцена там до 1200 px, поэтому картинка идёт в размере исходника.
ZONE_HD_PX = 1254

# Webs hanging in the picture corners: (x, y, start angle, sweep, radius), angles clockwise from +x.
CORNER_WEBS = [(0, 0, 0, 90, .30), (1, 0, 90, 90, .27), (0, 1, 270, 90, .20), (1, 1, 180, 90, .22)]

# Webs strung in inner corners of the objects themselves, same units. Placed by eye for each picture:
# after a zone is redrawn, check them in art/checks/zones_before_after.jpg.
OBJECT_WEBS = {
    "porch": [(.875, .20, 90, 90, .12), (.30, .30, 90, 90, .11)],
    "kitchen": [(.75, .25, 90, 90, .10), (.565, .68, 0, 90, .13)],
    "garden": [(.83, .25, 90, 90, .11), (.83, .73, 90, 90, .11)],
    "living": [(.79, .11, 0, 90, .12), (.10, .42, 0, 90, .10)],
    "bedroom": [(.26, .13, 0, 90, .11), (.07, .73, 0, 90, .12)],
    "library": [(.10, .14, 0, 90, .12), (.43, .80, 0, 90, .12)],
    "terrace": [(.50, .20, 90, 90, .13), (.11, .25, 0, 90, .13)],
    "pier": [(.49, .15, 90, 90, .11), (.68, .42, 0, 90, .11)],
    "lighthouse": [(.57, .31, 90, 90, .11), (.345, .53, 0, 90, .09)],
}
OPEN_WATER = {"pier", "lighthouse"}  # nothing to hang a third corner web on

missing: list[str] = []


def rng_for(name):
    return np.random.default_rng(zlib.crc32(name.encode()))


def load(name, mode="RGB"):
    p = RAW / f"{name}.png"
    if not p.exists():
        missing.append(p.name)
        return None
    return Image.open(p).convert(mode)


def noise(rng, h, w, sigma):
    """Smooth noise scaled to 0..1."""
    n = ndi.gaussian_filter(rng.standard_normal((h, w)), sigma, mode="wrap")
    return (n - n.min()) / (n.max() - n.min())


def draw_web(d, rng, x, y, a0, sweep, r, s):
    """One cobweb: radial threads plus arcs that sag towards the centre. Coordinates in px of layer s."""
    n = 7
    ang = np.radians(a0 + sweep * np.arange(n) / (n - 1) + rng.uniform(-3, 3, n))
    lens = r * s * rng.uniform(.78, 1.0, n)
    c = np.array([x * s, y * s])
    dirs = np.stack([np.cos(ang), np.sin(ang)], 1)
    lw = max(2, round(s / 500))
    for u, ln in zip(dirs, lens):
        d.line([tuple(c), tuple(c + u * ln)], fill=215, width=lw)
    for k in np.linspace(.16, .93, 7):
        for i in range(n - 1):
            j = i + 1
            p, q = c + dirs[i] * lens[i] * k, c + dirs[j] * lens[j] * k
            mid = c + ((p + q) / 2 - c) * .80
            t = np.linspace(0, 1, 12)[:, None]
            curve = (1 - t) ** 2 * p + 2 * t * (1 - t) * mid + t ** 2 * q
            d.line([tuple(v) for v in curve], fill=185, width=lw)


def neglect(img, name, sat=.45, bright=.78, lamps=.38, grimy=True, webs=True):
    """The abandoned look of a restored picture, aligned with it pixel for pixel."""
    rng = rng_for(name)
    a = np.asarray(img, np.float32) / 255
    h, w = a.shape[:2]
    # 1. put the lamps out: pull warm highlights down before anything else
    lum = a @ np.array([.299, .587, .114], np.float32)
    warm = np.clip((a[..., 0] - a[..., 2] - .22) / .35, 0, 1) * np.clip((lum - .60) / .25, 0, 1)
    warm = ndi.gaussian_filter(warm, w / 200)[..., None]
    a = a * (1 - lamps * warm)
    # 2. fade the colour, darken, cool down
    lum = (a @ np.array([.299, .587, .114], np.float32))[..., None]
    a = (lum + (a - lum) * sat) * bright
    a = a * np.array([.92, 1.0, 1.07], np.float32)
    # 3. light haze, a little thicker in patches
    haze = (.09 + .10 * noise(rng, h, w, w / 9))[..., None]
    a = a * (1 - haze) + np.array([.56, .62, .67], np.float32) * haze
    # 4. grime: soft irregular dark patches
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grime = np.zeros((h, w), np.float32)
    rough = noise(rng, h, w, w / 60)
    for _ in range(7 if grimy else 0):  # blotches read as smoke on an open sky
        cx, cy = rng.uniform(.06, .94, 2) * (w, h)
        rx, ry = rng.uniform(.06, .14, 2) * w
        blob = np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2))
        grime = np.maximum(grime, blob * np.clip(rough * 2.4 - .55, 0, 1))
    a = a * (1 - .42 * grime[..., None]) + np.array([.15, .15, .13], np.float32) * .16 * grime[..., None]
    # 5. dust: fine light and dark specks
    dust = np.zeros((h, w), np.float32)
    k = int(w * h * .0022)
    dust[rng.integers(0, h, k), rng.integers(0, w, k)] = rng.uniform(-.7, 1, k)
    dust = ndi.gaussian_filter(dust, w / 1100) * 2.2
    a = a + dust[..., None] * .22
    # 6. dark vignette
    rr = np.hypot((xx / w - .5) * 2, (yy / h - .5) * 2)
    a = a * (1 - .50 * np.clip((rr - .55) / .85, 0, 1) ** 1.5)[..., None]
    # 7. cobwebs: picture corners plus two on the objects
    if webs:
        m = web_mask(rng, name, w, h)[..., None]
        a = a * (1 - m) + np.array(WEB_RGB, np.float32) * m
    return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def web_mask(rng, name, w, h):
    """Cobwebs as opacity 0..0.8: picture corners plus two on the objects."""
    s = w * 2
    layer = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(layer)
    for i in [0, 1] if name in OPEN_WATER else [0, 1, int(rng.integers(2, 4))]:
        x, y, a0, sw, r = CORNER_WEBS[i]
        draw_web(d, rng, x, y, a0, sw, r * rng.uniform(.9, 1.1), s)
    for x, y, a0, sw, r in OBJECT_WEBS.get(name, []):
        draw_web(d, rng, x, y, a0, sw, r, s)
    web = layer.resize((w, h), Image.LANCZOS)
    glow = np.asarray(web.filter(ImageFilter.GaussianBlur(2.5)), np.float32) / 255
    web = np.asarray(web, np.float32) / 255
    return np.clip(web * .72 + glow * .30, 0, .80)


def web_layer(name, px):
    """The same cobwebs as a picture of their own: brightness is opacity. For zones with a ruined source."""
    m = web_mask(rng_for(name + "/web"), name, px, px)
    return Image.fromarray((m * 255 + .5).astype(np.uint8))


def with_webs(img, web):
    m = (np.asarray(web.resize(img.size, Image.LANCZOS), np.float32) / 255)[..., None]
    a = np.asarray(img, np.float32) / 255
    return Image.fromarray(((a * (1 - m) + np.array(WEB_RGB, np.float32) * m) * 255 + .5).astype(np.uint8))


def save(img, path, q, **kw):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "WEBP", quality=q, method=6, **kw)
    print(f"{path.relative_to(ROOT)}  {img.width}x{img.height}  {path.stat().st_size / 1024:.0f} KB")


def build_zones():
    import ruins
    rows = []
    ruined = json.loads(RUINED.read_text()) if RUINED.exists() else {}
    for z in ZONES:
        src = load(f"zone_{z}")
        if src is None:
            continue
        side = min(src.size)
        l, t = (src.width - side) // 2, (src.height - side) // 2
        new = src.crop((l, t, l + side, t + side)).resize((ZONE_PX, ZONE_PX), Image.LANCZOS)
        big = src.crop((l, t, l + side, t + side))
        if side != ZONE_HD_PX:
            big = big.resize((ZONE_HD_PX, ZONE_HD_PX), Image.LANCZOS)
        ready = RAW / f"zone_{z}_old.png"
        if ready.exists():
            # A ruined source drawn in the same camera: taken as it is, cropped and scaled exactly like the restored one.
            o = Image.open(ready).convert("RGB")
            if o.size != src.size:
                raise SystemExit(f"{ready.name}: {o.size}, but zone_{z}.png is {src.size}: the two must be drawn in one frame")
            o = o.crop((l, t, l + side, t + side))
            old, old_big = o.resize((ZONE_PX, ZONE_PX), Image.LANCZOS), o if side == ZONE_HD_PX else o.resize((ZONE_HD_PX, ZONE_HD_PX), Image.LANCZOS)
            web = web_layer(z, ZONE_PX)
            save(web, OUT / f"zones/{z}_web.webp", 60)
            save(web_layer(z, ZONE_HD_PX), OUT / f"zones/hd/{z}_web.webp", 60)
            # How the dull colours map onto the bright ones where the drawing is the same: the game brightens a still broken thing with it.
            a, b = np.asarray(old, np.float32), np.asarray(new, np.float32)
            tone, _ = ruins.tone_fit(a, b)
            tone, err = ruins.tone_fit(a, b, ruins.damage(a, b, tone) < .2)
            ruined[z] = {"tone": [round(float(v), 4) for v in tone]}
            print(f"{z}: ruined source {ready.name}, colour fit error {err:.1f}/255")
            shown = with_webs(old, web)
        else:
            old, old_big, shown = neglect(new, z), neglect(big, z), None
            ruined.pop(z, None)
            for stale in (OUT / f"zones/{z}_web.webp", OUT / f"zones/hd/{z}_web.webp"):
                stale.unlink(missing_ok=True)
        save(new, OUT / f"zones/{z}_new.webp", 82)
        save(old, OUT / f"zones/{z}_old.webp", 82)
        save(big, OUT / f"zones/hd/{z}_new.webp", 82)
        save(old_big, OUT / f"zones/hd/{z}_old.webp", 82)
        rows.append([im.resize((375, 375), Image.LANCZOS) for im in (shown or old, new)])
    RUINED.write_text(json.dumps({z: ruined[z] for z in ZONES if z in ruined}, indent=2) + "\n")
    if rows:
        cols = 2 if len(rows) > 4 else 1
        n = -(-len(rows) // cols)
        sheet = Image.new("RGB", (cols * 766 - 8, n * 383 - 8), "black")
        for i, (o, nw) in enumerate(rows):
            x, y = (i // n) * 766, (i % n) * 383
            sheet.paste(o, (x, y))
            sheet.paste(nw, (x + 375, y))
        sheet.save(CHECKS / "zones_before_after.jpg", quality=86)


def split_sheet(img, name):
    """Three busts, left to right, cut out by connected components of alpha."""
    a = np.array(img)
    al = a[..., 3]
    al[al < 24] = 0
    # cores first: a halo may bridge two busts, solid paint does not
    lab, n = ndi.label(al >= 128)
    sizes = np.bincount(lab.ravel())[1:]
    big = sorted(np.argsort(sizes)[::-1][:3] + 1, key=lambda i: ndi.center_of_mass(lab == i)[1])
    if len(big) < 3 or sizes[big[-1] - 1] < .02 * al.size:
        raise SystemExit(f"{name}: expected 3 busts, component sizes {sorted(sizes)[-4:]}")
    # every other pixel goes to the nearest bust, and only if it touches it closely (drops specks)
    seed = np.zeros_like(lab)
    for k, i in enumerate(big, 1):
        seed[lab == i] = k
    dist, idx = ndi.distance_transform_edt(seed == 0, return_indices=True)
    owner = seed[idx[0], idx[1]]
    out = []
    for k in (1, 2, 3):
        m = (owner == k) & (dist <= 4)
        b = a.copy()
        b[..., 3] = np.where(m, al, 0)
        b[..., 3][b[..., 3] >= 250] = 255
        b[b[..., 3] == 0] = 0
        ys, xs = np.nonzero(b[..., 3])
        if xs.min() == 0 or xs.max() == a.shape[1] - 1 or ys.min() == 0:
            print(f"WARNING {name} #{k}: touches the sheet edge, may be cut off")
        out.append(Image.fromarray(b[ys.min():ys.max() + 1, xs.min():xs.max() + 1]))
    return out


def fit_bust(im, scale):
    # premultiplied resize keeps dark fringes away
    im = im.convert("RGBa").resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS).convert("RGBA")
    a = np.array(im)
    a[..., 3][a[..., 3] >= 250] = 255
    im = Image.fromarray(a)
    c = Image.new("RGBA", (PORTRAIT_PX, PORTRAIT_PX), (0, 0, 0, 0))
    c.paste(im, ((PORTRAIT_PX - im.width) // 2, PORTRAIT_PX - im.height))
    return c


def build_portraits():
    sheet = Image.new("RGB", (3 * 260, len(MOODS) * 260), "#E8CFA8")
    done = 0
    for r, (who, moods) in enumerate(MOODS.items()):
        src = load(f"portrait_{who}", "RGBA")
        if src is None:
            continue
        busts = split_sheet(src, who)
        # one scale per person, so that the head does not jump when the mood changes
        scale = min((PORTRAIT_PX - 4) / max(max(b.size) for b in busts), 1.5)
        for c, (mood, b) in enumerate(zip(moods, busts)):
            im = fit_bust(b, scale)
            save(im, OUT / f"portraits/{who}_{mood}.webp", 88, exact=False)
            p = im.resize((250, 250), Image.LANCZOS)
            sheet.paste(p, (c * 260 + 5, r * 260 + 5), p)
            done += 1
    if done:
        sheet.save(CHECKS / "portraits.jpg", quality=86)


def fine(im, name, q=78):
    """Картина вдвое крупнее, <name>2x.webp: для больших экранов с высокой плотностью (src/app.ts, fine)."""
    with tempfile.TemporaryDirectory() as tmp:
        tool, a, b = Path(tmp) / "upscale", Path(tmp) / "a.png", Path(tmp) / "b.png"
        subprocess.run(["swiftc", "-O", str(Path(__file__).with_name("upscale.swift")), "-o", str(tool)], check=True)
        im.convert("RGB").save(a)
        subprocess.run([str(tool), str(a), str(b), "2"], check=True, stdout=subprocess.DEVNULL)
        up = Image.open(b).convert("RGB")
    # Резким остаётся только рисунок. Ровное небо и луч чуть сглаживаем: иначе вместе с краями проступает зерно.
    g = np.asarray(up.convert("L").filter(ImageFilter.GaussianBlur(1.2))).astype(float)
    edge = np.clip((np.hypot(np.gradient(g, axis=1), np.gradient(g, axis=0)) - 1) / 2.5, 0, 1)
    mask = Image.fromarray((edge * 255).astype("uint8")).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
    save(Image.composite(up, up.filter(ImageFilter.GaussianBlur(1.6)), mask), OUT / f"bg/{name}2x.webp", q)


def build_bg():
    coast = load("bg_coast")
    if coast is not None:
        coast = coast.resize((1536, round(coast.height * 1536 / coast.width)), Image.LANCZOS)
        save(coast, OUT / "bg/coast.webp", 86)
        fine(coast, "coast")
    # Боковые картины для больших экранов: усадьба слева, маяк справа. У них общий горизонт:
    # правая нарисована на 5 px ниже, сводим кадрированием.
    for name, out, top in (("bg_side_left", "side_l", 0), ("bg_side_right", "side_r", 5)):
        side = load(name)
        if side is not None:
            side = side.crop((0, top, side.width, top + side.height - 5))
            save(side, OUT / f"bg/{out}.webp", 88)
            fine(side, out)
    # Значок вкладки: фонарь маяка с правой картины, со скруглёнными углами.
    light = load("bg_side_right")
    if light is not None:
        x, y, s = 588, 138, 400
        tile = light.crop((x, y, x + s, y + s)).convert("RGBA")
        for px in (64, 180):
            big = px * 4
            mask = Image.new("L", (big, big), 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 0.22, fill=255)
            icon = tile.resize((px, px), Image.LANCZOS)
            icon.putalpha(mask.resize((px, px), Image.LANCZOS))
            name = "favicon.png" if px == 64 else "apple-touch-icon.png"
            icon.save(ROOT / "public" / name, optimize=True)
            print(f"public/{name}  {px}x{px}")
    night = load("bg_night")
    if night is not None:
        # crop to exact 2:3 around the centre, then scale
        w = min(night.width, night.height * 2 // 3)
        h = w * 3 // 2
        l, t = (night.width - w) // 2, (night.height - h) // 2
        night = night.crop((l, t, l + w, t + h)).resize((1024, 1536), Image.LANCZOS)
        save(night, OUT / "bg/night.webp", 84)
        fine(night, "night")
    # Та же ночь для широкого экрана: вертикальную картину там пришлось бы растянуть и срезать фонарь с лучом.
    wide = load("bg_night_wide")
    if wide is not None:
        wide = wide.resize((1536, 1024), Image.LANCZOS)
        save(wide, OUT / "bg/night_wide.webp", 90)
        fine(wide, "night_wide")


if __name__ == "__main__":
    CHECKS.mkdir(parents=True, exist_ok=True)
    # Without arguments everything is built; "zones", "portraits" or "bg" build only that part.
    parts = {"zones": build_zones, "portraits": build_portraits, "bg": build_bg}
    for name in sys.argv[1:] or list(parts):
        if name not in parts:
            raise SystemExit(f"unknown part {name}: expected {', '.join(parts)}")
        parts[name]()
    if missing:
        print("MISSING sources:", ", ".join(missing))
        sys.exit(1)

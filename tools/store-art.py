from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "store"
FONT = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"


def load(rel):
    return Image.open(ROOT / rel).convert("RGBA")


def cover_fit(im, w, h, ax=0.5, ay=0.5):
    scale = max(w / im.width, h / im.height)
    nw, nh = int(im.width * scale + 0.5), int(im.height * scale + 0.5)
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    left = int((nw - w) * ax)
    top = int((nh - h) * ay)
    return im.crop((left, top, left + w, top + h))


def key_black(im, cut=18):
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if r < cut and g < cut and b < cut:
                px[x, y] = (r, g, b, 0)
    return im


def paste(base, sprite, box):
    sprite = sprite.copy()
    sprite.thumbnail((box[2], box[3]), Image.Resampling.LANCZOS)
    x = box[0] + (box[2] - sprite.width) // 2
    y = box[1] + (box[3] - sprite.height) // 2
    base.alpha_composite(sprite, (x, y))


def title(draw, text, xy, size, fill=(255, 248, 236), stroke=(59, 42, 30)):
    font = ImageFont.truetype(FONT, size)
    draw.text(xy, text, font=font, fill=fill, stroke_width=max(2, size // 18), stroke_fill=stroke, anchor="mm")


def save_png(im, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    im.convert("RGB").save(path, "PNG", optimize=True)


def save_jpg(im, path, q=90):
    path.parent.mkdir(parents=True, exist_ok=True)
    im.convert("RGB").save(path, "JPEG", quality=q, optimize=True)


coast = load("public/assets/bg/coast.webp")
light = load("public/assets/zones/lighthouse_old.webp")
porch = load("public/assets/zones/porch_old.webp")
living = load("public/assets/zones/living_old.webp")
alice = key_black(load("public/assets/portraits/alice_resolve.webp"))
icon_src = load("public/apple-touch-icon.png")

icon = cover_fit(light, 512, 512, 0.5, 0.42)
save_png(icon, OUT / "yandex" / "icon-512.png")

ya_cover = cover_fit(porch, 800, 470, 0.52, 0.42)
save_png(ya_cover, OUT / "yandex" / "cover-800x470.png")
save_jpg(cover_fit(porch, 1560, 520, 0.5, 0.4), OUT / "yandex" / "cover-sets-desktop-1560x520.jpg")
save_png(cover_fit(porch, 1400, 1400, 0.5, 0.45), OUT / "yandex" / "cover-sets-mobile-1400x1400.png")

for name, src, size, ax, ay, title_size, ty in [
    ("landscape-1920x1080", porch, (1920, 1080), 0.52, 0.42, 92, 980),
    ("portrait-800x1200", light, (800, 1200), 0.5, 0.42, 54, 1100),
    ("portrait-900x1200", light, (900, 1200), 0.5, 0.42, 54, 1100),
    ("square-800x800", light, (800, 800), 0.5, 0.4, 52, 730),
]:
    im = cover_fit(src, size[0], size[1], ax, ay)
    shade = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(shade)
    d.rectangle((0, int(size[1] * 0.78), size[0], size[1]), fill=(43, 29, 20, 120))
    im = Image.alpha_composite(im, shade)
    title(ImageDraw.Draw(im), "Lighthouse Manor", (size[0] // 2, ty), title_size)
    save_png(im, OUT / "crazygames" / f"{name}.png")

poki = cover_fit(light, 1080, 1080, 0.5, 0.4)
save_png(poki, OUT / "poki" / "thumbnail-1080.png")
print("store art written")

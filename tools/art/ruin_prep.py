#!/usr/bin/env motion-python
"""Черновик разрушенного места -> art/raw/zone_<место>_old.png, совмещённый с восстановленной картинкой.

Run:  motion-python tools/art/ruin_prep.py porch kitchen garden
Вход: art/raw/zone_<место>.png (после ремонта) и art/raw/zone_<место>_old.draft.png — то же место в том же ракурсе
и в тех же ярких красках, но с поломанными предметами. Черновик не обязан совпадать пиксель в пиксель: скрипт сам
1) совмещает его с картинкой целиком, 2) подгоняет сдвиг и цвет вокруг каждого предмета, 3) переносит поломку только
внутрь куска этого предмета из src/config/zone-regions.json (где куски пересекаются — ближайшему), 4) делает из
результата запущенный вид тем же neglect(), что и раньше, без паутины: паутину сборка кладёт отдельным слоем.
Если исходник уже готов и совпадает сам, скрипт не нужен: положите его как art/raw/zone_<место>_old.png.
Папку исходников можно назвать через ART_RAW. Проверка результата: tools/art/check_ruins.py.
"""
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import build_scenes as bs
import ruins

RAW = Path(os.environ.get("ART_RAW", ruins.ROOT / "art/raw"))


def warp(a, M, t, order=1):
    """a(M·(o − c) + c + t) для каждой точки o = (строка, столбец); c — центр."""
    c = (np.array(a.shape[:2]) - 1) / 2
    off = c + t - M @ c
    if a.ndim == 2:
        return ndi.affine_transform(a, M, off, order=order, mode="nearest")
    return np.stack([ndi.affine_transform(a[..., i], M, off, order=order, mode="nearest") for i in range(a.shape[2])], -1)


def align(src, dst, weight, M, t, iters=40, shift_only=False):
    """Подгонка src к dst методом Лукаса — Канаде с устойчивыми весами: изменившиеся предметы в счёт не идут."""
    h, w = dst.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    cy, cx = (h - 1) / 2, (w - 1) / 2
    oy, ox = (yy - cy) / w, (xx - cx) / w  # в долях ширины: система хорошо обусловлена
    for _ in range(iters):
        W = warp(src, M, t)
        gy, gx = np.gradient(W)
        r = (W - dst).ravel()
        cols = [gy, gx] if shift_only else [gy * oy, gy * ox, gy, gx * oy, gx * ox, gx]
        J = np.stack([c.ravel() for c in cols], 1)
        s = 1.4826 * np.median(np.abs(r[weight.ravel() > 0])) + 1e-6
        u = np.clip(r / (4.685 * s), -1, 1)
        wt = weight.ravel() * (1 - u * u) ** 2
        JW = J * wt[:, None]
        dp = -np.linalg.solve(JW.T @ J + 1e-9 * np.eye(J.shape[1]), JW.T @ r)
        if shift_only:
            t = t + dp
        else:
            M = M + np.array([[dp[0], dp[1]], [dp[3], dp[4]]]) / w
            t = t + np.array([dp[2], dp[5]])
        if np.abs(dp).max() < 1e-3:
            break
    return M, t


def gray(img, px):
    return ruins.lum(np.asarray(img.resize((px, px), Image.LANCZOS), np.float32))


def register(draft, new, weight_of, M=None, t=None, sizes=(160, 320, 640), shift_only=False):
    """Преобразование черновика к картинке; t — в долях стороны."""
    M = np.eye(2) if M is None else M
    t = np.zeros(2) if t is None else t
    for px in sizes:
        a, b = ruins.detail(gray(draft, px), px / 40), ruins.detail(gray(new, px), px / 40)
        M, tp = align(a, b, weight_of(px), M, t * px, shift_only=shift_only)
        t = tp / px
    return M, t


def prep(zone):
    new_p, draft_p = RAW / f"zone_{zone}.png", RAW / f"zone_{zone}_old.draft.png"
    if not new_p.exists() or not draft_p.exists():
        print(f"{zone}: нет {new_p.name} или {draft_p.name}, пропущено")
        return False
    new, draft = Image.open(new_p).convert("RGB"), Image.open(draft_p).convert("RGB")
    side = min(new.size)
    l, tp = (new.width - side) // 2, (new.height - side) // 2
    new = new.crop((l, tp, l + side, tp + side))
    if draft.size != new.size:
        draft = draft.resize(new.size, Image.LANCZOS)
    regs, order = ruins.regions()[zone], ruins.tasks(zone)
    N, D = np.asarray(new, np.float32), np.asarray(draft, np.float32)
    h = w = side
    # 1. Вся картинка: веса ровные, изменившееся отбрасывают сами остатки.
    M, t = register(draft, new, lambda px: np.ones((px, px)))
    print(f"{zone}: общий сдвиг {t[1] * side:+.1f}, {t[0] * side:+.1f} px, масштаб {np.sqrt(abs(np.linalg.det(M))):.4f}")
    report, num, den, cover = [], np.zeros_like(N), np.zeros((h, w, 1), np.float32), np.zeros((h, w), np.float32)
    own = ruins.owners(regs, order, h, w)
    for k in order:
        r = own[k][0]
        # 2. Вокруг предмета: сдвиг по кольцу у края куска, где рисунок должен совпасть.
        ring = lambda px, k=k: (lambda q: ((q > .7) & (q < 1.45)).astype(np.float64))(ruins.rho(regs[k], px, px))
        Mk, tk = register(draft, new, ring, M, t, sizes=(320, 640), shift_only=True)
        Dk = warp(D, Mk, tk * side, order=3)
        # Цвет: по тому же кольцу, по каждому каналу усиление и сдвиг.
        m = (r > .9) & (r < 1.3)
        for c in range(3):
            x, y = Dk[..., c][m].astype(np.float64), N[..., c][m].astype(np.float64)
            ok = np.ones(len(x), bool)
            for _ in range(3):
                g, o = np.polyfit(x[ok], y[ok], 1)
                res = np.abs(g * x + o - y)
                ok = res < max(2.5 * 1.4826 * np.median(res[ok]), 4)
            g = float(np.clip(g, .85, 1.18))
            o = float(np.median(y[ok] - g * x[ok]))
            Dk[..., c] = np.clip(g * Dk[..., c] + o, 0, 255)
        # 3. Поломка — только внутри своего куска; где куски пересекаются, точка идёт ближайшему предмету.
        core = ruins.ramp(r, ruins.CORE_IN, ruins.CORE_OUT)
        a = (core * np.maximum(own[k][1], 1e-4))[..., None]
        num += Dk * a
        den += a
        cover = np.maximum(cover, core)
        report.append(f"{k} {(tk[1] - t[1]) * side:+.1f},{(tk[0] - t[0]) * side:+.1f}")
    out = N * (1 - cover[..., None]) + num / np.maximum(den, 1e-6) * cover[..., None]
    print(f"{zone}: подгонка у предметов, px: " + "; ".join(report))
    bright = Image.fromarray((np.clip(out, 0, 255) + .5).astype(np.uint8))
    tmp = ruins.ROOT / "art/tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    bright.resize((627, 627), Image.LANCZOS).save(tmp / f"ruin_{zone}_bright.jpg", quality=86)  # яркий вид до neglect(): смотреть швы
    old = bs.neglect(bright, zone, webs=False)
    old.save(RAW / f"zone_{zone}_old.png")
    print(f"{zone}: записан {RAW / f'zone_{zone}_old.png'}")
    return True


if __name__ == "__main__":
    zones = sys.argv[1:] or ["porch", "kitchen", "garden"]
    done = [prep(z) for z in zones]
    sys.exit(0 if all(done) else 1)

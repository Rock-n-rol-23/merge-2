"""Общее для разрушенных мест: порядок ремонтов, куски картинки и профили масок — те же числа, что в src/view/ruin.ts.

Место нарисовано дважды в одном ракурсе. Игра открывает восстановленный предмет под маской-эллипсом из
src/config/zone-regions.json, поэтому поломка каждого предмета обязана лежать внутри его эллипса. Там, где эллипсы
пересекаются, точка принадлежит тому предмету, к центру которого она ближе (в долях радиуса): с ним она и чинится.
"""
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
# Внутри куска (доля радиуса эллипса): до HOLD_IN старый предмет держится целиком, к HOLD_OUT сходит на нет.
HOLD_IN, HOLD_OUT = 1.0, 1.175
# Поломка в исходнике: целиком до CORE_IN, к CORE_OUT сходит на нет — с запасом до края куска.
CORE_IN, CORE_OUT = 0.82, 0.98


def regions():
    return json.loads((ROOT / "src/config/zone-regions.json").read_text())


def tasks(zone):
    """Ремонты места по порядку, как в balance.json."""
    b = json.loads((ROOT / "src/config/balance.json").read_text())
    for ch in b["chapters"]:
        for z in ch["zones"]:
            if z["id"] == zone:
                return [t[0] for t in z["tasks"]]
    raise SystemExit(f"нет места {zone} в balance.json")


def rho(reg, h, w, near=False):
    """Расстояние до центра куска в долях его радиуса; у пары (два горшка) — до ближайшего.
    near — то же расстояние с поправкой на размер куска: маленький предмет на большом (горшок у ступеней) главнее."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (xx + .5) / w, (yy + .5) / h
    out, e = np.full((h, w), np.inf, np.float32), np.full((h, w), np.inf, np.float32)
    for q in [reg, *reg.get("also", [])]:
        r = np.hypot((u - q["x"]) / q["rx"], (v - q["y"]) / q["ry"])
        e = np.where(r < out, r * (q["rx"] * q["ry"]) ** .25, e)
        out = np.minimum(out, r)
    return (out, e) if near else out


def ramp(r, a, b):
    """1 до a, 0 после b, между ними плавно."""
    t = np.clip((b - r) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


OWN = 0.04  # ширина перехода между соседними кусками


def owners(regs, order, h, w):
    """Для каждого ремонта: (расстояние в долях радиуса, доля точки, которая принадлежит ему, а не соседям)."""
    r = {t: rho(regs[t], h, w, True) for t in order}
    out = {}
    for t in order:
        own = ramp(r[t][0], HOLD_IN, HOLD_OUT)
        for u in order:
            if u != t:
                d = np.clip((r[u][1] - r[t][1] + OWN) / (2 * OWN), 0, 1)
                own = own * (1 - ramp(r[u][0], HOLD_IN, HOLD_OUT) * (1 - d * d * (3 - 2 * d)))
        out[t] = (r[t][0], own)
    return out


def lum(a):
    return a @ np.array([.299, .587, .114], np.float32)


def tone_fit(old, new, keep=None):
    """Цвет «до» → цвет «после»: линейная подгонка 3×4 по пикселям, где рисунок совпадает. Возвращает (12 чисел, ошибка)."""
    o, n = old.reshape(-1, 3).astype(np.float64), new.reshape(-1, 3).astype(np.float64)
    ok = np.ones(len(o), bool) if keep is None else keep.reshape(-1).copy()
    A = np.c_[o, np.ones(len(o))]
    M = None
    for _ in range(4):
        M = np.linalg.lstsq(A[ok], n[ok], rcond=None)[0]
        res = np.abs(A @ M - n).max(1)
        cut = max(2.5 * np.median(res[ok]) * 1.4826, 6.0)
        ok = res < cut
        if keep is not None:
            ok &= keep.reshape(-1)
    return M.T.reshape(-1), float(np.median(res[ok]))


def tone_apply(m, a):
    m = np.asarray(m, np.float32).reshape(3, 4)
    return np.clip(a.astype(np.float32) @ m[:, :3].T + m[:, 3], 0, 255)


def detail(g, s):
    """Рисунок без тона: яркость минус местная средняя, в долях местного разброса."""
    from scipy import ndimage as ndi
    m = ndi.gaussian_filter(g, s)
    return (g - m) / (np.sqrt(ndi.gaussian_filter((g - m) ** 2, s)) + 6)


def damage(old, new, tone=None):
    """Где рисунок «до» отличается от «после» не цветом, а формой: 0..1. Потускнение, грязь, пыль и нити не в счёт."""
    from scipy import ndimage as ndi
    w = old.shape[1]
    a, b = lum(old.astype(np.float32)), lum(new.astype(np.float32))
    d = np.abs(detail(a, w / 96) - detail(b, w / 96))
    d = ndi.uniform_filter(d, max(3, round(w / 64)))
    return np.clip((d - .42) / .3, 0, 1)


# Свет вокруг отремонтированного, как у остальных мест: целиком до LIGHT_IN долей радиуса, к краю куска сходит на нет.
LIGHT_IN = 0.646
WARM = [0, 0.14, 0.29, 0.44, 0.59, 0.75]  # WARM_RUIN в src/view/manor.ts
WEB = [1, 0.55, 0.25, 0]
WEB_RGB = np.array([.90, .93, .95], np.float32) * 255


def tone_back(m, a):
    """Цвет «после» → цвет «до»: обратное к tone_apply."""
    m = np.asarray(m, np.float64).reshape(3, 4)
    inv = np.linalg.inv(m[:, :3])
    return np.clip((a.astype(np.float64) - m[:, 3]) @ inv.T, 0, 255).astype(np.float32)


def compose(old, new, web, regs, order, done, tone):
    """Картинка места после ремонтов done — та же формула, что в src/view/ruin.ts (compose)."""
    h, w = old.shape[:2]
    n, total = len(done), len(order)
    k = 1.0 if n >= total else WARM[min(n, len(WARM) - 1)]
    light, fresh, held = (np.zeros((h, w), np.float32) for _ in range(3))
    for t, (r, own) in owners(regs, order, h, w).items():
        if t in done:
            fresh = np.maximum(fresh, own)
            light = np.maximum(light, np.clip((HOLD_OUT - r) / (HOLD_OUT - LIGHT_IN), 0, 1))
        else:
            held = np.maximum(held, own)
    a = (k + (1 - k) * light)[..., None]
    o, nw = old.astype(np.float32), new.astype(np.float32)
    # тусклый вид: «до», а на починенном — тот же рисунок «после» в красках «до»; яркий: «после», а на сломанном — «до» в красках «после»
    dull = o * (1 - fresh[..., None]) + tone_back(tone, nw) * fresh[..., None]
    bright = nw * (1 - held[..., None]) + tone_apply(tone, o) * held[..., None]
    out = dull + a * (bright - dull)
    wa = (web.astype(np.float32) / 255 * WEB[min(n, len(WEB) - 1)] * (1 - fresh))[..., None]
    out = out + wa * (WEB_RGB - out)
    return np.clip(out + .5, 0, 255).astype(np.uint8)

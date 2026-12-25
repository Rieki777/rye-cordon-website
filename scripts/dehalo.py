# Takes the white paper out of the living ground's sprites: the glow around each
# plant, the panes of white in the airships' rigging, and stray scraps.
#   python scripts/dehalo.py <folder with the old sheets> <folder for the new>
# The old sheets (food-forest-v2, airships, village, zep1 to zep6) left the site once these stood in; git history has them.
# The avocado and coconut cells were then cleared of their neighbour's leaves by hand (label at alpha 0.24, keep the largest).
# How: white is turned back into transparency ("colour to alpha") only where the
# white outside can reach, so pale petals and cream hulls keep their paint.
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent.parent
FULL = np.ones((3, 3))


def rects():
    """each plant's cell in the atlas, as forest.ts has it"""
    src = (HERE / "client/src/components/living/forest.ts").read_text(encoding="utf8")
    body = src[src.index("export const PLANTS") : src.index("export const LAYERS")] if src.index("export const PLANTS") < src.index("export const LAYERS") else src[src.index("export const PLANTS") :]
    return {m[1]: tuple(map(int, m[2].split(","))) for m in re.finditer(r'id: "([a-z-]+)"[^}]*?rect: \[([\d, ]+)\]', body)}


def clear_white(rgba, inner=None, inner_min=0.985, inner_area=14, soft=0.42, depth=None, sat_max=0.13, floor=0.0):
    """rgba: float array 0..1. White reached from outside becomes clear, at most `depth` pixels in when it is given.
    `inner` also opens closed panes of white inside that mask. `floor` leaves that much of the white: a mist, for pale petals."""
    rgb, a = rgba[..., :3].copy(), rgba[..., 3].copy()
    low = rgb.min(-1)
    sat = rgb.max(-1) - low
    pale = (low > 0.62) & (sat < sat_max)
    out = a < 0.04
    grow = lambda seeds: nd.binary_propagation(seeds, FULL, mask=out | pale) if depth is None else nd.binary_dilation(seeds, FULL, iterations=depth, mask=out | pale)
    reach = grow(out)
    if inner is not None:
        pane = (low >= inner_min) & (a > 0.5) & inner
        lab, n = nd.label(pane, FULL)
        if n:
            size = nd.sum(pane, lab, range(1, n + 1))
            reach |= nd.binary_propagation(np.isin(lab, 1 + np.flatnonzero(size >= inner_area)), FULL, mask=pale & inner)
    # a soft border between what is cleared and what is left, so no hard step shows in a wash of colour
    edge = np.clip(nd.gaussian_filter(nd.binary_dilation(reach, FULL, iterations=2).astype(np.float32), 1.1) * 1.35, 0, 1)
    # how much paint is in the pixel: none in white, all of it once its darkest channel has dropped by `soft`
    paint = np.clip((1 - low) / soft, floor, 1)
    k = 1 - edge * (1 - paint)
    # the colour the paint had before it was laid on white
    un = (rgb - (1 - k)[..., None]) / np.maximum(k, 1e-3)[..., None]
    rgb = np.where((k > 0.02)[..., None], np.clip(un, 0, 1), rgb)
    na = a * k
    rgb[na < 0.012] = 0
    na[na < 0.012] = 0
    return np.dstack([rgb, na])


def drop_scraps(cell, keep=0.02):
    """only the plant itself: small islands that stand apart from it, or that come in from the side, are a neighbour's"""
    lab, n = nd.label(cell[..., 3] > 0.10, FULL)
    if n < 2:
        return cell
    size = nd.sum(np.ones(lab.shape), lab, range(1, n + 1))
    body = 1 + int(np.argmax(size))
    near = nd.binary_dilation(lab == body, FULL, iterations=7)
    for i in range(1, n + 1):
        me = lab == i
        if i == body or size[i - 1] >= size.max() * keep:
            continue
        cols = np.flatnonzero(me.any(0))
        if cols[0] <= 14 or cols[-1] >= me.shape[1] - 15 or not (near & me).any():
            cell[nd.binary_dilation(me, FULL, iterations=2) & ~(lab == body)] = 0
    return cell


def under(arr, mask, paper=(0.976, 0.945, 0.872)):
    """lay cream canvas under a hull that lost its pale paint to an old cut-out"""
    a = arr[..., 3]
    solid = nd.binary_fill_holes(nd.binary_closing(a > 0.2, FULL, iterations=3))
    m = nd.gaussian_filter((mask & solid).astype(np.float32), 0.7)
    # a little unevenness, like a wash
    rng = np.random.default_rng(4)
    wash = nd.gaussian_filter(rng.normal(size=a.shape), 9)
    wash = wash / (np.abs(wash).max() + 1e-6) * 0.035
    base = np.clip(np.array(paper)[None, None] + wash[..., None], 0, 1)
    na = a + (1 - a) * m
    rgb = (arr[..., :3] * a[..., None] + base * ((1 - a) * m)[..., None]) / np.maximum(na, 1e-3)[..., None]
    return np.dstack([rgb, na])


def ellipse(shape, cx, cy, rx, ry, turn=0.0):
    y, x = np.mgrid[: shape[0], : shape[1]]
    c, s = np.cos(turn), np.sin(turn)
    u, v = (x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1


def capsule(shape, x0, y0, x1, y1, r):
    y, x = np.mgrid[: shape[0], : shape[1]]
    dx, dy = x1 - x0, y1 - y0
    t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
    return (x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2 <= r * r


def triangle(shape, a, b, c):
    y, x = np.mgrid[: shape[0], : shape[1]]
    side = lambda p, q: (x - p[0]) * (q[1] - p[1]) - (y - p[1]) * (q[0] - p[0])
    d = [side(a, b), side(b, c), side(c, a)]
    return ((d[0] >= 0) & (d[1] >= 0) & (d[2] >= 0)) | ((d[0] <= 0) & (d[1] <= 0) & (d[2] <= 0))


load = lambda p: np.asarray(Image.open(p).convert("RGBA")).astype(np.float32) / 255


def picture(arr):
    return Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def shrink(arr, size):
    """resize with the colour weighted by its alpha, so clear pixels never darken an edge"""
    pre = arr.astype(np.float32).copy()
    pre[..., :3] *= pre[..., 3:]
    ch = [np.asarray(Image.fromarray(pre[..., i], "F").resize(size, Image.LANCZOS)) for i in range(4)]
    a = np.clip(ch[3], 0, 1)
    rgb = np.dstack(ch[:3]) / np.maximum(a, 1e-3)[..., None]
    rgb[a < 0.01] = 0
    return np.nan_to_num(np.dstack([rgb, a]))


def save(arr, path, webp=82, avif=58):
    im = picture(arr)
    im.save(path.with_suffix(".webp"), quality=webp, method=6, alpha_quality=85)
    im.save(path.with_suffix(".avif"), quality=avif, speed=4)


# plants with white petals: the glow around them goes, and the white between their leaves thins to a mist
PETALS = {"clover", "strawberry", "polebean"}
# cream all the way through: only the glow goes
CREAM = {"oyster"}


def plants(src, dst):
    sheet = load(src / "food-forest-v2.webp")
    out = np.zeros_like(sheet)
    for pid, (x, y, w, h) in rects().items():
        cell = sheet[y : y + h, x : x + w].copy()
        if pid in CREAM | PETALS:
            cell = clear_white(cell, soft=0.24, depth=5)
            if pid in PETALS:
                cell = clear_white(cell, np.ones(cell.shape[:2], bool), 0.86, 16, floor=0.42)
        else:
            cell = clear_white(cell, np.ones(cell.shape[:2], bool), 0.86, 16)
        out[y : y + h, x : x + w] = drop_scraps(cell)
    # without the white behind it the paint reads a little paler on the bright meadow: give it back some depth
    lum = (out[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    out[..., :3] = np.clip((lum + (out[..., :3] - lum) * 1.22) * 0.95, 0, 1)
    save(out, dst / "food-forest-v3")
    h, w = load(src / "food-forest-v2-sm.webp").shape[:2]
    save(shrink(out, (w, h)), dst / "food-forest-v3-sm")


def fleet(src, dst):
    """the seven small airships: the white line around them goes, and their hulls are whole again"""
    s = load(src / "airships.webp")
    k = s.shape[1] / 2576  # measured on a 2576 wide view
    sh = s.shape[:2]
    e = lambda cx, cy, rx, ry, t=0.0: ellipse(sh, cx * k, cy * k, rx * k, ry * k, t)
    hulls = e(97, 53, 93, 50) | capsule(sh, 236 * k, 107 * k, 480 * k, 26 * k, 21 * k) | capsule(sh, 364 * k, 180 * k, 598 * k, 62 * k, 25 * k)
    hulls |= e(757, 93, 72, 72) | e(1180, 70, 245, 62, -0.06) | e(1145, 128, 54, 42) | e(1722, 100, 262, 82) | e(2065, 75, 53, 47) | e(2325, 64, 95, 52) | e(2447, 70, 68, 40) | e(2408, 95, 22, 50)
    out = clear_white(s, depth=4, soft=0.36)
    out = under(out, hulls)
    save(out, dst / "airships-2")


def films(src, dst):
    """the six film airships: the panes of white between their ropes open up, and the first one's torn hull is mended"""
    for i in range(1, 7):
        z = load(src / f"zep{i}.webp")
        h, w = z.shape[:2]
        y = np.mgrid[:h, :w][0] / h
        m = np.ones((h, w), bool)
        k = w / 500
        if i == 1:
            z = under(z, ellipse((h, w), 243 * k, 64 * k, 72 * k, 29 * k), (0.985, 0.962, 0.905))
            m = y > 0.47
        elif i == 2:
            m = y > 0.6
        elif i == 3:
            m = y > 0.3
        elif i == 5:
            for cx, cy, r, top in ((50, 72, 48, 50), (154, 66, 63, 62), (254, 68, 40, 42)):
                m &= ~ellipse((h, w), cx * k, cy * k, r * k, top * k)
        elif i == 6:
            m = (y > 0.24) & ~triangle((h, w), (360 * k, 62 * k), (486 * k, 172 * k), (380 * k, 182 * k))
        save(clear_white(z, m, 0.978, 30, depth=2), dst / f"zep{i}-2")


def village(src, dst):
    """the buildings are clean but for the white behind the treehouse's branches and the market's posts"""
    v = load(src / "village.webp")
    save(clear_white(v, np.ones(v.shape[:2], bool), 0.985, 60, depth=1), dst / "village-2")


if __name__ == "__main__":
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    dst.mkdir(parents=True, exist_ok=True)
    for job in (plants, fleet, films, village):
        if len(sys.argv) < 4 or job.__name__ in sys.argv[3:]:
            job(src, dst)
            print(job.__name__, "done")

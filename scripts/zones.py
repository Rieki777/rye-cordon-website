"""
Build a zone mask for each scroll painting: where airships fly, where plants
grow, where water and soil are. Output: client/public/images/paintings/<id>-zones.png,
180px wide, flat colors (see ZONE below). The site reads these to decide what a
tap does. New paintings can ship a hand-painted mask in the same colors instead.

  python scripts/zones.py

Note: since the luminous paintings (PAINT_V lum1) the shipped masks were
painted from each painting's own colors, band by band, and are finer than
this script makes. Running it overwrites them; only do that for a new painting.
"""
import colorsys
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "client/public/images/paintings"
ZONE = {"sky": (0, 0, 255), "meadow": (0, 255, 0), "water": (0, 255, 255), "soil": (128, 64, 0), "blocked": (0, 0, 0)}
# per painting: sky always above `sky`, open water/sky band until `band`, soil from `soil`
CUTS = {
    "coastal": {"sky": 0.16, "band": 0.265, "soil": 0.70},
    "golden": {"sky": 0.25, "band": 0.30, "soil": 0.70},
    "cascadia": {"sky": 0.16, "band": 0.25, "soil": 0.68},
}
W = 180


def classify(rgb, v, c):
    r, g, b = (x / 255 for x in rgb)
    h, s, val = colorsys.rgb_to_hsv(r, g, b)
    hue = h * 360
    green = 55 <= hue <= 170 and s > 0.18 and val < 0.92
    watery = 165 <= hue <= 230 and s > 0.22 and val > 0.3
    if v < c["sky"]:
        return "sky"
    if v < c["band"]:
        # hillsides and trees are land; the sea, sun and sky between them are sky
        return "meadow" if green or (val < 0.45) else "sky"
    if watery:
        return "water"
    if v >= c["soil"]:
        return "soil"
    return "meadow"


for pid, c in CUTS.items():
    src = Image.open(ROOT / f"{pid}-mobile.webp").convert("RGB")
    H = round(src.height * W / src.width)
    small = src.resize((W, H), Image.LANCZOS)
    names = list(ZONE)
    idx = Image.new("L", (W, H))
    px, out = small.load(), idx.load()
    for y in range(H):
        for x in range(W):
            out[x, y] = names.index(classify(px[x, y], y / H, c))
    idx = idx.filter(ImageFilter.ModeFilter(5))  # smooth speckles into calm regions
    mask = Image.new("RGB", (W, H))
    m, q = mask.load(), idx.load()
    for y in range(H):
        for x in range(W):
            m[x, y] = ZONE[names[q[x, y]]]
    mask.save(ROOT / f"{pid}-zones.png", optimize=True)
    print(pid, mask.size, (ROOT / f"{pid}-zones.png").stat().st_size, "bytes")

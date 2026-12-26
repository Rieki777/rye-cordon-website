"""
Build a zone mask for a painting: where airships fly, where plants grow, where
water and soil are. Output: client/public/images/paintings/<id>-zones.png,
180px wide, as tall as the painting asks, flat colors (see ZONE below). The site
reads these to decide what a tap does.

  python scripts/zones.py redwoods valley village library
  python scripts/zones.py valley --show out.jpg     the mask laid over its painting, to look at

These four are drawn by hand (LAND below): nothing may ever be planted on a
person, an animal, a roof or a book, and only an eye can tell a green roof from
a meadow.

Note on the tall three (coastal, golden, cascadia): since the luminous paintings
(PAINT_V lum1) their shipped masks were painted from each painting's own colors,
band by band, and are finer than this script makes. Naming one of them here
overwrites its mask; only do that for a new painting.
"""
import sys
import colorsys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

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


def by_color(pid, c):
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


# The land of the four shorter paintings, in percent of the width and the height. Whatever is not named is blocked.
# Later shapes lie over earlier ones; a box is "x0-x1 y0-y1", anything else is a line around the place.
LAND = {
    # the light between the trunks and over the river valley is air; the forest floor lies around the stump
    "redwoods": """
        sky     21.5,0 55.5,0 55.5,38 50,39 22,36
        sky     61,8 69,8 74,10 76,14 75,22 74,36 62,38 61,20
        sky     0,69.9 100,69.9 100,71 90,72 76,71.5 60,72.5 50,73.3 38,73.3 26,72.5 10,72.3 0,71.8
        meadow  21.8,38 27,37 33,39.4 40,39.8 50,39.2 54,41.8 62,42 66,39.6 72,38.4 75.6,39.6 75.4,45 72.5,45 71.5,43.6 64.5,43.4 50,43.2 45,42.4 40,42.4 36.6,43.6 31,46 26,46 23,44
        meadow  76,45.6 80,45.8 83,43.8 88,42.8 90.5,44 88.5,48 87,50 80,53.4 77,52.6
        meadow  15,50 20,47.5 26.5,48 26.5,53 23,56 16,56 14,53
        meadow  22,63 26,58.4 32,57.8 34,61.6 49,60 50,57.6 55,58.6 61,59.6 57,62 67.2,63 69,64.4 67.2,68.6 23,68.6 24,65
        blocked 32.4,68.7 32.4,66 35,65 40,65.2 42.6,67 42.4,68.7
        blocked 49.8,65.4 51,63 56,61.9 64,62.2 67.4,65 66,66.2 60,66.6 52,66.3
        meadow  69,60 79,58.5 80,62 75,63.8 71,63
        meadow  80,62.5 90,62 100,64 100,68.6 87.5,68.6 85,65.6
        meadow  38,76.4 50,76.7 66,78 80,78.4 80,81 90,82.4 100,83 100,90.5 92,91 83,88.5 76,85.5 60,84 40,82
        meadow  15,79.5 28,80.5 27,82 33,82.8 50,84.2 61,86.4 63,89 50,89.2 42,89 38,88.3 33,89 24,89 22,86 17,83
        meadow  44,90.8 62,90.2 65,91.5 69,94 66,95 60,92.5 46,92
        blocked 41,84.3 49,85 59,86.3 62,88 50,88.4 41,86.4
        blocked 80,85.6 100,86.6 100,92 92,91.5
        water   43,77.9 52,76.9 54,77.3 50,78 59,78.2 63.5,79 58,80 50,80.5 40,81 35.5,81.3 36.5,82.3 50,83.5 64,84.1 72,84.8 78,86 81,87.5 82,88.8 90,91.5 100,94.5 100,100 87,100 84,95.5 78,97 71,94.3 70,93 66,91 62.5,89.3 63.3,87.8 61.5,86.5 54,84.8 44,83.9 31,82.8 27.5,82 30,81 40,80.2 48,79.9 57,79.3 60,78.7 50,78.3
    """,
    # the greens of the valley between the hedges, the lawns by the great house and the shore
    "valley": """
        sky     0,0 100,0 100,5.2 86,6.2 72,5.4 62,6.6 53,7 40,6.3 25,6 15,6.3 0,5.2
        meadow  56,12.6 64,12 64,15 61,15.6 57,14 54,13
        meadow  30,14 43,14.4 41.5,15 36,15.5 28,14.8
        meadow  50,19.5 58,17.7 58.5,20.7 64,22 58,22.4 49.5,21.2 48,20.3
        meadow  17,22.7 21,20.9 24.4,21.5 22,23.6 14,24.2
        meadow  39,17.9 44,17.5 42,19.2 41.5,20.6 36,20.9
        meadow  50.5,27 54,25.6 59,26.6 60,27.2 54,28.8 50.8,28
        meadow  29,36.2 33,35.9 38,34.5 42,33.1 41,34.2 36,36.1 33,37.9 24,37.5 22,36.5
        meadow  42.8,39 46,36.2 54,33.7 60,34.2 59.5,35.3 56.5,36.6 55.5,38 52.5,39 54,40.8 60,41.8 73,42.5 74,45 69,45.7 62,45.2 66,48.4 58,46.5 48,43.9 43.6,41.4
        meadow  41.6,48 46,48.3 49.4,50.6 49,53 46.4,55.6 40.8,55.6 41.8,52
        meadow  30,66.2 33.8,66.6 36,69.6 44,71.2 45.4,74.6 38,72.6 31,70.4
        blocked 64-67.5 41.7-43.4
        blocked 58.8-62.4 42.2-43.8
        meadow  69,49.9 77,50.2 85,51.7 96,53.3 100,53.9 100,55 88,53.2 78,51.3
        meadow  80,47.9 89,48.4 99,49.5 99,51.5 88,50.6 79,49
        blocked 89.5-93.5 48.5-50.8
        meadow  31,49 39.5,48 42,50 41,52.8 36,53.2 34,54.5 27,54.3 30,52
        blocked 32.8-39.5 48.6-53.2
        meadow  8,55 22,54.7 30,55.8 33,58 28,58 20,57.8 8,58.3
        blocked 10.8-20.8 54.6-59
        meadow  14,64 20,63.6 28,62.9 33,60.5 36,58.7 38,58.8 33,62.8 31,65.5 29.5,68 31,70.5 40,73 46,75 48,77.3 45,79.3 36,79.5 28,78.4 20,78.3 10,79 8,78 7,74 8,72 14,70
        blocked 15-18.4 64.4-66.8
        blocked 18.2-26.2 64.2-70
        blocked 11.2-19.4 67-74
        blocked 9-15.4 72-76
        blocked 17.4-25.6 71.6-77.2
        blocked 26-30.8 73.2-77
        blocked 29-43.8 74.2-81
        blocked 6.6-9.8 75.8-77.8
        meadow  60,76.7 75,77.1 84,77.9 84,79.2 70,78.6 60,78.1
        meadow  54,79.7 62,79 75,79.6 85,80 87,83 92,84 96,87 91,88.6 86,88.5 84,87.3 78,85.8 73,85.4 66,84.7 62,83.5 61.5,81 55,81
        blocked 49-61.4 77-86
        blocked 64-68.4 80-83.4
        blocked 71.2-80.8 80-85
        blocked 81.4-85 80.4-82.8
        blocked 83.8-89.2 83.8-87.4
        blocked 89.6-93.2 83.4-86
        blocked 86.5-95 86.2-89.6
        water   48,10.2 45.5,11.3 52,12 50.5,12.8 45,13.5 43.5,13.9 47,14.6 57,15.5 59.4,16.3 58.6,17.4 47.5,19 42.5,20.2 44,21.3 55,23.3 64,25.3 66.5,27 64,29 55,30.6 44,33.5 36,36.3 33,38.5 33,41 36,43.3 42,46.5 49,48.8 55,50.5 62,52.5 70,54.3 78,57 88,59.5 92,60 100,57.5 100,55.6 88,54 77,51.5 69,49.8 60,47.3 52,45.6 46,43.6 42,40.8 41.8,38.5 45,36 52,34 62,31.5 70,29.5 73,28 72.5,26 68,24.3 58,22.5 50,21.3 47.5,20.3 49,19.3 58,17.8 60.5,16.5 59,15.3 50,14.2 46,13.6 52.5,12.5 53,11.9 48,11.4 52.5,10.3
        water   0,85 4,82 9,80.6 14,80 22,79.8 30,79.6 38,81 46,82 52,83.8 58,85.3 64,85.5 73,86.7 78,88.2 83,90.5 89,92 92,95 95,98 97,100 0,100
    """,
    # the garden rings and their paths, the floor of the food forest, and the living soil under it
    "village": """
        sky     30,0 67,0 66.5,2.5 71,4.5 67,7 66,10 59,10.5 59.5,4.5 50,4.2 50,1.8 38,1.5 33,.6
        sky     49,37.5 57,37.5 58,40 52,42.5 47.5,46 44,50 48,53 51,56 54,57.5 54,62 50.5,62.5 50,57 43,52 38,51 36,48 44,47 46,43 44,41 50,40
        meadow  35,18 45,16.7 47,15.2 58,13.8 66,13.6 65,15.6 72,18 74,19.8 69,21.6 69.5,25 72,27.4 74,30 73,32.6 68,33.4 60,33.6 56,35.8 47,35.8 40,33.4 30,31 26,28 25.6,25 31,23.2 37,21.8
        meadow  22.5,69.8 25,69 34,68 50,69 60,68.6 70,68.6 79.5,69.4 79.5,71.2 70,72.1 50,72.3 30,72.1 23,71.4
        soil    0,76 6,75.5 13,73.2 20,73.2 28,73 80,73 88,74.5 100,76 100,100 0,100
    """,
    # the glade under the first trees, the stone circle, the flowers around it, and the grass by the stream
    "library": """
        sky     46,9 54,9.5 58,11.4 61,13 60,18 60,24 56,26 47,26 45,22 44,16 43,12
        sky     17,35 20,34 27,33 31,36 43,37 43,44 33,45 26,45 18,44
        sky     29,67.6 38,65.8 46,66 42,70 37,72 36,75 30,75 31.5,71
        meadow  45.6,28.4 48,27.4 50,26.2 56,25.7 60,26.4 62,27.6 58,29 55.6,31.2 41,31.6 34,30.8 26,28.6 33,28.2 38,29.9 46.8,29.8
        meadow  35.8,49.5 41,49 45.4,51.4 46.8,54.4 39.8,54.3 38.6,52
        meadow  79,52 86,50.4 87.4,53 86,55.5 80,56.2
        meadow  19,46.2 25,47 34,46.5 41,46.6 36,49 37,50 33,49.4 26,49 20,48.4
        meadow  21,56.6 27,55.6 36,54.9 48,55 48,56.6 54,57.4 60,57.2 63,57.8 74,57.9 73,58.7 66,59.5 59,60.2 59,65 41.5,65 41.6,60 35,59.2 27,58.5 22,57.6
        meadow  15,60.2 26,60.4 36,62.2 40.8,63.2 40.8,64.8 14,64.8
        meadow  60.5,63.2 70,62 80,60.6 86,62 86,64.6 60.5,65
        meadow  9,76.6 22,75.6 30,76.6 34,78.4 28,79.4 20,79.5 12,78.6
        meadow  34,76.3 38,75.2 50,77 73,75 73,77.4 51,79 50.2,80 50.2,82.4 61,84.2 67,84.4 67,85.4 81,88.4 88,86.2 97,83.8 100,84 100,87.5 92,89.5 84,91 79,90 74,90.3 73,88 68,86.5 60,86.5 58,84.5 52,84.5 48,83.2 42,82.3 40,80 41,78.6 36,77.5
        blocked 39.6-61 75-77.9
        meadow  0,86 10,84.6 15,85.4 18,87 21,91.6 24,95 30,99 30,100 0,100
        water   25,75.5 31,76 34,78 35,79.5 41,79 38,80.5 33,82.5 39,84.5 50,86 54,88 60,89 61,91 74,91.5 76,92.5 86,94 90,97 100,98.5 100,100 31,100 27,95 36,94 38,91 36,89 29,88.7 22,90 20,87.5 18,86 14,83.5 17,81.2 27,81 30,79 28,77
        blocked 21.5,92 25,90 34,90 38,93 33,95 24,94
        blocked 24,85.4 27,85 30,86.2 29,87.2 25,87
    """,
}


def by_hand(pid):
    src = Image.open(ROOT / f"{pid}-full.webp")
    H = round(src.height * W / src.width)
    k = 8  # drawn large, so a cell takes the zone at its middle
    big = Image.new("RGB", (W * k, H * k), ZONE["blocked"])
    pen = ImageDraw.Draw(big)
    at = lambda x, y: (float(x) / 100 * W * k, float(y) / 100 * H * k)
    for line in LAND[pid].strip().splitlines():
        zone, *spots = line.split()
        if "," in spots[0]:
            pen.polygon([at(*p.split(",")) for p in spots], fill=ZONE[zone])
        else:
            (x0, x1), (y0, y1) = (p.split("-") for p in spots)
            pen.rectangle([at(x0, y0), at(x1, y1)], fill=ZONE[zone])
    mask = Image.new("RGB", (W, H))
    m, b = mask.load(), big.load()
    for y in range(H):
        for x in range(W):
            m[x, y] = b[x * k + k // 2, y * k + k // 2]
    mask.save(ROOT / f"{pid}-zones.png", optimize=True)
    print(pid, mask.size, (ROOT / f"{pid}-zones.png").stat().st_size, "bytes")


ids = [a for a in sys.argv[1:] if a in {**CUTS, **LAND}]
if not ids:
    sys.exit("Which painting? " + " ".join([*LAND, *CUTS]))
for pid in ids:
    by_hand(pid) if pid in LAND else by_color(pid, CUTS[pid])
if "--show" in sys.argv:
    src = Image.open(ROOT / f"{ids[0]}-full.webp").convert("RGB")
    land = Image.open(ROOT / f"{ids[0]}-zones.png").convert("RGB").resize(src.size, Image.NEAREST)
    dark = Image.eval(land.convert("L"), lambda v: 0 if v else 150)
    Image.composite(Image.new("RGB", src.size), Image.blend(src, land, 0.38), dark).save(sys.argv[sys.argv.index("--show") + 1], quality=85)

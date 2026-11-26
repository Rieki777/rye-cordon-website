# Builds the painted map art for Space of Love from the generated sheets:
# cuts each painting out of its sheet, keys the paper to transparent, makes the
# tone families, packs WebP atlases (full and half size) and writes the catalog.
#   python build_atlas.py            build everything
#   python build_atlas.py preview    also write gen/_cut-<sheet>.png previews
import os, sys, colorsys, json
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_IMG = REPO + "/client/public/images/space"
OUT_TS = REPO + "/client/src/components/wedding/map/atlas.ts"
PREVIEW = len(sys.argv) > 1 and sys.argv[1] == "preview"
os.makedirs(OUT_IMG, exist_ok=True)


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def tohex(c):
    return "#" + "".join(f"{max(0, min(255, round(v * 255))):02x}" for v in c)


# ---------------- cutting a sheet ----------------

def load(name):
    return np.asarray(Image.open(f"{HERE}/gen/{name}.png").convert("RGB"), dtype=np.float32) / 255


def paper_of(img, cell):
    """The local paper color: the lightest color nearby, smoothed. Handles cream cards and off-white cells."""
    k = 8
    small = img[::k, ::k]
    win = max(5, int(cell / k * 1.25)) | 1
    out = np.stack([ndi.gaussian_filter(ndi.maximum_filter(ndi.median_filter(small[..., c], 3), size=win), win / 3) for c in range(3)], axis=-1)
    big = np.stack([ndi.zoom(out[..., c], k, order=1) for c in range(3)], axis=-1)
    H, W = img.shape[:2]
    pad = np.ones((H, W, 3), np.float32)
    h, w = min(H, big.shape[0]), min(W, big.shape[1])
    pad[:h, :w] = big[:h, :w]
    return np.clip(pad, 0.5, 1)


def cut(name, cols, rows, solid=True, gain=3.2, grow=9, keep=None, crop=None, hole=1.0, thin=4.5, least=0.1):
    """Returns the paintings of a sheet in reading order, each an RGBA float array."""
    img = load(name)
    if crop:
        H0, W0 = img.shape[:2]
        img = img[int(crop[1] * H0):int(crop[3] * H0), int(crop[0] * W0):int(crop[2] * W0)]
    H, W = img.shape[:2]
    cell = min(W / cols, H / rows)
    norm = np.clip(img / paper_of(img, cell), 0, 1)
    dark = 1 - norm.min(axis=2)
    sat = norm.max(axis=2) - norm.min(axis=2)
    m = (dark > 0.075) | (sat > 0.07)
    # ruled lines between cells are thin: an opening removes them from the search
    core = ndi.binary_opening(m, structure=np.ones((7, 7), bool))
    lab, n = ndi.label(ndi.binary_dilation(core, iterations=grow))
    if n == 0:
        return []
    areas = ndi.sum(core, lab, index=np.arange(1, n + 1))
    want = cols * rows
    order = np.argsort(-areas)
    boxes = ndi.find_objects(lab)

    def sound(i):
        sl = boxes[i]
        hh, ww = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        edge = sl[0].start <= 1 or sl[1].start <= 1 or sl[0].stop >= H - 1 or sl[1].stop >= W - 1
        return not (edge and max(hh, ww) / max(1, min(hh, ww)) > 2.2) and max(hh, ww) / max(1, min(hh, ww)) < thin and max(hh, ww) < 1.3 * max(W / cols, H / rows)

    big = [i + 1 for i in [j for j in order if sound(j)][:want] if areas[i] > least * areas[order[0]]]
    items = []
    for i in big:
        sl = boxes[i - 1]
        cy = (sl[0].start + sl[0].stop) / 2
        cx = (sl[1].start + sl[1].stop) / 2
        items.append((cy, cx, i, sl))
    # into rows, then left to right
    items.sort(key=lambda t: t[0])
    per = max(1, round(len(items) / rows))
    ordered = []
    for r in range(0, len(items), per):
        ordered += sorted(items[r:r + per], key=lambda t: t[1])
    out = []
    for idx, (_, _, i, sl) in enumerate(ordered):
        if keep is not None and idx not in keep:
            out.append(None)
            continue
        y0, y1 = max(0, sl[0].start - 4), min(H, sl[0].stop + 4)
        x0, x1 = max(0, sl[1].start - 4), min(W, sl[1].stop + 4)
        region = lab[y0:y1, x0:x1] == i
        obj = m[y0:y1, x0:x1] & region
        # drop thin strays (a ruled line caught in the region)
        obj = obj & ndi.binary_dilation(ndi.binary_opening(obj, structure=np.ones((3, 3), bool)), iterations=2)
        d = dark[y0:y1, x0:x1]
        key = np.clip(np.maximum(d, sat[y0:y1, x0:x1] * 0.9) * gain, 0, 1) * ndi.gaussian_filter(obj.astype(np.float32), 0.8)
        if solid:
            inside = ndi.binary_fill_holes(ndi.binary_closing(obj, iterations=5))
            inside = ndi.binary_erosion(inside, iterations=2)
            body = ndi.gaussian_filter(inside.astype(np.float32), 1.3)
            if hole < 1:
                # bare paper inside a crown is a gap in the leaves: let the ground show through it
                body = body * (hole + (1 - hole) * np.clip(np.maximum(d, sat[y0:y1, x0:x1]) * 9, 0, 1))
            alpha = np.maximum(body, key)
        else:
            alpha = key
        alpha = np.clip(alpha, 0, 1)
        rgb = norm[y0:y1, x0:x1]
        a3 = np.maximum(alpha, 0.04)[..., None]
        rgb = np.clip((rgb - (1 - a3)) / a3, 0, 1)
        ys, xs = np.where(alpha > 0.03)
        if len(ys) == 0:
            out.append(None)
            continue
        b = (max(0, ys.min() - 2), ys.max() + 3, max(0, xs.min() - 2), xs.max() + 3)
        out.append(np.dstack([rgb, alpha])[b[0]:b[1], b[2]:b[3]])
    if PREVIEW:
        prev = [o for o in out if o is not None]
        if prev:
            hh = max(o.shape[0] for o in prev)
            strip = np.zeros((hh, sum(o.shape[1] + 6 for o in prev), 4), np.float32)
            x = 0
            marks = []
            for o in prev:
                strip[:o.shape[0], x:x + o.shape[1]] = o
                marks.append(x)
                x += o.shape[1] + 6
            im = Image.fromarray((strip * 255).astype(np.uint8), "RGBA")
            bg = Image.new("RGB", im.size, "#cfe0a8")
            bg.paste(im, mask=im.split()[-1])
            from PIL import ImageDraw, ImageFont
            dr = ImageDraw.Draw(bg)
            real = [k for k, o in enumerate(out) if o is not None]
            for k, mx in zip(real, marks):
                dr.text((mx + 4, 2), str(k), fill="black", font=ImageFont.load_default(size=48))
            bg.resize((min(1600, im.width // 3), max(1, round(im.height * min(1600, im.width // 3) / im.width))), Image.LANCZOS).save(f"{HERE}/gen/_cut-{name}.png")
    print(name, "cut", sum(o is not None for o in out), "of", cols * rows)
    return out


# ---------------- color ----------------

def mean_color(spr):
    a = spr[..., 3]
    w = np.where(a > 0.5, a, 0)
    s = w.sum() or 1
    return tuple(float((spr[..., c] * w).sum() / s) for c in range(3))


def hsv(arr):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGB").convert("HSV")
    return np.asarray(im, dtype=np.float32) / 255


def unhsv(arr):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "HSV").convert("RGB")
    return np.asarray(im, dtype=np.float32) / 255


def recolor(spr, target, keep_light=0.0):
    """Shift a painting so its mean color is `target`, keeping its lights and darks."""
    t = colorsys.rgb_to_hsv(*hexrgb(target))
    m = colorsys.rgb_to_hsv(*mean_color(spr))
    h = hsv(spr[..., :3])
    dh = t[0] - m[0]
    out = h.copy()
    out[..., 0] = (h[..., 0] + dh) % 1.0
    out[..., 1] = np.clip(h[..., 1] * (t[1] / max(m[1], 0.05)), 0, 1)
    out[..., 2] = np.clip(h[..., 2] * (t[2] / max(m[2], 0.05)), 0, 1)
    rgb = unhsv(out)
    # one more nudge so the mean lands on the target
    now = mean_color(np.dstack([rgb, spr[..., 3]]))
    rgb = np.clip(rgb + (np.array(hexrgb(target)) - np.array(now)) * 0.85, 0, 1)
    return np.dstack([rgb, spr[..., 3]])


def soften(spr, edge="#6f9a72", shadow=0.2):
    """A needle tree that sits in the painting: a lighter, feathered edge to its branches and a soft shadow cast under it."""
    h, w = spr.shape[:2]
    pad = max(8, w // 14)
    big = np.zeros((h + pad * 2, w + pad * 2, 4), np.float32)
    big[pad:pad + h, pad:pad + w] = spr
    a = big[..., 3]
    # how near each painted pixel is to the outside: 1 at the very edge, 0 well inside
    inner = ndi.gaussian_filter((a > 0.5).astype(np.float32), w / 16)
    rim = np.clip((1 - inner) * 2.2, 0, 1) * (a > 0.05)
    rgb = big[..., :3] * (1 - 0.55 * rim[..., None]) + np.array(hexrgb(edge), np.float32) * (0.55 * rim[..., None])
    # the shadow falls a little down and to the right, as under the leafy crowns of a hedge row
    sh = ndi.gaussian_filter(np.roll(np.roll(a, pad // 2, axis=0), pad // 2, axis=1), w / 30) * shadow
    out_a = a + sh * (1 - a)
    k = np.where(out_a > 0, a / np.maximum(out_a, 1e-4), 0)[..., None]
    out_rgb = rgb * k + np.array(hexrgb("#2f3a26"), np.float32) * (1 - k)
    return np.dstack([out_rgb, out_a])


def lift(spr, gain, green):
    """Brighten a dark painting a little and lean it toward leaf green, without turning its hues."""
    rgb = np.clip(spr[..., :3] ** (1 / gain), 0, 1)
    g = np.array(hexrgb("#4f7a3a"), np.float32)
    lum = rgb.mean(axis=2, keepdims=True)
    rgb = np.clip(rgb * (1 - green) + (g * (0.55 + lum)) * green, 0, 1)
    return np.dstack([rgb, spr[..., 3]])


def fit(spr, size):
    """Scale so the longer side is `size` (even numbers, for the half-size atlas)."""
    h, w = spr.shape[:2]
    k = size / max(h, w)
    nw, nh = max(2, round(w * k / 2) * 2), max(2, round(h * k / 2) * 2)
    im = Image.fromarray((np.clip(spr, 0, 1) * 255).astype(np.uint8), "RGBA")
    # scale color premultiplied, so no dark fringe creeps in from clear pixels
    pm = im.convert("RGBa").resize((nw, nh), Image.LANCZOS).convert("RGBA")
    return pm


# ---------------- packing ----------------

class Atlas:
    def __init__(self, key, width=2048, quality=78):
        self.key, self.width, self.quality = key, width, quality
        self.items = []

    def add(self, sid, im, kind, **meta):
        self.items.append((sid, im, kind, meta))

    def build(self, catalog):
        gap = 4
        x = y = shelf = 0
        placed = []
        for sid, im, kind, meta in sorted(self.items, key=lambda t: -t[1].height):
            if x + im.width > self.width:
                x, y, shelf = 0, y + shelf + gap, 0
            placed.append((sid, im, kind, meta, x, y))
            x += im.width + gap
            shelf = max(shelf, im.height)
        W = self.width
        Ht = y + shelf
        Ht += Ht % 2
        sheet = Image.new("RGBA", (W, Ht), (0, 0, 0, 0))
        for sid, im, kind, meta, px, py in placed:
            sheet.paste(im, (px, py))
            c = mean_color(np.asarray(im, dtype=np.float32) / 255)
            catalog["sprites"][sid] = {"a": self.key, "r": [px, py, im.width, im.height], "k": kind, "c": tohex(c), **meta}
        full = f"{OUT_IMG}/{self.key}.webp"
        sheet.save(full, "WEBP", quality=self.quality, alpha_quality=88, method=6)
        small = sheet.convert("RGBa").resize((W // 2, Ht // 2), Image.LANCZOS).convert("RGBA")
        small.save(f"{OUT_IMG}/{self.key}-sm.webp", "WEBP", quality=self.quality, alpha_quality=88, method=6)
        catalog["atlases"][self.key] = {"w": W, "h": Ht}
        print(f"{self.key}: {W}x{Ht}, {len(placed)} sprites, {os.path.getsize(full) // 1024} KB, small {os.path.getsize(full.replace('.webp', '-sm.webp')) // 1024} KB")


# ---------------- the library ----------------

BIG, MID, SMALL = 256, 144, 120
catalog = {"atlases": {}, "sprites": {}}

crowns = [c for c in cut("crowns-a", 6, 3, hole=0.3) if c is not None]
shrubs = [c for c in cut("shrubs", 6, 3, hole=0.4) if c is not None]
conifers = [c for c in cut("conifers", 6, 3) if c is not None]
bare = [c for c in cut("bare", 6, 3, solid=False, gain=2.6) if c is not None]
blossom = cut("blossom", 6, 3)
autumn = cut("autumn", 6, 3, hole=0.3)

# leaf: the greens of spring and summer
leaf = Atlas("leaf", quality=76)
GREENS = {"fresh": "#8ab45a", "light": "#74a04c", "mid": "#5f8a42", "deep": "#4d7a3c"}
for ti, (tone, col) in enumerate(GREENS.items()):
    for j in range(4):
        leaf.add(f"broad.{tone}.{j}", fit(recolor(crowns[(ti * 4 + j) % len(crowns)], col), BIG), "broad")
    for j in range(4):
        leaf.add(f"shrub.{tone}.{j}", fit(recolor(shrubs[(ti * 4 + j) % len(shrubs)], col), MID), "shrub")
leaf.build(catalog)

# evergreen: conifers, and the dark and gray-green broadleaf trees that keep their leaves
ever = Atlas("evergreen")
for j in range(6):
    ever.add(f"conifer.{j}", fit(soften(lift(conifers[j * 3 % len(conifers)], 1.42 if j % 2 else 1.52, 0.46)), BIG), "conifer")
for tone, col in {"forest": "#3f6a40", "olive": "#7c9662"}.items():
    for j in range(3):
        ever.add(f"broad.{tone}.{j}", fit(recolor(crowns[(16 + j * 5 + (3 if tone == "olive" else 0)) % len(crowns)], col), BIG), "broad")
    for j in range(3):
        ever.add(f"shrub.{tone}.{j}", fit(recolor(shrubs[(j * 5 + (2 if tone == "olive" else 0)) % len(shrubs)], col), MID), "shrub")
# round roofs, for a house or a building that was not asked to be long (they ride in this atlas because every season loads it)
rb = cut("round", 4, 2, crop=(0.03, 0.04, 0.97, 0.96))
RB = ["roundhouse.0", "roundhouse.1", "roundhouse.2", "yurt.0", "roundshed.0", "roundstore.0", "rounddome.0", "roundhen.0"]
assert len(rb) == 8, len(rb)
for nm, spr in zip(RB, rb):
    ever.add(nm, fit(spr, 192), nm.split(".")[0])
ever.build(catalog)

# blossom: crowns in flower, for spring
blo = Atlas("blossom")
for j, s in enumerate(blossom):
    if s is None:
        continue
    row = j // 6
    if row < 2 and j % 6 >= 4:
        continue
    # a crown in flower is found by the color of its blossom, not by the mean of flowers and leaves
    kind, flower = [("white", "#f5f2ea"), ("pink", "#f3c9d6"), ("lilac", "#b49ac9") if j % 6 < 3 else ("yellow", "#e8c43a")][row]
    blo.add(f"blossom.{kind}.{j % 6}", fit(s, BIG if row < 2 else 208), "blossom", c=flower)
blo.build(catalog)

# autumn
aut = Atlas("autumn")
AUT = {"gold": "#d9b446", "amber": "#c9893a", "orange": "#c9693a", "rust": "#b8562f", "red": "#c44a2c"}
rows = [[s for s in autumn[r * 6:(r + 1) * 6] if s is not None] for r in range(3)]
rows[0] = [rows[0][k] for k in (0, 3, 4, 5) if k < len(rows[0])]
for j, s in enumerate(rows[0][:4]):
    aut.add(f"broad.gold.{j}", fit(recolor(s, AUT["gold"]), BIG), "broad")
for j, s in enumerate(rows[1][:6]):
    tone = "amber" if j % 2 == 0 else "orange"
    aut.add(f"broad.{tone}.{j // 2}", fit(recolor(s, AUT[tone]), BIG), "broad")
for j, s in enumerate(rows[2][:6]):
    tone = "rust" if j % 2 == 0 else "red"
    aut.add(f"broad.{tone}.{j // 2}", fit(recolor(s, AUT[tone]), BIG), "broad")
for ti, (tone, col) in enumerate({"gold": "#d9b446", "amber": "#c9893a", "rust": "#b8562f", "straw": "#a89a52"}.items()):
    for j in range(3):
        aut.add(f"shrub.{tone}.{j}", fit(recolor(shrubs[(ti * 3 + j + 5) % len(shrubs)], col), MID), "shrub")
aut.build(catalog)

# winter: bare limbs
win = Atlas("winter", quality=70)
for j in range(6):
    # only the limbs and twigs: the pale wash that was painted behind them showed as a grey disc on a winter ground
    limbs = bare[j * 2 % len(bare)].copy()
    limbs[..., 3] = np.clip((limbs[..., 3] - 0.34) / 0.62, 0, 1)
    win.add(f"bare.{j}", fit(limbs, BIG), "bare")
water0 = cut("water", 3, 2, keep={0, 1, 2})
for j in range(3):
    if water0[j] is None:
        continue
    spr = water0[j].copy()
    g = spr[..., :3].mean(axis=2, keepdims=True)
    ice = np.clip((g + (spr[..., :3] - g) * 0.3) * 0.5 + np.array(hexrgb("#e9f1f2"), np.float32) * 0.56, 0, 1)
    win.add(f"pondice.{j}", fit(np.dstack([ice, spr[..., 3]]), 360), "pondice")
# the plants of the water's edge under frost
edge_cut = cut("water-edge", 6, 3, hole=0.3)
assert len(edge_cut) == 18, len(edge_cut)
for j, spr in enumerate(edge_cut):
    cold = spr.copy()
    gray = cold[..., :3].mean(axis=2, keepdims=True)
    cold[..., :3] = np.clip((gray + (cold[..., :3] - gray) * 0.4) * 0.66 + np.array(hexrgb("#e9eee9"), np.float32) * 0.38, 0, 1)
    win.add(f"edge.winter.{j}", fit(cold, 96), "edge-winter")
win.build(catalog)

# homes: seven looks, each painted from straight above, and the small buildings in the same hand
homes = Atlas("homes", quality=72)
dm = cut("homes-domes", 4, 2, grow=16)
assert len(dm) == 8, len(dm)
for j in range(4):
    homes.add(f"home.ceramic-dome.{j}", fit(dm[j], 232), "home-ceramic-dome")
    homes.add(f"home.dome-cluster.{j}", fit(dm[4 + j], 256), "home-dome-cluster")
er = cut("homes-earth", 4, 3)
assert len(er) == 12, len(er)
for j in range(3):
    homes.add(f"home.earthship.{j}", fit(er[j], 272), "home-earthship")
for j in range(4):
    homes.add(f"home.cob-round.{j}", fit(er[4 + j], 208), "home-cob-round")
for j in range(2):
    homes.add(f"home.bamboo.{j}", fit(er[8 + j], 208), "home-bamboo")
    homes.add(f"home.timber.{j}", fit(er[10 + j], 208), "home-timber")
sb = cut("small-buildings", 4, 2)
ring2 = cut("small-buildings", 4, 2, hole=0.0, keep={0})
sb[0] = ring2[0]
assert len(sb) == 8, len(sb)
for nm, spr, size in zip(["gazebo.0", "bath.0", "sleep.0", "henhouse.1", "goatshed.1", "shed.0", "workshop.0", "greenhouse.0"], sb, [200, 168, 184, 160, 176, 168, 232, 184]):
    homes.add(nm, fit(spr, size), nm.split(".")[0])
ex = cut("extras", 4, 3, thin=6, grow=14)
assert len(ex) == 12, len(ex)
EX = [("mound.0", 200), ("mound.1", 200), ("gate.0", 216), ("gate.1", 216), ("pot.0", 120), ("pot.1", 132), ("sapling.0", 112), ("sapling.1", 112), ("sapling.2", 112), ("stones.0", 132), ("stones.1", 132), ("stones.2", 132)]
for (nm, size), spr in zip(EX, ex):
    homes.add(nm, fit(spr, size), nm.split(".")[0])
homes.build(catalog)

# things: the places
things = Atlas("things", quality=74)
water = cut("water", 3, 2)
for j, nm in enumerate(["pond.0", "pond.1", "pond.2", "garden.0", "garden.1", "reedbed.0"]):
    if water[j] is not None:
        things.add(nm, fit(water[j], 400 if j < 5 else 380), nm.split(".")[0])
b = cut("buildings", 4, 3)
ring = cut("buildings", 4, 3, hole=0.0, keep={11})
b[11] = ring[11]
BN = ["house.0", "house.1", "house.2", "shed.0", "barn.0", "greenhouse.0", "bath.0", "sleep.0", "outhouse.0", "henhouse.0", "goatshed.0", "gazebo.0"]
# the small things first painted in three-quarter view were painted again in strict plan view (the topdown sheet)
REPAINTED = {"well.0", "tank.0", "loghive.0", "loghives.0", "nestbox.0", "gate.0", "henhouse.0", "goatshed.0", "bench.0", "skep.0", "compostheap.0", "stump.0"}
# and the small buildings were painted again, woven, earthen and living-roofed (the small-buildings sheet, in the homes atlas)
REPAINTED |= {"gazebo.0", "bath.0", "sleep.0", "shed.0", "greenhouse.0"}
# and the mound and the gate again, with the pot, the saplings and the stepping stones (the extras sheet, in the homes atlas)
REPAINTED |= {"mound.0"}
for j, nm in enumerate(BN):
    if nm in REPAINTED:
        continue
    if j < len(b) and b[j] is not None:
        things.add(nm, fit(b[j], 224), nm.split(".")[0])
f = cut("features", 6, 3, crop=(0.012, 0.02, 0.988, 0.98))
FN = ["tank.0", "gate.0", "compostbays.0", "compostheap.0", "loghive.0", "loghives.0", "skep.0", "sticks.0", "brush.0", "nestbox.0", "pen.0", "boulders.0", "stone.0", "mound.0", "firering.0", "bench.0", "stump.0"]
assert len(f) == 17, len(f)
for j, nm in enumerate(FN):
    if nm in REPAINTED:
        continue
    if f[j] is not None:
        things.add(nm, fit(f[j], 176 if nm in ("mound.0", "pen.0", "loghives.0", "compostbays.0") else SMALL), nm.split(".")[0])
for j, spr in enumerate(edge_cut):
    things.add(f"edge.{['moss', 'reed', 'stone'][j // 6] if j < 15 else 'flower'}.{j % 6}", fit(spr, 96), "edge")
top = cut("topdown", 4, 3, thin=14, grow=16, least=0.015)
TOP = [("well.0", 124), ("tank.0", 124), ("loghive.0", 96), ("loghives.0", 176), ("nestbox.0", 96), ("gate.old", 0), ("henhouse.0", 160), ("goatshed.0", 176), ("bench.0", 120), ("skep.0", 110), ("compostheap.0", 132), ("stump.0", 120)]
assert len(top) == 12, len(top)
for (nm, size), spr in zip(TOP, top):
    if spr is not None and size:
        things.add(nm, fit(spr, size), nm.split(".")[0])
things.build(catalog)

# plants: the small plants of the lower layers
things = Atlas("plants")
la = cut("layers-a", 6, 3, hole=0.2)
LA = ["herb.comfrey", "herb.chives", "herb.basil", "herb.sage", "herb.mint", "herb.fern", "cover.clover", "cover.strawberry", "cover.thyme", "cover.moss", "cover.violet", "cover.nasturtium"]
for j, nm in enumerate(LA):
    if j < len(la) and la[j] is not None:
        things.add(nm, fit(la[j], SMALL), nm.split(".")[0])
LC = ["vine.grape", "vine.bean", "vine.hops", "vine.kiwi", "vine.passion", "vine.rose", "mushroom.shiitake", "mushroom.oyster", "mushroom.winecap", "mushroom.chanterelle", "mushroom.button", "mushroom.bolete", "root.carrot", "root.beet", "root.garlic", "root.onion", "root.radish", "root.turnip"]
open_ = cut("layers-c", 6, 3, grow=14, hole=0.0)
full_ = cut("layers-c", 6, 3, grow=14, hole=1.0, keep=set(range(6, 12)))
for j, nm in enumerate(LC):
    src = full_ if 6 <= j < 12 else open_
    if j < len(src) and src[j] is not None:
        things.add(nm, fit(src[j], SMALL + 16 if nm.startswith("vine") else SMALL), nm.split(".")[0])
lb = cut("layers-b", 6, 1, crop=(0.05, 0.655, 0.95, 0.875))
LB = ["wet.lily", "wet.whitelily", "wet.lotus", "wet.reeds", "wet.cress", "wet.iris"]
for j, nm in enumerate(LB):
    if j < len(lb) and lb[j] is not None:
        things.add(nm, fit(lb[j], SMALL), nm.split(".")[0])
# the green forest floor goes with the small plants, which every season loads
floor = cut("floor", 4, 2, hole=0.55)
assert len(floor) == 8, len(floor)
for j in range(4):
    # lean the leaf mould toward moss, so it sits in a green meadow without a pink cast
    spr = floor[j].copy()
    spr[..., :3] = np.clip(spr[..., :3] * 0.66 + np.array(hexrgb("#86a052"), np.float32) * 0.34, 0, 1)
    things.add(f"floor.green.{j}", fit(spr, 176), "floor-green")
things.build(catalog)

# the gardens: one atlas for each season, holding the pieces all three kinds of garden are composed from
rows4 = cut("garden-rows", 2, 2)
assert len(rows4) == 4, len(rows4)
for si, season in enumerate(["spring", "summer", "autumn", "winter"]):
    g = Atlas(f"garden-{season}", quality=76)
    pieces = [c for c in cut(f"garden-{season}", 5, 3, hole=0.35) if c is not None]
    assert len(pieces) >= 12, (season, len(pieces))
    lush = pieces[:-4]
    if season == "spring":
        # a polyculture reads as abundance: leave out the two spring patches that are mostly bare soil
        lush = [p for k, p in enumerate(lush) if k not in (0, 2)]
    for j, spr in enumerate(lush):
        g.add(f"poly.{season}.{j}", fit(spr, 208), f"poly-{season}")
    for j, spr in enumerate(pieces[-4:]):
        g.add(f"annual.{season}.{j}", fit(spr, 168), f"annual-{season}")
    g.add(f"rows.{season}.0", fit(rows4[si], 420), "rows")
    if season == "autumn":
        for j in range(4):
            g.add(f"floor.autumn.{j}", fit(floor[4 + j], 176), "floor-autumn")
    if season == "winter":
        # the same fallen leaves, faded and touched with frost
        for j in range(4):
            spr = floor[4 + j].copy()
            gray = spr[..., :3].mean(axis=2, keepdims=True)
            spr[..., :3] = np.clip((gray + (spr[..., :3] - gray) * 0.32) * 0.62 + np.array(hexrgb("#e6e2d6"), np.float32) * 0.42, 0, 1)
            g.add(f"floor.winter.{j}", fit(spr, 176), "floor-winter")
    g.build(catalog)

# the meadow under everything, one wash per season
mead = Image.open(f"{HERE}/gen/meadow.png").convert("RGB")
side = min(mead.size)
mead = mead.crop((0, 0, side, side))
arr = np.asarray(mead, dtype=np.float32) / 255
SEASON_GROUND = {"spring": "#d6e6ac", "summer": "#cfe0a8", "autumn": "#e0d9a6", "winter": "#e2e6d8"}
# dry country (arid and Mediterranean): the same wash as golden grass
SEASON_GROUND.update({"dry-spring": "#dfe3a6", "dry-summer": "#e6d99a", "dry-autumn": "#e3cf94", "dry-winter": "#dcdcbc"})
for season, col in SEASON_GROUND.items():
    spr = np.dstack([arr, np.ones(arr.shape[:2], np.float32)])
    out = recolor(spr, col)[..., :3]
    if season.endswith("winter"):
        g = out.mean(axis=2, keepdims=True)
        out = np.clip(g + (out - g) * 0.55, 0, 1)
    im = Image.fromarray((out * 255).astype(np.uint8), "RGB")
    im.resize((1024, 1024), Image.LANCZOS).save(f"{OUT_IMG}/meadow-{season}.webp", "WEBP", quality=64, method=6)
    im.resize((512, 512), Image.LANCZOS).save(f"{OUT_IMG}/meadow-{season}-sm.webp", "WEBP", quality=66, method=6)
    print("meadow", season, os.path.getsize(f"{OUT_IMG}/meadow-{season}.webp") // 1024, "KB, small", os.path.getsize(f"{OUT_IMG}/meadow-{season}-sm.webp") // 1024, "KB")

# ---------------- the catalog ----------------

lines = [
    "/*",
    " * The painted art of the map: where each watercolor sprite sits in its atlas.",
    " * The atlases live in client/public/images/space/ as <name>.webp and, at half",
    " * size for phones, <name>-sm.webp. `r` is [x, y, width, height] in the full",
    " * atlas, `k` is the kind of thing, `c` is the painting's mean color, which is",
    " * how a plant finds the crown closest to its own leaf. Written by the art",
    " * build script; do not edit by hand.",
    " */",
    "",
    "export type AtlasKey = " + " | ".join(f'"{k}"' for k in catalog["atlases"]) + ";",
    "",
    "export interface Sprite {",
    "  /** which atlas it is in */",
    "  a: AtlasKey;",
    "  r: [number, number, number, number];",
    "  k: string;",
    "  c: string;",
    "}",
    "",
    "export const ATLASES: Record<AtlasKey, { w: number; h: number }> = " + json.dumps(catalog["atlases"]).replace('"w"', "w").replace('"h"', "h") + ";",
    "",
    "export const SPRITES: Record<string, Sprite> = {",
]
for sid, s in catalog["sprites"].items():
    lines.append(f'  "{sid}": {{ a: "{s["a"]}", r: [{", ".join(str(v) for v in s["r"])}], k: "{s["k"]}", c: "{s["c"]}" }},')
lines.append("};")
open(OUT_TS, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
print("catalog:", len(catalog["sprites"]), "sprites")

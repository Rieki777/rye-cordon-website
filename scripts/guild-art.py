# The pictures of Guild Builder on /games, put together from the painted sheets of Space of Love (client/public/images/space).
#   python scripts/guild-art.py        (needs Pillow)
# It writes into client/public/images/games:
#   guild-tree.webp, -sm    the chapter's painting: an apple from above, with its four helpers, a hive and its bees
#   guild-grown.webp        only what came by itself around the tree. It fades in on the board under a guild that thrives
#   crown-*.webp            the crowns the game's trees wear, sharper than on the map's small sheets
# Seeded, so a rerun paints the same pictures. The wooden apple (piece-guild.svg) is drawn by hand like the other pieces.
import math
import random
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SHEETS = ROOT / "client/public/images/space"
OUT = ROOT / "client/public/images/games"
ATLAS = (ROOT / "client/src/components/wedding/map/atlas.ts").read_text(encoding="utf8")
RECT = {n: (a, tuple(map(int, r.split(",")))) for n, a, r in re.findall(r'"([a-z.0-9-]+)": \{ a: "([a-z-]+)", r: \[([\d, ]+)\]', ATLAS)}
# every crown a tree of the game wears (gift/GuildBuilder.tsx crownOf; server/guildGame.test.ts looks after the list)
CROWNS = ["broad.light.0", "broad.light.2", "broad.mid.0", "broad.olive.0", "broad.forest.1"]

N = 880  # the painting's side
S = 2  # drawn twice as large, then brought down
C = N / 2
sheets = {}


def cut(name):
    sheet, (x, y, w, h) = RECT[name]
    if sheet not in sheets:
        sheets[sheet] = Image.open(SHEETS / f"{sheet}.webp").convert("RGBA")
    return sheets[sheet].crop((x, y, x + w, y + h))


def sprite(name, size, turn=0):
    im = cut(name)
    k = size * S / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    return im.rotate(turn, Image.BICUBIC, expand=True) if turn else im


def put(land, im, cx, cy, shade):
    """lay a picture on the land with its middle at cx, cy, and its shadow (to the right, down, how soft, how dark) under it"""
    x, y = round(cx * S - im.width / 2), round(cy * S - im.height / 2)
    right, down, soft, dark = shade
    shadow = Image.new("RGBA", land.size, (46, 58, 28, 0))
    shadow.paste(Image.new("RGBA", im.size, (46, 58, 28, 255)), (x + round(right * S), y + round(down * S)), im.getchannel("A").point(lambda v: round(v * dark)))
    land.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(soft * S)))
    land.alpha_composite(im, (x, y))


def grown(land):
    """what comes by itself once a guild has settled: an understory under the crown's edge, small flowers, a straw hive"""
    for i, name in enumerate(["floor.green.0", "floor.green.1", "floor.green.3", "floor.green.2"]):
        a = math.radians(45 + 90 * i)
        put(land, sprite(name, 244, 40 + 90 * i), C + math.cos(a) * 126, C + math.sin(a) * 126, (4, 7, 8, 0.16))
    for name, x, y, size, turn in [
        ("cover.violet", 0.7, 0.268, 82, 20),
        ("cover.violet", 0.768, 0.33, 58, -40),
        ("cover.strawberry", 0.725, 0.735, 92, -30),
        ("cover.strawberry", 0.662, 0.79, 66, 60),
        ("cover.thyme", 0.285, 0.745, 88, 15),
        ("edge.moss.4", 0.27, 0.262, 74, 0),
    ]:
        put(land, sprite(name, size, turn), x * N, y * N, (3, 5, 5, 0.2))
    put(land, sprite("skep.0", 100, 8), 0.8 * N, 0.21 * N, (6, 10, 7, 0.34))


def bed(land, rng, name, cx, cy, size, places):
    """a patch of one helper: each place is a step from its middle, and how large that plant grew"""
    for x, y, k in sorted(places, key=lambda p: p[1]):
        lean = rng.uniform(-14, 14) if name == "herb.chives" else rng.uniform(-60, 60)
        put(land, sprite(name, size * k, lean), cx + x, cy + y, (4, 7, 6, 0.24))


def apple(land, x, y, r, turn):
    k = 4 * S
    side = round(r * 2.9 * k)
    m, big = side / 2, r * k
    im = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    edge = []
    for i in range(72):
        a = 2 * math.pi * i / 72
        d = math.degrees(a)
        f = 1 - 0.1 * math.exp(-(((d - 270) / 24) ** 2)) - 0.05 * math.exp(-(((d - 90) / 20) ** 2)) + 0.02 * math.cos(3 * a)
        edge.append((m + math.cos(a) * big * f, m + math.sin(a) * big * f * 0.97))
    ImageDraw.Draw(im).polygon(edge, fill=(186, 52, 40, 255))
    light = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(light)
    d.ellipse((m - big * 0.86, m - big * 0.84, m + big * 0.34, m + big * 0.42), fill=(222, 96, 62, 235))
    d.ellipse((m - big * 0.62, m - big * 0.6, m - big * 0.02, m - big * 0.02), fill=(238, 158, 96, 200))
    light = light.filter(ImageFilter.GaussianBlur(big * 0.16))
    im = Image.composite(Image.alpha_composite(im, light), im, im.getchannel("A"))
    d = ImageDraw.Draw(im)
    d.line(edge + edge[:2], fill=(64, 34, 26, 235), width=round(1.1 * k), joint="curve")
    d.line([(m, m - big * 0.84), (m + big * 0.1, m - big * 1.16)], fill=(74, 48, 28, 255), width=round(1.7 * k))
    put(land, im.resize((side // 4, side // 4), Image.LANCZOS).rotate(turn, Image.BICUBIC), x, y, (2, 4, 3, 0.42))


def bee(land, x, y, turn, r):
    k = 6 * S
    side = round(r * 3.4 * k)
    m, u = side / 2, r * k
    im = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    for way in (-1, 1):
        wing = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(wing).ellipse((m - u * 0.5, m - u * 0.3, m + u * 0.32, m + u * 0.3), fill=(255, 255, 250, 205), outline=(60, 60, 50, 200), width=round(0.7 * k))
        im.alpha_composite(wing.rotate(way * 62, center=(m, m), translate=(round(u * 0.12), round(-way * u * 0.62))))
    d = ImageDraw.Draw(im)
    d.ellipse((m - u * 0.95, m - u * 0.46, m + u * 0.62, m + u * 0.46), fill=(236, 178, 62, 255), outline=(36, 38, 29, 255), width=k)
    for at in (-0.52, -0.16, 0.2):
        d.rectangle((m + u * (at - 0.09), m - u * 0.42, m + u * (at + 0.07), m + u * 0.42), fill=(46, 38, 28, 255))
    d.ellipse((m + u * 0.38, m - u * 0.32, m + u, m + u * 0.32), fill=(46, 38, 28, 255))
    put(land, im.resize((side // 6, side // 6), Image.LANCZOS).rotate(turn, Image.BICUBIC), x, y, (6, 11, 4, 0.3))


def painting():
    rng = random.Random(5)
    land = Image.open(SHEETS / "meadow-summer.webp").convert("RGBA").resize((N * S, N * S), Image.LANCZOS)
    grown(land)
    near, far = 0.158 * N, 0.842 * N
    bed(land, rng, "herb.chives", C, near, 118, [(-58, -8, 0.96), (52, -14, 1), (-6, 26, 1.04), (104, 22, 0.78), (-108, 26, 0.8)])
    bed(land, rng, "cover.nasturtium", far, C, 118, [(4, -72, 0.96), (-34, -8, 1.04), (38, -6, 0.92), (2, 62, 1)])
    bed(land, rng, "herb.comfrey", C, far, 128, [(-70, -6, 1), (0, 16, 1.06), (72, -8, 0.98), (-2, -44, 0.8)])
    bed(land, rng, "cover.clover", near, C, 108, [(-6, -76, 0.92), (-42, -16, 0.98), (28, -24, 1.04), (-10, 40, 1.02), (38, 52, 0.84), (-52, 60, 0.74)])
    crown = 384
    put(land, sprite("broad.light.0", crown), C, C, (12, 19, 13, 0.36))
    for x, y, turn in [(-0.24, -0.2, 14), (0.07, -0.3, -20), (0.28, -0.1, 30), (-0.04, -0.03, -8), (-0.3, 0.1, 40), (0.2, 0.17, -34), (-0.1, 0.28, 12), (0.33, 0.1, 8)]:
        apple(land, C + x * crown, C + y * crown, 13.5, turn)
    bee(land, 0.715 * N, 0.158 * N, 150, 13)
    bee(land, 0.775 * N, 0.348 * N, -80, 12)
    bee(land, 0.638 * N, 0.118 * N, 190, 11)
    return land


def save(im, name, size, quality):
    im = im.resize((size, size), Image.LANCZOS)
    im.save(OUT / name, quality=quality, alpha_quality=86, method=6)
    print(name, size, f"{(OUT / name).stat().st_size / 1024:.0f} KB")


tree = painting().convert("RGB")
save(tree, "guild-tree.webp", 880, 82)
save(tree, "guild-tree-sm.webp", 480, 80)
alone = Image.new("RGBA", (N * S, N * S), (46, 58, 28, 0))
grown(alone)
save(alone, "guild-grown.webp", 800, 80)
for name in CROWNS:
    im = cut(name)
    square = Image.new("RGBA", (256, 256), (60, 90, 40, 0))
    square.alpha_composite(im, ((256 - im.width) // 2, (256 - im.height) // 2))
    save(square, f"crown-{name.replace('.', '-')}.webp", 256, 84)

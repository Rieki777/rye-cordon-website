"""
Every size of a full-length painting, cut from its master.

    python scripts/enlarge-painting.py                      the 2400 wide copy of golden, coastal and cascadia
    python scripts/enlarge-painting.py valley=master.webp   all the sizes of one painting, from the picture you name

The three tall scrolls are kept at 1440 wide. Stretched to a 2560 screen they
went soft and the sky showed blocky bands. This enlarges them to 2400, firms up
the edges at two sizes, and lays a fine paper grain over them that is quietest
in the lights and the darks. The proportions stay the same, so the zone maps
still fit. Raise PAINT_V in client/src/components/living/paint.ts after changing
a picture that is already out there.

The four shorter paintings (redwoods, valley, village, library: 1536 x 2752)
stand in git history as client/public/images/bg/{paper-sky,book,journey,
resources}.webp at 2ee80b2e. A phone comes closer to them than to the tall ones
(styles/frame.css), so their two phone files are wider and hold as many pixels
as the tall ones do. They were compressed once before: they are firmed up more
softly, or the old compression would show.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

DIR = Path(__file__).resolve().parent.parent / "client/public/images/paintings"
WIDE = 2400


def blur(x, r):
    img = Image.fromarray(np.clip(x, 0, 255).astype("uint8"))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)


def sized(im, wide):
    return im.resize((wide, round(im.height * wide / im.width)), Image.LANCZOS)


def enlarged(im, firm=1.0):
    a = np.asarray(sized(im, WIDE)).astype(np.float32)
    fine, broad = blur(a, 1.1), blur(a, 2.6)
    edges = np.clip((a - fine) * 1.15, -26, 26) + np.clip((fine - broad) * 0.55, -18, 18)
    noise = np.random.default_rng(7).normal(128, 40, a.shape[:2]).clip(0, 255).astype("uint8")
    grain = (np.asarray(Image.fromarray(noise).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) - 128) / 16
    grain *= 2.6 * (1 - np.abs(a.mean(-1) / 255 - 0.55) * 1.2)
    return Image.fromarray(np.clip(a + edges * firm + grain[..., None], 0, 255).astype("uint8"))


def save(im, name, **how):
    im.save(DIR / name, **how)
    print(name, im.size, (DIR / name).stat().st_size // 1024, "KB")


for arg in sys.argv[1:] or ["golden", "coastal", "cascadia"]:
    name, _, master = arg.partition("=")
    if not master:
        save(enlarged(Image.open(DIR / f"{name}-full.webp").convert("RGB")), f"{name}-xl.avif", quality=44)
        continue
    im = Image.open(master).convert("RGB")
    save(sized(im, 1440), f"{name}-full.webp", quality=68, method=6)
    save(sized(im, 1440), f"{name}-full.avif", quality=50, speed=4)
    save(sized(im, 1080), f"{name}-mobile.webp", quality=54, method=6)
    save(sized(im, 1080), f"{name}-mobile.avif", quality=44, speed=4)
    save(im, f"{name}-phone.avif", quality=42, speed=4)
    save(enlarged(im, 0.6), f"{name}-xl.avif", quality=40, speed=4)

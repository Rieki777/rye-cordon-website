"""
A larger copy of each full-length painting, for wide and very sharp screens.

    python scripts/enlarge-painting.py [golden coastal cascadia]

The masters are 1440 wide. Stretched to a 2560 screen they went soft and the
sky showed blocky bands. This enlarges them to 2400, firms up the edges at two
sizes, and lays a fine paper grain over them that is quietest in the lights and
the darks. The proportions stay the same, so the zone maps still fit. Raise
PAINT_V in client/src/components/PaintedWorld.tsx after running it.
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


for name in sys.argv[1:] or ["golden", "coastal", "cascadia"]:
    im = Image.open(DIR / f"{name}-full.webp").convert("RGB")
    a = np.asarray(im.resize((WIDE, round(im.height * WIDE / im.width)), Image.LANCZOS)).astype(np.float32)
    fine, broad = blur(a, 1.1), blur(a, 2.6)
    edges = np.clip((a - fine) * 1.15, -26, 26) + np.clip((fine - broad) * 0.55, -18, 18)
    noise = np.random.default_rng(7).normal(128, 40, a.shape[:2]).clip(0, 255).astype("uint8")
    grain = (np.asarray(Image.fromarray(noise).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) - 128) / 16
    grain *= 2.6 * (1 - np.abs(a.mean(-1) / 255 - 0.55) * 1.2)
    out = DIR / f"{name}-xl.avif"
    Image.fromarray(np.clip(a + edges + grain[..., None], 0, 255).astype("uint8")).save(out, quality=44)
    print(out.name, out.stat().st_size // 1024, "KB")

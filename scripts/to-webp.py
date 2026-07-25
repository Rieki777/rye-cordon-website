# /// script
# dependencies = ["Pillow"]
# ///
"""Convert generated book art PNGs to optimized WebP and drop the PNGs."""
import os
import sys
from pathlib import Path

from PIL import Image

target = Path(sys.argv[1] if len(sys.argv) > 1 else "client/public/images/book")
quality = int(sys.argv[2]) if len(sys.argv) > 2 else 88

for png in sorted(target.glob("*.png")):
    webp = png.with_suffix(".webp")
    img = Image.open(png)
    img.save(webp, "WEBP", quality=quality, method=6)
    before = png.stat().st_size // 1024
    after = webp.stat().st_size // 1024
    os.remove(png)
    print(f"{webp.name}: {before} KB -> {after} KB")

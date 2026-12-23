# Smaller cuts of the site's fonts (SIL Open Font License), from the Google Fonts woff2 files.
#   python scripts/cut-fonts.py <folder with the Google files> <folder for the cuts>
# Needs fonttools and brotli. See client/public/fonts/README.md for what each is for.
import io
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

READ = {"opsz": 36, "wght": (400, 600)}  # one optical size: it keeps the headlines' shape and reads well at 20px
CUTS = {
    "newsreader": READ, "newsreader-italic": READ, "newsreader-ext": READ, "newsreader-italic-ext": READ,
    "work-sans": {"wght": (400, 600)}, "work-sans-ext": {"wght": (400, 600)},
    "caveat": {"wght": 600}, "caveat-ext": {"wght": 600},
    "plex-mono": None, "plex-mono-ext": None,
}


def cut(src, out, limits):
    font = TTFont(src)
    if limits:
        font = instancer.instantiateVariableFont(font, limits, optimize=True)
    # saved and read again: the subsetter needs the instanced tables as they are on disk
    held = io.BytesIO()
    font.flavor = None
    font.save(held)
    held.seek(0)
    font = TTFont(held)
    o = subset.Options()
    o.layout_features = ["kern", "liga", "ccmp", "locl", "mark", "mkmk", "calt"]
    o.hinting = False
    o.name_IDs = [0, 1, 2, 13, 14]
    o.notdef_outline = True
    s = subset.Subsetter(o)
    s.populate(unicodes=list(font.getBestCmap().keys()))
    s.subset(font)
    font.flavor = "woff2"
    font.save(out)
    return os.path.getsize(out) / 1024


if __name__ == "__main__":
    src, dst = sys.argv[1:3]
    for name, limits in CUTS.items():
        print(f"{name:24}{cut(f'{src}/{name}.woff2', f'{dst}/{name}-2.woff2', limits):6.1f} KB")

# Smaller cuts of the site's fonts (SIL Open Font License), from the Google Fonts woff2 files.
#   python scripts/cut-fonts.py <folder with the Google files> <folder for the cuts>
#   python scripts/cut-fonts.py --print <folder with the Google files> scripts/pdf/fonts
# Needs fonttools and brotli. See client/public/fonts/README.md for what each is for.
# --print makes the ones scripts/make-pdfs.mjs sets the PDFs in: one weight each, because a PDF
# can't carry a variable font as type (it would hold drawings of the letters instead), and
# Newsreader's own shapes for 14 point reading, sturdier than the ones the screen uses.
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

PRINT = {
    "newsreader-text": ("newsreader", {"opsz": 14, "wght": 400}, "Newsreader Text", "Regular"),
    "newsreader-text-italic": ("newsreader-italic", {"opsz": 14, "wght": 400}, "Newsreader Text", "Italic"),
    "newsreader-title": ("newsreader", {"opsz": 36, "wght": 500}, "Newsreader Title", "Medium"),
    "newsreader-title-italic": ("newsreader-italic", {"opsz": 36, "wght": 500}, "Newsreader Title", "Medium Italic"),
    "newsreader-title-bold": ("newsreader", {"opsz": 36, "wght": 600}, "Newsreader Title", "SemiBold"),
    "work-sans-regular": ("work-sans", {"wght": 400}, "Work Sans", "Regular"),
    "work-sans-medium": ("work-sans", {"wght": 500}, "Work Sans", "Medium"),
    "plex-mono": ("plex-mono", None, "IBM Plex Mono", "Medium"),
    "caveat": ("caveat", {"wght": 600}, "Caveat", "SemiBold"),
}


def cut(src, out, limits, name=None):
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
    o.name_IDs = [0, 1, 2, 4, 6, 13, 14] if name else [0, 1, 2, 13, 14]
    o.notdef_outline = True
    s = subset.Subsetter(o)
    s.populate(unicodes=list(font.getBestCmap().keys()))
    s.subset(font)
    if name:  # a PDF lists its fonts by name
        full = " ".join(name)
        for i, v in ((1, name[0]), (2, name[1]), (4, full), (6, f"{name[0]}-{name[1]}".replace(" ", ""))):
            font["name"].setName(v, i, 3, 1, 0x409)
    font.flavor = "woff2"
    font.save(out)
    return os.path.getsize(out) / 1024


if __name__ == "__main__":
    src, dst = sys.argv[-2:]
    if "--print" in sys.argv:
        for name, (file, at, *called) in PRINT.items():
            print(f"{name:24}{cut(f'{src}/{file}.woff2', f'{dst}/{name}.woff2', at, called):6.1f} KB")
    else:
        for name, limits in CUTS.items():
            print(f"{name:24}{cut(f'{src}/{name}.woff2', f'{dst}/{name}-2.woff2', limits):6.1f} KB")

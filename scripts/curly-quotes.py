# Printers' quotes and apostrophes, set by the font itself: whoever writes for the site types ' and ", and readers see curly ones.
#   python scripts/curly-quotes.py <font.woff2> [...]        (each file is changed in place)
# Run it on the latin cuts of Newsreader, Work Sans and Caveat after scripts/cut-fonts.py. The words on the page stay as typed,
# so a search, a copy and a test still find them. Plex Mono keeps its typewriter marks: those labels are typed.
# How: a few contextual substitutions in 'ccmp', the feature browsers always apply. A mark opens when a word follows and nothing
# stands right before it; it closes after a word or its punctuation; an apostrophe before a year ('14) or in 's, 'll, 're closes.
import sys
import unicodedata
from io import StringIO

from fontTools.feaLib.builder import addOpenTypeFeatures
from fontTools.ttLib import TTFont

NEEDED = {"'": 0x27, '"': 0x22, "‘": 0x2018, "’": 0x2019, "“": 0x201C, "”": 0x201D}


def rules(cmap):
    of = lambda test: " ".join(sorted({g for u, g in cmap.items() if test(chr(u))}))
    names = {k: cmap[v] for k, v in NEEDED.items()}
    pick = lambda chars: " ".join(cmap[ord(c)] for c in chars if ord(c) in cmap)
    return f"""
languagesystem DFLT dflt;
languagesystem latn dflt;
@LETTER = [{of(lambda c: unicodedata.category(c)[0] == "L")}];
@DIGIT = [{pick("0123456789")}];
@BEFORE = [@LETTER @DIGIT {pick(".,;:!?)]}%*…’”")}];
lookup single_open {{ sub {names["'"]} by {names["‘"]}; }} single_open;
lookup single_close {{ sub {names["'"]} by {names["’"]}; }} single_close;
lookup double_open {{ sub {names['"']} by {names["“"]}; }} double_open;
lookup double_close {{ sub {names['"']} by {names["”"]}; }} double_close;
feature ccmp {{
  lookup marks {{
    sub @BEFORE {names["'"]}' lookup single_close;
    sub @BEFORE {names['"']}' lookup double_close;
    sub {names["'"]}' lookup single_close @DIGIT;
    sub {names["'"]}' lookup single_open {pick("l")} {pick("l")} @LETTER;
    sub {names["'"]}' lookup single_open {pick("r")} {pick("e")} @LETTER;
    sub {names["'"]}' lookup single_open {pick("v")} {pick("e")} @LETTER;
    sub {names["'"]}' lookup single_close {pick("l")} {pick("l")};
    sub {names["'"]}' lookup single_close {pick("r")} {pick("e")};
    sub {names["'"]}' lookup single_close {pick("v")} {pick("e")};
    sub {names["'"]}' lookup single_open [{pick("stdm")}] @LETTER;
    sub {names["'"]}' lookup single_close [{pick("stdm")}];
    sub {names["'"]}' lookup single_open [@LETTER {names['"']} {names["“"]}];
    sub {names['"']}' lookup double_open [@LETTER @DIGIT {names["'"]} {names["‘"]} {names["’"]} {pick("([$…")}];
    sub {names["'"]}' lookup single_close;
    sub {names['"']}' lookup double_close;
  }} marks;
}} ccmp;
"""


def curl(path):
    font = TTFont(path)
    cmap = font.getBestCmap()
    missing = [k for k, v in NEEDED.items() if v not in cmap]
    if missing:
        raise SystemExit(f"{path}: no glyph for {missing}")
    made = TTFont(path)  # the rules are compiled on a copy, then their lookups join the font's own
    if "GSUB" in made:
        del made["GSUB"]
    addOpenTypeFeatures(made, StringIO(rules(cmap)), tables=["GSUB"])
    new = made["GSUB"].table
    if "GSUB" not in font:
        font["GSUB"] = made["GSUB"]
    else:
        old = font["GSUB"].table
        base = len(old.LookupList.Lookup)
        for look in new.LookupList.Lookup:
            for sub in look.SubTable:
                for rec in list(getattr(sub, "SubstLookupRecord", []) or []):
                    rec.LookupListIndex += base
                for group in ("ChainSubRuleSet", "ChainSubClassSet"):
                    for s in getattr(sub, group, []) or []:
                        for rule in (s and (getattr(s, "ChainSubRule", None) or getattr(s, "ChainSubClassRule", None))) or []:
                            for rec in rule.SubstLookupRecord:
                                rec.LookupListIndex += base
            old.LookupList.Lookup.append(look)
        old.LookupList.LookupCount = len(old.LookupList.Lookup)
        mine = [i + base for f in new.FeatureList.FeatureRecord if f.FeatureTag == "ccmp" for i in f.Feature.LookupListIndex]
        done = set()
        for script in old.ScriptList.ScriptRecord:
            for lang in [script.Script.DefaultLangSys, *[r.LangSys for r in script.Script.LangSysRecord]]:
                if lang is None:
                    continue
                at = next((i for i in lang.FeatureIndex if old.FeatureList.FeatureRecord[i].FeatureTag == "ccmp"), None)
                if at is None:
                    record = next(f for f in new.FeatureList.FeatureRecord if f.FeatureTag == "ccmp")
                    import copy

                    record = copy.deepcopy(record)
                    record.Feature.LookupListIndex = list(mine)
                    record.Feature.LookupCount = len(mine)
                    old.FeatureList.FeatureRecord.append(record)
                    old.FeatureList.FeatureCount = len(old.FeatureList.FeatureRecord)
                    at = len(old.FeatureList.FeatureRecord) - 1
                    lang.FeatureIndex = [*lang.FeatureIndex, at]
                    lang.FeatureCount = len(lang.FeatureIndex)
                elif at not in done:
                    f = old.FeatureList.FeatureRecord[at].Feature
                    f.LookupListIndex = sorted({*f.LookupListIndex, *mine})
                    f.LookupCount = len(f.LookupListIndex)
                done.add(at)
    font.flavor = "woff2"
    font.save(path)


if __name__ == "__main__":
    for path in sys.argv[1:]:
        curl(path)
        print("curly quotes in", path)

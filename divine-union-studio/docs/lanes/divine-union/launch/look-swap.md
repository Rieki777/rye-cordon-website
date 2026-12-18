# The look swap

When Rye picks C, D or E from round 2
(`docs/plans/2026-11-17-divine-union-visual-brief.md`), one command puts it
in the kit:

```
pnpm look:swap C            # or D, or E
pnpm look:swap D --dry-run  # check it, write nothing
```

The three looks are data in `looks.json` (this folder), read from the
visual brief's section 4. `shared/look-swap.ts` applies one
(`applyLook`, `restyleCss`, `swapLook`); `scripts/look-swap.ts` runs it.

`brand.json` stays DRAFT after the swap. It goes to `"approved"` only on
Rye's word, by hand.

## Before the swap: the fonts

The swap refuses, and writes nothing, until the chosen look's font files
are in `assets/fonts/` with their OFL license files (from
github.com/google/fonts). None of them is vendored yet.

| Look | Display | Second face | Files |
|------|---------|-------------|-------|
| C, The Registry | Libre Caslon Display | DM Mono | `LibreCaslonDisplay-Regular.ttf`, `DMMono-Regular.ttf` |
| D, The Monument | Bodoni Moda | Hanken Grotesk | `BodoniModa-VF.ttf`, `HankenGrotesk-VF.ttf` |
| E, The Documentary | Instrument Serif | Instrument Sans | `InstrumentSerif-Regular.ttf`, `InstrumentSans-VF.ttf` |

The brief names a second choice for most faces (Libre Bodoni or Spline Sans
Mono for C, Gloock for D, Young Serif or Public Sans for E). To use one,
change the font entry in `looks.json` before the swap.

## What changes in brand.json

| Field | C, The Registry | D, The Monument | E, The Documentary |
|-------|-----------------|-----------------|--------------------|
| `direction` | C-registry | D-monument | E-documentary |
| `fonts` | Libre Caslon Display (display), DM Mono (mono) | Bodoni Moda (display), Hanken Grotesk (text) | Instrument Serif (display), Instrument Sans (text) |
| `colors.ivory` | `#F3ECDF` document ivory | `#F4EEE3` | `#F1ECE4` title white |
| `colors.ink` | `#1D1B18` registry ink | `#1A1714` | `#191714` |
| `colors.gold` | `#A8874E` foil gold | `#B4935A` numerals only | `#B08D57` hairline only |
| `colors.greige` | `#DDD5C8` end cards | `#DDD5C8` end cards | `#D9D0C2` credit greige |
| `colors.seal_red` | `#7A2E26`, the seal only | (none) | (none) |
| `captions.font` | Libre Caslon Display | Hanken Grotesk | Instrument Sans |
| `captions.emphasis` | none | none | none |
| `grade` | `natural`, 0.5, grain 0.05 | `warm_low_contrast`, 0.4, grain 0.1 | `warm_low_contrast`, 0.7, grain 0.2 |
| `assets` | the font entries follow `fonts` | same | same |
| `version` | up by one | up by one | up by one |
| `status` | `draft` | `draft` | `draft` |

The swap also rewrites `stations/14-render/graphics/templates/divine-union/style.css`:
the two font families and the `--ivory`, `--ink` and `--gold` colors (and
their tints) become the look's.

## What does not change

The end card ("The Field is at capacity. Remain adjacent."), the beats and
their templates, the layouts and safe boxes, motion (0.35, 0.7 and 1.4 s, one
soft ease), the premium tone ceiling, pauses, pads, cut floor, shot hold,
voice preset, sound and the disclosure line. These are the brief's fixed
rules for every direction, so the swap leaves them alone.

## Calls in looks.json the brief left open

These are readings of the brief, not Rye's calls. He can change any of
them in `looks.json`.

- **C's caption face.** The brief names a heading serif and a ledger mono,
  not a caption face. Captions use the serif.
- **D's and E's caption faces.** The quiet sans (D) and the documentary
  grotesk (E), since captions are subtitles, not graphics.
- **Emphasis.** None of the three ships an italic in the files above, so
  caption emphasis is off.
- **Grades.** The brief gives E's ("warm, lifted blacks, light grain") and
  says D is footage led. C's clean document look is my guess. All three use
  grades the renderer already knows.
- **E's gold.** The brief says "gold only as a hairline" with no hex, so it
  keeps today's gold.

## After the swap

1. Review the diff of `brand.json` and `style.css`, then commit.
2. Round 3 builds the look's own HyperFrames templates (the seal, the
   monument word, the letterbox). Until then the current templates render in
   the new fonts and colors.
3. Rye approves the kit: `"status": "approved"` in `brand.json`.

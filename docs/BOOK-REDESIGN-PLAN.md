# The Books, Rebuilt — "A Day in the Life" series

Plan for redoing the books from scratch with real design direction, replacing the Manus PDFs. Rye's rule stands: 100% of the text is preserved; Rye edits the manuscript, the pipeline never cuts or rewrites without permission.

## The series (decided 2026-07-24)

This is no longer one book. It is a series of day-in-the-life volumes, each entering the same world through a different door, sharing one painted style, one color script, and one set of characters.

| Volume | Working title | POV / lens | Source | Status |
|---|---|---|---|---|
| I | A Day in the Life of a ReGen NeighborGood | A new parent, the whole day, sunrise to fire | `client/src/data/books.ts`, first in `BOOK-MANUSCRIPT.md` | On /book in two editions, complete and illustrated, each with its PDF |
| II | The Long Table at Ember Glen | The governance story: how a free people decide together | `client/src/data/books.ts`, first in `PROTOPIAN-PRIZE-STORY.md` (6,669 words) | On /book since 2026-12-25, with its 9 illustrations. No PDF yet |
| III+ | Open | Other POVs (a child, an elder, a newcomer, a land steward) and other themes (health, economy, the wild) | The Quest invites readers to write their own | Future |

**The governance volume (II)** exists because the original day-in-the-life is rich on living and light on deciding. This one slows down on the machinery a free people use to choose together: the transparent Game Board, async proposals in the early years giving way to in-person circles, conflict evolution, the sweat lodge as governance technology, the feast before the hard question, consensus, and the two-hectare floor that makes all of it possible.

Note on provenance: volume II's current prose was drafted with AI assistance and is therefore not eligible for the Protopian Prize (their rules bar LLM-written text). It stays in the series as a Rye-owned work to be rewritten or edited in his own hand before any publication that requires human-authorship attestation. Rye edited it himself on 2026-07-24 and 2026-07-31, and on 2026-12-25 he said to publish it on the site.

**What people may do with the books.** Rye's answer of 2026-12-25: share them freely, don't sell or change them. The words stand once, as `TERMS` in `client/src/data/books.ts`, and the shelf, the reader, both PDFs and the server print them from there. No license is named, because he was not asked for one.

## What's wrong with the Manus version

- **No unified art direction.** The illustrations were generated one prompt at a time, so palette, rendering style, character design, and light shift page to page. Bear the bear looks different every appearance. It reads as a stack of AI images, not one illustrated world.
- **The "ancient scroll" text backgrounds fight the watercolor.** Parchment textures belong to a different book. They lower contrast, add visual noise, and date the design.
- **Template typography.** Default-feeling fonts, centered text blocks, inconsistent margins, playful "time displays" bolted on. Nothing about the type says this book was designed.
- **The rhyme-scheme rewrite (AABB/ABAB) forced the prose into meter.** Some pages sing, some limp. The voice question goes back to Rye: keep the rhymes, keep prose, or mix (rhymes for the children's edition, prose for the complete edition).
- **Two editions, two ad-hoc builds.** The children's and complete editions were produced separately, so fixes in one never reached the other, and the KDP print file was a third one-off.

## Design direction: One Day, One Palette

The book follows a single day. The design should too. This is the organizing idea for the whole rebuild:

**The color script follows the sun.** Every spread is graded to its hour: pre-dawn indigo and rose for waking, gold-green morning light in the gardens, high clear greens and blues at midday, amber and honey through the afternoon market, violet dusk at the shared meal, deep blue night with firelight orange for the ceremony, embers and starlight to close. Flipping through the book fast should look like one day passing. This same arc becomes the site's `/book` web reader and can theme the whole site later.

**Palette anchors** blend the two design worlds Rye owns:
- From this site: warm cream `#FFF8F0`, deep emerald `#1B4332`, warm gold `#D4A843`, sage `#8FBC8F`
- From regencivics.earth: the dawn-forest depth, glass surfaces, gold-on-dark accents for the night spreads

**Typography system** (same fonts as the site, so book and site are one world):
- Chapter marks and titles: Newsreader (the plan first said DM Serif Display, which the site no longer uses)
- Story text: Newsreader at generous size (first Cormorant Garamond) with real typographic care: hung punctuation, consistent measure, no centered paragraphs
- Time-of-day marks: small gold sun/moon glyph plus the hour in DM Sans caps, one consistent treatment replacing the "playful time displays"

**Layout system:**
- Children's edition: full-bleed illustration spreads with short text set into the quietest area of the art, or on a facing page with a soft gradient pulled from that spread's palette. No boxes, no scrolls.
- Complete edition: alternating spreads (full-bleed art / clean text page). Text pages get the cream background, generous margins, a thin gold rule, and the hour mark. Philosophy and world-building passages set in a slightly smaller size with wider leading.
- One grid, defined once, used by every page of both editions.

**Illustration consistency.** Pick the 3 or 4 strongest existing watercolors as the style anchor. Regenerate the rest against that anchor with locked style language (one prompt template: medium, palette per hour, character sheets for the recurring family and for Bear). Regrade everything to the color script so even kept art joins the same day. Character sheet first, pages second, so Bear is Bear on every page.

## Single source of truth

`client/src/data/books.ts`: the full text of both editions and of The Long Table, one entry per spread. The reader on the site and the PDFs are both made from it. (`docs/BOOK-MANUSCRIPT.md` was the source until 2026-11-22, `docs/PROTOPIAN-PRIZE-STORY.md` until 2026-12-25. Both are kept for the record.)

First step is extracting the complete text from the rescued PDFs (`SYbsbMzlBalxPPVw.pdf`, `QFfHxSeZHaGRfLsE.pdf` in `~/Downloads/rye-cordon-assets/`) into the manuscript, flagged with the rhymed vs prose question for Rye to settle per spread.

## Build pipeline (deterministic, ours)

HTML/CSS print templates rendered to PDF with headless Chromium (Playwright is already in the toolchain). CSS `@page` handles trim, bleed, and margins. One template, four outputs:

1. **Digital complete edition** (screen PDF, RGB, hyperlinked)
2. **Digital children's edition** (screen PDF, RGB)
3. **KDP print edition** (8.5x8.5in trim + 0.125in bleed, 300 DPI, CMYK conversion as the final step, spine-aware cover file sized to page count)
4. **Web reader** at `/book` on multiplayer.earth, reading the same manuscript + art, with the day-arc palette animating as you read

Because everything builds from one manuscript and one template, a text fix by Rye rebuilds all four outputs identically.

## Phases

| Phase | Work | Output |
|---|---|---|
| B1 | DONE. Extracted both editions verbatim into `BOOK-MANUSCRIPT.md`: 14 spreads (Prelude through the night Wolf Howl), ~9,845 words complete + a 22-block children's retelling. Finding: neither rescued edition is rhymed, so the AABB/ABAB rewrite noted in the old todo was either lost or never shipped. Rye still settles rhyme vs prose per spread. | Editable manuscript (shipped) |
| B2 | Character sheets (family, Bear) + style anchor selection + color script table (hour by hour) | Art direction doc + anchor images |
| B3 | Generate/regrade all illustrations to the color script | Final art set in R2. **Volume II done 2026-07-24**: 9 images in `client/public/images/book/`, one style anchor prompt reused across all of them, each graded to its hour (dawn rose, gold-green morning, clear midday, amber afternoon, violet dusk, deep blue night, starlight). Regenerate or extend with `scripts/gen-book-art.sh`, convert with `scripts/to-webp.py`. |
| B4 | DONE. `node scripts/make-pdfs.mjs` lays out the complete edition from the site's own words, paintings and fonts, and `server/downloads.test.ts` holds the file to them | `client/public/downloads/` |
| B5 | The illustrated edition is DONE by the same script. KDP files (interior + cover) are still to make | Print-ready files |
| B6 | Web reader at /book with email-gated download | Live page |

Rye's only required inputs: the rhyme-vs-prose call (B1), a yes/no on the art direction board (B2), and final proof approval (B4/B5).

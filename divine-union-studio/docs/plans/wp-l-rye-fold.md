# WP L: the Rye lane folds into Regen Civics

*Plan, 2026-11-22. Rye's decision, the same day: Regen Civics covers "all
things regeneration including the regen ship, my site, and more." It repeats
the SEEDS merge (`docs/plans/wp-l-seeds-merge.md`) step for step.*

## What changes

1. **Lanes** (`shared/lanes.ts`). Two lanes: `divine-union` and
   `regen-civics`. `rye` is a merged name, `MERGED_LANES.rye = { into:
   "regen-civics", name: "Rye", on: "2026-11-22" }`, so `#rye`,
   `parseLaneArg("rye")`, `DEFAULT_LANE=rye`, a stored brief and a job
   payload all resolve to Regen Civics. `/lessons rye`, `/stats rye`,
   `/budget rye` and `/drop rye` answer for Regen Civics and say so.
2. **Stored rows: one data migration, `0025_rye_fold`.** The same updates as
   `0013_seeds_merge`, plus the two tables with a lane added since
   (`moments`, `packages`). A `/budget rye` override folds into Regen
   Civics' (the two added, a missing one at its default: Regen Civics 180,
   Rye 0), and the `rye` budget keys and warnings go.
3. **R2.** Order plans and EDLs live in R2, and Rye orders were written
   before the fold, so the order and EDL contracts read their lane fields
   through `StoredLaneId`: a merged name parses as the lane it joined. The
   planner's and Director's model schemas carry no lane, so they are
   unchanged. R2 keys stay where they are.
4. **Budgets.** Rye's default was 0, so Regen Civics stays at 180.
5. **Docs.** `docs/lanes/regen-civics/` takes what the Rye lane added: a
   fourth pillar (Rye himself), "never put words in Rye's mouth", his
   first-person voice notes, the multiplayer.earth end mark, a mining note
   and a framing note, and `narrative-brief.md` section 12. `docs/lanes/rye/`
   becomes a README pointing there. The Rye brand kit and its render style
   go; first-person pieces use the Regen Civics kit.
6. **Telegram.** The ingest ack says "tag #civics or #du to choose"; the help
   text, `/start`, `/lessons` and `/stats` name two lanes; the drop page lists
   Regen Civics, then Divine Union.

## Tests first

`tests/unit/rye-fold.test.ts` (the merged name everywhere it comes in, the
budget, the commands, the help text, the ack, the drop page, the wall) and
`tests/unit/rye-fold-migration.test.ts` (a database from before the fold).
Tests that used `rye` as a second sincere lane now use a merged name or
Regen Civics.

## Open for Rye

- The Rye lane listed Threads and X (his personal accounts). Regen Civics
  lists neither yet; its bible says they come later.

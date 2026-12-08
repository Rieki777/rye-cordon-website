# WP L: SEEDS merges into Regen Civics

*Plan, 2026-11-17. Rye's decision, the same day: "I won't be making any more
SEEDS content. It's all regen civics and I'm using the SEEDS youtube for
regen civics going forward. So all Regeneration related content will go
there. ReGen Civics is my evolution of SEEDS."*

## What changes

1. **Lanes** (`shared/lanes.ts`). Three lanes: `divine-union`,
   `regen-civics`, `rye`. `seeds` is no longer a lane. It is a merged name,
   `MERGED_LANES.seeds = { into: "regen-civics", name: "SEEDS", on:
   "2026-11-17" }`, and `resolveLane()` turns it into `regen-civics`
   everywhere a lane name comes in from outside the code: `#seeds` in a
   caption or note, `parseLaneArg("seeds")` in every command, `laneOf()`,
   `DEFAULT_LANE=seeds`, a brief's `lane` in stored JSON, a job payload, the
   drop page's lane field and the last lane of a stored order.
2. **Series.** Regen Civics runs `ReGen Ship` (`#ship`, as before, now on
   Regen Civics), `Priestess` (`#priestess`, a working name for the
   priestess series) and 1.2's `Amora` (`#amora`). The order router's prompt
   (`prompts/order-route.md`) says the Ship, the priestess series and the
   land films are Regen Civics, and that "SEEDS" in a brief means Regen
   Civics. `#seeds ... #ship` is still the ReGen Ship.
3. **Stored rows: one data migration, `0013_seeds_merge`** (after 1.2's
   `0012_order_plan`). The lane is a plain `varchar` on seventeen tables, and SQL filters and sums by it in about
   twenty places (lessons, reviews, canon, the memory engine, the ledger,
   budgets, metrics, trials). Aliasing each query at read time would be easy
   to miss in the next query someone writes, so the merge is a clean data
   update instead: every `lane` or `lane_id` holding `seeds` becomes
   `regen-civics`, and so does the `$.lane` inside a brief's JSON, a job's
   payload and a 1.2 piece's `spec`. 1.2's order plans live in R2 and were
   only written after 1.2 merged, so none names SEEDS; the order contract
   keeps its strict lane enum, since it is also the planner's JSON schema. Read-time resolution
   covers everything the migration can't reach (job payloads, tags, args,
   env, a row written by an old process mid-deploy, through `laneOf()` and
   `resolveLane()`). Nothing else is deleted: R2 keys under `raw/seeds/`
   stay where they are.
4. **Budgets.** The default Regen Civics budget is 180 (SEEDS 150 plus
   Regen Civics 30). The migration folds a `/budget` override the same way:
   if either lane had one, Regen Civics gets the two added (a missing one
   counts at its old default), and the `seeds` override and warnings go.
   `/budget seeds` shows the Regen Civics line with a note, and
   `/budget seeds 200` sets Regen Civics' budget, saying so.
5. **The walls stay.** Divine Union is fully separate: its kayfabe, satire,
   canon, lessons and briefs never reach a Regen Civics run, and the reverse.
   Regen Civics keeps its flag triggers (`financial_instruction`,
   `health_claim`).
6. **Bibles.** `docs/lanes/regen-civics/bible.md` and `narrative-brief.md`
   take the SEEDS material (the land, homestead and forest-garden pillar, the
   priestess series, the ReGen Ship) as one lane. `docs/lanes/seeds/` becomes
   a README pointing there.
7. **Platforms.** Regen Civics: `youtube_long, youtube_short, tiktok,
   instagram_reel, facebook_reel, facebook_video, linkedin` (YouTube is the
   former SEEDS channel; LinkedIn through Rye's personal profile).
8. **Telegram.** The help text, `/lessons`, `/stats`, `/budget`, `/drop`,
   `/backlog` and `/trial` examples name `civics` instead of `seeds`.
   `/lessons seeds`, `/stats seeds` and `/budget seeds` still work and say
   SEEDS is part of Regen Civics now; `/drop seeds` opens the drop page on
   Regen Civics. `/budget <lane>` with no amount now shows that lane's line.

## Tests first

New (`tests/unit/seeds-merge.test.ts`, `tests/unit/seeds-merge-migration.test.ts`):

- `#seeds` and `#ship` route to Regen Civics, and the ship keeps its series;
  `#priestess` is its own series.
- `parseLaneArg`, `laneOf`, `resolveLane`, `DEFAULT_LANE` and the brief
  contract resolve `seeds`.
- `/lessons seeds`, `/stats seeds` and `/budget seeds` answer for Regen
  Civics with the note; `/drop seeds` preselects Regen Civics.
- On a database from before 0013: pieces (column and spec), uploads, briefs (column and JSON),
  lessons, feedback, the memory engine's rows, ledger rows, gates and jobs
  with `seeds` resolve to Regen Civics; seeds lessons show in a Regen Civics
  run's `lessonsFor()`; the budget overrides fold; Divine Union rows are
  untouched.
- The Divine Union walls still hold (`lane-walls.test.ts`, now Divine Union
  against Regen Civics).

## Existing tests changed

They assumed a separate SEEDS lane, or used `seeds` as "a lane that isn't the
default". Each now uses `regen-civics` (or `rye` where it needed two sincere
lanes), and labels read "Regen Civics":

- `tests/unit/lanes.test.ts` (three lanes; #seeds and #ship on Regen Civics;
  the flag triggers; DEFAULT_LANE)
- `tests/unit/lane-walls.test.ts` (Divine Union against Regen Civics, with
  marks from the merged bible)
- `tests/unit/platforms.test.ts` (the account map)
- `tests/unit/commands.test.ts`, `tests/unit/costs.test.ts`,
  `tests/unit/ledger.test.ts`, `tests/unit/memory-commands.test.ts`,
  `tests/unit/drop-commands.test.ts`
- `tests/unit/lane-intake.test.ts`, `tests/unit/contract.test.ts`,
  `tests/unit/story-brain.test.ts`, `tests/unit/kayfabe.test.ts`
- `tests/unit/digest.test.ts`, `tests/unit/feedback-events.test.ts`,
  `tests/unit/sort.test.ts`, `tests/unit/learn.test.ts`,
  `tests/unit/lessons-for.test.ts`, `tests/unit/lessons-stage.test.ts`,
  `tests/unit/metrics.test.ts`, `tests/unit/gates.test.ts`
- `tests/unit/orders.test.ts`, `tests/unit/multipart.test.ts`,
  `tests/unit/web-auth.test.ts`, `tests/unit/http.test.ts`,
  `tests/acceptance/18-drop-order.test.ts`
- `tests/unit/trials.test.ts`, `tests/unit/queue.test.ts`,
  `tests/unit/transcribe.test.ts`, `tests/unit/sentry.test.ts`
- `tests/unit/providers-layer.test.ts`, `tests/unit/providers-money.test.ts`,
  `tests/unit/providers-contract.test.ts`, `tests/unit/provider-jobs.test.ts`
- 1.2's `tests/unit/order-contract.test.ts`, `order-plan.test.ts`,
  `order-plan-review.test.ts` and `order-plan-migration.test.ts`: the
  two-sincere-lane walls now run Regen Civics against Rye
- the migration tests that wrote `seeds` rows before their own migration
  (`gates-migration`, `memory-migration`, `orders-migration`) write
  `regen-civics` now; `seeds-merge-migration` covers the old name

## Not in this package

- The SEEDS YouTube channel becoming Regen Civics' home is an account
  matter for Rye (rename, handle, banner, About text).
- Package K (the Divine Union absurdity tell) owns kayfabe and the Divine
  Union docs.

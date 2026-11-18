# WP 1.4: Multi-video mining, the lane-aware Director and Check

*Plan, 2026-11-17, builder C. Refines `docs/plans/m1-drop-and-uplevel.md`
1.4 (read with sections 2, 4 to 9). Built on the starter kit at ec654b9
(M0, 1.1, 1.6a, 1.2, WP K, WP L (SEEDS merged into Regen Civics) and 1.3).
Migration `0016_edl` (journal index 15, after 1.3's `0014_media`, until 1.7's
`0015_review` lands at 15; the coordinator regenerates it at merge). Rules
decided since the M1 plan, all kept here: live spine, AI fills (the Studio
plan 2b); per-platform versions (the social plan 2.4 and 3); swappable
DRAFT brand kits; the absurdity is the tell (WP K). Weave-in W1 is 1.8's,
not this package's.*

## Order of work (test first, one commit each)

1. **The EDL v3 contract** (`shared/edl.ts`): zod, the model part, word
   times, the output timeline, caption cues. Published in its own commit so
   1.5 (builder B) can build against it.
2. Brand kits (`shared/brand.ts`, `docs/lanes/<lane>/brand.json`, DRAFT),
   edit profiles (`shared/edit-profiles.ts`), mining rubrics
   (`docs/lanes/<lane>/mining.md`).
3. Check (`stations/12-direct/check.ts`), rule by rule against
   `tests/unit/edl-lint/`.
4. `applyEdlOps` (`stations/12-direct/ops.ts`) and the fallback EDL.
5. Schema and migration `0016_edl`: `moments`, `edls`; job kinds `mine`,
   `direct`, `direct_revise`; purposes `mine_chunk`, `mine_judge`,
   `mine_select`, `direct`, `direct_revise`; stations `mine` and `direct`
   with recipes in 0.8's registry.
6. Mining (`stations/11-mine/`): chunks, merge, judge, select, ends.
7. The Director (`stations/12-direct/director.ts`) and revise.
8. Jobs, flow steps, acceptance test 21.

## Decisions (each refines the M1 plan without changing a contract)

### Mining

- **One `mine` job per order and lane**, subject `{orderId}:{lane}`, key
  `mine:{orderId}:{lane}:{n}`. The first piece of the lane to reach its
  `mine` step makes it as its child; the lane's other pieces find it and
  wait. When it ends it wakes their drivers (`wakeJobs` in
  `shared/jobs.ts`), so no piece sits out the 30 s look-again. The step is
  done when that job is done; it fails the piece when the job is dead or the
  piece got no moment.
- **Chunks** are per source: 9 minutes with 105 s of overlap, by line start
  time. A source under 9 minutes is one chunk. Each chunk run sees the
  lane's rubric, the lane's pieces (ids, intents, formats, lengths) and only
  that chunk's lines.
- **Merge** keeps one candidate of any pair with the same premise whose spans
  overlap by more than 50% of the shorter one; the kept one is the longer,
  and it takes the union of both candidates' piece fits.
- **The judge is blind**: it sees an opaque code (`c7`) and the candidate's
  lines, never its premise slug, moment type, fits, earlier scores or any
  title. Batches of 6 to 8 are shuffled with a seeded generator (the seed is
  the order and lane, so a retry gets the same batches and the same ledger
  keys). Scores are 0 to 4 on each of the lane's six rubric items;
  `judge_total` is their sum.
- **Select** is one run with the judged candidates (best first) and the
  lane's pieces. It returns an ordered outline of candidate codes per piece.
  Code then enforces: each candidate in at most one piece; at most 2 pieces
  per premise; 2 to 6 moments from at least two sources for a piece whose
  plan says it spans videos (more than one source in its spec); every moment
  from the piece's own sources. A rule broken gets one retry with the
  errors, then code drops the offending picks.
- **The stranger test** is a second `mine_select` run, blind: each filled
  piece as its lines in outline order under a code, nothing else. It returns
  stands-alone yes or no and a reason. `stranger_ok` goes on the piece's
  moments; a no is a warning the Director sees, never a block.
- **Angles**: when a moment's source is in a sync group (1.3), select names
  the other angle's source. Until 1.3 lands, no source has a sync group and
  `angles` is empty.
- **Ends** (code): Divine Union ends at the punchline (the moment's last
  word) plus the silence after it, up to 1.5 s, written as the moment's
  `end_hold_ms` and carried into the EDL as a protected hold. Sincere lanes
  end at the sentence end plus 300 to 600 ms, never into the next word.
- **Kept candidates**: every merged candidate is a `moments` row
  (`picked` false when no piece took it), for "more like this" later. The
  whole run (chunks, batches, scores, picks, stranger verdicts) is written
  to `orders/{orderId}/mine/{lane}.json`.
- **Money on retry** (review round): every paid step's parsed output is
  checkpointed at `orders/{orderId}/mine/{lane}/calls/<paid-call key>.json`,
  so a retry of the job (a crash, a deploy handing it back) reuses it and
  pays nothing; only a run lost mid-flight is paid again. A chunk keeps its
  12 strongest candidates (the miner rates each 0 to 4), so the judge's
  batches stay bounded. `MINE_JOB_CEILING_USD` (default $6) stops a job
  before a run would pass it: Rye hears it once, and the lane's pieces fail
  at mine without retries.
- **Angles** (review round): an angle counts only when it is one of the
  piece's own videos and in the moment's sync group; the lane wall holds
  even when two lanes' phones were synced.

### The Director

- **Input**: the piece spec, its moments with their lines and word ids (one
  line of context either side), each line's speaker, sync and angles from
  the order, the lane's learning docs (`loadLearningDocs`, so kayfabe only
  in Divine Union), the lane's brand kit and its template catalog, `edit`
  lessons for the lane and each of the piece's platforms, the platform
  profiles and edit profiles for those platforms, and the fill intents and
  protected ranges from the plan.
- **Output**: the model part of the EDL. Word ids, never times. Code fills
  the sources, the times, the moments' end holds, the assets, the recipe and
  the check, then runs Check. One retry with the errors; a second failure
  writes the fallback EDL (`made_by: fallback`): the moments as segments,
  calm captions, no beats, no fills, one version per platform (one per
  account). Its check result is saved and shown, whatever it says.
- **Long-form** runs use `STORY_BRAIN_MODEL_LONG` and the long-form cap
  ($1.00); everything else `DIRECTOR_MODEL` at $0.40, 6 turns.
- **`approve_odds`** is saved on the `edls` row; `approveOddsFor(pieceId)`
  is what 1.7 puts on the piece's feedback row.
- **Revise** (`direct_revise`): the current EDL, Rye's note and frame pins
  (or the critic's fix ops) in, EDL ops out; `applyEdlOps`, then Check. One
  retry; a second failure keeps the current version and tells Rye why (a
  silent fallback would drop his note). `applyCriticFix` is 1.8's door: ops
  in, a `critic_fix` version out, or the errors.
- **Frame pins** come mapped by 1.5's `timeline.json`. Until it exists,
  `locate(edl, words, sec)` maps an output time to its segment, word and
  beats on the same timeline the renderer uses.

### Live spine, AI fills (Rye's core rule)

- Segments come only from the piece's moments (rule C22): real talking is
  the backbone, its words drive every cut.
- The EDL's `fills` come only from the piece's planned fill intents (each
  names its intent by index) and sit inside the kept words. A fill never
  covers a punchline (a moment's last line), a plan `protect` range, a
  protected pause or, in Divine Union, a reaction hold. A fill that covers
  the picture (cutaway, B-roll, illustrated moment, transition, jump-cut
  cover) starts and ends on a line boundary, so it never cuts away from a
  face mid-line; an overlay may sit inside a line.
- Every fill is `placeholder: true` in M1. The renderer skips placeholders;
  M2's 2.5 renders them. The review room can show them.

### Per-platform versions

- One `versions` entry per platform of the piece: its hook variant, length
  variant, aspect, on-screen text and ending (social plan 3.1 and 3.2; slots
  A TikTok, B Shorts, C Reels, D LinkedIn). Facebook Reels may be a
  re-caption of the piece's Instagram Reel (`recaption_of`), the only
  re-caption allowed.
- Every other pair of versions differs in hook and on-screen text (rule
  C20). The ending is one the platform's edit profile allows (narrowed by
  the lane). Length is picked inside each platform's window; two may
  coincide.
- **The near-duplicate check** (rule C21, code): two versions on the same
  account (YouTube long and Shorts; Instagram Reels, feed and Stories),
  inside one piece or across the order's pieces in the lane, fail when the
  word trigram Jaccard of what they keep is above 0.6 or their hook text is
  the same. Across accounts, two versions fail when they share hook text and
  the same first two seconds. A failure goes back to the Director once; the
  fallback keeps one version per account and warns about the platforms it
  left out. The 90-day posted history is M3's (nothing is posted in M1).
- The social plan's Divine Union `description_suffix` and
  `satire_tag_on_money_mention` are superseded by WP K and are not used.

### Brand kits

- `shared/brand.ts` is the lane's brand-kit interface: `BrandKits.kitFor(
  lane, series)` returns a validated kit. The app uses `FileBrandKits`,
  which reads `docs/lanes/<lane>/brand.json`. Nothing else in the code names
  a font, a color or a box; Check and the Director read the kit.
- Every kit is `status: "draft"`. Divine Union's is Direction A "The
  Ministry" (Newsreader, Schibsted Grotesk, ivory, ink, gold), marked
  provisional: the look is being redesigned, and the new one replaces the
  JSON, not code. Regen Civics (with SEEDS, WP L) and Rye start from the Field Journal
  tokens, each with its own accent. Regen Civics' series overrides: ReGen
  Ship (playful ceiling, its own end card) and Priestess (the AI-as-craft
  disclosure line).
- Divine Union's kit has no disclosure line and its end card never says
  "comedy" (WP K). Fonts are named by file under `assets/fonts/`; the files
  are in `design/exploration-2026-10-15/templates/*/fonts/` today and 1.5
  vendors them.

### Check

Every rule is pure code over the EDL, the word index, the kit and the
profiles; every ceiling is a kit setting. Errors send the Director back
once; warnings travel with the EDL. Ported from video-use (rules 3, 5, 6,
7) and IT Reelsmaker (edges, the 30 to 60 ms dip, the earlier-occurrence
anchor, tone ceilings, virtual camera, pause compression).

| Rule | Check | Kind |
|---|---|---|
| C01 | Segment edges on a word or silence boundary; an edge in a gap under 70 ms counts as inside a word (the dip pitfall) | error |
| C02 | Edge pads within the kit's range (Divine Union 120 to 200, Regen Civics 30 to 120) | error |
| C03 | Audio fade 20 to 40 ms at every segment boundary | error |
| C04 | Average shot length at least the kit's cut floor, per version | error |
| C05 | Protected pauses and the moments' holds never shortened; Divine Union `pause_policy` is `keep` | error |
| C06 | Every caption cue on screen at least max(0.7 s, 0.25 s + 1 s per 17 characters) | error |
| C07 | Caption lead at most 2 frames | error |
| C08 | Caption and beat boxes inside every rendered aspect's safe zone, text fits its box | error |
| C09 | One moving thing at a time: beat animation windows don't overlap | error |
| C10 | Every asset licensed (own, CC0, OFL, Apache-2.0, generated with commercial rights); every sound referenced is a listed asset | error |
| C11 | Every anchor is a word id that exists and sits inside the kept segments (never text, never an earlier occurrence) | error |
| C12 | Every version's length inside the piece's range and its platform's maximum; outside the edit profile's window is a warning | error |
| C13 | Beat kinds, motion durations and motion presets within the kit's tone ceiling | error |
| C14 | Divine Union only: no explicit tell ("comedy", "satire", "parody", `#satire`) in any text (error); kayfabe text triggers, including `price_too_plausible`, become flags (warning, never a block) | error / warning |
| C15 | No em-dash in any text, every lane | error |
| C16 | Shot changes only in a word gap of 0.1 s or at a join; one shot size held at most the kit's ceiling; never open on a wide | error |
| C17 | No hook beat or spoken hook in the first 2 s of a version | warning |
| C18 | A segment outside every enhanced window (it asks for one) | warning |
| C19 | Fills: from planned intents, inside the kept words, never over a punchline, a protected range or pause, or a Divine Union reaction hold; picture fills on line boundaries; placeholders | error |
| C20 | One version per platform; hook and on-screen text differ (re-caption excepted); ending allowed | error (warning in a fallback) |
| C21 | Near-duplicates on one account; same hook and opening across accounts | error |
| C22 | Segments, and their sound, only from the piece's moments and their allowed angles; every source one of the piece's own videos | error |
| C23 | A segment's sound (`audio_from`) is its own source or one synced with it | error |

### Smaller decisions

- `moments` gains `word_from`, `word_to`, `end_hold_ms`, `ord` (the
  piece outline's order), `fits` and `angles` beyond the M1 plan's columns.
- `pieces.edl_version` is set by `setPieceEdlVersion` in
  `shared/status.ts`, in the same transaction as the `edls` row.
- Stations: `mine` joins `STATION_IDS` (stage `story`); `direct` is now
  built, with stage `edit`, the stage its runs load lessons from (0.8 had
  `direct`). Both have Claude recipes; their extra prompt files' hashes are
  recipe params. Trials ship off, so neither has a `TrialPlugin` yet.
- Purposes and caps exactly as M1 plan 2.3. Every run's subject is the order
  id; ledger keys are `paidCallKey(job, step)` with steps
  `chunk-{n}-{i}`, `judge-{b}`, `select-{attempt}`, `stranger`,
  `direct-{attempt}`, `revise-{attempt}`.
- Feedback: 1.7 records Rye's notes; this package gives it
  `recordMomentVerdict` ("more like this" or "not this moment": stage
  `story`, target `piece:<id>`), so mining learns apart from editing.
- Acceptance test 19 (1.2) now scripts the mining and Director runs: its
  pieces walk through two real steps instead of passing through. Its
  assertions are unchanged.

## Tests

As the M1 plan lists: `tests/unit/edl-lint/*.test.ts` (each rule, pass and
fail, with the pitfalls), `tests/unit/edl.test.ts` (round trip, word ids to
output times, a moved cut keeps its beats, `applyEdlOps`),
`tests/unit/mine.test.ts` (chunks with overlap, dedupe, the blind shuffled
judge, at most 2 per premise, a cross-video stitch, Divine Union holds),
`tests/unit/director.test.ts` (a Check failure retries once then falls
back, times never from the model, lane walls both ways),
`tests/acceptance/21-mine-direct.test.ts`; plus `brand.test.ts`,
`edit-profiles.test.ts` and `edl-migration.test.ts`.

## For the coordinator at merge

- Shared files touched in 1.4 blocks: `shared/jobs.ts` (kinds, roles,
  `wakeJobs`), `shared/agent.ts` (purposes), `shared/db/schema.ts`,
  `shared/status.ts` (`setPieceEdlVersion`), `shared/stations.ts` (station
  `mine`; `direct` built with stage `edit`), `app/worker.ts` (specs),
  `app/order-jobs.ts` (step registration), `app/context.ts` (optional
  `brandKits`). New: `app/direct-jobs.ts` (the three specs, `reviseJob` for
  1.7).
- `tests/acceptance/19-order-plan.test.ts` (installs the fake studio before
  Approve), `tests/helpers/fake-agent.ts` (`otherwise`, a fallback
  responder), `tests/unit/roles.test.ts`, `stations.test.ts` and
  `trials.test.ts` (the new kinds and stations in their lists).
- For 1.5: `tests/helpers/edl.ts` has fixture EDLs; `timeline()`,
  `outputTime()`, `beatWindows()` and `captionCues()` are the one way word
  ids become output times. Skip every `fills[]` entry with `placeholder`.
- For 1.7: `approveOddsFor(pieceId)` for the feedback row,
  `recordMomentVerdict` for "more like this", `reviseJob` for a Redo, the
  fallback's check result on the piece.
- For 1.8: `applyCriticFix(pieceId, ops)`; ops are `EdlOp` in
  `shared/edl.ts`.
- 1.3: `checkEdl`'s `windows` takes the enhanced windows (C18 warns until
  then); `scene.sources` reads `order.sources[].sync` for sync groups.
- CLAUDE.md and `docs/contract.md` need the EDL v3 contract and
  `stations/11-mine/`, `stations/12-direct/`.
- For Rye (M1 plan section 8, step 18): the DRAFT brand kits.

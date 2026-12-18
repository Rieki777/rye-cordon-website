# WP 1.8: technical QC and the vision critic

*2026-11-18. Spec: `docs/plans/m1-drop-and-uplevel.md` section 1.8, weave-ins
W1 and W10 (`docs/BUILD.md`). Base: `claude/divine-union-starter-kit-xc4lb4`
(1.1 to 1.4 live). 1.5 (render) and 1.7 (review room) are not merged; this
package meets them through two small interfaces, described at the end.*

## Decisions

1. **QC reads a render through one interface, `QcRenderSource`**
   (`stations/15-qc/loop.ts`). It lists a piece's master and variant renders
   for an EDL version as `QcRender` (ids, keys of the file, contact sheet,
   hook sheet, `layout.json`, size, fps, duration, bytes, the platforms it
   serves). The steps take it from `ctx.deps.qcRenders`; without one (today's
   base, before 1.5 merges) the three QC steps pass through with a log line,
   as 1.5's render steps do with no EDL. The 1.5 merge writes one adapter
   over its `renders` table and sets `deps.qcRenders`.
2. **Face boxes come from QC itself.** 1.5's `layout.json` has text boxes
   and the safe rect but no faces, so QC samples the finished file at 2 fps
   through 1.3's `FaceDetector` (YuNet, or `NoFaceDetector`, which skips the
   face checks and says so in the metrics).
3. **One ffmpeg pass for the filters**, all in 5.1: `blackdetect`,
   `freezedetect` (n=-60dB, so a deadpan hold with small motion is motion),
   `silencedetect`, `ebur128=peak=true`. A second, tiny gray decode
   (32x32 at the file's own fps) gives flicker, cuts and frozen clip starts.
   ffprobe gives container, codecs, size, fps and duration.
4. **A/V offset** is the output audio re-correlated against the source
   window it came from (`shared/sync.ts` `gccPhat`), on up to three segments
   of at least 2 s. The reference spans come from the EDL and its sources
   (`audio/{sourceId}.flac`, `audio_from`), so they need nothing from 1.5.
5. **Protected ranges** (each segment's `protected_pauses` and Divine
   Union's `hold_after_ms`, on the output timeline) excuse silence and
   freeze inside them, with 0.25 s of slack. Dead air outside them is held to
   the lane's maximum (`DEAD_AIR_MAX_SEC`: 1.5 s Divine Union, 1.2 s the
   sincere lanes).
6. **Failures are sorted** into `auto` (loudness and A/V: a re-master or a
   re-render with the measured offset, done by 1.5 through the optional
   `QcRenderSource.remaster`; without it they are flags), `director` (safe
   zone, text on a face: fix ops) and `rye` (a flag on the card).
7. **The rubric (W1 folded with the plan's scores).** Seven dimensions,
   each scored 0, 1 or 2: `hook`, `readability`, `motion_restraint`,
   `brand_fit`, `framing`, `text_placement` (the plan's six) and `hygiene`
   (W1's output hygiene: stray frames, black, an end card held too short).
   A 0 or 1 must carry a timestamp, the problem and one concrete fix, or the
   output is rejected and the run counts as failed. The plan's 1 to 10 is
   derived, never asked for: each dimension `1 + 4.5 x score` (1, 5.5, 10),
   and the overall score `1 + 9 x total / 14`. Coarse scores are what a
   model gives consistently; the 1 to 10 is for Rye's card. Five pass or
   fail checks (text over a mouth, outside the safe box, illegible, off-brand
   color, an end card under 1.5 s). The critic **rejects by default**: any
   failed check or any dimension at 0 fails the round.
8. **Fix ops: a closed list of six** (`move_beat`, `shorten_text`,
   `caption_band`, `framing`, `swap_template`, `drop_beat`, zod in
   `stations/15-qc/fixes.ts`), each compiled to 1.4's EDL ops and applied
   through `applyCriticFix` (1.4's `applyEdlOps` plus Check). The critic names
   times, never word ids; code maps a time to a word with `locate()`. Five of
   the six map onto ops 1.4 already has. `caption_band` needed one new,
   optional field, `captions.band` (`kit`, `upper`, `lower`), with
   `captionBox()` in `shared/brand.ts` and Check C08 measuring the banded box
   (Check coverage). The renderer must read it at the 1.5 merge.
   A fix set that fails Check is tried op by op and the passing ones kept.
   When nothing compiles or passes, the critic's fixes go to the Director as
   a `direct_revise` note ("when an op needs words").
9. **The loop runs through the flow.** A fix makes EDL v(n+1); the piece
   driver then finds `render_master` not done for the new version, so the
   master re-renders, `qc_master` and `critic` run again. At most two fix
   rounds (`MAX_FIX_ROUNDS`); the critic judges a third time without fixing,
   and that verdict is what Rye sees. A round that passes ends the loop.
10. **Divine Union.** The lane's `critic.md` has no timing, pace or joke
    dimension, and none of the six ops touches a segment, so the critic can't
    change timing. Everything the critic writes that Rye sees goes through
    `scrubTell()`: in a kayfabe lane "comedy", "satire", "parody" and the
    rest of `EXPLICIT_TELL` never reach him.
11. **Money.** The critic is the `critic` purpose (`CRITIC_MODEL`, caps 3
    turns and $0.10, both required), reserved in the ledger under the critic
    job's paid-call key, subject the order id. Its parsed result is
    checkpointed in R2 under that key (`shared/checkpoint.ts`, lifted out of
    1.4's `mine.ts`, which now uses it too), so a retry never pays twice.
12. **Live spine.** QC flags (`fill_covers_talking`) every picture fill
    placeholder whose output range has words spoken while a face is on
    screen (words alone when there is no face model).
13. **Learning.** The critic loads `critic`-stage lessons through
    `lessonsFor()` and Rye's recent `critic`-stage notes. 1.7's gate already
    records "approved a piece the critic flagged" and "killed a piece the
    critic passed" from `materials.critic`, which `withQc()` fills (decision
    15); `criticAgreement()` in `shared/metrics.ts` is "critic agreed with
    Rye" per lane.
15. **The review room (1.7, merged during this package).** QC plugs into
    its `ReviewSource` seam and changes none of its logic: `withQc(source)`
    (`stations/15-qc/review.ts`) fills `materials.qc` (technical QC on the
    master and every variant; a variant not yet through QC is a flag) and
    `materials.critic` (the last round's verdict, 1 to 10 score and notes).
    1.7's own `isClean()` then makes a piece batchable. `app/main.ts` wraps
    `noMaterials` today; the 1.5 merge wraps its renders' source the same way.
14. **qc_results** adds `piece_id`, `edl_version` and `role` to the plan's
    columns, so the loop and `qcClean` need no join to 1.5's table, and a
    unique key on (render, layer) so a retry never writes twice. Migration
    0017_qc on this base (after 1.7's 0016_review); the merge regenerates it
    as 0018_qc after 1.5's 0017_renders.

## Review fixes (2026-11-19)

- **Nothing unjudged batches.** A master through technical QC with no
  critic round reads as flagged ("The critic didn't run"); 1.7's `isClean`
  needs the critic's pass whenever QC ran; a dead critic job writes a
  handoff row that says so.
- **Cards no edit may lose.** Check C24 (the series' disclosure line, word
  for word), C25 (an end card for every `end_card` ending; a beat when the
  kit requires end cards) and C26 (Divine Union: no anchored beat on a
  punchline or over a reaction hold) hold the Director, its revise, the
  critic and the fallback (which now carries the disclosure). `compileFixes`
  refuses every op on a disclosure, dropping or swapping a needed end card,
  and `move_beat` onto a Divine Union punchline or hold.
- **Fix rounds only where they help.** A critic pass applies only
  Director-class technical fixes; Rye-class and unmastered failures go to
  Rye. Divine Union never takes the revise fallback (it could move timing).
  The round follows `edls.made_by = critic_fix` (a critic-origin revise is
  saved as one); `applyCriticFix` refuses a version that is no longer the
  newest; the critic job carries its master's render id. A deploy mid-run
  hands the job back and is never recorded as a judgment.
- **Only the newest attempts count** (`stations/15-qc/view.ts`): a newest
  master or variant still rendering, failed, or not through QC is a flag.
- **Bounded protected ranges.** Each ends at the next word, never covers
  speech, and stops at `QC_PROTECTED_MAX_SEC_KAYFABE` (4 s) or
  `QC_PROTECTED_MAX_SEC` (2 s); the EDL refuses a pause or hold over 10 s.
- Code moves a stuck-out caption to the other side; the edit's fades reach
  the black check; silence under the end card is no dead air; layout boxes
  are scaled to the render's pixels; "critic agreed with Rye" reads
  `metrics.critic_pass`; the critic's revise fallback has its own message.

**Worst-case spend per piece** (Claude, at the caps): each critic round is
at most 2 runs (W1's one retry) at $0.10, and a piece has at most 3 rounds
(`MAX_FIX_ROUNDS` 2, then a judging round): $0.60. In a sincere lane each
fix round may fall back to one `direct_revise` job (2 runs at $0.30): at
most 2 x $0.60 = $1.20 more, so $1.80 a piece. Divine Union never revises:
$0.60. A re-mastered master reuses its verdict and pays nothing.

## Files

- `stations/15-qc/detectors.ts` (pure parsers and checks), `technical.ts`
  (the ffmpeg passes), `critic.ts`, `fixes.ts`, `loop.ts` (interface, rows,
  steps), `view.ts` (newest attempts, `qcMaterials`, `qcClean`), `review.ts`
  (`withQc` for 1.7's room); `app/qc-jobs.ts`
  (the `qc` and `critic` job specs).
- `prompts/critic.md`; `docs/lanes/{divine-union,regen-civics,rye}/critic.md`.
- `shared/checkpoint.ts`; small blocks in `shared/jobs.ts`,
  `shared/agent.ts`, `shared/stations.ts`, `shared/db/schema.ts`,
  `shared/edl.ts`, `shared/brand.ts`, `stations/12-direct/check.ts`,
  `shared/metrics.ts`, `app/context.ts`, `app/worker.ts`,
  `app/order-jobs.ts`.

## Tests

- `tests/unit/qc-detectors.test.ts`: parsers and pure checks.
- `tests/unit/critic.test.ts` (fake agent): images reach the run, caps and
  ledger, checkpoint reuse, the W1 rule, fix ops against the closed list,
  scrubbing, Divine Union has no timing dimension, lane walls.
- `tests/unit/qc-fixes.test.ts`: each op compiles; `caption_band` through Check.
- `tests/unit/qc-loop.test.ts` (MySQL, fakes): a safe-zone failure becomes
  an op, EDL v2 and a new master render, then passes; two fix rounds then
  Rye; `qcClean`.
- `tests/unit/qc-hardening.test.ts` and `tests/unit/edl-lint/cards.test.ts`:
  the review fixes above.
- `tests/unit/prompts.test.ts` (W10): every `prompts/*.md` keeps its
  required sections and placeholders.
- `tests/integration/qc.test.ts` (real ffmpeg): a black gap, a freeze, a
  loudness miss, a 120 ms A/V offset and a frozen first frame are caught; a
  clean file passes; a 1 s deadpan hold passes.
- `tests/acceptance/24-qc-critic.test.ts`: master, QC fail, fix, pass,
  variants (package is 1.6b, not built: it passes through).

## Deferred

- The frozen-first-frame **trim** for image-to-video clips: M2 (generated
  fills). The detector is here.
- Auto re-master and re-render with an offset: 1.5 implements
  `QcRenderSource.remaster`; until then those failures are flags.
- A review source over 1.5's renders (the room's media): 1.5 has none yet,
  so `withQc` wraps `noMaterials`; a renders source is wrapped the same way.

## Wired at the 1.5 merge (2026-11-19)

- `deps.qcRenders` is `rendersSource(db)` (`stations/15-qc/renders-source.ts`,
  the one place QC reads `renders`), set in `app/main.ts`; the review room's
  source is `withQc(noMaterials, () => deps.qcRenders)`.
- `graphics/vars.ts` places captions in `captionBox(kit, aspect, captions.band)`.
- `review-assets.ts` scales the contact and hook sheets to at most 1568 px
  on the long edge (`sheetFit`).
- Steps: `qc_master` and `critic` after `render_master`, `qc_variants` after
  `render_variants`. Acceptance 22 and 24 run 1.5's real render steps with
  the fake renderer and 1.8's QC over the renders table.
- Migration `0018_qc`, after `0017_renders`.
- 1.7: batch approve's "passed QC with no flags" is 1.7's `isClean()` over
  `withQc`'s materials, the same rule as `qcClean(db, pieceId, renders)`.


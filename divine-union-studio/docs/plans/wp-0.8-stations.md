# WP 0.8: swappable stations and shadow trials

*2026-11-17. Board row 0.8, the last M0 package. Sources:
`docs/plans/2026-11-17-the-studio.md` section 10 part 1 ("Built in swappable
pieces"), and what 0.4 (gates, `decideGate`), 0.6 (routes,
`runWithShadow`) and 0.7 (`recordFeedback`, `lessonsFor`) left in place.*

## Goal

Every station is a piece with a versioned recipe. A new tool is tried in
shadow on real work, Rye compares the two outputs blind, and only his word
switches the station to it.

```
 station job --(real output, as today)--> brief / transcript --> cut, review, later publish
      |
      +-- offerTrial(station, subject) --sampled?--> snapshot current output (R2 trials/)
                                                   --> trial job (worker): candidate recipe, dry run,
                                                       ledger tagged trial_id, under the trial's cap
                                                   --> R2 trials/<trial>/<sample>/candidate.json
                                                   --> compare gate + Telegram card, A and B in random order
 Rye: A better | B better | Same | Neither (+ a note) --> decideGate --> trial_samples verdict
                                                                     --> feedback_events (taste, stage = the station)
 /trial adopt 3 --> station_recipes: the station's current recipe from now on
```

## 1. The station registry (`shared/stations.ts`)

Stable ids: `capture`, `transcribe`, `story_brain`, `cut`, `review`,
`lessons` (built), and `enhance`, `direct`, `graphics`, `voice`, `music`,
`broll`, `generate`, `package`, `publish` (not built yet).

Each station has a label, its memory stage (the `stage` its feedback events
carry: `story` for the story brain, so its compare verdicts reach the story
brain's lessons; the station id for the rest), and a default recipe built
from config.

A **recipe**:

| field | what |
|---|---|
| `station` | the station id |
| `impl` | the implementation's name: `deepgram`, `whisper`, `claude`, `ffmpeg` |
| `version` | the implementation's code version, bumped when its code changes what it makes |
| `routes` | provider routes or providers it calls: `deepgram`, `anthropic`, route names from `shared/providers/routes.ts` |
| `prompt` | `{ file, hash }`: the prompt file and the first 12 hex of its SHA-256, read when the recipe is resolved, so a run records the prompt it really used. Null without a prompt |
| `params` | the key settings: models, the fallback |

`recipeRef(r)` is one line (`claude@1 model=x long=y prompt=story-brain.md#ab12cd34ef56`).
`fingerprint(r)` is a hash of the whole recipe, so two recipes compare in one step.

`currentRecipe(db, config, station)`: the adopted recipe in `station_recipes`
if there is one, else the default; the prompt hash is filled in fresh.
`adoptRecipe(db, recipe, trialId)` writes `station_recipes`.

**Recording.** Every station run records the recipe it ran with:
- on its job row: `jobs.recipe` (JSON), through `jobs.ts` `recordRecipe()`, the generic place any station uses;
- in the contract for the story brain: `brief.ext.story_brain.recipe` (the contract's `ext.{station}` rule), next to `run.model`.

`/recipes` lists every station and its current recipe; stations not built
yet show the routes they will use.

## 2. Trials (`shared/trials.ts`, migration `0010_trials`)

`trials`: `id` (a small number, for `/trial stop 3`), `station`, `status`
(`active`, `stopped`), `stop_reason` (`rye`, `cap`), `decision` (null,
`adopted`, `kept`), `current_recipe` and `candidate_recipe` (JSON, as at
start), `lane` (null for every lane), `sample_every` (1 in N jobs, default
5), `cap_usd` (default $5), `started_at`, `stopped_at`, `decided_by`.

`trial_samples`: one row per eligible job the trial saw, unique on
`(trial_id, subject)`, so a retried or re-run station never counts twice.
`seq` (1, 2, 3...) decides sampling: the 1st, then every Nth after it, so a
slow lane still gets its first comparison at once. Sampled rows carry the
current output's R2 snapshot, the candidate's output, both recipes as run,
`a_is` (which side shows as A, chosen at random), the compare gate, the
pick (`a`, `b`, `same`, `neither`), the verdict it means (`current`,
`candidate`, `same`, `neither`), Rye's note, and an error if the candidate
failed.

One active trial per station. A trial's lane filter picks which jobs it sees.

**The candidate never reaches publishing.** It runs in its own `trial` job
(worker role), after the real output is saved, so it never delays or fails
the real stage. It runs dry: the story brain candidate runs with
`dryRun` (no brief row, no clips, no canon, no status change); the
transcribe candidate never writes `transcripts` or moves the upload. Its
output lives only under `trials/<trial>/<sample>/` in R2 and in
`trial_samples`, which nothing downstream reads. A trial bug is logged and
reported, never thrown into the real stage.

**Money.** The candidate's paid calls go through the ledger as usual, under
the job's lane (so the lane's budget and the Studio cap apply), with
`spend_ledger.trial_id` set and "(trial N)" in the note. `reserve()` also
refuses a trial call that would take the trial past its `cap_usd`
(`TrialCapReached`, a `BudgetExceeded`); the trial then stops itself with
reason `cap` and Rye hears once. Claude runs pass the tag through
`runAgent`; provider-layer calls pass it in `CallContext.trial`.

## 3. The comparison gate

Gate kind `compare` (new), subject `trial:<sampleId>`, decided through
`decideGate()` like every gate. Its decisions are `a`, `b`, `same`,
`neither`; the gate ends in a new status `decided` (the `stage_metrics` view
counts only approved, redo and killed, so compare gates stay out of the
clip numbers). The compare effects (in `shared/gates.ts`, beside the clip effects) write the pick and
verdict on the sample and record a feedback event in the same transaction:
kind `taste`, the lane, `stage` = the station's memory stage, target
`trial:<sampleId>`, text naming what was preferred and Rye's note. A note
sent after the tap goes through `decideGate` with the same pick and adds to
the sample and the memory.

Telegram card (text; each side's summary capped so the card stays under
Telegram's 4096 characters):

```
Trial 3, #12: which transcript is better? Judge blind.

A
<summary>

B
<summary>
```

Buttons `A better`, `B better` / `Same`, `Neither`
(`c:<gateId>:a|b|s|n`). After a tap, one line says which was which and the
score, as a force-reply: Rye's reply is the optional note.

Summaries never name the engine, model or cost. Transcribe: speakers, words,
and the opening lines. Story brain: each clip's window, hook and first
title, and the long-form call.

## 4. Commands (Rye only; the ear already turns partners' commands away)

- `/recipes`: each station's current recipe, and the trial running on it.
- `/trial <station> <impl> [key=value ...] [every=5] [lane=seeds] [cap=5]`
  (`rate=` is the same as `every=`):
  starts a trial. `/trial transcribe whisper`, `/trial transcribe deepgram model=nova-2`,
  `/trial story_brain claude model=claude-opus-4-1`, `/trial story_brain claude prompt=story-brain-next.md`.
  Refused when the candidate is the current recipe, a key is unknown, a
  prompt file is missing, or the station already has an active trial.
- `/trials`: active and recent trials with the score so far, samples seen,
  waiting and failed, and the trial's spend against its cap.
- `/trial stop 3`: stops sampling and keeps the current recipe (decision
  `kept`). Cards already out still count.
- `/trial adopt 3`: on Rye's word only, switches the station's current
  recipe to the candidate (decision `adopted`). Nothing adopts by itself.

## 4a. After review (2026-11-17)

- **Adopt guards.** `/trial adopt N` refuses, and says why, when no
  comparison was decided, when the candidate's latest run failed (a typo'd
  model refused every time), or when the trial was measured against a recipe
  the station no longer runs (a later adoption). `/trial adopt N anyway` is
  Rye's word over the record. Adopting runs the plugin's `forProduction()`:
  settings a trial turns off come back from config (transcribe's whisper
  fallback), so trial-only overrides never go live.
- **Picks in memory.** A pick with no note is a `taste` event saved as
  folded (`recordFeedback({ record: true })`), so no lessons run reads it.
  A note is taste for the lessons run only at a `LESSON_STAGES` stage
  (`story`); at any other (transcribe) it is kept folded. The text names no
  recipe, model or prompt ("On a blind comparison of two briefs, Rye
  preferred the new one: ..."). Decided compare gates count in
  `stage_metrics` as stage `compare` (the view is redefined in 0010), and
  `/stats` shows them as "Blind comparisons: N picks".
- **Fast taps.** The sample moves to `shown` only from `queued`, so a pick
  that lands while the card is going out is never overwritten.
- **Headroom.** A trial's reserve is refused (`TrialHeadroom`) when it would
  take its lane's budget, the Studio cap, or the day's Claude budget past
  80%. The sample is skipped, Rye hears once a day per budget, and real work
  never sees it.

## 5. Wired today

- **transcribe**: `deepgram@1` (model from `DEEPGRAM_MODEL`, whisper
  fallback if set). Candidates: `deepgram` with another `model`, or
  `whisper` (local whisper.cpp, free; needs `WHISPER_BIN`). Text-only ideas
  are not sampled.
- **story_brain**: `claude@1` (models from `STORY_BRAIN_MODEL` and
  `STORY_BRAIN_MODEL_LONG`, prompt `prompts/story-brain.md`). Candidates:
  another `model`/`long`, or another `prompt` file in `prompts/`.

**A later station plugs in** with a `TrialPlugin` in `app/trials.ts`
(`candidate()` to build a recipe from `/trial` args, `current()` to
snapshot the real output, `run()` to make the candidate's dry, and
`show()` for the card) and one `offerTrial(ctx, station, subject)` call after
its real output is saved. A provider-route station names routes in its
recipe; a candidate that uses a new tool is a new route in
`shared/providers/routes.ts` plus a trial whose recipe names it.

## 6. Tests

- recipes: defaults from config, the prompt hash follows the file, the job
  row and the brief record the recipe a run used, adopted recipes win;
- sampling: 1st then every Nth, the lane filter, idempotent per subject,
  stopped trials sample nothing;
- the candidate never leaks: with every job sampled and a candidate that
  writes something different, the brief, the transcript, the clips and the
  cards are the current recipe's; the candidate's output lives only under
  `trials/`;
- blind labels: both orders, the card never names a recipe, and the verdict
  maps back through `a_is`;
- the ledger: trial calls carry `trial_id` and the note, count in the lane,
  and the cap refuses and stops the trial;
- adopt switches the recipe the next run uses; stop keeps it;
- the commands are Rye's only.

## Decisions for the coordinator

- Compare gates end in a new status, `decided`, rather than reusing
  `approved`, so the stage metrics stay clip-only.
- The story brain's verdicts carry stage `story` (the memory stage the story
  brain loads), not `story_brain`.
- Sampling is by count (1st, then every Nth), not by hash, so low volume
  still gets comparisons.
- Provider-route candidates outside the routing table are out of scope: a
  new tool is a new route first.

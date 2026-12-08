# WP 0.1: lanes in the code

*Plan, 2026-11-17. Board row 0.1 in `docs/BUILD.md`. Master plan section 3
(Lanes) and section 8. The hardcoded spots come from
`docs/research/2026-11-17/inventory.md`, section 5.2.*

**Goal:** every run, row and card belongs to one lane. Divine Union keeps
working exactly as today; its satire and kayfabe rules run only in its lane.

**Lanes in this package:** `divine-union`, `seeds` (ReGen Ship is a series
inside it), `regen-civics` (Amora content may come through it for now),
`rye`. No Amora lane.

## Decisions

- Lane ids are strings in the database (`varchar(32)`), checked in code
  against the registry, so a new lane needs no enum migration.
- The brief carries `lane` and `series`. Both default on read
  (`divine-union`, `null`), so every stored v2 and v1 brief stays valid and
  `schema_version` stays 2. Stations learn the lane from the brief, as the
  contract rule requires.
- Kayfabe and satire are two registry switches, both on only for Divine
  Union. Kayfabe: the deterministic flag scan, `#satire` on money captions,
  the `SATIRE_TELL` contract rule, `kayfabe.md` in the prompt. Satire:
  `laugh_type` is required on gold moments.
- A sincere lane runs no deterministic flag triggers unless its `bible.md`
  opts in with a line such as `Flag triggers: health_claim`. The emergency
  check after transcription stays on for every lane: it routes a distressed
  person to Rye, which CLAUDE.md rule 1 requires everywhere.
- Em-dash removal stays on for every lane (a voice rule for all Rye sees).
- Lesson stages: `story, bible, board, shot, edit, package`. Existing rows
  map from scope: `clips` and `general` to story, `edit` and `longform` to
  edit, `captions` to package. The story brain reads story, edit and package.
- Commands without a lane argument use `DEFAULT_LANE`. Replies name the lane
  only when it isn't the default lane, so today's texts stay the same.
  Review cards always name the lane.

## File by file

**New**
- `shared/lanes.ts`: the registry (id, name, label, tone, kayfabe, satire,
  docs dir, default formats, hashtags, series), `laneOf`, `laneFromText`
  (`#du`, `#seeds`, `#ship` = seeds plus series "ReGen Ship", `#civics`,
  `#rye`), `parseLaneArg` for commands, `laneLabel`.
- `docs/lanes/README.md`: what a lane folder holds and what is read at run time.
- `docs/lanes/divine-union/`: `canon.md`, `voice.md`, `what-works.md`,
  `kayfabe.md`, `real-offers.md` moved here with `git mv`, plus
  `story-brain.md` (the show-specific part of the story-brain prompt).
- `docs/lanes/{seeds,regen-civics,rye}/bible.md`: DRAFT bibles (audience,
  promise, tone, banned moves, voice notes, flag triggers), drawn from the
  plan docs only.
- `drizzle/0005_lanes.sql`: one migration, all lane columns together (after 0.2's `0004_jobs`).
- Tests: `tests/unit/lanes.test.ts`, `tests/unit/lane-walls.test.ts`,
  `tests/unit/lane-intake.test.ts`.

**Schema (`shared/db/schema.ts`), grouped under one comment**
- `uploads.lane` (default `divine-union`), `uploads.series` (null).
- `briefs.lane`, `feedback.lane`, `lessons.lane`, `canon_inbox.lane`: not
  null, default `divine-union`.
- `agent_runs.lane`: nullable, default `divine-union` (a `/check` run has none).
- `lessons.stage`: enum, default `story`, then the scope mapping above.
- The continuity digest is not stored; it is filtered by `briefs.lane`.

**Shared**
- `config.ts`: `DEFAULT_LANE` (default `divine-union`) to `config.defaultLane`.
- `contract.ts`: `lane`, `series` on the brief; `laugh_type` optional in the
  schema, required by `checkBrief` in satire lanes; `SATIRE_TELL` only in
  kayfabe lanes; the real-offers error names the lane's file;
  `modelOutputJsonSchema(lane)` keeps today's schema for Divine Union and
  drops `laugh_type` elsewhere.
- `kayfabe.ts`: triggers become a parameter (default: all, as today);
  `flagTriggersFor(lane, bible)`; `applyRequiredHandling(brief, {satireTell})`.
- `learning-docs.ts`: `loadLearningDocs(db, docsDir, lane)` reads only
  `docs/lanes/<lane>/`, that lane's approved canon items, lessons (story
  brain stages), reviews and examples.
- `lessons.ts`: `activeLessons(db, {lane, stages})`, `liveLessons(db, lane)`.
- `feedback.ts`: `recordFeedback` stores the brief's lane; every read takes
  a lane (`unfoldedFeedback`, `earlierFeedback`, `recentFeedback`,
  `examples`, `reviewStats`).
- `canon.ts`: `addCanonItems(..., lane)`, `canonWithStatus(db, status, lane?)`.
- `agent.ts`: `AgentRequest.lane` is required (null only for `/check`) and logged.

**Stations and app**
- `stations/01-capture/ingest.ts`: picks the lane from the caption, note or
  idea text, else `config.defaultLane`; the ack names a tagged lane.
- `app/inbound.ts`: a later note with a lane tag moves the upload while no
  card is out.
- `stations/03-story-brain/*`: the system prompt is `prompts/story-brain.md`
  (now lane-neutral, with `{{lane_name}}`, `{{lane_tone}}`, `{{lane_rules}}`)
  filled from the registry and the lane's `story-brain.md`; the user prompt
  carries only that lane's files, lessons, reviews and digest; flags and
  handling follow the lane. Redo does the same from the brief's lane.
- `stations/05-review/card.ts`: the first line names the lane (and series).
- `stations/05-review/learn.ts`: one capped run per lane, on that lane's
  reviews and lessons; ops may set `stage`. `prompts/lessons.md` is lane-neutral.
- `app/worker.ts`: the lessons stage runs each lane that is due.
- `app/commands.ts`: `/lessons [lane]`, `/lessons refresh [lane]`, `/stats [lane]`.
- `scripts/brief-validate.ts`, `scripts/canon-merge.ts`: per-lane paths.
- `CLAUDE.md`, `README.md`, `docs/contract.md`, prompts: new doc paths.

## Tests first

1. Registry and hashtag parsing (unit).
2. Contract: a seeds brief without laugh types validates; a Divine Union one
   without them fails; every existing fixture and v1 upgrade still passes.
3. Kayfabe: no `pseudo_medical` on seeds narration that says "energy" and
   "field"; it fires when the bible opts in; Divine Union unchanged.
4. Intake: each hashtag sets lane and series; no hashtag uses `DEFAULT_LANE`.
5. Walls: a seeds story-brain run, redo and lessons run see no Divine Union
   canon, kayfabe, lessons, reviews or digest lines, and the reverse.
6. Commands: `/lessons seeds`, `/stats seeds`.

Every existing test keeps passing; where a path or a card's first line
changes, the expectation moves with it and keeps its strength.

## Left for later packages

- Brand kit per lane in the renderer (`stations/04-cut/plan.ts` LAYOUT): 1.4.
- Per-lane budgets: 0.3. Per-lane Telegram topics and accounts: later.
- `/lane new`: later.

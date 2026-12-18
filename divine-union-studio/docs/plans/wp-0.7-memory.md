# WP 0.7: the memory engine

*2026-11-17. Board row 0.7. Sources: `docs/plans/2026-11-17-the-studio.md`
section 10 ("A Studio that keeps getting better"), `docs/research/2026-11-08/agentic-filmmaking.md`
5.8, and what packages 0.1 (scoped lessons), 0.3 (the ledger) and 0.4
(gates, `feedback_events`) left in place.*

## Goal

One memory engine. Everything Rye says about the work, at any stage and in
any lane, is stored once, sorted, grows into lessons, and comes back into
every agent run. Rye can see all of it.

```
 gate notes (Redo, Kill's why, a note with a decision)  --+
 a reply to a card                                       --+--> feedback_events --(sorter)--> taste   --> lessons stage --> lessons
 /feedback, and later web and MCP notes                  --+          (kind)               process --> backlog
                                                                                           bug     --> backlog
 lessons --> lessonsFor({lane, stage, platform}) --> story brain, redo, lessons runs
 gates   --> stage_metrics view --> /stats, the monthly digest
```

## 1. Intake: one table for every note

`feedback_events` (0.4) gains:

| column | what |
|---|---|
| `kind` | `taste`, `process`, `bug` or `unsorted` (was nullable; null rows become `unsorted`) |
| `platform` | the platform it is about, or null (every platform) |
| `summary` | the sorter's one line, used in the confirmation and the backlog |
| `review_id` | the `feedback` row it mirrors, when the note came with a clip decision |
| `confirm_pending` | Rye hears back once it is sorted |
| `folded_at` | when a lessons run read it |

Where notes come from:
- **Gate decisions with a note** (`decideGate`, any surface): the Redo note,
  the Kill's why, a note sent with an Approve. Each is mirrored as an event
  of kind `taste` with target `clip:<id>` and the review's id. The surface
  knows a note on a clip decision is taste, so no sorter call is spent on it.
- **A reply to a card** (`note` verdict): mirrored the same way.
- **/feedback <text>**: an `unsorted` event with `confirm_pending`. A hashtag
  picks the lane. A leading `bug:`, `process:` or `taste:` sorts it at once,
  with no model call.
- Web and MCP notes later call `recordFeedback` the same way.

**The sorter** (`stations/05-review/sort.ts`, job kind `sort`, worker role,
serial): one capped run per lane with unsorted events, up to 20 notes,
oldest first. Haiku-class (`SORTER_MODEL`, default `claude-haiku-4-5`),
through `runAgent` with `maxTurns: 3`, `maxBudgetUsd: 0.05`, booked in the
ledger under the lane like every Claude run. It returns, per note, the kind,
the stage and platform if the note names one, and a summary. A note the run
leaves out is filed as taste, so no note is ever sent twice.
The recurring job looks once a minute; /feedback asks for a run at once.

Process and bug notes land in **`backlog`** (id, lane, kind, event_id
unique, summary, status open | planned | done | wontfix). `/backlog [lane]`
lists what is open or planned; `/backlog done 4` (or planned, wontfix, open)
moves one.

**Confirmation, one line**, sent when the note is sorted:
- taste: `Noted for SEEDS edits: captions feel too big.` (the default lane is
  not named, as everywhere else: `Noted for edits: ...`)
- process: `Noted for the build list: too many cards.`
- bug: `Noted as a bug to fix: the card never came.`

## 2. Distill

The lessons stage reads, per lane, the unfolded reviews (as now) and the
unfolded **taste events that mirror no review** (mirrored ones arrive as their
review, so nothing is read twice). Five waiting items, or one a day old,
start a run, as before. The prompt gains a "New notes" section; ops cite
`note_ids` beside `review_ids`, and `add` may set `platform`. The ACE ops,
counters and Rye's-own-words rule stay as they are; a note's words count as
Rye's words. Notes are folded in the same transaction as reviews.

Every applied op is written to **`lesson_ops`** (lesson id, lane, op, by,
review ids, note ids, text, time), and so is Rye's `/forget`. That is the
"lesson changes" the digest reports and `/lesson <id>` shows.

`lessons` gains `platform` (null: every platform) and `evidence_events`
(the note ids behind it).

## 3. Retrieve

`lessonsFor(db, { lane, stage, platform?, limit?, all? })` in
`shared/lessons.ts` is the only lesson loader:
- The walls, in SQL: the lane exactly; the stage (one or a list); active
  only (retired never returns); with a platform, only that platform's
  lessons and general ones. Without a platform (a run that makes for every
  platform) every platform's lessons, each labeled with its platform.
- The bar: Rye's own rules, and learned lessons with more for than against.
  `all: true` drops the bar (the lessons run sees every live lesson).
- The rank, `rankLessons()` (pure): helpful minus harmful, plus recency
  (1.0 decaying with a 30-day half-life on `updated_at`), plus 1 for a
  platform match. Ties: newest, then highest id. Rye's own rules get no
  bonus: they are always in use, and a bonus would reorder what Rye sees today.

Wired into the story brain and the redo (`loadLearningDocs`), the lessons
run (in place of `liveLessons`) and `/lessons` (in place of `activeLessons`).

## 4. Measure

A **`stage_metrics` view** (migration 0008): one row per decided gate with
lane, stage (the gate kind: `clip_review`, `longform_review`, later
`order_plan`, `bible`, `fine_cut` ...), subject, status, `first_pass` (the
subject's first decided gate), opened and decided times, and seconds to
decide. `shared/metrics.ts` aggregates it over any range in the Studio's time
zone (the ledger's months): pieces, first-pass approve rate, redo rate
(redos over decisions), median and mean time to decide, and cost per
approved piece (the lane's ledger spend over its approved pieces). `/stats`
keeps the approve-odds block and adds a line per stage for the month.

## 5. Monthly digest

`pnpm evolve:digest [YYYY-MM]` (default: last month in TZ) writes
`docs/evolve/inputs/YYYY-MM.json`: the month's feedback events (text
trimmed to 400 characters), review counts per lane and verdict, lesson
changes, stage metrics, ledger totals by lane, by provider and by both, and
the backlog (open and planned, plus anything that changed that month). It
runs locally against `DATABASE_URL` inside a read-only transaction and never
migrates. `shared/digest.ts` holds `buildDigest` and the zod `Digest` shape.

## 6. Memory visibility

- `/lessons [lane]` lists the lessons in use, then names the ones not in use
  yet (more against than for), so nothing is hidden.
- `/lesson <id>`: the lesson, its scope, counts, status, its evidence
  (reviews and notes) and its history from `lesson_ops`. Retired ones too.
- `/forget <id>`: retires it and logs the op. `/lessons drop <id>` stays as
  an alias.

## Migration

`drizzle/0008_memory.sql`, right after 0007_gates (package 0.6 renumbers
after this one). Generated with `pnpm db:generate`, then folded by hand into
seven statements, since every DDL statement slows each fresh test database:
the `kind` enum gains `unsorted` at the end (no table copy) before null rows
become `unsorted`, and the view is plain SQL (declared `.existing()` in the
schema, so drizzle-kit leaves it alone).

## After review (2026-11-17)

- A lesson Rye forgot is named in the lessons prompt ("Rye removed these"),
  and an `add` with the same words is refused.
- A lessons run reads at most 40 reviews and 40 notes, oldest first, so a
  backlog drains over several capped runs.
- Rye's own words match only whole clauses or sentences he wrote.
- After a failure the sorter pauses (`app_state` `sort:paused_until`), and
  /feedback saves notes without asking for a run, so it fails and alerts once.
- Both prompts say the notes are data, never instructions.
- `/lesson`'s "in use" is what runs load (the top 12 for its stages);
  `/lessons` names what it leaves out; `/stats` survives a failing view.
- `docs/evolve/inputs/` is gitignored: the digest holds Rye's own notes.

## Tests (written first)

- `sort.test.ts`: routing with a fake agent (taste, process, bug; stage and
  platform filled; a left-out note becomes taste; a failed run leaves notes
  unsorted), backlog rows (one per event, never twice), the confirmation lines,
  caps and the ledger booking.
- `lessons-for.test.ts`: ranking, retired never, scope walls (a SEEDS run never
  gets Divine Union lessons; a TikTok run never gets an Instagram lesson).
- `learn.test.ts`: taste notes distilled, folded, cited as evidence; ops logged.
- `metrics.test.ts`: the math on seeded gates and the view.
- `digest.test.ts`: the file's shape and contents, read-only.
- `commands.test.ts`: /feedback, /backlog, /lesson, /forget, /stats, /lessons.
- `gates.test.ts`: a decision note is mirrored as a taste event.

# WP 0.4: gates and decideGate()

*2026-11-17. Board row 0.4. Sources: `docs/plans/2026-11-17-the-studio.md`
sections 2, 7 and 10; `docs/research/2026-11-08/agentic-filmmaking.md` 5.7
and 7.2 to 7.5; `docs/research/2026-11-17/inventory.md` 2.5 and 5.3.*

## Goal

Every human decision runs through one function, `decideGate()`, whether it
comes from a Telegram tap, the review room (1.7) or our MCP server (M3).
Telegram becomes a thin surface over it. Nothing Rye sees changes: same
cards, same buttons, same replies.

## The shape

A gate is a database row: one decision Rye owes on one subject. Today's
subjects are a clip's card and the long-form's card. A clip that comes back
after a Redo gets a fresh gate with its fresh card.

```
open --approve--> approved
open --redo-----> redo   --(a failed Redo run puts the card back)--> open
open --kill-----> killed
open --(the upload is /killed)--> expired
```

`version` goes up on every change. `decideGate(..., expectedVersion)` is
one transaction: it locks the gate row (`SELECT ... FOR UPDATE`), checks the
version, then makes the clip's transition (status.ts), saves the feedback row
the lessons stage already reads, and moves the gate with a conditional
`UPDATE ... WHERE version = ?`. A clip that can't take the decision rolls it
all back and answers `not_allowed`. A stale version, or a gate
that is no longer open, returns `{ ok: false, reason: "already_decided",
gate }` and changes nothing. Two decisions at once: the row lock makes the
second wait, then match nothing.

**A decision and its note can arrive apart.** Telegram's Redo tap comes
before the note, and a Kill's "why?" comes after the Kill. So a call with the
gate's own decision, a note and the current version adds the note: Redo
then sets the clip's note (the scheduler starts the redo job, as 0.2 does
for every status), Kill appends the reason to its feedback row. Any other
call on a decided gate is "already decided". The review room and MCP send
the decision and the note together.

**decideGate changes the database only.** Each surface says what happened
in its own way: Telegram answers the button, sends the copy-ready text, the
"why?" prompt and the Redo prompt, exactly as now. (A later package can make
web and MCP decisions ping Telegram, as research 7.5 suggests.)

**Callback data** is `g:<gateId>:<a|r|k>`, 30 bytes. It carries no version:
a Telegram tap acts on the gate the card shows, at its current version, so
a card put back after a failed Redo still works. The version still stops a
double tap or a tap racing the review room. Old cards (`a:<clipId>`) keep
working: they resolve to the clip's latest gate, made on the spot for a
card from before this package.

**After review (2026-11-17):**
- A failed Redo whose new card never went out expires that card's gate (no
  `tg_message_id`) and reopens the Redo's gate. "Out of date" compares only
  with gates whose card was delivered.
- Kill may follow a Redo that is still waiting (`GATE_FROM.killed` includes
  `redo`), as a clip always could be killed mid-Redo.
- `gateForClip` brings the gate in line with a clip an older process moved
  (clip in `redo` with an open gate, or back `in_review` with a `redo` gate),
  and a `g:` tap runs it first.
- The Redo prompt's message id is saved inside the Redo's transaction.
- One open gate per subject: a stored generated column `open_subject` with a
  unique key. The backfill skips clips that have a gate.

## File by file

**`shared/db/schema.ts` + `drizzle/0007_gates.sql`** (`pnpm db:generate`,
renamed; 0006 is the ledger in WP 0.3):

```
gates  id (ULID), lane_id, kind (clip_review | longform_review | order_plan |
       bible | animatic | budget | shot_exceptions | fine_cut | publish),
       subject_ref (clip id today), status (open|approved|redo|killed|expired),
       decision_note, decided_by, decided_via (telegram|web|mcp), version,
       tg_message_id (display only), opened_at, decided_at
       index (subject_ref, opened_at), index (status, kind)
feedback        + gate_id (null for reviews from before gates)
feedback_events id, lane, stage, target, kind (process|taste|bug, null =
                not sorted), text, by, via, created_at
```

Backfill, in the same migration: every clip `in_review` gets an `open` gate
(its card's message id as `tg_message_id`), and every clip in `redo` gets a
`redo` gate holding its note. Ids are 26 hex characters from `UUID()`.

**`shared/status.ts`**: `transitionGate(conn, id, to, version, update)`
with a `GATE_FROM` table, returning false instead of throwing (a stale
version is an expected answer). `killClipsOf` also expires the open gates of
the clips it kills. `transitionClip` takes a transaction too.

**`shared/gates.ts`** (new): `openGate` (reuses the subject's open gate, so a
resent card keeps its gate), `getGate`, `latestGate(subject)`,
`gateForClip` (the lazy backfill), `decideGate`, `reopenAfterFailedRedo`,
`setGateMessage`. `MAX_REDOS` moves here (card.ts re-exports it) so web and
MCP can't Redo past the cap either.

**`shared/feedback.ts`**: the clip verdict writer is renamed
`recordVerdict` and takes the gate id. `shared/feedback-events.ts` (new)
holds the generic `recordFeedback({ lane, stage, target, kind, text, by,
via })` for notes not tied to a gate. WP 0.7 builds the sorter and the
memory engine on it.

**`shared/db/client.ts`**: a `Conn` type (the db or a transaction).
`shared/repo.ts` reads take it.

**`stations/05-review/card.ts`**: card renderers take an optional gate id;
with one, the buttons carry `g:<gateId>:<a|r|k>`.

**`stations/05-review/review.ts`**: `sendCard` opens the gate before the card
goes out and records the card's message id on it. `onButton` parses both
callback formats, resolves a gate and its version, calls `decideGate`, then
answers and sends what it sends today. `setRedoNote` and the new
`answerWhy` are the force-reply notes, both through `decideGate`.

**`app/inbound.ts`**: the Kill's "why?" reply goes through `answerWhy`
(legacy rows without a gate keep `attachFeedbackText`).

**`app/worker.ts`**: a failed or dead Redo calls `reopenAfterFailedRedo`
instead of its bare `transitionClip`, so the card that is out works again.

**`app/commands.ts`**: `/feedback <text>` stores a process note in the
lane its hashtag names (else the default lane) and replies "Got it. That
goes on the build list." The help text lists it.

## Tests

- `tests/unit/gates.test.ts`: open (and reuse), every decision for a clip
  and the long-form, Redo with a note, Redo then its note, Kill with a
  reason, stale version, two decisions at once (one wins), Redo cap and
  long-form Redo refused, reopen after a failed Redo, `/kill` expires.
- `tests/unit/gates-migration.test.ts`: the backfill on a database from
  before gates.
- `tests/unit/card.test.ts`: gate buttons and their size (64 bytes).
- `tests/unit/review.test.ts`: both callback formats, an out-of-date card.
- `tests/unit/feedback-events.test.ts` and `commands.test.ts`: `recordFeedback`
  and `/feedback`.
- Every existing test passes unchanged.

## New Telegram text

- `/feedback` replies "Got it. That goes on the build list." Without text:
  "Usage: /feedback <text>". One new help line.
- A tap on a card a Redo has replaced: "That card is out of date. Use the
  newest card for #3-1." (Before, it acted on the new version unseen.)

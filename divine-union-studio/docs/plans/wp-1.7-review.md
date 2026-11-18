# WP 1.7: the review room (G-final)

*2026-11-17. Board row 1.7. Builder A. Source: `docs/plans/m1-drop-and-uplevel.md`
sections 0 to 2, package 1.7, sections 4 to 9; `docs/research/2026-11-17/infrastructure.md`
section 2; `docs/plans/wp-1.1-drop.md` and its code (auth, session, CSRF, CSP);
`shared/gates.ts`, `shared/feedback-events.ts`, `shared/stations.ts`. This file
refines the M1 plan and changes none of its contracts.*

## Goal

Rye opens `studio.multiplayer.earth/review/<order>` from the order's Telegram
card. On his phone he swipes through the pieces: right is Approve, left is
Redo with a typed or spoken note, a long press pins a note to the frame on
screen, and Kill asks why. At his desk the same order is a board: rows of
pieces by lane, a column per platform, filters, keys, side-by-side variants,
the before and after of an enhanced window, and "Approve the 19 that passed
QC with no flags" in one confirmation and one transaction. Every decision is a
`piece_review` gate decided through `decideGate()` (or `decideGates()` for a
batch); every note, edit and pick is a `feedback_events` row with lane, stage,
platform and target.

```
 piece making --(package done)--> openPieceReview: piece in_review, gate piece_review open, order in_review, review_ping
 review_ping (worker, one per order at a time) --> the order card, sent once and edited in place
 /review/<order>  (session cookie, 1.1)
   GET /api/orders/:id/review  --> pieces, gates, materials with presigned GETs (4 h, minted after the session check)
   POST /api/gates/:id/decide   --> decideGate(via web): approve {choice} | redo {note, pins} | kill {why}
   POST /api/gates/batch        --> decideGates(via web): one transaction, a decision per piece
   POST /api/pieces/:id/notes   --> review_notes row + feedback_events (target piece:<id>@f<frame>)
   POST /api/notes/audio        --> presigned PUT to notes/<piece>/<ulid>.<ext>, a signed ticket
   note_transcribe (worker)     --> Deepgram (ledger first), the note's text, its feedback row, a Redo's note
 Telegram ob:<order>:<n>        --> decideGates(via telegram), the card edited
```

## 0. What is upstream, and the seams

1.2 (pieces, G0, the flow), 1.4 (EDLs, `direct_revise`), 1.5 (proxies,
timeline, variants), 1.6b (packages) and 1.8 (QC, critic) are not merged.
The room is built against fixture pieces, as the M1 plan's day 5 to 12
schedule says, behind two seams:

1. **The `pieces` table, `piece_review` and `gates.choice` are copied from
   1.2's branch verbatim** (`claude/wp-1.2-orders` commit `6a23039`:
   `shared/db/schema.ts` block "M1 1.2: orders", `PIECE_STATUSES`, the piece
   block of `shared/status.ts`, `shared/gate-errors.ts`). `0016_review` creates
   them too. **At merge, once 1.2 is in, the coordinator regenerates 0016 so it
   adds only `review_notes`**, and the copied blocks resolve to 1.2's text (they
   are the same lines). Nothing in 1.7 reads `order_plans` or `order.json`.
2. **`ReviewSource`** (`shared/review-source.ts`): everything the room shows
   about a piece that another station makes (the master proxy, poster, sprite
   and its WebVTT, hook variants, the package and variant per platform, QC,
   the critic, kayfabe and taste flags, enhanced windows, the timeline's
   segments and beats, the spend), plus the three writes the room asks of
   those stations (a package edit, an enhance choice; platform toggles are
   read from the gate's `choice`). Production runs `noMaterials` (nothing
   rendered yet: the room says so); tests and `pnpm review:dev` run
   `FixtureReviewSource`. Wiring real renders later is one new class over
   1.5's, 1.6b's, 1.8's and 1.3's exported functions, and one line in
   `app/build.ts`. `Deps.review` is the seam (block `// M1 1.7: review`).

**The `review` step.** `stations/05-review/piece-review.ts` exports
`reviewStep`, shaped as 1.2's `StepDef` (`kind`, `enqueue`, `done`), and
`openPieceReview()`, which it calls. The coordinator adds
`registerStep("review", reviewStep)` when 1.2's `flow.ts` merges.

**Redo's way back.** A Redo moves the piece to `redo` with its note (and
pins) in `pieces.redo_note`. 1.4's scheduler starts `direct_revise` for a
piece in `redo` whose `redo_note` is set (a voice-only Redo has none until
`note_transcribe` adds it), makes EDL v(n+1), and the flow driver runs the
piece's steps again up to `review`, which opens a fresh gate. Tests do that
with a fake revise (`tests/helpers/review.ts`).

## 1. Data: `drizzle/0016_review.sql`

As the M1 plan says, with three refinements (all add-only):

```
review_notes  id int autoincrement PK, piece_id varchar40, render_id varchar64 null, edl_version int,
              frame_in int null, frame_out int null, fps double null, shape json null,
              text text null, voice_key varchar512 null, parent_id int null,
              fill_id varchar32 null, fill_action enum(keep, drop, note) null, feedback_event_id int null,
              by varchar64, via enum SURFACES, created_at; index (piece_id, created_at)
```

- `frame_in`, `frame_out` and `fps` are null for a note on the whole piece
  (a Redo's spoken note), so every note from the room is one row.
- `text` is null while a voice note waits for its transcript.
- `parent_id`: threaded notes (the Player's replies).
- `fill_id`, `fill_action`: Rye's keep, drop or note on a planned fill
  (section 2b below).

## 2b. Planned fills ("Live spine, AI fills", added 2026-11-17)

Pieces carry `fills` (order/1 `piece.fills`, which builder C adds in 1.2):
fill intents with an anchor word range, a kind, what to show, why, and where
it comes from. Fills aren't rendered in M1, so the room shows them as
planned: markers under the player's timeline at the anchor's frames, each
with its kind and what it shows. Tapping one seeks there and offers Keep,
Drop or a note. Each is a `review_notes` row and a `feedback_events` row at
stage `fill`, target `fill:<pieceId>/<fillId>` (Keep and Drop without words
record a factual line: "Dropped the planned broll fill (hands in soil).").
The latest keep or drop per fill on the current EDL version goes into the
Approve's `choice.fills`, and every dropped fill becomes a line of a Redo's
note ("Drop fill f2.") so the revise run sees it. The room's fixture shape is
`{ id, kind, anchor: { from, to } (word ids), show, why, source, startFrame,
endFrame }` in `shared/review-source.ts` `Fill`; **the coordinator reconciles
it with 1.2's `piece.fills` at merge** (the frames come from placing the
anchor words on the master, which 1.5's timeline does).

Plus, from 1.2 (seam 1): `pieces`, gate kind `piece_review`, `gates.choice`.
The order card's Telegram message id lives in `app_state`
(`review_card:<orderId>`), so no column is needed for it.

## 2. Gates: `shared/gates.ts` and `shared/piece-gate.ts`

- `decideIn(tx, gateId, decision, note, who, expectedVersion, opts)`: the body
  of today's `decideGate`, run inside a caller's transaction. It throws
  `GateNotAllowed` to roll its savepoint back.
- `decideGate(db, ...)`: unchanged signature and behavior: one transaction,
  `decideIn` in it, `not_allowed` on `GateNotAllowed`.
- `decideGates(db, items, by, via, opts)`: one transaction; each item runs
  `decideIn` inside its own savepoint. An item whose gate was decided
  meanwhile (stale version, not open) or is not allowed (a long-form, a piece
  no longer in review) is **skipped and reported**; the rest commit together.
  Any other error rolls the whole batch back. Gates are locked in id order, so
  two batches can't deadlock.
- `EFFECTS.piece_review` (`pieceReviewEffects` in `shared/piece-gate.ts`, so
  gates.ts gains one import and one line):
  - **Approve** carries `choice` (zod `PieceChoice`):
    `{ hook?: "h2", platforms?: { linkedin: false }, edits?: { "<packageId>": { title: "..." } } }`.
    The piece moves to `approved`; the choice is saved on the gate. Packages
    read a platform's state from the gate's choice (`approved` unless toggled
    off: `excluded`); 1.6b may denormalize it with a hook later.
  - **Redo** needs a note, a voice note or at least one pin. `MAX_REDOS` = 3.
    The piece moves to `redo`, `redo_count` + 1, `redo_note` = the note plus
    each pin as a line ("At 0:13.7, frame 412, segment s3 (hook): too long").
    The order moves back to `producing`.
  - **Kill**: the piece moves to `killed`; the why may come with it or after
    (a note added to the gate, as the clip cards' Kill does).
  - **Long-form** (any format but `short`) is never approved by a batch:
    `decideGates` passes `batch: true` and the effect refuses it.
  - When every live piece of the order is approved or killed, the order is
    `done`.
- Feedback (all through `recordFeedback`, all `via` the surface, all taste
  unless said): the decision's note (stage `edit`, target `piece:<id>`); a
  hook pick (`edit`, "Picked hook h2 over h1"); each platform turned off
  (`package`, platform, "Excluded LinkedIn from an approved piece"); approving
  a piece the critic flagged, or killing one it passed (`critic`). The
  surface hands the effect what it showed (`opts.review`: hooks shown, the
  critic's verdict) so the signal says what Rye saw.

## 3. The API: `app/web/review.ts`

Every route is `guarded` (1.1's session; CSRF on every POST). Ids are ULIDs or
piece ids; the server picks every key.

| Route | Does |
|---|---|
| `GET /api/review` | orders with pieces in review: seq, lane, counts |
| `GET /api/orders/:id/review` | the order, its pieces, each with its gate (id, version, status), materials with presigned GETs, notes; the batch set (ids, count, spend) |
| `GET /api/pieces/:id` | one piece, the same shape, plus its gate history |
| `POST /api/gates/:id/decide` | `{ decision, version, note?, choice?, pins?, voice? }`; edits in the choice are applied through `ReviewSource` in the same transaction |
| `POST /api/gates/batch` | `{ orderId, items: [{ gateId, version }], count }`: approve only; the count must match the items (the confirmation Rye saw) |
| `POST /api/pieces/:id/notes` | `{ renderId, edlVersion, frameIn, frameOut?, fps, shape?, text? \| voice?, parentId? }`, or `{ edlVersion, fill: { id, action }, text? }` for a planned fill |
| `POST /api/notes/audio` | `{ pieceId, type, size }` to `{ putUrl, ticket }`: key `notes/<pieceId>/<ulid>.<m4a\|webm>`, Content-Length signed, 15 minutes; the ticket (jose, 1 hour) names the key |
| `POST /api/packages/:id/edit` | `{ fields }`: before and after into the feedback |
| `POST /api/windows/:id/choice` | `{ choice: enhanced \| original }` |
| `POST /api/feedback` | `{ text, lane? }`: the process door, an unsorted row |

- Presigned GETs: minted per answer, 4 hours (`MEDIA_TTL_SECONDS`), only after
  `requireSession`; no key is public and no media route proxies bytes.
- A frame note is checked against the render it names: the render must belong
  to the piece's current materials, `fps` must equal the render's, and the
  frames must lie inside it.
- A voice ticket is checked (signature, piece, key prefix), then the object is
  HEADed for its size before the note is saved and `note_transcribe` queued.
- GETs change nothing.

## 4. Jobs

- `review_ping` (worker; one live job per order through `ensureJob`, so one
  at a time per order). It renders the order card, edits the saved message (or
  sends one), then renders again: if the counts moved while it ran, it edits
  once more. A card that can't be edited (deleted) is sent anew.
- `note_transcribe` (worker): reserves the Deepgram estimate in the ledger
  under `paidCallKey(job, "transcribe")`, transcribes the note's presigned GET,
  settles, saves the text, records its feedback row, and when the note was a
  Redo's, adds it to the gate's Redo (`decideGate` add-note path) so the
  revise can start.

## 5. Telegram

`stations/05-review/order-card.ts`: one card per order, edited in place:

```
Order 14: 23 pieces ready, 19 passed QC, 4 flagged. 2 still making.
[Open review room]  [Approve the 19]
```

- "Open review room" is a URL button to `{STUDIO_PUBLIC_URL}/review/<orderId>`
  (no token in it; the session cookie, or `/review` for a new link). `Button`
  gains an optional `url`.
- "Approve the 19" is `ob:<orderId>:19`. The count is in the data, so a tap on
  an older card that no longer matches answers "The order changed" and the
  card is edited; it never approves more than the card said.
- `Messenger` gains `edit(messageId, text, opts)`.
- `/review 14` links straight to order 14's room.

## 6. The pages: `web/src/review/`

Neutral and brand-agnostic (system font, grays, one accent), because the
Divine Union look is being redesigned. Styles live in `review.css` under a
`.rr` root class.

- `Review.tsx`: `/review` (orders), `/review/<order>` (the feed on a phone,
  the board at 900 px and up, a toggle either way), `/review/<order>/<piece>`
  (the player).
- `Feed.tsx`: one piece per screen (scroll snap), the master proxy muted and
  looping with its captions track; chips for QC, critic, kayfabe and taste;
  swipe right Approve, left Redo (sheet: text or hold-to-record), long press a
  note at the current frame; a sheet with each platform's package (edit any
  field, platform toggles) and the hook variants.
- `Board.tsx`: rows by lane, a column per platform; filters "needs me", "QC
  flagged", "kayfabe flagged"; J K L, `,` `.`, A, R, X on the focused piece;
  the batch bar.
- `Compare.tsx`: 2 to 4 videos on one clock (the first leads; the others are
  pulled to it each frame); hook variants and an enhanced window's before and
  after. Picking a hook sets the Approve's choice; picking original or
  enhanced records it.
- `Player.tsx`: frame step, in and out, a box drawn on the frame, threaded
  notes, the EDL version switcher.
- `Batch.tsx`, `FeedbackButton.tsx`, `NoteSheet.tsx`, `useFrame.ts`,
  `frame.ts` (pure frame math), `gestures.ts` (pure swipe math).
- **Frame accuracy:** frame = `round((mediaTime - start) * fps)` from
  `requestVideoFrameCallback` (`currentTime` without it), with a small epsilon
  for WebKit's float error; seek to `start + (frame + 0.5) / fps`. `start` is
  the render's first presentation time, from `ReviewSource`.
- `web/src/ui/`: a `Button`, `Sheet` and `Dialog` of our own. The plan said
  shadcn copied as source; shadcn needs Tailwind and Radix, which the page
  doesn't carry, so three small components do the job.
- The order sheet (G0 on the web) waits for 1.2's `editOrderPlan`; `/order`
  keeps its placeholder. Trial picks on the web wait for a room view of 0.8's
  compare cards (`POST /api/trials/:id/pick`); both are listed for the
  coordinator.

## 7. Tests (written first)

- `tests/unit/gates-batch.test.ts` (MySQL): all or nothing; a piece decided
  meanwhile is skipped and reported; long-form excluded; versions respected;
  Telegram and web racing.
- `tests/unit/piece-gate.test.ts` (MySQL): approve with a choice (bad choice
  refused), Redo needs a note or pin and stops at 3, kill and its why after,
  feedback rows with lane, stage, platform and target, order done.
- `tests/unit/review-api.test.ts`: auth required; CSRF; presigned URLs only
  after the session check; choice json validated; package edits recorded with
  before and after; frame notes checked against the render; voice tickets.
- `tests/unit/frame.test.ts`: frame math, iOS float error, a stream that
  doesn't start at 0, seek targets.
- `tests/unit/order-card.test.ts`: the card text, edit in place, `ob:` with a
  matching and a stale count, note_transcribe through the ledger.
- `tests/acceptance/23-review-room.test.ts`: an order with three ready
  pieces (plus shorts for the batch): approve one with a hook pick, Redo one
  with a frame note (back as EDL v2 through the fake revise), kill one with
  why, batch the rest; every note is a `feedback_events` row with lane,
  stage, platform and target.
- `web/src/review/*.test.tsx` (Vitest, jsdom, Testing Library): the feed's
  swipe gestures and the player's frame stepping.
- `tests/unit/review-migration.test.ts`: 0016's tables.

## 7b. Built (2026-11-17)

Everything above is built and tested against fixtures. `pnpm review:dev`
(after `pnpm web:build`) runs the room on this machine: a throwaway MySQL, an
order of five fixture pieces whose proxies ffmpeg makes on the spot, an
in-memory R2 on the same server, Telegram on the console. It was checked in
a browser at 375 px (feed, package sheet, hook compare, a frame note by long
press, the player) and at 1400 px (board, keys, batch); no console errors,
no horizontal scroll.

As built, refining sections 2 to 5:
- **Voice notes.** A spoken note on a decision (no frame) has no feedback
  row of its own: when `note_transcribe` has its words they join the gate
  through `decideGate`'s add-note path, which records them once. A spoken
  pin keeps its own row at its frame, and its words replace the "(voice
  note, words to follow)" line in the Redo's note (`noteRecorded` keeps the
  gate from recording them twice). `Effects.addNote` gains the options.
- **Pins.** The page pins every frame note on the current version to a
  Redo; the server checks each pin belongs to the piece.
- **Package edits with an Approve** are applied right after the decision
  commits, not inside its transaction: the fixture source isn't
  transactional, and an edit stands on its own either way. Edits through
  `POST /api/packages/:id/edit` need the piece in review.
- **The order card** says "Order 14: 23 pieces ready, 19 passed QC, 4
  flagged. 2 still making." with a "So far:" line once pieces are decided,
  and "Order 14: every piece decided. 20 approved, 3 killed." at the end.
  "Passed QC" counts pieces with no flag of any kind (QC, critic, kayfabe,
  taste, lint), the same set the batch takes, minus long-form.
- **Batch** takes only `short` pieces whose QC ran and passed with no flag.
  A piece with no QC result (1.8 not built) is never batched.
- **Order statuses**: the first piece's review moves the order
  `producing -> in_review`, a Redo moves it back, and the last decision moves
  it to `done` (all in `ORDER_FROM` already).
- **Not built here, for later**: the web order sheet (G0, needs 1.2's
  `editOrderPlan`), trial picks on the web (`POST /api/trials/:id/pick`,
  0.8's compare cards are Telegram-only today), sprite scrubbing (the sprite
  and its VTT are signed and sent; the timeline doesn't draw them yet).

**Decisions for the coordinator:**
1. `0016_review` carries 1.2's `pieces`, `piece_review` and `gates.choice`
   (copied verbatim) so the room works before 1.2 merges. After 1.2, drop
   them from 0016 and regenerate; `shared/status.ts`'s piece block and
   `shared/gate-errors.ts` are 1.2's text and should merge clean.
2. `shared/gates.ts` conflicts with 1.2's edit of the same function: 1.7
   splits `decideGate` into `decideIn` (exported) plus the wrapper and adds
   `decideGates`; 1.2 adds `feedback()` to `Effects` and opts to `addNote`.
   Keep both; `pieceReviewEffects` then needs a `feedback` member (target
   `piece:<id>`, stage `edit`), though it records its own rows.
3. Register `reviewStep` in 1.2's flow (`registerStep("review", reviewStep)`).
4. `Deps.review` is optional and defaults to `noMaterials`; wire a real
   `ReviewSource` once 1.5, 1.6b and 1.8 land.
5. `Messenger` gains `edit()`; `Button` gains an optional `url`.
6. Fill shape (section 2b) to reconcile with 1.2's `piece.fills`.
7. Dev dependencies added for the component tests: `@testing-library/react`
   16.3.3, `@testing-library/dom` 10.4.2, `jsdom` 30.1.3 (the last a month
   old; 31.x was days old). Vitest includes `web/src/**/*.test.tsx`.

## 8. Rye's steps

None new: the drop page's steps (domain, secret, R2 CORS with `GET`) already
cover the room. Section 8 step 11 of the M1 plan (the `review/` lifecycle)
applies once 1.5 writes proxies.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE | WAITING ON YOU |
|---|---|---|
| Nothing for this package yet; try the room at phone size once 1.5 lands | Build and test 1.7 against fixtures; hand the coordinator the seams (0016 regeneration, `reviewStep`, `ReviewSource`) | Nothing |

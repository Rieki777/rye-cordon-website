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
 piece making --(package done)--> openPieceReview: piece in_review, gate piece_review open, review_ping
 review_ping (worker, one per order at a time) --> the order card, sent once and edited in place
 /review/<order>  (session cookie, 1.1)
   GET /api/orders/:id/review  --> pieces, gates, materials with presigned GETs (4 h, minted after the session check)
   POST /api/gates/:id/decide   --> decideGate(via web): approve {choice} | redo {note, pins} | kill {why}
   POST /api/gates/batch        --> decideGates(via web): one transaction, a decision per piece
   POST /api/pieces/:id/notes   --> review_notes row + feedback_events (target piece:<id>@f<frame>)
   POST /api/notes/audio        --> presigned PUT to notes/<piece>/<ulid>.<ext>, a signed ticket
   note_transcribe (worker)     --> Deepgram (ledger first), the note's text, its feedback row, a Redo's note
 Telegram ob:<order>:<n>:<tag>  --> decideGates(via telegram), the card edited
```

## 0. What is upstream, and the seams

1.2 (pieces, G0, the flow, fills) is merged and the room sits on it: its
`pieces` table, the `piece_review` gate kind, `gates.choice`,
`Effects.feedback`, `piece.fills` and the flow. 1.4 (EDLs, `direct_revise`),
1.5 (proxies, timeline, variants), 1.6b (packages) and 1.8 (QC, critic) are
not merged; the room is built against fixture renders behind one seam:

1. (Before 1.2 merged, 0016 carried 1.2's tables; since the rebase onto 1.2 it
   adds only `review_notes`.)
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
`reviewStep` (1.2's `StepDef`) and `openPieceReview()`, which it calls;
`stations/10-plan/steps.ts` registers it as the last piece step. A piece that
reaches it goes to `in_review` and its gate opens on its EDL version (one
transaction); the step is done once the newest `piece_review` gate is on the
piece's current EDL version (`gates.subject_version`), open or decided. The order's own status stays 1.2's order driver's
(`app/order-jobs.ts`: `in_review` once every live piece is in review or
approved, `done` once every one is approved, with its Telegram line).

**Redo's way back.** A Redo moves the piece to `redo` with its note (and
pins) in `pieces.redo_note`. `direct_revise`'s scheduler (`app/direct-jobs.ts`)
starts 1.4's revise for a piece in `redo` whose `redo_note` is set; a Redo
still waiting on words (its spoken note, or a pinned voice note) holds
`redo_note` at null until `note_transcribe` writes the full note
(`redoNoteReady`). A revise that saves EDL v(n+1) moves the piece back to
`making`, and the flow driver runs the piece's steps again up to `review`,
which opens a fresh gate. Tests do that
with a fake revise (`tests/helpers/review.ts`).

A revise that ends without a new version (Check failed twice, or another
edit took the version: `VersionTaken`) never leaves the piece stuck in
`redo`. The job calls `reopenAfterRevise` (`stations/05-review/piece-review.ts`):
in one transaction, `redo -> in_review` (the one use of that transition),
`redo_note` cleared, and a fresh `piece_review` gate on the current EDL
version. The reason sits on the piece (`failed_stage` = `revise`,
`last_error`, cleared by the next move), so the order card adds a line and
the room's payload carries it as `reopened`: "The re-edit didn't pass its
checks: <first Check error>. Redo again with a different note, Approve as
is, or Kill." or "Another edit landed first. Redo again on the new version,
Approve as is, or Kill." Rye gets the same line once in Telegram. The Redo
still counts toward the cap (its revise was paid for); with none left the
line offers Approve or Kill only. A reopened piece is never in the batch.
His Redo note stays the one feedback row the Redo made, and the old Redo's
gate is refused (not the newest).

## 1. Data: `drizzle/0016_review.sql` (after 1.4's `0015_edl`)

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

Pieces carry `fills`: order/1's `piece.fills` (1.2's `Fill`: an anchor word
range, a kind, what it shows, why, the sources it would accept, a rough
cost), kept on the piece row's `spec` from G0. A fill has no id, so the room
names each by its place, `f1`, `f2` (`shared/piece-fills.ts`; a piece's spec
doesn't change after G0, so the names hold across EDL versions). Fills aren't
rendered in M1, so the room shows them as planned: markers under the
player's timeline where `ReviewSource.fillFrames` (1.5's timeline, later)
places their words, or a list of chips until then (production today), each
with its kind and what it shows. Tapping one seeks there and offers Keep,
Drop or a note. Each is a `review_notes` row and a `feedback_events` row at
stage `fill`, target `fill:<pieceId>/<fillId>` (Keep and Drop without words
record a factual line: "Dropped the planned broll fill (hands in soil).").
The latest keep or drop per fill on the current EDL version goes into the
Approve's `choice.fills`, and every dropped fill becomes a line of a Redo's
note ("Drop fill f2.") so the revise run sees it.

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
  - **Kill**: the piece moves to `killed`; the why may come with it or after
    (a note added to the gate, as the clip cards' Kill does).
  - **Long-form** (any format but `short`) is never approved by a batch:
    `decideGates` passes `batch: true` and the effect refuses it.
  - The order's status is 1.2's order driver's (`done` once every live piece
    is approved); the effects move only the piece.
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

- `review_ping` (worker; at most one queued job per order: a ping while one
  runs queues the next, so a change the running one read too early still
  reaches the card). It renders the order card, edits the saved message (or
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
- "Approve the 19" is `ob:<orderId>:19:<tag>`, the tag 8 hex characters of a
  hash of the batch's sorted gate ids (43 bytes in all, inside Telegram's 64).
  A tap on an older card whose count or pieces no longer match answers "The
  order changed" and the card is edited; it never approves more, or other
  pieces, than the card said.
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
  through `decideIn`'s add-note path, which records them once. If they
  can't (the gate was decided again, or the piece left its Redo), they are
  the note's own feedback row and Rye gets a Telegram line. A spoken pin
  keeps its own row at its frame. A Redo pinning a voice note without words,
  or waiting on its own spoken note, keeps what it waits on in the gate's
  `choice` (`{ pins, voice }`) and holds `redo_note` at null; the words and
  the full note are saved in one transaction, so a retry is harmless. A
  voice ticket works once (`review_notes.voice_key` is unique).
- **Pins.** The page pins every frame note on the current version to a
  Redo; the server checks each pin belongs to the piece and takes only real
  pins (this version, a frame, not a fill's note, not a reply).
- **Stale gates.** Every decision and note is refused on a gate that isn't
  the piece's newest (the decide route answers 409 `old_gate`), and a Kill
  from a gate in redo needs the piece still in that Redo.
- **Package edits** (with an Approve, or `POST /api/packages/:id/edit`,
  which needs the piece in review) are linted first on Divine Union
  (`lintPackageFields` in `shared/kayfabe.ts`): an edit that adds "comedy"
  or `#satire` is refused (422 `kayfabe_tell`, CLAUDE.md rule 2); a price
  under `DU_PRICE_FLOOR_USD` is a `price_too_plausible` entry in the
  package's lint (rule 1: it blocks nothing, but the piece leaves the
  batch). An Approve's edits are saved before the decision.
- **The order card** says "Order 14: 23 pieces ready, 19 passed QC, 4
  flagged. 2 still making." with a "So far:" line once pieces are decided,
  and "Order 14: every piece decided. 20 approved, 3 killed." at the end.
  "Passed QC" counts pieces with no flag of any kind (QC, critic, kayfabe,
  taste, lint), the same set the batch takes, minus long-form.
- **Batch** takes only `short` pieces whose QC ran and passed with no flag.
  A piece with no QC result (1.8 not built) is never batched. The web batch
  checks each item against the order as it is now (400 `not_batchable`,
  naming the piece) and refuses a gate named twice.
- **Order statuses** are 1.2's order driver's; the room moves pieces only.
- **Not built here, for later**: the web order sheet (G0 on the web), trial
  picks on the web (`POST /api/trials/:id/pick`, 0.8's compare cards are
  Telegram-only today), sprite scrubbing (the sprite and its VTT are signed
  and sent; the timeline doesn't draw them yet). The order sheet is its own
  small package: `GET /api/orders/:id/plan` (the open G0 gate and the plan
  version from `loadPlan`), `POST /api/orders/:id/plan/edit` over
  `editOrderPlan` (drop, restore, platforms, length, lane, count, note), and
  Approve and Kill through `decideGate` on the `order_plan` gate with
  `opts.plan`, then the same follow-ups the Telegram card's handlers send.
  It needs `PlanDeps` (the agent and the full config) in the web routes,
  which today get a narrow config, so it isn't a one-route change.

**Decisions for the coordinator (after the rebase onto 1.2):**
1. `0016_review` (journal index 16, after 1.4's `0015_edl`) adds
   `review_notes` (unique `voice_key`) and `gates.subject_version`.
2. `shared/gates.ts` keeps 1.7's `decideIn`, wrapper and `decideGates` with
   1.2's `Effects.feedback`, `after`, `approveFromRedo` and `addNote(…, opts,
   who)`. `pieceReviewEffects` has a `feedback` member (unused: it owns its rows).
3. `reviewStep` is registered in `stations/10-plan/steps.ts`.
4. `Deps.review` is optional and defaults to `noMaterials`; wire a real
   `ReviewSource` once 1.5, 1.6b and 1.8 land. It now also places fills
   (`fillFrames`).
5. `Messenger` gains `edit()`; `Button` gains an optional `url`.
6. Fills are 1.2's, named `f1`, `f2` by position (section 2b).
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

# WP 1.2: Orders and the order planner (G0)

*Plan, 2026-11-17, builder C. Refines `docs/plans/m1-drop-and-uplevel.md`
1.2 (read with sections 2, 4 to 7). Built on WP 1.6a (profiles) and 1.1's
schema-only commit (`0011_orders`, order statuses in `shared/status.ts`).
Migration `0012_order_plan`, journal index 11 until 0.8's `0010_trials`
lands (the same rule 1.1 used); regenerate at rebase.*

## Order of work (test first, one commit each)

1. Schema and migration `0012_order_plan`: `pieces`, `order_plans`; lesson
   stages `order`, `enhance`, `critic`; gate kind `piece_review`;
   `gates.choice`. Piece statuses and transitions in `shared/status.ts`.
2. `shared/transcript-lines.ts`: the compact lines the planner and miner read.
3. `shared/order-contract.ts`: zod for `order/1`, validation against the
   profiles, piece ids, count expansion.
4. `shared/agent.ts`: purposes `order_route`, `order_plan`, `order_replan`;
   `images` on the request; per-purpose models (`PLANNER_MODEL` and the four
   later ones, each defaulting to `STORY_BRAIN_MODEL`).
5. `stations/10-plan/flow.ts`: steps, the registry, pass-through, parallel
   groups and fan-in; the `order_advance` and `piece_advance` drivers.
6. `route.ts`, `plan.ts`, `estimate.ts`: the router run, one planner run per
   lane, validation with one retry, pricing, the ledger estimate, the
   tier A downgrade.
7. `shared/gates.ts` `EFFECTS.order_plan`, feedback target and stage from
   the effect, plan snapshots; `card.ts` (the G0 card, Edit, Kill's why);
   `edit.ts` (`editOrderPlan` and the replan run); the button dispatcher by
   gate kind; the reply that carries the Edit note.
8. Commands `/orders`, `/order 14`, `/costs order 14`; transcribe options.
9. Acceptance test 19.

## Decisions (each refines the M1 plan without changing a contract)

- **Pieces are rows only after G0.** The plan lives in `order.json` and in
  `orders/{id}/plans/v{n}.json`; `order_plans` indexes the versions. Approve
  creates one `pieces` row per expanded piece (`p02a`, `p02b`; a piece with
  count 1 keeps `p02`), all `queued`; a dropped plan piece gets one row,
  `dropped`, for the record.
- **Edit from Telegram** sends the force-reply; its message id is saved on
  the plan version (`order_plans.edit_prompt_message_id`, the one column this
  package adds beyond the plan's list) so the reply finds the order. The tap
  decides the gate `redo` with no note and the order waits in `plan_review`;
  the note (the reply) moves it to `planning`, and the `order_replan` job
  makes v2 from v1 plus the note, keeping unchanged piece ids, then opens a
  new gate and sends the new card. A web Edit with a `note` op does the
  same in one call.
- **Deterministic web edits** (`drop`, `restore`, `set_platforms`,
  `set_length`, `set_lane`, `set_count`) write the new version to R2 first,
  then decide the open gate `redo` through `decideGate` with the expected
  gate version, then open the next gate. A Telegram tap racing it loses
  cleanly (`already_decided`), and so does the edit if the tap won.
- **The router always runs**, even for a one-lane order: it is the only
  place the brief's asks are split into groups, and it costs at most $0.15.
- **The per-source summary pass** is a deterministic skim in 1.2: a source
  over 25,000 tokens of lines keeps every line's id and time and its first
  12 words. The model summary arrives with 1.4's chunked mining, which needs
  the same pass. (Coordinator: say if the run is wanted in 1.2.)
- **Contact sheets** are sent as images when `signals/{sourceId}/contact.jpg`
  exists (1.3 writes it at most 1568 px on the long edge); until 1.3 lands,
  the planner runs on lines only.
- **The estimate** prices each expanded piece from section 2.3's caps times a
  typical share (0.35, tuned so a 25-piece order lands in the $7 to $10 the
  plan quotes), plus mining per source chunk and lane, plus Auphonic minutes
  for voice tier B sources. It is one ledger `estimate` row per lane, keyed
  `estimate:{orderId}:v{n}:{lane}`, subject the order id.
- **Tier A downgrade:** a piece whose enhance spend would pass its lane's
  remaining monthly generation budget gets `tier_a_only: true` in the plan
  and "tier A only" on the card; nothing is dropped. `tier_a_only` is the one
  field 1.2 adds to the plan's piece shape.
- **Order transcription:** order sources keep going through the existing
  transcribe stage (1.1 made them `uploads` rows). The transcriber gets
  `fillerWords`; for an upload with an `order_id` the stage asks Deepgram
  for filler words. Transcribing `audio/{sourceId}.flac` instead of the raw
  file waits for 1.3: its `source_media` row is what says the FLAC exists
  (R2 has no cheap "exists" through our BlobStore), and normalize runs
  before transcribe in the flow, so 1.3 adds the one line in the stage.
- **The flow drivers** run as one job per order or piece. A run walks the
  steps from where it stood: an unregistered step logs one line and passes;
  a registered step that is not done enqueues its jobs as children of the
  driver and the driver waits for them (fan-in through `pending_children`);
  a step whose jobs exist elsewhere (the transcribe stage's) makes the
  driver look again in 30 s. Steps in one group (`direct` and `enhance`)
  start together and the next group waits for all of them.
- **Lane walls:** the router's prompt is built from `LANES` one-liners
  (name, tone, series, default formats) and nothing read from `docs/lanes/`;
  each lane's planner run loads that lane's bible files and `order`-stage
  lessons only. Tests assert both, in both directions.

## Tests

As the M1 plan lists: `transcript-lines`, `order-contract`, `order-plan`
(fake agent: wall test, deferred asks on the card, estimate, tier A),
`order-gate` (MySQL: approve, Edit then replan keeps ids, kill, stale
version, a web op racing a tap), `flow` (pass-through, parallel group,
fan-in), `tests/acceptance/19-order-plan.test.ts` (a submitted order with
fake transcripts reaches `plan_review`, the card goes out, Edit, approve,
pieces `queued`), plus `order-plan-migration` for 0012, `order-commands`,
and filler-word cases in `deepgram` and `transcribe`.

## For the coordinator at merge

- **Shared files touched outside a 1.2 block:** `shared/gates.ts` (each
  gate kind's effects now also give the feedback `target` and `stage`, and
  `addNote` gets the options; `DecideOptions` gains `plan` and `newPlan`;
  `NotAllowed` lives in `shared/gate-errors.ts`); `app/worker.ts` (a new
  `waitForChildren` outcome in `settle`, for the drivers' fan-in);
  `stations/05-review/review.ts` (the button dispatcher routes
  `order_plan` gates first); `app/inbound.ts` (a reply to G0's "What should
  change?" is checked first); `shared/feedback.ts` (plan and piece
  snapshots; clip stats and story-brain examples leave them out).
- **`shared/queue.ts` is 1.1's file verbatim** (its commit `eaef36b`), so
  the story brain and cut skip order uploads on this branch too and the
  merge has nothing to resolve.
- **Two existing tests changed their example of an unknown lane** from
  `amora` to `atlantis`, because `#amora` is now the Amora series tag.
  `roles.test.ts` lists the four new worker kinds.
- **CLAUDE.md and `docs/contract.md`** need the `order/1` contract,
  `piece.json`, the order commands and `stations/10-plan/` in the layout.

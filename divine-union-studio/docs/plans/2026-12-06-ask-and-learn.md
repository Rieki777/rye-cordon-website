# Ask and Learn (2026-12-06)

Rye's goal, in his words: "All I need to do is drop a video with a prompt of
what I'm wanting done and our system goes about working to get it done, it
will come back with questions and choices on direction and I give my opinions
and it constantly learns from my answers so that our video studio improves."

The e2e audit (docs/research/2026-12-05/e2e-sheet.md) tested that loop and
found the gaps; the tools scan (docs/research/2026-12-05/tools-scan.md) found
the checks worth adding. The known gaps are `test.fails` in
tests/acceptance/37-learning-gaps.test.ts, 38-brief-steering.test.ts and
39-production-dead-ends.test.ts: each batch turns its tests into plain `test`.

## Rye's answers (2026-12-06)

1. A captioned video sent straight to the bot becomes an order with a plan
   card, like the drop page, with a button to keep the quick clips instead.
2. His notes reach the next order right away, as raw notes, before they
   become lessons.
3. A plain Approve counts as a vote for what that piece did.
4. Quick questions come only when the planner is unsure, as buttons on the
   plan card. This replaces the "brief under 25 words" questions before a plan.
5. The plan and order cards show one line naming the lessons they used.

## Batches

Each batch: build, turn its `test.fails` green, `pnpm typecheck`, the
acceptance folder and the touched unit tests, commit, push (Railway deploys),
tick the map rows.

- **A. The brief and the notes reach the work.** G5 (brief to the miner,
  Director and packager, plus a per-piece direction line from the planner),
  G1 (recent notes, answer 2), G3 (answers kept as taste notes), G9 (lessons
  used line, answer 5).
- **B. Every verdict teaches, and plans fit.** G2 (a bare Approve records the
  piece's snapshot, answer 3), G7 (the planner sees which kinds Rye keeps and
  kills), F2 (plan-time length check against the speech), F3 (done message
  after a Kill), F5 (no Approve offer for a piece with no video).
- **C. Asking and the one door.** G4 with answer 4 (planner questions as
  buttons on the plan card, only when unsure; a tap replans with the pick; the
  pre-plan 25-word questions retire), G6 with answer 1 (one door), one log line
  per order step.
- **D. Checks on the output.** Tools scan picks 1 to 5: `hyperframes check`
  on templates and covers, golden-frame SSIM tests, the fixture clip kit (Rye
  shoots it), an offline replay test for prompt changes, Deepgram keyterms
  from each lane's canon. Also F4 (a drop:file test against a local server).

Later, once there are about 150 decided gates per lane: an approval predictor
that decides when to ask (tools scan pick 7).

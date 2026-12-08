# E2E audit: fix and features sheet (2026-12-05)

Judged against Rye's sentence: "All I need to do is drop a video with a
prompt of what I'm wanting done and our system goes about working to get it
done, it will come back with questions and choices on direction and I give my
opinions and it constantly learns from my answers so that our video studio
improves."

Method: one new end-to-end acceptance test drives two orders through the
whole loop on the real app, real local MySQL, the real web routes and
`decideGate()`, with fakes only for paid services (Claude, Deepgram, R2,
Telegram). Further new tests pin each gap found. Offline, Claude is a fake,
so "does the brief steer the plan" and "does a later order change" are proven
by what each Claude run is told. Whether the real model then acts on it needs
a live run, which this lane did not do (no spend, no production contact).

## 1. Verdict by stage

**1. Drop: works with gaps.** The phone drop page (several videos, a brief,
resumable parts) is covered by acceptance 18 and passes. A video sent straight
to the bot with a caption does not become an order: it goes to the older clip
pipeline (story brain, clip cards), with no plan card, no review room and none
of the order-world lessons (G6). The Studio Map says to send footage "on the
drop page or straight to the bot, with one line about what it's for", as if
both doors led to the same place. `pnpm drop:file` has no test past its command-list entry, and its
`railway` mode reaches production, so it was not run (F4).

**2. Prompt to plan: works with gaps.** Two different briefs on the same
footage reach the router and the planner, and the two prompts are identical
apart from the brief (acceptance 38). After the plan, the brief is gone: the
miner, the Director and the packager never read it (the Director only scans
it for music words). "Keep the long stare after the price" reaches the cut
only if the planner happens to copy it into a piece's intent (G5).

**3. Questions and choices: broken.** The plan card (Approve plan, Edit,
Kill), the Edit note as a plain message, and the review room's per-piece
choices (hook variants, platforms, Redo with a note or a frame pin, Kill with
why) all work. They arrive batched: one plan card, then one order card edited
in place, then the room. In acceptance 36, order A asked Rye 4 things in
Telegram (plan card, Edit prompt, new plan card, order card) and took 4 piece
decisions in the room. The clarifying questions are broken: every tap
on an answer is caught by the shadow-trial compare handler and answered
"Unknown button", so the answer is lost and the order waits 30 minutes, then
plans without it (F1). Any brief under 25 words gets these questions, so most
of Rye's one-line briefs hit this. Questions the planner writes on the plan
card have no buttons; the only way to answer is Edit and type (G4). `/decide`
holds the coordinator's product decisions and has no per-order use.

**4. Production: works with gaps.** Normalize, mine, direct, enhance, render,
QC and package run through on the fake studio (acceptance 19, 21, 36) and on
real ffmpeg (acceptance 26). One dead end: when a piece's length is more than
its sources' speech can fill, every Director try and the fallback fail Check
C12, render is skipped, and the piece reaches Rye with no video as "needs a
Redo". A Redo note can't add footage, so it fails the same way (F2). Nothing
here fails silently: each stop reaches Telegram in plain words.

**5. Answers: works.** Approve with a hook pick and a note, Redo with a note
(the Director's revise prompt carries Rye's words and v2 comes back to the
room), Kill with why, and the order finishing are all proven in acceptance 36.
`#final` returns pass in acceptance 33. One wrong line: after a Kill the
order ends with "every piece approved" (F3).

**6. Learning: works with gaps.** Proven end to end in acceptance 36: order
A's Redo note becomes an edit lesson in Rye's own words and his plan Edit
becomes an order lesson; order B's planner reads the order lesson and every
one of order B's Director runs reads the edit lesson, where order A's read
"(no lessons yet)". The gaps are in what reaches the lessons run and when.
Notes count only after a lessons run, which waits for 5 reviews and notes or
24 hours, and no later run reads raw recent notes, so a drop an hour after a
review ignores it (G1). A bare Approve on a piece records nothing the lessons
run reads (G2). Answers to clarifying questions are never kept (G3). The
planner reads only order-stage lessons, so the pieces Rye keeps killing never
change what gets planned.

**7. Posting and numbers: works with gaps.** Hand posting, Mark posted and the
Sunday YouTube digest work (unit and acceptance coverage). A clear outlier
becomes a taste note for the lessons run, but the note carries only the piece
code, platform, title and the number (stations/08-analytics/outliers.ts:59),
so the lessons run can't see what the piece did differently (G8). TikTok,
Instagram and Facebook numbers wait on Upload-Post; Divine Union posting is
off until its look and bios are set.

**8. Recovery and cost: works.** Retry after a failed transcribe, a failed
piece, a dead order, budget waits that defer and never fail, and the order
budget card (Raise or Stop) all pass (acceptance 09, 27, 28; unit
budget-wait). Rye hears each stop once, in plain words. The one weak spot is
the F2 dead end, where the message offers "Approve as is" for a piece with no
video, which the room's approve check refuses (F5, read from the code).

## 2. Fixes

| id | stage | what breaks | how to reproduce | file:line | severity | effort |
|----|-------|-------------|------------------|-----------|----------|--------|
| F1 (fixed 2026-12-06) | 3 | A tap on a clarifying answer (`c:<order>:<q>:<opt>`) is routed to the shadow-trial compare handler, which matches any `c:` and answers "Unknown button". The answer is lost; the order waits 30 min and plans without it. | `37-learning-gaps` "F1: tapping a clarifying answer in Telegram is heard" | app/trials.ts:415 (`startsWith("c:")`), app/inbound.ts:236, stations/10-plan/clarify.ts:52 | blocker | S |
| F2 | 4 | A piece longer than its sources' speech fails C12 on every Director try and on the fallback; render skips; it reaches Rye with no video as "needs a Redo", and a Redo can't fix it. Nothing at plan time compares length with available speech. | `39-production-dead-ends` "F2: a piece its footage can't fill is caught before Rye is asked to fix it" | shared/order-contract.ts:243 (`pieceErrors`), stations/12-direct/fallback.ts | major | M |
| F3 | 5 | The done line counts only live pieces, so an order with a killed piece ends "every piece approved". | `39-production-dead-ends` "F3: the done message after a Kill" | app/order-jobs.ts:98 | minor | S |
| F4 | 1 | `pnpm drop:file` has no end-to-end test; only its command-list entry is checked. Its `railway` mode touches production, so it can't be tried safely. | read tests/unit/command-list.test.ts; no other test imports scripts/drop-file.ts | scripts/drop-file.ts | minor | M |
| F5 | 8 | After a failed re-edit the message offers "Approve as is"; when the piece has no video (F2) the room refuses the Approve. | F2's steps, then tap Approve in the room | stations/05-review/piece-review.ts:96 | minor | S |

## 3. Features (gaps against the vision)

**G1. Recent notes reach the next order at once.** Why it matters: Rye reviews
an order, drops the next video an hour later, and expects his notes to count.
Today they wait for a lessons run (5 notes or 24 hours,
stations/05-review/learn.ts:34-36). Sketch: give the planner, miner and
Director a "Rye's last notes" section (unfolded taste notes for the lane and
stage, newest first, fenced as data), as the story brain already has; or run
the lessons stage when an order finishes. Test: `37` G1. Effort: S. Decision
from Rye: which of the two (question 2).

**G2. A bare Approve counts.** Why it matters: most of Rye's answers will be a
tap with no words; today those teach nothing (shared/piece-gate.ts:206-217
records only notes). Sketch: on Approve, write a review row with the piece's
snapshot (intent, hook kept, length, platforms, approve odds) the way clip
verdicts are kept, so the lessons run can see what he keeps and what he kills.
Test: `37` G2. Effort: M. Decision: question 3.

**G3. Clarifying answers are remembered.** Why it matters: the same question
("How long should the shorts be?") will come back every order. Sketch: record
each answer as a taste note at stage `order` when the plan uses it
(stations/10-plan/plan.ts:549); the lessons run then folds repeated answers
into an order lesson. Test: `37` G3. Effort: S. No decision needed.

**G4. The planner's questions come with choices.** Why it matters: "come back
with questions and choices on direction" is the middle of Rye's sentence. Today
the planner's questions are text lines on the card (stations/10-plan/card.ts:179)
and answering means Edit, type, and a full replan. Sketch: give `questions` the
same shape as the router's clarify (question plus 2 to 4 options), send them as
buttons under the plan card, and replan with the picks as a note. Test: `37`
G4. Effort: M. Decision: question 4.

**G5. The brief follows the work.** Why it matters: direction like "slow pace"
or "keep the stare" is about the cut, and the cut never sees it. Sketch: add
the brief (fenced) to the miner, Director and packager prompts, or have the
planner write a per-piece `direction` field the Director must honor and Check
can test. Test: `38` G5. Effort: S. No decision needed.

**G6. One door.** Why it matters: the map promises "the drop page or straight
to the bot"; the bot door makes clip cards and never an order. Sketch: a captioned
video to the bot (or several within a minute) becomes a draft order with the
caption as its brief, with a button to keep the old quick clips instead.
Test: `38` G6 (and a passing test that pins today's behavior). Effort: M.
Decision: question 1.

**G7. The plan learns from piece verdicts.** Why it matters: if Rye kills
every "explainer" piece, the planner should stop planning them. Today the
planner reads only order-stage lessons (stations/10-plan/plan.ts:350). Sketch:
once G2 lands, give the planner a short tally per piece kind (approved, redone,
killed, last 30 days) and let lessons drawn from piece verdicts carry stage
`order` when they are about what to make. Effort: M. No decision needed.

**G8. Numbers notes say what the piece was.** Why it matters: "the numbers
feed learning" only works if the lessons run can see why a post won. Sketch:
add the piece snapshot (intent, hook text, length, first line, format) to the
outlier note (stations/08-analytics/outliers.ts:59). Effort: S. No decision.

**G9. Rye sees the learning at work.** Why it matters: trust. He gets "Learned
from 2 reviews and 5 notes" but never sees a lesson used. Sketch: one line on
the plan card and the order card, "Using 3 of your lessons: open on the price,
...", from the lessons each run loaded (already recorded per run). Effort: S.
Decision: question 5.

## 4. Questions for Rye

1. A video you send straight to the bot with a line about it should:
   (a) become an order with a plan card, like the drop page;
   (b) stay the quick clip-cards path it is today;
   (c) ask each time with two buttons.
2. Your notes from one order should reach the next order:
   (a) right away, as raw notes, before they become lessons;
   (b) when the order finishes (a lessons run then);
   (c) as today, after 5 notes or a day.
3. A plain Approve with no words should:
   (a) count as a vote for what that piece did;
   (b) teach nothing; only your words teach.
4. Quick questions before a plan should come:
   (a) as today, only when the brief is under 25 words;
   (b) on every order, at most three;
   (c) only when the planner is unsure, as buttons on the plan card.
5. Show which of your lessons each plan and edit used:
   (a) yes, one line on the cards;
   (b) no, `/lessons` is enough.

## 5. Test results

Commands run on this branch (claude/divine-union-starter-kit-xc4lb4), offline:

- `pnpm typecheck`: clean.
- `pnpm exec vitest run tests/acceptance` before the new files: 35 files,
  115 tests, all passed.
- `pnpm exec vitest run tests/acceptance` with the new files: 39 files, 127
  tests: 117 passed, 9 expected fails (the `test.fails` gaps below), 1 failed.
  The failure was acceptance 26's "hard seams" check, the known load flake;
  alone it passes (5 of 5). Under load its Redo came back as v1 with "two
  versions are nearly the same", a timing seam worth a look if it recurs.
- `pnpm test` (full, once, 33 minutes): 271 files, 2,351 tests: 2,328
  passed, 9 expected fails, 12 skipped, 2 failed. The two failures were the
  known load flakes, acceptance 26 and tests/unit/role-claims.test.ts; each
  passes alone (5 of 5 and 6 of 6).

New test files (no existing file was edited):

| file | tests | passing as written | known gaps (`test.fails`) |
|------|-------|--------------------|---------------------------|
| tests/acceptance/36-golden-path.test.ts | 1 | the whole loop: order A planned, edited, approved, made, reviewed (approve, redo to v2, kill), lessons learned; order B's planner and Director read them | none |
| tests/acceptance/37-learning-gaps.test.ts | 5 | none | G1, G2, G3, G4, F1 |
| tests/acceptance/38-brief-steering.test.ts | 4 | two briefs differ only in the brief; a captioned bot video becomes a story-brain upload | G5, G6 |
| tests/acceptance/39-production-dead-ends.test.ts | 2 | none | F2, F3 |

Each `test.fails` was first run as a plain `test` to confirm it fails on its
own assertion (the gap) and gets past its setup. When a fix lands, its test will start
passing, which `test.fails` reports as a failure: drop the `.fails` then.

Notes for whoever extends these: the order and piece drivers poll, so
`app.drain()` alone leaves them waiting; the new tests bring queued jobs'
`runAfter` forward between passes (recurring jobs excluded). The test app's
review room reads fixture materials, so pieces are stocked with
`fixtureMaterials()` once they reach review; decisions still go through the
real routes.

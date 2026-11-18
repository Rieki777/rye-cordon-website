# The lane launch kit

*Plan, 2026-11-17. The repeatable process the Studio follows every time Rye
spins up a new lane, from a one-paragraph idea to a launched lane with
accounts, a look, a voice and 30 days of content. It is written as a guided
flow: each step says what Claude does, what Rye decides, and what artifact it
leaves behind. The four existing lanes were made by hand; the next one runs
through this kit, and the kit improves from what that launch teaches.*

*Related: the narrative-brief template is any of
`docs/lanes/<lane>/narrative-brief.md`; the social plan's platform rules are
in `docs/plans/2026-11-17-social-media-plan.md`; the account mechanics are in
`docs/research/2026-11-17/distribution.md`; the visual-round format is
`docs/plans/2026-11-17-divine-union-visual-brief.md`.*

---

## 0. The shape of it

| Step | Name | Rye's time | Calendar time | Gate |
|---|---|---|---|---|
| 1 | The idea and discovery questions | 15 to 30 min (voice note) | Day 1 | L1 Discovery |
| 2 | Audience and competitor scan | 5 min (read) | Days 1 to 2 | none |
| 3 | The narrative brief and lane bible | 20 min (edit) | Days 2 to 3 | L2 Brief |
| 4 | Visual identity, in rounds | 15 min per round | Days 3 to 10 | L3 Look (per round) |
| 5 | Voice and sound | 10 min | Days 4 to 8 | L4 Voice |
| 6 | Platform plan | 10 min | Day 8 | L5 Platforms |
| 7 | Account setup | 45 to 90 min (he does the sign-ups) | Days 8 to 12 | L6 Accounts |
| 8 | Wiring the lane into the Studio | none | Days 8 to 12 | L7 Dry run |
| 9 | The first 30 days of content | normal review time | Days 12 to 42 | the normal piece gates |
| 10 | Learning and the day-30 review | 20 min | Day 42 | L8 Keep, change or stop |

About two weeks from idea to first post; the visual rounds set the pace.

**Where it runs.** Today the flow runs in a Claude Code session (or Claude
chat with the Studio's MCP once 3.6 lands), with Rye answering in Telegram or
the review room. Each gate is a row in `gates` decided through
`decideGate()`, like every other decision; new gate kinds `lane_discovery`,
`lane_brief`, `lane_look`, `lane_voice`, `lane_platforms`, `lane_accounts`,
`lane_dry_run` and `lane_review` are added when `/lane new` is built (a
package for the board). Until then, the gates are a checklist in the lane's
`launch.md`.

**Where it lives.** Everything for a lane goes in `docs/lanes/<lane-id>/`,
plus `design/lanes/<lane-id>/round-<n>/` for visual rounds. Every note Rye
makes is a `feedback_events` row scoped to the lane and the stage
(`lane_launch`), so the kit's own lessons accumulate.

---

## Step 1. The idea and discovery questions (gate L1)

**Rye gives:** one paragraph or a voice note: "a lane about X".

**Claude does:** turns it into a draft answer sheet, then asks only the
questions it can't answer from the paragraph, multiplayer.earth, or the other
lanes. The full question bank:

*The audience*
1. Who is this for, in one sentence? Who is it definitely not for?
2. What do they already watch or follow? Name 3 channels or people.
3. Where do they spend time: which platforms, groups, places?
4. What do they want that they can't get now?

*The promise*
5. What does a viewer have, know or feel after a month of watching?
6. What's the one-line promise, in your words?
7. Is anything ever sold? If so, what exactly (this becomes `real-offers.md`)?

*The story*
8. Who's on camera? You, others, characters, generated characters?
9. Is it sincere, playful or satire? (Satire turns on the kayfabe switches.)
10. What's the world: where does it happen, what's always true there?
11. Three pieces you can already picture.

*The edges*
12. What must this lane never do or say?
13. Does it involve children, health, money, politics or real people? (Each
    turns on a compliance checklist.)
14. Who owns the accounts: the Studio, you, or a partner (like Amora)?
15. Monthly budget for generation, if any.

*The source*
16. What footage or material exists already? How often will new material
    arrive?

**Rye decides (L1):** confirms or corrects the answer sheet, and gives the
lane a working name and id.

**Artifact:** `docs/lanes/<id>/discovery.md` (questions, answers, open items).

## Step 2. Audience and competitor scan (no gate)

**Claude does,** in one capped research run (web search, cited with URLs and
dates, unconfirmed items flagged, as in `docs/research/`):
- **Comparables:** 8 to 12 channels or accounts the audience already
  watches, across the planned platforms. For each: size, cadence, top three
  formats, hooks, look, what their comments ask for.
- **The gap:** what none of them does that this lane can (the reason to
  exist).
- **Words:** the search phrases people use (YouTube and TikTok search
  suggestions), for titles and on-screen keywords.
- **Rules:** any platform policy the lane touches (kids, health, AI people,
  political content, satire), from the latest research.
- **Names:** handle availability for the working name on every planned
  platform, and a trademark knockout search on the name (USPTO search plus a
  platform search).

**Artifact:** `docs/research/<date>/<id>-scan.md`.

## Step 3. The narrative brief and lane bible (gate L2)

**Claude does:** drafts both from steps 1 and 2.
- `narrative-brief.md`, the same 11 sections as the existing four: who and
  the transformation; core story; characters; world and rules; tone and voice
  with do and don't examples; formats, series, signature moments and motifs;
  on-brand per platform; visual direction; sound; never do; a year of growth.
- `bible.md` (audience, promise, tone, banned moves, voice notes, the
  `Flag triggers:` line), `canon.md` if it has characters, `story-brain.md`
  (lane rules for the story brain), `real-offers.md` (empty unless step 1
  named something real), `what-works.md` (empty table).
- If satire: `kayfabe.md` adapted from Divine Union's, and a bio tell.

**Rye decides (L2):** edits in place or by voice note; approves the brief.
Nothing downstream starts until L2.

**Artifacts:** the files above, each marked DRAFT until approved.

## Step 4. Visual identity, in rounds (gate L3, once per round)

**Round 1: moodboards (cheap, fast).**
- **Claude does:** three to four moodboards as image grids, each a distinct
  idea about *what kind of thing* the lane is (an institution, a field guide,
  a documentary, a broadcast), built from references found in step 2 and
  generated plates. Each board: 9 images, a palette of 4 to 5 hex values, two
  type pairings (OFL, avoiding the AI-default list in the October design),
  one sentence on why it fits the brief.
- **Rye decides:** likes, dislikes and neutrals per board, one line each, the
  way he did on round 1 for Divine Union. Picking elements across boards is
  expected.

**Round 2: three directions as style frames.**
- **Claude does:** writes a direction brief (the format of
  `2026-11-17-divine-union-visual-brief.md`): what the look must feel like and
  why, what the last round taught, fixed rules, and three genuinely different
  directions. A design run builds the same frame set for each direction over
  **real footage** from the lane: hook card, speaking frame with caption,
  signature move, identity moment, end card, carousel slide, thumbnail and
  grid crop, and a 12 s motion sample. One comparison sheet per direction
  plus one side by side.
- **Rye decides:** the four questions from the visual brief (real at a glance?
  serves the content? recognizable from a screenshot? livable on 300 pieces?),
  then picks one or mixes, plus "what's still wrong".

**Round 3: refinement.**
- **Claude does:** refines the winner only, fixes what Rye named, and turns
  it into the brand kit: tokens (colors, type scale, durations), HyperFrames
  templates, caption style, thumbnail template, profile picture and banner
  sizes for every platform.
- **Rye decides:** final yes. More rounds only if he says "not yet".

**Rules for every round:** real footage, not blurred plates; the same frame
set for every direction; no lower thirds by default (Divine Union's round 1
lesson); captions one line, low, nothing else on screen with them.

**Artifacts:** `design/lanes/<id>/round-<n>/` (boards, templates, sheets) and
`docs/lanes/<id>/brand-kit.md`.

## Step 5. Voice and sound (gate L4)

**Claude does:**
- `voice.md`: the register, numbered rules, per-platform copy rules (TikTok,
  Reels, Shorts, YouTube titles, LinkedIn if used, thumbnails), community
  reply rules, and a do-not list. Ten sample captions and five sample replies
  per platform.
- Sound: two or three bed options (stock or generated, licensed), a sonic
  mark, the never list, and, if the lane has characters, designed voices
  (ElevenLabs) with samples. A human-composed theme is noted as a later
  purchase.

**Rye decides (L4):** marks each sample caption keep or kill (these become
the first lessons), picks the bed and the mark.

**Artifacts:** `docs/lanes/<id>/voice.md`, `docs/lanes/<id>/sound.md`, the
chosen sound files in the asset library.

## Step 6. Platform plan (gate L5)

**Claude does:** applies the social plan's rules to the lane:
- which platforms and the role of each (discovery, depth, community,
  credibility), with reasons from step 2;
- pillars, series, starting cadence (2 to 5 a week per platform), and the
  lane's block in `edit-profiles.yaml` (allowed and denied platforms, pace,
  captions, endings, flags);
- handles, names and bios (the bio tell if satire);
- comment rules and which comment classes always go to Rye;
- the lane's risks and their mitigations.

**Rye decides (L5):** approves the platforms and the cadence.

**Artifact:** `docs/lanes/<id>/platforms.md` and the YAML block.

## Step 7. Account setup (gate L6)

**Claude does:** writes a walkthrough prompt for Claude in Chrome in the
format of `docs/setup/2026-11-17-lane-accounts-prompt.md`, scoped to this
lane: email alias, vault collection, YouTube Brand Account channel plus
Advanced Features request, Meta Page and Instagram (Creator or Business),
TikTok, LinkedIn Page if used, Upload-Post profile. Bios, profile pictures and
banners come from the brand kit, ready to paste.

**Rye does:** every sign-up, password, two-factor code and payment (Claude
isn't allowed to), and reports back names only, never secrets.

**Rye decides (L6):** "accounts done", with the handle list.

**Artifact:** `docs/lanes/<id>/accounts.md` (handles, owners, admins; no
secrets).

## Step 8. Wiring the lane into the Studio (gate L7)

**Claude Code does** (a small build package, test-first):
- adds the lane to `shared/lanes.ts` (id, name, label, tone, kayfabe and
  satire switches, formats, tags, series);
- sets its monthly budget (`/budget <lane> <amount>`);
- loads its brand kit templates into the render service and its edit profile
  into packaging;
- connects its accounts to the publisher once Rye has linked them (tokens go
  into Railway by Rye);
- runs a **dry order**: one real upload through the whole Studio, rendered for
  every platform, not posted.

**Rye decides (L7):** approves the dry order's pieces, or redoes them with
notes. Those notes are the lane's first lessons.

**Artifacts:** the code change (merged), the dry order in the review room.

## Step 9. The first 30 days of content

**Claude does:** a 30-day calendar in `docs/lanes/<id>/launch.md`:
- **Before announcing:** 6 to 9 pieces ready so profiles don't look empty
  (Instagram's grid reads in rows of 3).
- **Pins:** the "who we are" piece, the best piece, and the best example of
  the main series.
- **Weeks 1 to 4:** the starting cadence from step 6, alternating pillars,
  each new format tried first as an Instagram Trial Reel where possible.
- **Posting:** by hand from Studio packages until the lane is on automated
  publishing; then scheduled.
- **Comments:** every reply approved by Rye for the first 30 days, in the
  lane's voice; protective classes always to Rye.

**Rye decides:** the normal piece gates (order sheet, review room).

**Artifacts:** `launch.md`, the order history, posted pieces with their
metrics.

## Step 10. Learning and the day-30 review (gate L8)

**What feeds back, continuously:**
- Every Approve, Redo and Kill, with Rye's notes, becomes `feedback_events`
  rows for the lane; the sorter turns taste into lessons, process into the
  backlog, bugs into fixes.
- Platform numbers at 72 hours, 7 and 28 days, judged against the lane's own
  baseline; the weekly digest leads with follows per 1,000 views and sends
  or shares per 1,000 views.
- `what-works.md` gets its first standing patterns after four weeks.

**At day 30, Claude does:** a one-page review in `docs/lanes/<id>/review-30.md`:
what worked, what Rye kept correcting, per-platform numbers against the add
and drop rules (social plan 5.5), and three proposals (a format to double,
one to drop, one to try).

**Rye decides (L8):** keep, change, or pause the lane. The kit's own lessons
(which questions were missing, which round took longest) go to the backlog so
the next launch is shorter. The monthly Evolve review reads them.

---

## Checklist for every new lane

- [ ] L1 `discovery.md` approved
- [ ] Scan written, with sources
- [ ] L2 `narrative-brief.md` and `bible.md` approved
- [ ] L3 brand kit approved (round count: __)
- [ ] L4 `voice.md` and sound approved
- [ ] L5 `platforms.md` and the edit profile approved
- [ ] L6 accounts done, handles listed, Advanced Features requested
- [ ] Compliance checklists applied (kids, AI, health, money, satire) where step 1 turned them on
- [ ] L7 dry order approved
- [ ] 6 to 9 pieces ready before announcing; pins chosen
- [ ] Day 30 review held (L8)

## What it costs

- Claude runs: the scan, the brief, three visual rounds and the voice pass are
  about $5 to $20 of model time per lane at current prices, plus image
  generation for moodboards and plates (a few dollars on Gemini).
- Rye: about 2 to 3 hours across two weeks, most of it in the visual rounds
  and the account sign-ups.
- Running cost after launch: the lane's generation budget plus one
  Upload-Post profile (inside the current plan up to 10 lanes,
  `distribution.md` section 7).

## Decisions for Rye

1. Use this kit for the next lane (Amora is the likely first, when it comes
   off hold)?
2. Build `/lane new` as a board package, so the gates live in the review
   room instead of a checklist?
3. Three visual rounds as the default, or two with a third only on request?

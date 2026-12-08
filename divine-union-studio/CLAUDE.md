# CLAUDE.md: Divine Union Studio

Content pipeline for The Most Divine Union, a deadpan satirical comedy show
(a "supremely divine union" couple: 11,111 incarnations, field-transmission
healing, abundance by proximity). The characters never wink. The joke is
total sincerity applied to absurd claims.

Rye records raw material on his phone. This system does everything else.

For now this project lives in `divine-union-studio/` inside the
rye-cordon-website repo. Run every command from this folder, and never
import anything from outside it.

## Read first

- The Studio Map and `git log`: where the build stands and what waits on
  Rye (see Human handoff below; `docs/HANDOFF.md` says how to start and
  end a session).
- `PLAN.md`: the spec. Stations, contract, build order, acceptance tests.
- `docs/contract.md`: the `brief.json` schema every station obeys, and
  (M1) the `order/1` contract (`orders/{orderId}/order.json`, zod in
  `shared/order-contract.ts`) and the `piece.json` snapshot.
- `docs/lanes/README.md` and `shared/lanes.ts`: the lanes (Divine Union and
  Regen Civics). SEEDS merged into Regen Civics on 2026-11-17 and the Rye
  lane folded in on 2026-11-22; `seeds` and `rye` still resolve to
  `regen-civics`. Each lane's bible lives in `docs/lanes/<lane>/`.
  Every agent run reads exactly one lane's folder and that lane's lessons.
- `docs/lanes/divine-union/kayfabe.md`: hard rules for the Divine Union
  lane. Violating these is a production incident.
- `docs/lanes/<lane>/` (canon, voice, what-works, bible, story-brain): the
  learning layer. Prompts read these at runtime. Never inline their
  contents. The lessons learned from Rye's reviews live in the database
  (`feedback` and `lessons` tables, scoped by lane and stage) and are read
  at runtime the same way.
- `docs/plans/2026-09-28-v2-cut-and-learn.md`: v2 (cuts, video cards,
  learning), and `docs/research/2026-09-28-social-pipeline.md`: the roadmap
  after it.
- `docs/lanes/<lane>/real-offers.md`: the only things a lane ever actually
  sells. Rye edits it.

## Non-negotiables

1. **Kayfabe (Divine Union lane only).** Characters may pitch absurd prices on camera. The system
   never sells the fake services. Health claims and the other kayfabe
   triggers are flagged on the review card, never silently passed; no flag
   blocks Approve (Rye's call: it's all parody). Sincere believers,
   distressed people, and money intent are always routed to Rye, never to
   the in-character reply bot. See `docs/lanes/divine-union/kayfabe.md`.
2. **Bio guard (M3, with publishing).** No publish to any account whose
   bio lacks `KAYFABE_BIO_TELL`: the account's in-world absurd bio line
   (default "11,111 lifetimes together. Field Adjacency from $111,111.";
   Rye can change it), checked with `bioHasTell` in `shared/absurdity.ts`.
   The absurdity is the tell (Rye, 2026-11-17): "comedy" never appears
   anywhere viewers see, no caption carries `#satire`, and every Divine
   Union price clears the floor (`DU_PRICE_FLOOR_USD`, $11,111, or an absurd
   unit or duration) or is flagged `price_too_plausible`. Divine Union never
   links to Rye's real identity; his character is Brad Gardens.
3. **Human gate on long-form.** Shorts may auto-schedule after approval.
   Long-form never publishes without Rye's Approve on that specific cut.
4. **Separate from the ReGen Civics platform.** No shared tokens, buckets,
   bots, accounts, Railway projects or code. If you find yourself importing
   from that repo, stop. The Regen Civics *lane* makes videos about regen
   civics and posts only to its own Studio-owned accounts (Rye, 2026-11-17).
5. **Budget caps on every unattended Claude run.** `maxTurns` and
   `maxBudgetUsd` are required parameters, not defaults.

## Stack

TypeScript, Node 22 (fnm), Railway service + MySQL, Drizzle ORM, Cloudflare
R2, grammY with Telegram's own Bot API server (big-file mode), Google Drive
API (optional door), Deepgram, Claude Agent SDK, ffmpeg with libass and the
Inter font (Station 4 cuts, v2). Posting (v2.2) is being re-planned; see the
research doc.

## Layout

```
stations/
  01-capture/    telegram bot (+ optional drive poller) -> uploads table + R2 inbox
  02-transcribe/ deepgram + whisper fallback
  03-story-brain/ agent sdk run -> brief.json
  04-cut/        ffmpeg renderer behind a Renderer interface: shorts, long-form rough cut (v2)
  05-review/     telegram video cards, state machine, feedback, the lessons stage
  06-publish/    posting client, slot scheduler, bio guard (v2.2, being re-planned)
  07-community/  comment sweep + classification (v3)
  08-analytics/  the weekly numbers digest (YouTube now); what-works, shoot sheet (v4)
  10-plan/       M1 orders: the flow and its drivers, the router and per-lane
                 planner, the estimate, the G0 card, plan edits, clarifying questions
  11-mine/       M1 multi-video mining per order and lane: chunks, the blind judge, select
  12-direct/     M1 the Director, Check (C01 to C23), EDL ops, the fallback EDL
  18-resolve/    the Resolve room: Open in Resolve bundles (FCPXML, OTIO, SRT,
                 media) and #final, hand-finished cuts coming back
  19-blender/    procedural 3D inserts: /blender, a checked kit scene, a preview
                 still, the clip on Modal (modal/blender_render.py, blender_kit/)
shared/          db schema, contract, status, queue, agent wrapper, kayfabe
app/             wiring: inbound routing, commands, worker loops, main.ts
scripts/         brief-validate, brain-dry, canon-merge, smoke
drizzle/         generated migrations (pnpm db:generate)
prompts/         story-brain.md, lessons.md, community.md, shoot-sheet.md, analytics.md
docs/            contract.md, BUILD.md, HANDOFF.md (how to start and end a session), studio-map.html
docs/lanes/      one folder per lane: its bible (Divine Union: canon, voice,
                 what-works, kayfabe, real-offers, story-brain)
docs/plans/      decisions and implementation plans (writing-plans output)
docs/research/   dated research with sources (what to build next, and with what)
tests/           unit/, acceptance/ (one file per PLAN.md section 6 test),
                 integration/ (real ffmpeg on generated media; skipped
                 without ffmpeg), helpers/ (fakes for every external API)
```

## Operating principles

- Planning happens in one session, execution in another. Gate every plan
  with `/plan-ceo-review` before executing.
- Parallel work runs in separate git worktrees.
- TDD. Every acceptance test in `PLAN.md` gets a real test before the
  station is considered done. Mock external APIs; never mock the contract
  validator.
- Every station reads and writes `brief.json` and nothing else across
  station boundaries. If two stations need to share state, it goes in the
  contract, not in a side channel.
- Status transitions live in one place: `shared/status.ts`. No station
  writes `uploads.status` directly.
- Log every unattended Claude run: `source_id`, model, turns, cost, outcome.
- Fail loudly to Telegram. Silent failures are worse than crashes.

## Commands

```
pnpm dev              run all stations locally (long polling on a dev bot)
pnpm test             run all tests (offline; starts a throwaway MySQL)
pnpm test:accept      run only tests/acceptance (live staging is deferred)
pnpm test:integration run only tests/integration: real ffmpeg, no database
                      (every Railway build runs it on the image's own ffmpeg)
pnpm typecheck        tsc, no emit (Node runs the .ts files directly)
pnpm db:generate      drizzle migration from schema changes
pnpm db:migrate       apply migrations by hand (the app also runs them at boot)
pnpm brief:validate <path>   validate a brief.json against the contract
pnpm brain:dry <source_id>   run the story brain and print the brief, no writes
pnpm canon:merge      fold approved canon-inbox items into each lane's canon.md
pnpm evolve:digest [YYYY-MM]  write docs/evolve/inputs/YYYY-MM.json for the
                      monthly Evolve review (read-only against DATABASE_URL)
pnpm decisions        print Rye's answered decisions as JSON (read-only against DATABASE_URL)
pnpm youtube:auth <lane>  one-time OAuth consent for a lane's YouTube channel; shows the
                      refresh token's last 4 (Rye pastes the full one into Railway)
pnpm smoke            one live call to each outside service (keys in .env)
pnpm look:swap <C|D|E> [--dry-run]  put Rye's chosen Divine Union look into
                      brand.json and style.css (stays DRAFT; see
                      docs/lanes/divine-union/launch/look-swap.md)
pnpm otio:validate <folder|file.otio>  read an unzipped Resolve bundle's .otio
                      files with the real opentimelineio (needs uvx; dev only)
pnpm drop:file <link|railway> <du|civics> "<brief>" <file...> [--dry-run]  a drop from
                      the laptop through the drop page's own API (big files,
                      test runs). The link is a one-time /drop link
pnpm map:commands [--check]  write shared/command-list.ts into the Studio
                      Map's page (then republish the map)
pnpm blender:schema   write modal/blender_kit/scene.schema.json from the Blender
                      station's zod spec (after any change to stations/19-blender/spec.ts)
pnpm modal:deploy:blender  deploy the Blender station's Modal app (modal CLI with
                      MODAL_TOKEN_ID and MODAL_TOKEN_SECRET; on Windows:
                      uvx --python 3.12 --from modal modal deploy modal/blender_render.py)
```

`/reply <comment>` sorts a comment Rye pasted from a Divine Union post
(`stations/07-community/reply.ts`): sincere seekers, distressed people,
money intent, press, minors, hostile and spam go to Rye with the plain reply
from `docs/lanes/divine-union/launch/reply-guide.md`; only play-along and
questions get an in-character draft, after the package and tell lints.

In Telegram, `/check` runs the same live checks from inside the deployed app,
plus a real 3-second render on the image's ffmpeg. `/lessons` and `/stats`
show what Rye's reviews taught the story brain and how well it guesses
Rye's calls; both take a lane (`/lessons civics`). `/budget` and `/costs`
show the month's spend from the ledger (`shared/ledger.ts`), which every
paid call reserves in before it runs; `/budget civics 200` sets a lane's
monthly budget. A hashtag in a caption or
note picks an upload's lane (`#du`, `#civics`; `#ship` and `#priestess`
are Regen Civics series; `#seeds` and `#rye` still mean Regen Civics);
without one it goes to `DEFAULT_LANE`.

The memory engine (WP 0.7, `docs/plans/wp-0.7-memory.md`): every note Rye
makes is a `feedback_events` row (`shared/feedback-events.ts`), whether a
gate decision's note, a reply to a card, or `/feedback <text>`. The sorter
(`stations/05-review/sort.ts`) files unsorted ones as taste, process or bug;
process and bugs go on the `backlog` (`/backlog`). Taste becomes lessons.
Every agent run loads lessons through `shared/lessons.ts` `lessonsFor()` and
nothing else. `/lesson 3` shows a lesson's evidence and history, `/forget 3`
drops it, and `/stats` adds per-stage metrics (`shared/metrics.ts`). A later
package that takes Rye's notes calls `recordFeedback()` with its lane, stage,
platform and target.

Every human decision is a row in `gates` and goes through
`shared/gates.ts` `decideGate()`, whatever surface it comes from. Telegram's
buttons and force-reply notes are a thin layer over it; never decide a clip
in a handler.

Decision buttons (upgrades v2 item 3): open product decisions live in
`docs/setup/decisions.json`, which the coordinator edits (schema in
`shared/decisions.ts`). The api upserts it by key at boot; an answered one is
never changed or reopened (ask again under a new key; `"withdrawn": true`
closes an open one). `/decide` shows up to 5 as cards, `/decisions` lists open
and recent answers, and each answer is a `decision` gate decided through
`decideGate()` (`shared/decision-gate.ts`). Nothing answers itself: no
default, no timeout. `pnpm decisions` prints the answers for the coordinator.

Orders (M1 1.2, `docs/plans/wp-1.2-orders.md`): an order (the drop page, or
a captioned video sent straight to the bot, G6: `stations/01-capture/bot-order.ts`,
videos within a minute join it, "Quick clips instead" keeps the old clip
cards) is understood, then planned: the router (`stations/10-plan/route.ts`, lane
one-liners only) splits the brief into lane groups, and one planner run per
lane writes pieces into `order/1` with a brief check and planned AI fills
(live spine: on-screen talking is always live). With no footage the plan is
a shoot list (director mode). The planner asks only what it can't settle, as
up to three questions with choices under the plan card; a tap replans with
the pick (G4). Questions before a plan come only when the router can't route
the order at all. G0 is an `order_plan` gate (Telegram card,
web sheet; effects in `shared/order-gate.ts`): Approve makes `pieces` rows,
Edit replans keeping unchanged piece ids, Kill kills. Steps plug into
`stations/10-plan/flow.ts` with `registerStep`; a step nobody registered
passes through. `/orders`, `/order 14` and `/costs order 14` show orders, one
order, and its spend beside the estimate.

Mining and the Director (M1 1.4, `docs/plans/wp-1.4-direct.md`): one `mine`
job per order and lane (`stations/11-mine/`) reads the lane's sources in
overlapping chunks, a blind judge scores shuffled batches on the lane's
`mining.md` rubric, and select fills the pieces; every paid step is
checkpointed in R2, so a retry never pays twice, and a job stops at
`MINE_JOB_CEILING_USD`. Each piece then gets an edit decision list, EDL v3
(`orders/{orderId}/pieces/{pieceId}/edl-v{n}.json`, zod in `shared/edl.ts`,
see `docs/contract.md`): word ids only, one version per platform, fills as
placeholders. Check (`stations/12-direct/check.ts`, C01 to C23) must pass;
the Director retries once, then a fallback EDL arrives so a piece always
shows. The renderer renders only an EDL whose `check.ok` is true. Brand
kits are data (`docs/lanes/<lane>/brand.json`, read through `BrandKits` in
`shared/brand.ts`); every kit is DRAFT until Rye approves it.

Music beds (upgrades v2 item 6, Suno per Rye 2026-11-22): `/beds sheet du`
gives ten Suno prompts from the lane's `brand.json` `sound.sheet` (also
`docs/lanes/<lane>/bed-sheet.md`, written by `pnpm beds:sheet`). Rye sends each
file back with `#bed`, a lane tag, moods and his plan (`pro`); it lands in the
`beds` table (`shared/beds.ts`, `stations/01-capture/beds.ts`). The Director and
the fallback pick in code (favorites, moods, least used); Divine Union and Rye
stay silent (`bed_default: "silence"`) unless Rye asks for music. The mix
ducks the bed under the voice. A bed with no paid-plan licence on record is
flagged `bed_licence_unknown`, never blocked. Never use an unofficial Suno API;
Eleven Music is a fallback behind `BEDS_ELEVEN_MUSIC` (off).

Swappable stations (WP 0.8, `docs/plans/wp-0.8-stations.md`): every station
has a stable id and a versioned recipe in `shared/stations.ts`
(implementation, version, routes, prompt file and hash, key settings).
Every run records its recipe on its job row (`jobs.recipe`); the story
brain also puts it in `brief.ext.story_brain`. `/recipes` lists them. A
shadow trial (`shared/trials.ts`, `app/trials.ts`) runs a candidate recipe
dry on a sample of real jobs in its own `trial` job, tagged in the ledger
with `trial_id` and held to the trial's cap, and sends a blind compare card
(gate kind `compare`). `/trial <station> <recipe>`, `/trials`,
`/trial stop 3`, and `/trial adopt 3` (Rye's word only). A candidate never
writes a station's real output. A new station joins with a `TrialPlugin` and
one `offerTrial()` call after its real output is saved.

Hand posting (upgrades v2 item 5, `stations/17-handpost/`): until a
publisher exists, Rye posts from his phone. Every morning at
`POST_TODAY_HOUR` (8) of his day (`STUDIO_TZ`, else `POST_TODAY_TZ`, Pacific/Honolulu; one zone for every time Rye reads) the api
sends a "post today" list: each approved package whose post time is today,
in lanes whose posting switch is on, with its zip, the texts to copy, the AI
label and kids reminders, a Mark posted button, and in Divine Union the
pre-post checklist. `/today` sends it now. Mark posted asks for the link
(its host checked against the platform) or "skip", and writes a `posts` row
(`shared/posts.ts`, see `docs/contract.md`): the post history that spacing
and Check C21's 90-day look back read. `/posted 14-2 <link>` adds a link
later. `/posting du on|off` is the per-lane switch (`shared/posting.ts`:
Regen Civics on since 2026-11-22, Divine Union off until its look is
approved and its bios carry the tell). `/bio du tiktok <bio>` checks a bio
against the tell; `/bio civics <bio>` checks a Regen Civics bio carries
nothing of Divine Union.

The weekly numbers digest (upgrades v2 item 9, `stations/08-analytics/`):
Sundays at 9:00 of Rye's day (`STUDIO_TZ`) a worker job
(`app/numbers-jobs.ts`) reads each lane's recent posts' YouTube numbers
(read-only OAuth, `YOUTUBE_OAUTH_CLIENT_ID`/`_SECRET` and one
`YOUTUBE_REFRESH_TOKEN_<LANE>` per channel, all optional), saves them in
`post_metrics` (`shared/post-metrics.ts`), and sends one message: per lane
the week's posts, two headline numbers (Shorts: percent viewed and views at
7 days; long-form: average view and click-through), best and worst with
links, and posts missing a link. `/numbers [lane]` sends it now. A missing
number is never zero. Clear outliers become taste `feedback_events` (via
`metrics`) for the lessons run; nothing writes lessons directly. TikTok,
Instagram and Facebook numbers wait for Upload-Post (`MetricsSource` in
`stations/08-analytics/sources.ts`); thumbnail click-through waits for the
Reporting API (TODO in `youtube.ts`).

The Resolve room (`stations/18-resolve/`, `docs/plans/wp-resolve-export.md`,
setup in `docs/setup/resolve-room.md`): `/resolve 14-2`, or Open in Resolve on
a post today card, queues a `resolve_export` job (render role) that lays out
each platform version from the renderer's own `planVariant` (picture, fill
placeholders, voice, the bed at its mix level, markers for the hook, drawn
text, fills and Check warnings), writes `timeline-<platform>.fcpxml` (1.9) and
`.otio`, `captions-<platform>.srt`, `brand.json`, `README.txt` and `media/`,
and zips it to R2 under `review/resolve/` (Zip64 past 4 GB). Rye gets a 7-day
presigned link that needs no login. A video captioned `#final 14-2 [platform]`
(from Rye or a listed sender) is that piece's hand-finished master: a renders
row flagged `hand_finished` (`final_capture` on the api, `final_check` on
render), probed, run through the technical QC, and put on its approved
packages as `ready` with the package lints run again; its card is a `fine_cut`
gate (`shared/final-gate.ts`): Approve final, or Keep Studio cut. A piece must
be approved before a final; no final approves itself, so long-form keeps
Rye's Approve. A Claude session on the finishing laptop reads
`resolve-room/CLAUDE.md`.

The Blender station (`stations/19-blender/`, `docs/plans/wp-blender.md`, setup
in `docs/setup/blender-station.md`): `/blender du <brief>` (`4k` for 2160x3840,
`8s` for 4 to 10 s, `for 14-2 f1` to aim it at a piece's fill) makes procedural
3D inserts, never presenters (live spine, AI fills): sacred geometry, a glowing
11,111 counter, halos, the lane's made-up products. One capped Claude run
(`BLENDER_MODEL`, default `STORY_BRAIN_MODEL`) returns a `scene/1` JSON spec
(`spec.ts`): a fixed vocabulary of kit elements with bounded fields. **Never
run model-written code**: the container checks the spec against
`modal/blender_kit/scene.schema.json` and `build.py` maps it to kit calls.
After changing `spec.ts`, run `pnpm blender:schema` (a test fails until you
do). Every drawn string goes through the lane's text lint (`texts.ts`: Divine
Union's package lint with its flags as refusals, at most 3 drawn strings read in
every order; no real brand, no symbols-only string, no counter beside a
currency in any lane). The spec is also held to an object budget (2,000) on
both sides. A
failed check is redrafted once. A preview still (540x960) comes as a card with
Render it, Redo, Drop; Render it renders 1080x1920 (or 4K) at 24 fps on Modal
L40S GPUs in chunks, keeps the MP4 at `blender/<lane>/<take>/` and sends it
back. The GPU functions mount no secrets, block the network and run Blender
as an unprivileged user. `BLENDER_JOB_CAP_USD` ($3) caps the whole take
(every draft, still and clip, summed from the ledger on the take's id); the
next step over it is refused in one line. Each Modal call's `max_usd` is its
estimate times 1.5 but never past what's left of the cap, and failures settle
at the GPU seconds Modal reports.
Takes live in `app_state` `blender:<id>`.

Local renders need ffmpeg and ffprobe on PATH (the integration tests skip
without them). Production is Debian trixie's ffmpeg 7.1, and the renderer
stays valid on bookworm's 5.1 too: use no filter or option newer than 5.1, and
check `stations/04-cut/ffmpeg.ts`'s notes before adding one. The Dockerfile's
verify stage runs the integration tests on the image's own ffmpeg, so a
renderer that fails there fails the build and never deploys.
Once the production bot runs in big-file mode, never use its token anywhere
but Railway: a call to Telegram's cloud server pulls it off its own server.

## Human handoff

Rye does anything needing Railway, Cloudflare, Google Cloud, Telegram
BotFather, my.telegram.org, platform logins, or env vars. End every session summary with a
Handoff Breakdown table: YOU / CLAUDE CODE / WAITING ON YOU. See
`PLAN.md` for the pattern.

The Studio Map (https://claude.ai/artifact/HgRHfSakX8tz9m4bGK8esJ, source
`docs/studio-map.html`) is the live version of that table. Its database has
two collections the page reads: `waiting` (what's on Rye: `order`, `where`,
`title`, `detail`, `done`, `doneAt`, `updated`; Rye ticks items done on the
page) and `builds` (the tracker: `order`, `status` one of
wait/test/building/next/live/later, `area`, `title`, `detail`, `commit`,
`updated`). At session start, read `waiting` for Rye's ticks. When work
lands or something new waits on Rye, update the rows with the ArtifactData
tool (pin each write with `if_version`) in the same session. Names of keys
only, never values. If a command changes, edit `shared/command-list.ts`
(the one list behind the bot's `/help all` and the map's Commands section),
run `pnpm map:commands`, and republish the map; a unit test fails while
they differ. `/map` in Telegram gives the link and live counts.

## Writing style for anything Rye sees

No em-dashes. American spelling. No AI-writing tells (no "delve", no
"it's worth noting", no triple adjectives). Telegram messages are short:
lead with the fact, one line of context, done.

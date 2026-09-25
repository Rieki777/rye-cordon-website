# v1 decisions (kickoff step 1)

Output of step 1 of `KICKOFF_PROMPT.md`, run 2026-09-25 in a Claude Code
cloud session. That session had no brainstorming skill, so this is a manual
pass over `PLAN.md`, `docs/contract.md`, `docs/kayfabe.md`, and the prompts.

Three groups, as the kickoff asks: decisions only Rye can make (A),
decisions Claude makes with a stated default (B), and things that are fine
as written (C). The implementation plan (step 2) is written from this file.
Anything in B can be overruled by one line from Rye.

Group A was answered on 2026-09-25. The answers change v1's scope: v1 ends
at the review card and Rye posts by hand. Publishing, the bio guard, and
Upload-Post move to v2. The project stays in the website repo for now.

---

## A. Only Rye can decide

### A1. Where the repo lives

The kit says this is its own repo, fully separate. The first session could
only open `rye-cordon-website`, so the kit sits in `divine-union-studio/`
there on a branch.

- **New private repo `divine-union-studio` (recommended).** Its own Railway
  project, deploys, and secrets, with no path to the website's code.
- **Stay inside the website repo.** One repo to manage, but pipeline
  commits share history, CI, and a Railway trigger surface with the site.

**Answer: stay in the website repo for now** (Rye, after first choosing a
new repo). The project lives in `divine-union-studio/` inside
`rye-cordon-website`, as its own pnpm project. What that means:

- Run every command from `divine-union-studio/`. Every path in the plan is
  relative to it.
- Nothing in it imports from the website's code, and nothing in the
  website imports from it.
- Railway: the pipeline service uses Root Directory `/divine-union-studio`
  and watch paths `/divine-union-studio/**`, so website commits don't
  redeploy the pipeline. The website service's watch paths should cover
  only the website's own folders, so pipeline commits don't redeploy the
  site.
- Moving to its own repo later is a `git subtree split` away.

### A2. How hand cuts get back in (v1)

v1 has no automatic cutting, but Station 6 needs a finished video file to
publish. The spec never says how a hand cut returns to the system.

- **Cut first, approve the cut (recommended).** The edit list arrives
  right after the brief. You or an editor cut, then drop the file in a
  `cuts` subfolder of the Drive folder, named with the clip code
  (`42-1.mp4`). Saturday's card shows the real cut; Approve schedules it.
  The card stays the same in v2, when OpusClip does the cutting.
- **Approve the edit list, then cut.** Saturday's card shows the edit
  list; Approve books a slot. The cut has to land in `cuts` before the
  slot or the post slides to the next open one. Long-form still gets a
  second card on the real cut (non-negotiable 3).
- **No publishing in v1.** v1 stops at the review card and you post by
  hand. Station 6 and the bio guard move to v2.

**Answer: no publishing in v1.** Approve marks the clip approved and
replies with copy-ready text for each platform (B39). Station 6, the bio
guard, Upload-Post, and acceptance test 8 move to v2. Acceptance test 7 is
reworded for v1.

### A3. How the bio guard reads bios

Upload-Post can read the TikTok bio: its audience endpoint returns
`bio_description` when the TikTok connection has the profile-analytics
capability. It cannot read Instagram or YouTube bios.

- **Live check on all three (recommended).** TikTok through Upload-Post.
  YouTube with a Google API key from the same Google Cloud project as the
  Drive service account (a few minutes). Instagram through your own Meta
  developer app for your professional account (about an hour of setup;
  the service refreshes its token). Every publish reads the live bio and
  refuses if the tell is missing or the read fails.
- **Live on TikTok and YouTube, Instagram by check-in.** No Meta app. Each
  Monday the bot asks you to confirm the Instagram bio still has the tell.
  A Yes covers 7 days; after that, Instagram posts wait until you tap Yes
  again. The Meta app can be added later without touching the rest.

**Answer: live check on all three,** built in v2 with publishing. v1 needs
no Upload-Post account, YouTube API key, or Meta app.

### A4. How strict the kayfabe checker is

`docs/kayfabe.md` is yours alone, so it is untouched. As written, the bare
word "invest" is both a hard block (`financial_instruction`) and a soft
flag (`money_mention`), and single words like "treatment", "diagnosis", or
a named mental illness hard-block any clip that says them. In a guru
parody that means a lot of Override typing, and Override fatigue is how a
real problem gets waved through.

- **Two tiers (recommended).** Unambiguous phrases always block: cure,
  cancer, "stop taking", "instead of a doctor", "send money to",
  "guaranteed return", payment handles, real links with prices. Single
  words (invest, treatment, heal, diagnosis, condition names) block only
  when the story brain confirms a real claim; otherwise they become soft
  flags. Claude drafts the `kayfabe.md` edit; you approve or rewrite it.
- **Strict, as written.** Every trigger word hard-blocks. No change to
  `kayfabe.md`.

**Answer: "No blocks, it's all parody."** Nothing removes Approve. Every
flag still shows on the card in plain language with its timestamp, red
flags (the former hard blocks) first. There is no Override flow. An
`emergency` flag in a transcript still pings Rye right away, because that
is routing, not a block. Before v2 turns publishing on, ask once more
about `minor` and `emergency`: those are about real people, not the bit.
`kayfabe.md` is updated to match in its own commit, transcribing this
answer; Rye can reword it.

---

## B. Claude decides, with these defaults

### Pipeline state

- **B1. Status per clip, not per upload.** Review, scheduling, and
  publishing happen per clip and per platform, but `uploads.status` is one
  value per upload. Default: `uploads.status` covers the pipeline only
  (`received`, `transcribed`, `briefed`, plus new `failed` and `killed`).
  A new `clips` table holds each clip's state: `drafted`, `in_review`,
  `redo`, `approved`, `killed` (v2 adds `scheduled` and `live`).
  Each platform post is a `posts` row. All transitions go through
  `shared/status.ts`. `brief.json` drops its top-level `status`: state is
  not content, and two copies would drift. Contract changes are free until
  v1 ships.
- **B2. What "brief.json and nothing else" means.** `brief.json` is the
  only content contract between stations. Operational state (queue, slots,
  post IDs, overrides, Claude run logs) lives in DB tables owned by
  `shared/`. No station reads another station's tables directly. The
  spec's own `uploads` and `posts` tables already work this way.
- **B3. `failed` is a real state.** A station error sets `failed` with the
  stage and the error, posts once to Telegram (no repeats for the same
  upload and stage), and `/retry 42` re-queues from that stage. A failure
  after the brief is saved (say, sending the cards) can't be undone that
  way, so it gets its own message pointing at `/rush 42`.
- **B4. One process.** One Node service on Railway runs every station as a
  worker loop on a lease-based queue in MySQL (one `UPDATE ... LIMIT 1`
  claims a row), plus an in-process scheduler for the Drive poll and the
  Saturday batch. On a deploy the old process gets 90 seconds to finish
  running work, then aborts what's left and hands its leases to the new
  process (B42). After a crash, a lease simply expires and the next loop
  picks the row up, so nothing is stranded. Ships as a Dockerfile
  (ffmpeg, whisper.cpp).

### Capture

- **B5. Short codes.** Uploads get a sequential number shown as `#42`;
  clips are `#42-1`, `#42-2`. Commands take the number (`/kill 42`) or work
  as a reply to the bot's message. The ULID stays the real key.
- **B6. Owner only.** The bot ignores every message and button press that
  is not from `DU_TELEGRAM_OWNER_CHAT_ID`.
- **B7. Long polling.** Production uses long polling, so there is no
  public URL or webhook secret. Local dev puts a second bot's token in its
  own `.env` as `DU_TELEGRAM_BOT_TOKEN`, so dev and prod never fight over
  updates, and `pnpm dev` needs no tunnel.
- **B8. Ack first.** The Telegram ack goes out before the download starts,
  so it lands within 5 seconds even for a 20 MB file.
- **B9. Notes and ideas.** A caption on a video is its note. Plain text
  within 60 minutes of an upload attaches to it; if that upload is already
  briefed, the story brain re-runs once with the note. A note that lands
  while the story brain is running gets the same re-run, before any card
  goes out. `/idea <text>` always makes a standalone idea.
- **B10. Duplicates.** Unique on `origin + origin_ref` as specified, plus
  a content check: Drive `md5Checksum` and Telegram `file_unique_id`
  (stable for the same file, unlike `file_id`). Re-uploading a video to
  Drive creates a new file ID, so without the checksum acceptance test 3
  fails. A duplicate gets "Already have that: #42." A `drive_seen` table
  remembers every Drive file id the poller has handled, so re-listing the
  folder never announces a file twice.
- **B11. Drive polling.** `files.list` on the folder every 5 minutes (15
  leaves too little of test 2's 20 minutes). Google Docs in the folder
  count as text ideas, exported as plain text once they have sat untouched
  for 10 minutes. Files stream from Drive to R2; a 400 MB file is never
  held in memory. A file that fails is reported and retried at the next
  poll without holding up the rest, and the service checks at boot that
  it can read the folder (an unshared folder otherwise just looks empty).
- **B12. `/rush` before the brief exists** marks the upload; its cards go
  out the moment the brief is written.
- **B13. `/kill 42`** aborts an in-flight story-brain run and kills every
  clip of that upload. The Kill button on a card kills one clip;
  `/kill 42-1` says so instead of killing all of #42.

### Transcribe

- **B14.** Deepgram gets a short-lived presigned R2 URL instead of the
  bytes. The Deepgram model name is config.
- **B15.** The whisper.cpp fallback stays in v1 but is the last task in
  the plan, so it is the first thing cut if two weeks runs short. Until it
  lands, a second Deepgram failure sets `failed` and pings Rye.

### Story brain

- **B16. Agent SDK, as specified.** One wrapper is the only file that
  imports the SDK. Its types make `maxTurns` and `maxBudgetUsd` required,
  and a test fails the build if the SDK is imported anywhere else. The
  run gets no tools (it needs none) and loads no project settings; code
  reads the docs and passes them in. Output is forced to the contract's JSON schema
  (`outputFormat`). A cap hit returns `error_max_turns` or
  `error_max_budget_usd` with `total_cost_usd`, which is what test 9
  asserts. A run that hangs ends after 15 minutes. An API error that
  retrying can't fix (a bad key, billing, an unknown model) ends the run
  at once instead of after the CLI's 10 retries.
  Note for Rye: a one-shot JSON job does not need an agent loop. A single
  Messages API call with structured output is lighter (the SDK runs a
  bundled Claude Code binary; Anthropic's hosting guide starts at about
  1 GiB RAM per concurrent run). Kept as specified; the caps and test 9
  carry over directly if you want the lighter path.
- **B17.** Model IDs come from env (`STORY_BRAIN_MODEL`,
  `STORY_BRAIN_MODEL_LONG`), never from code.
- **B18. Continuity digest.** Instead of the last 20 full briefs (tens of
  thousands of tokens per run), pass a digest of them: arcs touched, hook
  lines, canon updates, open shoot gaps.
- **B19. Daily ceiling.** On top of the per-run cap,
  `DAILY_CLAUDE_BUDGET_USD` (default 10). When the day's logged spend
  passes it, unattended runs stop and Rye gets one message. Each run is
  logged at its full cap when it starts and settled at its real cost when
  it ends, so runs in flight count, and runs that never report a cost
  (aborted, timed out, crashed) keep the cap.
- **B20.** The $2 cap applies per attempt. The one validation retry is a
  second attempt, logged separately.
- **B21.** A `NOT_SHOW_MATERIAL` brief gets a one-line Telegram note and
  goes no further.

### Contract and validator

- **B22. The validator checks meaning, not just shape** (zod, never
  mocked): clip length 5 to 90 seconds (the prompt aims for 8 to 40),
  `start < end <= duration_sec`, timestamps within 1 s of a real word
  (room for "one beat after the laugh"), `hook_line` at most 10 words,
  exactly 3 titles, platforms limited to enabled ones with a caption each,
  a note for every flag, `#satire` or the bio tell in every caption of a
  `money_mention` clip (`kayfabe.md`), no em-dashes (`voice.md`, long-form
  included), and `cta: real_offer` only when `real-offers.md` has a real
  row.
- **B23. Two additions.** `clips[].hook_mode` (`spoken` or `overlay`, so
  the cutter knows whether to burn the hook in as text) and
  `longform.description` (YouTube long-form needs one; `voice.md` only
  covers Shorts). Top-level and per-clip `ext` objects are declared in the
  schema.
- **B40. Flags instead of blocks** (A4). `hard_block` and `block_reason`
  leave the contract. Each clip and the long-form get `flag_notes`: one
  plain-language note per flag with its timestamp, such as
  `health_claim: 'cure' at 18.2s`. The validator requires a note for every
  flag in `risk_flags`.

### Kayfabe checker

- **B24. Code adds flags after the model.** The story brain proposes
  flags. Then a deterministic checker scans each clip window (and the full
  transcript for long-form) and adds flags. It can add, never remove. That
  is what makes test 5 pass with a mocked model. The trigger list lives in
  code, and a test fails if `kayfabe.md`'s flag tables and the code's flag
  enum disagree. Per A4, flags are notes: nothing blocks. Code also makes
  the text fixes the docs require before validating (`#satire` on
  `money_mention` captions that lack a tell, commas for em-dashes), so a
  model slip never costs a paid retry. "Pay attention" and "pay respects"
  are not money mentions.
- **B25. Transcript only.** The checker cannot see video. `minor` in
  frame and `audience_deception` are Rye's to catch; every card carries a
  one-line reminder.
- **B26. No Override flow** (A4). An `emergency` flag in a transcript
  also sends Rye an immediate Telegram message, separate from the card,
  right after transcription (before any brief).

### Review

- **B27. Redo** asks for a one-line note, re-runs the story brain on that
  clip's window plus 10 seconds each side, and replaces the clip in the
  brief. Prior versions are kept under `ext.review`. After three Redos the
  card offers only Approve or Kill.
- **B28. Saturday 9:00** sends every clip that is ready. The rest wait for
  the next Saturday or `/rush`. `/reel` sends every waiting card at once,
  for a week the scheduler missed (it doesn't catch up after a restart).
- **B39. Approve in v1** marks the clip approved and replies with
  copy-ready text: one header naming the fields in order, then one bare
  message per field (the YouTube Shorts title, then each platform's
  caption), so a long-press copies only the text. Approving the long-form
  card sends its three title options and its description the same way,
  then its thumbnail ideas.

### Publish (moved to v2 by A2; kept here for the v2 plan)

- **B29. Slots are computed, not stored.** No separate `schedule` table.
  Open slots come from the "Best posting hours" lines in `what-works.md`
  (11:00, and Thursday 15:00 for long-form, until data says otherwise)
  minus slots already taken in `posts`. A clip approved for three
  platforms gets three `posts` rows, each in that platform's next open
  slot, and the confirmation lists each date.
- **B30. Publishing runs in the service,** not as a Claude Routine or
  GitHub Action. It is deterministic, and running it elsewhere copies DB
  and R2 credentials into more places. Each post is held until its slot,
  checked by the bio guard, then handed to Upload-Post, so `/kill` works
  until the last minute. (Upload-Post can schedule and cancel posts too,
  but then the bio check would run days before the post goes out.)
  Claude Routines stay the plan for v2+ jobs that need judgment (shoot
  sheet, analytics).
- **B31.** The bio tell match is case-insensitive, anywhere in the bio.
  Default "a comedy ministry", matching `kayfabe.md`.
- **B32. Long-form** publishes through Upload-Post only after Approve on
  the actual cut, in the Thursday slot. If Rye would rather upload
  long-form in YouTube Studio (custom thumbnail, end screens), v1 can skip
  it and record the URL Rye sends instead.
- **B33. Platforms** as assumed: YouTube (Shorts and long-form), TikTok,
  Instagram Reels. X and Threads flags off. In v1 the story brain writes
  captions for these and Rye posts them by hand.
- **B38. Upload-Post specifics** (from its SDK source and docs). Auth is
  `Authorization: Apikey <key>` plus `user=<profile>`. Captions go in the
  per-platform fields (`tiktok_title`, `instagram_title`, `youtube_title`,
  `youtube_description`). YouTube decides Shorts vs long-form from the
  video's shape and length, and custom thumbnails do not apply to Shorts.
  Uploads are async, so a post counts as live only once the status
  endpoint returns its URL. A TikTok result with `fallback_to_inbox: true`
  landed as a draft; that post is marked failed and Rye gets pinged.

### Learning docs

- **B34. The service never writes to git.** It reads `docs/` from its
  deployed copy, so Rye's edits go live on the next deploy (Railway
  redeploys on every push to main).
- **B35. Canon inbox moves to the database.** Story-brain
  `canon_updates` and `/canon <text>` land in a table. `/canon` lists
  pending items; `/canon approve 3` makes item 3 live on the next story
  brain run (approved items are appended to canon at read time). Weekly,
  `pnpm canon:merge` folds approved items into `docs/canon.md` for a
  normal commit. `docs/canon-inbox.md` is deleted.

### Build and run

- **B41. No build step.** Node 22 runs the TypeScript sources directly
  (type stripping), so the Docker image runs `node app/main.ts` and the
  code avoids enums and constructor parameter properties. Tests start a
  throwaway MySQL with `mysql-memory-server`: no Docker, no Railway.

- **B42. Deploys and restarts.** Migrations run at boot, so new code never
  meets an old schema (`pnpm db:migrate` stays for doing it by hand).
  `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=120` gives a deploying process time
  to finish (B4). Telegram rate limits are waited out, and a failed
  scheduled job or stray promise is logged and reported instead of
  crashing the process. Dependency versions are pinned exactly.
- **B43. A live check before the story brain.** `pnpm smoke` makes one
  live call to Telegram, R2, Deepgram (reading from a presigned R2 link),
  and the Agent SDK with the real brief schema. It needs no database and
  skips any service whose keys aren't set. The plan runs it as soon as the
  keys exist, before the story brain is built.
- **B44. Long recordings.** Past 30 minutes, the story brain's transcript
  carries utterance times only, not every word's. A 2-hour word list is
  about 110k tokens per attempt, which could overrun the $2 cap in one
  turn. Utterance bounds are word times, so clips cut on them still pass
  the 1-second rule.

### Tests

- **B36. Offline first.** The v1 acceptance tests (1 to 7 and 9; 8 moves
  to v2 with publishing) run offline against mocks, one file each in
  `tests/`, per the kickoff. Tests use a
  throwaway local MySQL started by the test runner, so `pnpm test` needs
  no Docker and no Railway access. The live `pnpm test:accept` against
  staging is deferred: staging needs a second bot, a second Upload-Post
  profile, and throwaway social accounts. The first deploy gets a manual
  checklist instead (H9), and `pnpm smoke` (B43) covers each service
  before that.
- **B37. Test 9 is read two ways**, and both get a test: a runaway run hits
  the cap (brief not written, upload `failed` at the story brain, Telegram
  notice with the code), and `/kill` during a run aborts it.

---

## C. Fine as written

- The loop, the eight stations, and the v1 to v4 build order.
- One contract, the R2 layout, validation on every read and write.
- Telegram's 20 MB bot download limit, with Drive as the big-file door.
  One usage note: Telegram also recompresses video, so send anything you
  might publish through Drive.
- Per-run caps (12 turns, $2) and model by length (Sonnet by default,
  Opus past 30 minutes).
- The human gate on long-form.
- The kayfabe principle, community routing (v3), and the bio tell.
- Separation from ReGen Civics.
- The stack.

---

## D. Later versions: check before building

- **v3, comments:** Upload-Post reads and replies to comments on
  Instagram, YouTube, and TikTok (TikTok needs the `comments` capability
  on its connection). No need to switch to Ayrshare.
- **v4, metrics:** through Upload-Post, only TikTok returns a per-second
  retention curve (so a 3-second hook rate can be computed), plus average
  watch time and new followers. Instagram returns views, reach, saves, and
  shares, but no retention or follows. YouTube returns views, likes,
  shares, and subscribers; retention would need our own YouTube Analytics
  API access. Until then, hook and hold in `what-works.md` are TikTok-only.
  Share rate works everywhere.
- **v2, publishing:** Station 6, the bio guard per A3, Upload-Post (B29 to
  B32, B38), acceptance test 8, and the original test 7 (Approve schedules
  into the next open slot). Ask Rye about `minor` and `emergency` flags
  before auto-publishing exists (A4).
- **v2, OpusClip:** confirm API access and pricing for Rye's account
  before planning v2.
- **v4, `what-works.md` write-back:** the analytics Routine runs with the
  repo checked out and commits like any session. The service still never
  writes to git.

---

## E. Content only Rye can write (does not block the plan)

- `docs/canon.md`: the two character titles, the partner's character,
  signature moves, what each never does.
- `docs/voice.md`: the three open questions at the bottom.
- `docs/real-offers.md`: real rows. Until then the validator refuses
  `cta: real_offer`.
- Every account bio says "a comedy ministry" before the first publish.

The system runs without these. The story brain writes placeholders until
they exist.

---

## F. Edits made in this pass

First pass, before the answers: consistency fixes only, `docs/kayfabe.md`
untouched.

- `PLAN.md` and `prompts/story-brain.md`: the story brain now reads
  `docs/real-offers.md`. It could not tag `cta: real_offer` correctly
  without it.
- `PLAN.md`: bio tell default is "a comedy ministry", matching
  `kayfabe.md` (it said "comedy ministry"). Model IDs moved to env.
  `real-offers.md` added to the learning-system table.
- `PLAN.md` handoff: H11 added for the Anthropic API key and a spend limit
  (the key was in the env list with no row). H1 now includes the owner
  chat ID.
- `docs/contract.md`: `longform` gained `block_reason` (the rules require
  it whenever `hard_block` is true). The `run.model` example no longer
  hardcodes a model ID.
- `CLAUDE.md`: `real-offers.md` added to "Read first" and the layout.
- `PLAN.md` handoff H6: Upload-Post needs the Basic plan or higher (the
  free plan excludes TikTok), and the TikTok connection needs profile
  analytics so the bio guard can read the TikTok bio.

After the Group A answers:

- `PLAN.md`: publishing (Station 6, bio guard, Upload-Post) moves to v2.
  Station 5's Approve follows B39. Acceptance tests 5 and 7 are reworded
  for v1, and 8 moves to v2. The v2-only env vars and handoff rows are
  marked.
- `docs/contract.md`: B1, B23, and B40 applied (no top-level `status`,
  `hook_mode`, `longform.description`, `flag_notes` instead of
  `hard_block` and `block_reason`).
- `prompts/story-brain.md`: kayfabe section follows A4. Continuity input
  is the digest (B18).
- `CLAUDE.md`: non-negotiable 1 follows A4, publishing marked v2, and
  `pnpm dev` no longer needs a tunnel (B7).
- `docs/kayfabe.md`: A4 transcribed in its own commit so Rye can reword or
  revert it on its own.

After the plan review (see the review section of
`2026-09-27-v1-pipeline.md`):

- B3, B4, B9, B11, B13, B16, B19, B22, B24, B26, B28, and B39 updated;
  B42 to B44 added.
- `prompts/story-brain.md`: the transcript description matches what the
  prompt now sends (utterance lines, then words; utterances only past 30
  minutes), and `kayfabe.md` is described as flags and notes, not hard
  blocks.

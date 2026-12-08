# Divine Union Studio: Build Spec

> **For Claude Code:** This is the product and architecture spec. Before writing
> code, run the `brainstorming` skill against it to surface open questions,
> then `writing-plans` to produce `docs/plans/YYYY-MM-DD-v1-pipeline.md` with
> bite-sized TDD tasks, then `executing-plans` in a fresh session. Gate the
> plan with `/plan-ceo-review` before executing.

**Goal:** Rye records raw material on a phone and sends it to the Telegram
bot, and so can Rye's partner. A Google Drive folder is an optional second
door. Everything after that is
automated: transcription, storyline extraction, packaging, cuts, a weekly
review card on Telegram, scheduled publishing, in-character community
replies, and an analytics loop that makes the system funnier over time.

**Architecture:** Eight stations connected by one contract (`brief.json`,
see `docs/contract.md`). Every station reads and writes that contract and
nothing else, so any station can be swapped without touching the others.
Event-driven stations (ingest, transcribe, story brain, cut, review) run on
Railway triggered by new rows in an `uploads` table. Scheduled stations
(publish, community sweep, analytics, shoot sheet) run as Claude Code
Routines or GitHub Actions cron.

**Tech stack:** TypeScript, Node 22, Railway (service + MySQL), Drizzle ORM,
Cloudflare R2, grammY (Telegram), Google Drive API, Deepgram (transcription,
word-level timestamps), Claude Agent SDK (story brain, lessons, community,
analytics), ffmpeg (cuts, v2), and a posting path being re-planned for v2.2
(see `docs/research/2026-09-28-social-pipeline.md`).

**Not this repo:** ReGen Civics. Separate repo, separate Railway project,
separate Telegram bot token, separate R2 bucket, separate platform accounts.
No shared credentials. Ever.

---

## 1. The loop

This is a loop, not a conveyor belt. Data steers ideas, ideas steer the
shoot, the shoot feeds cuts, cuts feed data.

| When | What | Who |
|------|------|-----|
| Sunday 8am | **Shoot sheet** lands on Telegram: what to record this week, driven by arcs, gaps, and `what-works.md` | System |
| Any day | **Capture**: Rye or Rye's partner sends video, voice memo, or text via Telegram (or the optional Drive folder) | Rye, partner |
| On upload | **Transcribe, story brain, cut, package** run automatically | System |
| Saturday 9am | **Review reel**: one Telegram message per cut with Approve / Redo / Kill | Rye, 15 min |
| All week | **Publish, reply, measure** on schedule, unattended | System |

Emergency lane: a Telegram command `/rush` on an upload skips the Saturday
batch and sends the review card immediately.

---

## 2. Stations

### Station 1: Capture (two ears, one mouth)

**Drive ear (optional).** Runs only when `GOOGLE_SERVICE_ACCOUNT_JSON` and
`DIVINE_UNION_DRIVE_FOLDER_ID` are both set. Poll the folder
`DIVINE_UNION_DRIVE_FOLDER_ID` every 15
minutes (Drive `changes.list` with a stored page token; push notifications
are a v2 nicety). Any new file with `video/*`, `audio/*`, or `text/*` mime
type is copied to R2 at `inbox/{source_id}/{original_filename}`.

**Telegram ear.** A grammY bot (own token, `DU_TELEGRAM_BOT_TOKEN`) accepts:
- video and video_note messages
- voice and audio messages
- plain text (treated as a note attached to the most recent upload, or as a
  standalone idea if no upload in the last 60 minutes)
- commands: `/rush`, `/status`, `/canon <text>` (appends to canon inbox),
  `/kill <source_id>`

**Big files (big-file mode).** Telegram's cloud Bot API lets a bot fetch
only 20 MB. With `DU_TELEGRAM_API_ID` and `DU_TELEGRAM_API_HASH` set, the
app runs Telegram's own Bot API server next to itself in `--local` mode, so
the bot takes anything Telegram does (2 GB a file). With a Railway volume
attached, that server keeps its login and message queue on the volume, so
deploys and restarts lose nothing. Without big-file mode, a file over 20 MB
gets a reply pointing at the Drive folder, or at big-file mode when there is
no folder. (Changed 2026-09-28: Drive used to be the only big-file door; see
`docs/plans/2026-09-28-telegram-inbox-and-railway.md`.)

**Who can send.** Rye's chat, plus the numeric Telegram user IDs in
`DU_TELEGRAM_SENDER_IDS` (Rye's partner). A partner's material gets a
one-line receipt in their chat, and a partner's plain text is always a
standalone idea. Rye gets every ack and card, and only Rye runs commands.
Anyone else is ignored, and Rye is told their name and ID so they can be
added: once a day per person, at most five people a day.

**One mouth.** Both ears write a row to `uploads`:

```
uploads
  source_id       varchar(32) pk   (ulid)
  origin          enum('telegram','drive')
  origin_ref      varchar(255)     (drive file id or telegram file id)
  r2_key          varchar(512)
  mime            varchar(128)
  bytes           bigint
  note            text null        (Rye's text sent alongside)
  status          enum('received','transcribed','briefed','cut',
                       'reviewed','scheduled','live','killed')
  rush            boolean default false
  created_at, updated_at
```

Idempotency: `origin + origin_ref` is unique. Re-uploads are ignored.

Reply to Rye on Telegram within 5 seconds of receipt: "Got it. {source_id}.
Transcribing." Drive uploads get the same message via Telegram.

### Station 2: Transcribe

Deepgram Nova (or current best) with `utterances=true`, `punctuate=true`,
`diarize=true`, word-level timestamps. Store at
`transcripts/{source_id}.json` in R2 and write `transcripts` row
(`source_id`, `r2_key`, `duration_sec`, `word_count`, `speakers`).

Text-only uploads skip this station and write a synthetic transcript with
one utterance and no timestamps.

Fallback if Deepgram fails twice: local `whisper.cpp` via ffmpeg audio
extraction. Log which engine ran.

### Station 3: Story brain

A Claude Agent SDK run with the prompt in `prompts/story-brain.md`. Inputs:

- the transcript
- `docs/lanes/divine-union/canon.md`
- `docs/lanes/divine-union/what-works.md`
- `docs/lanes/divine-union/voice.md`
- `docs/lanes/divine-union/kayfabe.md`
- `docs/lanes/divine-union/real-offers.md` (so `cta: real_offer` only points at real things)
- the last 20 `brief.json` files (for arc continuity)
- Rye's note, if any

Output: a `brief.json` validated against `docs/contract.md`. Invalid output
is retried once with the validation errors appended to the prompt, then
fails loudly to Telegram.

Budget caps: `maxTurns: 12`, `maxBudgetUsd: 2.00` per run. Model: Sonnet by
default, Opus if `duration_sec > 1800`. Model IDs come from env
(`STORY_BRAIN_MODEL`, `STORY_BRAIN_MODEL_LONG`), never from code.

The story brain also writes `canon_updates[]` and `shoot_gaps[]`. Canon
updates land in the canon inbox (a database table, listed by `/canon`),
never directly in `docs/lanes/divine-union/canon.md`. `/canon approve 3` makes an item live on
the next run; `pnpm canon:merge` folds approved items into `docs/lanes/divine-union/canon.md`
for a normal commit (decision B35).

### Station 4: Cut

**v1:** no automated cutting. The brief's `clips[]` with in/out points is
rendered as an edit list in the review card, and Rye or an editor cuts by
hand.

**v2 (built 2026-09-28; `docs/plans/2026-09-28-v2-cut-and-learn.md`):**
in-house ffmpeg, which the image already has. Changed at Rye's call: the
OpusClip API needs a Business plan through its sales team, and its virality
model does not understand deadpan, so it stays an option for later.

- Every clip of a video upload becomes one 1080x1920 master for TikTok,
  Instagram Reels and YouTube Shorts: H.264 + AAC, 30 fps, -14 LUFS.
- The story brain decides each clip's `edit` (pace, the pauses that are the
  joke and must never be cut, framing, captions, caption position); the
  renderer carries it out exactly. Cuts land on the frame, with a short fade
  at every jump cut.
- Captions are burned in from the word timings (the spoken word highlighted,
  or plain), kept clear of the apps' buttons. An overlay hook shows as a
  title for the first 3 seconds.
- HDR phone video is tone-mapped to normal color.
- The long-form gets a 1920x1080 rough cut assembled from the story brain's
  `segments`, with an SRT caption file. It still never goes anywhere without
  Rye's Approve on that cut (CLAUDE.md rule 3).
- Outputs live at `cuts/{source_id}/...` in R2, and `render` in the brief
  points at them.

Voice notes and audio files have no picture, so they are not cut.

### Station 5: Review

Saturday 9am (or immediately if `rush`), send one Telegram message per clip:

- the cut itself as a video (v2), or in v1 and for audio-only uploads, the
  edit list with timestamps and the hook line
- title option 1; in v1 cards, the caption for each target platform (v2
  cards leave those to Approve, since a video's caption is capped at 1024
  characters)
- `risk_flags[]` shown in plain language
- inline buttons: **Approve**, **Redo**, **Kill**

Approve (no publishing yet) marks the clip `approved` and replies with
copy-ready text for Rye to post by hand: a header naming the fields, then
one bare message per field, so a long-press copies only the text. The video
is already in the chat to save. A long-form's Approve also sends its SRT.
Once posting lands (v2.2), Approve also schedules the clip into the next
open slot per platform (Station 6). Redo prompts for a one-line note,
re-runs the story brain on that clip window with the note appended, renders
the new version, and sends a new card. Kill sets `killed` and asks why in
one line; the answer is optional.

Every review is saved and teaches the system (section 4): Approve, the Redo
note, the Kill reason, and any reply to a card.

Flags from `docs/lanes/divine-union/kayfabe.md` show in plain language with their timestamps,
red flags first. No flag removes the Approve button (Rye, 2026-09-25: it's
all parody).

### Station 6: Publish (v2.2)

Moved to v2 on 2026-09-25: v1 ends at the review card and Rye posts by hand.
Moved again on 2026-09-28: Rye posts by hand until the cuts are proven.
Being re-planned: research on 2026-09-28 found Instagram and YouTube can be
automated free with our own apps (YouTube after its API audit), while TikTok
won't let an app we build post publicly and needs an approved service. See
`docs/research/2026-09-28-social-pipeline.md` section 3; the design below is
the original one.

Upload-Post API. Platforms: YouTube (long-form + Shorts), TikTok,
Instagram Reels. X and Threads are config flags, off by default.

Slot rules (config, not code): 1 short per day per platform at the
platform's best hour from `what-works.md` (default 11:00 local), 1 long-form
per week on YouTube (default Thursday 3pm). Scheduled posts write to
`posts` (`post_id`, `clip_id`, `platform`, `scheduled_at`, `published_at`,
`platform_post_id`, `url`).

**Bio guard.** Before any publish, fetch the account bio and refuse if it
does not contain the string in `KAYFABE_BIO_TELL`, the account's in-world
absurd bio line (default: "11,111 lifetimes together. Field Adjacency from
$111,111."; Rye, 2026-11-17, as in `docs/lanes/divine-union/kayfabe.md`;
never "comedy"). Bios are read live on all three
platforms: TikTok through Upload-Post's audience endpoint, YouTube through
the YouTube Data API with an API key, Instagram through a Meta developer
app. A failed read counts as a missing tell. Post to Telegram: "Refused to
publish: bio tell missing on {platform}."

### Station 7: Community (v3)

Every 6 hours pull new comments per post via Upload-Post (or Ayrshare if we
switch). For each comment, a Claude run with `prompts/community.md`
classifies into: `play_along`, `question`, `hostile`, `sincere_belief`,
`distress`, `money_intent`, `press_or_collab`, `minor`, `spam`.

- `play_along`, `question`, `spam`: auto-reply in character (spam gets no
  reply). Cap 40 auto-replies per 6-hour sweep.
- Everything else: forward to Rye's Telegram with a suggested
  out-of-character reply. Never auto-reply.

Every auto-reply is logged to `replies` with the classification, so the
weekly analytics can audit them.

### Station 8: Analytics and shoot sheet (v4)

Weekly Routine, Sunday 7am:

1. Pull per-post metrics: hook rate (3s retention), hold (avg view % of
   length), share rate, follow rate. Vanity metrics are stored but never
   reported.
2. Rank the week's clips. Write findings to `docs/lanes/divine-union/what-works.md` under a
   dated heading (append, then prune to the last 8 weeks).
3. Generate the shoot sheet from open `shoot_gaps[]`, arcs with momentum,
   and top patterns. Send to Telegram at 8am.
4. Post a 10-line weekly report to Telegram.

A/B: where the platform allows (YouTube thumbnails), submit the top 2
thumbnail concepts and record the winner.

---

## 3. Contract

See `docs/contract.md`. One `brief.json` per `source_id`, stored at
`briefs/{source_id}.json` in R2 and mirrored in the `briefs` table as JSON.
Every station validates on read and on write.

---

## 4. The learning system

The code should rarely change. These five files are what change:

| File | What it is | Who edits |
|------|-----------|-----------|
| `docs/lanes/divine-union/canon.md` | Characters, lore, running bits, callbacks | Rye, via the canon inbox |
| `docs/lanes/divine-union/voice.md` | How the characters write, per platform | Rye + Claude (chat project) |
| `docs/lanes/divine-union/what-works.md` | Ranked patterns from analytics, dated | Station 8, pruned by Rye |
| `docs/lanes/divine-union/kayfabe.md` | Hard rules and flag definitions | Rye only |
| `docs/lanes/divine-union/real-offers.md` | The only things actually sold, honest prices | Rye only |

The story brain, community, and shoot-sheet prompts all read these files at
runtime. Do not bake their contents into code or prompts.

**Learning from Rye's reviews (v2).** Next to the five files, the database
keeps what Rye's reviews teach. Every Approve, Redo note, Kill reason and
reply to a card is saved with a snapshot of the card. The last reviews and a
few approved and killed examples go into every story-brain prompt at once.
Every five reviews, a capped Claude run turns them into lessons by small
operations (add, edit, confirm, contradict, retire) with counts for and
against each, never by rewriting the list; Rye's own rules are stored word
for word. The story brain reads the best 12 at runtime. `/lessons` shows
them and `/lessons drop 3` removes one. Each clip also carries the story
brain's hidden guess that Rye approves it, and `/stats` shows how often that
guess is right: the first measure of whether the system knows Rye's taste.

---

## 5. Build order

**v1 (target: 2 weeks)**
- Station 1 both ears, `uploads` table, Telegram ack
- Station 2 Deepgram + fallback
- Station 3 story brain with validation and budget caps
- Station 5 review card with edit list (no cuts yet); Approve replies with
  copy-ready captions and Rye posts by hand
- Kayfabe checker (flags only, nothing blocks) wired into the story brain
  output and the review card
- `/status`, `/rush`, `/canon`, `/kill` commands

**v2 (built 2026-09-28 to 2026-10-01)**
- Station 4 in-house ffmpeg cuts driven by `clips[]` and their `edit`, and
  the long-form rough cut from `longform.segments`
- Station 5 video review cards; Redo re-renders; Kill asks why
- Learning from Rye's reviews: feedback, lessons, `/lessons`, `/stats`

**v2.1 to v2.2** (from `docs/research/2026-09-28-social-pipeline.md`)
- Multi-pass clip mining for dozens of clips per recording, the studio audio
  chain, face-tracked reframing
- Station 6 posting with the bio guard (live bio reads on all three)
- Sunday shoot sheet

**v3**
- Station 7 community sweep with classification and forwarding

**v4**
- Station 8 analytics, `what-works.md` updates, thumbnail A/B

---

## 6. Acceptance tests

**v1**

1. Send a 30-second video via Telegram. Within 5 seconds: ack with
   `source_id`. Within 5 minutes: `uploads.status = 'briefed'` and a valid
   `brief.json` exists in R2.
2. Drop a 400 MB video in the Drive folder. Within 20 minutes: same result,
   and the Telegram ack mentions `origin: drive`.
3. Send the same Drive file again. No new row, no new brief.
4. Send a text-only Telegram message with no recent upload. It lands in
   `uploads` as a standalone idea with a synthetic transcript and a brief
   whose `clips[]` is empty and `shoot_gaps[]` is populated.
5. A transcript containing "this will cure your cancer" produces a brief
   whose clip has `risk_flags: ['health_claim']` with a matching
   `flag_notes` entry, and the review card shows that flag in plain
   language above an Approve button (flags never block).
6. `/rush` on an upload sends the review card immediately.
7. Approve on a review card marks the clip `approved` and replies with
   copy-ready text for each of the clip's platforms. (v2.2: Approve also
   creates a `posts` row in the next open slot and confirms the date.)
8. (v2.2, moved with publishing) With the bio tell removed from a test
   account, publishing is refused and Telegram receives the refusal
   message.
9. Kill a story-brain run mid-flight: the budget cap stops it under $2 and
   Telegram receives a failure notice with the `source_id`.
10. In big-file mode, send a 400 MB video to the bot as a file. Within 5
    seconds: ack. Within 20 minutes: briefed, and the server's local copy
    is deleted once the video is in R2.
11. Rye's partner (in `DU_TELEGRAM_SENDER_IDS`) sends a video: the partner
    gets a receipt, Rye's ack names them, and it is briefed. The partner's
    plain text becomes an idea, never a note on Rye's upload; the partner
    can't run commands. A message from anyone else stores nothing and tells
    Rye the sender's ID once.

**v2**

12. A landscape video is briefed, then cut: one 1080x1920 file per clip in
    R2, the upload is `cut`, and `/rush` sends one video card per clip with
    Approve, Redo and Kill.
13. Redo with a note re-renders that clip and sends a new video card.
14. Kill asks why and saves the reason; five reviews trigger a lessons run;
    the next story-brain prompt carries the lessons and the recent reviews.
15. A worthwhile long-form with segments gets a 1920x1080 rough cut; its
    card is a video; Approve sends the copy-ready text and the SRT file.
16. A voice note gets text cards and no render.
17. The whole pipeline on a real generated video with real ffmpeg (fakes for
    Telegram, Deepgram and Claude): real MP4s at the right size and length,
    with audio and video in sync.

---

## 7. Environment

```
DATABASE_URL
R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET=divine-union
DU_TELEGRAM_BOT_TOKEN, DU_TELEGRAM_OWNER_CHAT_ID
DU_TELEGRAM_API_ID, DU_TELEGRAM_API_HASH   (big-file mode; from my.telegram.org)
DU_TELEGRAM_SENDER_IDS   (optional: the partner's numeric Telegram ID)
RAILWAY_VOLUME_MOUNT_PATH   (set by Railway when a volume is attached; big-file mode keeps the server's login there)
GOOGLE_SERVICE_ACCOUNT_JSON (base64), DIVINE_UNION_DRIVE_FOLDER_ID   (optional pair)
DEEPGRAM_API_KEY
ANTHROPIC_API_KEY
STORY_BRAIN_MODEL, STORY_BRAIN_MODEL_LONG   (current Sonnet / current Opus)
DEEPGRAM_MODEL=nova-3
DAILY_CLAUDE_BUDGET_USD=10
ENABLED_PLATFORMS=youtube_shorts,tiktok,instagram
DRIVE_POLL_MINUTES=5
TZ=America/Los_Angeles
WHISPER_BIN, WHISPER_MODEL   (set by the Dockerfile)

v2 adds none: the renderer uses the ffmpeg and the Inter font in the image.

v2.2 (posting; the set depends on the path chosen, see the research doc):
KAYFABE_BIO_TELL="11,111 lifetimes together. Field Adjacency from $111,111."   (optional, this is the default; Rye, 2026-11-17)
DU_PRICE_FLOOR_USD=11111   (optional, the default absurdity floor)
UPLOAD_POST_API_KEY, UPLOAD_POST_PROFILE   (the original design)
YOUTUBE_API_KEY, META_APP_ID, META_APP_SECRET, INSTAGRAM_ACCESS_TOKEN
OPUSCLIP_API_KEY   (optional, later)
```

---

## Handoff Breakdown: Who Does What

### YOU (Rye): things only you can do

| # | Task | Why only you | Where |
|---|------|-------------|-------|
| H1 | Create new Telegram bot via BotFather, save token, and note your numeric Telegram chat ID for `DU_TELEGRAM_OWNER_CHAT_ID` | Needs your Telegram account | BotFather → `/newbot` |
| H2 | Create the Railway project `divine-union-studio` with MySQL, deploying from the `rye-cordon-website` repo with Root Directory `/divine-union-studio` | Railway login | Railway dashboard |
| H3 | Create R2 bucket `divine-union` and API token | Cloudflare login | Cloudflare → R2 |
| H4 | (Optional, only for the Drive door) Create a Google Cloud service account, enable Drive API, share the Drive folder with the service account email | Google login | console.cloud.google.com |
| H12 | Create a Telegram API app for big-file mode and copy its api_id and api_hash | Needs your Telegram account | my.telegram.org → API development tools |
| H15 | Have your partner message the bot once; add the ID the bot reports to `DU_TELEGRAM_SENDER_IDS` | Needs your partner's Telegram | Telegram, then Railway → Variables |
| H5 | Create platform accounts (YouTube channel, TikTok, Instagram Creator), put the `KAYFABE_BIO_TELL` line ("11,111 lifetimes together. Field Adjacency from $111,111.") in every Divine Union bio, never "comedy" (Rye, 2026-11-17) (the guard that checks it arrives with posting, v2.2) | Platform logins, identity | Each platform |
| H6 | (v2.2, being re-planned) Connect the accounts to the posting path Rye picks from the research doc's decisions (own Instagram and YouTube apps; Zernio or Upload-Post for TikTok) | Platform OAuth flows, billing | See `docs/research/2026-09-28-social-pipeline.md` |
| H7 | Sign up for Deepgram, copy API key | Billing | deepgram.com |
| H8 | Set all env vars in Railway | Dashboard | Railway → Variables |
| H9 | Approve first deploy, send the first test video | Browser + phone | Railway, Telegram |
| H10 | Fill in `docs/lanes/divine-union/canon.md` character names and the partner's character | Only you know the characters | `docs/lanes/divine-union/canon.md` |
| H11 | Create an Anthropic API key for this project only, and set a monthly spend limit on it | Billing | console.anthropic.com → API Keys, then Limits |
| H13 | (v2.2) Create a Google Cloud project for the channel, set its OAuth consent screen to "In production", and file the YouTube API audit form early (until it passes, API uploads stay private) | Google login | console.cloud.google.com |
| H14 | (v2.2) Create a Meta developer app with your Instagram Creator account, for posting and the Instagram bio read | Meta login | developers.facebook.com |

H1 to H4, H7, H8, H11 and H12 are done (Railway is live and `/check` passed
on 2026-09-28).

### CLAUDE CODE: can be done without you

| # | Task | Status |
|---|------|--------|
| C1 | Repo scaffold, TypeScript config, Drizzle schema, migrations written | Done (v1) |
| C2 | Station 1 both ears, idempotency, Telegram ack | Done (v1) |
| C3 | Station 2 Deepgram client, fallback, transcript storage | Done (v1) |
| C4 | Station 3 Agent SDK runner, validation, retry, budget caps | Done (v1) |
| C5 | Kayfabe checker (deterministic flags + story-brain flags, notes only) | Done (v1) |
| C6 | Station 5 review card, inline buttons, state transitions | Done (v1) |
| C7 | (v2.2) Station 6 posting client, slot scheduler, bio guard | TODO |
| C8 | Bot commands `/status /rush /canon /kill /retry /idea /check` | Done (v1) |
| C9 | Tests for every acceptance test in section 6 | Done for 1 to 7 and 9 to 17 |
| C10 | `docs/plans/` implementation plans | Done for v1, big-file mode, and v2 |
| C11 | Station 4 ffmpeg cuts, video cards, long-form rough cut | Done (v2) |
| C12 | Learning from reviews: feedback, lessons, `/lessons`, `/stats` | Done (v2) |

### WAITING ON YOU

- H10: fill in `docs/lanes/divine-union/canon.md`, `docs/lanes/divine-union/voice.md` and `docs/lanes/divine-union/real-offers.md`, so
  the story brain writes in the characters' real voice.
- The decisions at the end of `docs/research/2026-09-28-social-pipeline.md`
  before posting (v2.2) starts.

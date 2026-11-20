# M1: Drop and up-level

*Plan, 2026-11-17. Milestone M1 of `docs/plans/2026-11-17-the-studio.md`
(sections 2, 4, 5, 7 and 8). Board rows 1.1 to 1.8 in `docs/BUILD.md`.
Builder agents read this cold: every package below says what to build, where,
in what order and how it is tested. Each package still gets its own
`docs/plans/wp-1.x-<name>.md` written by its builder before code, as M0 did;
that file may refine this one but not change its contracts without the
coordinator.*

*Sources: `docs/plans/2026-10-15-studio-design.md` (the look, EDL v3, Check,
Preview, Critique); `docs/research/2026-11-17/enhance.md` 6,
`distribution.md` 2 and 3, `infrastructure.md` 1, 2 and 5,
`build-vs-adopt.md` 2.1 and 2.2, `inventory.md`;
`docs/research/2026-09-28-social-pipeline.md` 1; the M0 plans `wp-0.1` to
`wp-0.7` and the code they left (`shared/jobs.ts`, `shared/lanes.ts`,
`shared/ledger.ts`, `shared/gates.ts`, `shared/feedback-events.ts`,
`shared/providers/`, `app/http.ts`, `app/roles.ts`).*

## 0. The promise, and what M1 does not do

On his phone Rye opens `studio.multiplayer.earth/drop`, picks 5 or 6 videos,
records a voice note or types a prompt, and taps Send. He gets back, in hours:

- studio-cleaned voice and picture;
- moments mined across all the videos;
- lane-aware cut pieces with brand graphics (the HyperFrames layer);
- every platform variant each piece needs;
- a full package per platform: title, description, hashtags, cover, captions
  file, chapters (long-form), AI-label flag, made-for-kids answer, first
  comment, posting time;
- technical QC and a vision critic's pass on every piece;
- a review room (phone feed, desktop board) where he approves.

**Not in M1, said plainly on the order sheet when a prompt asks for it:**
B-roll, voiceover and voice clone, music beds beyond the lane's CC0 kit, AI
cutaways (all M2); posting (M3: in M1, Rye downloads a package and posts by
hand); the library index and `/find` (M2 2.1, though M1 writes what it needs).
The planner records such asks as `deferred` so nothing is silently dropped.

**Telegram one-off videos keep today's v2 flow** (brief, cut, card)
unchanged. Only uploads that belong to an order take the M1 path.

## 1. How an order runs in M1

```
 /drop page --(presigned multipart, straight to R2)--> order_files --> uploads (origin web, order_id)
      |
 ORDER: draft -> submitted -> understanding -> planning -> plan_review (G0) -> producing -> in_review -> done
      |             understanding = per source: normalize (fast) -> transcribe -> analyze -> sync (per order)
      |             planning      = router run (no bibles) -> one planner run per lane -> order.json plan vN
      |             G0            = Telegram card (and the web order sheet): Approve / Edit / Kill
      v
 PIECE: queued -> making -> in_review (G-final) -> approved | redo -> making ... | killed
                  (a revise with no new version: redo -> in_review, a fresh gate, and why)
                  making = mine (per order and lane) -> direct + check  ||  enhance (kept windows)
                           -> render master -> QC -> critic (fix loop, at most 2) -> render variants -> QC
                           -> package -> open piece_review gate -> ping
```

Every arrow is a job in the jobs table (WP 0.2). Every paid call reserves in
the ledger first (0.3). Every decision is a gate row decided by
`decideGate()` (0.4). Every note becomes a `feedback_events` row (0.7).
Every paid generation or enhancement call goes through the provider layer
(0.6). Every station runs a versioned recipe and can host a shadow trial (0.8).

## 2. Rules every M1 package follows

### 2.1 Contracts

CLAUDE.md says stations share state only through the contract. M1 adds two
contract files and one readable snapshot (the coordinator updates CLAUDE.md
and `docs/contract.md` when 1.2 and 1.4 merge):

| File | Schema | Writer | Readers |
|---|---|---|---|
| `orders/{orderId}/order.json` | `order/1`, zod in `shared/order-contract.ts` (1.2) | 1.1 (sources, brief), 1.2 (plan) | every order station |
| `orders/{orderId}/pieces/{pieceId}/edl-v{n}.json` | EDL `schema_version: 3`, zod in `shared/edl.ts` (1.4) | 1.4 (Director, revise), 1.8 (critic fix ops, through 1.4's `applyEdlOps`) | 1.3, 1.5, 1.6, 1.7, 1.8 |
| `orders/{orderId}/pieces/{pieceId}/piece.json` | `piece/1`, a snapshot | the flow driver (1.2), after every step | humans, agents, the review room |

Station outputs that many jobs write at once (renders, QC results,
packages, enhanced windows) are rows with exactly one writing station each,
keyed by piece and EDL version. They are the "render" part of the contract
in table form, as `render` is inside brief v2; `piece.json` mirrors them so a
person or an agent can read one file. No station reads another station's
tables except through the functions that station exports.

`brief.json` v2 is unchanged.

### 2.2 Hot files and how to share them

Parallel packages touch the same few files. Each package appends inside a
block marked `// M1 1.x: <name>` and never edits another package's block.

| File | What packages add |
|---|---|
| `shared/jobs.ts` | `JOB_KINDS` entries and their `ROLE_OF_KIND` rows |
| `shared/db/schema.ts` | tables and columns |
| `shared/agent.ts` | `AgentRequest.purpose` values and `PURPOSE_NOTE` lines (1.2 also adds image input, 2.3 below) |
| `shared/config.ts`, `.env.example` | variables |
| `app/worker.ts` | `SPECS` entries |
| `stations/10-plan/flow.ts` | step registrations (`registerStep`) |
| `Dockerfile` | 1.1 the web build stage; 1.3 `deep-filter` and the face model; 1.5 chrome-headless-shell and HyperFrames |
| `docs/contract.md`, `CLAUDE.md` | coordinator only, at merge |

**Migrations** are numbered in the planned merge order (section 7.3), after
WP 0.8's `0010_trials`. If the merge order changes, the later branch
regenerates its migration with the next free number at rebase, as 0.4 and
0.7 did. One migration per package.

### 2.3 Agent runs

Every Claude run goes through `runAgent` with `maxTurns` and `maxBudgetUsd`
(CLAUDE.md rule 5), a lane, and `subject` set to the order id so `/costs`
can total an order. 1.2 adds two things to `shared/agent.ts`, used by 1.2,
1.4 and 1.8:
- `images?: { r2Key: string; mediaType: "image/jpeg" | "image/png" }[]` on
  `AgentRequest`, sent as image content blocks (the wrapper fetches them from
  R2; at most 8 per run, each at most 1568 px on the long edge);
- per-purpose model variables, each defaulting to `STORY_BRAIN_MODEL`:
  `PLANNER_MODEL`, `MINER_MODEL`, `DIRECTOR_MODEL`, `CRITIC_MODEL`,
  `PACKAGER_MODEL`.

| Purpose | Package | maxTurns | maxBudgetUsd | Notes |
|---|---|---|---|---|
| `order_route` | 1.2 | 3 | 0.15 | sees lane one-liners only, never a bible |
| `order_plan` | 1.2 | 4 | 0.40 | one per lane; contact sheets as images |
| `order_replan` | 1.2 | 4 | 0.30 | Rye's Edit note |
| `mine_chunk` | 1.4 | 3 | 0.25 | one per 8 to 10 minute chunk |
| `mine_judge` | 1.4 | 3 | 0.15 | one per shuffled batch of 6 to 8 |
| `mine_select` | 1.4 | 3 | 0.20 | stitching and the stranger test |
| `direct` | 1.4 | 6 | 0.40 (1.00 long-form) | `STORY_BRAIN_MODEL_LONG` for long-form |
| `direct_revise` | 1.4 | 4 | 0.30 | Redo notes and critic fixes |
| `critic` | 1.8 | 3 | 0.10 | vision, per round |
| `package` | 1.6 | 4 | 0.20 | all platforms of one piece in one run |

Rough Claude cost of a 6-video, 1-hour order with about 25 pieces: $7 to $10.
`DAILY_CLAUDE_BUDGET_USD` (today 10) must rise to 25 (section 8).

### 2.4 Jobs and roles

- Render never calls a paid API (WP 0.5). Anything that pays runs on the
  worker; anything that decodes or encodes video runs on render.
- Every paid call's key is `paidCallKey(job, step)`.
- Fan-out uses `enqueueFamily` and fan-in uses `pending_children` (0.2).
- Idempotency keys for work that is pure given its inputs carry a recipe
  hash: `render:{pieceId}:{variantKey}:{recipeHash}`, so a retry or a
  double tap never redoes it.

### 2.5 The order flow (owned by 1.2, extended by every package)

`stations/10-plan/flow.ts` defines the steps in order and a registry:

```ts
export const ORDER_STEPS = ["normalize", "transcribe", "analyze", "sync", "plan"] as const;
export const PIECE_STEPS = ["mine", "direct", "enhance", "render_master", "qc_master",
  "critic", "render_variants", "qc_variants", "package", "review"] as const;
registerStep(step, { kind: JobKind, enqueue(ctx): Promise<NewJob[]>, done(ctx): Promise<boolean> });
```

A step nobody has registered yet passes through with a one-line log
("step critic not built, skipped"). That lets packages merge in any order
and the pipeline grows as they land. `direct` and `enhance` run side by
side; `render_master` waits on both. The drivers are two job kinds,
`order_advance` and `piece_advance` (worker), each a scheduler plus a
handler like 0.2's stage specs. Statuses change only in `shared/status.ts`.

### 2.6 Recipes and trials (WP 0.8)

M1 assumes 0.8 lands `shared/stations.ts` with, in some form:
`recipeFor(station, { lane, series })` returning `{ station, id, version,
params, hash }`; `trialFor(station, { lane, subject })` returning a
candidate recipe or null at the trial's slice rate; and
`recordTrialPick(trialId, subject, winner, by, via, note)`. If 0.8 names
them differently, use 0.8's names; the shape is what M1 relies on.

M1 registers these stations, each with recipe version 1:
`plan`, `normalize`, `sync`, `enhance.voice`, `enhance.picture`, `mine`,
`direct`, `graphics`, `render`, `qc`, `critic`, `package`. Every output
stamps its recipe id and version (EDL `recipe`, `renders.recipe_hash`,
`packages.recipe`, `enhance_windows.recipe_key`). Trials ship off, except the
enhance bake-off (1.3), which is a trial set by design.

### 2.7 Feedback hooks

Every surface that takes Rye's words calls `recordFeedback()` with lane,
stage, platform (when the note is about one) and target. Targets:
`order:<id>`, `piece:<id>`, `render:<id>`, `package:<id>`,
`window:<enhanceWindowId>`, `piece:<id>@f<frame>` for a frame note. Stages:
the existing `story`, `edit`, `package`, plus `order`, `enhance` and
`critic`, which 1.2's migration adds to `LESSON_STAGES`.

Implicit signals are taste too, recorded without a note's text field being
Rye's words (`summary` says what happened, `text` holds a short factual
line such as `Picked hook B over A`):
- picking a hook variant, a trial side or "use original" over enhanced;
- editing a title, description or first comment (before and after);
- excluding a platform from an approved piece;
- approving a piece the critic flagged, or killing one it passed.

### 2.8 Lane walls

- Every agent run loads one lane's bible, brand kit and lessons. The order
  router is the only cross-lane run and it sees lane one-liners from
  `shared/lanes.ts`, never a bible, a lesson or a kayfabe rule.
- Kayfabe and satire checks run only where `lane.kayfabe` / `lane.satire`.
- Moments are mined per lane, over the sources the plan assigned that lane.
- A test per package asserts its prompts for a sincere lane contain no
  Divine Union file, lesson or flag text, and the reverse.

### 2.9 Storage keys (lifecycle rules depend on the first segment)

| Prefix | What | Lifecycle (section 8) |
|---|---|---|
| `raw/{lane}/{orderId}/{fileId}.{ext}` | drop originals | Infrequent Access at 30 days, delete at 180 |
| `inbox/` | Telegram and Drive originals (today's capture) | same as `raw/` |
| `audio/{sourceId}.flac` | 48 kHz stereo FLAC of each source | Infrequent Access at 30, never deleted (H6, 2026-11-19: kept as long as `mezz/`) |
| `proxy/{sourceId}.mp4` | 540p SDR CFR analysis proxy | delete at 180 |
| `signals/{sourceId}/` | stills, contact sheet, signals JSON | keep |
| `mezz/{sourceId}.mp4` | 1080p SDR CFR library copy, made at low priority | IA at 30, keep |
| `orders/{orderId}/` | `order.json`, plans, EDLs, `piece.json`; each render's `plan.json`, `cues.json`, `timeline.json`, `layout.json` under `renders/{renderId}/r{n}/` (H6, 2026-11-19: moved out of `review/`) | keep |
| `enhanced/{orderId}/` | enhanced picture and voice windows | delete at 90 |
| `review/{orderId}/` | proxies, posters, sprites, contact sheets | delete at 60 |
| `final/{orderId}/` | platform files | IA at 90, keep |
| `packages/{orderId}/` | covers, captions files, zips | IA at 90, keep |
| `notes/` | voice notes from the review room | keep |
| `backups/db/` | nightly MySQL dumps (docs/backups.md) | no rule: the backup job keeps 30 daily and 12 monthly |
| `checkpoints/claude/{key}.json` | finished Claude runs, kept so a retry reuses one instead of paying again (`shared/agent.ts`) | delete at 60 (losing one only means a rare re-pay) |
| `transcripts/calls/{key}.json` | Deepgram's raw answers (`stations/02-transcribe/station.ts`) | keep, as long as `audio/` |

Nothing reads `raw/` or `inbox/` after the kept windows of an order are
enhanced, so the 180-day delete never breaks a piece; re-cuts after that use
`mezz/`.

H6 (2026-11-19): what the database points to past a prefix's delete is
handled in code. An enhanced window older than 85 days counts as expired and
is made again (`isStale`, `stations/13-enhance/windows.ts`); the review room
and packaging look for a file before using it and say "This media expired
under the storage rules (N days). Redo re-renders it." instead of showing a
broken player (`shared/storage-rules.ts`); a dead job whose error is R2's
NoSuchKey says so in plain words.

## 3. The packages

Each package: scope, files, data, contract changes, jobs, gates, feedback,
tests, dependencies, estimate. Estimates are build days for one agent,
tests included. Every package's day 1 starts with its spike (section 9) when
it has one, and records the result in its `wp-1.x` plan before building on it.

---

### 1.1 The drop page

**Scope.** A phone-first page at `studio.multiplayer.earth/drop` that
uploads 5 or 6 videos (each up to 5 GB, no 2 GB limit) straight from Safari
to R2 with S3 multipart and presigned part URLs, resumes after a screen lock
or a closed tab, takes a voice or text brief, and creates the order. The
studio-api's web server, the login and the web app scaffold that 1.7 builds on.

**UX, top to bottom** (infrastructure.md 1.3): lane chips with the last lane
preselected; "Add videos" opens the Photos picker, multi-select, and uploads
start at once, three files at a time, each with a thumbnail, size and
progress ring; a hold-to-record brief button (MediaRecorder, `audio/mp4` or
WebM by `isTypeSupported`) and a text box; toggles "shorts", "long-form",
"rush" with lane defaults; Send. Send is allowed while files still upload:
the order becomes `submitted` when the last file completes. A banner says
"Keep this open until it says All safe in the Studio", and the Screen Wake
Lock API holds the screen while uploads run. A file already in the Studio
(same fingerprint) is linked, not uploaded again ("Already in the Studio").

**Login.** `/drop` and `/review` in Telegram send a one-time link
`https://studio.multiplayer.earth/enter?t=<token>` (jose HS256 with
`STUDIO_SESSION_SECRET`, `jti` stored in `web_logins`, 10 minutes, single
use). `/enter` sets `studio_session` (60 days, httpOnly, Secure,
SameSite=Lax) and redirects to the whitelisted `next`. One identity, Rye
(the owner chat). Mutating requests need the `x-studio-csrf` header equal to
the session's CSRF value (double submit). `/enter` is rate limited per IP.
Pattern copied, not imported, from the site's `server/voiceQuest.ts`.

**Upload protocol** (Uppy `@uppy/aws-s3` with our own callbacks; the
browser only PUTs parts, the server does everything else):
1. `POST /api/orders` makes a `draft` order: `{ lane, toggles }` to `{ orderId }`.
2. `POST /api/orders/:id/files` with `{ name, size, type, lastModified,
   fingerprint }`, where fingerprint is SHA-256 of the first and last MiB
   plus size and lastModified (WebCrypto, client side). The server finds an
   earlier file with that fingerprint (resume: returns `uploadId`, key and
   finished part numbers from ListParts) or a complete source (reuse), else
   calls CreateMultipartUpload at `raw/{lane}/{orderId}/{fileId}.{ext}`.
   Part size is 64 MiB.
3. `POST /api/files/:id/parts` with part numbers returns presigned
   UploadPart URLs on the R2 S3 API domain, 15 minutes each.
4. `POST /api/files/:id/complete` with `[{ n, etag }]`: the server calls
   CompleteMultipartUpload, then HEAD, and refuses unless the size matches
   (the Safari empty-body bug). Then, in one transaction, an `uploads` row
   (`origin: web`, `order_id`, status `received`) and the `order_files` row
   to `complete`. The existing transcribe scheduler picks it up.
5. `POST /api/files/:id/abort`; `DELETE /api/orders/:id` cancels a draft
   (aborts open multiparts).
6. The brief: text with `POST /api/orders/:id/brief`; audio as one small
   file with role `brief` (single presigned PUT, at most 25 MB).
7. `POST /api/orders/:id/submit` sets `send_requested_at`; the order moves to
   `submitted` once every source file is complete and a brief exists.

**Files.**
- `app/http.ts`: path params (`/api/orders/:id`), prefix routes, static
  files from `web/dist` with an SPA fallback for `/drop`, `/review`,
  `/order`; JSON bodies capped at 1 MB; security headers (CSP allows media
  and connect to the R2 S3 API host only); cookie parsing.
- New `app/web/auth.ts` (links, session, CSRF), `app/web/drop.ts` (the
  routes above), `app/web/routes.ts` (wires them for the api role).
- New `shared/orders.ts`: order rows, `orderFiles`, fingerprints, the
  `submitted` check. New `shared/multipart.ts`: R2 multipart (create, sign
  part, list parts, complete, abort, head) on the existing S3 client in
  `shared/blob.ts`, which gains `head` and `delete`.
- `shared/status.ts`: `ORDER_STATUSES` and every order transition, written
  in full here so later packages add no enum values:
  `draft, submitted, understanding, planning, plan_review, producing,
  in_review, done, killed, failed`.
- `stations/02-transcribe/` and `stations/03-story-brain/`: the v2
  schedulers skip uploads with an `order_id` for story brain and cut;
  transcribe still runs.
- `app/commands.ts`: `/drop [lane]`, `/review`.
- New `web/` (Vite, React 19, TypeScript): `web/src/drop/`, shared
  `web/src/lib/api.ts`, `web/src/styles/tokens.css` (Field Journal tokens
  copied from the site's `client/src/index.css`), vendored Newsreader and
  IBM Plex Mono. `package.json` gains `web:dev`, `web:build`.
- `Dockerfile`: a `web` build stage; the runtime copies `web/dist`.
- `shared/config.ts`: `STUDIO_PUBLIC_URL`, `STUDIO_SESSION_SECRET`,
  `R2_S3_ENDPOINT` (derived from the account id when unset).

**Data: `drizzle/0011_orders.sql`.**
```
orders        id ULID PK, seq int autoincrement unique, lane varchar32, status enum ORDER_STATUSES,
              brief_text text null, brief_source_id varchar26 null, toggles json, rush bool,
              send_requested_at, submitted_at, plan_version int default 0, failed_stage varchar32 null,
              last_error text null, tg_ack_message_id int null, created_by varchar64, created_at, updated_at
              index (status)
order_files   id ULID PK, order_id, role enum(source, brief), n int, fingerprint char64, filename, mime,
              bytes bigint, last_modified bigint, r2_key, upload_id varchar255 null, part_size int,
              status enum(uploading, complete, aborted, reused), source_id varchar26 null, created_at, updated_at
              unique (order_id, fingerprint), index (fingerprint), index (status, updated_at)
web_logins    jti varchar26 PK, next varchar128, expires_at, used_at null, created_at
uploads       origin enum adds 'web'; order_id varchar26 null, index (order_id)
```
Web uploads leave `uploads.content_hash` null (its unique index would stop
the same clip joining two orders); reuse goes through `order_files.fingerprint`.

**Contract.** `order.json` is created at `submitted` with `sources` and
`brief` filled (schema from 1.2; 1.1 writes it through 1.2's helper if 1.2
has merged, else 1.2's migration step writes it for open orders).

**Jobs.** `multipart_sweep` (api, recurring hourly): aborts multiparts idle
for 2 days, marks drafts idle for 7 days `killed` and tells Rye once.

**Gates.** None.

**Feedback.** The brief text and the brief's transcript become one
`feedback_events` row (kind `taste`, stage `order`, target `order:<id>`) so a
standing preference in a brief ("never use music on SEEDS") can become a lesson.

**Telegram.** On `submitted`: "Order 14: 6 videos, 14.2 GB, brief:
'<first 120 chars>'. Planning now." in one message.

**Tests.**
- `tests/unit/web-auth.test.ts`: a link works once, expires at 10 minutes,
  a bad signature fails, `next` outside the whitelist is refused, mutating
  routes need CSRF.
- `tests/unit/multipart.test.ts` (fake S3): create, sign, resume by
  fingerprint returns finished parts, complete refuses a size mismatch,
  abort, reuse links the existing source.
- `tests/unit/orders.test.ts` (MySQL): draft to submitted only when every
  source is complete and a brief exists; Send before the last file finishes;
  cancel; the sweep.
- `tests/acceptance/18-drop-order.test.ts`: three fake files through the
  HTTP routes; uploads rows with `origin web`; transcribe jobs queue; story
  brain and cut do not; the Telegram ack.
- `tests/unit/http.test.ts`: params, static fallback, 405 and 404, headers.
- Manual, on Rye's iPhone (spike S3): three 1 GB files, lock the phone mid
  upload, reopen, resume.

**Depends on.** 0.5 (http, roles). **Estimate: 4 days.**
**Day 1 lands `0011_orders` and `shared/orders.ts` types as a schema-only
merge,** so 1.2 and 1.3 build on real tables.

---

### 1.2 Orders and the order planner (G0)

**Scope.** The order contract, the transcript lines the planner and miner
read, the understanding fan-out, the planner (router plus one run per
lane), the cost and time estimate, the G0 gate with its Telegram card and
Edit loop, plan edits as deterministic ops for the web, and the order and
piece flow drivers that every later package plugs into.

**Understanding.** `order_advance` fans out per source: `normalize` (1.3),
then `transcribe`, then `analyze` (1.3), then per order `sync` (1.3). A
step not built yet passes through. Transcribe for order sources:
`filler_words=true`, the current diarization, and the FLAC at
`audio/{sourceId}.flac` when it exists (else the raw file, as today). The
brief's audio is transcribed the same way and becomes `brief.transcript`.

**Transcript lines** (`shared/transcript-lines.ts`, social-pipeline 1):
sentences from Deepgram words, each line `s{n}:L{k} @12.4 S1: text [p0.8] more
text`, pause markers for gaps of 0.3 s or more, about a third of the tokens of
raw words, timing kept at any length. Word ids are `s{n}:w{k}`. 1.4 reuses it.

**Planning, two kinds of run (lane walls):**
1. `order_route`: the brief, the toggles, per source a summary (duration,
   camera, recorded time, speech share, first lines, sync group) and the
   lane registry's one-liners. Returns which lane and series each requested
   piece group belongs to and which sources feed it. Amora content goes to
   `regen-civics` with series `Amora` (decision 2026-11-17); `lanes.ts`
   gains that series and the `#amora` tag. Ship content goes to `seeds`
   series `ReGen Ship`.
2. `order_plan`, once per lane: that lane's bible, brand kit summary,
   `order`-stage lessons, the routed brief text, its sources' transcript
   lines (a per-source summary pass first when a source is over 25,000
   tokens of lines), one 12-frame contact sheet per source as an image, and
   the platform profiles for its formats. Returns pieces (fields in the
   contract below), questions, and deferred asks.

Code then validates (known lanes, platforms allowed for the format, lengths
inside the profile maximum, at least one source per piece), assigns piece
ids `<orderId>-p01`, prices each piece from the unit costs in section 2.3
plus Auphonic minutes for sources whose voice tier is B, writes the
estimate to the ledger (`estimate()`), and checks lane budgets: a piece
whose enhance spend would exceed its lane's remaining generation budget is
marked "tier A only" on the sheet instead of being dropped.

**G0, the order sheet.** Telegram card (the order's lane topic when topics
exist, else the owner chat):
```
Order 14 plan (v1): 23 pieces, est. $8.40, ready in about 2 h
Regen Civics, Amora
 1  YouTube 8-12 min: the build week (videos 1, 2, 4, 6)
 2  3 hiring shorts, 30-45 s: Shorts, TikTok, Reels, LinkedIn
SEEDS, ReGen Ship
 5  4 ship shorts, pirate fun, 20-35 s: Shorts, TikTok, Reels
Not yet: narration in your voice (M2, voiceover). Piece 1 ships without it.
[Approve plan] [Edit] [Kill]
```
Buttons use the existing `g:<gateId>:<a|r|k>` data. Edit sends a
force-reply "What should change?"; the reply is the Redo note; an
`order_replan` run makes plan v2 from v1 plus the note, keeping the ids of
unchanged pieces; the old gate is decided `redo` and a new gate opens on v2.
Kill asks why and kills the order. The web order sheet (1.7) edits through
`editOrderPlan(orderId, expectedVersion, ops)` with deterministic ops
(`drop`, `restore`, `set_platforms`, `set_length`, `set_lane`, `set_count`,
`note`), which writes a new plan version without a model run when no `note`
op is present.

**Files.**
- New `shared/order-contract.ts` (zod for `order/1`), `shared/pieces.ts`
  (rows and `piece.json` snapshot writer), `shared/transcript-lines.ts`.
- New `stations/10-plan/`: `flow.ts` (section 2.5), `route.ts`, `plan.ts`,
  `estimate.ts`, `card.ts` (the G0 card and its follow-ups), `edit.ts`.
- New `prompts/order-route.md`, `prompts/order-plan.md`.
- `shared/gates.ts`: `EFFECTS.order_plan`; effects now also supply the
  feedback `target` and `stage` (today hardcoded to `clip:`), so later kinds
  plug in. Pieces and plans write `feedback` rows with `clip_id` holding the
  piece id (or `<orderId>-plan`) and `source_id` the order id; `Snapshot`
  gains `{ kind: "piece" | "plan", ... }`.
- `stations/05-review/review.ts`: the button dispatcher routes by gate kind.
- `shared/status.ts`: order transitions past `submitted`; `PIECE_STATUSES`
  and transitions.
- `shared/agent.ts`: images, per-purpose models (2.3).
- `shared/lanes.ts`: series `Amora` on regen-civics, tag `amora`.
- `stations/02-transcribe/`: the order-source options above.
- `app/commands.ts`: `/orders`, `/order 14`, `/costs order 14`.
- `shared/platforms.ts` is 1.6a's, merged before this package (section 7).

**Data: `drizzle/0012_order_plan.sql`.**
```
pieces        id varchar40 PK, order_id, n int, lane varchar32, series varchar64 null,
              format enum FORMATS, status enum PIECE_STATUSES, step varchar32 null, spec json,
              plan_version int, priority int, edl_version int default 0, redo_count int default 0,
              redo_note text null, est_usd decimal(10,4), failed_stage varchar32 null, last_error text null,
              created_at, updated_at; index (order_id, n), index (status)
order_plans   (order_id, version) PK, r2_key, made_by enum(planner, rye), note text null,
              est_usd decimal(10,4), agent_run_id int null, created_at
lessons.stage adds 'order', 'enhance', 'critic'       (every M1 stage, here, once)
gates.kind    adds 'piece_review'                     (G-final; 1.7 gives it effects)
gates         adds choice json null                   (what an Approve chose; 1.7 fills it)
```
`PIECE_STATUSES`: `planned, dropped, queued, making, in_review, redo,
approved, killed, failed`.

**Contract: `order/1`.**
```jsonc
{
  "schema": "order/1",
  "order_id": "01J...", "seq": 14, "lane": "regen-civics",   // the drop page's lane chip: the default
  "brief": { "text": "...", "voice_source_id": "01J..." | null, "transcript": "...",
             "toggles": { "shorts": true, "longform": true, "rush": false } },
  "sources": [{
    "source_id": "01J...", "n": 1, "filename": "IMG_4412.MOV", "duration_sec": 612.4,
    "camera": "Apple iPhone 16 Pro", "recorded_at": "2026-11-12T16:02:11Z",
    "transcript_path": "transcripts/01J....json", "audio_key": "audio/01J....flac",
    "proxy_key": "proxy/01J....mp4", "signals_key": "signals/01J.../signals.json",
    "voice_tier": "A" | "B" | "C" | null,
    "sync": { "group": "g1", "offset_sec": 2.345, "drift_ppm": 4.1, "confidence": 0.82, "flagged": false } | null
  }],
  "plan": {
    "version": 2, "made_by": "planner" | "rye", "notes": ["Rye: drop the LinkedIn cut of piece 2"],
    "pieces": [{
      "piece_id": "01J...-p02", "n": 2, "lane": "regen-civics", "series": "Amora",
      "format": "short" | "longform" | "explainer" | "episode",
      "intent": "Hiring: what one build week at Amora looks like",
      "count": 3,                                   // the miner fills this many pieces; ids p02a..p02c
      "platforms": ["youtube_short", "tiktok", "instagram_reel", "linkedin"],
      "length_sec": { "min": 30, "max": 45 },
      "sources": [{ "source_id": "01J...", "hint_lines": ["s2:L40-L72"] }],
      "adds": { "graphics": true, "broll": false, "voiceover": null, "music": false, "ai_shots": false },
      "hook_variants": 2,
      "post_window": { "after": "2026-11-20", "before": "2026-11-27" } | null,
      "est_usd": 0.42,
      "status": "planned" | "dropped",
      "deferred": ["voiceover: arrives with M2"]
    }],
    "questions": [], "est_usd_total": 8.40, "est_ready_minutes": 120
  }
}
```
A piece with `count > 1` becomes that many piece rows when G0 is approved
(`p02a`, `p02b`, ...), each with the same spec and its own moments.

**Jobs** (all worker): `order_advance`, `piece_advance` (the drivers),
`order_plan` (route plus per-lane plans, one job per order, runs as one
paid sequence with step keys), `order_replan`.

**Gates.** G0: `order_plan`, subject the order id. Approve: order to
`producing`, every `planned` piece to `queued`, `count` expanded. Redo (Edit)
with note: replan. Kill: order and pieces `killed`. One open gate per order
(the existing unique key).

**Feedback.** Every G0 note through `decideGate` (stage `order`, target
`order:<id>`); every web plan op as an implicit event (`Dropped piece 4:
LinkedIn cut`); the plan's feedback row carries the plan snapshot so the
lessons stage learns what Rye keeps and cuts.

**Tests.**
- `tests/unit/transcript-lines.test.ts`: pauses kept past 30 minutes,
  speaker tags, ids stable, token budget.
- `tests/unit/order-contract.test.ts`: valid and invalid sheets; count
  expansion; unknown platform for a format fails.
- `tests/unit/order-plan.test.ts` (fake agent): the router never sees a
  bible; each lane run sees only its lane (wall test); deferred asks
  appear on the card; estimate within the unit table; tier A downgrade
  when a lane budget is short.
- `tests/unit/order-gate.test.ts` (MySQL): approve, edit then replan keeps
  ids, kill, a stale version is `already_decided`, a web op and a Telegram
  tap racing.
- `tests/unit/flow.test.ts`: unregistered steps pass through; `direct` and
  `enhance` in parallel; `render_master` waits for both; fan-in.
- `tests/acceptance/19-order-plan.test.ts`: a submitted order with fake
  transcripts reaches `plan_review`, the card goes out, Edit, approve, pieces
  `queued`.

**Depends on.** 0.1, 0.4, 0.7, 1.1 (schema), 1.6a (profiles).
**Estimate: 4 days.**

---

### 1.3 Normalize, sync and the Enhance station

**Scope.** Everything that touches raw media and sound quality: a fast
normalize per source, the analysis signals, multi-camera sync, the voice and
picture enhancement of kept windows (enhance.md 6), Auphonic and the other
voice tiers through the provider layer, per-camera color match, the low
priority library mezzanine, and the bake-off that sets each lane's defaults.

**Normalize** (render, per source, fast so planning starts early): ffprobe
everything (codec, profile, transfer HLG/PQ, Dolby Vision side data,
rotation, VFR, fps, channels, `creation_time`, device make and model);
`audio/{sourceId}.flac` (48 kHz stereo, channels mapped by index as
`ffmpeg.ts` does); 12 stills and a 12-frame contact sheet, tone-mapped;
`proxy/{sourceId}.mp4` (540p, SDR BT.709, CFR 30, keyframe each second).
ffmpeg reads the raw file from a presigned R2 URL (no full download; spike
S2 confirms seeking works).

**Analyze** (render, per source, on the proxy and the FLAC):
- loudness every 100 ms (`ebur128`), `silencedetect`, scene changes;
- per-shot mean luma, noise estimate, shake (`vidstabdetect` motion);
- faces at 5 fps (spike S5 picks the detector; default `onnxruntime-node`
  with the YuNet model), with boxes and the speaker per face from Deepgram
  diarization;
- voice scores: SNR from speech versus gap energy (gaps from the
  transcript), wind-band energy, a reverb-tail estimate (energy 50 to 200 ms
  after word ends against the word), clipping share, music likelihood.
  These pick the voice tier. The bake-off sets the thresholds.
Output `signals/{sourceId}/signals.json`, plus a `source_media` row.

**Sync** (render, per order): GCC-PHAT in TypeScript (`shared/sync.ts`,
dependency-free, the tested routine from enhance.md 3) on 8 kHz mono,
60 s windows sliding when the peak is weak; candidates are sources whose
recorded times overlap, or every pair when times are missing (6 sources is
15 pairs). Confidence is peak over the median outside 50 ms; below the
threshold the pair is not synced and is flagged. A second window near the end
checks drift; more than half a frame of difference stores `drift_ppm`. The
reference per group is the longest clean-speech source. Offsets go into
`order.json` sources and `sync_members`; nothing is re-encoded.

**Enhance** (after mining picks moments; per kept window = the union of the
order's moments per source, padded 2 s each side and merged; the Director
moves edges only inside the padding, and render asks for any missing window):
1. Picture (render, `enhance.picture` recipe): from raw, tone-map HDR once
   (the `ffmpeg.ts` zscale path), CFR at the piece rate (30); white balance
   from a gray-world estimate per shot applied with `colorchannelmixer` at
   about 50%; `normalize=smoothing=30:independence=0:strength=0.4`; a
   per-shot face-luma gain capped at 0.7 stop; the camera's color match
   (below); `vidstab` only if shaky and the crop stays under 10%; `hqdn3d`
   only if dark and noisy; `lanczos` up only below 1080 on the short edge.
   Output H.264 CRF 16, source resolution up to 3840 long edge, at
   `enhanced/{orderId}/{sourceId}/{in}-{out}-{hash}.mp4`. The lane's look
   (grade, grain) is not applied here: that is render's.
2. Color match (render, per scene per camera): from synced frame pairs fit
   a 3x4 matrix by least squares in TypeScript, apply with
   `colorchannelmixer` at 60 to 80%; flag a fit whose delta is large. Full
   3D LUTs are out of M1.
3. Voice tier A (render): high-pass, `deep-filter` capped at 12 dB (18 dB on
   noisy windows), then the enhance.md 1.5 chain with per-lane presets
   (`brand.json` `voice`), keeping 10 to 20% of the original under it where
   the lane keeps ambience (SEEDS). Never on a music-likely window.
4. Voice tier B and C (worker, through the provider layer, routed by the
   window's scores): B is Auphonic with the lane's preset (`enhance.clean`
   route; without `AUPHONIC_API_KEY` it is a free no-op and the window stays
   on tier A with a flag); C is ElevenLabs Voice Isolator (`voice.isolate`)
   only when B's result still scores badly. One AI cleaner per window, never
   stacked. Tier D, Resemble Enhance on Modal (`gpu.run`), exists only when
   Modal is set up; it replaces the 0.6 Modal stub with a real adapter for
   one deployed app (`modal/voice_enhance.py`, deployed by `pnpm
   modal:deploy`) and is always a taste item.
5. Score after versus before (the same scores); a window that got worse
   keeps the original audio and is flagged.
6. Taste items: tier B, C and D results, large color-match deltas and
   stabilized windows are marked `taste`; the review room shows them as a
   before and after toggle. Auto-safe items (enhance.md 6.2) are not shown.

**Mezzanine** (render, priority -10): `mezz/{sourceId}.mp4`, 1080p SDR CFR,
for M2's library and re-cuts after raw is deleted. No order waits on it.

**Bake-off** (`pnpm enhance:bakeoff <orderSeq>`): for each source, 20-second
snippets through tier A at 12 and 18 dB, tier B, and the original, written as
a 0.8 trial set the review room's Compare view shows. Rye's picks set each
lane's `enhance.voice` recipe parameters (a new recipe version) and the tier
thresholds. Run on Rye's first real order before the M1 acceptance run.

**Files.**
- New `stations/09-normalize/`: `normalize.ts`, `analyze.ts`, `faces.ts`,
  `voice-scores.ts`, `sync-order.ts`, `mezz.ts`.
- New `stations/13-enhance/`: `windows.ts` (kept windows from moments and
  EDLs), `picture.ts`, `color-match.ts`, `voice.ts` (tiers), `route.ts`,
  `bakeoff.ts`.
- New `shared/sync.ts` (GCC-PHAT, confidence, drift), `shared/media.ts`
  (probe types, HDR detection shared with `stations/04-cut/ffmpeg.ts`, which
  imports it instead of its own copy).
- `shared/providers/adapters/modal.ts`: real adapter, refuses without keys.
- `scripts/enhance-bakeoff.ts`, `modal/voice_enhance.py`, `package.json`
  scripts `enhance:bakeoff`, `modal:deploy`.
- `Dockerfile`: the pinned `deep-filter` release binary with a SHA-256
  check; the face model file with a SHA-256 check; `onnxruntime-node`.
- `stations/04-cut/ffmpeg.ts`: the 5.1 filter list gains every filter used
  here, each checked on 5.1 (spike S2).

**Data: `drizzle/0013_media.sql`.**
```
source_media     source_id PK, probe json, camera varchar64, audio_key, stills_key, proxy_key null,
                 mezz_key null, signals_key null, voice_scores json null, voice_tier enum(A,B,C,D) null,
                 normalized_at null, analyzed_at null, created_at, updated_at
sync_groups      id ULID PK, order_id, reference_source_id, created_at; index (order_id)
sync_members     (group_id, source_id) PK, offset_sec double, drift_ppm double, confidence double,
                 flagged bool, method varchar16
color_fits       id ULID PK, order_id, scene_key varchar64, camera varchar64, reference_camera varchar64,
                 matrix json, strength double, delta double, flagged bool, created_at
enhance_windows  id ULID PK, order_id, source_id, in_sec double, out_sec double, recipe_key varchar96,
                 voice_tier enum(A,B,C,D), picture_key null, voice_key null, original_voice_key null,
                 score_before json, score_after json, status enum(queued, done, failed, skipped),
                 taste bool, choice enum(enhanced, original) null, provider_call_id varchar26 null,
                 created_at, updated_at; unique (source_id, in_sec, out_sec, recipe_key)
```

**Contract.** `order.json` sources gain `voice_tier`, `proxy_key`,
`signals_key`, `sync` (1.2's schema already has the fields). A function
`enhancedWindowFor(sourceId, inSec, outSec)` is the only way render finds
enhanced media.

**Jobs.** Render: `normalize`, `analyze`, `sync`, `enhance_picture`,
`enhance_voice` (tier A), `color_fit`, `mezz`. Worker: `enhance_voice_remote`
(tiers B, C, D; provider calls), `enhance_order` (parent per order, fan-in,
then marks each piece's `enhance` step done). Registered steps:
`normalize`, `analyze`, `sync` (order); `enhance` (piece; done when every
window its moments need is done or skipped).

**Gates.** None of its own. Taste items appear inside G-final.

**Feedback.** The before and after toggle in the review room: picking
"original" sets `enhance_windows.choice` and records taste (stage
`enhance`, target `window:<id>`); bake-off picks record taste and the trial
pick. A low-confidence sync shows on the piece as "angles not synced", and
Rye's note on it is stage `enhance`.

**Tests.**
- `tests/unit/sync.test.ts`: the 2.345 s offset exactly between 48 kHz and a
  noisy 44.1 kHz copy; drift detection; a low-confidence pair is flagged and
  not used; repeated beats do not fool it (PHAT whitening).
- `tests/integration/normalize.test.ts` (real ffmpeg): generated HEVC 10-bit
  HLG, PQ, VFR, rotated 90 and 270, 4K60, mono and 5.1 sources all give an
  SDR BT.709 CFR proxy and a stereo FLAC with the right duration; runs on the
  image's own ffmpeg in the Docker verify stage.
- `tests/integration/enhance.test.ts`: tier A chain on a generated noisy
  tone keeps the tone within 1 dB and cuts noise; the window outputs exist
  with the right length; stabilization refused when the crop is over 10%.
- `tests/unit/enhance-route.test.ts` (fake providers, MySQL): scores route
  to B; no Auphonic key leaves tier A with a flag and no ledger row; B worse
  than before keeps the original; C only after B; never two AI cleaners; a
  retry never pays twice.
- `tests/unit/color-match.test.ts`: a known matrix is recovered from
  synthetic frame pairs; strength blending; large delta flagged.
- `tests/acceptance/20-normalize-sync.test.ts`: an order of three generated
  sources, two sharing a sound track at an offset, reaches `planning` with
  sync offsets in `order.json`.

**Depends on.** 0.6, 1.1 (schema). The enhance step needs moments (1.4) to
run in the flow but is built and tested against given windows.
**Estimate: 6 days** (spikes S2, S4, S5 on day 1).

---

### 1.4 Multi-video mining, the lane-aware Director and Check

**Scope.** Find the best moments across all of an order's videos per lane,
fill the plan's pieces with them, and turn each piece into a validated edit
decision list (contract v3) in the lane's grammar, with per-lane brand kits
as data. Two tracks that one agent can run back to back, or two agents side
by side: 1.4a mining, 1.4b EDL, Director and Check.

**1.4a Mining** (social-pipeline 1, studio design "Mine"), per order and lane:
1. Lines from 1.2's `transcript-lines` for the lane's sources.
2. `mine_chunk` runs over 8 to 10 minute chunks with 90 to 120 s overlap;
   each returns 8 to 15 candidates: line span, premise slug, moment type
   (satire lanes: laugh type; sincere lanes: `insight`, `story`, `how_to`,
   `reveal`, `invitation`, `hiring`, `scene`), stands-alone, the piece ids it
   fits.
3. Code merges and dedupes (over 50% overlap and the same premise).
4. `mine_judge` scores in shuffled batches of 6 to 8, blind (no titles, no
   earlier scores), 0 to 4 on the lane's rubric: Divine Union's deadpan
   rubric (stranger clarity, hook, payoff, deadpan integrity, escalation,
   quotability); sincere lanes' rubric (stranger clarity, hook, payoff,
   usefulness or feeling, lane fit, quotability). Rubrics live in
   `docs/lanes/<lane>/mining.md`.
5. `mine_select` fills each piece: at most 2 pieces per premise; for pieces
   whose intent spans videos (a build-week long-form, a hiring short from
   three people) it stitches 2 to 6 moments from different sources into an
   ordered outline; for moments shot on two synced phones it names the
   angles; a blind stranger test checks each filled piece stands alone.
6. Code ends each moment: Divine Union at the punchline plus its reaction
   hold up to 1.5 s, written as a protected pause; sincere lanes at the
   sentence end plus 300 to 600 ms.
More candidates than slots are kept in `moments` for "more like this" later.
About $0.65 per hour of footage.

**1.4b The Director and Check.**
- `direct`, one run per piece: the piece spec, its moments with lines and
  word ids around them, sync and angles, per-segment faces and speaker,
  the lane's bible, `brand.json`, the template catalog, `edit`-stage lessons
  for the lane and the piece's platforms, and the platform profiles. Output
  is the model part of the EDL (word ids, never times); code fills times
  from the words, runs Check, and on failure retries once with the errors.
  A second failure writes a fallback EDL (segments and calm captions only,
  no beats) marked `made_by: fallback`, so a piece always arrives.
- The Director also returns `approve_odds`, its guess that Rye approves the
  piece as is; it goes into the piece's feedback row, as the story brain's
  does, so `/stats` measures it.
- `direct_revise`: the current EDL plus a Redo note with frame pins (mapped
  to segment and beat ids through the render's timeline map, 1.5) or the
  critic's fix ops; returns EDL ops, not a new EDL; code applies them
  (`applyEdlOps`) and re-checks.

**EDL v3** (`shared/edl.ts`, `orders/{orderId}/pieces/{pieceId}/edl-v{n}.json`):
```jsonc
{
  "schema_version": 3,
  "piece_id": "01J...-p02a", "order_id": "01J...", "lane": "regen-civics", "series": "Amora",
  "version": 1, "made_by": "director" | "revise" | "critic_fix" | "fallback",
  "recipe": { "direct": "direct@1", "brand": "regen-civics@1", "check": "check@1" },
  "fps": 30,
  "sources": { "s2": { "source_id": "01J...", "sync_group": "g1", "offset_sec": 2.345, "drift_ppm": 4.1 } },
  "segments": [
    { "id": "g1", "src": "s2", "in_word": "s2:w101", "out_word": "s2:w140",
      "in": 12.38, "out": 19.84,                 // filled by code from the words, never by the model
      "pad_in_ms": 60, "pad_out_ms": 120, "fade_ms": 30,
      "audio_from": "s2",                         // a synced source with better sound may differ from src
      "hold_after_ms": 0, "protected_pauses": [{ "after_word": "s2:w133", "ms": 900 }] }
  ],
  "framing": { "default": "auto", "segments": { "g2": "speaker" }, "aspects": { "16:9": "fit" } },
                                                  // auto | speaker | two_shot | fit | center
  "captions": { "mode": "calm" | "plain" | "none", "emphasis": ["s2:w118"], "max_words": 6 },
  "beats": [
    { "id": "b1", "kind": "hook_card", "at": "s2:w101", "text": "We build in a week what towns take a year to." },
    { "id": "b2", "kind": "lower_third", "at": "s2:w104", "who": "rye", "text": "Rye Cordon, Amora" },
    { "id": "b3", "kind": "end_card", "cta": "Apply at amora.cr" }
  ],                                              // kinds: hook_card, lower_third, chapter_card, title,
                                                  // signature (Divine Union), disclosure, end_card
  "sound": { "voice": "lane", "bed": null, "bed_db": -13, "hits": [] },
  "grade": "lane",
  "pause_policy": "keep" | "natural",
  "variants": {
    "hooks": [{ "id": "h1" }, { "id": "h2", "hook_card": "One week. One village." }],
    "lengths": [{ "id": "full" }, { "id": "L30", "drop_segments": ["g4"] }],
    "aspects": ["9:16", "4:5", "16:9"]
  },
  "chapters": [{ "at": "s1:w300", "title": "Raising the frame" }],        // long-form only
  "assets": [{ "id": "font-newsreader", "kind": "font", "license": "OFL", "ai_generated": false }],
  "approve_odds": 0.55,
  "check": { "ok": true, "errors": [], "warnings": [], "rules": "check@1", "checked_at": "..." }
}
```
The renderer turns word ids into output times after the cuts, so a Redo that
moves a cut never strands a beat (studio design). `edit` from brief v2 stays
the default the Director starts from for Divine Union.

**Check** (`stations/12-direct/check.ts`, pure code; video-use 2.1 and IT
Reelsmaker 2.2 as rules; every ceiling is a lane setting in `brand.json`):

| Rule | Check |
|---|---|
| C01 | Every segment edge is on a word or silence boundary; no edge inside a word |
| C02 | Edge pads 30 to 200 ms (lane range: Divine Union 120 to 200, SEEDS 30 to 120) |
| C03 | An audio fade of 20 to 40 ms at every segment boundary |
| C04 | Average cut interval at least the lane's floor (Divine Union 3 s) |
| C05 | Protected pauses and reaction holds are never shortened; Divine Union never uses pause compression |
| C06 | Caption on screen at least max(0.7 s, 0.25 s + 1 s per 17 characters) |
| C07 | No caption starts more than 2 frames before its first word (no punchline early) |
| C08 | Every caption and beat box inside the safe zone of every aspect the piece renders (profiles, 1.6a) |
| C09 | One moving thing at a time: beat animation windows don't overlap |
| C10 | Every asset has an allowed license (own, CC0, OFL, Apache-2.0, generated with commercial rights) |
| C11 | Every word anchor resolves to one word id (anchors are ids, never text) |
| C12 | Every length variant fits the piece's range and each platform's maximum |
| C13 | Beat kinds and motion presets within the lane's tone ceiling (premium, warm, playful) |
| C14 | Divine Union: kayfabe rules on every text (the existing `checkBrief` rules, via `shared/kayfabe.ts`) |
| C15 | No em-dash in any text, every lane |
| C16 | Framing changes only in a word gap of 0.1 s or more or at a join; one shot size held no longer than the lane ceiling |
| C17 | Warning: no hook beat or spoken hook in the first 2 s |
| C18 | Every segment's source time is inside an enhanced window or asks for one (warning, not an error) |

**Brand kits as data** (`shared/brand.ts` zod; `docs/lanes/<lane>/brand.json`):
fonts (files under `assets/fonts/`, OFL, vendored), colors, caption style and
engine (`libass` or `hyperframes`), beat templates allowed, motion durations
(0.35, 0.7, 1.4 s), tone ceiling, grade name and strength, grain, pause
policy, pad range, cut floor, shot hold ceiling, safe box override, voice
preset, ambience keep share, disclosure line, end card rules, and `series`
overrides (ReGen Ship: playful ceiling, its own end card). Divine Union
starts from Direction A "The Ministry" (provisional until Rye picks; see
section 8); SEEDS, Regen Civics and Rye start from the Field Journal tokens.
Each is marked DRAFT until Rye approves it.

**Files.**
- New `stations/11-mine/`: `chunks.ts`, `merge.ts`, `judge.ts`,
  `select.ts`, `ends.ts`. New `prompts/mine-chunk.md`, `mine-judge.md`,
  `mine-select.md`.
- New `stations/12-direct/`: `director.ts`, `check.ts`, `ops.ts`
  (`applyEdlOps`), `fallback.ts`, `times.ts` (word ids to times). New
  `prompts/direct.md`, `prompts/direct-revise.md`.
- New `shared/edl.ts`, `shared/brand.ts`.
- New `docs/lanes/<lane>/brand.json` and `docs/lanes/<lane>/mining.md` for
  all four lanes.
- `tests/unit/edl-lint/` per build-vs-adopt 6.1.

**Data: `drizzle/0014_edl.sql`.**
```
moments   id ULID PK, order_id, lane varchar32, source_id, line_from varchar16, line_to varchar16,
          start_sec double, end_sec double, premise varchar64, moment_type varchar32, stands_alone bool,
          scores json, judge_total double, piece_id varchar40 null, picked bool, stranger_ok bool null,
          created_at; index (order_id, lane), index (piece_id)
edls      (piece_id, version) PK, r2_key, made_by enum(director, revise, critic_fix, fallback),
          check_ok bool, errors json, warnings json, approve_odds double null, agent_run_id int null,
          note text null, created_at
```

**Jobs** (all worker): `mine` (per order and lane; its paid steps are keyed
per chunk and batch), `direct` (per piece), `direct_revise`. Registered
steps: `mine` (piece done when its group's mine job is done), `direct`.

**Gates.** None of its own. A Check failure that ends in a fallback EDL is
shown on the piece in G-final.

**Feedback.** Redo notes reach `direct_revise` with their frame pins
(stage `edit`); hook picks (stage `edit`); "more like this" or "not this
moment" on a piece becomes stage `story` (moment choice), so mining learns
separately from editing.

**Tests.**
- `tests/unit/edl-lint/*.test.ts`: one test per Check rule, with pass and
  fail fixtures, including the IT Reelsmaker pitfalls (an edge in a 30 to
  60 ms dip inside a word; an anchor matching an earlier occurrence).
- `tests/unit/edl.test.ts`: zod round trip; word ids to output times after
  cuts; a moved cut keeps its beats; `applyEdlOps`.
- `tests/unit/mine.test.ts` (fake agent): chunking with overlap; dedupe;
  the judge never sees titles or scores and batches are shuffled; at most 2
  per premise; a cross-video piece stitches from two sources; Divine Union
  ends hold the punchline pause.
- `tests/unit/director.test.ts` (fake agent): a Check failure retries once,
  then falls back; times never come from the model; lane walls (a SEEDS run
  sees no kayfabe, a Divine Union run sees it).
- `tests/acceptance/21-mine-direct.test.ts`: a planned order with two
  sources and fake runs gets moments, a stitched piece and checked EDLs.

**Depends on.** 0.1, 1.2 (contract, lines, flow), 1.6a (safe zones).
**Estimate: 7 days** (1.4a 3, 1.4b 4).

---

### 1.5 The render service and variants

**Scope.** The `studio-render` role renders every variant of every piece
from its EDL: multi-source assembly from enhanced windows, framing per
aspect with face tracking, the lane's grade, the audio mix and master, the
HyperFrames graphics layer composited in the same encode, captions last,
and the review assets. Libass captions are the fallback when the graphics
layer fails, so a piece always arrives.

**Variants.** A variant is `(aspect, length id, hook id)`, key
`9x16-full-h1`. Platforms map onto variants through the profiles (1.6a):
TikTok, Reels, Shorts and Facebook Reels share `9x16-L30-h1` when their
limits allow. Hook variants render only for the piece's primary aspect;
other aspects use `h1` until Rye picks. The **master** is the primary
platform's variant; it renders first, goes through QC and the critic, and
only then do the other variants render (section 1).

**The base, in ffmpeg** (`stations/14-render/assemble.ts`, reusing
`stations/04-cut/ffmpeg.ts` helpers, valid on 5.1): per segment, cut the
enhanced window (or raw through the same tone-map when a window is missing,
marking the render `enhanced: false`), apply sync offset and drift for
`audio_from`, then concatenate losslessly per segment (video-use rule 2);
12 to 40 ms audio fades at joins; framing per aspect: a smoothed crop path
from the face track (critically damped spring, hysteresis, the speaker from
diarization, shot changes only in word gaps) written as a `sendcmd` file for
`crop`, or `fit` on a blurred copy, or center; the lane grade (warm
low-contrast curve and light grain from `brand.json`); the voice from the
enhanced voice window, each segment leveled to the same loudness before
`amix ... normalize=0`, then two-pass loudness to the profile's target
(-14 LUFS, -1.5 dBTP for every social profile).

**The graphics layer** (`stations/14-render/graphics/`): HyperFrames pinned
at 0.8.160 (the version the October benchmark used, unless spike S1 picks a
newer pinned one), chrome-headless-shell pinned, run with telemetry,
self-update, runtime installs and remote fetches off (the flags in
`design/exploration-2026-10-15/scripts/env.sh`), fonts and GSAP vendored,
`--strict-variables`, one worker per job. Templates per lane under
`stations/14-render/graphics/templates/<lane>/`, built from
`design/exploration-2026-10-15/templates/` (engine.js copied; Direction A as
Divine Union's start), one template per beat kind plus calm captions. The
EDL's beats become a variables file with output times; HyperFrames renders
a transparent PNG sequence at the piece's fps; ffmpeg overlays it with its
frame 0 shifted to the window start (`setpts=PTS-STARTPTS+T/TB`, video-use
rule 4), captions last (rule 1). The renderer also writes `layout.json`:
every text box per frame range, for Check after the fact and for QC's
text-on-face audit. If the HyperFrames job fails or times out, the variant
renders with libass calm captions and no beats, marked
`graphics: libass_fallback`, and the piece shows that.

**Outputs per variant:**
- `final/{orderId}/{pieceId}/{variantKey}-e{edl}-r{n}.mp4` (H.264 High,
  yuv420p, AAC-LC 48 kHz stereo, `+faststart`, closed GOP, CFR);
- review proxy (CFR, keyframe each second, long edge 1280, faststart),
  poster, sprite sheet and its WebVTT thumbnail track, all under
  `review/{orderId}/`;
- `cues.json` (caption cues on the output timeline, for 1.6's captions files);
- `timeline.json` (output time to segment, beat and source time, for frame
  notes and critic fixes);
- for the master: a phone-size contact sheet (frames at each beat and every
  3 s, tiles 360x640) and a hook sheet (6 frames from the first 2 s), for 1.8.

**Files.**
- New `stations/14-render/`: `variants.ts` (the matrix from EDL plus
  profiles), `assemble.ts`, `framing.ts`, `grade.ts`, `mix.ts`,
  `graphics/render.ts`, `graphics/vars.ts`, `graphics/templates/<lane>/`,
  `review-assets.ts`, `station.ts`.
- `stations/04-cut/ffmpeg.ts`: helpers exported for reuse; the 5.1 list
  grows with any new filter (checked on 5.1).
- `Dockerfile`: chrome-headless-shell (pinned build, SHA-256 checked) and
  its libraries in the runtime stage; HyperFrames as a pinned exact
  dependency; the verify stage renders one 5-second overlay and composite
  as an integration test.
- `docs/deploy-roles.md`: studio-render sizing (8 GB, 8 vCPU) and
  `JOB_CONCURRENCY=render_variant=2,graphics=2`.

**Data: `drizzle/0015_renders.sql`.**
```
renders   id ULID PK, piece_id, edl_version int, variant_key varchar64, aspect varchar8,
          length_id varchar16, hook_id varchar8, role enum(master, variant), recipe_hash char64,
          status enum(queued, running, done, failed), final_key null, proxy_key null, poster_key null,
          sprite_key null, vtt_key null, contact_key null, hook_sheet_key null, cues_key null,
          timeline_key null, layout_key null, width int, height int, fps double, duration_sec double,
          bytes bigint, graphics enum(hyperframes, libass_fallback, none), enhanced bool,
          error text null, created_at, updated_at
          unique (piece_id, variant_key, recipe_hash), index (piece_id, edl_version)
```

**Jobs** (all render): `render_piece` (parent: master or the rest),
`render_variant` (one variant's base and composite), `graphics` (a child of
`render_variant`: the HyperFrames overlay). Registered steps:
`render_master`, `render_variants`.

**Gates.** None.

**Feedback.** None directly; frame notes use `timeline.json` to name the
segment and beat they hit.

**Tests.**
- `tests/integration/render-edl.test.ts` (real ffmpeg, generated media):
  two synced sources into one piece with an offset; cuts land on the right
  frames; audio fades present; loudness within 1 LU of -14; captions last.
- `tests/integration/graphics.test.ts` (real HyperFrames and Chrome in the
  Docker verify stage): a 5 s overlay renders transparent and composites
  with its first frame at its start time; a forced failure falls back to
  libass and still produces a file.
- `tests/unit/variants.test.ts`: the matrix dedupes platforms onto shared
  variants; hook variants only on the primary aspect; length ids drop the
  right segments.
- `tests/unit/framing.test.ts`: the crop path stays in frame, changes only
  in word gaps, holds within the lane ceiling, follows the diarized speaker.
- `tests/unit/render-idempotency.test.ts` (MySQL, fake renderer): the same
  recipe hash never renders twice; a new EDL version renders anew.
- `tests/acceptance/22-render-variants.test.ts` (fake renderer): a checked
  EDL gives a master first, then variants after `critic` is marked done.

**Depends on.** 0.5, 1.4 (EDL contract; build against fixture EDLs until
it merges), 1.3 (enhanced windows, faces; optional at run time), 1.6a
(profiles). **Estimate: 7 days** (spike S1 on day 1, run by agent C on day 1
of the milestone; section 7).

---

### 1.6 Platform profiles and the packaging station

**1.6a Profiles (early, data only).** `shared/platforms.ts`: one typed
profile per surface, transcribed from `distribution.md` 2 with `checkedOn:
"2026-11-17"`: `youtube_long`, `youtube_short`, `tiktok`, `instagram_reel`,
`instagram_feed`, `instagram_story`, `facebook_reel`, `facebook_video`,
`linkedin`, `x`, `threads`, `pinterest`, `bluesky`. Each has aspect,
resolution, fps, duration limits, file max, safe zones per aspect,
loudness target, caption style, text limits (title, description in bytes
where YouTube counts bytes, hashtags shown and maximum, first comment
support), cover rules, captions file support, chapters support, AI-label
field name, made-for-kids field, extra flags, and `ideal_post_windows`
(heuristic, lane overridable). `config.PLATFORMS` becomes these ids, with
the old values (`youtube_shorts`, `instagram`) kept as aliases so stored
`feedback_events.platform` and `lessons.platform` rows still resolve. Lane
bibles gain `platforms:` (which surfaces each lane uses) and
`made_for_kids:` (all four lanes `false` until Rye says otherwise:
"family co-viewing" is not "made for kids"). Half a day of work plus tests;
merged before 1.2.

**1.6b Packaging.** Per approved-to-make piece, after the variants pass QC:
1. One `package` run per piece, the lane's voice, kayfabe rules for Divine
   Union, `package`-stage lessons per platform: per platform title,
   description, hashtags, first comment, alt text; YouTube localized
   title and description fields left empty in M1.
2. Lint in code against the profile: lengths (YouTube description in
   bytes), forbidden characters (`<` and `>` in YouTube titles), Instagram's
   5 hashtags, YouTube's 3 shown and 60 maximum, X's 280, the search phrase
   in the first 50 characters for search lanes (SEEDS, Regen Civics), no
   em-dash, Divine Union first comments with no price, booking word or link
   to a fake service. Retry once with the lint errors, then trim
   deterministically and flag.
3. Captions files from the variant's `cues.json`: SRT and VTT, for the
   platforms that take them (YouTube, LinkedIn, X); burned-in captions
   already cover TikTok and Instagram.
4. Chapters for long-form from the EDL's `chapters` (first at 00:00, at
   least 3, each at least 10 s, else none), written into the description.
5. Cover: score frames from the master (sharpness, face size and position,
   not mid-word) for 3 cover moments; render the lane's cover template
   (HyperFrames, 1080x1920 with title and face inside the central 1080x1440
   for the Instagram grid) and, for long-form, three 1280x720 thumbnails
   (variant A set by API in M3; B and C for Test & Compare by hand). TikTok
   gets a `cover_timestamp_ms`.
6. AI label: `true` exactly when any EDL asset has `ai_generated: true`
   (none in M1, so `false`, computed, never typed); made-for-kids and paid
   placement from the lane bible; all three are truthful declarations, never
   flipped to pass a check (build-vs-adopt 3).
7. Posting time: the next free slot inside the piece's `post_window` and the
   profile's `ideal_post_windows`, in `TZ`, no two pieces on one lane's
   account within the lane's spacing (default 20 hours for shorts). In M1
   it is a suggestion inside the package.
8. A package zip per piece and platform on demand (`packages/{orderId}/`):
   the file, cover, `caption.txt`, captions files, `meta.json`.

**Files.** New `shared/platforms.ts` (1.6a), `stations/16-package/`:
`copy.ts`, `lint.ts`, `captions-files.ts`, `chapters.ts`, `cover.ts`,
`schedule.ts`, `zip.ts`; `prompts/package.md`; cover templates under
`stations/14-render/graphics/templates/<lane>/cover/` (owned here).

**Data: `drizzle/0018_packages.sql`.**
```
packages   id ULID PK, piece_id, platform varchar32, version int, render_id, fields json,
           lint json, status enum(draft, ready, approved, excluded), edited json null,
           recipe varchar64, created_at, updated_at; unique (piece_id, platform, version)
```
`fields`: title, description, hashtags, first_comment, alt_text, chapters,
ai_label, made_for_kids, paid_placement, post_at, cover_key, thumb_keys,
captions_srt_key, captions_vtt_key, cover_timestamp_ms.

**Contract.** `piece.json` gains `packages`. Profiles are code data, not a
contract file; a profile change is a one-file edit with a test.

**Jobs.** `package` (worker), `cover` (render: frame scoring and the
HyperFrames cover), `package_zip` (render, on demand). Registered step:
`package`.

**Gates.** None of its own; packages are approved inside G-final.

**Feedback.** Every field Rye edits in the review room: taste, stage
`package`, the platform, target `package:<id>`, with before and after.
Excluding a platform: taste, stage `package`.

**Tests.**
- `tests/unit/platforms.test.ts`: every profile is complete; aliases
  resolve; safe zones inside the frame.
- `tests/unit/package-lint.test.ts`: every limit above, pass and fail;
  YouTube bytes versus characters with emoji; Divine Union first comment
  rules; trim as the last resort is flagged.
- `tests/unit/chapters.test.ts`, `captions-files.test.ts` (timing on the
  output timeline; SRT and VTT valid), `schedule.test.ts` (spacing, window,
  time zone).
- `tests/unit/package.test.ts` (fake agent): lane walls; AI label computed
  from assets; made-for-kids from the bible.
- `tests/acceptance/25-package.test.ts`: a rendered piece (fake renderer)
  gets a package per platform, all lint-clean.

**Depends on.** 1.6a: none. 1.6b: 1.5 (renders, cues), 1.4 (EDL chapters,
assets). **Estimate: 4 days** (1.6a 1, 1.6b 3).

---

### 1.7 Review room v1 (G-final)

**Scope.** `studio.multiplayer.earth/review`: the place Rye approves. A
phone feed, a desktop board, compare, a frame-accurate player with notes,
batch approve, the web order sheet for G0, and one Telegram card per order.
Same login as the drop page.

**Pages** (infrastructure.md 2.2):
- **Feed** (phone): one piece per screen, the master proxy autoplaying
  muted with captions, chips for QC, critic, kayfabe flags and taste items;
  swipe right Approve, swipe left Redo (voice or text note), long-press a
  note at the current frame; a sheet with the package per platform (edit any
  field; platform toggles) and the hook variants.
- **Order board** (desktop): rows are pieces grouped by lane, columns are
  platforms; filters "needs me", "QC flagged", "kayfabe flagged"; keys J K L,
  `,` and `.` to step frames, A approve, R redo, X kill.
- **Compare**: 2 to 4 videos on one clock: hook variants, an enhanced
  window before and after, a 0.8 trial's two sides. Picking one records it.
- **Player**: frame step, in and out range notes, a box or arrow on the
  frame, threaded notes, version switcher (EDL versions).
- **Batch**: "Approve the 19 that passed QC with no flags", with the count
  and spend; one confirmation, one gate decision per piece, one transaction.
- **Order sheet** (G0 on the web): the plan with per-piece toggles,
  platforms and lengths, a note box; calls 1.2's `editOrderPlan` and the
  G0 gate.
- **Feedback door**: a button on every page for a process note (an unsorted
  `feedback_events` row, like `/feedback`).

**Frame accuracy.** Proxies are CFR with a keyframe each second (1.5).
Frame index is `round(mediaTime * fps)` from `requestVideoFrameCallback`;
seek to `(frame + 0.5) / fps`. Media loads from presigned GET URLs on the R2
S3 domain, minted per page load for 4 hours after the session check.

**G-final.** A `piece_review` gate opens when a piece's package step is done
(subject the piece id). Decisions go through `decideGate()` with
`via: "web"` and the new `choice` json: Approve carries
`{ hook: "h2", platforms: { linkedin: false }, edits: { "<packageId>": {...} } }`
and sets the packages `approved` or `excluded`; Redo carries a note and pins
and moves the piece to `redo` (at most `MAX_REDOS` = 3), the scheduler starts
`direct_revise`, and the piece comes back as a new EDL version with a fresh
gate; Kill asks why. `decideGates(items[])` decides many gates in one
transaction for batch approve (a refactor of `decideGate` into
`decideIn(tx, ...)` plus the two wrappers). Long-form is never approved by
batch (CLAUDE.md rule 3: each long-form needs its own Approve).

**Telegram.** One card per order, edited in place as pieces arrive:
"Order 14: 23 pieces ready, 19 passed QC, 4 flagged. [Open review room]
[Approve the 19]". The batch button (`ob:<orderId>`) goes through
`decideGates` with `via: "telegram"`. Per-piece cards are not sent for order
pieces. `/review` sends the login link if the cookie is gone.

**Voice notes.** Recorded in the page (the site's `VoiceAnswer.tsx`
pattern, copied), uploaded to `notes/` by presigned PUT, transcribed by a
`note_transcribe` job (Deepgram), then recorded as the note's text with the
audio key kept.

**Files.**
- `web/src/review/`: `Feed.tsx`, `Board.tsx`, `Compare.tsx`, `Player.tsx`,
  `OrderSheet.tsx`, `Batch.tsx`, `FeedbackButton.tsx`, `useFrame.ts`; a few
  shadcn components copied as source into `web/src/ui/`.
- `app/web/review.ts`: `GET /api/orders/:id/review`, `GET /api/pieces/:id`,
  `POST /api/gates/:id/decide`, `POST /api/gates/batch`,
  `POST /api/pieces/:id/notes`, `POST /api/notes/audio` (presign),
  `POST /api/packages/:id/edit`, `POST /api/windows/:id/choice`,
  `POST /api/trials/:id/pick`, `POST /api/feedback`.
- `shared/gates.ts`: `EFFECTS.piece_review`, `decideIn`, `decideGates`.
- New `shared/review-notes.ts`; `stations/05-review/order-card.ts`.

**Data: `drizzle/0016_review.sql`.**
```
review_notes  id int autoincrement PK, piece_id, render_id, edl_version int, frame_in int, frame_out int,
              fps double, shape json null, text text, voice_key null, feedback_event_id int null,
              by varchar64, via enum SURFACES, created_at; index (piece_id)
```

**Jobs.** `review_ping` (worker: opens or edits the order card),
`note_transcribe` (worker). Registered step: `review` (opens the gate,
queues the ping).

**Gates.** G-final `piece_review`; G0 `order_plan` on the web.

**Feedback.** Every decision note (stage `edit`, target `piece:<id>`); frame
notes (`piece:<id>@f<frame>`, with segment and beat from `timeline.json`);
package edits and platform toggles (stage `package`, per platform); hook
picks (stage `edit`); enhance choices (stage `enhance`); approving a
critic-flagged piece or killing a critic-passed one (stage `critic`); trial
picks through `recordTrialPick`; the process door (unsorted).

**Tests.**
- `tests/unit/gates-batch.test.ts` (MySQL): batch decides all or nothing; a
  piece decided meanwhile is skipped and reported; long-form excluded;
  versions respected; Telegram and web racing.
- `tests/unit/review-api.test.ts`: auth required; CSRF; presigned URLs only
  after the session check; choice json validated; package edits recorded
  with before and after.
- `tests/unit/frame.test.ts`: frame index math, including iOS float
  imprecision and a stream that doesn't start at 0.
- `tests/acceptance/23-review-room.test.ts`: an order with three ready
  pieces: approve one with a hook pick, redo one with a frame note (it comes
  back as EDL v2 through fakes), kill one with why, batch the rest; every
  note is a `feedback_events` row with lane, stage, platform and target.
- `web/` component tests with Vitest and Testing Library for the feed
  gestures and the player's frame stepping.

**Depends on.** 0.4, 0.7, 1.1 (web scaffold, auth), 1.2 (gates, order
sheet API), 1.5 (proxies, timeline); 1.6 and 1.8 show when present.
**Estimate: 7 days.**

---

### 1.8 QC and the vision critic

**Scope.** Technical QC on every rendered variant, and a vision critic on
each master's phone-size contact sheet, with at most two fix rounds before
a human sees the piece.

**Technical QC** (render, `stations/15-qc/technical.ts`), per variant, all
ffmpeg and our own sync code:
- loudness within 1 LU of the profile target, true peak at most -1.0 dBTP;
- `blackdetect` (no black over 0.5 s outside an intended fade);
- `freezedetect` (no freeze over 3 s, tuned so a deadpan hold with small
  motion passes);
- `silencedetect` dead air over the lane's maximum (Divine Union allows its
  protected pauses, nothing longer);
- A/V offset under 40 ms, by re-correlating output audio against the
  source window audio (`shared/sync.ts`);
- container, codec, size, fps, duration and file size against the profile;
- cut rate measured against the EDL;
- flicker (frame-to-frame luma jumps from `signalstats`), face-luma
  variance across cuts;
- every text box from `layout.json` inside the safe zone and not over a face
  box (the text-on-face audit);
- voice scores after versus the source window's before (1.3's scorer).
Failures are sorted: auto-fixable (loudness: re-master; A/V: re-render with
the measured offset), Director-fixable (safe zone, text on face: EDL ops),
or a flag for Rye.

**The critic** (worker, `critic` purpose, `CRITIC_MODEL`; a fresh context):
the master's contact sheet and hook sheet as images, the lane's brand rubric
(`docs/lanes/<lane>/critic.md`), `critic`-stage lessons and Rye's recent
reasons. Rubric adapted from Motion Reel (build-vs-adopt 3): 1 to 10 for
hook, readability at phone size, motion restraint, brand fit, framing, and
text placement; pass or fail checks (text over a mouth, text outside the
safe box, illegible text, off-brand color, an end card held under 1.5 s);
"the worst three, each with a concrete fix" as EDL ops from a closed list
(`move_beat`, `shorten_text`, `caption_band`, `framing`, `swap_template`,
`drop_beat`). It rejects by default when any check fails. For Divine Union
it does not judge timing or the joke (code and Rye judge those).

**The loop** (step `critic`, studio design 8): technical QC on the master,
then the critic; on a fail, code applies the fix ops through
`applyEdlOps` (or `direct_revise` when an op needs words), re-checks,
re-renders the master, and QC and the critic run again. At most two rounds.
After that the piece goes to Rye with the critic's note and scores visible.
Then the variants render and get technical QC only.

**Files.** New `stations/15-qc/`: `technical.ts`, `detectors.ts`,
`critic.ts`, `loop.ts`, `fixes.ts`; `prompts/critic.md`;
`docs/lanes/<lane>/critic.md` for all four lanes.

**Data: `drizzle/0017_qc.sql`.**
```
qc_results  id ULID PK, render_id, layer enum(technical, critic), round int, pass bool,
            metrics json, issues json, scores json null, fixes json null, agent_run_id int null,
            created_at; index (render_id)
```

**Jobs.** `qc` (render), `critic` (worker). Registered steps: `qc_master`,
`critic`, `qc_variants`.

**Gates.** None of its own. Its results set the "passed QC with no flags"
filter that batch approve uses.

**Feedback.** Rye approving a flagged piece or killing a passed one (stage
`critic`, recorded by 1.7); his reasons feed `critic.md` examples through
the lessons stage; per-stage metrics gain "critic agreed with Rye".

**Tests.**
- `tests/integration/qc.test.ts` (real ffmpeg): generated files with a
  black gap, a freeze, a loudness miss and a 120 ms A/V offset are each
  caught; a clean file passes; a 1 s deadpan hold passes.
- `tests/unit/critic.test.ts` (fake agent): images reach the run; fix ops
  validated against the closed list; two rounds then hand to Rye; Divine
  Union rubric has no timing judgment; lane walls.
- `tests/unit/qc-loop.test.ts` (MySQL, fakes): a safe-zone failure becomes
  an EDL op, a new EDL version and a new master render, then passes.
- `tests/acceptance/24-qc-critic.test.ts`: a piece through master, QC fail,
  fix, pass, variants, package.

**Depends on.** 1.5 (renders, contact sheets, layout), 1.4 (`applyEdlOps`),
1.3 (voice scorer, sync), 1.2 (images in `runAgent`).
**Estimate: 4 days.**

## 4. Job kinds and roles, all of M1

| Kind | Role | Package | Serial? |
|---|---|---|---|
| `multipart_sweep` | api | 1.1 | yes |
| `order_advance`, `piece_advance` | worker | 1.2 | no |
| `order_plan`, `order_replan` | worker | 1.2 | no |
| `normalize`, `analyze`, `sync`, `color_fit`, `enhance_picture`, `enhance_voice`, `mezz` | render | 1.3 | no |
| `enhance_voice_remote`, `enhance_order` | worker | 1.3 | no |
| `mine`, `direct`, `direct_revise` | worker | 1.4 | no |
| `render_piece`, `render_variant`, `graphics` | render | 1.5 | no |
| `package` | worker | 1.6 | no |
| `cover`, `package_zip` | render | 1.6 | no |
| `review_ping`, `note_transcribe` | worker | 1.7 | `review_ping` yes (per order, by subject) |
| `qc` | render | 1.8 | no |
| `critic` | worker | 1.8 | no |

## 5. Migrations, all of M1

| Number | Package | Adds |
|---|---|---|
| `0011_orders` | 1.1 | `orders`, `order_files`, `web_logins`; `uploads.origin` web, `uploads.order_id` |
| `0012_order_plan` | 1.2 | `pieces`, `order_plans`; lesson stages `order`, `enhance`, `critic`; gate kind `piece_review`; `gates.choice` |
| `0013_media` | 1.3 | `source_media`, `sync_groups`, `sync_members`, `color_fits`, `enhance_windows` |
| `0014_edl` | 1.4 | `moments`, `edls` |
| `0015_renders` | 1.5 | `renders` |
| `0016_review` | 1.7 | `review_notes` |
| `0017_qc` | 1.8 | `qc_results` |
| `0018_packages` | 1.6b | `packages` |

1.6a adds no table. Every migration only adds tables, columns or enum
values, so a rollback to the previous image is safe (0.2's rule).

## 6. Gates, all of M1

| Gate | Kind | Subject | Opens | Decided from | Effects |
|---|---|---|---|---|---|
| G0 order plan | `order_plan` (exists) | order id | plan written | Telegram card, web order sheet | approve: producing; redo (Edit): replan; kill: order killed |
| G-final piece review | `piece_review` (0012) | piece id | package done | review room, Telegram batch | approve with choice; redo with note and pins; kill with why |

Both run through `decideGate()` (or `decideGates()` for batches), both
write the `feedback` row the lessons stage reads, and both count in the
`stage_metrics` view (first-pass approve rate, redo rate, time to decide).

## 7. Dependency graph and the parallel plan

### 7.1 Graph

```
 M0 (0.1 to 0.8) ------------------------------------------------------+
   |                                                                   |
 1.1 drop ----(day 1 schema merge)----+                                |
   |                                  v                                |
   |         1.6a profiles ----> 1.2 orders + G0 ----> 1.4 mine + Director + Check
   |                                  |                     |
   |                                  v                     v
   |                     1.3 normalize, sync, enhance --> 1.5 render + variants (spike S1 first)
   |                                                        |        |
   +---------------------------> 1.7 review room <----------+        v
                                       ^                       1.8 QC + critic
                                       +------ 1.6b packaging <--------+
```

Hard edges (must be merged first): 1.1 schema before 1.2 and 1.3; 1.6a
before 1.2; 1.2 before 1.4; 1.4 before 1.5 merges (1.5 builds against
fixture EDLs from this plan); 1.5 before 1.8 and 1.6b merge. Soft edges
(build against the contract, merge in any order thanks to pass-through
steps): 1.3 for 1.5, 1.6b and 1.8 for 1.7.

### 7.2 Three builder agents

Day numbers are build days from M1's start (after 0.8 is merged).

| Days | Agent A | Agent B | Agent C |
|---|---|---|---|
| 1 | 1.1: spike S3 with Rye's phone, schema-only merge of `0011` | 1.3: spikes S2, S4, S5 | spike S1 (HyperFrames on Railway), then 1.6a |
| 2 to 4 | 1.1 | 1.3 | 1.6a merged (day 2); 1.2 (days 2 to 5) |
| 5 to 6 | 1.7 (scaffolded on 1.1's web app, fixture orders) | 1.3 (merge day 6) | 1.2 merged (day 5); 1.4a mining (day 6) |
| 7 to 9 | 1.7 | 1.5 (against fixture EDLs) | 1.4a, then 1.4b |
| 10 to 12 | 1.7 wired to real renders (merge day 12) | 1.5 (merge day 12, after 1.4) | 1.4b (merge day 12) |
| 13 to 16 | integration on fake providers end to end; the bake-off on Rye's first real order; fixes | 1.8 (merge day 16) | 1.6b (merge day 16) |
| 17 to 18 | M1 acceptance run with Rye (section 10), all three on fixes | | |

That is about 43 build days in about 18 working days, three and a half to
four weeks with reviews and deploys, matching the master plan's "about 3 to
4 weeks". The critical path is 1.2, 1.4, 1.5, 1.8.

### 7.3 Merge order

1. `0011` schema-only (1.1, day 1)
2. 1.6a profiles (day 2)
3. 1.1 drop page (day 4)
4. 1.2 orders and G0 (day 5)
5. 1.3 normalize, sync, enhance (day 6)
6. 1.4 mining, Director, Check (day 12)
7. 1.5 render and variants (day 12, after 1.4)
8. 1.7 review room (day 12, after 1.5)
9. 1.8 QC and critic (day 16)
10. 1.6b packaging (day 16, after 1.8)

Each merge deploys (Rye's standing permission) once tests and the in-build
render tests pass. Each package is live on Railway before the next one in
its lane of work merges on top.

## 8. Rye's steps, one line each

1. Railway, studio-api service: Settings, Networking, Custom Domain, add `studio.multiplayer.earth`, and copy the target it shows.
2. Namecheap, multiplayer.earth, Advanced DNS: add a CNAME record, Host `studio`, Value the Railway target, TTL Automatic (and the TXT record too if Railway shows one).
3. Railway, all three services: add `STUDIO_PUBLIC_URL=https://studio.multiplayer.earth` and `STUDIO_SESSION_SECRET=${{secret(48)}}` (the same value on each).
4. Railway: set `DAILY_CLAUDE_BUDGET_USD=25` so one order's runs fit in a day.
5. Cloudflare R2, the Studio bucket, Settings, CORS policy: paste `[{"AllowedOrigins":["https://studio.multiplayer.earth"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3600}]`.
6. R2 lifecycle: abort incomplete multipart uploads after 2 days (whole bucket).
7. R2 lifecycle: prefix `raw/`, move to Infrequent Access at 30 days, delete at 180 days.
8. R2 lifecycle: prefix `inbox/`, the same: Infrequent Access at 30 days, delete at 180 days.
9. R2 lifecycle: prefix `proxy/`, delete at 180 days. Prefix `audio/`: Infrequent Access at 30 days, no delete (H6, 2026-11-19).
10. R2 lifecycle: prefix `mezz/`, Infrequent Access at 30 days (no delete).
11. R2 lifecycle: prefix `enhanced/`, delete at 90 days; prefix `review/`, delete at 60 days.
12. R2 lifecycle: prefixes `final/` and `packages/`, Infrequent Access at 90 days (no delete).
13. Railway: create `studio-worker` as `docs/deploy-roles.md` step 4 says (`ROLE=worker`, no volume, no domain).
14. Railway: create `studio-render` as step 5 says (`ROLE=render`), sized 8 GB memory and 8 vCPU, no volume, one replica to start.
15. Optional: Auphonic account, API key, set `AUPHONIC_API_KEY` on studio-worker (without it, bad rooms stay on the free tier and are flagged).
16. Modal: sign up on the Starter plan ($30 free credit a month), make an API token, set `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET` on studio-worker, then run `pnpm modal:deploy` once (or hand the coordinator a session to do it).
17. Gather the 5 or 6 test videos: at least one HDR iPhone clip, one moment filmed on two phones, one clip over 2 GB, footage for two lanes.
18. Pick the Divine Union look (Direction A "The Ministry" or B "The Retreat") and look over the DRAFT brand kits and the made-for-kids answers (all "no") when 1.4 shows them.

## 9. Risks, and how each package de-risks early

Every spike is a half day to a day, runs on day 1 of its package (S1 on day
1 of the milestone), and writes its result into the package's `wp-1.x` plan
before building on it.

| Risk | Spike or guard | Owner | If it fails |
|---|---|---|---|
| HyperFrames won't run well on Railway (Chrome libraries on trixie, Node 22 vs the Node 25 it was benchmarked on, RAM, determinism, pre-1.0 churn) | **S1**: build the render image with chrome-headless-shell and pinned HyperFrames; render a 15 s 1080x1920 transparent overlay and composite it in the Docker verify stage; deploy to the current service with `ROLE` unset and measure CPU-s, peak RAM and wall time | C, day 1 | Libass calm captions and simple ffmpeg `drawtext` cards ship in M1; Remotion is measured as the backup (its license cost goes to Rye as a decision) |
| HEVC, HDR (HLG, PQ, Dolby Vision 8.4), VFR, rotation and 4K60 inputs break or skew color (the October HDR silent failure) | **S2**: a fixture matrix through normalize on 7.1 and 5.1; `zscale` present in Debian's ffmpeg; Dolby Vision treated as its HLG base; ffmpeg seeking inside a presigned R2 URL; ask Rye for 3 real clips on day 1 | B, day 1 | Normalize downloads the file first; any tone-map gap uses `tonemap` without zscale and the case is flagged |
| iPhone Safari uploads stall on lock, send empty bodies, or choke on 4 GB | **S3**: Rye uploads three 1 GB clips from his phone to a staging route, locks mid-way, reopens; parts checked by ETag and size | A, day 1 | Smaller parts (16 MiB), stricter resume; Telegram and Drive stay as doors; a native app is a later option |
| R2 presigned UploadPart or the CORS `ETag` header doesn't work as documented | S3, same test | A, day 1 | Sign parts with full SigV4 headers through Uppy's `signRequest` |
| Voice cleanup eats ambience or music, or changes Rye's voice | Caps (12 to 18 dB), one AI cleaner per window, before and after scores, the original kept when worse, taste items shown as a toggle, the bake-off on his own clips | B | Tier A with no denoise (EQ and compression only) |
| `deep-filter` binary missing, flags different, or slow on Railway | **S4**: pin a release, check `--help` for the attenuation flag, time 10 minutes of audio on the image | B, day 1 | ffmpeg `afftdn` at a light setting as tier A's denoiser |
| Face detection in Node is slow or inaccurate | **S5**: `onnxruntime-node` with YuNet on 540p at 5 fps, timed and checked on a two-person clip | B, day 1 | Speaker side from diarization and a center crop; `fit` framing for two-shots |
| Sync locks onto music or repeated sounds | Confidence threshold, PHAT whitening, the drift check, low-confidence pairs never merged and shown to Rye | B | Pieces use one source per segment |
| Mining picks weak moments (models judge humor poorly) | More candidates than slots, the blind judge, Rye's verdicts as lessons, `approve_odds` tracked | C | Rye's "more like this" and the kept candidates; the optional Klap benchmark |
| Render wall time for about 100 variants | The overlay-only path, the master first and variants after the critic, shared variants across platforms, 2 jobs per replica, a second render replica | B | Progressive delivery: the order card updates as pieces land |
| Claude spend per order over plan ($7 to $10 an order against $40 to $60 a month) | The G0 estimate, the ledger, per-run caps, Haiku-class for the critic and lint retries if the first orders run hot | C | Fewer hook variants and fewer critic rounds by lane setting |
| Lane walls leak in multi-lane orders | The router run sees no bible; a wall test per package | C | A failing wall test blocks the merge |
| Parallel packages collide in hot files and migrations | Section 2.2 blocks, the schema-only merge on day 1, migration numbers by merge order, regenerate at rebase | coordinator | Rebase and regenerate |
| Railway disk or memory for 4 GB sources | Stream from presigned URLs, process windows not whole files, render sized at 8 GB | B | Raise studio-render memory; one job at a time |
| `studio.multiplayer.earth` DNS or TLS delay | Rye's steps 1 and 2 on day 1; the drop page also works at the Railway domain meanwhile | Rye, A | Use the Railway domain for the first test |
| Rye's review load (20 to 40 pieces an order) | Batch approve, filters, the feed, approve rate tracked per lane | A | Fewer pieces per order by planner default |

## 10. The M1 acceptance test: Rye's real order

Run after every package is live, with the bake-off already done on an
earlier order. Rye does steps 1, 3 and 5; the coordinator checks the rest.

1. **Drop.** On his iPhone, from the `/drop` link, Rye picks 5 or 6 videos
   (at least one HDR clip, one moment on two phones, one clip over 2 GB,
   footage for two lanes), records a voice brief that asks for a YouTube
   piece, shorts in two lanes, some pirate fun and his voice on the long
   one, locks the phone once mid-upload, reopens, and taps Send.
   *Pass:* every file completes with the right size; the Telegram ack
   arrives within a minute of the last upload; nothing went through the bot.
2. **Understand.** *Pass:* every source has a proxy, FLAC, transcript with
   filler words and signals; the two-phone pair is synced with confidence
   over the threshold, or flagged if not.
3. **G0.** *Pass:* the order card arrives within 15 minutes of the last
   upload, with pieces in the right lanes and series, platforms, lengths,
   an estimate, and the voiceover ask listed under "Not yet". Rye taps Edit
   once with a note; plan v2 arrives within 3 minutes with unchanged pieces
   keeping their numbers; he approves (on the web order sheet or the card).
4. **Make.** *Pass:* pieces arrive in the review room progressively and the
   order card updates; the whole order is ready within 3 hours of approval;
   for every piece:
   - the master and every platform variant the plan named exist;
   - the brand graphics layer is present, or the libass fallback is marked;
   - at least one piece combines moments from two videos, and one uses the
     two synced angles if the pair synced;
   - enhanced voice and picture are used (`enhanced: true`), taste items show
     a before and after toggle;
   - the package for each platform is complete and lint-clean: title,
     description, hashtags, cover, captions file where the platform takes
     one, chapters on the long-form, AI label (false), made-for-kids answer,
     first comment, posting time;
   - technical QC passed or the flag says why; the critic's scores show;
   - no caption or beat outside the safe zone; A/V offset under 40 ms;
     loudness within 1 LU of -14 LUFS;
   - Divine Union pieces, if any, keep their protected pauses, and no sincere
     piece carries a kayfabe flag or satire rule; no text anywhere has an
     em-dash.
5. **Review.** On his phone Rye approves some pieces (one with a hook pick
   and an edited title), Redoes one with a voice note pinned to a frame, and
   kills one with a why; on the desktop board he batch-approves the rest that
   passed QC. He downloads one package and may post it by hand.
   *Pass:* the Redo comes back as a new EDL version within 20 minutes; the
   batch writes one gate decision per piece in one transaction; the
   long-form needed its own Approve; nothing posted by itself.
6. **Learn and cost.** *Pass:* every note, edit and pick is a
   `feedback_events` row with lane, stage, platform and target; the next
   lessons run reads them; `/stats` shows `order_plan` and `piece_review`
   metrics and the Director's `approve_odds` accuracy; `/costs order <n>`
   shows the order's spend by lane and provider, within 30% of the G0
   estimate; no lane went over its budget without a warning.
7. **The bar.** First-pass approve rate of at least 50% of pieces, logged as
   the M1 baseline per lane. Rye's one-line verdict and his notes go on the
   board, and the misses become M2's first backlog items.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE (coordinator and builders) | WAITING ON YOU |
|---|---|---|
| Section 8 steps 1 to 16 (domain, DNS, secrets, R2 CORS and lifecycle, the two services, optional Auphonic, Modal) | Write each `wp-1.x` plan, build in worktrees with three agents, test, merge in the section 7.3 order, deploy | The domain and DNS (steps 1 and 2) by day 1, so the drop page test can use it |
| The day-1 phone upload test (spike S3) and 3 real clips for spike S2 | Run the spikes and report each in one line | The Divine Union look (A or B) and a yes on the DRAFT brand kits |
| The bake-off picks and the acceptance order (section 10) | Report one decision list at the end of M1 with the demo on your footage | The 5 or 6 test videos (step 17) |

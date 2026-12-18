# Infrastructure and UX for studio scale

Research notes for the Studio, 2026-11-17. Track: intake, review, orchestration,
compute, storage, observability, and Claude control, at the scale of "6 iPhone
videos plus one prompt in, dozens of deliverables out".

Every fact has an inline source. Unless a line says otherwise, the page was
read on 2026-11-17. Our own measurements come from
`docs/research/2026-10-15/hyperframes.md` and `docs/research/2026-09-28/compute-cost.md`.
Items I could not confirm are marked **UNCONFIRMED** and collected in section 10.

## 0. Short answer

| Question | Recommendation | Why, in one line |
|---|---|---|
| Intake | A phone-first drop page at `studio.multiplayer.earth/drop`: Uppy + S3 multipart **presigned straight to R2**, plus a voice or text brief. Keep Telegram for single files under 2 GB. Watch one Google Drive folder per lane, and Riverside lands there through its "export to Google Drive" button | Bytes that pass through Railway are billed as egress at $0.05/GB, which is $50 to $150 a month at 1 to 3 TB. Browser-to-R2 is free |
| iCloud shared album | **Not feasible** as an automated door | No public API; older albums deliver video at 720p |
| Review room | **Build our own** page at `studio.multiplayer.earth/review` in React, on native `<video>` + `requestVideoFrameCallback`. Mobile is a vertical swipe feed; desktop is a grid with batch approve and a synced side-by-side compare | Frame.io's API is good but splits decisions away from our gates, budget and MCP. The open-source tools are Svelte/Rust or very young, and not React components |
| Orchestration | **Harden our own MySQL leased queue** into one generic `jobs` table (heartbeats, backoff, `SKIP LOCKED`, fan-out counters). Runner-up: Temporal Cloud | Our gates are already rows, not waiting code, so the main thing a durable-execution engine sells is not needed at our volume. Every alternative adds a second source of truth, and most need Postgres |
| Compute | Split into **studio-api** (bot, HTTP, MCP, review room), **studio-worker** (stations, agent runs, provider polling) and **studio-render** (ffmpeg + chrome-headless-shell, replicas). GPU stays on **Modal** | Railway bills used CPU, not reserved, so the split costs little. HyperFrames renders cost cents in CPU; RAM and wall time are the real limits |
| Storage | One R2 bucket, lifecycle rules by prefix: raw Standard 30 days, Infrequent Access to day 90, then delete (originals stay in Rye's iCloud Photos) or move to S3 Glacier Deep Archive | At 2 TB/month raw, steady-state R2 is about $55 to $90/month, not the $5 the 2026-11-08 money table assumed |
| Observability | Sentry Developer (free), Langfuse Cloud Hobby (free) via OpenTelemetry, and our own `/costs` page built on `spend_ledger` | The ledger is already the source of truth for money |
| Claude control | Our own remote MCP server on studio-api, Streamable HTTP, OAuth 2.1 with CIMD + DCR, PKCE S256, one allowed identity | Claude's current connector rules are now documented first-hand (section 7) |
| Monthly infra | About **$95 to $230** at 1 to 3 TB/month of raw footage (section 9) | Storage and egress dominate. CPU is a rounding error |

---

## 1. Intake beyond Telegram

### 1.1 Why Telegram can't be the main door at this scale

- The bot runs Telegram's own Bot API server for files up to 2 GB (`Dockerfile`, stage 2). iPhone clips of 1 to 4 GB break that limit.
- Each file Telegram hands us lands on Railway's disk, and then our app uploads it to R2. Railway bills only outbound traffic: "Network egress: $0.05/GB" ([Railway plans](https://docs.railway.com/pricing/plans)). A Railway community answer says inbound is free ([station.railway.com](https://station.railway.com/questions/question-regard-network-egress-public-0f338b37)). So 1 to 3 TB a month through the bot costs **$50 to $150 a month** in egress alone.
- Railway's own buckets don't avoid this: "uploads from a Railway service count as service egress" ([Railway bucket billing](https://docs.railway.com/storage-buckets/billing)).
- A browser that uploads straight to R2 never touches Railway. R2 has no egress or ingress fees ([R2 pricing](https://developers.cloudflare.com/r2/pricing/), page updated 2026-10-30).

### 1.2 Resumable browser uploads straight to R2

**Facts that shape the design:**

| Fact | Value | Source |
|---|---|---|
| R2 multipart part size | 5 MiB min (not the last part), 5 GiB max, all parts but the last **equal size** | [R2 multipart](https://developers.cloudflare.com/r2/objects/multipart-objects/) |
| Max parts / max object | 10,000 parts, 5 TiB | same |
| Incomplete multipart uploads | auto-aborted after **7 days** by default; changeable with a lifecycle rule | same |
| Presigned URL expiry | 1 s to 7 days | [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) |
| Presigned URLs and custom domains | **Only the S3 API domain**; "cannot be used with custom domains" | same |
| Presigned operations listed | GET, HEAD, PUT, DELETE. The page doesn't mention `UploadPart` (**UNCONFIRMED** on that page; widely used, verify with one test) | same |
| CORS | Required for browser use; set per bucket | same |
| Uppy | Major version 6. `@uppy/aws-s3` switches to multipart over 100 MiB by default; `getChunkSize`; `signRequest` signs create/part/list/complete/abort; resume uses ListParts | [Uppy AWS S3 docs](https://uppy.io/docs/aws-s3/) |
| Uppy CORS gotcha | `ExposeHeaders` must include `ETag`, or multipart can't complete; allow `GET` and `DELETE` for list and abort | same |
| Uppy concurrency | `limit` (default 6) files in parallel; parts of one file go one after another | same |

**tus vs S3 multipart.** tus needs a tus server (tusd) between the phone and R2. On Railway, that server's writes to R2 are egress again. S3 multipart with presigned part URLs gives the same resumability with no server in the byte path. **Use S3 multipart.**

**Design:**

1. The phone asks studio-api for `createMultipartUpload` (key `inbox/{order_id}/{file_ulid}.mov`), then for presigned `UploadPart` URLs in batches, with 15 minute expiry.
2. Part size: **64 MiB** fixed (a 4 GB clip is 64 parts; the max object at that size is 640 GB). Fewer parts means fewer signatures; a failed part costs at most 64 MiB of mobile data.
3. studio-api records `upload_id`, key, size, name, `lastModified` and the completed part ETags in MySQL. If the tab dies, Rye re-picks the same file; we match on name + size + lastModified, call ListParts, and skip finished parts. This doesn't rely on the browser keeping the file.
4. On `CompleteMultipartUpload`, the server writes an `uploads` row and queues the existing capture/transcribe stations. Station 01 stays the only writer of `uploads` status (via `shared/status.ts`).
5. A lifecycle rule aborts stale multipart uploads after 2 days instead of 7.

**iPhone realities (test on a real phone before trusting any of this):**

- **Locking the phone stops uploads.** A 2018 WebKit change stopped keeping page loads alive on screen lock ([WebKit bug 185333](https://bugs.webkit.org/show_bug.cgi?id=185333)), and users report uploads halting on lock ([Nextcloud forum](https://help.nextcloud.com/t/ios-client-background-upload-not-working/65294.md)). No Apple statement found. Mitigations: the Screen Wake Lock API, supported in Safari since 16.4 and in home-screen web apps since iOS 18.4 ([caniuse](https://caniuse.com/mdn-api_wakelock); [progressier](https://progressier.com/pwa-capabilities/screen-wake-lock)), plus a clear "keep this open" banner and the resume-by-fingerprint step above.
- **A possible 2026 Safari regression.** WebKit bug 319396 reports Safari 26.5.2 sometimes sending a file POST with an empty body (3.42% of attempts in the reporter's telemetry) ([WebKit bug 319396](https://bugs.webkit.org/show_bug.cgi?id=319396)). Unconfirmed by Apple. Multipart helps here: we check each part's ETag and the final object size against the file size before marking the upload done.
- **What Safari hands the page.** A 2020 Apple forum report says that since iOS 13.6.1 the page gets the original HEVC QuickTime file, not an H.264 copy ([Apple forums](https://developer.apple.com/forums/thread/658708)). **UNCONFIRMED** for iOS 26/27. Our ffmpeg 7.1 decodes HEVC either way.
- **iCloud "Optimize Storage".** If originals live only in iCloud, the picker downloads them first, and large clips sit at "Preparing". Expected behavior; not separately sourced.
- **If web uploads prove flaky:** the only way to survive a screen lock is a native app with a background `URLSession` ([Apple docs](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/background(withidentifier:))). That's a later option, not the plan.

### 1.3 The "drop 6 videos plus a prompt" UX on a phone

One screen, top to bottom, built as an installable home-screen web app:

1. **Lane chips** (DU, SEEDS, Regen, Amora, +). Last-used lane is preselected.
2. **"Add videos"**: opens the Photos picker, multi-select. **Uploads start the moment files are picked**, three files at a time, before Rye types anything. Each file shows a thumbnail, a size, and a progress ring.
3. **Brief**: a large hold-to-record button (voice note) and a text box under it. Recording uses `MediaRecorder`: Safari writes `audio/mp4` (AAC) since iOS 14.5, and WebM/Opus since iOS 18.4 ([WebKit MediaRecorder](https://webkit.org/blog/11353/mediarecorder-api/); [addpipe](https://blog.addpipe.com/record-high-quality-audio-in-safari-with-alac-and-pcm-support-via-mediarecorder/)). Feature-detect with `isTypeSupported`. The note uploads to R2 like any file and goes through 02-transcribe.
4. **Optional quick toggles**: "shorts", "long-form", "carousel stills", "rush". Defaults come from the lane bible.
5. **Send**. The order is a `production_orders` row from the first file (`draft`); it becomes `submitted` once every upload is complete and a brief exists. Rye can close the page after Send only once the bar says "All safe in the Studio".
6. **Confirmation in Telegram**, in the lane's topic: "6 videos, 14.2 GB, brief: '...'. Planned: 38 deliverables, est. $X. [Approve plan] [Edit] [Kill]". This is a new **G0 Order plan** gate, the cheapest place to stop an order.

**Getting to the page without a password:** a `/drop` command (or a menu button) in the bot sends a one-time link valid for 10 minutes; the page then sets a long-lived session cookie, and a passkey can be added later. A Telegram Mini App is an alternative entry point: it can open from the menu button and its `initData` is verified with an HMAC of the bot token ([Telegram Mini Apps](https://core.telegram.org/bots/webapps), newest entry Bot API 10.1, 2026-06-11). The Mini Apps page does not describe file uploads, so the drop page itself should stay a normal Safari page. **UNCONFIRMED** whether file pickers work reliably inside the Telegram webview.

### 1.4 Other doors

| Door | How | Cost and caveats | Verdict |
|---|---|---|---|
| **Google Drive folder** (one per lane: `Studio Inbox/SEEDS`, ...) | Extend the existing `stations/01-capture/drive.ts` poller: `changes.list` with a saved page token every 1 to 2 minutes. Push is possible: `changes.watch` channels last at most 1 week, `files.watch` 1 day, default 1 hour, and notifications carry no metadata ([Drive push](https://developers.google.com/workspace/drive/api/guides/push)) | Drive to R2 passes through Railway, so egress applies ($0.05/GB) | **Yes**, as the door for laptops, collaborators and Riverside. Polling is simpler than renewing channels |
| **Dropbox folder** | Webhook, then `list_folder/continue` with the stored cursor, paging until `has_more` is false ([Dropbox webhooks](https://www.dropbox.com/developers/reference/webhooks)) | Same egress note | Later, only if a collaborator lives in Dropbox |
| **iCloud shared album** | No public API found. Albums made in iOS 26 or earlier deliver video "at up to 720p" and cap clips at 15 minutes; albums made in iOS 27+ store originals at full resolution, but no documented download API ([Apple, Shared Albums limits](https://support.apple.com/en-us/148868), published 2026-09-14) | Scraping undocumented endpoints would break without notice | **No** |
| **Riverside** | Riverside's API needs a Business plan; Download File answers with a 301 to a signed URL ([Riverside API](https://docs.riverside.fm/endpoints-reference/v3/download-file.md)). Without Business: Riverside can send an export to Google Drive in one click, into a Riverside folder ([Riverside help](https://support.riverside.com/hc/en-us/articles/37481423987741-Add-your-export-to-Google-Drive)). Its Dropbox integration ended in August 2024 ([Riverside help](https://support.riverside.com/hc/en-us/articles/20808635297821-Can-I-export-my-recordings-directly-to-Dropbox)) | Pasting a Riverside share link won't work without the API | **Yes, via Drive**: point the lane's Drive watcher at the Riverside export folder |
| **Voice-note briefs** | Telegram voice notes (already supported) and the drop page recorder | Safari `audio/mp4` blobs have tripped some transcription APIs ([OpenAI forum](https://community.openai.com/t/whisper-problem-with-audio-mp4-blobs-from-safari/322252)); Deepgram accepts AAC, but test it | **Yes** |

---

## 2. A review room

### 2.1 Options

| | Frame.io V4 | Open source (Clapshot, FreeFrame) | Our own page |
|---|---|---|---|
| Price | Free 2 GB; Pro $15/member/month (2 TB); Team $25 ([Frame.io pricing](https://frame.io/pricing)) | $0 + hosting | $0 + a few days of build |
| Frame-accurate comments | Yes. API comment has `timestamp` (timecode string or integer), `duration` in frames, `annotation` as stringified JSON geometry ([create comment](https://developer.frame.io/platform/v4/api-reference/comments/create.md)) | Clapshot: frame stepping, drawings, timeline pins ([Clapshot](https://github.com/elonen/clapshot)). FreeFrame claims frame-accurate comments ([listing](https://awesome.ecosyste.ms/projects/github.com%2Fkitze%2Ffreeframe-selfhost)) | Yes, we control the encode (CFR) |
| Variants side by side | Version stacks API ([version stacks](https://developer.frame.io/platform/v4/api-reference/version-stacks/list.md)) | Clapshot: version sets | Yes, built for our `variant_group` |
| Batch approve | Not an API concept; you'd map statuses by hand | No | Yes, one tap per order |
| Mobile | Strong native apps | Clapshot: "Mobile/iOS/iPad support is limited" | Built mobile-first |
| Ties to our gates, budget, lessons, MCP | Webhooks for comment events ([V4 webhooks](https://developer.frame.io/platform/v4/docs/guides/webhooks.md)); we'd mirror every decision back | Separate DB; Clapshot uses SQLite and a Rust daemon | Native: the page calls the same `decideGate()` as Telegram and MCP |
| Getting media in | Remote upload from URL exists ([remote upload](https://developer.frame.io/platform/v4/api-reference/files/create-remote-upload.md)), so R2 presigned URLs work with no egress | Copy files in | Already in R2 |
| Auth and API limits | Adobe Developer Console OAuth; server-to-server only for accounts in the Adobe Admin Console ([auth overview](https://developer.frame.io/platform/v4/docs/guides/authentication/overview.md)); comments API 100 calls/min per user; media links expire within 24 h ([FAQ](https://developer.frame.io/platform/v4/docs/resources/faq.md)) | Reverse-proxy auth (Clapshot) | Ours |
| License / stack | SaaS | Clapshot GPL-2.0, Rust + Svelte; FreeFrame MIT, TypeScript, young (about 200 stars per [Trendshift](https://trendshift.io/repositories/81505)) | Ours, React like the site |

**Recommendation: build our own.** Frame.io would be a fine viewer, but every decision would live in two places, batch approve would be manual, and the MCP and budget gates would need a sync layer. Neither open-source tool is a React component library. Use Clapshot and FreeFrame as UI references, not dependencies. If an outside client ever needs a polished review link, a Frame.io Pro seat ($15) with remote upload from R2 is a cheap add-on later.

### 2.2 What to build

**Pages:**

| View | Device | What it does |
|---|---|---|
| **Feed** | Phone | Vertical swipe, one deliverable per screen, autoplay muted with captions, the QC summary as a chip. Swipe right = approve, swipe left = redo (a voice or text note), long-press = comment at the current frame. 9:16 deliverables fill the screen |
| **Order board** | Desktop/tablet | Grid: rows are lanes/platforms, columns are variants. Filters: "needs me", "QC flagged", "kayfabe flagged". Keyboard: J/K/L, `,`/`.` frame step, A approve, R redo, X kill |
| **Compare** | Both | 2 to 4 variants in sync on one clock. Pick one and the others are marked rejected (takes are never deleted) |
| **Player** | Both | Frame step, in/out range comments, a box or arrow drawn on the frame, threaded notes, version switcher |
| **Batch** | Both | "Approve all that passed QC with no flags" with a count and the total spend it unlocks. One confirmation, one gate decision per deliverable, written in one transaction |

**Frame accuracy, done cheaply because we own the encode:**

- Review proxies: H.264, **constant frame rate**, keyframe every 1 s (`-g` = fps), `+faststart`, long edge 1280 for phones, plus a poster and a sprite sheet with a WebVTT thumbnail track for scrubbing. Encoded by studio-render; stored under `projects/{id}/review/`.
- Frame index = `round(mediaTime * fps)` from `requestVideoFrameCallback`. `mediaTime` comes from the frame's presentation timestamp, while `currentTime` can follow the audio clock ([web.dev](https://web.dev/articles/requestvideoframecallback-rvfc)). Seek to `(frame + 0.5) / fps` to land inside the frame. Round on iOS: WebKit reports float imprecision in `mediaTime` ([WebKit bug 260798](https://bugs.webkit.org/show_bug.cgi?id=260798)), and some MP4 encoders don't start at 0 ([ffmpeg ticket 10380](https://fftrac-bg.ffmpeg.org/ticket/10380)).
- An optional burned-in frame counter on the proxy (ffmpeg `drawtext`), as ground truth when a note says "frame 412".
- Comments store `deliverable_id`, `version`, `frame_in`, `frame_out`, `fps`, optional `shape_json`, `text`, `author`. A redo note becomes structured input for the same Redo path Telegram uses, with shot or clip IDs resolved from the EDL.

**Player library:** native `<video>` plus a small set of our own hooks is enough. If we want ready-made controls, Video.js v10 is the merged successor of Video.js, Plyr, Vidstack and Media Chrome, with an 18 kB React build ([Mux, 2026-03-10](https://www.mux.com/blog/video-js-v10-beta-hello-world-again)); its stable date is **UNCONFIRMED** (beta.24 on 2026-05-19 per the [changelog](https://videojs.org/changelog/10.0.0-beta.24.md)). `@vidstack/player-react` is deprecated in favor of `@vidstack/react` ([npm](https://www.npmjs.com/package/%40vidstack%2Fplayer-react)).

**Where it lives:** served by studio-api at `studio.multiplayer.earth` (a Railway custom domain). It's a small Vite + React 19 app inside `divine-union-studio/`, styled like the site. CLAUDE.md forbids imports from outside the folder, so copy the few shadcn components it needs. Media loads from R2 presigned GET URLs (the S3 API domain, since custom domains can't carry presigned URLs), minted per page load with a few hours of expiry, after an access check.

**Telegram's new role:** one card per order ("38 ready, 31 passed QC, 2 flagged. [Open review room] [Approve the 31]"), plus the G1 to G6 gates that are single decisions. Per-deliverable cards stop.

---

## 3. Workflow orchestration

### 3.1 Our rules and our volume

- Stations share state only through a JSON contract; gates are DB rows; agent runs have `maxTurns`/`maxBudgetUsd` caps (CLAUDE.md; `agentic-filmmaking.md` 7.2).
- Waits are long: provider jobs run minutes to hours, human gates run hours to days.
- Volume: about 8 orders a month, 40 deliverables each, roughly 5 to 10 steps per deliverable plus provider polls. That's about **10,000 to 30,000 steps a month**, tiny for every engine below.

### 3.2 Comparison

| | Model | Where it runs | Needs | Human wait | Price at our volume | Fit with our rules | Migration cost |
|---|---|---|---|---|---|---|---|
| **Our MySQL queue, hardened** | Rows + leases | Our services | MySQL (have it) | Gate rows; decision enqueues the next job | $0 | Native | **3 to 5 days** |
| **Temporal Cloud** | Durable workflow code (deterministic replay) | Cloud server; our workers dial out over gRPC | Temporal SDK | Signals; timers | Pay-as-you-go, $0 base; actions $50/M for the first 5M; $150 credit for 90 days; support billed at 10% of usage ([Temporal pricing](https://temporal.io/pricing)). Every activity start, retry, timer and signal is an action. ~50k actions ≈ $2.50 | Workflow state becomes a second source of truth next to gate rows | 8 to 12 days |
| Temporal self-hosted | same | Railway | MySQL 8.0.17+ works for persistence and visibility (`mysql8` plugin) ([Temporal docs](https://docs.temporal.io/self-hosted-guide/visibility/mysql)) | same | Several services to run | same | 10 to 15 days + ops |
| **Inngest** | Step functions, memoized over HTTP | Inngest Cloud calls our HTTP endpoint | Public endpoint | `step.waitForEvent` (7- and 30-day examples; no stated max ([docs](https://www.inngest.com/docs/reference/functions/step-wait-for-event))) | Free 50k executions, 5 concurrent steps, 30-day max run; Pro from $99 ([pricing](https://www.inngest.com/pricing)) | Long renders inside a step hold a request; state lives in Inngest | 6 to 10 days |
| Inngest self-hosted | same | Single binary; SQLite default, Postgres since 2025-01, in-memory Redis ([self-hosting](https://www.inngest.com/docs/self-hosting.md)) | | | $0 + RAM | | +2 days |
| **Trigger.dev v4** | Tasks run on Trigger's machines | Trigger Cloud | ffmpeg/Chrome build extensions | Waitpoint tokens: `wait.createToken`, `wait.forToken`, completable by HTTP POST ([docs](https://trigger.dev/docs/wait-for-token)); waits over 5 s are not billed | Hobby $10, Pro $50; large-1x (4 vCPU, 8 GB) $0.00034/s ([pricing](https://trigger.dev/pricing)), about **5x Railway's** price for the same box (see 4.1) | Moves compute off Railway; state in Trigger | 6 to 10 days |
| Trigger.dev self-hosted | same | Needs Docker socket for task containers; a Railway template says Railway blocks it ([template](https://railway.com/deploy/triggerdev)); webapp 3+ vCPU/6+ GB ([docs](https://trigger.dev/docs/self-hosting/docker)) | Postgres, Redis, ClickHouse, registry | | | | Not on Railway |
| **Hatchet** | Durable tasks | Cloud or self-host | **Postgres** (self-host); RabbitMQ optional; "Lite" single image ([self-hosting](https://docs.hatchet.run/self-hosting)) | Durable events | Cloud free 2,000 runs/day without a card; MIT ([pricing](https://hatchet.run/pricing)) | Second DB | 6 to 9 days |
| **Restate** | Journaled handlers | Cloud or own server | Its own server | Awakeables (not re-verified) | Cloud free 100k actions ([pricing](https://www.restate.dev/pricing)) | License reported as BSL 1.1 ([startupik](https://startupik.com/?p=33985), **UNCONFIRMED**) | 7 to 10 days |
| **DBOS Transact** | Library; checkpoints in your DB | In-process | **Postgres only**; no MySQL support found ([DBOS v2 TS](https://dbos.dev/blog/dbos-transact-v2-typescript)) | `recv`/events | OSS free; Pro $99 for Conductor ([pricing](https://www.dbos.dev/pricing)) | Closest in spirit (state in our DB), but our DB is MySQL | 5 to 8 days + a Postgres service, or a MySQL to Postgres move |

### 3.3 Recommendation: harden our own queue

The thing these engines sell is code that can wait for days and resume. We already decided gates are rows and agents are short bounded runs, so nothing in our system waits in memory. What we lack is the boring parts: a generic job table, heartbeats, backoff, dead letters, fan-in, and a view of what's stuck. That's a few days of work on the table we own, and it keeps one source of truth.

**What to build (`shared/jobs.ts`, replacing the per-table claim functions over time):**

```
jobs  id, kind, subject_ref (order/deliverable/shot/take id), lane, status
      (queued|running|waiting_external|done|failed|dead), priority, attempts,
      max_attempts, run_after, lease_until, lease_token, heartbeat_at,
      worker_role (worker|render), idempotency_key (unique), parent_id,
      pending_children, payload_json, result_ref (R2 key or row id), error,
      created_at, updated_at
```

- **Claim** with `SELECT ... FOR UPDATE SKIP LOCKED` (MySQL 8.0.1+) inside a short transaction, then set the lease. The manual calls out queue tables as the use case ([MySQL locking reads](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html)). Filter by `worker_role`, so render jobs only go to studio-render.
- **Heartbeat** every 30 s for long jobs; the lease is renewed only while the heartbeat moves. A crash or redeploy frees the job within one lease window, as today.
- **External jobs** (fal, Replicate, Modal) never block a worker: submit, store the provider job ID, set `status=waiting_external` and `run_after=now+poll_interval`, with poll intervals that back off from 15 s to 5 minutes. Webhooks from providers just set `run_after=now`.
- **Fan-out/fan-in**: a parent job ("render all deliverables for order 12") creates children and sets `pending_children`; each child decrements it in the same transaction that marks it done; the last one enqueues the parent's next step.
- **Retries**: exponential backoff with jitter; `max_attempts` per kind; after the last attempt, `dead` and a Telegram message in the Studio topic.
- **Idempotency**: `idempotency_key` is unique, for example `render:{deliverable_id}:{recipe_hash}`, so a double tap or a retry never pays twice. This extends the `recipe_hash` cache rule.
- **Gates**: unchanged. `decideGate()` writes the decision with the optimistic `version` check and enqueues the follow-on job in the same transaction.
- **Visibility**: a `/jobs` page in the review room (queued, running, stuck, dead, by kind) and `/check` in Telegram.

**When to move to Temporal Cloud instead:** more than a few people operating it, steps in the hundreds of thousands a month, or we catch ourselves building replay, versioning or a workflow UI. At that point, the cost is 8 to 12 days: stations become activities, each order becomes a workflow, and gate rows stay as the record while signals wake the workflow.

---

## 4. Compute

### 4.1 Railway (Pro)

| Item | Value | Source |
|---|---|---|
| Subscription | $20/month, includes $20 of usage | [Railway plans](https://docs.railway.com/pricing/plans) |
| CPU | $20/vCPU-month ($0.000463/vCPU-minute) | same |
| Memory | $10/GB-month ($0.000231/GB-minute) | same |
| Egress | $0.05/GB; ingress free per a community answer | same; [station.railway.com](https://station.railway.com/questions/question-regard-network-egress-public-0f338b37) |
| Private networking | free between services | [station.railway.com](https://station.railway.com/questions/traffic-between-services-b5b1f7dd) (community) |
| Volume storage | $0.15/GB-month; up to 1 TB per volume | [Railway plans](https://docs.railway.com/pricing/plans) |
| Volume rules | **one volume per service; services with a volume can't have replicas**; Pro allows 20 volumes per project | [Railway volumes](https://docs.railway.com/volumes/reference) |
| Ephemeral disk | 100 GB per service | [Railway plans](https://docs.railway.com/pricing/plans) |
| Per replica | **24 vCPU / 24 GB** on Pro | [Railway scaling](https://docs.railway.com/deployments/scaling) |
| Per service | 42 replicas; 1,000 vCPU / 1 TB including replicas | [Railway plans](https://docs.railway.com/pricing/plans). An autoscaling guide says 50 total across regions ([guide](https://docs.railway.com/guides/autoscale-horizontally)); conflict |
| Scaling | vertical to the limit automatically, billed on use; **horizontal replicas are set by hand** (no queue-depth autoscaling) | [Railway scaling](https://docs.railway.com/deployments/scaling) |
| Buckets | $0.015/GB-month, free ops, free bucket egress; service uploads still count as egress | [Railway buckets billing](https://docs.railway.com/storage-buckets/billing) |
| GPUs | none; the CEO said on 2026-05-20 "We will not do GPUs now" | [station.railway.com](https://station.railway.com/community/where-railway-is-and-where-it-s-going-7e26f044) |
| Secrets | sealed variables can't be unsealed, aren't shown in the CLI, and aren't copied to new environments; shared variables per project/environment | [Railway variables](https://docs.railway.com/variables) |

**Per second:** a vCPU-second is $0.00000772 and a GB-second is $0.00000386. A 4 vCPU / 8 GB box running flat out is about **$0.22 an hour** on Railway, against $1.22 an hour for Trigger.dev's large-1x.

### 4.2 HyperFrames and headless Chrome renders

From our own 2026-10-15 measurements (`hyperframes.md` section 3, laptop proxy, so treat as estimates):

| Metric | Value |
|---|---|
| CPU per output second, 1080x1920 video composition | ~15 to 20 CPU-s |
| Graphics over a solid background | 60 to 90 CPU-s per 15 s |
| Overlay-only transparent PNG render | ~36 CPU-s per 15 s |
| Peak RAM per worker | 1.4 to 1.5 GB (source budgets 1,536 MB per worker) |
| Auto worker count | `floor(RAM * 0.5 / 1.5 GB)`, 2.5 cores per worker |
| Under 4 GB RAM | low-memory mode, the slow screenshot path |
| Chrome flags it already sets | `--no-sandbox --disable-dev-shm-usage --no-zygote` |
| Image add-on | ~0.5 to 0.6 GB lean (chrome-headless-shell + libs + our fonts) |

**What that costs at studio scale.** One order of 40 deliverables averaging 45 s is 1,800 output seconds, or about 36,000 CPU-s: **$0.28 of CPU**. Eight orders a month are about $2.25. The real limits are RAM (1.5 GB per worker) and wall time: 36,000 CPU-s on 16 busy vCPUs is about 38 minutes. A render replica capped at 16 vCPU / 16 GB runs 5 HyperFrames workers at once with room for ffmpeg. Two replicas halve the wall time, at the same CPU cost.

Use the hybrid path whenever it fits: HyperFrames renders only the overlay (titles, captions, lower thirds) as transparent frames and ffmpeg composites it over the cut. Our measurement showed roughly 4x less CPU than a full HyperFrames render.

### 4.3 GPU serverless for open models

Per-second prices as listed on 2026-11-17 (RunPod and Beam publish hourly; per-second is my division):

| GPU | Modal ([pricing](https://modal.com/pricing)) | RunPod serverless ([pricing](https://www.runpod.io/pricing)) | Beam ([pricing](https://www.beam.cloud/pricing)) | fal serverless ([pricing](https://fal.ai/pricing)) | Replicate ([pricing](https://replicate.com/pricing)) |
|---|---|---|---|---|---|
| T4 16 GB | $0.000164 | (16 GB class $0.58/h ≈ $0.000161) | n/l | n/l | $0.000225 |
| L4 24 GB | $0.000222 | $0.75/h ≈ $0.000208 | n/l | n/l | n/l |
| RTX 4090 24 GB | n/l | $1.34/h ≈ $0.000372 | $0.69/h ≈ $0.000192 | n/l | n/l |
| A10 24 GB | $0.000306 | n/l | n/l | n/l | n/l |
| L40S 48 GB | $0.000542 | $1.89/h ≈ $0.000525 | n/l | n/l | $0.000975 |
| A100 80 GB | $0.000694 | $2.99/h ≈ $0.000831 | n/l | n/l | $0.001400 |
| H100 80 GB | $0.001097 | $5.89/h ≈ $0.001636 | n/l | $0.00125 list, "as low as" $0.000692 | $0.001525 |
| RTX PRO 6000 96 GB | n/l | $3.69/h ≈ $0.001025 | n/l | $0.001111 list | n/l |
| Free allowance | Starter: $30/month credits | none | Developer $20/month includes $20 | none | none |
| What's billed | per second; CPU $0.0000131/core-s and RAM $0.00000222/GiB-s extra | per second incl. cold start; active workers ~30% cheaper ([RunPod](https://www.runpod.io/serverless)) | per ms of code run; not image pull | SETUP, IDLE, RUNNING, DRAINING; not PENDING or image pull; no charge on 5xx | private deployments bill setup + idle + run; public models bill run time only |
| Cold start (claims) | ~1 s container boot; a Parakeet function went from ~20 s to ~2 s with GPU memory snapshots ([Modal blog, 2025-07-30](https://modal.com/blog/gpu-mem-snapshots)) | FlashBoot keeps worker state for faster revival, on by default ([docs](https://docs.runpod.io/serverless/endpoints/endpoint-configurations)); "sub-200ms" is marketing | not stated | not stated | a third party cites 60 s+ for cold public models ([morphllm](https://www.morphllm.com/comparisons/replicate-vs-modal)) |

n/l = not listed on that page.

**Recommendation: stay on Modal** (as `compute-cost.md` chose in September). Our open-model jobs (WhisperX, pyannote, Demucs, Resemble Enhance, active-speaker detection) fit in the $30 monthly credit. Pass R2 presigned GET URLs in and presigned PUT URLs out, so no video touches Railway. RunPod is the fallback when we need a 4090 or cheaper L4 hours. For open **video** models (Wan, LTX), prefer fal's or Replicate's hosted per-output prices over running our own H100s: our volume is too low to keep a big GPU warm.

### 4.4 Splitting the Studio

| Service | Runs | Size limit (bill is on use) | Replicas | Notes |
|---|---|---|---|---|
| **studio-api** | grammY bot, Telegram Bot API server, HTTP API (drop page, review room, presign), MCP server, OAuth, webhooks from providers | 2 vCPU / 2 GB | **1** (the Bot API server and long polling must be single) | Owns the bot token (CLAUDE.md: never use it anywhere else). Ephemeral disk for Bot API files |
| **studio-worker** | stations 01 to 05 and F1 to F12 orchestration, Agent SDK runs, provider submit/poll, Deepgram, light ffprobe | 4 vCPU / 4 GB | 1, then 2 | Holds the Anthropic and provider keys; no bot token |
| **studio-render** | ffmpeg cuts, proxies, HyperFrames, mezzanine transcodes | 16 vCPU / 16 GB | 1 to 3 by hand | Image adds chrome-headless-shell. Holds only R2 keys and the DB URL |
| MySQL | as today | as today | 1 | |
| multiplayer.earth | unchanged, separate service | | | |

One repo, one multi-target Dockerfile (`--target api|worker|render`) or one image with `ROLE` picking the start command. A redeploy of studio-api (UI changes) no longer kills a 40-minute render.

---

## 5. Storage and cost

### 5.1 R2 prices and rules

| Item | Standard | Infrequent Access | Source |
|---|---|---|---|
| Storage | $0.015/GB-month | $0.01/GB-month | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) (updated 2026-10-30) |
| Class A (PUT, UploadPart, List, lifecycle transition) | $4.50/M | $9.00/M | same |
| Class B (GET, HEAD) | $0.36/M | $0.90/M | same |
| Retrieval | none | $0.01/GB | same |
| Minimum duration | none | 30 days | same |
| Free tier | 10 GB-month, 1M A, 10M B | none | same |
| Egress (to Rye, providers, Modal, anyone) | free | free | same |
| Colder class | **none** | | same |
| Lifecycle | delete after N days or on a date; transition to IA after N days; abort multipart; prefix filters; 1,000 rules per bucket; applied within about 24 h | | [R2 lifecycles](https://developers.cloudflare.com/r2/buckets/object-lifecycles/) |

**Colder options outside R2:** S3 Glacier Deep Archive is about $0.00099/GB-month ($1/TB) with a 180-day minimum and 12 to 48 hour restores, per third-party summaries ([cloudburn](https://cloudburn.io/blog/amazon-s3-pricing); **UNCONFIRMED** on AWS's page). Backblaze B2 is $6.95/TB-month since 2026-05-01 ([Backblaze](https://www.backblaze.com/cloud-storage/pricing); [Upstash](https://upstash.com/blog/backblaze-b2-pricing-explained-2026)). Moving out of R2 is free on the R2 side.

### 5.2 Volume model

iPhone footage runs very roughly 170 MB/min at 4K30 HEVC and 400 MB/min at 4K60 (figures from the iPhone's own camera settings, **UNCONFIRMED** on the web). So 1 to 3 TB a month is about **40 to 290 hours of footage**, which also drives transcription cost (outside this track). Renders and proxies are assumed at about 15% of raw bytes.

### 5.3 Lifecycle policy (prefixes)

| Prefix | Rule | Why |
|---|---|---|
| `inbox/` (multipart in flight) | abort incomplete uploads after 2 days | |
| `raw/{lane}/{order}/` (originals) | **IA at 30 days; delete at 90 days.** Optionally copy to Deep Archive before delete | Rye's originals also live in iCloud Photos. Raw is needed during production, rarely after |
| `mezz/` (1080p CFR mezzanine of each original, made at intake) | IA at 30 days; keep | The library and later re-cuts use this, not the 4K original |
| `projects/{id}/review/` (proxies, sprites) | delete 30 days after the order is closed (app-driven delete, or a date rule) | Rebuildable |
| `projects/{id}/final/` (published masters) | IA at 90 days; keep | |
| `projects/{id}/takes/` (AI generations) | IA at 60 days; keep | Takes are never deleted (data model rule); they're small |

### 5.4 Steady-state R2 bill (month 3, before the mezzanine pile grows)

| Raw per month | Policy above (30 d Standard, IA to 90 d) | Lean (14 d Standard, IA to 45 d) |
|---|---|---|
| 1 TB | ~$45 | ~$27 |
| 2 TB | ~$90 | ~$54 |
| 3 TB | ~$135 | ~$81 |

Math for 2 TB, policy above: raw Standard 2 TB x $15 = $30; raw IA 4 TB x $10 = $40; renders in Standard ~0.9 TB = $13.50; mezzanine and the rest ~$6. Each year the kept mezzanine and finals add roughly 0.3 TB per TB of monthly raw, about $3 a month per year per TB in IA. Deep Archive, if used, adds about $1 per TB kept.

Operations are noise: a 4 GB clip in 64 MiB parts is about 66 Class A ops.

**Flag for the money plan:** `docs/plans/2026-11-08-film-studio.md` section 10 budgets R2 at $2 to $5 a month. At 1 to 3 TB of raw a month the honest line is **$27 to $135**, set by how long raw stays.

### 5.5 Egress to providers

- R2 to fal, Replicate, Runway, Modal, Deepgram: free, via presigned GET URLs (7-day max expiry).
- Railway to R2 (any upload from our services): $0.05/GB. Renders and proxies at ~0.3 TB a month are about $15; mezzanine transcodes add ~$15 at 2 TB raw. Keep raw intake off this path.

---

## 6. Observability and safety

### 6.1 Tools

| Need | Pick | Price | Source | Notes |
|---|---|---|---|---|
| Errors, crons | **Sentry Developer** | $0: 1 user, 5k errors, 5M spans, 1 cron monitor; Team $29 for more users | [Sentry pricing](https://sentry.io/pricing/) | One project per service; a cron monitor on the worker heartbeat |
| Agent traces | **Langfuse Cloud Hobby** | $0: 50k units, 30 days; Core $29 for 100k units and 90 days | [Langfuse pricing](https://langfuse.com/pricing) | TypeScript: OpenInference `ClaudeAgentSDKInstrumentation` + `LangfuseSpanProcessor` on the OTel Node SDK ([Langfuse guide](https://langfuse.com/integrations/frameworks/claude-agent-sdk-js)). Self-host needs Postgres, ClickHouse (2 CPU/8 GiB), Redis and S3 ([sizing](https://langfuse.com/self-hosting/configuration/scaling)), so don't self-host |
| Cost | **our own `/costs` page** | $0 | | Reads `spend_ledger` (source of truth) by lane, project, provider and day; burn against each lane's cap; month-end forecast. Fixed lines (Railway, R2, subscriptions) come from a daily snapshot job. Railway and Cloudflare usage APIs exist, but I didn't verify the exact queries (**UNCONFIRMED**) |
| Alerts | Telegram "Studio" topic | $0 | | 50/80/100% of each lane's cap; any `dead` job; provider balance under a floor; R2 total over a set TB |

### 6.2 Secrets

- Railway **sealed** variables for provider keys, the Anthropic key and the bot token. Sealed values can't be read back from the CLI and don't copy to new environments ([Railway variables](https://docs.railway.com/variables)). A forum thread reports trouble sealing reference variables for connection strings; seal the secret part only ([station.railway.com](https://station.railway.com/questions/sealed-environment-variables-are-behavin-9ea8da1d)).
- **Least privilege per service**: studio-render gets an R2 token scoped to the Studio bucket and the DB URL, nothing else. Only studio-api has the bot token. Only studio-worker has the Anthropic and generation keys.
- Separate R2 tokens per service, so one can be rotated without touching the others.
- MCP and session tokens are stored hashed. Access tokens live 1 hour; refresh tokens 30 days, rotated on use.
- Provider spend caps at the provider (already in the money plan) are the last line if a key leaks.
- Never put a secret in a contract file, an R2 object, a prompt, or a log line. Sentry's data scrubbing on, plus a `beforeSend` that drops headers.

### 6.3 Multi-user, per lane (later)

```
users             id, name, email?, telegram_user_id?, passkey_creds_json, created_at
lane_memberships  user_id, lane, role(owner|producer|contributor|reviewer), invited_by, created_at
audit_log         id, user_id, via(web|telegram|mcp), action, subject_ref, before_json, after_json, at
```

| Role | Can |
|---|---|
| owner (Rye) | everything, all lanes; budgets; publish; lane settings |
| producer | submit orders, decide gates, approve deliverables within the lane's budget |
| contributor (e.g., Amora team) | submit orders and footage to their lane; comment; see their lane's review room |
| reviewer | watch and comment only |

- One function, `can(user, action, lane, subject)`, used by the web app, the bot and MCP alike.
- Every query filters by lane; every presigned URL is minted only after `can()`; R2 keys stay under `raw/{lane}/` and `projects/{id}/`, and a project belongs to one lane.
- A contributor's order stops at G0 until a producer or Rye approves the plan and its cost.
- Telegram: map `telegram_user_id` to a user, and keep one topic per lane in the Studio group.
- An optional outer layer: Cloudflare Access in front of `studio.multiplayer.earth` (free under 50 users ([Cloudflare](https://www.cloudflare.com/teams-access/))). It must **bypass** `/mcp`, `/.well-known/*`, `/authorize`, `/token` and `/register`, because Claude reaches those from Anthropic's cloud.

---

## 7. Remote MCP server for Claude chat

### 7.1 Claude's connector requirements (first-hand, 2026-11-17)

From [Authentication for connectors](https://claude.com/docs/connectors/building/authentication.md) and [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/remote-mcp). These pages replace the secondary sources that `agentic-filmmaking.md` 7.5 had to use.

| Requirement | Detail |
|---|---|
| Reachability | Claude reaches custom connectors from Anthropic's cloud; outbound IPs are `160.79.104.0/21` |
| Plans | Custom connectors by URL work on Free, Pro, Max, Ultra, Team and Enterprise; Free allows one |
| Transport | Streamable HTTP by default; a URL ending in `/sse` selects the older SSE transport |
| Auth types | OAuth with DCR, OAuth with CIMD, Anthropic-held client credentials (directory listings), static request headers (beta, limited orgs), or none. **No `client_credentials` grant** |
| Sign-in trigger | Must answer `401` with `WWW-Authenticate: Bearer resource_metadata="..."`; a header on a `200` is ignored |
| Protected resource metadata (RFC 9728) | `resource` must equal the server URL exactly, path included; Claude uses **only the first** `authorization_servers` entry |
| Authorization server metadata | RFC 8414 or OIDC discovery at `/.well-known/`, reachable from Anthropic's IP range |
| CIMD | Used when AS metadata has `"client_id_metadata_document_supported": true` and `"none"` in `token_endpoint_auth_methods_supported`; otherwise falls back to DCR. The dialog's recommended option is "Use Claude's published identity" (CIMD) |
| PKCE | S256 on every request; advertise `"code_challenge_methods_supported": ["S256"]` |
| Redirect URIs | `https://claude.ai/api/mcp/auth_callback` for web, desktop, mobile and Cowork; Claude Code uses a loopback redirect on any port: match `http://localhost/callback` and `http://127.0.0.1/callback` ignoring the port |
| Scopes | from `scope` in the 401 header, else `scopes_supported`; Claude adds `offline_access` if listed |
| Token endpoint | must accept `application/x-www-form-urlencoded` (`/register` is JSON); `invalid_grant` for dead refresh tokens; rotate refresh tokens for public clients |
| Latency | 10 s for discovery, registration and token endpoints; 30 s for refresh |
| Refresh | on a 401, and proactively up to 5 minutes before expiry |
| Changing auth | can't edit auth settings after adding; remove and re-add |
| Directory listing only | every tool needs a title and `readOnlyHint` or `destructiveHint` ([submission](https://claude.com/docs/connectors/building/submission)); worth doing anyway |

### 7.2 Our server

- **Host:** studio-api, `https://studio.multiplayer.earth/mcp`, behind the same Railway custom domain as the review room, so one origin serves `/mcp`, `/.well-known/oauth-protected-resource`, and the authorization server.
- **SDK:** `@modelcontextprotocol/sdk` v1 has `mcpAuthRouter` (Express) for an in-process OAuth server with PKCE, client registration, tokens and revocation; the v2 beta splits it into packages ([MCP TS SDK docs](https://ts.sdk.modelcontextprotocol.io/v2/api/@modelcontextprotocol/server-legacy/auth/router.html)). A community package says the v1 router must sit at the root path ([mcp-oauth-server](https://github.com/wille/mcp-oauth-server)); **UNCONFIRMED** for current versions. Pin the version when we build it.
- **Our authorization server:** issuer `https://studio.multiplayer.earth`; supports CIMD and DCR; the `/authorize` page requires Rye's session (passkey or a Telegram one-time code) and checks an allowlist of one user ID. Anyone else gets a "not allowed" page, even with a valid Claude account.
- **Hosted alternative:** WorkOS AuthKit supports CIMD and DCR, and third parties say its first 1M MAU are free ([WorkOS docs](https://workos.com/docs/authkit/mcp.md); pricing **UNCONFIRMED** first-hand). For one user, in-process is less moving parts.
- **Tools:** as `agentic-filmmaking.md` 7.5, plus `get_order`, `list_review(order_id, filter)`, `decide_deliverables(ids[], decision, note?)` and `get_costs(month, lane?)`. Read-only first, then decisions. Every tool annotated; every decision written with `decided_via='mcp'` and echoed to Telegram.
- **Results:** links, never bytes. Presigned GET URLs with a few hours of expiry.

---

## 8. Target architecture

```
                     Rye's iPhone / laptop / Claude app
     +--------------+------------------+-------------------+-----------------+
     | Telegram     | studio.multiplayer.earth            | Claude chat      |
     | (bot, gates, | /drop  /review  /costs  /jobs        | (custom connector)|
     |  topics)     |                                      |                  |
     +------+-------+--------+---------------------+-------+---------+-------+
            |                | presign + metadata  |                 | /mcp (OAuth)
            v                v                     |                 v
   +--------------------------------------------------------------------------+
   | studio-api (Railway, 1 replica)                                          |
   |  grammY bot + Telegram Bot API server | HTTP API | review room SPA |     |
   |  MCP server + OAuth AS | provider webhooks | decideGate() | can()        |
   +------+-------------------------+-------------------------------+---------+
          | jobs rows               | gate rows, orders, comments   |
          v                         v                               |
   +-------------+      +------------------------------+            |
   | MySQL       |<---->| studio-worker (1-2 replicas) |            |
   | jobs, gates,|      |  stations 01-05, F0-F12,      |            |
   | ledger,     |      |  Agent SDK runs (capped),     |---> Anthropic API
   | contract    |      |  provider submit/poll         |---> fal / Replicate / Runway
   | mirrors     |      +------------------------------+---> Modal (GPU jobs)
   +------+------+                                      ---> Deepgram, ElevenLabs
          ^             +------------------------------+
          +------------>| studio-render (1-3 replicas) |
                        |  ffmpeg 7.1 + chrome-headless |
                        |  HyperFrames, proxies, mezz   |
                        +---------------+--------------+
                                        | presigned GET/PUT (no Railway egress on reads)
   phone ---- multipart presigned PUT --+--> Cloudflare R2 (one Studio bucket)
   providers/Modal ---- presigned GET --+    raw/ mezz/ projects/ (lifecycle rules)
                                             optional: Deep Archive copy of raw

   Side services: Sentry (errors, crons) | Langfuse Cloud (agent traces via OTel)
   multiplayer.earth site: separate Railway service, unchanged
```

### 8.1 Responsibilities

| Service | Owns | Never does |
|---|---|---|
| studio-api | the bot token, every human surface, auth, presigning, gate decisions, MCP | long CPU work, agent runs |
| studio-worker | station logic, contract reads and writes, agent runs with caps, ledger reservations, provider jobs | serve users, hold the bot token |
| studio-render | deterministic renders from a contract or EDL plus R2 inputs | call paid APIs, decide anything |
| MySQL | jobs, gates, ledger, users and lanes, contract mirrors | store media |
| R2 | every byte of media and every contract file | |
| Modal | GPU jobs, called by the worker with presigned URLs | |

---

## 9. Monthly cost and migration path

### 9.1 Infrastructure bill (excludes Claude, generation, ElevenLabs and Deepgram, which are in the money plan)

| Line | 1 TB raw/month | 2 TB | 3 TB | Basis |
|---|---|---|---|---|
| Railway: studio-api (~0.3 vCPU, 0.8 GB avg) | $14 | $14 | $14 | 4.1 rates |
| Railway: studio-worker (~0.2 vCPU, 0.6 GB) | $10 | $10 | $10 | |
| Railway: studio-render (idle RAM + renders + proxy/mezz transcodes) | $8 | $12 | $16 | 4.2; ~3 CPU-s per second of 4K footage for transcodes (estimate) |
| Railway: MySQL (+10 GB volume) | $10 | $10 | $10 | |
| Railway egress (renders, mezz, 10% of raw via Telegram/Drive) | $12 | $25 | $37 | $0.05/GB |
| **Railway subtotal** (Pro $20 includes $20 of usage) | **~$54** | **~$71** | **~$87** | |
| R2 (policy 5.3 / lean) | $27 to $45 | $54 to $90 | $81 to $135 | 5.4 |
| Modal | $0 to $10 | $0 to $15 | $0 to $20 | inside $30 credit at September's volume; more footage, more GPU |
| Sentry, Langfuse, Cloudflare Access, auth | $0 | $0 | $0 | free tiers |
| **Total** | **~$80 to $110** | **~$125 to $175** | **~$170 to $240** | |

If all raw still came through Telegram, add $50, $100 and $150 of Railway egress respectively. That single change pays for the drop page many times over.

### 9.2 Migration from the single service

Each step ships on its own and leaves the Studio working. Estimates are Claude Code build days.

| Step | Work | Days | Rye does |
|---|---|---|---|
| **M0. Guardrails** | R2 lifecycle rules (abort multipart at 2 days; IA and delete on `raw/`); bucket CORS for the drop page; Sentry in all processes; sealed variables | 1 | Apply the R2 rules and CORS in the Cloudflare dashboard (we write them as JSON); seal variables in Railway |
| **M1. Jobs table** | `shared/jobs.ts` (claim with `SKIP LOCKED`, heartbeat, backoff, dead letters, fan-in, idempotency); port existing claims; `/jobs` view in `/check` | 3 to 5 | Nothing |
| **M2. Split api and worker** | `ROLE` start commands from one image; worker loops leave the api process | 1 to 2 | Create the `studio-worker` service in Railway, copy shared variables, Deploy (staged changes apply only on Deploy) |
| **M3. Drop page** | `studio.multiplayer.earth` custom domain; `/drop` with Uppy multipart to R2, resume by fingerprint, Wake Lock, voice brief; `/drop` magic link from the bot; G0 Order plan gate | 3 to 4 | Add the domain in Railway and the DNS record; test six real clips from the iPhone |
| **M4. Review room v1** | proxies + sprites in render jobs; Feed, Board, Player, Batch; frame comments; decisions through `decideGate()`; Telegram cards become per-order | 5 to 7 | Review one real order on the phone and say what's missing |
| **M5. Render service** | multi-target Dockerfile with chrome-headless-shell; route `worker_role=render`; 16 vCPU / 16 GB limit | 2 | Create `studio-render` in Railway; set replicas |
| **M6. MCP server** | OAuth AS (CIMD + DCR, PKCE), protected resource metadata, read-only tools, then decisions | 3 to 5 | Add the custom connector in Claude; sign in once |
| **M7. Later** | Drive watcher per lane (Riverside via Drive); Langfuse; `/costs`; users, lanes and roles; Deep Archive copy if wanted | 5 to 8 | Decide raw retention; invite the first team member |

Total before M7: about **18 to 26 build days**.

---

## 10. What I couldn't confirm

| Item | Status |
|---|---|
| R2 presigned `UploadPart` | The presigned-URL page lists GET/HEAD/PUT/DELETE only. Widely used; prove it with one test in M3 |
| What iOS 26/27 Safari hands a file input for HEVC video | Only a 2020 forum report (originals) |
| iOS Safari upload behavior on screen lock | Bug reports and forums only; no Apple statement |
| WebKit bug 319396 (empty POST bodies on Safari 26.5.2) | Reporter's data only |
| File pickers inside a Telegram Mini App on iOS | Not documented on the Mini Apps page |
| Video.js v10 stable release date | Changelog suggests stable shipped; no date seen |
| FreeFrame and Clapshot current activity | No release dates visible on the pages read |
| Restate license | BSL 1.1 per a third-party article; LICENSE file not read |
| Inngest `waitForEvent` maximum timeout | Not stated in the docs |
| Temporal Cloud "Essentials" plan | The FAQ mentions it; the pricing page shows pay-as-you-go with $0 base |
| Railway replica cap (42 vs 50) and ingress being free | Docs conflict; ingress from a community answer |
| Railway `/dev/shm` size | Not documented; HyperFrames already passes `--disable-dev-shm-usage` |
| Glacier Deep Archive price and minimum | Third-party summaries, not AWS's page |
| iPhone MB per minute of footage | From the camera settings screen, not a web source |
| Modal GPU snapshot GA status in 2026 | Sources conflict (alpha vs GA) |
| RunPod active-worker discount | 30% on current pages, 40% on older ones |
| fal serverless access requirements | Prices read; whether self-serve accounts can deploy custom apps not checked |
| MCP TS SDK root-path limit for `mcpAuthRouter` | Community package claim |
| WorkOS AuthKit free tier | Third-party quotes of the pricing page |
| Railway and Cloudflare usage APIs for the cost page | Exist per general knowledge; queries not verified |
| HyperFrames CPU and RAM figures on Railway | Measured on a Windows laptop proxy (2026-10-15), not on Railway |

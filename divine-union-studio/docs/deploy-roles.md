# Deploying the roles

One image runs as any part of the Studio. The `ROLE` variable picks which.

| ROLE | Runs | Job kinds | Replicas |
|---|---|---|---|
| unset or `all` | everything, in one service (how it runs today) | all | 1 |
| `api` | the bot and its Bot API server, commands and taps, the Drive poller, the Saturday reel, capture | `capture` | **1 only** (one long poll, one Bot API server) |
| `worker` | transcription, story brain, Redo, lessons, the feedback sorter; agent runs; polling paid provider jobs; shadow-trial candidates | `transcribe`, `story_brain`, `redo`, `lessons`, `sort`, `provider_poll`, `trial`, `db_backup` (the nightly MySQL backup, docs/backups.md) | 1, later 2 |
| `render` | cuts and long-form renders (ffmpeg); M1: normalize, sync and enhance (1.3); the piece renders and their HyperFrames graphics layer (1.5) | `cut`, the 1.3 media kinds, `render_piece`, `render_variant`, `graphics` | 1 to 3 |
| `core` | the api and the worker in one process: everything but render's kinds (Rye, 2026-11-21: the main service runs as core beside a separate `studio-render`) | every kind whose role is api or worker | **1 only** (it owns the bot) |

Which kinds go where is set in one place: `ROLE_OF_KIND` in `shared/jobs.ts`.
Every role serves `GET /health` on `PORT` and runs the jobs housekeeping
(expired leases, dead-job alerts), so a dead job is told even if only one
service is up. `/health` says only `{"ok":true}` (200) or `{"ok":false}`
(503, the database is down); nothing about the setup goes out publicly.
`GET /version` answers `{"sha":"<RAILWAY_GIT_COMMIT_SHA>"}` (or `null`)
with no auth and no role, for the deploy watcher, which reads the sha there
now instead of from `/health`. `/status` in Telegram shows Rye the build and
the role. Capture stays on the api because, in big-file mode, the
downloaded file sits on the api's disk.

Nothing here has to happen now. With `ROLE` unset the current service
works exactly as before.

## Variables

`loadConfig` still requires the full set in every role, so for now every
service gets every shared variable (Railway: shared variables, or copy
them). Per-role variables are a later change.

| Variable | api | worker | render |
|---|---|---|---|
| `ROLE` | `api` | `worker` | `render` |
| Everything the service has today (`DATABASE_URL`, `R2_*`, `DU_TELEGRAM_BOT_TOKEN`, `DU_TELEGRAM_OWNER_CHAT_ID`, `DEEPGRAM_*`, `ANTHROPIC_API_KEY`, `STORY_BRAIN_MODEL*`, `TZ`, `STUDIO_TZ` (Rye's zone, optional), `DEFAULT_LANE`, `DAILY_CLAUDE_BUDGET_USD`) | yes | yes | yes |
| `DU_TELEGRAM_SENDER_IDS` | yes | no | no |
| `DU_TELEGRAM_API_ID`, `DU_TELEGRAM_API_HASH` (big-file mode) | yes | leave out | leave out |
| `DU_TELEGRAM_SERVER_LISTEN` | `::` (big-file mode, once worker or render exist) | no | no |
| `DU_TELEGRAM_API_ROOT` | no | `http://${{studio-api.RAILWAY_PRIVATE_DOMAIN}}:8081` (big-file mode) | same |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `DIVINE_UNION_DRIVE_FOLDER_ID` (Drive door) | yes | no | no |
| `JOB_CONCURRENCY` | `capture=2` if wanted | `transcribe=2,story_brain=2` if wanted | `render_variant=2,graphics=2` (M1 1.5, at 8 GB and 8 vCPU); `cut=2` if wanted |
| `HYPERFRAMES_WORKERS` | no | no | unset: 2 by role (1 when `ROLE` is unset or `all`); 2 to 4 if set, never auto (spike S1) |
| `SENTRY_DSN` | optional | optional | optional |
| `MEDIA_SLOTS` (H7) | unset: 2 (ROLE=all at 6 GB stays under about 4.5 GB) | unset: 2 | unset: 4 (8 GB) |
| `X264_THREADS` (H7) | unset: 4 | unset: 4 | unset: 8 |
| `MYSQLDUMP_BIN` (C1) | unset (`mariadb-dump`) | unset | unset |
| `DB_POOL_SIZE` (LOW) | unset: 10 MySQL connections per process | unset: 10 | unset: 10 |
| Volume (Bot API login) | keep it here | none | none (a volume blocks replicas) |

`RAILWAY_GIT_COMMIT_SHA` and `RAILWAY_ENVIRONMENT_NAME` come from Railway
and tag Sentry's release and environment. `PORT` comes from Railway too; if
a service doesn't have it, the app listens on 3000.

**Why worker and render hold the bot token.** They send Rye's messages
(ready notes, cards, alerts) through a bare grammY `Api`: no long poll, no
Bot API server, so no 409 and no stolen updates. In big-file mode they must
not call Telegram's cloud server (that pulls the bot off its own server),
so they send through the api's Bot API server instead, and refuse to start
in big-file mode without `DU_TELEGRAM_API_ROOT`. They read the bot's mode
from the database before sends (cached 30 s), so a mode switch on the api
needs no restart here: with no `DU_TELEGRAM_API_ROOT`, a send in big-file
mode is refused and reported to Sentry, never sent to the cloud. Keeping the token on the
api alone (sends through an authenticated api route) is a later hardening.

## Heavy media: one limit per process (H7)

`JOB_CONCURRENCY` sets loops per kind. On top of it, every heavy job in a
process takes one of `MEDIA_SLOTS` slots (`shared/media-slots.ts`): `cut`,
`mezz`, `normalize`, `analyze`, `enhance_picture`, `enhance_voice`,
`render_variant`, `graphics`, `cover`, `qc`, `package_zip`, and the whisper
fallback. A loop takes a slot before it claims, so a full process leaves the
job queued for another replica rather than holding it. QA's peaks
(2026-11-19): mezz 1.5 GB (4K HLG), normalize's proxy 1.0 GB, a variant encode
about 630 MB, the review proxy 450 MB, each Chrome kind under 0.9 GB. Two
slots on ROLE=all: the worst pair, two mezz, is 3.0 GB plus about 1 GB for the
app, under 4.5 of the 6 GB.

Code outside the job loops that does heavy media work takes a slot too:

```ts
import { withMediaSlot } from "../shared/media-slots.ts";
const out = await withMediaSlot("my_step", () => heavyWork(), signal);
```

`withMediaSlot(label, fn, signal?)` waits for a slot in arrival order, gives
it back when `fn` settles, and rejects if `signal` aborts the wait. For a
step that should skip rather than wait, `mediaSlots.tryAcquire(label)`
returns a release function or null. Never take a slot inside a job of a
heavy kind (it already holds one; with one slot that would wait forever).

`X264_THREADS` caps the render recipe's x264 threads (8) per encode. It
changes no recipe hash, so nothing re-renders.

A lease lost to a stopped process (a crash, an out-of-memory kill, a deploy
that didn't drain) doesn't count as an attempt the first two times
(`FREE_RECLAIMS` in `shared/jobs.ts`); the third does, so a job that keeps
killing its own process still ends dead and told. After a restart, each
process that picked runs up again says so once, about five minutes after
boot: "Restarted; 2 jobs picked up again."

## Steps, in this order

Railway stages every change; nothing applies until you press **Deploy**.
At each step the Studio keeps working, because the old service still runs
every kind until the last step.

1. **Ship this code** to the current service with `ROLE` unset. Nothing
   changes. `/health` now answers on `PORT`.
2. **Healthcheck and drain (done in code, H8, 2026-11-19).** `railway.json`
   has `"healthcheckPath": "/health"`, `"healthcheckTimeout": 300`,
   `"overlapSeconds": 15` and `"drainingSeconds": 600` under `"deploy"`. A
   deploy switches over only once the new process answers 200 (database
   reachable and migrated); the old one then gets SIGTERM and up to 10
   minutes to finish running work (it hands back the rest). A service-level
   setting in Railway's dashboard overrides the file: check that none is set
   there. A boot that can't reach the database retries with backoff; after 3
   minutes Rye hears once through `DU_TELEGRAM_API_ROOT` (worker and render in
   big-file mode), never through Telegram's cloud server; without it, only
   the log and Sentry have it.
3. **Big-file mode only:** set `DU_TELEGRAM_SERVER_LISTEN=::` on the
   current service and Deploy, so the private network can reach its Bot
   API server on port 8081. (Not yet tried on Railway: check that worker
   messages arrive in step 4.)
4. **Create `studio-worker`:** New > GitHub repo > this repo, same branch.
   Settings: Root Directory `divine-union-studio`, builder Dockerfile (the
   service's `railway.json` already says so). Variables: the shared set,
   `ROLE=worker`, and in big-file mode
   `DU_TELEGRAM_API_ROOT=http://${{<current service>.RAILWAY_PRIVATE_DOMAIN}}:8081`.
   No volume, no public domain. Deploy. Its log says
   `running as worker: sending through ...`. Send a test clip: the
   `#N ready` note comes from the worker or the old service, either is right.
5. **Create `studio-render`** the same way with `ROLE=render`. Size it
   larger (renders are the CPU work): M1 1.5 sizes it **8 GB memory and 8
   vCPU**, one replica to start, with
   `JOB_CONCURRENCY=render_variant=2,graphics=2`. Each kind runs one job at
   a time per replica unless set: two variant encodes (about 1.5 GB each at
   8 x264 threads) and two HyperFrames overlays (under 0.9 GB each at 4
   workers, S1) fit 8 GB. A second replica is the next step when an order's
   variants queue up. Replicas 1 to 3 by hand.
   **Done 2026-11-22:** `studio-render` is live (8 GB, 8 vCPU, one replica, variables as references to the main service) and the main service runs as `ROLE=core`. Until this service exists, renders run on the single service (`ROLE`
   unset, 6 GB) with one job a kind and one HyperFrames worker: about 1 GB
   for an encode and under 0.9 GB for an overlay at once, with the rest of
   the app, inside 6 GB (docs/plans/wp-1.5-render.md section 10).
6. **Last: set `ROLE=api` on the current service** (rename it
   `studio-api` if you like; a rename changes its private domain, so
   update `DU_TELEGRAM_API_ROOT` on the other two first). Deploy. Now the
   api only polls, captures and serves; a redeploy of it no longer kills a
   running render.

To undo, delete `ROLE` on the api service and Deploy: it runs everything
again, and the other two can be removed.

## Known limits while split

- `/kill` stops runs in the api's own process at once. A cut already
  running on render finishes, then finds the upload killed and stops there.
- `/check` runs on the api, so its render check uses the api's ffmpeg (the
  same image).
- Every service migrates at boot; a MySQL lock lets one go first.

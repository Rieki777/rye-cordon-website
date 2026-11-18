# WP 0.5: one image, three roles

*2026-11-17. Board row 0.5. Source: `docs/plans/2026-11-17-the-studio.md` 7,
`docs/research/2026-11-17/infrastructure.md` 4.4, 6, 8 and 9.2 (M2, M5).*

## Goal

The same image runs as `studio-api`, `studio-worker` or `studio-render`,
picked by a `ROLE` variable. With `ROLE` unset it runs every role in one
process, exactly as today, so the current single Railway service keeps
working with no change. Sentry reports errors and dead jobs when
`SENTRY_DSN` is set. Rye or the coordinator creates the new services later
(`docs/deploy-roles.md`).

## Roles

| ROLE | Runs | Job kinds it claims |
|---|---|---|
| `all` (default) | everything below, in one process | every kind |
| `api` | grammY long poll, the Bot API server (big-file mode), commands and button taps (gate decisions), the Drive poller, the Saturday reel, the HTTP server | `capture` |
| `worker` | station loops, agent runs (capped), later provider polling | `transcribe`, `story_brain`, `redo`, `lessons` |
| `render` | ffmpeg cuts and long-form renders, later HyperFrames | `cut` |

Every role runs the jobs housekeeping loop (reclaim expired leases, tell
dead jobs) and the HTTP server with `/health`. Housekeeping is already safe
to run in many processes (`SKIP LOCKED`, `claimDeadAlert`), so a dead
render job is still told when only the api is up.

**Why capture is an api kind.** In big-file mode Telegram's Bot API server
downloads the file to its own disk and `getFile` answers with a local path.
Railway services don't share disks, so only the process next to that
server can read the file. Capture is a stream from that disk (or Drive) to
R2: network-bound, no CPU work, so it fits the api's "no long CPU work" rule.

**Why redo is a worker kind.** A redo is a Claude run, then one re-cut of
one clip. The render role never calls paid APIs (infra 8.1), so the whole
redo stays on the worker, which has the same ffmpeg. Splitting the re-cut
into a render child job is a later change (fan-in already exists).

**One place.** `ROLE_OF_KIND: Record<JobKind, Role>` in `shared/jobs.ts`,
next to `JOB_KINDS`. A new kind fails typecheck until it has a role.
`kindsOf(role)` reads it; `all` gets every kind.

## Telegram from worker and render

Only the api long-polls and runs the Bot API server. Worker and render get a
`GrammyMessenger` on a bare grammY `Api` (no `Bot`, no `getUpdates`), with
the same auto-retry. Sending is safe from many processes: Telegram's 409 is
only about two `getUpdates` pollers, and both the cloud server and a local
Bot API server take `sendMessage` from anyone with the token.

Where it sends:
- Cloud mode (no `DU_TELEGRAM_API_ID`): `api.telegram.org`, as today.
- Big-file mode: the api's own Bot API server over Railway's private
  network, `DU_TELEGRAM_API_ROOT=http://studio-api.railway.internal:8081`.
  A call to the cloud server would log the bot back in there and could
  swallow updates, so a worker or render process **refuses to start** in
  big-file mode without `DU_TELEGRAM_API_ROOT`. It knows big-file mode from
  `DU_TELEGRAM_API_ID` or from the cloud-logout row the api writes in
  `app_state`, whichever it sees.
- The route follows the bot after boot too (review fix): `RoutedMessenger`
  reads the mode before sends, cached 30 s. Big-file mode with no api root:
  the send is refused (`TelegramRouteRefused`) and reported, never sent to
  the cloud. An api root while the bot is on the cloud: the cloud route,
  with a warning at boot and once on send.
- The api lets the private network reach its Bot API server with
  `DU_TELEGRAM_SERVER_LISTEN=::` (default `127.0.0.1`, today's behavior).

Why not the jobs table: card sends return the Telegram message id the
review flow stores (cards, Redo prompts), and a video card is a file on the
sender's disk. An outbox would make both asynchronous and move the file
through R2. A direct send keeps every station unchanged.

The cost: worker and render hold the bot token. Moving sends behind an
authenticated api route, so only the api holds it (infra 6.2), is listed
as a follow-up.

Worker and render get a `TelegramFiles` that throws ("capture runs on the
api role"), since they never claim capture.

## HTTP server

`app/http.ts`, Node's `http`, no framework. `GET /health` answers
`200 {"ok":true,"role","sha"}` after a `SELECT 1`, or `503` with
`ok: false`; nothing else goes out. The database check is cached 5 s, up
or down, so probes can't hammer it. A small route table leaves room for `/drop`, `/review`,
`/mcp` on the api later. Listens on `PORT` (Railway sets it; default 3000).
Anything else is 404. Closed on shutdown.

`sha`: `RAILWAY_GIT_COMMIT_SHA` when Railway provides it, else null.
Messages, exception values and extras sent to Sentry are cut to 200
characters, with JSON, HTML and long quoted text dropped (a response can
echo what Rye said), and no source lines around stack frames.

## Sentry

`shared/sentry.ts`. `initSentry(env, role)` does nothing and returns false
without `SENTRY_DSN`. With it: `@sentry/node`, `release` = the git sha (or
`divine-union-studio@<version>`), `environment` from
`RAILWAY_ENVIRONMENT_NAME`, tag `role`, no traces. SDK v11 replaced
`sendDefaultPii` with `dataCollection`, whose defaults record headers,
bodies, local variables and gen-AI inputs and outputs; every category is
turned off.

Reported:
- unhandled rejections and uncaught exceptions (Sentry's own integrations,
  plus the existing handler in main);
- worker loop errors, Telegram handler errors, inbound handler errors;
- each dead job once (when its dead note is first saved): kind, subject id,
  attempts, last error. Grouped by kind.

Never sent: prompt text, transcripts, captions or media. Events carry ids
and error text only. `beforeSend` and `beforeBreadcrumb` drop request
headers, cookies and bodies, and scrub secrets: the value of every env var
whose name looks secret (`TOKEN`, `KEY`, `SECRET`, `HASH`, `PASSWORD`,
`DSN`, `DATABASE_URL`, `JSON`), bot tokens in URLs, `sk-ant-` keys,
`Bearer` tokens, and passwords in connection strings.

## main.ts

Split by role, no behavior change for `all`:
- `api`/`all`: Bot API server, `Bot`, long poll, Telegram ear, Drive and
  Saturday crons, `checkDrive` at boot.
- `worker`/`render`: bare `Api` messenger, no poll, no crons.
- Every role: migrate under a MySQL `GET_LOCK` (three services start from
  one deploy at once; drizzle's migrator has no lock), `buildApp`, `app.start()` with its role's kinds, the
  HTTP server, the same shutdown sequence (bot steps are no-ops off the api).

`buildApp`'s `start()` and `tick()` run `config.role`'s kinds. The test
config's role is `all`, so every existing test runs every kind as before.

## railway.json

Railway's schema takes `deploy.healthcheckPath`. JSON has no comments, and
an unknown key could fail Railway's schema check, so the note goes in
`docs/deploy-roles.md` (add `"healthcheckPath": "/health"` under `deploy`),
and `railway.json` stays as it is. The coordinator applies Railway changes.

## Tests (first)

- `tests/unit/roles.test.ts`: the mapping covers every kind exactly once,
  `all` is every kind, api is capture, render is cut, worker is the rest;
  `parseRole` accepts the four and rejects others; config reads `ROLE`.
- `tests/unit/role-claims.test.ts` (database): a render-role app's loops
  run only the cut job and leave transcribe queued; a worker-role app the
  reverse; `ROLE=all` runs both, like today.
- `tests/unit/http.test.ts`: `/health` 200 with role and version, 503 when
  the db check throws, 404 elsewhere.
- `tests/unit/sentry.test.ts`: no DSN, no init (`isInitialized()` false);
  the scrubber removes tokens, keys and headers; a dead job is reported once.
- `tests/unit/role-messenger.test.ts`: the worker refuses big-file mode
  without `DU_TELEGRAM_API_ROOT`; picks the api root when set.
- `tests/unit/migrate-lock.test.ts`: three pools migrating one fresh
  database at once all succeed, each migration applied once.

## Known limits in split mode

- `/kill` aborts runs in the api's process only. A cut running on render
  finishes, then finds the upload killed (the stations already handle it).
  A cancel flag on the job is a later change.
- Every role still needs the full variable set, because `loadConfig`
  requires it. Per-role variables (least privilege) are a follow-up.

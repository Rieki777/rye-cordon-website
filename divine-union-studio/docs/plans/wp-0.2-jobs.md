# WP 0.2: the jobs table

*2026-11-17. Board row 0.2. Source: `docs/research/2026-11-17/infrastructure.md` 3.3,
`inventory.md` 1.2, 1.4 and 5.1.*

## Goal

One durable, generic `jobs` table replaces the per-stage leased-row loops.
Nothing Rye sees changes: same messages, same `/retry`, same statuses.

## The shape

`uploads.status` and `clips.state` stay the record of where work is. A job is
how a worker gets to run the next step. Each stage gets a small scheduler
that turns "an upload waiting in `received` with no live job" into a
`transcribe` job. That keeps every status write in `shared/status.ts`, lets
test fixtures and old rows work unchanged, and makes deploy-time migration
automatic (below).

## File by file

**`shared/db/schema.ts` + `drizzle/0004_*.sql`** (`pnpm db:generate`). New
table only:

```
jobs  id (ULID, monotonic), kind, subject, lane_id (null until 0.1),
      payload json, status (queued|running|done|failed|dead), priority,
      attempts, max_attempts, run_after, lease_until, lease_token,
      heartbeat_at, idempotency_key (unique), parent_id, pending_children,
      last_error, alerted_at, finished_at, created_at, updated_at
index (status, kind, run_after), index (kind, subject), index (parent_id)
```

**`shared/jobs.ts`** (new). Pure data functions, `now` injectable:
- `enqueue`: insert; a duplicate `idempotency_key` returns the existing id
  with `created: false`. A child (`parentId`) bumps the parent's
  `pending_children` in the same transaction, only when it was created.
- `enqueueFamily`: a parent and its children in one transaction.
- `ensureJob`: no-op if a live job exists for `(kind, subject)`; otherwise
  enqueue with key `{kind}:{subject}:{n}`, n = jobs so far for that pair.
  Re-entering a stage (a late note, `/retry`) gets a fresh key.
- `claim({ kinds, leaseMs })`: `SELECT ... FOR UPDATE SKIP LOCKED` in a
  transaction, then set `running`, a new lease token, `attempts + 1`.
  Claimable: `queued` or `failed`, `run_after <= now`, `pending_children = 0`.
  Order: priority, then run_after, then id. (As built: the ordered read takes
  no locks, then each candidate is locked by primary key with SKIP LOCKED.
  A sorted locking read locks every row it sorts, so concurrent claims came
  back empty.)
- `heartbeat`: pushes `lease_until` out while the token still matches.
- `complete`, `fail` (exponential backoff with jitter, `dead` once
  `attempts >= max_attempts`), `release` (shutdown; the attempt doesn't
  count), `defer` (budget waits), `rerun` (recurring jobs), `waitForChildren`.
  All of them check the lease token, so a worker that lost its lease can't
  overwrite the next one. A child that ends (`done` or `dead`) decrements its
  parent in the same transaction.
- `reclaimExpired`: running jobs past their lease go back to `queued`, or to
  `dead` when out of attempts.
- `claimDeadAlert` / `unclaimDeadAlert`: `alerted_at` makes the dead alert
  go out once, even across processes and restarts.
- `jobStats`: counts by status, the oldest queued job, dead jobs.
- `paidCallKey(job, step)`: the idempotency key handed to every paid call.

**`shared/queue.ts`** (rewritten). The bridge from station rows to jobs:
`scheduleUploadJobs(kind, status)`, `scheduleRedoJobs`, and the legacy
row leases (`holdUpload`, `holdClip`, `releaseUpload`, `releaseClip`) that
keep a pre-0.2 process off a row a job is running (see migration).
`claimUpload`, `claimRedoClip` and `deferUpload` go; their three tests are
ported to the new functions with the same names and invariants.

**`shared/config.ts`**: `JOB_CONCURRENCY` ("cut=1,transcribe=2"), checked
against `JOB_KINDS`; every kind defaults to 1, which is today's behavior.

**`shared/agent.ts`, `stations/02-transcribe/*`, story brain, redo, learn**:
an optional `idempotencyKey` on every paid call (Claude, Deepgram), stable
across retries of the same job. `runAgent` has the marked ledger hook for
0.3 (reserve under the key; a settled key returns its saved result).

**`shared/checks.ts`**: `jobsCheck(db)`, the `/check` jobs line. FAIL when a
job is dead or a running job's lease ran out.

**`app/worker.ts`** (rewritten around specs). One `JobSpec` per kind:
`capture`, `transcribe`, `story_brain`, `cut`, `redo`, `lessons`. Each has a
scheduler, a handler with the same body as today's stage, `maxAttempts`, and
`onDead`. The runner: schedule, claim, heartbeat every 30 s on a 3-minute
lease, run, then complete / defer / release / fail. The handler still
catches its own errors and calls `failLoudly`, so a stage failure is the
same message and `/retry` as today; only errors that escape it (the
database down, say) use the job's retries. A stage job that finds its upload
has moved on finishes as a no-op.
- Dead letters: `alertDead` sends one line (kind, subject, last error) per
  dead job. A dead stage job also fails its upload, so `/retry` works.
- Lessons: one recurring job (rerun every minute live, at once in `drain()`;
  6 hours after a failure, 15 minutes on the daily budget).
  `/lessons refresh` enqueues a forced one-off job of the same kind, so the
  two never overlap.
- `/rush` raises the upload's queued jobs to priority 1.

**`app/build.ts`, `app/context.ts`, `app/commands.ts`, `app/main.ts`**:
`start()` runs `concurrency(kind)` loops per kind plus a housekeeping loop
(reclaim, dead alerts); `stop()` releases every job still held;
`ctx.claimed` becomes `ctx.running`; main.ts adds `jobsCheck` to `/check`.

## Tests first

`tests/unit/jobs.test.ts`: two workers claiming concurrently never get the
same job; lease expiry and reclaim (and dead when out of attempts);
heartbeat keeps a lease alive; backoff doubles with jitter inside its band;
dead letters after max attempts, alerted once; fan-in; idempotent enqueue;
kinds filter; a lost lease can't complete. `tests/unit/queue.test.ts`
(ported plus the legacy-lease guard), `tests/unit/worker-jobs.test.ts`
(dead stage job alerts once and `/retry` works, concurrency per kind, the
`/check` line, paid-call keys reach the agent and are stable across a
retry), config tests. Every existing acceptance test runs unchanged.

## Deploy-time migration

1. The migration only adds `jobs`. Old code ignores it, so a rollback is safe.
2. At boot the new schedulers create jobs for every upload already sitting
   in `receiving`, `received`, `transcribed` or `briefed`, and every clip in
   `redo` with a note. Nothing has to be backfilled by hand.
3. Railway overlaps the old and new process for a moment. The old process
   still claims by `uploads.lease_until`. So the new scheduler skips any row
   whose legacy lease is live (the old process is mid-run; on SIGTERM it
   finishes or hands the row back within 90 s), and a job that starts takes
   the row's legacy lease (token = job id, cleared when it ends), so the old
   process can't start the same row.
4. Once no pre-0.2 process can be alive, the legacy lease columns and the
   hold calls can go in a later package.

## Out of scope

`waiting_external` and provider polling (0.6), `worker_role` and the split
(0.5), the ledger itself (0.3), lane ids on rows (0.1), pruning old `done`
rows (tiny volume today).

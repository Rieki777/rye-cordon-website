// The jobs table: the one durable queue every worker claims from. The only
// writer of `jobs`. A job is how a worker gets to run the next step; where
// an upload or a clip stands stays in shared/status.ts.
//
// - claim: SELECT ... FOR UPDATE SKIP LOCKED in a short transaction, one row
//   at a time, filtered by kind, so two workers never get the same job and
//   each role takes its own.
// - A running job holds a lease. Long jobs heartbeat to keep it; a crash just
//   lets it run out, and reclaimExpired hands the job to the next worker.
// - fail: exponential backoff with jitter, then dead after max_attempts. Dead
//   jobs are told to Rye once (alerted_at).
// - Fan-in: a parent with pending_children > 0 is not claimable; each child
//   that ends (done or dead) counts down in the same transaction.
// - idempotency_key is unique, so a retry or a double tap never runs or pays twice.
//
// Every write that finishes or hands back a claim checks the lease token, so
// a worker that lost its lease can't overwrite the run that replaced it.
// Times come from JS (`now`), like every other timestamp in the schema.
import { and, asc, count, desc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { monotonicFactory } from "ulid";
import type { Db } from "./db/client.ts";
import { JOB_STATUSES, jobs } from "./db/schema.ts";
import type { Recipe } from "./stations.ts";

/** Every kind of job. A new kind is added here, like AgentRequest's purposes. */
export const JOB_KINDS = [
  "capture",
  "transcribe",
  "story_brain",
  "cut",
  "redo",
  "lessons",
  "sort",
  "provider_poll",
  "trial",
  // M1 1.1: drop
  "multipart_sweep",
  // M1 1.2: orders. The flow drivers, and the planner and its replan.
  "order_advance",
  "piece_advance",
  "order_plan",
  "order_replan",
  // M1 1.3: normalize, sync and enhance
  "normalize",
  "analyze",
  "sync",
  "color_fit",
  "enhance_picture",
  "enhance_voice",
  "mezz",
  "enhance_voice_remote",
  "enhance_order",
  // M1 1.4: mining (per order and lane), the Director and its revise (per piece).
  "mine",
  "direct",
  "direct_revise",
  // M1 1.7: review
  "review_ping",
  "note_transcribe",
  // M1 1.5: render. The piece's parent (master, or the rest), one variant, and its HyperFrames overlay.
  "render_piece",
  "render_variant",
  "graphics",
  // M1 1.8: technical QC on every rendered variant, and the vision critic on each master.
  "qc",
  "critic",
  // M1 1.6b: package. The copy run per piece, its covers, and a zip on demand.
  "package",
  "cover",
  "package_zip",
  // C1: the nightly MySQL backup, and /backup.
  "db_backup",
  // Upgrades v2 item 6: music beds. A #bed file to R2, its measure, and the Eleven Music fallback (off by default).
  "bed_capture",
  "bed_analyze",
  "bed_compose",
  // Upgrades v2 item 9: the weekly numbers digest, and /numbers.
  "numbers_digest",
  // The Resolve room (stations/18-resolve): a piece's Open in Resolve bundle, and a #final file's capture and check.
  "resolve_export",
  "final_capture",
  "final_check",
  // The Blender station (stations/19-blender): a take's scene and preview still, and its clip.
  "blender_scene",
  "blender_render",
] as const;
export type JobKind = (typeof JOB_KINDS)[number];
/**
 * Kinds that run one job at a time across every worker and replica. Lessons:
 * the recurring run and a /lessons refresh are separate rows, and two runs at
 * once would fold the same reviews twice. Sort: the same shape, and two
 * sorters at once would pay twice for the same notes.
 */
export const SERIAL_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  "lessons",
  "sort",
  // M1 1.1: drop. One sweep at a time, so a stale upload is aborted and Rye told once.
  "multipart_sweep",
  // C1: one dump at a time; two at once would race on the same day's key and the prune.
  "db_backup",
  // Upgrades v2 item 9: two digests at once would both judge the same post and write its note twice.
  "numbers_digest",
]);

/**
 * The roles one image runs as (ROLE). `all` is every role in one process,
 * the single service as it has always run. `core` is the api and the worker
 * in one process, with a separate render service taking the media kinds
 * (Rye, 2026-11-21). See docs/deploy-roles.md.
 */
export const ROLES = ["all", "api", "worker", "render", "core"] as const;
export type Role = (typeof ROLES)[number];
/** The three parts a role is made of: `all` is all three, `core` is api and worker. */
export type RolePart = "api" | "worker" | "render";

/** Whether a process running as `role` plays `part`. */
export function hasRole(role: Role, part: RolePart): boolean {
  return role === "all" || role === part || (role === "core" && part !== "render");
}

/**
 * Which role claims each kind: the one place that decides it. A new kind
 * fails typecheck until it has a role.
 * - capture is the api's: in big-file mode the file sits on the disk of the
 *   api's Bot API server, and capture is a stream to R2, not CPU work.
 * - redo is the worker's: it is a Claude run first, and render never calls paid APIs.
 * - provider_poll is the worker's: it polls a paid provider job to the end
 *   (shared/providers/layer.ts), and render never calls paid APIs.
 * - trial is the worker's: it runs a shadow trial's candidate recipe (WP 0.8),
 *   a paid call (Claude, Deepgram) on the worker like the stations it shadows.
 */
export const ROLE_OF_KIND: Readonly<Record<JobKind, RolePart>> = {
  capture: "api",
  transcribe: "worker",
  story_brain: "worker",
  cut: "render",
  redo: "worker",
  lessons: "worker",
  sort: "worker",
  provider_poll: "worker",
  trial: "worker",
  // M1 1.1: drop. The drop page's housekeeping, next to the web server that made the uploads.
  multipart_sweep: "api",
  // M1 1.2: orders. Drivers and planning runs are Claude calls and bookkeeping: worker.
  order_advance: "worker",
  piece_advance: "worker",
  order_plan: "worker",
  order_replan: "worker",
  // M1 1.3: normalize, sync and enhance. Everything that decodes or encodes
  // media is render's; the paid voice tiers and the per-order parent are the worker's.
  normalize: "render",
  analyze: "render",
  sync: "render",
  color_fit: "render",
  enhance_picture: "render",
  enhance_voice: "render",
  mezz: "render",
  enhance_voice_remote: "worker",
  enhance_order: "worker",
  // M1 1.4: Claude runs and pure-code checks: worker.
  mine: "worker",
  direct: "worker",
  direct_revise: "worker",
  // M1 1.7: review. The order card is Telegram; at most one queued ping per order (pingOrder).
  review_ping: "worker",
  // A voice note from the review room through Deepgram, a paid call, so the worker's.
  note_transcribe: "worker",
  // M1 1.5: render. All three decode, encode or run Chrome, and never call a paid API.
  render_piece: "render",
  render_variant: "render",
  graphics: "render",
  // M1 1.8: QC decodes the finished files (render); the critic is a paid Claude run (worker).
  qc: "render",
  critic: "worker",
  // M1 1.6b: package. The copy is a paid Claude run (worker); covers decode frames and run Chrome, and a zip reads finished files (render).
  package: "worker",
  cover: "render",
  package_zip: "render",
  // C1: a dump streamed to R2, no media work: the worker's.
  db_backup: "worker",
  // Upgrades v2 item 6: a bed's download is capture's (the api's Bot API server holds the file); its
  // measure decodes audio (render); the Eleven Music fallback is a paid call (worker).
  bed_capture: "api",
  bed_analyze: "render",
  bed_compose: "worker",
  // Upgrades v2 item 9: calls Google's APIs (free, but an outside service), like the worker's other calls out.
  numbers_digest: "worker",
  // The Resolve room: the bundle streams gigabytes of media (render, like package_zip); a #final file
  // comes off the api's Bot API server (api, like capture); its probe and QC decode it (render, like qc).
  resolve_export: "render",
  final_capture: "api",
  final_check: "render",
  // The Blender station: a Claude run and paid Modal calls (render never calls paid APIs); the GPUs are Modal's.
  blender_scene: "worker",
  blender_render: "worker",
};

/** The kinds a role claims, in pipeline order. `all` claims every kind; `core` every kind but render's. */
export function kindsOf(role: Role): JobKind[] {
  return JOB_KINDS.filter((kind) => hasRole(role, ROLE_OF_KIND[kind]));
}

/** ROLE's value: blank or unset is `all`, today's single process. */
export function parseRole(value: string | undefined): Role {
  const role = (value ?? "").trim().toLowerCase();
  if (role === "") return "all";
  if (!(ROLES as readonly string[]).includes(role)) throw new Error(`ROLE: "${role}" is not one of ${ROLES.join(", ")}`);
  return role as Role;
}
export type JobStatus = (typeof JOB_STATUSES)[number];
export type Job = typeof jobs.$inferSelect;
/** What a worker holds while it runs a job. */
export type Lease = Pick<Job, "id" | "leaseToken">;

export type NewJob = {
  kind: JobKind;
  subject: string;
  idempotencyKey: string;
  laneId?: string | null;
  payload?: Record<string, unknown>;
  priority?: number;
  /** Default 5. */
  maxAttempts?: number;
  /** Default now. */
  runAfter?: Date;
  parentId?: string | null;
};

export const DEFAULT_MAX_ATTEMPTS = 5;
/** The first retry waits about this long, then each one doubles. */
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 60 * 60_000;
const LIVE: JobStatus[] = ["queued", "failed", "running"];
const CLAIMABLE: JobStatus[] = ["queued", "failed"];

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Conn = Db | Tx;

// Monotonic, so jobs made in the same millisecond still claim in the order they were made.
const newId = monotonicFactory();

// Claims and reclaims lock rows briefly; read committed skips the gap locks
// that would make a claim wait on an enqueue.
const SHORT = { isolationLevel: "read committed" } as const;

function isDuplicateKey(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

const affected = (res: unknown): number => (res as [{ affectedRows: number }])[0].affectedRows;

/** Inserts the job unless its key exists. A new child counts toward its parent. */
async function insertJob(c: Conn, input: NewJob, now: Date): Promise<{ id: string; created: boolean }> {
  const id = newId(now.getTime());
  try {
    await c.insert(jobs).values({
      id,
      kind: input.kind,
      subject: input.subject,
      idempotencyKey: input.idempotencyKey,
      laneId: input.laneId ?? null,
      payload: input.payload ?? {},
      status: "queued",
      priority: input.priority ?? 0,
      maxAttempts: input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      runAfter: input.runAfter ?? now,
      parentId: input.parentId ?? null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const [row] = await c.select({ id: jobs.id }).from(jobs).where(eq(jobs.idempotencyKey, input.idempotencyKey));
    if (!row) throw err;
    return { id: row.id, created: false };
  }
  if (input.parentId) {
    await c
      .update(jobs)
      .set({ pendingChildren: sql`${jobs.pendingChildren} + 1` })
      .where(eq(jobs.id, input.parentId));
  }
  return { id, created: true };
}

/** Adds a job. A key that already exists returns that job, with created false. */
export async function enqueue(db: Db, input: NewJob, now = new Date()): Promise<{ id: string; created: boolean }> {
  if (!input.parentId) return insertJob(db, input, now);
  return db.transaction((tx) => insertJob(tx, input, now));
}

/** A parent and its children in one transaction, so the parent can't be claimed before they exist. */
export async function enqueueFamily(
  db: Db,
  parent: NewJob,
  children: NewJob[],
  now = new Date(),
): Promise<{ parentId: string; childIds: string[] }> {
  return db.transaction(async (tx) => {
    const { id: parentId } = await insertJob(tx, { ...parent, parentId: parent.parentId ?? null }, now);
    const childIds: string[] = [];
    for (const child of children) childIds.push((await insertJob(tx, { ...child, parentId }, now)).id);
    return { parentId, childIds };
  });
}

/**
 * One live job per kind and subject. When none is live (in a status listed
 * in reuse), adds one keyed `{kind}:{subject}:{n}`, n being the jobs that
 * pair has had, so re-entering a stage (a late note, /retry) gets a fresh key
 * while two schedulers racing still make only one.
 */
export async function ensureJob(
  db: Db,
  input: Omit<NewJob, "idempotencyKey">,
  opts: { reuse?: readonly JobStatus[] } = {},
  now = new Date(),
): Promise<{ id: string; created: boolean }> {
  const reuse = opts.reuse ?? LIVE;
  const same = and(eq(jobs.kind, input.kind), eq(jobs.subject, input.subject));
  const [live] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(same, inArray(jobs.status, [...reuse])))
    .limit(1);
  if (live) return { id: live.id, created: false };
  const [{ n }] = await db.select({ n: count() }).from(jobs).where(same);
  return enqueue(db, { ...input, idempotencyKey: `${input.kind}:${input.subject}:${n}` }, now);
}

/**
 * Takes the next claimable job of these kinds: queued, or failed and done
 * waiting; due; with no children pending. Highest priority first, then the
 * one due longest, then the oldest. The attempt counts from here.
 */
export async function claim(
  db: Db,
  opts: { kinds: readonly JobKind[]; leaseMs: number; now?: Date },
): Promise<Job | null> {
  const now = opts.now ?? new Date();
  if (opts.kinds.length === 0) return null;
  const claimable = and(
    inArray(jobs.status, CLAIMABLE),
    inArray(jobs.kind, [...opts.kinds]),
    lte(jobs.runAfter, now),
    eq(jobs.pendingChildren, 0),
  );
  // The order needs a sort, and a sorted locking read locks every row it
  // sorts, so concurrent claims would skip them all. Instead: read the next
  // few in order without locks, then lock one at a time by primary key,
  // skipping any another worker holds or has just taken.
  const candidates = await db
    .select({ id: jobs.id, kind: jobs.kind })
    .from(jobs)
    .where(claimable)
    .orderBy(desc(jobs.priority), asc(jobs.runAfter), asc(jobs.id))
    .limit(CLAIM_CANDIDATES);
  for (const { id, kind } of candidates) {
    const job = await claimOne(db, id, kind as JobKind, claimable, opts.leaseMs, now);
    if (job) return job;
  }
  return null;
}

/** How many of the next jobs a claim tries before saying there's nothing (they're all being taken). */
const CLAIM_CANDIDATES = 20;

async function claimOne(
  db: Db,
  id: string,
  kind: JobKind,
  claimable: ReturnType<typeof and>,
  leaseMs: number,
  now: Date,
): Promise<Job | null> {
  return db.transaction(async (tx) => {
    if (SERIAL_KINDS.has(kind)) {
      // Every claim of a serial kind locks all of that kind's rows first (no
      // skipping), so claims of it queue up behind each other; then any one
      // already running means this one waits its turn.
      const all = await tx.select({ id: jobs.id, status: jobs.status }).from(jobs).where(eq(jobs.kind, kind)).for("update");
      if (all.some((r) => r.status === "running")) return null;
    }
    const [row] = await tx
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), claimable))
      .for("update", { skipLocked: true });
    if (!row) return null;
    const set = {
      status: "running" as const,
      attempts: row.attempts + 1,
      leaseUntil: new Date(now.getTime() + leaseMs),
      leaseToken: newId(),
      heartbeatAt: now,
      interruptedAt: null,
    };
    await tx.update(jobs).set(set).where(eq(jobs.id, row.id));
    // interruptedAt as it was: set means this claim picks up a run a restart cut short.
    return { ...row, ...set, interruptedAt: row.interruptedAt };
  }, SHORT);
}

const held = (lease: Lease) => and(eq(jobs.id, lease.id), eq(jobs.leaseToken, lease.leaseToken ?? ""), eq(jobs.status, "running"));

/** Pushes the lease out while the worker is alive. False: the lease was lost to another worker. */
export async function heartbeat(db: Db, lease: Lease, leaseMs: number, now = new Date()): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set({ leaseUntil: new Date(now.getTime() + leaseMs), heartbeatAt: now })
    .where(held(lease));
  return affected(res) === 1;
}

/** The held row, locked, or null if the lease was lost. */
async function lockHeld(tx: Tx, lease: Lease): Promise<Job | null> {
  const [row] = await tx.select().from(jobs).where(held(lease)).for("update");
  return row ?? null;
}

async function childEnded(tx: Tx, parentId: string | null): Promise<void> {
  if (!parentId) return;
  await tx
    .update(jobs)
    .set({ pendingChildren: sql`${jobs.pendingChildren} - 1` })
    .where(and(eq(jobs.id, parentId), sql`${jobs.pendingChildren} > 0`));
}

const NO_LEASE = { leaseUntil: null, leaseToken: null };
const uncount = sql`GREATEST(${jobs.attempts} - 1, 0)`;

export async function complete(db: Db, lease: Lease, now = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const row = await lockHeld(tx, lease);
    if (!row) return false;
    await tx.update(jobs).set({ status: "done", finishedAt: now, ...NO_LEASE }).where(eq(jobs.id, row.id));
    await childEnded(tx, row.parentId);
    return true;
  });
}

export type BackoffOptions = { baseMs?: number; maxMs?: number; random?: () => number };

/** Doubles from baseMs per attempt up to maxMs, then keeps a random half to a whole of it, so retries spread out. */
export function backoffMs(attempt: number, opts: BackoffOptions = {}): number {
  const { baseMs = BACKOFF_BASE_MS, maxMs = BACKOFF_MAX_MS, random = Math.random } = opts;
  const full = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(full / 2 + (random() * full) / 2);
}

/**
 * The attempt failed. "failed": it runs again after its backoff. "dead": that
 * was the last attempt. "lost": this worker no longer held the job.
 */
export async function fail(
  db: Db,
  lease: Lease,
  error: string,
  opts: BackoffOptions & { now?: Date } = {},
): Promise<"failed" | "dead" | "lost"> {
  const now = opts.now ?? new Date();
  const lastError = error.slice(0, 4000);
  return db.transaction(async (tx) => {
    const row = await lockHeld(tx, lease);
    if (!row) return "lost";
    if (row.attempts >= row.maxAttempts) {
      await tx.update(jobs).set({ status: "dead", lastError, finishedAt: now, ...NO_LEASE }).where(eq(jobs.id, row.id));
      await childEnded(tx, row.parentId);
      return "dead";
    }
    const runAfter = new Date(now.getTime() + backoffMs(row.attempts, opts));
    await tx.update(jobs).set({ status: "failed", lastError, runAfter, ...NO_LEASE }).where(eq(jobs.id, row.id));
    return "failed";
  });
}


/** Hands the job back at once, for a process shutting down. The attempt doesn't count. */
export async function release(db: Db, lease: Lease, now = new Date()): Promise<boolean> {
  const res = await db.update(jobs).set({ status: "queued", attempts: uncount, interruptedAt: now, ...NO_LEASE }).where(held(lease));
  return affected(res) === 1;
}

/** Hands the job back to run at `until`, for work that has to wait (the daily budget). The attempt doesn't count. */
export async function defer(db: Db, lease: Lease, until: Date): Promise<boolean> {
  const res = await db.update(jobs).set({ status: "queued", attempts: uncount, runAfter: until, ...NO_LEASE }).where(held(lease));
  return affected(res) === 1;
}

/** A recurring job finished this round: it runs again at runAfter, on the same row, with fresh attempts. */
export async function rerun(db: Db, lease: Lease, runAfter: Date): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set({ status: "queued", attempts: 0, runAfter, lastError: null, ...NO_LEASE })
    .where(held(lease));
  return affected(res) === 1;
}

/** A parent that just added children hands itself back; it is claimable again once they have all ended. */
export async function waitForChildren(db: Db, lease: Lease): Promise<boolean> {
  const res = await db.update(jobs).set({ status: "queued", attempts: uncount, ...NO_LEASE }).where(held(lease));
  return affected(res) === 1;
}

export const LEASE_EXPIRED = "lease expired: the worker stopped heartbeating";

/**
 * H7: a lease lost to a process that stopped (a deploy that didn't drain, a
 * crash, an out-of-memory kill) is not the job's error, so the first this many
 * don't count as attempts. After that they do: a job that keeps killing its
 * own process still ends dead and told, instead of looping forever.
 */
export const FREE_RECLAIMS = 2;

/**
 * Running jobs whose lease ran out (the process stopped) go back to the
 * queue. The first FREE_RECLAIMS of a job's lost leases hand the attempt
 * back; after those, it counts, and a job out of attempts is dead.
 */
export async function reclaimExpired(db: Db, now = new Date()): Promise<{ requeued: number; dead: number }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: jobs.id, attempts: jobs.attempts, maxAttempts: jobs.maxAttempts, parentId: jobs.parentId, leaseLosses: jobs.leaseLosses })
      .from(jobs)
      .where(and(eq(jobs.status, "running"), lt(jobs.leaseUntil, now)))
      .for("update", { skipLocked: true });
    let dead = 0;
    for (const row of rows) {
      const losses = sql`${jobs.leaseLosses} + 1`;
      if (row.leaseLosses < FREE_RECLAIMS) {
        // A restart, not the job's fault: the attempt doesn't count.
        await tx
          .update(jobs)
          .set({ status: "queued", attempts: uncount, leaseLosses: losses, interruptedAt: now, ...NO_LEASE })
          .where(eq(jobs.id, row.id));
      } else if (row.attempts >= row.maxAttempts) {
        await tx
          .update(jobs)
          .set({ status: "dead", lastError: LEASE_EXPIRED, finishedAt: now, ...NO_LEASE })
          .where(eq(jobs.id, row.id));
        await childEnded(tx, row.parentId);
        dead++;
      } else {
        // Its run_after is already past (it was claimed), so it is claimable at once.
        await tx.update(jobs).set({ status: "queued", leaseLosses: losses, interruptedAt: now, ...NO_LEASE }).where(eq(jobs.id, row.id));
      }
    }
    return { requeued: rows.length - dead, dead };
  }, SHORT);
}

/** Dead jobs Rye hasn't been told about, oldest first. */
export async function deadToAlert(db: Db, limit = 20): Promise<Job[]> {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, "dead"), isNull(jobs.alertedAt)))
    .orderBy(asc(jobs.finishedAt), asc(jobs.id))
    .limit(limit);
}

/** Saves what a dead job's consequences add to its alert. Only the first call counts. */
export async function setDeadNote(db: Db, id: string, note: string): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set({ deadNote: note })
    .where(and(eq(jobs.id, id), eq(jobs.status, "dead"), isNull(jobs.deadNote)));
  return affected(res) === 1;
}

/**
 * Still holds its subject: queued, failed, running, or dead with Rye not yet
 * told (its consequences, such as failing the upload, may not have run).
 */
export const holdsSubject = () =>
  or(inArray(jobs.status, LIVE), and(eq(jobs.status, "dead"), isNull(jobs.alertedAt)));

/** True for exactly one caller: the one that sends the alert. */
export async function claimDeadAlert(db: Db, id: string, now = new Date()): Promise<boolean> {
  const res = await db
    .update(jobs)
    .set({ alertedAt: now })
    .where(and(eq(jobs.id, id), eq(jobs.status, "dead"), isNull(jobs.alertedAt)));
  return affected(res) === 1;
}

/** The alert didn't go out; the next pass tries again. */
export async function unclaimDeadAlert(db: Db, id: string): Promise<void> {
  await db.update(jobs).set({ alertedAt: null }).where(eq(jobs.id, id));
}

/** Raises the waiting jobs on a subject, as /rush does. */
export async function prioritize(db: Db, subject: string, priority: number): Promise<void> {
  await db
    .update(jobs)
    .set({ priority })
    .where(and(eq(jobs.subject, subject), inArray(jobs.status, CLAIMABLE), lt(jobs.priority, priority)));
}

// M1 1.4: mining
/** Queued jobs of a kind on these subjects run now instead of at their look-again time: the lane's mine job ends, its pieces' drivers go on. */
export async function wakeJobs(db: Db, kind: JobKind, subjects: readonly string[], now = new Date()): Promise<number> {
  if (subjects.length === 0) return 0;
  const res = await db
    .update(jobs)
    .set({ runAfter: now })
    .where(and(eq(jobs.kind, kind), inArray(jobs.subject, [...subjects]), eq(jobs.status, "queued"), sql`${jobs.runAfter} > ${now}`));
  return affected(res);
}

/** The recipe a station ran with, on its job row (WP 0.8), so its output traces to exactly what made it. */
export async function recordRecipe(db: Db, id: string, recipe: Recipe): Promise<void> {
  await db.update(jobs).set({ recipe }).where(eq(jobs.id, id));
}

export async function getJob(db: Db, id: string): Promise<Job | null> {
  const [row] = await db.select().from(jobs).where(eq(jobs.id, id));
  return row ?? null;
}

export async function childrenOf(db: Db, parentId: string): Promise<Job[]> {
  return db.select().from(jobs).where(eq(jobs.parentId, parentId)).orderBy(asc(jobs.id));
}

export type JobStats = {
  counts: Record<JobStatus, number>;
  oldestQueued: Pick<Job, "kind" | "subject" | "createdAt"> | null;
  /** The most recent dead jobs, newest first. */
  dead: Job[];
  /** Running jobs whose lease has run out: a worker died and nobody has reclaimed them yet. */
  expired: number;
};

export async function jobStats(db: Db, now = new Date()): Promise<JobStats> {
  const counts = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0])) as Record<JobStatus, number>;
  for (const row of await db.select({ status: jobs.status, n: count() }).from(jobs).groupBy(jobs.status)) counts[row.status] = row.n;
  const [oldest] = await db
    .select({ kind: jobs.kind, subject: jobs.subject, createdAt: jobs.createdAt })
    .from(jobs)
    .where(eq(jobs.status, "queued"))
    .orderBy(asc(jobs.createdAt), asc(jobs.id))
    .limit(1);
  const dead = await db.select().from(jobs).where(eq(jobs.status, "dead")).orderBy(desc(jobs.finishedAt)).limit(5);
  const [{ n: expired }] = await db
    .select({ n: count() })
    .from(jobs)
    .where(and(eq(jobs.status, "running"), lt(jobs.leaseUntil, now)));
  return { counts, oldestQueued: oldest ?? null, dead, expired };
}

/**
 * The idempotency key for one paid call inside a job (Claude, Deepgram, and
 * soon every provider). It is the same on every retry of the job, so the
 * ledger (shared/ledger.ts) reserves a call once: a retry finds the open
 * reservation and reuses it. A call made again after it settled is booked
 * as a second attempt, so the ledger never misses money spent.
 */
export function paidCallKey(job: Pick<Job, "idempotencyKey"> | string, step: string): string {
  return `${typeof job === "string" ? job : job.idempotencyKey}:${step}`;
}

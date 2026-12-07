// Item 4 (Ask and Learn batch C): production logs only errors, so nobody
// could follow an order on Railway. One plain line per order step change:
// the order's seq, the piece id where there is one, the step, the outcome
// and the order's spend so far. Never transcript text, brief text, notes or
// secrets: only names of steps and outcomes.
//
// F9 follow-up (order 2's long-form sat in making for hours with no line):
// longWaits names, for each piece in making or redo for over LONG_WAIT_MS,
// the live jobs it hangs on (kind, status, attempts, lease, next run,
// children), for the log at boot and on each order driver pass, and for
// /retry piece's answer.
import { and, asc, desc, eq, inArray, isNotNull, like, lt, or } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { jobs, orders, pieces, renders } from "./db/schema.ts";
import { orderSpendUsd } from "./ledger.ts";
import { errorText } from "./notify.ts";

/** "2" for <order>-p02, "2a" for -p02a. */
const codeOf = (pieceId: string): string => {
  const m = /-p(\d+)([a-z]?)$/.exec(pieceId);
  return m ? `${Number(m[1])}${m[2]}` : pieceId;
};

/** The order a piece id belongs to: its id up to "-p<n>". */
export const orderOfPiece = (pieceId: string): string => pieceId.replace(/-p\d+[a-z]?$/, "");

export type StepEvent = { orderId: string; pieceId?: string | null; step: string; outcome: string };

/** "order 14 piece 2 (01J...-p02): direct started, $0.42 so far". */
export async function stepLine(db: Conn, e: StepEvent): Promise<string> {
  const [o] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, e.orderId));
  const spent = await orderSpendUsd(db, e.orderId).catch(() => null);
  const who = `order ${o?.seq ?? e.orderId}${e.pieceId ? ` piece ${codeOf(e.pieceId)} (${e.pieceId})` : ""}`;
  return `${who}: ${e.step} ${e.outcome}, ${spent === null ? "spend unknown" : `$${spent.toFixed(2)} so far`}`;
}

/** Logs one step line. Never throws: a log line must not stop an order. */
export async function logStep(db: Conn, e: StepEvent, log: (line: string) => void = (l) => console.log(l)): Promise<void> {
  try {
    log(await stepLine(db, e));
  } catch (err) {
    console.error(`Couldn't log order ${e.orderId}'s step ${e.step}: ${errorText(err)}`);
  }
}

// ---- Long waits ----------------------------------------------------------------------------

/** A piece in making or redo this long without a change is worth a line. */
export const LONG_WAIT_MS = 30 * 60_000;
/** A job due this long ago that nothing has taken is overdue. */
export const OVERDUE_MS = 5 * 60_000;

const LIVE = ["queued", "running", "failed"] as const;

export type LiveJob = {
  id: string;
  kind: string;
  subject: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  leaseUntil: Date | null;
  runAfter: Date;
  pendingChildren: number;
  createdAt: Date;
  updatedAt: Date;
};

export type PieceWait = {
  pieceId: string;
  orderId: string;
  status: string;
  step: string | null;
  since: Date;
  budgetHold: string | null;
  jobs: LiveJob[];
  /** The live children of those jobs that wait on them. */
  children: LiveJob[];
};


const COLS = {
  id: jobs.id,
  kind: jobs.kind,
  subject: jobs.subject,
  status: jobs.status,
  attempts: jobs.attempts,
  maxAttempts: jobs.maxAttempts,
  leaseUntil: jobs.leaseUntil,
  runAfter: jobs.runAfter,
  pendingChildren: jobs.pendingChildren,
  createdAt: jobs.createdAt,
  updatedAt: jobs.updatedAt,
};

/**
 * What one piece waits on: the live jobs on its own subjects (the piece, its
 * renders, <pieceId>:...) and on what it shares (its lane's mining
 * <orderId>:<lane>, the order's enhance family), and the live children of any
 * of them that waits on children.
 */
export async function pieceWait(db: Db, piece: typeof pieces.$inferSelect): Promise<PieceWait> {
  const rs = await db.select({ id: renders.id }).from(renders).where(eq(renders.pieceId, piece.id));
  const subjects = [piece.id, ...rs.map((r) => r.id), `${piece.orderId}:${piece.lane}`, piece.orderId];
  const live = (await db
    .select(COLS)
    .from(jobs)
    .where(and(inArray(jobs.status, [...LIVE]), or(inArray(jobs.subject, subjects), like(jobs.subject, `${piece.id}:%`))))
    .orderBy(desc(jobs.id))) as LiveJob[];
  // The order's own driver and recurring jobs on the order id aren't what the piece waits on.
  const mine = live.filter((j) => j.subject !== piece.orderId || j.kind === "enhance_order" || j.kind === "color_fit");
  const parents = mine.filter((j) => j.pendingChildren > 0).map((j) => j.id);
  const kids = parents.length ? ((await db.select(COLS).from(jobs).where(and(inArray(jobs.parentId, parents), inArray(jobs.status, [...LIVE]))).orderBy(asc(jobs.runAfter)).limit(10)) as LiveJob[]) : [];
  const children = kids.filter((k) => !mine.some((j) => j.id === k.id));
  // A child the piece also waits on directly is listed first: it is the deepest thing holding it.
  const deep = kids.filter((k) => mine.some((j) => j.id === k.id));
  mine.sort((a, b) => Number(deep.some((d) => d.id === b.id)) - Number(deep.some((d) => d.id === a.id)));
  const [o] = await db.select({ budgetHold: orders.budgetHold }).from(orders).where(eq(orders.id, piece.orderId));
  return { pieceId: piece.id, orderId: piece.orderId, status: piece.status, step: piece.step, since: piece.updatedAt, budgetHold: o?.budgetHold ?? null, jobs: mine, children };
}

const iso = (d: Date | null): string => (d ? d.toISOString().replace(/\.\d{3}Z$/, "Z") : "none");
const minutes = (ms: number): string => (ms >= 3_600_000 ? `${Math.floor(ms / 3_600_000)} h ${Math.round((ms % 3_600_000) / 60_000)} min` : `${Math.round(ms / 60_000)} min`);

/** One job in the log's terms. */
export const jobText = (j: LiveJob): string =>
  `${j.kind} ${j.status} (attempts ${j.attempts}/${j.maxAttempts}, lease until ${iso(j.leaseUntil)}, next run ${iso(j.runAfter)}${j.pendingChildren ? `, waiting on ${j.pendingChildren} child job${j.pendingChildren === 1 ? "" : "s"}` : ""})`;

/** The log line for one long wait. */
export async function waitLine(db: Conn, w: PieceWait, now = new Date()): Promise<string> {
  const [o] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, w.orderId));
  const head = `order ${o?.seq ?? w.orderId} piece ${codeOf(w.pieceId)} (${w.pieceId}): ${w.status}${w.step ? ` at ${w.step}` : ""} for ${minutes(now.getTime() - w.since.getTime())}`;
  const held = w.budgetHold ? `; order budget ${w.budgetHold}` : "";
  const on = w.jobs.length ? `; live jobs: ${w.jobs.map(jobText).join("; ")}` : "; no live job";
  const kids = w.children.length ? `; their children: ${w.children.map(jobText).join("; ")}` : "";
  return `${head}${held}${on}${kids}`;
}

/** The pieces in making or redo with no change for LONG_WAIT_MS, in one order or all. */
export async function longWaits(db: Db, opts: { orderId?: string; now?: Date } = {}): Promise<PieceWait[]> {
  const now = opts.now ?? new Date();
  const rows = await db
    .select()
    .from(pieces)
    .where(and(inArray(pieces.status, ["making", "redo"]), lt(pieces.updatedAt, new Date(now.getTime() - LONG_WAIT_MS)), opts.orderId ? eq(pieces.orderId, opts.orderId) : isNotNull(pieces.id)));
  const out: PieceWait[] = [];
  for (const p of rows) out.push(await pieceWait(db, p));
  return out;
}

/** Logs a line per long wait (at boot, and on each order driver pass). Never throws. */
export async function logLongWaits(db: Db, opts: { orderId?: string; now?: Date } = {}, log: (line: string) => void = (l) => console.log(l)): Promise<number> {
  try {
    const waits = await longWaits(db, opts);
    for (const w of waits) log(await waitLine(db, w, opts.now));
    return waits.length;
  } catch (err) {
    console.error(`Couldn't log the long waits: ${errorText(err)}`);
    return 0;
  }
}

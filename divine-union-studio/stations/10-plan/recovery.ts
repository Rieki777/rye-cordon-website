// Recovery (QA B3, 2026-11-19): what Rye can do after something fails, from
// Telegram (/retry order 14, /retry piece 14 2, /retry 42 on an upload) or
// from the review room's Retry and Kill buttons. Each one re-walks the flow
// from the failed step: everything already done and paid is reused (a done
// step passes; a dead job is revived on its own key, so its paid calls,
// keyed by that job, are found again and never paid twice).
//
// The review room's API (fix-review-ux adds the buttons):
//
//   retryOrder(db, orderId)            a failed order goes back (to understanding
//                                      or planning, or producing once it has pieces);
//                                      an order that only has failed pieces retries them all
//   retryPiece(db, pieceId)            a failed piece goes back to making, from its
//                                      failed step; an order that was ready with
//                                      problems goes back to producing
//   killFailedPiece(db, pieceId, why?) drops a failed piece (there is no review gate
//                                      to decide: it never reached review); the why
//                                      is a note through recordFeedback()
//   pieceProblems(pieces)              each failed piece, in plain words, for a card
//   orderProblems(db, orderId)         the same for one order, from the database
//   resumeStoppedOrder(deps, orderId)  an order Rye stopped at its budget (Stop here)
//                                      asks for a new budget on the order_budget card
//                                      again; the pieces Stop here killed wait on it
//
// An order stopped at its budget (orders.budget_hold "stopped") is never
// retried: retryOrder and retryPiece answer budget_stopped, and only a Raise
// on the card (resumeStoppedOrder sends it) lets it spend again. A plan
// failure is retried with a fresh plan job under a new key (the plan step
// makes it): its dead job is not revived, so its run never repeats as it was.
//
// Each answers { ok: true, ... } or { ok: false, reason, status? }, never
// throws for a subject that is gone or not failed. Status moves go through
// shared/status.ts only.
import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { edls, jobs, orderFiles, orderPlans, orders, pieces, renders, uploads } from "../../shared/db/schema.ts";
import { OrderBudgetReached, orderSpendUsd } from "../../shared/ledger.ts";
import { MIN_BUDGET_OVER_USD } from "../../shared/order-budget.ts";
import { recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import type { JobKind } from "../../shared/jobs.ts";
import { laneOf } from "../../shared/lanes.ts";
import { getOrder, sourcesOf } from "../../shared/orders.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { enqueue } from "../../shared/jobs.ts";
import { moveOrder, movePiece, reopenOrderBudget, retryUpload, reviveBudgetStoppedPieces, setPieceStep, type OrderStatus, type PieceStatus } from "../../shared/status.ts";
import { askOrderBudget, type BudgetCardDeps } from "./budget-card.ts";
import type { PieceRetry } from "../../app/web/retry.ts";
import { renderPieceKey } from "../14-render/station.ts";
import { FLOW, ORDER_STEPS, type Step } from "./flow.ts";

export type RecoveryResult =
  | { ok: true; status: OrderStatus | PieceStatus; from: string | null; revived: number; pieces?: number }
  | { ok: false; reason: "not_found" | "not_failed" | "budget_stopped"; status?: string };

/** The order steps' job kinds, for reviving an order's dead jobs. Never order_plan: a plan retry gets a fresh job under a new key. */
const ORDER_KINDS: readonly JobKind[] = ["normalize", "analyze", "sync", "mezz", "color_fit"];

/** Rye chose Stop here on the order's budget: nothing is retried until he raises it. */
const stopped = (o: { budgetHold: string | null } | null): boolean => o?.budgetHold === "stopped";

/**
 * Dead jobs back to queued with fresh attempts and no parent (the driver that
 * waited on them has moved on; a new walk finds them by their key). Returns
 * how many. The key stays, so a paid call made under it is found again.
 */
async function revive(db: Db, kinds: readonly JobKind[], subjects: readonly string[], prefix: string | null): Promise<number> {
  if (!kinds.length || (!subjects.length && !prefix)) return 0;
  const bySubject = or(...[subjects.length ? inArray(jobs.subject, [...subjects]) : undefined, prefix ? like(jobs.subject, `${prefix}%`) : undefined].filter((x) => x !== undefined));
  const [res] = await db
    .update(jobs)
    .set({ status: "queued", attempts: 0, runAfter: new Date(), lastError: null, finishedAt: null, parentId: null, leaseUntil: null, leaseToken: null })
    .where(and(eq(jobs.status, "dead"), inArray(jobs.kind, [...kinds]), bySubject));
  return res.affectedRows;
}

/** The order's uploads: its videos and voice brief through order_files (a reused file too), and any with its order_id. */
export async function orderUploadIds(db: Db, orderId: string): Promise<string[]> {
  const files = await db
    .select({ sourceId: orderFiles.sourceId })
    .from(orderFiles)
    .where(and(eq(orderFiles.orderId, orderId), inArray(orderFiles.status, ["complete", "reused"])));
  const own = await db.select({ sourceId: uploads.sourceId }).from(uploads).where(eq(uploads.orderId, orderId));
  return [...new Set([...files.flatMap((f) => (f.sourceId ? [f.sourceId] : [])), ...own.map((u) => u.sourceId)])];
}

/** Failed orders that wait on this upload (it is one of their files): a /retry of the upload brings them back too. */
export async function failedOrdersOfUpload(db: Db, sourceId: string): Promise<string[]> {
  const viaFiles = await db.select({ orderId: orderFiles.orderId }).from(orderFiles).where(eq(orderFiles.sourceId, sourceId));
  const [up] = await db.select({ orderId: uploads.orderId }).from(uploads).where(eq(uploads.sourceId, sourceId));
  const ids = [...new Set([...viaFiles.map((f) => f.orderId), ...(up?.orderId ? [up.orderId] : [])])];
  if (!ids.length) return [];
  const rows = await db.select({ id: orders.id }).from(orders).where(and(inArray(orders.id, ids), eq(orders.status, "failed")));
  return rows.map((r) => r.id);
}

/**
 * A failed order goes back and its driver walks again from the failed step.
 * Before a plan (or at planning with none): understanding, its failed uploads
 * back to transcribe and its dead jobs revived. A replan that failed: back to
 * planning (the Edit note is still on the gate). An order with pieces:
 * producing. An order that isn't failed but has failed pieces retries them.
 */
export async function retryOrder(db: Db, orderId: string): Promise<RecoveryResult> {
  const order = await getOrder(db, orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (stopped(order)) return { ok: false, reason: "budget_stopped", status: order.status };
  if (order.status !== "failed") {
    // F9: a piece stuck in redo or making (nothing running for it, its last job dead) is retried like a failed one.
    const failed = await retriablePieces(db, orderId);
    if (!failed.length) return { ok: false, reason: "not_failed", status: order.status };
    let revived = 0;
    for (const p of failed) {
      const res = await retryPiece(db, p.id);
      if (res.ok) revived += res.revived;
    }
    const now = await getOrder(db, orderId);
    return { ok: true, status: now?.status ?? order.status, from: null, revived, pieces: failed.length };
  }
  const from = order.failedStage;
  const [made] = await db.select({ id: pieces.id }).from(pieces).where(eq(pieces.orderId, orderId)).limit(1);
  let to: OrderStatus;
  if (made) to = "producing";
  else if (order.planVersion > 0) to = "planning";
  else to = "understanding";
  // Its uploads that failed go back to the stage they failed at (transcribe, for an order's files).
  const ups = await orderUploadIds(db, orderId);
  const failedUps = ups.length ? await db.select({ id: uploads.sourceId }).from(uploads).where(and(inArray(uploads.sourceId, ups), eq(uploads.status, "failed"))) : [];
  for (const u of failedUps) await retryUpload(db, u.id).catch(() => undefined);
  const sources = await sourcesOf(db, orderId);
  const revived = await revive(db, ORDER_KINDS, [orderId, ...sources], `${orderId}:`);
  if (!(await moveOrder(db, orderId, to))) return { ok: false, reason: "not_failed", status: (await getOrder(db, orderId))?.status };
  return { ok: true, status: to, from, revived: revived + failedUps.length };
}

/** The subjects a piece's jobs hang on: the piece, its renders, and its lane's mining. */
async function pieceSubjects(db: Db, piece: PieceRow): Promise<string[]> {
  const rs = await db.select({ id: renders.id }).from(renders).where(eq(renders.pieceId, piece.id));
  return [piece.id, `${piece.orderId}:${piece.lane}`, ...rs.map((r) => r.id)];
}

/**
 * A failed piece goes back to making; its driver walks again from the
 * failed step (the steps before it are done and pass). The failed step's dead
 * jobs come back on their own keys. If its order was ready with problems
 * (in_review), it goes back to producing.
 */
export async function retryPiece(db: Db, pieceId: string): Promise<RecoveryResult> {
  const piece = await getPiece(db, pieceId);
  if (!piece) return { ok: false, reason: "not_found" };
  if (piece.status !== "failed") {
    const stuck = await stuckOf(db, piece);
    if (!stuck) return { ok: false, reason: "not_failed", status: piece.status };
    if (stopped(await getOrder(db, piece.orderId))) return { ok: false, reason: "budget_stopped", status: piece.status };
    return retryStuck(db, piece, stuck);
  }
  if (stopped(await getOrder(db, piece.orderId))) return { ok: false, reason: "budget_stopped", status: piece.status };
  const from = piece.failedStage;
  const def = from ? FLOW.get(from as Step) : undefined;
  const kinds: JobKind[] = def ? [def.kind] : [];
  // A step whose work runs in jobs of other kinds under it: the render family, QC, packaging's covers.
  if (from === "render_master" || from === "render_variants") kinds.push("render_variant", "graphics");
  if (from === "package") kinds.push("cover");
  let revived = await revive(db, kinds, await pieceSubjects(db, piece), `${piece.id}:`);
  // A render whose job finished with failed rows: the job runs again, and plans those rows again under a new attempt.
  if ((from === "render_master" || from === "render_variants") && piece.edlVersion > 0) {
    const key = renderPieceKey(piece.id, piece.edlVersion, from === "render_master" ? "master" : "variants");
    const [res] = await db
      .update(jobs)
      .set({ status: "queued", attempts: 0, runAfter: new Date(), lastError: null, finishedAt: null, parentId: null, leaseUntil: null, leaseToken: null })
      .where(and(eq(jobs.idempotencyKey, key), eq(jobs.status, "done")));
    revived += res.affectedRows;
  }
  // F9: an edit that failed Check gets a fresh Director pass, and the walk starts over to wait for it.
  const fresh = await freshPassIfFailedEdit(db, piece);
  revived += fresh;
  if (!(await movePiece(db, piece.id, "making", { step: fresh ? null : from }))) return { ok: false, reason: "not_failed", status: (await getPiece(db, pieceId))?.status };
  await moveOrder(db, piece.orderId, "producing");
  return { ok: true, status: "making", from, revived };
}

// ---- F9: stuck pieces ---------------------------------------------------------------------

/** A job still pending, leased or waiting to retry. */
const LIVE_JOB = new Set(["queued", "running", "failed"]);

/** Every kind of job a piece's own work runs as, for reviving a stuck one. */
const PIECE_KINDS: readonly JobKind[] = ["piece_advance", "direct", "direct_revise", "render_piece", "render_variant", "graphics", "qc", "critic", "package", "cover"];

/** The jobs on a piece's own subjects (the piece, its renders, `<pieceId>:...`), newest first. Never the lane's shared mining. */
async function jobsOfPiece(db: Db, piece: PieceRow) {
  const rs = await db.select({ id: renders.id }).from(renders).where(eq(renders.pieceId, piece.id));
  return db
    .select({ id: jobs.id, kind: jobs.kind, status: jobs.status, lastError: jobs.lastError, payload: jobs.payload })
    .from(jobs)
    .where(or(inArray(jobs.subject, [piece.id, ...rs.map((r) => r.id)]), like(jobs.subject, `${piece.id}:%`)))
    .orderBy(desc(jobs.id));
}

/** A piece left where Rye can't act: in redo or making, nothing running for it, its last job dead. */
export type Stuck = { status: "redo" | "making"; jobId: string; kind: string; error: string | null };

/**
 * F9 (order 2, 2026-12-06): a Redo whose revise job died left the piece in
 * redo, and a piece whose last job died with no driver left sat in making;
 * neither shows a Retry. A piece is stuck when no job of its own is pending,
 * leased or retrying, and its last one is dead (for a redo: the revise of
 * the note it holds now). Null otherwise.
 */
export async function stuckOf(db: Db, piece: PieceRow): Promise<Stuck | null> {
  if (piece.status !== "redo" && piece.status !== "making") return null;
  const rows = await jobsOfPiece(db, piece);
  if (rows.some((r) => LIVE_JOB.has(r.status))) return null;
  const last =
    piece.status === "redo"
      ? rows.find((r) => r.kind === "direct_revise" && piece.redoNote !== null && (r.payload as { note?: string; critic?: boolean } | null)?.note === piece.redoNote && !(r.payload as { critic?: boolean }).critic)
      : rows[0];
  if (last?.status !== "dead") return null;
  return { status: piece.status, jobId: last.id, kind: last.kind, error: last.lastError };
}

/** The order's failed pieces and the ones stuck in redo or making. */
async function retriablePieces(db: Db, orderId: string): Promise<PieceRow[]> {
  const rows = await db.select().from(pieces).where(and(eq(pieces.orderId, orderId), inArray(pieces.status, ["failed", "redo", "making"])));
  const out: PieceRow[] = [];
  for (const p of rows) if (p.status === "failed" || (await stuckOf(db, p))) out.push(p);
  return out;
}

/** A dead job back to queued with fresh attempts and no parent, by id. */
async function reviveJob(db: Db, id: string): Promise<number> {
  const [res] = await db
    .update(jobs)
    .set({ status: "queued", attempts: 0, runAfter: new Date(), lastError: null, finishedAt: null, parentId: null, leaseUntil: null, leaseToken: null })
    .where(and(eq(jobs.id, id), eq(jobs.status, "dead")));
  return res.affectedRows;
}

/** The key of a retry's fresh Director pass, one per EDL version it replaces. */
export const freshDirectKey = (pieceId: string, edlVersion: number): string => `direct:${pieceId}:retry-v${edlVersion}`;

/**
 * F9: a piece whose current edit failed Check gets a fresh Director pass on a
 * retry (the direct step waits for it), so the walk goes on with a new edit
 * rather than the one Rye can only Redo. Returns 1 when it queued one, else 0.
 */
async function freshPassIfFailedEdit(db: Db, piece: PieceRow): Promise<number> {
  if (piece.edlVersion === 0) return 0;
  const [edl] = await db.select({ checkOk: edls.checkOk }).from(edls).where(and(eq(edls.pieceId, piece.id), eq(edls.version, piece.edlVersion)));
  if (!edl || edl.checkOk) return 0;
  const res = await enqueue(db, { kind: "direct", subject: piece.id, idempotencyKey: freshDirectKey(piece.id, piece.edlVersion), laneId: piece.lane, payload: {} });
  return res.created ? 1 : reviveJob(db, res.id);
}

/**
 * F9: a stuck piece starts again from its last good step. In redo: its
 * revise runs again, with Rye's note kept. In making: its dead jobs come
 * back, and a missing edit, or one that failed Check, gets a fresh Director
 * pass first (the direct step waits for it); then the driver walks again.
 */
async function retryStuck(db: Db, piece: PieceRow, stuck: Stuck): Promise<RecoveryResult> {
  if (stuck.status === "redo") {
    const revived = await reviveJob(db, stuck.jobId);
    return { ok: true, status: "redo", from: "revise", revived };
  }
  let revived = await revive(db, PIECE_KINDS, await pieceSubjects(db, piece), `${piece.id}:`);
  revived += await freshPassIfFailedEdit(db, piece);
  const from = piece.step;
  await setPieceStep(db, piece.id, null);
  await moveOrder(db, piece.orderId, "producing");
  return { ok: true, status: "making", from, revived };
}

/**
 * An order Rye stopped at its budget, back on the order_budget card: the hold
 * goes from stopped to held, the pieces Stop here killed go back to making
 * (their paid work waits on the hold), and the card asks again, Raise or Stop
 * here. Nothing spends until he raises it. budget_stopped's opposite:
 * not_failed when the order isn't stopped, or is done or killed.
 */
export async function resumeStoppedOrder(deps: BudgetCardDeps, orderId: string): Promise<RecoveryResult> {
  const { db } = deps;
  const order = await getOrder(db, orderId);
  if (!order) return { ok: false, reason: "not_found" };
  if (!stopped(order) || order.status === "done" || order.status === "killed") return { ok: false, reason: "not_failed", status: order.status };
  if (!(await reopenOrderBudget(db, orderId))) return { ok: false, reason: "not_failed", status: order.status };
  const revived = await reviveBudgetStoppedPieces(db, orderId);
  if (revived) await moveOrder(db, orderId, "producing");
  const [plan] = await db.select({ estUsd: orderPlans.estUsd }).from(orderPlans).where(and(eq(orderPlans.orderId, orderId), eq(orderPlans.version, order.planVersion)));
  const spentUsd = await orderSpendUsd(db, orderId);
  const budgetUsd = order.budgetUsd ?? 0;
  // What is left of the estimate, at least the budget's floor over it: what the card says the rest needs.
  const needUsd = Math.max(MIN_BUDGET_OVER_USD, Math.round(((plan?.estUsd ?? 0) - spentUsd) * 100) / 100);
  await askOrderBudget(deps, new OrderBudgetReached(`order ${order.seq} asks for a new budget`, { orderId, spentUsd, budgetUsd, needUsd, stopped: false }, new Date()));
  const now = await getOrder(db, orderId);
  return { ok: true, status: now?.status ?? order.status, from: null, revived };
}

/**
 * Drops a failed piece: it never reached review, so there is no gate to
 * decide. Rye's why, if he gave one, is a note on the piece. The order
 * finishes once its other pieces are decided.
 */
export async function killFailedPiece(db: Db, pieceId: string, why: string | null = null, via: "telegram" | "web" | "mcp" = "web"): Promise<RecoveryResult> {
  const piece = await getPiece(db, pieceId);
  if (!piece) return { ok: false, reason: "not_found" };
  if (piece.status !== "failed") return { ok: false, reason: "not_failed", status: piece.status };
  if (!(await movePiece(db, piece.id, "killed"))) return { ok: false, reason: "not_failed", status: (await getPiece(db, pieceId))?.status };
  if (why?.trim()) await recordFeedback(db, { lane: laneOf(piece.lane).id, stage: "edit", target: targetRef("piece", piece.id), text: why.trim(), via });
  return { ok: true, status: "killed", from: piece.failedStage, revived: 0 };
}

// ---- In plain words ---------------------------------------------------------------------

/** What each step is, for Rye. */
const STEP_WORDS: Record<string, string> = {
  normalize: "reading the videos",
  transcribe: "transcribing",
  analyze: "listening to the videos",
  sync: "lining up the angles",
  plan: "planning",
  mine: "finding its moments",
  direct: "the edit",
  enhance: "cleaning the sound and picture",
  render_master: "the render",
  qc_master: "the quality check",
  critic: "the review pass",
  render_variants: "the platform versions",
  qc_variants: "the quality check",
  package: "packaging",
  review: "opening its review",
};

export const stepWords = (step: string | null): string => (step ? (STEP_WORDS[step] ?? step.replace(/_/g, " ")) : "a step");

/** "Claude API overloaded" out of "mining failed: Claude API overloaded": the reason, first line, short. */
export function plainReason(error: string | null): string {
  const line = (error ?? "no reason recorded").split("\n")[0]!.trim();
  const m = /^[^:]{0,48}\b(failed|stopped)\b[^:]{0,24}:\s*(.+)$/.exec(line);
  const out = (m ? m[2]! : line).replace(/—|–/g, ",");
  return out.length > 140 ? `${out.slice(0, 139)}…` : out;
}

/** "2" for p02, "2a" for p02a: how Rye names a piece. */
export function pieceCode(piece: Pick<PieceRow, "id" | "n">): string {
  const m = /-p(\d+)([a-z]?)$/.exec(piece.id);
  return m ? `${Number(m[1])}${m[2]}` : String(piece.n);
}

export type PieceProblem = { pieceId: string; code: string; step: string | null; text: string };

/** Each failed piece in plain words: "Piece 2a failed at finding its moments: Claude API overloaded." */
export function pieceProblems(rows: readonly Pick<PieceRow, "id" | "n" | "status" | "failedStage" | "lastError">[]): PieceProblem[] {
  return rows
    .filter((p) => p.status === "failed")
    .map((p) => ({ pieceId: p.id, code: pieceCode(p), step: p.failedStage, text: `Piece ${pieceCode(p)} failed at ${stepWords(p.failedStage)}: ${plainReason(p.lastError)}.` }));
}

export async function orderProblems(db: Db, orderId: string): Promise<PieceProblem[]> {
  return pieceProblems(await db.select().from(pieces).where(eq(pieces.orderId, orderId)));
}

/** The message when an order has nothing left making but some pieces failed. */
export function problemsMessage(seq: number, problems: readonly PieceProblem[], ready: number): string {
  const n = problems.length;
  const head = `Order ${seq} is ready with problems: ${n} piece${n === 1 ? "" : "s"} failed${ready ? `, ${ready} ready to review` : ""}.`;
  const first = problems[0];
  const how = `/retry order ${seq} tries ${n === 1 ? "it" : "them"} again${first && n > 1 ? `, /retry piece ${seq} ${first.code} just one` : ""}. Kill drops one in the review room.`;
  return [head, ...problems.slice(0, 8).map((p) => p.text), ...(n > 8 ? [`${n - 8} more in the review room.`] : []), how].join("\n");
}

/** The order steps, for a caller that wants to know an order failed before its plan. */
export const isOrderStep = (step: string | null): boolean => !!step && (ORDER_STEPS as readonly string[]).includes(step);

/**
 * The review room's Retry (app/web/retry.ts PieceRetry), wired in
 * app/main.ts: retryPiece, with its refusals in words Rye reads.
 */
export const roomPieceRetry: PieceRetry = {
  retryPiece: async (db, pieceId) => {
    const res = await retryPiece(db, pieceId);
    if (res.ok) return { ok: true };
    if (res.reason === "budget_stopped") return { ok: false, why: "This order was stopped at its budget, so nothing in it is retried. /retry order in Telegram asks you for a new budget." };
    if (res.reason === "not_found") return { ok: false, why: "That piece is gone." };
    return { ok: false, why: `This piece is ${(res.status ?? "not failed").replace(/_/g, " ")} now, so there is nothing to retry.` };
  },
};

// The only module that changes uploads.status, clips.state, gates.status, orders.status, orders.budget_hold or pieces.status.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { CLIP_STATES, GATE_STATUSES, ORDER_STATUSES, PIECE_STATUSES, UPLOAD_STATUSES, clips, gates, orders, pieces, uploads } from "./db/schema.ts";

export type UploadStatus = (typeof UPLOAD_STATUSES)[number];
export type ClipState = (typeof CLIP_STATES)[number];
export type GateStatus = (typeof GATE_STATUSES)[number];
export type Stage = "capture" | "transcribe" | "story_brain" | "cut";

type Settled = Exclude<UploadStatus, "failed">;

// For each target: the statuses it may be entered from.
const UPLOAD_FROM: Record<UploadStatus, readonly UploadStatus[]> = {
  receiving: ["failed"],
  received: ["receiving", "failed"],
  // briefed or cut -> transcribed re-runs the story brain after a late note.
  transcribed: ["received", "briefed", "cut", "failed"],
  // failed -> briefed retries a failed cut.
  briefed: ["transcribed", "failed"],
  cut: ["briefed"],
  // The cut stage fails from briefed instead; see failUpload.
  failed: ["receiving", "received", "transcribed"],
  killed: ["receiving", "received", "transcribed", "briefed", "cut", "failed"],
};

const CLIP_FROM: Record<ClipState, readonly ClipState[]> = {
  drafted: ["redo"],
  // redo -> in_review puts a card back when a Redo run fails.
  in_review: ["drafted", "redo"],
  redo: ["in_review"],
  approved: ["in_review"],
  killed: ["drafted", "in_review", "redo"],
};

const RETRY_TO: Record<Stage, Settled> = {
  capture: "receiving",
  transcribe: "received",
  story_brain: "transcribed",
  cut: "briefed",
};

export class IllegalTransition extends Error {}

/** A file the drop page put straight in R2 (origin web) is already received, like an idea. */
export function initialUploadStatus(kind: "media" | "idea", origin: "telegram" | "drive" | "web" = "telegram"): UploadStatus {
  return kind === "idea" || origin === "web" ? "received" : "receiving";
}

export async function transitionUpload(db: Db, sourceId: string, to: Settled): Promise<void> {
  const [res] = await db
    .update(uploads)
    .set({ status: to, failedStage: null, lastError: null, leaseUntil: null, leaseToken: null })
    .where(and(eq(uploads.sourceId, sourceId), inArray(uploads.status, [...UPLOAD_FROM[to]])));
  if (res.affectedRows !== 1) throw new IllegalTransition(`upload ${sourceId} cannot move to ${to}`);
}

/**
 * transcribed -> briefed, but only while Rye's note is still the one the
 * brief was written with. Returns false when a note came in mid-run: the
 * upload stays transcribed and its claim is handed back, so the story brain
 * runs again at once. One statement decides it, so the cut stage never
 * claims a brief that is already stale.
 */
export async function briefUpload(db: Db, sourceId: string, note: string | null): Promise<boolean> {
  const [res] = await db
    .update(uploads)
    .set({ status: "briefed", failedStage: null, lastError: null, leaseUntil: null, leaseToken: null })
    .where(
      and(
        eq(uploads.sourceId, sourceId),
        eq(uploads.status, "transcribed"),
        note === null ? isNull(uploads.note) : eq(uploads.note, note),
      ),
    );
  if (res.affectedRows === 1) return true;
  const [row] = await db.select({ status: uploads.status, note: uploads.note }).from(uploads).where(eq(uploads.sourceId, sourceId));
  if (row?.status !== "transcribed" || row.note === note) throw new IllegalTransition(`upload ${sourceId} cannot move to briefed`);
  await db.update(uploads).set({ leaseUntil: null, leaseToken: null }).where(eq(uploads.sourceId, sourceId));
  return false;
}

/**
 * Returns false when the upload was already failed or killed, or had moved
 * past the stage, so the caller stays quiet. Only the cut stage fails a
 * briefed upload: a story-brain error thrown after the brief was saved
 * leaves the upload briefed. onlyFrom narrows it to one status: a dead job
 * fails its upload only if the upload is still waiting for that job's stage.
 */
export async function failUpload(
  db: Db,
  sourceId: string,
  stage: Stage,
  error: string,
  opts: { onlyFrom?: UploadStatus } = {},
): Promise<boolean> {
  const allowed: readonly UploadStatus[] = stage === "cut" ? ["briefed"] : UPLOAD_FROM.failed;
  const from = opts.onlyFrom ? allowed.filter((s) => s === opts.onlyFrom) : allowed;
  if (from.length === 0) return false;
  const [res] = await db
    .update(uploads)
    .set({ status: "failed", failedStage: stage, lastError: error.slice(0, 4000), leaseUntil: null, leaseToken: null })
    .where(and(eq(uploads.sourceId, sourceId), inArray(uploads.status, [...from])));
  return res.affectedRows === 1;
}

/** Returns false when there was nothing left to kill. */
export async function killUpload(db: Db, sourceId: string): Promise<boolean> {
  const [res] = await db
    .update(uploads)
    .set({ status: "killed", leaseUntil: null, leaseToken: null })
    .where(and(eq(uploads.sourceId, sourceId), inArray(uploads.status, [...UPLOAD_FROM.killed])));
  await killClipsOf(db, sourceId);
  return res.affectedRows === 1;
}

export async function retryUpload(db: Db, sourceId: string): Promise<Settled> {
  const [row] = await db
    .select({ status: uploads.status, failedStage: uploads.failedStage })
    .from(uploads)
    .where(eq(uploads.sourceId, sourceId));
  if (!row || row.status !== "failed") throw new IllegalTransition(`upload ${sourceId} is not failed`);
  const to = RETRY_TO[row.failedStage as Stage];
  if (!to) throw new IllegalTransition(`upload ${sourceId} failed at unknown stage ${row.failedStage}`);
  await transitionUpload(db, sourceId, to);
  return to;
}

export type ClipUpdate = {
  cardMessageId?: number;
  redoPromptMessageId?: number | null;
  redoNote?: string | null;
  incrementRedo?: boolean;
};

export async function transitionClip(db: Conn, clipId: string, to: ClipState, update: ClipUpdate = {}): Promise<void> {
  const { incrementRedo, ...fields } = update;
  const [res] = await db
    .update(clips)
    .set({
      state: to,
      leaseUntil: null,
      leaseToken: null,
      ...fields,
      ...(incrementRedo ? { redoCount: sql`${clips.redoCount} + 1` } : {}),
    })
    .where(and(eq(clips.clipId, clipId), inArray(clips.state, [...CLIP_FROM[to]])));
  if (res.affectedRows !== 1) throw new IllegalTransition(`clip ${clipId} cannot move to ${to}`);
}

/** Kills the upload's clips that are still live. Their open gates expire: nothing is left to decide. */
export async function killClipsOf(db: Db, sourceId: string): Promise<number> {
  const [res] = await db
    .update(clips)
    .set({ state: "killed", leaseUntil: null, leaseToken: null })
    .where(and(eq(clips.sourceId, sourceId), inArray(clips.state, [...CLIP_FROM.killed])));
  const ofUpload = db.select({ clipId: clips.clipId }).from(clips).where(eq(clips.sourceId, sourceId));
  await db
    .update(gates)
    .set({ status: "expired", version: sql`${gates.version} + 1` })
    .where(and(eq(gates.status, "open"), inArray(gates.subjectRef, ofUpload)));
  return res.affectedRows;
}

// A gate is decided once, with two exceptions: a failed Redo puts its card back,
// and Kill may follow a Redo still waiting, as CLIP_FROM.killed allows.
const GATE_FROM: Record<GateStatus, readonly GateStatus[]> = {
  open: ["redo"],
  // redo -> approved: G0's Approve while its Edit still waits for a note (M1 1.2; only order_plan effects allow it).
  approved: ["open", "redo"],
  redo: ["open"],
  killed: ["open", "redo"],
  expired: ["open"],
  // A compare gate (WP 0.8) is decided once, whatever the pick.
  decided: ["open"],
};

export type GateUpdate = Partial<Pick<typeof gates.$inferInsert, "decisionNote" | "decidedBy" | "decidedVia" | "decidedAt">>;

/**
 * Moves the gate to `to`, but only while it is still at `version` and in a
 * status `to` may be entered from; the version goes up by one. Returns false
 * otherwise and changes nothing: a stale version is an answer, not an error.
 */
export async function transitionGate(conn: Conn, gateId: string, to: GateStatus, version: number, update: GateUpdate = {}): Promise<boolean> {
  const [res] = await conn
    .update(gates)
    .set({ status: to, version: sql`${gates.version} + 1`, ...update })
    .where(and(eq(gates.id, gateId), eq(gates.version, version), inArray(gates.status, [...GATE_FROM[to]])));
  return res.affectedRows === 1;
}

// M1 1.1: drop. Every order status and transition M1 needs, in full, so later
// packages add none. A drop starts as a draft; Send plus every file safe makes
// it submitted; 1.2 and later packages move it on from there.
export { ORDER_STATUSES };
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** For each target: the statuses an order may enter it from. A draft is only ever created. */
export const ORDER_FROM: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: [],
  submitted: ["draft"],
  // failed -> understanding (and on) is a retry from where it failed.
  understanding: ["submitted", "failed"],
  // plan_review -> planning is Rye's Edit at G0: a new plan.
  planning: ["understanding", "plan_review", "failed"],
  plan_review: ["planning"],
  // in_review -> producing: a Redo puts a piece back in the making.
  producing: ["plan_review", "in_review", "failed"],
  in_review: ["producing"],
  done: ["in_review"],
  killed: ["draft", "submitted", "understanding", "planning", "plan_review", "producing", "in_review", "failed"],
  failed: ["submitted", "understanding", "planning", "plan_review", "producing", "in_review"],
};

export type OrderUpdate = Partial<
  Pick<typeof orders.$inferInsert, "submittedAt" | "planVersion" | "tgAckMessageId" | "failedStage" | "lastError">
>;

/** Moves the order to `to` from a status ORDER_FROM allows; false (and no change) otherwise. */
export async function moveOrder(conn: Conn, orderId: string, to: OrderStatus, update: OrderUpdate = {}): Promise<boolean> {
  const from = ORDER_FROM[to];
  if (from.length === 0) return false;
  const clear = to === "failed" ? {} : { failedStage: null, lastError: null };
  const [res] = await conn
    .update(orders)
    .set({ status: to, ...clear, ...update })
    .where(and(eq(orders.id, orderId), inArray(orders.status, [...from])));
  return res.affectedRows === 1;
}

/** moveOrder that throws IllegalTransition instead of answering false. */
export async function transitionOrder(conn: Conn, orderId: string, to: OrderStatus, update: OrderUpdate = {}): Promise<void> {
  if (!(await moveOrder(conn, orderId, to, update))) throw new IllegalTransition(`order ${orderId} cannot move to ${to}`);
}

/** Fails the order at a stage, with the error. False when it was already failed, killed or done. */
export async function failOrder(conn: Conn, orderId: string, stage: string, error: string): Promise<boolean> {
  return moveOrder(conn, orderId, "failed", { failedStage: stage.slice(0, 32), lastError: error.slice(0, 4000) });
}

/** False when there was nothing left to kill. */
export async function killOrder(conn: Conn, orderId: string): Promise<boolean> {
  return moveOrder(conn, orderId, "killed");
}

// Red team H5: an order's budget and its hold. The hold is the order's pause
// state for spending (orders.budget_hold): held waits on Rye's Raise or Stop
// here (an order_budget gate), stopped spends nothing more. Only here.

/** G0's Approve: what the order may spend in all. */
export async function setOrderBudget(conn: Conn, orderId: string, budgetUsd: number): Promise<void> {
  await conn.update(orders).set({ budgetUsd, budgetHold: null }).where(eq(orders.id, orderId));
}

/** The next paid call would pass the budget: the order pauses. False when it was already held or stopped. */
export async function holdOrderBudget(conn: Conn, orderId: string): Promise<boolean> {
  const [res] = await conn.update(orders).set({ budgetHold: "held" }).where(and(eq(orders.id, orderId), isNull(orders.budgetHold)));
  return res.affectedRows === 1;
}

/** Rye's Raise: the new budget, and the order goes on. False unless it was held. */
export async function raiseOrderBudget(conn: Conn, orderId: string, budgetUsd: number): Promise<boolean> {
  const [res] = await conn.update(orders).set({ budgetUsd, budgetHold: null }).where(and(eq(orders.id, orderId), eq(orders.budgetHold, "held")));
  return res.affectedRows === 1;
}

/** Rye's Stop here: the order spends nothing more. False unless it was held. */
export async function stopOrderBudget(conn: Conn, orderId: string): Promise<boolean> {
  const [res] = await conn.update(orders).set({ budgetHold: "stopped" }).where(and(eq(orders.id, orderId), eq(orders.budgetHold, "held")));
  return res.affectedRows === 1;
}

/** What Stop here writes on the pieces it kills (shared/order-budget.ts), so a resume finds exactly those. */
export const BUDGET_STOP_NOTE = "the order was stopped at its budget";

/**
 * fix-flow: /retry order N after Stop here asks Rye for a new budget on the
 * order_budget card again: stopped goes back to held, which the card decides
 * (Raise lifts it, Stop here stops it again). False unless it was stopped.
 */
export async function reopenOrderBudget(conn: Conn, orderId: string): Promise<boolean> {
  const [res] = await conn.update(orders).set({ budgetHold: "held" }).where(and(eq(orders.id, orderId), eq(orders.budgetHold, "stopped")));
  return res.affectedRows === 1;
}

/**
 * With the budget reopened, the pieces Stop here killed (and only those:
 * killed with BUDGET_STOP_NOTE) go back to making, on the step they were
 * on; their paid work waits on the hold until Rye raises it. The one move
 * out of killed, and only for these. Returns how many.
 */
export async function reviveBudgetStoppedPieces(conn: Conn, orderId: string): Promise<number> {
  const [res] = await conn
    .update(pieces)
    .set({ status: "making", lastError: null, failedStage: null })
    .where(and(eq(pieces.orderId, orderId), eq(pieces.status, "killed"), eq(pieces.lastError, BUDGET_STOP_NOTE)));
  return res.affectedRows;
}

// M1 1.2: orders. Every piece status and transition M1 needs. A row is made
// queued (or dropped) at G0's Approve; the flow driver makes it; G-final (1.7)
// approves, redoes or kills it.
export { PIECE_STATUSES };
export type PieceStatus = (typeof PIECE_STATUSES)[number];

/** For each target: the statuses a piece may enter it from. planned and dropped are only ever created. */
export const PIECE_FROM: Record<PieceStatus, readonly PieceStatus[]> = {
  planned: [],
  dropped: [],
  queued: [],
  // failed -> making is a retry from where it failed; redo -> making is a Redo's new version.
  making: ["queued", "redo", "failed"],
  // redo -> in_review: a Redo's revise ended without a new version (Check failed twice, or another
  // edit took the version), so review reopens on the current one (stations/05-review/piece-review.ts).
  in_review: ["making", "redo"],
  redo: ["in_review"],
  approved: ["in_review"],
  killed: ["queued", "making", "in_review", "redo", "failed"],
  failed: ["queued", "making", "redo"],
};

export type PieceUpdate = Partial<
  Pick<typeof pieces.$inferInsert, "step" | "edlVersion" | "redoCount" | "redoNote" | "failedStage" | "lastError" | "priority">
>;

/** Moves the piece to `to` from a status PIECE_FROM allows; false (and no change) otherwise. */
export async function movePiece(conn: Conn, pieceId: string, to: PieceStatus, update: PieceUpdate = {}): Promise<boolean> {
  const from = PIECE_FROM[to];
  if (from.length === 0) return false;
  const clear = to === "failed" ? {} : { failedStage: null, lastError: null };
  const [res] = await conn
    .update(pieces)
    .set({ status: to, ...clear, ...update })
    .where(and(eq(pieces.id, pieceId), inArray(pieces.status, [...from])));
  return res.affectedRows === 1;
}

/** movePiece that throws IllegalTransition instead of answering false. */
export async function transitionPiece(conn: Conn, pieceId: string, to: PieceStatus, update: PieceUpdate = {}): Promise<void> {
  if (!(await movePiece(conn, pieceId, to, update))) throw new IllegalTransition(`piece ${pieceId} cannot move to ${to}`);
}

/** Kills every piece of the order that is still alive. Returns how many. */
export async function killPiecesOf(conn: Conn, orderId: string): Promise<number> {
  const [res] = await conn
    .update(pieces)
    .set({ status: "killed" })
    .where(and(eq(pieces.orderId, orderId), inArray(pieces.status, [...PIECE_FROM.killed])));
  return res.affectedRows;
}

// M1 1.4: the Director
/** The newest EDL version of a piece. Not a status: written with the edls row, in the same transaction. */
export async function setPieceEdlVersion(conn: Conn, pieceId: string, version: number): Promise<void> {
  await conn.update(pieces).set({ edlVersion: version }).where(eq(pieces.id, pieceId));
}

/** The flow step a piece is on. Not a status: the driver records where it stands. */
export async function setPieceStep(conn: Conn, pieceId: string, step: string | null): Promise<boolean> {
  // Only a change writes, so the piece's updated_at says when it last moved (shared/order-log.ts long waits).
  const [res] = await conn
    .update(pieces)
    .set({ step })
    .where(and(eq(pieces.id, pieceId), sql`NOT (${pieces.step} <=> ${step})`));
  return res.affectedRows === 1;
}

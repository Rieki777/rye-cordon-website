// The order jobs (M1 1.2, worker role): the two flow drivers, the planner
// and its replan. Each driver is a scheduler plus a handler like 0.2's stage
// specs: one live job per order (or piece) walks the flow
// (stations/10-plan/flow.ts) from where it stands, waits on the jobs it
// started (fan-in), and looks again later when the work is made elsewhere.
import { and, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { gates, orders, pieces } from "../shared/db/schema.ts";
import { ensureJob, wakeJobs, type Job } from "../shared/jobs.ts";
import { errorText } from "../shared/notify.ts";
import { getOrder } from "../shared/orders.ts";
import { getPiece, piecesOf, writePieceJson } from "../shared/pieces.ts";
import { failOrder, moveOrder, movePiece, setPieceStep } from "../shared/status.ts";
import { FLOW, ORDER_GROUPS, PIECE_GROUPS, advance } from "../stations/10-plan/flow.ts";
import { buildOrderSheet, planOrder, replanOrder, trySendCard, type PlanDeps } from "../stations/10-plan/plan.ts";
import { pieceProblems, problemsMessage } from "../stations/10-plan/recovery.ts";
import { settleVoiceEditNotes } from "../stations/10-plan/edit-note.ts";
import { registerOrderSteps } from "../stations/10-plan/steps.ts";
import { enqueueMakingMedia } from "../stations/09-normalize/steps.ts";
import { pingOrder } from "../stations/05-review/piece-review.ts";
import { registerDirectSteps } from "../stations/12-direct/steps.ts";
import { registerQcSteps } from "../stations/15-qc/loop.ts";
import { orderDoneLine } from "../stations/05-review/order-card.ts";
import { registerEnhanceStep } from "../stations/13-enhance/steps.ts";
import type { Ctx } from "./context.ts";
import type { Db } from "../shared/db/client.ts";
import { logLongWaits, logStep } from "../shared/order-log.ts";
import { healStuckPieces } from "./direct-jobs.ts";
import { submitBotDrafts } from "../stations/01-capture/bot-order.ts";
import type { JobSpec, Outcome } from "./worker.ts";

// M1 1.2: the app's flow gets 1.2's steps once, when the worker loads.
registerOrderSteps();
// M1 1.4: mining and the Director.
registerDirectSteps();
// M1 1.3: enhance, beside direct (it reads the moments mining picked).
registerEnhanceStep();
// M1 1.8: QC and the vision critic (after 1.5's render steps, by their names).
registerQcSteps();

/** A driver whose work is made elsewhere looks again this often. */
export const LOOK_AGAIN_MS = 30_000;
/** An order in production checks on its pieces this often. */
export const PRODUCING_CHECK_MS = 60_000;
/** The step a piece is left on once every registered step is done. */
export const END_STEP = "end";

const later = (ms: number): Date => new Date(Date.now() + ms);
const planDeps = (ctx: Ctx): PlanDeps => ctx.deps;

const DRIVEN = ["submitted", "understanding", "producing", "in_review"] as const;
const LIVE_PIECE = ["queued", "making", "in_review", "redo", "approved", "failed"] as const;
/** Nothing left making: waiting on Rye (in review, or failed and needing a retry or a kill) or approved. */
const SETTLED_PIECE: ReadonlySet<string> = new Set(["in_review", "approved", "failed"]);
/** "Ready with problems" is said once per set of failed pieces (a restart may say it once more). */
const PROBLEMS_MUTE_MS = 7 * 24 * 3_600_000;

export const orderAdvanceSpec: JobSpec = {
  kind: "order_advance",
  schedule: async (ctx) => {
    // Planning with no plan yet is driven too: a plan job that ended without a plan gets a new one, and one that died fails the order (stations/10-plan/steps.ts).
    const rows = await ctx.deps.db
      .select({ id: orders.id, lane: orders.lane })
      .from(orders)
      .where(or(inArray(orders.status, [...DRIVEN]), and(eq(orders.status, "planning"), eq(orders.planVersion, 0))));
    for (const r of rows) await ensureJob(ctx.deps.db, { kind: "order_advance", subject: r.id, laneId: r.lane });
    await resendMissingCards(ctx);
    // G6: a video order from the bot goes once its minute is up and its videos are copied from Telegram.
    await submitBotDrafts(ctx.deps).catch((err) => console.error(`Bot orders weren't sent on: ${errorText(err)}`));
  },
  run: async (ctx, job: Job): Promise<Outcome> => {
    const { db, messenger } = ctx.deps;
    const order = await getOrder(db, job.subject);
    if (!order) return { done: true, worked: false };
    if (order.status === "submitted") await moveOrder(db, order.id, "understanding");
    const status = (await getOrder(db, order.id))?.status;
    const current = await getOrder(db, order.id);
    if (status === "understanding" || (status === "planning" && current?.planVersion === 0)) {
      const res = await advance(FLOW, ORDER_GROUPS, { ctx, orderId: order.id, pieceId: null, driverJobId: job.id });
      await noteOrderStep(db, order.id, res.state === "finished" ? "understanding" : res.at, res.state === "finished" ? "done" : res.state === "failed" ? "failed" : "started");
      if (res.state === "children") return { waitForChildren: true };
      if (res.state === "waiting") return { defer: later(LOOK_AGAIN_MS) };
      if (res.state === "failed") {
        // The plan step fails the order itself and says so; anything else is said here.
        if (await failOrder(db, order.id, res.at, res.error)) await messenger.send(`Order ${order.seq} stopped at ${res.at}: ${res.error}`).catch(() => undefined);
        return { done: true };
      }
      return { done: true };
    }
    if (status === "producing" || status === "in_review") {
      // QA M9: the mezzanines wait for G0's Approve; queued once (their keys).
      await enqueueMakingMedia(db, order.id, order.lane);
      await noteOrderStep(db, order.id, "pieces", status === "producing" ? "in the making" : "ready for Rye");
      // F9: a piece whose last job died with nothing running (a dead revise, a dead driver) moves where Rye can act.
      await healStuckPieces(ctx, order.id).catch((err) => console.error(`Order ${order.seq}: stuck pieces weren't moved: ${errorText(err)}`));
      // F9 follow-up: a piece in making or redo for over 30 minutes, and what holds it, in the log.
      await logLongWaits(db, { orderId: order.id });
      const live = await piecesOf(db, order.id, LIVE_PIECE);
      // Nothing left making: in review. A failed piece needs Rye (retry or kill), so it counts as settled:
      // the order is ready with problems and says which pieces and why, once per set of failed pieces.
      if (live.every((p) => SETTLED_PIECE.has(p.status))) {
        await moveOrder(db, order.id, "in_review");
        const problems = pieceProblems(live);
        if (problems.length) {
          const ready = live.filter((p) => p.status === "in_review").length;
          await ctx.alerter.alert(`order-problems:${order.id}:${problems.map((p) => p.pieceId).sort().join(",")}`, problemsMessage(order.seq, problems, ready), PROBLEMS_MUTE_MS);
        }
      }
      if (live.every((p) => p.status === "approved")) {
        await moveOrder(db, order.id, "done");
        await noteOrderStep(db, order.id, "order", "done");
        // F3: a killed piece isn't approved; the line counts both.
        const killed = (await piecesOf(db, order.id, ["killed"])).length;
        const why = !live.length ? "nothing left to make" : killed ? `${live.length} approved, ${killed} killed` : "every piece approved";
        await messenger.send(orderDoneLine(order.seq, why, live.length > 0)).catch(() => undefined);
        return { done: true };
      }
      return { defer: later(PRODUCING_CHECK_MS) };
    }
    return { done: true, worked: false };
  },
};

/** The step each order last logged, so the driver logs a line only when it changes (once more after a restart). */
const ORDER_STEP_LOGGED = new Map<string, string>();

/** Item 4: one log line when an order's step or outcome changes. */
async function noteOrderStep(db: Db, orderId: string, step: string, outcome: string): Promise<void> {
  const key = `${step}|${outcome}`;
  if (ORDER_STEP_LOGGED.get(orderId) === key) return;
  ORDER_STEP_LOGGED.set(orderId, key);
  await logStep(db, { orderId, step, outcome });
}

/** A card is resent when its gate has had no message for this long (the send failed, or the process died after the save). */
export const CARD_RESEND_AFTER_MS = 60_000;

/**
 * The reconciler: every order waiting at G0 whose open gate never got its
 * card (Telegram was down) gets the card again. Never throws: it runs on every pass.
 */
export async function resendMissingCards(ctx: Ctx, now = new Date()): Promise<number> {
  const { db, blobs } = ctx.deps;
  const rows = await db
    .select({ orderId: orders.id })
    .from(orders)
    .innerJoin(gates, and(eq(gates.subjectRef, orders.id), eq(gates.status, "open"), eq(gates.kind, "order_plan")))
    .where(and(eq(orders.status, "plan_review"), isNull(gates.tgMessageId), lt(gates.openedAt, new Date(now.getTime() - CARD_RESEND_AFTER_MS))));
  let sent = 0;
  for (const r of rows) {
    try {
      const sheet = await buildOrderSheet(db, blobs, r.orderId);
      if (sheet.plan && (await trySendCard(planDeps(ctx), sheet, sheet.plan))) sent++;
    } catch (err) {
      console.error(`Couldn't resend the plan card for order ${r.orderId}: ${errorText(err)}`);
    }
  }
  return sent;
}

export const pieceAdvanceSpec: JobSpec = {
  kind: "piece_advance",
  schedule: async (ctx) => {
    const rows = await ctx.deps.db
      .select({ id: pieces.id, lane: pieces.lane })
      .from(pieces)
      .where(or(eq(pieces.status, "queued"), and(eq(pieces.status, "making"), or(isNull(pieces.step), ne(pieces.step, END_STEP)))));
    for (const r of rows) await ensureJob(ctx.deps.db, { kind: "piece_advance", subject: r.id, laneId: r.lane });
  },
  run: async (ctx, job: Job): Promise<Outcome> => {
    const { db, blobs } = ctx.deps;
    const piece = await getPiece(db, job.subject);
    if (!piece) return { done: true, worked: false };
    if (piece.status === "queued") await movePiece(db, piece.id, "making");
    const now = await getPiece(db, piece.id);
    if (now?.status !== "making") return { done: true, worked: false };
    const res = await advance(FLOW, PIECE_GROUPS, { ctx, orderId: now.orderId, pieceId: now.id, driverJobId: job.id });
    const step = res.state === "finished" ? END_STEP : res.at;
    // Item 4: one line when the piece moves to a new step (or finishes, or fails).
    if (await setPieceStep(db, now.id, step)) await logStep(db, { orderId: now.orderId, pieceId: now.id, step: step === END_STEP ? "flow" : step, outcome: step === END_STEP ? "finished" : res.state === "failed" ? "failed" : "started" });
    else if (res.state === "failed") await logStep(db, { orderId: now.orderId, pieceId: now.id, step, outcome: "failed" });
    if (res.state === "failed" && (await movePiece(db, now.id, "failed", { failedStage: res.at, lastError: res.error }))) {
      // The order card says which piece failed and why; the order driver looks again now.
      await pingOrder(db, now.orderId, now.lane).catch((err) => console.warn(`order card ping for ${now.orderId}: ${errorText(err)}`));
      await wakeJobs(db, "order_advance", [now.orderId]);
    }
    const after = await getPiece(db, now.id);
    // M1 1.6b: with db, piece.json carries the version's packages.
    if (after) await writePieceJson(blobs, after, db).catch((err) => console.warn(`piece.json for ${now.id}: ${errorText(err)}`));
    if (res.state === "children") return { waitForChildren: true };
    if (res.state === "waiting") return { defer: later(LOOK_AGAIN_MS) };
    return { done: true };
  },
};

/** The plan step's job: made as the order driver's child (stations/10-plan/steps.ts), never by a scheduler. */
export const orderPlanSpec: JobSpec = {
  kind: "order_plan",
  schedule: async () => undefined,
  run: async (ctx, job, signal) => {
    try {
      const plan = await planOrder(planDeps(ctx), job.subject, { jobKey: job.idempotencyKey, signal });
      return { done: true, worked: plan !== null };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      throw err;
    }
  },
};

/** Rye's Edit note moved the order back to planning: the next version, from the last one plus the note. */
export const orderReplanSpec: JobSpec = {
  kind: "order_replan",
  schedule: async (ctx) => {
    const rows = await ctx.deps.db
      .select({ id: orders.id, lane: orders.lane, v: orders.planVersion })
      .from(orders)
      .where(and(eq(orders.status, "planning"), ne(orders.planVersion, 0)));
    for (const r of rows) await ensureJob(ctx.deps.db, { kind: "order_replan", subject: r.id, laneId: r.lane, payload: { from: r.v } });
    // QA B4: a voice Edit note whose words are in becomes the note (the order then moves to planning).
    await settleVoiceEditNotes(ctx.deps);
  },
  run: async (ctx, job, signal) => {
    try {
      const plan = await replanOrder(planDeps(ctx), job.subject, { jobKey: job.idempotencyKey, signal });
      return { done: true, worked: plan !== null };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      throw err;
    }
  },
};

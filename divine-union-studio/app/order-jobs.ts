// The order jobs (M1 1.2, worker role): the two flow drivers, the planner
// and its replan. Each driver is a scheduler plus a handler like 0.2's stage
// specs: one live job per order (or piece) walks the flow
// (stations/10-plan/flow.ts) from where it stands, waits on the jobs it
// started (fan-in), and looks again later when the work is made elsewhere.
import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { orders, pieces } from "../shared/db/schema.ts";
import { ensureJob, type Job } from "../shared/jobs.ts";
import { errorText } from "../shared/notify.ts";
import { getOrder } from "../shared/orders.ts";
import { getPiece, piecesOf, writePieceJson } from "../shared/pieces.ts";
import { failOrder, moveOrder, movePiece, setPieceStep } from "../shared/status.ts";
import { FLOW, ORDER_GROUPS, PIECE_GROUPS, advance } from "../stations/10-plan/flow.ts";
import { planOrder, replanOrder, type PlanDeps } from "../stations/10-plan/plan.ts";
import { registerOrderSteps } from "../stations/10-plan/steps.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

// M1 1.2: the app's flow gets 1.2's steps once, when the worker loads.
registerOrderSteps();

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

export const orderAdvanceSpec: JobSpec = {
  kind: "order_advance",
  schedule: async (ctx) => {
    const rows = await ctx.deps.db.select({ id: orders.id, lane: orders.lane }).from(orders).where(inArray(orders.status, [...DRIVEN]));
    for (const r of rows) await ensureJob(ctx.deps.db, { kind: "order_advance", subject: r.id, laneId: r.lane });
  },
  run: async (ctx, job: Job): Promise<Outcome> => {
    const { db, messenger } = ctx.deps;
    const order = await getOrder(db, job.subject);
    if (!order) return { done: true, worked: false };
    if (order.status === "submitted") await moveOrder(db, order.id, "understanding");
    const status = (await getOrder(db, order.id))?.status;
    if (status === "understanding") {
      const res = await advance(FLOW, ORDER_GROUPS, { ctx, orderId: order.id, pieceId: null, driverJobId: job.id });
      if (res.state === "children") return { waitForChildren: true };
      if (res.state === "waiting") return { defer: later(LOOK_AGAIN_MS) };
      if (res.state === "failed") {
        // The plan step fails the order itself and says so; anything else is said here.
        if (await failOrder(db, order.id, res.at, res.error)) await messenger.send(`Order ${order.seq} stopped at ${res.at}: ${res.error}`);
        return { done: true };
      }
      return { done: true };
    }
    if (status === "producing" || status === "in_review") {
      const live = await piecesOf(db, order.id, LIVE_PIECE);
      if (live.length > 0 && live.every((p) => p.status === "in_review" || p.status === "approved")) await moveOrder(db, order.id, "in_review");
      if (live.length > 0 && live.every((p) => p.status === "approved")) {
        await moveOrder(db, order.id, "done");
        await messenger.send(`Order ${order.seq} is done: every piece approved.`);
        return { done: true };
      }
      return { defer: later(PRODUCING_CHECK_MS) };
    }
    return { done: true, worked: false };
  },
};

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
    await setPieceStep(db, now.id, step);
    if (res.state === "failed") await movePiece(db, now.id, "failed", { failedStage: res.at, lastError: res.error });
    const after = await getPiece(db, now.id);
    if (after) await writePieceJson(blobs, after).catch((err) => console.warn(`piece.json for ${now.id}: ${errorText(err)}`));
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

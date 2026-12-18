// The order steps WP 1.2 registers in the flow (stations/10-plan/flow.ts).
// normalize, analyze and sync are 1.3's and pass through until it lands.
import { and, desc, eq, inArray } from "drizzle-orm";
import { jobs, uploads } from "../../shared/db/schema.ts";
import { getOrder } from "../../shared/orders.ts";
import { clarifyDone, clarifyOf } from "./clarify.ts";
import { registerStep, StepRegistry, type StepDef } from "./flow.ts";
import { orderUploadIds } from "./recovery.ts";
// M1 1.7: review
import { reviewStep } from "../05-review/piece-review.ts";

const TRANSCRIBED = new Set(["transcribed", "briefed", "cut"]);
const PLANNED = ["plan_review", "producing", "in_review", "done"] as const;

/**
 * transcribe: the order's uploads (its videos and the voice brief) go through
 * the transcribe stage like any upload (its own scheduler makes the jobs; for
 * an order's uploads it asks for filler words). Done when every one is
 * transcribed; a failed one fails the order. The uploads are the order's
 * files (order_files), so a reused file (the same video dropped again, its
 * upload made by an earlier order) counts, done once it is transcribed.
 */
export const transcribeStep: StepDef = {
  kind: "transcribe",
  enqueue: async () => [],
  done: async (s) => {
    const ids = await orderUploadIds(s.ctx.deps.db, s.orderId);
    if (!ids.length) return false;
    const rows = await s.ctx.deps.db.select({ status: uploads.status }).from(uploads).where(inArray(uploads.sourceId, ids));
    return rows.length === ids.length && rows.every((r) => TRANSCRIBED.has(r.status));
  },
  failed: async (s) => {
    const ids = await orderUploadIds(s.ctx.deps.db, s.orderId);
    if (!ids.length) return null;
    const bad = await s.ctx.deps.db
      .select({ seq: uploads.seq })
      .from(uploads)
      .where(and(inArray(uploads.sourceId, ids), inArray(uploads.status, ["failed", "killed"])));
    return bad.length ? `upload${bad.length > 1 ? "s" : ""} ${bad.map((r) => `#${r.seq}`).join(", ")} failed to transcribe` : null;
  },
};

/** plan: the router and each lane's planner, as one order_plan job. Done once the plan is out for G0 (or past it). */
export const planStep: StepDef = {
  kind: "order_plan",
  enqueue: async (s) => {
    const { db } = s.ctx.deps;
    const order = await getOrder(db, s.orderId);
    // Waiting on Rye's answers to the clarifying questions: nothing to start yet.
    const clarify = await clarifyOf(db, s.orderId);
    if (clarify && !clarifyDone(clarify)) return [];
    // One live plan job at a time; each new attempt (after one ended without a plan, or a retry from failed) gets its own key.
    const mine = await db.select({ key: jobs.idempotencyKey, status: jobs.status }).from(jobs).where(and(eq(jobs.kind, "order_plan"), eq(jobs.subject, s.orderId)));
    const live = mine.find((j) => j.status === "queued" || j.status === "running" || j.status === "failed");
    const key = live?.key ?? `order_plan:${s.orderId}:${mine.length}`;
    return [{ kind: "order_plan", subject: s.orderId, idempotencyKey: key, laneId: order?.lane ?? null }];
  },
  done: async (s) => {
    const order = await getOrder(s.ctx.deps.db, s.orderId);
    return !!order && (PLANNED as readonly string[]).includes(order.status);
  },
  failed: async (s) => {
    const { db } = s.ctx.deps;
    const order = await getOrder(db, s.orderId);
    if (!order) return null;
    if (order.status === "failed") return order.lastError ?? "planning failed";
    // The newest plan job died (out of attempts) since the order last moved: the order fails with it, instead of
    // a new plan job each pass, forever (red team M2). A retry of the order moves it, so its next job starts clean.
    const [latest] = await db
      .select({ status: jobs.status, lastError: jobs.lastError, finishedAt: jobs.finishedAt, attempts: jobs.attempts })
      .from(jobs)
      .where(and(eq(jobs.kind, "order_plan"), eq(jobs.subject, s.orderId)))
      .orderBy(desc(jobs.id))
      .limit(1);
    if (latest?.status === "dead" && (!latest.finishedAt || latest.finishedAt.getTime() >= order.updatedAt.getTime())) {
      const tries = `${latest.attempts} ${latest.attempts === 1 ? "try" : "tries"}`;
      return `the plan job died after ${tries}: ${(latest.lastError ?? "no error recorded").replace(/\s+/g, " ").slice(0, 200)}`;
    }
    return null;
  },
};

/** Registers 1.2's steps in a registry: the app's FLOW once at load, or a test's own. */
export function registerOrderSteps(registry?: StepRegistry): void {
  const add = registry ? (step: Parameters<typeof registerStep>[0], def: StepDef) => registry.register(step, def) : registerStep;
  // M1 1.2: orders
  add("transcribe", transcribeStep);
  add("plan", planStep);
  // M1 1.7: review. The last piece step: the piece goes to review and its G-final gate opens.
  add("review", reviewStep);
}

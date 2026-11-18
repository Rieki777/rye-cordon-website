// The order steps WP 1.2 registers in the flow (stations/10-plan/flow.ts).
// normalize, analyze and sync are 1.3's and pass through until it lands.
import { and, eq, inArray } from "drizzle-orm";
import { uploads } from "../../shared/db/schema.ts";
import { getOrder } from "../../shared/orders.ts";
import { registerStep, StepRegistry, type StepDef } from "./flow.ts";

const TRANSCRIBED = new Set(["transcribed", "briefed", "cut"]);
const PLANNED = ["plan_review", "producing", "in_review", "done"] as const;

/**
 * transcribe: the order's uploads (its videos and the voice brief) go through
 * the transcribe stage like any upload (its own scheduler makes the jobs; for
 * an order's uploads it asks for filler words). Done when every one is
 * transcribed; a failed one fails the order.
 */
export const transcribeStep: StepDef = {
  kind: "transcribe",
  enqueue: async () => [],
  done: async (s) => {
    const rows = await s.ctx.deps.db.select({ status: uploads.status }).from(uploads).where(eq(uploads.orderId, s.orderId));
    return rows.length > 0 && rows.every((r) => TRANSCRIBED.has(r.status));
  },
  failed: async (s) => {
    const bad = await s.ctx.deps.db
      .select({ seq: uploads.seq })
      .from(uploads)
      .where(and(eq(uploads.orderId, s.orderId), inArray(uploads.status, ["failed", "killed"])));
    return bad.length ? `upload${bad.length > 1 ? "s" : ""} ${bad.map((r) => `#${r.seq}`).join(", ")} failed to transcribe` : null;
  },
};

/** plan: the router and each lane's planner, as one order_plan job. Done once the plan is out for G0 (or past it). */
export const planStep: StepDef = {
  kind: "order_plan",
  enqueue: async (s) => {
    const order = await getOrder(s.ctx.deps.db, s.orderId);
    return [{ kind: "order_plan", subject: s.orderId, idempotencyKey: `order_plan:${s.orderId}:v1`, laneId: order?.lane ?? null }];
  },
  done: async (s) => {
    const order = await getOrder(s.ctx.deps.db, s.orderId);
    return !!order && (PLANNED as readonly string[]).includes(order.status);
  },
  failed: async (s) => {
    const order = await getOrder(s.ctx.deps.db, s.orderId);
    return order?.status === "failed" ? (order.lastError ?? "planning failed") : null;
  },
};

/** Registers 1.2's steps in a registry: the app's FLOW once at load, or a test's own. */
export function registerOrderSteps(registry?: StepRegistry): void {
  const add = registry ? (step: Parameters<typeof registerStep>[0], def: StepDef) => registry.register(step, def) : registerStep;
  // M1 1.2: orders
  add("transcribe", transcribeStep);
  add("plan", planStep);
}

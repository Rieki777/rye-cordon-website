// G0, the order's plan (M1 1.2): what a decision on an order_plan gate does,
// inside decideGate()'s transaction (shared/gates.ts). Every surface (the
// Telegram card, the web order sheet) passes the plan version it showed in
// DecideOptions.plan, read through order_plans.r2_key; a plan that has moved
// on is not_allowed.
//
// - Approve: the order goes to producing; the plan's pieces become rows,
//   queued (count expanded), dropped ones dropped, and the order gets its
//   budget (its estimate times ORDER_BUDGET_MARGIN, shared/order-budget.ts).
//   Allowed from an Edit that still waits for its note (Rye changed his mind).
// - Redo with a note (Edit): the order goes back to planning; the replan job
//   makes the next version. A Telegram Edit tap has no note yet: the order
//   waits in plan_review, and the reply adds the note (addNote).
// - Redo with newPlan (a web edit with no note op): the next version is
//   written at once, made by Rye; the order stays in plan_review and the next
//   gate opens in the same transaction, so the plan is never left without one.
// - Kill: the order and any pieces are killed.
//
// Each verdict is a review in `feedback`, one per lane in the plan (clip_id
// <orderId>-plan-<lane tag>, source_id the order id), each holding only that
// lane's pieces, so a lane's lessons never see another lane's plan. Notes are
// filed under stage order, target order:<id>.
import { and, eq } from "drizzle-orm";
import type { Tx } from "./db/client.ts";
import { feedback, orderPlans, orders } from "./db/schema.ts";
import { appendVerdictText, planReviewId, type PlanSnapshot, type Verdict } from "./feedback.ts";
import { targetRef } from "./feedback-events.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { ClipDecision, DecideOptions, Decision, Effects, GateRow } from "./gates.ts";
import { laneOf, type LaneId } from "./lanes.ts";
import type { Plan } from "./order-contract.ts";
import { createPieces } from "./pieces.ts";
import { DEFAULT_ORDER_BUDGET_MARGIN, orderBudgetUsd } from "./order-budget.ts";
import { IllegalTransition, killOrder, killPiecesOf, setOrderBudget, transitionOrder, type OrderStatus } from "./status.ts";

/** One lane's share of the plan as Rye saw it. */
export function planSnapshot(seq: number, orderId: string, plan: Plan, lane: LaneId): PlanSnapshot {
  return {
    kind: "plan",
    code: `#${seq} plan v${plan.version}`,
    order_id: orderId,
    version: plan.version,
    pieces: plan.pieces
      .filter((p) => p.lane === lane)
      .map((p) => ({
        n: p.n,
        lane: p.lane,
        series: p.series,
        format: p.format,
        count: p.count,
        platforms: [...p.platforms],
        length_sec: p.length_sec,
        status: p.status,
        intent: p.intent,
      })),
    est_usd_total: plan.pieces.filter((p) => p.lane === lane && p.status === "planned").reduce((n, p) => n + p.est_usd, 0),
  };
}

/** The lanes a plan touches, the order's own lane first. */
export function planLanes(plan: Plan, orderLane: LaneId): LaneId[] {
  const lanes = [...new Set([...plan.pieces.map((p) => p.lane), ...plan.shoot_list.map((s) => s.lane)])];
  return lanes.includes(orderLane) ? [orderLane, ...lanes.filter((l) => l !== orderLane)] : lanes.length ? lanes : [orderLane];
}

const VERDICT: Record<ClipDecision, Verdict> = { approve: "approve", redo: "redo", kill: "kill" };

/** G0 takes Approve, Redo (Edit) or Kill. */
function g0Decision(decision: Decision): ClipDecision {
  if (decision !== "approve" && decision !== "redo" && decision !== "kill") throw new GateNotAllowed(`the order sheet takes Approve, Edit or Kill, not ${decision}`);
  return decision;
}

async function lockedOrder(tx: Tx, orderId: string) {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new GateNotAllowed(`order ${orderId} is gone`);
  return order;
}

/** The plan the surface showed, checked against the order's current version. */
function shownPlan(opts: DecideOptions, version: number, orderId: string): Plan {
  if (!opts.plan) throw new Error(`a decision on order ${orderId}'s plan needs the plan it showed (DecideOptions.plan)`);
  if (opts.plan.version !== version) throw new GateNotAllowed(`order ${orderId}'s plan is at v${version}, not v${opts.plan.version}`);
  return opts.plan;
}

async function move(tx: Tx, orderId: string, to: OrderStatus, update: Parameters<typeof transitionOrder>[3] = {}): Promise<void> {
  try {
    await transitionOrder(tx, orderId, to, update);
  } catch (err) {
    if (err instanceof IllegalTransition) throw new GateNotAllowed(err.message);
    throw err;
  }
}

/** One review per lane in the plan. Returns the order's own lane's id (the one a Kill's why and the note link to). */
async function review(tx: Tx, gate: GateRow, order: { id: string; seq: number; lane: string }, plan: Plan, verdict: Verdict, text: string | null): Promise<number> {
  const own = laneOf(order.lane).id;
  let first: number | null = null;
  for (const lane of planLanes(plan, own)) {
    const [saved] = await tx
      .insert(feedback)
      .values({
        clipId: planReviewId(order.id, laneOf(lane).tags[0] ?? lane),
        sourceId: order.id,
        lane,
        verdict,
        text,
        clip: planSnapshot(order.seq, order.id, plan, lane),
        approveOdds: null,
        firstPass: plan.version === 1,
        gateId: gate.id,
      })
      .$returningId();
    first ??= saved.id;
  }
  return first!;
}

export const orderPlanEffects: Effects = {
  approveFromRedo: true,
  decide: async (tx, gate, picked, note, opts) => {
    const decision = g0Decision(picked);
    const order = await lockedOrder(tx, gate.subjectRef);
    if (decision === "kill") {
      const plan = opts.plan ?? null;
      if (!(await killOrder(tx, order.id))) throw new GateNotAllowed(`order ${order.id} is ${order.status}; nothing to kill`);
      await killPiecesOf(tx, order.id);
      return plan ? review(tx, gate, order, plan, "kill", note) : null;
    }
    if (order.status !== "plan_review") throw new GateNotAllowed(`order ${order.id} is ${order.status}, not waiting on its plan`);
    const plan = shownPlan(opts, order.planVersion, order.id);
    if (decision === "approve") {
      await move(tx, order.id, "producing");
      // Red team H5: what the order may spend from here, in all (shared/order-budget.ts).
      await setOrderBudget(tx, order.id, orderBudgetUsd(plan.est_usd_total, opts.orderBudgetMargin ?? DEFAULT_ORDER_BUDGET_MARGIN));
      await createPieces(tx, order.id, plan);
      return review(tx, gate, order, plan, "approve", note);
    }
    // Redo: a web edit with its next version in hand, a note to replan with, or a Telegram tap waiting for its note.
    if (opts.newPlan) {
      const next = opts.newPlan.plan;
      if (next.version !== plan.version + 1) throw new GateNotAllowed(`the edit makes v${next.version}, not v${plan.version + 1}`);
      await tx.insert(orderPlans).values({ orderId: order.id, version: next.version, r2Key: opts.newPlan.r2Key, madeBy: "rye", note, estUsd: next.est_usd_total });
      await tx.update(orders).set({ planVersion: next.version }).where(eq(orders.id, order.id));
      return review(tx, gate, order, plan, "redo", note);
    }
    if (note === null) return null;
    await move(tx, order.id, "planning");
    return review(tx, gate, order, plan, "redo", note);
  },
  // A web edit's next version gets its own gate in the same transaction: the plan is never without one.
  after: async (tx, gate, picked, _note, opts) => {
    if (picked !== "redo" || !opts.newPlan) return;
    const { openGate } = await import("./gates.ts");
    await openGate(tx, { laneId: gate.laneId, kind: "order_plan", subjectRef: gate.subjectRef });
  },
  addNote: async (tx, gate, picked, note, opts) => {
    const decision = g0Decision(picked);
    if (decision !== "redo") {
      await appendVerdictText(tx, gate.id, VERDICT[decision], note);
      return null;
    }
    // The Edit note the tap waited for: now the order replans.
    const order = await lockedOrder(tx, gate.subjectRef);
    if (order.status !== "plan_review") throw new GateNotAllowed(`order ${order.id} is no longer waiting for an edit note`);
    const plan = shownPlan(opts, order.planVersion, order.id);
    const [already] = await tx
      .select({ id: feedback.id })
      .from(feedback)
      .where(and(eq(feedback.gateId, gate.id), eq(feedback.verdict, "redo")));
    if (already) throw new GateNotAllowed(`order ${order.id}'s edit already has its note`);
    await move(tx, order.id, "planning");
    return review(tx, gate, order, plan, "redo", note);
  },
  feedback: (gate) => ({ target: targetRef("order", gate.subjectRef), stage: "order" }),
};

/** The force-reply "What should change?" for this plan version went out as this message: the reply finds the order by it. */
export async function setEditPrompt(tx: Tx | import("./db/client.ts").Db, orderId: string, version: number, messageId: number): Promise<void> {
  await tx.update(orderPlans).set({ editPromptMessageId: messageId }).where(and(eq(orderPlans.orderId, orderId), eq(orderPlans.version, version)));
}

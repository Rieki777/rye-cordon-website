// An order's budget (red team H5, 2026-11-19). At G0's Approve the order may
// spend its estimate times ORDER_BUDGET_MARGIN, and at least $2 over it
// (orders.budget_usd, through shared/status.ts). Every paid call tagged with
// the order is held to it inside the ledger's reserve(), under the same lock
// as every budget. The call that would pass it pauses the order
// (budget_hold "held", committed with the refusal) and its job waits; Rye
// gets one card (stations/10-plan/budget-card.ts) with what was spent, the
// estimate, and two buttons, decided here through decideGate() as an
// order_budget gate:
//
// - Raise to $X (approve): the budget becomes X and the hold lifts. The card
//   wakes the order's waiting jobs; they go on where they left off, and
//   every Claude step already paid is read back from its checkpoint.
// - Stop here (kill): the order spends nothing more (budget_hold "stopped").
//   Its pieces still queued, making or failed are killed; pieces already in
//   review stay for Rye. A job refused for a stopped order ends quietly.
import { and, eq, inArray } from "drizzle-orm";
import { orders, pieces } from "./db/schema.ts";
import { GateNotAllowed } from "./gate-errors.ts";
import type { DecideOptions, Effects, GateRow } from "./gates.ts";
import { movePiece, raiseOrderBudget, stopOrderBudget } from "./status.ts";

/** ORDER_BUDGET_MARGIN's default. */
export const DEFAULT_ORDER_BUDGET_MARGIN = 1.5;
/** An order's budget is at least this far over its estimate, so a small order isn't paused over cents. */
export const MIN_BUDGET_OVER_USD = 2;

const cents = (n: number): number => Math.round(n * 100) / 100;

/** What an order may spend: its estimate times the margin, and at least MIN_BUDGET_OVER_USD over it. */
export function orderBudgetUsd(estimateUsd: number, margin = DEFAULT_ORDER_BUDGET_MARGIN): number {
  return cents(Math.max(estimateUsd * margin, estimateUsd + MIN_BUDGET_OVER_USD));
}

/** The Raise button's amount: half the estimate (at least $2) over the budget, and enough for the call that waits, in whole dollars. */
export function raiseToUsd(o: { budgetUsd: number; estimateUsd: number; spentUsd: number; needUsd: number }): number {
  return Math.ceil(Math.max(o.budgetUsd + Math.max(o.estimateUsd / 2, MIN_BUDGET_OVER_USD), o.spentUsd + o.needUsd + MIN_BUDGET_OVER_USD));
}

/** The order_budget gate's subject: its own, so the order's G0 gate (subject the order id) is never confused with it. */
export const budgetSubject = (orderId: string): string => `budget:${orderId}`;
export const orderOfBudgetSubject = (subjectRef: string): string => subjectRef.replace(/^budget:/, "");

/** What the card offered, kept on the gate (gates.choice) when it went out. */
export type BudgetChoice = { raiseToUsd: number; spentUsd: number; budgetUsd: number; estimateUsd: number };

/** Pieces Stop here kills: the ones still being made. In review (or approved) stay for Rye. */
const UNFINISHED = ["queued", "making", "failed"] as const;

export const orderBudgetEffects: Effects = {
  // Rye's choice is the record; a note on it is kept on the gate only.
  ownsFeedback: true,
  decide: async (tx, gate: GateRow, decision, _note, opts: DecideOptions) => {
    if (decision !== "approve" && decision !== "kill") throw new GateNotAllowed(`the budget card takes Raise or Stop here, not ${decision}`);
    const orderId = orderOfBudgetSubject(gate.subjectRef);
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) throw new GateNotAllowed(`order ${orderId} is gone`);
    if (order.budgetHold !== "held") throw new GateNotAllowed(`order ${order.seq} is not paused at its budget`);
    if (decision === "approve") {
      const offered = (gate.choice as Partial<BudgetChoice> | null)?.raiseToUsd;
      const to = opts.raiseToUsd ?? offered;
      if (typeof to !== "number" || !Number.isFinite(to)) throw new GateNotAllowed(`order ${order.seq}'s budget card has no amount to raise to`);
      if (to <= (order.budgetUsd ?? 0)) throw new GateNotAllowed(`$${to.toFixed(2)} is not above order ${order.seq}'s budget of $${(order.budgetUsd ?? 0).toFixed(2)}`);
      await raiseOrderBudget(tx, orderId, to);
      return null;
    }
    await stopOrderBudget(tx, orderId);
    const live = await tx.select({ id: pieces.id }).from(pieces).where(and(eq(pieces.orderId, orderId), inArray(pieces.status, [...UNFINISHED])));
    for (const p of live) await movePiece(tx, p.id, "killed", { lastError: "the order was stopped at its budget" });
    return null;
  },
  addNote: async () => null,
};

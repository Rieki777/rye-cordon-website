// The order budget card on Telegram (red team H5): an order paused at its
// budget asks Rye once, with what it spent, its estimate and two buttons.
// The buttons are a thin layer over decideGate() (shared/order-budget.ts has
// the effects). Plain text, no markup.
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { gates, orderPlans, orders, pieces } from "../../shared/db/schema.ts";
import { decideGate, openGate, type Decision, type GateRow } from "../../shared/gates.ts";
import { JOB_KINDS, wakeJobs } from "../../shared/jobs.ts";
import type { OrderBudgetReached } from "../../shared/ledger.ts";
import { orderSpendUsd } from "../../shared/ledger.ts";
import type { Messenger } from "../../shared/messenger.ts";
import { budgetSubject, orderOfBudgetSubject, raiseToUsd, type BudgetChoice } from "../../shared/order-budget.ts";

export type BudgetCardDeps = { db: Db; messenger: Messenger };

const money = (n: number): string => `$${n.toFixed(2)}`;
const RYE = "rye";

/** The card's words and buttons. */
export function renderBudgetCard(seq: number, c: BudgetChoice & { needUsd: number }, gateId: string): { text: string; buttons: { text: string; data: string }[][] } {
  return {
    text: [
      `Order ${seq} paused at its budget: ${money(c.spentUsd)} spent of ${money(c.budgetUsd)} (the estimate was ${money(c.estimateUsd)}).`,
      `The next step needs about ${money(c.needUsd)}. Nothing already paid runs again.`,
    ].join("\n"),
    buttons: [
      [
        { text: `Raise to $${c.raiseToUsd}`, data: `g:${gateId}:a` },
        { text: "Stop here", data: `g:${gateId}:k` },
      ],
    ],
  };
}

/**
 * The order is paused at its budget (the ledger held it): opens its
 * order_budget gate and sends the card, once. Two jobs refused at the same
 * moment share the gate, and only the one that claims its message sends.
 * True when the card went out now.
 */
export async function askOrderBudget(deps: BudgetCardDeps, err: OrderBudgetReached): Promise<boolean> {
  const { db, messenger } = deps;
  const [order] = await db.select({ id: orders.id, seq: orders.seq, lane: orders.lane, planVersion: orders.planVersion, hold: orders.budgetHold }).from(orders).where(eq(orders.id, err.orderId));
  if (!order || order.hold !== "held") return false;
  const gate = await openGate(db, { laneId: order.lane, kind: "order_budget", subjectRef: budgetSubject(order.id) });
  if (gate.tgMessageId !== null) return false;
  const [plan] = await db
    .select({ estUsd: orderPlans.estUsd })
    .from(orderPlans)
    .where(and(eq(orderPlans.orderId, order.id), eq(orderPlans.version, order.planVersion)))
    .orderBy(desc(orderPlans.version))
    .limit(1);
  const spentUsd = await orderSpendUsd(db, order.id);
  const estimateUsd = plan?.estUsd ?? 0;
  const choice: BudgetChoice = { raiseToUsd: raiseToUsd({ budgetUsd: err.budgetUsd, estimateUsd, spentUsd, needUsd: err.needUsd }), spentUsd, budgetUsd: err.budgetUsd, estimateUsd };
  // Claim the card: tg_message_id 0 until the real one is known. Display only, never a status.
  const [claimed] = await db
    .update(gates)
    .set({ tgMessageId: 0, choice })
    .where(and(eq(gates.id, gate.id), isNull(gates.tgMessageId)));
  if (claimed.affectedRows !== 1) return false;
  const card = renderBudgetCard(order.seq, { ...choice, needUsd: err.needUsd }, gate.id);
  try {
    const messageId = await messenger.send(card.text, { buttons: card.buttons });
    await db.update(gates).set({ tgMessageId: messageId }).where(eq(gates.id, gate.id));
    return true;
  } catch (e) {
    // The next refusal sends it again.
    await db.update(gates).set({ tgMessageId: null }).where(eq(gates.id, gate.id));
    throw e;
  }
}

/** The order's jobs waiting on its budget run now: Rye raised it. */
export async function wakeOrderJobs(db: Db, orderId: string, now = new Date()): Promise<number> {
  const rows = await db.select({ id: pieces.id, lane: pieces.lane }).from(pieces).where(eq(pieces.orderId, orderId));
  // The order's own jobs, its pieces', and its mine jobs (subject orderId:lane).
  const subjects = [orderId, ...rows.map((p) => p.id), ...new Set(rows.map((p) => `${orderId}:${p.lane}`))];
  let n = 0;
  for (const kind of JOB_KINDS) n += await wakeJobs(db, kind, subjects, now);
  return n;
}

/** A tap on the budget card. Raise wakes the order's waiting jobs; Stop here ends its spending. */
export async function onOrderBudgetButton(deps: BudgetCardDeps, callbackId: string, gate: GateRow, action: Decision): Promise<void> {
  const { db, messenger } = deps;
  const orderId = orderOfBudgetSubject(gate.subjectRef);
  const [order] = await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, orderId));
  if (!order) return void (await messenger.answerButton(callbackId, "That order is gone."));
  if (action !== "approve" && action !== "kill") return void (await messenger.answerButton(callbackId, "That card takes Raise or Stop here."));
  const res = await decideGate(db, gate.id, action, null, RYE, "telegram", gate.version);
  if (!res.ok) return void (await messenger.answerButton(callbackId, `Order ${order.seq}'s budget is already settled; nothing changed.`));
  const [after] = await db.select({ budgetUsd: orders.budgetUsd }).from(orders).where(eq(orders.id, orderId));
  if (action === "approve") {
    await wakeOrderJobs(db, orderId);
    await messenger.answerButton(callbackId, "Raised");
    await messenger.send(`Order ${order.seq}'s budget is ${money(after?.budgetUsd ?? 0)} now. It goes on where it paused.`);
  } else {
    await messenger.answerButton(callbackId, "Stopped");
    await messenger.send(`Order ${order.seq} stopped at ${money(await orderSpendUsd(db, orderId))} spent. Pieces in review stay; the ones still being made are killed.`);
  }
}

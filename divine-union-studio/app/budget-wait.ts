// A paid call refused for money (red team M3, 2026-11-19): the work waits,
// it never fails. The job defers to the refusal's retryAt (the next day's
// window for the day's Claude ceiling, sooner when room may open or Rye can
// raise a budget), the attempt doesn't count, and Rye hears one line a day
// per budget. A /retry is never needed, so nothing is paid twice.
import { BudgetExceeded } from "../shared/budget.ts";
import { OrderBudgetReached, TrialCapReached, TrialHeadroom } from "../shared/ledger.ts";
import { errorText } from "../shared/notify.ts";
import { askOrderBudget } from "../stations/10-plan/budget-card.ts";
import type { Ctx } from "./context.ts";

/** A monthly budget refusal looks again this often: Rye may raise it with /budget. */
export const BUDGET_RECHECK_MS = 30 * 60_000;
const DAY_MS = 24 * 3_600_000;

/** A budget refusal the job layer waits out. A trial's own cap or headroom is the trial's business (app/trials.ts). */
export function isBudgetWait(err: unknown): err is BudgetExceeded {
  return err instanceof BudgetExceeded && !(err instanceof TrialCapReached) && !(err instanceof TrialHeadroom);
}

/**
 * Tells Rye (once a day per budget) and answers when the job looks again.
 * An order paused at its budget (red team H5) gets its Raise / Stop here card
 * instead, once; a job for an order Rye stopped there ends. Never throws.
 */
export async function budgetWait(ctx: Ctx, err: BudgetExceeded, now = new Date()): Promise<{ defer: Date } | { done: true; worked: false }> {
  if (err instanceof OrderBudgetReached) {
    if (err.stopped) return { done: true, worked: false };
    await askOrderBudget(ctx.deps, err).catch((e: unknown) => console.error(`Couldn't send order ${err.orderId}'s budget card: ${errorText(e)}`));
  } else {
    await Promise.resolve(ctx.alerter.alert(err.alertKey, err.message, DAY_MS)).catch((e: unknown) => console.error(`Couldn't tell Rye about a budget stop: ${errorText(e)}`));
  }
  const at = err.retryAt && err.retryAt.getTime() > now.getTime() ? err.retryAt : new Date(now.getTime() + BUDGET_RECHECK_MS);
  return { defer: at };
}

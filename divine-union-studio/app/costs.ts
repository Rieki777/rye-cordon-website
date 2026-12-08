// Money in Telegram: /budget, /costs, and the 80% warning. The numbers all
// come from the spend ledger (shared/ledger.ts).
import { BUDGET_LANES, type BudgetLane } from "../shared/config.ts";
import { mergedNote, parseLaneArg } from "../shared/lanes.ts";
import {
  RUNNING_COST_PROVIDERS,
  biggestItems,
  budgetLaneArg,
  budgetLaneLabel,
  budgetsNow,
  claimBudgetWarnings,
  lastLedgerId,
  monthSpend,
  providerLabel,
  raisedBudget,
  setBudget,
  unclaimBudgetWarning,
  type LedgerDeps,
} from "../shared/ledger.ts";
import type { Ctx } from "./context.ts";

const usd = (n: number): string => `$${n.toFixed(2)}`;

const ledgerDeps = (ctx: Ctx): LedgerDeps => ({
  db: ctx.deps.db,
  timeZone: ctx.deps.config.timezone,
  budgets: ctx.deps.config.budgets,
});

const monthName = (label: string): string => label.split(" ")[0] ?? label;

/** "Claude $0.40, Deepgram $0.05", biggest first. */
function providerList(providers: Record<string, number>, limit = Infinity): string {
  return Object.entries(providers)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([p, n]) => `${providerLabel(p)} ${usd(n)}`)
    .join(", ");
}

const runningLabels = (): string => [...RUNNING_COST_PROVIDERS].map(providerLabel).join(", ");

/** "civics", "#civics", "seeds" (Regen Civics now), "du", "reserve", "cap". */
function parseTarget(arg: string): BudgetLane | "cap" | null {
  const a = arg.trim().replace(/^#/, "").toLowerCase();
  if (a === "cap") return "cap";
  if ((BUDGET_LANES as readonly string[]).includes(a)) return a as BudgetLane;
  return parseLaneArg(a);
}

const TARGETS = `${BUDGET_LANES.map(budgetLaneArg).join(", ")}, or cap`;
const BUDGET_USAGE = "Usage: /budget, /budget civics, or /budget civics 200 to set a lane's monthly budget.";

async function showBudget(ctx: Ctx): Promise<void> {
  const deps = ledgerDeps(ctx);
  const [spend, budgets] = await Promise.all([monthSpend(deps), budgetsNow(deps)]);
  const lines = [`${spend.month.label} so far, spent of budget:`];
  for (const lane of BUDGET_LANES) {
    const { budgetedUsd, runningUsd } = spend.lanes[lane];
    const running = runningUsd > 0 ? `, plus ${usd(runningUsd)} running` : "";
    lines.push(`${budgetLaneLabel(lane)}: ${usd(budgetedUsd)} of ${usd(budgets.lanes[lane])}${running}`);
  }
  lines.push(`Everything: ${usd(spend.totalUsd)} of the ${usd(budgets.capUsd)} cap`);
  if (Object.keys(spend.providers).length) lines.push(`By provider: ${providerList(spend.providers)}`);
  lines.push(
    `Running costs (${runningLabels()}) count toward the cap, not a lane's budget.`,
    `/budget civics ${raisedBudget(budgets.lanes["regen-civics"])} sets a lane's budget; /budget cap ${raisedBudget(budgets.capUsd)} sets the cap.`,
  );
  await ctx.deps.messenger.send(lines.join("\n"));
}

/** /budget <lane>: one lane's line. */
async function showLaneBudget(ctx: Ctx, lane: BudgetLane): Promise<string> {
  const deps = ledgerDeps(ctx);
  const [spend, budgets] = await Promise.all([monthSpend(deps), budgetsNow(deps)]);
  const { budgetedUsd, runningUsd } = spend.lanes[lane];
  const running = runningUsd > 0 ? `, plus ${usd(runningUsd)} running` : "";
  return `${budgetLaneLabel(lane)} in ${spend.month.label}: ${usd(budgetedUsd)} of ${usd(budgets.lanes[lane])}${running}`;
}

/** /budget, /budget <lane|cap>, or /budget <lane|cap> <usd>. A merged lane's name (seeds) answers for the lane it joined, and says so. */
export async function budgetCommand(ctx: Ctx, args: string): Promise<void> {
  const { messenger } = ctx.deps;
  const [first = "", amount = "", ...rest] = args.trim().split(/\s+/).filter(Boolean);
  if (!first) return showBudget(ctx);
  const target = parseTarget(first);
  if (!target) return void (await messenger.send(`No lane ${first}. Budgets: ${TARGETS}.`));
  const note = mergedNote(first);
  const send = (text: string) => messenger.send(note ? `${note}\n${text}` : text);
  if (!amount && !rest.length) {
    if (target === "cap") {
      const spend = await monthSpend(ledgerDeps(ctx));
      const budgets = await budgetsNow(ledgerDeps(ctx));
      return void (await send(`The cap in ${spend.month.label}: ${usd(spend.totalUsd)} of ${usd(budgets.capUsd)}`));
    }
    return void (await send(await showLaneBudget(ctx, target)));
  }
  const value = Number(amount.replace(/^\$/, ""));
  if (!amount || rest.length || !Number.isFinite(value) || value < 0) return void (await messenger.send(BUDGET_USAGE));
  await setBudget(ledgerDeps(ctx), target, value);
  const spend = await monthSpend(ledgerDeps(ctx));
  const month = monthName(spend.month.label);
  if (target === "cap") {
    await send(`The monthly cap is now ${usd(value)}. ${usd(spend.totalUsd)} spent so far in ${month}.`);
    return;
  }
  await send(`${budgetLaneLabel(target)} budget is now ${usd(value)} a month. ${usd(spend.lanes[target].budgetedUsd)} spent so far in ${month}.`);
}

/** /costs: month to date, the top providers, the five biggest single items. */
export async function costsCommand(ctx: Ctx): Promise<void> {
  const deps = ledgerDeps(ctx);
  const [spend, budgets, items] = await Promise.all([monthSpend(deps), budgetsNow(deps), biggestItems(deps, 5)]);
  const month = monthName(spend.month.label);
  if (items.length === 0) {
    await ctx.deps.messenger.send(`Nothing spent in ${month} yet. The cap is ${usd(budgets.capUsd)}.`);
    return;
  }
  const day = new Intl.DateTimeFormat("en-US", { timeZone: deps.timeZone, month: "short", day: "numeric" });
  const lines = [
    `${month} so far: ${usd(spend.totalUsd)} of the ${usd(budgets.capUsd)} cap.`,
    `Top providers: ${providerList(spend.providers, 3)}`,
    "Biggest items:",
    ...items.map((i) => {
      const what = i.note ? `, ${i.note}` : "";
      const open = i.open ? ", still running" : "";
      return `${usd(i.amountUsd)} ${providerLabel(i.provider)}${what} (${budgetLaneLabel(i.lane)}), ${day.format(i.createdAt)}${open}`;
    }),
  ];
  await ctx.deps.messenger.send(lines.join("\n"));
}

/** The newest ledger row each worker context has checked the budgets at. */
const checkedAt = new WeakMap<Ctx, number>();

/**
 * Tells Rye once a month when a lane, or the Studio, passes 80% of its
 * budget. Looks only when the ledger has changed. A warning that can't be
 * sent is tried again on the next pass.
 */
export async function warnBudgets(ctx: Ctx): Promise<void> {
  const db = ctx.deps.db;
  const last = await lastLedgerId(db);
  if (checkedAt.get(ctx) === last) return;
  let sent = true;
  for (const warning of await claimBudgetWarnings(ledgerDeps(ctx))) {
    try {
      await ctx.deps.messenger.send(warning.text);
    } catch (err) {
      sent = false;
      await unclaimBudgetWarning(db, warning.key);
      console.error("Couldn't send a budget warning:", err);
    }
  }
  if (sent) checkedAt.set(ctx, last);
}

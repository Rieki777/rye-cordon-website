// The spend ledger: reserve, settle, release; lane budgets and the cap;
// idempotent reservations; months in Rye's time zone; the 80% warning.
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { BudgetExceeded } from "../../shared/budget.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { appState, spendLedger } from "../../shared/db/schema.ts";
import {
  biggestItems,
  budgetsNow,
  claimBudgetWarnings,
  estimate,
  monthOf,
  monthSpend,
  onLedgerError,
  recordSafely,
  release,
  reserve,
  setBudget,
  settle,
  unclaimBudgetWarning,
  type LedgerDeps,
} from "../../shared/ledger.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
let deps: LedgerDeps;
beforeAll(async () => {
  ({ db, drop } = await createTestDb());
  // A 150 lane budget keeps these numbers round (Regen Civics' default is 180 since the SEEDS merge).
  deps = { db, timeZone: "America/Los_Angeles", budgets: { ...DEFAULT_MONTHLY_BUDGETS, lanes: { ...DEFAULT_MONTHLY_BUDGETS.lanes, "regen-civics": 150 } } };
});
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(spendLedger);
  await db.delete(appState);
});

const NOV = new Date("2026-11-17T20:00:00Z");
const gen = (over: Partial<Parameters<typeof reserve>[1]> = {}) => ({
  lane: "regen-civics" as const,
  provider: "fal",
  estimateUsd: 10,
  key: `k-${Math.random()}`,
  ...over,
});

test("a month is a calendar month in Rye's time zone", () => {
  const m = monthOf(new Date("2026-11-01T05:00:00Z"), "America/Los_Angeles");
  expect(m.key).toBe("2026-10");
  expect(m.label).toBe("October 2026");
  expect(m.start.toISOString()).toBe("2026-10-01T07:00:00.000Z");
  expect(m.end.toISOString()).toBe("2026-11-01T07:00:00.000Z");
  expect(monthOf(new Date("2026-12-31T12:00:00Z"), "America/Los_Angeles").end.toISOString()).toBe("2027-01-01T08:00:00.000Z");
});

test("a reservation over the lane's budget is refused, and nothing is written", async () => {
  await reserve(deps, gen({ estimateUsd: 140, key: "a" }), NOV);
  const err = await reserve(deps, gen({ estimateUsd: 15, key: "b" }), NOV).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(BudgetExceeded);
  expect((err as Error).message).toBe(
    "Regen Civics monthly budget reached: $140.00 of $150.00 spent, and this call needs about $15.00. /budget civics 200 raises it.",
  );
  expect((await db.select().from(spendLedger)).map((r) => r.idempotencyKey)).toEqual(["a"]);
  // Exactly up to the budget is fine.
  await reserve(deps, gen({ estimateUsd: 10, key: "c" }), NOV);
});

test("a lane with no budget refuses every generation call", async () => {
  await setBudget(deps, "divine-union", 0);
  await expect(reserve(deps, gen({ lane: "divine-union", estimateUsd: 0.01 }), NOV)).rejects.toThrow(
    "Divine Union monthly budget reached: $0.00 of $0.00 spent, and this call needs about $0.01. /budget du 20 raises it.",
  );
});

test("Claude and Deepgram are running costs: booked by lane, never drawn from its budget, but under the cap", async () => {
  await setBudget(deps, "regen-civics", 0);
  await reserve(deps, gen({ lane: "regen-civics", provider: "anthropic", estimateUsd: 2, key: "claude" }), NOV);
  await reserve(deps, gen({ lane: "divine-union", provider: "deepgram", estimateUsd: 25, key: "dg" }), NOV);
  const spend = await monthSpend(deps, NOV);
  expect(spend.lanes["regen-civics"]).toEqual({ budgetedUsd: 0, runningUsd: 2 });
  expect(spend.lanes["divine-union"]).toEqual({ budgetedUsd: 0, runningUsd: 25 });
  // The cap counts everything.
  await reserve(deps, gen({ lane: "reserve", provider: "anthropic", estimateUsd: 420, key: "big" }), NOV);
  await expect(reserve(deps, gen({ lane: "regen-civics", provider: "anthropic", estimateUsd: 4, key: "over" }), NOV)).rejects.toThrow(
    "The Studio's monthly cap is reached: $447.00 of $450.00 spent, and this call needs about $4.00. /budget cap 500 raises it.",
  );
});

const rowsOf = async () =>
  (await db.select().from(spendLedger).orderBy(spendLedger.id)).map((r) => [r.kind, r.amountUsd, r.idempotencyKey, r.provisional]);

test("a retry that finds its key still open settles the stale reservation at its estimate and books itself as key#2", async () => {
  const first = await reserve(deps, gen({ key: "job:1:fal", estimateUsd: 50 }), NOV);
  // The run that held it crashed. Its spend stays counted; the retry is a new attempt.
  const again = await reserve(deps, gen({ key: "job:1:fal", estimateUsd: 50 }), NOV);
  expect([first, again]).toEqual([
    { key: "job:1:fal", estimateUsd: 50 },
    { key: "job:1:fal#2", estimateUsd: 50 },
  ]);
  expect(await rowsOf()).toEqual([
    ["reserve", 50, "job:1:fal", false],
    ["actual", 50, "job:1:fal", true],
    ["reserve", 50, "job:1:fal#2", false],
  ]);
  expect((await monthSpend(deps, NOV)).lanes["regen-civics"].budgetedUsd).toBe(100);
  // The retry is checked against the budget like any call: 100 + 60 > 150.
  await expect(reserve(deps, gen({ key: "job:1:fal", estimateUsd: 60 }), NOV)).rejects.toThrow(BudgetExceeded);
});

test("a stale run that reports after all replaces its provisional settle, and two runs on one key both count", async () => {
  await reserve(deps, gen({ key: "k", estimateUsd: 50 }), NOV);
  const retry = await reserve(deps, gen({ key: "k", estimateUsd: 50 }), NOV);
  // The first run was alive after all, and reports what it cost.
  expect(await settle(db, "k", 20)).toBe(true);
  await settle(db, retry.key, 30);
  expect((await monthSpend(deps, NOV)).lanes["regen-civics"].budgetedUsd).toBe(50);
  // A second real actual under the same key is a second run: it counts too.
  expect(await settle(db, "k", 5)).toBe(true);
  expect((await monthSpend(deps, NOV)).lanes["regen-civics"].budgetedUsd).toBe(55);
});

test("settle replaces the reservation with what the call cost; release gives it all back", async () => {
  await reserve(deps, gen({ key: "s", estimateUsd: 10 }), NOV);
  await reserve(deps, gen({ key: "r", estimateUsd: 20 }), NOV);
  await reserve(deps, gen({ key: "open", estimateUsd: 5 }), NOV);
  expect(await settle(db, "s", 3.25)).toBe(true);
  expect(await release(db, "r")).toBe(true);
  // A release is once, and never undoes spend that was settled.
  expect(await release(db, "r")).toBe(false);
  expect(await release(db, "s")).toBe(false);
  let spend = await monthSpend(deps, NOV);
  expect(spend.lanes["regen-civics"].budgetedUsd).toBe(8.25);
  expect(spend.totalUsd).toBe(8.25);
  expect(spend.providers).toEqual({ fal: 8.25 });
  // A call reported after its release did run: what it cost counts.
  expect(await settle(db, "r", 1)).toBe(true);
  spend = await monthSpend(deps, NOV);
  expect(spend.totalUsd).toBe(9.25);
  await expect(settle(db, "never-reserved", 1)).rejects.toThrow("No reservation under never-reserved");
});

test("amounts are exact to the millionth of a dollar", async () => {
  for (const [key, usd] of [["a", 0.1], ["b", 0.2], ["c", 0.000001]] as const) {
    await reserve(deps, gen({ key, estimateUsd: 1 }), NOV);
    await settle(db, key, usd);
  }
  expect((await monthSpend(deps, NOV)).totalUsd).toBe(0.300001);
});

test("a settle can take the month past the cap: it counts, the next reserve refuses, and Rye hears once", async () => {
  await reserve(deps, gen({ lane: "divine-union", provider: "anthropic", estimateUsd: 400, key: "big" }), NOV);
  // Claimed at 80% already, so only the cap's own line is new below.
  await claimBudgetWarnings(deps, NOV);
  await settle(db, "big", 455.5);
  expect((await monthSpend(deps, NOV)).totalUsd).toBe(455.5);
  await expect(reserve(deps, gen({ provider: "anthropic", estimateUsd: 0 }), NOV)).rejects.toThrow(
    "The Studio's monthly cap is reached: $455.50 of $450.00 spent, and this call needs about $0.00. /budget cap 500 raises it.",
  );
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([
    {
      key: "budget-over:cap:2026-11",
      text: "The Studio is over its $450.00 monthly cap for November: $455.50 spent. Paid calls wait until next month, or /budget cap 500.",
    },
  ]);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
});

test("a call made again after it settled is a new attempt, and both count", async () => {
  await reserve(deps, gen({ key: "dg", provider: "deepgram", estimateUsd: 0.5 }), NOV);
  await settle(db, "dg", 0.4);
  const again = await reserve(deps, gen({ key: "dg", provider: "deepgram", estimateUsd: 0.5 }), NOV);
  expect(again).toEqual({ key: "dg#2", estimateUsd: 0.5 });
  await settle(db, again.key, 0.4);
  await reserve(deps, gen({ key: "x", estimateUsd: 1 }), NOV);
  await release(db, "x");
  expect((await reserve(deps, gen({ key: "x", estimateUsd: 1 }), NOV)).key).toBe("x#2");
  expect((await monthSpend(deps, NOV)).providers).toEqual({ deepgram: 0.8, fal: 1 });
});

test("a new month starts from zero, and a call counts in the month it was reserved", async () => {
  const oct = new Date("2026-10-31T20:00:00Z");
  await reserve(deps, gen({ key: "oct", estimateUsd: 150 }), oct);
  await expect(reserve(deps, gen({ estimateUsd: 1 }), oct)).rejects.toThrow(BudgetExceeded);
  // Settled in November, still October's.
  await settle(db, "oct", 140, {}, NOV);
  // Still October in Los Angeles at 05:00 UTC on the 1st.
  await expect(reserve(deps, gen({ estimateUsd: 11 }), new Date("2026-11-01T05:00:00Z"))).rejects.toThrow(BudgetExceeded);
  await reserve(deps, gen({ key: "nov", estimateUsd: 150 }), NOV);
  expect((await monthSpend(deps, oct)).lanes["regen-civics"].budgetedUsd).toBe(140);
  expect((await monthSpend(deps, NOV)).lanes["regen-civics"].budgetedUsd).toBe(150);
});

test("an estimate is a quote: recorded, never counted", async () => {
  await estimate(db, gen({ key: "quote", estimateUsd: 149 }), NOV);
  await reserve(deps, gen({ key: "real", estimateUsd: 150 }), NOV);
  expect((await monthSpend(deps, NOV)).totalUsd).toBe(150);
});

test("/budget overrides live in the database and win over config", async () => {
  await setBudget(deps, "divine-union", 25);
  await setBudget(deps, "cap", 600);
  const budgets = await budgetsNow(deps);
  expect(budgets.lanes["divine-union"]).toBe(25);
  expect(budgets.lanes["regen-civics"]).toBe(150);
  expect(budgets.capUsd).toBe(600);
  await reserve(deps, gen({ lane: "divine-union", estimateUsd: 25 }), NOV);
});

test("the biggest items, open reservations at their reserved amount", async () => {
  for (const [key, usd] of [["a", 1], ["b", 7], ["c", 3], ["d", 9], ["e", 2], ["f", 5]] as const) {
    await reserve(deps, gen({ key, estimateUsd: usd, note: `item ${key}` }), NOV);
  }
  await settle(db, "d", 0.5);
  const items = await biggestItems(deps, 5, NOV);
  expect(items.map((i) => [i.key, i.amountUsd, i.open])).toEqual([
    ["b", 7, true],
    ["f", 5, true],
    ["c", 3, true],
    ["e", 2, true],
    ["a", 1, true],
  ]);
  expect(items[0]).toMatchObject({ lane: "regen-civics", provider: "fal", note: "item b" });
});

test("the 80% warning is claimed once a month per lane, and again after an unclaim", async () => {
  await reserve(deps, gen({ key: "a", estimateUsd: 119 }), NOV);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  await reserve(deps, gen({ key: "b", estimateUsd: 1 }), NOV);
  const warnings = await claimBudgetWarnings(deps, NOV);
  expect(warnings).toEqual([
    {
      key: "budget-warned:regen-civics:2026-11",
      text: "Regen Civics has spent $120.00 of its $150.00 budget for November (80%). /budget civics 200 raises it.",
    },
  ]);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  // The send failed: the next pass tries again.
  await unclaimBudgetWarning(db, warnings[0]!.key);
  expect(await claimBudgetWarnings(deps, NOV)).toHaveLength(1);
  // December is a new month.
  const dec = new Date("2026-12-10T20:00:00Z");
  await reserve(deps, gen({ key: "c", estimateUsd: 130 }), dec);
  expect((await claimBudgetWarnings(deps, dec)).map((w) => w.key)).toEqual(["budget-warned:regen-civics:2026-12"]);
});

test("raising a budget re-arms its warning", async () => {
  await reserve(deps, gen({ key: "a", estimateUsd: 125 }), NOV);
  expect(await claimBudgetWarnings(deps, NOV)).toHaveLength(1);
  // Lowering it doesn't; raising it does, and 80% of 200 is 160.
  await setBudget(deps, "regen-civics", 140);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  await setBudget(deps, "regen-civics", 200);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  await reserve(deps, gen({ key: "b", estimateUsd: 40 }), NOV);
  expect((await claimBudgetWarnings(deps, NOV)).map((w) => w.text)).toEqual([
    "Regen Civics has spent $165.00 of its $200.00 budget for November (82%). /budget civics 250 raises it.",
  ]);
});

test("the warning counts settled spend and open reservations less than a day old", async () => {
  const yesterday = new Date(NOV.getTime() - 25 * 3_600_000);
  // A reservation from a run that never came back: still in the totals, not in the warning.
  await reserve(deps, gen({ key: "stuck", estimateUsd: 100 }), yesterday);
  await reserve(deps, gen({ key: "done", estimateUsd: 15 }), yesterday);
  await settle(db, "done", 15, {}, yesterday);
  await reserve(deps, gen({ key: "fresh", estimateUsd: 10 }), NOV);
  expect((await monthSpend(deps, NOV)).lanes["regen-civics"].budgetedUsd).toBe(125);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  await reserve(deps, gen({ key: "more", estimateUsd: 10 }), NOV);
  await settle(db, "stuck", 90);
  expect((await claimBudgetWarnings(deps, NOV)).map((w) => w.key)).toEqual(["budget-warned:regen-civics:2026-11"]);
});

test("a failed write after a paid call is logged and reported through the hook, never thrown", async () => {
  const reported: [string, string][] = [];
  onLedgerError((err, context) => reported.push([String((err as Error).message), context]));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await recordSafely("fal", () => Promise.reject(new Error("MySQL went away")));
    // A reporter that breaks too changes nothing.
    onLedgerError(() => {
      throw new Error("Sentry down");
    });
    await recordSafely("fal", () => Promise.reject(new Error("again")));
    expect(reported).toEqual([["MySQL went away", "ledger: fal"]]);
    expect(log).toHaveBeenCalledTimes(2);
  } finally {
    onLedgerError(null);
    log.mockRestore();
  }
});

test("the cap warns at 80% too", async () => {
  await reserve(deps, gen({ lane: "divine-union", provider: "anthropic", estimateUsd: 360 }), NOV);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([
    {
      key: "budget-warned:cap:2026-11",
      text: "The Studio has spent $360.00 of its $450.00 monthly cap for November (80%). /budget cap 500 raises it.",
    },
  ]);
});

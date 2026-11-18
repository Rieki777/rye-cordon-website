// The spend ledger: reserve, settle, release; lane budgets and the cap;
// idempotent reservations; months in Rye's time zone; the 80% warning.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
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
  deps = { db, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS };
});
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(spendLedger);
  await db.delete(appState);
});

const NOV = new Date("2026-11-17T20:00:00Z");
const gen = (over: Partial<Parameters<typeof reserve>[1]> = {}) => ({
  lane: "seeds" as const,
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
    "SEEDS monthly budget reached: $140.00 of $150.00 spent, and this call needs about $15.00. /budget seeds 200 raises it.",
  );
  expect((await db.select().from(spendLedger)).map((r) => r.idempotencyKey)).toEqual(["a"]);
  // Exactly up to the budget is fine.
  await reserve(deps, gen({ estimateUsd: 10, key: "c" }), NOV);
});

test("a lane with no budget refuses every generation call", async () => {
  await expect(reserve(deps, gen({ lane: "rye", estimateUsd: 0.01 }), NOV)).rejects.toThrow(
    "Rye monthly budget reached: $0.00 of $0.00 spent, and this call needs about $0.01. /budget rye 20 raises it.",
  );
});

test("Claude and Deepgram are running costs: booked by lane, never drawn from its budget, but under the cap", async () => {
  await reserve(deps, gen({ lane: "rye", provider: "anthropic", estimateUsd: 2, key: "claude" }), NOV);
  await reserve(deps, gen({ lane: "divine-union", provider: "deepgram", estimateUsd: 25, key: "dg" }), NOV);
  const spend = await monthSpend(deps, NOV);
  expect(spend.lanes.rye).toEqual({ budgetedUsd: 0, runningUsd: 2 });
  expect(spend.lanes["divine-union"]).toEqual({ budgetedUsd: 0, runningUsd: 25 });
  // The cap counts everything.
  await reserve(deps, gen({ lane: "reserve", provider: "anthropic", estimateUsd: 420, key: "big" }), NOV);
  await expect(reserve(deps, gen({ lane: "seeds", provider: "anthropic", estimateUsd: 4, key: "over" }), NOV)).rejects.toThrow(
    "The Studio's monthly cap is reached: $447.00 of $450.00 spent, and this call needs about $4.00. /budget cap 500 raises it.",
  );
});

test("reserving the same key again is a no-op while the call is open", async () => {
  const first = await reserve(deps, gen({ key: "job:1:fal", estimateUsd: 100 }), NOV);
  // The same call retried after a crash: no second reservation, and no budget check (100 + 100 > 150).
  const again = await reserve(deps, gen({ key: "job:1:fal", estimateUsd: 100 }), NOV);
  expect([first, again]).toEqual([
    { key: "job:1:fal", reused: false, estimateUsd: 100 },
    { key: "job:1:fal", reused: true, estimateUsd: 100 },
  ]);
  expect(await db.select().from(spendLedger)).toHaveLength(1);
  expect((await monthSpend(deps, NOV)).lanes.seeds.budgetedUsd).toBe(100);
});

test("settle replaces the reservation with what the call cost; release gives it all back", async () => {
  await reserve(deps, gen({ key: "s", estimateUsd: 10 }), NOV);
  await reserve(deps, gen({ key: "r", estimateUsd: 20 }), NOV);
  await reserve(deps, gen({ key: "open", estimateUsd: 5 }), NOV);
  expect(await settle(db, "s", 3.25)).toBe(true);
  expect(await release(db, "r")).toBe(true);
  // Both are idempotent, and a call ends one way only.
  expect(await settle(db, "s", 9)).toBe(false);
  expect(await release(db, "s")).toBe(false);
  expect(await settle(db, "r", 1)).toBe(false);
  const spend = await monthSpend(deps, NOV);
  expect(spend.lanes.seeds.budgetedUsd).toBeCloseTo(8.25);
  expect(spend.totalUsd).toBeCloseTo(8.25);
  expect(spend.providers).toEqual({ fal: 8.25 });
  await expect(settle(db, "never-reserved", 1)).rejects.toThrow("No reservation under never-reserved");
});

test("a call made again after it settled is a new attempt, and both count", async () => {
  await reserve(deps, gen({ key: "dg", provider: "deepgram", estimateUsd: 0.5 }), NOV);
  await settle(db, "dg", 0.4);
  const again = await reserve(deps, gen({ key: "dg", provider: "deepgram", estimateUsd: 0.5 }), NOV);
  expect(again).toEqual({ key: "dg#2", reused: false, estimateUsd: 0.5 });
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
  expect((await monthSpend(deps, oct)).lanes.seeds.budgetedUsd).toBe(140);
  expect((await monthSpend(deps, NOV)).lanes.seeds.budgetedUsd).toBe(150);
});

test("an estimate is a quote: recorded, never counted", async () => {
  await estimate(db, gen({ key: "quote", estimateUsd: 149 }), NOV);
  await reserve(deps, gen({ key: "real", estimateUsd: 150 }), NOV);
  expect((await monthSpend(deps, NOV)).totalUsd).toBe(150);
});

test("/budget overrides live in the database and win over config", async () => {
  await setBudget(db, "rye", 25);
  await setBudget(db, "cap", 600);
  const budgets = await budgetsNow(deps);
  expect(budgets.lanes.rye).toBe(25);
  expect(budgets.lanes.seeds).toBe(150);
  expect(budgets.capUsd).toBe(600);
  await reserve(deps, gen({ lane: "rye", estimateUsd: 25 }), NOV);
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
  expect(items[0]).toMatchObject({ lane: "seeds", provider: "fal", note: "item b" });
});

test("the 80% warning is claimed once a month per lane, and again after an unclaim", async () => {
  await reserve(deps, gen({ key: "a", estimateUsd: 119 }), NOV);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  await reserve(deps, gen({ key: "b", estimateUsd: 1 }), NOV);
  const warnings = await claimBudgetWarnings(deps, NOV);
  expect(warnings).toEqual([
    {
      key: "budget-warned:seeds:2026-11",
      text: "SEEDS has spent $120.00 of its $150.00 budget for November (80%). /budget seeds 200 raises it.",
    },
  ]);
  expect(await claimBudgetWarnings(deps, NOV)).toEqual([]);
  // The send failed: the next pass tries again.
  await unclaimBudgetWarning(db, warnings[0]!.key);
  expect(await claimBudgetWarnings(deps, NOV)).toHaveLength(1);
  // December is a new month.
  const dec = new Date("2026-12-10T20:00:00Z");
  await reserve(deps, gen({ key: "c", estimateUsd: 130 }), dec);
  expect((await claimBudgetWarnings(deps, dec)).map((w) => w.key)).toEqual(["budget-warned:seeds:2026-12"]);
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

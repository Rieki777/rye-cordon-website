// H4 (red team, 2026-11-19): the day's Claude ceiling is checked inside
// reserve(), under the ledger's lock, counting settled spend and every run
// still in flight at its cap. Concurrent runs can't all fit in the same last dollars.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { runAgent, type AgentRequest, type AgentResult, type AgentRunner } from "../../shared/agent.ts";
import { DailyBudgetExceeded } from "../../shared/budget.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, appState, spendLedger } from "../../shared/db/schema.ts";
import { reserve, settle, spentTodayUsd } from "../../shared/ledger.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(agentRuns);
  await db.delete(spendLedger);
  await db.delete(appState);
});

const TZ = "America/Los_Angeles";
const slow: AgentRunner = {
  run: async (req) => {
    await new Promise((r) => setTimeout(r, 300));
    return { outcome: "success", output: {}, costUsd: req.maxBudgetUsd, turns: 1 } as AgentResult;
  },
};
const REQ = (i: number): AgentRequest => ({
  purpose: "direct",
  lane: "divine-union",
  sourceId: "o",
  model: "m",
  systemPrompt: "s",
  prompt: "p",
  jsonSchema: { type: "object" },
  maxTurns: 6,
  maxBudgetUsd: 1,
  idempotencyKey: `k${i}`,
});
const deps = () => ({ db, agent: slow, dailyBudgetUsd: 25, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS });

/** Claude spend already settled today. */
async function spentEarlier(usd: number): Promise<void> {
  const ledgerDeps = { db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS };
  const r = await reserve(ledgerDeps, { lane: "divine-union", provider: "anthropic", estimateUsd: usd, key: "earlier" });
  await settle(db, r.key, usd);
}

test("the red team's repro: $24.99 spent and 12 concurrent $1 runs: none fits, and the day ends under the cap", async () => {
  await spentEarlier(24.99);
  const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => runAgent(deps(), REQ(i))));
  const ok = results.filter((r) => r.status === "fulfilled").length;
  expect(ok).toBe(0);
  for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DailyBudgetExceeded);
  expect(await spentTodayUsd(db, TZ)).toBeCloseTo(24.99, 6);
});

test("$20 spent and 12 concurrent $1 runs: exactly the five that fit run", async () => {
  await spentEarlier(20);
  const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => runAgent(deps(), REQ(i))));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
  expect(await spentTodayUsd(db, TZ)).toBeCloseTo(25, 6);
});

test("a run whose own cap would pass the ceiling waits, though the day hasn't reached it yet", async () => {
  await spentEarlier(24.5);
  const err = await runAgent(deps(), REQ(1)).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(DailyBudgetExceeded);
  // Settled spend alone leaves no room: nothing fits until the next day.
  const retryAt = (err as DailyBudgetExceeded).retryAt!;
  expect(retryAt.getTime()).toBeGreaterThan(Date.now());
  expect(Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(retryAt))).toBe(0);
});

test("a run refused only by runs in flight looks again soon, not tomorrow", async () => {
  const ledgerDeps = { db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS };
  await reserve(ledgerDeps, { lane: "divine-union", provider: "anthropic", estimateUsd: 24.5, key: "in-flight" });
  const err = (await runAgent(deps(), REQ(1)).catch((e: unknown) => e)) as DailyBudgetExceeded;
  expect(err).toBeInstanceOf(DailyBudgetExceeded);
  expect(err.retryAt!.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60_000 + 1000);
});

test("other providers never count toward Claude's day", async () => {
  const ledgerDeps = { db, timeZone: TZ, budgets: DEFAULT_MONTHLY_BUDGETS };
  const r = await reserve(ledgerDeps, { lane: "divine-union", provider: "deepgram", estimateUsd: 24.5, key: "dg" });
  await settle(db, r.key, 24.5);
  await expect(runAgent(deps(), REQ(1))).resolves.toMatchObject({ outcome: "success" });
});

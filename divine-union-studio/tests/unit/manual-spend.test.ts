// Red team LOW (2026-11-19): pnpm smoke and pnpm brain:dry spend through the
// ledger like every paid call, tagged manual, so /costs shows the money, and
// the estimate's run shares leave them out.
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runAgent } from "../../shared/agent.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { spendLedger } from "../../shared/db/schema.ts";
import { runShares } from "../../shared/ledger.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("a manual run is booked in the ledger with its note marked manual, and never shapes the estimate's shares", async () => {
  const agent = new FakeAgent();
  for (let i = 0; i < 6; i++) agent.enqueue(success({ ok: true }, 0.01, 1));
  const deps = { db, agent, dailyBudgetUsd: 10, timeZone: "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS };
  for (let i = 0; i < 6; i++) {
    await runAgent(deps, { purpose: "story_brain", lane: "divine-union", sourceId: null, model: "m", systemPrompt: "s", prompt: "p", jsonSchema: {}, maxTurns: 2, maxBudgetUsd: 0.25, manual: true });
  }
  const rows = await db.select().from(spendLedger);
  expect(rows.filter((r) => r.kind === "reserve").map((r) => [r.provider, r.note])).toEqual(Array(6).fill(["anthropic", "story brain (manual)"]));
  expect(rows.filter((r) => r.kind === "actual")).toHaveLength(6);
  expect(await runShares(db)).toEqual(new Map());
});

test("the scripts route their paid calls through the ledger", async () => {
  const smoke = await readFile("scripts/smoke.ts", "utf8");
  expect(smoke).toContain("runAgent(");
  expect(smoke).toContain("paidTranscribe(");
  expect(smoke).not.toMatch(/new SdkAgentRunner\(\)\.run\(/);
  expect(await readFile("scripts/brain-dry.ts", "utf8")).toContain("manual: true");
});

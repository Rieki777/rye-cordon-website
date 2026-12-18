// Red team M3 (2026-11-19): hitting a budget pauses work, it never fails it.
// The job defers to the refusal's window (the next day for the day's Claude
// ceiling), the attempt doesn't count, Rye hears one line, and nothing needs
// a /retry that would pay again.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import { mineSpec } from "../../app/direct-jobs.ts";
import { orderPlanSpec } from "../../app/order-jobs.ts";
import { runOne } from "../../app/worker.ts";
import { startOfNextLocalDay } from "../../shared/budget.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, appState, edls, jobs, moments, orderFiles, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { reserve, settle } from "../../shared/ledger.ts";
import { Alerter } from "../../shared/notify.ts";
import { getOrder } from "../../shared/orders.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID, seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const config: Config = testConfig({ dailyClaudeBudgetUsd: 5 });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, jobs, appState]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
});

const ctxOf = (): Ctx =>
  ({ deps: { db, blobs, agent, config, messenger }, inflight: new Map(), running: new Map(), shuttingDown: false, alerter: new Alerter(messenger) }) as unknown as Ctx;

/** The day's Claude budget, spent. */
async function dayGone(): Promise<void> {
  const r = await reserve({ db, timeZone: config.timezone, budgets: config.budgets }, { lane: "divine-union", provider: "anthropic", estimateUsd: 5, key: "earlier" });
  await settle(db, r.key, 5);
}

test("an order's plan at the day's ceiling waits for tomorrow: the order stays in planning, no attempt is used, Rye hears once", async () => {
  await seedOrder(db, blobs, { status: "planning" });
  await dayGone();
  const { id } = await enqueue(db, { kind: "order_plan", subject: ORDER_ID, idempotencyKey: `order_plan:${ORDER_ID}:0`, laneId: "divine-union", maxAttempts: 5 });
  const ctx = ctxOf();
  await runOne(ctx, orderPlanSpec);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect([job?.status, job?.attempts]).toEqual(["queued", 0]);
  expect(job?.runAfter.getTime()).toBe(startOfNextLocalDay(new Date(), config.timezone).getTime());
  expect((await getOrder(db, ORDER_ID))?.status).toBe("planning");
  expect(agent.requests).toHaveLength(0);
  expect(messenger.texts()).toEqual([expect.stringMatching(/^Daily Claude budget reached: \$5\.00 of \$5\.00 spent, .*Unattended runs wait until midnight\.$/)]);
  // The next refusal the same day is quiet.
  await db.update(jobs).set({ runAfter: new Date(0) }).where(eq(jobs.id, id));
  await runOne(ctx, orderPlanSpec);
  expect(messenger.texts()).toHaveLength(1);
});

test("a mine job at the ceiling defers instead of dying", async () => {
  await seedMakingOrder(db, blobs, "divine-union");
  await dayGone();
  const { id } = await enqueue(db, { kind: "mine", subject: `${ORDER_ID}:divine-union`, idempotencyKey: `mine:${ORDER_ID}:divine-union:0`, laneId: "divine-union", maxAttempts: 1 });
  await runOne(ctxOf(), mineSpec);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect([job?.status, job?.attempts]).toEqual(["queued", 0]);
  expect(job!.runAfter.getTime()).toBeGreaterThan(Date.now());
});

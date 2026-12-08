// Red team H5 (2026-11-19): an order has a budget. G0's Approve sets it to
// the estimate times ORDER_BUDGET_MARGIN (at least $2 over); every paid call
// tagged with the order is held to it under the ledger's lock; the call that
// would pass it pauses the order and Rye gets one Raise / Stop here card,
// decided through decideGate. A Raise picks up where it paused, paying for
// nothing twice; Stop here ends the order's spending.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { JobSpec } from "../../app/worker.ts";
import { runOne } from "../../app/worker.ts";
import { runAgent } from "../../shared/agent.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, appState, edls, gates, jobs, moments, orderFiles, orderPlans, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { decideGate, openGate } from "../../shared/gates.ts";
import { enqueue, paidCallKey } from "../../shared/jobs.ts";
import { OrderBudgetReached, reserve, settle } from "../../shared/ledger.ts";
import { Alerter } from "../../shared/notify.ts";
import { orderBudgetUsd, raiseToUsd } from "../../shared/order-budget.ts";
import { getOrder } from "../../shared/orders.ts";
import { setOrderBudget } from "../../shared/status.ts";
import { onButton } from "../../stations/05-review/review.ts";
import { renderPlanCard } from "../../stations/10-plan/card.ts";
import { RUN_CAPS_USD, TYPICAL_SHARE, miningUsd, pieceUsd, planningUsd, pricePlan, sharesFromLedger, transcriptionUsd } from "../../stations/10-plan/estimate.ts";
import { DIRECT_CAPS, DIRECT_LONG_CAPS } from "../../stations/12-direct/director.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { P01, P02A, P02B, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID, orderSheet, planPiece, seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const config = testConfig({ dailyClaudeBudgetUsd: 100 });
const ledgerDeps = () => ({ db, timeZone: config.timezone, budgets: config.budgets });
beforeEach(async () => {
  for (const t of [orders, orderFiles, orderPlans, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, jobs, appState, gates]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
});

const ctxOf = (): Ctx =>
  ({ deps: { db, blobs, agent, config, messenger }, inflight: new Map(), running: new Map(), shuttingDown: false, alerter: new Alerter(messenger) }) as unknown as Ctx;

/** A producing order with a $4 estimate (plan v1) and its budget. */
async function budgeted(budgetUsd: number): Promise<void> {
  await seedMakingOrder(db, blobs, "divine-union");
  await db.update(orders).set({ planVersion: 1 }).where(eq(orders.id, ORDER_ID));
  await db.insert(orderPlans).values({ orderId: ORDER_ID, version: 1, r2Key: "k", madeBy: "planner", note: null, estUsd: 4 });
  await setOrderBudget(db, ORDER_ID, budgetUsd);
}

/** A job of two paid Claude steps for the order, each checkpointed by its key: the shape every order station has. */
const twoSteps: JobSpec = {
  kind: "direct",
  schedule: async () => undefined,
  run: async (ctx, job, signal) => {
    for (const step of ["one", "two"]) {
      const res = await runAgent(
        { db, agent: ctx.deps.agent, blobs, dailyBudgetUsd: config.dailyClaudeBudgetUsd, timeZone: config.timezone, budgets: config.budgets },
        { purpose: "direct", lane: "divine-union", sourceId: ORDER_ID, orderId: ORDER_ID, model: "m", systemPrompt: "s", prompt: step, jsonSchema: { type: "object" }, maxTurns: 3, maxBudgetUsd: 1, idempotencyKey: paidCallKey(job, step), signal },
      );
      if (res.outcome !== "success") throw new Error("stopped");
    }
    return { done: true };
  },
};

test("G0's Approve sets the budget: the estimate times the margin, at least $2 over", () => {
  expect(orderBudgetUsd(10)).toBe(15);
  expect(orderBudgetUsd(2.4)).toBe(4.4);
  expect(orderBudgetUsd(10, 2)).toBe(20);
  expect(raiseToUsd({ budgetUsd: 15, estimateUsd: 10, spentUsd: 14.8, needUsd: 1 })).toBe(20);
});

test("a call that would pass the order's budget pauses the order; the next call waits without looking; other orders go on", async () => {
  await budgeted(2.5);
  const call = (key: string, orderId: string | null = ORDER_ID) => reserve(ledgerDeps(), { lane: "divine-union", provider: "anthropic", estimateUsd: 1, key, orderId });
  await settle(db, (await call("a")).key, 0.9);
  await call("b");
  const err = await call("c").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(OrderBudgetReached);
  expect(err).toMatchObject({ orderId: ORDER_ID, spentUsd: 1.9, budgetUsd: 2.5, needUsd: 1, stopped: false });
  expect((err as Error).message).toMatch(/^Order \d+ paused at its budget: \$1\.90 spent of \$2\.50, and this call needs about \$1\.00\.$/);
  expect((await getOrder(db, ORDER_ID))?.budgetHold).toBe("held");
  // Held: even a call that would fit waits for Rye.
  await expect(reserve(ledgerDeps(), { lane: "divine-union", provider: "anthropic", estimateUsd: 0.01, key: "d", orderId: ORDER_ID })).rejects.toBeInstanceOf(OrderBudgetReached);
  // A call for no order, or another one, never looks at it.
  await expect(call("e", null)).resolves.toBeTruthy();
  const reserves = (await db.select().from(spendLedger).where(eq(spendLedger.kind, "reserve"))).map((r) => [r.idempotencyKey, r.orderId]);
  expect(reserves).toEqual([["a", ORDER_ID], ["b", ORDER_ID], ["e", null]]);
});

test("concurrent calls at the order's edge: only what fits gets in", async () => {
  await budgeted(3);
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => reserve(ledgerDeps(), { lane: "divine-union", provider: "anthropic", estimateUsd: 1, key: `k${i}`, orderId: ORDER_ID })));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
});

test("paused, the job waits and Rye gets one card; Raise wakes it, and it goes on where it paused without paying twice", async () => {
  await budgeted(1.5);
  agent.enqueue(success({ step: 1 }, 0.6, 1), success({ step: 2 }, 0.5, 1));
  const { id } = await enqueue(db, { kind: "direct", subject: P01, idempotencyKey: `direct:${P01}:0`, laneId: "divine-union", maxAttempts: 5 });
  const ctx = ctxOf();
  await runOne(ctx, twoSteps);
  // Step one ran ($0.60); step two's $1 cap would pass $1.50: the order is held, the job waits.
  let [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect([job?.status, job?.attempts]).toEqual(["queued", 0]);
  expect(job!.runAfter.getTime()).toBeGreaterThan(Date.now());
  const [gate] = await db.select().from(gates).where(eq(gates.kind, "order_budget"));
  expect(gate).toMatchObject({ status: "open", subjectRef: `budget:${ORDER_ID}`, choice: { raiseToUsd: 4, spentUsd: 0.6, budgetUsd: 1.5, estimateUsd: 4 } });
  const card = messenger.sent.at(-1)!;
  expect(card.text).toMatch(/^Order \d+ paused at its budget: \$0\.60 spent of \$1\.50 \(the estimate was \$4\.00\)\.\nThe next step needs about \$1\.00\. Nothing already paid runs again\.$/);
  expect(card.opts?.buttons).toEqual([[{ text: "Raise to $4", data: `g:${gate!.id}:a` }, { text: "Stop here", data: `g:${gate!.id}:k` }]]);
  // A second refusal sends no second card.
  await db.update(jobs).set({ runAfter: new Date(0) }).where(eq(jobs.id, id));
  await runOne(ctx, twoSteps);
  expect(messenger.sent.filter((m) => m.text.includes("paused at its budget"))).toHaveLength(1);

  // Rye taps Raise.
  await onButton({ db, messenger, blobs }, "cb1", `g:${gate!.id}:a`);
  expect(messenger.answers.at(-1)?.text).toBe("Raised");
  expect(messenger.texts().at(-1)).toMatch(/^Order \d+'s budget is \$4\.00 now\. It goes on where it paused\.$/);
  const order = await getOrder(db, ORDER_ID);
  expect([order?.budgetUsd, order?.budgetHold]).toEqual([4, null]);
  [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job!.runAfter.getTime()).toBeLessThanOrEqual(Date.now());
  await runOne(ctx, twoSteps);
  [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job?.status).toBe("done");
  // Step one came back from its checkpoint: two paid runs in all, not three.
  expect(agent.requests.map((r) => r.prompt)).toEqual(["one", "two"]);
});

test("Stop here: the order spends nothing more, its unfinished pieces are killed, a piece in review stays, and its jobs end", async () => {
  await budgeted(0.5);
  await db.update(pieces).set({ status: "in_review" }).where(eq(pieces.id, P02B));
  agent.enqueue(success({ step: 1 }, 0.6, 1));
  const { id } = await enqueue(db, { kind: "direct", subject: P01, idempotencyKey: `direct:${P01}:0`, laneId: "divine-union", maxAttempts: 5 });
  const ctx = ctxOf();
  await runOne(ctx, twoSteps);
  const [gate] = await db.select().from(gates).where(eq(gates.kind, "order_budget"));
  await onButton({ db, messenger, blobs }, "cb2", `g:${gate!.id}:k`);
  expect(messenger.answers.at(-1)?.text).toBe("Stopped");
  expect(messenger.texts().at(-1)).toMatch(/^Order \d+ stopped at \$0\.00 spent\. Pieces in review stay; the ones still being made are killed\.$/);
  expect((await getOrder(db, ORDER_ID))?.budgetHold).toBe("stopped");
  const states = Object.fromEntries((await db.select().from(pieces)).map((p) => [p.id, p.status]));
  expect(states).toEqual({ [P01]: "killed", [P02A]: "killed", [P02B]: "in_review" });
  await db.update(jobs).set({ runAfter: new Date(0) }).where(eq(jobs.id, id));
  await runOne(ctx, twoSteps);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job?.status).toBe("done");
  expect(agent.requests).toHaveLength(0);
  // A second tap changes nothing.
  await onButton({ db, messenger, blobs }, "cb3", `g:${gate!.id}:a`);
  expect(messenger.answers.at(-1)?.text).toMatch(/already settled; nothing changed/);
});

test("decideGate's Raise takes the surface's amount, and never one at or under the budget", async () => {
  await budgeted(1);
  await db.update(orders).set({ budgetHold: "held" }).where(eq(orders.id, ORDER_ID));
  const gate = await openGate(db, { laneId: "divine-union", kind: "order_budget", subjectRef: `budget:${ORDER_ID}` });
  expect(await decideGate(db, gate.id, "approve", null, "rye", "web", gate.version, { raiseToUsd: 1 })).toMatchObject({ ok: false, reason: "not_allowed" });
  expect(await decideGate(db, gate.id, "redo", null, "rye", "web", gate.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect(await decideGate(db, gate.id, "approve", null, "rye", "web", gate.version, { raiseToUsd: 9 })).toMatchObject({ ok: true });
  expect((await getOrder(db, ORDER_ID))?.budgetUsd).toBe(9);
});

test("the G0 Approve writes the budget, with the surface's margin", async () => {
  await seedOrder(db, blobs, { status: "plan_review" });
  const plan = { ...orderSheet().plan!, est_usd_total: 6 };
  await db.update(orders).set({ planVersion: plan.version }).where(eq(orders.id, ORDER_ID));
  await db.insert(orderPlans).values({ orderId: ORDER_ID, version: plan.version, r2Key: "k", madeBy: "planner", note: null, estUsd: 6 });
  const gate = await openGate(db, { laneId: "divine-union", kind: "order_plan", subjectRef: ORDER_ID });
  expect(await decideGate(db, gate.id, "approve", null, "rye", "telegram", gate.version, { plan, orderBudgetMargin: 2 })).toMatchObject({ ok: true });
  const order = await getOrder(db, ORDER_ID);
  expect([order?.status, order?.budgetUsd, order?.budgetHold]).toEqual(["producing", 12, null]);
});

test("the estimate prices every run the order pays for, at the ledger's own shares where it has them", async () => {
  const sheet = orderSheet();
  // No history: every run at 60% of its cap.
  expect(await sharesFromLedger(db)).toEqual({});
  expect(TYPICAL_SHARE).toBe(0.6);
  expect(pieceUsd({ format: "short" })).toBeCloseTo((1.0 + 2 * 0.1 + 1.5 * 0.2) * 0.6, 4);
  // A 10-minute source: 2 chunks, 2 judge batches of 6 candidates a chunk, select and the stranger test.
  expect(miningUsd([{ duration_sec: 612 }])).toBeCloseTo((2 * 0.25 + 2 * 0.15 + 0.2 + 0.2) * 0.6, 4);
  expect(planningUsd(1)).toBeCloseTo((0.15 + 0.4) * 0.6, 4);
  const priced = pricePlan(sheet.plan!, sheet.sources, {});
  const [short, long] = priced.plan.pieces;
  const used = sheet.sources.filter((s) => sheet.plan!.pieces.some((p) => p.sources.some((x) => x.source_id === s.source_id)));
  expect(priced.plan.est_usd_total).toBeCloseTo(short!.est_usd + long!.est_usd + miningUsd(used) + planningUsd(1) + transcriptionUsd(sheet.sources), 3);
  expect(priced.byLane.get("divine-union")?.deepgramUsd).toBeCloseTo(transcriptionUsd(sheet.sources), 4);

  // Five settled director runs that spent $0.08 each, reserved at the old $0.40 cap: the director is
  // priced at $0.08 a run, its share of today's cap (F8: a raised cap doesn't raise the price).
  for (let i = 0; i < 5; i++) {
    const r = await reserve(ledgerDeps(), { lane: "divine-union", provider: "anthropic", estimateUsd: 0.4, key: `d${i}`, note: "director" });
    await settle(db, r.key, 0.08);
  }
  const shares = await sharesFromLedger(db);
  expect(shares.direct).toBeCloseTo(0.08 / RUN_CAPS_USD.direct, 6);
  expect(shares.critic).toBeUndefined();
  expect(pieceUsd({ format: "short" }, shares)).toBeCloseTo(0.08 + (2 * 0.1 + 1.5 * 0.2) * 0.6, 4);
  // The estimate's caps are the Director's own.
  expect([RUN_CAPS_USD.direct, RUN_CAPS_USD.direct_long]).toEqual([DIRECT_CAPS.maxBudgetUsd, DIRECT_LONG_CAPS.maxBudgetUsd]);
});

test("the plan card shows the estimate as a range, up to where the order pauses", () => {
  const sheet = orderSheet();
  const plan = { ...sheet.plan!, pieces: [planPiece(1)], est_usd_total: 7.2 };
  const card = renderPlanCard({ seq: 9, sources: sheet.sources }, plan, "G1");
  expect(card.text.split("\n")[1]).toBe("If it runs past $10.80, it pauses and asks you.");
  expect(renderPlanCard({ seq: 9, sources: sheet.sources }, plan, "G1", { budgetMargin: 2 }).text.split("\n")[1]).toBe("If it runs past $14.40, it pauses and asks you.");
});

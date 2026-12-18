// Red team M1 (2026-11-19): a retry must never pay again for a Claude step
// that already ran. A run that ends out of turns or out of budget is never
// retried, and a finished run is checkpointed by its idempotency key inside
// runAgent, so a retry after a crash reads it back.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import { directSpec } from "../../app/direct-jobs.ts";
import { runOne } from "../../app/worker.ts";
import { agentCheckpointKey, isNoRetry, runAgent, type AgentRequest } from "../../shared/agent.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, appState, edls, jobs, moments, orderFiles, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import type { DirectDeps } from "../../stations/12-direct/director.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { P01, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
const config = testConfig();
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, jobs, appState]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent();
  messenger = new FakeMessenger();
});

const agentDeps = () => ({ db, agent, blobs, dailyBudgetUsd: 25, timeZone: config.timezone, budgets: config.budgets });
const REQ: AgentRequest = {
  purpose: "story_brain",
  lane: "divine-union",
  sourceId: "src",
  model: "m",
  systemPrompt: "s",
  prompt: "p",
  jsonSchema: { type: "object" },
  maxTurns: 4,
  maxBudgetUsd: 1,
  idempotencyKey: "story_brain:src:0:claude-1",
};
const reserves = async () => (await db.select().from(spendLedger).where(eq(spendLedger.kind, "reserve"))).length;

test("a retry after a crash reuses the finished run: the same answer, nothing paid again", async () => {
  agent.enqueue(success({ brief: 1 }, 0.3, 2));
  const first = await runAgent(agentDeps(), REQ);
  // The job crashed after the run; its retry asks again under the same key.
  const again = await runAgent(agentDeps(), REQ);
  expect(again).toEqual({ outcome: "success", output: { brief: 1 }, costUsd: 0.3, turns: 2, reused: true });
  expect(first.reused).toBeUndefined();
  expect(agent.requests).toHaveLength(1);
  expect(await reserves()).toBe(1);
  expect(await blobs.head(agentCheckpointKey(REQ.idempotencyKey!))).not.toBeNull();
});

test("a default checkpoint is reused only for the very same request", async () => {
  agent.enqueue(success({ n: 1 }), success({ n: 2 }));
  await runAgent(agentDeps(), REQ);
  const changed = await runAgent(agentDeps(), { ...REQ, prompt: "a new note came in" });
  expect(changed.output).toEqual({ n: 2 });
  expect(agent.requests).toHaveLength(2);
});

test("a run that didn't succeed is never kept; nor is one without a key", async () => {
  agent.enqueue({ outcome: "error_during_execution", output: null, costUsd: 0.1, turns: 1 }, success({ ok: true }));
  await runAgent(agentDeps(), REQ);
  expect((await runAgent(agentDeps(), REQ)).reused).toBeUndefined();
  agent.enqueue(success({ a: 1 }), success({ a: 2 }));
  const { idempotencyKey: _k, ...keyless } = REQ;
  await runAgent(agentDeps(), keyless);
  expect((await runAgent(agentDeps(), keyless)).output).toEqual({ a: 2 });
});

test("a station's own checkpoint key identifies the call, and accept decides what is kept", async () => {
  agent.enqueue(success({ bad: true }), success({ good: true }));
  const accept = (o: unknown) => ((o as { good?: boolean }).good ? o : undefined);
  const ck = { key: "orders/o/package/p/calls/k.json", accept };
  // Not acceptable: not kept, so the retry pays for a new answer.
  await runAgent(agentDeps(), { ...REQ, checkpoint: ck });
  expect(await blobs.head(ck.key)).toBeNull();
  await runAgent(agentDeps(), { ...REQ, checkpoint: ck });
  // Kept: reused even though the prompt changed (the station's key names the call).
  expect(await runAgent(agentDeps(), { ...REQ, prompt: "other", checkpoint: ck })).toMatchObject({ output: { good: true }, reused: true });
  expect(agent.requests).toHaveLength(2);
});

// F8 changed the ending: a Director run that ends out of turns is never retried or repeated; the
// fallback edit makes the piece instead, so the job is done after one paid run.
test("a Director run that ends out of turns is never retried: the fallback makes the piece in the same attempt", async () => {
  await seedMakingOrder(db, blobs, "divine-union");
  agent.otherwise(studioResponder());
  await mineLane({ db, blobs, agent, config }, ORDER_ID, "divine-union");
  agent.requests.length = 0;
  const stop = { outcome: "error_max_turns" as const, output: null, costUsd: 0.4, turns: 6 };
  agent.enqueue(stop, stop, stop);
  const { id } = await enqueue(db, { kind: "direct", subject: P01, idempotencyKey: `direct:${P01}:0`, laneId: "divine-union", maxAttempts: 5 });
  const deps: DirectDeps & Record<string, unknown> = { db, blobs, agent, config, messenger };
  const ctx = { deps, inflight: new Map(), running: new Map(), shuttingDown: false, alerter: { alert: async () => true } } as unknown as Ctx;
  await runOne(ctx, directSpec);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect([job?.status, job?.attempts]).toEqual(["done", 1]);
  expect(agent.requests.filter((r) => r.purpose === "direct")).toHaveLength(1);
  const [row] = await db.select().from(edls).where(eq(edls.pieceId, P01));
  expect(row?.madeBy).toBe("fallback");
  expect(row?.warnings.some((w) => w.startsWith("the Director stopped before it finished"))).toBe(true);
});

test("an error during execution is still retried as usual", async () => {
  const err = new Error("boom");
  expect(isNoRetry(err)).toBe(false);
  const { stopped } = await import("../../shared/agent.ts");
  expect(isNoRetry(stopped(new Error("x"), { outcome: "error_during_execution" }))).toBe(false);
  expect(isNoRetry(stopped(new Error("x"), { outcome: "error_max_budget_usd" }))).toBe(true);
  expect(isNoRetry(new Error("wrapped", { cause: stopped(new Error("x"), { outcome: "error_max_turns" }) }))).toBe(true);
});

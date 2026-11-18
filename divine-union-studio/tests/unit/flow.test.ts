// The order flow (stations/10-plan/flow.ts): unregistered steps pass
// through, direct and enhance start together, render_master waits for both,
// and the driver waits on its children through pending_children.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs } from "../../shared/db/schema.ts";
import { claim, complete, enqueue, getJob, waitForChildren } from "../../shared/jobs.ts";
import { ORDER_GROUPS, ORDER_STEPS, PIECE_GROUPS, PIECE_STEPS, StepRegistry, advance, type StepCtx, type StepDef } from "../../stations/10-plan/flow.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => void (await db.delete(jobs)));

const LEASE = 60_000;

/** A step whose job is done when its job row is done. */
const jobStep = (kind: "cut" | "transcribe" | "story_brain", key: string): StepDef => ({
  kind,
  enqueue: async (s) => [{ kind, subject: s.pieceId ?? s.orderId, idempotencyKey: key }],
  done: async () => {
    const [row] = await db.select().from(jobs).where(eq(jobs.idempotencyKey, key));
    return row?.status === "done";
  },
});

async function driver(): Promise<{ s: StepCtx; id: string }> {
  await enqueue(db, { kind: "lessons", subject: "piece-1", idempotencyKey: "driver" });
  const job = await claim(db, { kinds: ["lessons"], leaseMs: LEASE });
  if (!job) throw new Error("no driver");
  return { id: job.id, s: { ctx: { deps: { db } } as unknown as Ctx, orderId: "order-1", pieceId: "piece-1", driverJobId: job.id } };
}

test("the step lists are the plan's, and every step is in exactly one group", () => {
  expect(ORDER_STEPS).toEqual(["normalize", "transcribe", "analyze", "sync", "plan"]);
  expect(PIECE_GROUPS.flat()).toEqual([...PIECE_STEPS]);
  expect(ORDER_GROUPS.flat()).toEqual([...ORDER_STEPS]);
  expect(PIECE_GROUPS[1]).toEqual(["direct", "enhance"]);
});

test("unregistered steps pass through with one line each", async () => {
  const { s } = await driver();
  const lines: string[] = [];
  expect(await advance(new StepRegistry(), PIECE_GROUPS, s, { log: (l) => lines.push(l) })).toEqual({ state: "finished" });
  expect(lines).toEqual(PIECE_STEPS.map((step) => `step ${step} not built, skipped`));
});

test("direct and enhance start together; render_master waits for both; the driver waits on its children", async () => {
  const registry = new StepRegistry();
  registry.register("direct", jobStep("story_brain", "direct:1"));
  registry.register("enhance", jobStep("transcribe", "enhance:1"));
  registry.register("render_master", jobStep("cut", "render:1"));
  const { s, id } = await driver();
  const quiet = { log: () => {} };

  expect(await advance(registry, PIECE_GROUPS, s, quiet)).toEqual({ state: "children", at: "direct", created: 2 });
  expect((await db.select().from(jobs).where(eq(jobs.parentId, id))).map((j) => j.idempotencyKey).sort()).toEqual(["direct:1", "enhance:1"]);
  expect((await getJob(db, id))?.pendingChildren).toBe(2);
  const held = await getJob(db, id);
  if (!held) throw new Error("driver vanished");
  await waitForChildren(db, held);

  // One child done: the driver is still not claimable.
  const direct = await claim(db, { kinds: ["story_brain"], leaseMs: LEASE });
  await complete(db, direct!);
  expect(await claim(db, { kinds: ["lessons"], leaseMs: LEASE })).toBeNull();
  // Run again before the second is done (a stray pass): nothing new starts, it waits.
  expect(await advance(registry, PIECE_GROUPS, { ...s, driverJobId: null }, quiet)).toEqual({ state: "waiting", at: "enhance" });

  const enhance = await claim(db, { kinds: ["transcribe"], leaseMs: LEASE });
  await complete(db, enhance!);
  const again = await claim(db, { kinds: ["lessons"], leaseMs: LEASE });
  expect(again?.id).toBe(id);

  // Both done: render_master starts, under the same driver.
  expect(await advance(registry, PIECE_GROUPS, s, quiet)).toEqual({ state: "children", at: "render_master", created: 1 });
  const [render] = await db.select().from(jobs).where(eq(jobs.idempotencyKey, "render:1"));
  expect(render?.parentId).toBe(id);
});

test("a step that can't finish fails the walk with its reason", async () => {
  const registry = new StepRegistry();
  registry.register("transcribe", { kind: "transcribe", enqueue: async () => [], done: async () => false, failed: async () => "video 2 failed to transcribe" });
  const { s } = await driver();
  expect(await advance(registry, ORDER_GROUPS, s, { log: () => {} })).toEqual({ state: "failed", at: "transcribe", error: "video 2 failed to transcribe" });
});

test("a step whose jobs are made elsewhere makes the driver look again; a step registers once", async () => {
  const registry = new StepRegistry();
  registry.register("transcribe", { kind: "transcribe", enqueue: async () => [], done: async () => false });
  const { s } = await driver();
  expect(await advance(registry, ORDER_GROUPS, s, { log: () => {} })).toEqual({ state: "waiting", at: "transcribe" });
  expect(() => registry.register("transcribe", jobStep("transcribe", "x"))).toThrow("step transcribe is already registered");
});

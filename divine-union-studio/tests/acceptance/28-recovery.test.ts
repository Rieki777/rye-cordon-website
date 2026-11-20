// QA B3 (fix-flow, 2026-11-19): what Rye can do after a failure, beside
// QA's 27. /retry order N brings a failed order back from its failed step;
// a failed piece leaves the order ready with problems (the card and a
// message say which and why); /retry piece N n and the review room's
// retryPiece re-walk it from its failed step, reusing the dead job's key;
// killFailedPiece drops it and the order can finish.
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { jobs, orders, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { killFailedPiece, pieceProblems, plainReason, problemsMessage, retryOrder, retryPiece, roomPieceRetry } from "../../stations/10-plan/recovery.ts";
import { renderPieceKey } from "../../stations/14-render/station.ts";
import { BUDGET_STOP_NOTE } from "../../shared/status.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

async function spin(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    try {
      await t.app.drain(200);
    } catch {
      /* busy */
    }
    await t.db.update(jobs).set({ runAfter: new Date(0) }).where(inArray(jobs.status, ["queued", "failed"]));
  }
}

/** Two shorts approved at G0, then mining dies on every attempt. */
async function twoFailedPieces(): Promise<number> {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts", videos: [1] }])),
    success({ pieces: [modelPiece({ intent: "One", length_sec: { min: 3, max: 30 } }), modelPiece({ intent: "Two", length_sec: { min: 3, max: 30 } })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:a`));
  t.agent.otherwise(() => {
    throw new Error("Claude API overloaded");
  });
  await spin();
  return seq;
}

describe("plain words", () => {
  test("the reason without its stage prefix, the piece by its code", () => {
    expect(plainReason("mining failed: Claude API overloaded\nstack")).toBe("Claude API overloaded");
    expect(plainReason("render_master stopped: ffmpeg exited 1")).toBe("ffmpeg exited 1");
    const ps = pieceProblems([{ id: "O-p02a", n: 2, status: "failed", failedStage: "mine", lastError: "mining failed: Claude API overloaded" }, { id: "O-p01", n: 1, status: "in_review", failedStage: null, lastError: null }]);
    expect(ps).toEqual([{ pieceId: "O-p02a", code: "2a", step: "mine", text: "Piece 2a failed at finding its moments: Claude API overloaded." }]);
    const msg = problemsMessage(7, ps, 1);
    expect(msg).toContain("Order 7 is ready with problems: 1 piece failed, 1 ready to review.");
    expect(msg).toContain("/retry order 7");
    expect(msg).not.toMatch(/—/);
  });
});

describe("a failed piece", () => {
  test("the order is ready with problems: in review, and Rye is told which pieces failed and why, once", async () => {
    const seq = await twoFailedPieces();
    const [o] = await t.db.select().from(orders).where(eq(orders.id, ORDER_ID));
    expect(o!.status).toBe("in_review");
    const told = t.messenger.texts().filter((s) => s.startsWith(`Order ${seq} is ready with problems`));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("Piece 1 failed at finding its moments: Claude API overloaded.");
    expect(told[0]).toContain(`/retry order ${seq}`);
    // The order card says it too (pinged when the piece failed).
    const card = [...t.messenger.cards(), ...t.messenger.edits].map((c) => c.text).filter((x) => x.startsWith(`Order ${seq}:`)).at(-1);
    expect(card).toContain("Piece 2 failed at finding its moments");
    await t.app.handle(command("order", String(seq)));
    expect(t.messenger.texts().at(-1)).toContain("Piece 1 failed at finding its moments");
  });

  test("/retry piece N n re-walks it from mine on the dead job's own key; the order goes back to producing", async () => {
    const seq = await twoFailedPieces();
    const [dead] = await t.db.select().from(jobs).where(eq(jobs.kind, "mine"));
    expect(dead!.status).toBe("dead");
    t.agent.otherwise(() => null);
    await t.app.handle(command("retry", `piece ${seq} 1`));
    expect(t.messenger.texts().at(-1)).toBe(`Retrying piece 1 of order ${seq} from finding its moments.`);
    const [p1] = await t.db.select().from(pieces).where(eq(pieces.id, `${ORDER_ID}-p01`));
    expect(p1).toMatchObject({ status: "making", step: "mine", failedStage: null });
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("producing");
    const mine = await t.db.select().from(jobs).where(eq(jobs.kind, "mine"));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: dead!.id, idempotencyKey: dead!.idempotencyKey, status: "queued", attempts: 0 });
  });

  test("the review room's Kill drops a failed piece with its why; once every piece is decided the order is done", async () => {
    const seq = await twoFailedPieces();
    expect((await retryPiece(t.db, `${ORDER_ID}-p01`)).ok).toBe(true);
    // Back to failed for this case: kill both.
    await t.db.update(pieces).set({ status: "failed" }).where(eq(pieces.id, `${ORDER_ID}-p01`));
    expect(await killFailedPiece(t.db, `${ORDER_ID}-p01`, "Not worth it")).toMatchObject({ ok: true, status: "killed" });
    expect(await killFailedPiece(t.db, `${ORDER_ID}-p01`)).toMatchObject({ ok: false, reason: "not_failed", status: "killed" });
    expect(await killFailedPiece(t.db, `${ORDER_ID}-p02`)).toMatchObject({ ok: true });
    await t.db.update(orders).set({ status: "in_review" }).where(eq(orders.id, ORDER_ID));
    await spin(3);
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("done");
    expect(t.messenger.texts()).toContain(`Order ${seq} is done: nothing left to make.`);
  });

  test("the review room's Retry (roomPieceRetry, wired in app/main.ts) retries it, and says why when it can't", async () => {
    await twoFailedPieces();
    t.agent.otherwise(() => null);
    expect(await roomPieceRetry.retryPiece(t.db, `${ORDER_ID}-p01`)).toEqual({ ok: true });
    expect(await roomPieceRetry.retryPiece(t.db, `${ORDER_ID}-p01`)).toEqual({ ok: false, why: "This piece is making now, so there is nothing to retry." });
    expect(await roomPieceRetry.retryPiece(t.db, "nope")).toEqual({ ok: false, why: "That piece is gone." });
  });

  test("/retry order N with only failed pieces retries all of them", async () => {
    const seq = await twoFailedPieces();
    t.agent.otherwise(() => null);
    await t.app.handle(command("retry", `order ${seq}`));
    expect(t.messenger.texts().at(-1)).toBe(`Retrying 2 failed pieces of order ${seq}.`);
    expect((await t.db.select().from(pieces).where(eq(pieces.orderId, ORDER_ID))).map((p) => p.status)).toEqual(["making", "making"]);
  });
});

describe("a piece whose render failed", () => {
  test("retryPiece runs its finished render job again, so the failed rows are planned again", async () => {
    await seedOrder(t.db, t.blobs, { status: "in_review" });
    const id = `${ORDER_ID}-p01`;
    await t.db.insert(pieces).values({ id, orderId: ORDER_ID, n: 1, lane: "divine-union", series: null, format: "short", status: "failed", step: "render_master", spec: {}, planVersion: 1, edlVersion: 1, failedStage: "render_master", lastError: "render of 9x16-full-h1 failed: ffmpeg exited 1" });
    const key = renderPieceKey(id, 1, "master");
    await t.db.insert(jobs).values({ id: "01JRENDERJOB00000000000001", kind: "render_piece", subject: id, idempotencyKey: key, status: "done", payload: {}, priority: 0, maxAttempts: 5, attempts: 1, runAfter: new Date(), parentId: null });
    expect(await retryPiece(t.db, id)).toMatchObject({ ok: true, status: "making", from: "render_master", revived: 1 });
    expect((await t.db.select().from(jobs).where(eq(jobs.idempotencyKey, key)))[0]).toMatchObject({ status: "queued", attempts: 0 });
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("producing");
  });
});

describe("an order Rye stopped at its budget (Stop here)", () => {
  async function stoppedOrder(): Promise<number> {
    const { seq } = await seedOrder(t.db, t.blobs, { status: "in_review" });
    await t.db.update(orders).set({ budgetUsd: 4, budgetHold: "stopped", planVersion: 1 }).where(eq(orders.id, ORDER_ID));
    const row = (n: number, status: "failed" | "killed" | "in_review", lastError: string | null) => ({ id: `${ORDER_ID}-p0${n}`, orderId: ORDER_ID, n, lane: "divine-union", series: null, format: "short" as const, status, step: "direct", spec: {}, planVersion: 1, lastError, failedStage: status === "failed" ? "direct" : null });
    await t.db.insert(pieces).values([row(1, "killed", BUDGET_STOP_NOTE), row(2, "in_review", null), row(3, "killed", null)]);
    return seq;
  }

  test("nothing is retried; /retry piece says why", async () => {
    const seq = await stoppedOrder();
    await t.db.update(pieces).set({ status: "failed", lastError: "the Director failed: x" }).where(eq(pieces.id, `${ORDER_ID}-p03`));
    expect(await retryPiece(t.db, `${ORDER_ID}-p03`)).toMatchObject({ ok: false, reason: "budget_stopped" });
    expect(await retryOrder(t.db, ORDER_ID)).toMatchObject({ ok: false, reason: "budget_stopped" });
    await t.app.handle(command("retry", `piece ${seq} 3`));
    expect(t.messenger.texts().at(-1)).toBe(`Order ${seq} was stopped at its budget, so nothing in it is retried. /retry order ${seq} asks you for a new budget.`);
    expect((await t.db.select().from(pieces).where(eq(pieces.id, `${ORDER_ID}-p03`)))[0]?.status).toBe("failed");
  });

  test("/retry order N asks for a new budget on the same order_budget card; the pieces Stop here killed wait on it", async () => {
    const seq = await stoppedOrder();
    await t.app.handle(command("retry", `order ${seq}`));
    const card = t.messenger.sent.find((c) => c.text.startsWith(`Order ${seq} paused at its budget`));
    expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual([expect.stringMatching(/^Raise to \$\d+$/), "Stop here"]);
    expect(t.messenger.texts().at(-1)).toBe(`Order ${seq} was stopped at its budget. Nothing is retried until you raise it: the budget card is above.`);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, ORDER_ID));
    expect(o).toMatchObject({ budgetHold: "held", status: "producing" });
    const ps = await t.db.select().from(pieces).where(eq(pieces.orderId, ORDER_ID));
    // Only the piece Stop here killed comes back; one Rye killed himself stays killed.
    expect(ps.map((p) => [p.n, p.status]).sort()).toEqual([
      [1, "making"],
      [2, "in_review"],
      [3, "killed"],
    ]);
    const gate = await latestGate(t.db, `budget:${ORDER_ID}`);
    expect(gate).toMatchObject({ kind: "order_budget", status: "open" });
    // Raise on that card: the budget goes up and the order spends again.
    await t.app.handle(button(`g:${gate!.id}:a`));
    expect(await t.db.select({ hold: orders.budgetHold }).from(orders).where(eq(orders.id, ORDER_ID))).toEqual([{ hold: null }]);
  });
});

describe("a failed order", () => {
  test("/retry order N after a planning failure goes back and plans", async () => {
    const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted" });
    t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }])), success({ pieces: [], shoot_list: [], questions: [], deferred: [] }), success({ pieces: [], shoot_list: [], questions: [], deferred: [] }));
    await t.app.drain();
    expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "failed", failedStage: "plan" });
    t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }])), success({ pieces: [modelPiece()], shoot_list: [], questions: [], deferred: [] }));
    await t.app.handle(command("retry", `order ${seq}`));
    expect(t.messenger.texts().at(-1)).toBe(`Retrying order ${seq} from planning. What is done stays done.`);
    await spin(3);
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
  });

  test("a plan job that died: the retry plans with a fresh job under a new key, never the dead one again", async () => {
    const { seq } = await seedOrder(t.db, t.blobs, { status: "understanding" });
    await t.db.insert(jobs).values({ id: "01JPLANJOBDEAD000000000001", kind: "order_plan", subject: ORDER_ID, idempotencyKey: `order_plan:${ORDER_ID}:0`, status: "dead", payload: {}, priority: 0, maxAttempts: 5, attempts: 5, runAfter: new Date(), lastError: "Claude API overloaded", finishedAt: new Date(), parentId: null });
    await t.db.update(orders).set({ status: "failed", failedStage: "plan", lastError: "the plan job died after 5 tries: Claude API overloaded" }).where(eq(orders.id, ORDER_ID));
    t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }])), success({ pieces: [modelPiece()], shoot_list: [], questions: [], deferred: [] }));
    await t.app.handle(command("retry", `order ${seq}`));
    await spin(3);
    expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
    const plans = (await t.db.select().from(jobs).where(eq(jobs.kind, "order_plan"))).map((j) => [j.idempotencyKey, j.status]).sort();
    expect(plans).toEqual([
      [`order_plan:${ORDER_ID}:0`, "dead"],
      [`order_plan:${ORDER_ID}:1`, "done"],
    ]);
  });

  test("an order that isn't failed has nothing to retry", async () => {
    const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted" });
    expect(await retryOrder(t.db, ORDER_ID)).toMatchObject({ ok: false, reason: "not_failed", status: "submitted" });
    await t.app.handle(command("retry", `order ${seq}`));
    expect(t.messenger.texts().at(-1)).toBe(`Order ${seq} is submitted, with nothing failed to retry.`);
    await t.app.handle(command("retry", "order 999"));
    expect(t.messenger.texts().at(-1)).toBe("Usage: /retry order 14");
  });
});

// QA M7 (part): the board says why a piece isn't in the batch, in plain
// words; a failed piece says what happened and gets Retry and Kill. Retry
// goes through the PieceRetry seam (fix-flow wires its retry function there
// at merge); Kill goes through decideGate like every other decision.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { feedbackEvents, gates, pieces } from "../../shared/db/schema.ts";
import { orderCard } from "../../stations/05-review/order-card.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>> | null = null;
let order: Awaited<ReturnType<typeof seedReviewOrder>>;
const retried: string[] = [];

beforeEach(async () => {
  t = await makeTestApp();
  retried.length = 0;
  order = await seedReviewOrder(t.db, t.review, [{}, { qc: "flagged" }, { format: "longform" }, { kayfabe: ["health claim: cures colds"] }, {}]);
  // The fifth stopped at its render.
  await t.db
    .update(pieces)
    .set({ status: "failed", failedStage: "render", lastError: "This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s" })
    .where(eq(pieces.id, order.pieceIds[4]!));
});
afterEach(async () => {
  await web?.stop();
  web = null;
  await t.cleanup();
});

async function room(wired: boolean): Promise<Browser> {
  if (wired) t.app.ctx.deps.pieceRetry = { retryPiece: async (_db, id) => (retried.push(id), { ok: true }) };
  web = await startWeb(t);
  return signIn(t, web.base);
}
const body = async (r: Response) => (await r.json()) as Record<string, any>;

test("each piece left out of the batch says why, in plain words", async () => {
  const api = await room(false);
  const b = await body(await api(`/api/orders/${order.orderId}/review`));
  expect(b.pieces.map((p: { holdBack: string | null }) => p.holdBack)).toEqual([
    null,
    "Quality check: it's too loud.",
    "Long-form takes its own Approve.",
    "Kayfabe flag: health claim: cures colds.",
    null,
  ]);
  // The batch's refusal names the reason too.
  const g = order.gates[1]!;
  const res = await api("/api/gates/batch", { body: { orderId: order.orderId, items: [{ gateId: g.id, version: g.version }], count: 1 } });
  expect([res.status, (await body(res)).error]).toEqual([400, "Piece 2 can't go in the batch: quality check: it's too loud. Reload and try again."]);
});

test("a failed piece says what happened and what to do, with the technical line as the detail", async () => {
  const api = await room(false);
  const b = await body(await api(`/api/orders/${order.orderId}/review`));
  const failed = b.pieces[4];
  expect(failed.canRetry).toBe(true);
  expect(failed.failure).toEqual({
    text: "This piece stopped at the render step: the edit didn't pass its checks: a caption isn't on screen long enough to read. Tap Retry, or Kill it.",
    detail: "This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s",
  });
  expect(b.counts).toMatchObject({ failed: 1, making: 0 });
});

test("Retry goes through the seam; unwired, it says so and what to do instead", async () => {
  const off = await room(false);
  const id = order.pieceIds[4]!;
  const none = await off(`/api/pieces/${id}/retry`, { body: {} });
  expect([none.status, (await body(none)).error]).toEqual([501, "Retry isn't switched on yet. Kill the piece, or leave it and ask Claude Code to retry it."]);
  await web!.stop();
  const api = await room(true);
  const res = await api(`/api/pieces/${id}/retry`, { body: {} });
  expect(res.status).toBe(200);
  expect(retried).toEqual([id]);
  // Only a failed piece can be retried.
  expect((await api(`/api/pieces/${order.pieceIds[0]}/retry`, { body: {} })).status).toBe(409);
});

test("Kill on a failed piece goes through decideGate, with its why", async () => {
  const api = await room(false);
  const id = order.pieceIds[4]!;
  const res = await api(`/api/pieces/${id}/kill`, { body: { note: "Not worth another try" } });
  expect(res.status).toBe(200);
  expect((await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]!.status).toBe("killed");
  const [gate] = await t.db.select().from(gates).where(eq(gates.subjectRef, id));
  expect(gate).toMatchObject({ status: "killed", decidedVia: "web", decisionNote: "Not worth another try" });
  expect((await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${id}`))).map((e) => e.text)).toContain("Not worth another try");
  expect((await api(`/api/pieces/${order.pieceIds[0]}/kill`, { body: {} })).status).toBe(409);
});

test("the order card counts it as failed, never still making, and says what to do", async () => {
  const r = await orderReview(t.db, t.review, order.orderId);
  const text = orderCard(r!, "https://studio.test").text;
  expect(text.split("\n")[0]).toBe(`Order ${order.seq}: 4 pieces ready, 2 passed QC, 2 flagged. 1 failed: tap Retry in the review room, or /retry order ${order.seq}.`);
  expect(text).not.toContain("still making");
});

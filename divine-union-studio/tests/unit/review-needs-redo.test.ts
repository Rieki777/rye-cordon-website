// QA M3: a piece in review with no finished master render (its edit failed
// Check, so it was never rendered) can't be approved: the room offers Redo
// or Kill only and says why in plain words, the server refuses an Approve in
// the decide route and the batch, and the order card doesn't count it ready.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { pieces } from "../../shared/db/schema.ts";
import { orderCard } from "../../stations/05-review/order-card.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { fixtureMaterials, seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
let order: Awaited<ReturnType<typeof seedReviewOrder>>;
const NOTICE = "This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s";

beforeEach(async () => {
  t = await makeTestApp();
  web = await startWeb(t);
  order = await seedReviewOrder(t.db, t.review, [{}, {}]);
  const id = order.pieceIds[1]!;
  t.review.set(id, { ...fixtureMaterials(id), master: null, hooks: [], qc: null, critic: null, notices: [NOTICE] });
  api = await signIn(t, web.base);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const body = async (r: Response) => (await r.json()) as Record<string, any>;

test("the room says the piece needs a Redo, in plain words, with the technical line as the detail", async () => {
  const b = await body(await api(`/api/orders/${order.orderId}/review`));
  const [ok, broken] = b.pieces;
  expect([ok.approvable, ok.blocked]).toEqual([true, null]);
  expect(broken.approvable).toBe(false);
  expect(broken.blocked).toEqual({
    title: "Needs a Redo: the edit didn't pass its checks",
    text: "The edit didn't pass its checks: a caption isn't on screen long enough to read. Tap Redo with a note, or Kill it.",
    detail: NOTICE,
  });
  expect(broken.batchable).toBe(false);
  expect(b.counts).toMatchObject({ ready: 1, needsRedo: 1 });
  expect(b.batch.items.map((i: { pieceId: string }) => i.pieceId)).toEqual([order.pieceIds[0]]);
});

test("the decide route refuses an Approve, and Redo and Kill still work", async () => {
  const g = order.gates[1]!;
  const res = await api(`/api/gates/${g.id}/decide`, { body: { decision: "approve", version: g.version } });
  expect(res.status).toBe(409);
  expect(await body(res)).toMatchObject({ code: "needs_redo", error: "This piece has no video to approve yet: the edit didn't pass its checks. Tap Redo with a note, or Kill it." });
  expect((await t.db.select().from(pieces).where(eq(pieces.id, order.pieceIds[1]!)))[0]!.status).toBe("in_review");
  const redo = await api(`/api/gates/${g.id}/decide`, { body: { decision: "redo", version: g.version, note: "keep the captions up longer" } });
  expect(redo.status).toBe(200);
});

test("the batch refuses it too", async () => {
  const g = order.gates[1]!;
  const res = await api("/api/gates/batch", { body: { orderId: order.orderId, items: [{ gateId: g.id, version: g.version }], count: 1 } });
  expect(res.status).toBe(400);
  expect((await body(res)).code).toBe("not_batchable");
});

test("the order card doesn't count it ready, and says what it needs", async () => {
  const r = await orderReview(t.db, t.review, order.orderId);
  const card = orderCard(r!, "https://studio.test");
  expect(card.text.split("\n")[0]).toBe(`Order ${order.seq}: 1 piece ready, 1 passed QC, 0 flagged. 1 needs a Redo: its edit didn't pass its checks.`);
});

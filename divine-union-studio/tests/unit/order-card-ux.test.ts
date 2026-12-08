// The order card as Rye reads it (QA and the steelman, 2026-11-19): once a
// piece is approved, the card says how to get its files.
import { afterEach, beforeEach, expect, test } from "vitest";
import { decideGate } from "../../shared/gates.ts";
import { DOWNLOAD_LINE, orderCard } from "../../stations/05-review/order-card.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedReviewOrder } from "../helpers/review.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("an approved piece's card line says where its files are", async () => {
  const { orderId, seq, gates } = await seedReviewOrder(t.db, t.review, [{}, {}]);
  const before = orderCard((await orderReview(t.db, t.review, orderId))!, "https://studio.test");
  expect(before.text).not.toContain(DOWNLOAD_LINE);
  expect((await decideGate(t.db, gates[0]!.id, "approve", null, "rye", "web", gates[0]!.version)).ok).toBe(true);
  const after = orderCard((await orderReview(t.db, t.review, orderId))!, "https://studio.test");
  expect(after.text).toBe(`Order ${seq}: 1 piece ready, 1 passed QC, 0 flagged.\nSo far: 1 approved. ${DOWNLOAD_LINE}`);
  expect(DOWNLOAD_LINE).toBe("Get the files: Open review room, then Package and download.");
  expect((await decideGate(t.db, gates[1]!.id, "approve", null, "rye", "web", gates[1]!.version)).ok).toBe(true);
  const done = orderCard((await orderReview(t.db, t.review, orderId))!, "https://studio.test");
  expect(done.text).toBe(`Order ${seq}: every piece decided. 2 approved. ${DOWNLOAD_LINE}`);
});

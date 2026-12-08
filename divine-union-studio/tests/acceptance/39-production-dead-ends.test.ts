// E2E audit (2026-12-05, docs/research/2026-12-05/e2e-sheet.md): where an
// order reaches Rye in a state his answers can't fix, or tells him something
// that isn't so. Each was test.fails until its sheet item was fixed.
import { and, eq, notInArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { orderAdvanceSpec } from "../../app/order-jobs.ts";
import { buildOrderSheet } from "../../stations/10-plan/plan.ts";
import { jobs } from "../../shared/db/schema.ts";
import type { Job } from "../../shared/jobs.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb } from "../helpers/web.ts";

const RECURRING = ["db_backup", "numbers_digest", "multipart_sweep", "post_today"];

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

async function settle(passes = 4): Promise<void> {
  for (let i = 0; i < passes; i++) {
    await t.app.drain();
    await t.db
      .update(jobs)
      .set({ runAfter: new Date(0) })
      .where(and(eq(jobs.status, "queued"), notInArray(jobs.kind, RECURRING)));
  }
}

// F2 (sheet): the planner may ask for 30 to 45 s shorts from sources whose
// speech runs a few seconds (the Director cuts on word ids only). Nothing at
// plan time compared a piece's length with the speech it can draw on, so every
// Director try and the fallback failed Check C12, render was skipped, and the
// piece reached Rye with no video as "needs a Redo"; a Redo note can't add
// footage. Fixed 2026-12-06: the plan shortens a piece to the speech its videos
// hold and says so on the card (stations/10-plan/plan.ts fitToSpeech), and
// refuses one its videos can't fill at all (speechErrors).
test("F2: a piece its footage can't fill is caught before Rye is asked to fix it", async () => {
  // Each source is one 12-word sentence, about 5 s of speech.
  await seedOrder(t.db, t.blobs, { status: "submitted", briefText: "Two aura tax shorts from this clip." });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts", videos: [1, 2] }])),
    success({ pieces: [modelPiece({ intent: "The aura tax" }), modelPiece({ intent: "The receipt" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(1);
  const card = t.messenger.sent.find((m) => /^Order \d+ plan: /.test(m.text))?.text ?? "";
  expect(card).toMatch(/footage|speech|too short|only \d+ s/i);
  expect(card).toContain("Shorter than asked: piece 1 is 3 to 9 s, since its videos hold about 5 s of speech.");
  // The plan now asks for a length the speech can fill.
  const plan = (await buildOrderSheet(t.db, t.blobs, ORDER_ID)).plan!;
  expect(plan.pieces.map((p) => p.length_sec)).toEqual([
    { min: 3, max: 9 },
    { min: 3, max: 9 },
  ]);
});

// F3 (sheet): the order driver's done line counted only live pieces
// (app/order-jobs.ts), so an order where Rye killed a piece ended with
// "every piece approved". Fixed 2026-12-06: it says how many of each.
test("F3: the done message after a Kill doesn't say every piece was approved", async () => {
  const web = await startWeb(t);
  try {
    const { orderId, seq } = await seedReviewOrder(t.db, t.review, [{ title: "Keep" }, { title: "Cut" }], "divine-union");
    const api = await signIn(t, web.base, String(seq));
    const room = (await (await api(`/api/orders/${orderId}/review`)).json()) as { pieces: { gate: { id: string; version: number } }[] };
    const [one, two] = room.pieces;
    await api(`/api/gates/${one!.gate.id}/decide`, { body: { decision: "approve", version: one!.gate.version } });
    await api(`/api/gates/${two!.gate.id}/decide`, { body: { decision: "kill", version: two!.gate.version, note: "Off brand." } });
    await orderAdvanceSpec.run(t.app.ctx, { subject: orderId } as Job, new AbortController().signal);
    const done = t.messenger.texts().find((s) => s.startsWith(`Order ${seq} is done`));
    expect(done).toBeDefined();
    expect(done).not.toContain("every piece approved");
  } finally {
    await web.stop();
  }
});

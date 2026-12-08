// M1 acceptance test 23 (docs/plans/m1-drop-and-uplevel.md, package 1.7):
// an order's pieces in the review room. Rye approves one with a hook pick
// and an edited title, Redoes one with a note pinned to a frame (it comes
// back as EDL v2 through the fakes), kills one and says why, and batch
// approves the rest that passed QC; the long-form needs its own Approve.
// Every note is a feedback_events row with lane, stage, platform and target,
// and the order's one Telegram card follows along.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { orderAdvanceSpec } from "../../app/order-jobs.ts";
import { feedbackEvents, gates, orders, pieces } from "../../shared/db/schema.ts";
import type { Job } from "../../shared/jobs.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { FPS, fakeRevise, seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb, type Browser } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
let api: Browser;
beforeEach(async () => {
  t = await makeTestApp();
  web = await startWeb(t);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const json = async (r: Response) => {
  if (r.status !== 200) throw new Error(`${r.url} answered ${r.status}: ${await r.text()}`);
  return (await r.json()) as Record<string, any>;
};
const statuses = async (ids: string[]) => Promise.all(ids.map(async (id) => (await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]!.status));

test("approve with a hook pick, Redo with a frame note back as v2, kill with why, batch the rest", async () => {
  const { orderId, seq, pieceIds } = await seedReviewOrder(t.db, t.review, [
    { title: "The rain hook" },
    { title: "Too slow" },
    { title: "Off lane", critic: "passed" },
    { title: "Short four" },
    { title: "Short five" },
    { title: "The long one", format: "longform" },
  ]);
  await t.app.drain();
  expect(t.messenger.cards()).toHaveLength(1);
  expect(t.messenger.cards()[0]!.text).toBe(`Order ${seq}: 6 pieces ready, 6 passed QC, 0 flagged.`);

  api = await signIn(t, web.base, String(seq));
  const room = await json(await api(`/api/orders/${orderId}/review`));
  const [one, two, three] = room.pieces;

  // 1. Approve with hook B and an edited TikTok title.
  const pkg = one.platforms.find((p: { platform: string }) => p.platform === "tiktok").packageId;
  await json(
    await api(`/api/gates/${one.gate.id}/decide`, {
      body: { decision: "approve", version: one.gate.version, choice: { hook: "h2", edits: { [pkg]: { title: "Rain first, then seeds" } } } },
    }),
  );

  // 2. Redo with a note pinned to frame 412 of the master.
  const pin = await json(
    await api(`/api/pieces/${two.id}/notes`, { body: { edlVersion: 1, renderId: two.master.renderId, frameIn: 412, fps: FPS, text: "the pause drags here" } }),
  );
  await json(await api(`/api/gates/${two.gate.id}/decide`, { body: { decision: "redo", version: two.gate.version, note: "Tighter overall", pins: [pin.note.id] } }));
  const [redone] = await t.db.select().from(pieces).where(eq(pieces.id, two.id));
  expect(redone).toMatchObject({ status: "redo", redoCount: 1, redoNote: "Tighter overall\nAt 0:13.7 (frame 412): the pause drags here" });
  const fresh = await fakeRevise(t.db, two.id);
  const back = await json(await api(`/api/pieces/${two.id}`));
  expect(back.piece).toMatchObject({ edlVersion: 2, status: "in_review", gate: { id: fresh.id, status: "open" } });
  expect(back.piece.master.renderId).toBe(`${two.id}-master-v2`);
  expect(back.history.map((g: { status: string }) => g.status)).toEqual(["redo", "open"]);

  // 3. Kill, then why.
  const killed = await json(await api(`/api/gates/${three.gate.id}/decide`, { body: { decision: "kill", version: three.gate.version } }));
  await json(await api(`/api/gates/${three.gate.id}/decide`, { body: { decision: "kill", version: killed.gate.version, note: "Off lane for SEEDS" } }));

  // 4. Batch the rest: the board's set is the shorts that passed, the long-form left out.
  const board = await json(await api(`/api/orders/${orderId}/review`));
  expect(board.batch.items.map((i: { pieceId: string }) => i.pieceId)).toEqual([two.id, pieceIds[3], pieceIds[4]]);
  const batch = await json(await api("/api/gates/batch", { body: { orderId, items: board.batch.items.map(({ gateId, version }: { gateId: string; version: number }) => ({ gateId, version })), count: 3 } }));
  // Decided in gate order: v2's gate is the newest.
  expect(batch).toMatchObject({ decided: [pieceIds[3], pieceIds[4], two.id], skipped: [] });
  expect(await statuses(pieceIds)).toEqual(["approved", "approved", "killed", "approved", "approved", "in_review"]);

  // The batch wrote one gate decision per piece, in one transaction.
  const batchGates = await t.db.select().from(gates).where(eq(gates.status, "approved"));
  const batched = batchGates.filter((g) => [fresh.id, ...[3, 4].map((i) => room.pieces[i].gate.id)].includes(g.id));
  expect(batched).toHaveLength(3);
  expect(new Set(batched.map((g) => g.decidedAt?.getTime())).size).toBe(1);

  // The long-form needs its own Approve.
  const long = board.pieces[5];
  await json(await api(`/api/gates/${long.gate.id}/decide`, { body: { decision: "approve", version: long.gate.version } }));
  // The order's status is 1.2's order driver's: with every live piece approved, its next run makes it done and says so (F3: the Kill counted).
  await orderAdvanceSpec.run(t.app.ctx, { subject: orderId } as Job, new AbortController().signal);
  const [order] = await t.db.select().from(orders).where(eq(orders.id, orderId));
  expect(order?.status).toBe("done");
  expect(t.messenger.texts()).toContain(`Order ${seq} is done: 5 approved, 1 killed. Get the files: /review ${seq}, then Package and download.`);

  // Every note is a feedback_events row with its lane, stage, platform and target.
  const events = await t.db.select().from(feedbackEvents).orderBy(feedbackEvents.id);
  expect(events.map((e) => [e.lane, e.stage, e.platform, e.target, e.via, e.text])).toEqual([
    // The Approve's package edit is linted and saved before the decision.
    ["regen-civics", "package", "tiktok", `package:${pkg}`, "web", 'Changed the title from "Planting day" to "Rain first, then seeds"'],
    ["regen-civics", "edit", null, `piece:${one.id}`, "web", "Picked hook h2 over h1"],
    ["regen-civics", "edit", null, `piece:${two.id}@f412`, "web", "the pause drags here"],
    ["regen-civics", "edit", null, `piece:${two.id}`, "web", "Tighter overall"],
    ["regen-civics", "critic", null, `piece:${three.id}`, "web", "Killed a piece the critic passed"],
    ["regen-civics", "edit", null, `piece:${three.id}`, "web", "Off lane for SEEDS"],
  ]);
  for (const e of events) expect(e.kind).toBe("taste");

  // One card for the whole order, edited along the way.
  await t.app.drain();
  expect(t.messenger.cards()).toHaveLength(1);
  expect(t.messenger.cards()[0]!.text).toBe(`Order ${seq}: every piece decided. 5 approved, 1 killed. Get the files: Open review room, then Package and download.`);
});

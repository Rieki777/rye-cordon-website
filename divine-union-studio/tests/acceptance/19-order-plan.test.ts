// M1 acceptance test 19 (docs/plans/m1-drop-and-uplevel.md 1.2): a submitted
// order with fake transcripts reaches plan_review on its own, the G0 card goes
// out, Rye taps Edit and replies with a note, plan v2 comes back keeping the
// unchanged piece's number, he approves, and the pieces are queued and walk
// the flow: mining and the Director (WP 1.4) run on the fake studio, every
// later step passes through until its package lands.
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { gates, jobs, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getOrder } from "../../shared/orders.ts";
import { button, text } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { ORDER_ID, modelPiece, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const longform = modelPiece({ format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1, videos: [{ video: 1, hint_lines: [] }, { video: 2, hint_lines: [] }] });

test("a submitted order is planned, edited, approved, and its pieces are queued and made", async () => {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(
    success({ groups: [{ lane: "divine-union", series: null, ask: "a YouTube piece and shorts, with my voice on the long one", videos: [1, 2] }], deferred: [], clarify: [] }),
    success({ pieces: [{ ...longform, adds: { graphics: true, broll: false, voiceover: "Rye", music: false, ai_shots: false } }, modelPiece({ count: 3, intent: "Aura tax shorts" })], shoot_list: [], questions: [], deferred: [] }),
  );

  // Understanding (the seed has the sources normalized, analyzed, synced and transcribed, so 1.3's steps are done), then the plan.
  await t.app.drain();
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 1 });
  const card = t.messenger.sent.find((m) => m.text.startsWith(`Order ${seq} plan: `));
  expect(card?.text).toContain("Not yet: narration in your voice (next build). Piece 1 ships without it.");
  expect(card?.text.split("\n")[0]).toMatch(/: 4 pieces, about (\$\d+|\d+ cents), ready by \d{1,2}:\d\d (am|pm), about \d+ minutes of your review\.$/);
  // The plan step ran as the driver's child, and the driver finished after it.
  const kinds = (await t.db.select().from(jobs).orderBy(asc(jobs.id))).filter((j) => j.kind.startsWith("order_")).map((j) => [j.kind, j.status]);
  expect(kinds).toEqual([
    ["order_advance", "done"],
    ["order_plan", "done"],
  ]);

  // Edit: the force-reply, then Rye's note replans.
  const gate1 = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate1!.id}:r`));
  const prompt = t.messenger.sent.at(-1);
  expect(prompt?.text).toBe(`What should change in order ${seq}'s plan? Send it as your next message.`);
  t.agent.enqueue(success({ pieces: [{ ...longform, keep: 1 }, modelPiece({ count: 2, intent: "Two aura tax shorts" })], shoot_list: [], questions: [], deferred: [] }));
  await t.app.handle(text("Only two shorts.", 50, prompt!.id));
  expect(t.messenger.sent.at(-1)?.text).toBe(`Replanning order ${seq} with that.`);
  await t.app.drain();
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "plan_review", planVersion: 2 });
  const card2 = t.messenger.sent.find((m) => m.text.startsWith(`Order ${seq} new plan: `));
  // F2: the seed's videos hold a few seconds of speech each, so the plan fits each piece to it and says so.
  expect(card2?.text).toContain(" 1  Long-form, 5-14 s, for YouTube: The whole session (videos 1, 2)");
  expect(card2?.text).toContain(" 2  Dropped: ");
  expect(card2?.text).toContain(" 3  2 shorts, 3-9 s, for Shorts, TikTok, Reels: Two aura tax shorts (video 1)");
  expect(card2?.text).toContain("\nShorter than asked: piece 1 is 5 to 14 s, since its videos hold about 9 s of speech.");
  expect(t.agent.requests.at(-1)?.purpose).toBe("order_replan");

  // Approve: pieces queued, then the piece driver walks them through mining, the Director and every step not built yet.
  t.agent.otherwise(studioResponder());
  const gate2 = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate2!.id}:a`));
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "producing" });
  expect((await t.db.select().from(pieces).orderBy(asc(pieces.id))).map((p) => [p.id, p.status])).toEqual([
    [`${ORDER_ID}-p01`, "queued"],
    [`${ORDER_ID}-p02`, "dropped"],
    [`${ORDER_ID}-p03a`, "queued"],
    [`${ORDER_ID}-p03b`, "queued"],
  ]);
  await t.app.drain();
  const made = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  // M1 1.7: the last step, review, is built: each made piece waits in review on its own G-final gate.
  expect(made.map((p) => [p.id, p.status, p.step])).toEqual([
    [`${ORDER_ID}-p01`, "in_review", "review"],
    [`${ORDER_ID}-p02`, "dropped", null],
    [`${ORDER_ID}-p03a`, "in_review", "review"],
    [`${ORDER_ID}-p03b`, "in_review", "review"],
  ]);
  const finals = await t.db.select().from(gates).where(eq(gates.kind, "piece_review"));
  expect(finals.map((g) => [g.subjectRef, g.status]).sort()).toEqual([
    [`${ORDER_ID}-p01`, "open"],
    [`${ORDER_ID}-p03a`, "open"],
    [`${ORDER_ID}-p03b`, "open"],
  ]);
  // piece.json is written for each made piece.
  expect(t.blobs.objects.has(`orders/${ORDER_ID}/pieces/${ORDER_ID}-p03a/piece.json`)).toBe(true);
});

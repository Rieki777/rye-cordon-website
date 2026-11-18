// M1 1.7: the order card, one Telegram message per order edited in place;
// its "Approve the 19" (ob:<order>:<n>) through decideGates; /review 14;
// and a voice note from the room through Deepgram with the ledger first.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { queueNoteTranscript } from "../../app/review-jobs.ts";
import { feedbackEvents, jobs, pieces, spendLedger } from "../../shared/db/schema.ts";
import { decideGate } from "../../shared/gates.ts";
import { addFrameNote } from "../../shared/review-notes.ts";
import { batchTag, orderCard, parseOrderButton } from "../../stations/05-review/order-card.ts";
import { orderReview } from "../../stations/05-review/piece-review.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command } from "../helpers/events.ts";
import { FPS, fixtureMaterials, seedReviewOrder } from "../helpers/review.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const cards = () => t.messenger.cards();
const status = async (id: string) => (await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]!.status;

test("one card per order, sent once and edited as pieces are decided", async () => {
  const { orderId, seq, pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}, {}, { qc: "flagged" }, { format: "longform" }]);
  await t.app.drain();
  expect(cards()).toHaveLength(1);
  const card = cards()[0]!;
  expect(card.text).toBe(`Order ${seq}: 4 pieces ready, 3 passed QC, 1 flagged.`);
  expect(card.opts.buttons).toEqual([
    [
      { text: "Open review room", data: "", url: `https://studio.test/review/${orderId}` },
      { text: "Approve the 2", data: `ob:${orderId}:2:${batchTag([gates[0]!.id, gates[1]!.id])}` },
    ],
  ]);
  expect(Buffer.byteLength((card.opts.buttons?.[0]?.[1] as { data: string }).data)).toBeLessThanOrEqual(64);

  expect((await decideGate(t.db, gates[2]!.id, "kill", "too loud", "rye", "web", gates[2]!.version)).ok).toBe(true);
  const { pingOrder } = await import("../../stations/05-review/piece-review.ts");
  await pingOrder(t.db, orderId);
  await t.app.drain();
  expect(cards()).toHaveLength(1);
  expect(t.messenger.edits.at(-1)?.text).toBe(`Order ${seq}: 3 pieces ready, 3 passed QC, 0 flagged.\nSo far: 1 killed.`);
  expect(pieceIds).toHaveLength(4);
});

test("Approve the N from Telegram approves the shorts that passed, never the long-form", async () => {
  const { orderId, seq, pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}, {}, { format: "longform" }, { kayfabe: ["health claim: cures colds"] }]);
  await t.app.drain();
  await t.app.handle(button(`ob:${orderId}:2:${batchTag([gates[1]!.id, gates[0]!.id])}`));
  expect(t.messenger.answers.at(-1)?.text).toBe("Approved 2.");
  expect(await Promise.all(pieceIds.map(status))).toEqual(["approved", "approved", "in_review", "in_review"]);
  await t.app.drain();
  expect(cards()).toHaveLength(1);
  expect(cards()[0]!.text).toBe(`Order ${seq}: 2 pieces ready, 1 passed QC, 1 flagged.\nSo far: 2 approved.`);
  expect(cards()[0]!.opts.buttons?.[0]).toHaveLength(1);
});

test("a tap on a card whose count no longer matches approves nothing", async () => {
  const { orderId, gates, pieceIds } = await seedReviewOrder(t.db, t.review, [{}, {}, {}]);
  await t.app.drain();
  expect((await decideGate(t.db, gates[0]!.id, "redo", "slower", "rye", "web", gates[0]!.version)).ok).toBe(true);
  await t.app.handle(button(`ob:${orderId}:3:${batchTag(gates.map((g) => g.id))}`));
  expect(t.messenger.answers.at(-1)?.text).toMatch(/^The order changed: 2 pieces can go in one tap now/);
  expect(await Promise.all(pieceIds.map(status))).toEqual(["redo", "in_review", "in_review"]);
  await t.app.drain();
  expect(cards()[0]!.opts.buttons?.[0]?.[1]).toEqual({ text: "Approve the 2", data: `ob:${orderId}:2:${batchTag([gates[1]!.id, gates[2]!.id])}` });
});

test("a card that was deleted is sent again", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}, {}]);
  await t.app.drain();
  t.messenger.gone.add(cards()[0]!.id);
  const { pingOrder } = await import("../../stations/05-review/piece-review.ts");
  await t.db.update(pieces).set({ status: "making" }).where(eq(pieces.orderId, orderId));
  await pingOrder(t.db, orderId);
  await t.app.drain();
  expect(cards()).toHaveLength(2);
});

test("the card text and button data", async () => {
  expect(parseOrderButton("ob:01J8X000000000000000ORDER:19:0123abcd")).toBeNull();
  expect(parseOrderButton("ob:01J8X00000000000000000ABCD:19")).toBeNull();
  expect(parseOrderButton("ob:01J8X00000000000000000ABCD:19:0123abcd")).toEqual({ orderId: "01J8X00000000000000000ABCD", count: 19, tag: "0123abcd" });
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  const r = await orderReview(t.db, t.review, orderId);
  expect(orderCard(r!, "https://s.test").text).toMatch(/^Order \d+: 1 piece ready, 1 passed QC, 0 flagged\.$/);
});

test("/review 14 links straight to order 14's room", async () => {
  const { orderId, seq } = await seedReviewOrder(t.db, t.review, [{}]);
  await t.app.handle(command("review", String(seq)));
  const link = /https:\/\/studio\.test\/enter\?t=\S+/.exec(t.messenger.texts().at(-1) ?? "")?.[0];
  expect(link).toBeTruthy();
  const token = new URL(link!).searchParams.get("t")!;
  const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"));
  expect(payload.next).toBe(`/review/${orderId}`);
  await t.app.handle(command("review", "999"));
  expect(t.messenger.texts().at(-1)).toBe("No order 999. /review alone opens the room.");
});

test("a voice note goes through Deepgram with the ledger first, then becomes the note's words and the Redo's", async () => {
  const { pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}]);
  const id = pieceIds[0]!;
  await t.blobs.put(`notes/${id}/v1.m4a`, Buffer.alloc(48_000), "audio/mp4");
  const note = await addFrameNote(
    t.db,
    { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 100, fps: FPS, text: null, voiceKey: `notes/${id}/v1.m4a` },
    { lane: "regen-civics", via: "web" },
  );
  const redo = await decideGate(t.db, gates[0]!.id, "redo", null, "rye", "web", gates[0]!.version, { voicePending: true, pins: [note.id] });
  expect(redo.ok).toBe(true);
  t.transcriber.result = { engine: "deepgram", duration_sec: 6, speakers: 1, utterances: [{ start: 0, end: 6, speaker: 0, text: "Cut the pause here.", words: [] }] };
  await queueNoteTranscript(t.db, note.id, "regen-civics", { gateId: gates[0]!.id, decision: "redo" });
  await t.app.drain();

  expect(t.transcriber.calls).toEqual([`https://r2.test/notes/${id}/v1.m4a?ttl=3600`]);
  const ledger = await t.db.select().from(spendLedger).where(eq(spendLedger.provider, "deepgram"));
  expect(ledger.map((l) => [l.kind, l.laneId, l.subject])).toEqual([
    ["reserve", "regen-civics", id],
    ["actual", "regen-civics", id],
  ]);
  const [row] = await t.db.select().from(pieces).where(eq(pieces.id, id));
  // The pin's "words to follow" line now has its words; the memory has them once, at the frame.
  expect(row?.redoNote).toBe("At 0:03.3 (frame 100): Cut the pause here.");
  const ev = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${id}@f100`));
  expect(ev.map((e) => [e.stage, e.text, e.via])).toEqual([["edit", "Cut the pause here.", "web"]]);
  expect(await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${id}`))).toEqual([]);
});

test("a spoken Redo note (no frame) becomes the Redo's words, recorded once", async () => {
  const { pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}]);
  const id = pieceIds[0]!;
  await t.blobs.put(`notes/${id}/v2.m4a`, Buffer.alloc(9_000), "audio/mp4");
  const note = await addFrameNote(t.db, { pieceId: id, renderId: null, edlVersion: 1, frameIn: null, fps: null, text: null, voiceKey: `notes/${id}/v2.m4a` }, { lane: "regen-civics", via: "web" });
  expect((await decideGate(t.db, gates[0]!.id, "redo", null, "rye", "web", gates[0]!.version, { voicePending: true })).ok).toBe(true);
  t.transcriber.result = { engine: "deepgram", duration_sec: 3, speakers: 1, utterances: [{ start: 0, end: 3, speaker: 0, text: "Open on the laugh.", words: [] }] };
  await queueNoteTranscript(t.db, note.id, "regen-civics", { gateId: gates[0]!.id, decision: "redo" });
  await t.app.drain();
  const [row] = await t.db.select().from(pieces).where(eq(pieces.id, id));
  expect(row?.redoNote).toBe("Open on the laugh.");
  const ev = await t.db.select().from(feedbackEvents);
  expect(ev.map((e) => [e.stage, e.target, e.text])).toEqual([["edit", `piece:${id}`, "Open on the laugh."]]);
});

test("a ping while the card's job is running queues another, so the change it saw late still reaches the card", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  const { pingOrder } = await import("../../stations/05-review/piece-review.ts");
  const pings = () => t.db.select().from(jobs).where(eq(jobs.kind, "review_ping"));
  expect((await pings()).map((j) => j.status)).toEqual(["queued"]);
  await pingOrder(t.db, orderId);
  expect(await pings()).toHaveLength(1);
  await t.db.update(jobs).set({ status: "running" }).where(eq(jobs.kind, "review_ping"));
  await pingOrder(t.db, orderId);
  expect((await pings()).map((j) => j.status).sort()).toEqual(["queued", "running"]);
  await pingOrder(t.db, orderId);
  expect(await pings()).toHaveLength(2);
});

test("a tap whose count still matches but whose pieces changed approves nothing", async () => {
  const { orderId, gates, pieceIds } = await seedReviewOrder(t.db, t.review, [{}, {}, { qc: "flagged" }]);
  await t.app.drain();
  const old = (cards()[0]!.opts.buttons?.[0]?.[1] as { data: string }).data;
  expect(old).toBe(`ob:${orderId}:2:${batchTag([gates[0]!.id, gates[1]!.id])}`);
  // The first goes to Redo and the third's QC passes on a rerun: still 2 in the batch, but not the same 2.
  expect((await decideGate(t.db, gates[0]!.id, "redo", "slower", "rye", "web", gates[0]!.version)).ok).toBe(true);
  t.review.set(pieceIds[2]!, fixtureMaterials(pieceIds[2]!, {}));
  await t.app.handle(button(old));
  expect(t.messenger.answers.at(-1)?.text).toMatch(/^The order changed/);
  expect(await Promise.all(pieceIds.map(status))).toEqual(["redo", "in_review", "in_review"]);
});

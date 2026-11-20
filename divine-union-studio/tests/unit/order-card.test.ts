// M1 1.7: the order card, one Telegram message per order edited in place;
// its "Approve the 19" (ob:<order>:<n>) through decideGates; /review 14;
// and a voice note from the room through Deepgram with the ledger first.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { queueNoteTranscript, transcribeNote } from "../../app/review-jobs.ts";
import { feedbackEvents, jobs, pieces, reviewNotes, spendLedger } from "../../shared/db/schema.ts";
import { decideGate } from "../../shared/gates.ts";
import { addFrameNote } from "../../shared/review-notes.ts";
import { DOWNLOAD_LINE, batchTag, orderCard, parseOrderButton } from "../../stations/05-review/order-card.ts";
import { orderReview, reopenAfterRevise } from "../../stations/05-review/piece-review.ts";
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
      // A one-time sign-in link to the room (QA M5; tests/unit/room-links.test.ts).
      { text: "Open review room", data: "", url: expect.stringMatching(/^https:\/\/studio\.test\/enter\?t=/) },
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
  expect(cards()[0]!.text).toBe(`Order ${seq}: 2 pieces ready, 1 passed QC, 1 flagged.\nSo far: 2 approved. ${DOWNLOAD_LINE}`);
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

test("a piece back in review after a failed re-edit says why on the card, and isn't in the batch", async () => {
  const { orderId, seq, gates } = await seedReviewOrder(t.db, t.review, [{}, {}]);
  await t.app.drain();
  expect((await decideGate(t.db, gates[0]!.id, "redo", "slower", "rye", "web", gates[0]!.version)).ok).toBe(true);
  expect(await reopenAfterRevise(t.db, `${orderId}-p01`, { kind: "failed", error: "C07: a cut lands mid-word" })).not.toBeNull();
  await t.app.drain();
  const why = "Piece 1: The re-edit didn't pass its checks: captions show up before the words are said. Redo again with a different note, Approve as is, or Kill.";
  expect(t.messenger.edits.at(-1)?.text).toBe(`Order ${seq}: 2 pieces ready, 2 passed QC, 0 flagged.\n${why}`);
  // Rye asked for a change that didn't land: the piece takes its own decision, never the batch's.
  expect(cards()[0]!.opts.buttons?.[0]?.[1]).toEqual({ text: "Approve the 1", data: `ob:${orderId}:1:${batchTag([gates[1]!.id])}` });
  const r = await orderReview(t.db, t.review, orderId);
  expect(r!.pieces.map((p) => [p.waiting, p.batchable, p.reopened])).toEqual([
    [true, false, why.slice("Piece 1: ".length)],
    [true, true, null],
  ]);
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

test("a voice pin goes through Deepgram with the ledger first; a Redo pinning it waits for its words, and the revise starts on them", async () => {
  const { pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}]);
  const id = pieceIds[0]!;
  await t.blobs.put(`notes/${id}/v1.m4a`, Buffer.alloc(48_000), "audio/mp4");
  const note = await addFrameNote(
    t.db,
    { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 100, fps: FPS, text: null, voiceKey: `notes/${id}/v1.m4a` },
    { lane: "regen-civics", via: "web" },
  );
  // As the room does it: the pin's transcript is queued when the pin is saved, with no decision.
  await queueNoteTranscript(t.db, note.id, "regen-civics");
  // Rye taps Redo before Deepgram is done: the Redo holds its note, so no revise can start on a placeholder.
  const redo = await decideGate(t.db, gates[0]!.id, "redo", null, "rye", "web", gates[0]!.version, { pins: [note.id] });
  expect(redo.ok).toBe(true);
  expect((await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]?.redoNote).toBeNull();
  t.transcriber.result = { engine: "deepgram", duration_sec: 6, speakers: 1, utterances: [{ start: 0, end: 6, speaker: 0, text: "Cut the pause here.", words: [] }] };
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
  // 1.4's revise starts on the words, never the placeholder.
  const revises = await t.db.select().from(jobs).where(eq(jobs.kind, "direct_revise"));
  expect(revises.map((j) => [j.subject, (j.payload as { note?: string }).note])).toEqual([[id, "At 0:03.3 (frame 100): Cut the pause here."]]);
});

test("a voice note's transcript run twice (a retry) records its words once and holds no Redo back", async () => {
  const { pieceIds, gates } = await seedReviewOrder(t.db, t.review, [{}]);
  const id = pieceIds[0]!;
  await t.blobs.put(`notes/${id}/v3.m4a`, Buffer.alloc(9_000), "audio/mp4");
  const note = await addFrameNote(t.db, { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 30, fps: FPS, text: null, voiceKey: `notes/${id}/v3.m4a` }, { lane: "regen-civics", via: "web" });
  expect((await decideGate(t.db, gates[0]!.id, "redo", null, "rye", "web", gates[0]!.version, { pins: [note.id] })).ok).toBe(true);
  t.transcriber.result = { engine: "deepgram", duration_sec: 2, speakers: 1, utterances: [{ start: 0, end: 2, speaker: 0, text: "Here.", words: [] }] };
  const job = { id: "job-1", idempotencyKey: `note_transcribe:${note.id}`, subject: String(note.id), payload: {} };
  expect(await transcribeNote(t.app.ctx.deps, job)).toBe(true);
  // A retry after the words were saved: no second transcript, no second row, the Redo's note as it was.
  await t.db.update(pieces).set({ redoNote: null }).where(eq(pieces.id, id));
  expect(await transcribeNote(t.app.ctx.deps, job)).toBe(false);
  expect(t.transcriber.calls).toHaveLength(1);
  expect((await t.db.select().from(pieces).where(eq(pieces.id, id)))[0]?.redoNote).toBe("At 0:01.0 (frame 30): Here.");
  expect(await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${id}@f30`))).toHaveLength(1);
});

test("a spoken decision note whose Redo is settled before its words land is kept anyway, and Rye hears", async () => {
  const { pieceIds, gates, seq } = await seedReviewOrder(t.db, t.review, [{}]);
  const id = pieceIds[0]!;
  await t.blobs.put(`notes/${id}/v4.m4a`, Buffer.alloc(9_000), "audio/mp4");
  const note = await addFrameNote(t.db, { pieceId: id, renderId: null, edlVersion: 1, frameIn: null, fps: null, text: null, voiceKey: `notes/${id}/v4.m4a` }, { lane: "regen-civics", via: "web" });
  const redo = await decideGate(t.db, gates[0]!.id, "redo", null, "rye", "web", gates[0]!.version, { voicePending: true });
  expect(redo.ok).toBe(true);
  if (!redo.ok) return;
  await queueNoteTranscript(t.db, note.id, "regen-civics", { gateId: gates[0]!.id, decision: "redo" });
  // Rye kills the piece while Deepgram works: the words can no longer join the Redo.
  expect((await decideGate(t.db, gates[0]!.id, "kill", null, "rye", "web", redo.gate.version)).ok).toBe(true);
  t.transcriber.result = { engine: "deepgram", duration_sec: 3, speakers: 1, utterances: [{ start: 0, end: 3, speaker: 0, text: "Open on the laugh.", words: [] }] };
  await t.app.drain();
  const ev = await t.db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `piece:${id}`));
  expect(ev.map((e) => [e.stage, e.kind, e.text])).toEqual([["edit", "taste", "Open on the laugh."]]);
  expect((await t.db.select().from(reviewNotes).where(eq(reviewNotes.id, note.id)))[0]?.feedbackEventId).toBe(ev[0]!.id);
  expect(t.messenger.texts().some((x) => x.includes(`piece 1 of order ${seq}`) && x.includes("Open on the laugh."))).toBe(true);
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

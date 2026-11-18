// decideGate: one function decides a gate, whichever surface it comes from.
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { briefs, clips, feedback, feedbackEvents, gates, jobs, uploads } from "../../shared/db/schema.ts";
import { decideGate, gateForClip, getGate, latestGate, MAX_REDOS, openGate, reopenAfterFailedRedo, type GateRow } from "../../shared/gates.ts";
import { scheduleRedoJobs } from "../../shared/queue.ts";
import { getClip } from "../../shared/repo.ts";
import { killUpload, transitionClip } from "../../shared/status.ts";
import { sendCards } from "../../stations/05-review/review.ts";
import { briefOf, longformOf } from "../helpers/builders.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { seedCut } from "../helpers/seed-brief.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let messenger: FakeMessenger;
beforeEach(async () => {
  for (const table of [uploads, clips, briefs, feedback, gates, jobs]) await db.delete(table);
  blobs = new MemoryBlobStore();
  messenger = new FakeMessenger();
});

/** A cut upload with one clip and the long-form, both cards out. */
async function cardsOut(): Promise<{ sourceId: string; clipGate: GateRow; longGate: GateRow }> {
  const { sourceId } = await seedCut(db, blobs, (id) => briefOf(id, { longform: longformOf() }));
  await sendCards({ db, messenger, blobs }, sourceId);
  const clipGate = await latestGate(db, `${sourceId}-c01`);
  const longGate = await latestGate(db, `${sourceId}-long`);
  if (!clipGate || !longGate) throw new Error("no gates");
  return { sourceId, clipGate, longGate };
}

const reviews = () => db.select().from(feedback).orderBy(asc(feedback.id));

test("a card going out opens a gate in the upload's lane, with the card's message id", async () => {
  const { sourceId, clipGate, longGate } = await cardsOut();
  expect(clipGate).toMatchObject({ kind: "clip_review", subjectRef: `${sourceId}-c01`, status: "open", version: 0, laneId: "divine-union", decidedAt: null });
  expect(longGate).toMatchObject({ kind: "longform_review", status: "open", version: 0 });
  expect(clipGate.tgMessageId).toBe((await getClip(db, `${sourceId}-c01`)).cardMessageId);
});

test("openGate reuses the subject's open gate, so a resent card keeps its gate", async () => {
  const a = await openGate(db, { laneId: "regen-civics", kind: "clip_review", subjectRef: "x-c01" });
  const b = await openGate(db, { laneId: "regen-civics", kind: "clip_review", subjectRef: "x-c01" });
  expect(b.id).toBe(a.id);
  expect(a.id).toHaveLength(26);
});

test("Approve: the gate, the clip and the review, in one go", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const res = await decideGate(db, clipGate.id, "approve", null, "rye", "web", 0);
  expect(res).toMatchObject({ ok: true, noted: false, gate: { status: "approved", version: 1, decidedBy: "rye", decidedVia: "web" } });
  expect(res.ok && res.gate.decidedAt).toBeInstanceOf(Date);
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("approved");
  expect(await reviews()).toMatchObject([{ verdict: "approve", clipId: `${sourceId}-c01`, gateId: clipGate.id, text: null, firstPass: true }]);
});

test("Kill with its reason in one call, as the review room and MCP send it", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const res = await decideGate(db, clipGate.id, "kill", "ran on into the explanation", "rye", "mcp", 0);
  expect(res).toMatchObject({ ok: true, gate: { status: "killed", decisionNote: "ran on into the explanation", decidedVia: "mcp" } });
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("killed");
  expect(await reviews()).toMatchObject([{ verdict: "kill", text: "ran on into the explanation", gateId: clipGate.id }]);
});

test("Kill, then its reason: the reason is added to the same review, and a second one after it", async () => {
  const { clipGate } = await cardsOut();
  const kill = await decideGate(db, clipGate.id, "kill", null, "rye", "telegram", 0);
  expect(kill).toMatchObject({ ok: true, noted: false, gate: { version: 1 } });
  expect(kill.ok && kill.feedbackId).toBeTypeOf("number");
  expect(await decideGate(db, clipGate.id, "kill", "too long", "rye", "telegram", 1)).toMatchObject({ ok: true, noted: true, gate: { version: 2 } });
  await decideGate(db, clipGate.id, "kill", "and flat", "rye", "telegram", 2);
  expect(await reviews()).toMatchObject([{ verdict: "kill", text: "too long\nand flat" }]);
  expect((await getGate(db, clipGate.id))?.decisionNote).toBe("too long\nand flat");
});

test("Redo with a note: the clip waits for its redo job, and the note is saved as a review", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const res = await decideGate(db, clipGate.id, "redo", "open on the price", "rye", "web", 0);
  expect(res).toMatchObject({ ok: true, gate: { status: "redo", decisionNote: "open on the price" } });
  const clip = await getClip(db, `${sourceId}-c01`);
  expect([clip.state, clip.redoNote, clip.redoPromptMessageId]).toEqual(["redo", "open on the price", null]);
  expect(await reviews()).toMatchObject([{ verdict: "redo", text: "open on the price", gateId: clipGate.id }]);
  // The jobs path picks it up like any Redo.
  expect(await scheduleRedoJobs(db, { maxAttempts: 3 })).toBe(1);
});

test("Redo, then the note: the tap waits for the note, and the note starts the redo", async () => {
  const { sourceId, clipGate } = await cardsOut();
  expect(await decideGate(db, clipGate.id, "redo", null, "rye", "telegram", 0)).toMatchObject({ ok: true, noted: false, gate: { version: 1 } });
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("redo");
  expect(await reviews()).toEqual([]);
  expect(await scheduleRedoJobs(db, { maxAttempts: 3 })).toBe(0);

  expect(await decideGate(db, clipGate.id, "redo", "start on the price", "rye", "telegram", 1)).toMatchObject({ ok: true, noted: true, gate: { version: 2 } });
  expect((await getClip(db, `${sourceId}-c01`)).redoNote).toBe("start on the price");
  expect(await reviews()).toMatchObject([{ verdict: "redo", text: "start on the price" }]);
  expect(await scheduleRedoJobs(db, { maxAttempts: 3 })).toBe(1);
});

test("a stale version is already decided and changes nothing", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await decideGate(db, clipGate.id, "approve", null, "rye", "telegram", 0);
  const res = await decideGate(db, clipGate.id, "kill", null, "rye", "web", 0);
  expect(res).toMatchObject({ ok: false, reason: "already_decided", gate: { status: "approved", version: 1, decidedVia: "telegram" } });
  // The same version, but a different decision on a decided gate.
  expect(await decideGate(db, clipGate.id, "kill", null, "rye", "web", 1)).toMatchObject({ ok: false, reason: "already_decided" });
  // The same decision again without a note: a double tap.
  expect(await decideGate(db, clipGate.id, "approve", null, "rye", "web", 1)).toMatchObject({ ok: false, reason: "already_decided" });
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("approved");
  expect(await reviews()).toHaveLength(1);
});

test("two decisions at once: one wins, the other is already decided", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const results = await Promise.all([
    decideGate(db, clipGate.id, "approve", null, "rye", "telegram", 0),
    decideGate(db, clipGate.id, "kill", "nope", "rye", "mcp", 0),
    decideGate(db, clipGate.id, "redo", "again", "rye", "web", 0),
  ]);
  const won = results.filter((r) => r.ok);
  expect(won).toHaveLength(1);
  expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "already_decided")).toBe(true);
  const winner = won[0]?.ok ? won[0].gate.status : null;
  const state = (await getClip(db, `${sourceId}-c01`)).state;
  expect(state).toBe(winner === "approved" ? "approved" : winner === "killed" ? "killed" : "redo");
  expect(await reviews()).toHaveLength(1);
  expect((await getGate(db, clipGate.id))?.version).toBe(1);
});

test("the long-form: Approve and Kill decide it, Redo is not allowed", async () => {
  const { sourceId, longGate } = await cardsOut();
  expect(await decideGate(db, longGate.id, "redo", "shorter", "rye", "web", 0)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await getGate(db, longGate.id))?.status).toBe("open");
  expect(await decideGate(db, longGate.id, "approve", null, "rye", "web", 0)).toMatchObject({ ok: true, gate: { status: "approved" } });
  expect((await getClip(db, `${sourceId}-long`)).state).toBe("approved");

  const other = await cardsOut();
  expect(await decideGate(db, other.longGate.id, "kill", "not now", "rye", "web", 0)).toMatchObject({ ok: true, gate: { status: "killed" } });
  expect((await getClip(db, `${other.sourceId}-long`)).state).toBe("killed");
  expect((await reviews()).map((r) => [r.clipId.slice(-5), r.verdict, r.text])).toEqual([
    ["-long", "approve", null],
    ["-long", "kill", "not now"],
  ]);
});

test("no Redo past the cap, from any surface", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await db.update(clips).set({ redoCount: MAX_REDOS }).where(eq(clips.clipId, `${sourceId}-c01`));
  expect(await decideGate(db, clipGate.id, "redo", "again", "rye", "mcp", 0)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("in_review");
});

test("a gate whose clip has moved on changes nothing", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await db.update(clips).set({ state: "approved" }).where(eq(clips.clipId, `${sourceId}-c01`));
  expect(await decideGate(db, clipGate.id, "kill", null, "rye", "web", 0)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await getGate(db, clipGate.id))?.version).toBe(0);
  expect(await reviews()).toEqual([]);
});

test("an unknown gate is not found", async () => {
  expect(await decideGate(db, "01J8X00000000000000000NONE", "approve", null, "rye", "web", 0)).toEqual({ ok: false, reason: "not_found" });
});

test("a failed Redo puts the card back: its gate opens again at a new version", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await decideGate(db, clipGate.id, "redo", "funnier", "rye", "web", 0);
  await reopenAfterFailedRedo(db, `${sourceId}-c01`);
  const gate = await getGate(db, clipGate.id);
  expect(gate).toMatchObject({ status: "open", version: 2, decisionNote: null, decidedBy: null, decidedVia: null, decidedAt: null });
  const clip = await getClip(db, `${sourceId}-c01`);
  expect([clip.state, clip.redoNote]).toEqual(["in_review", null]);
  expect(await decideGate(db, clipGate.id, "approve", null, "rye", "telegram", 2)).toMatchObject({ ok: true });
});

test("/kill on the upload expires its open gates", async () => {
  const { sourceId, clipGate, longGate } = await cardsOut();
  await decideGate(db, longGate.id, "approve", null, "rye", "web", 0);
  await killUpload(db, sourceId);
  expect((await getGate(db, clipGate.id))?.status).toBe("expired");
  expect((await getGate(db, longGate.id))?.status).toBe("approved");
});

test("a card from before gates gets its gate on the spot; a clip with no card gets none", async () => {
  const { sourceId } = await seedCut(db, blobs);
  expect(await gateForClip(db, `${sourceId}-c01`)).toBeNull();
  await db.update(clips).set({ state: "in_review", cardMessageId: 7 }).where(eq(clips.clipId, `${sourceId}-c01`));
  const gate = await gateForClip(db, `${sourceId}-c01`);
  expect(gate).toMatchObject({ kind: "clip_review", status: "open", version: 0, tgMessageId: 7, laneId: "divine-union" });
  expect((await gateForClip(db, `${sourceId}-c01`))?.id).toBe(gate?.id);
  expect(await gateForClip(db, "no-such-clip")).toBeNull();
});

// Review fixes.
test("a failed Redo whose new card never went out: the undelivered gate expires and the Redo's gate opens again", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const clipId = `${sourceId}-c01`;
  await decideGate(db, clipGate.id, "redo", "funnier", "rye", "web", 0);
  await transitionClip(db, clipId, "drafted", { redoNote: null, incrementRedo: true });
  const unsent = await openGate(db, { laneId: "divine-union", kind: "clip_review", subjectRef: clipId });
  await reopenAfterFailedRedo(db, clipId);
  expect(await getGate(db, unsent.id)).toMatchObject({ status: "expired" });
  expect(await getGate(db, clipGate.id)).toMatchObject({ status: "open", version: 2 });
  expect((await getClip(db, clipId)).state).toBe("in_review");
});

test("Kill while a Redo waits: the clip is killed, as it always could be", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await decideGate(db, clipGate.id, "redo", null, "rye", "telegram", 0);
  const res = await decideGate(db, clipGate.id, "kill", null, "rye", "telegram", 1);
  expect(res).toMatchObject({ ok: true, noted: false, gate: { status: "killed", version: 2 } });
  expect((await getClip(db, `${sourceId}-c01`)).state).toBe("killed");
  expect(await reviews()).toMatchObject([{ verdict: "kill", gateId: clipGate.id }]);
  // Approve can't follow a Redo, though.
  const other = await cardsOut();
  await decideGate(db, other.clipGate.id, "redo", "again", "rye", "web", 0);
  expect(await decideGate(db, other.clipGate.id, "approve", null, "rye", "web", 1)).toMatchObject({ ok: false, reason: "already_decided" });
});

test("the Redo prompt's message id is saved with the Redo, in the same transaction", async () => {
  const { sourceId, clipGate } = await cardsOut();
  await decideGate(db, clipGate.id, "redo", null, "rye", "telegram", 0, { redoPromptMessageId: 55 });
  expect((await getClip(db, `${sourceId}-c01`)).redoPromptMessageId).toBe(55);
});

test("gateForClip brings the gate in line with a clip an older process moved", async () => {
  const { sourceId, clipGate } = await cardsOut();
  const clipId = `${sourceId}-c01`;
  // An older process took the Redo tap: the clip waits on its note, the gate is still open.
  await transitionClip(db, clipId, "redo", { redoPromptMessageId: 8 });
  expect(await gateForClip(db, clipId)).toMatchObject({ id: clipGate.id, status: "redo", version: 1, decidedVia: "telegram" });
  // Then its Redo failed and the card went back: the gate opens again.
  await transitionClip(db, clipId, "in_review", { redoPromptMessageId: null });
  expect(await gateForClip(db, clipId)).toMatchObject({ id: clipGate.id, status: "open", version: 2 });
});

test("a clip has one open gate at most, even when two open at once", async () => {
  const input = { laneId: "divine-union", kind: "clip_review" as const, subjectRef: "race-c01" };
  const opened = await Promise.all([openGate(db, input), openGate(db, input), openGate(db, input)]);
  expect(new Set(opened.map((g) => g.id)).size).toBe(1);
  expect(await db.select().from(gates).where(eq(gates.subjectRef, "race-c01"))).toHaveLength(1);
});

test("every note on a decision lands in the memory as a taste note tied to its review (WP 0.7)", async () => {
  await db.delete(feedbackEvents);
  const { sourceId, clipGate, longGate } = await cardsOut();
  // A Redo tap, then its note; a Kill, then its why. A decision without a note adds nothing.
  await decideGate(db, clipGate.id, "redo", null, "rye", "telegram", 0);
  await decideGate(db, clipGate.id, "redo", "start on the price", "rye", "telegram", 1);
  await decideGate(db, longGate.id, "kill", null, "rye", "telegram", 0);
  await decideGate(db, longGate.id, "kill", "too slow", "rye", "web", 1);
  const [redoReview, killReview] = (await reviews()).filter((r) => r.text !== null);
  const events = await db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(events.map((e) => [e.lane, e.kind, e.target, e.text, e.reviewId, e.via, e.confirmPending])).toEqual([
    ["divine-union", "taste", `clip:${sourceId}-c01`, "start on the price", redoReview?.id, "telegram", false],
    ["divine-union", "taste", `clip:${sourceId}-long`, "too slow", killReview?.id, "web", false],
  ]);
});

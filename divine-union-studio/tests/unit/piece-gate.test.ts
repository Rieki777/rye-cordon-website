// M1 1.7: G-final. A piece_review gate decided through decideGate(): Approve
// with a choice, Redo with a note or pins (at most 3), Kill and its why, the
// order done once every piece is settled, and every note and implicit signal
// a feedback_events row with lane, stage, platform and target.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents, gates, orders, pieces } from "../../shared/db/schema.ts";
import { decideGate, getGate } from "../../shared/gates.ts";
import { redoNoteReady } from "../../shared/piece-gate.ts";
import { addFillNote, addFrameNote, setNoteText } from "../../shared/review-notes.ts";
import { FixtureReviewSource } from "../../shared/review-source.ts";
import { createTestDb } from "../helpers/db.ts";
import { FPS, fakeRevise, seedReviewOrder } from "../helpers/review.ts";
import { reopenAfterRevise, reopenReason } from "../../stations/05-review/piece-review.ts";

let db: Db;
let drop: () => Promise<void>;
let source: FixtureReviewSource;
beforeEach(async () => {
  ({ db, drop } = await createTestDb());
  source = new FixtureReviewSource();
});
afterEach(() => drop());

const piece = async (id: string) => (await db.select().from(pieces).where(eq(pieces.id, id)))[0]!;
const events = () => db.select().from(feedbackEvents).orderBy(feedbackEvents.id);
const orderStatus = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!.status;

test("opening a review puts the piece in review and opens one gate; the order's status stays its driver's", async () => {
  const { orderId, pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  expect(g).toMatchObject({ kind: "piece_review", status: "open", subjectRef: pieceIds[0], laneId: "regen-civics" });
  expect((await piece(pieceIds[0]!)).status).toBe("in_review");
  expect(await orderStatus(orderId)).toBe("producing");
});

test("Approve with a hook pick and a platform off saves the choice and the signals", async () => {
  const { orderId, pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{ critic: "flagged" }]);
  const res = await decideGate(db, g!.id, "approve", "Good one", "rye", "web", g!.version, {
    choice: { hook: "h2", platforms: { tiktok: false } },
    review: { hooks: ["h1", "h2"], critic: "flagged" },
  });
  expect(res.ok).toBe(true);
  const gate = await getGate(db, g!.id);
  expect(gate).toMatchObject({ status: "approved", decidedVia: "web", choice: { hook: "h2", platforms: { tiktok: false } } });
  expect((await piece(pieceIds[0]!)).status).toBe("approved");
  expect(await orderStatus(orderId)).toBe("producing");
  const rows = (await events()).map((e) => [e.lane, e.stage, e.platform, e.target, e.kind, e.text]);
  const target = `piece:${pieceIds[0]}`;
  expect(rows).toEqual([
    ["regen-civics", "edit", null, target, "taste", "Good one"],
    ["regen-civics", "edit", null, target, "taste", "Picked hook h2 over h1"],
    ["regen-civics", "package", "tiktok", target, "taste", "Excluded TikTok from an approved piece"],
    ["regen-civics", "critic", null, target, "taste", "Approved a piece the critic flagged"],
  ]);
});

test("a bad choice is not allowed and changes nothing", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  for (const choice of [{ hook: "zz" }, { platforms: { TikTok: false } }, { surprise: 1 }, "approve"]) {
    const res = await decideGate(db, g!.id, "approve", null, "rye", "web", g!.version, { choice });
    expect(res).toMatchObject({ ok: false, reason: "not_allowed" });
  }
  expect((await piece(pieceIds[0]!)).status).toBe("in_review");
  expect((await getGate(db, g!.id))?.status).toBe("open");
  expect(await events()).toEqual([]);
});

test("a Redo needs a note or a pin, carries its pins, and comes back as the next version with a fresh gate", async () => {
  const { orderId, pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}, {}]);
  const id = pieceIds[0]!;
  expect(await decideGate(db, g!.id, "redo", null, "rye", "web", g!.version)).toMatchObject({ ok: false, reason: "not_allowed" });

  const pin = await addFrameNote(
    db,
    { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 412, fps: FPS, text: "cut this pause" },
    { lane: "regen-civics", via: "web", segments: source.get(id)!.segments },
  );
  const res = await decideGate(db, g!.id, "redo", "Tighter", "rye", "web", g!.version, { pins: [pin.id] });
  expect(res.ok).toBe(true);
  const p = await piece(id);
  expect(p).toMatchObject({ status: "redo", redoCount: 1 });
  expect(p.redoNote).toBe("Tighter\nAt 0:13.7 (frame 412): cut this pause");
  expect(await orderStatus(orderId)).toBe("producing");

  const pinEvent = (await events()).find((e) => e.target === `piece:${id}@f412`);
  expect(pinEvent).toMatchObject({ lane: "regen-civics", stage: "edit", kind: "taste", text: "cut this pause", summary: "At 0:13.7 (frame 412), segment s2, beat setup" });

  const fresh = await fakeRevise(db, id);
  expect(fresh.id).not.toBe(g!.id);
  expect(fresh.status).toBe("open");
  expect((await piece(id)).edlVersion).toBe(2);
  expect(await orderStatus(orderId)).toBe("producing");
});

test("a pin from another piece is refused", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}, {}]);
  const other = await addFrameNote(db, { pieceId: pieceIds[1]!, renderId: "r", edlVersion: 1, frameIn: 3, fps: FPS, text: "x" }, { lane: "regen-civics", via: "web" });
  expect(await decideGate(db, g!.id, "redo", null, "rye", "web", g!.version, { pins: [other.id] })).toMatchObject({ ok: false, reason: "not_allowed" });
});

test("a voice-only Redo waits for its words, which arrive as a note on the Redo", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  const res = await decideGate(db, g!.id, "redo", null, "rye", "web", g!.version, { voicePending: true });
  expect(res.ok).toBe(true);
  expect((await piece(pieceIds[0]!)).redoNote).toBeNull();
  if (!res.ok) return;
  const noted = await decideGate(db, g!.id, "redo", "make the opening faster", "rye", "web", res.gate.version);
  expect(noted).toMatchObject({ ok: true, noted: true });
  expect((await piece(pieceIds[0]!)).redoNote).toBe("make the opening faster");
});

test("a piece gets at most three Redos", async () => {
  const { pieceIds, gates: [first] } = await seedReviewOrder(db, source, [{}]);
  let g = first!;
  for (let i = 0; i < 3; i++) {
    expect((await decideGate(db, g.id, "redo", `round ${i + 1}`, "rye", "web", g.version)).ok).toBe(true);
    g = await fakeRevise(db, pieceIds[0]!);
  }
  const res = await decideGate(db, g.id, "redo", "again", "rye", "web", g.version);
  expect(res).toMatchObject({ ok: false, reason: "not_allowed" });
  if (!res.ok && res.reason === "not_allowed") expect(res.why).toMatch(/3 Redos/);
});

test("Kill, then its why; killing a critic-passed piece is a critic signal", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{ critic: "passed" }]);
  const res = await decideGate(db, g!.id, "kill", null, "rye", "web", g!.version, { review: { critic: "passed" } });
  expect(res.ok).toBe(true);
  if (!res.ok) return;
  expect((await decideGate(db, g!.id, "kill", "off-lane for SEEDS", "rye", "web", res.gate.version)).ok).toBe(true);
  expect((await piece(pieceIds[0]!)).status).toBe("killed");
  expect((await events()).map((e) => [e.stage, e.text])).toEqual([
    ["critic", "Killed a piece the critic passed"],
    ["edit", "off-lane for SEEDS"],
  ]);
  expect((await getGate(db, g!.id))?.decisionNote).toBe("off-lane for SEEDS");
});

test("a fill dropped before a Redo goes into the Redo's note; a kept one into the Approve's choice", async () => {
  const { pieceIds, gates: [a, b] } = await seedReviewOrder(db, source, [{}, {}]);
  const fill = { id: "f1", kind: "broll", show: "hands in soil" };
  await addFillNote(db, { pieceId: pieceIds[0]!, edlVersion: 1, fill, action: "drop" }, { lane: "regen-civics", via: "web" });
  expect((await decideGate(db, a!.id, "redo", null, "rye", "web", a!.version)).ok).toBe(true);
  expect((await piece(pieceIds[0]!)).redoNote).toBe("Drop fill f1.");

  await addFillNote(db, { pieceId: pieceIds[1]!, edlVersion: 1, fill, action: "drop" }, { lane: "regen-civics", via: "web" });
  await addFillNote(db, { pieceId: pieceIds[1]!, edlVersion: 1, fill, action: "keep", text: "this is the shot" }, { lane: "regen-civics", via: "web" });
  expect((await decideGate(db, b!.id, "approve", null, "rye", "web", b!.version)).ok).toBe(true);
  const [row] = await db.select().from(gates).where(eq(gates.id, b!.id));
  expect(row?.choice).toEqual({ fills: { f1: "keep" } });
  const fillEvents = (await events()).filter((e) => e.stage === "fill");
  expect(fillEvents.map((e) => [e.target, e.text])).toEqual([
    [`fill:${pieceIds[0]}/f1`, "Dropped the planned broll fill (hands in soil)."],
    [`fill:${pieceIds[1]}/f1`, "Dropped the planned broll fill (hands in soil)."],
    [`fill:${pieceIds[1]}/f1`, "Kept the planned broll fill (hands in soil): this is the shot"],
  ]);
});

test("a stale version is already decided, and a decided piece can't be decided again", async () => {
  const { gates: [g] } = await seedReviewOrder(db, source, [{}]);
  expect((await decideGate(db, g!.id, "approve", null, "rye", "web", g!.version)).ok).toBe(true);
  expect(await decideGate(db, g!.id, "kill", null, "rye", "telegram", g!.version)).toMatchObject({ ok: false, reason: "already_decided" });
});

test("an old Redo's gate can't kill or note a piece that is back on a newer gate", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  const id = pieceIds[0]!;
  const redo = await decideGate(db, g!.id, "redo", "slower", "rye", "web", g!.version);
  expect(redo.ok).toBe(true);
  if (!redo.ok) return;
  const fresh = await fakeRevise(db, id);
  // The piece is in review again on its new gate: the old gate's Kill is not allowed.
  expect(await decideGate(db, g!.id, "kill", "nah", "rye", "web", redo.gate.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await piece(id)).status).toBe("in_review");
  // Back in redo on the new gate: a late note on the old one doesn't touch the new Redo.
  expect((await decideGate(db, fresh.id, "redo", "the ending too", "rye", "web", fresh.version)).ok).toBe(true);
  expect(await decideGate(db, g!.id, "redo", "a stray thought", "rye", "web", redo.gate.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect(await decideGate(db, g!.id, "kill", null, "rye", "web", redo.gate.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await piece(id)).redoNote).toBe("the ending too");
  expect((await piece(id)).status).toBe("redo");
});

test("a Redo takes only real pins: this version's frame notes, not replies, fill notes or another version's", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  const id = pieceIds[0]!;
  const ctx = { lane: "regen-civics" as const, via: "web" as const };
  const pin = await addFrameNote(db, { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 30, fps: FPS, text: "this one" }, ctx);
  const reply = await addFrameNote(db, { pieceId: id, renderId: null, edlVersion: 1, frameIn: null, fps: null, text: "a reply", parentId: pin.id }, ctx);
  const whole = await addFrameNote(db, { pieceId: id, renderId: null, edlVersion: 1, frameIn: null, fps: null, text: "no frame" }, ctx);
  const old = await addFrameNote(db, { pieceId: id, renderId: `${id}-master`, edlVersion: 2, frameIn: 60, fps: FPS, text: "another version" }, ctx);
  const fill = await addFillNote(db, { pieceId: id, edlVersion: 1, fill: { id: "f2", kind: "overlay", show: "a card" }, action: "note", text: "bigger" }, ctx);
  const res = await decideGate(db, g!.id, "redo", "Tighter", "rye", "web", g!.version, { pins: [pin.id, reply.id, whole.id, old.id, fill.id] });
  expect(res.ok).toBe(true);
  expect((await piece(id)).redoNote).toBe("Tighter\nAt 0:01.0 (frame 30): this one");
});

test("a Redo pinning a voice note still waiting for words holds its note, so no revise starts, until the words land", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  const id = pieceIds[0]!;
  const ctx = { lane: "regen-civics" as const, via: "web" as const };
  const typed = await addFrameNote(db, { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 412, fps: FPS, text: "cut this pause" }, ctx);
  const spoken = await addFrameNote(db, { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 100, fps: FPS, text: null, voiceKey: `notes/${id}/a.m4a` }, ctx);
  expect((await decideGate(db, g!.id, "redo", "Tighter", "rye", "web", g!.version, { pins: [typed.id, spoken.id] })).ok).toBe(true);
  expect(await piece(id)).toMatchObject({ status: "redo", redoNote: null });
  // Nothing new: the note stays held.
  expect(await redoNoteReady(db, id)).toBeNull();
  await setNoteText(db, spoken.id, "Open here.", ctx);
  expect(await redoNoteReady(db, id)).toBe("Tighter\nAt 0:03.3 (frame 100): Open here.\nAt 0:13.7 (frame 412): cut this pause");
  expect((await piece(id)).redoNote).toBe("Tighter\nAt 0:03.3 (frame 100): Open here.\nAt 0:13.7 (frame 412): cut this pause");
  // Again (a retry) changes nothing.
  expect(await redoNoteReady(db, id)).toBeNull();
});

test("a Redo with a spoken note to come holds its typed pins too, until the words join it", async () => {
  const { pieceIds, gates: [g] } = await seedReviewOrder(db, source, [{}]);
  const id = pieceIds[0]!;
  const pin = await addFrameNote(db, { pieceId: id, renderId: `${id}-master`, edlVersion: 1, frameIn: 30, fps: FPS, text: "this one" }, { lane: "regen-civics", via: "web" });
  const res = await decideGate(db, g!.id, "redo", null, "rye", "web", g!.version, { pins: [pin.id], voicePending: true });
  expect(res.ok).toBe(true);
  if (!res.ok) return;
  expect((await piece(id)).redoNote).toBeNull();
  expect((await decideGate(db, g!.id, "redo", "Open on the laugh.", "rye", "web", res.gate.version)).ok).toBe(true);
  expect((await piece(id)).redoNote).toBe("Open on the laugh.\nAt 0:01.0 (frame 30): this one");
});

// M1 1.7 follow-up: a revise that ends without a new version reopens review on a fresh gate.
test("Approve, Redo and Kill all work from a reopened review; the old Redo's gate can't be decided", async () => {
  const { pieceIds, gates: firsts } = await seedReviewOrder(db, source, [{}, {}, {}]);
  const reopened = [];
  for (const [i, id] of pieceIds.entries()) {
    const g = firsts[i]!;
    const redo = await decideGate(db, g.id, "redo", `round ${i}`, "rye", "web", g.version);
    expect(redo.ok).toBe(true);
    const fresh = await reopenAfterRevise(db, id, { kind: "failed", error: "C07: a cut lands mid-word" });
    expect(fresh).toMatchObject({ status: "open", subjectVersion: 1 });
    expect(await piece(id)).toMatchObject({ status: "in_review", redoNote: null, lastError: expect.stringMatching(/^The re-edit didn't pass its checks: captions show up before the words are said\./) });
    // A second reopen (a retried job) changes nothing.
    expect(await reopenAfterRevise(db, id, { kind: "failed", error: "again" })).toBeNull();
    reopened.push({ old: redo.ok ? redo.gate : g, fresh: fresh! });
  }
  const [a, b, c] = reopened as [(typeof reopened)[0], (typeof reopened)[0], (typeof reopened)[0]];
  expect((await decideGate(db, a.fresh.id, "approve", null, "rye", "web", a.fresh.version)).ok).toBe(true);
  expect((await decideGate(db, b.fresh.id, "redo", "a different note", "rye", "web", b.fresh.version)).ok).toBe(true);
  expect((await decideGate(db, c.fresh.id, "kill", "not this one", "rye", "web", c.fresh.version)).ok).toBe(true);
  expect(await Promise.all(pieceIds.map(async (id) => (await piece(id)).status))).toEqual(["approved", "redo", "killed"]);
  expect((await piece(pieceIds[1]!))).toMatchObject({ redoNote: "a different note", redoCount: 2, lastError: null });
  // The old Redo's gate, still marked redo, can't reach the piece now that a newer review exists.
  for (const { old } of reopened) {
    expect(await decideGate(db, old.id, "kill", "late", "rye", "web", old.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  }
});

test("a reopened review offers Redo only while Redos are left", async () => {
  expect(reopenReason({ kind: "failed", error: "C07: x" }, true)).toBe("The re-edit didn't pass its checks: captions show up before the words are said. Redo again with a different note, Approve as is, or Kill.");
  expect(reopenReason({ kind: "failed", error: "C07: x." }, false)).toBe("The re-edit didn't pass its checks: captions show up before the words are said. Approve as is, or Kill.");
  expect(reopenReason({ kind: "taken" }, true)).toBe("Another edit landed first. Redo again on the new version, Approve as is, or Kill.");
  expect(reopenReason({ kind: "taken" }, false)).toBe("Another edit landed first. Approve as is, or Kill.");
  // F5: no video, no Approve as is; with no Redo left either, only Kill.
  expect(reopenReason({ kind: "failed", error: "C07: x" }, true, false)).toBe("The re-edit didn't pass its checks: captions show up before the words are said. Redo again with a different note, or Kill.");
  expect(reopenReason({ kind: "failed", error: "C07: x" }, false, false)).toBe("The re-edit didn't pass its checks: captions show up before the words are said. Kill it, since there's no video to approve.");
  // A long Check error is cut, so the card stays short.
  expect(reopenReason({ kind: "failed", error: "x".repeat(1000) }, true).length).toBeLessThan(400);
});

test("after the last Redo's re-edit fails, the reopened review offers Approve and Kill only", async () => {
  const { pieceIds: [id] } = await seedReviewOrder(db, source, [{}]);
  for (let i = 1; i <= 3; i++) {
    const g = (await db.select().from(gates).where(eq(gates.subjectRef, id!)).orderBy(gates.openedAt, gates.id)).at(-1)!;
    expect((await decideGate(db, g.id, "redo", `round ${i}`, "rye", "web", g.version)).ok).toBe(true);
    expect(await reopenAfterRevise(db, id!, { kind: "failed", error: "C07: x" })).not.toBeNull();
  }
  expect(await piece(id!)).toMatchObject({ status: "in_review", redoCount: 3, lastError: "The re-edit didn't pass its checks: captions show up before the words are said. Approve as is, or Kill." });
  const g = (await db.select().from(gates).where(eq(gates.subjectRef, id!)).orderBy(gates.openedAt, gates.id)).at(-1)!;
  expect(await decideGate(db, g.id, "redo", "once more", "rye", "web", g.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await decideGate(db, g.id, "approve", null, "rye", "web", g.version)).ok).toBe(true);
});

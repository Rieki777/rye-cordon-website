// M1 1.7 follow-up: a Redo's revise that ends without a new version (Check
// failed twice, or another edit took the version first) puts the piece back
// in review on its current EDL version, with a fresh gate and the reason,
// instead of leaving it in redo where only Kill works. Rye's Redo note is kept.
import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import { directReviseSpec } from "../../app/direct-jobs.ts";
import type { Db } from "../../shared/db/client.ts";
import { agentRuns, edls, feedbackEvents, gates, jobs, moments, orderFiles, orders, pieces, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { decideGate } from "../../shared/gates.ts";
import { getPiece } from "../../shared/pieces.ts";
import { mineLane } from "../../stations/11-mine/mine.ts";
import { directPiece, type DirectDeps } from "../../stations/12-direct/director.ts";
import { openPieceReview } from "../../stations/05-review/piece-review.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";
import { P02A, seedMakingOrder } from "../helpers/mining.ts";
import { fixtureMaterials } from "../helpers/review.ts";
import { FixtureReviewSource } from "../../shared/review-source.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

let blobs: MemoryBlobStore;
let agent: FakeAgent;
let messenger: FakeMessenger;
// What the room shows: v1 rendered, so it has a video to approve (F5's test takes it away).
let review: FixtureReviewSource;
const config = testConfig();
const deps = (): DirectDeps => ({ db, blobs, agent, config, messenger });
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, pieces, moments, edls, agentRuns, spendLedger, gates, jobs, feedbackEvents]) await db.delete(t);
  blobs = new MemoryBlobStore();
  agent = new FakeAgent().otherwise(studioResponder());
  messenger = new FakeMessenger();
  review = new FixtureReviewSource();
  review.set(P02A, fixtureMaterials(P02A));
});

/** P02A mined and directed (v1), in review, then Redone with this note. */
async function redone(note: string) {
  await seedMakingOrder(db, blobs, "divine-union");
  await mineLane({ db, blobs, agent, config }, ORDER_ID, "divine-union");
  await directPiece(deps(), P02A);
  const gate = await openPieceReview(db, P02A);
  const res = await decideGate(db, gate.id, "redo", note, "rye", "web", gate.version);
  if (!res.ok) throw new Error("the Redo should be allowed");
  agent.requests.length = 0;
  messenger.sent.length = 0;
  return res.gate;
}

/** The revise as the worker runs it: its scheduler makes the job, then the job runs. */
async function revise(): Promise<void> {
  const ctx = { deps: { ...deps(), review }, shuttingDown: false } as unknown as Ctx;
  await directReviseSpec.schedule(ctx);
  const [job] = await db.select().from(jobs).where(and(eq(jobs.kind, "direct_revise"), eq(jobs.subject, P02A)));
  if (!job) throw new Error("no revise job");
  expect(await directReviseSpec.run(ctx, job, new AbortController().signal)).toEqual({ done: true });
}

const newestGate = async () => (await db.select().from(gates).where(eq(gates.subjectRef, P02A)).orderBy(desc(gates.openedAt), desc(gates.id)))[0]!;

const FAILED = "The re-edit didn't pass its checks: your change couldn't be applied to the edit. Redo again with a different note, Approve as is, or Kill.";
const TAKEN = "Another edit landed first. Redo again on the new version, Approve as is, or Kill.";
const seq = async () => (await db.select({ seq: orders.seq }).from(orders).where(eq(orders.id, ORDER_ID)))[0]!.seq;

test("a revise that fails Check twice reopens review on the current version, with the reason, and keeps Rye's note", async () => {
  const old = await redone("Cut the middle.");
  const bad = success({ ops: [{ op: "drop_segment", segment: "g9" }], approve_odds: 0.5 });
  agent.enqueue(bad, bad);
  await revise();

  expect(await getPiece(db, P02A)).toMatchObject({ status: "in_review", edlVersion: 1, redoNote: null, redoCount: 1, failedStage: "revise", lastError: FAILED });
  const fresh = await newestGate();
  expect(fresh.id).not.toBe(old.id);
  expect(fresh).toMatchObject({ kind: "piece_review", status: "open", subjectVersion: 1 });
  // Rye hears the same reason the room shows, once, and nothing the room can't do.
  const said = messenger.sent.map((m) => m.text);
  expect(said).toEqual([`Piece 2 of order ${await seq()}: ${FAILED}`]);
  // His Redo note is the feedback row the Redo made; nothing records it again.
  const notes = (await db.select().from(feedbackEvents)).filter((e) => e.target === `piece:${P02A}`);
  expect(notes.map((e) => [e.stage, e.kind, e.text, e.summary])).toEqual([["edit", "taste", "Cut the middle.", `Redo note on piece ${P02A}`]]);
  // A second run of the same job (a retry after a crash) changes nothing: the piece isn't in redo now.
  const [job] = await db.select().from(jobs).where(eq(jobs.kind, "direct_revise"));
  const ctx = { deps: deps(), shuttingDown: false } as unknown as Ctx;
  const asked = agent.requests.length;
  expect(await directReviseSpec.run(ctx, job!, new AbortController().signal)).toEqual({ done: true, worked: false });
  expect(agent.requests.length).toBe(asked);
  expect((await newestGate()).id).toBe(fresh.id);
  expect(messenger.sent).toHaveLength(1);
});

test("a revise that loses the version to another edit reopens review on that edit's version", async () => {
  const old = await redone("Smaller caption phrases.");
  // Another writer (a critic fix) saves v2 while the revise runs, as saveEdl does: the row and the piece's version together.
  agent.enqueue(async () => {
    await db.insert(edls).values({ pieceId: P02A, version: 2, r2Key: "taken", madeBy: "critic_fix", checkOk: true, errors: [], warnings: [] });
    await db.update(pieces).set({ edlVersion: 2 }).where(eq(pieces.id, P02A));
    return success({ ops: [{ op: "set_captions", set: { max_words: 5 } }], approve_odds: 0.7 });
  });
  await revise();
  expect(await getPiece(db, P02A)).toMatchObject({ status: "in_review", edlVersion: 2, redoNote: null, failedStage: "revise", lastError: TAKEN });
  const fresh = await newestGate();
  expect(fresh).toMatchObject({ kind: "piece_review", status: "open", subjectVersion: 2 });
  expect(fresh.id).not.toBe(old.id);
  const said = messenger.sent.map((m) => m.text);
  expect(said).toEqual([`Piece 2 of order ${await seq()}: ${TAKEN}`]);
  expect(said.join(" ")).not.toMatch(/send (the note|it) again/i);
  // The old Redo's gate can't be decided now.
  expect(await decideGate(db, old.id, "kill", "nah", "rye", "web", old.version)).toMatchObject({ ok: false, reason: "not_allowed" });
  expect((await getPiece(db, P02A))?.status).toBe("in_review");
});

// F5 (e2e sheet): a piece whose edit never rendered has no video, and the room refuses its Approve,
// so the line after a failed re-edit offers only what works.
test("F5: after a failed re-edit, a piece with no video isn't offered Approve as is", async () => {
  await redone("Cut the middle.");
  review.set(P02A, { ...fixtureMaterials(P02A), master: null });
  const bad = success({ ops: [{ op: "drop_segment", segment: "g9" }], approve_odds: 0.5 });
  agent.enqueue(bad, bad);
  await revise();
  const noVideo = "The re-edit didn't pass its checks: your change couldn't be applied to the edit. Redo again with a different note, or Kill.";
  expect(await getPiece(db, P02A)).toMatchObject({ status: "in_review", failedStage: "revise", lastError: noVideo });
  expect(messenger.sent.map((m) => m.text)).toEqual([`Piece 2 of order ${await seq()}: ${noVideo}`]);
  expect(messenger.sent.map((m) => m.text).join(" ")).not.toContain("Approve");
});

// F8 (live order 2): a revise that stopped on its spending cap died after one try and left the piece
// in redo, where only Kill works. Now review reopens on the current version and Rye hears why, once.
test("F8: a revise that stops on its spending cap reopens review, and Rye hears it in plain words", async () => {
  const old = await redone("Cut the middle.");
  agent.enqueue((req) => ({ outcome: "error_max_budget_usd", output: null, costUsd: req.maxBudgetUsd + 0.07, turns: 2 }));
  await revise();
  const stopped = "The re-edit stopped before it finished: it reached its spending cap. Redo again with a different note, Approve as is, or Kill.";
  expect(await getPiece(db, P02A)).toMatchObject({ status: "in_review", edlVersion: 1, redoNote: null, failedStage: "revise", lastError: stopped });
  const fresh = await newestGate();
  expect(fresh.id).not.toBe(old.id);
  expect(fresh).toMatchObject({ kind: "piece_review", status: "open", subjectVersion: 1 });
  expect(messenger.sent.map((m) => m.text)).toEqual([`Piece 2 of order ${await seq()}: ${stopped}`]);
  // One run: the stop would only repeat, so nothing tried again.
  expect(agent.requests.filter((r) => r.purpose === "direct_revise")).toHaveLength(1);
});

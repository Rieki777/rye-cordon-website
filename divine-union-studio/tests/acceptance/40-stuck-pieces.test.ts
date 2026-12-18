// F9 (live on order 2, 2026-12-06): pieces Rye couldn't act on. A Redo whose
// revise job died left its piece in redo with no buttons in the room; a
// long-form whose edit failed Check sat in making with no job behind it; and
// /retry piece answered "is redo, not failed" or "is making, not failed".
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { orderAdvanceSpec } from "../../app/order-jobs.ts";
import { alertDead } from "../../app/worker.ts";
import { reviseJob } from "../../app/direct-jobs.ts";
import { edls, jobs, pieces } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { enqueue, type Job } from "../../shared/jobs.ts";
import { getPiece } from "../../shared/pieces.ts";
import { logLongWaits } from "../../shared/order-log.ts";
import { freshDirectKey } from "../../stations/10-plan/recovery.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { studioResponder } from "../helpers/fake-studio.ts";
import { ORDER_ID, longTranscript, modelPiece, routeOut, seedOrder, SOURCE_A, SOURCE_B } from "../helpers/order-plans.ts";
import { signIn, startWeb } from "../helpers/web.ts";
import { timedTranscript } from "../helpers/edl.ts";
import { SPOKEN_A, SPOKEN_B } from "../helpers/mining.ts";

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
      .where(and(inArray(jobs.status, ["queued", "failed"]), notInArray(jobs.kind, RECURRING)));
  }
}

/** One planned and approved order of these model pieces, made on the fake studio with this Director. */
async function madeOrder(piecesOut: Record<string, unknown>[], direct?: (prompt: string) => unknown, long = false): Promise<void> {
  await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "A long one from the session.",
    sources: [
      { sourceId: SOURCE_A, transcript: long ? longTranscript(300) : timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: long ? longTranscript(300) : timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "a long one", videos: [1, 2] }])),
    success({ pieces: piecesOut, shoot_list: [], questions: [], deferred: [] }),
  );
  await settle(1);
  const studio = studioResponder();
  t.agent.otherwise((req) => (direct && req.purpose === "direct" ? success(direct(req.prompt), 0.1, 2) : studio(req)));
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:a`));
  await settle(6);
}

const LONG = { format: "longform", platforms: ["youtube_long"], length_sec: { min: 60, max: 240 }, hook_variants: 1, intent: "The whole session" };

test("F9: a long-form whose Director edits fail Check reaches review, never sits in making", async () => {
  await madeOrder([modelPiece(LONG)], () => ({ segments: [] }), true);
  const [p] = await t.db.select().from(pieces);
  expect([p!.status, p!.step]).toEqual(["in_review", "review"]);
}, 120_000);

const SHORT = { length_sec: { min: 3, max: 30 }, intent: "The aura tax" };
const P1 = `${ORDER_ID}-p01`;

/** The order driver's pass, as its job would run it. */
const driverPass = () => orderAdvanceSpec.run(t.app.ctx, { subject: ORDER_ID } as Job, new AbortController().signal);

/** A job that died before F9 landed: dead, its consequences already run (so onDead never runs for it). */
async function deadJob(job: Parameters<typeof enqueue>[1], error: string): Promise<string> {
  const { id } = await enqueue(t.db, job);
  await t.db.update(jobs).set({ status: "dead", lastError: error, finishedAt: new Date(), deadNote: "", alertedAt: new Date() }).where(eq(jobs.id, id));
  return id;
}

/** The piece as order 2's piece 1 was: in redo with Rye's note, its revise dead, nothing running. */
async function stuckInRedo(note: string): Promise<string> {
  await t.db.update(pieces).set({ status: "redo", redoNote: note }).where(eq(pieces.id, P1));
  const piece = (await getPiece(t.db, P1))!;
  return deadJob(reviseJob(P1, piece.edlVersion, { note }, piece.lane), "Dead job: direct_revise: error_max_budget_usd");
}

test("F9: a Redo whose revise job dies goes back to review with Redo and Kill, never sits in redo", async () => {
  await madeOrder([modelPiece(SHORT)]);
  expect((await getPiece(t.db, P1))?.status).toBe("in_review");
  const web = await startWeb(t);
  try {
    const api = await signIn(t, web.base, "1");
    const room = (await (await api(`/api/orders/${ORDER_ID}/review`)).json()) as { pieces: { gate: { id: string; version: number } }[] };
    // Every revise run stops short (not a final stop), so the job retries and dies.
    t.agent.otherwise((req) => (req.purpose === "direct_revise" ? { outcome: "error_during_execution", output: null, costUsd: 0.01, turns: 1 } : studioResponder()(req)));
    await api(`/api/gates/${room.pieces[0]!.gate.id}/decide`, { body: { decision: "redo", version: room.pieces[0]!.gate.version, note: "Start on the price." } });
    await settle(8);
  } finally {
    await web.stop();
  }
  const [revise] = await t.db.select().from(jobs).where(eq(jobs.kind, "direct_revise"));
  expect(revise?.status).toBe("dead");
  const piece = await getPiece(t.db, P1);
  expect(piece).toMatchObject({ status: "in_review", step: "review" });
  expect(piece?.lastError).toMatch(/^The re-edit stopped before it finished: its job kept failing\. Redo again with a different note, or Kill\.$/);
  expect((await latestGate(t.db, P1))?.status).toBe("open");
  // Rye's alert waits a minute for the order's other dead jobs; its words are on the job now.
  expect(revise?.deadNote).toBe(" It's back in the review room on its last version.");
}, 120_000);

test("F9: /retry piece on a piece stuck in redo runs its Redo again, with the note kept", async () => {
  await madeOrder([modelPiece(SHORT)]);
  const dead = await stuckInRedo("Start on the price.");
  await t.app.handle(command("retry", "piece 1 1"));
  expect(t.messenger.texts().at(-1)).toBe("Retrying piece 1 of order 1 from its Redo, with your note.");
  const [job] = await t.db.select().from(jobs).where(eq(jobs.id, dead));
  expect(job).toMatchObject({ status: "queued", attempts: 0 });
  expect((job!.payload as { note: string }).note).toBe("Start on the price.");
  await settle(6);
  // The studio's revise answers no ops, which Check passes: a new version comes back to review.
  expect(await getPiece(t.db, P1)).toMatchObject({ status: "in_review", edlVersion: 2 });
}, 120_000);

test("F9: a piece left in redo by a revise that died earlier goes back to review on the order's next pass", async () => {
  await madeOrder([modelPiece(SHORT)]);
  await stuckInRedo("Start on the price.");
  await driverPass();
  expect(await getPiece(t.db, P1)).toMatchObject({ status: "in_review", redoNote: null });
  expect((await latestGate(t.db, P1))?.status).toBe("open");
  expect(t.messenger.texts().at(-1)).toBe("Piece 1 of order 1: The re-edit stopped before it finished: its job stopped (it hit a spending cap). Redo again with a different note, or Kill.");
}, 120_000);

/** The long-form as order 2's piece 2 was: making, its edit failed Check, its last job dead, nothing running. */
async function stuckInMaking(): Promise<void> {
  await madeOrder([modelPiece(LONG)], () => ({ segments: [] }), true);
  await t.db.update(pieces).set({ status: "making", step: "package" }).where(eq(pieces.id, P1));
  await deadJob({ kind: "package", subject: P1, idempotencyKey: `package:${P1}:dead`, laneId: "divine-union" }, "packaging stopped");
}

test("F9: /retry piece on a long-form stuck in making gives it a fresh Director pass", async () => {
  await stuckInMaking();
  const [before] = await t.db.select().from(edls).where(eq(edls.pieceId, P1));
  expect(before?.checkOk).toBe(false);
  await t.app.handle(command("retry", "piece 1 1"));
  expect(t.messenger.texts().at(-1)).toBe("Retrying piece 1 of order 1 from packaging.");
  const [fresh] = await t.db.select().from(jobs).where(eq(jobs.idempotencyKey, freshDirectKey(P1, 1)));
  expect(fresh?.status).toBe("queued");
  // The Director makes v2, and the piece walks on to review with it.
  await settle(8);
  expect(await getPiece(t.db, P1)).toMatchObject({ status: "in_review", step: "review", edlVersion: 2 });
  const [v2] = await t.db.select().from(edls).where(and(eq(edls.pieceId, P1), eq(edls.version, 2)));
  expect(v2?.madeBy).toBeDefined();
}, 120_000);

test("F9: a long-form stuck in making fails where Rye can retry it on the order's next pass, and /retry order picks it up", async () => {
  await stuckInMaking();
  await driverPass();
  expect(await getPiece(t.db, P1)).toMatchObject({ status: "failed", failedStage: "package", lastError: "packaging stopped" });
  await t.app.handle(command("retry", "order 1"));
  expect(t.messenger.texts().at(-1)).toBe("Retrying 1 failed piece of order 1.");
  expect(await getPiece(t.db, P1)).toMatchObject({ status: "making", step: null });
  const [fresh] = await t.db.select().from(jobs).where(eq(jobs.idempotencyKey, freshDirectKey(P1, 1)));
  expect(fresh?.status).toBe("queued");
}, 120_000);

test("F9: a Director job that dies fails its piece at the edit, with a /retry line", async () => {
  await madeOrder([modelPiece(SHORT)], () => {
    throw new Error("Director down");
  });
  // Out of tries: the job is dead, and the worker's dead-job pass runs its consequences.
  await t.db.update(jobs).set({ status: "dead", lastError: "Director down", finishedAt: new Date() }).where(eq(jobs.kind, "direct"));
  await alertDead(t.app.ctx);
  const piece = await getPiece(t.db, P1);
  expect([piece?.status, piece?.failedStage, piece?.lastError]).toEqual(["failed", "direct", "Director down"]);
  const [direct] = await t.db.select().from(jobs).where(eq(jobs.kind, "direct"));
  expect(direct?.deadNote).toBe(" /retry piece 1 1 tries again, or Kill it in the review room.");
}, 120_000);

// Item 4 (batch C): production logged only errors, so nobody could follow an order on Railway.
test("item 4: one plain log line per order step, with the order, the piece id, the step, the outcome and the spend, never the brief", async () => {
  const lines: string[] = [];
  const spy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(" ")));
  try {
    await madeOrder([modelPiece(SHORT)]);
  } finally {
    spy.mockRestore();
  }
  const steps = lines.filter((l) => /^order \d+/.test(l));
  const money = /, \$\d+\.\d\d so far$/;
  for (const l of steps) expect(l).toMatch(money);
  const said = steps.map((l) => l.replace(money, ""));
  expect(said).toContain("order 1: plan v1 out for review");
  expect(said).toContain("order 1: plan review approved (telegram)");
  for (const step of ["mine", "direct", "render_master", "package"]) expect(said).toContain(`order 1 piece 1 (${P1}): ${step} started`);
  expect(said).toContain(`order 1 piece 1 (${P1}): review open for Rye`);
  expect(said).toContain("order 1: pieces in the making");
  // One line per change: a step walked twice is logged once.
  expect(new Set(said).size).toBe(said.length);
  expect(lines.join("\n")).not.toContain("A long one from the session.");
}, 120_000);

/** Order 2's long-form, as it sat: in making for hours, its driver waiting on a child job nothing took. */
async function waitingLong(): Promise<string> {
  await madeOrder([modelPiece(SHORT)]);
  const hoursAgo = new Date(Date.now() - 2 * 3_600_000);
  await t.db.update(pieces).set({ status: "making", step: "enhance", updatedAt: hoursAgo }).where(eq(pieces.id, P1));
  const { id: driver } = await enqueue(t.db, { kind: "piece_advance", subject: P1, idempotencyKey: `piece_advance:${P1}:held`, laneId: "divine-union" });
  const { id: child } = await enqueue(t.db, { kind: "enhance_order", subject: ORDER_ID, idempotencyKey: `enhance_order:${ORDER_ID}:held`, laneId: "divine-union", parentId: driver, runAfter: hoursAgo });
  await t.db.update(jobs).set({ updatedAt: hoursAgo }).where(inArray(jobs.id, [driver, child]));
  return child;
}

test("F9 follow-up: a piece in making for over 30 minutes is a log line naming the jobs it waits on", async () => {
  await waitingLong();
  const lines: string[] = [];
  expect(await logLongWaits(t.db, { orderId: ORDER_ID }, (l) => lines.push(l))).toBe(1);
  const line = lines[0]!;
  expect(line.startsWith(`order 1 piece 1 (${P1}): making at enhance for 2 h 0 min; live jobs: enhance_order queued (attempts 0/5, lease until none, next run `)).toBe(true);
  expect(line).toMatch(/; piece_advance queued \(attempts 0\/5, lease until none, next run \S+, waiting on 1 child job\)$/);
}, 120_000);

test("F9 follow-up: /retry piece on a long wait says what it waits on, and queues an overdue job again", async () => {
  const child = await waitingLong();
  await t.app.handle(command("retry", "piece 1 1"));
  expect(t.messenger.texts().at(-1)).toMatch(/^Piece 1 of order 1 has been making since \d{1,2}:\d\d [ap]m, waiting on the cleanup pass\. It was due at \d{1,2}:\d\d [ap]m and nothing has taken it\. It's queued again; if it sits, check that the worker service is running\.$/);
  const [job] = await t.db.select().from(jobs).where(eq(jobs.id, child));
  expect(job!.runAfter.getTime()).toBeGreaterThan(Date.now() - 60_000);
}, 120_000);

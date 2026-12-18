// F9: stuckOf (stations/10-plan/recovery.ts) names a piece Rye can't act on:
// in redo or making, nothing of its own pending, leased or retrying, and its
// last job dead. Anything still running, or a dead job that isn't the last
// word on the piece, is not stuck.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { reviseJob } from "../../app/direct-jobs.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs, orderFiles, orders, pieces, sourceMedia, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue, type NewJob } from "../../shared/jobs.ts";
import { getPiece } from "../../shared/pieces.ts";
import { stuckOf } from "../../stations/10-plan/recovery.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { P01, seedMakingOrder } from "../helpers/mining.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, sourceMedia, pieces, jobs]) await db.delete(t);
  await seedMakingOrder(db, new MemoryBlobStore(), "divine-union");
});

async function job(input: Omit<NewJob, "laneId">, status: "queued" | "running" | "failed" | "done" | "dead"): Promise<string> {
  const { id } = await enqueue(db, { ...input, laneId: "divine-union" });
  await db.update(jobs).set({ status, lastError: status === "dead" ? "it died" : null }).where(eq(jobs.id, id));
  return id;
}

const piece = async () => (await getPiece(db, P01))!;
const redo = (note: string | null) => db.update(pieces).set({ status: "redo", redoNote: note }).where(eq(pieces.id, P01));

test("a piece in making whose last job died, with nothing running, is stuck", async () => {
  await db.update(pieces).set({ status: "making" }).where(eq(pieces.id, P01));
  await job({ kind: "direct", subject: P01, idempotencyKey: "d1" }, "done");
  const id = await job({ kind: "package", subject: P01, idempotencyKey: "p1" }, "dead");
  expect(await stuckOf(db, await piece())).toEqual({ status: "making", jobId: id, kind: "package", error: "it died" });
});

test("a piece with any job of its own pending, leased or retrying is not stuck", async () => {
  await db.update(pieces).set({ status: "making" }).where(eq(pieces.id, P01));
  await job({ kind: "package", subject: P01, idempotencyKey: "p1" }, "dead");
  for (const [n, status] of (["queued", "running", "failed"] as const).entries()) {
    const id = await job({ kind: "piece_advance", subject: P01, idempotencyKey: `a${n}` }, status);
    expect(await stuckOf(db, await piece()), status).toBeNull();
    await db.delete(jobs).where(eq(jobs.id, id));
  }
});

test("a piece whose last job finished is not stuck, and neither is one in review or failed", async () => {
  await db.update(pieces).set({ status: "making" }).where(eq(pieces.id, P01));
  await job({ kind: "package", subject: P01, idempotencyKey: "p1" }, "dead");
  await job({ kind: "cover", subject: P01, idempotencyKey: "c1" }, "done");
  expect(await stuckOf(db, await piece())).toBeNull();
  await db.delete(jobs);
  await job({ kind: "package", subject: P01, idempotencyKey: "p1" }, "dead");
  for (const status of ["in_review", "failed"] as const) {
    await db.update(pieces).set({ status }).where(eq(pieces.id, P01));
    expect(await stuckOf(db, await piece()), status).toBeNull();
  }
});

test("a redo is stuck only when the revise of the note it holds now died", async () => {
  await redo("Start on the price.");
  // An older Redo's revise died; this note's revise isn't made yet: not stuck.
  await job(reviseJob(P01, 0, { note: "An older note." }, "divine-union"), "dead");
  expect(await stuckOf(db, await piece())).toBeNull();
  const id = await job(reviseJob(P01, 0, { note: "Start on the price." }, "divine-union"), "dead");
  expect(await stuckOf(db, await piece())).toMatchObject({ status: "redo", jobId: id, kind: "direct_revise" });
  // A voice Redo still waiting on its words has no note yet: never stuck.
  await redo(null);
  expect(await stuckOf(db, await piece())).toBeNull();
});

test("a critic's revise that died is not the Redo's", async () => {
  await redo("Start on the price.");
  await job(reviseJob(P01, 0, { note: "Start on the price.", critic: true }, "divine-union"), "dead");
  expect(await stuckOf(db, await piece())).toBeNull();
});

// Item 4 (Ask and Learn batch C): the order step log line, and a piece's step
// written only when it changes (so updated_at says when it last moved).
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { jobs, orderFiles, orders, pieces, sourceMedia, spendLedger, transcripts, uploads } from "../../shared/db/schema.ts";
import { orderOfPiece, stepLine } from "../../shared/order-log.ts";
import { setPieceStep } from "../../shared/status.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { P01, seedMakingOrder } from "../helpers/mining.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  for (const t of [orders, orderFiles, uploads, transcripts, sourceMedia, pieces, jobs, spendLedger]) await db.delete(t);
  await seedMakingOrder(db, new MemoryBlobStore(), "divine-union");
});

test("a step line names the order, the piece and its id, the step, the outcome and the spend so far", async () => {
  expect(await stepLine(db, { orderId: ORDER_ID, pieceId: P01, step: "direct", outcome: "started" })).toBe(`order 1 piece 1 (${P01}): direct started, $0.00 so far`);
  expect(await stepLine(db, { orderId: ORDER_ID, step: "plan", outcome: "v2 out for review" })).toBe("order 1: plan v2 out for review, $0.00 so far");
  expect(orderOfPiece(`${ORDER_ID}-p02a`)).toBe(ORDER_ID);
});

test("a piece's step is written only when it changes", async () => {
  expect(await setPieceStep(db, P01, "direct")).toBe(true);
  const [first] = await db.select({ updatedAt: pieces.updatedAt }).from(pieces).where(eq(pieces.id, P01));
  expect(await setPieceStep(db, P01, "direct")).toBe(false);
  const [again] = await db.select({ updatedAt: pieces.updatedAt }).from(pieces).where(eq(pieces.id, P01));
  expect(again!.updatedAt.getTime()).toBe(first!.updatedAt.getTime());
  expect(await setPieceStep(db, P01, null)).toBe(true);
  expect(await setPieceStep(db, P01, null)).toBe(false);
});

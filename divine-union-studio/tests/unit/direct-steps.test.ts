// WP 1.4's flow steps: one mine job per order and lane however many pieces
// ask, a piece with no moment fails loudly, a dead job names its error, and
// direct is done once the piece has an EDL.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Ctx } from "../../app/context.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs, moments, pieces } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { setPieceEdlVersion } from "../../shared/status.ts";
import { directStep, mineStep, mineSubject, parseMineSubject } from "../../stations/12-direct/steps.ts";
import { createTestDb } from "../helpers/db.ts";
import { ORDER_ID } from "../helpers/order-plans.ts";
import { sql } from "drizzle-orm";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  for (const t of [jobs, pieces, moments]) await db.delete(t);
  const row = (id: string) => ({ id, orderId: ORDER_ID, n: 1, lane: "divine-union", series: null, format: "short" as const, status: "making" as const, spec: {}, planVersion: 1 });
  await db.insert(pieces).values([row(`${ORDER_ID}-p01`), row(`${ORDER_ID}-p02`)]);
});

const at = (pieceId: string) => ({ ctx: { deps: { db } } as unknown as Ctx, orderId: ORDER_ID, pieceId: `${ORDER_ID}-${pieceId}`, driverJobId: null });

test("the subject names the order and the lane", () => {
  expect(mineSubject(ORDER_ID, "divine-union")).toBe(`${ORDER_ID}:divine-union`);
  expect(parseMineSubject(`${ORDER_ID}:regen-civics`)).toEqual({ orderId: ORDER_ID, lane: "regen-civics" });
});

test("two pieces of a lane ask for one mine job; once it is done, none", async () => {
  const [a] = await mineStep.enqueue(at("p01"));
  await enqueue(db, a!);
  const [b] = await mineStep.enqueue(at("p02"));
  expect(b?.idempotencyKey).toBe(a?.idempotencyKey);
  expect(a).toMatchObject({ kind: "mine", subject: `${ORDER_ID}:divine-union`, laneId: "divine-union", payload: { order_id: ORDER_ID, lane: "divine-union" } });
  await db.update(jobs).set({ status: "done" });
  expect(await mineStep.enqueue(at("p02"))).toEqual([]);
  // Done, but this piece got no moment: it fails, saying so.
  expect(await mineStep.done(at("p01"))).toBe(false);
  expect(await mineStep.failed!(at("p01"))).toBe("no moment in the footage fits this piece");
});

test("a dead mine job fails the piece with its error; a new attempt gets a new key", async () => {
  const [a] = await mineStep.enqueue(at("p01"));
  await enqueue(db, a!);
  await db.execute(sql`UPDATE jobs SET status = 'dead', last_error = 'the miner stopped'`);
  expect(await mineStep.failed!(at("p01"))).toBe("mining failed: the miner stopped");
  const [again] = await mineStep.enqueue(at("p01"));
  expect(again?.idempotencyKey).toBe(`mine:${ORDER_ID}:divine-union:1`);
});

test("direct is done once the piece has an EDL", async () => {
  expect(await directStep.done(at("p01"))).toBe(false);
  expect(await directStep.enqueue(at("p01"))).toEqual([expect.objectContaining({ kind: "direct", subject: `${ORDER_ID}-p01`, idempotencyKey: `direct:${ORDER_ID}-p01:0` })]);
  await setPieceEdlVersion(db, `${ORDER_ID}-p01`, 1);
  expect(await directStep.done(at("p01"))).toBe(true);
});

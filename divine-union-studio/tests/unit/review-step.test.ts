// M1 1.7 in 1.2's flow: the review step is the last piece step. A piece that
// reaches it goes to review, its piece_review gate opens and the order card
// is pinged; the step is then done, and a second walk changes nothing.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { gates, jobs, orders, pieces } from "../../shared/db/schema.ts";
import { PIECE_GROUPS, StepRegistry, advance } from "../../stations/10-plan/flow.ts";
import { registerOrderSteps } from "../../stations/10-plan/steps.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { FIXTURE_FILLS } from "../helpers/review.ts";
import { fillsOf } from "../../shared/piece-fills.ts";
import { openPieceReview, reviewStep } from "../../stations/05-review/piece-review.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const ORDER = "01J8X00000000000000000ABCD";
const PIECE = `${ORDER}-p01`;

async function seed() {
  await t.db.insert(orders).values({ id: ORDER, lane: "regen-civics", status: "producing", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  await t.db.insert(pieces).values({ id: PIECE, orderId: ORDER, n: 1, lane: "regen-civics", series: null, format: "short", status: "making", spec: { fills: FIXTURE_FILLS }, planVersion: 1, edlVersion: 1 });
}

test("a piece that reaches the review step goes to review with one open gate, and the card is pinged", async () => {
  await seed();
  const registry = new StepRegistry();
  registerOrderSteps(registry);
  expect(registry.has("review")).toBe(true);
  const s = { ctx: t.app.ctx, orderId: ORDER, pieceId: PIECE, driverJobId: null };
  const log: string[] = [];
  const first = await advance(registry, PIECE_GROUPS, s, { log: (l) => log.push(l) });
  expect(first).toEqual({ state: "waiting", at: "review" });
  const [row] = await t.db.select().from(pieces).where(eq(pieces.id, PIECE));
  expect([row?.status, row?.step]).toEqual(["in_review", "review"]);
  const open = await t.db.select().from(gates).where(and(eq(gates.subjectRef, PIECE), eq(gates.status, "open")));
  expect(open.map((g) => [g.kind, g.laneId])).toEqual([["piece_review", "regen-civics"]]);
  expect((await t.db.select().from(jobs).where(eq(jobs.kind, "review_ping"))).map((j) => j.subject)).toEqual([ORDER]);

  const again = await advance(registry, PIECE_GROUPS, s, { log: () => undefined });
  expect(again).toEqual({ state: "finished" });
  expect(await t.db.select().from(gates).where(eq(gates.subjectRef, PIECE))).toHaveLength(1);
});

test("a piece's fills are order/1's, named f1, f2 in their order; a bad entry is skipped and keeps its number", () => {
  const named = fillsOf({ spec: { fills: [FIXTURE_FILLS[0], { kind: "nope" }, FIXTURE_FILLS[1]] } });
  expect(named.map((f) => [f.id, f.kind, f.show])).toEqual([
    ["f1", "broll", "hands pressing seeds into wet soil"],
    ["f3", "overlay", "a card: 3 weeks to sprout"],
  ]);
  expect(fillsOf({ spec: {} })).toEqual([]);
});

test("opening a review is one transaction: if the gate can't open, the piece is still making", async () => {
  await seed();
  await t.db.execute(sql`RENAME TABLE gates TO gates_away`);
  try {
    await expect(openPieceReview(t.db, PIECE)).rejects.toThrow();
  } finally {
    await t.db.execute(sql`RENAME TABLE gates_away TO gates`);
  }
  const [row] = await t.db.select().from(pieces).where(eq(pieces.id, PIECE));
  expect([row?.status, row?.step]).toEqual(["making", null]);
});

test("the review step is done only with a gate on the piece's current EDL version", async () => {
  await seed();
  const s = { ctx: t.app.ctx, orderId: ORDER, pieceId: PIECE, driverJobId: null };
  // In review with no gate (a half-open review): not done, and the step opens it.
  await t.db.update(pieces).set({ status: "in_review" }).where(eq(pieces.id, PIECE));
  expect(await reviewStep.done(s)).toBe(false);
  await reviewStep.enqueue(s);
  expect(await reviewStep.done(s)).toBe(true);
  const [gate] = await t.db.select().from(gates).where(eq(gates.subjectRef, PIECE));
  expect(gate).toMatchObject({ status: "open", subjectVersion: 1 });
  // The gate is on v1; a v2 of the piece isn't reviewed yet.
  await t.db.update(pieces).set({ edlVersion: 2 }).where(eq(pieces.id, PIECE));
  expect(await reviewStep.done(s)).toBe(false);
});

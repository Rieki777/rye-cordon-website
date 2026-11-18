// M1 1.7: decideGates(), the batch behind "Approve the 19". One transaction,
// one decision per gate; a gate decided meanwhile is skipped and reported;
// long-form never goes through a batch; versions are respected; Telegram
// and the web racing on the same pieces never decide one twice.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents, gates, pieces } from "../../shared/db/schema.ts";
import { decideGate, decideGates, getGate, openGate, type GateRow } from "../../shared/gates.ts";
import { FixtureReviewSource } from "../../shared/review-source.ts";
import { createTestDb } from "../helpers/db.ts";
import { seedReviewOrder } from "../helpers/review.ts";

let db: Db;
let drop: () => Promise<void>;
let source: FixtureReviewSource;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(() => {
  source = new FixtureReviewSource();
});

const statusOf = async (ids: string[]) =>
  Promise.all(ids.map(async (id) => (await db.select({ s: pieces.status }).from(pieces).where(eq(pieces.id, id)))[0]!.s));
const approveAll = (gs: GateRow[]) => gs.map((g) => ({ gateId: g.id, decision: "approve" as const, version: g.version }));

test("a batch approves every piece, one gate decision each, in one transaction", async () => {
  const { orderId, pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}, {}]);
  const res = await decideGates(db, approveAll(gs), "rye", "web");
  expect(res.skipped).toEqual([]);
  expect(res.decided.map((g) => [g.subjectRef, g.status, g.decidedVia, g.version])).toEqual(
    pieceIds.map((id) => [id, "approved", "web", 1]),
  );
  expect(await statusOf(pieceIds)).toEqual(["approved", "approved", "approved"]);
  const decidedAt = new Set(res.decided.map((g) => g.decidedAt?.getTime()));
  expect(decidedAt.size).toBe(1);
  expect(orderId).toBeTruthy();
});

test("all or nothing: an error part way rolls every decision back", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{ critic: "flagged" }, { critic: "flagged" }, { critic: "flagged" }]);
  // The last gate in id order breaks mid-decision: a compare gate whose trial sample is missing throws a plain error.
  const broken = await openGate(db, { laneId: "regen-civics", kind: "compare", subjectRef: "trial-sample-gone" });
  const items = [
    ...gs.map((g) => ({ gateId: g.id, decision: "approve" as const, version: g.version, opts: { review: { critic: "flagged" as const } } })),
    { gateId: broken.id, decision: "a" as const, version: broken.version },
  ];
  await expect(decideGates(db, items, "rye", "web")).rejects.toThrow(/no trial sample/);
  expect(await statusOf(pieceIds)).toEqual(["in_review", "in_review", "in_review"]);
  for (const g of gs) expect((await getGate(db, g.id))?.status).toBe("open");
  const rows = await db.select().from(feedbackEvents);
  expect(rows.filter((r) => pieceIds.some((id) => r.target === `piece:${id}`))).toEqual([]);
});

test("a piece decided meanwhile is skipped and reported; the rest are approved", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}, {}]);
  // Rye redoes the middle one on his phone after the board loaded.
  expect((await decideGate(db, gs[1]!.id, "redo", "no", "rye", "web", gs[1]!.version)).ok).toBe(true);
  const res = await decideGates(db, approveAll(gs), "rye", "web");
  expect(res.decided.map((g) => g.subjectRef)).toEqual([pieceIds[0], pieceIds[2]]);
  expect(res.skipped).toEqual([{ gateId: gs[1]!.id, reason: "already_decided" }]);
  expect(await statusOf(pieceIds)).toEqual(["approved", "redo", "approved"]);
});

test("long-form is never approved by a batch, but approves on its own", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, { format: "longform" }, { format: "episode" }]);
  const res = await decideGates(db, approveAll(gs), "rye", "telegram");
  expect(res.decided.map((g) => g.subjectRef)).toEqual([pieceIds[0]]);
  expect(res.skipped.map((s) => [s.gateId, s.reason])).toEqual([
    [gs[1]!.id, "not_allowed"],
    [gs[2]!.id, "not_allowed"],
  ]);
  expect(res.skipped[0]?.why).toMatch(/longform: it needs its own Approve/);
  expect(await statusOf(pieceIds)).toEqual(["approved", "in_review", "in_review"]);
  expect((await decideGate(db, gs[1]!.id, "approve", null, "rye", "web", gs[1]!.version)).ok).toBe(true);
});

test("versions are respected: an item with an old version is skipped", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}]);
  await db.update(gates).set({ version: 5 }).where(eq(gates.id, gs[0]!.id));
  const res = await decideGates(db, approveAll(gs), "rye", "web");
  expect(res.skipped).toEqual([{ gateId: gs[0]!.id, reason: "already_decided" }]);
  expect(await statusOf(pieceIds)).toEqual(["in_review", "approved"]);
});

test("Telegram and the web racing: each piece is decided once, and both answers add up", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}, {}, {}]);
  const [tg, web] = await Promise.all([
    decideGates(db, approveAll(gs), "rye", "telegram"),
    decideGates(db, approveAll([...gs].reverse()), "rye", "web"),
  ]);
  expect(tg.decided.length + web.decided.length).toBe(4);
  expect(tg.skipped.length + web.skipped.length).toBe(4);
  for (const s of [...tg.skipped, ...web.skipped]) expect(s.reason).toBe("already_decided");
  expect(await statusOf(pieceIds)).toEqual(["approved", "approved", "approved", "approved"]);
  const all = await Promise.all(gs.map((g) => getGate(db, g.id)));
  expect(all.every((g) => g?.version === 1)).toBe(true);
});

test("a single web decision racing the Telegram batch: one wins, the other is told", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}]);
  const [batch, single] = await Promise.all([
    decideGates(db, approveAll(gs), "rye", "telegram"),
    decideGate(db, gs[0]!.id, "kill", "nope", "rye", "web", gs[0]!.version),
  ]);
  const s = await statusOf(pieceIds);
  if (single.ok) {
    expect(s).toEqual(["killed", "approved"]);
    expect(batch.skipped).toEqual([{ gateId: gs[0]!.id, reason: "already_decided" }]);
  } else {
    expect(single.reason).toBe("already_decided");
    expect(s).toEqual(["approved", "approved"]);
  }
});

test("a batch naming one gate twice is refused before anything runs", async () => {
  const { gates: gs } = await seedReviewOrder(db, source, [{}]);
  await expect(decideGates(db, [...approveAll(gs), ...approveAll(gs)], "rye", "web")).rejects.toThrow(/twice/);
});

// Ask and Learn G2 and G7 (Rye's answer 3): every Approve, Redo and Kill on a
// piece is a review with the piece as Rye saw it, words or none, and the
// planner reads a tally of them per kind of piece.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { edls, feedback, feedbackEvents, pieces, renders } from "../../shared/db/schema.ts";
import { unfoldedTaste } from "../../shared/feedback-events.ts";
import { decideGate, getGate } from "../../shared/gates.ts";
import { lessonsFor } from "../../shared/lessons.ts";
import { pieceTally, tallySection } from "../../shared/piece-verdicts.ts";
import { FixtureReviewSource } from "../../shared/review-source.ts";
import { createTestDb } from "../helpers/db.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { applyLessonOps, buildLessonsPrompt } from "../../stations/05-review/learn.ts";

let db: Db;
let drop: () => Promise<void>;
let source: FixtureReviewSource;
beforeEach(async () => {
  ({ db, drop } = await createTestDb());
  source = new FixtureReviewSource();
});
afterEach(() => drop());

const reviews = () => db.select().from(feedback).orderBy(feedback.id);

test("a bare Approve keeps the piece as Rye saw it: intent, kind, hook kept, length, platforms, the Director's odds", async () => {
  const { orderId, seq, pieceIds: [id], gates: [g] } = await seedReviewOrder(db, source, [{}], "divine-union");
  await db.update(pieces).set({ spec: { intent: "The aura tax", platforms: ["youtube_short", "tiktok"], length_sec: { min: 20, max: 40 } } }).where(eq(pieces.id, id!));
  await db.insert(edls).values({ pieceId: id!, version: 1, r2Key: "k", madeBy: "director", checkOk: true, errors: [], warnings: [], approveOdds: 0.72 });
  await db.insert(renders).values({
    id: "01JRENDER0000000000000000M",
    pieceId: id!,
    orderId,
    edlVersion: 1,
    variantKey: "master",
    aspect: "9:16",
    lengthId: "l1",
    hookId: "h1",
    role: "master",
    recipeHash: "a".repeat(64),
    status: "done",
    platforms: ["youtube_short"],
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 31.04,
    flags: [],
  });
  const res = await decideGate(db, g!.id, "approve", null, "rye", "web", g!.version, { choice: { hook: "h2", platforms: { tiktok: false } }, review: { hooks: ["h1", "h2"] } });
  expect(res).toMatchObject({ ok: true });
  const [r] = await reviews();
  expect(r).toMatchObject({ clipId: id, sourceId: orderId, lane: "divine-union", verdict: "approve", text: null, approveOdds: 0.72, firstPass: true, gateId: g!.id, foldedAt: null });
  expect(r!.clip).toEqual({
    kind: "piece",
    code: `${seq}-1`,
    piece_id: id,
    lane: "divine-union",
    series: null,
    format: "short",
    piece_kind: "short",
    intent: "The aura tax",
    platforms: ["youtube_short"],
    length_sec: 31,
    target_sec: { min: 20, max: 40 },
    hook: "h2",
    approve_odds: 0.72,
    edl_version: 1,
    redos: 0,
  });
  if (res.ok) expect(res.feedbackId).toBe(r!.id);
});

test("Redo and Kill are reviews too; their words point at the review, so the lessons run reads them once", async () => {
  const { pieceIds: [a, b], gates: [ga, gb] } = await seedReviewOrder(db, source, [{}, {}], "divine-union");
  expect((await decideGate(db, ga!.id, "redo", "Hold the stare longer.", "rye", "web", ga!.version)).ok).toBe(true);
  expect((await decideGate(db, gb!.id, "kill", null, "rye", "web", gb!.version)).ok).toBe(true);
  // The Kill's why comes after: it joins the Kill's review.
  const killed = (await getGate(db, gb!.id))!;
  expect((await decideGate(db, gb!.id, "kill", "Never end on the explanation.", "rye", "telegram", killed.version)).ok).toBe(true);
  const rows = await reviews();
  expect(rows.map((r) => [r.clipId, r.verdict, r.text, r.firstPass])).toEqual([
    [a, "redo", "Hold the stare longer.", true],
    [b, "kill", "Never end on the explanation.", true],
  ]);
  const notes = await db.select().from(feedbackEvents).orderBy(feedbackEvents.id);
  expect(notes.map((e) => [e.text, e.reviewId])).toEqual([
    ["Hold the stare longer.", rows[0]!.id],
    ["Never end on the explanation.", rows[1]!.id],
  ]);
  expect(await unfoldedTaste(db, "divine-union")).toEqual([]);
});

test("the tally counts verdicts per kind of piece in the lane, over the last 30 days", async () => {
  const { pieceIds, gates: gs } = await seedReviewOrder(db, source, [{}, {}, {}, { format: "longform" }], "divine-union");
  await db.update(pieces).set({ series: "ministry" }).where(eq(pieces.id, pieceIds[2]!));
  const [g1, g2, g3, g4] = gs;
  await decideGate(db, g1!.id, "approve", null, "rye", "web", g1!.version);
  await decideGate(db, g2!.id, "kill", null, "rye", "web", g2!.version);
  // Piece 3 got its series after its gate opened: the review reads the piece as it is when decided.
  await decideGate(db, g3!.id, "redo", "Faster.", "rye", "web", g3!.version);
  await decideGate(db, g4!.id, "approve", null, "rye", "web", g4!.version);
  // Another lane's reviews and old ones stay out.
  const other = await seedReviewOrder(db, source, [{}], "regen-civics");
  await decideGate(db, other.gates[0]!.id, "kill", null, "rye", "web", other.gates[0]!.version);
  const now = new Date();
  expect(await pieceTally(db, "divine-union", now)).toEqual([
    { kind: "short", approved: 1, redone: 0, killed: 1 },
    { kind: "longform", approved: 1, redone: 0, killed: 0 },
    { kind: "short ministry", approved: 0, redone: 1, killed: 0 },
  ]);
  expect(await pieceTally(db, "divine-union", new Date(now.getTime() + 31 * 24 * 3_600_000))).toEqual([]);
  expect(tallySection(await pieceTally(db, "regen-civics", now)).join("\n")).toContain("- short: 0 approved, 0 redone, 1 killed");
  expect(tallySection([]).join("\n")).toContain("(no pieces decided yet)");
});

test("G7: a lesson about what to make, drawn from piece verdicts, is staged order, so the planner reads it", async () => {
  const { gates: [g1, g2] } = await seedReviewOrder(db, source, [{ format: "explainer" }, { format: "explainer" }], "divine-union");
  await decideGate(db, g1!.id, "kill", null, "rye", "web", g1!.version);
  await decideGate(db, g2!.id, "kill", "Too much talking.", "rye", "web", g2!.version);
  const fresh = await reviews();
  // The lessons run sees each piece as Rye saw it.
  expect(buildLessonsPrompt([], fresh, [])).toContain('"piece_kind":"explainer"');
  const ops = [
    { op: "add" as const, text: "Plan no explainers: Rye killed the last two.", scope: "general" as const, stage: "order" as const, review_ids: fresh.map((r) => r.id) },
    { op: "add" as const, text: "Cut the talking short.", scope: "edit" as const, review_ids: [fresh[1]!.id] },
  ];
  expect(await applyLessonOps(db, ops, fresh, new Date())).toBe(2);
  expect((await lessonsFor(db, { lane: "divine-union", stage: "order" })).map((l) => l.text)).toEqual(["Plan no explainers: Rye killed the last two."]);
  expect((await lessonsFor(db, { lane: "divine-union", stage: "edit" })).map((l) => l.text)).toEqual(["Cut the talking short."]);
});

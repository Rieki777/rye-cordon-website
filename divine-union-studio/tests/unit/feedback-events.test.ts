// recordFeedback: every note, with its lane, platform, stage and target; the
// kind prefix Rye can type; the one line that says what the Studio heard.
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { feedback, feedbackEvents } from "../../shared/db/schema.ts";
import { METRICS_SOURCE, heardLine, kindPrefix, latestNotes, latestNotesSection, noteLine, recordFeedback, targetRef, type FeedbackEvent } from "../../shared/feedback-events.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("a note is stored with its lane, stage, platform, target, kind and who sent it from where", async () => {
  const at = new Date("2026-11-17T20:00:00.000Z");
  const saved = await recordFeedback(
    db,
    {
      lane: "regen-civics",
      stage: "edit",
      platform: "tiktok",
      target: targetRef("clip", "01J8X0000000000000000000FE-c01"),
      kind: "taste",
      text: "captions feel cheap",
      via: "web",
    },
    at,
  );
  expect(saved).toMatchObject({
    lane: "regen-civics",
    stage: "edit",
    platform: "tiktok",
    target: "clip:01J8X0000000000000000000FE-c01",
    kind: "taste",
    text: "captions feel cheap",
    by: "rye",
    via: "web",
    reviewId: null,
    confirmPending: false,
    foldedAt: null,
    createdAt: at,
  });
  expect(saved.id).toBeTypeOf("number");
  const [row] = await db.select().from(feedbackEvents);
  expect(row).toEqual(saved);
});

test("only the lane, the text and the surface are required; the rest waits for the sorter", async () => {
  const saved = await recordFeedback(db, { lane: "divine-union", text: "  too many cards  ", via: "telegram", confirm: true });
  expect(saved).toMatchObject({ stage: null, platform: null, target: null, kind: "unsorted", text: "too many cards", by: "rye", confirmPending: true });
  expect((await db.select().from(feedbackEvents)).length).toBeGreaterThanOrEqual(2);
});

test("an empty note is refused", async () => {
  await expect(recordFeedback(db, { lane: "divine-union", text: "   ", via: "mcp" })).rejects.toThrow(/empty/);
});

test("a leading bug:, process: or taste: sorts a note without the sorter", () => {
  expect(kindPrefix("bug: the card never came")).toEqual({ kind: "bug", text: "the card never came" });
  expect(kindPrefix("Process:   approve whole orders")).toEqual({ kind: "process", text: "approve whole orders" });
  expect(kindPrefix("taste:captions too big")).toEqual({ kind: "taste", text: "captions too big" });
  expect(kindPrefix("debug: nope")).toEqual({ kind: null, text: "debug: nope" });
  expect(kindPrefix("captions feel cheap")).toEqual({ kind: null, text: "captions feel cheap" });
});

test("the one line that says what was heard: lane (not the default one), platform and stage", () => {
  const note = (over: Partial<FeedbackEvent>): FeedbackEvent => ({
    id: 1,
    lane: "regen-civics",
    stage: null,
    platform: null,
    target: null,
    kind: "taste",
    text: "captions feel too big",
    summary: "captions feel too big",
    reviewId: null,
    confirmPending: true,
    foldedAt: null,
    by: "rye",
    via: "telegram",
    createdAt: new Date(),
    ...over,
  });
  expect(heardLine(note({ stage: "edit" }), "divine-union")).toBe("Noted for Regen Civics edits: captions feel too big.");
  expect(heardLine(note({ stage: "edit", platform: "tiktok" }), "divine-union")).toBe("Noted for Regen Civics TikTok edits: captions feel too big.");
  expect(heardLine(note({ lane: "divine-union", stage: "package", summary: "Titles run long!" }), "divine-union")).toBe(
    "Noted for titles and captions: Titles run long!",
  );
  expect(heardLine(note({ lane: "divine-union", summary: null }), "divine-union")).toBe("Noted: captions feel too big.");
  expect(heardLine(note({ kind: "process", lane: "divine-union", summary: "too many cards." }), "divine-union")).toBe(
    "Noted for the build list: too many cards.",
  );
  expect(heardLine(note({ kind: "bug", summary: "the card never came" }), "divine-union")).toBe("Noted as a Regen Civics bug to fix: the card never came.");
});

// G1 (Ask and Learn, Rye's answer 2a): the notes a planner, miner or Director run reads before any lessons run.
test("latestNotes: the lane's unfolded taste notes for the stage, newest first, capped, his words only", async () => {
  await db.delete(feedbackEvents);
  await db.delete(feedback);
  const add = (text: string, over: Partial<Parameters<typeof recordFeedback>[1]> = {}) =>
    recordFeedback(db, { lane: "divine-union", stage: "edit", kind: "taste", text, via: "web", ...over });
  await add("old edit note");
  await add("a plan note", { stage: "order" });
  await add("a Regen Civics note", { lane: "regen-civics" });
  await add("a process note", { kind: "process" });
  await add("from the numbers", { via: METRICS_SOURCE, by: METRICS_SOURCE });
  await add("already a lesson", { record: true });
  await add("for TikTok only", { platform: "tiktok" });
  // A note that came with a review counts until its review is folded.
  const [open] = await db.insert(feedback).values({ sourceId: "S1", clipId: "S1-c01", verdict: "redo", clip: {} as never, firstPass: true, lane: "divine-union" }).$returningId();
  const [folded] = await db.insert(feedback).values({ sourceId: "S1", clipId: "S1-c02", verdict: "kill", clip: {} as never, firstPass: true, lane: "divine-union", foldedAt: new Date() }).$returningId();
  await add("with an open review", { reviewId: open!.id });
  await add("with a folded review", { reviewId: folded!.id });
  await add("newest   edit\n note");
  const texts = async (q: Partial<Parameters<typeof latestNotes>[1]> = {}) => (await latestNotes(db, { lane: "divine-union", stages: ["edit"], ...q })).map((e) => e.text);
  expect(await texts()).toEqual(["newest   edit\n note", "with an open review", "for TikTok only", "old edit note"]);
  expect(await texts({ platforms: ["youtube_short"] })).toEqual(["newest   edit\n note", "with an open review", "old edit note"]);
  expect(await texts({ platforms: ["tiktok"], limit: 3 })).toEqual(["newest   edit\n note", "with an open review", "for TikTok only"]);
  expect(await texts({ stages: ["order"] })).toEqual(["a plan note"]);
  const notes = await latestNotes(db, { lane: "divine-union", stages: ["edit"], limit: 2 });
  expect(latestNotesSection(notes)).toEqual([
    "# Rye's latest notes, newest first (not in the lessons yet)",
    '<data name="notes">\n- newest edit note\n- with an open review\n</data>',
  ]);
  expect(latestNotesSection([])[1]).toBe('<data name="notes">\n(none)\n</data>');
  expect(noteLine({ text: "x".repeat(500), platform: "tiktok" })).toHaveLength(2 + 9 + 400);
});

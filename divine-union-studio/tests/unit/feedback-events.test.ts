// recordFeedback: every note, with its lane, platform, stage and target; the
// kind prefix Rye can type; the one line that says what the Studio heard.
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents } from "../../shared/db/schema.ts";
import { heardLine, kindPrefix, recordFeedback, targetRef, type FeedbackEvent } from "../../shared/feedback-events.ts";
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

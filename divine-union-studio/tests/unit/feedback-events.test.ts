// recordFeedback: free-text notes not tied to a gate, with their lane, stage and target.
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { feedbackEvents } from "../../shared/db/schema.ts";
import { recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("a note is stored with its lane, stage, target, kind and who sent it from where", async () => {
  const at = new Date("2026-11-17T20:00:00.000Z");
  const saved = await recordFeedback(
    db,
    { lane: "seeds", stage: "edit", target: targetRef("clip", "01J8X0000000000000000000FE-c01"), kind: "taste", text: "captions feel cheap", via: "web" },
    at,
  );
  expect(saved).toMatchObject({
    lane: "seeds",
    stage: "edit",
    target: "clip:01J8X0000000000000000000FE-c01",
    kind: "taste",
    text: "captions feel cheap",
    by: "rye",
    via: "web",
    createdAt: at,
  });
  expect(saved.id).toBeTypeOf("number");
});

test("only the lane, the text and the surface are required; the rest waits for the sorter", async () => {
  const saved = await recordFeedback(db, { lane: "divine-union", text: "  too many cards  ", via: "telegram" });
  expect(saved).toMatchObject({ stage: null, target: null, kind: null, text: "too many cards", by: "rye" });
  expect((await db.select().from(feedbackEvents)).length).toBeGreaterThanOrEqual(2);
});

test("an empty note is refused", async () => {
  await expect(recordFeedback(db, { lane: "divine-union", text: "   ", via: "mcp" })).rejects.toThrow(/empty/);
});

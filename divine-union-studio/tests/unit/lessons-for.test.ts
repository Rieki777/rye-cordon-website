// lessonsFor: the one lesson loader every agent run uses. It ranks by
// reviews for over against, recency and scope, and keeps its walls: one
// lane, the stages asked for, the platform asked for, never a retired lesson.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { lessons } from "../../shared/db/schema.ts";
import { lessonScore, lessonText, lessonsFor, rankLessons, type Lesson } from "../../shared/lessons.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(lessons);
});

const NOW = new Date("2026-11-17T12:00:00.000Z");
const DAY = 24 * 60 * 60_000;

async function lesson(over: Partial<typeof lessons.$inferInsert> = {}): Promise<Lesson> {
  const [{ id }] = await db
    .insert(lessons)
    .values({ text: "End one beat after the laugh.", scope: "edit", stage: "edit", source: "learned", helpful: 2, evidence: [], ...over })
    .$returningId();
  const [row] = await db.select().from(lessons).where(eq(lessons.id, id));
  return row!;
}
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

describe("the rank", () => {
  const base = (over: Partial<Lesson>): Lesson =>
    ({ id: 1, lane: "seeds", stage: "edit", platform: null, source: "learned", helpful: 3, harmful: 0, updatedAt: NOW, ...over }) as Lesson;

  test("reviews for over against first; recency fades with a 30-day half-life", () => {
    expect(lessonScore(base({ helpful: 3 }), { now: NOW })).toBeCloseTo(4, 5);
    expect(lessonScore(base({ helpful: 3, updatedAt: new Date(NOW.getTime() - 30 * DAY) }), { now: NOW })).toBeCloseTo(3.5, 5);
    expect(lessonScore(base({ helpful: 1, harmful: 3 }), { now: NOW })).toBeCloseTo(-1, 5);
  });

  test("a platform match counts extra", () => {
    expect(lessonScore(base({ platform: "tiktok" }), { platform: "tiktok", now: NOW })).toBeCloseTo(5, 5);
    expect(lessonScore(base({ platform: null }), { platform: "tiktok", now: NOW })).toBeCloseTo(4, 5);
    expect(lessonScore(base({ platform: "tiktok" }), { now: NOW })).toBeCloseTo(4, 5);
  });

  test("ties go to the newest, then the highest id", () => {
    const old = base({ id: 1, updatedAt: new Date(NOW.getTime() - DAY) });
    const newer = base({ id: 2 });
    const twin = base({ id: 3 });
    expect(ids(rankLessons([old, newer, twin], { now: NOW }))).toEqual([3, 2, 1]);
  });
});

describe("the walls", () => {
  test("a SEEDS run never gets Divine Union lessons, and the reverse", async () => {
    const seeds = await lesson({ lane: "seeds", text: "Open on the land." });
    const du = await lesson({ lane: "divine-union", text: "DU-LESSON hold the stare.", helpful: 9 });
    expect(ids(await lessonsFor(db, { lane: "seeds", stage: "edit" }))).toEqual([seeds.id]);
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit" }))).toEqual([du.id]);
    expect(await lessonsFor(db, { lane: "regen-civics", stage: "edit" })).toEqual([]);
  });

  test("only the stages asked for", async () => {
    const edit = await lesson({ stage: "edit" });
    const story = await lesson({ stage: "story" });
    await lesson({ stage: "board" });
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit" }))).toEqual([edit.id]);
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: ["story", "edit"] })).sort()).toEqual([edit.id, story.id].sort());
  });

  test("a TikTok run gets TikTok and general lessons, never Instagram's; a run for every platform gets them all", async () => {
    const general = await lesson({ helpful: 2 });
    const tiktok = await lesson({ platform: "tiktok", helpful: 2 });
    const insta = await lesson({ platform: "instagram", helpful: 2 });
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit", platform: "tiktok" }))).toEqual([tiktok.id, general.id]);
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit" })).sort()).toEqual([general.id, tiktok.id, insta.id].sort());
  });

  test("WP 1.6a: an old instagram lesson loads for every Instagram surface, with the platform bonus; youtube_shorts for Shorts", async () => {
    const general = await lesson({ helpful: 2 });
    const insta = await lesson({ platform: "instagram", helpful: 2 });
    const reel = await lesson({ platform: "instagram_reel", helpful: 2 });
    const shorts = await lesson({ platform: "youtube_shorts", helpful: 2 });
    for (const surface of ["instagram_reel", "instagram_feed", "instagram_story"] as const) {
      const got = ids(await lessonsFor(db, { lane: "divine-union", stage: "edit", platform: surface }));
      expect(got).toContain(insta.id);
      expect(got).toContain(general.id);
      expect(got).not.toContain(shorts.id);
      expect(got.includes(reel.id)).toBe(surface === "instagram_reel");
    }
    const at = new Date();
    expect(lessonScore(insta, { platform: "instagram_story", now: at }) - lessonScore(general, { platform: "instagram_story", now: at })).toBeCloseTo(1, 2);
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit", platform: "youtube_short" }))).toEqual(expect.arrayContaining([shorts.id, general.id]));
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit", platform: "youtube_short" }))).not.toContain(insta.id);
  });

  test("retired lessons never come back; weak learned ones wait, unless the lessons run asks for all", async () => {
    const live = await lesson({ helpful: 2 });
    await lesson({ helpful: 9, status: "retired" });
    const weak = await lesson({ helpful: 1, harmful: 1 });
    const rye = await lesson({ source: "rye", helpful: 0, harmful: 2 });
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit" }))).toEqual([live.id, rye.id]);
    expect(ids(await lessonsFor(db, { lane: "divine-union", stage: "edit", all: true })).sort()).toEqual([live.id, weak.id, rye.id].sort());
  });

  test("the limit keeps the best", async () => {
    const best = await lesson({ helpful: 8 });
    for (let i = 0; i < 5; i++) await lesson({ helpful: 1 });
    const two = await lessonsFor(db, { lane: "divine-union", stage: "edit", limit: 2 });
    expect(two).toHaveLength(2);
    expect(two[0]?.id).toBe(best.id);
  });
});

test("a lesson for one platform says so", async () => {
  const l = await lesson({ platform: "tiktok", helpful: 4 });
  expect(lessonText(l, "yours")).toBe("[edit, TikTok only] End one beat after the laugh. (4 for, 0 against)");
  expect(lessonText({ ...l, platform: null }, "yours")).toBe("[edit] End one beat after the laugh. (4 for, 0 against)");
});

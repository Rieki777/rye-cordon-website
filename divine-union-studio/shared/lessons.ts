// The lessons the story brain follows, learned from Rye's reviews and kept
// in the database. A lessons run (stations/05-review/learn.ts) changes them
// a little at a time; Rye reads them with /lessons and drops any of them.
// Lessons belong to one lane and one stage. A lesson learned in one lane
// never steers another.
import { and, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { lessons, type LESSON_SCOPES, type LESSON_STAGES } from "./db/schema.ts";
import type { LaneId } from "./lanes.ts";

export type Lesson = typeof lessons.$inferSelect;
export type LessonStage = (typeof LESSON_STAGES)[number];

/** The stages the story brain works in: which moments (story), how they are cut (edit), how they are titled and captioned (package). */
export const STORY_BRAIN_STAGES: readonly LessonStage[] = ["story", "edit", "package"];

/** A lesson's stage when a run doesn't name one. The same mapping the lanes migration used for older lessons. */
export const STAGE_FOR_SCOPE: Record<(typeof LESSON_SCOPES)[number], LessonStage> = {
  clips: "story",
  general: "story",
  edit: "edit",
  longform: "edit",
  captions: "package",
};

/** How many lessons the story brain reads. */
export const ACTIVE_LESSONS = 12;

/** Most reviews for over against first, then the most recently changed. */
const BEST_FIRST = [desc(sql`${lessons.helpful} - ${lessons.harmful}`), desc(lessons.updatedAt), desc(lessons.id)];

export type LessonFilter = { lane: LaneId; stages?: readonly LessonStage[]; limit?: number };

/** What a lane's runs read: Rye's own rules, and learned lessons with more reviews for than against, in that lane (and those stages). */
export async function activeLessons(db: Db, { lane, stages, limit = ACTIVE_LESSONS }: LessonFilter): Promise<Lesson[]> {
  return db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.status, "active"),
        eq(lessons.lane, lane),
        stages ? inArray(lessons.stage, [...stages]) : undefined,
        or(eq(lessons.source, "rye"), gt(lessons.helpful, lessons.harmful)),
      ),
    )
    .orderBy(...BEST_FIRST)
    .limit(limit);
}

/** Every lesson in the lane not retired, for that lane's lessons run to confirm, contradict, sharpen or retire. */
export async function liveLessons(db: Db, lane: LaneId): Promise<Lesson[]> {
  return db
    .select()
    .from(lessons)
    .where(and(eq(lessons.status, "active"), eq(lessons.lane, lane)))
    .orderBy(...BEST_FIRST);
}

/** Rye drops a lesson, Rye's own included. False if no active lesson has that id. */
export async function dropLesson(db: Db, id: number): Promise<boolean> {
  const [res] = await db
    .update(lessons)
    .set({ status: "retired" })
    .where(and(eq(lessons.id, id), eq(lessons.status, "active")));
  return res.affectedRows === 1;
}

/** "[edit] Keep the stare after a price. (4 for, 0 against)". mine names Rye's own rules: "yours" to Rye. */
export function lessonText(l: Lesson, mine: string): string {
  const whose = l.source === "rye" ? `${mine}, ` : "";
  return `[${l.scope}] ${l.text} (${whose}${l.helpful} for, ${l.harmful} against)`;
}

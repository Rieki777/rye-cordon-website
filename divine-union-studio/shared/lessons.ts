// The lessons the story brain follows, learned from Rye's reviews and kept
// in the database. A lessons run (stations/05-review/learn.ts) changes them
// a little at a time; Rye reads them with /lessons and drops any of them.
import { and, desc, eq, gt, or, sql } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { lessons } from "./db/schema.ts";

export type Lesson = typeof lessons.$inferSelect;

/** How many lessons the story brain reads. */
export const ACTIVE_LESSONS = 12;

/** Most reviews for over against first, then the most recently changed. */
const BEST_FIRST = [desc(sql`${lessons.helpful} - ${lessons.harmful}`), desc(lessons.updatedAt), desc(lessons.id)];

/** What the story brain reads: Rye's own rules, and learned lessons with more reviews for than against. */
export async function activeLessons(db: Db, limit = ACTIVE_LESSONS): Promise<Lesson[]> {
  return db
    .select()
    .from(lessons)
    .where(and(eq(lessons.status, "active"), or(eq(lessons.source, "rye"), gt(lessons.helpful, lessons.harmful))))
    .orderBy(...BEST_FIRST)
    .limit(limit);
}

/** Every lesson not retired, for a lessons run to confirm, contradict, sharpen or retire. */
export async function liveLessons(db: Db): Promise<Lesson[]> {
  return db.select().from(lessons).where(eq(lessons.status, "active")).orderBy(...BEST_FIRST);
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

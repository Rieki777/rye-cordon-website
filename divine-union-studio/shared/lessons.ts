// The lessons every agent run follows, learned from Rye's reviews and notes
// and kept in the database. A lessons run (stations/05-review/learn.ts)
// changes them a little at a time; Rye reads them with /lessons and /lesson
// and drops any of them with /forget. Every change is logged in lesson_ops.
//
// lessonsFor() is the only loader (WP 0.7). Its walls: one lane, the stages
// asked for, the platform asked for (or every platform), never a retired
// lesson. A lesson learned in one lane never steers another.
import { and, asc, desc, eq, inArray, isNull, like, or, gt } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { LESSON_STAGES, appState, lessonOps, lessons, type LESSON_OPS, type LESSON_SCOPES } from "./db/schema.ts";
import { laneOf, type LaneId } from "./lanes.ts";
import { platformLabel, platformMatches, platformNames, resolvePlatform, type PlatformName } from "./platforms.ts";

export type Lesson = typeof lessons.$inferSelect;
export type LessonStage = (typeof LESSON_STAGES)[number];
export type LessonOpName = (typeof LESSON_OPS)[number];
export type LessonOpRow = typeof lessonOps.$inferSelect;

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

// ---- The rank -------------------------------------------------------------

/** Recency is worth 1 on the day a lesson changed, half that 30 days later. */
export const RECENCY_HALF_LIFE_DAYS = 30;
/** A lesson for the run's own platform beats a general one with the same reviews. */
export const PLATFORM_MATCH_BONUS = 1;
export type RankContext = { platform?: PlatformName | null; now?: Date };

/**
 * helpful - harmful, plus recency (0 to 1), plus the platform match. Rye's
 * own rules get no bonus in the rank; they are always in use whatever their counts.
 */
export function lessonScore(l: Pick<Lesson, "helpful" | "harmful" | "updatedAt" | "platform">, ctx: RankContext = {}): number {
  const now = (ctx.now ?? new Date()).getTime();
  const ageDays = Math.max(0, now - l.updatedAt.getTime()) / (24 * 60 * 60_000);
  const recency = 0.5 ** (ageDays / RECENCY_HALF_LIFE_DAYS);
  // A row from before M1 may hold an old name (instagram), which covers its whole family of surfaces.
  const want = resolvePlatform(ctx.platform);
  const platform = want && platformMatches(l.platform, want) ? PLATFORM_MATCH_BONUS : 0;
  return l.helpful - l.harmful + recency + platform;
}

/** Best first. Ties: the most recently changed, then the highest id. */
export function rankLessons<L extends Lesson>(rows: readonly L[], ctx: RankContext = {}): L[] {
  const scored = rows.map((l) => ({ l, s: lessonScore(l, ctx) }));
  scored.sort((a, b) => b.s - a.s || b.l.updatedAt.getTime() - a.l.updatedAt.getTime() || b.l.id - a.l.id);
  return scored.map((x) => x.l);
}

// ---- The loader -------------------------------------------------------------

export type LessonQuery = {
  lane: LaneId;
  /** One stage, or several. */
  stage: LessonStage | readonly LessonStage[];
  /** That platform's lessons and the general ones. Left out: a run for every platform, which gets them all. */
  platform?: PlatformName | null;
  /** At most this many, best first. ACTIVE_LESSONS unless set. */
  limit?: number;
  /** Every live lesson in scope, not only those in use: what the lessons run confirms, contradicts or retires. */
  all?: boolean;
  now?: Date;
};

/**
 * The lessons a run in this scope follows, best first. In use: Rye's own
 * rules, and learned lessons with more reviews for than against.
 */
export async function lessonsFor(db: Conn, q: LessonQuery): Promise<Lesson[]> {
  const stages = typeof q.stage === "string" ? [q.stage] : [...q.stage];
  if (stages.length === 0) return [];
  // The platform and every old name for it (lessons stored before M1 may say instagram).
  const id = resolvePlatform(q.platform);
  const names = id ? platformNames(id) : q.platform ? [q.platform] : null;
  const rows = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.status, "active"),
        eq(lessons.lane, q.lane),
        inArray(lessons.stage, stages),
        names ? or(isNull(lessons.platform), inArray(lessons.platform, names)) : undefined,
        q.all ? undefined : or(eq(lessons.source, "rye"), gt(lessons.helpful, lessons.harmful)),
      ),
    );
  return rankLessons(rows, { platform: q.platform, now: q.now }).slice(0, q.limit ?? ACTIVE_LESSONS);
}

/** Every stage there is, for a loader that wants the whole lane (/lessons, the lessons run). */
export const ALL_STAGES: readonly LessonStage[] = LESSON_STAGES;

/** The stages a run that reads this stage loads together: the story brain's three, or the stage alone. */
export const runStagesOf = (stage: LessonStage): readonly LessonStage[] => (STORY_BRAIN_STAGES.includes(stage) ? STORY_BRAIN_STAGES : [stage]);

/**
 * Where a live lesson ranks in what its runs load (1 is first), counting only
 * lessons in use; null when it isn't in use (more against than for, or
 * retired). Runs read the top ACTIVE_LESSONS.
 */
export async function loadedRank(db: Conn, l: Lesson): Promise<number | null> {
  if (l.status !== "active") return null;
  const ranked = await lessonsFor(db, { lane: laneOf(l.lane).id, stage: runStagesOf(l.stage), limit: Number.MAX_SAFE_INTEGER });
  const i = ranked.findIndex((x) => x.id === l.id);
  return i < 0 ? null : i + 1;
}

/** Live lessons in the lane that are not in use yet: more reviews against than for. Shown by /lessons so nothing is hidden. */
export async function waitingLessons(db: Db, lane: LaneId): Promise<Lesson[]> {
  const all = await lessonsFor(db, { lane, stage: ALL_STAGES, all: true, limit: 1000 });
  const inUse = new Set((await lessonsFor(db, { lane, stage: ALL_STAGES, limit: 1000 })).map((l) => l.id));
  return all.filter((l) => !inUse.has(l.id));
}

// ---- One lesson, and its history --------------------------------------------

export async function getLesson(db: Conn, id: number): Promise<Lesson | null> {
  const [row] = await db.select().from(lessons).where(eq(lessons.id, id));
  return row ?? null;
}

export type NewLessonOp = {
  lessonId: number;
  lane: string;
  op: LessonOpName;
  by: "lessons run" | "rye";
  reviewIds?: readonly number[];
  eventIds?: readonly number[];
  text?: string | null;
};

/** Logs one change to a lesson. */
export async function logLessonOp(conn: Conn, op: NewLessonOp, now = new Date()): Promise<void> {
  await conn.insert(lessonOps).values({
    lessonId: op.lessonId,
    lane: op.lane,
    op: op.op,
    by: op.by,
    reviewIds: [...(op.reviewIds ?? [])],
    eventIds: [...(op.eventIds ?? [])],
    text: op.text ?? null,
    createdAt: now,
  });
}

/** Every change to one lesson, oldest first. */
export async function lessonHistory(db: Db, id: number): Promise<LessonOpRow[]> {
  return db.select().from(lessonOps).where(eq(lessonOps.lessonId, id)).orderBy(asc(lessonOps.id));
}

/** Rye drops a lesson, Rye's own included (/forget, /lessons drop). The lesson it retired, or null if no active lesson has that id. */
export async function forgetLesson(db: Db, id: number): Promise<Lesson | null> {
  return db.transaction(async (tx) => {
    const [res] = await tx
      .update(lessons)
      .set({ status: "retired" })
      .where(and(eq(lessons.id, id), eq(lessons.status, "active")));
    if (res.affectedRows !== 1) return null;
    const l = await getLesson(tx, id);
    if (!l) return null;
    await logLessonOp(tx, { lessonId: id, lane: l.lane, op: "forget", by: "rye" });
    return l;
  });
}

/** The lane's lessons Rye dropped (/forget, /lessons drop), newest first. A lessons run never adds them again. */
export async function forgottenLessons(db: Conn, lane: LaneId): Promise<Lesson[]> {
  const forgot = db.select({ id: lessonOps.lessonId }).from(lessonOps).where(and(eq(lessonOps.lane, lane), eq(lessonOps.op, "forget")));
  return db
    .select()
    .from(lessons)
    .where(and(eq(lessons.lane, lane), eq(lessons.status, "retired"), inArray(lessons.id, forgot)))
    .orderBy(desc(lessons.id));
}

/** True if Rye dropped it. Kept for /lessons drop. */
export async function dropLesson(db: Db, id: number): Promise<boolean> {
  return (await forgetLesson(db, id)) !== null;
}

/** "[edit] Keep the stare after a price. (4 for, 0 against)". mine names Rye's own rules: "yours" to Rye. */
export function lessonText(l: Lesson, mine: string): string {
  const whose = l.source === "rye" ? `${mine}, ` : "";
  const only = l.platform ? `, ${platformLabel(l.platform)} only` : "";
  return `[${l.scope}${only}] ${l.text} (${whose}${l.helpful} for, ${l.harmful} against)`;
}

// ---- G9: the lessons a run used, named on Rye's cards ---------------------------

/** A lesson as a run loaded it: what the cards name. */
export type UsedLesson = { id: number; text: string };

export const usedLessons = (rows: readonly Pick<Lesson, "id" | "text">[]): UsedLesson[] => rows.map((l) => ({ id: l.id, text: l.text }));

/** The lessons in both lists, each once, in first-seen order. */
export function mergeUsed(...lists: readonly (readonly UsedLesson[])[]): UsedLesson[] {
  const seen = new Map<number, UsedLesson>();
  for (const list of lists) for (const l of list) if (!seen.has(l.id)) seen.set(l.id, l);
  return [...seen.values()];
}

const usedKey = (orderId: string, run: string): string => `lessons_used:${orderId}:${run}`;

/**
 * Keeps the lessons one of an order's runs loaded (the miner per lane, the
 * Director and the packager per piece), so the order card can name them.
 * One row per run: runs at the same time never write the same row.
 */
export async function recordLessonsUsed(db: Conn, orderId: string, run: string, used: readonly UsedLesson[]): Promise<void> {
  const value = JSON.stringify(used);
  await db.insert(appState).values({ key: usedKey(orderId, run), value }).onDuplicateKeyUpdate({ set: { value } });
}

/** Every lesson the order's runs loaded, each once. */
export async function lessonsUsedBy(db: Conn, orderId: string): Promise<UsedLesson[]> {
  const rows = await db.select().from(appState).where(like(appState.key, `${usedKey(orderId, "")}%`)).orderBy(asc(appState.key));
  return mergeUsed(
    ...rows.map((r) => {
      try {
        return JSON.parse(r.value) as UsedLesson[];
      } catch {
        return [];
      }
    }),
  );
}

/** A lesson named on a card stays under this many characters. */
const USED_CHARS = 48;
/** The card names at most this many; the rest are counted. */
const USED_SHOWN = 2;

/**
 * The one card line (G9, Rye's answer 5a): "Using 3 of your lessons: Open on
 * the price; Keep the stare, and 1 more." Null when no lesson was used.
 */
export function lessonsUsedLine(used: readonly UsedLesson[]): string | null {
  if (used.length === 0) return null;
  const names = used.slice(0, USED_SHOWN).map((l) => {
    const t = l.text.replace(/\s+/g, " ").trim().replace(/[.!;:,]+$/, "");
    return t.length > USED_CHARS ? `${t.slice(0, USED_CHARS - 1)}…` : t;
  });
  const more = used.length > USED_SHOWN ? `, and ${used.length - USED_SHOWN} more` : "";
  return `Using ${used.length} of your lessons: ${names.join("; ")}${more}.`;
}

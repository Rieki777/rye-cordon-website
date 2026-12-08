// Every note Rye makes about the work, as one row in feedback_events: the
// memory engine's intake (WP 0.4, WP 0.7; docs/plans/wp-0.7-memory.md).
//
//   - a gate decision's note (the Redo note, a Kill's why): decideGate()
//     mirrors it here as taste, with the review it came with (review_id);
//   - a reply to a card, mirrored the same way;
//   - /feedback, unsorted until the sorter (stations/05-review/sort.ts)
//     files it as taste, process or bug;
//   - later, notes from the review room and MCP.
//
// Taste notes become lessons in their lane, stage and platform (the lessons
// stage reads the ones that mirror no review). Process and bug notes go on
// the backlog (shared/backlog.ts).
//
//   recordFeedback(conn, { lane, text, via, by?, stage?, platform?, target?, kind?, summary?, reviewId?, confirm? })
//
//   lane      the lane it is about (shared/lanes.ts).
//   text      Rye's words, as he wrote them (trimmed). Empty is refused.
//   via       the surface it came from: telegram, web or mcp.
//   by        who sent it; "rye" unless said otherwise.
//   stage     where in the making: a LESSON_STAGES value, or a later station's name. Null: the workflow itself.
//   platform  a profile id (shared/platforms.ts), or null for every platform.
//             Rows from before M1 may hold an alias (youtube_shorts, instagram); read them through resolvePlatform.
//   target    the exact thing, as targetRef(kind, id): "clip:<clipId>", "gate:<gateId>". Null: nothing in particular.
//   kind      taste, process or bug when the surface knows; unsorted (the default) for the sorter.
//   reviewId  the feedback row this note came with, if any.
//   confirm   Rye hears back in one line (heardLine) once the note is sorted.
//   record    kept, but saved as folded, so no lessons run reads it.
import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Conn, Db } from "./db/client.ts";
import { fence } from "./fence.ts";
import { platformLabel, platformMatches, type PlatformId, type PlatformName } from "./platforms.ts";
import { feedback, feedbackEvents, type FEEDBACK_KINDS } from "./db/schema.ts";
import type { Surface } from "./gates.ts";
import { laneOf, type LaneId } from "./lanes.ts";

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type SortedKind = Exclude<FeedbackKind, "unsorted">;
export type FeedbackEvent = typeof feedbackEvents.$inferSelect;

/**
 * Upgrades v2 item 9: a note the weekly digest wrote from a post's numbers
 * (stations/08-analytics/outliers.ts), not from Rye. Its via and by are both
 * "metrics", and the lessons run reads it as numbers, never as Rye's words.
 */
export const METRICS_SOURCE = "metrics" as const;

/** Whether a note came from the numbers rather than from Rye. */
export const fromMetrics = (e: Pick<FeedbackEvent, "via">): boolean => e.via === METRICS_SOURCE;

export type NewFeedback = {
  lane: LaneId;
  text: string;
  /** The surface Rye wrote on, or metrics for a note made from a post's numbers. */
  via: Surface | typeof METRICS_SOURCE;
  by?: string;
  stage?: string | null;
  platform?: PlatformName | null;
  target?: string | null;
  kind?: FeedbackKind;
  summary?: string | null;
  reviewId?: number | null;
  confirm?: boolean;
  /**
   * Kept as a record, never read by a lessons run (WP 0.8: a compare pick
   * with no words, or a note on a stage no lesson is for). Saved as folded now.
   */
  record?: boolean;
};

/** What a note is about, as one string: targetRef("clip", id) is "clip:<id>". */
export const targetRef = (kind: string, id: string): string => `${kind}:${id}`;

/** The sorter's summary column holds at most this much. */
export const SUMMARY_CHARS = 255;

/** Stores one note and returns it as saved. */
export async function recordFeedback(db: Conn, input: NewFeedback, now = new Date()): Promise<FeedbackEvent> {
  const text = input.text.trim();
  if (!text) throw new Error("A feedback note can't be empty");
  const row = {
    lane: input.lane,
    stage: input.stage ?? null,
    platform: input.platform ?? null,
    target: input.target ?? null,
    kind: input.kind ?? ("unsorted" as const),
    text,
    summary: input.summary?.slice(0, SUMMARY_CHARS) ?? null,
    reviewId: input.reviewId ?? null,
    confirmPending: input.confirm ?? false,
    foldedAt: input.record ? now : null,
    by: input.by ?? "rye",
    via: input.via,
    createdAt: now,
  };
  const [saved] = await db.insert(feedbackEvents).values(row).$returningId();
  return { id: saved.id, ...row };
}

/**
 * The lane's taste notes no lessons run has read yet, oldest first. Notes
 * that came with a review are left out: the lessons run reads the review.
 */
export async function unfoldedTaste(db: Db, lane: LaneId, limit?: number): Promise<FeedbackEvent[]> {
  const q = db
    .select()
    .from(feedbackEvents)
    .where(and(eq(feedbackEvents.lane, lane), eq(feedbackEvents.kind, "taste"), isNull(feedbackEvents.reviewId), isNull(feedbackEvents.foldedAt)))
    .orderBy(asc(feedbackEvents.id));
  return limit === undefined ? q : q.limit(limit);
}

/** How many of Rye's latest notes a planner, miner or Director run reads (G1). */
export const LATEST_NOTES = 10;
/** A note longer than this is cut in a run's prompt; the whole note stays in the memory. */
const NOTE_CHARS = 400;

export type LatestNotesQuery = {
  lane: LaneId;
  /** The run's stages: order for the planner, story for the miner, edit for the Director. */
  stages: readonly string[];
  /** The run's platforms: a note for another platform is left out. Left out: every note. */
  platforms?: readonly PlatformId[];
  limit?: number;
};

/**
 * G1 (Ask and Learn, Rye's answer 2a): Rye's taste notes for the lane and
 * stages that no lessons run has folded in yet, newest first, so the next
 * order hears them at once. A note that came with a review counts until its
 * review is folded. Notes made from a post's numbers are left out: these are
 * his words.
 */
export async function latestNotes(db: Conn, q: LatestNotesQuery): Promise<FeedbackEvent[]> {
  if (q.stages.length === 0) return [];
  const limit = q.limit ?? LATEST_NOTES;
  const rows = await db
    .select({ e: feedbackEvents })
    .from(feedbackEvents)
    .leftJoin(feedback, eq(feedback.id, feedbackEvents.reviewId))
    .where(
      and(
        eq(feedbackEvents.lane, q.lane),
        eq(feedbackEvents.kind, "taste"),
        ne(feedbackEvents.via, METRICS_SOURCE),
        inArray(feedbackEvents.stage, [...q.stages]),
        isNull(feedbackEvents.foldedAt),
        isNull(feedback.foldedAt),
      ),
    )
    .orderBy(desc(feedbackEvents.id))
    .limit(limit * 4);
  const platforms = q.platforms;
  const fits = (e: FeedbackEvent) => !platforms || !e.platform || platforms.some((p) => platformMatches(e.platform, p));
  return rows.map((r) => r.e).filter(fits).slice(0, limit);
}

/** One note as a prompt line: "- [tiktok] Never end on the explanation." */
export function noteLine(e: Pick<FeedbackEvent, "text" | "platform">): string {
  const text = e.text.replace(/\s+/g, " ").trim();
  return `- ${e.platform ? `[${e.platform}] ` : ""}${text.length > NOTE_CHARS ? `${text.slice(0, NOTE_CHARS - 3)}...` : text}`;
}

/** The section a run's prompt carries for latestNotes(): a heading, then the notes fenced as data. */
export function latestNotesSection(notes: readonly Pick<FeedbackEvent, "text" | "platform">[]): string[] {
  return ["# Rye's latest notes, newest first (not in the lessons yet)", fence("notes", notes.length ? notes.map(noteLine).join("\n") : "(none)")];
}

/** The notes with these ids, oldest first. */
export async function eventsById(db: Conn, ids: readonly number[]): Promise<FeedbackEvent[]> {
  if (ids.length === 0) return [];
  return db.select().from(feedbackEvents).where(inArray(feedbackEvents.id, [...ids])).orderBy(asc(feedbackEvents.id));
}

/** "bug: the card never came" sorts itself: Rye named the kind. Anything else waits for the sorter. */
export function kindPrefix(text: string): { kind: SortedKind | null; text: string } {
  const m = /^\s*(bug|process|taste)\s*:\s*/i.exec(text);
  if (!m) return { kind: null, text };
  return { kind: m[1]!.toLowerCase() as SortedKind, text: text.slice(m[0].length) };
}


/** How Rye reads a stage in "Noted for Regen Civics edits". A later station's name reads as itself. */
const STAGE_WORDS: Record<string, string> = {
  story: "story picks",
  bible: "bibles",
  board: "boards",
  shot: "shots",
  edit: "edits",
  package: "titles and captions",
};

/** The summary as a sentence: its own end mark, or a period. */
export function sentence(text: string): string {
  const t = text.trim().replace(/\s+/g, " ");
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/**
 * The one line Rye gets back once a note is sorted:
 * "Noted for Regen Civics edits: captions feel too big." The default lane isn't named, as in every other reply.
 */
export function heardLine(e: FeedbackEvent, defaultLane: LaneId): string {
  const lane = e.lane === defaultLane ? null : laneOf(e.lane).label;
  const said = sentence(e.summary ?? e.text);
  if (e.kind === "process") return `Noted for the ${lane ? `${lane} ` : ""}build list: ${said}`;
  if (e.kind === "bug") return `Noted as a ${lane ? `${lane} ` : ""}bug to fix: ${said}`;
  const platform = e.platform ? platformLabel(e.platform) : null;
  const stage = e.stage ? (STAGE_WORDS[e.stage] ?? e.stage) : null;
  const where = [lane, platform, stage].filter(Boolean).join(" ");
  return where ? `Noted for ${where}: ${said}` : `Noted: ${said}`;
}

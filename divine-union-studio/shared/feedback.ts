// Rye's reviews: every Approve, Redo note, Kill (with its reason) and reply
// to a card, each saved with a snapshot of the card as Rye saw it. The
// lessons stage learns from them.
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Brief, Clip, Edit, LAUGH_TYPES, Longform, Segment } from "./contract.ts";
import type { Conn, Db } from "./db/client.ts";
import { feedback, type VERDICTS } from "./db/schema.ts";
import { clipCode } from "./ids.ts";
import type { LaneId } from "./lanes.ts";
import { getBrief, getUpload, type ClipRow } from "./repo.ts";

export type Verdict = (typeof VERDICTS)[number];
export type FeedbackRow = typeof feedback.$inferSelect;

/** A clip as Rye saw it on the card. */
export type ClipSnapshot = {
  code: string;
  n: number;
  hook_line: string;
  hook_mode: "spoken" | "overlay";
  length_sec: number;
  /** The laugh type of the gold moment inside the clip, if the story brain marked one. */
  laugh_type: (typeof LAUGH_TYPES)[number] | null;
  edit: Edit;
  title: string;
  approve_odds: number;
  /** False when Rye reviewed a text card: a voice note, or a card from before the cut. */
  rendered: boolean;
  /** Redos before this version of the clip. */
  redos: number;
};

/** The long-form as Rye saw it. */
export type LongformSnapshot = { code: string; n: 0; length_sec: number; segments: Segment[]; title: string; approve_odds: number };

/** M1 1.2: an order's plan as Rye saw it at G0. Its review's clip_id is <orderId>-plan, its source_id the order id. */
export type PlanSnapshot = {
  kind: "plan";
  /** "#14 plan v2" */
  code: string;
  order_id: string;
  version: number;
  pieces: { n: number; lane: string; series: string | null; format: string; count: number; platforms: string[]; length_sec: { min: number; max: number }; status: string; intent: string }[];
  est_usd_total: number;
};

/**
 * A piece as Rye saw it at G-final (Ask and Learn G2, shared/piece-verdicts.ts).
 * Its review's clip_id is the piece id, its source_id the order id.
 */
export type PieceSnapshot = {
  kind: "piece";
  /** "14-2a" */
  code: string;
  piece_id: string;
  lane: string;
  series: string | null;
  format: string;
  /** Its format, and its series when it has one: what the planner's tally counts by (G7). */
  piece_kind: string;
  /** What the plan said the piece is. */
  intent: string | null;
  /** The platforms it was for; an Approve leaves out the ones Rye turned off. */
  platforms: string[];
  /** The cut's length as rendered; null when nothing rendered. */
  length_sec: number | null;
  /** The length the plan asked for. */
  target_sec: { min: number; max: number } | null;
  /** The hook variant an Approve kept, "h1" to "h9"; null when none was picked. */
  hook: string | null;
  /** The Director's guess that Rye approves this version as is. */
  approve_odds: number | null;
  edl_version: number;
  /** Redos before this verdict. */
  redos: number;
};

export type Snapshot = ClipSnapshot | LongformSnapshot | PlanSnapshot | PieceSnapshot;

/** The clip_id one lane's share of an order's plan review carries: <orderId>-plan-<lane tag>, at most 38 characters. */
export const planReviewId = (orderId: string, laneTag: string): string => `${orderId}-plan-${laneTag}`;
/** Reviews of a clip or the long-form, not of an order's plan or piece: what the story brain's stats and examples read. */
export const isClipReview = () => sql`JSON_EXTRACT(${feedback.clip}, '$.kind') IS NULL`;

/** Seconds to one decimal, as the card shows them. */
const tenths = (sec: number): number => Number(sec.toFixed(1));

export function clipSnapshot(brief: Brief, item: Clip | Longform, n: number, seq: number, redoCount: number): ClipSnapshot | LongformSnapshot {
  const code = clipCode(seq, n);
  const title = item.title_options[0] ?? "";
  if (!("clip_id" in item)) {
    // A v1 long-form has no segments; its card promised the target length.
    const kept = item.segments.reduce((sum, s) => sum + (s.end - s.start), 0);
    return { code, n: 0, length_sec: tenths(kept || item.target_length_sec), segments: item.segments, title, approve_odds: item.approve_odds };
  }
  const gold = brief.gold.find((g) => g.start < item.end && g.end > item.start);
  return {
    code,
    n,
    hook_line: item.hook_line,
    hook_mode: item.hook_mode,
    length_sec: tenths(item.end - item.start),
    laugh_type: gold?.laugh_type ?? null,
    edit: item.edit,
    title,
    approve_odds: item.approve_odds,
    rendered: item.render !== undefined,
    redos: redoCount,
  };
}

/**
 * Saves Rye's verdict on one card, with the card as it is now, in the brief's
 * lane, and the gate it decided. Returns the row's id. Decisions come here
 * through shared/gates.ts decideGate(); a reply to a card comes straight here
 * as a "note". For notes not about a card, see shared/feedback-events.ts.
 */
export async function recordVerdict(
  db: Conn,
  row: ClipRow,
  verdict: Verdict,
  text: string | null = null,
  gateId: string | null = null,
): Promise<number> {
  const [up, brief] = await Promise.all([getUpload(db, row.sourceId), getBrief(db, row.sourceId)]);
  const item = row.n === 0 ? brief.longform : brief.clips.find((c) => c.clip_id === row.clipId);
  if (!item) throw new Error(`${row.clipId} is not in brief ${brief.source_id}`);
  const clip = clipSnapshot(brief, item, row.n, up.seq, row.redoCount);
  const [saved] = await db
    .insert(feedback)
    .values({
      clipId: row.clipId,
      sourceId: row.sourceId,
      lane: brief.lane,
      verdict,
      text,
      clip,
      approveOdds: clip.approve_odds,
      firstPass: row.redoCount === 0,
      gateId,
    })
    .$returningId();
  return saved.id;
}

/** The "why?" after a Kill went out as this message, so Rye's reply finds the Kill. */
export async function askedWhy(db: Db, id: number, promptMessageId: number): Promise<void> {
  await db.update(feedback).set({ promptMessageId }).where(eq(feedback.id, id));
}

/** The review whose "why?" went out as this message: the newest, should a message id ever repeat. */
export async function findByWhyPrompt(db: Db, promptMessageId: number): Promise<FeedbackRow | null> {
  const [row] = await db.select().from(feedback).where(eq(feedback.promptMessageId, promptMessageId)).orderBy(desc(feedback.id)).limit(1);
  return row ?? null;
}

/** Adds a note to the gate's review with this verdict: a Kill's reason that came after the Kill. */
export async function appendVerdictText(conn: Conn, gateId: string, verdict: Verdict, text: string): Promise<number> {
  const [res] = await conn
    .update(feedback)
    .set({ text: sql`CONCAT_WS(${"\n"}, ${feedback.text}, ${text})` })
    .where(and(eq(feedback.gateId, gateId), eq(feedback.verdict, verdict)));
  return res.affectedRows;
}

/** Rye's answer to a Kill's "why?". A second answer is added to the first. False if the message was not that question. */
export async function attachFeedbackText(db: Db, promptMessageId: number, text: string): Promise<boolean> {
  const [res] = await db
    .update(feedback)
    .set({ text: sql`CONCAT_WS(${"\n"}, ${feedback.text}, ${text})` })
    .where(eq(feedback.promptMessageId, promptMessageId));
  return res.affectedRows > 0;
}

/** A Kill waits this long for Rye's reason before a lessons run reads it without one. */
export const REASON_WAIT_MS = 10 * 60_000;

/**
 * The lane's reviews no lessons run has read yet, oldest first. A Kill still
 * waiting for its reason is held back for up to REASON_WAIT_MS, unless all is set.
 */
export async function unfoldedFeedback(db: Db, opts: { lane: LaneId; now?: Date; all?: boolean; limit?: number }): Promise<FeedbackRow[]> {
  const cutoff = new Date((opts.now ?? new Date()).getTime() - REASON_WAIT_MS);
  const ready = or(ne(feedback.verdict, "kill"), isNotNull(feedback.text), lte(feedback.createdAt, cutoff));
  const waiting = and(eq(feedback.lane, opts.lane), isNull(feedback.foldedAt));
  const q = db
    .select()
    .from(feedback)
    .where(opts.all ? waiting : and(waiting, ready))
    .orderBy(asc(feedback.id));
  return opts.limit === undefined ? q : q.limit(opts.limit);
}

/** The lane's last reviews that earlier lessons runs read, oldest first. */
export async function earlierFeedback(db: Db, lane: LaneId, limit: number): Promise<FeedbackRow[]> {
  const rows = await db
    .select()
    .from(feedback)
    .where(and(eq(feedback.lane, lane), isNotNull(feedback.foldedAt)))
    .orderBy(desc(feedback.id))
    .limit(limit);
  return rows.reverse();
}

const DID: Record<Verdict, string> = { approve: "approved", redo: "Redo", kill: "killed", note: "note" };

/** Rye's words in quotes, on one line. */
export const quoted = (text: string): string => `"${text.replace(/\s*\n\s*/g, " / ")}"`;

/** One review on one line: #3-2 killed: "ran on into the explanation" */
export function reviewLine(r: FeedbackRow): string {
  return `${r.clip.code} ${DID[r.verdict]}${r.text ? `: ${quoted(r.text)}` : ""}`;
}

export type ReviewStats = { clips: number; approved: number; killed: number; redos: number; guessed: number; right: number };

/**
 * Rye's first call on each of the lane's last clips: notes and anything
 * after a Redo don't count. redos is every Redo those clips got. A guess is
 * right when approve_odds of 0.5 or more met an Approve, or less met anything else.
 */
export async function reviewStats(db: Db, { lane, limit = 30 }: { lane: LaneId; limit?: number }): Promise<ReviewStats> {
  const first = await db
    .select()
    .from(feedback)
    .where(and(eq(feedback.lane, lane), eq(feedback.firstPass, true), ne(feedback.verdict, "note"), isClipReview()))
    .orderBy(desc(feedback.id))
    .limit(limit);
  const clipIds = [...new Set(first.map((f) => f.clipId))];
  const [redos] = clipIds.length
    ? await db.select({ n: count() }).from(feedback).where(and(eq(feedback.verdict, "redo"), inArray(feedback.clipId, clipIds)))
    : [];
  const guesses = first.filter((f) => f.approveOdds !== null);
  return {
    clips: first.length,
    approved: first.filter((f) => f.verdict === "approve").length,
    killed: first.filter((f) => f.verdict === "kill").length,
    redos: redos?.n ?? 0,
    guessed: guesses.length,
    right: guesses.filter((f) => ((f.approveOdds ?? 0) >= 0.5) === (f.verdict === "approve")).length,
  };
}

/** The reviews with these ids, oldest first: a lesson's evidence. */
export async function reviewsById(db: Db, ids: readonly number[]): Promise<FeedbackRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(feedback).where(inArray(feedback.id, [...ids])).orderBy(asc(feedback.id));
}

/** Rye's last reviews in the lane, newest first. */
export async function recentFeedback(db: Db, lane: LaneId, limit: number): Promise<FeedbackRow[]> {
  // Clip and long-form reviews only: an order plan's review never reaches a story-brain prompt (M1 1.2).
  return db.select().from(feedback).where(and(eq(feedback.lane, lane), isClipReview())).orderBy(desc(feedback.id)).limit(limit);
}

/** The lane's latest reviews with one verdict, newest first: the approved or killed examples in the story brain's prompt. */
export async function examples(db: Db, lane: LaneId, verdict: Verdict, limit: number): Promise<FeedbackRow[]> {
  return db
    .select()
    .from(feedback)
    .where(and(eq(feedback.lane, lane), eq(feedback.verdict, verdict), isClipReview()))
    .orderBy(desc(feedback.id))
    .limit(limit);
}

// Rye's reviews: every Approve, Redo note, Kill (with its reason) and reply
// to a card, each saved with a snapshot of the card as Rye saw it. The
// lessons stage learns from them.
import { eq, sql } from "drizzle-orm";
import type { Brief, Clip, Edit, LAUGH_TYPES, Longform, Segment } from "./contract.ts";
import type { Db } from "./db/client.ts";
import { feedback, type VERDICTS } from "./db/schema.ts";
import { clipCode } from "./ids.ts";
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

export type Snapshot = ClipSnapshot | LongformSnapshot;

/** Seconds to one decimal, as the card shows them. */
const tenths = (sec: number): number => Number(sec.toFixed(1));

export function clipSnapshot(brief: Brief, item: Clip | Longform, n: number, seq: number, redoCount: number): Snapshot {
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

/** Saves Rye's verdict on one card, with the card as it is now. Returns the row's id. */
export async function recordFeedback(db: Db, row: ClipRow, verdict: Verdict, text: string | null = null): Promise<number> {
  const [up, brief] = await Promise.all([getUpload(db, row.sourceId), getBrief(db, row.sourceId)]);
  const item = row.n === 0 ? brief.longform : brief.clips.find((c) => c.clip_id === row.clipId);
  if (!item) throw new Error(`${row.clipId} is not in brief ${brief.source_id}`);
  const clip = clipSnapshot(brief, item, row.n, up.seq, row.redoCount);
  const [saved] = await db
    .insert(feedback)
    .values({ clipId: row.clipId, sourceId: row.sourceId, verdict, text, clip, approveOdds: clip.approve_odds, firstPass: row.redoCount === 0 })
    .$returningId();
  return saved.id;
}

/** The "why?" after a Kill went out as this message, so Rye's reply finds the Kill. */
export async function askedWhy(db: Db, id: number, promptMessageId: number): Promise<void> {
  await db.update(feedback).set({ promptMessageId }).where(eq(feedback.id, id));
}

/** Rye's answer to a Kill's "why?". A second answer is added to the first. False if the message was not that question. */
export async function attachFeedbackText(db: Db, promptMessageId: number, text: string): Promise<boolean> {
  const [res] = await db
    .update(feedback)
    .set({ text: sql`CONCAT_WS(${"\n"}, ${feedback.text}, ${text})` })
    .where(eq(feedback.promptMessageId, promptMessageId));
  return res.affectedRows > 0;
}

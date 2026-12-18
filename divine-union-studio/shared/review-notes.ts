// The review room's notes (M1 1.7): every note Rye makes on a piece in the
// room is one review_notes row, and its words are one feedback_events row
// (feedback_event_id), so the memory engine reads them with their lane,
// stage, platform and target.
//
//   frame note   pinned to a frame or a range of one render: target piece:<id>@f<frame>, stage edit
//   reply        a note in another's thread (parent_id)
//   voice note   its text comes from note_transcribe; the feedback row is written then
//   fill         keep, drop or a note on a planned fill (plan 2b): stage fill
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { reviewNotes, type FILL_ACTIONS, type NoteShape, type SURFACES } from "./db/schema.ts";
import { recordFeedback, targetRef } from "./feedback-events.ts";
import type { LaneId } from "./lanes.ts";
import type { PlatformName } from "./platforms.ts";

export type ReviewNote = typeof reviewNotes.$inferSelect;
export type FillAction = (typeof FILL_ACTIONS)[number];
type Surface = (typeof SURFACES)[number];

/** A note's words go to the memory as at most this much. */
export const MAX_NOTE_CHARS = 2000;

/** 0:13.7 for frame 412 at 30 fps: minutes, seconds and a tenth. */
export function timeLabel(frame: number, fps: number): string {
  const tenths = Math.floor((frame / fps) * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenths % 10}`;
}

/** Where a note sits, as a person reads it: "At 0:13.7 (frame 412)" or "From 0:01.0 to 0:02.3 (frames 30 to 70)". */
export function whereLabel(n: Pick<ReviewNote, "frameIn" | "frameOut" | "fps">): string {
  if (n.frameIn === null || !n.fps) return "On the whole piece";
  if (n.frameOut === null || n.frameOut === n.frameIn) return `At ${timeLabel(n.frameIn, n.fps)} (frame ${n.frameIn})`;
  return `From ${timeLabel(n.frameIn, n.fps)} to ${timeLabel(n.frameOut, n.fps)} (frames ${n.frameIn} to ${n.frameOut})`;
}

/** A pin's words while its voice note is still being transcribed. */
export const VOICE_PENDING = "(voice note, words to follow)";

/** A pinned note as one line of a Redo's note, for the revise run. */
export function pinLine(n: ReviewNote): string {
  const shape = n.shape ? `, ${n.shape.kind} drawn at ${Math.round(n.shape.x * 100)}% across, ${Math.round(n.shape.y * 100)}% down` : "";
  return `${whereLabel(n)}${shape}: ${n.text ?? VOICE_PENDING}`;
}

/** The segment and beat a frame falls in, from the render's timeline (1.5's timeline.json). */
export type Segment = { id: string; startFrame: number; endFrame: number; beat: string | null };

export function segmentAt(segments: readonly Segment[] | null | undefined, frame: number): Segment | null {
  return segments?.find((s) => frame >= s.startFrame && frame < s.endFrame) ?? null;
}

/** Who wrote the note and what it is about, beyond the row itself. */
export type NoteContext = {
  lane: LaneId;
  /** The platform when the render is a platform's variant. */
  platform?: string | null;
  segments?: readonly Segment[] | null;
  by?: string;
  via: Surface;
  now?: Date;
};

export type NewFrameNote = {
  pieceId: string;
  renderId: string | null;
  edlVersion: number;
  frameIn: number | null;
  frameOut?: number | null;
  fps: number | null;
  shape?: NoteShape | null;
  text: string | null;
  voiceKey?: string | null;
  parentId?: number | null;
};

/** The memory's line for a frame note's place: frame, time, segment and beat. */
function placeSummary(n: Pick<ReviewNote, "frameIn" | "frameOut" | "fps">, segments: NoteContext["segments"]): string {
  if (n.frameIn === null || !n.fps) return "Note on the whole piece";
  const seg = segmentAt(segments, n.frameIn);
  return [whereLabel(n), seg ? `segment ${seg.id}` : null, seg?.beat ? `beat ${seg.beat}` : null].filter(Boolean).join(", ");
}

const frameTarget = (pieceId: string, frame: number | null): string => targetRef("piece", frame === null ? pieceId : `${pieceId}@f${frame}`);

/** A note's words into the memory, tied to the note (feedback_event_id). Null when it has no words yet. */
export async function feedbackFor(conn: Conn, note: ReviewNote, ctx: NoteContext): Promise<number | null> {
  if (!note.text) return null;
  const stage = note.fillId ? "fill" : "edit";
  const target = note.fillId ? targetRef("fill", `${note.pieceId}/${note.fillId}`) : frameTarget(note.pieceId, note.frameIn);
  const summary = note.fillId ? `Fill ${note.fillId}: ${note.fillAction}` : placeSummary(note, ctx.segments);
  const event = await recordFeedback(
    conn,
    {
      lane: ctx.lane,
      kind: "taste",
      stage,
      platform: (ctx.platform ?? null) as PlatformName | null,
      target,
      text: note.text.slice(0, MAX_NOTE_CHARS),
      summary,
      by: ctx.by ?? "rye",
      via: ctx.via,
    },
    ctx.now,
  );
  await conn.update(reviewNotes).set({ feedbackEventId: event.id }).where(eq(reviewNotes.id, note.id));
  return event.id;
}

export async function getNote(conn: Conn, id: number): Promise<ReviewNote | null> {
  const [row] = await conn.select().from(reviewNotes).where(eq(reviewNotes.id, id));
  return row ?? null;
}

/** The note a voice key is saved on, if any (a key is one note: review_notes_voice is unique). */
export async function voiceNoteOf(conn: Conn, voiceKey: string): Promise<ReviewNote | null> {
  const [row] = await conn.select().from(reviewNotes).where(eq(reviewNotes.voiceKey, voiceKey));
  return row ?? null;
}

/** Saves a note and, when it has words, its feedback row. A voice note's row comes with its transcript. */
export async function addFrameNote(conn: Conn, input: NewFrameNote, ctx: NoteContext): Promise<ReviewNote> {
  const text = input.text?.trim() ? input.text.trim() : null;
  if (!text && !input.voiceKey) throw new Error("A note needs words or a voice note");
  const [saved] = await conn
    .insert(reviewNotes)
    .values({
      pieceId: input.pieceId,
      renderId: input.renderId,
      edlVersion: input.edlVersion,
      frameIn: input.frameIn,
      frameOut: input.frameOut ?? null,
      fps: input.fps,
      shape: input.shape ?? null,
      text,
      voiceKey: input.voiceKey ?? null,
      parentId: input.parentId ?? null,
      by: ctx.by ?? "rye",
      via: ctx.via,
      createdAt: ctx.now ?? new Date(),
    })
    .$returningId();
  const note = await getNote(conn, saved.id);
  if (!note) throw new Error(`review note ${saved.id} vanished`);
  const feedbackEventId = await feedbackFor(conn, note, ctx);
  return { ...note, feedbackEventId };
}

/** A planned fill, as the room shows it (order/1 piece.fills, 1.2). */
export type FillRef = { id: string; kind: string; show: string };

/** Keep, drop or a note on a planned fill. Keep and drop without words still go to the memory as a short factual line. */
export async function addFillNote(
  conn: Conn,
  input: { pieceId: string; edlVersion: number; fill: FillRef; action: FillAction; text?: string | null },
  ctx: NoteContext,
): Promise<ReviewNote> {
  const words = input.text?.trim() || null;
  if (input.action === "note" && !words) throw new Error("A note on a fill needs words");
  const verb = input.action === "keep" ? "Kept" : input.action === "drop" ? "Dropped" : null;
  const text = verb ? `${verb} the planned ${input.fill.kind} fill (${input.fill.show})${words ? `: ${words}` : "."}` : words;
  const [saved] = await conn
    .insert(reviewNotes)
    .values({
      pieceId: input.pieceId,
      edlVersion: input.edlVersion,
      fillId: input.fill.id,
      fillAction: input.action,
      text,
      by: ctx.by ?? "rye",
      via: ctx.via,
      createdAt: ctx.now ?? new Date(),
    })
    .$returningId();
  const note = await getNote(conn, saved.id);
  if (!note) throw new Error(`review note ${saved.id} vanished`);
  return { ...note, feedbackEventId: await feedbackFor(conn, note, ctx) };
}

/** Each fill's latest keep or drop on this EDL version. A fill with neither isn't listed. */
export async function fillStates(conn: Conn, pieceId: string, edlVersion: number): Promise<Record<string, "keep" | "drop">> {
  const rows = await conn
    .select({ fillId: reviewNotes.fillId, action: reviewNotes.fillAction })
    .from(reviewNotes)
    .where(and(eq(reviewNotes.pieceId, pieceId), eq(reviewNotes.edlVersion, edlVersion), isNotNull(reviewNotes.fillId)))
    .orderBy(asc(reviewNotes.id));
  const out: Record<string, "keep" | "drop"> = {};
  for (const r of rows) if (r.fillId && (r.action === "keep" || r.action === "drop")) out[r.fillId] = r.action;
  return out;
}

/** The piece's notes, newest first. */
export async function notesOf(conn: Conn, pieceId: string): Promise<ReviewNote[]> {
  return conn.select().from(reviewNotes).where(eq(reviewNotes.pieceId, pieceId)).orderBy(desc(reviewNotes.id));
}

/**
 * A voice note's words, once transcribed: the row's text and, unless
 * feedback is false (a decision's spoken note, which the gate records), its
 * feedback row. Null if it already had words.
 */
export async function setNoteText(conn: Conn, id: number, text: string, ctx: NoteContext, feedback = true): Promise<ReviewNote | null> {
  const note = await getNote(conn, id);
  if (!note || note.text !== null) return null;
  const words = text.trim() || "(no words heard)";
  await conn.update(reviewNotes).set({ text: words }).where(eq(reviewNotes.id, id));
  const updated = { ...note, text: words };
  return { ...updated, feedbackEventId: feedback ? await feedbackFor(conn, updated, ctx) : null };
}

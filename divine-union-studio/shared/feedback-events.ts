// Feedback not tied to a gate: the /feedback door ("too many cards"), and
// from WP 0.7 a note on any stage, by tap, text or voice. Decisions on a gate
// go through shared/gates.ts decideGate(), and their reviews live in the
// `feedback` table (shared/feedback.ts).
//
// The API is one writer. WP 0.7 builds the memory engine on these rows: the
// taste, process and bug sorter fills `kind` where it is null, and taste
// notes become lessons in their lane and stage.
//
//   recordFeedback(db, { lane, text, via, by?, stage?, target?, kind? })
//
//   lane    the lane it is about (shared/lanes.ts); the default lane when none is named.
//   text    Rye's words, as he wrote them (trimmed). Empty is refused.
//   via     the surface it came from: telegram, web or mcp.
//   by      who sent it; "rye" unless said otherwise.
//   stage   where in the making it is about: a LESSON_STAGES value, or a later
//           station's name. Null: the workflow itself.
//   target  the exact thing, as targetRef(kind, id): "clip:<clipId>",
//           "gate:<gateId>", "upload:<sourceId>". Null: nothing in particular.
//   kind    process, taste or bug when the surface knows (/feedback is
//           process). Null: not sorted yet.
import type { Conn } from "./db/client.ts";
import { feedbackEvents, type FEEDBACK_KINDS } from "./db/schema.ts";
import type { Surface } from "./gates.ts";
import type { LaneId } from "./lanes.ts";

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type FeedbackEvent = typeof feedbackEvents.$inferSelect;

export type NewFeedback = {
  lane: LaneId;
  text: string;
  via: Surface;
  by?: string;
  stage?: string | null;
  target?: string | null;
  kind?: FeedbackKind | null;
};

/** What a note is about, as one string: targetRef("clip", id) is "clip:<id>". */
export const targetRef = (kind: string, id: string): string => `${kind}:${id}`;

/** Stores one note and returns it as saved. */
export async function recordFeedback(db: Conn, input: NewFeedback, now = new Date()): Promise<FeedbackEvent> {
  const text = input.text.trim();
  if (!text) throw new Error("A feedback note can't be empty");
  const row = {
    lane: input.lane,
    stage: input.stage ?? null,
    target: input.target ?? null,
    kind: input.kind ?? null,
    text,
    by: input.by ?? "rye",
    via: input.via,
    createdAt: now,
  };
  const [saved] = await db.insert(feedbackEvents).values(row).$returningId();
  return { id: saved.id, ...row };
}

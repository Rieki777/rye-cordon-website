// The plan's notes that Rye sees on the G0 card (QA M1 and the first-order
// defaults, 2026-11-19). They live in plan.notes (order.json, so the web
// sheet has them too); the card prints the ones isCardNote picks, one line
// each. Rye's own Edit notes ("Rye: ...") stay in plan.notes and off the card.
import { PlanningFailed } from "./route.ts";

/** A lane's planner failed its checks twice: that lane is skipped (or keeps its last pieces) and the rest is planned. */
export class LaneFailed extends PlanningFailed {
  readonly reasons: string[];

  constructor(message: string, reasons: readonly string[]) {
    super(message);
    this.reasons = [...reasons];
  }
}

const CARD_NOTE = /^(.+ pieces (skipped|kept as they were): |First order: )/;

/** True for a note the card prints. */
export const isCardNote = (note: string): boolean => CARD_NOTE.test(note);

/** The card's note lines, in plan order. */
export const cardNotes = (plan: { notes: readonly string[] }): string[] => plan.notes.filter(isCardNote);

/** "piece 1003: Rye does not post to YouTube Shorts (youtube_short)" as "Rye doesn't post to YouTube Shorts". */
export function plainPieceError(error: string): string {
  return error
    .replace(/^(piece|shoot) \d+[a-z]?: /, "")
    .replace(/ \([a-z][a-z0-9_]*\)/g, "")
    .replace(/\bdoes not\b/g, "doesn't")
    .replace(/—|–/g, ",")
    .trim();
}

/** "Rye pieces skipped: Rye doesn't post to YouTube Shorts", the reasons deduped, short. */
export function skipNote(laneLabel: string, reasons: readonly string[], kept = false): string {
  const plain = [...new Set(reasons.map(plainPieceError).filter(Boolean))];
  const text = plain.slice(0, 3).join("; ") + (plain.length > 3 ? `; and ${plain.length - 3} more` : "");
  const line = `${laneLabel} pieces ${kept ? "kept as they were" : "skipped"}: ${text || "the planner couldn't plan them"}`;
  return line.length > 300 ? `${line.slice(0, 299)}…` : line;
}

/**
 * The checks number a lane's new pieces from 1000 before they get their real
 * numbers; an error Rye sees names the number the piece would have had.
 */
export function renumberDry(error: string, firstN: number | undefined): string {
  return error.replace(/\bpiece 10(\d\d)\b/g, (_, d: string) => (firstN === undefined ? "a piece" : `piece ${firstN + Number(d)}`));
}

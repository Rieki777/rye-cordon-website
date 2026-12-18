// The plan's notes that Rye sees on the G0 card (QA M1 and the first-order
// defaults, 2026-11-19). They live in plan.notes (order.json, so the web
// sheet has them too); the card prints the ones isCardNote picks, one line
// each. Rye's own Edit notes ("Rye: ...") stay in plan.notes and off the card.
import { and, countDistinct, eq, ne } from "drizzle-orm";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { gates } from "../../shared/db/schema.ts";
import { PLATFORM_IDS } from "../../shared/platforms.ts";
import { PlanningFailed } from "./route.ts";

/** A lane's planner failed its checks twice: that lane is skipped (or keeps its last pieces) and the rest is planned. */
export class LaneFailed extends PlanningFailed {
  readonly reasons: string[];

  constructor(message: string, reasons: readonly string[]) {
    super(message);
    this.reasons = [...reasons];
  }
}

const CARD_NOTE = /^(.+ pieces (skipped|kept as they were): |First orders: |Shorter than asked: )/;

/** F2: "Shorter than asked: piece 2 is 3 to 4 s, since its videos hold about 5 s of speech." */
export function shorterNote(n: number, length: { min: number; max: number }, speechSec: number): string {
  const span = length.min === length.max ? `${length.max} s` : `${length.min} to ${length.max} s`;
  return `Shorter than asked: piece ${n} is ${span}, since its videos hold about ${Math.max(1, Math.round(speechSec))} s of speech.`;
}

// ---- First-order defaults (the steelman's quick win) ---------------------------------------

/** The limits hold until this many orders have had their plan approved. */
export const FIRST_ORDERS = 3;

export type PlanLimits = {
  /** The most pieces (count expanded) this plan may make. */
  maxPieces: number;
  /** The most platforms one piece goes to, or null for no limit. */
  maxPlatforms: number | null;
  /** The card's one line about them, or null when nothing is limited. */
  note: string | null;
};

/**
 * While the Studio has fewer than FIRST_ORDERS approved orders (an
 * order_plan gate approved, other than this order's), a plan makes at most
 * FIRST_ORDER_MAX_PIECES pieces and each piece goes to at most
 * MAX_PLATFORMS_PER_PIECE platforms. The card says so in one line.
 */
export async function planLimits(db: Db, orders: Config["orders"], orderId: string): Promise<PlanLimits> {
  const [row] = await db
    .select({ n: countDistinct(gates.subjectRef) })
    .from(gates)
    .where(and(eq(gates.kind, "order_plan"), eq(gates.status, "approved"), ne(gates.subjectRef, orderId)));
  const approved = row?.n ?? 0;
  if (approved >= FIRST_ORDERS) return { maxPieces: orders.maxPieces, maxPlatforms: null, note: null };
  const maxPieces = Math.min(orders.maxPieces, orders.firstOrderMaxPieces);
  const maxPlatforms = orders.maxPlatformsPerPiece < PLATFORM_IDS.length ? orders.maxPlatformsPerPiece : null;
  if (maxPieces === orders.maxPieces && maxPlatforms === null) return { maxPieces, maxPlatforms, note: null };
  const parts = [maxPieces < orders.maxPieces ? `at most ${maxPieces} pieces` : null, maxPlatforms !== null ? `${maxPlatforms} platforms a piece` : null].filter(Boolean);
  return { maxPieces, maxPlatforms, note: `First orders: ${parts.join(", ")}, until ${FIRST_ORDERS} orders are approved (${approved} so far).` };
}

/** Each piece's platforms cut to the limit, in the planner's order. */
export function capPlatforms<P extends { platforms: readonly unknown[] }>(pieces: readonly P[], max: number | null): P[] {
  return max === null ? [...pieces] : pieces.map((p) => (p.platforms.length > max ? { ...p, platforms: p.platforms.slice(0, max) } : p));
}

/** True for a note the card prints. */
export const isCardNote = (note: string): boolean => CARD_NOTE.test(note);

/** The card's note lines, in plan order. */
export const cardNotes = (plan: { notes: readonly string[] }): string[] => plan.notes.filter(isCardNote);

/** "piece 1003: Regen Civics does not post to Threads (threads)" as "Regen Civics doesn't post to Threads". */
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

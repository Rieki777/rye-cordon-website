// An approved order with two transcribed videos and three pieces in the
// making, for the miner's and the Director's tests (WP 1.4).
import type { Db } from "../../shared/db/client.ts";
import { pieces } from "../../shared/db/schema.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { PlanPiece } from "../../shared/order-contract.ts";
import { timedTranscript } from "./edl.ts";
import type { MemoryBlobStore } from "./fake-storage.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, planPiece, seedOrder } from "./order-plans.ts";

export const SPOKEN_A = ["There is a tax on your aura.", "We have assessed it this morning.", "It is far too heavy, per aura.", "Nobody settles it in this lifetime.", "The Ministry will be in touch.", "Please hold very still."];
export const SPOKEN_B = ["Your field has been re-filed.", "It took eleven lifetimes.", "We charge by the incarnation.", "The receipt is in your aura."];

export const P01 = `${ORDER_ID}-p01`;
export const P02A = `${ORDER_ID}-p02a`;
export const P02B = `${ORDER_ID}-p02b`;

/** p01 spans both videos; p02a and p02b are two shorts from video 1. */
export async function seedMakingOrder(db: Db, blobs: MemoryBlobStore, lane: LaneId, over: Partial<PlanPiece> = {}): Promise<void> {
  await seedOrder(db, blobs, {
    lane,
    status: "producing",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  const row = (n: number, id: string, sources: string[]) => ({
    id,
    orderId: ORDER_ID,
    n,
    lane,
    series: null,
    format: (over.format ?? "short") as PlanPiece["format"],
    status: "making" as const,
    spec: planPiece(n, { lane, length_sec: { min: 3, max: 30 }, sources: sources.map((s) => ({ source_id: s, hint_lines: [] })), ...over }) as unknown as Record<string, unknown>,
    planVersion: 1,
  });
  await db.insert(pieces).values([row(1, P01, [SOURCE_A, SOURCE_B]), row(2, P02A, [SOURCE_A]), row(2, P02B, [SOURCE_A])]);
}

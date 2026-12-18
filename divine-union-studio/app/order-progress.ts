// QA M12: Rye heard nothing between "Planning now" and the order card, or
// once rendering started. Three milestones only, each edited into the
// order's "Order 14: ... Planning now." message (orders.tg_ack_message_id):
//   understood   the videos are understood; the order card comes soon
//   making       G0 approved: making N pieces
//   first_ready  the first piece is in the review room
// A milestone is only ever said once, and a later one replaces an earlier
// one's line. If the message can't be edited (deleted, too old), the line
// goes as a new message instead: at most one per milestone, so three per
// order. It reads the order's state from the tables, so the flow's own code
// is untouched. Runs in housekeeping on the roles that drive orders.
import { and, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { getState, setState } from "../shared/app-state.ts";
import { orders, pieces } from "../shared/db/schema.ts";
import { ackTextKey } from "../shared/orders.ts";
import type { Ctx } from "./context.ts";

export const PROGRESS_STAGES = ["understood", "making", "first_ready"] as const;
export type ProgressStage = (typeof PROGRESS_STAGES)[number];

/** app_state: the last milestone said for an order. */
const stageKey = (orderId: string) => `order-progress:${orderId}`;

const LIVE = ["planning", "plan_review", "producing", "in_review"] as const;
const LOOK_BACK_MS = 7 * 24 * 3_600_000;
const NOT_MADE = new Set(["dropped", "killed", "planned"]);
const READY = new Set(["in_review", "approved"]);

export function progressLine(stage: ProgressStage, o: { seq: number; pieces: number }): string {
  if (stage === "understood") return "Videos understood. The order card comes soon.";
  if (stage === "making") return `Making ${o.pieces} piece${o.pieces === 1 ? "" : "s"}.`;
  return `First piece ready: /review ${o.seq} opens the room.`;
}

/** The furthest milestone an order has reached, from its status and its pieces. */
export function stageOf(status: string, pieceStatuses: readonly string[]): ProgressStage | null {
  if (pieceStatuses.some((s) => READY.has(s))) return "first_ready";
  if (status === "producing" || status === "in_review") return "making";
  if (status === "planning" || status === "plan_review") return "understood";
  return null;
}

/** Says each order's newest milestone once. Returns how many lines it said. */
export async function tellOrderProgress(ctx: Ctx, now = new Date()): Promise<number> {
  const { db, messenger } = ctx.deps;
  const live = await db
    .select({ id: orders.id, seq: orders.seq, status: orders.status, ackId: orders.tgAckMessageId })
    .from(orders)
    .where(and(inArray(orders.status, [...LIVE]), isNotNull(orders.tgAckMessageId), gt(orders.submittedAt, new Date(now.getTime() - LOOK_BACK_MS))));
  let said = 0;
  for (const o of live) {
    const rows = await db.select({ status: pieces.status }).from(pieces).where(eq(pieces.orderId, o.id));
    const stage = stageOf(o.status, rows.map((r) => r.status));
    if (!stage) continue;
    const before = await getState(db, stageKey(o.id));
    if (before && PROGRESS_STAGES.indexOf(before as ProgressStage) >= PROGRESS_STAGES.indexOf(stage)) continue;
    const line = progressLine(stage, { seq: o.seq, pieces: rows.filter((r) => !NOT_MADE.has(r.status)).length });
    // Saved first: a second process at the same moment would at most repeat the same edit.
    await setState(db, stageKey(o.id), stage);
    const base = await getState(db, ackTextKey(o.id));
    try {
      if (!base || o.ackId === null) throw new Error("no ack to edit");
      await messenger.edit(o.ackId, `${base}\n${line}`);
    } catch {
      try {
        await messenger.send(`Order ${o.seq}: ${line}`);
      } catch (err) {
        // Not said: the next pass tries again.
        await setState(db, stageKey(o.id), before ?? "");
        console.error(`Order ${o.seq}'s progress line didn't send:`, err);
        continue;
      }
    }
    said++;
  }
  return said;
}

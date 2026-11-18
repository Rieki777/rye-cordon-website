// The piece step `enhance` in 1.2's registry shape (M1 plan 2.5). It runs
// beside `direct`; `render_master` waits on both. enqueue makes the order's
// windows and the enhance_order family (enhanceOrder), and returns the
// parent so the flow's own enqueue finds it already there; done is true when
// no window the piece's moments need is still queued (a failed window means
// render uses the raw source there, and Rye has heard).
import type { Db } from "../../shared/db/client.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { StepDef } from "../09-normalize/steps.ts";
import { enhanceDone, enhanceOrder } from "./station.ts";
import type { Moment } from "./windows.ts";

export type PieceStepCtx = { db: Db; orderId: string; pieceId: string; lane: LaneId; moments: readonly Moment[] };

export const enhanceStep: StepDef<PieceStepCtx> = {
  kind: "enhance_order",
  enqueue: async (ctx) => {
    const { parentKey } = await enhanceOrder(ctx.db, ctx.orderId, ctx.lane, ctx.moments);
    // The family exists already: the same key, so the flow's enqueue finds it and makes nothing new.
    return [{ kind: "enhance_order", subject: ctx.orderId, idempotencyKey: parentKey, laneId: ctx.lane, payload: { orderId: ctx.orderId } }];
  },
  done: (ctx) => enhanceDone(ctx.db, ctx.orderId, ctx.moments),
};

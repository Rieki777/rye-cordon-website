// The piece step `enhance` in 1.2's registry shape (M1 plan 2.5). It runs
// beside `direct`; `render_master` waits on both. enqueue makes the order's
// windows and the enhance_order family (enhanceOrder), and returns the
// parent so the flow's own enqueue finds it already there; done is true when
// no window the piece's moments need is still queued (a failed window means
// render uses the raw source there, and Rye has heard).
//
// enhanceFlowStep is the same step in the flow's own shape (StepCtx): the
// piece's moments come from mining (momentsOfPiece), its lane from the piece.
// Enhance never blocks a piece: with no moments, or a source that was never
// normalized, it passes with a log line, and an error while making the
// windows passes too (render uses the raw source). Without Modal or Auphonic
// the windows still get the free local tier (deep-filter or ffmpeg's afftdn,
// then the EQ chain); a paid provider missing its env is a window flag
// (no_auphonic), never a failure.
import { inArray } from "drizzle-orm";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia } from "../../shared/db/schema.ts";
import { isLaneId, type LaneId } from "../../shared/lanes.ts";
import { getPiece } from "../../shared/pieces.ts";
import type { StepDef } from "../09-normalize/steps.ts";
import { registerStep, type StepCtx, type StepDef as FlowStepDef, type StepRegistry } from "../10-plan/flow.ts";
import { momentsOfPiece } from "../11-mine/mine.ts";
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

/** The piece's view for enhance: its lane, and its picked moments in source time (the reaction hold included). Null when the piece is gone. */
export async function pieceStepCtx(s: StepCtx): Promise<PieceStepCtx | null> {
  const { db } = s.ctx.deps;
  const piece = s.pieceId ? await getPiece(db, s.pieceId) : null;
  if (!piece) return null;
  const lane: LaneId = isLaneId(piece.lane) ? piece.lane : "divine-union";
  const rows = await momentsOfPiece(db, piece.id);
  const moments = rows.map((m) => ({ sourceId: m.sourceId, inSec: m.startSec, outSec: m.endSec + (m.endHoldMs ?? 0) / 1000 })).filter((m) => m.outSec > m.inSec);
  return { db, orderId: piece.orderId, pieceId: piece.id, lane, moments };
}

/**
 * Why enhance passes this piece without windows, or null when it runs:
 * nothing to enhance, or a source that was never normalized (no
 * source_media row, or its FLAC is not in storage).
 */
async function skipReason(c: PieceStepCtx, blobs: Pick<BlobStore, "head"> | undefined): Promise<string | null> {
  if (c.moments.length === 0) return "no moments";
  const ids = [...new Set(c.moments.map((m) => m.sourceId))];
  const rows = await c.db.select({ id: sourceMedia.sourceId, audioKey: sourceMedia.audioKey }).from(sourceMedia).where(inArray(sourceMedia.sourceId, ids));
  const missing: string[] = [];
  for (const id of ids) {
    const key = rows.find((r) => r.id === id)?.audioKey;
    if (!key || (blobs && !(await blobs.head(key)))) missing.push(id);
  }
  return missing.length ? `source ${missing.join(", ")} was never normalized` : null;
}

const warn = (pieceId: string, why: string) => console.warn(`enhance for ${pieceId} passes: ${why}`);

/** enhance in the flow's shape: what flow.ts registers. */
export const enhanceFlowStep: FlowStepDef = {
  kind: "enhance_order",
  enqueue: async (s) => {
    const c = await pieceStepCtx(s);
    if (!c || (await skipReason(c, s.ctx.deps.blobs))) return [];
    try {
      return await enhanceStep.enqueue(c);
    } catch (err) {
      warn(c.pieceId, `couldn't make its windows (${err instanceof Error ? err.message : String(err)}); render uses the raw source`);
      return [];
    }
  },
  done: async (s) => {
    const c = await pieceStepCtx(s);
    if (!c) return true;
    const why = await skipReason(c, s.ctx.deps.blobs);
    if (why) {
      warn(c.pieceId, why);
      return true;
    }
    try {
      return await enhanceStep.done(c);
    } catch (err) {
      warn(c.pieceId, err instanceof Error ? err.message : String(err));
      return true;
    }
  },
};

/**
 * Registers enhance in a registry: the app's FLOW once at load (app/order-jobs.ts,
 * beside 1.4's steps, since the moments it reads are mining's), or a test's own.
 * PIECE_GROUPS runs it beside direct; render_master waits on both.
 */
export function registerEnhanceStep(registry?: StepRegistry): void {
  if (registry) registry.register("enhance", enhanceFlowStep);
  else registerStep("enhance", enhanceFlowStep);
}

// The piece steps WP 1.5 registers in 1.2's flow (stations/10-plan/flow.ts):
// render_master (before QC and the critic) and render_variants (after).
// Each enqueues one render_piece job for the piece's EDL version and is done
// when that job is done and none of its renders failed. A piece with no EDL
// yet (edl_version 0: 1.4's direct step not built) passes both, so the flow
// keeps walking. An EDL that failed Check (a saved fallback, check.ok false)
// is never rendered: the step fails the piece with Check's errors (1.4's rule).
import { and, eq } from "drizzle-orm";
import { jobs, renders } from "../../shared/db/schema.ts";
import { getPiece } from "../../shared/pieces.ts";
import type { PieceStep, StepDef } from "../10-plan/flow.ts";
import { loadEdl } from "./plan.ts";
import { renderPieceKey, type RenderRole } from "./station.ts";

function renderStep(role: RenderRole): StepDef {
  const pieceOf = async (s: Parameters<StepDef["done"]>[0]) => (s.pieceId ? getPiece(s.ctx.deps.db, s.pieceId) : null);
  return {
    kind: "render_piece",
    enqueue: async (s) => {
      const piece = await pieceOf(s);
      if (!piece || piece.edlVersion === 0) return [];
      return [{ kind: "render_piece", subject: piece.id, idempotencyKey: renderPieceKey(piece.id, piece.edlVersion, role), laneId: piece.lane, payload: { role, edlVersion: piece.edlVersion } }];
    },
    done: async (s) => {
      const piece = await pieceOf(s);
      if (!piece) return true;
      if (piece.edlVersion === 0) {
        console.log(`piece ${piece.id} has no EDL yet, render_${role} skipped`);
        return true;
      }
      const [job] = await s.ctx.deps.db.select({ status: jobs.status }).from(jobs).where(eq(jobs.idempotencyKey, renderPieceKey(piece.id, piece.edlVersion, role)));
      if (job?.status !== "done") return false;
      const failed = await s.ctx.deps.db
        .select({ id: renders.id })
        .from(renders)
        .where(and(eq(renders.pieceId, piece.id), eq(renders.edlVersion, piece.edlVersion), eq(renders.status, "failed"), eq(renders.role, role === "master" ? "master" : "variant")));
      return failed.length === 0;
    },
    failed: async (s) => {
      const piece = await pieceOf(s);
      if (!piece || piece.edlVersion === 0) return null;
      const { db, blobs } = s.ctx.deps;
      const edl = await loadEdl(blobs, piece.orderId, piece.id, piece.edlVersion).catch((err: Error) => err);
      if (edl instanceof Error) return `EDL v${piece.edlVersion} can't be read: ${edl.message.slice(0, 200)}`;
      if (!edl.check.ok) return `EDL v${piece.edlVersion} failed Check, so it is not rendered: ${edl.check.errors.slice(0, 3).join("; ") || "no errors listed"}`;
      const [job] = await db.select({ status: jobs.status, lastError: jobs.lastError }).from(jobs).where(eq(jobs.idempotencyKey, renderPieceKey(piece.id, piece.edlVersion, role)));
      if (job?.status === "dead") return `render_${role} stopped: ${(job.lastError ?? "the job died").slice(0, 300)}`;
      // While render_piece runs, a failed row is about to be tried again (up to three tries): not final yet.
      if (job?.status !== "done") return null;
      const [bad] = await db
        .select({ key: renders.variantKey, error: renders.error })
        .from(renders)
        .where(and(eq(renders.pieceId, piece.id), eq(renders.edlVersion, piece.edlVersion), eq(renders.status, "failed"), eq(renders.role, role === "master" ? "master" : "variant")));
      return bad ? `render of ${bad.key} failed: ${(bad.error ?? "no reason recorded").slice(0, 300)}` : null;
    },
  };
}

export const renderMasterStep = renderStep("master");
export const renderVariantsStep = renderStep("variants");

/** The steps for the flow's registry, in its order. */
export function renderSteps(): [PieceStep, StepDef][] {
  return [
    ["render_master", renderMasterStep],
    ["render_variants", renderVariantsStep],
  ];
}

// What the review room (1.7) reads of QC (WP 1.8): the qc and critic parts of
// a piece's Materials (shared/review-source.ts), from qc_results on the
// piece's current EDL version. withQc() wraps any ReviewSource with them, so
// 1.7's own rules decide the rest: isClean() (batch approve's "passed QC
// with no flags") needs qc.passed with no flags and a critic that didn't
// flag it, and the gate records "approved a piece the critic flagged" and
// "killed a piece the critic passed" from materials.critic (shared/piece-gate.ts).
import type { ReviewSource } from "../../shared/review-source.ts";
import type { QcRenderSource } from "./loop.ts";
import { qcMaterials } from "./view.ts";

export { qcMaterials };

/** A ReviewSource whose materials carry QC's verdicts; everything else is the wrapped source's. */
export function withQc(source: ReviewSource, renders?: () => QcRenderSource | undefined): ReviewSource {
  return {
    materials: async (conn, piece) => ({ ...(await source.materials(conn, piece)), ...(await qcMaterials(conn, piece, renders?.())) }),
    editPackage: (conn, id, fields, opts) => source.editPackage(conn, id, fields, opts),
    chooseWindow: (conn, id, choice) => source.chooseWindow(conn, id, choice),
  };
}

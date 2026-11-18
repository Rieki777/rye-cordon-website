// What the review room (1.7) reads of QC (WP 1.8): the qc and critic parts of
// a piece's Materials (shared/review-source.ts), from qc_results on the
// piece's current EDL version. withQc() wraps any ReviewSource with them, so
// 1.7's own rules decide the rest: isClean() (batch approve's "passed QC
// with no flags") needs qc.passed with no flags and a critic that didn't
// flag it, and the gate records "approved a piece the critic flagged" and
// "killed a piece the critic passed" from materials.critic (shared/piece-gate.ts).
import { and, asc, eq } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { qcResults } from "../../shared/db/schema.ts";
import type { Materials, PieceRow, ReviewSource } from "../../shared/review-source.ts";
import type { QcIssue } from "./detectors.ts";
import { variantsOf, type QcRenderSource } from "./loop.ts";

type CriticScores = {
  overall?: number;
  note?: string | null;
  checks?: { name: string; pass: boolean; note: string }[];
  dimensions?: { name: string; score: number; problem: string }[];
};

/**
 * Materials.qc and Materials.critic for the piece's current EDL version.
 * qc: technical QC on the master and every variant (a variant with no row
 * yet, when renders can say so, is a flag). critic: the master's last
 * round; a round with no answer (the critic failed or was skipped) flags
 * the piece for Rye's eye. Both null before any QC ran.
 */
export async function qcMaterials(conn: Conn, piece: Pick<PieceRow, "id" | "edlVersion">, renders?: QcRenderSource): Promise<Pick<Materials, "qc" | "critic">> {
  const rows = await conn
    .select()
    .from(qcResults)
    .where(and(eq(qcResults.pieceId, piece.id), eq(qcResults.edlVersion, piece.edlVersion)))
    .orderBy(asc(qcResults.createdAt));
  const technical = rows.filter((r) => r.layer === "technical");
  if (technical.length === 0) return { qc: null, critic: null };
  const flags = technical.flatMap((r) => (r.issues as unknown as QcIssue[]).map((i) => `${r.role === "variant" ? "Variant: " : ""}${i.message}`));
  if (renders) {
    const have = new Set(technical.map((r) => r.renderId));
    const missing = variantsOf(await renders.rendersOf(piece.id, piece.edlVersion)).filter((v) => !have.has(v.id));
    if (missing.length) flags.push(`${missing.length} variant${missing.length === 1 ? "" : "s"} not through QC yet`);
  }
  const qc = { passed: technical.every((r) => r.pass), flags };
  const round = rows.filter((r) => r.layer === "critic").at(-1);
  // A master through technical QC with no critic round was never judged: Rye's eye, never a batch.
  if (!round) return { qc, critic: technical.some((r) => r.role === "master") ? { passed: false, score: null, notes: ["The critic didn't run"] } : null };
  const s = (round.scores ?? {}) as CriticScores;
  const judged = (round.metrics as { critic_pass?: boolean | null }).critic_pass;
  const notes = [
    ...(s.note ? [s.note] : []),
    ...(s.checks ?? []).filter((c) => !c.pass).map((c) => `${c.name.replace(/_/g, " ")}: ${c.note}`),
    ...(s.dimensions ?? []).filter((d) => d.score < 2).map((d) => `${d.name.replace(/_/g, " ")} ${d.score}/2: ${d.problem}`),
  ];
  return { qc, critic: { passed: judged === true, score: s.overall ?? null, notes } };
}

/** A ReviewSource whose materials carry QC's verdicts; everything else is the wrapped source's. */
export function withQc(source: ReviewSource, renders?: () => QcRenderSource | undefined): ReviewSource {
  return {
    materials: async (conn, piece) => ({ ...(await source.materials(conn, piece)), ...(await qcMaterials(conn, piece, renders?.())) }),
    editPackage: (conn, id, fields, opts) => source.editPackage(conn, id, fields, opts),
    chooseWindow: (conn, id, choice) => source.chooseWindow(conn, id, choice),
  };
}

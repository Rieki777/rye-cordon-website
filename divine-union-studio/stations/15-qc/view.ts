// What QC says about a piece now (WP 1.8): only the newest attempt of its
// master and of each variant counts (a re-render is a new attempt, and the
// old one's rows are history). A newest variant that is still rendering,
// failed, or isn't through QC is a flag, so nothing unfinished batches.
// qcMaterials() is what the review room reads (review.ts withQc); qcClean()
// is the same rule as one boolean.
import { and, asc, eq } from "drizzle-orm";
import type { Conn } from "../../shared/db/client.ts";
import { qcResults } from "../../shared/db/schema.ts";
import type { Materials, PieceRow } from "../../shared/review-source.ts";
import { getPiece } from "../../shared/pieces.ts";
import type { QcIssue } from "./detectors.ts";
import type { QcRender, QcRenderSource } from "./loop.ts";

/** The newest attempt of the master, whatever its status. */
export const newestMaster = (renders: readonly QcRender[]): QcRender | null => renders.filter((r) => r.role === "master").sort((a, b) => b.attempt - a.attempt)[0] ?? null;
/** The master QC judges: the newest attempt, once it is done. */
export const masterOf = (renders: readonly QcRender[]): QcRender | null => {
  const m = newestMaster(renders);
  return m?.status === "done" ? m : null;
};
/** The newest attempt of each variant, whatever its status. */
export function newestVariants(renders: readonly QcRender[]): QcRender[] {
  const newest = new Map<string, QcRender>();
  for (const r of renders) if (r.role === "variant" && (newest.get(r.variantKey)?.attempt ?? 0) < r.attempt) newest.set(r.variantKey, r);
  return [...newest.values()];
}
/** The newest variants that are done: the ones QC runs on. */
export const variantsOf = (renders: readonly QcRender[]): QcRender[] => newestVariants(renders).filter((r) => r.status === "done");

type CriticScores = {
  overall?: number;
  note?: string | null;
  checks?: { name: string; pass: boolean; note: string }[];
  dimensions?: { name: string; score: number; problem: string }[];
};

const unfinished = (what: string, r: QcRender): string => `${what} ${r.status === "failed" ? "failed to render" : "is still rendering"}`;

/**
 * Materials.qc and Materials.critic for the piece's current EDL version.
 * qc: technical QC on the newest master and the newest of every variant;
 * with renders, a newest attempt not done or not through QC is a flag.
 * critic: the newest master's round; one with no answer, or no round at
 * all, flags the piece for Rye's eye. Both null before any QC ran.
 */
export async function qcMaterials(conn: Conn, piece: Pick<PieceRow, "id" | "edlVersion">, renders?: QcRenderSource): Promise<Pick<Materials, "qc" | "critic">> {
  const rows = await conn
    .select()
    .from(qcResults)
    .where(and(eq(qcResults.pieceId, piece.id), eq(qcResults.edlVersion, piece.edlVersion)))
    .orderBy(asc(qcResults.createdAt));
  const flags: string[] = [];
  let masterId: string | null;
  let current: (r: (typeof rows)[number]) => boolean;
  if (renders) {
    const all = await renders.rendersOf(piece.id, piece.edlVersion);
    const m = newestMaster(all);
    const vs = newestVariants(all);
    masterId = m?.id ?? null;
    const ids = new Set([...(m ? [m.id] : []), ...vs.map((v) => v.id)]);
    current = (r) => ids.has(r.renderId);
    if (m && m.status !== "done") flags.push(unfinished("The master", m));
    for (const v of vs) {
      if (v.status !== "done") flags.push(unfinished(`Variant ${v.variantKey}`, v));
      else if (!rows.some((r) => r.renderId === v.id && r.layer === "technical")) flags.push(`Variant ${v.variantKey} not through QC yet`);
    }
  } else {
    // Without the render source, the newest master row stands for the master.
    masterId = rows.filter((r) => r.role === "master" && r.layer === "technical").at(-1)?.renderId ?? null;
    current = (r) => r.role === "variant" || r.renderId === masterId;
  }
  const technical = rows.filter((r) => r.layer === "technical" && current(r));
  if (technical.length === 0) return flags.length ? { qc: { passed: false, flags }, critic: null } : { qc: null, critic: null };
  flags.unshift(...technical.flatMap((r) => (r.issues as unknown as QcIssue[]).map((i) => `${r.role === "variant" ? "Variant: " : ""}${i.message}`)));
  const qc = { passed: technical.every((r) => r.pass), flags };
  const round = rows.filter((r) => r.layer === "critic" && r.renderId === masterId).at(-1);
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

/**
 * "Passed QC with no flags" as one boolean, the rule 1.7's isClean applies
 * to qcMaterials(): technical QC passed with no flag on the newest master
 * and every newest variant, and the critic passed the master.
 */
export async function qcClean(conn: Conn, pieceId: string, renders?: QcRenderSource): Promise<boolean> {
  const piece = await getPiece(conn, pieceId);
  if (!piece || piece.edlVersion === 0) return false;
  const m = await qcMaterials(conn, piece, renders);
  return m.qc?.passed === true && m.qc.flags.length === 0 && m.critic?.passed === true;
}

// Mining, step 5 (WP 1.4): the selection's rules, in code. The select run
// proposes an outline per piece; these rules say what's wrong with it (sent
// back once) and, after that, drop the offending picks.
import { z } from "zod";

/** At most this many pieces share a premise. */
export const MAX_PIECES_PER_PREMISE = 2;
/** A piece that spans videos stitches this many moments, from at least two videos. */
export const STITCH = { min: 2, max: 6 } as const;

export const SelectOutput = z.object({
  pieces: z.array(z.object({ piece_id: z.string().min(1), outline: z.array(z.object({ code: z.string().min(1), angles: z.array(z.number().int().min(1)) })) })),
});
export type SelectOutput = z.infer<typeof SelectOutput>;
export type PiecePick = SelectOutput["pieces"][number];

export type SelPiece = { piece_id: string; sources: readonly string[]; spans: boolean };
export type SelCandidate = { code: string; source_id: string; premise: string };

/** An order video as angle rules see it: its number, id and sync group (null when not synced, or flagged). */
export type SyncedVideo = { n: number; source_id: string; group: string | null };

/**
 * The angles a moment may keep (lane wall): another of the piece's own videos,
 * in the same sync group as the moment's. An angle from another lane's video,
 * or from a phone that isn't synced with this one, is dropped.
 */
export function allowedAngles(angleVideos: readonly number[], momentSource: string, piece: Pick<SelPiece, "sources">, videos: readonly SyncedVideo[]): string[] {
  const own = videos.find((v) => v.source_id === momentSource);
  if (!own?.group) return [];
  const ok = angleVideos.flatMap((n) => {
    const v = videos.find((x) => x.n === n);
    return v && v.source_id !== momentSource && v.group === own.group && piece.sources.includes(v.source_id) ? [v.source_id] : [];
  });
  return [...new Set(ok)];
}

export function selectionErrors(picks: readonly PiecePick[], pieces: readonly SelPiece[], cands: readonly SelCandidate[], videos: readonly SyncedVideo[] = []): string[] {
  const errors: string[] = [];
  const byCode = new Map(cands.map((c) => [c.code, c]));
  const used = new Map<string, string>();
  const premisePieces = new Map<string, Set<string>>();
  for (const p of picks) {
    const piece = pieces.find((x) => x.piece_id === p.piece_id);
    if (!piece) {
      errors.push(`${p.piece_id} is not one of the pieces`);
      continue;
    }
    for (const o of p.outline) {
      const c = byCode.get(o.code);
      if (!c) {
        errors.push(`${p.piece_id}: ${o.code} is not a candidate`);
        continue;
      }
      const other = used.get(o.code);
      if (other && other !== p.piece_id) errors.push(`${o.code} is in ${other} and ${p.piece_id}; a candidate goes in one piece`);
      used.set(o.code, p.piece_id);
      if (!piece.sources.includes(c.source_id)) errors.push(`${p.piece_id}: ${o.code} is from a video this piece doesn't draw on`);
      const kept = allowedAngles(o.angles, c.source_id, piece, videos);
      for (const n of o.angles) {
        const id = videos.find((v) => v.n === n)?.source_id;
        if (!id || !kept.includes(id)) errors.push(`${p.piece_id}: ${o.code}'s angle video ${n} is not a synced video of this piece`);
      }
      const set = premisePieces.get(c.premise) ?? new Set();
      set.add(p.piece_id);
      premisePieces.set(c.premise, set);
    }
    if (piece.spans && p.outline.length > 0) {
      const sources = new Set(p.outline.map((o) => byCode.get(o.code)?.source_id).filter(Boolean));
      if (p.outline.length < STITCH.min || p.outline.length > STITCH.max || sources.size < 2) {
        errors.push(`${p.piece_id} spans videos: stitch ${STITCH.min} to ${STITCH.max} moments from at least two videos`);
      }
    }
  }
  for (const [premise, set] of premisePieces) {
    if (set.size > MAX_PIECES_PER_PREMISE) errors.push(`premise ${premise} is in ${set.size} pieces; at most ${MAX_PIECES_PER_PREMISE}`);
  }
  return errors;
}

/** The picks with every broken rule dropped, in piece order: first come keeps. Spanning is left to the Director, with a warning. */
export function enforceSelection(picks: readonly PiecePick[], pieces: readonly SelPiece[], cands: readonly SelCandidate[]): { picks: PiecePick[]; warnings: string[] } {
  const byCode = new Map(cands.map((c) => [c.code, c]));
  const used = new Set<string>();
  const premisePieces = new Map<string, Set<string>>();
  const warnings: string[] = [];
  const out: PiecePick[] = [];
  for (const piece of pieces) {
    const p = picks.find((x) => x.piece_id === piece.piece_id);
    const outline: PiecePick["outline"] = [];
    for (const o of p?.outline ?? []) {
      const c = byCode.get(o.code);
      if (!c || used.has(o.code) || !piece.sources.includes(c.source_id)) continue;
      const set = premisePieces.get(c.premise) ?? new Set<string>();
      if (!set.has(piece.piece_id) && set.size >= MAX_PIECES_PER_PREMISE) continue;
      if (piece.spans && outline.length >= STITCH.max) continue;
      set.add(piece.piece_id);
      premisePieces.set(c.premise, set);
      used.add(o.code);
      outline.push(o);
    }
    if (piece.spans && outline.length > 0 && new Set(outline.map((o) => byCode.get(o.code)!.source_id)).size < 2) warnings.push(`${piece.piece_id} was meant to span videos but its moments come from one`);
    out.push({ piece_id: piece.piece_id, outline });
  }
  return { picks: out, warnings };
}

export const StrangerOutput = z.object({ verdicts: z.array(z.object({ code: z.string().min(1), stands_alone: z.boolean(), why: z.string() })) });

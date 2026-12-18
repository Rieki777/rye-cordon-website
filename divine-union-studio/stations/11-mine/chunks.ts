// Mining, step 2 (WP 1.4): a source's lines in overlapping chunks, so one
// pass over a long recording never loses the middle (social pipeline 1).
import type { TranscriptLine } from "../../shared/transcript-lines.ts";

/** About 9 minutes a chunk (the plan says 8 to 10) ... */
export const CHUNK_SEC = 540;
/** ... with 105 s of overlap (90 to 120), so a moment across an edge is whole in one of them. */
export const OVERLAP_SEC = 105;

/** The chunks of one source: windows of CHUNK_SEC every CHUNK_SEC - OVERLAP_SEC, by line start. A short source is one chunk. */
export function chunkLines(lines: readonly TranscriptLine[], o: { chunkSec?: number; overlapSec?: number } = {}): TranscriptLine[][] {
  const size = o.chunkSec ?? CHUNK_SEC;
  const step = size - (o.overlapSec ?? OVERLAP_SEC);
  if (step <= 0) throw new Error("chunkLines: the overlap must be shorter than the chunk");
  if (lines.length === 0) return [];
  const first = lines[0]!.start;
  const last = lines.at(-1)!.start;
  const chunks: TranscriptLine[][] = [];
  for (let from = first; ; from += step) {
    const chunk = lines.filter((l) => l.start >= from && l.start < from + size);
    if (chunk.length) chunks.push(chunk);
    if (from + size > last) break;
  }
  return chunks;
}

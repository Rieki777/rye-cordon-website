// Mining, step 3 (WP 1.4): code merges the chunks' candidates. Two with the
// same premise whose spans overlap by more than half of the shorter one are
// one moment: the longer stays, with both candidates' piece fits.

export type Candidate = {
  /** The source's number in the order (its line ids' s{n}) and its id. */
  n: number;
  source_id: string;
  from: string;
  to: string;
  /** Source times of the first and last line. */
  start: number;
  end: number;
  premise: string;
  type: string;
  stands_alone: boolean;
  fits: string[];
};

/** How much two spans share, as a share of the shorter one. */
export function overlapShare(a: Pick<Candidate, "start" | "end">, b: Pick<Candidate, "start" | "end">): number {
  const both = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const shorter = Math.min(a.end - a.start, b.end - b.start);
  if (both <= 0) return 0;
  return shorter <= 0 ? 1 : both / shorter;
}

export const MERGE_OVERLAP = 0.5;

export function mergeCandidates(cands: readonly Candidate[]): Candidate[] {
  const kept: Candidate[] = [];
  for (const c of cands) {
    const twin = kept.findIndex((k) => k.source_id === c.source_id && k.premise === c.premise && overlapShare(k, c) > MERGE_OVERLAP);
    if (twin < 0) {
      kept.push({ ...c, fits: [...new Set(c.fits)] });
      continue;
    }
    const k = kept[twin]!;
    const longer = c.end - c.start > k.end - k.start ? c : k;
    kept[twin] = { ...longer, fits: [...new Set([...k.fits, ...c.fits])], stands_alone: k.stands_alone || c.stands_alone };
  }
  return kept;
}

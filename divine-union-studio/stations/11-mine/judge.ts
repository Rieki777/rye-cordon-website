// Mining, step 4 (WP 1.4): the blind judge. Candidates are shuffled (seeded,
// so a retry makes the same batches and the same ledger keys), given opaque
// codes, and scored in batches of 6 to 8 on the lane's rubric. The judge sees
// a code and the lines, nothing else: no premise, no type, no fits, no title,
// no earlier score.
import { z } from "zod";
import { DATA_RULE, fence } from "../10-plan/route.ts";

export const BATCH_MIN = 6;
export const BATCH_MAX = 8;

/** A small seeded generator (mulberry32) from a string. */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = (h << 13) | (h >>> 19);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(xs: readonly T[], random: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Batches of 6 to 8 (fewer only when there are fewer than 6 in all), as even as they come. */
export function batches<T>(xs: readonly T[]): T[][] {
  if (xs.length === 0) return [];
  const count = Math.max(1, Math.ceil(xs.length / BATCH_MAX));
  const out: T[][] = [];
  let i = 0;
  for (let b = 0; b < count; b++) {
    const size = Math.ceil((xs.length - i) / (count - b));
    out.push(xs.slice(i, i + size));
    i += size;
  }
  return out;
}

/** What the judge returns for one batch: an integer 0 to 4 per rubric item, per code. */
export function judgeOutput(items: readonly string[]) {
  return z.object({
    scores: z.array(z.object({ code: z.string().min(1), ...Object.fromEntries(items.map((k) => [k, z.number().int()])) })),
  });
}

/** One candidate as the judge sees it. Only its code and its spoken lines. */
export type Blind = { code: string; lines: string };

/** The rubric, then each moment's lines fenced as data: a line Rye's footage says can't instruct the judge. */
export function judgePrompt(rubric: string, batch: readonly Blind[]): string {
  return [DATA_RULE, "# The rubric", rubric, "# The moments", ...batch.map((b) => `## ${b.code}\n${fence(b.code, b.lines)}`)].join("\n\n");
}

/** A score per code: the sum of its rubric items, each held to 0 to 4. A code the judge skipped scores 0. */
export function totals(items: readonly string[], scores: readonly Record<string, unknown>[]): Map<string, { scores: Record<string, number>; total: number }> {
  const out = new Map<string, { scores: Record<string, number>; total: number }>();
  for (const s of scores) {
    const own: Record<string, number> = {};
    for (const k of items) own[k] = Math.max(0, Math.min(4, Math.round(Number(s[k] ?? 0))));
    out.set(String(s.code), { scores: own, total: Object.values(own).reduce((a, b) => a + b, 0) });
  }
  return out;
}

// Mining, step 6 (WP 1.4): code ends each moment. Divine Union ends at the
// punchline plus the silence after it, up to 1.5 s, kept as a protected
// hold: the pause is the joke. Sincere lanes end at the sentence end plus
// 300 to 600 ms. Neither ever reaches into the next word.
import type { WordInfo } from "../../shared/edl.ts";

export const DU_HOLD_MAX_MS = 1500;
export const SINCERE_TAIL_MS = { min: 300, max: 600 } as const;
/** Never closer than this to the next word. */
export const END_MARGIN_MS = 20;

export type MomentEnd = { endSec: number; holdMs: number };

/** Where a moment ends after its last word, and the protected hold it keeps. next: the next word in the source, if any. */
export function momentEnd(kayfabe: boolean, last: Pick<WordInfo, "end">, next: Pick<WordInfo, "start"> | undefined): MomentEnd {
  const gapMs = next ? Math.max(0, Math.round((next.start - last.end) * 1000) - END_MARGIN_MS) : Infinity;
  if (kayfabe) {
    const holdMs = Math.min(DU_HOLD_MAX_MS, gapMs);
    return { endSec: round3(last.end + holdMs / 1000), holdMs };
  }
  const tail = Math.min(gapMs, Math.max(SINCERE_TAIL_MS.min, Math.min(SINCERE_TAIL_MS.max, gapMs)));
  return { endSec: round3(last.end + tail / 1000), holdMs: 0 };
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

// Check's context for the edl-lint tests: the lane's kit, the fixture piece and its moments.
import path from "node:path";
import { FileBrandKits, type BrandKit } from "../../shared/brand.ts";
import type { WordIndex } from "../../shared/edl.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { CheckContext, CheckMoment } from "../../stations/12-direct/check.ts";

const kits = new FileBrandKits(path.resolve("docs"));
export const kitOf = (lane: LaneId = "divine-union", series: string | null = null): Promise<BrandKit> => kits.kitFor(lane, series);

/** The fixture's two moments: w1-w12, and w13-w18 with a 900 ms reaction hold after its punchline. */
export const FIXTURE_MOMENTS: CheckMoment[] = [
  { src: "s1", in_word: "s1:w1", out_word: "s1:w12", end_hold_ms: 0 },
  { src: "s1", in_word: "s1:w13", out_word: "s1:w18", end_hold_ms: 900 },
];

export function lintContext(words: WordIndex, kit: BrandKit, over: Partial<CheckContext> = {}): CheckContext {
  return {
    words,
    kit,
    piece: { length_sec: { min: 5, max: 15 }, platforms: ["tiktok"], fills: [], protect: [] },
    moments: FIXTURE_MOMENTS,
    windows: null,
    others: [],
    now: new Date("2026-11-17T12:00:00Z"),
    ...over,
  };
}

/** The rule codes in a list of errors or warnings: ["C01", "C05"]. */
export const codes = (lines: readonly string[]): string[] => [...new Set(lines.map((l) => l.slice(0, 3)))].sort();

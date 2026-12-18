// The lane grade (WP 1.5) as ffmpeg filters, from the kit's grade
// {name, strength, grain}. A curve per channel, blended toward identity by
// strength, then seeded temporal grain, so the same render is the same bytes.
// Both filters (curves with r, g, b; noise with alls, allf, all_seed) are in
// 5.1. An unknown grade name renders ungraded and says so.

export type Grade = { name: string; strength: number; grain: number };

/** Points per channel at full strength: [input, output] pairs, 0 to 1. */
const CURVES: Record<string, { r: [number, number][]; g: [number, number][]; b: [number, number][] }> = {
  // Divine Union's Ministry look: lifted blacks, softened whites, a little warmth.
  warm_low_contrast: {
    r: [[0, 0.05], [0.5, 0.53], [1, 0.96]],
    g: [[0, 0.04], [0.5, 0.5], [1, 0.95]],
    b: [[0, 0.04], [0.5, 0.46], [1, 0.92]],
  },
  // Regen Civics: warm daylight, contrast kept.
  warm_natural: {
    r: [[0, 0.01], [0.5, 0.52], [1, 1]],
    g: [[0, 0.01], [0.5, 0.5], [1, 0.99]],
    b: [[0, 0.01], [0.5, 0.47], [1, 0.97]],
  },
  // Rye: as shot, a touch of lift.
  natural: {
    r: [[0, 0.02], [0.5, 0.5], [1, 0.99]],
    g: [[0, 0.02], [0.5, 0.5], [1, 0.99]],
    b: [[0, 0.02], [0.5, 0.5], [1, 0.99]],
  },
};

export const GRAIN_SEED = 1111;
const f3 = (x: number) => (Math.round(x * 1000) / 1000).toString();

/** The grade's filter chain (no labels), or null for none. */
export function gradeFilter(grade: Grade | null, seed = GRAIN_SEED): { chain: string | null; unknown: boolean } {
  if (!grade || (grade.strength <= 0 && grade.grain <= 0)) return { chain: null, unknown: false };
  const parts: string[] = [];
  const c = CURVES[grade.name];
  if (grade.strength > 0 && c) {
    const s = Math.min(1, grade.strength);
    const ch = (pts: [number, number][]) => pts.map(([x, y]) => `${f3(x)}/${f3(x + (y - x) * s)}`).join(" ");
    parts.push(`curves=r='${ch(c.r)}':g='${ch(c.g)}':b='${ch(c.b)}'`);
  }
  if (grade.grain > 0) parts.push(`noise=alls=${Math.max(1, Math.round(grade.grain * 24))}:allf=t:all_seed=${seed}`);
  return { chain: parts.length ? parts.join(",") : null, unknown: !c && grade.strength > 0 };
}

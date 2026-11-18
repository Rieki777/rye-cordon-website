// Per-camera color match (WP 1.3, enhance.md 2.2, after review): sync gives
// frames of the same moment from every camera. Two angles never show the
// same pixels, so the match compares distributions, not pixel pairs: per
// channel, the mean and spread of the synced frames, each white-balanced as
// enhance will balance it first.
//
// It corrects only the camera's color rendition, never the shot's exposure
// or contrast (those stay per shot): a diagonal 3x4 (a gain and an offset per
// channel, no cross terms), with the gains scaled so their luma-weighted
// mean is 1 and the offsets set so the mean luma stays where it was. A wide
// shot matched to a close-up keeps its contrast.
//
// When in doubt it does nothing: a gain outside [1/maxGain, maxGain] or a
// large average color move flags the fit, and a flagged fit is never
// applied (the review room shows it to Rye instead). An applied fit is
// blended at 60 to 80% strength with colorchannelmixer, on rgba so the alpha
// column carries the offset. Never refit per frame (flicker). Full 3D LUTs
// are out of M1.

export type Rgb = [number, number, number];
/** Three rows (r, g, b out), each [from r, from g, from b, offset], in 0-1 units. */
export type Matrix34 = [number[], number[], number[]];

export const IDENTITY: Matrix34 = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];

const LUMA: Rgb = [0.2126, 0.7152, 0.0722];
const lumaOf = (p: Rgb) => LUMA[0] * p[0] + LUMA[1] * p[1] + LUMA[2] * p[2];

export function applyMatrix(M: Matrix34, p: Rgb): Rgb {
  return [0, 1, 2].map((c) => M[c]![0]! * p[0] + M[c]![1]! * p[1] + M[c]![2]! * p[2] + M[c]![3]!) as Rgb;
}

/** strength * M + (1 - strength) * I. */
export function blend(M: Matrix34, strength: number): Matrix34 {
  return M.map((row, c) => row.map((v, i) => strength * v + (1 - strength) * (IDENTITY[c]![i] as number))) as Matrix34;
}

/** M then N, as one matrix: N (M p). */
export function compose(N: Matrix34, M: Matrix34): Matrix34 {
  return [0, 1, 2].map((c) => {
    const row = N[c]!;
    const out = [0, 1, 2].map((i) => row[0]! * M[0]![i]! + row[1]! * M[1]![i]! + row[2]! * M[2]![i]!);
    out.push(row[0]! * M[0]![3]! + row[1]! * M[1]![3]! + row[2]! * M[2]![3]! + row[3]!);
    return out;
  }) as Matrix34;
}

/** A diagonal gain matrix (white balance and exposure). */
export function gains(r: number, g: number, b: number): Matrix34 {
  return [
    [r, 0, 0, 0],
    [0, g, 0, 0],
    [0, 0, b, 0],
  ];
}

/** How far M moves the sampled colors on average, in 0-1 units. */
export function colorDelta(M: Matrix34, samples: readonly Rgb[]): number {
  if (!samples.length) return 0;
  let s = 0;
  for (const p of samples) {
    const q = applyMatrix(M, p);
    s += (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2])) / 3;
  }
  return Math.round((s / samples.length) * 1e4) / 1e4;
}

const f6 = (x: number) => (Math.round(x * 1e6) / 1e6).toString();

/** The colorchannelmixer for M, on rgba so the alpha column carries the offset. */
export function mixerFilter(M: Matrix34): string {
  const [r, g, b] = M;
  const ch = (name: string, row: number[]) => `${name}r=${f6(row[0]!)}:${name}g=${f6(row[1]!)}:${name}b=${f6(row[2]!)}:${name}a=${f6(row[3]!)}`;
  return `format=rgba,colorchannelmixer=${ch("r", r)}:${ch("g", g)}:${ch("b", b)}:ar=0:ag=0:ab=0:aa=1`;
}

// ---------------------------------------------------------------------------
// Distributions
// ---------------------------------------------------------------------------

export type ChannelStats = { mean: Rgb; std: Rgb; n: number };

/**
 * Per-channel mean and standard deviation of rgb24 frames, each pixel first
 * put through `transform` (the white balance enhance applies first).
 * Clipped pixels (near 0 or 1 in any channel) say nothing about the camera
 * and are left out.
 */
export function statsOfFrames(frames: readonly { rgb: Buffer; transform?: Matrix34 }[]): ChannelStats {
  const sum = [0, 0, 0];
  const sq = [0, 0, 0];
  let n = 0;
  for (const { rgb, transform } of frames) {
    for (let k = 0; k + 2 < rgb.length; k += 3) {
      const raw: Rgb = [rgb[k]! / 255, rgb[k + 1]! / 255, rgb[k + 2]! / 255];
      if (raw.some((v) => v < 0.02 || v > 0.98)) continue;
      const p = transform ? applyMatrix(transform, raw) : raw;
      for (let c = 0; c < 3; c++) {
        sum[c]! += p[c]!;
        sq[c]! += p[c]! ** 2;
      }
      n++;
    }
  }
  const mean = sum.map((s) => (n ? s / n : 0)) as Rgb;
  const std = sq.map((s, c) => (n ? Math.sqrt(Math.max(0, s / n - mean[c]! ** 2)) : 0)) as Rgb;
  return { mean, std, n };
}

export type ColorFit = {
  /** The fitted diagonal matrix, before strength. */
  matrix: Matrix34;
  strength: number;
  /** What enhance applies: the blend, or the identity when the fit is flagged. */
  applied: Matrix34;
  gains: Rgb;
  delta: number;
  flagged: boolean;
  reasons: string[];
  samples: number;
};

/**
 * Matches `src`'s color rendition to `ref`'s. Gains are the ratio of the
 * channels' spreads, scaled to a luma-weighted mean of 1 (no contrast
 * change); offsets bring each channel's mean to the reference's color at
 * src's own mean luma (no brightness change).
 */
export function fitCameraMatch(src: ChannelStats, ref: ChannelStats, opts: { strength: number; flagDelta: number; maxGain: number; minSamples?: number }): ColorFit {
  const reasons: string[] = [];
  const none = (why: string): ColorFit => ({ matrix: IDENTITY, strength: opts.strength, applied: IDENTITY, gains: [1, 1, 1], delta: 0, flagged: true, reasons: [why], samples: src.n });
  if (src.n < (opts.minSamples ?? 200) || ref.n < (opts.minSamples ?? 200)) return none("too_few_pixels");
  if (src.std.some((s) => s < 0.01) || ref.std.some((s) => s < 0.01)) return none("flat_frames");
  const raw = [0, 1, 2].map((c) => ref.std[c]! / src.std[c]!) as Rgb;
  const scale = LUMA[0] * raw[0] + LUMA[1] * raw[1] + LUMA[2] * raw[2];
  const g = raw.map((x) => x / scale) as Rgb;
  if (g.some((x) => x > opts.maxGain || x < 1 / opts.maxGain)) reasons.push("gain_out_of_range");
  // The reference's color, moved to src's mean luma.
  const shift = lumaOf(src.mean) - lumaOf(ref.mean);
  const target = ref.mean.map((m) => m + shift) as Rgb;
  const o = [0, 1, 2].map((c) => target[c]! - g[c]! * src.mean[c]!);
  const matrix: Matrix34 = [
    [g[0], 0, 0, o[0]!],
    [0, g[1], 0, o[1]!],
    [0, 0, g[2], o[2]!],
  ];
  // How far it moves src's colors: at the mean and a spread either way per channel.
  const pts: Rgb[] = [src.mean];
  for (let c = 0; c < 3; c++)
    for (const d of [-1, 1]) {
      const p = [...src.mean] as Rgb;
      p[c] = Math.min(1, Math.max(0, p[c] + d * src.std[c]!));
      pts.push(p);
    }
  const delta = colorDelta(matrix, pts);
  if (delta > opts.flagDelta) reasons.push("large_color_move");
  const flagged = reasons.length > 0;
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  return {
    matrix: matrix.map((row) => row.map(r4)) as Matrix34,
    strength: opts.strength,
    applied: flagged ? IDENTITY : blend(matrix, opts.strength),
    gains: g.map(r4) as Rgb,
    delta,
    flagged,
    reasons,
    samples: src.n,
  };
}

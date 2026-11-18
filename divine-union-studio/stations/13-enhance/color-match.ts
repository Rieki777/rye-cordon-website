// Per-camera color match (WP 1.3, enhance.md 2.2): sync gives frames of the
// same moment from every camera, the best input there is for a color
// transfer. Per scene (a sync group) and camera, fit a 3x4 matrix (3x3 plus
// an offset) by least squares from block averages of synced frame pairs,
// with a small ridge toward the identity so it can't overfit, then apply it
// with colorchannelmixer at 60 to 80% strength. colorchannelmixer has no
// offset terms, but on rgba with an opaque alpha its alpha column adds a
// constant, so the offset rides there. Never refit per frame (flicker). A
// fit that moves colors a lot is flagged for Rye's eye. Full 3D LUTs are
// out of M1.

export type Rgb = [number, number, number];
/** Three rows (r, g, b out), each [from r, from g, from b, offset], in 0-1 units. */
export type Matrix34 = [number[], number[], number[]];
export type ColorPair = { src: Rgb; dst: Rgb };

export const IDENTITY: Matrix34 = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];

/** Solves A x = b for a small square system by Gaussian elimination with partial pivoting. */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i] as number]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const d = M[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error("color fit: singular system");
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / d;
      for (let k = c; k <= n; k++) M[r]![k] = M[r]![k]! - f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/**
 * dst ~ M [src, 1]. Minimizes the squared error plus ridge * |M - I|^2 (the
 * ridge scaled by the number of pairs), so a few pairs can't push it far.
 */
export function fitColorMatrix(pairs: readonly ColorPair[], ridge = 1e-3): Matrix34 {
  if (pairs.length < 4) return IDENTITY.map((r) => [...r]) as Matrix34;
  const lam = ridge * pairs.length;
  const XtX = Array.from({ length: 4 }, () => new Array<number>(4).fill(0));
  const Xty = Array.from({ length: 3 }, () => new Array<number>(4).fill(0));
  for (const { src, dst } of pairs) {
    const x = [src[0], src[1], src[2], 1];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) XtX[i]![j]! += x[i]! * x[j]!;
      for (let c = 0; c < 3; c++) Xty[c]![i]! += x[i]! * dst[c]!;
    }
  }
  for (let i = 0; i < 4; i++) XtX[i]![i]! += lam;
  return [0, 1, 2].map((c) => solve(XtX, Xty[c]!.map((v, i) => v + lam * (IDENTITY[c]![i] as number)))) as Matrix34;
}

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

/** The colorchannelmixer for M, on rgba so the alpha column carries the offset; back to yuv after. */
export function mixerFilter(M: Matrix34): string {
  const [r, g, b] = M;
  const ch = (name: string, row: number[]) => `${name}r=${f6(row[0]!)}:${name}g=${f6(row[1]!)}:${name}b=${f6(row[2]!)}:${name}a=${f6(row[3]!)}`;
  return `format=rgba,colorchannelmixer=${ch("r", r)}:${ch("g", g)}:${ch("b", b)}:ar=0:ag=0:ab=0:aa=1`;
}

/** Block-average color pairs from two rgb24 frames of the same size (already tiny: 16x9 from ffmpeg's area scale). */
export function pairsFromFrames(ref: Buffer, other: Buffer, transformRef: Matrix34 = IDENTITY, transformOther: Matrix34 = IDENTITY): ColorPair[] {
  const out: ColorPair[] = [];
  for (let k = 0; k + 2 < Math.min(ref.length, other.length); k += 3) {
    const dst = applyMatrix(transformRef, [ref[k]! / 255, ref[k + 1]! / 255, ref[k + 2]! / 255]);
    const src = applyMatrix(transformOther, [other[k]! / 255, other[k + 1]! / 255, other[k + 2]! / 255]);
    // Clipped blocks say nothing about the camera.
    if ([...dst, ...src].some((v) => v < 0.02 || v > 0.98)) continue;
    out.push({ src, dst });
  }
  return out;
}

export type ColorFit = { matrix: Matrix34; strength: number; applied: Matrix34; delta: number; flagged: boolean; pairs: number };

/** The fit for one camera in one scene: the raw matrix, the blend applied, and the flag. */
export function colorFitOf(pairs: readonly ColorPair[], opts: { strength: number; flagDelta: number }): ColorFit {
  const matrix = fitColorMatrix(pairs);
  const delta = colorDelta(matrix, pairs.map((p) => p.src));
  return { matrix, strength: opts.strength, applied: blend(matrix, opts.strength), delta, flagged: delta > opts.flagDelta, pairs: pairs.length };
}

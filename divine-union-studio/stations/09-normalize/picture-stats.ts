// Picture statistics in TypeScript (WP 1.3, analyze): per frame, the mean
// color and luma, the center's luma (exposure's stand-in for faces until
// spike S5 lands a detector), a noise estimate, and the global motion
// between frames by phase correlation. Per shot, the medians, and a shake
// score. All dependency-free and the same on every ffmpeg: vidstabdetect's
// file format changed after 5.1, so analyze doesn't read it.
import { fft } from "../../shared/sync.ts";

/** p99: the luma 1% of pixels are brighter than (0-1): how much headroom an exposure gain has before it clips. */
export type FrameStat = { t: number; r: number; g: number; b: number; luma: number; centerLuma: number; p99: number; noise: number };

/** BT.709 luma of 0-255 RGB, in 0-1. */
const luma709 = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/**
 * Immerkaer's fast noise estimate on a luma plane (0-255): the Laplacian-like
 * mask [1 -2 1; -2 4 -2; 1 -2 1] cancels flat areas and edges' first order,
 * and its mean absolute response scales to the noise's sigma.
 */
export function noiseSigma(y: Float32Array, w: number, h: number): number {
  if (w < 3 || h < 3) return 0;
  let sum = 0;
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++) {
      const p = (x: number, z: number) => y[(j + z) * w + i + x] as number;
      const v = p(-1, -1) - 2 * p(0, -1) + p(1, -1) - 2 * p(-1, 0) + 4 * p(0, 0) - 2 * p(1, 0) + p(-1, 1) - 2 * p(0, 1) + p(1, 1);
      sum += Math.abs(v);
    }
  }
  return (Math.sqrt(Math.PI / 2) * sum) / (6 * (w - 2) * (h - 2));
}

/** One rgb24 frame's statistics. */
export function frameStat(rgb: Buffer, w: number, h: number, t: number): FrameStat {
  let r = 0, g = 0, b = 0, c = 0, cn = 0;
  const y = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 3;
      const R = rgb[k] as number, G = rgb[k + 1] as number, B = rgb[k + 2] as number;
      r += R;
      g += G;
      b += B;
      const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      y[j * w + i] = l;
      const bin = Math.min(255, Math.max(0, Math.round(l)));
      hist[bin] = (hist[bin] as number) + 1;
      if (i >= w / 4 && i < (3 * w) / 4 && j >= h / 4 && j < (3 * h) / 4) {
        c += l;
        cn++;
      }
    }
  }
  const n = w * h;
  const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
  let above = 0;
  let p99 = 255;
  for (let v = 255; v >= 0; v--) {
    above += hist[v] as number;
    if (above >= n * 0.01) {
      p99 = v;
      break;
    }
  }
  return {
    t: round(t, 3),
    r: round(r / n / 255),
    g: round(g / n / 255),
    b: round(b / n / 255),
    luma: round(luma709(r / n, g / n, b / n)),
    centerLuma: round(cn ? c / cn / 255 : 0),
    p99: round(p99 / 255),
    noise: round(noiseSigma(y, w, h), 2),
  };
}

/** Width and height of the motion planes: powers of two for the 2D FFT. */
export const MOTION_W = 128;
export const MOTION_H = 64;

function fft2(re: Float64Array, im: Float64Array, w: number, h: number, inverse = false): void {
  const rr = new Float64Array(w);
  const ri = new Float64Array(w);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      rr[i] = re[j * w + i] as number;
      ri[i] = im[j * w + i] as number;
    }
    fft(rr, ri, inverse);
    for (let i = 0; i < w; i++) {
      re[j * w + i] = rr[i] as number;
      im[j * w + i] = ri[i] as number;
    }
  }
  const cr = new Float64Array(h);
  const ci = new Float64Array(h);
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) {
      cr[j] = re[j * w + i] as number;
      ci[j] = im[j * w + i] as number;
    }
    fft(cr, ci, inverse);
    for (let j = 0; j < h; j++) {
      re[j * w + i] = cr[j] as number;
      im[j * w + i] = ci[j] as number;
    }
  }
}

/** A gray frame (any size >= the motion plane) cropped to the center MOTION_W x MOTION_H, Hann-windowed. */
export function motionPlane(gray: Buffer, w: number, h: number): Float64Array {
  const ox = Math.floor((w - MOTION_W) / 2);
  const oy = Math.floor((h - MOTION_H) / 2);
  const out = new Float64Array(MOTION_W * MOTION_H);
  for (let j = 0; j < MOTION_H; j++) {
    const wy = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (MOTION_H - 1));
    for (let i = 0; i < MOTION_W; i++) {
      const wx = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (MOTION_W - 1));
      out[j * MOTION_W + i] = ((gray[(j + oy) * w + i + ox] ?? 0) as number) * wx * wy;
    }
  }
  return out;
}

/**
 * The shift of `cur` against `prev` by phase correlation: cur(x) ~ prev(x - d).
 * Returns pixels in the motion plane.
 */
export function phaseShift(prev: Float64Array, cur: Float64Array): { dx: number; dy: number; peak: number } {
  const n = MOTION_W * MOTION_H;
  const ar = prev.slice();
  const ai = new Float64Array(n);
  const br = cur.slice();
  const bi = new Float64Array(n);
  fft2(ar, ai, MOTION_W, MOTION_H);
  fft2(br, bi, MOTION_W, MOTION_H);
  for (let k = 0; k < n; k++) {
    const r = (br[k] as number) * (ar[k] as number) + (bi[k] as number) * (ai[k] as number);
    const i = (bi[k] as number) * (ar[k] as number) - (br[k] as number) * (ai[k] as number);
    const m = Math.hypot(r, i) || 1;
    ar[k] = r / m;
    ai[k] = i / m;
  }
  fft2(ar, ai, MOTION_W, MOTION_H, true);
  let best = -Infinity;
  let at = 0;
  for (let k = 0; k < n; k++) {
    if ((ar[k] as number) > best) {
      best = ar[k] as number;
      at = k;
    }
  }
  let dx = at % MOTION_W;
  let dy = Math.floor(at / MOTION_W);
  if (dx > MOTION_W / 2) dx -= MOTION_W;
  if (dy > MOTION_H / 2) dy -= MOTION_H;
  return { dx, dy, peak: best };
}

/** Moving average over +-k samples. */
export function smooth(xs: readonly number[], k: number): number[] {
  return xs.map((_, i) => {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(xs.length - 1, i + k); j++) {
      s += xs[j] as number;
      n++;
    }
    return s / n;
  });
}

/**
 * Shake: the RMS of the jitter (frame motion less its smoothed path), as a
 * share of the plane's width. A tripod is 0; walking handheld is ~0.01+.
 */
export function shakeOf(motions: readonly { dx: number; dy: number }[], k = 5): number {
  if (motions.length < 3) return 0;
  const sx = smooth(motions.map((m) => m.dx), k);
  const sy = smooth(motions.map((m) => m.dy), k);
  let s = 0;
  motions.forEach((m, i) => (s += (m.dx - (sx[i] as number)) ** 2 + (m.dy - (sy[i] as number)) ** 2));
  return Math.round((Math.sqrt(s / motions.length) / MOTION_W) * 1e4) / 1e4;
}

export type Shot = {
  start: number;
  end: number;
  r: number;
  g: number;
  b: number;
  luma: number;
  centerLuma: number;
  /** The shot's median p99 luma: an exposure gain may not push it past clipping. */
  p99: number;
  /** The median luma of the faces in the shot (YuNet), or null when none were found. */
  faceLuma: number | null;
  noise: number;
  shake: number | null;
};

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
};

/** Shots between scene cuts, each with the median of its frames and its shake. */
export function shotsOf(
  durationSec: number,
  cuts: readonly number[],
  stats: readonly FrameStat[],
  motions: readonly { t: number; dx: number; dy: number }[] | null,
  faces: readonly { t: number; luma: number }[] = [],
): Shot[] {
  const edges = [0, ...cuts.filter((c) => c > 0.2 && c < durationSec - 0.2), durationSec];
  const shots: Shot[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const start = edges[i] as number;
    const end = edges[i + 1] as number;
    const inside = stats.filter((s) => s.t >= start && s.t < end);
    const use = inside.length ? inside : stats.filter((s) => Math.abs(s.t - start) < 1);
    const mv = motions?.filter((m) => m.t >= start && m.t < end) ?? null;
    const fl = faces.filter((f) => f.t >= start && f.t < end).map((f) => f.luma);
    const round = (x: number) => Math.round(x * 1e4) / 1e4;
    shots.push({
      start: round(start),
      end: round(end),
      r: round(median(use.map((s) => s.r))),
      g: round(median(use.map((s) => s.g))),
      b: round(median(use.map((s) => s.b))),
      luma: round(median(use.map((s) => s.luma))),
      centerLuma: round(median(use.map((s) => s.centerLuma))),
      p99: round(median(use.map((s) => s.p99 ?? 1))),
      faceLuma: fl.length ? round(median(fl)) : null,
      noise: Math.round(median(use.map((s) => s.noise)) * 100) / 100,
      shake: mv ? shakeOf(mv) : null,
    });
  }
  return shots;
}

// Picture enhancement of one kept window (WP 1.3, render role; enhance.md 6
// steps 8 to 10). From the raw source: HDR tone-mapped once (the zscale path
// the cut renderer uses), constant 30 fps; then per shot a gray-world white
// balance at about 50%, normalize with temporal smoothing at low strength, an
// exposure gain on the center region capped at 0.7 stop (faces once spike S5
// lands a detector) folded into one matrix with the camera's color match;
// hqdn3d only on dark, noisy shots; lanczos up only below 1080 on the short
// edge; vidstab only when the window is shaky and the crop its smoothed path
// needs stays under 10%. H.264 CRF 16 at the source's size (at most 3840 on
// the long edge). The lane's look is render's job, not this one.
import path from "node:path";
import { fitLongEdge, fitShortEdge, type MediaProbe } from "../../shared/media.ts";
import { toneMapChain } from "../04-cut/ffmpeg.ts";
import { filterPath } from "../04-cut/plan.ts";
import type { Signals } from "../09-normalize/analyze.ts";
import { smooth, type Shot } from "../09-normalize/picture-stats.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { IDENTITY, compose, gains, mixerFilter, type Matrix34 } from "./color-match.ts";
import type { Window } from "./windows.ts";

export type PictureParams = {
  wbStrength: number;
  normalize: string;
  maxExposureStops: number;
  exposureTarget?: number;
  maxStabilizeCrop: number;
  shakyAbove?: number;
  darkBelow?: number;
  noisyAbove?: number;
  crf: number;
  maxLongEdge: number;
  fps: number;
};

export type SegmentPlan = { start: number; end: number; wb: [number, number, number]; exposureStops: number; denoise: boolean };

export type PicturePlan = {
  window: Window;
  size: { width: number; height: number };
  upscaled: boolean;
  toneMapped: boolean;
  segments: SegmentPlan[];
  match: Matrix34 | null;
  stabilize: { apply: boolean; crop: number; reason: string };
  flags: string[];
};

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Gray-world gains for a shot's mean color, at `strength`, kept within a third of a stop or so. */
export function grayWorld(shot: Pick<Shot, "r" | "g" | "b">, strength: number): [number, number, number] {
  const gray = (shot.r + shot.g + shot.b) / 3;
  const g = (c: number) => (c > 0.01 ? r4(clamp(1 + strength * (gray / c - 1), 0.75, 1.33)) : 1);
  return [g(shot.r), g(shot.g), g(shot.b)];
}

/** The exposure change toward the target, in stops, capped. */
export function exposureStops(centerLuma: number, target: number, cap: number): number {
  if (!(centerLuma > 0.02)) return 0;
  return r4(clamp(Math.log2(target / centerLuma), -cap, cap));
}

/**
 * The crop a stabilizer would need: how far the smoothed camera path strays
 * from the real one, both ways, as a share of the frame. dx and dy are
 * per-step motions in a plane `width` x `height`.
 */
export function stabilizeCrop(dx: readonly number[], dy: readonly number[], width: number, height: number, smoothingSteps: number): number {
  if (dx.length < 2) return 0;
  const path = (d: readonly number[]) => {
    let s = 0;
    return d.map((v) => (s += v));
  };
  const px = path(dx);
  const py = path(dy);
  // Point-symmetric padding at both ends, so a steady pan smooths to itself instead of lagging at the edges.
  const k = smoothingSteps;
  const padded = (p: number[]) => {
    const n = p.length;
    const head = Array.from({ length: k }, (_, i) => 2 * (p[0] as number) - (p[Math.min(n - 1, k - i)] as number));
    const tail = Array.from({ length: k }, (_, i) => 2 * (p[n - 1] as number) - (p[Math.max(0, n - 2 - i)] as number));
    return smooth([...head, ...p, ...tail], k).slice(k, k + n);
  };
  const sx = padded(px);
  const sy = padded(py);
  let mx = 0;
  let my = 0;
  px.forEach((p, i) => (mx = Math.max(mx, Math.abs((sx[i] as number) - p))));
  py.forEach((p, i) => (my = Math.max(my, Math.abs((sy[i] as number) - p))));
  return r4(Math.max((2 * mx) / width, (2 * my) / height));
}

/** The plan for one window: sizes, per-shot corrections, the stabilize decision. Pure. */
export function planPicture(input: {
  probe: MediaProbe;
  window: Window;
  shots: readonly Shot[];
  motion: Signals["motion"] | null;
  match: Matrix34 | null;
  filters: ReadonlySet<string>;
  params: PictureParams;
}): PicturePlan {
  const { probe, window: w, params: p } = input;
  const flags: string[] = [];
  let size = fitLongEdge(probe.width, probe.height, p.maxLongEdge);
  let upscaled = false;
  if (Math.min(size.width, size.height) < 1080) {
    size = fitShortEdge(probe.width * 4, probe.height * 4, 1080);
    upscaled = true;
  }
  const toneMapped = !!probe.hdr && input.filters.has("zscale") && input.filters.has("tonemap");
  if (probe.hdr && !toneMapped) flags.push("hdr_untonemapped");
  const inside = input.shots.filter((s) => s.end > w.inSec && s.start < w.outSec);
  const shots = inside.length ? inside : [{ start: w.inSec, end: w.outSec, r: 0.5, g: 0.5, b: 0.5, luma: 0.45, centerLuma: 0.45, noise: 0, shake: null }];
  const segments: SegmentPlan[] = shots.map((s) => ({
    start: r4(Math.max(0, s.start - w.inSec)),
    end: r4(Math.min(w.outSec, s.end) - w.inSec),
    wb: grayWorld(s, p.wbStrength),
    exposureStops: exposureStops(s.centerLuma, p.exposureTarget ?? 0.45, p.maxExposureStops),
    denoise: s.luma < (p.darkBelow ?? 0.3) && s.noise > (p.noisyAbove ?? 3),
  }));
  segments[0]!.start = 0;
  segments[segments.length - 1]!.end = r4(w.outSec - w.inSec);
  // Stabilize: only a shaky window, and only when the crop stays small.
  const shake = Math.max(0, ...shots.map((s) => s.shake ?? 0));
  let stabilize = { apply: false, crop: 0, reason: "steady" };
  if (shake > (p.shakyAbove ?? 0.004)) {
    if (!input.filters.has("vidstabdetect") || !input.filters.has("vidstabtransform")) stabilize = { apply: false, crop: 0, reason: "no_vidstab" };
    else if (!input.motion) stabilize = { apply: false, crop: 0, reason: "no_motion" };
    else {
      const m = input.motion;
      const a = Math.max(0, Math.floor((w.inSec - m.t0) * m.fps));
      const b = Math.max(a, Math.ceil((w.outSec - m.t0) * m.fps));
      const crop = stabilizeCrop(m.dx.slice(a, b), m.dy.slice(a, b), m.width, m.height, Math.round(0.7 * m.fps));
      stabilize = crop <= p.maxStabilizeCrop ? { apply: true, crop, reason: "shaky" } : { apply: false, crop, reason: "crop_over_limit" };
      if (!stabilize.apply) flags.push("stabilize_refused_crop");
    }
  }
  if (upscaled) flags.push("upscaled_lanczos");
  if (segments.some((s) => s.denoise)) flags.push("denoised");
  return { window: w, size, upscaled, toneMapped, segments, match: input.match, stabilize, flags };
}

const BT709_FRAMES = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

/** The head of the chain: to SDR at the output size, constant rate. */
function head(plan: PicturePlan, fps: number): string {
  const { width, height } = plan.size;
  const sdr = plan.toneMapped ? toneMapChain(plan.size) : `scale=w=${width}:h=${height}:flags=${plan.upscaled ? "lanczos" : "bicubic"},format=yuv420p`;
  return `${sdr},setsar=1,fps=${fps}`;
}

/** Pass 1 of stabilizing: motion to the trf file. */
export function detectGraph(plan: PicturePlan, fps: number, trf: string): string {
  return `[0:V:0]${head(plan, fps)},vidstabdetect=shakiness=6:accuracy=9:result=${filterPath(trf)}[vout]`;
}

/** The -filter_complex for the window. trf: the stabilize pass's file when it applies. */
export function pictureGraph(plan: PicturePlan, params: Pick<PictureParams, "normalize" | "fps">, trf: string | null): string {
  const n = plan.segments.length;
  const stab = plan.stabilize.apply && trf ? `,vidstabtransform=input=${filterPath(trf)}:smoothing=20:optzoom=1:interpol=bicubic` : "";
  const parts: string[] = [];
  const fan = n === 1 ? "[p0]" : `,split=${n}${plan.segments.map((_, i) => `[p${i}]`).join("")}`;
  parts.push(`[0:V:0]${head(plan, params.fps)}${stab}${fan}`);
  plan.segments.forEach((s, i) => {
    const wb = mixerFilter(gains(...s.wb));
    const ev = 2 ** s.exposureStops;
    const second = compose(plan.match ?? IDENTITY, gains(ev, ev, ev));
    const denoise = s.denoise ? ",format=yuv420p,hqdn3d=4:3:6:4.5" : "";
    parts.push(
      `[p${i}]trim=start=${s.start}:end=${s.end},setpts=PTS-STARTPTS,${wb},normalize=${params.normalize},${mixerFilter(second)}${denoise},format=yuv420p[v${i}]`,
    );
  });
  const joined = n === 1 ? "[v0]null" : `${plan.segments.map((_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1:a=0`;
  parts.push(`${joined},setsar=1,${BT709_FRAMES}[vout]`);
  return parts.join(";");
}

export const PICTURE_ENCODE = (crf: number, fps: number): string[] => [
  "-c:v", "libx264", "-preset", "fast", "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(fps),
  "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
  "-an", "-movflags", "+faststart", "-map_metadata", "-1",
];

/** Runs the plan on the source (a link or a path): one pass, or two when stabilizing. */
export async function enhancePictureMedia(
  tools: MediaTools,
  input: string,
  plan: PicturePlan,
  params: PictureParams,
  out: string,
  dir: string,
  signal?: AbortSignal,
): Promise<void> {
  const w = plan.window;
  const seek = ["-dn", "-sn", "-ss", w.inSec.toFixed(3), "-t", (w.outSec - w.inSec).toFixed(3), "-i", input];
  let trf: string | null = null;
  if (plan.stabilize.apply) {
    trf = path.join(dir, `stab-${w.inSec.toFixed(3)}.trf`);
    await tools.ffmpeg([...seek, "-filter_complex", detectGraph(plan, params.fps, trf), "-map", "[vout]", "-f", "null", "-"], { signal, limitMs: 60 * 60_000 });
  }
  await tools.ffmpeg([...seek, "-filter_complex", pictureGraph(plan, params, trf), "-map", "[vout]", ...PICTURE_ENCODE(params.crf, params.fps), out], {
    signal,
    limitMs: 90 * 60_000,
  });
}

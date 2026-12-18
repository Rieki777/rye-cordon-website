// Picture enhancement of one kept window (WP 1.3, render role; enhance.md 6
// steps 8 to 10). From the raw source: to SDR BT.709 limited range once
// (stations/09-normalize/sdr.ts: zscale with the input named outright for
// HDR, scale with out_range=tv otherwise), constant 30 fps; then per shot a
// gray-world white balance at about 50%, normalize with temporal smoothing at
// low strength, and one matrix holding the exposure gain and the camera's
// color match; hqdn3d only on dark, noisy shots; lanczos up only below 1080
// on the short edge; vidstab only when the window is shaky and the crop its
// smoothed path needs stays under 10%. H.264 CRF 16 at the source's size (at
// most 3840 on the long edge). The lane's look is render's job.
//
// Never silently worse (review): the exposure gain aims at the faces' luma
// (YuNet; the center region without a detector), is capped at 0.7 stop and
// further by the shot's p99 luma so nothing clips; anything past small
// thresholds (exposure over 0.3 stop, a white-balance shift over 6%, any
// stabilization) makes the window a taste item Rye sees as a before and
// after, and the before is rendered at the same size and rate as the after.
import path from "node:path";
import { fitLongEdge, fitShortEdge, type MediaProbe } from "../../shared/media.ts";
import { filterPath } from "../04-cut/plan.ts";
import type { Signals } from "../09-normalize/analyze.ts";
import { smooth, type Shot } from "../09-normalize/picture-stats.ts";
import { mediaLimitMs, sdrChain } from "../09-normalize/sdr.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { IDENTITY, compose, gains, mixerFilter, type Matrix34 } from "./color-match.ts";
import type { PictureParams } from "./recipes.ts";
import type { Window } from "./windows.ts";

export type { PictureParams };

export type SegmentPlan = {
  start: number;
  end: number;
  wb: [number, number, number];
  exposureStops: number;
  /** What the exposure aimed at. */
  exposureFrom: "faces" | "center";
  denoise: boolean;
};

export type PicturePlan = {
  window: Window;
  size: { width: number; height: number };
  upscaled: boolean;
  toneMapped: boolean;
  segments: SegmentPlan[];
  match: Matrix34 | null;
  stabilize: { apply: boolean; crop: number; reason: string };
  flags: string[];
  /** Why Rye should see this window as a before and after; empty when every correction is small. */
  taste: string[];
};

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Gray-world gains for a shot's mean color, at `strength`. */
export function grayWorld(shot: Pick<Shot, "r" | "g" | "b">, strength: number): [number, number, number] {
  const gray = (shot.r + shot.g + shot.b) / 3;
  const g = (c: number) => (c > 0.01 ? r4(clamp(1 + strength * (gray / c - 1), 0.75, 1.33)) : 1);
  return [g(shot.r), g(shot.g), g(shot.b)];
}

/** Highlights stay under this after an exposure gain. */
export const CLIP_HEADROOM = 0.95;

/**
 * The exposure change toward the target, in stops: capped at `cap` either
 * way, and upward by the shot's p99 luma, so the brightest 1% never clips.
 */
export function exposureStops(luma: number, target: number, cap: number, p99 = 0): number {
  if (!(luma > 0.02)) return 0;
  let stops = clamp(Math.log2(target / luma), -cap, cap);
  if (stops > 0 && p99 > 0) stops = Math.min(stops, Math.max(0, Math.log2(CLIP_HEADROOM / p99)));
  // A gain rounds down, so the rounding can never push a highlight past the headroom.
  return stops > 0 ? Math.floor(stops * 1e4) / 1e4 : r4(stops);
}

/**
 * The crop a stabilizer would need: how far the smoothed camera path strays
 * from the real one, both ways, as a share of the frame. dx and dy are
 * per-step motions in a plane `width` x `height`.
 */
export function stabilizeCrop(dx: readonly number[], dy: readonly number[], width: number, height: number, smoothingSteps: number): number {
  if (dx.length < 2) return 0;
  const pathOf = (d: readonly number[]) => {
    let s = 0;
    return d.map((v) => (s += v));
  };
  const px = pathOf(dx);
  const py = pathOf(dy);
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

/** The output size: the source's (at most maxLongEdge), lanczos-upscaled to 1080 on the short edge when smaller. */
export function outputSize(probe: Pick<MediaProbe, "width" | "height">, maxLongEdge: number): { size: { width: number; height: number }; upscaled: boolean } {
  const size = fitLongEdge(probe.width, probe.height, maxLongEdge);
  if (Math.min(size.width, size.height) >= 1080) return { size, upscaled: false };
  return { size: fitShortEdge(probe.width * 4, probe.height * 4, 1080), upscaled: true };
}

/** The plan for one window: sizes, per-shot corrections, the stabilize decision, the taste reasons. Pure. */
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
  const taste = new Set<string>();
  const { size, upscaled } = outputSize(probe, p.maxLongEdge);
  const toneMapped = !!probe.hdr && input.filters.has("zscale") && input.filters.has("tonemap");
  if (probe.hdr && !toneMapped) flags.push("hdr_untonemapped");
  const inside = input.shots.filter((s) => s.end > w.inSec && s.start < w.outSec);
  const neutral: Shot = { start: w.inSec, end: w.outSec, r: 0.5, g: 0.5, b: 0.5, luma: 0.45, centerLuma: 0.45, p99: 1, faceLuma: null, noise: 0, shake: null };
  const shots = inside.length ? inside : [neutral];
  const segments: SegmentPlan[] = shots.map((s) => {
    const faces = s.faceLuma !== null && s.faceLuma !== undefined;
    const stops = exposureStops(faces ? (s.faceLuma as number) : s.centerLuma, p.exposureTarget, p.maxExposureStops, s.p99 ?? 1);
    const wb = grayWorld(s, p.wbStrength);
    if (Math.abs(stops) > p.tasteExposureStops) taste.add("exposure");
    if (Math.max(...wb.map((g) => Math.abs(g - 1))) > p.tasteWbShift) taste.add("white_balance");
    return {
      start: r4(Math.max(0, s.start - w.inSec)),
      end: r4(Math.min(w.outSec, s.end) - w.inSec),
      wb,
      exposureStops: stops,
      exposureFrom: faces ? ("faces" as const) : ("center" as const),
      denoise: s.luma < p.darkBelow && s.noise > p.noisyAbove,
    };
  });
  segments[0]!.start = 0;
  segments[segments.length - 1]!.end = r4(w.outSec - w.inSec);
  // Stabilize: only a shaky window, and only when the crop stays small.
  const shake = Math.max(0, ...shots.map((s) => s.shake ?? 0));
  let stabilize = { apply: false, crop: 0, reason: "steady" };
  if (shake > p.shakyAbove) {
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
  if (stabilize.apply) taste.add("stabilized");
  if (upscaled) flags.push("upscaled_lanczos");
  if (segments.some((s) => s.denoise)) flags.push("denoised");
  if (segments.some((s) => s.exposureFrom === "center")) flags.push("exposure_center");
  return { window: w, size, upscaled, toneMapped, segments, match: input.match, stabilize, flags, taste: [...taste] };
}

const BT709_FRAMES = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

/** The head of the chain: to SDR at the output size, constant rate. */
function head(probe: Pick<MediaProbe, "hdr" | "range">, plan: PicturePlan, filters: ReadonlySet<string>, fps: number): string {
  return `${sdrChain(probe, plan.size, filters, plan.upscaled ? "lanczos" : "bicubic").chain},fps=${fps}`;
}

/** Pass 1 of stabilizing: motion to the trf file. */
export function detectGraph(probe: Pick<MediaProbe, "hdr" | "range">, plan: PicturePlan, filters: ReadonlySet<string>, fps: number, trf: string): string {
  return `[0:V:0]${head(probe, plan, filters, fps)},vidstabdetect=shakiness=6:accuracy=9:result=${filterPath(trf)}[vout]`;
}

/** The before of a taste window: the same size, rate and encode as the after, with no corrections. */
export function beforeGraph(probe: Pick<MediaProbe, "hdr" | "range">, plan: PicturePlan, filters: ReadonlySet<string>, fps: number): string {
  return `[0:V:0]${head(probe, plan, filters, fps)},setsar=1,${BT709_FRAMES}[vout]`;
}

/** The -filter_complex for the window. trf: the stabilize pass's file when it applies. */
export function pictureGraph(
  probe: Pick<MediaProbe, "hdr" | "range">,
  plan: PicturePlan,
  filters: ReadonlySet<string>,
  params: Pick<PictureParams, "normalize" | "fps">,
  trf: string | null,
): string {
  const n = plan.segments.length;
  const stab = plan.stabilize.apply && trf ? `,vidstabtransform=input=${filterPath(trf)}:smoothing=20:optzoom=1:interpol=bicubic` : "";
  const parts: string[] = [];
  const fan = n === 1 ? "[p0]" : `,split=${n}${plan.segments.map((_, i) => `[p${i}]`).join("")}`;
  parts.push(`[0:V:0]${head(probe, plan, filters, params.fps)}${stab}${fan}`);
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

/** The time a window may take: scaled by its length and its output pixels. */
export function pictureLimitMs(plan: PicturePlan, toneMapped: boolean): number {
  return mediaLimitMs(plan.window.outSec - plan.window.inSec, plan.size, { hdr: toneMapped, secPerHdSec: 4 });
}

/**
 * Runs the plan on the source (a link or a path): one pass, or two when
 * stabilizing; and the before, at the same size, when `before` is given.
 */
export async function enhancePictureMedia(
  tools: MediaTools,
  input: string,
  probe: Pick<MediaProbe, "hdr" | "range">,
  plan: PicturePlan,
  params: PictureParams,
  out: { after: string; before?: string | null },
  dir: string,
  signal?: AbortSignal,
): Promise<void> {
  const w = plan.window;
  const filters = await tools.filters();
  const seek = ["-dn", "-sn", "-ss", w.inSec.toFixed(3), "-t", (w.outSec - w.inSec).toFixed(3), "-i", input];
  const limitMs = pictureLimitMs(plan, plan.toneMapped);
  let trf: string | null = null;
  if (plan.stabilize.apply) {
    trf = path.join(dir, `stab-${w.inSec.toFixed(3)}.trf`);
    await tools.ffmpeg([...seek, "-filter_complex", detectGraph(probe, plan, filters, params.fps, trf), "-map", "[vout]", "-f", "null", "-"], { signal, limitMs });
  }
  await tools.ffmpeg([...seek, "-filter_complex", pictureGraph(probe, plan, filters, params, trf), "-map", "[vout]", ...PICTURE_ENCODE(params.crf, params.fps), out.after], { signal, limitMs });
  if (out.before) {
    await tools.ffmpeg([...seek, "-filter_complex", beforeGraph(probe, plan, filters, params.fps), "-map", "[vout]", ...PICTURE_ENCODE(params.crf, params.fps), out.before], { signal, limitMs });
  }
}

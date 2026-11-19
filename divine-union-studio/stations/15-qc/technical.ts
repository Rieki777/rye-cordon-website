// Technical QC (WP 1.8, render role): one finished file against its profile
// and its edit, all ffmpeg and our own code. Separate passes keep each log
// short (runProcess keeps only the last 64 KiB of stderr):
//   1. ffprobe: container, codecs, size, fps, duration; the file's bytes;
//   2. blackdetect and freezedetect (n=-60dB, so a deadpan hold with small
//      motion is motion, and only a truly still picture over 3 s freezes);
//   3. silencedetect, held to the lane's dead-air maximum outside protected pauses;
//   4. ebur128 with true peak: loudness within 1 LU, true peak at most -1 dBTP;
//   5. a 32x32 gray decode at the file's fps: frozen clip starts (W10),
//      flicker and the measured cut rate;
//   6. faces at 2 fps through 1.3's detector: text on a face, face luma
//      across cuts, fills over on-screen talking;
//   7. the output's sound re-correlated against its source windows
//      (shared/sync.ts gccPhat): the A/V offset; 1.3's voice scores before
//      and after.
// Every filter here is in ffmpeg 5.1 (stations/04-cut/ffmpeg.ts notes).
import { stat } from "node:fs/promises";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import { gccPhat } from "../../shared/sync.ts";
import type { FaceDetector } from "../09-normalize/faces.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { SCORE_RATE, quality, scoreSamples } from "../09-normalize/voice-scores.ts";
import {
  avIssues,
  blackIssues,
  cardWindows,
  cutRateIssues,
  cutsOf,
  deadAirIssues,
  endCardIssues,
  faceLumaIssues,
  fillIssues,
  flickerIssues,
  freezeIssues,
  frozenStartIssues,
  loudnessIssues,
  medianOffsetMs,
  parseBlack,
  parseEbur128,
  parseFreeze,
  parseSilence,
  passes,
  profileIssues,
  textIssues,
  voiceIssues,
  type FaceSample,
  type LumaFrame,
  type QcIssue,
  type QcLayout,
  type QcProfile,
  type Range,
  type Rect,
} from "./detectors.ts";

/** The strictest profile of every platform a render serves. */
export function profileFor(platforms: readonly PlatformId[]): QcProfile {
  if (platforms.length === 0) throw new Error("a render serves at least one platform");
  const ps = platforms.map((p) => PROFILES[p]);
  return {
    width: ps[0]!.resolution.width,
    height: ps[0]!.resolution.height,
    fps: { min: Math.max(...ps.map((p) => p.fps.min)), max: Math.min(...ps.map((p) => p.fps.max)) },
    durationSec: { min: Math.max(...ps.map((p) => p.durationSec.min)), max: Math.min(...ps.map((p) => p.durationSec.max)) },
    maxBytes: Math.min(...ps.map((p) => p.fileMaxBytes)),
    lufs: ps[0]!.loudness.lufs,
    truePeakDb: Math.min(...ps.map((p) => p.loudness.truePeakDb)),
    container: "mp4",
    videoCodec: "h264",
    audioCodec: "aac",
  };
}

/** A stretch of the output's sound and the source window it came from (a local file). */
export type AudioReference = { segment: string; outAt: number; file: string; at: number; span: number };

export type TechnicalInput = {
  file: string;
  lane: string;
  profile: QcProfile;
  /** The profile's safe zone in the file's pixels (SAFE_ZONES narrowed by the kit), when known. */
  profileSafe?: Rect;
  /** The edit's segments on the output timeline. */
  segments: ({ id: string } & Range)[];
  /** Output times of the edit's planned shot changes (the virtual camera). */
  shotChanges?: readonly number[];
  /** Protected pauses and reaction holds on the output timeline: silence and freeze pass inside them. */
  protected: readonly Range[];
  /** Intended fades to black, if any. */
  fades?: readonly Range[];
  layout: QcLayout | null;
  /** Spoken words on the output timeline (for fills over talking). */
  speech: readonly Range[];
  fills: readonly ({ id: string; kind: string } & Range)[];
  references: readonly AudioReference[];
  /** The edit's length, to hold the file's duration to. */
  expectedDurationSec?: number | null;
};

export type TechnicalDeps = { tools: MediaTools; faces: FaceDetector; signal?: AbortSignal };

export type TechnicalResult = { pass: boolean; issues: QcIssue[]; metrics: Record<string, unknown> };

/** The gray decode's frame size. */
const GRAY = 32;
/** Faces are sampled this often. */
export const FACE_FPS = 2;
/** How far either way the A/V correlation looks. */
const AV_SEARCH_SEC = 0.5;
/** A reference correlation below this confidence measures nothing (unrelated audio scores about 8). */
const AV_MIN_CONFIDENCE = 10;
/** At most this many segments are re-correlated, the longest first. */
const AV_SEGMENTS = 3;
const AV_MIN_SPAN = 2;

/** The A/V offset of one stretch: the output's sound against its source, ms, positive when the sound is late. */
export async function measureOffsetMs(tools: MediaTools, file: string, ref: AudioReference, signal?: AbortSignal): Promise<{ offsetMs: number | null; confidence: number; before: number; after: number }> {
  const rate = SCORE_RATE;
  const pad = Math.min(AV_SEARCH_SEC, ref.outAt);
  const source = await tools.pcmAll(ref.file, { rate, at: ref.at, span: ref.span, signal });
  const out = await tools.pcmAll(file, { rate, at: ref.outAt - pad, span: ref.span + pad + AV_SEARCH_SEC, signal });
  if (source.length < rate || out.length < rate) return { offsetMs: null, confidence: 0, before: 0, after: 0 };
  // out[n] ~ source[n - lag]: the source sits at `pad` seconds into the output window when in sync.
  const c = gccPhat(source, out, 0, Math.round((pad + AV_SEARCH_SEC) * rate), Math.round(0.05 * rate));
  const offsetMs = c.confidence >= AV_MIN_CONFIDENCE ? ((c.lag / rate - pad) * 1000) : null;
  const start = Math.max(0, Math.round((pad + (offsetMs ?? 0) / 1000) * rate));
  const aligned = out.subarray(start, start + source.length);
  return { offsetMs, confidence: c.confidence, before: quality(scoreSamples(source, null)), after: quality(scoreSamples(aligned, null)) };
}

export async function technicalQc(deps: TechnicalDeps, input: TechnicalInput): Promise<TechnicalResult> {
  const { tools, signal } = deps;
  const issues: QcIssue[] = [];
  const metrics: Record<string, unknown> = {};

  // 1. The file against its profile.
  const probe = await tools.probe(input.file, signal);
  const bytes = (await stat(input.file)).size;
  const formatName = await formatOf(tools, input.file, signal);
  issues.push(
    ...profileIssues(
      { formatName, videoCodec: probe.videoCodec, audioCodec: probe.audio?.codec ?? null, width: probe.width, height: probe.height, fps: probe.fps, durationSec: probe.durationSec, bytes },
      input.profile,
      input.expectedDurationSec,
    ),
  );
  Object.assign(metrics, { width: probe.width, height: probe.height, fps: probe.fps, duration_sec: probe.durationSec, bytes, format: formatName, video_codec: probe.videoCodec, audio_codec: probe.audio?.codec ?? null });
  const duration = probe.durationSec;
  const fps = probe.fps > 0 ? probe.fps : 30;

  // 2. Black and frozen picture.
  const pic = await tools.ffmpeg(["-an", "-dn", "-sn", "-i", input.file, "-vf", "blackdetect=d=0.5:pix_th=0.10,freezedetect=n=-60dB:d=3", "-f", "null", "-"], { signal });
  const blacks = parseBlack(pic);
  const freezes = parseFreeze(pic, duration);
  issues.push(...blackIssues(blacks, input.fades ?? []), ...freezeIssues(freezes, input.protected));

  // 3. Dead air.
  const quiet = await tools.ffmpeg(["-vn", "-dn", "-sn", "-i", input.file, "-af", "silencedetect=n=-50dB:d=0.5", "-f", "null", "-"], { signal });
  const silences = parseSilence(quiet, duration);
  // The end card holds on its own: silence under it is no dead air.
  issues.push(...deadAirIssues(silences, [...input.protected, ...cardWindows(input.layout)], input.lane));

  // 4. Loudness and true peak.
  const loud = parseEbur128(await tools.ffmpeg(["-vn", "-dn", "-sn", "-i", input.file, "-af", "ebur128=peak=true", "-f", "null", "-"], { signal }));
  issues.push(...loudnessIssues(loud, input.profile));
  Object.assign(metrics, {
    loudness: loud ? { i: loud.i, tp: loud.tp === -Infinity ? null : loud.tp, lra: loud.lra } : null,
    black: blacks,
    freeze: freezes,
    silence_over_half_sec: silences.length,
  });

  // 5. The tiny gray decode.
  const frames: LumaFrame[] = [];
  let prev: Buffer | null = null;
  await tools.frames(input.file, { fps, width: GRAY, height: GRAY, pixFmt: "gray", signal }, (f) => {
    let sum = 0;
    let diff = 0;
    for (let i = 0; i < f.length; i++) {
      sum += f[i]!;
      if (prev) diff += Math.abs(f[i]! - prev[i]!);
    }
    frames.push({ mean: sum / f.length, diff: prev ? diff / f.length : 255 });
    prev = f;
  });
  const starts = input.segments.map((s) => ({ frame: Math.round(s.start * fps), clip: s.id }));
  issues.push(...frozenStartIssues(frames, starts, fps));
  const cuts = cutsOf(frames);
  issues.push(...flickerIssues(frames, fps, cuts));
  const expectedCuts = Math.max(0, input.segments.length - 1) + (input.shotChanges?.length ?? 0);
  issues.push(...cutRateIssues(cuts.length, expectedCuts, duration));
  Object.assign(metrics, { frames: frames.length, cuts_measured: cuts.length, cuts_expected: expectedCuts });

  // 6. Faces.
  let faces: FaceSample[] | null = null;
  if (deps.faces.name !== "none") {
    faces = [];
    const det = deps.faces;
    const found: Promise<void>[] = [];
    let chain: Promise<unknown> = Promise.resolve();
    await tools.frames(input.file, { fps: FACE_FPS, width: det.frame.width, height: det.frame.height, pixFmt: "bgr24", signal }, (f, t) => {
      chain = chain.then(async () => {
        for (const b of await det.detect(f, t)) faces!.push({ t, box: { x: b.x * probe.width, y: b.y * probe.height, w: b.w * probe.width, h: b.h * probe.height }, luma: b.luma });
      });
      found.push(chain as Promise<void>);
    });
    await Promise.all(found);
  }
  metrics.face_model = deps.faces.name;
  metrics.faces = faces?.length ?? null;
  if (input.layout) {
    issues.push(...textIssues(input.layout, faces, input.profileSafe, { width: probe.width, height: probe.height }), ...endCardIssues(input.layout));
  } else metrics.layout = "none";
  if (faces) {
    const fl = faceLumaIssues(faces, input.segments);
    issues.push(...fl.issues);
    metrics.face_luma_spread = fl.spread;
  }
  issues.push(...fillIssues(input.fills, input.speech, faces));

  // 7. A/V and the voice, on the longest segments with a source window.
  const refs = [...input.references].filter((r) => r.span >= AV_MIN_SPAN).sort((a, b) => b.span - a.span).slice(0, AV_SEGMENTS);
  const measured: { segment: string; offsetMs: number | null; confidence: number; before: number; after: number }[] = [];
  for (const r of refs) measured.push({ segment: r.segment, ...(await measureOffsetMs(tools, input.file, r, signal)) });
  const offset = medianOffsetMs(measured.map((m) => m.offsetMs));
  issues.push(...avIssues(offset));
  issues.push(...voiceIssues(measured.filter((m) => m.offsetMs !== null).map((m) => ({ segment: m.segment, before: m.before, after: m.after }))));
  metrics.av_offset_ms = offset === null ? null : Math.round(offset);
  metrics.av = measured.map((m) => ({ segment: m.segment, offset_ms: m.offsetMs === null ? null : Math.round(m.offsetMs), confidence: Math.round(m.confidence * 10) / 10 }));

  return { pass: passes(issues), issues, metrics };
}

/** ffprobe's format_name ("mov,mp4,m4a,3gp,3g2,mj2" for an MP4). */
async function formatOf(tools: MediaTools, file: string, signal?: AbortSignal): Promise<string> {
  const out = await tools.ffmpeg(["-i", file, "-t", "0", "-f", "null", "-"], { signal }).catch((err: Error) => err.message);
  const m = /Input #0, ([^ ]+), from/.exec(out);
  return m?.[1]?.replace(/,$/, "") ?? "unknown";
}

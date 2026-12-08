// QC's detectors (WP 1.8), all pure: parsers for what ffmpeg's filters print
// (blackdetect, freezedetect, silencedetect, ebur128's summary) and the
// checks over what technical.ts measures. Every check returns issues; an
// issue either fails the render (fail: true) or is a flag for Rye's card.
// Each is sorted by who can fix it: code (auto: a re-master or a re-render
// with the measured offset), the Director (director: EDL fix ops), or Rye.
import { z } from "zod";

export type Range = { start: number; end: number };
export type Rect = { x: number; y: number; w: number; h: number };

export const ISSUE_CLASSES = ["auto", "director", "rye"] as const;
export type IssueClass = (typeof ISSUE_CLASSES)[number];

export const QC_CODES = [
  "loudness",
  "true_peak",
  "black",
  "freeze",
  "dead_air",
  "av_offset",
  "container",
  "codec",
  "size",
  "fps",
  "duration",
  "file_size",
  "cut_rate",
  "flicker",
  "face_luma",
  "text_outside_safe",
  "text_on_face",
  "voice_worse",
  "frozen_first_frame",
  "fill_covers_talking",
  "end_card_short",
] as const;
export type QcCode = (typeof QC_CODES)[number];

/** A layout item an issue is about, so a fix can name it. */
export type IssueTarget = { item: string; kind: string };

export type QcIssue = {
  code: QcCode;
  class: IssueClass;
  /** True: the render fails QC. False: a flag for Rye, the render still passes. */
  fail: boolean;
  /** Output seconds, or null for the whole file. */
  at: number | null;
  message: string;
  target?: IssueTarget;
  /** Numbers a fix needs: the measured offset, the gain, which side a face is on. */
  data?: Record<string, number | string | null>;
};

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

// ---- Parsers --------------------------------------------------------------------------

const num = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** blackdetect's "black_start:1.5 black_end:2.5 black_duration:1" lines. */
export function parseBlack(stderr: string): Range[] {
  return [...stderr.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)].map((m) => ({ start: Number(m[1]), end: Number(m[2]) }));
}

/** start/end pairs from two kinds of lines; an unclosed start runs to the file's end. */
function pairs(stderr: string, startRe: RegExp, endRe: RegExp, durationSec: number): Range[] {
  const events: { t: number; start: boolean; i: number }[] = [];
  for (const m of stderr.matchAll(startRe)) events.push({ t: Number(m[1]), start: true, i: m.index ?? 0 });
  for (const m of stderr.matchAll(endRe)) events.push({ t: Number(m[1]), start: false, i: m.index ?? 0 });
  events.sort((a, b) => a.i - b.i);
  const out: Range[] = [];
  let open: number | null = null;
  for (const e of events) {
    if (e.start) open = e.t;
    else if (open !== null) {
      out.push({ start: open, end: e.t });
      open = null;
    }
  }
  if (open !== null) out.push({ start: open, end: Math.max(open, durationSec) });
  return out;
}

/** freezedetect's lavfi.freezedetect.freeze_start / freeze_end metadata lines. */
export const parseFreeze = (stderr: string, durationSec: number): Range[] =>
  pairs(stderr, /freeze_start:\s*([\d.]+)/g, /freeze_end:\s*([\d.]+)/g, durationSec);

/** silencedetect's silence_start / silence_end lines. */
export const parseSilence = (stderr: string, durationSec: number): Range[] =>
  pairs(stderr, /silence_start:\s*(-?[\d.]+)/g, /silence_end:\s*([\d.]+)/g, durationSec).map((r) => ({ start: Math.max(0, r.start), end: r.end }));

export type Loudness = { i: number; tp: number | null; lra: number | null };

/** ebur128's summary (the last one in stderr): integrated loudness, loudness range and true peak. */
export function parseEbur128(stderr: string): Loudness | null {
  const at = stderr.lastIndexOf("Summary:");
  if (at < 0) return null;
  const s = stderr.slice(at);
  const i = num(/I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(s)?.[1]);
  if (i === null) return null;
  const lra = num(/LRA:\s*(-?[\d.]+)\s*LU/.exec(s)?.[1]);
  const peak = /True peak:[\s\S]*?Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(s)?.[1];
  return { i, tp: peak === "-inf" ? -Infinity : num(peak), lra };
}

// ---- Ranges ----------------------------------------------------------------------------

/** How far a protected pause may run past its EDL length and still be the pause. */
export const PROTECTED_SLACK_SEC = 0.25;

const overlap = (a: Range, b: Range): number => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/** True when a detection sits inside one protected range (with the slack on each side). */
export function excused(r: Range, protectedRanges: readonly Range[], slack = PROTECTED_SLACK_SEC): boolean {
  return protectedRanges.some((p) => r.start >= p.start - slack && r.end <= p.end + slack);
}

// ---- Loudness ----------------------------------------------------------------------------

export const LOUDNESS_TOLERANCE_LU = 1;
/** The highest true peak QC takes (the M1 plan): -1.0 dBTP. */
export const TRUE_PEAK_CEILING_DB = -1.0;

export function loudnessIssues(l: Loudness | null, target: { lufs: number; truePeakDb: number }): QcIssue[] {
  if (!l) return [{ code: "loudness", class: "auto", fail: true, at: null, message: "no loudness measurement: the file may have no audio" }];
  const out: QcIssue[] = [];
  const miss = l.i - target.lufs;
  if (!Number.isFinite(l.i) || Math.abs(miss) > LOUDNESS_TOLERANCE_LU) {
    out.push({
      code: "loudness",
      class: "auto",
      fail: true,
      at: null,
      message: `integrated loudness ${Number.isFinite(l.i) ? l.i.toFixed(1) : "-inf"} LUFS, the target is ${target.lufs} LUFS (within ${LOUDNESS_TOLERANCE_LU} LU)`,
      data: { gain_db: Number.isFinite(l.i) ? r2(-miss) : null },
    });
  }
  // The master is mixed to the profile's ceiling (-1.5 dBTP); QC takes up to -1.0, the plan's line.
  const ceiling = TRUE_PEAK_CEILING_DB;
  if (l.tp !== null && l.tp > ceiling + 1e-9) {
    out.push({ code: "true_peak", class: "auto", fail: true, at: null, message: `true peak ${l.tp.toFixed(1)} dBTP, over ${ceiling.toFixed(1)} dBTP`, data: { tp: l.tp } });
  }
  return out;
}

// ---- Black, freeze, dead air ----------------------------------------------------------------

export const BLACK_MAX_SEC = 0.5;
export const FREEZE_MAX_SEC = 3;
/** The longest silence outside a protected pause, by lane. Divine Union's pauses are protected; nothing else runs longer. */
export const DEAD_AIR_MAX_SEC: Record<string, number> = { "divine-union": 1.5, "regen-civics": 1.2, rye: 1.2 };
export const deadAirMax = (lane: string): number => DEAD_AIR_MAX_SEC[lane] ?? 1.2;

export function blackIssues(blacks: readonly Range[], fades: readonly Range[] = []): QcIssue[] {
  return blacks
    .filter((b) => b.end - b.start > BLACK_MAX_SEC + 1e-6 && !excused(b, fades, 0.1))
    .map((b) => ({ code: "black" as const, class: "rye" as const, fail: true, at: r3(b.start), message: `black for ${(b.end - b.start).toFixed(2)} s at ${b.start.toFixed(2)} s` }));
}

export function freezeIssues(freezes: readonly Range[], protectedRanges: readonly Range[]): QcIssue[] {
  return freezes
    .filter((f) => f.end - f.start > FREEZE_MAX_SEC + 1e-6 && !excused(f, protectedRanges))
    .map((f) => ({ code: "freeze" as const, class: "rye" as const, fail: true, at: r3(f.start), message: `the picture is frozen for ${(f.end - f.start).toFixed(2)} s at ${f.start.toFixed(2)} s` }));
}

/** The windows an end card (or a card ending) is on screen: silence under them is the card holding, not dead air. */
export function cardWindows(layout: QcLayout | null): Range[] {
  return (layout?.items ?? []).filter((i) => i.kind === "end_card" || i.kind === "ending").map((i) => ({ start: i.start, end: i.end }));
}

/** Dead air: silence over the lane's maximum. A protected pause (Divine Union's held reactions) passes, and nothing longer than it does. */
export function deadAirIssues(silences: readonly Range[], protectedRanges: readonly Range[], lane: string): QcIssue[] {
  const max = deadAirMax(lane);
  return silences
    .filter((s) => s.end - s.start > max + 1e-6 && !excused(s, protectedRanges))
    .map((s) => ({ code: "dead_air" as const, class: "rye" as const, fail: true, at: r3(s.start), message: `${(s.end - s.start).toFixed(2)} s of dead air at ${s.start.toFixed(2)} s; this lane allows ${max} s outside its protected pauses` }));
}

// ---- The tiny gray decode: frozen clip starts, flicker, cuts -----------------------------------

/** One frame of the 32x32 gray decode: its mean luma and its mean absolute difference from the frame before. */
export type LumaFrame = { mean: number; diff: number };

/** Below this mean absolute difference (0 to 255) two frames are the same frame. */
export const SAME_FRAME_DIFF = 0.25;
/** A clip may open on its first frame for this many frames; one held longer is a frozen first frame (W10). */
export const FROZEN_START_FRAMES = 2;

/**
 * W10: a clip that opens on a frozen frame (image-to-video does this).
 * starts: the frame each clip starts on. Flags each one whose first frame is
 * held more than FROZEN_START_FRAMES frames. The trim itself is M2's.
 */
export function frozenStartIssues(frames: readonly LumaFrame[], starts: readonly { frame: number; clip: string }[], fps: number): QcIssue[] {
  const out: QcIssue[] = [];
  for (const s of starts) {
    // "The same frame" also sits far under the clip's own motion, so a still tripod shot is never read as frozen.
    let run = s.frame + 1;
    while (run < frames.length && frames[run]!.diff < SAME_FRAME_DIFF) run++;
    const after = frames.slice(run, run + 30).map((f) => f.diff).sort((a, b) => a - b);
    const motion = after.length ? after[Math.floor(after.length / 2)]! : 0;
    const same = Math.min(SAME_FRAME_DIFF, Math.max(0.02, 0.1 * motion));
    let held = 1;
    for (let i = s.frame + 1; i < frames.length && frames[i]!.diff <= same; i++) held++;
    if (s.frame < frames.length && held > FROZEN_START_FRAMES) {
      out.push({
        code: "frozen_first_frame",
        class: "rye",
        fail: false,
        at: r3(s.frame / fps),
        message: `clip ${s.clip} opens on a frozen frame held ${held} frames (at most ${FROZEN_START_FRAMES})`,
        data: { frames: held },
      });
    }
  }
  return out;
}

/** A frame-to-frame mean luma jump this big (0 to 255) is a flicker when it comes straight back. */
export const FLICKER_JUMP = 12;
/** A mean absolute difference this big is a cut. */
export const CUT_DIFF = 28;

/** Frame numbers where a cut is: a jump in the picture. */
export function cutsOf(frames: readonly LumaFrame[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < frames.length; i++) if (frames[i]!.diff >= CUT_DIFF) out.push(i);
  return out;
}

/** Flicker: a luma jump that comes straight back (up then down within two frames), not at a cut. */
export function flickerIssues(frames: readonly LumaFrame[], fps: number, cuts: readonly number[]): QcIssue[] {
  const atCut = new Set(cuts.flatMap((c) => [c - 1, c, c + 1, c + 2]));
  const events: number[] = [];
  for (let i = 1; i + 2 < frames.length; i++) {
    if (atCut.has(i)) continue;
    const a = frames[i]!.mean - frames[i - 1]!.mean;
    for (const k of [1, 2]) {
      const b = frames[i + k]!.mean - frames[i + k - 1]!.mean;
      if (Math.abs(a) >= FLICKER_JUMP && Math.abs(b) >= FLICKER_JUMP && Math.sign(a) !== Math.sign(b)) {
        events.push(i);
        break;
      }
    }
  }
  if (events.length === 0) return [];
  return [{ code: "flicker", class: "rye", fail: false, at: r3(events[0]! / fps), message: `${events.length} flicker${events.length === 1 ? "" : "s"} (luma jumps that come straight back), the first at ${(events[0]! / fps).toFixed(2)} s`, data: { count: events.length } }];
}

/** The measured cut rate against the EDL's: flagged when it misses by more than half, and by more than two cuts. */
export function cutRateIssues(measured: number, expected: number, durationSec: number): QcIssue[] {
  const miss = Math.abs(measured - expected);
  if (miss <= 2 || miss <= expected * 0.5) return [];
  const perMin = (n: number) => (durationSec > 0 ? ((n * 60) / durationSec).toFixed(1) : "0");
  return [{ code: "cut_rate", class: "rye", fail: false, at: null, message: `${measured} cuts measured, the edit has ${expected} (${perMin(measured)} against ${perMin(expected)} a minute)`, data: { measured, expected } }];
}

// ---- Faces and text -----------------------------------------------------------------------------

/** A face on the output, in its pixels, at an output time. luma 0 to 1. */
export type FaceSample = { t: number; box: Rect; luma: number };

/** The spread of face luma across segments above which exposure jumps at the cuts. */
export const FACE_LUMA_SPREAD = 0.08;

export function faceLumaIssues(faces: readonly FaceSample[], segments: readonly ({ id: string } & Range)[]): { issues: QcIssue[]; spread: number | null } {
  const means = segments.flatMap((s) => {
    const own = faces.filter((f) => f.t >= s.start && f.t < s.end);
    return own.length ? [own.reduce((a, f) => a + f.luma, 0) / own.length] : [];
  });
  if (means.length < 2) return { issues: [], spread: null };
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  const spread = Math.sqrt(means.reduce((a, b) => a + (b - mean) ** 2, 0) / means.length);
  const issues: QcIssue[] =
    spread > FACE_LUMA_SPREAD
      ? [{ code: "face_luma", class: "rye", fail: false, at: null, message: `face brightness changes across the cuts (spread ${spread.toFixed(3)}, at most ${FACE_LUMA_SPREAD})`, data: { spread: r3(spread) } }]
      : [];
  return { issues, spread: r3(spread) };
}

/** What QC reads of 1.5's layout.json (layout/1): the frame, the safe rect and every text box with its time on screen. */
export const QcLayout = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  safe: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  items: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      text: z.string().default(""),
      start: z.number(),
      end: z.number(),
      box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
    }),
  ),
});
export type QcLayout = z.infer<typeof QcLayout>;

const insideRect = (b: Rect, s: Rect, tol = 1): boolean => b.x >= s.x - tol && b.y >= s.y - tol && b.x + b.w <= s.x + s.w + tol && b.y + b.h <= s.y + s.h + tol;
const intersect = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Text over this share of a face counts as text on the face. */
export const TEXT_ON_FACE_SHARE = 0.15;

/**
 * Every text box inside the safe zone (the layout's own, and the profile's
 * when given) and off every face on screen while it shows. Fixable by the
 * Director: data says which way the text should go.
 */
export function textIssues(layout: QcLayout, faces: readonly FaceSample[] | null, profileSafe?: Rect, frame?: { width: number; height: number }): QcIssue[] {
  const out: QcIssue[] = [];
  // The layout's boxes are in its own frame; faces and the profile's zone are in the render's pixels.
  const sx = frame ? frame.width / layout.width : 1;
  const sy = frame ? frame.height / layout.height : 1;
  const scale = (b: Rect): Rect => ({ x: b.x * sx, y: b.y * sy, w: b.w * sx, h: b.h * sy });
  const safe = scale(layout.safe);
  const height = layout.height * sy;
  for (const raw of layout.items) {
    const item = { ...raw, box: scale(raw.box) };
    const target = { item: item.id, kind: item.kind };
    const zones = [safe, ...(profileSafe ? [profileSafe] : [])];
    const outside = zones.find((z) => !insideRect(item.box, z));
    if (outside) {
      const below = item.box.y + item.box.h > outside.y + outside.h + 1;
      out.push({
        code: "text_outside_safe",
        class: "director",
        fail: true,
        at: r3(item.start),
        message: `${item.kind} ${item.id} sits outside the safe zone`,
        target,
        data: { side: below ? "bottom" : item.box.y < outside.y - 1 ? "top" : "side" },
      });
    }
    if (!faces) continue;
    const hit = faces.find((f) => f.t >= item.start && f.t <= item.end && intersect(item.box, f.box) > TEXT_ON_FACE_SHARE * f.box.w * f.box.h);
    if (hit) {
      const faceMid = hit.box.y + hit.box.h / 2;
      out.push({
        code: "text_on_face",
        class: "director",
        fail: true,
        at: r3(hit.t),
        message: `${item.kind} ${item.id} covers a face at ${hit.t.toFixed(2)} s`,
        target,
        data: { face_side: faceMid < height / 2 ? "top" : "bottom" },
      });
    }
  }
  return out;
}

/** An end card on screen this long at least (the critic's check, measured). */
export const END_CARD_MIN_SEC = 1.5;

export function endCardIssues(layout: QcLayout): QcIssue[] {
  return layout.items
    .filter((i) => i.kind === "end_card" && i.end - i.start < END_CARD_MIN_SEC - 1e-6)
    .map((i) => ({ code: "end_card_short" as const, class: "rye" as const, fail: false, at: r3(i.start), message: `the end card shows ${(i.end - i.start).toFixed(2)} s, under ${END_CARD_MIN_SEC} s`, target: { item: i.id, kind: i.kind } }));
}

// ---- Live spine ---------------------------------------------------------------------------------

/** Fill kinds that cover the picture (an overlay sits on it and leaves the face). */
export const PICTURE_FILL_KINDS = new Set(["cutaway", "broll", "illustrated_moment", "transition", "jumpcut_cover"]);

/**
 * Live spine (the Studio plan 2b): on-screen talking is always live. Flags
 * every picture fill placeholder whose range has words spoken while a face
 * is on screen; with no face model (faces null), words alone.
 */
export function fillIssues(fills: readonly ({ id: string; kind: string } & Range)[], speech: readonly Range[], faces: readonly FaceSample[] | null): QcIssue[] {
  const out: QcIssue[] = [];
  for (const f of fills) {
    if (!PICTURE_FILL_KINDS.has(f.kind)) continue;
    const talking = speech.filter((s) => overlap(s, f) > 0.05);
    if (talking.length === 0) continue;
    const onScreen = faces === null || faces.some((x) => talking.some((s) => x.t >= Math.max(s.start, f.start) && x.t <= Math.min(s.end, f.end)));
    if (!onScreen) continue;
    out.push({
      code: "fill_covers_talking",
      class: "rye",
      fail: false,
      at: r3(f.start),
      message: `the planned ${f.kind.replace(/_/g, " ")} ${f.id} would cover on-screen talking (${f.start.toFixed(2)} to ${f.end.toFixed(2)} s); on-screen talking stays live`,
      target: { item: f.id, kind: f.kind },
    });
  }
  return out;
}

// ---- The file against its profile --------------------------------------------------------------

export type QcProfile = {
  width: number;
  height: number;
  fps: { min: number; max: number };
  durationSec: { min: number; max: number };
  maxBytes: number;
  lufs: number;
  truePeakDb: number;
  /** ffprobe's names: mp4 in format_name, h264, aac. */
  container: string;
  videoCodec: string;
  audioCodec: string;
};

export type FileFacts = { formatName: string; videoCodec: string; audioCodec: string | null; width: number; height: number; fps: number; durationSec: number; bytes: number };

export function profileIssues(f: FileFacts, p: QcProfile, expectedDurationSec?: number | null): QcIssue[] {
  const out: QcIssue[] = [];
  const fail = (code: QcCode, message: string): void => void out.push({ code, class: "rye", fail: true, at: null, message });
  if (!f.formatName.split(",").includes(p.container)) fail("container", `container ${f.formatName}, the profile takes ${p.container}`);
  if (f.videoCodec !== p.videoCodec) fail("codec", `video codec ${f.videoCodec}, the profile takes ${p.videoCodec}`);
  if (f.audioCodec !== p.audioCodec) fail("codec", `audio codec ${f.audioCodec ?? "none"}, the profile takes ${p.audioCodec}`);
  if (f.width !== p.width || f.height !== p.height) fail("size", `${f.width}x${f.height}, the profile renders ${p.width}x${p.height}`);
  if (f.fps < p.fps.min - 0.01 || f.fps > p.fps.max + 0.01) fail("fps", `${r2(f.fps)} fps, the profile takes ${p.fps.min} to ${p.fps.max}`);
  if (f.durationSec < p.durationSec.min - 0.05 || f.durationSec > p.durationSec.max + 0.05) fail("duration", `${f.durationSec.toFixed(2)} s, the profile takes ${p.durationSec.min} to ${p.durationSec.max} s`);
  else if (expectedDurationSec && Math.abs(f.durationSec - expectedDurationSec) > Math.max(0.2, 2 / Math.max(1, f.fps))) {
    fail("duration", `${f.durationSec.toFixed(2)} s, the edit runs ${expectedDurationSec.toFixed(2)} s`);
  }
  if (f.bytes > p.maxBytes) fail("file_size", `${f.bytes} bytes, over the profile's ${p.maxBytes}`);
  return out;
}

// ---- A/V offset ---------------------------------------------------------------------------------

/** The most the output's sound may sit off its source (the M1 plan): 40 ms. */
export const AV_MAX_MS = 40;

/** Offsets measured on several segments: the median of the confident ones, or null. */
export function medianOffsetMs(offsets: readonly (number | null)[]): number | null {
  const ok = offsets.filter((o): o is number => o !== null).sort((a, b) => a - b);
  if (ok.length === 0) return null;
  const mid = Math.floor(ok.length / 2);
  return ok.length % 2 ? ok[mid]! : (ok[mid - 1]! + ok[mid]!) / 2;
}

export function avIssues(offsetMs: number | null): QcIssue[] {
  if (offsetMs === null || Math.abs(offsetMs) < AV_MAX_MS) return [];
  return [{ code: "av_offset", class: "auto", fail: true, at: null, message: `the sound is ${Math.abs(Math.round(offsetMs))} ms ${offsetMs > 0 ? "late" : "early"} against the picture (at most ${AV_MAX_MS} ms)`, data: { offset_ms: Math.round(offsetMs) } }];
}

/** The voice got worse than its source window by more than this many quality points (1.3's quality()). */
export const VOICE_WORSE_POINTS = 3;

export function voiceIssues(pairs: readonly { segment: string; before: number; after: number }[]): QcIssue[] {
  return pairs
    .filter((p) => p.after < p.before - VOICE_WORSE_POINTS)
    .map((p) => ({ code: "voice_worse" as const, class: "rye" as const, fail: false, at: null, message: `the voice in ${p.segment} sounds worse than its source (quality ${p.after.toFixed(1)} against ${p.before.toFixed(1)})`, data: { before: r2(p.before), after: r2(p.after) } }));
}

/** Whether a set of issues passes: no failing one. */
export const passes = (issues: readonly QcIssue[]): boolean => !issues.some((i) => i.fail);

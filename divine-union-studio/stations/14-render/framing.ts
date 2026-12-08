// Framing per aspect (WP 1.5): the virtual camera. Pure: from the face track
// (analyze's 5 fps faces, WP 1.3, in 0-1 of the frame, each with the speaker
// diarization says is talking), the words, the EDL's framing mode and shots,
// it gives one segment's picture as pieces of constant crop size, each with
// a crop position per frame.
//
// - Within a shot the crop follows its face as a critically damped spring,
//   with a dead zone (hysteresis) so a nod never moves the frame.
// - Cuts (a new shot size, or the speaker changing) happen only in word gaps
//   of at least MIN_GAP_SEC, or at the segment's start; at a cut the frame
//   snaps to its new target, as a camera cut would.
// - Explicit EDL shots win; otherwise sizes alternate medium and close so no
//   size is held past the lane's ceiling (never opening on a wide).
// - The crop always stays inside the frame.
// assemble.ts turns a piece's positions into a sendcmd file for crop's x and
// y; a size change is a new piece, so crop never changes size mid-stream.
import type { FaceBox } from "../09-normalize/faces.ts";

export type Size = { width: number; height: number };
export type FramingMode = "auto" | "speaker" | "two_shot" | "fit" | "center";
export type ShotSize = "wide" | "medium" | "close";

/** A word in source seconds, with the speaker diarization gave it. */
export type FramingWord = { start: number; end: number; speaker: number };

export type FramingInput = {
  /** The picture input as displayed (an enhanced window, the mezzanine or the raw file). */
  source: Size;
  output: Size;
  mode: FramingMode;
  /** The segment's source times. */
  inSec: number;
  outSec: number;
  fps: number;
  faces: readonly FaceBox[];
  words: readonly FramingWord[];
  /** Explicit shot sizes from the EDL: from the end of the word at `at` (source seconds), or from the start when null. */
  shots: readonly { at: number | null; size: ShotSize }[];
  /** The longest one shot size may hold, from the lane kit. */
  ceilingSec: number;
};

export type CropPiece = { kind: "crop"; from: number; to: number; size: ShotSize; crop: Size; path: { x: number; y: number }[] };
export type PlainPiece = { kind: "fit" | "center"; from: number; to: number };
/** Frames [from, to) of the segment, counted from its first frame. */
export type PicturePiece = CropPiece | PlainPiece;

/** A gap between words this long may take a cut (Check C16's 0.1 s). */
export const MIN_GAP_SEC = 0.1;
/** The share of the widest crop each size keeps. */
export const SHOT_SCALE: Record<ShotSize, number> = { wide: 1, medium: 0.86, close: 0.72 };
/** The target moves only when the face leaves this share of the crop's width around the current aim. */
export const DEAD_ZONE = 0.08;
/** The spring's natural frequency, rad/s: settles in about a second. */
export const SPRING_OMEGA = 5;
/** Where the face's center sits, from the top of the crop. */
export const HEADROOM = 0.4;
/** Faces this far in time from a frame count for it. */
const FACE_REACH_SEC = 0.25;

const even = (x: number): number => Math.max(2, 2 * Math.floor(x / 2));
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The widest crop of the output's shape inside the source. */
export function fullCrop(source: Size, output: Size): Size {
  const aspect = output.width / output.height;
  if (source.width / source.height > aspect) return { width: even(source.height * aspect), height: even(source.height) };
  return { width: even(source.width), height: even(source.width / aspect) };
}

export const cropOf = (source: Size, output: Size, size: ShotSize): Size => {
  const full = fullCrop(source, output);
  return { width: even(full.width * SHOT_SCALE[size]), height: even(full.height * SHOT_SCALE[size]) };
};

/** The word gaps a cut may sit in, as [from, to] in source seconds. */
export function wordGaps(words: readonly FramingWord[], minGap = MIN_GAP_SEC): [number, number][] {
  const sorted = [...words].sort((a, b) => a.start - b.start);
  const out: [number, number][] = [];
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!.end;
    const b = sorted[i]!.start;
    if (b - a >= minGap) out.push([a, b]);
  }
  return out;
}

/** The speaker talking at t: the word under it, else the last one before it. */
function speakerAt(words: readonly FramingWord[], t: number): number | null {
  let best: FramingWord | null = null;
  for (const w of words) if (w.start <= t && (!best || w.start > best.start)) best = w;
  return best?.speaker ?? words[0]?.speaker ?? null;
}

/** The faces near t, in source seconds. */
const facesNear = (faces: readonly FaceBox[], t: number): FaceBox[] => faces.filter((f) => Math.abs(f.t - t) <= FACE_REACH_SEC);

/** The face to follow at t: the speaker's (diarization), else the biggest. Null with no faces. */
function subjectAt(faces: readonly FaceBox[], words: readonly FramingWord[], t: number): FaceBox | null {
  const near = facesNear(faces, t);
  if (!near.length) return null;
  const sp = speakerAt(words, t);
  const theirs = near.filter((f) => f.speaker !== null && f.speaker === sp);
  const pool = theirs.length ? theirs : near;
  return pool.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
}

/** Where a crop of `crop` aims for a face (its top-left, in source pixels), kept inside the frame. */
function aimFor(face: { x: number; y: number; w: number; h: number }, source: Size, crop: Size): { x: number; y: number } {
  const cx = (face.x + face.w / 2) * source.width;
  const cy = (face.y + face.h / 2) * source.height;
  return { x: clamp(cx - crop.width / 2, 0, source.width - crop.width), y: clamp(cy - crop.height * HEADROOM, 0, source.height - crop.height) };
}

const centerAim = (source: Size, crop: Size) => ({ x: (source.width - crop.width) / 2, y: (source.height - crop.height) / 2 });

/** Both faces in one crop, when they fit inside the widest one; else null. */
function twoShotAim(faces: readonly FaceBox[], t: number, source: Size, crop: Size): { x: number; y: number } | null {
  const near = facesNear(faces, t);
  if (near.length < 2) return null;
  const x0 = Math.min(...near.map((f) => f.x)) * source.width;
  const x1 = Math.max(...near.map((f) => f.x + f.w)) * source.width;
  if (x1 - x0 > crop.width * 0.94) return null;
  const y0 = Math.min(...near.map((f) => f.y)) * source.height;
  const y1 = Math.max(...near.map((f) => f.y + f.h)) * source.height;
  return { x: clamp((x0 + x1) / 2 - crop.width / 2, 0, source.width - crop.width), y: clamp((y0 + y1) / 2 - crop.height * HEADROOM, 0, source.height - crop.height) };
}

/** The mode a segment really frames with, from what the footage allows. */
export function resolveMode(input: Pick<FramingInput, "mode" | "faces" | "source" | "output" | "inSec" | "outSec">): FramingMode {
  const inside = input.faces.filter((f) => f.t >= input.inSec - FACE_REACH_SEC && f.t <= input.outSec + FACE_REACH_SEC);
  const portraitFromLandscape = input.source.width / input.source.height > (input.output.width / input.output.height) * 1.3;
  if (input.mode === "fit" || input.mode === "center") return input.mode;
  if (!inside.length) return portraitFromLandscape ? "fit" : "center";
  if (input.mode === "two_shot") {
    const crop = fullCrop(input.source, input.output);
    const fits = inside.some((f) => twoShotAim(inside, f.t, input.source, crop) !== null);
    return fits ? "two_shot" : "fit";
  }
  return "speaker";
}

/** Cut times (source seconds) for shot sizes: explicit shots, else alternating medium and close under the ceiling. */
export function sizePlan(input: FramingInput, gaps: readonly [number, number][]): { at: number; size: ShotSize }[] {
  if (input.shots.length) {
    const plan = input.shots
      .map((s) => ({ at: s.at === null ? input.inSec : cutIn(gaps, s.at), size: s.size }))
      .filter((s): s is { at: number; size: ShotSize } => s.at !== null)
      .sort((a, b) => a.at - b.at);
    if (!plan.length || plan[0]!.at > input.inSec) plan.unshift({ at: input.inSec, size: plan[0]?.size === "medium" ? "close" : "medium" });
    return plan;
  }
  const out: { at: number; size: ShotSize }[] = [{ at: input.inSec, size: "medium" }];
  let since = input.inSec;
  for (;;) {
    // The last gap that starts before the ceiling runs out.
    const usable = gaps.filter(([a]) => a > since + 1 && a <= since + input.ceilingSec && a < input.outSec - 0.5);
    const latest = since + input.ceilingSec < input.outSec ? usable.at(-1) : undefined;
    if (!latest) break;
    const at = (latest[0] + latest[1]) / 2;
    out.push({ at, size: out.at(-1)!.size === "medium" ? "close" : "medium" });
    since = at;
  }
  return out;
}

/** A cut after a word that ends at `end`: the middle of the gap it opens, or null when no gap follows it. */
function cutIn(gaps: readonly [number, number][], end: number): number | null {
  const g = gaps.find(([a]) => Math.abs(a - end) < 1e-3);
  return g ? (g[0] + g[1]) / 2 : null;
}

const inGap = (gaps: readonly [number, number][], t: number): boolean => gaps.some(([a, b]) => t > a && t < b);

/** The segment's picture: its pieces, frame ranges counted from its first frame. */
export function frameSegment(input: FramingInput): PicturePiece[] {
  const frames = Math.max(1, Math.round((input.outSec - input.inSec) * input.fps));
  const mode = resolveMode(input);
  if (mode === "fit" || mode === "center") return [{ kind: mode, from: 0, to: frames }];
  const gaps = wordGaps(input.words);
  const sizes = sizePlan(input, gaps);
  const frameOf = (t: number) => clamp(Math.round((t - input.inSec) * input.fps), 0, frames);
  const pieces: CropPiece[] = [];
  sizes.forEach((s, i) => {
    const from = frameOf(s.at);
    const to = i + 1 < sizes.length ? frameOf(sizes[i + 1]!.at) : frames;
    if (to <= from) return;
    // Two-shots frame wide; a speaker shot takes the planned size.
    const size: ShotSize = mode === "two_shot" ? "wide" : s.size;
    const crop = cropOf(input.source, input.output, size);
    pieces.push({ kind: "crop", from, to, size, crop, path: followPath(input, mode, crop, from, to, gaps) });
  });
  return pieces.length ? pieces : [{ kind: "center", from: 0, to: frames }];
}

/**
 * The crop's top-left per frame of [from, to): the spring after the aim,
 * the aim moving only past the dead zone, and a snap (a cut) when the
 * speaker changes, taken in the next word gap.
 */
function followPath(input: FramingInput, mode: FramingMode, crop: Size, from: number, to: number, gaps: readonly [number, number][]): { x: number; y: number }[] {
  const { source, fps } = input;
  const tOf = (k: number) => input.inSec + k / fps;
  const rawAim = (t: number): { aim: { x: number; y: number }; speaker: number | null } => {
    if (mode === "two_shot") return { aim: twoShotAim(input.faces, t, source, crop) ?? centerAim(source, crop), speaker: null };
    const face = subjectAt(input.faces, input.words, t);
    return { aim: face ? aimFor(face, source, crop) : centerAim(source, crop), speaker: face?.speaker ?? null };
  };
  const first = rawAim(tOf(from));
  let aim = first.aim;
  let following = first.speaker;
  let pos = { ...aim };
  let vel = { x: 0, y: 0 };
  let pendingCut = false;
  const dt = 1 / fps;
  const out: { x: number; y: number }[] = [];
  for (let k = from; k < to; k++) {
    const t = tOf(k);
    const next = rawAim(t);
    if (k > from) {
      const speakerChanged = next.speaker !== null && following !== null && next.speaker !== following;
      if (speakerChanged) pendingCut = true;
      if (pendingCut && inGap(gaps, t)) {
        // A cut to the new speaker, in a word gap.
        aim = next.aim;
        pos = { ...aim };
        vel = { x: 0, y: 0 };
        following = next.speaker;
        pendingCut = false;
      } else if (!pendingCut && Math.hypot(next.aim.x - aim.x, next.aim.y - aim.y) > DEAD_ZONE * crop.width) {
        aim = next.aim;
      }
      // Critically damped: x'' = w^2 (aim - x) - 2 w x'.
      const w = SPRING_OMEGA;
      vel = { x: vel.x + (w * w * (aim.x - pos.x) - 2 * w * vel.x) * dt, y: vel.y + (w * w * (aim.y - pos.y) - 2 * w * vel.y) * dt };
      pos = { x: pos.x + vel.x * dt, y: pos.y + vel.y * dt };
    }
    out.push({ x: even(clamp(pos.x, 0, source.width - crop.width)), y: even(clamp(pos.y, 0, source.height - crop.height)) });
  }
  return out;
}

/**
 * A piece's positions as a sendcmd file for a crop named `name`: one command
 * per change, at the middle of the frame before it lands, on the piece's own
 * timeline (it starts at 0 after setpts=PTS-STARTPTS).
 */
export function sendcmdFile(piece: CropPiece, fps: number, name = "fr"): string {
  const lines: string[] = [];
  let last: { x: number; y: number } | null = null;
  piece.path.forEach((p, i) => {
    if (i === 0 || (last && (p.x !== last.x || p.y !== last.y))) {
      const t = i === 0 ? 0 : (i - 0.5) / fps;
      lines.push(`${t.toFixed(4)} crop@${name} x ${p.x}, crop@${name} y ${p.y};`);
    }
    last = p;
  });
  return `${lines.join("\n")}\n`;
}

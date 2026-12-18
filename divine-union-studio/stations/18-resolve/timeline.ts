// The Resolve room's timeline model (stations/18-resolve, docs/plans/wp-resolve-export.md):
// one platform version of a piece, laid out the way an editor opens it,
// from the render plan 1.5 renders (stations/14-render/plan.ts
// planVariant), so a hand finish starts on exactly the Studio's cut points.
// Pure: no files, no database. fcpxml.ts and otio.ts write it out.
//
// Everything on the timeline is in whole frames of the EDL's rate: a clip's
// offset and duration are frames; where it starts in its media file is
// seconds (fcpxml.ts writes picture on frames and sound on samples).
//
//   V1  picture: each segment's picture pieces (enhanced window, mezzanine, raw)
//   V2  fills: one named placeholder per planned fill, nothing in it
//   A1  voice: each segment's voice pieces (enhanced window or the FLAC); silence is a gap
//   A2  music bed, looped to the end, at the gain the mix sets it under the voice
//
// Markers say what the Studio draws on top that the media doesn't have: the
// hook and on-screen text, each beat (lower thirds, end card), each fill,
// chapters, the ending, and every Check warning and kayfabe flag.
import type { Cue, Edl, EdlFill, Version } from "../../shared/edl.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import type { MediaPiece, VariantPlan } from "../14-render/plan.ts";

/** One frame's length as a fraction of a second: 1/30, or 1001/30000 for 29.97. */
export type FrameRate = { num: number; den: number };

/** The exact frame duration of a rate: whole rates, and the NTSC ones (23.976, 29.97, 59.94). */
export function frameRate(fps: number): FrameRate {
  if (!(fps > 0)) throw new Error(`a frame rate is above zero, not ${fps}`);
  if (Math.abs(fps - Math.round(fps)) < 1e-6) return { num: 1, den: Math.round(fps) };
  const ntsc = Math.round(fps * 1.001);
  if (Math.abs(fps - (ntsc * 1000) / 1001) < 1e-3) return { num: 1001, den: ntsc * 1000 };
  return { num: 1000, den: Math.round(fps * 1000) };
}

export type MediaRole = "picture" | "voice" | "bed";

/** A file the bundle carries in media/, as the timelines name it. durationSec: at least as long as every use of it. */
export type MediaFile = { name: string; key: string; role: MediaRole; hasVideo: boolean; hasAudio: boolean; durationSec: number };

export type ExportClip = {
  kind: "clip";
  name: string;
  /** The media file's name in the bundle (media/s1-picture.mp4). */
  media: string;
  /** Frames from the timeline's start. */
  offset: number;
  duration: number;
  /** Where it starts in its file, in seconds. */
  sourceSec: number;
  /** The bed's level, in dB (the mix's gain under the voice). */
  gainDb?: number;
};

/** A placeholder: a named stretch with nothing in it (a planned fill). */
export type ExportGap = { kind: "gap"; name: string; offset: number; duration: number; note: string };

export type ExportItem = ExportClip | ExportGap;
export type ExportTrack = { name: string; kind: "video" | "audio"; items: ExportItem[] };

export type MarkerKind = "hook" | "warning" | "flag" | "fill" | "beat" | "chapter" | "ending";
export type ExportMarker = { kind: MarkerKind; at: number; duration: number; name: string; note: string };

export type ExportTimeline = {
  /** "Studio 14-2 TikTok". */
  name: string;
  platform: PlatformId;
  fps: number;
  rate: FrameRate;
  width: number;
  height: number;
  frames: number;
  tracks: ExportTrack[];
  markers: ExportMarker[];
  /** The files this timeline uses, in the order it first uses them. */
  media: MediaFile[];
  /** The words on screen, on this timeline (captions-<platform>.srt). */
  cues: Cue[];
};

// ---- Media names ----------------------------------------------------------------

const EXT = /\.([A-Za-z0-9]{1,5})$/;

/**
 * The bundle's media files by storage key, named so a person can tell them
 * apart: s1-picture.mp4, s1-voice.flac, s1-picture-w2.mp4 for an enhanced
 * window, bed-3.mp3. One name per key across every timeline of the bundle.
 */
export class MediaCatalog {
  private readonly byKey = new Map<string, MediaFile>();
  private readonly names = new Set<string>();

  name(key: string, role: MediaRole, label: string): MediaFile {
    const had = this.byKey.get(key);
    if (had) return had;
    const ext = EXT.exec(key)?.[1]?.toLowerCase() ?? (role === "picture" ? "mp4" : "wav");
    const base = label.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || role;
    let name = `media/${base}.${ext}`;
    for (let n = 2; this.names.has(name); n++) name = `media/${base}-${n}.${ext}`;
    this.names.add(name);
    const file: MediaFile = { name, key, role, hasVideo: role === "picture", hasAudio: role !== "picture", durationSec: 0 };
    this.byKey.set(key, file);
    return file;
  }

  /** Records a use, so the file's duration covers it. */
  use(file: MediaFile, untilSec: number): void {
    file.durationSec = Math.max(file.durationSec, Math.ceil(untilSec * 1000) / 1000);
  }

  all(): MediaFile[] {
    return [...this.byKey.values()];
  }
}

// ---- The timeline -----------------------------------------------------------------

/** A fill on this version's timeline, in output seconds (fillsOnTimeline in bundle.ts finds them from the words). */
export type TimedFill = Pick<EdlFill, "id" | "kind" | "show" | "why" | "sources"> & { start: number; end: number };

export type TimelineInput = {
  /** "14-2": the piece's code, for the timeline's name. */
  code: string;
  platform: PlatformId;
  plan: Pick<VariantPlan, "segments" | "frames" | "spec" | "cues" | "layout" | "bed">;
  edl: Pick<Edl, "variants" | "check">;
  version: Pick<Version, "hook" | "onscreen_text" | "ending">;
  fills: readonly TimedFill[];
  chapters: readonly { start: number; title: string }[];
  /** The bed's file length (the library's), so it loops as the mix loops it; null plays it once. And its gain under the voice. */
  bed: { durationSec: number | null; gainDb: number } | null;
  catalog: MediaCatalog;
};

const BEAT_LABEL: Record<string, string> = {
  hook_card: "Hook card",
  lower_third: "Lower third",
  chapter_card: "Chapter card",
  title: "Title",
  signature: "Signature",
  disclosure: "Disclosure",
  end_card: "End card",
  onscreen: "On-screen text",
  ending: "Ending text",
};

const pieceLabel = (src: string, role: "picture" | "voice", p: MediaPiece): string =>
  `${src}-${role}${p.kind === "enhanced" ? `-${p.windowId ?? "window"}` : p.kind === "raw" ? "-raw" : ""}`;

/**
 * The clips of one segment's pieces: each piece's share of the segment's
 * frames, measured from `base` (the source time at the segment's first
 * frame). Rounding each edge to the nearest frame keeps the clips end to end
 * with no frame lost or doubled; silence is left out (a gap).
 */
function pieceClips(
  pieces: readonly MediaPiece[],
  base: number,
  seg: { id: string; startFrame: number; frames: number },
  fps: number,
  role: "picture" | "voice",
  src: string,
  catalog: MediaCatalog,
): ExportClip[] {
  const out: ExportClip[] = [];
  pieces.forEach((p, i) => {
    const a = Math.max(0, Math.min(seg.frames, Math.round((p.from - base) * fps)));
    const b = i === pieces.length - 1 ? seg.frames : Math.max(a, Math.min(seg.frames, Math.round((p.to - base) * fps)));
    if (b <= a || p.kind === "silence" || !p.key) return;
    const file = catalog.name(p.key, role, pieceLabel(src, role, p));
    // The clip's first frame is a rounded edge: where that frame is in the file.
    const sourceSec = Math.max(0, p.from - p.fileStart + (a - (p.from - base) * fps) / fps);
    catalog.use(file, sourceSec + (b - a) / fps);
    out.push({ kind: "clip", name: `${seg.id} ${role === "picture" ? src : `voice ${src}`}`, media: file.name, offset: seg.startFrame + a, duration: b - a, sourceSec });
  });
  return out;
}

/** The timeline of one platform version. */
export function exportTimeline(input: TimelineInput): ExportTimeline {
  const { plan, catalog } = input;
  const fps = plan.spec.fps;
  const frames = plan.frames;
  const toFrame = (sec: number) => Math.max(0, Math.min(frames, Math.round(sec * fps)));
  const used = new Set<string>();
  const track = (items: ExportItem[]) => {
    for (const i of items) if (i.kind === "clip") used.add(i.media);
    return items;
  };

  const picture: ExportItem[] = [];
  const voice: ExportItem[] = [];
  for (const s of plan.segments) {
    picture.push(...pieceClips(s.picture, s.in, s, fps, "picture", s.src, catalog));
    // The voice runs from its own first piece: the same instant as the picture's first frame (mapped when it's another source).
    voice.push(...pieceClips(s.voice, s.voice[0]?.from ?? s.in, s, fps, "voice", s.audioFrom, catalog));
  }

  const fills: ExportItem[] = input.fills
    .map((f): ExportGap => {
      const a = toFrame(f.start);
      return { kind: "gap", name: fillName(f), offset: a, duration: Math.max(1, toFrame(f.end) - a), note: fillNote(f) };
    })
    .filter((g) => g.offset < frames)
    .sort((a, b) => a.offset - b.offset)
    // A placeholder track holds one thing at a time: an overlapping fill starts where the one before ends.
    .reduce<ExportGap[]>((acc, g) => {
      const prev = acc.at(-1);
      const offset = prev ? Math.max(g.offset, prev.offset + prev.duration) : g.offset;
      const end = Math.min(frames, g.offset + g.duration);
      if (end > offset) acc.push({ ...g, offset, duration: end - offset });
      return acc;
    }, []);

  const bed: ExportItem[] = [];
  if (plan.bed && input.bed) {
    const file = catalog.name(plan.bed.key, "bed", plan.bed.id);
    const loop = input.bed.durationSec && input.bed.durationSec > 0 ? Math.max(1, Math.floor(input.bed.durationSec * fps)) : frames;
    for (let at = 0, n = 1; at < frames; at += loop, n++) {
      const duration = Math.min(loop, frames - at);
      catalog.use(file, duration / fps);
      bed.push({ kind: "clip", name: `${plan.bed.id}${loop < frames ? ` (loop ${n})` : ""}`, media: file.name, offset: at, duration, sourceSec: 0, gainDb: round2(input.bed.gainDb) });
    }
  }

  const tracks: ExportTrack[] = [
    { name: "Picture", kind: "video", items: track(picture) },
    { name: "Fills (placeholders)", kind: "video", items: fills },
    { name: "Voice", kind: "audio", items: track(voice) },
  ];
  if (bed.length) tracks.push({ name: "Music bed", kind: "audio", items: track(bed) });

  return {
    name: `Studio ${input.code} ${PROFILES[input.platform].label}`,
    platform: input.platform,
    fps,
    rate: frameRate(fps),
    width: plan.spec.width,
    height: plan.spec.height,
    frames,
    tracks,
    markers: markersOf(input, toFrame, frames),
    media: catalog.all().filter((m) => used.has(m.name)),
    cues: [...plan.cues],
  };
}

const round2 = (x: number): number => Math.round(x * 100) / 100;

export const fillName = (f: Pick<TimedFill, "id" | "kind" | "show">): string => `FILL ${f.id} (${f.kind.replace(/_/g, " ")}): ${f.show}`;
const fillNote = (f: TimedFill): string => `Placeholder. Put ${f.kind.replace(/_/g, " ")} here: ${f.show}. Why: ${f.why}. From: ${f.sources.join(", ").replace(/_/g, " ")}.`;

function markersOf(input: TimelineInput, toFrame: (sec: number) => number, frames: number): ExportMarker[] {
  const { edl, version, plan } = input;
  const last = Math.max(0, frames - 1);
  const out: ExportMarker[] = [];
  const hook = edl.variants.hooks.find((h) => h.id === version.hook);
  const hookNote = [hook?.hook_card ? `Hook card: ${hook.hook_card}` : null, version.onscreen_text ? `On-screen text: ${version.onscreen_text}` : null, hook?.open_segment ? `Cold open: ${hook.open_segment} plays first` : null]
    .filter(Boolean)
    .join(". ");
  out.push({ kind: "hook", at: 0, duration: 1, name: `Hook ${version.hook}`, note: hookNote || "The first two seconds are the hook. Keep them tight." });
  for (const w of edl.check.warnings) out.push({ kind: "warning", at: 0, duration: 1, name: "Check warning", note: w });
  for (const f of edl.check.flags) out.push({ kind: "flag", at: 0, duration: 1, name: `Flag: ${f.flag.replace(/_/g, " ")}`, note: f.note });
  // What the Studio draws on top (the render's graphics layout), so the finish can draw it again.
  for (const item of plan.layout.items) {
    if (item.kind === "caption") continue;
    const at = toFrame(item.start);
    if (at >= frames) continue;
    const words = [item.text, item.sub?.text].filter(Boolean).join(". ");
    out.push({ kind: "beat", at, duration: Math.max(1, Math.min(frames - at, toFrame(item.end) - at)), name: BEAT_LABEL[item.kind] ?? item.kind, note: words || `The Studio draws a ${item.kind.replace(/_/g, " ")} here.` });
  }
  for (const f of input.fills) {
    const at = toFrame(f.start);
    if (at >= frames) continue;
    out.push({ kind: "fill", at, duration: Math.max(1, toFrame(f.end) - at), name: fillName(f), note: fillNote(f) });
  }
  for (const c of input.chapters) {
    const at = toFrame(c.start);
    if (at < frames) out.push({ kind: "chapter", at, duration: 1, name: `Chapter: ${c.title}`, note: c.title });
  }
  out.push({ kind: "ending", at: last, duration: 1, name: `Ending: ${version.ending.kind.replace(/_/g, " ")}`, note: version.ending.text ?? "No ending text." });
  return out.sort((a, b) => a.at - b.at);
}

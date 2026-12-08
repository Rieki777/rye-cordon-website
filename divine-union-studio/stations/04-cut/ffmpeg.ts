// The production Renderer: ffmpeg and ffprobe, which the image already has.
// A render is two passes over the kept ranges only. Pass 1 decodes just the
// audio and measures its loudness; pass 2 cuts, frames, captions and encodes
// in one go, normalizing with that measurement (linear, so no pumping).
// The image runs Debian trixie's ffmpeg 7.1, and everything here also runs on
// bookworm's 5.1: no option or filter newer than 5.1 is used (see the notes
// at the bottom).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Segment } from "../../shared/contract.ts";
import { isHdr } from "../../shared/media.ts";
import {
  FPS,
  LONGFORM_SIZE,
  SAMPLE_RATE,
  SHORT_SIZE,
  buildAss,
  buildSrt,
  filterPath,
  framesBetween,
  framesToSamples,
  gridSegments,
  keepSegments,
  longformInputs,
  retime,
  totalDuration,
  type Size,
} from "./plan.ts";
import type { LongformRequest, Probe, Rendered, Renderer, ShortRequest } from "./renderer.ts";

export type FfmpegOptions = {
  ffmpeg?: string;
  ffprobe?: string;
  /** A folder libass loads fonts from. Default: Debian's fonts-inter folder when it is there. */
  fontsDir?: string | null;
  /** How long one render may run before ffmpeg is killed. Defaults: 20 minutes for a short, 90 for the long-form. */
  shortTimeoutMs?: number;
  longformTimeoutMs?: number;
  /** Runs ffmpeg and ffprobe. Default: runProcess. */
  run?: Runner;
  /** Where warnings go. Default: console.warn. */
  warn?: (message: string) => void;
};

/**
 * What probe() returns: the interface's fields, plus whether the picture is
 * HDR and must be tone-mapped, and the codecs and transfer a failure names.
 */
export type SourceProbe = Probe & {
  hdr?: boolean;
  videoCodec?: string;
  /** The picture's transfer as ffprobe names it: arib-std-b67 is HLG, smpte2084 is PQ. */
  transfer?: string | null;
  audioCodec?: string;
};

/** Where Debian's fonts-inter puts Inter-Bold.otf (E13). */
export const DEBIAN_INTER_DIR = "/usr/share/fonts/opentype/inter";

const SHORT_LIMIT_MS = 20 * 60_000;
const LONGFORM_LIMIT_MS = 90 * 60_000;
const PROBE_LIMIT_MS = 60_000;
const STDERR_LINES = 15;

// ---------------------------------------------------------------------------
// Probe
// ---------------------------------------------------------------------------

type FfprobeStream = {
  codec_type?: string;
  codec_name?: string;
  /** The fourcc, there even when ffmpeg has no decoder for the stream (an iPhone's apac spatial audio, its mebx metadata). */
  codec_tag_string?: string;
  channels?: number;
  /** Left out (or "unknown") when the file doesn't specify one. */
  channel_layout?: string;
  width?: number;
  height?: number;
  sample_aspect_ratio?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  color_transfer?: string;
  color_primaries?: string;
  tags?: Record<string, string>;
  side_data_list?: { rotation?: number | string }[];
  disposition?: { attached_pic?: number };
};
export type FfprobeJson = { streams?: FfprobeStream[]; format?: { duration?: string } };

const ratio = (s: string | undefined): number => {
  const m = /^(-?\d+(?:\.\d+)?)[:/](\d+(?:\.\d+)?)$/.exec(s ?? "");
  if (!m) return Number(s) || 0;
  return Number(m[2]) ? Number(m[1]) / Number(m[2]) : 0;
};

const seconds = (s: string | undefined): number | null => {
  const n = Number(s);
  return s === undefined || s === "N/A" || !Number.isFinite(n) ? null : n;
};

// HDR detection lives in shared/media.ts, shared with normalize (WP 1.3).
export { isHdr };

/** The first audio stream's codec, channels and layout, which choose the stereo step (stereoStep). */
function audioOf(a: FfprobeStream | undefined): Pick<SourceProbe, "audioCodec" | "channels" | "channelLayout"> {
  if (!a) return {};
  const layout = a.channel_layout;
  return {
    audioCodec: a.codec_name ?? a.codec_tag_string ?? "unknown",
    ...(Number.isFinite(Number(a.channels)) ? { channels: Number(a.channels) } : {}),
    channelLayout: layout && layout !== "unknown" ? layout : null,
  };
}

/**
 * The first real video stream as displayed: a quarter-turn rotation (display
 * matrix, or the old rotate tag) swaps width and height, and a non-square
 * pixel aspect stretches the width. The audio fields describe the first
 * audio stream, the one the render plays (an iPhone's spatial audio track
 * comes after it).
 */
export function parseProbe(json: FfprobeJson): SourceProbe & { hdr: boolean } {
  const streams = json.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!v) throw new Error("the source has no video stream");
  const a = streams.find((s) => s.codec_type === "audio");
  let rotation: number | null = null;
  for (const sd of v.side_data_list ?? []) if (sd.rotation !== undefined) rotation = Number(sd.rotation);
  if (rotation === null && v.tags?.rotate !== undefined) rotation = Number(v.tags.rotate);
  const quarterTurn = Math.abs(Math.round((rotation ?? 0) / 90)) % 2 === 1;
  const sar = ratio(v.sample_aspect_ratio) || 1;
  const w = Math.round(Number(v.width ?? 0) * sar);
  const h = Number(v.height ?? 0);
  if (!(w > 0 && h > 0)) throw new Error("the source's video has no size");
  return {
    width: quarterTurn ? h : w,
    height: quarterTurn ? w : h,
    durationSec: seconds(json.format?.duration) ?? seconds(v.duration) ?? 0,
    fps: ratio(v.avg_frame_rate) || ratio(v.r_frame_rate) || FPS,
    hasAudio: a !== undefined,
    hdr: isHdr(v),
    videoCodec: v.codec_name ?? v.codec_tag_string ?? "unknown",
    transfer: v.color_transfer ?? null,
    ...audioOf(a),
  };
}

// ---------------------------------------------------------------------------
// Stereo, from any source
// ---------------------------------------------------------------------------

/** Mono plays on both sides, at full level. */
const DUPLICATE_MONO = "pan=stereo|c0=c0|c1=c0";
/** Channels 0 and 1, by index, whatever the layout says about them. */
const FIRST_TWO = "pan=stereo|c0=c0|c1=c1";
/** A layout ffmpeg can place, downmixed by where each channel sits (the center into both sides). */
const DOWNMIX = "aformat=channel_layouts=stereo";

/**
 * The first step of every input's audio chain, chosen from the probe, so the
 * rest of the chain only ever sees stereo. Mono is duplicated, stereo passes,
 * and more channels with a layout ffmpeg has a name for ("5.1", "quad";
 * names never hold a space) are downmixed. Anything else, a layout the file
 * leaves unspecified or one ffmpeg can't place ("4 channels (FL+FR+FLC+FRC)",
 * "ambisonic 1"), keeps channels 0 and 1. Null when there is nothing to do,
 * or when the probe can't tell the channels (the resampler then converts).
 */
export function stereoStep(probe: Pick<Probe, "channels" | "channelLayout">): string | null {
  const { channels, channelLayout: layout } = probe;
  if (channels === undefined || !(channels > 0)) return null;
  if (channels === 1) return DUPLICATE_MONO;
  if (channels === 2) return layout === "stereo" ? null : FIRST_TWO;
  return layout && !/\s/.test(layout) ? DOWNMIX : FIRST_TWO;
}

// ---------------------------------------------------------------------------
// Filtergraph
// ---------------------------------------------------------------------------

/** fit: the whole picture on a blurred, darker copy of itself. center: a centered crop to the frame's shape. fill: scaled to fit, black bars if the shapes differ. */
export type Framing = "fit" | "center" | "fill";

/** A short's framing: "auto" fills with a portrait source and fits a landscape one. */
export function shortFraming(framing: "auto" | "fit" | "center", probe: Probe): Framing {
  if (framing !== "auto") return framing;
  return probe.height > probe.width ? "fill" : "fit";
}

/** The long-form is 16:9: a landscape source fills it (bars if it isn't 16:9), a portrait one fits on a blurred copy. */
export function longformFraming(probe: Probe): Framing {
  return probe.height > probe.width ? "fit" : "fill";
}

/** [in] to [out] at the output size. Pixels are made square first, so a stretched source frames right. */
export function framingGraph(mode: Framing, size: Size, input: string, output: string): string {
  const { width: W, height: H } = size;
  const square = "scale=w=trunc(iw*sar/2)*2:h=ih,setsar=1";
  if (mode === "fit") {
    // The background is shrunk to a quarter first, where the blur is cheap, then scaled back up.
    const bw = W / 4;
    const bh = H / 4;
    return (
      `${input}${square},split=2[fgin][bgin];` +
      `[bgin]scale=w=${bw}:h=${bh}:force_original_aspect_ratio=increase:flags=bilinear,crop=w=${bw}:h=${bh},` +
      `boxblur=luma_radius=10:luma_power=2,lutyuv=y=val*0.62,scale=w=${W}:h=${H}:flags=bilinear[bg];` +
      `[fgin]scale=w=${W}:h=${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos[fg];` +
      `[bg][fg]overlay=x=(W-w)/2:y=(H-h)/2,setsar=1${output}`
    );
  }
  if (mode === "center") {
    return (
      `${input}${square},crop=w=2*trunc(min(iw\\,ih*${W}/${H})/2):h=2*trunc(min(ih\\,iw*${H}/${W})/2),` +
      `scale=w=${W}:h=${H}:flags=lanczos,setsar=1${output}`
    );
  }
  return (
    `${input}${square},scale=w=${W}:h=${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,` +
    `pad=w=${W}:h=${H}:x=(ow-iw)/2:y=(oh-ih)/2:color=black,setsar=1${output}`
  );
}

/**
 * The size an HDR picture is tone-mapped at: as small as the framing allows
 * without losing detail, since the float math per pixel is the slow part.
 * Null when the source is already no bigger than that.
 */
export function toneMapSize(mode: Framing, probe: Probe, size: Size): Size | null {
  const sx = size.width / probe.width;
  const sy = size.height / probe.height;
  const scale = mode === "center" ? Math.max(sx, sy) : Math.min(sx, sy);
  if (scale >= 1) return null;
  const even = (x: number): number => Math.max(2, 2 * Math.round(x / 2));
  return { width: even(probe.width * scale), height: even(probe.height * scale) };
}

/**
 * HDR (PQ or HLG) to SDR BT.709 with zimg: to linear light, to BT.709
 * primaries, highlights rolled off with mobius (which leaves skin tones and
 * shadows alone, unlike hable, which darkens them), then back to 8-bit 4:2:0.
 */
export function toneMapChain(size: Size | null): string {
  const resize = size ? `w=${size.width}:h=${size.height}:f=spline36:` : "";
  return (
    `zscale=${resize}t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,` +
    "tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
  );
}

/**
 * The tone-map chain an HDR source needs, or null for SDR. Without zscale
 * (ffmpeg built without libzimg) or tonemap it renders untouched, with a
 * warning: washed out, but still a video.
 */
export function toneMapFor(
  probe: SourceProbe,
  filters: ReadonlySet<string>,
  framing: Framing,
  size: Size,
  warn: (message: string) => void = console.warn,
): string | null {
  if (!probe.hdr) return null;
  if (!filters.has("zscale") || !filters.has("tonemap")) {
    warn("ffmpeg has no zscale or tonemap filter, so this HDR source is not tone-mapped and will look washed out.");
    return null;
  }
  return toneMapChain(toneMapSize(framing, probe, size));
}

/** One ffmpeg input: the source seeked to `at` and read for `span` seconds. `keep` are frame ranges on its 30 fps grid. */
export type InputPlan = { at: number; span: number; keep: readonly { from: number; to: number }[] };

/** An input seeked to `at` that keeps `segments` (already on the grid anchored at `at`). */
export function inputPlan(at: number, segments: readonly Segment[]): InputPlan {
  const last = segments.at(-1);
  if (!last) throw new Error("an input needs at least one segment");
  return {
    at,
    // Half a second past the last kept frame, so no read ever comes up short.
    span: last.end - at + 0.5,
    keep: segments.map((s) => ({ from: framesBetween(at, s.start), to: framesBetween(at, s.end) })),
  };
}

export const LOUDNESS_TARGET = "I=-14:TP=-1.5:LRA=11";
const BT709_FRAMES = "color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";
export type LoudnormMeasure = { input_i: number; input_tp: number; input_lra: number; input_thresh: number; target_offset: number };

export type GraphOptions = {
  inputs: readonly InputPlan[];
  hasAudio: boolean;
  /** The source's stereo step (stereoStep), first in every input's audio chain; null when it is stereo already. */
  toStereo: string | null;
  /** An HDR source's tone-map chain, run once on the joined cut, before framing. */
  toneMap: string | null;
  framing: Framing;
  size: Size;
  subtitles: { path: string; fontsDir: string | null } | null;
  /** Pass 2 applies pass 1's measurement; null falls back to one-pass loudnorm. */
  loudnorm: LoudnormMeasure | null;
  /** Pass 1: audio only, ending in loudnorm's JSON report. */
  analyze?: boolean;
};

/** 12 ms at 48 kHz: too short to hear as a fade, long enough that a cut never clicks. */
export const FADE_SAMPLES = 576;

/**
 * Fades on the audio of range `index` of `count`, `samples` long: in after
 * every cut and out before every cut. The very start and end stay as they
 * are. Fades, unlike a crossfade, keep every range its exact length.
 */
export function cutFades(index: number, count: number, samples: number): string {
  const fades: string[] = [];
  if (index > 0) fades.push(`afade=t=in:ss=0:ns=${FADE_SAMPLES}`);
  if (index < count - 1) fades.push(`afade=t=out:ss=${Math.max(0, samples - FADE_SAMPLES)}:ns=${FADE_SAMPLES}`);
  return fades.map((f) => `,${f}`).join("");
}

function loudnormFilter(o: GraphOptions): string {
  if (o.analyze) return `loudnorm=${LOUDNESS_TARGET}:print_format=json`;
  const m = o.loudnorm;
  if (!m) return `loudnorm=${LOUDNESS_TARGET}`;
  return (
    `loudnorm=${LOUDNESS_TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
    `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
  );
}

/**
 * Where the audio ends: 48 kHz stereo, said outright. ffmpeg 5.1 works out a
 * link's channel layout from its neighbors in one sweep over the graph, and
 * the converter it adds in front of loudnorm comes last in that sweep, so the
 * link after loudnorm's resample was never settled: pass 1 stopped with
 * "Cannot select channel layout" on every source with sound. 7.1 sweeps until
 * nothing changes.
 */
const AUDIO_OUT = `aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo`;

/**
 * The -filter_complex graph. Each input is made constant 30 fps on a grid
 * anchored at its seek point and 48 kHz stereo from sample 0 (by channel
 * index first, see stereoStep), so a range of frames and its range of samples
 * (1600 per frame) are cut exactly alike. tpad and apad make both streams
 * endless, so the last range never runs short. Each range's audio fades for
 * 12 ms at every cut, and the ranges join with concat; then tone-mapping,
 * framing, captions, and the loudness pass. The picture is the first video
 * stream that isn't cover art (V), the one the probe describes.
 */
export function buildGraph(o: GraphOptions): string {
  const parts: string[] = [];
  const pairs: string[] = [];
  const count = o.inputs.reduce((n, input) => n + input.keep.length, 0);
  let next = 0;
  o.inputs.forEach((input, i) => {
    const ids = input.keep.map((_, k) => next + k);
    next += ids.length;
    // One range takes the stream as it is; several share it through split.
    const fan = (label: string, split: string): string =>
      ids.length === 1 ? `[${label}${ids[0]}]` : `,${split}=${ids.length}${ids.map((id) => `[${label}${id}]`).join("")}`;
    if (!o.analyze) {
      const pixels = o.toneMap ? "" : ",format=yuv420p";
      parts.push(`[${i}:V:0]fps=${FPS}:start_time=0,tpad=stop=-1:stop_mode=clone${pixels}${fan("s", "split")}`);
    }
    if (o.hasAudio) {
      const stereo = o.toStereo ? `${o.toStereo},` : "";
      parts.push(
        `[${i}:a:0]${stereo}aresample=${SAMPLE_RATE}:async=1:first_pts=0,` +
          `aformat=sample_fmts=fltp:sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,apad${fan("t", "asplit")}`,
      );
    }
    input.keep.forEach((k, n) => {
      const id = ids[n] as number;
      const samples = framesToSamples(k.to - k.from);
      if (!o.analyze) parts.push(`[s${id}]trim=start_frame=${k.from}:end_frame=${k.to},setpts=PTS-STARTPTS[v${id}]`);
      parts.push(
        o.hasAudio
          ? `[t${id}]atrim=start_sample=${framesToSamples(k.from)}:end_sample=${framesToSamples(k.to)},asetpts=PTS-STARTPTS` +
              `${cutFades(id, count, samples)}[a${id}]`
          : // A source with no audio gets silence, so every output has an AAC track.
            `anullsrc=r=${SAMPLE_RATE}:cl=stereo,atrim=end_sample=${samples}[a${id}]`,
      );
      pairs.push(o.analyze ? `[a${id}]` : `[v${id}][a${id}]`);
    });
  });
  if (next === 0) throw new Error("nothing to render: no ranges kept");
  if (next === 1) {
    if (!o.analyze) parts.push("[v0]null[vcat]");
    parts.push("[a0]anull[acat]");
  } else {
    parts.push(`${pairs.join("")}concat=n=${next}:v=${o.analyze ? 0 : 1}:a=1${o.analyze ? "" : "[vcat]"}[acat]`);
  }
  if (!o.analyze) {
    parts.push(framingGraph(o.framing, o.size, o.toneMap ? `[vcat]${o.toneMap},` : "[vcat]", "[vfr]"));
    const fonts = o.subtitles?.fontsDir ? `:fontsdir=${filterPath(o.subtitles.fontsDir)}` : "";
    const subtitles = o.subtitles ? `ass=filename=${filterPath(o.subtitles.path)}${fonts},` : "";
    // Newer ffmpeg tags the file from the frames, 5.1 from the encoder options: set both.
    parts.push(`[vfr]${subtitles}setparams=${BT709_FRAMES}[vout]`);
  }
  // loudnorm works at 192 kHz inside; the resample brings it back to 48 kHz.
  parts.push(o.hasAudio ? `[acat]${loudnormFilter(o)},aresample=${SAMPLE_RATE},${AUDIO_OUT}[aout]` : "[acat]anull[aout]");
  return parts.join(";");
}

/** One master for TikTok, Reels and Shorts (E2), and the same settings for the long-form. Tagged BT.709. */
export const ENCODE_ARGS: readonly string[] = [
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", String(FPS),
  "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
  "-c:a", "aac", "-b:a", "160k", "-ar", String(SAMPLE_RATE), "-ac", "2",
  "-movflags", "+faststart", "-map_metadata", "-1", "-map_chapters", "-1",
];

/**
 * The ffmpeg argv for one pass. With no output it is pass 1: the audio is
 * measured and thrown away. The graph picks the streams it plays (V:0 and
 * a:0); -dn and -sn before each -i drop the data and subtitle streams (an
 * iPhone's mebx metadata tracks) as the file is opened.
 */
export function ffmpegArgs(source: string, o: GraphOptions, out: string | null): string[] {
  const args = ["-hide_banner", "-nostdin", "-nostats", "-y"];
  // -ss before -i seeks the input, so a clip at minute 25 never decodes minutes 0 to 25.
  for (const input of o.inputs) args.push("-dn", "-sn", "-ss", input.at.toFixed(6), "-t", input.span.toFixed(6), "-i", source);
  const graph = buildGraph({ ...o, analyze: out === null });
  if (out === null) return [...args, "-filter_complex", graph, "-map", "[aout]", "-f", "null", "-"];
  return [...args, "-filter_complex", graph, "-map", "[vout]", "-map", "[aout]", ...ENCODE_ARGS, out];
}

/** loudnorm's pass-1 report, or null when it can't be used (silence measures -inf), so pass 2 goes one-pass. */
export function parseLoudnorm(stderr: string): LoudnormMeasure | null {
  const at = stderr.lastIndexOf('"input_i"');
  if (at < 0) return null;
  const open = stderr.lastIndexOf("{", at);
  const close = stderr.indexOf("}", at);
  if (open < 0 || close < 0) return null;
  let j: Record<string, string>;
  try {
    j = JSON.parse(stderr.slice(open, close + 1)) as Record<string, string>;
  } catch {
    return null;
  }
  const m: LoudnormMeasure = {
    input_i: Number(j.input_i),
    input_tp: Number(j.input_tp),
    input_lra: Number(j.input_lra),
    input_thresh: Number(j.input_thresh),
    target_offset: Number(j.target_offset),
  };
  return Object.values(m).every(Number.isFinite) ? m : null;
}

/**
 * Each font libass picked, once, from ffmpeg's log at its default level:
 * "fontselect: (Inter, 700, 0) -> /usr/share/fonts/opentype/inter/Inter-Bold.otf, 0, Inter-Bold".
 * The last field is the font's PostScript name.
 */
export function fontsSelected(stderr: string): string[] {
  const names = [...stderr.matchAll(/fontselect: \(.*?\) -> .*, \d+, (\S+)\s*$/gm)].map((m) => m[1] as string);
  return [...new Set(names)];
}

/** The last lines of ffmpeg's stderr: enough to see why it failed. */
export function stderrTail(stderr: string, lines = STDERR_LINES): string {
  return stderr
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean)
    .slice(-lines)
    .join("\n");
}

// ---------------------------------------------------------------------------
// Failures, as Rye reads them
// ---------------------------------------------------------------------------

const HDR_NAMES: Readonly<Record<string, string>> = { "arib-std-b67": "HLG", smpte2084: "PQ" };

/**
 * The source in one line, "Source: hevc 1080x1920 HDR (HLG), aac 2 ch
 * stereo": the video codec, the size as displayed, HDR or not, then the
 * audio's codec, channels and layout.
 */
export function sourceSummary(p: SourceProbe): string {
  const kind = HDR_NAMES[p.transfer ?? ""];
  const picture = `${p.videoCodec ?? "video"} ${p.width}x${p.height} ${p.hdr ? `HDR${kind ? ` (${kind})` : ""}` : "SDR"}`;
  const sound = p.hasAudio ? `${p.audioCodec ?? "audio"} ${p.channels ?? "?"} ch ${p.channelLayout ?? "unknown layout"}` : "no audio";
  return `Source: ${picture}, ${sound}`;
}

/** ffmpeg's dump of the files it opened: the indented lines, and the "Input #0" and "Stream mapping:" headings. */
const DUMP_LINE = /^(\s|(Input|Output) #\d|Stream mapping:)/;
/** "[Parsed_aresample_7 @ 0x55cd0dae8100]": the address says nothing to Rye. */
const LOG_ADDRESS = /\[([^\]@]+?) @ (?:0x)?[0-9a-f]+\]/gi;

/**
 * A failed render's error as Rye reads it, cut to 300 characters in
 * Telegram: the source in one line, then why ffmpeg stopped, without its
 * dump of the file (the first line already says what is in it). An abort
 * passes through as it is.
 */
export function renderFailure(err: unknown, probe: SourceProbe): Error {
  if (err instanceof Error && err.name === "AbortError") return err;
  const [first = "", ...rest] = (err instanceof Error ? err.message : String(err)).split("\n");
  const reason = rest.filter((l) => !DUMP_LINE.test(l)).map((l) => l.replace(LOG_ADDRESS, "[$1]"));
  return new Error([sourceSummary(probe), first, ...reason].join("\n"), { cause: err });
}

// ---------------------------------------------------------------------------
// Processes
// ---------------------------------------------------------------------------

export type RunLimits = {
  signal?: AbortSignal;
  /** Epoch ms after which the process is killed. */
  deadline: number;
  /** For the timeout message, such as "20-minute". */
  limit: string;
};

/** How the renderer runs ffmpeg and ffprobe: runProcess, or a fake in the tests. */
export type Runner = (cmd: string, args: readonly string[], limits: RunLimits) => Promise<{ stdout: string; stderr: string }>;

/**
 * Runs a binary with an argv array (never a shell) and resolves with its
 * output. The signal or the deadline kills it with SIGKILL, and the promise
 * rejects once it is gone, so its files can be deleted. Every failure carries
 * the last 15 lines of stderr.
 */
export function runProcess(cmd: string, args: readonly string[], limits: RunLimits): Promise<{ stdout: string; stderr: string }> {
  const { signal } = limits;
  const name = cmd.split(/[\\/]/).pop() ?? cmd;
  if (signal?.aborted) return Promise.reject(abortError(`${name} was aborted before it started`, signal));
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const out: Buffer[] = [];
    // Only the tail is kept: a long render can log a lot.
    let err = "";
    let why: "aborted" | "timed out" | null = null;
    let settled = false;
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => {
      err = (err + d.toString("utf8")).slice(-64 * 1024);
    });
    const kill = (reason: "aborted" | "timed out"): void => {
      why ??= reason;
      child.kill("SIGKILL");
    };
    const onAbort = (): void => kill("aborted");
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => kill("timed out"), Math.max(0, limits.deadline - Date.now()));
    const finish = (fail: Error | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (fail) reject(fail);
      else resolve({ stdout: Buffer.concat(out).toString("utf8"), stderr: err });
    };
    child.on("error", (e) => finish(new Error(`${name} could not run: ${e.message}`)));
    child.on("close", (code, sig) => {
      const tail = stderrTail(err);
      const detail = tail ? `\n${tail}` : "";
      if (why === "aborted") finish(abortError(`${name} was aborted${detail}`, signal));
      else if (why === "timed out") finish(new Error(`${name} ran past the ${limits.limit} limit and was killed${detail}`));
      else if (code !== 0) finish(new Error(`${name} exited with ${code === null ? `signal ${sig}` : `code ${code}`}${detail}`));
      else finish(null);
    });
  });
}

function abortError(message: string, signal: AbortSignal | undefined): Error {
  const e = new Error(message, { cause: signal?.reason });
  e.name = "AbortError";
  return e;
}

/** The filters this ffmpeg build has, read once per process. */
const filterSets = new Map<string, Promise<Set<string>>>();
export function ffmpegFilters(ffmpeg: string): Promise<Set<string>> {
  let found = filterSets.get(ffmpeg);
  if (!found) {
    found = runProcess(ffmpeg, ["-hide_banner", "-filters"], { deadline: Date.now() + PROBE_LIMIT_MS, limit: "1-minute" }).then(
      ({ stdout }) => {
        const names = new Set<string>();
        for (const line of stdout.split(/\r?\n/)) {
          const m = /^\s*[A-Z.|]{2,3}\s+(\S+)\s+\S+->\S+/.exec(line);
          if (m?.[1]) names.add(m[1]);
        }
        return names;
      },
    );
    // A failed read is retried next time instead of sticking.
    found.catch(() => filterSets.delete(ffmpeg));
    filterSets.set(ffmpeg, found);
  }
  return found;
}

// ---------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------

type Job = { signal?: AbortSignal; deadline: number; limit: string };

export class FfmpegRenderer implements Renderer {
  private readonly ffmpeg: string;
  private readonly ffprobe: string;
  private readonly fontsDir: string | null;
  private readonly shortLimitMs: number;
  private readonly longformLimitMs: number;
  private readonly run: Runner;
  private readonly warn: (message: string) => void;

  constructor(opts: FfmpegOptions = {}) {
    this.ffmpeg = opts.ffmpeg ?? "ffmpeg";
    this.ffprobe = opts.ffprobe ?? "ffprobe";
    this.fontsDir = opts.fontsDir !== undefined ? opts.fontsDir : existsSync(DEBIAN_INTER_DIR) ? DEBIAN_INTER_DIR : null;
    this.shortLimitMs = opts.shortTimeoutMs ?? SHORT_LIMIT_MS;
    this.longformLimitMs = opts.longformTimeoutMs ?? LONGFORM_LIMIT_MS;
    this.run = opts.run ?? runProcess;
    this.warn = opts.warn ?? console.warn;
  }

  async probe(source: string, signal?: AbortSignal): Promise<SourceProbe> {
    const job = { signal, deadline: Date.now() + PROBE_LIMIT_MS, limit: "1-minute" };
    const { stdout } = await this.run(this.ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", source], job);
    return parseProbe(JSON.parse(stdout) as FfprobeJson);
  }

  async renderShort(req: ShortRequest): Promise<Rendered> {
    const job = this.job(req.signal, this.shortLimitMs);
    const probe = await this.sourceProbe(req.source, req.probe, job);
    const start = Math.max(0, req.start);
    const end = probe.durationSec > 0 ? Math.min(req.end, probe.durationSec) : req.end;
    const segments = keepSegments(req.words, start, end, req.edit);
    const ass = buildAss(retime(req.words, segments), {
      captions: req.edit.captions,
      position: req.edit.caption_position,
      duration: totalDuration(segments),
      hook: req.hook,
    });
    const framing = shortFraming(req.edit.framing, probe);
    const assPath = `${req.out}.ass`;
    try {
      if (ass) await writeFile(assPath, ass, "utf8");
      const graph: GraphOptions = {
        inputs: [inputPlan(start, segments)],
        hasAudio: probe.hasAudio,
        toStereo: stereoStep(probe),
        toneMap: await this.toneMap(probe, framing, SHORT_SIZE),
        framing,
        size: SHORT_SIZE,
        subtitles: ass ? { path: assPath, fontsDir: this.fontsDir } : null,
        loudnorm: null,
      };
      const log = await this.encode(req.source, probe, graph, req.out, job);
      return { ...(await this.describe(req.out, job)), fonts: fontsSelected(log) };
    } catch (err) {
      await rm(req.out, { force: true });
      throw renderFailure(err, probe);
    } finally {
      await rm(assPath, { force: true });
    }
  }

  async renderLongform(req: LongformRequest): Promise<Rendered & { srtPath: string }> {
    const job = this.job(req.signal, this.longformLimitMs);
    const probe = await this.sourceProbe(req.source, req.probe, job);
    const groups = longformInputs(gridSegments(req.segments, probe.durationSec));
    const segments = groups.flatMap((g) => g.segments);
    if (segments.length === 0) throw new Error("the long-form has no segments inside the recording");
    try {
      // Captions go next to the video for YouTube, never burned in.
      await writeFile(req.srtOut, buildSrt(retime(req.words, segments)), "utf8");
      const framing = longformFraming(probe);
      const graph: GraphOptions = {
        inputs: groups.map((g) => inputPlan(g.at, g.segments)),
        hasAudio: probe.hasAudio,
        toStereo: stereoStep(probe),
        toneMap: await this.toneMap(probe, framing, LONGFORM_SIZE),
        framing,
        size: LONGFORM_SIZE,
        subtitles: null,
        loudnorm: null,
      };
      await this.encode(req.source, probe, graph, req.out, job);
      return { ...(await this.describe(req.out, job)), srtPath: req.srtOut };
    } catch (err) {
      await rm(req.out, { force: true });
      await rm(req.srtOut, { force: true });
      throw renderFailure(err, probe);
    }
  }

  private job(signal: AbortSignal | undefined, limitMs: number): Job {
    const limit = limitMs % 60_000 === 0 ? `${limitMs / 60_000}-minute` : `${limitMs / 1000}-second`;
    return { signal, deadline: Date.now() + limitMs, limit };
  }

  /** The request's probe when it came from probe() here; anything else is read again, since HDR and the audio's channels change the render. */
  private async sourceProbe(source: string, given: Probe, job: Job): Promise<SourceProbe> {
    const ours = (given as SourceProbe).hdr !== undefined && (!given.hasAudio || given.channels !== undefined);
    return ours ? given : this.probe(source, job.signal);
  }

  private async toneMap(probe: SourceProbe, framing: Framing, size: Size): Promise<string | null> {
    // Only an HDR source needs the filter list, so SDR renders never pay for the lookup.
    return probe.hdr ? toneMapFor(probe, await ffmpegFilters(this.ffmpeg), framing, size, this.warn) : null;
  }

  /**
   * Pass 1 measures the kept audio's loudness, pass 2 renders with it. A
   * silent source skips pass 1. A pass 1 that fails costs only the linear
   * normalization: pass 2 normalizes in one pass instead, and the log says
   * why. An abort or the time limit still stops the render. Returns pass 2's
   * log.
   */
  private async encode(source: string, probe: SourceProbe, graph: GraphOptions, out: string, job: Job): Promise<string> {
    let loudnorm: LoudnormMeasure | null = null;
    if (graph.hasAudio) {
      try {
        loudnorm = parseLoudnorm((await this.run(this.ffmpeg, ffmpegArgs(source, graph, null), job)).stderr);
      } catch (err) {
        if (job.signal?.aborted || Date.now() >= job.deadline) throw err;
        this.warn(`The loudness pass failed, so ${path.basename(out)} is normalized in one pass.\n${renderFailure(err, probe).message}`);
      }
    }
    return (await this.run(this.ffmpeg, ffmpegArgs(source, { ...graph, loudnorm }, out), job)).stderr;
  }

  /** The finished file as it really is: duration and size from ffprobe, bytes from the file system. */
  private async describe(out: string, job: Job): Promise<Rendered> {
    const { stdout } = await this.run(this.ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", out], job);
    const p = parseProbe(JSON.parse(stdout) as FfprobeJson);
    return { path: out, durationSec: p.durationSec, width: p.width, height: p.height, bytes: (await stat(out)).size };
  }
}

// ffmpeg notes. The image runs Debian trixie's 7:7.1.x; everything also runs
// on bookworm's 7:5.1.x (both built with libx264, libass, libfontconfig and
// libzimg). The argv uses only: input -dn, -sn, -ss and -t, -filter_complex
// with the stream specifiers V:0 and a:0, fps(start_time), tpad(stop=-1,
// stop_mode), format, split, trim(start_frame, end_frame), setpts,
// pan(c0, c1 by index), aresample(async, first_pts), aformat, apad, asplit,
// atrim(start_sample, end_sample), asetpts, afade(ss, ns), anullsrc, concat,
// null, anull, scale(force_original_aspect_ratio, force_divisible_by), crop,
// boxblur, lutyuv, overlay, pad, setsar, setparams(color_primaries,
// color_trc, colorspace, range), ass(fontsdir), loudnorm(measured_*, linear,
// print_format), zscale(t, p, m, r, npl, w, h, f), tonemap(mobius, desat);
// and -color_primaries, -color_trc, -colorspace, -color_range on the encoder.
// All exist in 5.1 (tpad, setparams, pan, the input -dn and -sn, and the V
// specifier checked against the release/5.1 sources: tpad never counts
// stop=-1 down, so it pads for good). 5.1 tags the file from those encoder
// options; newer ffmpeg tags it from the frames, hence setparams too.
// Negotiation: 5.1's avfiltergraph.c settles a link's channel layout in one
// sweep in filter order, and the converters it inserts go last, so a filter
// after an auto-inserted converter (loudnorm's resample) can be left with
// none. So every aresample here is followed by an aformat that names stereo
// (AUDIO_OUT at the end), and pan names its own. 7.1 sweeps until nothing
// changes. Deliberately not used: -fps_mode, -display_rotation, the
// aresample ochl option, and the "-/filter_complex" file syntax.
//
// M1 1.3 (normalize, analyze, sync, enhance: stations/09-normalize and
// stations/13-enhance) adds, all in 5.1: highpass(f, poles), lowpass(f),
// equalizer(f, t=q, w, g), deesser(i, m, f), acompressor(threshold, ratio,
// attack, release, knee, makeup), alimiter(limit), afftdn(nr, nf), amerge,
// volume, asetnsamples(n), ebur128(metadata), ametadata(mode=print, key,
// file), silencedetect(noise, d), select with the scene score, metadata
// (mode=print, file), anullsrc(r, cl) with -t, colorchannelmixer (all
// sixteen coefficients, on rgba so the alpha column carries the offset),
// normalize(smoothing, independence, strength), hqdn3d, tile, vidstabdetect
// (shakiness, accuracy, result) and vidstabtransform (input, smoothing,
// optzoom, interpol), scale flags lanczos and area, and the encoder options
// -g, -keyint_min, -sc_threshold. Deliberately not used: vidstabdetect's
// fileformat (newer than 5.1, so analyze measures shake itself by phase
// correlation), colorcorrect's analyze modes and grayworld (5.0, but a
// null-pointer fix landed in 2026; white balance is our own gray world),
// adynamicequalizer and dialoguenhance (changed or added after 5.1),
// libplacebo, and the metadata filter's direct option.
//
// M1 1.5 (the render station, stations/14-render) adds, all in 5.1:
// sendcmd(f) driving crop's x and y commands (never w or h: a size change
// starts a new picture span), crop(exact), setpts with N and TB (the overlay
// window's setpts=(N+start)/(fps*TB) and the output's setpts=N/(fps*TB): the
// frame-exact form spike S1 needed), overlay(eof_action=pass, format=auto),
// format=yuva444p, curves(r, g, b), noise(alls, allf=t, all_seed),
// extractplanes, select with n, tile, fps=1/N, volume in dB, the concat
// demuxer (ffconcat with duration), the ffv1 encoder (level 3, yuva444p),
// pcm_s24le, and the encoder options -profile:v, -flags +cgop, -threads,
// -frames:v, -fflags +bitexact, -flags:v and -flags:a +bitexact.
// Deliberately not used, again: -fps_mode. S1 passed -fps_mode passthrough
// with setpts; here exact timestamps out of the graph keep every frame
// without it, and every render counts its frames against the plan.
// M1 1.8 (technical QC: stations/15-qc/technical.ts) adds, all in 5.1:
// blackdetect(d, pix_th), freezedetect(n, d), ebur128(peak=true, its summary
// read from the end of stderr), silencedetect(n, d), and format=gray and
// bgr24 decodes through MediaTools.frames. QC never encodes. Its test
// fixtures (tests/integration/qc.test.ts) also use tpad(stop_mode=clone,
// stop_duration), geq, noise(alls, allf), anoisesrc(seed), adelay and
// volume with eval=frame, all in 5.1.
// Upgrades v2 item 6 (music beds: stations/14-render/mix.ts) adds, all in 5.1:
// the input option -stream_loop -1 (3.0) with -t, asplit, sidechaincompress
// (threshold, ratio, attack, release, knee; 2.8; it works in doubles, so an
// aformat naming stereo follows it), and amix(inputs, duration=first,
// dropout_transition) to sum the voice and the ducked bed. Deliberately not
// used: amerge for that sum (it ends when either input ends and drops what it
// holds, so the mix came out short at random), amix's weights and normalize,
// and sidechaincompress's mode, mix and level_sc. The integration test
// (tests/integration/render-bed.test.ts) makes its bed with sine (5.1).

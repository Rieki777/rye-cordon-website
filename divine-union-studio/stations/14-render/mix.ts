// The audio mix and master (WP 1.5). Per segment, the voice comes from the
// enhanced voice window (1.3) or, where there is none, the source's 48 kHz
// FLAC (normalize), read from the audio_from source at the times its sync
// offset and drift give. Each segment is leveled to the same loudness, cut
// to exactly its picture's samples, faded at every join (the EDL's 12 to 40
// ms), joined, then mastered in two passes of loudnorm (linear) to the
// variant's profile target. The output is a WAV the encode maps beside the
// picture. Filters, all in 5.1: aresample(async, first_pts), aformat, apad,
// atrim(end_sample), asetpts, concat, volume, afade(ss, ns), anullsrc,
// loudnorm(measured_*, linear, print_format), alimiter(limit, level, attack,
// release): the true-peak limiter after the master pass, at 192 kHz.
import { parseLoudnorm, type LoudnormMeasure } from "../04-cut/ffmpeg.ts";
import type { MediaTools } from "../09-normalize/tools.ts";

export const RATE = 48_000;
/** Every segment is leveled to this before the master pass. */
export const LEVEL_LUFS = -20;
/** The most a segment is moved by leveling. */
export const MAX_LEVEL_DB = 12;
export const MIN_FADE_MS = 12;
export const MAX_FADE_MS = 40;
/** The most silence a voice span is padded with at its end (a file a few ms short). A longer shortfall fails the mix. */
export const PAD_SAMPLES = 2400;
/** The master's limiter runs at this rate, so it limits the true peak (between samples), not just the samples. */
export const OVERSAMPLE = 192_000;
/** The limiter sits this far under the profile's true-peak target: room for the AAC encode's overshoot. */
export const TRUE_PEAK_MARGIN_DB = 0.5;

/** One stretch of a file that plays in a segment: `seek` seconds into it, for `dur` seconds. An empty input is silence. */
export type AudioSpan = { input: string; seek: number; dur: number };
export type MixSegment = { id: string; spans: AudioSpan[]; samples: number; fadeMs: number };
export type SyncedSource = { offset_sec: number; drift_ppm: number };

/** A time in one synced source as the same instant in another (tSource = tReference * (1 + drift) + offset). */
export function mapSourceTime(t: number, from: SyncedSource, to: SyncedSource): number {
  const ref = (t - from.offset_sec) / (1 + from.drift_ppm / 1e6);
  return ref * (1 + to.drift_ppm / 1e6) + to.offset_sec;
}

/** Samples for a number of frames at fps. */
export const samplesOf = (frames: number, fps: number): number => Math.round((frames * RATE) / fps);

/** A segment's leveling gain from its measured loudness: none for silence. */
export function levelGain(measured: number | null, target = LEVEL_LUFS): number {
  if (measured === null || !Number.isFinite(measured) || measured < -60) return 0;
  return Math.max(-MAX_LEVEL_DB, Math.min(MAX_LEVEL_DB, target - measured));
}

const fadeSamples = (ms: number): number => Math.round((Math.max(MIN_FADE_MS, Math.min(MAX_FADE_MS, ms)) * RATE) / 1000);
const AUDIO_OUT = `aformat=sample_rates=${RATE}:channel_layouts=stereo`;

export type MixGraph = { inputs: AudioSpan[]; graph: string };

/**
 * The graph over every segment's spans. gains: dB per segment (leveling).
 * target: the master's loudnorm (measure pass when `measure` is true).
 */
export function mixGraph(segments: readonly MixSegment[], o: { gains: readonly number[]; target: { lufs: number; truePeakDb: number }; measured: LoudnormMeasure | null; measure: boolean }): MixGraph {
  const inputs: AudioSpan[] = [];
  const parts: string[] = [];
  const outs: string[] = [];
  segments.forEach((s, i) => {
    const labels: string[] = [];
    let left = s.samples;
    s.spans.forEach((span, k) => {
      const n = k === s.spans.length - 1 ? left : Math.min(left, Math.round(span.dur * RATE));
      left -= n;
      const label = `s${i}_${k}`;
      labels.push(`[${label}]`);
      if (!span.input) {
        // Silence: the voice's source had not started recording yet.
        parts.push(`anullsrc=r=${RATE}:cl=stereo,atrim=end_sample=${n},asetpts=PTS-STARTPTS[${label}]`);
        return;
      }
      const idx = inputs.length;
      inputs.push(span);
      parts.push(
        `[${idx}:a:0]aresample=${RATE}:async=1:first_pts=0,aformat=sample_fmts=fltp:sample_rates=${RATE}:channel_layouts=stereo,apad=pad_len=${PAD_SAMPLES},atrim=end_sample=${n},asetpts=PTS-STARTPTS[${label}]`,
      );
    });
    if (!labels.length) {
      parts.push(`anullsrc=r=${RATE}:cl=stereo,atrim=end_sample=${s.samples},asetpts=PTS-STARTPTS[s${i}_0]`);
      labels.push(`[s${i}_0]`);
    }
    const join = labels.length > 1 ? `${labels.join("")}concat=n=${labels.length}:v=0:a=1,` : `${labels[0]}`;
    const fades: string[] = [];
    const f = fadeSamples(s.fadeMs);
    if (i > 0) fades.push(`afade=t=in:ss=0:ns=${f}`);
    if (i < segments.length - 1) fades.push(`afade=t=out:ss=${Math.max(0, s.samples - f)}:ns=${f}`);
    const gain = o.gains[i] ?? 0;
    const chain = [`volume=${gain.toFixed(2)}dB`, ...fades].join(",");
    parts.push(labels.length > 1 ? `${join}${chain}[a${i}]` : `${join}${chain}[a${i}]`);
    outs.push(`[a${i}]`);
  });
  parts.push(outs.length > 1 ? `${outs.join("")}concat=n=${outs.length}:v=0:a=1[acat]` : `${outs[0]}anull[acat]`);
  const t = `I=${o.target.lufs}:TP=${o.target.truePeakDb}:LRA=11`;
  const m = o.measured;
  const loud = o.measure
    ? `loudnorm=${t}:print_format=json`
    : m
      ? `loudnorm=${t}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
      : `loudnorm=${t}`;
  // QA M7: loudnorm's linear pass doesn't hold the ceiling, and the AAC encode adds a little: a limiter
  // at 4x (so it sees the peaks between samples) holds the master TRUE_PEAK_MARGIN_DB under the target.
  const limiter = o.measure ? "" : `,aresample=${OVERSAMPLE},alimiter=limit=${(o.target.truePeakDb - TRUE_PEAK_MARGIN_DB).toFixed(1)}dB:level=disabled:attack=1:release=50`;
  parts.push(`[acat]${loud}${limiter},aresample=${RATE},${AUDIO_OUT}[aout]`);
  return { inputs, graph: parts.join(";") };
}

const inputArgs = (inputs: readonly AudioSpan[]): string[] =>
  inputs.flatMap((s) => ["-dn", "-sn", "-vn", "-ss", s.seek.toFixed(6), "-t", (s.dur + 0.25).toFixed(6), "-i", s.input]);

export type MixResult = { path: string; loudness: { i: number; tp: number; lra: number } | null; gains: number[] };

/** Measures each segment, levels, masters in two passes, and writes `out` (24-bit WAV, 48 kHz stereo). */
export async function mixAudio(
  tools: MediaTools,
  segments: readonly MixSegment[],
  target: { lufs: number; truePeakDb: number },
  out: string,
  opts: { signal?: AbortSignal; limitMs?: number; levelLufs?: number } = {},
): Promise<MixResult> {
  const run = (args: string[]) => tools.ffmpeg(args, { signal: opts.signal, limitMs: opts.limitMs });
  // Leveling: each segment's loudness on its own.
  const gains: number[] = [];
  for (const s of segments) {
    if (!s.spans.length) {
      gains.push(0);
      continue;
    }
    const g = mixGraph([{ ...s, fadeMs: MIN_FADE_MS }], { gains: [0], target, measured: null, measure: true });
    const m = parseLoudnorm(await run([...inputArgs(g.inputs), "-filter_complex", g.graph, "-map", "[aout]", "-f", "null", "-"]));
    gains.push(levelGain(m?.input_i ?? null, opts.levelLufs ?? LEVEL_LUFS));
  }
  const pass1 = mixGraph(segments, { gains, target, measured: null, measure: true });
  const measured = parseLoudnorm(await run([...inputArgs(pass1.inputs), "-filter_complex", pass1.graph, "-map", "[aout]", "-f", "null", "-"]));
  const pass2 = mixGraph(segments, { gains, target, measured, measure: false });
  await run([...inputArgs(pass2.inputs), "-filter_complex", pass2.graph, "-map", "[aout]", "-c:a", "pcm_s24le", "-ar", String(RATE), "-ac", "2", "-fflags", "+bitexact", "-flags:a", "+bitexact", out]);
  // Every sample is there, or the mix fails: a voice file read short must never become silence.
  const want = segments.reduce((n, s) => n + s.samples, 0);
  const got = Math.round((await tools.audioInfo(out, opts.signal)).durationSec * RATE);
  if (Math.abs(got - want) > RATE / 1000) throw new Error(`the mix has ${got} samples, the plan ${want}: a voice input read short`);
  return { path: out, loudness: await measureLoudness(tools, out, target, opts), gains };
}

/** Integrated loudness, true peak and range of a finished file's audio. */
export async function measureLoudness(tools: MediaTools, file: string, target: { lufs: number; truePeakDb: number }, opts: { signal?: AbortSignal } = {}): Promise<{ i: number; tp: number; lra: number } | null> {
  const m = parseLoudnorm(
    await tools.ffmpeg(["-dn", "-sn", "-vn", "-i", file, "-af", `loudnorm=I=${target.lufs}:TP=${target.truePeakDb}:LRA=11:print_format=json`, "-f", "null", "-"], { signal: opts.signal }),
  );
  return m ? { i: m.input_i, tp: m.input_tp, lra: m.input_lra } : null;
}

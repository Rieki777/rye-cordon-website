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
//
// The music bed (upgrades v2 item 6), when the plan has one: read with the
// input option -stream_loop -1 (so a 60 s bed under a 2 min piece loops),
// trimmed to the piece's samples, set to the voice's leveled loudness plus
// the kit's bed_db, faded in and out, ducked under the voice with
// sidechaincompress keyed on the joined voice (asplit), and summed with it by
// amix(inputs, duration=first, dropout_transition), before the same two-pass
// loudnorm. amix halves both inputs alike; the loudnorm master puts the level
// back, so only the bed's place under the voice matters. All in 5.1:
// -stream_loop (3.0), asplit, sidechaincompress(threshold, ratio, attack,
// release, knee; 2.8), amix with those three options (1.0). sidechaincompress
// works in doubles, so an aformat naming stereo follows it (the negotiation
// note in stations/04-cut/ffmpeg.ts). Deliberately not used: amerge for the
// sum (it ends the moment either input ends, dropping what it holds, so the
// mix came out short at random), amix's weights and normalize, and
// sidechaincompress's newer options (mode, mix, level_sc).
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

/** One stretch of a file that plays in a segment: `seek` seconds into it, for `dur` seconds. An empty input is silence. loop: read over and over (the bed). */
export type AudioSpan = { input: string; seek: number; dur: number; loop?: boolean };

/** The bed in the graph: its file, and the gain that sets it under the voice. */
export type GraphBed = { input: string; gainDb: number };
/** The bed as the render hands it over: its file, the kit's level under the voice, and its measured loudness (null: measured here). */
export type MixBed = { input: string; db: number; loudnessLufs: number | null };

/** The longest the bed fades in and out at the piece's ends (each at most a quarter of the piece). */
export const BED_FADE_IN_SEC = 1;
export const BED_FADE_OUT_SEC = 1.5;
/** How far the bed's gain may move it from its file's own level. */
export const MAX_BED_GAIN_DB = 30;
/**
 * The ducking: speech in the leveled voice (about -23 dBFS RMS at -20 LUFS)
 * sits well over the threshold (-34 dBFS), so at 4:1 the bed drops about 8 dB
 * under each line and comes back over 350 ms in the pauses.
 */
export const DUCK = { threshold: 0.02, ratio: 4, attackMs: 20, releaseMs: 350, knee: 4 } as const;

/** The bed's gain: from its loudness to the voice's leveled loudness plus bed_db (a negative number: under the voice). */
export function bedGain(bedLufs: number | null, bedDb: number, levelLufs = LEVEL_LUFS): number {
  if (bedLufs === null || !Number.isFinite(bedLufs) || bedLufs < -70) return 0;
  return Math.max(-MAX_BED_GAIN_DB, Math.min(MAX_BED_GAIN_DB, levelLufs + bedDb - bedLufs));
}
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
export function mixGraph(segments: readonly MixSegment[], o: { gains: readonly number[]; target: { lufs: number; truePeakDb: number }; measured: LoudnormMeasure | null; measure: boolean; bed?: GraphBed | null }): MixGraph {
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
  let voice = "[acat]";
  if (o.bed) {
    // The bed: looped, trimmed to the piece, set under the voice, faded at both ends, ducked under every line.
    const total = segments.reduce((n, s) => n + s.samples, 0);
    const idx = inputs.length;
    inputs.push({ input: o.bed.input, seek: 0, dur: total / RATE, loop: true });
    const fin = Math.max(1, Math.round(Math.min(BED_FADE_IN_SEC * RATE, total / 4)));
    const fout = Math.max(1, Math.round(Math.min(BED_FADE_OUT_SEC * RATE, total / 4)));
    // The bed and its key run on past the piece (sidechaincompress holds back its last partial
    // buffer), and amix's duration=first ends the sum with the voice: exactly the piece's samples.
    parts.push(`[acat]asplit=2[avoice][akey]`);
    parts.push(
      `[${idx}:a:0]aresample=${RATE}:async=1:first_pts=0,aformat=sample_fmts=fltp:sample_rates=${RATE}:channel_layouts=stereo,apad=pad_len=${PAD_SAMPLES * 2},atrim=end_sample=${total + PAD_SAMPLES * 2},asetpts=PTS-STARTPTS,volume=${o.bed.gainDb.toFixed(2)}dB,afade=t=in:ss=0:ns=${fin},afade=t=out:ss=${Math.max(0, total - fout)}:ns=${fout}[abed]`,
    );
    parts.push(`[akey]apad=pad_len=${PAD_SAMPLES * 2}[akeyp]`);
    parts.push(`[abed][akeyp]sidechaincompress=threshold=${DUCK.threshold}:ratio=${DUCK.ratio}:attack=${DUCK.attackMs}:release=${DUCK.releaseMs}:knee=${DUCK.knee},${AUDIO_OUT}[aduck]`);
    parts.push(`[avoice][aduck]amix=inputs=2:duration=first:dropout_transition=0,${AUDIO_OUT},atrim=end_sample=${total}[amix]`);
    voice = "[amix]";
  }
  const t =`I=${o.target.lufs}:TP=${o.target.truePeakDb}:LRA=11`;
  const m = o.measured;
  const loud = o.measure
    ? `loudnorm=${t}:print_format=json`
    : m
      ? `loudnorm=${t}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
      : `loudnorm=${t}`;
  // QA M7: loudnorm's linear pass doesn't hold the ceiling, and the AAC encode adds a little: a limiter
  // at 4x (so it sees the peaks between samples) holds the master TRUE_PEAK_MARGIN_DB under the target.
  const limiter = o.measure ? "" : `,aresample=${OVERSAMPLE},alimiter=limit=${(o.target.truePeakDb - TRUE_PEAK_MARGIN_DB).toFixed(1)}dB:level=disabled:attack=1:release=50`;
  parts.push(`${voice}${loud}${limiter},aresample=${RATE},${AUDIO_OUT}[aout]`);
  return { inputs, graph: parts.join(";") };
}

/** Each input with its seek and length; the bed loops (-stream_loop -1), and its length ends the loop. */
export const inputArgs = (inputs: readonly AudioSpan[]): string[] =>
  inputs.flatMap((s) => ["-dn", "-sn", "-vn", ...(s.loop ? ["-stream_loop", "-1"] : ["-ss", s.seek.toFixed(6)]), "-t", (s.dur + 0.25).toFixed(6), "-i", s.input]);

export type MixResult = { path: string; loudness: { i: number; tp: number; lra: number } | null; gains: number[]; /** The bed's gain in dB, or null with no bed. */ bedGainDb: number | null };

/** Measures each segment, levels, lays the bed under it (when given), masters in two passes, and writes `out` (24-bit WAV, 48 kHz stereo). */
export async function mixAudio(
  tools: MediaTools,
  segments: readonly MixSegment[],
  target: { lufs: number; truePeakDb: number },
  out: string,
  opts: { signal?: AbortSignal; limitMs?: number; levelLufs?: number; bed?: MixBed | null } = {},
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
  // The bed: its level from its own loudness (measured at intake, or here).
  let bed: GraphBed | null = null;
  if (opts.bed) {
    const lufs = opts.bed.loudnessLufs ?? (await measureLoudness(tools, opts.bed.input, target, opts))?.i ?? null;
    bed = { input: opts.bed.input, gainDb: bedGain(lufs, opts.bed.db, opts.levelLufs ?? LEVEL_LUFS) };
  }
  const pass1 = mixGraph(segments, { gains, target, measured: null, measure: true, bed });
  const measured = parseLoudnorm(await run([...inputArgs(pass1.inputs), "-filter_complex", pass1.graph, "-map", "[aout]", "-f", "null", "-"]));
  const pass2 = mixGraph(segments, { gains, target, measured, measure: false, bed });
  await run([...inputArgs(pass2.inputs), "-filter_complex", pass2.graph, "-map", "[aout]", "-c:a", "pcm_s24le", "-ar", String(RATE), "-ac", "2", "-fflags", "+bitexact", "-flags:a", "+bitexact", out]);
  // Every sample is there, or the mix fails: a voice file read short must never become silence.
  const want = segments.reduce((n, s) => n + s.samples, 0);
  const got = Math.round((await tools.audioInfo(out, opts.signal)).durationSec * RATE);
  if (Math.abs(got - want) > RATE / 1000) throw new Error(`the mix has ${got} samples, the plan ${want}: a voice input read short`);
  return { path: out, loudness: await measureLoudness(tools, out, target, opts), gains, bedGainDb: bed?.gainDb ?? null };
}

/** Integrated loudness, true peak and range of a finished file's audio. */
export async function measureLoudness(tools: MediaTools, file: string, target: { lufs: number; truePeakDb: number }, opts: { signal?: AbortSignal } = {}): Promise<{ i: number; tp: number; lra: number } | null> {
  const m = parseLoudnorm(
    await tools.ffmpeg(["-dn", "-sn", "-vn", "-i", file, "-af", `loudnorm=I=${target.lufs}:TP=${target.truePeakDb}:LRA=11:print_format=json`, "-f", "null", "-"], { signal: opts.signal }),
  );
  return m ? { i: m.input_i, tp: m.input_tp, lra: m.input_lra } : null;
}

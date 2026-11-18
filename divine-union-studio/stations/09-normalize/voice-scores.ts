// Voice scores (WP 1.3): how clean a recording's speech is, from its audio
// and its word times, in TypeScript on streamed 16 kHz mono samples. They
// pick the voice tier (chooseTier) and, scored again after a cleaner ran,
// decide whether the result is kept (betterThan). The thresholds are recipe
// parameters that the bake-off sets.
//
// - snrDb: speech energy over gap energy (gaps: more than 100 ms from any word);
// - wind: the share of energy under 80 Hz, below any voice's fundamental;
// - reverb: energy 20 to 120 ms after each word ends, above the room's floor,
//   over the word's own last 100 ms;
// - clipping: the share of samples at full scale;
// - music: the share of gap frames that are loud (within 20 dB of the speech)
//   and tonal (spectral flatness under 0.3): no one talks, but something with
//   pitch plays.
import { fft } from "../../shared/sync.ts";
import type { TierThresholds } from "../13-enhance/recipes.ts";

export const SCORE_RATE = 16_000;
const FRAME = 160; // 10 ms
const FFT_N = 512;
const FLAT_EVERY = 5;

export type VoiceScores = {
  snrDb: number;
  wind: number;
  reverb: number;
  clipping: number;
  music: number;
  speechSec: number;
  durationSec: number;
  speechShare: number;
};

export type TimedSpan = { start: number; end: number };

/** A 2nd-order low-pass (RBJ biquad). */
function lowpass(rate: number, f: number) {
  const w = (2 * Math.PI * f) / rate;
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x: number): number => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Spectral flatness (geometric over arithmetic mean of the power spectrum) of one Hann-windowed block. */
export function flatness(block: Float32Array): number {
  const re = new Float64Array(FFT_N);
  const im = new Float64Array(FFT_N);
  for (let i = 0; i < FFT_N; i++) re[i] = ((block[i] ?? 0) as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
  fft(re, im);
  let logSum = 0;
  let sum = 0;
  // 100 Hz to 5 kHz: where music and speech live.
  const lo = Math.round((100 * FFT_N) / SCORE_RATE);
  const hi = Math.round((5000 * FFT_N) / SCORE_RATE);
  for (let k = lo; k < hi; k++) {
    const p = (re[k] as number) ** 2 + (im[k] as number) ** 2 + 1e-12;
    logSum += Math.log(p);
    sum += p;
  }
  const n = hi - lo;
  return Math.exp(logSum / n) / (sum / n);
}

/** Feed it samples as they decode; result() scores them against the word times. */
export class VoiceScorer {
  private readonly energy: number[] = [];
  private readonly low: number[] = [];
  private readonly flat = new Map<number, number>();
  private readonly lp = lowpass(SCORE_RATE, 80);
  private readonly ring = new Float32Array(FFT_N);
  private ringAt = 0;
  private frameE = 0;
  private frameL = 0;
  private inFrame = 0;
  private clipped = 0;
  private samples = 0;

  private readonly words: readonly TimedSpan[] | null;

  constructor(words: readonly TimedSpan[] | null) {
    this.words = words;
  }

  push(chunk: Float32Array): void {
    for (let i = 0; i < chunk.length; i++) {
      const x = chunk[i] as number;
      const l = this.lp(x);
      this.frameE += x * x;
      this.frameL += l * l;
      if (Math.abs(x) >= 0.97) this.clipped++;
      this.ring[this.ringAt] = x;
      this.ringAt = (this.ringAt + 1) % FFT_N;
      this.samples++;
      if (++this.inFrame === FRAME) this.endFrame();
    }
  }

  private endFrame(): void {
    const n = this.energy.length;
    this.energy.push(this.frameE / FRAME);
    this.low.push(this.frameL / FRAME);
    if (n % FLAT_EVERY === 0 && this.samples >= FFT_N) {
      const block = new Float32Array(FFT_N);
      for (let i = 0; i < FFT_N; i++) block[i] = this.ring[(this.ringAt + i) % FFT_N] as number;
      this.flat.set(n, flatness(block));
    }
    this.frameE = 0;
    this.frameL = 0;
    this.inFrame = 0;
  }

  result(): VoiceScores {
    const frames = this.energy.length;
    const durationSec = this.samples / SCORE_RATE;
    if (frames === 0) return { snrDb: 0, wind: 0, reverb: 0, clipping: 0, music: 0, speechSec: 0, durationSec, speechShare: 0 };
    const sec = (f: number) => (f * FRAME) / SCORE_RATE;
    const speech = new Uint8Array(frames);
    const near = new Uint8Array(frames);
    const spans = this.words ?? energySpans(this.energy);
    for (const w of spans) {
      const a = Math.max(0, Math.floor((w.start * SCORE_RATE) / FRAME));
      const b = Math.min(frames, Math.ceil((w.end * SCORE_RATE) / FRAME));
      for (let f = a; f < b; f++) speech[f] = 1;
      const pa = Math.max(0, a - 10);
      const pb = Math.min(frames, b + 10);
      for (let f = pa; f < pb; f++) near[f] = 1;
    }
    let sE = 0, sN = 0, gE = 0, gN = 0, totE = 0, totL = 0;
    const gaps: number[] = [];
    for (let f = 0; f < frames; f++) {
      const e = this.energy[f] as number;
      totE += e;
      totL += this.low[f] as number;
      if (speech[f]) {
        sE += e;
        sN++;
      } else if (!near[f]) {
        gE += e;
        gN++;
        gaps.push(e);
      }
    }
    const sorted = this.energy.slice().sort((x, y) => x - y);
    // The room's floor: the quietest tenth of the gaps, where any echo has died away.
    const floor = gN ? percentile(gaps, 0.1) : (sorted[Math.floor(frames * 0.1)] as number);
    const gapMean = gN ? gE / gN : floor;
    const speechMean = sN ? sE / sN : 0;
    const snrDb = speechMean > 0 ? 10 * Math.log10(speechMean / Math.max(gapMean, 1e-10)) : 0;
    // Reverb: each word's tail, 20 to 120 ms after it ends (before the next
    // word), above the room's floor, over the word's own last 100 ms.
    let tail = 0, tailN = 0, word = 0, wordN = 0;
    for (const w of spans) {
      const b = Math.min(frames, Math.ceil((w.end * SCORE_RATE) / FRAME));
      const a = Math.max(Math.floor((w.start * SCORE_RATE) / FRAME), b - 10);
      let t = 0, tn = 0;
      for (let f = b + 2; f < Math.min(frames, b + 12); f++) {
        if (speech[f]) break;
        t += this.energy[f] as number;
        tn++;
      }
      if (!tn) continue;
      tail += t / tn;
      tailN++;
      for (let f = a; f < b; f++) word += (this.energy[f] as number) / (b - a);
      wordN++;
    }
    const reverb = wordN && tailN ? Math.max(0, tail / tailN - floor) / Math.max(word / wordN, 1e-10) : 0;
    let loudTonal = 0, sampled = 0;
    for (const [f, v] of this.flat) {
      if (speech[f] || near[f]) continue;
      sampled++;
      const e = this.energy[f] as number;
      // Rumble (wind, handling) is not music, whatever its pitch.
      if ((this.low[f] as number) > 0.5 * e) continue;
      // Loud: within 20 dB of the speech, so a quiet room tone never counts.
      if (e > Math.max(speechMean * 0.01, 1e-7) && v < 0.3) loudTonal++;
    }
    const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
    return {
      snrDb: round(Math.min(snrDb, 80), 1),
      wind: round(totE > 0 ? totL / totE : 0),
      reverb: round(Math.min(reverb, 1)),
      clipping: round(this.clipped / Math.max(1, this.samples), 5),
      music: round(sampled ? loudTonal / sampled : 0),
      speechSec: round(sec(sN), 1),
      durationSec: round(durationSec, 2),
      speechShare: round(sN / frames),
    };
  }
}

function percentile(values: number[], p: number): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
}

/** With no transcript: frames 10 dB over the quietest tenth are speech. */
function energySpans(energy: readonly number[]): TimedSpan[] {
  const sorted = energy.slice().sort((a, b) => a - b);
  const floor = (sorted[Math.floor(sorted.length * 0.1)] ?? 0) + 1e-10;
  const spans: TimedSpan[] = [];
  let start = -1;
  energy.forEach((e, f) => {
    const on = e > floor * 10;
    if (on && start < 0) start = f;
    if (!on && start >= 0) {
      spans.push({ start: (start * FRAME) / SCORE_RATE, end: (f * FRAME) / SCORE_RATE });
      start = -1;
    }
  });
  if (start >= 0) spans.push({ start: (start * FRAME) / SCORE_RATE, end: (energy.length * FRAME) / SCORE_RATE });
  return spans;
}

/** Scores samples already in memory. */
export function scoreSamples(samples: Float32Array, words: readonly TimedSpan[] | null): VoiceScores {
  const s = new VoiceScorer(words);
  s.push(samples);
  return s.result();
}

export type TierChoice = { tier: "A" | "B"; reasons: string[]; musicLikely: boolean };

/** Tier A unless the scores call for a paid cleaner; never one on a music-likely recording. */
export function chooseTier(s: VoiceScores, t: TierThresholds): TierChoice {
  const musicLikely = s.music >= t.musicLikely;
  if (musicLikely) return { tier: "A", reasons: ["music_likely"], musicLikely };
  const reasons: string[] = [];
  if (s.snrDb < t.minSnrDb) reasons.push("noisy");
  if (s.wind > t.maxWind) reasons.push("wind");
  if (s.reverb > t.maxReverb) reasons.push("echo");
  if (s.clipping > t.maxClipping) reasons.push("clipping");
  return { tier: reasons.length ? "B" : "A", reasons, musicLikely };
}

/** True when the scores still call for more than tier A after a cleaner ran (C after B). */
export function stillBad(s: VoiceScores, t: TierThresholds): boolean {
  return s.snrDb < t.stillBadSnrDb || s.wind > t.maxWind || s.reverb > t.maxReverb;
}

/**
 * A single number for "better": SNR, less what wind and echo cost. Clipping
 * can't be undone by a cleaner, so it doesn't count here.
 */
export function quality(s: VoiceScores): number {
  return s.snrDb - 20 * s.wind - 100 * s.reverb;
}

/** after beats before by at least `margin` points. */
export function betterThan(after: VoiceScores, before: VoiceScores, margin = 0.5): boolean {
  return quality(after) >= quality(before) + margin;
}

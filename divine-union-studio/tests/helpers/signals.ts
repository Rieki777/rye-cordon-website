// Synthetic audio for the sync and voice-score tests: deterministic noise,
// speech-like bursts, tones, and a plain resampler, all in TypeScript so the
// unit tests need no ffmpeg.

/** A small seeded PRNG (mulberry32), so every run makes the same audio. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian-ish noise in [-1, 1] times amp. */
export function noise(n: number, amp: number, seed: number): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * ((r() + r() + r() + r() - 2) / 2);
  return out;
}

export type Word = { start: number; end: number };

/**
 * Speech-like sound: "syllables" of band-ish noise with a smooth envelope,
 * grouped into words with gaps between them. Returns the samples and the
 * word times.
 */
export function speechLike(seconds: number, rate: number, seed: number, amp = 0.3): { samples: Float32Array; words: Word[] } {
  const r = rng(seed);
  const n = Math.round(seconds * rate);
  const samples = new Float32Array(n);
  const words: Word[] = [];
  let t = 0.2;
  let lp = 0;
  while (t < seconds - 0.5) {
    const len = 0.2 + r() * 0.5;
    const start = t;
    const end = Math.min(seconds, t + len);
    const f0 = 120 + r() * 120;
    for (let i = Math.round(start * rate); i < Math.round(end * rate); i++) {
      const u = (i / rate - start) / (end - start);
      const env = Math.sin(Math.PI * u) ** 2 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * (i / rate)));
      // Voiced buzz plus breath noise, lightly low-passed.
      const buzz = Math.sin(2 * Math.PI * f0 * (i / rate)) + 0.5 * Math.sin(2 * Math.PI * 2 * f0 * (i / rate));
      lp = 0.7 * lp + 0.3 * (r() * 2 - 1);
      samples[i] = amp * env * (0.6 * buzz + 0.8 * lp);
    }
    words.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 });
    t = end + 0.08 + r() * (r() < 0.2 ? 0.9 : 0.25);
  }
  return { samples, words };
}

/** a + b, sample by sample, over a's length. */
export function mix(a: Float32Array, b: Float32Array, gainB = 1): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] as number) + gainB * ((b[i] ?? 0) as number);
  return out;
}

/** The signal delayed by `sec` (zeros in front), cut to `length` samples. */
export function delayed(x: Float32Array, sec: number, rate: number, length = x.length): Float32Array {
  const d = Math.round(sec * rate);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const j = i - d;
    out[i] = j >= 0 && j < x.length ? (x[j] as number) : 0;
  }
  return out;
}

/** A sine at f Hz, amp, for n samples. */
export function tone(n: number, f: number, rate: number, amp: number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * f * i) / rate);
  return out;
}

/**
 * Resamples with a windowed-sinc low-pass (cutoff at the lower Nyquist) and
 * interpolation. `ratio` stretches time: 1 + 50e-6 plays a clock 50 ppm slow.
 */
export function resample(x: Float32Array, from: number, to: number, ratio = 1): Float32Array {
  const step = (from / to) / ratio;
  const n = Math.floor(x.length / step);
  const out = new Float32Array(n);
  const cutoff = Math.min(1, to / from) * 0.95;
  const taps = 16;
  for (let i = 0; i < n; i++) {
    const pos = i * step;
    const c = Math.floor(pos);
    let acc = 0;
    let wsum = 0;
    for (let k = c - taps + 1; k <= c + taps; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = pos - k;
      const s = d === 0 ? 1 : Math.sin(Math.PI * cutoff * d) / (Math.PI * cutoff * d);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / (taps + 1));
      acc += (x[k] as number) * s * w;
      wsum += s * w;
    }
    out[i] = wsum !== 0 ? acc / wsum : 0;
  }
  return out;
}

/** A one-pole band limit: high-pass at hp Hz then low-pass at lp Hz. */
export function bandLimit(x: Float32Array, rate: number, hp: number, lp: number): Float32Array {
  const out = new Float32Array(x.length);
  const ah = Math.exp((-2 * Math.PI * hp) / rate);
  const al = Math.exp((-2 * Math.PI * lp) / rate);
  let prevX = 0;
  let h = 0;
  let l = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number;
    h = ah * (h + v - prevX);
    prevX = v;
    l = (1 - al) * h + al * l;
    out[i] = l;
  }
  return out;
}

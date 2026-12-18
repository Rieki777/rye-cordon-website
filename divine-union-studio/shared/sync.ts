// Multi-camera sync by sound (WP 1.3, enhance.md section 3): GCC-PHAT in
// TypeScript, with no dependencies. Two recordings of the same moment hear
// the same sound at different times; the cross-correlation of their audio,
// whitened by magnitude (PHAT), peaks at that time difference. Whitening
// gives every frequency the same weight, so broadband speech and room sound
// decide the peak, not a loud repeated beat whose harmonics would otherwise
// make a peak at every bar.
//
// Everything here works on mono f32 samples at one rate (8 kHz in the
// pipeline: `ffmpeg -ac 1 -ar 8000 -af highpass=100,lowpass=3800 -f f32le`).
// Offsets are in seconds: offsetSec is how much later a sound happens in B
// than in A, so tB = tA + offsetSec. Nothing is re-encoded: offsets go into
// order.json and sync_members.

/** In-place radix-2 FFT. n must be a power of two. inverse divides by n. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n !== im.length || (n & (n - 1)) !== 0) throw new Error("fft: length must be a power of two");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i] as number;
      re[i] = re[j] as number;
      re[j] = tr;
      const ti = im[i] as number;
      im[i] = im[j] as number;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const br = re[b] as number;
        const bi = im[b] as number;
        const xr = br * cr - bi * ci;
        const xi = br * ci + bi * cr;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] = (re[i] as number) / n;
      im[i] = (im[i] as number) / n;
    }
  }
}

export const nextPow2 = (n: number): number => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/** Where the same sound sits in y relative to x: y[n] ~ x[n - lag]. */
export type Correlation = {
  /** Samples (with a sub-sample parabolic refinement). Positive: later in y. */
  lag: number;
  /** The whitened correlation's peak value. */
  peak: number;
  /** Peak over the median |correlation| outside +-exclude samples of the peak. */
  confidence: number;
};

/**
 * GCC-PHAT of x and y over lags minLag..maxLag (samples, inclusive). Both are
 * zero-padded so no lag in range wraps around.
 */
export function gccPhat(x: Float32Array, y: Float32Array, minLag: number, maxLag: number, excludeSamples: number): Correlation {
  const n = nextPow2(x.length + y.length);
  const xr = new Float64Array(n);
  const xi = new Float64Array(n);
  const yr = new Float64Array(n);
  const yi = new Float64Array(n);
  xr.set(x);
  yr.set(y);
  fft(xr, xi);
  fft(yr, yi);
  // Y times the conjugate of X, whitened.
  for (let k = 0; k < n; k++) {
    const ar = xr[k] as number;
    const ai = xi[k] as number;
    const br = yr[k] as number;
    const bi = yi[k] as number;
    const r = br * ar + bi * ai;
    const i = bi * ar - br * ai;
    const m = Math.hypot(r, i) || 1;
    xr[k] = r / m;
    xi[k] = i / m;
  }
  fft(xr, xi, true);
  const at = (lag: number): number => xr[((lag % n) + n) % n] as number;
  let best = -Infinity;
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const v = at(lag);
    if (v > best) {
      best = v;
      bestLag = lag;
    }
  }
  // Sub-sample refinement on the three points around the peak.
  const l = at(bestLag - 1);
  const r = at(bestLag + 1);
  const den = l - 2 * best + r;
  const frac = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / den)) : 0;
  const rest: number[] = [];
  const stride = Math.max(1, Math.floor((maxLag - minLag + 1) / 50_000));
  for (let lag = minLag; lag <= maxLag; lag += stride) if (Math.abs(lag - bestLag) > excludeSamples) rest.push(Math.abs(at(lag)));
  const median = medianOf(rest);
  return { lag: bestLag + frac, peak: best, confidence: median > 0 ? best / median : 0 };
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

export type SyncOptions = {
  sampleRate: number;
  /** The window taken from A. Default 60 s (the M1 plan). */
  windowSec?: number;
  /** Below this the pair is not synced. Unrelated audio scores about 8. */
  minConfidence?: number;
  /** A start-time hint (from recorded times), and how far around it to look. */
  hintSec?: number | null;
  searchSec?: number;
  /** How many of A's windows to try when the peak is weak. Default 3. */
  tries?: number;
  /** Samples near the peak left out of the median: 50 ms. */
  excludeSec?: number;
  /**
   * The least overlap a placement of A's window in B may have: 20 s (or
   * half the window, if that is shorter). A peak on a few seconds at the
   * window's edge is too thin to trust.
   */
  minOverlapSec?: number;
};

export const SYNC_DEFAULTS = { windowSec: 60, minConfidence: 15, searchSec: 30, tries: 3, excludeSec: 0.05, minOverlapSec: 20 } as const;

export type PairSync = {
  offsetSec: number;
  confidence: number;
  /** Where in A the deciding window started. */
  atSec: number;
  synced: boolean;
};

/**
 * The offset of B against A. A 60 s window from A is correlated against B in
 * overlapping chunks (or only around the hint); when the best peak is weak,
 * the window slides along A and tries again.
 */
export function syncPair(a: Float32Array, b: Float32Array, opts: SyncOptions): PairSync {
  const rate = opts.sampleRate;
  const W = Math.round((opts.windowSec ?? SYNC_DEFAULTS.windowSec) * rate);
  const minConfidence = opts.minConfidence ?? SYNC_DEFAULTS.minConfidence;
  const exclude = Math.round((opts.excludeSec ?? SYNC_DEFAULTS.excludeSec) * rate);
  const tries = opts.tries ?? SYNC_DEFAULTS.tries;
  let best: PairSync = { offsetSec: 0, confidence: 0, atSec: 0, synced: false };
  const starts: number[] = [];
  const winLen = Math.min(W, a.length);
  for (let t = 0; t < tries; t++) {
    const s = t * winLen;
    if (s + Math.min(winLen, rate) > a.length) break;
    starts.push(s);
  }
  for (const sA of starts) {
    const wa = a.subarray(sA, Math.min(a.length, sA + winLen));
    for (const chunk of chunksOf(b.length, wa.length, sA, opts)) {
      const cb = b.subarray(chunk.from, chunk.to);
      // wa placed at position p in cb: cb[n] ~ wa[n - p].
      const c = gccPhat(wa, cb, chunk.minLag, chunk.maxLag, exclude);
      if (c.confidence > best.confidence) {
        best = { offsetSec: (chunk.from + c.lag - sA) / rate, confidence: c.confidence, atSec: sA / rate, synced: c.confidence >= minConfidence };
      }
    }
    if (best.synced) break;
  }
  return best;
}

type Chunk = { from: number; to: number; minLag: number; maxLag: number };

function chunksOf(bLen: number, wLen: number, sA: number, opts: SyncOptions): Chunk[] {
  const rate = opts.sampleRate;
  // Every placement keeps at least this much of the window over B.
  const overlap = Math.min(wLen, Math.round(Math.min(opts.minOverlapSec ?? SYNC_DEFAULTS.minOverlapSec, wLen / rate / 2) * rate));
  const ok = (c: Chunk) => (c.maxLag >= c.minLag ? [c] : []);
  if (opts.hintSec !== undefined && opts.hintSec !== null) {
    const search = Math.round((opts.searchSec ?? SYNC_DEFAULTS.searchSec) * rate);
    const center = sA + Math.round(opts.hintSec * rate);
    const from = Math.max(0, center - search);
    const to = Math.min(bLen, center + wLen + search);
    if (to - from <= 0) return [];
    return ok({ from, to, minLag: from === 0 ? overlap - wLen : 0, maxLag: to - from - overlap });
  }
  // Chunks of 2W stepping W: every placement of the window inside B sits wholly in one chunk.
  // The first chunk also takes negative lags (B starts after A's window), and the last runs
  // past B's end, but never with less than the overlap.
  const out: Chunk[] = [];
  for (let from = 0; from < Math.max(1, bLen - wLen + 1) || from === 0; from += wLen) {
    const to = Math.min(bLen, from + 2 * wLen);
    const last = to === bLen;
    out.push(...ok({ from, to, minLag: from === 0 ? overlap - wLen : 0, maxLag: last ? to - from - overlap : Math.max(0, to - from - wLen) }));
    if (last) break;
  }
  return out;
}

/**
 * The late window's offset: A's window (starting at lateAtSec in A) against
 * a chunk of B starting at bAtSec. Null when the peak is weak, so a drift is
 * never measured on noise.
 */
export function lateWindowOffset(
  aWindow: Float32Array,
  bChunk: Float32Array,
  o: { bAtSec: number; lateAtSec: number; sampleRate: number; minConfidence: number; excludeSec?: number },
): number | null {
  const exclude = Math.round((o.excludeSec ?? SYNC_DEFAULTS.excludeSec) * o.sampleRate);
  const maxLag = bChunk.length - aWindow.length;
  if (maxLag < 0) return null;
  const c = gccPhat(aWindow, bChunk, 0, maxLag, exclude);
  if (c.confidence < o.minConfidence) return null;
  return o.bAtSec + c.lag / o.sampleRate - o.lateAtSec;
}

/**
 * The drift between two clocks from two offsets measured spanSec apart, in
 * parts per million. Under half a frame of difference is no drift (0).
 */
export function driftPpm(offsetStart: number, offsetEnd: number, spanSec: number, fps = 30): number {
  const diff = offsetEnd - offsetStart;
  if (Math.abs(diff) <= 0.5 / fps || spanSec <= 0) return 0;
  return Math.round((diff / spanSec) * 1e6 * 10) / 10;
}

/**
 * The second, late window near the end of the overlap: correlates A at
 * `atSec` against B only around where the first offset says it is.
 */
export function syncLate(a: Float32Array, b: Float32Array, atSec: number, offsetSec: number, opts: SyncOptions): PairSync {
  const rate = opts.sampleRate;
  const s = Math.max(0, Math.round(atSec * rate));
  // In the shifted A the window starts at 0, so B's matching sound sits at atSec + offsetSec.
  const r = syncPair(a.subarray(s), b, { ...opts, hintSec: s / rate + offsetSec, searchSec: 1, tries: 1 });
  return { ...r, offsetSec: r.offsetSec - s / rate, atSec: s / rate + r.atSec };
}

export type SyncSource = {
  sourceId: string;
  durationSec: number;
  /** Recorded start, from the file's creation time. */
  recordedAt: Date | null;
  /** A score for picking the reference: clean speech seconds. */
  cleanSpeechSec: number;
};

export type Candidate = { a: string; b: string; hintSec: number | null; byTime: boolean };

/**
 * The pairs worth correlating: sources whose recorded times overlap (with
 * their start difference as a hint), or every pair when a time is missing.
 */
export function candidatePairs(sources: readonly SyncSource[], slackSec = 120): Candidate[] {
  const out: Candidate[] = [];
  for (let i = 0; i < sources.length; i++) {
    for (let j = i + 1; j < sources.length; j++) {
      const a = sources[i] as SyncSource;
      const b = sources[j] as SyncSource;
      if (a.recordedAt && b.recordedAt) {
        const a0 = a.recordedAt.getTime() / 1000;
        const b0 = b.recordedAt.getTime() / 1000;
        const overlap = Math.min(a0 + a.durationSec, b0 + b.durationSec) - Math.max(a0, b0);
        // A sound at A's time t is at B's time t - (b0 - a0): B started later, so the offset is negative.
        if (overlap > -slackSec) out.push({ a: a.sourceId, b: b.sourceId, hintSec: a0 - b0, byTime: true });
      } else {
        out.push({ a: a.sourceId, b: b.sourceId, hintSec: null, byTime: false });
      }
    }
  }
  return out;
}

export type PairResult = Candidate & { offsetSec: number; confidence: number; synced: boolean; driftPpm: number };

export type GroupMember = {
  sourceId: string;
  /** Seconds to add to the reference's time to get this source's: tSource = tRef + offsetSec. */
  offsetSec: number;
  driftPpm: number;
  confidence: number;
  flagged: boolean;
};
export type SyncGroup = { name: string; referenceId: string; members: GroupMember[] };

/**
 * Groups from pair results. Sources that were candidates of each other form
 * a group; the reference is the source with the most clean speech (then the
 * longest). Members reached from the reference through synced pairs get an
 * offset; the rest stay in the group flagged, with their best guess, never
 * used. A source whose only candidates came from missing times and that
 * synced with nobody is left out: it is not another angle.
 */
export function buildGroups(sources: readonly SyncSource[], pairs: readonly PairResult[]): SyncGroup[] {
  const byId = new Map(sources.map((s) => [s.sourceId, s]));
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let p = parent.get(x) ?? x;
    while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p;
    parent.set(x, p);
    return p;
  };
  const join = (x: string, y: string) => parent.set(find(x), find(y));
  const related = pairs.filter((p) => p.synced || p.byTime);
  for (const p of related) join(p.a, p.b);
  const components = new Map<string, string[]>();
  for (const s of sources) {
    if (!related.some((p) => p.a === s.sourceId || p.b === s.sourceId)) continue;
    const root = find(s.sourceId);
    components.set(root, [...(components.get(root) ?? []), s.sourceId]);
  }
  const groups: SyncGroup[] = [];
  for (const ids of components.values()) {
    const ref = ids
      .map((id) => byId.get(id) as SyncSource)
      .sort((x, y) => y.cleanSpeechSec - x.cleanSpeechSec || y.durationSec - x.durationSec || x.sourceId.localeCompare(y.sourceId))[0] as SyncSource;
    const members = new Map<string, GroupMember>([[ref.sourceId, { sourceId: ref.sourceId, offsetSec: 0, driftPpm: 0, confidence: 1, flagged: false }]]);
    // Breadth first from the reference over synced pairs, strongest first.
    const edges = pairs.filter((p) => p.synced && ids.includes(p.a)).sort((x, y) => y.confidence - x.confidence);
    let grew = true;
    while (grew) {
      grew = false;
      for (const e of edges) {
        const ma = members.get(e.a);
        const mb = members.get(e.b);
        if (ma && !mb) {
          members.set(e.b, { sourceId: e.b, offsetSec: ma.offsetSec + e.offsetSec, driftPpm: e.driftPpm, confidence: e.confidence, flagged: false });
          grew = true;
        } else if (mb && !ma) {
          members.set(e.a, { sourceId: e.a, offsetSec: mb.offsetSec - e.offsetSec, driftPpm: -e.driftPpm, confidence: e.confidence, flagged: false });
          grew = true;
        }
      }
    }
    for (const id of ids) {
      if (members.has(id)) continue;
      const tried = pairs.filter((p) => p.a === id || p.b === id);
      if (!tried.some((p) => p.byTime)) continue;
      const guess = tried.sort((x, y) => y.confidence - x.confidence)[0];
      members.set(id, { sourceId: id, offsetSec: guess ? (guess.b === id ? guess.offsetSec : -guess.offsetSec) : 0, driftPpm: 0, confidence: guess?.confidence ?? 0, flagged: true });
    }
    if (members.size < 2) continue;
    // The reference is as sure as its strongest synced pair.
    const refMember = members.get(ref.sourceId) as GroupMember;
    refMember.confidence = Math.max(0, ...edges.filter((e) => e.a === ref.sourceId || e.b === ref.sourceId).map((e) => e.confidence));
    groups.push({ name: "", referenceId: ref.sourceId, members: [...members.values()] });
  }
  groups.forEach((g, i) => (g.name = `g${i + 1}`));
  return groups;
}

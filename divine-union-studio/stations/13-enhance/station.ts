// The Enhance station's jobs (WP 1.3), each a function over the database, R2
// and the media tools, so the job specs in app/media-jobs.ts stay thin:
// - enhanceOrder (worker): windows from the order's moments, a row per window
//   and kind, and the family of jobs that makes them;
// - enhancePictureWindow, enhanceVoiceWindow (render): the media work;
// - enhanceVoiceRemoteWindow (worker): tiers B, C and D; settleFromSaved when
//   that job dies or runs out of budget;
// - colorFitOrder (render): the per-camera match from synced frames;
// - finishOrder (worker, the parent after its children): fails loudly on
//   windows that failed (render then uses the raw source for them).
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { ulid } from "ulid";
import { getJson, putFile, type BlobStore } from "../../shared/blob.ts";
import type { BudgetLane } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { colorFits, sourceMedia, syncGroups, syncMembers } from "../../shared/db/schema.ts";
import { enqueue, enqueueFamily, type NewJob } from "../../shared/jobs.ts";
import { isLaneId, type LaneId } from "../../shared/lanes.ts";
import type { MediaProbe } from "../../shared/media.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import { getUpload } from "../../shared/repo.ts";
import { fingerprint } from "../../shared/stations.ts";
import { wordsOf, type Signals } from "../09-normalize/analyze.ts";
import { sourceInput } from "../09-normalize/normalize.ts";
import { mediaLimitMs } from "../09-normalize/sdr.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { SCORE_RATE, VoiceScorer, chooseTier, quality, type TimedSpan, type VoiceScores } from "../09-normalize/voice-scores.ts";
import { IDENTITY, blend, fitCameraMatch, gains, statsOfFrames, type Matrix34 } from "./color-match.ts";
import { enhancePictureMedia, grayWorld, planPicture } from "./picture.ts";
import { mediaRecipe, padSecOf, pictureParams, recipeHash, recipeKey, thresholdsOf, voicePreset } from "./recipes.ts";
import { bestSoFar, runRemoteTiers, type Candidate, type RemoteOutcome, type Tier } from "./route.ts";
import { planVoice, tierA, type DeepFilter } from "./voice.ts";
import { enhancedKeyOf, ensureWindows, getWindow, keptWindows, updateWindow, windowsOfOrder, type Moment, type Window, type WindowRow } from "./windows.ts";

export type MediaDeps = { db: Db; blobs: BlobStore; tools: MediaTools };

async function mediaRow(db: Db, sourceId: string) {
  const [row] = await db.select().from(sourceMedia).where(eq(sourceMedia.sourceId, sourceId));
  if (!row) throw new Error(`source ${sourceId} has no source_media row: normalize it first`);
  return row;
}

const probeOf = (row: { probe: Record<string, unknown> }) => row.probe as unknown as MediaProbe;

// ---------------------------------------------------------------------------
// The parent: windows and the jobs that make them
// ---------------------------------------------------------------------------

export type EnhanceOrderResult = { parentId: string; parentKey: string; windows: WindowRow[] };

/**
 * Turns the order's moments into kept windows, a row per window and kind,
 * and an enhance_order parent with one enhance_picture and one enhance_voice
 * child per window. Run again with the same moments, it makes nothing new.
 */
export async function enhanceOrder(db: Db, orderId: string, lane: LaneId, moments: readonly Moment[]): Promise<EnhanceOrderResult> {
  const durations = new Map<string, number>();
  for (const id of new Set(moments.map((m) => m.sourceId))) durations.set(id, Number(probeOf(await mediaRow(db, id)).durationSec ?? Infinity));
  const voiceRecipe = await mediaRecipe(db, "enhance");
  const pictureRecipe = await mediaRecipe(db, "enhance_picture");
  const windows = keptWindows(moments, durations, padSecOf(voiceRecipe));
  const voice = await ensureWindows(db, orderId, windows, "voice", recipeKey(voiceRecipe));
  const picture = await ensureWindows(db, orderId, windows, "picture", recipeKey(pictureRecipe));
  const all = [...picture, ...voice];
  const hash = fingerprint({ station: "enhance", impl: "windows", version: 1, routes: [], prompt: null, params: { ids: all.map((w) => w.id).sort().join(",") } });
  const children: NewJob[] = all
    .filter((w) => w.status === "queued")
    .map((w) => ({
      kind: w.kind === "picture" ? "enhance_picture" : "enhance_voice",
      subject: w.id,
      idempotencyKey: `enhance_${w.kind}:${w.id}`,
      laneId: lane,
      payload: { orderId },
    }));
  const parentKey = `enhance_order:${orderId}:${hash}`;
  const { parentId } = await enqueueFamily(db, { kind: "enhance_order", subject: orderId, idempotencyKey: parentKey, laneId: lane, payload: { orderId } }, children);
  return { parentId, parentKey, windows: all };
}

/** Rows of one kind that cover [inSec, outSec] back to back; null on a gap. */
function coverage(rows: readonly WindowRow[], inSec: number, outSec: number): WindowRow[] | null {
  const out: WindowRow[] = [];
  let at = inSec;
  while (at < outSec - 1e-3) {
    const next = rows.find((r) => r.inSec <= at + 1e-3 && r.outSec > at + 1e-3);
    if (!next) return null;
    out.push(next);
    at = next.outSec;
  }
  return out;
}

/**
 * A piece's enhance step is done when every window its moments need (a long
 * moment may need several) has settled. F9: a moment is measured inside its
 * source, as keptWindows cuts the windows: a last moment whose end hold runs
 * past the video's end was never covered there, so the step waited forever
 * (order 2's long-form sat in making behind it).
 */
export async function enhanceDone(db: Db, orderId: string, moments: readonly Moment[]): Promise<boolean> {
  const rows = await windowsOfOrder(db, orderId);
  const durations = new Map<string, number>();
  for (const id of new Set(moments.map((m) => m.sourceId))) {
    const media = await mediaRow(db, id).catch(() => null);
    durations.set(id, Number((media ? probeOf(media).durationSec : null) ?? Infinity));
  }
  return moments.every((m) => {
    const inSec = Math.max(0, m.inSec);
    const outSec = Math.min(m.outSec, durations.get(m.sourceId) ?? Infinity);
    if (!(outSec > inSec + 1e-3)) return true;
    return (["picture", "voice"] as const).every((kind) => {
      const c = coverage(rows.filter((r) => r.sourceId === m.sourceId && r.kind === kind), inSec, outSec);
      return c !== null && c.every((r) => r.status !== "queued");
    });
  });
}

/** After the children: the windows that failed, for one loud message. */
export async function finishOrder(db: Db, orderId: string): Promise<{ done: number; failed: WindowRow[] }> {
  const rows = await windowsOfOrder(db, orderId);
  return { done: rows.filter((r) => r.status === "done").length, failed: rows.filter((r) => r.status === "failed") };
}

// ---------------------------------------------------------------------------
// Picture
// ---------------------------------------------------------------------------

async function signalsOf(blobs: BlobStore, key: string | null): Promise<Signals | null> {
  if (!key) return null;
  return (await getJson(blobs, key)) as Signals;
}

/**
 * The camera match for a source in this order, blended, or null when there
 * is none. A flagged fit is never applied: null, and the window says so.
 */
export async function colorMatchFor(db: Db, orderId: string, sourceId: string): Promise<{ applied: Matrix34 | null; refused: boolean } | null> {
  const [row] = await db.select().from(colorFits).where(and(eq(colorFits.orderId, orderId), eq(colorFits.camera, sourceId)));
  if (!row) return null;
  if (row.flagged) return { applied: null, refused: true };
  return { applied: blend(row.matrix as Matrix34, row.strength), refused: false };
}

export async function enhancePictureWindow(deps: MediaDeps, windowId: string, signal?: AbortSignal): Promise<WindowRow> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued") return w;
  const media = await mediaRow(deps.db, w.sourceId);
  const probe = probeOf(media);
  const signals = await signalsOf(deps.blobs, media.signalsKey);
  const recipe = await mediaRecipe(deps.db, "enhance_picture");
  const params = pictureParams(recipe);
  const match = await colorMatchFor(deps.db, w.orderId, w.sourceId);
  const plan = planPicture({ probe, window: w, shots: signals?.shots ?? [], motion: signals?.motion ?? null, match: match?.applied ?? null, filters: await deps.tools.filters(), params });
  const taste = plan.taste.length > 0;
  const upload = await getUpload(deps.db, w.sourceId);
  const dir = await mkdtemp(path.join(tmpdir(), `pic-${w.id}-`));
  try {
    const src = await sourceInput(deps.tools, deps.blobs, upload.r2Key, dir, signal);
    const after = path.join(dir, "window.mp4");
    const before = taste ? path.join(dir, "before.mp4") : null;
    await enhancePictureMedia(deps.tools, src.input, probe, plan, params, { after, before }, dir, signal);
    const hash = recipeHash(recipe);
    const key = enhancedKeyOf(w.orderId, w, hash, "mp4");
    await putFile(deps.blobs, key, after, "video/mp4");
    let beforeKey: string | null = null;
    if (before) {
      beforeKey = enhancedKeyOf(w.orderId, w, hash, "mp4", "before");
      await putFile(deps.blobs, beforeKey, before, "video/mp4");
    }
    const flags = [...plan.flags, ...plan.taste.map((t) => `taste_${t}`), ...(match?.refused ? ["color_match_refused"] : [])];
    await updateWindow(deps.db, w.id, {
      status: "done",
      pictureKey: key,
      originalPictureKey: beforeKey,
      taste,
      flags,
      detail: { stabilize: plan.stabilize, segments: plan.segments, size: plan.size, matched: !!match?.applied, taste: plan.taste },
      lastError: null,
    });
    return getWindow(deps.db, w.id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Voice
// ---------------------------------------------------------------------------

/** The window's words, in window time. */
export function wordsInWindow(words: readonly TimedSpan[] | null, w: Pick<Window, "inSec" | "outSec">): TimedSpan[] | null {
  if (!words) return null;
  return words.filter((x) => x.end > w.inSec && x.start < w.outSec).map((x) => ({ start: Math.max(0, x.start - w.inSec), end: Math.min(w.outSec, x.end) - w.inSec }));
}

export async function scoreFile(tools: MediaTools, input: string, words: readonly TimedSpan[] | null, signal?: AbortSignal): Promise<VoiceScores> {
  const s = new VoiceScorer(words);
  await tools.pcm(input, { rate: SCORE_RATE, signal }, (c) => s.push(c));
  return s.result();
}

export type VoiceWindowResult = { row: WindowRow; remote: boolean };

const remoteJob = (w: WindowRow, lane: LaneId, parentJobId: string | null | undefined): NewJob => ({
  kind: "enhance_voice_remote",
  subject: w.id,
  idempotencyKey: `enhance_voice_remote:${w.id}`,
  laneId: lane,
  payload: { orderId: w.orderId },
  parentId: parentJobId ?? null,
});

/**
 * Tier A on a voice window, always (it is every window's fallback); then
 * either the window is done, or its scores call for a paid tier and an
 * enhance_voice_remote job is queued, as a sibling under the same parent so
 * the order's fan-in waits for it. A rerun after tier A was saved (the job
 * died between saving and queueing) queues the remote job again; its key
 * makes that a no-op when it exists.
 */
export async function enhanceVoiceWindow(
  deps: MediaDeps & { deepFilter: DeepFilter },
  windowId: string,
  opts: { lane: LaneId; parentJobId?: string | null; signal?: AbortSignal },
): Promise<VoiceWindowResult> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued") return { row: w, remote: false };
  if (w.voiceKey) {
    await enqueue(deps.db, remoteJob(w, opts.lane, opts.parentJobId));
    return { row: w, remote: true };
  }
  const media = await mediaRow(deps.db, w.sourceId);
  if (!media.audioKey) throw new Error(`source ${w.sourceId} has no FLAC`);
  const recipe = await mediaRecipe(deps.db, "enhance");
  const thresholds = thresholdsOf(recipe);
  const preset = voicePreset(recipe, opts.lane);
  const { words } = await wordsOf(deps.db, deps.blobs, w.sourceId);
  const local = wordsInWindow(words, w);
  const dir = await mkdtemp(path.join(tmpdir(), `voice-${w.id}-`));
  const span = w.outSec - w.inSec;
  const limitMs = mediaLimitMs(span, { width: 640, height: 360 });
  try {
    const audio = await deps.blobs.presignGet(media.audioKey, 6 * 3600);
    let input = audio;
    try {
      await deps.tools.audioInfo(audio, opts.signal);
    } catch {
      input = path.join(dir, "source.flac");
      await deps.blobs.download(media.audioKey, input);
    }
    // The window's own scores decide the denoiser's cap and whether a paid tier is wanted.
    const orig = path.join(dir, "o.flac");
    await deps.tools.ffmpeg(["-ss", w.inSec.toFixed(3), "-t", span.toFixed(3), "-i", input, "-c:a", "flac", orig], { signal: opts.signal, limitMs });
    const before = await scoreFile(deps.tools, orig, local, opts.signal);
    const choice = chooseTier(before, thresholds);
    const plan = planVoice({ preset, noisy: choice.reasons.includes("noisy"), musicLikely: choice.musicLikely, deepFilter: deps.deepFilter });
    const sub = path.join(dir, "a");
    await mkdir(sub);
    const a = await tierA(deps.tools, orig, { sourceId: w.sourceId, inSec: 0, outSec: span }, plan, sub, { deepFilter: deps.deepFilter, signal: opts.signal });
    const after = await scoreFile(deps.tools, a.enhanced, local, opts.signal);
    const hash = recipeHash(recipe);
    const originalKey = enhancedKeyOf(w.orderId, w, hash, "flac", "orig");
    const aKey = enhancedKeyOf(w.orderId, w, hash, "flac", "a");
    await putFile(deps.blobs, originalKey, a.original, "audio/flac");
    await putFile(deps.blobs, aKey, a.enhanced, "audio/flac");
    const flags = [`denoiser_${a.denoiser}`, ...choice.reasons];
    const worse = quality(after) < quality(before) - 0.5;
    if (worse) flags.push("worse_kept_original");
    const detail = { denoiser: a.denoiser, capDb: a.capDb, reasons: choice.reasons, musicLikely: choice.musicLikely, tierA: { key: aKey, scores: after } };
    const remote = choice.tier === "B";
    await updateWindow(deps.db, w.id, {
      voiceTier: "A",
      originalVoiceKey: originalKey,
      voiceKey: worse ? originalKey : aKey,
      scoreBefore: before,
      scoreAfter: worse ? before : after,
      flags,
      detail,
      status: remote ? "queued" : "done",
      taste: false,
      lastError: null,
    });
    if (remote) await enqueue(deps.db, remoteJob(w, opts.lane, opts.parentJobId));
    return { row: await getWindow(deps.db, w.id), remote };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export type RemoteProviders = Pick<ProviderLayer, "enhance" | "voice" | "gpu" | "configured">;

type VoiceDetail = { tierA?: { key: string; scores: VoiceScores }; musicLikely?: boolean; tried?: Candidate[] };

/** One video frame at 30 fps: a cleaned voice may differ from its window by at most this much. */
export const FRAME_SEC = 1 / 30;

/**
 * A provider's audio, made safe: probed (its length within one frame of the
 * window's, else null), then 48 kHz stereo FLAC under the window's enhanced
 * prefix. Audio only, so the worker may do it.
 */
export async function conformAudio(
  deps: { blobs: BlobStore; tools: MediaTools },
  w: WindowRow,
  key: string,
  expectedSec: number,
  tier: Tier,
  signal?: AbortSignal,
): Promise<string | null> {
  const dir = await mkdtemp(path.join(tmpdir(), `conform-${w.id}-`));
  try {
    const local = path.join(dir, `in${path.extname(key) || ".wav"}`);
    await deps.blobs.download(key, local);
    const info = await deps.tools.audioInfo(local, signal);
    if (!(Math.abs(info.durationSec - expectedSec) <= FRAME_SEC)) return null;
    const out = path.join(dir, "out.flac");
    await deps.tools.ffmpeg(["-i", local, "-map", "0:a:0", "-af", "aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo", "-c:a", "flac", out], {
      signal,
      limitMs: mediaLimitMs(expectedSec, { width: 640, height: 360 }),
    });
    const conformed = enhancedKeyOf(w.orderId, w, key.split("/").at(-2) ?? "x", "flac", tier.toLowerCase());
    await putFile(deps.blobs, conformed, out, "audio/flac");
    return conformed;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Writes the remote outcome on the window: done, with the chosen take. */
async function settle(db: Db, w: WindowRow, outcome: RemoteOutcome, detail: VoiceDetail): Promise<WindowRow> {
  const c = outcome.chosen;
  await updateWindow(db, w.id, {
    status: "done",
    voiceTier: c.tier === "original" ? "A" : c.tier,
    voiceKey: c.key,
    scoreAfter: c.scores,
    taste: outcome.taste,
    flags: [...new Set([...(w.flags ?? []).filter((f) => f !== "worse_kept_original"), ...outcome.flags])],
    providerCallId: c.callId,
    detail: { ...detail, tried: outcome.tried.map((t) => ({ tier: t.tier, key: t.key, scores: t.scores, callId: t.callId })) },
  });
  return getWindow(db, w.id);
}

function candidatesOf(w: WindowRow): { original: Candidate; a: Candidate; detail: VoiceDetail } {
  const detail = (w.detail ?? {}) as VoiceDetail;
  const before = w.scoreBefore as VoiceScores;
  const original: Candidate = { tier: "original", key: w.originalVoiceKey as string, scores: before, callId: null };
  const a: Candidate = { tier: "A", key: detail.tierA?.key ?? w.voiceKey ?? (w.originalVoiceKey as string), scores: (detail.tierA?.scores ?? w.scoreAfter ?? before) as VoiceScores, callId: null };
  return { original, a, detail };
}

/** Tiers B, C and D for a window tier A has already made (worker role). */
export async function enhanceVoiceRemoteWindow(
  deps: { db: Db; blobs: BlobStore; tools: MediaTools; providers: ProviderLayer | RemoteProviders },
  windowId: string,
  opts: {
    lane: LaneId;
    job: { idempotencyKey: string; id?: string | null };
    signal: AbortSignal;
    score?: (key: string) => Promise<VoiceScores>;
    conform?: (key: string, expectedSec: number, tier: Tier) => Promise<string | null>;
  },
): Promise<{ row: WindowRow; outcome: RemoteOutcome | null }> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued") return { row: w, outcome: null };
  if (!w.originalVoiceKey || !w.scoreBefore) throw new Error(`window ${w.id} has no tier A yet`);
  const recipe = await mediaRecipe(deps.db, "enhance");
  const { a, detail } = candidatesOf(w);
  const { words } = opts.score ? { words: null } : await wordsOf(deps.db, deps.blobs, w.sourceId);
  const local = wordsInWindow(words, w);
  const score = opts.score ?? (async (key: string) => scoreFile(deps.tools, await deps.blobs.presignGet(key, 3600), local, opts.signal));
  const conform = opts.conform ?? ((key: string, expectedSec: number, tier: Tier) => conformAudio(deps, w, key, expectedSec, tier, opts.signal));
  const saved: Candidate[] = [...(detail.tried ?? [])];
  const outcome = await runRemoteTiers(
    {
      providers: deps.providers as RemoteProviders,
      score,
      conform,
      presign: (k) => deps.blobs.presignGet(k, 12 * 3600),
      // Each scored result is saved at once, so a death later still settles on it (settleFromSaved).
      onTried: async (c) => {
        saved.push(c);
        await updateWindow(deps.db, w.id, { detail: { ...detail, tried: saved } });
      },
    },
    {
      lane: (isLaneId(opts.lane) ? opts.lane : "reserve") as BudgetLane,
      orderId: w.orderId,
      windowId: w.id,
      originalKey: w.originalVoiceKey,
      tierA: { key: a.key, scores: a.scores },
      before: w.scoreBefore as VoiceScores,
      durationSec: w.outSec - w.inSec,
      musicLikely: !!detail.musicLikely,
      preset: voicePreset(recipe, opts.lane),
      thresholds: thresholdsOf(recipe),
      job: opts.job,
      signal: opts.signal,
    },
  );
  return { row: await settle(deps.db, w, outcome, detail), outcome };
}

/**
 * The remote job died or the budget stopped it: the window settles on the
 * best take already produced and scored (tier B if paid for and better),
 * else tier A. Done, never failed. Null when the window had settled already.
 */
export async function settleFromSaved(db: Db, windowId: string, why: string): Promise<WindowRow | null> {
  const w = await getWindow(db, windowId);
  if (w.status !== "queued" || !w.originalVoiceKey || !w.scoreBefore) return null;
  const { original, a, detail } = candidatesOf(w);
  return settle(db, w, bestSoFar(original, a, detail.tried ?? [], why), detail);
}

// ---------------------------------------------------------------------------
// Color fit, per order
// ---------------------------------------------------------------------------

const FIT_W = 64;
const FIT_H = 36;

/** One small rgb24 frame of a proxy at t. */
async function smallFrame(tools: MediaTools, input: string, t: number, signal?: AbortSignal): Promise<Buffer | null> {
  let got: Buffer | null = null;
  await tools.frames(input, { fps: 30, width: FIT_W, height: FIT_H, pixFmt: "rgb24", at: Math.max(0, t), span: 0.1, signal }, (f) => {
    got ??= f;
  });
  return got;
}

function shotGains(signals: Signals | null, t: number, strength: number): Matrix34 {
  const shot = signals?.shots.find((s) => t >= s.start && t < s.end);
  if (!shot) return IDENTITY;
  return gains(...grayWorld(shot, strength));
}

/**
 * For every sync group of the order: the reference camera stays; every other
 * synced member gets a match fitted from the color distributions of 10 frames
 * across the overlap on each side, each white-balanced as enhance will
 * balance it first. A flagged fit is stored (Rye can see why) but never applied.
 */
export async function colorFitOrder(deps: MediaDeps, orderId: string, signal?: AbortSignal) {
  const p = pictureParams(await mediaRecipe(deps.db, "enhance_picture"));
  const groups = await deps.db.select().from(syncGroups).where(eq(syncGroups.orderId, orderId));
  const fits: { sceneKey: string; camera: string; delta: number; flagged: boolean; reasons: string[] }[] = [];
  // Proxies are small: read them locally, each is seeked ten times.
  const dir = await mkdtemp(path.join(tmpdir(), `fit-${orderId}-`));
  const local = new Map<string, string>();
  const proxyOf = async (sourceId: string, key: string | null): Promise<string> => {
    if (!key) throw new Error(`source ${sourceId} has no proxy`);
    let file = local.get(sourceId);
    if (!file) {
      file = path.join(dir, `${sourceId}.mp4`);
      await deps.blobs.download(key, file);
      local.set(sourceId, file);
    }
    return file;
  };
  try {
    for (const g of groups) {
      const members = await deps.db.select().from(syncMembers).where(eq(syncMembers.groupId, g.id));
      const ref = members.find((m) => m.sourceId === g.referenceSourceId);
      if (!ref) continue;
      const refMedia = await mediaRow(deps.db, ref.sourceId);
      const refSignals = await signalsOf(deps.blobs, refMedia.signalsKey);
      const refFile = await proxyOf(ref.sourceId, refMedia.proxyKey);
      for (const m of members) {
        if (m.sourceId === ref.sourceId || m.flagged) continue;
        const media = await mediaRow(deps.db, m.sourceId);
        const signals = await signalsOf(deps.blobs, media.signalsKey);
        const file = await proxyOf(m.sourceId, media.proxyKey);
        const refDur = Number(probeOf(refMedia).durationSec);
        const dur = Number(probeOf(media).durationSec);
        // Reference time t is the member's t + offset.
        const from = Math.max(0, -m.offsetSec);
        const to = Math.min(refDur, dur - m.offsetSec);
        if (!(to - from > 1)) continue;
        const refFrames: { rgb: Buffer; transform: Matrix34 }[] = [];
        const camFrames: { rgb: Buffer; transform: Matrix34 }[] = [];
        for (let i = 0; i < 10; i++) {
          const t = from + ((i + 0.5) * (to - from)) / 10;
          const a = await smallFrame(deps.tools, refFile, t, signal);
          const b = await smallFrame(deps.tools, file, t + m.offsetSec, signal);
          if (a) refFrames.push({ rgb: a, transform: shotGains(refSignals, t, p.wbStrength) });
          if (b) camFrames.push({ rgb: b, transform: shotGains(signals, t + m.offsetSec, p.wbStrength) });
        }
        const fit = fitCameraMatch(statsOfFrames(camFrames), statsOfFrames(refFrames), { strength: p.matchStrength, flagDelta: p.matchFlagDelta, maxGain: p.maxMatchGain });
        const row = { matrix: fit.matrix, strength: fit.strength, delta: fit.delta, flagged: fit.flagged, referenceCamera: ref.sourceId };
        await deps.db
          .insert(colorFits)
          .values({ id: ulid(), orderId, sceneKey: g.name, camera: m.sourceId, ...row })
          .onDuplicateKeyUpdate({ set: row });
        fits.push({ sceneKey: g.name, camera: m.sourceId, delta: fit.delta, flagged: fit.flagged, reasons: fit.reasons });
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return fits;
}

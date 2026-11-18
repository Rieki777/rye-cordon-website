// The Enhance station's jobs (WP 1.3), each a function over the database, R2
// and the media tools, so the job specs in app/media-jobs.ts stay thin:
// - enhanceOrder (worker): windows from the order's moments, a row per window
//   and kind, and the family of jobs that makes them;
// - enhancePictureWindow, enhanceVoiceWindow (render): the media work;
// - enhanceVoiceRemoteWindow (worker): tiers B, C and D;
// - colorFitOrder (render): the per-camera matrices from synced frames;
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
import { wordsOf, type Signals } from "../09-normalize/analyze.ts";
import { sourceInput } from "../09-normalize/normalize.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { SCORE_RATE, VoiceScorer, chooseTier, quality, type TimedSpan, type VoiceScores } from "../09-normalize/voice-scores.ts";
import { IDENTITY, colorFitOf, gains, pairsFromFrames, type ColorPair, type Matrix34 } from "./color-match.ts";
import { enhancePictureMedia, grayWorld, planPicture, type PictureParams } from "./picture.ts";
import { recipeFor, recipeHash, recipeKey, thresholdsOf, voicePreset } from "./recipes.ts";
import { runRemoteTiers, type RemoteOutcome } from "./route.ts";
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
  const voiceRecipe = recipeFor("enhance.voice");
  const pictureRecipe = recipeFor("enhance.picture");
  const pad = Number(voiceRecipe.params.padSec ?? 2);
  const windows = keptWindows(moments, durations, pad);
  const voice = await ensureWindows(db, orderId, windows, "voice", recipeKey(voiceRecipe));
  const picture = await ensureWindows(db, orderId, windows, "picture", recipeKey(pictureRecipe));
  const all = [...picture, ...voice];
  const hash = recipeHash({ station: "enhance.voice", impl: "windows", version: 1, routes: [], params: { ids: all.map((w) => w.id).sort() } });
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

/** A piece's enhance step is done when no window its moments need is still queued. */
export async function enhanceDone(db: Db, orderId: string, moments: readonly Moment[]): Promise<boolean> {
  const rows = await windowsOfOrder(db, orderId);
  return moments.every((m) => {
    const covering = rows.filter((r) => r.sourceId === m.sourceId && r.inSec <= m.inSec + 1e-6 && r.outSec >= m.outSec - 1e-6);
    return covering.length > 0 && covering.every((r) => r.status !== "queued");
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

/** The camera match for a source in this order, blended, or null when there is none. */
export async function colorMatchFor(db: Db, orderId: string, sourceId: string): Promise<{ applied: Matrix34; flagged: boolean } | null> {
  const [row] = await db.select().from(colorFits).where(and(eq(colorFits.orderId, orderId), eq(colorFits.camera, sourceId)));
  if (!row) return null;
  const m = row.matrix as Matrix34;
  const s = row.strength;
  const applied = m.map((r, c) => r.map((v, i) => s * v + (1 - s) * (IDENTITY[c]![i] as number))) as Matrix34;
  return { applied, flagged: row.flagged };
}

export async function enhancePictureWindow(deps: MediaDeps, windowId: string, signal?: AbortSignal): Promise<WindowRow> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued") return w;
  const media = await mediaRow(deps.db, w.sourceId);
  const probe = probeOf(media);
  const signals = await signalsOf(deps.blobs, media.signalsKey);
  const recipe = recipeFor("enhance.picture");
  const params = recipe.params as unknown as PictureParams;
  const match = await colorMatchFor(deps.db, w.orderId, w.sourceId);
  const plan = planPicture({ probe, window: w, shots: signals?.shots ?? [], motion: signals?.motion ?? null, match: match?.applied ?? null, filters: await deps.tools.filters(), params });
  const upload = await getUpload(deps.db, w.sourceId);
  const dir = await mkdtemp(path.join(tmpdir(), `pic-${w.id}-`));
  try {
    const src = await sourceInput(deps.tools, deps.blobs, upload.r2Key, dir, signal);
    const out = path.join(dir, "window.mp4");
    await enhancePictureMedia(deps.tools, src.input, plan, params, out, dir, signal);
    const key = enhancedKeyOf(w.orderId, w, recipeHash(recipe), "mp4");
    await putFile(deps.blobs, key, out, "video/mp4");
    const flags = [...plan.flags, ...(match?.flagged ? ["color_match_large"] : []), ...(plan.stabilize.apply ? ["stabilized"] : [])];
    await updateWindow(deps.db, w.id, {
      status: "done",
      pictureKey: key,
      taste: plan.stabilize.apply || !!match?.flagged,
      flags,
      detail: { stabilize: plan.stabilize, segments: plan.segments, size: plan.size, matched: !!match },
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

/**
 * Tier A on a voice window, always (it is every window's fallback); then
 * either the window is done, or its scores call for a paid tier and an
 * enhance_voice_remote job is queued, as a sibling under the same parent so
 * the order's fan-in waits for it.
 */
export async function enhanceVoiceWindow(
  deps: MediaDeps & { deepFilter: DeepFilter },
  windowId: string,
  opts: { lane: LaneId; parentJobId?: string | null; signal?: AbortSignal },
): Promise<VoiceWindowResult> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued" || w.voiceKey) return { row: w, remote: w.status === "queued" };
  const media = await mediaRow(deps.db, w.sourceId);
  if (!media.audioKey) throw new Error(`source ${w.sourceId} has no FLAC`);
  const recipe = recipeFor("enhance.voice");
  const thresholds = thresholdsOf(recipe);
  const preset = voicePreset(recipe, opts.lane);
  const { words } = await wordsOf(deps.db, deps.blobs, w.sourceId);
  const local = wordsInWindow(words, w);
  const dir = await mkdtemp(path.join(tmpdir(), `voice-${w.id}-`));
  try {
    const audio = await deps.blobs.presignGet(media.audioKey, 6 * 3600);
    let input = audio;
    try {
      await deps.tools.probe(audio, opts.signal);
    } catch {
      input = path.join(dir, "source.flac");
      await deps.blobs.download(media.audioKey, input);
    }
    // The window's own scores decide the denoiser's cap and whether a paid tier is wanted.
    const orig = path.join(dir, "o.flac");
    await deps.tools.ffmpeg(["-ss", w.inSec.toFixed(3), "-t", (w.outSec - w.inSec).toFixed(3), "-i", input, "-c:a", "flac", orig], { signal: opts.signal });
    const before = await scoreFile(deps.tools, orig, local, opts.signal);
    const choice = chooseTier(before, thresholds);
    const plan = planVoice({ preset, noisy: choice.reasons.includes("noisy"), musicLikely: choice.musicLikely, deepFilter: deps.deepFilter });
    const sub = path.join(dir, "a");
    await mkdir(sub);
    const a = await tierA(deps.tools, orig, { sourceId: w.sourceId, inSec: 0, outSec: w.outSec - w.inSec }, plan, sub, { deepFilter: deps.deepFilter, signal: opts.signal });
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
    if (remote) {
      const job = { kind: "enhance_voice_remote" as const, subject: w.id, idempotencyKey: `enhance_voice_remote:${w.id}`, laneId: opts.lane, payload: { orderId: w.orderId }, parentId: opts.parentJobId ?? null };
      await enqueue(deps.db, job);
    }
    return { row: await getWindow(deps.db, w.id), remote };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Tiers B, C and D for a window tier A has already made (worker role). */
export async function enhanceVoiceRemoteWindow(
  deps: { db: Db; blobs: BlobStore; tools: MediaTools; providers: ProviderLayer | RemoteProviders },
  windowId: string,
  opts: { lane: LaneId; job: { idempotencyKey: string; id?: string | null }; signal: AbortSignal; score?: (key: string) => Promise<VoiceScores> },
): Promise<{ row: WindowRow; outcome: RemoteOutcome | null }> {
  const w = await getWindow(deps.db, windowId);
  if (w.status !== "queued") return { row: w, outcome: null };
  if (!w.originalVoiceKey || !w.scoreBefore) throw new Error(`window ${w.id} has no tier A yet`);
  const recipe = recipeFor("enhance.voice");
  const detail = (w.detail ?? {}) as { tierA?: { key: string; scores: VoiceScores }; musicLikely?: boolean };
  const tierAKey = detail.tierA?.key ?? w.voiceKey ?? w.originalVoiceKey;
  const { words } = opts.score ? { words: null } : await wordsOf(deps.db, deps.blobs, w.sourceId);
  const local = wordsInWindow(words, w);
  const score =
    opts.score ??
    (async (key: string) => scoreFile(deps.tools, await deps.blobs.presignGet(key, 3600), local, opts.signal));
  const outcome = await runRemoteTiers(
    { providers: deps.providers as RemoteProviders, score, presign: (k) => deps.blobs.presignGet(k, 12 * 3600) },
    {
      lane: (isLaneId(opts.lane) ? opts.lane : "reserve") as BudgetLane,
      orderId: w.orderId,
      windowId: w.id,
      originalKey: w.originalVoiceKey,
      tierA: { key: tierAKey, scores: (detail.tierA?.scores ?? w.scoreAfter ?? w.scoreBefore) as VoiceScores },
      before: w.scoreBefore as VoiceScores,
      durationSec: w.outSec - w.inSec,
      musicLikely: !!detail.musicLikely,
      preset: voicePreset(recipe, opts.lane),
      thresholds: thresholdsOf(recipe),
      job: opts.job,
      signal: opts.signal,
    },
  );
  const c = outcome.chosen;
  const tier = c.tier === "original" ? "A" : c.tier;
  await updateWindow(deps.db, w.id, {
    status: "done",
    voiceTier: tier,
    voiceKey: c.key,
    scoreAfter: c.scores,
    taste: outcome.taste,
    flags: [...new Set([...(w.flags ?? []).filter((f) => f !== "worse_kept_original"), ...outcome.flags])],
    providerCallId: c.callId,
    detail: { ...detail, tried: outcome.tried.map((t) => ({ tier: t.tier, key: t.key, scores: t.scores })) },
  });
  return { row: await getWindow(deps.db, w.id), outcome };
}

export type RemoteProviders = Pick<ProviderLayer, "enhance" | "voice" | "gpu" | "configured">;

// ---------------------------------------------------------------------------
// Color fit, per order
// ---------------------------------------------------------------------------

const FIT_W = 16;
const FIT_H = 9;

/** One tiny rgb24 frame of a proxy at t. */
async function tinyFrame(tools: MediaTools, input: string, t: number, signal?: AbortSignal): Promise<Buffer | null> {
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
 * synced member gets a matrix fitted from 10 frame pairs across the overlap,
 * each frame white-balanced as enhance will balance it first. Returns the fits.
 */
export async function colorFitOrder(deps: MediaDeps, orderId: string, signal?: AbortSignal) {
  const recipe = recipeFor("enhance.picture");
  const p = recipe.params as { matchStrength: number; matchFlagDelta: number; wbStrength: number };
  const groups = await deps.db.select().from(syncGroups).where(eq(syncGroups.orderId, orderId));
  const fits: { sceneKey: string; camera: string; delta: number; flagged: boolean }[] = [];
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
      const refUrl = await proxyOf(ref.sourceId, refMedia.proxyKey);
      for (const m of members) {
        if (m.sourceId === ref.sourceId || m.flagged) continue;
        const media = await mediaRow(deps.db, m.sourceId);
        const signals = await signalsOf(deps.blobs, media.signalsKey);
        const url = await proxyOf(m.sourceId, media.proxyKey);
        const refDur = Number(probeOf(refMedia).durationSec);
        const dur = Number(probeOf(media).durationSec);
        // Reference time t is the member's t + offset.
        const from = Math.max(0, -m.offsetSec);
        const to = Math.min(refDur, dur - m.offsetSec);
        if (!(to - from > 1)) continue;
        const pairs: ColorPair[] = [];
        for (let i = 0; i < 10; i++) {
          const t = from + ((i + 0.5) * (to - from)) / 10;
          const a = await tinyFrame(deps.tools, refUrl, t, signal);
          const b = await tinyFrame(deps.tools, url, t + m.offsetSec, signal);
          if (a && b) pairs.push(...pairsFromFrames(a, b, shotGains(refSignals, t, p.wbStrength), shotGains(signals, t + m.offsetSec, p.wbStrength)));
        }
        const fit = colorFitOf(pairs, { strength: p.matchStrength, flagDelta: p.matchFlagDelta });
        const row = { matrix: fit.matrix, strength: fit.strength, delta: fit.delta, flagged: fit.flagged, referenceCamera: ref.sourceId };
        await deps.db
          .insert(colorFits)
          .values({ id: ulid(), orderId, sceneKey: g.name, camera: m.sourceId, ...row })
          .onDuplicateKeyUpdate({ set: row });
        fits.push({ sceneKey: g.name, camera: m.sourceId, delta: fit.delta, flagged: fit.flagged });
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return fits;
}

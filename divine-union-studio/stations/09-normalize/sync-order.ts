// Sync per order (WP 1.3, render role): which of an order's sources filmed
// the same moment, and at what offset, from their sound (shared/sync.ts).
// Candidates are sources whose recorded times overlap, or every pair when a
// time is missing; each pair is correlated on 8 kHz mono, with a 60 s window
// that slides when the peak is weak, and a second window near the end of the
// overlap checks drift. Results go to sync_groups and sync_members (replacing
// the order's earlier ones) and, through orderSourcesPatch, into order.json.
// Nothing is re-encoded.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { ulid } from "ulid";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia, syncGroups, syncMembers } from "../../shared/db/schema.ts";
import type { MediaProbe } from "../../shared/media.ts";
import { buildGroups, candidatePairs, driftPpm, gccPhat, syncPair, type PairResult, type SyncGroup, type SyncSource } from "../../shared/sync.ts";
import { recipeFor } from "../13-enhance/recipes.ts";
import type { MediaTools } from "./tools.ts";

/** At most this much of each source is decoded for the search: 15 minutes is 29 MB of 8 kHz floats. */
const SEARCH_SEC = 15 * 60;
const BAND = "highpass=f=100,lowpass=f=3800";

export type SyncOrderResult = { groups: SyncGroup[]; pairs: PairResult[] };

export async function syncOrder(deps: { db: Db; blobs: BlobStore; tools: MediaTools }, orderId: string, sourceIds: readonly string[], signal?: AbortSignal): Promise<SyncOrderResult> {
  const recipe = recipeFor("sync");
  const p = recipe.params as { rate: number; windowSec: number; minConfidence: number; searchSec: number; lateWindow: boolean };
  const rows = sourceIds.length ? await deps.db.select().from(sourceMedia).where(inArray(sourceMedia.sourceId, [...sourceIds])) : [];
  const usable = rows.filter((r) => r.audioKey);
  const sources: SyncSource[] = usable.map((r) => {
    const probe = r.probe as unknown as MediaProbe;
    const v = (r.voiceScores ?? {}) as { speechSec?: number; snrDb?: number };
    const speech = Number(v.speechSec ?? 0);
    return {
      sourceId: r.sourceId,
      durationSec: Number(probe.durationSec ?? 0),
      recordedAt: probe.recordedAt ? new Date(probe.recordedAt) : null,
      cleanSpeechSec: Number(v.snrDb ?? 0) >= 15 ? speech : speech / 2,
    };
  });
  const audioOf = new Map(usable.map((r) => [r.sourceId, r.audioKey as string]));
  const pcm = new Map<string, Float32Array>();
  const linkOf = async (id: string) => deps.blobs.presignGet(audioOf.get(id) as string, 3600);
  const samples = async (id: string) => {
    let s = pcm.get(id);
    if (!s) {
      s = await readAudio(deps, audioOf.get(id) as string, { rate: p.rate, span: SEARCH_SEC, signal });
      pcm.set(id, s);
    }
    return s;
  };
  const pairs: PairResult[] = [];
  for (const c of candidatePairs(sources)) {
    const a = await samples(c.a);
    const b = await samples(c.b);
    const r = syncPair(a, b, { sampleRate: p.rate, windowSec: p.windowSec, minConfidence: p.minConfidence, searchSec: p.searchSec, hintSec: c.hintSec });
    let drift = 0;
    if (r.synced && p.lateWindow) {
      const da = sources.find((s) => s.sourceId === c.a)!.durationSec;
      const db = sources.find((s) => s.sourceId === c.b)!.durationSec;
      const overlapEndA = Math.min(da, db - r.offsetSec);
      const lateAt = overlapEndA - p.windowSec - 5;
      if (lateAt > r.atSec + 2 * p.windowSec) {
        const late = await lateOffset(deps, await linkOf(c.a), await linkOf(c.b), lateAt, r.offsetSec, p, signal);
        if (late !== null) drift = driftPpm(r.offsetSec, late, lateAt - r.atSec);
      }
    }
    pairs.push({ ...c, offsetSec: Math.round(r.offsetSec * 1e4) / 1e4, confidence: Math.round(r.confidence * 10) / 10, synced: r.synced, driftPpm: drift });
  }
  const groups = buildGroups(sources, pairs);
  await deps.db.transaction(async (tx) => {
    const old = await tx.select({ id: syncGroups.id }).from(syncGroups).where(eq(syncGroups.orderId, orderId));
    if (old.length) await tx.delete(syncMembers).where(inArray(syncMembers.groupId, old.map((g) => g.id)));
    await tx.delete(syncGroups).where(eq(syncGroups.orderId, orderId));
    for (const g of groups) {
      const id = ulid();
      await tx.insert(syncGroups).values({ id, orderId, name: g.name, referenceSourceId: g.referenceId });
      for (const m of g.members) {
        await tx.insert(syncMembers).values({ groupId: id, sourceId: m.sourceId, offsetSec: m.offsetSec, driftPpm: m.driftPpm, confidence: m.confidence, flagged: m.flagged, method: "gcc-phat" });
      }
    }
  });
  return { groups, pairs };
}

/** 8 kHz band-limited mono from a source's FLAC: from the presigned link, or downloaded when the link won't read. */
async function readAudio(deps: { blobs: BlobStore; tools: MediaTools }, key: string, opts: { rate: number; at?: number; span?: number; signal?: AbortSignal }): Promise<Float32Array> {
  const url = await deps.blobs.presignGet(key, 3600);
  try {
    return await deps.tools.pcmAll(url, { ...opts, filters: BAND });
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    const dir = await mkdtemp(path.join(tmpdir(), "sync-"));
    try {
      const local = path.join(dir, "a.flac");
      await deps.blobs.download(key, local);
      return await deps.tools.pcmAll(local, { ...opts, filters: BAND });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

/** The late window: A at lateAt for one window, against B within 2 s of where the first offset puts it. */
async function lateOffset(
  deps: { blobs: BlobStore; tools: MediaTools },
  aLink: string,
  bLink: string,
  lateAt: number,
  offsetSec: number,
  p: { rate: number; windowSec: number },
  signal?: AbortSignal,
): Promise<number | null> {
  try {
    const a = await deps.tools.pcmAll(aLink, { rate: p.rate, at: lateAt, span: p.windowSec, filters: BAND, signal });
    const bAt = Math.max(0, lateAt + offsetSec - 2);
    const b = await deps.tools.pcmAll(bLink, { rate: p.rate, at: bAt, span: p.windowSec + 4, filters: BAND, signal });
    const c = gccPhat(a, b, 0, b.length - 1, Math.round(0.05 * p.rate));
    return bAt + c.lag / p.rate - lateAt;
  } catch {
    return null;
  }
}

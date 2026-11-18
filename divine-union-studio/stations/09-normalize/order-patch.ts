// What this package adds to order.json's sources (WP 1.3, contract order/1,
// whose schema is 1.2's): voice_tier, proxy_key, signals_key and sync, in
// order/1's own field names. 1.2's order writer calls orderSourcesPatch and
// applySourcesPatch; until it merges, acceptance test 20 runs them on a
// minimal sheet.
//
// sync.offset_sec follows the group's reference: a moment at t in the
// reference is at t + offset_sec in this source. sync.confidence is 0 to 1
// as order/1 wants it: the GCC-PHAT peak ratio r as r / (r + the recipe's
// threshold), so 0.5 is the threshold and a strong lock is near 1.
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia, syncGroups, syncMembers } from "../../shared/db/schema.ts";
import { mediaRecipe, syncParams } from "../13-enhance/recipes.ts";

export type SourceSync = { group: string; offset_sec: number; drift_ppm: number; confidence: number; flagged: boolean };
export type SourcePatch = {
  voice_tier: "A" | "B" | "C" | null;
  proxy_key: string | null;
  audio_key: string | null;
  signals_key: string | null;
  camera: string | null;
  recorded_at: string | null;
  duration_sec: number | null;
  sync: SourceSync | null;
};

export async function orderSourcesPatch(db: Db, orderId: string, sourceIds: readonly string[]): Promise<Record<string, SourcePatch>> {
  const media = sourceIds.length ? await db.select().from(sourceMedia).where(inArray(sourceMedia.sourceId, [...sourceIds])) : [];
  const groups = await db.select().from(syncGroups).where(eq(syncGroups.orderId, orderId));
  const members = groups.length ? await db.select().from(syncMembers).where(inArray(syncMembers.groupId, groups.map((g) => g.id))) : [];
  const nameOf = new Map(groups.map((g) => [g.id, g.name]));
  const threshold = syncParams(await mediaRecipe(db, "sync")).minConfidence;
  const unit = (r: number) => Math.round((r > 0 ? r / (r + threshold) : 0) * 1000) / 1000;
  const out: Record<string, SourcePatch> = {};
  for (const id of sourceIds) {
    const m = media.find((r) => r.sourceId === id);
    const s = members.find((r) => r.sourceId === id);
    const probe = (m?.probe ?? {}) as { recordedAt?: string | null; durationSec?: number };
    out[id] = {
      // A source's tier is A or B (from analyze); C and D are per window.
      voice_tier: m?.voiceTier === "A" || m?.voiceTier === "B" ? m.voiceTier : null,
      proxy_key: m?.proxyKey ?? null,
      audio_key: m?.audioKey ?? null,
      signals_key: m?.signalsKey ?? null,
      camera: m?.camera ?? null,
      recorded_at: probe.recordedAt ?? null,
      duration_sec: probe.durationSec ?? null,
      sync: s
        ? { group: nameOf.get(s.groupId) ?? "", offset_sec: s.offsetSec, drift_ppm: s.driftPpm, confidence: unit(s.confidence), flagged: s.flagged }
        : null,
    };
  }
  return out;
}

/** The order sheet with each source's fields from the patch (fields the patch has no value for are left alone). */
export function applySourcesPatch<T extends { sources: { source_id: string }[] }>(order: T, patch: Record<string, SourcePatch>): T {
  return {
    ...order,
    sources: order.sources.map((s) => {
      const p = patch[s.source_id];
      if (!p) return s;
      const set = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== null || k === "sync"));
      return { ...s, ...set };
    }),
  };
}

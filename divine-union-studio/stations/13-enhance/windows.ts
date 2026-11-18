// Kept windows (WP 1.3): enhancement runs only on what mining kept, never on
// a whole raw file. A window is the union of an order's moments on one
// source, padded 2 s each side and merged where they touch; the Director
// moves edges only inside the padding, and render asks for any window it is
// missing. enhancedWindowFor() is the only way render finds enhanced media,
// and the review room's before and after toggle sets a window's choice here.
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { ulid } from "ulid";
import type { Db } from "../../shared/db/client.ts";
import { ENHANCE_KINDS, enhanceWindows } from "../../shared/db/schema.ts";
import { recordFeedback, targetRef } from "../../shared/feedback-events.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { proxyKeyOf } from "../09-normalize/normalize.ts";

export type Moment = { sourceId: string; inSec: number; outSec: number };
export type Window = { sourceId: string; inSec: number; outSec: number };
export type EnhanceKind = (typeof ENHANCE_KINDS)[number];
export type WindowRow = typeof enhanceWindows.$inferSelect;

const ms = (x: number) => Math.round(x * 1000) / 1000;

/** Moments to windows: per source, padded, clamped to the recording, merged where they meet. */
export function keptWindows(moments: readonly Moment[], durations: ReadonlyMap<string, number>, padSec = 2): Window[] {
  const bySource = new Map<string, { inSec: number; outSec: number }[]>();
  for (const m of moments) {
    if (!(m.outSec > m.inSec)) continue;
    const d = durations.get(m.sourceId) ?? Infinity;
    const span = { inSec: Math.max(0, m.inSec - padSec), outSec: Math.min(d, m.outSec + padSec) };
    bySource.set(m.sourceId, [...(bySource.get(m.sourceId) ?? []), span]);
  }
  const out: Window[] = [];
  for (const [sourceId, spans] of [...bySource.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    spans.sort((a, b) => a.inSec - b.inSec);
    let cur: { inSec: number; outSec: number } | null = null;
    for (const s of spans) {
      if (cur && s.inSec <= cur.outSec) cur.outSec = Math.max(cur.outSec, s.outSec);
      else {
        if (cur) out.push({ sourceId, inSec: ms(cur.inSec), outSec: ms(cur.outSec) });
        cur = { ...s };
      }
    }
    if (cur) out.push({ sourceId, inSec: ms(cur.inSec), outSec: ms(cur.outSec) });
  }
  return out;
}

/** "12.400-31.250": a window in a storage key. */
export const windowSpan = (w: Pick<Window, "inSec" | "outSec">) => `${w.inSec.toFixed(3)}-${w.outSec.toFixed(3)}`;

export const enhancedKeyOf = (orderId: string, w: Window, hash: string, ext: "mp4" | "flac", label = "") =>
  `enhanced/${orderId}/${w.sourceId}/${windowSpan(w)}${label ? `-${label}` : ""}-${hash}.${ext}`;

/** Makes (or finds) the queued row for each window and kind. Returns them in order. */
export async function ensureWindows(db: Db, orderId: string, windows: readonly Window[], kind: EnhanceKind, recipeKey: string): Promise<WindowRow[]> {
  const rows: WindowRow[] = [];
  for (const w of windows) {
    const where = and(
      eq(enhanceWindows.sourceId, w.sourceId),
      eq(enhanceWindows.kind, kind),
      eq(enhanceWindows.inSec, w.inSec),
      eq(enhanceWindows.outSec, w.outSec),
      eq(enhanceWindows.recipeKey, recipeKey),
    );
    let [row] = await db.select().from(enhanceWindows).where(where);
    if (!row) {
      try {
        await db.insert(enhanceWindows).values({ id: ulid(), orderId, sourceId: w.sourceId, kind, inSec: w.inSec, outSec: w.outSec, recipeKey, status: "queued" });
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } };
        if (e.code !== "ER_DUP_ENTRY" && e.cause?.code !== "ER_DUP_ENTRY") throw err;
      }
      [row] = await db.select().from(enhanceWindows).where(where);
    }
    rows.push(row as WindowRow);
  }
  return rows;
}

export async function getWindow(db: Db, id: string): Promise<WindowRow> {
  const [row] = await db.select().from(enhanceWindows).where(eq(enhanceWindows.id, id));
  if (!row) throw new Error(`No enhance window ${id}`);
  return row;
}

export async function updateWindow(db: Db, id: string, set: Partial<Omit<WindowRow, "id" | "createdAt">>): Promise<void> {
  await db.update(enhanceWindows).set(set).where(eq(enhanceWindows.id, id));
}

export async function windowsOfOrder(db: Db, orderId: string): Promise<WindowRow[]> {
  return db.select().from(enhanceWindows).where(eq(enhanceWindows.orderId, orderId));
}

export type EnhancedMedia = {
  /** Where the enhanced picture is, and where in source time its first frame sits. */
  picture: { key: string; windowId: string; inSec: number; outSec: number; taste: boolean } | null;
  /** The voice to play: the enhanced one, or the original when Rye chose it. */
  voice: { key: string; windowId: string; inSec: number; outSec: number; tier: string | null; taste: boolean; original: boolean } | null;
  /** True when anything enhanced is used. */
  enhanced: boolean;
};

/**
 * The enhanced media covering [inSec, outSec] of a source: the done window of
 * each kind that holds the whole range (the newest when several do). Render
 * calls this and nothing else to find enhanced media; null parts mean "use
 * the raw source", and render asks for that window to be made.
 */
export async function enhancedWindowFor(db: Db, sourceId: string, inSec: number, outSec: number): Promise<EnhancedMedia> {
  const rows = await db
    .select()
    .from(enhanceWindows)
    .where(and(eq(enhanceWindows.sourceId, sourceId), inArray(enhanceWindows.status, ["done"]), lte(enhanceWindows.inSec, inSec + 1e-6), gte(enhanceWindows.outSec, outSec - 1e-6)))
    .orderBy(desc(enhanceWindows.updatedAt));
  const pic = rows.find((r) => r.kind === "picture" && r.pictureKey);
  const voc = rows.find((r) => r.kind === "voice" && r.voiceKey);
  const voiceOriginal = voc ? voc.choice === "original" || !voc.voiceKey : false;
  const picture = pic && pic.choice !== "original" ? { key: pic.pictureKey as string, windowId: pic.id, inSec: pic.inSec, outSec: pic.outSec, taste: pic.taste } : null;
  const voiceKey = voc ? (voiceOriginal ? voc.originalVoiceKey : voc.voiceKey) : null;
  const voice = voc && voiceKey ? { key: voiceKey, windowId: voc.id, inSec: voc.inSec, outSec: voc.outSec, tier: voc.voiceTier, taste: voc.taste, original: voiceOriginal } : null;
  return { picture, voice, enhanced: !!picture || (!!voice && !voice.original) };
}

/**
 * The review room's toggle: Rye picks the enhanced or the original take of a
 * window. Sets the choice and records the pick as taste (stage enhance,
 * target window:<id>), as M1 2.7's implicit signals do.
 */
export async function chooseWindow(
  db: Db,
  windowId: string,
  choice: "enhanced" | "original",
  opts: { lane: LaneId; via: "telegram" | "web" | "mcp"; note?: string | null },
): Promise<WindowRow> {
  const row = await getWindow(db, windowId);
  await updateWindow(db, windowId, { choice });
  const what = row.kind === "voice" ? `voice${row.voiceTier ? ` (tier ${row.voiceTier})` : ""}` : "picture";
  const text = choice === "original" ? `Picked the original ${what} over the enhanced one` : `Kept the enhanced ${what}`;
  await recordFeedback(db, {
    lane: opts.lane,
    text: opts.note?.trim() ? `${text}. ${opts.note.trim()}` : text,
    via: opts.via,
    stage: "enhance",
    target: targetRef("window", windowId),
    kind: "taste",
    summary: `${choice} ${row.kind} at ${windowSpan(row)} on ${row.sourceId}`,
  });
  return { ...row, choice };
}

/** The before and after pairs the review room shows: taste windows only (auto-safe ones never appear). */
export async function beforeAfterFor(db: Db, orderId: string, sourceIds?: readonly string[]): Promise<
  { windowId: string; kind: EnhanceKind; sourceId: string; inSec: number; outSec: number; before: string | null; after: string | null; choice: string | null; tier: string | null; flags: string[] }[]
> {
  const rows = (await windowsOfOrder(db, orderId)).filter((r) => r.taste && r.status === "done" && (!sourceIds || sourceIds.includes(r.sourceId)));
  return rows.map((r) => ({
    windowId: r.id,
    kind: r.kind,
    sourceId: r.sourceId,
    inSec: r.inSec,
    outSec: r.outSec,
    // The picture's before is the proxy at the same times.
    before: r.kind === "voice" ? r.originalVoiceKey : proxyKeyOf(r.sourceId),
    after: r.kind === "voice" ? r.voiceKey : r.pictureKey,
    choice: r.choice,
    tier: r.voiceTier,
    flags: r.flags ?? [],
  }));
}

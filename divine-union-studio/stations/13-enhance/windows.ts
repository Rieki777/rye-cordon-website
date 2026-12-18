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
import { ENHANCED_STALE_DAYS } from "../../shared/storage-rules.ts";

export type Moment = { sourceId: string; inSec: number; outSec: number };
export type Window = { sourceId: string; inSec: number; outSec: number };
export type EnhanceKind = (typeof ENHANCE_KINDS)[number];
export type WindowRow = typeof enhanceWindows.$inferSelect;

const ms = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The longest window one job makes. A longer stretch (a long-form moment) is
 * split into back-to-back windows of about this length, so one job's time
 * limit stays sane and a failure costs one piece, not the whole take; render
 * joins the pieces (enhancedWindowFor hands back every piece of a range).
 */
export const MAX_WINDOW_SEC = 120;

/** Moments to windows: per source, padded, clamped to the recording, merged where they meet, split when long. */
export function keptWindows(moments: readonly Moment[], durations: ReadonlyMap<string, number>, padSec = 2, maxSec = MAX_WINDOW_SEC): Window[] {
  const bySource = new Map<string, { inSec: number; outSec: number }[]>();
  for (const m of moments) {
    if (!(m.outSec > m.inSec)) continue;
    const d = durations.get(m.sourceId) ?? Infinity;
    const span = { inSec: Math.max(0, m.inSec - padSec), outSec: Math.min(d, m.outSec + padSec) };
    bySource.set(m.sourceId, [...(bySource.get(m.sourceId) ?? []), span]);
  }
  const out: Window[] = [];
  const push = (sourceId: string, w: { inSec: number; outSec: number }) => {
    // Equal pieces, each at most maxSec, on whole frames at 30 fps.
    const n = Math.max(1, Math.ceil((w.outSec - w.inSec) / maxSec - 1e-9));
    const step = (w.outSec - w.inSec) / n;
    for (let i = 0; i < n; i++) {
      const inSec = i === 0 ? w.inSec : Math.round((w.inSec + i * step) * 30) / 30;
      const outSec = i === n - 1 ? w.outSec : Math.round((w.inSec + (i + 1) * step) * 30) / 30;
      out.push({ sourceId, inSec: ms(inSec), outSec: ms(outSec) });
    }
  };
  for (const [sourceId, spans] of [...bySource.entries()].sort(([x], [y]) => x.localeCompare(y))) {
    spans.sort((x, y) => x.inSec - y.inSec);
    let cur: { inSec: number; outSec: number } | null = null;
    for (const sp of spans) {
      if (cur && sp.inSec <= cur.outSec) cur.outSec = Math.max(cur.outSec, sp.outSec);
      else {
        if (cur) push(sourceId, cur);
        cur = { ...sp };
      }
    }
    if (cur) push(sourceId, cur);
  }
  return out;
}

/** "12.400-31.250": a window in a storage key. */
export const windowSpan = (w: Pick<Window, "inSec" | "outSec">) => `${w.inSec.toFixed(3)}-${w.outSec.toFixed(3)}`;

export const enhancedKeyOf = (orderId: string, w: Window, hash: string, ext: "mp4" | "flac", label = "") =>
  `enhanced/${orderId}/${w.sourceId}/${windowSpan(w)}${label ? `-${label}` : ""}-${hash}.${ext}`;

/**
 * H6: a done window whose media is older than ENHANCED_STALE_DAYS. R2 deletes
 * enhanced/ at 90 days, so its files may be gone: it counts as not made.
 */
export function isStale(row: Pick<WindowRow, "status" | "madeAt" | "updatedAt">, now = new Date()): boolean {
  if (row.status !== "done") return false;
  const at = row.madeAt ?? row.updatedAt;
  return now.getTime() - at.getTime() > ENHANCED_STALE_DAYS * 86_400_000;
}

/** Makes (or finds) the queued row for each window and kind. A stale done one goes back to queued. Returns them in order. */
export async function ensureWindows(db: Db, orderId: string, windows: readonly Window[], kind: EnhanceKind, recipeKey: string, now = new Date()): Promise<WindowRow[]> {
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
    if (row && isStale(row, now)) {
      // Made again, under this order's enhanced/ prefix; Rye's pick (choice) stays.
      await updateWindow(db, row.id, {
        orderId,
        status: "queued",
        pictureKey: null,
        voiceKey: null,
        originalVoiceKey: null,
        originalPictureKey: null,
        scoreAfter: null,
        providerCallId: null,
        lastError: null,
        madeAt: null,
        flags: [...new Set([...(row.flags ?? []), "remade_after_expiry"])],
      });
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
  // H6: a window that goes done records when its media was made, for isStale.
  const stamped = set.status === "done" && set.madeAt === undefined ? { ...set, madeAt: new Date() } : set;
  await db.update(enhanceWindows).set(stamped).where(eq(enhanceWindows.id, id));
}

export async function windowsOfOrder(db: Db, orderId: string): Promise<WindowRow[]> {
  return db.select().from(enhanceWindows).where(eq(enhanceWindows.orderId, orderId));
}

export type EnhancedPiece = { key: string; windowId: string; inSec: number; outSec: number; taste: boolean };
export type EnhancedVoicePiece = EnhancedPiece & { tier: string | null; original: boolean };

export type EnhancedMedia = {
  /**
   * The enhanced picture over [inSec, outSec], as back-to-back pieces in
   * order (one, unless the range crosses a split), each with where in source
   * time it starts. Null when any part of the range has none: render then
   * uses the raw source for the whole range.
   */
  picture: EnhancedPiece[] | null;
  /** The voice to play, the same way; a piece is the original take where Rye chose it. */
  voice: EnhancedVoicePiece[] | null;
  /** True when anything enhanced is used. */
  enhanced: boolean;
};

/** Done windows of one kind that cover [inSec, outSec] back to back, newest first where several overlap; null on a gap. */
function cover<T extends { inSec: number; outSec: number }>(rows: readonly T[], inSec: number, outSec: number): T[] | null {
  const eps = 1e-3;
  const out: T[] = [];
  let at = inSec;
  while (at < outSec - eps) {
    const next = rows.find((r) => r.inSec <= at + eps && r.outSec > at + eps);
    if (!next) return null;
    out.push(next);
    at = next.outSec;
  }
  return out.length ? out : null;
}

/**
 * The enhanced media covering [inSec, outSec] of a source. Render calls this
 * and nothing else to find enhanced media; null parts mean "use the raw
 * source", and render asks for those windows to be made.
 */
export async function enhancedWindowFor(
  db: Db,
  sourceId: string,
  inSec: number,
  outSec: number,
  // M1 1.5: render asks only for windows made with the current recipes (a window of an older recipe is stale).
  opts: { recipeKeys?: { picture?: string; voice?: string }; now?: Date } = {},
): Promise<EnhancedMedia> {
  const fresh = await db
    .select()
    .from(enhanceWindows)
    .where(and(eq(enhanceWindows.sourceId, sourceId), inArray(enhanceWindows.status, ["done"]), lte(enhanceWindows.inSec, outSec), gte(enhanceWindows.outSec, inSec)))
    .orderBy(desc(enhanceWindows.updatedAt));
  // H6: past the storage rules its files may be gone; render uses the raw source and asks for it again.
  const rows = fresh.filter((r) => !isStale(r, opts.now));
  const rk = opts.recipeKeys ?? {};
  const pics = cover(rows.filter((r) => r.kind === "picture" && r.pictureKey && r.choice !== "original" && (!rk.picture || r.recipeKey === rk.picture)), inSec, outSec);
  const vocs = cover(rows.filter((r) => r.kind === "voice" && (r.voiceKey || r.originalVoiceKey) && (!rk.voice || r.recipeKey === rk.voice)), inSec, outSec);
  const picture = pics?.map((r) => ({ key: r.pictureKey as string, windowId: r.id, inSec: r.inSec, outSec: r.outSec, taste: r.taste })) ?? null;
  const voice =
    vocs?.map((r) => {
      const original = r.choice === "original" || !r.voiceKey;
      return { key: (original ? r.originalVoiceKey : r.voiceKey) as string, windowId: r.id, inSec: r.inSec, outSec: r.outSec, tier: r.voiceTier, taste: r.taste, original };
    }) ?? null;
  return { picture, voice, enhanced: !!picture || !!voice?.some((v) => !v.original) };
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
    // Both sides at the same size, rate and encode: the picture's before is rendered uncorrected beside the after.
    before: r.kind === "voice" ? r.originalVoiceKey : r.originalPictureKey,
    after: r.kind === "voice" ? r.voiceKey : r.pictureKey,
    choice: r.choice,
    tier: r.voiceTier,
    flags: r.flags ?? [],
  }));
}

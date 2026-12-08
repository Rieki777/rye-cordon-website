// The review room's media (M1 1.7 over 1.5): a ReviewSource backed by the
// renders table and the review assets of the newest attempt of each variant
// of a piece's current EDL version. Only this piece's rows are read, so the
// room can only ever sign this piece's keys (app/web/review.ts signs after
// the session check, 4-hour GETs).
//
//   master      the master variant's proxy, poster, sprite and its WebVTT,
//               the captions as WebVTT when the file doesn't burn them in
//   hooks       every hook variant on the master's aspect and length
//   platforms   one entry per version of the EDL, on the render that serves
//               it; its package fields from an injected PackageSource (1.6b)
//   segments    the master's timeline.json, in frames (frame notes)
//   fillFrames  where each planned fill's words fall on the master
//   sheets      the master's contact and hook sheets (what the critic saw)
//   notices     a fallback edit's Check errors (never rendered, 1.5's rule),
//               a render still running or failed
//   kayfabe     every kayfabe flag: the EDL's, and a fresh scan of what is said
//               (red-team H3); a flagged piece is never batchable (isClean)
//
// QC's verdicts are layered on by withQc (stations/15-qc/review.ts).
import { and, eq } from "drizzle-orm";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import type { Conn } from "../../shared/db/client.ts";
import { renders } from "../../shared/db/schema.ts";
import { outputTime, timeline, type Edl } from "../../shared/edl.ts";
import { spokenScan } from "../../shared/caption-scan.ts";
import { laneOf } from "../../shared/lanes.ts";
import { fillsOf } from "../../shared/piece-fills.ts";
import { platformLabel } from "../../shared/platforms.ts";
import { emptyMaterials, type Materials, type Media, type PackageSource, type PieceRow, type PlatformPackage, type ReviewSource } from "../../shared/review-source.ts";
import type { Segment } from "../../shared/review-notes.ts";
import { loadEdl, wordsFor, type TimelineJson } from "./plan.ts";
import { captionsVttKeyOf } from "./review-assets.ts";
import { expiredText } from "../../shared/storage-rules.ts";
import { reviewDirOf, type RenderRow } from "./station.ts";

/** priceFloorUsd: DU_PRICE_FLOOR_USD, for the spoken scan's price flags (left out: the default floor). */
export type RendersReviewDeps = { blobs: BlobStore; packages?: PackageSource; priceFloorUsd?: number };

/** The Check entries that are kayfabe notes, without their rule code ("C14 health_claim: ..." is "health_claim: ..."). */
const KAYFABE_WARNING = /^C(?:14|27) (?=[a-z_]+: )/;

/**
 * Red-team H3: every kayfabe flag on a piece, each once, for Rye's card: the
 * EDL's own (Check's flags, and C14 and C27 warnings), and a fresh scan of what
 * the piece says, so an EDL checked before the spoken scan still shows it.
 */
export async function kayfabeOf(blobs: BlobStore, edl: Edl, priceFloorUsd?: number): Promise<string[]> {
  const notes = [...edl.check.flags.map((f) => f.note), ...edl.check.warnings.filter((w) => KAYFABE_WARNING.test(w)).map((w) => w.replace(KAYFABE_WARNING, ""))];
  if (laneOf(edl.lane).kayfabe) {
    const words = await wordsFor(blobs, edl).catch(() => null);
    if (words) notes.push(...spokenScan(edl, words, priceFloorUsd === undefined ? {} : { priceFloorUsd }).flags.map((f) => f.note));
    else notes.push("kayfabe: the transcript can't be read, so what the piece says wasn't scanned; watch it through");
  }
  return [...new Set(notes)];
}

/** The newest attempt of each variant (a re-render is a new attempt; the old one is history). */
export function newestPerVariant(rows: readonly RenderRow[]): RenderRow[] {
  const newest = new Map<string, RenderRow>();
  for (const r of rows) if ((newest.get(r.variantKey)?.attempt ?? 0) < r.attempt) newest.set(r.variantKey, r);
  return [...newest.values()];
}

const framesOf = (r: RenderRow): number => r.frames ?? Math.max(1, Math.round(r.durationSec * r.fps));

/**
 * A done render as the room plays it. H6: its proxy is looked for first; one
 * R2 deleted under the storage rules (review/, 60 days) shows a line saying
 * so, never a player that can't load.
 */
async function mediaOf(blobs: BlobStore, r: RenderRow, notices?: string[]): Promise<Media | null> {
  if (r.status !== "done" || !r.proxyKey) return null;
  if (!(await blobs.head(r.proxyKey))) {
    const why = expiredText(r.proxyKey);
    if (notices && !notices.includes(why)) notices.push(why);
    return null;
  }
  const vtt = captionsVttKeyOf(reviewDirOf(r));
  return {
    renderId: r.id,
    proxyKey: r.proxyKey,
    posterKey: r.posterKey,
    spriteKey: r.spriteKey,
    spriteVttKey: r.vttKey,
    captionsKey: (await blobs.head(vtt)) ? vtt : null,
    fps: r.fps,
    frames: framesOf(r),
    startTime: 0,
    width: r.width,
    height: r.height,
  };
}

const unfinished = (what: string, r: RenderRow): string | null =>
  r.status === "done" ? null : r.status === "failed" ? `${what} failed to render${r.error ? `: ${r.error.split("\n")[0]!.slice(0, 200)}` : ""}` : `${what} is still rendering`;

/** The master's timeline in frames, each segment with the first beat that starts in it. */
function segmentsOf(t: TimelineJson): Segment[] {
  return t.segments.map((s) => {
    const beat = t.beats.find((b) => b.start >= s.start && b.start < s.end);
    return { id: s.id, startFrame: s.start_frame, endFrame: s.start_frame + s.frames, beat: beat?.id ?? null };
  });
}

/** Where each planned fill (f1 is the piece's first) falls on the master, from the EDL's placeholders. */
async function fillFramesOf(blobs: BlobStore, piece: PieceRow, edl: Edl, master: RenderRow): Promise<Materials["fillFrames"]> {
  if (edl.fills.length === 0) return {};
  const named = new Set(fillsOf(piece).map((f) => f.id));
  const words = await wordsFor(blobs, edl);
  const tl = timeline(edl, { hook: master.hookId, length: master.lengthId });
  const out: Materials["fillFrames"] = {};
  for (const f of edl.fills) {
    const id = `f${f.intent + 1}`;
    const a = outputTime(tl, words, f.from_word, "start");
    const b = outputTime(tl, words, f.to_word, "end");
    if (!named.has(id) || a === null || b === null || out[id]) continue;
    out[id] = { startFrame: Math.round(a * master.fps), endFrame: Math.max(Math.round(a * master.fps), Math.round(b * master.fps) - 1) };
  }
  return out;
}

const titleOf = (piece: PieceRow): string => {
  const intent = (piece.spec as { intent?: unknown }).intent;
  return typeof intent === "string" && intent.trim() ? intent.trim() : `Piece ${piece.n}`;
};

export class RendersReviewSource implements ReviewSource {
  private readonly deps: RendersReviewDeps;

  constructor(deps: RendersReviewDeps) {
    this.deps = deps;
  }

  async materials(conn: Conn, piece: PieceRow): Promise<Materials> {
    const { blobs } = this.deps;
    const base: Materials = { ...emptyMaterials(piece), title: titleOf(piece), sheets: null, notices: [] };
    if (piece.edlVersion === 0) return base;
    const edl = await loadEdl(blobs, piece.orderId, piece.id, piece.edlVersion).catch(() => null);
    if (!edl) return { ...base, notices: [`EDL v${piece.edlVersion} can't be read`] };
    const kayfabe = await kayfabeOf(blobs, edl, this.deps.priceFloorUsd);
    // A fallback edit that failed Check is never rendered (1.5's rule): Rye reads why, and sees no media.
    if (!edl.check.ok) return { ...base, kayfabe, notices: [`This edit failed Check, so it wasn't rendered: ${edl.check.errors.slice(0, 5).join("; ") || "no errors listed"}`] };

    const rows = newestPerVariant(await conn.select().from(renders).where(and(eq(renders.pieceId, piece.id), eq(renders.edlVersion, piece.edlVersion))));
    const notices: string[] = [];
    const master = rows.find((r) => r.role === "master") ?? null;
    if (!master) notices.push("Not rendered yet");
    else {
      const why = unfinished("The master", master);
      if (why) notices.push(why);
    }
    const masterMedia = master ? await mediaOf(blobs, master, notices) : null;

    // Hook variants: the master's aspect and length, one per hook, the master's own first.
    const hookRows = master ? rows.filter((r) => r.aspect === master.aspect && r.lengthId === master.lengthId) : [];
    hookRows.sort((a, b) => (a.id === master?.id ? -1 : b.id === master?.id ? 1 : a.hookId.localeCompare(b.hookId)));
    const hooks: Materials["hooks"] = [];
    for (const r of hookRows) {
      const media = await mediaOf(blobs, r, notices);
      const card = edl.variants.hooks.find((h) => h.id === r.hookId)?.hook_card;
      if (media) hooks.push({ id: r.hookId, label: card ? `${r.hookId}: ${card}` : `Hook ${r.hookId}`, media });
    }

    // One entry per platform version, on the newest render that serves it.
    const packages = this.deps.packages ? await this.deps.packages.packagesOf(conn, piece) : [];
    const platforms: PlatformPackage[] = [];
    for (const v of edl.versions) {
      const r = rows.find((x) => x.platforms.includes(v.platform)) ?? null;
      const pkg = packages.find((p) => p.platform === v.platform);
      if (r) {
        const why = unfinished(platformLabel(v.platform), r);
        if (why && r.id !== master?.id) notices.push(why);
      }
      platforms.push({
        platform: v.platform,
        label: platformLabel(v.platform),
        packageId: pkg?.packageId ?? null,
        fields: pkg?.fields ?? {},
        media: r && r.id !== master?.id ? await mediaOf(blobs, r, notices) : null,
        lint: pkg?.lint ?? [],
      });
    }

    const done = master?.status === "done" ? master : null;
    // H6: a sheet R2 deleted is left out rather than shown broken.
    const kept = async (key: string | null) => (key && (await blobs.head(key)) ? key : null);
    const timelineJson = done?.timelineKey ? ((await getJson(blobs, done.timelineKey).catch(() => null)) as TimelineJson | null) : null;
    return {
      ...base,
      master: masterMedia,
      hooks,
      platforms,
      kayfabe,
      segments: timelineJson ? segmentsOf(timelineJson) : null,
      fillFrames: done ? await fillFramesOf(blobs, piece, edl, done).catch(() => ({})) : {},
      sheets: done ? { contactKey: await kept(done.contactKey), hookSheetKey: await kept(done.hookSheetKey) } : null,
      notices,
    };
  }

  async editPackage(conn: Conn, packageId: string, fields: Record<string, string>, opts?: Parameters<ReviewSource["editPackage"]>[3]) {
    return this.deps.packages ? this.deps.packages.editPackage(conn, packageId, fields, opts) : null;
  }

  /** Enhanced windows aren't in the renders: none to choose (1.3's own source would add them). */
  async chooseWindow(): Promise<null> {
    return null;
  }
}

// The packages table (M1 1.6b, docs/plans/wp-1.6b-package.md): one package
// per piece, platform and EDL version. stations/16-package writes them; the
// review room (1.7) reads them through packageSource() (stations/16-package/review.ts) and edits their text;
// G-final's Approve settles them (settlePackages). Nothing else writes here.
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { packages } from "./db/schema.ts";
import { PROFILES, resolvePlatform, type PlatformId } from "./platforms.ts";

export type PackageRow = typeof packages.$inferSelect;

export type PackageChapterField = { at_sec: number; title: string };

/** Everything a package says and declares. The keys are the M1 plan's `fields`. */
export type PackageFields = {
  title: string | null;
  description: string;
  hashtags: string[];
  first_comment: string | null;
  alt_text: string | null;
  /** The phrase a search lane's piece is found by (Regen Civics), or null. */
  search_phrase: string | null;
  chapters: PackageChapterField[];
  /** YouTube's localized title and description: empty in M1. */
  localizations: Record<string, { title: string; description: string }>;
  /** True exactly when an EDL asset is ai_generated. Computed, never typed. */
  ai_label: boolean;
  /** From the lane bible's "Made for kids:" line. */
  made_for_kids: boolean;
  /** From the lane bible's "Paid placement:" line. */
  paid_placement: boolean;
  /** A suggested posting time (ISO), or null. Posting is M3. */
  post_at: string | null;
  cover_key: string | null;
  /** Long-form: three 1280x720 thumbnails, A first (A by API in M3; B and C for Test & Compare by hand). */
  thumb_keys: string[];
  captions_srt_key: string | null;
  captions_vtt_key: string | null;
  /** TikTok's cover frame, in ms on the variant's timeline. */
  cover_timestamp_ms: number | null;
};

/** The fields Rye can edit in the review room. The declarations are never editable. */
export const EDITABLE_FIELDS = ["title", "description", "hashtags", "first_comment", "alt_text"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

/** Hashtags as written in the room ("#aura #tax", commas allowed) to a list. */
export const parseHashtags = (s: string): string[] => s.split(/[\s,]+/).filter((x) => x !== "");

/** What a package says now: its fields with Rye's edits on top. */
export function effectiveFields(row: Pick<PackageRow, "fields" | "edited">): PackageFields {
  const f: PackageFields = { ...row.fields, hashtags: [...row.fields.hashtags] };
  for (const [k, v] of Object.entries(row.edited ?? {})) {
    if (k === "hashtags") f.hashtags = parseHashtags(v);
    else if (k === "title" || k === "first_comment" || k === "alt_text") f[k] = v.trim() === "" ? null : v;
    else if (k === "description") f.description = v;
  }
  return f;
}

/**
 * The fields as the review room shows and edits them, text only: a title
 * where the platform has one, a first comment where it takes one, alt text
 * where the package has it.
 */
export function roomFields(platform: string, f: PackageFields): Record<string, string> {
  const id = resolvePlatform(platform);
  const p = id ? PROFILES[id] : null;
  const out: Record<string, string> = {};
  if (f.title !== null || (p && p.text.titleMax !== null)) out.title = f.title ?? "";
  out.description = f.description;
  out.hashtags = f.hashtags.join(" ");
  if (f.first_comment !== null || p?.text.firstComment.supported) out.first_comment = f.first_comment ?? "";
  if (f.alt_text !== null) out.alt_text = f.alt_text;
  return out;
}

export async function getPackage(conn: Conn, id: string): Promise<PackageRow | null> {
  const [row] = await conn.select().from(packages).where(eq(packages.id, id));
  return row ?? null;
}

/** A piece's packages for one EDL version, in platform order as made. */
export async function packagesOf(conn: Conn, pieceId: string, version: number): Promise<PackageRow[]> {
  return conn
    .select()
    .from(packages)
    .where(and(eq(packages.pieceId, pieceId), eq(packages.version, version)))
    .orderBy(asc(packages.createdAt), asc(packages.id));
}

/**
 * G-final's Approve (1.7): the piece's packages on that version become
 * approved, or excluded for each platform turned off. Platform names may be
 * old ones (youtube_shorts); they resolve to the profile ids.
 */
export async function settlePackages(conn: Conn, pieceId: string, version: number, toggles: Readonly<Record<string, boolean>> = {}): Promise<void> {
  const off = new Set<PlatformId>(
    Object.entries(toggles)
      .filter(([, kept]) => !kept)
      .flatMap(([name]) => {
        const id = resolvePlatform(name);
        return id ? [id] : [];
      }),
  );
  const rows = await packagesOf(conn, pieceId, version);
  const excluded = rows.filter((r) => off.has(r.platform as PlatformId)).map((r) => r.id);
  const approved = rows.filter((r) => !off.has(r.platform as PlatformId)).map((r) => r.id);
  if (excluded.length) await conn.update(packages).set({ status: "excluded" }).where(inArray(packages.id, excluded));
  if (approved.length) await conn.update(packages).set({ status: "approved" }).where(inArray(packages.id, approved));
}

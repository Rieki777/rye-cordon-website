// Music beds (upgrades v2 item 6; Suno per Rye, 2026-11-22): the lane's bed
// library. Rye makes beds in Suno from the lane's bed sheet (shared/bed-sheet.ts)
// and sends each to the bot with #bed; app/bed-jobs.ts copies it to R2 and
// measures it. The Director and the fallback pick one here (pickBed); an EDL
// names it as sound.bed "bed-{id}", with the bed as a music asset, and the mix
// lays it under the voice (stations/14-render/mix.ts).
//
// Licence: Suno output is commercial only when downloaded on a paid plan (Pro,
// Premier or Platinum). The tier is recorded at intake. A free or unknown tier
// still renders for review; Check warns, and the package lint flags
// bed_licence_unknown. It never blocks (CLAUDE.md: flag, never block).
import { and, asc, eq, sql } from "drizzle-orm";
import type { Asset } from "./edl.ts";
import type { Db } from "./db/client.ts";
import { BED_SOURCES, BED_TIERS, beds } from "./db/schema.ts";
import { laneFromText, type LaneId } from "./lanes.ts";

export type BedRow = typeof beds.$inferSelect;
export type BedSource = (typeof BED_SOURCES)[number];
export type BedTier = (typeof BED_TIERS)[number];

/** Tiers whose output may be used commercially. */
export const COMMERCIAL_TIERS: readonly BedTier[] = ["pro", "premier", "platinum", "paid"];
export const licenceKnown = (tier: BedTier): boolean => COMMERCIAL_TIERS.includes(tier);
/** The flag the package lint and Check carry for a bed without a commercial licence on record. */
export const BED_LICENCE_FLAG = "bed_licence_unknown";

/** The words a caption's mood tags come from, and what a piece's intent is matched against. */
export const MOODS = [
  "calm",
  "serene",
  "earnest",
  "reverent",
  "luminous",
  "tender",
  "dreamy",
  "hopeful",
  "warm",
  "uplifting",
  "grounded",
  "gentle",
  "bright",
  "reflective",
  "curious",
  "playful",
  "mysterious",
  "solemn",
  "spacious",
  "intimate",
  "sincere",
  "joyful",
  "steady",
] as const;
const MOOD_SET = new Set<string>(MOODS);

const words = (text: string | null | undefined): string[] => (text ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Mood words in a text, each once, in the order said. */
export function moodsIn(text: string | null | undefined): string[] {
  return [...new Set(words(text).filter((w) => MOOD_SET.has(w)))];
}

// ---- Ids -------------------------------------------------------------------------

/** The EDL's name for a bed: sound.bed and its asset id. */
export const bedAssetId = (id: number): string => `bed-${id}`;

/** 12 from "bed-12", "12" or "#12"; null for anything else. */
export function parseBedId(arg: string | null | undefined): number | null {
  const m = /^(?:bed-|#)?(\d{1,9})$/i.exec((arg ?? "").trim());
  return m ? Number(m[1]) : null;
}

// ---- Intake: what a #bed caption says ------------------------------------------------

/** #bed as its own tag (not #bedroom). */
const BED_TAG = /(?<![\p{L}\p{N}_#/])#bed(?![\p{L}\p{N}_-])/iu;
export const isBedCaption = (caption: string | null | undefined): boolean => BED_TAG.test(caption ?? "");

export type BedCaption = {
  lane: LaneId | null;
  moods: string[];
  tier: BedTier;
  source: BedSource;
  bpm: number | null;
};

/**
 * What a #bed caption says: its lane tag, mood words, the plan it was made on
 * ("pro", "premier", "platinum", "free"; none is unknown), where it came from
 * ("eleven" is Eleven Music, "mine" or "own" a file Rye made himself; Suno
 * otherwise), and a tempo ("72 bpm").
 */
export function parseBedCaption(caption: string | null | undefined): BedCaption {
  const ws = words(caption);
  const tier: BedTier = ws.includes("platinum") ? "platinum" : ws.includes("premier") ? "premier" : ws.includes("pro") ? "pro" : ws.includes("free") ? "free" : "unknown";
  const source: BedSource = ws.some((w) => w === "eleven" || w === "elevenlabs") ? "eleven_music" : ws.some((w) => w === "mine" || w === "own") ? "upload" : "suno";
  const bpm = /(\d{2,3})\s*bpm\b/i.exec(caption ?? "");
  const n = bpm ? Number(bpm[1]) : null;
  return { lane: laneFromText(caption)?.lane ?? null, moods: moodsIn(caption), tier: source === "eleven_music" && tier === "unknown" ? "paid" : tier, source, bpm: n && n >= 30 && n <= 240 ? n : null };
}

/** A bed's title from its file name: "Field_of_Grace (2).mp3" is "Field of Grace". */
export function titleFrom(fileName: string | null | undefined, fallback: string): string {
  const stem = (fileName ?? "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/\(\d+\)$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return (stem || fallback).slice(0, 120);
}

// ---- The pick --------------------------------------------------------------------------

export type BedChoice = Pick<BedRow, "id" | "favorite" | "moods" | "useCount">;

/**
 * The bed for a piece: favorites first, then the most mood matches, then the
 * least used, then the oldest. Null when there is none to pick.
 */
export function pickBed<B extends BedChoice>(library: readonly B[], o: { moods?: readonly string[]; exclude?: readonly number[] } = {}): B | null {
  const want = new Set(o.moods ?? []);
  const skip = new Set(o.exclude ?? []);
  const matches = (b: B) => b.moods.filter((m) => want.has(m)).length;
  const ranked = library
    .filter((b) => !skip.has(b.id))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || matches(b) - matches(a) || a.useCount - b.useCount || a.id - b.id);
  return ranked[0] ?? null;
}

/** What a note asks of the music: none, another bed, a bed, or nothing about it. */
export type MusicAsk = "off" | "different" | "on" | null;

const MUSIC = "(?:music|bed|soundtrack|score|song|track)";
const OFF = new RegExp(`\\b(?:no|without|kill|drop|lose|cut|remove|mute|skip)\\s+(?:the\\s+|any\\s+)?(?:background\\s+)?${MUSIC}\\b|\\b${MUSIC}\\s+off\\b|\\bsilence\\s+(?:under|only)\\b`, "i");
const DIFFERENT = new RegExp(`\\b(?:different|another|other|new|change|swap|switch)\\s+(?:the\\s+|a\\s+)?(?:background\\s+)?${MUSIC}\\b|\\b${MUSIC}\\s+(?:is\\s+)?wrong\\b`, "i");
const ON = new RegExp(`\\b(?:add|with|use|put|want|needs?|try)\\s+(?:some\\s+|a\\s+|the\\s+)?(?:background\\s+)?(?:music|bed|soundtrack|score)\\b|\\bmusic\\s+(?:under|bed)\\b`, "i");

/** "no music" is off, "different music" another bed, "add music" a bed; Divine Union's silence gives way only to an ask. */
export function musicAsk(text: string | null | undefined): MusicAsk {
  const t = text ?? "";
  if (OFF.test(t)) return "off";
  if (DIFFERENT.test(t)) return "different";
  if (ON.test(t)) return "on";
  return null;
}

/**
 * The bed sound.bed should name, by the lane's default and Rye's ask. silence
 * lanes (Divine Union) get a bed only when asked; "off" is always none;
 * "different" is the best other than `current`.
 */
export function bedFor<B extends BedChoice>(library: readonly B[], o: { silenceByDefault: boolean; ask: MusicAsk; moods?: readonly string[]; current?: number | null }): B | null {
  if (o.ask === "off") return null;
  if (o.silenceByDefault && o.ask === null) return null;
  const exclude = o.ask === "different" && o.current ? [o.current] : [];
  return pickBed(library, { moods: o.moods ?? [], exclude });
}

/** The bed as the EDL lists it (Check C10): generated music, its rights as the licence record says. */
export function bedAsset(bed: Pick<BedRow, "id" | "source" | "licenceTier">): Asset {
  return {
    id: bedAssetId(bed.id),
    kind: "music",
    license: bed.source === "upload" ? "own" : "generated",
    ai_generated: bed.source !== "upload",
    commercial_rights: bed.source === "upload" || licenceKnown(bed.licenceTier),
  };
}

/** The note bed_licence_unknown carries, for the card and the package lint. */
export function licenceNote(assetId: string): string {
  return `${BED_LICENCE_FLAG}: ${assetId}'s music has no paid-plan licence on record, so it is fine for review but not for posting. Tell me the plan with /bed tier ${assetId.replace(/^bed-/, "")} pro, or swap the bed`;
}

// ---- The database ----------------------------------------------------------------------

/** The lane's beds that may be picked: in the library and on. */
export async function activeBeds(db: Db, lane: LaneId): Promise<BedRow[]> {
  return db
    .select()
    .from(beds)
    .where(and(eq(beds.lane, lane), eq(beds.status, "ready"), eq(beds.active, true)))
    .orderBy(asc(beds.id));
}

/** Every bed of a lane that made it into the library, on or off. */
export async function libraryOf(db: Db, lane: LaneId): Promise<BedRow[]> {
  return db
    .select()
    .from(beds)
    .where(and(eq(beds.lane, lane), eq(beds.status, "ready")))
    .orderBy(asc(beds.id));
}

export async function getBed(db: Db, id: number): Promise<BedRow | null> {
  const [row] = await db.select().from(beds).where(eq(beds.id, id));
  return row ?? null;
}

/** The bed an EDL names ("bed-12"), whatever its state, or null. */
export async function bedOfAsset(db: Db, assetId: string | null | undefined): Promise<BedRow | null> {
  const id = assetId?.startsWith("bed-") ? parseBedId(assetId) : null;
  return id === null ? null : getBed(db, id);
}

export async function updateBed(db: Db, id: number, set: Partial<typeof beds.$inferInsert>): Promise<void> {
  await db.update(beds).set(set).where(eq(beds.id, id));
}

/** One more piece uses the bed (the pick prefers the least used). */
export async function countBedUse(db: Db, id: number): Promise<void> {
  await db.update(beds).set({ useCount: sql`${beds.useCount} + 1` }).where(eq(beds.id, id));
}

// ---- What Rye reads ----------------------------------------------------------------------

const TIER_WORD: Record<BedTier, string> = { free: "free plan", pro: "Pro", premier: "Premier", platinum: "Platinum", paid: "paid plan", unknown: "plan unknown" };
const SOURCE_WORD: Record<BedSource, string> = { suno: "Suno", eleven_music: "Eleven Music", upload: "your own" };

/** "1:18". */
export function clock(sec: number | null | undefined): string {
  const s = Math.max(0, Math.round(sec ?? 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** One line per bed: "12 * Field of Grace, 1:18, -21 LUFS, 72 BPM, serene, calm. Suno, Pro. Used 2x." */
export function bedLine(b: BedRow): string {
  const parts = [`${b.id}${b.favorite ? " *" : ""}${b.active ? "" : " (off)"} ${b.title}`, clock(b.durationSec)];
  if (b.loudnessLufs !== null) parts.push(`${Math.round(b.loudnessLufs)} LUFS`);
  if (b.bpm !== null) parts.push(`${b.bpm} BPM`);
  if (b.moods.length) parts.push(b.moods.join(", "));
  const licence = b.source === "upload" ? "your own" : `${SOURCE_WORD[b.source]}, ${TIER_WORD[b.licenceTier]}`;
  return `${parts.join(", ")}. ${licence}${b.source !== "upload" && !licenceKnown(b.licenceTier) ? " (not for posting)" : ""}. Used ${b.useCount}x.`;
}

export const tierWord = (t: BedTier): string => TIER_WORD[t];
export const sourceWord = (s: BedSource): string => SOURCE_WORD[s];

/** A tier Rye typed: "pro", "Premier". */
export function parseTier(arg: string | null | undefined): BedTier | null {
  const t = (arg ?? "").trim().toLowerCase();
  return (BED_TIERS as readonly string[]).includes(t) ? (t as BedTier) : null;
}

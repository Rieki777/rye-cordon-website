// Brand kits as data (M1 plan 1.4; WP 1.4): one docs/lanes/<lane>/brand.json
// per lane, read through the BrandKits interface. The Director, Check and the
// renderer read the kit; no code names a font, a color, a box or a ceiling.
// A new look (Divine Union's is being redesigned) is a new brand.json, not
// a code change. Every kit is DRAFT until Rye approves it.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { tellsIn } from "./absurdity.ts";
import { identityIn } from "./kayfabe.ts";
import { BEAT_KINDS, ENDINGS, MOTION_PRESETS, PAUSE_POLICIES, type BeatKind, type CaptionBand, type MotionPreset } from "./edl.ts";
import { laneDir, laneOf, type LaneId } from "./lanes.ts";
import { ASPECTS, SAFE_ZONES, type Aspect, type SafeZone } from "./platforms.ts";

export const BRAND_SCHEMA = "brand/1";

/** IT Reelsmaker's tone ceilings: what motion a lane may use. A validator enforces them, never a target. */
export const TONE_CEILINGS = ["premium", "warm", "playful"] as const;
export type ToneCeiling = (typeof TONE_CEILINGS)[number];

/** The motion presets each ceiling allows. Premium: only cuts, fades and small, slow moves. */
export const CEILING_MOTIONS: Record<ToneCeiling, readonly MotionPreset[]> = {
  premium: ["cut", "fade", "rise", "draw", "settle"],
  warm: ["cut", "fade", "rise", "draw", "settle", "grow"],
  playful: ["cut", "fade", "rise", "draw", "settle", "grow", "slide", "pop", "whip"],
};

/** A box on the frame, as fractions of its width and height. */
export const Box = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().positive().max(1), h: z.number().positive().max(1) });
export type Box = z.infer<typeof Box>;

/** Where text goes in one frame shape: the caption band and each beat's box, with its type size in px of that frame. */
export const Layout = z.object({
  caption: Box,
  caption_px: z.number().positive(),
  beats: z.partialRecord(z.enum(BEAT_KINDS), z.object({ box: Box, px: z.number().positive() })),
});
export type Layout = z.infer<typeof Layout>;

const Font = z.object({
  id: z.string().min(1),
  family: z.string().min(1),
  /** Under assets/fonts/ (1.5 vendors the files). */
  file: z.string().min(1),
  license: z.literal("OFL"),
  role: z.enum(["display", "text", "mono"]),
});

const KitAsset = z.object({
  id: z.string().min(1),
  kind: z.enum(["font", "music", "sfx", "image", "template", "lut"]),
  license: z.enum(["own", "CC0", "OFL", "Apache-2.0", "generated"]),
  ai_generated: z.boolean(),
  commercial_rights: z.boolean(),
});

/**
 * A lane's bed sheet, as data: the genres, tempos, instrument sets and moods
 * the ten Suno prompts are made from, the feel every prompt carries, and the
 * styles Suno is told to leave out. Lowercase words only: a prompt never names
 * an artist or a song (Suno and ElevenLabs both forbid it).
 */
export const BedSheetSpec = z.object({
  feel: z.string().min(1),
  genres: z.array(z.string().min(1)).min(1),
  tempos: z.array(z.number().int().min(40).max(180)).min(1),
  instruments: z.array(z.string().min(1)).min(1),
  moods: z.array(z.string().min(1)).min(2),
  exclude: z.array(z.string().min(1)),
});
export type BedSheetSpec = z.infer<typeof BedSheetSpec>;

const KitBody = z.object({
  /** "A-ministry (provisional)": where the look comes from. */
  direction: z.string().min(1),
  fonts: z.array(Font).min(1),
  colors: z.record(z.string(), z.string().regex(/^#[0-9A-Fa-f]{6}$/)),
  captions: z.object({
    engine: z.enum(["libass", "hyperframes"]),
    style: z.enum(["calm", "plain"]),
    font: z.string().min(1),
    max_words: z.number().int().min(1).max(12),
    lead_frames: z.number().int().min(0).max(2),
    case: z.enum(["sentence", "as_spoken"]),
    emphasis: z.enum(["italic", "none"]),
  }),
  beats: z.object({
    allowed: z.array(z.enum(BEAT_KINDS)).min(1),
    /** The template each allowed beat renders with (1.5's templates/<lane>/). */
    templates: z.partialRecord(z.enum(BEAT_KINDS), z.object({ template: z.string().min(1), fields: z.array(z.string()), max_chars: z.number().int().positive() })),
  }),
  motion: z.object({ durations: z.array(z.number().positive()).min(1), ease: z.string().min(1), max_move_px: z.number().positive() }),
  tone_ceiling: z.enum(TONE_CEILINGS),
  grade: z.object({ name: z.string().min(1), strength: z.number().min(0).max(1), grain: z.number().min(0).max(1) }),
  pause_policy: z.enum(PAUSE_POLICIES),
  pad_ms: z.object({ min: z.number().int().min(0), max: z.number().int().min(0) }),
  /** The least average shot length, in seconds (Check C04). */
  cut_floor_sec: z.number().positive(),
  /** The longest one shot size is held, in seconds (Check C16). */
  shot_hold_ceiling_sec: z.number().positive(),
  /** Narrows the profiles' safe zones, never widens them: px from each edge, per aspect. */
  safe_box: z.partialRecord(z.enum(ASPECTS as [Aspect, ...Aspect[]]), z.object({ top: z.number(), bottom: z.number(), left: z.number(), right: z.number() })),
  /** Layout per aspect; an aspect without one uses "default". */
  layouts: z.object({ default: Layout }).catchall(Layout),
  voice_preset: z.string().min(1),
  ambience_keep: z.number().min(0).max(1),
  /** A line shown on AI-assisted pieces, or null. Never "comedy" in Divine Union (WP K). */
  disclosure_line: z.string().nullable(),
  end_card: z.object({ required: z.boolean(), endings: z.array(z.enum(ENDINGS)).min(1), text: z.string().nullable() }),
  sound: z.object({
    beds: z.array(z.string()),
    hits: z.array(z.string()),
    /** The bed's level under the voice, in dB (the mix: the voice's leveled loudness plus this). */
    bed_db: z.number(),
    /** Music beds (upgrades v2 item 6): library, the Director picks one from the lane's library; silence, none unless Rye asks. Left out: library. */
    bed_default: z.enum(["library", "silence"]).optional(),
    /** What the lane's bed sheet (shared/bed-sheet.ts) is made of: never an artist or a song name. */
    sheet: BedSheetSpec.optional(),
  }),
  assets: z.array(KitAsset),
});

export const BrandKitFile = KitBody.extend({
  schema: z.literal(BRAND_SCHEMA),
  lane: z.string().min(1),
  version: z.number().int().min(1),
  status: z.enum(["draft", "approved"]),
  /** Per series: fields that replace the lane's (ReGen Ship: a playful ceiling, its own end card). */
  series: z.record(z.string(), KitBody.partial()),
});
export type BrandKitFile = z.infer<typeof BrandKitFile>;

/** A lane's kit with its series override applied: what a run uses. */
export type BrandKit = z.infer<typeof KitBody> & { lane: LaneId; series: string | null; version: number; status: "draft" | "approved"; ref: string };

/** The lane's brand-kit interface. Swap the implementation (or the JSON) to change a look. */
export interface BrandKits {
  kitFor(lane: LaneId, series: string | null): Promise<BrandKit>;
}

/** The kit as a run uses it: the lane's, then its series' fields. Throws on a kit for another lane or an unknown series. */
export function resolveKit(file: BrandKitFile, lane: LaneId, series: string | null): BrandKit {
  if (file.lane !== lane) throw new Error(`brand.json for ${file.lane} was loaded for ${lane}`);
  const { schema: _s, lane: _l, version, status, series: overrides, ...body } = file;
  const over = series ? (overrides[series] ?? {}) : {};
  if (series && !laneOf(lane).series.includes(series)) throw new Error(`${series} is not a series of ${laneOf(lane).label}`);
  const tag = series ? `+${series.toLowerCase().replace(/\s+/g, "-")}` : "";
  return { ...body, ...over, lane, series, version, status, ref: `${lane}${tag}@${version}${status === "draft" ? "-draft" : ""}` };
}

/** Each kit's own rules zod can't say. Empty: the kit is sound. */
export function kitErrors(file: BrandKitFile): string[] {
  const errors: string[] = [];
  const bodies: [string, Partial<z.infer<typeof KitBody>>][] = [["kit", file], ...Object.entries(file.series).map(([s, b]) => [`series ${s}`, b] as [string, Partial<z.infer<typeof KitBody>>])];
  for (const [at, b] of bodies) {
    if (b.pad_ms && b.pad_ms.min > b.pad_ms.max) errors.push(`${at}: pad_ms min over max`);
    if (b.pad_ms && (b.pad_ms.min < 30 || b.pad_ms.max > 200)) errors.push(`${at}: pads stay inside 30 to 200 ms (video-use rule 7)`);
    if (b.motion) for (const d of b.motion.durations) if (![0.35, 0.7, 1.4].includes(d)) errors.push(`${at}: motion duration ${d} is not 0.35, 0.7 or 1.4 s`);
    if (b.safe_box) {
      for (const [aspect, box] of Object.entries(b.safe_box)) {
        const zone = SAFE_ZONES[aspect as Aspect].zone;
        for (const side of ["top", "bottom", "left", "right"] as const) if (box[side] < zone[side]) errors.push(`${at}: safe_box ${aspect} ${side} ${box[side]} widens the profile's ${zone[side]}`);
      }
    }
    const fonts = b.fonts ?? file.fonts;
    if (b.captions && !fonts.some((f) => f.id === b.captions!.font)) errors.push(`${at}: caption font ${b.captions.font} is not one of the kit's fonts`);
    const texts = [b.disclosure_line, b.end_card?.text].filter((x): x is string => !!x);
    const kayfabe = laneOf(file.lane).kayfabe;
    const tell = kayfabe ? texts.map((t) => tellsIn(t)[0]).find(Boolean) : undefined;
    if (tell) errors.push(`${at}: "${tell}" names the joke; in Divine Union the absurdity is the tell (WP K)`);
    // Red-team M8: the kit's own lines never name Rye either (his character is Brad Gardens).
    const who = kayfabe ? texts.flatMap((t) => identityIn(t)) : [];
    if (who.length) errors.push(`${at}: names Rye's real identity (${[...new Set(who)].map((w) => `"${w}"`).join(", ")}); in Divine Union he is Brad Gardens`);
    if (texts.some((t) => t.includes("—"))) errors.push(`${at}: no em-dash`);
  }
  return errors;
}

/** The safe zone a kit keeps text inside for one aspect: the profile's, narrowed by the kit. */
export function safeZoneFor(kit: Pick<BrandKit, "safe_box">, aspect: Aspect): SafeZone {
  const base = SAFE_ZONES[aspect].zone;
  const own = kit.safe_box[aspect];
  if (!own) return base;
  return { top: Math.max(base.top, own.top), bottom: Math.max(base.bottom, own.bottom), left: Math.max(base.left, own.left), right: Math.max(base.right, own.right) };
}

export const layoutFor = (kit: Pick<BrandKit, "layouts">, aspect: Aspect): Layout => (kit.layouts as Record<string, Layout>)[aspect] ?? kit.layouts.default;

/**
 * M1 1.8: the caption box for a band (the critic's caption_band fix). kit:
 * the kit's box. upper: the kit's box mirrored about the middle of the frame,
 * then held inside the safe zone. lower: the kit's box at the bottom of the
 * safe zone. Fractions of the frame, as Layout boxes are. The renderer and
 * Check C08 both use it.
 */
export function captionBox(kit: Pick<BrandKit, "layouts" | "safe_box">, aspect: Aspect, band: CaptionBand | undefined): Box {
  const box = layoutFor(kit, aspect).caption;
  if (!band || band === "kit") return box;
  const { height } = SAFE_ZONES[aspect];
  const zone = safeZoneFor(kit, aspect);
  const top = zone.top / height;
  const bottom = 1 - zone.bottom / height;
  const y = band === "upper" ? 1 - box.y - box.h : bottom - box.h;
  const held = Math.min(Math.max(y, top), Math.max(top, bottom - box.h));
  return { ...box, y: Math.round(held * 1e6) / 1e6 };
}

/** The motion presets the kit's ceiling allows. */
export const motionsFor = (kit: Pick<BrandKit, "tone_ceiling">): readonly MotionPreset[] => CEILING_MOTIONS[kit.tone_ceiling];

export const beatAllowed = (kit: Pick<BrandKit, "beats">, kind: BeatKind): boolean => kit.beats.allowed.includes(kind);

/** The app's kits: docs/lanes/<lane>/brand.json, read once per lane. */
export class FileBrandKits implements BrandKits {
  private readonly cache = new Map<LaneId, Promise<BrandKitFile>>();

  private readonly docsDir: string;

  constructor(docsDir: string) {
    this.docsDir = docsDir;
  }

  private file(lane: LaneId): Promise<BrandKitFile> {
    let p = this.cache.get(lane);
    if (!p) {
      p = readBrandFile(this.docsDir, lane);
      this.cache.set(lane, p);
      p.catch(() => this.cache.delete(lane));
    }
    return p;
  }

  async kitFor(lane: LaneId, series: string | null): Promise<BrandKit> {
    return resolveKit(await this.file(lane), lane, series);
  }
}

/** One lane's brand.json, checked. Throws with every problem named. */
export async function readBrandFile(docsDir: string, lane: LaneId): Promise<BrandKitFile> {
  const where = path.join(laneDir(docsDir, laneOf(lane)), "brand.json");
  const parsed = BrandKitFile.safeParse(JSON.parse(await readFile(where, "utf8")));
  if (!parsed.success) throw new Error(`${where}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const errors = kitErrors(parsed.data);
  if (errors.length) throw new Error(`${where}: ${errors.join("; ")}`);
  return parsed.data;
}

/** The template catalog the Director picks from: each allowed beat, its template, fields and length. */
export function templateCatalog(kit: BrandKit): string {
  return kit.beats.allowed
    .map((kind) => {
      const t = kit.beats.templates[kind];
      return `- ${kind}${t ? `: template ${t.template}, fields ${t.fields.join(", ")}, at most ${t.max_chars} characters` : ""}`;
    })
    .join("\n");
}

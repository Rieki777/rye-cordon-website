// A variant's render plan (WP 1.5): everything one render of one variant
// depends on, resolved to storage keys and source times, and nothing that
// depends on where it runs (no links, no local paths, no probed sizes). Its
// hash is the render's content address (renders.recipe_hash): the same EDL
// version, variant, inputs, kit, templates and recipes hash the same, so a
// second render of them is a cache hit. render_piece writes the plan next to
// the row; render_variant and graphics read it back.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { captionCues, edlKey, parseEdl, timeline, type Cue, type Edl, WordIndex } from "../../shared/edl.ts";
import { getUpload } from "../../shared/repo.ts";
import { bedOfAsset } from "../../shared/beds.ts";
import type { Recipe } from "../../shared/stations.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { audioKeyOf } from "../09-normalize/normalize.ts";
import { mediaRecipe, recipeKey } from "../13-enhance/recipes.ts";
import { enhancedWindowFor } from "../13-enhance/windows.ts";
import type { FramingMode, FramingWord, ShotSize } from "./framing.ts";
import { TEMPLATES_DIR, lookOf, type RenderKit } from "./graphics/kit.ts";
import { graphicsLayout, type GraphicsLayout } from "./graphics/vars.ts";
import { mapSourceTime } from "./mix.ts";
import { stableHash, type VariantSpec } from "./variants.ts";
import { eq } from "drizzle-orm";
import { sourceMedia } from "../../shared/db/schema.ts";
import { transcriptKey } from "../02-transcribe/station.ts";

/** Where a stretch of picture or voice comes from. fileStart: the source time at the file's t = 0. */
export type MediaPiece = {
  kind: "enhanced" | "mezz" | "raw" | "flac" | "silence";
  key: string | null;
  fileStart: number;
  /** Source times this piece covers. */
  from: number;
  to: number;
  windowId: string | null;
  /** The voice is the original take (Rye chose it, or the window kept it). */
  original: boolean;
};

export type PlanSegment = {
  id: string;
  /** s1: the picture's source key, and its source id. */
  src: string;
  sourceId: string;
  /** Source times of the picture, on whole frames: in + frames / fps. */
  in: number;
  frames: number;
  /** Output frame the segment starts on. */
  startFrame: number;
  fadeMs: number;
  framing: FramingMode;
  shots: { at: number | null; size: ShotSize }[];
  words: FramingWord[];
  /** The source's face track (signals.json), or null. */
  facesKey: string | null;
  picture: MediaPiece[];
  audioFrom: string;
  voice: MediaPiece[];
};

export type TimelineJson = {
  schema: "timeline/1";
  fps: number;
  frames: number;
  segments: { id: string; src: string; source_id: string; start: number; end: number; start_frame: number; frames: number; source_in: number; source_out: number; audio_from: string }[];
  beats: { id: string; kind: string; start: number; end: number }[];
};

export type VariantPlan = {
  schema: "render-plan/1";
  pieceId: string;
  orderId: string;
  lane: Edl["lane"];
  series: string | null;
  edlVersion: number;
  spec: VariantSpec;
  frames: number;
  segments: PlanSegment[];
  layout: GraphicsLayout;
  /** On the output timeline, whether burned or not (1.6 writes captions files from them). */
  cues: Cue[];
  timeline: TimelineJson;
  enhanced: boolean;
  flags: string[];
  kitRef: string;
  /** The resolved look (grade, colors, fonts and their bytes, captions, layouts, end card): a change renders anew. */
  look: Record<string, unknown>;
  recipe: Recipe;
  graphicsRecipe: Recipe;
  /** The templates' own hash: a new look renders anew. */
  templates: string;
  /** The music bed under the voice; absent when there is none. */
  bed?: PlanBed;
};

/** The EDL a piece is on now, read and checked. */
export async function loadEdl(blobs: BlobStore, orderId: string, pieceId: string, version: number): Promise<Edl> {
  const parsed = parseEdl(await getJson(blobs, edlKey(orderId, pieceId, version)));
  if (!parsed.ok) throw new Error(`EDL v${version} of ${pieceId} is not EDL v3: ${parsed.errors.slice(0, 3).join("; ")}`);
  return parsed.edl;
}

/** The word index over the EDL's sources, from their transcripts. */
export async function wordsFor(blobs: BlobStore, edl: Pick<Edl, "sources">): Promise<WordIndex> {
  const sources: { n: number; transcript: Transcript }[] = [];
  for (const [key, s] of Object.entries(edl.sources)) {
    const transcript = (await getJson(blobs, transcriptKey(s.source_id))) as Transcript;
    sources.push({ n: Number(key.slice(1)), transcript });
  }
  return new WordIndex(sources);
}

const templateHashes = new Map<string, string>();
/** The hash of the shared skeleton, the engine and the lane's style sheet. */
export function templatesHash(lane: string): string {
  let h = templateHashes.get(lane);
  if (!h) {
    const shared = (f: string) => path.join(TEMPLATES_DIR, "shared", f);
    const files = [shared("index.html"), shared("engine.js"), shared("gsap.min.js"), path.join(TEMPLATES_DIR, lane, "style.css")];
    const hash = createHash("sha256");
    for (const f of files) hash.update(readFileSync(f));
    h = hash.digest("hex").slice(0, 16);
    templateHashes.set(lane, h);
  }
  return h;
}

type SourceRow = typeof sourceMedia.$inferSelect;

/** Where a plan finds a source's picture, voice and face track. The app's reads the database (dbLookup); a test can hand over files. */
export interface MediaLookup {
  picture(sourceId: string, from: number, to: number): Promise<MediaPiece[]>;
  voice(sourceId: string, from: number, to: number): Promise<MediaPiece[]>;
  /** The signals.json key with the source's faces, or null. */
  faces(sourceId: string): Promise<string | null>;
  /** The music bed an EDL names ("bed-12"): its file and loudness, or null when the library has no such bed. Left out: no beds. */
  bed?(assetId: string): Promise<{ key: string; loudnessLufs: number | null } | null>;
}

/** The music bed a plan lays under the voice (upgrades v2 item 6). db: the kit's level under the voice. */
export type PlanBed = { id: string; key: string; db: number; loudnessLufs: number | null };

/** The app's lookup: enhanced windows (1.3), then the mezzanine and the raw upload; the FLAC normalize made. */
export function dbLookup(db: Db): MediaLookup {
  const media = new Map<string, Promise<SourceRow | null>>();
  let keys: Promise<RecipeKeys> | null = null;
  const mediaOf = (sourceId: string) => {
    let p = media.get(sourceId);
    if (!p) {
      p = db
        .select()
        .from(sourceMedia)
        .where(eq(sourceMedia.sourceId, sourceId))
        .then(([row]) => row ?? null);
      media.set(sourceId, p);
    }
    return p;
  };
  return {
    picture: async (id, from, to) => picturePieces(db, id, from, to, await mediaOf(id), await (keys ??= currentRecipeKeys(db))),
    voice: async (id, from, to) => voicePieces(db, id, from, to, await mediaOf(id), await (keys ??= currentRecipeKeys(db))),
    faces: async (id) => (await mediaOf(id))?.signalsKey ?? null,
    bed: async (assetId) => {
      // A bed Rye turned off still plays in an EDL that already named it: off only keeps it out of new picks.
      const b = await bedOfAsset(db, assetId);
      return b && b.status === "ready" ? { key: b.r2Key, loudnessLufs: b.loudnessLufs } : null;
    },
  };
}

/**
 * Pieces in play order, each clipped to start where the one before it ended
 * (and to [from, to]): enhanced windows can overlap (an earlier Redo, other
 * moments), and an overlap played twice would repeat picture and sound.
 */
export function clipToCursor(pieces: readonly MediaPiece[], from: number, to: number): MediaPiece[] {
  const out: MediaPiece[] = [];
  let at = from;
  for (const p of pieces) {
    const a = Math.max(at, p.from);
    const b = Math.min(to, p.to);
    if (b - a <= 1e-6) continue;
    out.push({ ...p, from: a, to: b });
    at = b;
  }
  return out;
}

type RecipeKeys = { picture: string; voice: string };

/** The enhance recipes' keys now: only windows made with them are used. */
async function currentRecipeKeys(db: Db): Promise<RecipeKeys> {
  return { picture: recipeKey(await mediaRecipe(db, "enhance_picture")), voice: recipeKey(await mediaRecipe(db, "enhance")) };
}

/** Picture for [from, to] of a source: the enhanced window, else the mezzanine, else the raw file (flagged not enhanced). */
async function picturePieces(db: Db, sourceId: string, from: number, to: number, media: SourceRow | null, keys: RecipeKeys): Promise<MediaPiece[]> {
  const e = await enhancedWindowFor(db, sourceId, from, to, { recipeKeys: keys });
  if (e.picture)
    return clipToCursor(
      e.picture.map((p) => ({ kind: "enhanced" as const, key: p.key, fileStart: p.inSec, from: p.inSec, to: p.outSec, windowId: p.windowId, original: false })),
      from,
      to,
    );
  if (media?.mezzKey) return [{ kind: "mezz", key: media.mezzKey, fileStart: 0, from, to, windowId: null, original: false }];
  const upload = await getUpload(db, sourceId);
  return [{ kind: "raw", key: upload.r2Key, fileStart: 0, from, to, windowId: null, original: false }];
}

/** Voice for [from, to] of the audio source: the enhanced (or chosen original) window, else the source's FLAC; silence before the recording starts. */
async function voicePieces(db: Db, sourceId: string, from: number, to: number, media: SourceRow | null, keys: RecipeKeys): Promise<MediaPiece[]> {
  const out: MediaPiece[] = [];
  if (from < 0) {
    out.push({ kind: "silence", key: null, fileStart: 0, from, to: Math.min(0, to), windowId: null, original: false });
    from = 0;
  }
  if (to <= from) return out;
  const e = await enhancedWindowFor(db, sourceId, from, to, { recipeKeys: keys });
  if (e.voice) {
    const pieces = e.voice.map((v) => ({ kind: "enhanced" as const, key: v.key, fileStart: v.inSec, from: v.inSec, to: v.outSec, windowId: v.windowId, original: v.original }));
    out.push(...clipToCursor(pieces, from, to));
    return out;
  }
  out.push({ kind: "flac", key: media?.audioKey ?? audioKeyOf(sourceId), fileStart: 0, from, to, windowId: null, original: true });
  return out;
}

/**
 * The plan of one variant. Segment frame counts follow timeline()'s times
 * (each boundary on the nearest frame), so the picture, the voice and the
 * caption cues stay within half a frame of each other however many joins.
 */
export async function planVariant(
  deps: { db: Db } | { lookup: MediaLookup },
  input: { edl: Edl; words: WordIndex; spec: VariantSpec; kit: RenderKit; recipe: Recipe; graphicsRecipe: Recipe; pieceId: string; orderId: string; edlVersion: number },
): Promise<{ plan: VariantPlan; hash: string }> {
  const { edl, words, spec, kit } = input;
  const pick = { length: spec.length, hook: spec.hook };
  const tl = timeline(edl, pick);
  const fps = spec.fps;
  const lookup = "lookup" in deps ? deps.lookup : dbLookup(deps.db);
  const flags: string[] = [];
  const segments: PlanSegment[] = [];
  let enhanced = false;
  for (const t of tl) {
    const s = t.segment;
    const startFrame = Math.round(t.start * fps);
    if (!(s.out > s.in)) throw new Error(`segment ${s.id} ends where it starts (${s.in} to ${s.out} s): nothing to render`);
    const frames = Math.round(t.end * fps) - startFrame;
    if (frames < 1) throw new Error(`segment ${s.id} is under one frame long on the output timeline`);
    const src = edl.sources[s.src];
    if (!src) throw new Error(`segment ${s.id}'s picture source ${s.src} is not in the EDL's sources`);
    const aud = edl.sources[s.audio_from];
    if (!aud) throw new Error(`segment ${s.id}'s audio_from ${s.audio_from} is not in the EDL's sources`);
    // The picture starts on a whole source frame, and the voice is mapped from that same instant.
    const pIn = Math.round(s.in * fps) / fps;
    const pOut = pIn + frames / fps;
    const picture = await lookup.picture(src.source_id, pIn, pOut);
    const aIn = s.audio_from === s.src ? pIn : mapSourceTime(pIn, src, aud);
    const aOut = s.audio_from === s.src ? pOut : mapSourceTime(pOut, src, aud);
    const voice = await lookup.voice(aud.source_id, aIn, aOut);
    if (picture.some((p) => p.kind === "enhanced") || voice.some((v) => v.kind === "enhanced" && !v.original)) enhanced = true;
    if (picture.some((p) => p.kind !== "enhanced")) flags.push(`picture_not_enhanced:${s.id}`);
    const mode = edl.framing.segments[s.id] ?? edl.framing.aspects[spec.aspect] ?? edl.framing.default;
    const shots = edl.framing.shots
      .filter((sh) => sh.segment === s.id)
      .map((sh) => ({ at: sh.after_word ? (words.get(sh.after_word)?.end ?? null) : null, size: sh.size }))
      .filter((sh) => sh.at === null || (sh.at >= pIn && sh.at <= pOut));
    segments.push({
      id: s.id,
      src: s.src,
      sourceId: src.source_id,
      in: pIn,
      frames,
      startFrame,
      fadeMs: s.fade_ms,
      framing: mode,
      shots,
      words: words.range(s.in_word, s.out_word).map((w) => ({ start: w.start, end: w.end, speaker: w.speaker })),
      facesKey: await lookup.faces(src.source_id),
      picture,
      audioFrom: s.audio_from,
      voice,
    });
  }
  const frames = segments.reduce((n, s) => n + s.frames, 0);
  // Fills: in M1 every one is a placeholder the renderer skips; one that isn't (M2) is still skipped, and said.
  for (const f of edl.fills) if (!f.placeholder) flags.push(`fill_not_rendered:${f.id}`);
  // The bed comes from the lane's library; hits have no library yet.
  let bed: PlanBed | null = null;
  if (edl.sound.bed) {
    const found = (await lookup.bed?.(edl.sound.bed)) ?? null;
    if (found) bed = { id: edl.sound.bed, key: found.key, db: edl.sound.bed_db, loudnessLufs: found.loudnessLufs };
    else flags.push("sound_asset_missing");
  }
  if (edl.sound.hits.length) flags.push("sound_asset_missing");
  const layout = graphicsLayout(edl, words, { ...spec, durationSec: frames / fps }, kit);
  const cues = captionCues(edl, words, pick);
  const timelineJson: TimelineJson = {
    schema: "timeline/1",
    fps,
    frames,
    segments: segments.map((s) => ({
      id: s.id,
      src: s.src,
      source_id: s.sourceId,
      start: s.startFrame / fps,
      end: (s.startFrame + s.frames) / fps,
      start_frame: s.startFrame,
      frames: s.frames,
      source_in: s.in,
      source_out: s.in + s.frames / fps,
      audio_from: s.audioFrom,
    })),
    beats: layout.items.filter((i) => i.kind !== "caption").map((i) => ({ id: i.id, kind: i.kind, start: i.start, end: i.end })),
  };
  const plan: VariantPlan = {
    schema: "render-plan/1",
    pieceId: input.pieceId,
    orderId: input.orderId,
    lane: edl.lane,
    series: edl.series,
    edlVersion: input.edlVersion,
    spec: { ...spec, durationSec: frames / fps },
    frames,
    segments,
    layout,
    cues,
    timeline: timelineJson,
    enhanced,
    flags: [...new Set([...flags, ...spec.warnings.map((w) => `limit:${w}`)])],
    kitRef: kit.ref,
    look: lookOf(kit),
    recipe: input.recipe,
    graphicsRecipe: input.graphicsRecipe,
    templates: templatesHash(edl.lane),
    // Only when there is one, so a plan without a bed hashes as it always has (no cache miss on deploy).
    ...(bed ? { bed } : {}),
  };
  return { plan, hash: stableHash(plan) };
}

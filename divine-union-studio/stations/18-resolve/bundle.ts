// The "Open in Resolve" bundle (stations/18-resolve, docs/plans/wp-resolve-export.md):
// one zip per piece and EDL version that free DaVinci Resolve (and Kdenlive)
// opens with real media at the Studio's cut points.
//
//   README.txt                  how to open it, three steps each
//   studio.json                 which piece, cut and platforms (the finish's return reads it)
//   brand.json                  the lane's look as the Studio renders it (colors, fonts, captions)
//   timeline-<platform>.fcpxml  per platform version, for Resolve's File > Import > Timeline
//   timeline-<platform>.otio    the same, for Kdenlive and Resolve 18.5+
//   captions-<platform>.srt     the words on screen
//   media/                      every source file the timelines play, and the bed
//
// The timelines come from the same render plans 1.5 renders (planVariant):
// the same EDL rules (Check passed, the lane wall), the same media pieces,
// the same frames. The zip streams from disk to R2 (zipToFile, Zip64 past
// 4 GB) and is never held in memory. It lives under review/, so R2's 60-day
// rule clears it; the link Rye gets works for 7 days, without a Studio login.
import { createReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { bedOfAsset } from "../../shared/beds.ts";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { outputTime, timeline, type Edl, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import { laneOf } from "../../shared/lanes.ts";
import { getPiece } from "../../shared/pieces.ts";
import { PROFILES, type PlatformId } from "../../shared/platforms.ts";
import type { RenderKits } from "../14-render/graphics/kit.ts";
import { bedGain } from "../14-render/mix.ts";
import { loadEdl, planVariant, wordsFor, type VariantPlan } from "../14-render/plan.ts";
import { edlRefusal, renderRecipe } from "../14-render/station.ts";
import { variantFor, variantMatrix } from "../14-render/variants.ts";
import { toSrt } from "../16-package/captions-files.ts";
import { zipToFile, type ZipSource } from "../16-package/zip.ts";
import { toFcpxml } from "./fcpxml.ts";
import { otioText } from "./otio.ts";
import { codeOfPiece } from "./refs.ts";
import { MediaCatalog, exportTimeline, type ExportTimeline, type TimedFill } from "./timeline.ts";

/** The export's own version: bumped when what a bundle holds changes. */
export const RESOLVE_EXPORT = "resolve-export@1";
/** How long the bundle's link works: 7 days, the most a presigned R2 link allows. */
export const BUNDLE_LINK_SECONDS = 7 * 24 * 3600;

/** A piece that can't have a bundle now (no edit yet, Check failed, the lane wall): said to Rye, never retried. */
export class ResolveRefused extends Error {}

export type BundleDeps = { db: Db; blobs: BlobStore; kits: RenderKits; now?: () => Date };

export type BundleResult = {
  key: string;
  bytes: number;
  code: string;
  pieceId: string;
  edlVersion: number;
  platforms: PlatformId[];
  /** Media files in the bundle. */
  media: number;
  madeAt: string;
};

export const bundleKeyOf = (orderId: string, pieceId: string, edlVersion: number, stamp: string): string => `review/resolve/${orderId}/${pieceId}/e${edlVersion}-${stamp}.zip`;
/** The file name the link downloads as. */
export const bundleFileName = (code: string, edlVersion: number): string => `studio-${code}-v${edlVersion}-resolve.zip`;

/** platform words for file names: tiktok, youtube-short. */
const slug = (p: PlatformId): string => p.replace(/_/g, "-");

/** Each fill's place on one version's timeline, from its words; a fill this version doesn't play is left out. */
export function fillsOnTimeline(edl: Pick<Edl, "fills" | "segments" | "variants">, words: WordIndex, pick: VersionPick): TimedFill[] {
  const tl = timeline(edl, pick);
  return edl.fills.flatMap((f) => {
    const start = outputTime(tl, words, f.from_word, "start");
    const end = outputTime(tl, words, f.to_word, "end");
    return start === null || end === null || end <= start ? [] : [{ id: f.id, kind: f.kind, show: f.show, why: f.why, sources: f.sources, start, end }];
  });
}

function chaptersOnTimeline(edl: Pick<Edl, "chapters" | "segments" | "variants">, words: WordIndex, pick: VersionPick) {
  const tl = timeline(edl, pick);
  return edl.chapters.flatMap((c) => {
    const start = outputTime(tl, words, c.at, "start");
    return start === null ? [] : [{ start, title: c.title }];
  });
}

/** The README: what's in it, how to open it in Resolve and in Kdenlive, what the timeline leaves to the finish, and how to send it back. */
export function readmeText(o: { code: string; lane: string; kayfabe: boolean; edlVersion: number; madeAt: Date; timelines: readonly ExportTimeline[] }): string {
  const first = o.timelines[0]!;
  const fx = `timeline-${slug(first.platform)}.fcpxml`;
  const ot = `timeline-${slug(first.platform)}.otio`;
  const list = o.timelines.map((t) => `- ${PROFILES[t.platform].label}: timeline-${slug(t.platform)}, ${t.width}x${t.height} at ${t.fps} fps, ${(t.frames / t.fps).toFixed(1)} s`);
  return [
    `Studio piece ${o.code} (${o.lane}), cut v${o.edlVersion}. Made ${o.madeAt.toISOString().slice(0, 10)}.`,
    "",
    "Timelines:",
    ...list,
    "",
    "Open it in DaVinci Resolve (the free version is enough)",
    "1. Unzip this folder anywhere. Keep the media folder next to the timeline files.",
    `2. In Resolve, make a new project, then File > Import > Timeline and pick ${fx}.`,
    "3. If Resolve asks where the media is, point it at the media folder.",
    "",
    "Open it in Kdenlive instead (free, Windows and Mac)",
    "1. Unzip this folder anywhere.",
    `2. In Kdenlive, open or import ${ot} (Kdenlive's OpenTimelineIO import; check Kdenlive's guide if you can't find it).`,
    "3. If it asks where the media is, point it at the media folder.",
    "",
    "What's in the timeline",
    "- Picture on the first video track, cut exactly where the Studio cut it.",
    "- Voice on the first audio track, from its own clean file. The music bed, if any, on the second, at the level the Studio mixed it.",
    "- Markers: the hook, the text the Studio draws on screen, each FILL (a placeholder: what goes there), chapters, the ending, and any warnings.",
    "- captions-<platform>.srt: the words on screen. Import it as subtitles if you want the Studio's captions.",
    "- brand.json: the lane's colors, fonts and caption style, as the Studio uses them.",
    "",
    "What the finish adds by hand",
    "- Framing: the picture is not reframed. Fit or reframe it to the timeline's size.",
    "- Color, titles and graphics, burned-in captions, voice leveling, and ducking the bed under the voice.",
    ...(o.kayfabe
      ? [
          "",
          "Divine Union rules for anything you add",
          "- The characters never wink. Add no text that hints it's a joke.",
          "- Nothing that sells: no prices, links, or booking lines beyond what the characters say on camera.",
          "- Nothing that points to Rye or his real name, accounts or links.",
        ]
      : []),
    "",
    "Send it back",
    `Export H.264 or H.265 at the timeline's size. Send it to the Studio bot as a file (paperclip, then File, so Telegram doesn't shrink it) with the caption #final ${o.code}. Add the platform for one version only: #final ${o.code} ${first.platform}. Or send it to Rye with that caption and he forwards it.`,
    "",
  ].join("\n");
}

/**
 * Builds the bundle for the piece's current EDL version and stores it.
 * Refuses (ResolveRefused) a piece with no edit, an EDL that failed Check or
 * isn't the piece's, or one that crosses the lane wall, as the renderer does.
 */
export async function buildResolveBundle(deps: BundleDeps, pieceId: string, opts: { signal?: AbortSignal; zip64At?: number } = {}): Promise<BundleResult> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new ResolveRefused(`piece ${pieceId} is gone`);
  const code = await codeOfPiece(deps.db, piece);
  const edlVersion = piece.edlVersion;
  if (edlVersion < 1) throw new ResolveRefused(`piece ${code} has no edit yet`);
  const edl = await loadEdl(deps.blobs, piece.orderId, piece.id, edlVersion);
  const refused = await edlRefusal(deps.db, piece, edl, edlVersion);
  if (refused) throw new ResolveRefused(refused);
  const words = await wordsFor(deps.blobs, edl);
  const kit = await deps.kits.kitFor(edl.lane, edl.series);
  const [recipe, graphicsRecipe] = await Promise.all([renderRecipe(deps.db, "render"), renderRecipe(deps.db, "graphics")]);
  const matrix = variantMatrix(edl);
  const catalog = new MediaCatalog();
  const plans = new Map<string, VariantPlan>();
  const timelines: ExportTimeline[] = [];
  for (const version of edl.versions) {
    const spec = variantFor(matrix, version.platform);
    if (!spec) continue;
    let plan = plans.get(spec.key);
    if (!plan) {
      plan = (await planVariant({ db: deps.db }, { edl, words, spec, kit, recipe, graphicsRecipe, pieceId: piece.id, orderId: piece.orderId, edlVersion })).plan;
      plans.set(spec.key, plan);
    }
    const pick = { hook: spec.hook, length: spec.length };
    let bed: { durationSec: number | null; gainDb: number } | null = null;
    if (plan.bed) {
      const row = await bedOfAsset(deps.db, plan.bed.id);
      bed = { durationSec: row?.durationSec ?? null, gainDb: bedGain(plan.bed.loudnessLufs ?? row?.loudnessLufs ?? null, plan.bed.db) };
    }
    timelines.push(
      exportTimeline({ code, platform: version.platform, plan, edl, version, fills: fillsOnTimeline(edl, words, pick), chapters: chaptersOnTimeline(edl, words, pick), bed, catalog }),
    );
  }
  if (timelines.length === 0) throw new ResolveRefused(`piece ${code}'s edit has no platform version to lay out`);
  const now = deps.now?.() ?? new Date();
  const media = [...new Map(timelines.flatMap((t) => t.media).map((m) => [m.name, m])).values()];
  const meta = {
    schema: "resolve-bundle/1",
    made_by: RESOLVE_EXPORT,
    made_at: now.toISOString(),
    piece: code,
    piece_id: piece.id,
    order_id: piece.orderId,
    lane: piece.lane,
    edl_version: edlVersion,
    platforms: timelines.map((t) => ({ platform: t.platform, width: t.width, height: t.height, fps: t.fps, frames: t.frames, fcpxml: `timeline-${slug(t.platform)}.fcpxml`, otio: `timeline-${slug(t.platform)}.otio` })),
    media: media.map((m) => m.name),
    return: `#final ${code}`,
  };
  const entries: ZipSource[] = [
    { name: "README.txt", data: Buffer.from(readmeText({ code, lane: laneOf(piece.lane).label, kayfabe: laneOf(piece.lane).kayfabe, edlVersion, madeAt: now, timelines })) },
    { name: "studio.json", data: Buffer.from(`${JSON.stringify(meta, null, 2)}\n`) },
    // The lane's look (colors, fonts, captions, safe zones), as the Studio renders with it: what a finish keeps to.
    { name: "brand.json", data: Buffer.from(`${JSON.stringify(kit, null, 2)}\n`) },
  ];
  for (const t of timelines) {
    entries.push({ name: `timeline-${slug(t.platform)}.fcpxml`, data: Buffer.from(toFcpxml(t)) });
    entries.push({ name: `timeline-${slug(t.platform)}.otio`, data: Buffer.from(otioText(t)) });
    if (t.cues.length) entries.push({ name: `captions-${slug(t.platform)}.srt`, data: Buffer.from(toSrt(t.cues)) });
  }
  const dir = await mkdtemp(path.join(tmpdir(), "resolve-"));
  try {
    // Each file from R2 to disk, then streamed into the zip: none is ever held in memory.
    for (const m of media) {
      opts.signal?.throwIfAborted();
      const local = path.join(dir, path.basename(m.name));
      await deps.blobs.download(m.key, local);
      entries.push({ name: m.name, path: local });
    }
    const out = path.join(dir, "bundle.zip");
    const bytes = await zipToFile(entries, out, opts.zip64At ? { zip64At: opts.zip64At } : {});
    opts.signal?.throwIfAborted();
    const key = bundleKeyOf(piece.orderId, piece.id, edlVersion, String(now.getTime()));
    await deps.blobs.putStream(key, createReadStream(out), "application/zip");
    return { key, bytes, code, pieceId: piece.id, edlVersion, platforms: timelines.map((t) => t.platform), media: media.length, madeAt: now.toISOString() };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

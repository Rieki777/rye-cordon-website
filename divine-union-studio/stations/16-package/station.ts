// The packaging station (WP 1.6b, docs/plans/wp-1.6b-package.md):
//
//   packagePiece  the `package` job (worker): one copy run per piece, the lint,
//                 captions files, chapters, the truthful declarations and a
//                 suggested posting time; one `draft` package per platform
//   coverPiece    the `cover` job (render): cover moments on the master, the
//                 lane's cover per platform, thumbnails for long-form; `ready`
//   zipPackage    the `package_zip` job (render, on demand): one zip per package
//
// Which platforms: only those the piece's spec names that the lane's bible
// lists and the EDL has a version for (the lane x platform map is on hold:
// packaging never adds a platform or an account). Divine Union never gets a
// LinkedIn package: Rye's LinkedIn carries regenerative content only.
import { and, desc, eq, ne } from "drizzle-orm";
import { createReadStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { monotonicFactory } from "ulid";
import type { AgentRunner } from "../../shared/agent.ts";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import { FileBrandKits, type BrandKit } from "../../shared/brand.ts";
import { MediaExpired } from "../../shared/storage-rules.ts";
import type { Config } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { edls, packages } from "../../shared/db/schema.ts";
import { Edl, timeline, timelineDuration, type VersionPick, type WordIndex } from "../../shared/edl.ts";
import { flagTriggersFor } from "../../shared/kayfabe.ts";
import { licenceNote } from "../../shared/beds.ts";
import { allowedLinksFor } from "../../shared/learning-docs.ts";
import { laneDir, laneOf, type LaneId } from "../../shared/lanes.ts";
import { effectiveFields, packagesOf, type PackageFields, type PackageRow } from "../../shared/packages.ts";
import { PROFILES, lanePlatformsFrom, madeForKidsFrom, type PlatformId } from "../../shared/platforms.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { postsSince } from "../../shared/posts.ts";
import { currentRecipe, type Recipe } from "../../shared/stations.ts";
import { buildOrderSheet } from "../10-plan/plan.ts";
import { orderBrief } from "../10-plan/clarify.ts";
import { wordsOfOrder } from "../11-mine/mine.ts";
import { captionsFile, captionsFormatsOf } from "./captions-files.ts";
import { chaptersFor, type PackageChapter } from "./chapters.ts";
import { writeCopy, type CopyResult } from "./copy.ts";
import { coverTitle, pickMoments, scoreFrame, spread, variantCoverTimes, wordGaps, type Moment } from "./cover.ts";
import { cleanChapters, hasLintErrors, hashtagLine, lintEntries, postText, type PackageText } from "./lint.ts";
import type { CoverFrame, CoverRenderer, PackageRender, PackageRenderSource } from "./render-source.ts";
import { DEFAULT_SPACING_HOURS, suggestPostAt } from "./schedule.ts";
import { zipToFile, type ZipSource } from "./zip.ts";

export type PackageDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; config: Config; renders: PackageRenderSource; now?: () => Date };
export type CoverDeps = { db: Db; blobs: BlobStore; config: Pick<Config, "docsDir">; renders: PackageRenderSource; covers: CoverRenderer };

export class PackageFailed extends Error {}
/** The lane's settings can't be read or name nothing to post to: no package, and no retry until Rye fixes the bible. */
export class PackageSettingsMissing extends PackageFailed {}

/** Piece formats that always carry the AI label: a music video's song and pictures are generated (docs/plans/2026-11-19-music-videos.md). */
export const AI_LABEL_FORMATS: readonly string[] = ["music_video"];

/**
 * Red-team M14: whether a piece's packages carry the platform's AI label. True
 * when any EDL asset is generated (ai_generated, or licensed "generated"),
 * when the lane's or series' kit has a disclosure line (the Priestess: its
 * pictures are made with AI tools), or when the format is a music video.
 * Computed from the piece, never typed, never flipped to pass a check.
 */
export function aiLabelFor(edl: Pick<Edl, "assets">, kit: Pick<BrandKit, "disclosure_line">, format: string): boolean {
  return edl.assets.some((a) => a.ai_generated || a.license === "generated") || !!kit.disclosure_line?.trim() || AI_LABEL_FORMATS.includes(format);
}

/**
 * Upgrades v2 item 6: bed_licence_unknown, for a music bed with no paid-plan
 * licence on record (a Suno free or unknown tier). A flag for the card, never
 * an error: the package is still ready, and Rye decides.
 */
export function bedLicenceNotes(edl: Pick<Edl, "sound" | "assets">): string[] {
  const bed = edl.sound.bed ? edl.assets.find((a) => a.id === edl.sound.bed) : undefined;
  return bed && bed.kind === "music" && !bed.commercial_rights ? [licenceNote(bed.id)] : [];
}

/** Everything under packages/{orderId}/ (lifecycle: Infrequent Access at 90 days, keep). */
export const packageDir = (orderId: string, pieceId: string, version: number): string => `packages/${orderId}/${pieceId}/e${version}`;

/** The recipe as a package row keeps it: "claude@1#<prompt hash>" (a varchar 64). */
export const recipeStamp = (r: Recipe): string => `${r.impl}@${r.version}${r.prompt?.hash ? `#${r.prompt.hash}` : ""}`.slice(0, 64);

/**
 * The lane bible's "Paid placement:" line: yes or no; a missing line is no.
 * Anything else throws, as madeForKidsFrom does (WP 1.6b review). A truthful
 * declaration, never flipped.
 */
export function paidPlacementFrom(bible: string, where = "bible.md"): boolean {
  const line = /^Paid placement:[ \t]*(.*)$/im.exec(bible)?.[1]?.trim().toLowerCase();
  if (line === undefined || /^no\b/.test(line)) return false;
  if (/^yes\b/.test(line)) return true;
  throw new Error(`${where}: Paid placement: say yes or no, not "${line}"`);
}

/** What a lane's bible says packaging needs. */
/** Fails closed (WP 1.6b review): a bible that can't be read, or a line it can't parse, is an error, never a default. */
export async function laneSettings(docsDir: string, laneId: LaneId) {
  const lane = laneOf(laneId);
  const where = `${lane.docsDir}/bible.md`;
  let bible: string;
  try {
    bible = await readFile(path.join(laneDir(docsDir, lane), "bible.md"), "utf8");
  } catch (err) {
    throw new PackageSettingsMissing(`${where} can't be read (${err instanceof Error ? err.message : String(err)}), so ${lane.label} gets no packages`);
  }
  try {
    const allowedLinks = lane.kayfabe ? await allowedLinksFor(docsDir, laneId) : [];
    return { lane, platforms: lanePlatformsFrom(bible, where), madeForKids: madeForKidsFrom(bible, where), paidPlacement: paidPlacementFrom(bible, where), flagTriggers: flagTriggersFor(lane, bible), allowedLinks };
  } catch (err) {
    throw new PackageSettingsMissing(`${err instanceof Error ? err.message : String(err)}; ${lane.label} gets no packages until it says`);
  }
}

/** The EDL of one version of a piece. */
export async function edlOf(db: Db, blobs: BlobStore, pieceId: string, version: number): Promise<Edl> {
  const [row] = await db.select().from(edls).where(and(eq(edls.pieceId, pieceId), eq(edls.version, version)));
  if (!row) throw new PackageFailed(`piece ${pieceId} has no EDL v${version}`);
  return Edl.parse(await getJson(blobs, row.r2Key));
}

async function wordsOf(deps: Pick<PackageDeps, "db" | "blobs">, edl: Edl): Promise<WordIndex> {
  return (await sceneWords(deps, edl)).words;
}

/** The EDL's words, and Rye's brief for its order (G5: the packager reads it). */
async function sceneWords(deps: Pick<PackageDeps, "db" | "blobs">, edl: Edl): Promise<{ words: WordIndex; brief: string }> {
  const order = await buildOrderSheet(deps.db, deps.blobs, edl.order_id);
  const words = await wordsOfOrder(deps.blobs, order, new Set(Object.values(edl.sources).map((s) => s.source_id)));
  return { words, brief: await orderBrief(deps.db, order) };
}

/**
 * The surfaces a piece gets packages for: its spec's platforms, kept only
 * where the lane's bible lists them (when it lists any) and the EDL has a
 * version. Never a platform from anywhere else.
 */
export function packagePlatforms(piece: Pick<PieceRow, "lane" | "spec">, edl: Pick<Edl, "versions">, lanePlatforms: readonly PlatformId[]): PlatformId[] {
  const spec = ((piece.spec as { platforms?: string[] }).platforms ?? []) as PlatformId[];
  const versions = new Set(edl.versions.map((v) => v.platform));
  // Fails closed: a lane whose bible lists no platform posts nowhere.
  return spec.filter((p) => p in PROFILES && lanePlatforms.includes(p) && versions.has(p) && !(laneOf(piece.lane).kayfabe && p === "linkedin"));
}

/** The render that serves a platform: its own variant, else the master if it serves it, else null. */
export function renderFor(renders: readonly PackageRender[], platform: PlatformId): PackageRender | null {
  return renders.find((r) => r.role === "variant" && r.platforms.includes(platform)) ?? renders.find((r) => r.platforms.includes(platform)) ?? null;
}

const pickOf = (edl: Edl, platform: PlatformId): VersionPick => {
  const v = edl.versions.find((x) => x.platform === platform);
  return v ? { hook: v.hook, length: v.length } : {};
};

/**
 * When the lane's account is taken: what Rye actually posted there (the post
 * history, shared/posts.ts, the source of truth once a package is up), and
 * when its other packages not yet posted are suggested to post (not excluded).
 */
export async function takenSlots(db: Db, lane: string, account: string, pieceId: string, now = new Date()): Promise<Date[]> {
  const rows = await db
    .select()
    .from(packages)
    .where(and(eq(packages.lane, lane), ne(packages.status, "excluded"), ne(packages.pieceId, pieceId)))
    .orderBy(desc(packages.createdAt))
    .limit(500);
  // A posting time only matters within the spacing of a slot to come; a week back is plenty.
  const posted = await postsSince(db, lane, new Date(now.getTime() - 7 * 24 * 3_600_000), account);
  const done = new Set(posted.map((p) => p.packageId));
  return [
    ...posted.map((p) => p.postedAt),
    ...rows
      .filter((r) => !done.has(r.id) && (r.platform as PlatformId) in PROFILES && PROFILES[r.platform as PlatformId].account === account)
      .flatMap((r) => {
        const at = effectiveFields(r).post_at;
        return at ? [new Date(at)] : [];
      }),
  ];
}

export type PackagePieceOptions = { jobKey?: string; signal?: AbortSignal };

/**
 * The package job: every platform's package for the piece's current EDL
 * version, as drafts (the cover job makes them ready). Does nothing when the
 * version's packages exist, so a retry never makes a second set.
 */
export async function packagePiece(deps: PackageDeps, pieceId: string, opts: PackagePieceOptions = {}): Promise<PackageRow[]> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new PackageFailed(`piece ${pieceId} not found`);
  const version = piece.edlVersion;
  if (version < 1) throw new PackageFailed(`piece ${pieceId} has no EDL yet`);
  const existing = await packagesOf(deps.db, pieceId, version);
  if (existing.length) return existing;
  const edl = await edlOf(deps.db, deps.blobs, pieceId, version);
  if (edl.lane !== piece.lane || edl.piece_id !== piece.id) throw new PackageFailed(`EDL v${version} of ${pieceId} is another piece's or lane's`);
  const { words, brief } = await sceneWords(deps, edl);
  const settings = await laneSettings(deps.config.docsDir, piece.lane as LaneId);
  if (settings.platforms.length === 0) throw new PackageSettingsMissing(`${settings.lane.docsDir}/bible.md lists no platforms, so ${settings.lane.label} gets no packages`);
  const platforms = packagePlatforms(piece, edl, settings.platforms);
  if (platforms.length === 0) throw new PackageFailed(`piece ${pieceId} has no platform its lane posts to`);
  const renders = await deps.renders.rendersOf(pieceId, version);
  const chapters: Partial<Record<PlatformId, PackageChapter[]>> = {};
  const chapterNotes: Partial<Record<PlatformId, string>> = {};
  for (const p of platforms) {
    // The chapters are linted as their own field (WP 1.6b review): fixed in code, or none at all.
    const ch = cleanChapters(chaptersFor(p, edl, words, pickOf(edl, p)), settings.lane, p);
    if (ch.chapters.length) chapters[p] = ch.chapters;
    if (ch.note) chapterNotes[p] = ch.note;
  }
  const spec = piece.spec as { intent?: string; post_window?: { after: string; before: string } | null };
  const copy: CopyResult = await writeCopy(
    deps,
    {
      piece,
      intent: spec.intent ?? "",
      lengthSec: timelineDuration(timeline(edl)),
      edl,
      words,
      platforms,
      chapters,
      brief,
    },
    { ...opts, flagTriggers: settings.flagTriggers, allowedLinks: settings.allowedLinks },
  );
  const recipe = await currentRecipe(deps.db, deps.config, "package");
  const now = deps.now?.() ?? new Date();
  const dir = packageDir(piece.orderId, piece.id, version);
  // AI label: computed, never typed, never flipped to pass a check (aiLabelFor).
  const aiLabel = aiLabelFor(edl, await new FileBrandKits(deps.config.docsDir).kitFor(piece.lane as LaneId, piece.series), piece.format);
  const madeAt = new Map<string, Date[]>();
  // Ids in the order the platforms are listed, so the room shows them in the spec's order.
  const ulid = monotonicFactory();
  const rows: (typeof packages.$inferInsert)[] = [];
  for (const p of platforms) {
    const profile = PROFILES[p];
    const render = renderFor(renders, p);
    const { text, lint } = copy.byPlatform.get(p)!;
    const notes = [...lint, ...(chapterNotes[p] ? [chapterNotes[p]] : []), ...bedLicenceNotes(edl)];
    if (!render) notes.push(`render: no render serves ${profile.label} yet, so no captions file or cover`);
    let srt: string | null = null;
    let vtt: string | null = null;
    const formats = captionsFormatsOf(p);
    // H6: cues R2 deleted under the storage rules leave a note, not a failed package.
    const cues = render && formats.length && render.cuesKey ? await deps.renders.cuesOf(render).catch((err: unknown) => {
      if (!(err instanceof MediaExpired)) throw err;
      notes.push(`captions: ${err.message}`);
      return null;
    }) : null;
    if (cues) {
      for (const f of formats) {
        const key = `${dir}/${p}.${f}`;
        await deps.blobs.put(key, captionsFile(f, cues), f === "srt" ? "application/x-subrip" : "text/vtt");
        if (f === "srt") srt = key;
        else vtt = key;
      }
    }
    const account = profile.account;
    const taken = [...(await takenSlots(deps.db, piece.lane, account, piece.id, now)), ...(madeAt.get(account) ?? [])];
    const postAt = suggestPostAt({ now, timeZone: deps.config.timezone, windows: profile.idealPostWindows, postWindow: spec.post_window ?? null, taken, spacingHours: DEFAULT_SPACING_HOURS });
    if (postAt) madeAt.set(account, [...(madeAt.get(account) ?? []), postAt]);
    const fields: PackageFields = {
      ...text,
      search_phrase: copy.searchPhrase,
      chapters: chapters[p] ?? [],
      localizations: {},
      ai_label: aiLabel,
      made_for_kids: settings.madeForKids,
      paid_placement: settings.paidPlacement,
      post_at: postAt?.toISOString() ?? null,
      cover_key: null,
      thumb_keys: [],
      captions_srt_key: srt,
      captions_vtt_key: vtt,
      cover_timestamp_ms: null,
    };
    rows.push({ id: ulid(now.getTime()), pieceId: piece.id, orderId: piece.orderId, lane: piece.lane, platform: p, version, renderId: render?.id ?? null, fields, lint: notes, status: "draft", recipe: recipeStamp(recipe) });
  }
  try {
    await deps.db.insert(packages).values(rows);
  } catch (err) {
    // Another run of this job made the set first: keep theirs.
    if ((await packagesOf(deps.db, pieceId, version)).length === 0) throw err;
  }
  return packagesOf(deps.db, pieceId, version);
}

// ---- Covers ---------------------------------------------------------------------------

const coverKey = (row: PackageRow, n: string, w: number, h: number) => `${packageDir(row.orderId, row.pieceId, row.version)}/${row.platform}-${n}-${w}x${h}.png`;

/** The cover moments on the master: word gaps, scored stills, the best three. */
export async function coverMoments(renders: PackageRenderSource, master: PackageRender, edl: Edl, words: WordIndex, signal?: AbortSignal): Promise<{ moment: Moment; frame: CoverFrame; score: number }[]> {
  const gaps = spread(wordGaps(edl, words, { hook: master.hookId, length: master.lengthId })).filter((g) => g.timeSec < master.durationSec);
  if (gaps.length === 0) return [];
  const frames = await renders.framesAt(master, gaps.map((g) => g.timeSec), signal);
  const scored = gaps.flatMap((moment, i) => {
    const frame = frames[i];
    return frame ? [{ moment, frame, score: scoreFrame(frame, master) }] : [];
  });
  return pickMoments(scored);
}

/**
 * The cover job: for every draft package of the piece's current version, the
 * cover its platform takes (an image from the lane's template, three
 * thumbnails for 1280x720 long-form, or TikTok's frame time), then ready. A
 * cover that fails to render leaves a lint note; the package is still ready,
 * so a piece always reaches review.
 */
export async function coverPiece(deps: CoverDeps, pieceId: string, signal?: AbortSignal): Promise<PackageRow[]> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new PackageFailed(`piece ${pieceId} not found`);
  // Drafts, and any package whose words were edited since its cover (review.ts: "cover: refreshing"), approved ones too.
  const rows = (await packagesOf(deps.db, pieceId, piece.edlVersion)).filter((r) => r.status === "draft" || r.lint.some((l) => l.startsWith("cover: refreshing")));
  if (rows.length === 0) return packagesOf(deps.db, pieceId, piece.edlVersion);
  const edl = await edlOf(deps.db, deps.blobs, pieceId, piece.edlVersion);
  const words = await wordsOf(deps, edl);
  const renders = await deps.renders.rendersOf(pieceId, piece.edlVersion);
  const master = renders.find((r) => r.role === "master") ?? renders[0] ?? null;
  // Stills that can't be read leave every cover to Rye (a note each); the packages still go to review.
  let picks: Awaited<ReturnType<typeof coverMoments>> = [];
  let noStills: string | null = null;
  try {
    picks = master ? await coverMoments(deps.renders, master, edl, words, signal) : [];
  } catch (err) {
    if (signal?.aborted) throw err;
    noStills = `cover: none, the master's stills: ${err instanceof Error ? err.message : String(err)}`;
  }
  const stills = new Map<string, CoverFrame | null>();
  const stillAt = async (render: PackageRender, t: number): Promise<CoverFrame | null> => {
    const k = `${render.id}@${t}`;
    if (!stills.has(k)) stills.set(k, (await deps.renders.framesAt(render, [t], signal))[0] ?? null);
    return stills.get(k)!;
  };
  for (const row of rows) {
    const p = row.platform as PlatformId;
    const profile = PROFILES[p];
    const f = effectiveFields(row);
    // This run's cover notes replace the last ones.
    const lint = row.lint.filter((l) => !l.startsWith("cover:") && !l.startsWith("render:"));
    const update: Partial<PackageFields> = {};
    // The render it was made on, or the newest attempt of the same version when that row is gone.
    const render = pinnedRender(renders, row);
    if (!render) lint.push(`render: no render of v${row.version} serves ${profile.label}, so no cover`);
    try {
      if (render && picks.length) {
        // Times on this render's own timeline (its hook and length), in word gaps it plays (WP 1.6b review).
        const pick = { hook: render.hookId, length: render.lengthId };
        const size = profile.cover.size ?? { width: render.width, height: render.height };
        const long = size.width === 1280 && size.height === 720;
        const times = variantCoverTimes(edl, words, picks.map((x) => x.moment), pick, long ? 3 : 1);
        if (times.length === 0) {
          lint.push(`cover: none, ${profile.label}'s cut has no moment between words`);
        } else if (profile.cover.kind === "frame") {
          update.cover_timestamp_ms = Math.round(times[0]! * 1000);
        } else if (profile.cover.kind !== "none") {
          const keys: string[] = [];
          for (const [i, at] of times.entries()) {
            const still = await stillAt(render, at);
            if (!still) continue;
            const png = await deps.covers.renderCover(
              { lane: row.lane, kind: long ? "thumb" : "cover", width: size.width, height: size.height, still: await deps.blobs.get(still.key), title: coverTitle(f.title, f.description), face: still.face },
              signal,
            );
            const key = coverKey(row, long ? `thumb-${"abc"[i]}` : "cover", size.width, size.height);
            await deps.blobs.put(key, png, "image/png");
            keys.push(key);
          }
          update.cover_key = keys[0] ?? null;
          if (long) update.thumb_keys = keys;
        }
      } else if (profile.cover.kind !== "none" && render) {
        lint.push(noStills ?? "cover: none, the master gave no moment between words");
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      lint.push(`cover: none, ${err instanceof Error ? err.message : String(err)}`);
    }
    await deps.db
      .update(packages)
      // A package with an error code couldn't fix stays draft: not ready to post until Rye edits it (WP 1.6b review).
      // A new cover makes any zip stale. An approved or excluded package keeps its status.
      .set({ fields: { ...row.fields, ...update }, lint, zipKey: null, renderId: render?.id ?? row.renderId, status: row.status === "draft" || row.status === "ready" ? (hasLintErrors(lint) ? "draft" : "ready") : row.status })
      .where(and(eq(packages.id, row.id), eq(packages.updatedAt, row.updatedAt)));
  }
  return packagesOf(deps.db, pieceId, piece.edlVersion);
}

// ---- Zip --------------------------------------------------------------------------------

/** The text a person pastes: the title, then the caption as posted. */
export function captionTxt(platform: PlatformId, f: Pick<PackageText, "title" | "description" | "hashtags"> & { chapters: PackageChapter[] }): string {
  const body = postText(f, f.chapters);
  return `${PROFILES[platform].text.titleMax !== null && f.title ? `${f.title}\n\n` : ""}${body}\n`;
}

/** meta.json: everything the post needs besides the files, with each declaration's API field. */
export function metaJson(row: PackageRow, f: PackageFields): Record<string, unknown> {
  const p = PROFILES[row.platform as PlatformId];
  return {
    schema: "package/1",
    package_id: row.id,
    piece_id: row.pieceId,
    order_id: row.orderId,
    lane: row.lane,
    platform: row.platform,
    account: p.account,
    edl_version: row.version,
    title: f.title,
    caption: postText(f, f.chapters),
    hashtags: hashtagLine(f.hashtags),
    first_comment: f.first_comment,
    alt_text: f.alt_text,
    chapters: f.chapters,
    post_at_suggested: f.post_at,
    cover_timestamp_ms: f.cover_timestamp_ms,
    declarations: {
      ai_label: { value: f.ai_label, field: p.aiLabelField },
      made_for_kids: { value: f.made_for_kids, field: p.madeForKidsField },
      paid_placement: { value: f.paid_placement, flags: p.extraFlags },
    },
    status: row.status,
  };
}

/** What a package says now, as a short stamp: a zip job and a zip file are keyed on it, so a stale one is never reused. */
export const packageStamp = (row: Pick<PackageRow, "updatedAt">): string => String(row.updatedAt.getTime());

/** Why a package can't be zipped now, or null. A draft or a cover still being redrawn isn't finished. */
export function zipRefusal(row: Pick<PackageRow, "status" | "lint">): string | null {
  if (row.status !== "ready" && row.status !== "approved") return `the package is ${row.status}`;
  if (row.lint.some((l) => l.startsWith("cover: refreshing"))) return "its cover is being redrawn";
  return null;
}

/**
 * The render a package plays: the one it was made on, or, when that row is
 * gone (a retried render under a new attempt), the newest finished render of
 * the same version that serves its platform. The caller re-pins the package
 * to it in the write it makes anyway.
 */
export function pinnedRender(renders: readonly PackageRender[], row: Pick<PackageRow, "renderId" | "platform">): PackageRender | null {
  return (row.renderId ? renders.find((r) => r.id === row.renderId) : undefined) ?? renderFor(renders, row.platform as PlatformId);
}

/**
 * The package's zip under packages/{orderId}/: the file, cover, caption.txt,
 * captions files, meta.json. Streamed: the video goes from R2 to a temp file
 * to the zip to R2 and is never held in memory. Refused while the package
 * isn't finished; written back only when the package is still what it was
 * when the zip started (an edit meanwhile makes it stale).
 */
export async function zipPackage(deps: Pick<CoverDeps, "db" | "blobs" | "renders">, packageId: string): Promise<string> {
  const [row] = await deps.db.select().from(packages).where(eq(packages.id, packageId));
  if (!row) throw new PackageFailed(`no package ${packageId}`);
  if (row.zipKey) return row.zipKey;
  const refused = zipRefusal(row);
  if (refused) throw new PackageFailed(`package ${packageId} can't be zipped: ${refused}`);
  const f = effectiveFields(row);
  const p = row.platform as PlatformId;
  const render = pinnedRender(await deps.renders.rendersOf(row.pieceId, row.version), row);
  if (!render) throw new PackageFailed(`package ${packageId} has no finished render of v${row.version}`);
  const dir = await mkdtemp(path.join(tmpdir(), "zip-"));
  try {
    const video = path.join(dir, `${p}.mp4`);
    await deps.blobs.download(render.finalKey, video);
    const entries: ZipSource[] = [{ name: `${p}.mp4`, path: video }];
    if (f.cover_key) entries.push({ name: "cover.png", data: await deps.blobs.get(f.cover_key) });
    for (const [i, k] of f.thumb_keys.entries()) entries.push({ name: `thumb-${"abc"[i]}.png`, data: await deps.blobs.get(k) });
    entries.push({ name: "caption.txt", data: Buffer.from(captionTxt(p, f)) });
    if (f.first_comment) entries.push({ name: "first-comment.txt", data: Buffer.from(`${f.first_comment}\n`) });
    if (f.captions_srt_key) entries.push({ name: `${p}.srt`, data: await deps.blobs.get(f.captions_srt_key) });
    if (f.captions_vtt_key) entries.push({ name: `${p}.vtt`, data: await deps.blobs.get(f.captions_vtt_key) });
    entries.push({ name: "meta.json", data: Buffer.from(`${JSON.stringify(metaJson(row, f), null, 2)}\n`) });
    const out = path.join(dir, "package.zip");
    await zipToFile(entries, out);
    const key = `${packageDir(row.orderId, row.pieceId, row.version)}/${p}-${row.id}-${packageStamp(row)}.zip`;
    await deps.blobs.putStream(key, createReadStream(out), "application/zip");
    const [saved] = await deps.db
      .update(packages)
      .set({ zipKey: key, renderId: render.id })
      .where(and(eq(packages.id, row.id), eq(packages.updatedAt, row.updatedAt)));
    if ((saved as unknown as { affectedRows?: number })?.affectedRows === 0) throw new PackageFailed(`package ${packageId} changed while its zip was made; zip it again`);
    return key;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A package's lint now, from its text with Rye's edits (the room's re-lint; stations/16-package/review.ts). */
export async function relintRow(deps: { config: Pick<Config, "docsDir" | "kayfabe"> }, row: Pick<PackageRow, "fields" | "edited" | "lane" | "platform">): Promise<string[]> {
  const f = effectiveFields(row);
  const settings = await laneSettings(deps.config.docsDir, row.lane as LaneId);
  return lintEntries(f, {
    lane: settings.lane,
    platform: row.platform as PlatformId,
    searchPhrase: f.search_phrase,
    chapters: f.chapters,
    priceFloorUsd: deps.config.kayfabe.priceFloorUsd,
    allowedLinks: settings.allowedLinks,
    flagTriggers: settings.flagTriggers,
  });
}

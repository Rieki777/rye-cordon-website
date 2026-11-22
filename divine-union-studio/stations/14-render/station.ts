// The render station (WP 1.5, render role): every variant of every piece
// from its EDL. Three jobs:
// - render_piece (a piece's master, or the rest after the critic): the
//   matrix, one plan and one row per variant (the same plan hash finds the
//   done row: a cache hit), and a render_variant child for each not done;
// - render_variant: the graphics child first (once), then the mix, the
//   picture, the composite, the encode and the review assets, then the row;
// - graphics: the HyperFrames overlay windows, packed and stored. When it
//   fails, dies or times out, the variant renders with libass calm captions
//   and no beats (graphics: libass_fallback), so a piece always renders.
// Render never calls a paid API (WP 0.5).
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { ulid } from "ulid";
import { getJson, putFile, putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { jobs, renders, stationRecipes, uploads } from "../../shared/db/schema.ts";
import type { Edl } from "../../shared/edl.ts";
import type { NewJob } from "../../shared/jobs.ts";
import { sourcesOf } from "../../shared/orders.ts";
import { getPiece, type PieceRow } from "../../shared/pieces.ts";
import { RENDER_DEFAULTS, type Recipe } from "../../shared/stations.ts";
import { parseMediaProbe, type MediaProbe, type ProbeJson } from "../../shared/media.ts";
import { runProcess } from "../04-cut/ffmpeg.ts";
import { sdrChain } from "../09-normalize/sdr.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import type { FaceBox } from "../09-normalize/faces.ts";
import { DEFAULT_ENCODE, assemble, totalFrames, type AssemblePlan, type PictureSpan } from "./assemble.ts";
import { frameSegment, type CropPiece, type PicturePiece } from "./framing.ts";
import { gradeFilter } from "./grade.ts";
import { PROJECT_DIR, type RenderKits } from "./graphics/kit.ts";
import { buildFallbackAss } from "./graphics/libass.ts";
import { buildProject, graphicsWorkers, hyperframesInstalled, packFrames, type GraphicsRenderer } from "./graphics/render.ts";
import { overlayWindows } from "./graphics/vars.ts";
import { measureLoudness, mixAudio, samplesOf, type AudioSpan, type MixSegment } from "./mix.ts";
import { loadEdl, planVariant, wordsFor, type MediaPiece, type VariantPlan } from "./plan.ts";
import { captionsVttKeyOf, cuesVtt, makeReviewAssets } from "./review-assets.ts";
import { variantMatrix, type VariantSpec } from "./variants.ts";

export type RenderRow = typeof renders.$inferSelect;
export type RenderRole = "master" | "variants";

export type RenderDeps = {
  db: Db;
  blobs: BlobStore;
  tools: MediaTools;
  kits: RenderKits;
  graphics: GraphicsRenderer;
  /**
   * The input ffmpeg reads for a stored key: a presigned link by default
   * (ffmpeg seeks inside it, spike S2), or a local download (tests, a store
   * without range reads).
   */
  resolve?: (key: string, dir: string) => Promise<string>;
  /** H7: x264 threads this process allows per encode (X264_THREADS); the recipe's value is the most it uses. */
  maxThreads?: number;
};

/** The renderer behind render_variant: real ffmpeg in production, a fake in the unit and acceptance tests. */
export interface VariantRenderer {
  render(deps: RenderDeps, row: RenderRow, plan: VariantPlan, graphicsWindows: GraphicsManifest | null, signal?: AbortSignal): Promise<RenderOutputs>;
}

export type GraphicsManifest = { schema: "graphics/1"; windows: { key: string; startFrame: number; frames: number }[]; workers: number; ms: number };

export type RenderOutputs = {
  finalKey: string;
  bytes: number;
  frames: number;
  durationSec: number;
  loudness: { i: number; tp: number; lra: number } | null;
  review: { proxyKey: string; posterKey: string; spriteKey: string; vttKey: string; contactKey: string | null; hookSheetKey: string | null };
  flags: string[];
};

// ---- Keys --------------------------------------------------------------------------------

export const finalKeyOf = (r: Pick<RenderRow, "orderId" | "pieceId" | "variantKey" | "edlVersion" | "attempt">) =>
  `final/${r.orderId}/${r.pieceId}/${r.variantKey}-e${r.edlVersion}-r${r.attempt}.mp4`;
export const reviewDirOf = (r: Pick<RenderRow, "orderId" | "pieceId" | "variantKey" | "edlVersion" | "attempt">) =>
  `review/${r.orderId}/${r.pieceId}/${r.variantKey}-e${r.edlVersion}-r${r.attempt}`;
/**
 * H6: what a render's later readers need (the plan, the cues packaging reads,
 * the timeline the room reads, the layout QC reads) lives here, under orders/
 * with no lifecycle rule, not under review/ (deleted at 60 days). Per attempt,
 * so a retry never overwrites the plan of the one before.
 */
export const renderDirOf = (r: Pick<RenderRow, "orderId" | "id" | "attempt">) => `orders/${r.orderId}/renders/${r.id}/r${r.attempt}`;
export const planKeyOf = (r: Pick<RenderRow, "orderId" | "id" | "attempt">) => `${renderDirOf(r)}/plan.json`;
/** Where a render made before 2026-11-19 wrote its plan (review/, gone after 60 days). */
export const legacyPlanKeyOf = (r: Parameters<typeof reviewDirOf>[0]) => `${reviewDirOf(r)}/plan.json`;

/** A render's plan: its kept key, else the review/ key an older render wrote it under. */
export async function readPlan(blobs: BlobStore, row: RenderRow): Promise<VariantPlan> {
  if (await blobs.head(planKeyOf(row))) return (await getJson(blobs, planKeyOf(row))) as VariantPlan;
  const legacy = legacyPlanKeyOf(row);
  if (await blobs.head(legacy)) return (await getJson(blobs, legacy)) as VariantPlan;
  throw new Error(`Render ${row.id}'s plan is missing (${planKeyOf(row)}): NoSuchKey`);
}
export const renderPieceKey = (pieceId: string, edlVersion: number, role: RenderRole) => `render_piece:${pieceId}:e${edlVersion}:${role}`;
export const renderVariantKey = (renderId: string, attempt: number) => `render_variant:${renderId}:a${attempt}`;
export const graphicsKey = (renderId: string, attempt = 1) => `graphics:${renderId}:a${attempt}`;

// ---- Recipes -------------------------------------------------------------------------------

/**
 * The x264 settings for one encode. H7: threads is the recipe's, capped at
 * this process's X264_THREADS. The cap changes no recipe hash (nothing
 * re-renders); it only keeps a 6 GB single service from running 8 threads.
 */
export function encodeOf(recipe: Recipe, maxThreads?: number) {
  const threads = num(recipe, "threads", DEFAULT_ENCODE.threads);
  return {
    preset: str(recipe, "preset", DEFAULT_ENCODE.preset),
    crf: num(recipe, "crf", DEFAULT_ENCODE.crf),
    threads: maxThreads ? Math.min(threads, maxThreads) : threads,
    audioKbps: num(recipe, "audio_kbps", DEFAULT_ENCODE.audioKbps),
  };
}

/** The recipe a render station runs now: adopted, or the default. */
export async function renderRecipe(db: Db, station: "render" | "graphics"): Promise<Recipe> {
  const [row] = await db.select().from(stationRecipes).where(eq(stationRecipes.station, station));
  return row?.recipe ?? RENDER_DEFAULTS[station];
}

const num = (r: Recipe, k: string, d: number) => (typeof r.params[k] === "number" ? (r.params[k] as number) : d);
const str = (r: Recipe, k: string, d: string) => (typeof r.params[k] === "string" ? (r.params[k] as string) : d);

// ---- Rows ----------------------------------------------------------------------------------

export async function getRender(db: Db, id: string): Promise<RenderRow | null> {
  const [row] = await db.select().from(renders).where(eq(renders.id, id));
  return row ?? null;
}

export async function rendersOf(db: Db, pieceId: string, edlVersion?: number): Promise<RenderRow[]> {
  return db
    .select()
    .from(renders)
    .where(and(eq(renders.pieceId, pieceId), edlVersion === undefined ? undefined : eq(renders.edlVersion, edlVersion)))
    .orderBy(desc(renders.createdAt));
}

async function updateRender(db: Db, id: string, set: Partial<Omit<RenderRow, "id" | "createdAt">>): Promise<void> {
  await db.update(renders).set(set).where(eq(renders.id, id));
}

const isDup = (err: unknown) => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === "ER_DUP_ENTRY" || e.cause?.code === "ER_DUP_ENTRY";
};

/** The next r{n} of a variant and EDL version, read in the transaction that takes it. */
async function nextAttempt(tx: Parameters<Parameters<Db["transaction"]>[0]>[0], pieceId: string, variantKey: string, edlVersion: number): Promise<number> {
  const [{ n }] = await tx
    .select({ n: sql<number>`coalesce(max(${renders.attempt}), 0)` })
    .from(renders)
    .where(and(eq(renders.pieceId, pieceId), eq(renders.variantKey, variantKey), eq(renders.edlVersion, edlVersion)));
  return Number(n) + 1;
}

/**
 * The row for this plan: the existing one when the content address matches
 * (a cache hit), else a new queued one. Its attempt is taken in one
 * transaction, and (piece, variant, EDL version, attempt) is unique, so two
 * planners at once can't both take r2.
 */
async function ensureRender(db: Db, plan: VariantPlan, hash: string, role: "master" | "variant"): Promise<{ row: RenderRow; created: boolean }> {
  const where = and(eq(renders.pieceId, plan.pieceId), eq(renders.variantKey, plan.spec.key), eq(renders.recipeHash, hash));
  const s = plan.spec;
  for (let tries = 0; tries < 5; tries++) {
    const [found] = await db.select().from(renders).where(where);
    if (found) return { row: found, created: false };
    try {
      await db.transaction(async (tx) => {
        await tx.insert(renders).values({
          id: ulid(),
          pieceId: plan.pieceId,
          orderId: plan.orderId,
          edlVersion: plan.edlVersion,
          variantKey: s.key,
          aspect: s.aspect,
          lengthId: s.length,
          hookId: s.hook,
          role,
          recipeHash: hash,
          attempt: await nextAttempt(tx, plan.pieceId, s.key, plan.edlVersion),
          status: "queued",
          platforms: s.platforms,
          width: s.width,
          height: s.height,
          fps: s.fps,
          durationSec: plan.frames / s.fps,
          frames: plan.frames,
          graphics: "none",
          enhanced: plan.enhanced,
          flags: plan.flags,
        });
      });
      const [row] = await db.select().from(renders).where(where);
      if (row) return { row, created: true };
    } catch (err) {
      // Someone else took this content address (found next pass) or this attempt number (taken again).
      if (!isDup(err)) throw err;
    }
  }
  throw new Error(`render row for ${plan.pieceId} ${s.key} could not be made`);
}

/** Tries of one render row, the first included, before its failure is final. */
export const MAX_RENDER_TRIES = 3;

/**
 * A failed row planned again: back to queued under the next attempt number
 * (its job key carries it, so the dead job's key never blocks it). Null when
 * it has had all its tries: the failure is final and the step says so.
 */
async function retryRender(db: Db, row: RenderRow): Promise<RenderRow | null> {
  if (row.tries >= MAX_RENDER_TRIES) return null;
  for (let tries = 0; tries < 5; tries++) {
    try {
      await db.transaction(async (tx) => {
        const attempt = await nextAttempt(tx, row.pieceId, row.variantKey, row.edlVersion);
        await tx.update(renders).set({ status: "queued", attempt, tries: row.tries + 1, error: null, graphicsKey: null, graphics: "none" }).where(and(eq(renders.id, row.id), eq(renders.status, "failed")));
      });
      return getRender(db, row.id);
    } catch (err) {
      if (!isDup(err)) throw err;
    }
  }
  throw new Error(`render ${row.id} could not be queued again`);
}

// ---- render_piece --------------------------------------------------------------------------

/** An EDL the renderer won't render: refused, never retried (the step says why). */
export class EdlRefused extends Error {}
/** An EDL with check.ok false (1.4's rule). */
export class EdlNotChecked extends EdlRefused {}

/**
 * Why this EDL may not be rendered for this piece, or null. Check must have
 * passed; the EDL must be the one the piece and the key say (its lane, piece,
 * order and version); and the lane wall: every source must be one of this
 * piece's own videos (its plan spec's sources) and an upload of its order.
 */
export async function edlRefusal(db: Db, piece: PieceRow, edl: Edl, edlVersion: number): Promise<string | null> {
  if (!edl.check.ok) return `EDL v${edlVersion} failed Check, so it is not rendered: ${edl.check.errors.slice(0, 3).join("; ") || "no errors listed"}`;
  const wrong: string[] = [];
  if (edl.lane !== piece.lane) wrong.push(`lane ${edl.lane} (the piece is ${piece.lane})`);
  if (edl.piece_id !== piece.id) wrong.push(`piece ${edl.piece_id}`);
  if (edl.order_id !== piece.orderId) wrong.push(`order ${edl.order_id}`);
  if (edl.version !== edlVersion) wrong.push(`version ${edl.version} at v${edlVersion}'s key`);
  if (wrong.length) return `EDL v${edlVersion} is not this piece's: ${wrong.join(", ")}`;
  const own = new Set(((piece.spec as { sources?: { source_id?: string }[] }).sources ?? []).map((s) => s.source_id).filter(Boolean));
  const ids = [...new Set(Object.values(edl.sources).map((s) => s.source_id))];
  // The order's own videos are its files (order_files), so a reused file (dropped again, its upload an earlier order's) is in.
  const rows = ids.length ? await db.select({ id: uploads.sourceId, orderId: uploads.orderId }).from(uploads).where(inArray(uploads.sourceId, ids)) : [];
  const files = new Set(await sourcesOf(db, piece.orderId));
  const inOrder = new Set(rows.filter((r) => r.orderId === piece.orderId || files.has(r.id)).map((r) => r.id));
  const outside = ids.filter((id) => !own.has(id) || !inOrder.has(id));
  if (outside.length) return `EDL v${edlVersion} uses ${outside.length === 1 ? "a source" : "sources"} outside this piece's own videos (${outside.join(", ")}): the lane wall holds`;
  return null;
}

export type PieceRenderResult = { rows: RenderRow[]; children: NewJob[] };

/**
 * The matrix of the piece's EDL version, one plan and row per variant of the
 * role, and the render_variant jobs still to run (as children of parentId).
 */
export async function planPieceRenders(deps: RenderDeps, pieceId: string, edlVersion: number, role: RenderRole, parentId: string | null): Promise<PieceRenderResult> {
  const piece = await getPiece(deps.db, pieceId);
  if (!piece) throw new Error(`No piece ${pieceId}`);
  const edl = await loadEdl(deps.blobs, piece.orderId, piece.id, edlVersion);
  // 1.4's rule: an EDL that failed Check (a saved fallback) is never rendered; nor one that isn't this piece's, or crosses the lane wall.
  const refused = await edlRefusal(deps.db, piece, edl, edlVersion);
  if (refused) throw edl.check.ok ? new EdlRefused(refused) : new EdlNotChecked(refused);
  const words = await wordsFor(deps.blobs, edl);
  const kit = await deps.kits.kitFor(edl.lane, edl.series);
  const [recipe, storedGraphics] = await Promise.all([renderRecipe(deps.db, "render"), renderRecipe(deps.db, "graphics")]);
  // The recipe that is hashed is the one that runs: the worker count this process really uses.
  const graphicsRecipe = { ...storedGraphics, params: { ...storedGraphics.params, workers: deps.graphics.workers ?? graphicsWorkers() } };
  const matrix = variantMatrix(edl);
  const specs: VariantSpec[] = role === "master" ? [matrix.master] : matrix.variants;
  const rows: RenderRow[] = [];
  const children: NewJob[] = [];
  for (const spec of specs) {
    const { plan, hash } = await planVariant({ db: deps.db }, { edl, words, spec, kit, recipe, graphicsRecipe, pieceId: piece.id, orderId: piece.orderId, edlVersion });
    let { row } = await ensureRender(deps.db, plan, hash, spec.role);
    if (row.status === "failed") {
      const again = await retryRender(deps.db, row);
      if (!again) {
        rows.push(row);
        continue;
      }
      row = again;
    }
    if (row.status !== "done") {
      await putJson(deps.blobs, planKeyOf(row), plan);
      children.push({
        kind: "render_variant",
        subject: row.id,
        idempotencyKey: renderVariantKey(row.id, row.attempt),
        laneId: piece.lane,
        parentId,
        maxAttempts: 2,
        payload: { pieceId: piece.id, orderId: piece.orderId },
      });
    }
    rows.push(row);
  }
  return { rows, children };
}

// ---- render_variant ------------------------------------------------------------------------

/** Whether the variant needs its graphics child first: one for each render, made once. */
export async function graphicsGate(db: Db, row: RenderRow, plan: VariantPlan): Promise<{ need: false } | { need: true; job: NewJob | null }> {
  if (!plan.layout.items.length || row.graphicsKey) return { need: false };
  const [g] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.idempotencyKey, graphicsKey(row.id, row.attempt)));
  if (!g) return { need: true, job: { kind: "graphics", subject: row.id, idempotencyKey: graphicsKey(row.id, row.attempt), maxAttempts: 2, payload: { pieceId: row.pieceId, orderId: row.orderId } } };
  if (g.status === "done" || g.status === "dead") return { need: false };
  return { need: true, job: null };
}

/** Renders one variant: its row goes running, then done with every key. A done row is left alone (a retry, a double tap). */
export async function renderVariant(deps: RenderDeps, renderer: VariantRenderer, renderId: string, signal?: AbortSignal): Promise<RenderRow> {
  const row = await getRender(deps.db, renderId);
  if (!row) throw new Error(`No render ${renderId}`);
  if (row.status === "done") return row;
  const plan = await readPlan(deps.blobs, row);
  await updateRender(deps.db, row.id, { status: "running", error: null });
  const manifest = row.graphicsKey ? ((await getJson(deps.blobs, row.graphicsKey)) as GraphicsManifest) : null;
  const graphics = manifest ? "hyperframes" : plan.layout.items.length ? "libass_fallback" : "none";
  const out = await renderer.render(deps, { ...row, graphics }, plan, manifest, signal);
  const flags = [...new Set([...(row.flags ?? []), ...out.flags, ...(graphics === "libass_fallback" ? ["graphics_libass_fallback"] : [])])];
  const dir = reviewDirOf(row);
  // H6: kept, outside review/'s 60 days; the row stores each key, so older rows still read their review/ keys.
  const kept = renderDirOf(row);
  await putJson(deps.blobs, `${kept}/cues.json`, { schema: "cues/1", fps: plan.spec.fps, cues: plan.cues });
  await putJson(deps.blobs, `${kept}/timeline.json`, plan.timeline);
  await putJson(deps.blobs, `${kept}/layout.json`, { schema: "layout/1", graphics, ...plan.layout });
  // M1 1.7 (the review room's renders source): captions the file doesn't burn in, as WebVTT for the player.
  if (!plan.spec.burnCaptions && plan.cues.length) await deps.blobs.put(captionsVttKeyOf(dir), cuesVtt(plan.cues), "text/vtt");
  await updateRender(deps.db, row.id, {
    status: "done",
    graphics,
    finalKey: out.finalKey,
    bytes: out.bytes,
    frames: out.frames,
    durationSec: out.durationSec,
    loudness: out.loudness,
    proxyKey: out.review.proxyKey,
    posterKey: out.review.posterKey,
    spriteKey: out.review.spriteKey,
    vttKey: out.review.vttKey,
    contactKey: out.review.contactKey,
    hookSheetKey: out.review.hookSheetKey,
    cuesKey: `${kept}/cues.json`,
    timelineKey: `${kept}/timeline.json`,
    layoutKey: `${kept}/layout.json`,
    flags,
  });
  return (await getRender(deps.db, row.id))!;
}

/** A dead render_variant: the row fails with why, so the piece's step can say so. */
export async function failRender(db: Db, renderId: string, error: string): Promise<void> {
  await db.update(renders).set({ status: "failed", error: error.slice(0, 4000) }).where(eq(renders.id, renderId));
}

/** The graphics job's failure on the row, so the variant knows why it fell back to libass. */
export async function noteGraphicsFailure(db: Db, renderId: string, why: string): Promise<void> {
  const row = await getRender(db, renderId);
  if (!row) return;
  await updateRender(db, renderId, { flags: [...new Set([...(row.flags ?? []), `graphics_failed:${why.slice(0, 120)}`])] });
}

// ---- graphics ------------------------------------------------------------------------------

/** Renders and stores every overlay window of one variant, and records the manifest on its row. */
export async function renderGraphics(deps: RenderDeps, renderId: string, signal?: AbortSignal): Promise<GraphicsManifest> {
  const row = await getRender(deps.db, renderId);
  if (!row) throw new Error(`No render ${renderId}`);
  if (row.graphicsKey) return (await getJson(deps.blobs, row.graphicsKey)) as GraphicsManifest;
  const plan = await readPlan(deps.blobs, row);
  const kit = await deps.kits.kitFor(plan.lane, plan.series);
  const mergeSec = num(plan.graphicsRecipe, "window_merge_sec", 2);
  const windows = overlayWindows(plan.layout, mergeSec);
  const started = Date.now();
  const dir = await mkdtemp(path.join(tmpdir(), "du-gfx-"));
  const stored: GraphicsManifest["windows"] = [];
  try {
    for (const w of windows) {
      const project = path.join(dir, `w${w.index}`);
      await buildProject(project, kit, w, { width: plan.spec.width, height: plan.spec.height }, plan.spec.fps);
      const frames = await deps.graphics.renderWindow(project, path.join(dir, `w${w.index}-out`), { frames: w.frames, signal });
      const packed = path.join(dir, `w${w.index}.mkv`);
      await packFrames(deps.tools, frames, plan.spec.fps, w.frames, packed, signal);
      const key = `${reviewDirOf(row)}/gfx/w${w.index}.mkv`;
      await putFile(deps.blobs, key, packed, "video/x-matroska");
      stored.push({ key, startFrame: w.startFrame, frames: w.frames });
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  const manifest: GraphicsManifest = { schema: "graphics/1", windows: stored, workers: (deps.graphics as { workers?: number }).workers ?? 0, ms: Date.now() - started };
  const key = `${reviewDirOf(row)}/gfx/manifest.json`;
  await putJson(deps.blobs, key, manifest);
  await updateRender(deps.db, row.id, { graphicsKey: key });
  return manifest;
}

export const graphicsAvailable = (): boolean => hyperframesInstalled();

// ---- The real renderer -----------------------------------------------------------------------

/** Faces from a source's signals.json (analyze, WP 1.3), [] when there are none. */
async function facesOf(blobs: BlobStore, key: string | null): Promise<FaceBox[]> {
  if (!key) return [];
  try {
    const s = (await getJson(blobs, key)) as { faces?: FaceBox[] };
    return s.faces ?? [];
  } catch {
    return [];
  }
}

const defaultResolve = (blobs: BlobStore) => async (key: string) => blobs.presignGet(key, 6 * 3600);

/** Downloads a key into dir and checks its size against the store's: a short download fails here, not as a frozen frame later. */
export const verifiedDownload =
  (blobs: BlobStore) =>
  async (key: string, dir: string): Promise<string> => {
    const file = await downloadResolve(blobs)(key, dir);
    const want = (await blobs.head(key))?.bytes;
    const got = (await stat(file)).size;
    if (want === undefined || got !== want) throw new Error(`download of ${key} is ${got} bytes, the store has ${want ?? "nothing"}`);
    return file;
  };

export class FfmpegVariantRenderer implements VariantRenderer {
  async render(deps: RenderDeps, row: RenderRow, plan: VariantPlan, manifest: GraphicsManifest | null, signal?: AbortSignal): Promise<RenderOutputs> {
    const work = await mkdtemp(path.join(tmpdir(), "du-render-"));
    const resolve = deps.resolve ?? defaultResolve(deps.blobs);
    const local = deps.resolve ?? verifiedDownload(deps.blobs);
    const inputs = new Map<string, string>();
    /**
     * Small files (enhanced windows, overlay windows) are downloaded and
     * checked for size first; whole sources (mezzanine, raw, the FLAC) are
     * read through a link, with reconnects and -xerror (assemble.ts).
     */
    const inputOf = async (key: string, small = false) => {
      if (!inputs.has(key)) inputs.set(key, await (small ? local : resolve)(key, work));
      return inputs.get(key)!;
    };
    const probes = new Map<string, MediaProbe>();
    const probeOf = async (input: string) => {
      if (!probes.has(input)) {
        const { stdout } = await runProcess(deps.tools.ffprobePath, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", input], {
          signal,
          deadline: Date.now() + 60_000,
          limit: "1-minute",
        });
        probes.set(input, parseMediaProbe(JSON.parse(stdout) as ProbeJson));
      }
      return probes.get(input)!;
    };
    try {
      const spec = plan.spec;
      const fps = spec.fps;
      const flags: string[] = [];
      const filters = await deps.tools.filters();
      const kit = await deps.kits.kitFor(plan.lane, plan.series);
      // The picture: per segment, framed from its face track, cut into spans by framing piece and media piece.
      const spans: PictureSpan[] = [];
      const faceCache = new Map<string, FaceBox[]>();
      for (const seg of plan.segments) {
        const first = seg.picture[0];
        if (!first?.key) throw new Error(`segment ${seg.id} has no picture`);
        const firstInput = await inputOf(first.key, first.kind === "enhanced");
        const probe = await probeOf(firstInput);
        const source = { width: probe.width, height: probe.height };
        if (seg.facesKey && !faceCache.has(seg.facesKey)) faceCache.set(seg.facesKey, await facesOf(deps.blobs, seg.facesKey));
        const pieces = frameSegment({
          source,
          output: { width: spec.width, height: spec.height },
          mode: seg.framing,
          inSec: seg.in,
          outSec: seg.in + seg.frames / fps,
          fps,
          faces: seg.facesKey ? (faceCache.get(seg.facesKey) ?? []) : [],
          words: seg.words,
          shots: seg.shots,
          ceilingSec: kit.shot_hold_ceiling_sec,
        });
        for (const fp of pieces) {
          for (const [k, mp] of seg.picture.entries()) {
            // Media pieces meet on whole frames; the first starts the segment and the last ends it, so no frame is lost to rounding.
            const m0 = k === 0 ? 0 : Math.round((mp.from - seg.in) * fps);
            const m1 = k === seg.picture.length - 1 ? seg.frames : Math.round((mp.to - seg.in) * fps);
            const a = Math.max(fp.from, m0);
            const b = Math.min(fp.to, seg.frames, m1);
            if (b <= a) continue;
            const input = await inputOf(mp.key!, mp.kind === "enhanced");
            const p = await probeOf(input);
            const toSdr = mp.kind === "raw" ? sdrChain(p, { width: p.width, height: p.height }, filters).chain : null;
            spans.push({ input, seek: seg.in + a / fps - mp.fileStart, frames: b - a, source: { width: p.width, height: p.height }, toSdr, framing: slice(fp, a, b) });
          }
        }
      }
      // The voice.
      const segments: MixSegment[] = [];
      for (const seg of plan.segments) {
        const spansA: AudioSpan[] = [];
        for (const v of seg.voice) {
          const dur = Math.max(0, v.to - v.from);
          if (v.kind === "silence" || !v.key) spansA.push({ input: "", seek: 0, dur });
          else spansA.push({ input: await inputOf(v.key, v.kind === "enhanced"), seek: Math.max(0, v.from - v.fileStart), dur });
        }
        segments.push({ id: seg.id, spans: spansA, samples: samplesOf(seg.frames, fps), fadeMs: seg.fadeMs });
      }
      // The music bed (a small file): downloaded and checked like a window.
      const bed = plan.bed ? { input: await inputOf(plan.bed.key, true), db: plan.bed.db, loudnessLufs: plan.bed.loudnessLufs } : null;
      const mix = await mixAudio(deps.tools, segments, spec.loudness, path.join(work, "mix.wav"), { signal, levelLufs: num(plan.recipe, "level_lufs", -20), bed });
      // Graphics: the stored overlay windows, or libass captions when the overlay failed.
      const overlays = [];
      for (const w of manifest?.windows ?? []) {
        const input = await inputOf(w.key, true);
        // A short window would end early and overlay pass would drop its captions without a word: count it first.
        const have = await countFrames(deps.tools, input, signal);
        if (have !== w.frames) throw new Error(`overlay window ${w.key} has ${have} frames, not ${w.frames}`);
        overlays.push({ input, startFrame: w.startFrame, frames: w.frames });
      }
      let ass: AssemblePlan["ass"] = null;
      if (!manifest && row.graphics === "libass_fallback") {
        const text = buildFallbackAss(plan.layout, kit);
        if (text) {
          const file = path.join(work, "captions.ass");
          await writeFile(file, text, "utf8");
          ass = { path: file, fontsDir: path.join(PROJECT_DIR, "assets", "fonts") };
        }
      }
      const grade = gradeFilter(kit.grade, num(plan.recipe, "grain_seed", 1111));
      if (grade.unknown) flags.push(`grade_unknown:${kit.grade.name}`);
      const out = path.join(work, "final.mp4");
      const encode = encodeOf(plan.recipe, deps.maxThreads);
      await assemble(deps.tools, { size: { width: spec.width, height: spec.height }, fps, spans, grade: grade.chain, overlays, ass, audio: mix.path, out, encode }, work, signal);
      // QC's first line: every frame is there (S1's dropped frames would show here).
      const frames = await countFrames(deps.tools, out, signal);
      // The plan's frames, not the spans': a span lost or doubled anywhere is a failed render, never a flag.
      if (totalFrames(spans) !== plan.frames) throw new Error(`render ${row.id}: the picture spans hold ${totalFrames(spans)} frames, the plan ${plan.frames}`);
      if (frames !== plan.frames) throw new Error(`render ${row.id}: the file has ${frames} frames, the plan ${plan.frames}`);
      const loudness = await measureLoudness(deps.tools, out, spec.loudness, { signal });
      const reviewDir = path.join(work, "review");
      await mkdir(reviewDir, { recursive: true });
      const beatStarts = plan.layout.items.filter((i) => i.kind !== "caption").map((i) => i.start);
      const files = await makeReviewAssets(deps.tools, out, reviewDir, {
        width: spec.width,
        height: spec.height,
        fps,
        durationSec: frames / fps,
        posterSec: Math.min(1, (frames - 1) / fps),
        beatStarts,
        master: row.role === "master",
        proxyLongEdge: num(plan.recipe, "proxy_long_edge", 1280),
        proxyCrf: num(plan.recipe, "proxy_crf", 26),
        signal,
      });
      const finalKey = finalKeyOf(row);
      const dir = reviewDirOf(row);
      await putFile(deps.blobs, finalKey, out, "video/mp4");
      const up = async (file: string | null, name: string, type: string) => {
        if (!file) return null;
        const key = `${dir}/${name}`;
        await putFile(deps.blobs, key, file, type);
        return key;
      };
      const review = {
        proxyKey: (await up(files.proxy, "proxy.mp4", "video/mp4"))!,
        posterKey: (await up(files.poster, "poster.jpg", "image/jpeg"))!,
        spriteKey: (await up(files.sprite, "sprite.jpg", "image/jpeg"))!,
        vttKey: (await up(files.vtt, "sprite.vtt", "text/vtt"))!,
        contactKey: await up(files.contact, "contact.jpg", "image/jpeg"),
        hookSheetKey: await up(files.hooks, "hooks.jpg", "image/jpeg"),
      };
      return { finalKey, bytes: (await stat(out)).size, frames, durationSec: frames / fps, loudness, review, flags };
    } finally {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** A framing piece cut to frames [a, b) of its segment. */
function slice(p: PicturePiece, a: number, b: number): PicturePiece {
  if (p.kind !== "crop") return { ...p, from: a, to: b };
  const crop: CropPiece = { ...p, from: a, to: b, path: p.path.slice(a - p.from, b - p.from) };
  return crop;
}

/** Video frames in a file, by counting packets (fast: no decode). */
export async function countFrames(tools: MediaTools, file: string, signal?: AbortSignal): Promise<number> {
  const { stdout } = await runProcess(tools.ffprobePath, ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", file], {
    signal,
    deadline: Date.now() + 120_000,
    limit: "2-minute",
  });
  return Number(stdout.trim().split(/\s+/)[0]) || 0;
}

/** Downloads a key into dir (tests, or a store without range reads). */
export const downloadResolve =
  (blobs: BlobStore) =>
  async (key: string, dir: string): Promise<string> => {
    const local = path.join(dir, "in", key.replace(/[^A-Za-z0-9._-]+/g, "_"));
    if (!existsSync(local)) {
      await mkdir(path.dirname(local), { recursive: true });
      await blobs.download(key, local);
    }
    return local;
  };

export type { PieceRow, MediaPiece };

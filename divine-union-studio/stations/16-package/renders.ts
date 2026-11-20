// What packaging reads of 1.5's renders (WP 1.6b): the PackageRenderSource
// over the renders table (stations/14-render/station.ts rendersOf), each
// render's cues.json, and stills of a render scored for covers: ffmpeg seeks
// to each time (through a presigned link, as 1.5 reads sources), writes a
// JPEG at the render's size and a small bgr24 frame, which gives the
// sharpness (the Laplacian's variance) and, with the face model 1.3 loads
// (YuNet when the image has it), the largest face.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MediaExpired } from "../../shared/storage-rules.ts";
import { getJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import type { Cue } from "../../shared/edl.ts";
import { resolvePlatform, type PlatformId } from "../../shared/platforms.ts";
import { detectorFrame, loadFaceDetector, type FaceDetector } from "../09-normalize/faces.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { rendersOf, type RenderRow } from "../14-render/station.ts";
import type { CoverFrame, PackageRender, PackageRenderSource } from "./render-source.ts";

/** A render row as packaging reads it. */
export function packageRenderOf(r: RenderRow): PackageRender {
  return {
    id: r.id,
    pieceId: r.pieceId,
    orderId: r.orderId,
    role: r.role,
    edlVersion: r.edlVersion,
    platforms: (r.platforms ?? []).flatMap((p) => {
      const id = resolvePlatform(p);
      return id ? [id] : [];
    }) as PlatformId[],
    hookId: r.hookId,
    lengthId: r.lengthId,
    finalKey: r.finalKey!,
    cuesKey: r.cuesKey,
    width: r.width,
    height: r.height,
    fps: r.fps,
    durationSec: r.durationSec,
  };
}

/**
 * The piece's finished renders of a version: done, with a file, the newest
 * attempt of each variant, the master first.
 */
export function finishedRenders(rows: readonly RenderRow[]): PackageRender[] {
  const seen = new Set<string>();
  const out: PackageRender[] = [];
  for (const r of [...rows].sort((a, b) => b.attempt - a.attempt || b.createdAt.getTime() - a.createdAt.getTime())) {
    if (r.status !== "done" || !r.finalKey || seen.has(r.variantKey)) continue;
    seen.add(r.variantKey);
    out.push(packageRenderOf(r));
  }
  return out.sort((a, b) => (a.role === b.role ? 0 : a.role === "master" ? -1 : 1));
}

/** How sharp a frame is, 0 to 1: the variance of the Laplacian on its luma, as v / (v + 100). */
export function sharpnessOf(bgr: Buffer, w: number, h: number): number {
  if (w < 3 || h < 3 || bgr.length < w * h * 3) return 0;
  const y = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) y[i] = 0.114 * bgr[3 * i]! + 0.587 * bgr[3 * i + 1]! + 0.299 * bgr[3 * i + 2]!;
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let r = 1; r < h - 1; r++) {
    for (let c = 1; c < w - 1; c++) {
      const i = r * w + c;
      const lap = 4 * y[i]! - y[i - 1]! - y[i + 1]! - y[i - w]! - y[i + w]!;
      sum += lap;
      sq += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  const v = sq / n - mean * mean;
  return Math.round((v / (v + 100)) * 1e4) / 1e4;
}

export type RendersTableDeps = {
  db: Db;
  blobs: BlobStore;
  tools: MediaTools;
  /** The input ffmpeg reads for a key; default a presigned link (ffmpeg seeks inside it). */
  resolve?: (key: string, dir: string) => Promise<string>;
  /** The face model for a frame size; default 1.3's loader (YuNet when the image has it, else none). */
  faces?: (frame: { width: number; height: number }) => Promise<FaceDetector>;
};

export class RendersTableSource implements PackageRenderSource {
  private readonly deps: RendersTableDeps;
  /** The face model, loaded once per frame size for this source's life (one job). */
  private readonly detectors = new Map<string, Promise<FaceDetector>>();

  constructor(deps: RendersTableDeps) {
    this.deps = deps;
  }

  async rendersOf(pieceId: string, edlVersion: number): Promise<PackageRender[]> {
    return finishedRenders(await rendersOf(this.deps.db, pieceId, edlVersion));
  }

  async cuesOf(render: PackageRender): Promise<Cue[]> {
    if (!render.cuesKey) return [];
    // H6: looked for first; an older render's cues under review/ go at 60 days.
    if (!(await this.deps.blobs.head(render.cuesKey))) throw new MediaExpired(render.cuesKey);
    return ((await getJson(this.deps.blobs, render.cuesKey)) as { cues?: Cue[] }).cues ?? [];
  }

  async framesAt(render: PackageRender, times: readonly number[], signal?: AbortSignal): Promise<CoverFrame[]> {
    const dir = await mkdtemp(path.join(tmpdir(), "stills-"));
    try {
      const input = this.deps.resolve ? await this.deps.resolve(render.finalKey, dir) : await this.deps.blobs.presignGet(render.finalKey, 3600);
      const small = detectorFrame(render.width, render.height);
      const size = `${small.width}x${small.height}`;
      if (!this.detectors.has(size)) this.detectors.set(size, (this.deps.faces ?? (async (f) => (await loadFaceDetector(f)).detector))(small));
      const detector = await this.detectors.get(size)!;
      const out: CoverFrame[] = [];
      for (const t of times) {
        const at = Math.max(0, Math.min(t, Math.max(0, render.durationSec - 1 / render.fps))).toFixed(3);
        const jpg = path.join(dir, `${at}.jpg`);
        const raw = path.join(dir, `${at}.bgr`);
        // One seek and decode, two outputs: the small frame for scoring and the still at full size.
        await this.deps.tools.ffmpeg(
          ["-ss", at, "-i", input, "-map", "0:v:0", "-frames:v", "1", "-vf", `scale=${small.width}:${small.height}`, "-pix_fmt", "bgr24", "-f", "rawvideo", raw, "-map", "0:v:0", "-frames:v", "1", "-q:v", "3", jpg],
          { signal, limitMs: 120_000 },
        );
        // A frame that can't be read scores nothing; the still is what counts.
        const bgr = await readFile(raw).catch(() => Buffer.alloc(0));
        const key = `packages/${render.orderId}/${render.pieceId}/e${render.edlVersion}/stills/${render.id}-${Math.round(Number(at) * 1000)}.jpg`;
        await this.deps.blobs.put(key, await readFile(jpg), "image/jpeg");
        const whole = bgr.length === small.width * small.height * 3;
        const sameFrame = detector.frame.width === small.width && detector.frame.height === small.height;
        const faces = whole && sameFrame ? await detector.detect(bgr, Number(at)) : [];
        const face = faces.sort((a, b) => b.w * b.h - a.w * a.h)[0];
        out.push({ timeSec: Number(at), key, sharpness: whole ? sharpnessOf(bgr, small.width, small.height) : 0, face: face ? { x: face.x, y: face.y, w: face.w, h: face.h } : null });
      }
      return out;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

// Fakes for WP 1.5's render station: a variant renderer that writes a few
// bytes where the MP4 would go, a HyperFrames that writes nothing (or
// fails), and media tools whose ffmpeg only touches its output file. With
// these the render jobs run end to end with no ffmpeg and no Chrome.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { putJson, type BlobStore } from "../../shared/blob.ts";
import { edlKey, type Edl } from "../../shared/edl.ts";
import type { MediaTools } from "../../stations/09-normalize/tools.ts";
import type { GraphicsRenderer } from "../../stations/14-render/graphics/render.ts";
import type { VariantPlan } from "../../stations/14-render/plan.ts";
import { finalKeyOf, reviewDirOf, type GraphicsManifest, type RenderDeps, type RenderOutputs, type RenderRow, type VariantRenderer } from "../../stations/14-render/station.ts";

export class FakeVariantRenderer implements VariantRenderer {
  readonly calls: { renderId: string; key: string; role: string; graphics: string; windows: number; edlVersion: number }[] = [];
  failNext: Error | null = null;

  async render(deps: RenderDeps, row: RenderRow, plan: VariantPlan, manifest: GraphicsManifest | null): Promise<RenderOutputs> {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    this.calls.push({ renderId: row.id, key: row.variantKey, role: row.role, graphics: row.graphics, windows: manifest?.windows.length ?? 0, edlVersion: row.edlVersion });
    const finalKey = finalKeyOf(row);
    const dir = reviewDirOf(row);
    await deps.blobs.put(finalKey, Buffer.from(`fake ${row.variantKey}`), "video/mp4");
    // M1 1.7 and 1.8: the review assets as bytes, so the room has something to play and the critic its sheets.
    for (const name of ["proxy.mp4", "poster.jpg", "sprite.jpg", "sprite.vtt", ...(row.role === "master" ? ["contact.jpg", "hooks.jpg"] : [])]) await deps.blobs.put(`${dir}/${name}`, Buffer.from(`fake ${name}`), "application/octet-stream");
    return {
      finalKey,
      bytes: 10,
      frames: plan.frames,
      durationSec: plan.frames / plan.spec.fps,
      loudness: { i: -14, tp: -1.6, lra: 5 },
      review: { proxyKey: `${dir}/proxy.mp4`, posterKey: `${dir}/poster.jpg`, spriteKey: `${dir}/sprite.jpg`, vttKey: `${dir}/sprite.vtt`, contactKey: row.role === "master" ? `${dir}/contact.jpg` : null, hookSheetKey: row.role === "master" ? `${dir}/hooks.jpg` : null },
      flags: [],
    };
  }
}

/** HyperFrames that "renders" one empty PNG per window, or fails every render when `fail` is set. */
export class FakeGraphics implements GraphicsRenderer {
  readonly windows: string[] = [];
  fail: Error | null = null;
  workers = 2;

  /** Frames short of the window, to show a short render fails the graphics job. */
  short = 0;

  async renderWindow(projectDir: string, outDir: string, opts: { frames: number }): Promise<string[]> {
    if (this.fail) throw this.fail;
    this.windows.push(projectDir);
    await mkdir(outDir, { recursive: true });
    const files: string[] = [];
    for (let i = 1; i <= opts.frames - this.short; i++) {
      const f = path.join(outDir, `frame_${String(i).padStart(6, "0")}.png`);
      await writeFile(f, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      files.push(f);
    }
    return files;
  }
}

/** Media tools that run nothing: ffmpeg writes its output (the last argument) and says nothing. */
export function fakeMediaTools(): MediaTools {
  return {
    ffmpegPath: "ffmpeg",
    ffprobePath: "ffprobe",
    ffmpeg: async (args: readonly string[]) => {
      const out = args.at(-1);
      if (out && out !== "-") await writeFile(out, "fake");
      return "";
    },
    filters: async () => new Set<string>(),
  } as unknown as MediaTools;
}

/** Saves a piece's EDL where the renderer reads it. */
export async function putEdl(blobs: BlobStore, edl: Edl): Promise<void> {
  await putJson(blobs, edlKey(edl.order_id, edl.piece_id, edl.version), edl);
}

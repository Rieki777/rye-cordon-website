// The library mezzanine (WP 1.3, render role, priority -10): mezz/{id}.mp4,
// 1080p on the short edge, SDR BT.709, constant 30 fps, for M2's library and
// for re-cuts after raw/ is deleted at 180 days. No order waits on it.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { putFile, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia } from "../../shared/db/schema.ts";
import { fitShortEdge } from "../../shared/media.ts";
import { getUpload } from "../../shared/repo.ts";
import { mediaRecipe, normalizeParams } from "../13-enhance/recipes.ts";
import { mediaLimitMs } from "./sdr.ts";
import { pictureChain, proxyArgs, sourceInput } from "./normalize.ts";
import type { MediaTools } from "./tools.ts";

export const mezzKeyOf = (sourceId: string) => `mezz/${sourceId}.mp4`;
export const MEZZ_PRIORITY = -10;

export async function makeMezz(deps: { db: Db; blobs: BlobStore; tools: MediaTools }, sourceId: string, signal?: AbortSignal): Promise<string> {
  const p = normalizeParams(await mediaRecipe(deps.db, "normalize"));
  const upload = await getUpload(deps.db, sourceId);
  const dir = await mkdtemp(path.join(tmpdir(), `mezz-${sourceId}-`));
  try {
    const src = await sourceInput(deps.tools, deps.blobs, upload.r2Key, dir, signal);
    const size = fitShortEdge(src.probe.width, src.probe.height, p.mezzShortEdge);
    const { chain, toneMapped } = pictureChain(src.probe, size, await deps.tools.filters());
    const out = path.join(dir, "mezz.mp4");
    // The proxy's argv at library quality: CRF 18, keyframe each second.
    await deps.tools.ffmpeg(proxyArgs(src.input, src.probe, chain, out, { fps: p.fps, crf: 18 }), {
      signal,
      limitMs: mediaLimitMs(src.probe.durationSec, { width: src.probe.width, height: src.probe.height }, { hdr: toneMapped, secPerHdSec: 3 }),
    });
    const key = mezzKeyOf(sourceId);
    await putFile(deps.blobs, key, out, "video/mp4");
    await deps.db.update(sourceMedia).set({ mezzKey: key }).where(eq(sourceMedia.sourceId, sourceId));
    return key;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

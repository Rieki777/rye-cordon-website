// Normalize (WP 1.3, render role): one fast pass per source so planning can
// start. From the raw file, read through a presigned link (spike S2: ffmpeg
// seeks inside it with range requests, so nothing is downloaded whole):
// - audio/{id}.flac: 48 kHz stereo, channels mapped by index as the cut
//   renderer does (stereoStep);
// - proxy/{id}.mp4: 540p on the short edge, SDR BT.709 (HDR tone-mapped
//   once, with the resize inside the first zscale so the float math runs
//   small), constant 30 fps, a keyframe every second, AAC stereo;
// - signals/{id}/still-01..12.jpg and contact.jpg, from the proxy;
// - the source_media row with the probe.
import { classifyProbeError } from "./upload-probe.ts";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { putFile, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia } from "../../shared/db/schema.ts";
import { fitShortEdge, type MediaProbe } from "../../shared/media.ts";
import { getUpload } from "../../shared/repo.ts";
import { stereoStep } from "../04-cut/ffmpeg.ts";
import { defaultMediaRecipe, mediaRecipe, normalizeParams, recipeKey, type Recipe } from "../13-enhance/recipes.ts";
import { mediaLimitMs, sdrChain } from "./sdr.ts";
import type { MediaTools } from "./tools.ts";

export const audioKeyOf = (sourceId: string) => `audio/${sourceId}.flac`;
export const proxyKeyOf = (sourceId: string) => `proxy/${sourceId}.mp4`;
export const stillKeyOf = (sourceId: string, n: number) => `signals/${sourceId}/still-${String(n).padStart(2, "0")}.jpg`;
export const contactKeyOf = (sourceId: string) => `signals/${sourceId}/contact.jpg`;
export const signalsKeyOf = (sourceId: string) => `signals/${sourceId}/signals.json`;

const BT709 = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];
const BT709_FRAMES = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

/** The picture chain to SDR BT.709 at `size` (stations/09-normalize/sdr.ts). */
export const pictureChain = sdrChain;

/** The stereo FLAC: stereo by channel index, then 48 kHz s16. A silent source gets silence of its length. */
export function flacArgs(input: string, probe: MediaProbe, out: string, rate = 48_000): string[] {
  if (!probe.audio) {
    return ["-f", "lavfi", "-i", `anullsrc=r=${rate}:cl=stereo`, "-t", probe.durationSec.toFixed(3), "-c:a", "flac", out];
  }
  const stereo = stereoStep({ channels: probe.audio.channels ?? undefined, channelLayout: probe.audio.layout });
  const af = [stereo, `aresample=${rate}`, `aformat=sample_fmts=s16:sample_rates=${rate}:channel_layouts=stereo`].filter(Boolean).join(",");
  return ["-dn", "-sn", "-vn", "-i", input, "-map", "0:a:0", "-af", af, "-c:a", "flac", out];
}

/** The proxy: constant 30 fps, keyframe each second, SDR, with the audio as AAC stereo. */
export function proxyArgs(input: string, probe: MediaProbe, chain: string, out: string, opts: { fps: number; crf: number }): string[] {
  const vf = `${chain},fps=${opts.fps},${BT709_FRAMES}`;
  const args = ["-dn", "-sn", "-i", input, "-map", "0:V:0"];
  if (probe.audio) args.push("-map", "0:a:0");
  args.push("-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", String(opts.crf), "-pix_fmt", "yuv420p");
  args.push("-r", String(opts.fps), "-g", String(opts.fps), "-keyint_min", String(opts.fps), "-sc_threshold", "0", ...BT709);
  if (probe.audio) {
    const stereo = stereoStep({ channels: probe.audio.channels ?? undefined, channelLayout: probe.audio.layout });
    args.push("-af", [stereo, "aresample=48000", "aformat=sample_rates=48000:channel_layouts=stereo"].filter(Boolean).join(","));
    args.push("-c:a", "aac", "-b:a", "96k", "-ac", "2");
  }
  args.push("-movflags", "+faststart", "-map_metadata", "-1", out);
  return args;
}

/** When each of n stills is taken: the middle of n equal parts. */
export function stillTimes(durationSec: number, n: number): number[] {
  const d = Math.max(0.1, durationSec);
  return Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) * d * 1000) / n) / 1000);
}

/** Contact sheet tiles: 4x3 for landscape, 6x2 for portrait; under 1568 px on the long edge. */
export function contactLayout(width: number, height: number): { cols: number; rows: number; tileW: number } {
  return width >= height ? { cols: 4, rows: 3, tileW: 384 } : { cols: 6, rows: 2, tileW: 216 };
}

export type NormalizedFiles = {
  probe: MediaProbe;
  audio: string;
  proxy: string;
  stills: string[];
  contact: string;
  flags: string[];
};

/**
 * Normalizes one input (a link or a path) into `dir`. Pure media work: no
 * R2, no database, so the integration tests run it on generated fixtures.
 */
export async function normalizeMedia(
  tools: MediaTools,
  input: string,
  dir: string,
  // QA M9: onAudio runs once the FLAC is made, before the proxy, so transcription can start on it.
  opts: { recipe?: Recipe; probe?: MediaProbe; signal?: AbortSignal; onAudio?: (file: string, probe: MediaProbe) => Promise<void> } = {},
): Promise<NormalizedFiles> {
  const p = normalizeParams(opts.recipe ?? defaultMediaRecipe("normalize"));
  const probe = opts.probe ?? (await tools.probe(input, opts.signal));
  const flags: string[] = [];
  const filters = await tools.filters();
  const size = fitShortEdge(probe.width, probe.height, p.proxyShortEdge);
  const { chain, toneMapped } = pictureChain(probe, size, filters);
  if (probe.hdr && !toneMapped) flags.push("hdr_untonemapped");
  if (probe.vfr) flags.push("vfr_made_cfr");
  const audio = path.join(dir, "audio.flac");
  const proxy = path.join(dir, "proxy.mp4");
  // Limits scale with the work: an hour of 4K60 HDR gets hours, a phone clip minutes.
  const source = { width: probe.width, height: probe.height };
  await tools.ffmpeg(flacArgs(input, probe, audio, p.flacRate), { signal: opts.signal, limitMs: mediaLimitMs(probe.durationSec, { width: 640, height: 360 }) });
  await opts.onAudio?.(audio, probe);
  await tools.ffmpeg(proxyArgs(input, probe, chain, proxy, { fps: p.fps, crf: p.proxyCrf }), {
    signal: opts.signal,
    limitMs: mediaLimitMs(probe.durationSec, source, { hdr: toneMapped, secPerHdSec: Math.max(1, probe.fps / 30) }),
  });
  // Stills from the proxy: already SDR and small, and a local seek is instant.
  const stills: string[] = [];
  const times = stillTimes(probe.durationSec, p.stills);
  for (const [i, t] of times.entries()) {
    const out = path.join(dir, `still-${String(i + 1).padStart(2, "0")}.jpg`);
    await tools.ffmpeg(["-ss", t.toFixed(3), "-i", proxy, "-frames:v", "1", "-q:v", "3", out], { signal: opts.signal, limitMs: 60_000 });
    stills.push(out);
  }
  const layout = contactLayout(size.width, size.height);
  const contact = path.join(dir, "contact.jpg");
  await tools.ffmpeg(
    ["-framerate", "1", "-i", path.join(dir, "still-%02d.jpg"), "-vf", `scale=w=${layout.tileW}:h=-2,tile=${layout.cols}x${layout.rows}`, "-frames:v", "1", "-q:v", "3", contact],
    { signal: opts.signal, limitMs: 60_000 },
  );
  return { probe, audio, proxy, stills, contact, flags };
}

/**
 * M12: the most a source may weigh and still be downloaded whole when its
 * link can't be probed. A bigger one (a 5 GB take) is never downloaded per
 * attempt: the job fails and retries over the link.
 */
export const DOWNLOAD_FALLBACK_MAX_BYTES = 512 * 1024 ** 2;

/** ffprobe read the source and it isn't usable media: no retry helps. The message is Rye's words, never the link. */
export class UnreadableSource extends Error {
  constructor(reason: string) {
    super(`The source can't be read: ${reason}.`);
    this.name = "UnreadableSource";
  }
}

/**
 * The input ffmpeg reads: a presigned link when ffprobe can read it there
 * (S2), else the file downloaded to `dir` first (a store without range
 * reads, or a link that won't resolve). M12: a file ffprobe read and refused
 * is never downloaded (UnreadableSource), nor one over DOWNLOAD_FALLBACK_MAX_BYTES.
 */
export async function sourceInput(
  tools: MediaTools,
  blobs: BlobStore,
  key: string,
  dir: string,
  signal?: AbortSignal,
): Promise<{ input: string; probe: MediaProbe; downloaded: boolean }> {
  const url = await blobs.presignGet(key, 6 * 3600);
  try {
    return { input: url, probe: await tools.probe(url, signal), downloaded: false };
  } catch (err) {
    if (signal?.aborted) throw err;
    const verdict = classifyProbeError(err instanceof Error ? err.message : String(err));
    if (verdict.verdict === "unreadable") throw new UnreadableSource(verdict.reason);
    const bytes = (await blobs.head(key))?.bytes ?? 0;
    if (bytes > DOWNLOAD_FALLBACK_MAX_BYTES) {
      throw new Error(`ffprobe couldn't read the source over its link (${verdict.reason}); at ${(bytes / 1024 ** 3).toFixed(1)} GB it isn't downloaded whole to try again`);
    }
    const local = path.join(dir, `source${path.extname(key) || ".mp4"}`);
    await blobs.download(key, local);
    return { input: local, probe: await tools.probe(local, signal), downloaded: true };
  }
}

export type NormalizeResult = { sourceId: string; probe: MediaProbe; flags: string[]; recipe: string; downloaded: boolean };

/** Normalizes an upload: the files to R2 and the source_media row. Safe to run again (it overwrites). */
export async function normalizeSource(
  deps: { db: Db; blobs: BlobStore; tools: MediaTools },
  sourceId: string,
  opts: { orderId?: string | null; signal?: AbortSignal } = {},
): Promise<NormalizeResult> {
  const upload = await getUpload(deps.db, sourceId);
  const recipe = await mediaRecipe(deps.db, "normalize");
  const dir = await mkdtemp(path.join(tmpdir(), `norm-${sourceId}-`));
  try {
    const src = await sourceInput(deps.tools, deps.blobs, upload.r2Key, dir, opts.signal);
    // QA M9: G0 needs transcripts, not pictures. The FLAC goes up and its row is written as soon as it is
    // made, so the transcribe stage (which waits for source_media.audio_key) starts while the proxy encodes.
    const early = async (audio: string, probe: MediaProbe) => {
      await putFile(deps.blobs, audioKeyOf(sourceId), audio, "audio/flac");
      const first = { orderId: opts.orderId ?? null, probe: { ...probe } as Record<string, unknown>, camera: probe.camera.slice(0, 64), audioKey: audioKeyOf(sourceId) };
      await deps.db.insert(sourceMedia).values({ sourceId, ...first }).onDuplicateKeyUpdate({ set: { audioKey: first.audioKey } });
    };
    const files = await normalizeMedia(deps.tools, src.input, dir, { recipe, probe: src.probe, signal: opts.signal, onAudio: early });
    await putFile(deps.blobs, proxyKeyOf(sourceId), files.proxy, "video/mp4");
    for (const [i, still] of files.stills.entries()) await putFile(deps.blobs, stillKeyOf(sourceId, i + 1), still, "image/jpeg");
    await putFile(deps.blobs, contactKeyOf(sourceId), files.contact, "image/jpeg");
    const now = new Date();
    const row = {
      orderId: opts.orderId ?? null,
      probe: { ...files.probe, flags: files.flags, proxyBytes: (await stat(files.proxy)).size } as Record<string, unknown>,
      camera: files.probe.camera.slice(0, 64),
      audioKey: audioKeyOf(sourceId),
      stillsKey: contactKeyOf(sourceId),
      proxyKey: proxyKeyOf(sourceId),
      recipe: recipeKey(recipe),
      normalizedAt: now,
    };
    await deps.db
      .insert(sourceMedia)
      .values({ sourceId, ...row })
      .onDuplicateKeyUpdate({ set: row });
    return { sourceId, probe: files.probe, flags: files.flags, recipe: recipeKey(recipe), downloaded: src.downloaded };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function getSourceMedia(db: Db, sourceId: string) {
  const [row] = await db.select().from(sourceMedia).where(eq(sourceMedia.sourceId, sourceId));
  return row ?? null;
}

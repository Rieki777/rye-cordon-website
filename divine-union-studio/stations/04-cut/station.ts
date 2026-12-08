// Station 4: cuts each clip into a vertical short and the long-form into a
// rough cut, from the source in R2. Only this station writes render.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getJson, putFile, type BlobStore } from "../../shared/blob.ts";
import { Brief, type Clip, type Longform, type LongformRender, type Render } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clipIdFor } from "../../shared/ids.ts";
import { errorText } from "../../shared/notify.ts";
import { clipsOf, getBrief, getUpload, type UploadRow } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import { Transcript } from "../../shared/transcript.ts";
import { storeBrief } from "../03-story-brain/station.ts";
import type { Probe, Renderer, TimedWord } from "./renderer.ts";

export type CutDeps = { db: Db; blobs: BlobStore; renderer: Renderer };
export type CutOptions = { signal?: AbortSignal };
export type CutResult = { rendered: number };

/** Voice notes, audio files and ideas have no picture, so nothing is cut (E8). */
export const hasPicture = (up: UploadRow): boolean => up.kind === "media" && up.mime.startsWith("video/");

/** Where a render goes in R2. A Redo's render takes the next number, so the card already out keeps its file. */
export const cutKey = (sourceId: string, name: string, n: number, ext: "mp4" | "srt"): string =>
  `cuts/${sourceId}/${name}-r${n}.${ext}`;

/** The source on local disk, probed, with every word of its transcript. */
type Source = { dir: string; path: string; probe: Probe; words: TimedWord[] };

/** Downloads the source once into a temp folder, and deletes the folder when run ends, however it ends. */
async function withSource<T>(
  deps: CutDeps,
  up: UploadRow,
  brief: Brief,
  signal: AbortSignal | undefined,
  run: (src: Source) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "du-cut-"));
  try {
    const file = path.join(dir, path.posix.basename(up.r2Key));
    await deps.blobs.download(up.r2Key, file);
    const probe = await deps.renderer.probe(file, signal);
    const transcript = Transcript.parse(await getJson(deps.blobs, brief.transcript_path));
    return await run({ dir, path: file, probe, words: transcript.utterances.flatMap((u) => u.words) });
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch((err) =>
      console.warn(`Couldn't delete the temp folder ${dir}: ${errorText(err)}`),
    );
  }
}

async function cutShort(deps: CutDeps, src: Source, sourceId: string, clip: Clip, n: number, signal?: AbortSignal): Promise<Render> {
  const out = await deps.renderer.renderShort({
    source: src.path,
    probe: src.probe,
    words: src.words,
    start: clip.start,
    end: clip.end,
    edit: clip.edit,
    hook: { line: clip.hook_line, mode: clip.hook_mode },
    out: path.join(src.dir, `${clip.clip_id}-r${n}.mp4`),
    signal,
  });
  const key = cutKey(sourceId, clip.clip_id, n, "mp4");
  await putFile(deps.blobs, key, out.path, "video/mp4");
  await rm(out.path, { force: true });
  return { path: key, duration_sec: out.durationSec, width: out.width, height: out.height, bytes: out.bytes, rendered_at: new Date().toISOString() };
}

async function cutLongform(deps: CutDeps, src: Source, sourceId: string, lf: Longform, n: number, signal?: AbortSignal): Promise<LongformRender> {
  const name = `${sourceId}-longform`;
  const out = await deps.renderer.renderLongform({
    source: src.path,
    probe: src.probe,
    words: src.words,
    segments: lf.segments,
    out: path.join(src.dir, `${name}-r${n}.mp4`),
    srtOut: path.join(src.dir, `${name}-r${n}.srt`),
    signal,
  });
  const key = cutKey(sourceId, name, n, "mp4");
  const srtKey = cutKey(sourceId, name, n, "srt");
  await putFile(deps.blobs, key, out.path, "video/mp4");
  await putFile(deps.blobs, srtKey, out.srtPath, "application/x-subrip");
  await rm(out.path, { force: true });
  return {
    path: key,
    srt_path: srtKey,
    duration_sec: out.durationSec,
    width: out.width,
    height: out.height,
    bytes: out.bytes,
    rendered_at: new Date().toISOString(),
  };
}

const withRender = (brief: Brief, clipId: string, render: Render): Brief =>
  Brief.parse({ ...brief, clips: brief.clips.map((c) => (c.clip_id === clipId ? { ...c, render } : c)) });

/**
 * Cuts every waiting clip of a video, then its long-form, and moves the
 * upload to cut. The brief is saved after each file, so a crash or /retry
 * picks up after the last one. An upload with no picture moves on at once.
 */
export async function cutStation(deps: CutDeps, sourceId: string, opts: CutOptions = {}): Promise<CutResult> {
  const up = await getUpload(deps.db, sourceId);
  let brief = await getBrief(deps.db, sourceId);
  // Only cards still waiting are cut; a card already out (a v1 upload) keeps what it has.
  const waiting = new Map(
    (await clipsOf(deps.db, sourceId)).filter((r) => r.state === "drafted").map((r) => [r.clipId, r.redoCount]),
  );
  const picture = hasPicture(up);
  const shorts = picture ? brief.clips.filter((c) => !c.render && waiting.has(c.clip_id)) : [];
  const lf = brief.longform;
  const longId = clipIdFor(sourceId, 0);
  // A v1 long-form has no segments, so it keeps its text card.
  const longform = picture && lf?.worth_it && lf.segments.length > 0 && !lf.render && waiting.has(longId) ? lf : null;
  let rendered = 0;
  if (shorts.length || longform) {
    await withSource(deps, up, brief, opts.signal, async (src) => {
      for (const clip of shorts) {
        opts.signal?.throwIfAborted();
        const render = await cutShort(deps, src, sourceId, clip, waiting.get(clip.clip_id) ?? 0, opts.signal);
        brief = withRender(brief, clip.clip_id, render);
        await storeBrief(deps, brief);
        rendered++;
      }
      if (longform) {
        opts.signal?.throwIfAborted();
        const render = await cutLongform(deps, src, sourceId, longform, waiting.get(longId) ?? 0, opts.signal);
        brief = Brief.parse({ ...brief, longform: { ...longform, render } });
        await storeBrief(deps, brief);
        rendered++;
      }
    });
  }
  await transitionUpload(deps.db, sourceId, "cut");
  return { rendered };
}

/**
 * Cuts a Redo's new clip under render number n, so the card already out
 * keeps its file. Returns the brief with the render, unsaved. An upload with
 * no picture gets its brief back as it was.
 */
export async function cutRedo(deps: CutDeps, up: UploadRow, brief: Brief, clipId: string, n: number, opts: CutOptions = {}): Promise<Brief> {
  if (!hasPicture(up)) return brief;
  const clip = brief.clips.find((c) => c.clip_id === clipId);
  if (!clip) throw new Error(`Clip ${clipId} is not in brief ${brief.source_id}`);
  const render = await withSource(deps, up, brief, opts.signal, (src) => cutShort(deps, src, up.sourceId, clip, n, opts.signal));
  return withRender(brief, clipId, render);
}

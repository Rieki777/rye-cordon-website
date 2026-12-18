// Bed intake (upgrades v2 item 6): an audio file sent with #bed becomes a
// music bed in the lane's library, not an upload. Three steps, each a job
// (app/bed-jobs.ts), so the bot never waits on a download:
//
//   receiveBed  the inbound handler: a beds row (receiving) from the caption's
//               lane tag (else DEFAULT_LANE), mood words, plan and tempo
//   captureBed  bed_capture (api, like capture: in big-file mode the file sits
//               on the api's own Bot API server): Telegram to R2, then received
//   analyzeBed  bed_analyze (render): duration and loudness with the media
//               tools, then ready, and one line to Rye
//
// A bed Eleven Music made (the fallback, BEDS_ELEVEN_MUSIC) starts at received.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { clock, getBed, licenceKnown, parseBedCaption, sourceWord, titleFrom, tierWord, updateBed, type BedRow } from "../../shared/beds.ts";
import type { BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { beds } from "../../shared/db/schema.ts";
import { DEFAULT_LANE_ID, laneOf, type LaneId } from "../../shared/lanes.ts";
import type { Messenger, TelegramFiles } from "../../shared/messenger.ts";
import { measureLoudness } from "../14-render/mix.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import { safeFilename } from "./ingest.ts";

/** Shorter than this is not a bed. */
export const MIN_BED_SEC = 10;

export type BedFile = { fileId: string; fileUniqueId: string; mime: string; fileName: string | null; caption: string | null };
export type ReceiveResult = { created: boolean; id: number; reply: string | null };

const isDuplicateKey = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
};

/** The R2 key a bed's file lives at. */
export const bedKey = (lane: LaneId, id: number, fileName: string): string => `beds/${lane}/${id}/${safeFilename(fileName)}`;

/**
 * A #bed file: its row, receiving. reply is what to tell Rye now (a refusal
 * or a duplicate); null when the one-line answer comes once it is measured.
 */
export async function receiveBed(deps: { db: Db; defaultLane?: LaneId }, f: BedFile): Promise<ReceiveResult> {
  if (!f.mime.startsWith("audio/")) return { created: false, id: 0, reply: "A bed is an audio file: send the MP3 or WAV from Suno with #bed." };
  const hash = `tg:${f.fileUniqueId}`;
  const c = parseBedCaption(f.caption);
  const [dup] = await deps.db.select().from(beds).where(eq(beds.contentHash, hash));
  // A bed that failed takes the same file again; any other is a duplicate.
  if (dup?.status === "failed") {
    await updateBed(deps.db, dup.id, { status: "receiving", originRef: f.fileId, lastError: null });
    return { created: true, id: dup.id, reply: null };
  }
  if (dup) return { created: false, id: dup.id, reply: `Already have that bed: ${dup.id}.` };
  const lane = c.lane ?? deps.defaultLane ?? DEFAULT_LANE_ID;
  let id: number;
  try {
    const [row] = await deps.db
      .insert(beds)
      .values({
        lane,
        r2Key: "",
        title: "",
        source: c.source,
        originRef: f.fileId,
        contentHash: hash,
        status: "receiving",
        bpm: c.bpm,
        moods: c.moods,
        licenceTier: c.tier,
        licenceNote: c.tier === "unknown" ? "no plan named at intake" : `${tierWord(c.tier)}, as Rye said at intake`,
      })
      .$returningId();
    id = row!.id;
  } catch (err) {
    if (isDuplicateKey(err)) {
      const [raced] = await deps.db.select().from(beds).where(eq(beds.contentHash, hash));
      if (raced) return { created: false, id: raced.id, reply: `Already have that bed: ${raced.id}.` };
    }
    throw err;
  }
  const name = f.fileName ?? `bed-${id}.${f.mime.includes("wav") ? "wav" : "mp3"}`;
  await updateBed(deps.db, id, { r2Key: bedKey(lane, id, name), title: titleFrom(f.fileName, `Bed ${id}`) });
  return { created: true, id, reply: null };
}

const AUDIO_TYPES: Record<string, string> = { wav: "audio/wav", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg" };
const audioTypeOf = (key: string): string => AUDIO_TYPES[path.extname(key).slice(1).toLowerCase()] ?? "audio/mpeg";

/** Telegram to R2; then the bed waits for its measure. */
export async function captureBed(deps: { db: Db; blobs: BlobStore; telegramFiles: TelegramFiles }, id: number, opts: { signal?: AbortSignal } = {}): Promise<void> {
  const b = await getBed(deps.db, id);
  if (!b || b.status !== "receiving" || !b.originRef) return;
  const body = await deps.telegramFiles.download(b.originRef);
  const stop = () => body.destroy(new Error("The copy to R2 was aborted"));
  opts.signal?.addEventListener("abort", stop, { once: true });
  try {
    await deps.blobs.putStream(b.r2Key, body, audioTypeOf(b.r2Key));
  } finally {
    opts.signal?.removeEventListener("abort", stop);
  }
  opts.signal?.throwIfAborted();
  await deps.telegramFiles.release?.(b.originRef);
  await updateBed(deps.db, id, { status: "received" });
}

/** A file that is not a bed: the bed fails with this, and Rye hears it. Not retried. */
export class NotABed extends Error {}

/** The one line Rye gets when a bed is in the library. */
export function readyLine(b: BedRow): string {
  const parts = [b.title, clock(b.durationSec)];
  if (b.loudnessLufs !== null) parts.push(`${Math.round(b.loudnessLufs)} LUFS`);
  if (b.bpm !== null) parts.push(`${b.bpm} BPM`);
  if (b.moods.length) parts.push(b.moods.join(", "));
  const licence =
    b.source === "upload" ? "Your own." : licenceKnown(b.licenceTier) ? `${sourceWord(b.source)}, ${tierWord(b.licenceTier)}.` : `${sourceWord(b.source)}, ${tierWord(b.licenceTier)}: not for posting until /bed tier ${b.id} pro.`;
  return `Bed ${b.id} added to ${laneOf(b.lane).label}: ${parts.join(", ")}. ${licence}`;
}

/** Duration and loudness with the media tools; ready, and the line for Rye. Throws NotABed for a file with no usable audio. */
export async function analyzeBed(deps: { db: Db; blobs: BlobStore; tools: MediaTools }, id: number, opts: { signal?: AbortSignal } = {}): Promise<BedRow | null> {
  const b = await getBed(deps.db, id);
  if (!b || b.status !== "received") return null;
  const dir = await mkdtemp(path.join(tmpdir(), "du-bed-"));
  try {
    const file = path.join(dir, path.basename(b.r2Key) || "bed");
    await deps.blobs.download(b.r2Key, file);
    const info = await deps.tools.audioInfo(file, opts.signal).catch(() => null);
    if (!info || info.sampleRate === null) throw new NotABed("there's no audio in that file");
    if (info.durationSec < MIN_BED_SEC) throw new NotABed(`it's ${clock(info.durationSec)} long; a bed is at least ${MIN_BED_SEC} seconds`);
    const loud = await measureLoudness(deps.tools, file, { lufs: -14, truePeakDb: -1 }, opts);
    const lufs = loud && Number.isFinite(loud.i) && loud.i > -70 ? Math.round(loud.i * 10) / 10 : null;
    if (lufs === null) throw new NotABed("it's silent");
    await updateBed(deps.db, id, { status: "ready", durationSec: Math.round(info.durationSec * 100) / 100, loudnessLufs: lufs, lastError: null });
    return getBed(deps.db, id);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The bed failed: its row says why, and so does Rye's chat. */
export async function failBed(deps: { db: Db; messenger: Messenger }, id: number, why: string): Promise<void> {
  await updateBed(deps.db, id, { status: "failed", lastError: why.slice(0, 2000) });
  await deps.messenger.send(`Bed ${id} didn't take: ${why}. Send the file again with #bed.`);
}

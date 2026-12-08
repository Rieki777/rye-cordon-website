import type { BlobStore } from "../../shared/blob.ts";
import type { Brief } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clips } from "../../shared/db/schema.ts";
import { storeBrief } from "../../stations/03-story-brain/station.ts";
import { AURA_TAX, briefOf } from "./builders.ts";
import { seedTranscribed, type UploadFields } from "./seed.ts";

/** A briefed upload with one drafted clip per brief clip (plus the long-form if worth it). */
export async function seedBriefed(
  db: Db,
  blobs: BlobStore,
  make: (sourceId: string) => Brief = (id) => briefOf(id),
  over: UploadFields = {},
): Promise<{ sourceId: string; brief: Brief }> {
  const sourceId = await seedTranscribed(db, blobs, AURA_TAX, { status: "briefed", ...over });
  const brief = make(sourceId);
  await storeBrief({ db, blobs }, brief);
  const rows = brief.clips.map((c, i) => ({ clipId: c.clip_id, sourceId, n: i + 1, state: "drafted" as const }));
  if (brief.longform?.worth_it) rows.push({ clipId: `${sourceId}-long`, sourceId, n: 0, state: "drafted" });
  if (rows.length) await db.insert(clips).values(rows);
  return { sourceId, brief };
}

/** The same, cut: its cards are ready to go out. */
export const seedCut = (db: Db, blobs: BlobStore, make?: (sourceId: string) => Brief, over: UploadFields = {}) =>
  seedBriefed(db, blobs, make, { status: "cut", ...over });

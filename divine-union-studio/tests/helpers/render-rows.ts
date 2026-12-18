// Render rows as 1.5's station leaves them, with their review assets in the
// blob store, for tests of what reads the renders table (the review room's
// renders source). No ffmpeg: the assets are a few bytes each.
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { ulid } from "ulid";
import { putJson, type BlobStore } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { renders } from "../../shared/db/schema.ts";
import { captionsVttKeyOf } from "../../stations/14-render/review-assets.ts";
import { finalKeyOf, reviewDirOf, type RenderRow } from "../../stations/14-render/station.ts";

export type RenderOver = Partial<Omit<RenderRow, "createdAt" | "updatedAt">> & { captions?: boolean };

/** One render row of a piece's EDL version; done by default, with every review asset and its timeline. */
export async function seedRender(db: Db, blobs: BlobStore, pieceId: string, orderId: string, over: RenderOver = {}): Promise<RenderRow> {
  const { captions, ...o } = over;
  const id = o.id ?? ulid();
  const base = {
    id,
    pieceId,
    orderId,
    edlVersion: o.edlVersion ?? 1,
    variantKey: o.variantKey ?? "9x16-full-h1",
    aspect: o.aspect ?? "9:16",
    lengthId: o.lengthId ?? "full",
    hookId: o.hookId ?? "h1",
    role: o.role ?? "master",
    attempt: o.attempt ?? 1,
  };
  const dir = reviewDirOf(base);
  const done = (o.status ?? "done") === "done";
  const keys = done
    ? {
        finalKey: finalKeyOf(base),
        proxyKey: `${dir}/proxy.mp4`,
        posterKey: `${dir}/poster.jpg`,
        spriteKey: `${dir}/sprite.jpg`,
        vttKey: `${dir}/sprite.vtt`,
        contactKey: base.role === "master" ? `${dir}/contact.jpg` : null,
        hookSheetKey: base.role === "master" ? `${dir}/hooks.jpg` : null,
        cuesKey: `${dir}/cues.json`,
        timelineKey: `${dir}/timeline.json`,
        layoutKey: `${dir}/layout.json`,
      }
    : {};
  await db.insert(renders).values({
    ...base,
    recipeHash: createHash("sha256").update(`${id}`).digest("hex"),
    status: "done",
    platforms: ["tiktok"],
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 12,
    frames: done ? 360 : null,
    flags: [],
    ...keys,
    ...o,
  });
  if (done) {
    for (const k of [keys.proxyKey, keys.posterKey, keys.spriteKey, keys.vttKey, keys.contactKey, keys.hookSheetKey]) if (k) await blobs.put(k, Buffer.from(`asset ${k}`), "application/octet-stream");
    await putJson(blobs, keys.timelineKey!, {
      schema: "timeline/1",
      fps: 30,
      frames: 360,
      segments: [
        { id: "g1", src: "s1", source_id: "src", start: 0, end: 5, start_frame: 0, frames: 150, source_in: 0, source_out: 5, audio_from: "s1" },
        { id: "g2", src: "s1", source_id: "src", start: 5, end: 12, start_frame: 150, frames: 210, source_in: 6, source_out: 13, audio_from: "s1" },
      ],
      beats: [{ id: "b1", kind: "hook_card", start: 0.2, end: 2.7 }],
    });
    if (captions) await blobs.put(captionsVttKeyOf(dir), "WEBVTT\n\n1\n00:00:00.200 --> 00:00:01.000\nThere is a tax.\n", "text/vtt");
  }
  const [row] = await db.select().from(renders).where(eq(renders.id, id));
  return row!;
}

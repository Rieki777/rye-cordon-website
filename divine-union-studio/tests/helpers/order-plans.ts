// Fixture orders for WP 1.2's tests (1.1's drop-page helpers are in orders.ts): an order/1 sheet, plan pieces, and an
// order seeded in the database with its sources transcribed.
import { putJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { eq } from "drizzle-orm";
import { jobs, orderFiles, orders, sourceMedia, transcripts, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { syncKey } from "../../stations/09-normalize/steps.ts";
import type { LaneId } from "../../shared/lanes.ts";
import { pieceId, type OrderV1, type PlanPiece } from "../../shared/order-contract.ts";
import type { OrderStatus } from "../../shared/status.ts";
import type { Transcript } from "../../shared/transcript.ts";
import type { MemoryBlobStore } from "./fake-storage.ts";

export const ORDER_ID = "01JORDER00000000000000AAAA";
export const SOURCE_A = "01JSRCA0000000000000000000";
export const SOURCE_B = "01JSRCB0000000000000000000";

export function planPiece(n: number, over: Partial<PlanPiece> = {}, orderId = ORDER_ID): PlanPiece {
  return {
    piece_id: pieceId(orderId, n),
    n,
    lane: "divine-union",
    series: null,
    format: "short",
    intent: "The aura tax, explained",
    count: 1,
    platforms: ["youtube_short", "tiktok", "instagram_reel"],
    length_sec: { min: 30, max: 45 },
    sources: [{ source_id: SOURCE_A, hint_lines: ["s1:L2-L9"] }],
    adds: { graphics: true, broll: false, voiceover: null, music: false, ai_shots: false },
    hook_variants: 2,
    post_window: null,
    est_usd: 0.4,
    status: "planned",
    deferred: [],
    tier_a_only: false,
    check: { turn: "the price drops", payoff: "per aura", moment: "the long stare", motif: "the receipt" },
    fills: [],
    protect: [],
    direction: "",
    ...over,
  };
}

export function orderSheet(orderId = ORDER_ID): OrderV1 {
  const source = (sourceId: string, n: number) => ({
    source_id: sourceId,
    n,
    filename: `IMG_44${n}2.MOV`,
    duration_sec: 612.4,
    camera: "Apple iPhone 16 Pro",
    recorded_at: "2026-11-12T16:02:11Z",
    transcript_path: `transcripts/${sourceId}.json`,
    audio_key: null,
    proxy_key: null,
    signals_key: null,
    voice_tier: null,
    sync: null,
  });
  return {
    schema: "order/1",
    order_id: orderId,
    seq: 14,
    lane: "divine-union",
    brief: { text: "A YouTube piece and some shorts.", voice_source_id: null, transcript: "", toggles: { shorts: true, longform: true, rush: false } },
    sources: [source(SOURCE_A, 1), source(SOURCE_B, 2)],
    plan: {
      version: 1,
      made_by: "planner",
      mode: "pieces",
      shoot_list: [],
      notes: [],
      pieces: [
        planPiece(1, {}, orderId),
        planPiece(2, { format: "longform", intent: "The whole session", platforms: ["youtube_long"], length_sec: { min: 480, max: 720 }, hook_variants: 1 }, orderId),
      ],
      questions: [],
      deferred: [],
      est_usd_total: 1.2,
      est_ready_minutes: 60,
    },
  };
}

/** A short transcript: two sentences per utterance, word timings throughout. */
export function fakeTranscript(text = "There is a tax on your aura. It is four hundred dollars.", duration = 612.4): Transcript {
  let t = 1;
  const words = text.split(" ").map((word) => {
    const w = { word, start: Number(t.toFixed(2)), end: Number((t + 0.3).toFixed(2)) };
    t += 0.4;
    return w;
  });
  return { engine: "deepgram", duration_sec: duration, speakers: 1, utterances: [{ start: 1, end: t, speaker: 0, text, words }] };
}

/**
 * F2: a transcript whose speech runs about this long, so a planned piece up to
 * that length fits it (the plan shortens a piece to the speech its videos hold).
 * Its first two lines are fakeTranscript's.
 */
export function longTranscript(speechSec = 900): Transcript {
  const line = "There is a tax on your aura. It is four hundred dollars.";
  // 12 words at 0.4 s each: 4.8 s a pair of lines.
  return fakeTranscript(Array.from({ length: Math.ceil(speechSec / 4.8) }, () => line).join(" "), Math.max(612.4, speechSec + 5));
}

export type SeedOrder = {
  orderId?: string;
  lane?: LaneId;
  status?: OrderStatus;
  briefText?: string;
  /** Upload status of each source: transcribed by default (with a transcript in blobs). */
  sources?: { sourceId: string; status?: "received" | "transcribed"; transcript?: Transcript }[];
  /**
   * M1 1.3: the sources already normalized and analyzed and the order
   * synced (rows only, no media), so the flow's 1.3 steps are done and a
   * test about planning needs no ffmpeg. Default true; acceptance 20 runs them for real.
   */
  understood?: boolean;
};

/** An order in the database with its source uploads (origin web) and, for transcribed ones, their transcripts. */
export async function seedOrder(db: Db, blobs: MemoryBlobStore, s: SeedOrder = {}): Promise<{ orderId: string; seq: number }> {
  const orderId = s.orderId ?? ORDER_ID;
  const lane = s.lane ?? "divine-union";
  const now = new Date();
  await db.insert(orders).values({
    id: orderId,
    lane,
    status: s.status ?? "submitted",
    briefText: s.briefText ?? "A YouTube piece about the session, some shorts, and narration in my voice on the long one.",
    toggles: { shorts: true, longform: true, rush: false },
    submittedAt: now,
    createdBy: "rye",
  });
  const sources = s.sources ?? [{ sourceId: SOURCE_A }, { sourceId: SOURCE_B }];
  let n = 0;
  for (const src of sources) {
    n++;
    const status = src.status ?? "transcribed";
    await db.insert(uploads).values({
      sourceId: src.sourceId,
      origin: "web",
      originRef: `${orderId}:${n}`,
      kind: "media",
      r2Key: `raw/${lane}/${orderId}/${src.sourceId}.mov`,
      mime: "video/quicktime",
      bytes: 600_000_000,
      status,
      lane,
      orderId,
    });
    await db.insert(orderFiles).values({
      id: `F${src.sourceId.slice(1)}`,
      orderId,
      role: "source",
      n,
      fingerprint: String(n).repeat(64).slice(0, 64),
      filename: `IMG_44${n}2.MOV`,
      mime: "video/quicktime",
      bytes: 600_000_000,
      lastModified: now.getTime(),
      r2Key: `raw/${lane}/${orderId}/${src.sourceId}.mov`,
      partSize: 64 * 1024 * 1024,
      status: "complete",
      sourceId: src.sourceId,
    });
    if (status === "transcribed") {
      const t = src.transcript ?? fakeTranscript();
      await putJson(blobs, `transcripts/${src.sourceId}.json`, t);
      await db.insert(transcripts).values({ sourceId: src.sourceId, r2Key: `transcripts/${src.sourceId}.json`, engine: t.engine, durationSec: t.duration_sec, wordCount: 12, speakers: 1 });
    }
  }
  if (s.understood ?? true) {
    for (const src of sources) {
      const media = {
        orderId,
        probe: { durationSec: 612.4, width: 1920, height: 1080 },
        camera: "Apple iPhone 16 Pro",
        audioKey: `audio/${src.sourceId}.flac`,
        proxyKey: `proxy/${src.sourceId}.mp4`,
        signalsKey: `signals/${src.sourceId}/signals.json`,
        voiceTier: "A" as const,
        normalizedAt: now,
        analyzedAt: now,
      };
      // The planner sends each source's contact sheet (next to signals.json) as an image.
      await blobs.put(`signals/${src.sourceId}/contact.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), "image/jpeg");
      // Tests that reseed in one database (between cases) find the row there already.
      await db.insert(sourceMedia).values({ sourceId: src.sourceId, ...media }).onDuplicateKeyUpdate({ set: media });
    }
    const { id } = await enqueue(db, { kind: "sync", subject: orderId, idempotencyKey: await syncKey(db, orderId), laneId: lane });
    await db.update(jobs).set({ status: "done", finishedAt: now }).where(eq(jobs.id, id));
  }
  const [row] = await db.select({ seq: orders.seq }).from(orders);
  return { orderId, seq: row?.seq ?? 0 };
}

/** One piece as the planner model returns it. */
export const modelPiece = (over: Record<string, unknown> = {}) => ({
  keep: null,
  series: null,
  format: "short",
  intent: "The roof goes on",
  count: 1,
  platforms: ["youtube_short", "tiktok", "instagram_reel"],
  length_sec: { min: 30, max: 45 },
  videos: [{ video: 1, hint_lines: ["s1:L1-L2"] }],
  adds: { graphics: true, broll: false, voiceover: null, music: false, ai_shots: false },
  hook_variants: 2,
  post_window: null,
  deferred: [],
  check: { turn: "the roof is on", payoff: "it rains", moment: "the first drop", motif: "the bucket" },
  fills: [],
  protect: [],
  ...over,
});

/** The router's answer: groups, nothing deferred, no questions. */
export const routeOut = (groups: unknown[], deferred: string[] = [], clarify: unknown[] = []) => ({ groups, deferred, clarify });

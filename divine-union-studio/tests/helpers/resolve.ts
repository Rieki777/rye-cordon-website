// The Resolve room's tests (stations/18-resolve): an order made end to end on
// the fakes, to review, with the media a bundle reads in storage.
import { asc } from "drizzle-orm";
import { pieces, uploads } from "../../shared/db/schema.ts";
import { decideGate, latestGate } from "../../shared/gates.ts";
import { pieceCode } from "../../stations/10-plan/recovery.ts";
import { mezzKeyOf } from "../../stations/09-normalize/mezz.ts";
import { audioKeyOf } from "../../stations/09-normalize/normalize.ts";
import { button } from "./events.ts";
import type { TestApp } from "./app.ts";
import { timedTranscript } from "./edl.ts";
import { success } from "./fake-agent.ts";
import { studioResponder } from "./fake-studio.ts";
import { SPOKEN_A, SPOKEN_B } from "./mining.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "./order-plans.ts";

/** Two Divine Union shorts planned, approved at G0, mined, directed, rendered and packaged, to review. codes: "14-1a". */
export async function madePieces(t: TestApp): Promise<{ seq: number; ids: string[]; codes: string[] }> {
  const { seq } = await seedOrder(t.db, t.blobs, {
    status: "submitted",
    briefText: "Two shorts from the first video.",
    sources: [
      { sourceId: SOURCE_A, transcript: timedTranscript(SPOKEN_A) },
      { sourceId: SOURCE_B, transcript: timedTranscript(SPOKEN_B) },
    ],
  });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts from the first video", videos: [1] }])),
    success({ pieces: [modelPiece({ length_sec: { min: 3, max: 30 }, count: 2, intent: "Two notices from the Ministry" })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  t.agent.otherwise(studioResponder());
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain();
  const rows = await t.db.select().from(pieces).orderBy(asc(pieces.id));
  return { seq, ids: rows.map((r) => r.id), codes: rows.map((r) => `${seq}-${pieceCode(r)}`) };
}

/** Every stored file a bundle could read (the uploads, their mezzanines and FLACs), written as a few bytes where the fakes left none. */
export async function sourceMediaInStorage(t: TestApp): Promise<void> {
  const ups = await t.db.select({ key: uploads.r2Key, id: uploads.sourceId }).from(uploads);
  for (const k of ups.flatMap((u) => [u.key, mezzKeyOf(u.id), audioKeyOf(u.id)])) if (!(await t.blobs.head(k))) await t.blobs.put(k, Buffer.from(`media ${k}`), "application/octet-stream");
}

/** Rye's Approve on a piece in review, as the review room sends it. */
export async function approvePiece(t: TestApp, pieceId: string): Promise<void> {
  const gate = await latestGate(t.db, pieceId);
  if (!gate || gate.status !== "open") throw new Error(`piece ${pieceId} has no open review gate`);
  const res = await decideGate(t.db, gate.id, "approve", null, "rye", "web", gate.version);
  if (!res.ok) throw new Error(`approve failed: ${res.reason}`);
}

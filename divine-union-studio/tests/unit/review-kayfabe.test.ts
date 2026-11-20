// Red-team H3 (2026-11-19): kayfabe flags never reached the review room. The
// renders source left Materials.kayfabe empty and Check's flags stayed in the
// EDL, so a flagged Divine Union piece could be batch-approved and the
// Board's "Kayfabe flagged" filter always read 0. Now the source fills it
// from the EDL's flags and a fresh scan of what is said; a flagged piece is
// never batchable; and Approve still works (no flag blocks it, rule 1).
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { putJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { gates, orders, pieces, renders } from "../../shared/db/schema.ts";
import { decideGate, openGate } from "../../shared/gates.ts";
import { isClean, isFlagged, orderReview } from "../../stations/05-review/piece-review.ts";
import { RendersReviewSource } from "../../stations/14-render/review-source.ts";
import { transcriptKey } from "../../stations/02-transcribe/station.ts";
import { createTestDb } from "../helpers/db.ts";
import { EDL_ORDER, EDL_PIECE, EDL_SOURCE, edlFixture, timedTranscript, wordsOf } from "../helpers/edl.ts";
import { putEdl } from "../helpers/fake-render.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedRender } from "../helpers/render-rows.ts";

import type { Edl } from "../../shared/edl.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

// w11 "comedy" (masked below); w13-w18 a cheap price, said aloud.
const SAID = ["There is a tax on auras.", "This is not a comedy show.", "It is forty dollars an hour.", "We have held it for lifetimes.", "Nobody pays it in this lifetime.", "The Ministry will be in touch."];
const transcript = timedTranscript(SAID);
const words = wordsOf(transcript);
let blobs: MemoryBlobStore;

const pieceRow = async () => (await db.select().from(pieces)).find((p) => p.id === EDL_PIECE)!;
const source = () => new RendersReviewSource({ blobs, priceFloorUsd: 11111 });

async function seed(edl: Edl, lane: "divine-union" | "regen-civics" = "divine-union") {
  await putEdl(blobs, edl);
  await putJson(blobs, transcriptKey(EDL_SOURCE), transcript);
  await db.insert(pieces).values({ id: EDL_PIECE, orderId: EDL_ORDER, n: 1, lane, series: null, format: "short", status: "in_review", spec: { intent: "The aura tax" }, planVersion: 1, edlVersion: 1 });
  await seedRender(db, blobs, EDL_PIECE, EDL_ORDER, { platforms: ["tiktok"] });
}

beforeEach(async () => {
  for (const t of [pieces, renders, gates]) await db.delete(t);
  blobs = new MemoryBlobStore();
});

const masked = () => edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, mask: ["s1:w11"] } });

test("the room shows each kayfabe flag: the EDL's own, and what is said, even on an EDL checked before the scan", async () => {
  // As an EDL saved by the old Check: one C14 flag on the cards, nothing about what is said.
  const edl = { ...masked(), check: { ok: true, errors: [], warnings: ["C14 pseudo_medical: 'field' in beat b1"], flags: [{ flag: "pseudo_medical", note: "pseudo_medical: 'field' in beat b1" }], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" } };
  await seed(edl);
  const m = await source().materials(db, await pieceRow());
  expect(m.kayfabe).toContain("pseudo_medical: 'field' in beat b1");
  expect(m.kayfabe).toContainEqual(expect.stringMatching(/^bleep_or_cut: "comedy" \(s1:w11\) is masked in the tiktok captions/));
  expect(m.kayfabe).toContainEqual(expect.stringMatching(/^price_too_plausible: 'forty dollars' said in the tiktok version/));
  // Each once, though Check and the scan both found it.
  expect(new Set(m.kayfabe).size).toBe(m.kayfabe.length);
});

test("a flagged Divine Union piece is never clean or batchable, and Approve still works", async () => {
  await seed(masked());
  await db.delete(orders);
  await db.insert(orders).values({ id: EDL_ORDER, lane: "divine-union", status: "producing", toggles: { shorts: true, longform: true, rush: false }, briefText: "fixture order", createdBy: "rye" });
  const gate = await openGate(db, { laneId: "divine-union", kind: "piece_review", subjectRef: EDL_PIECE, subjectVersion: 1 });
  const m = await source().materials(db, await pieceRow());
  // QC and the critic passed it: only the kayfabe flags stand between it and the batch.
  const passed = { ...m, qc: { passed: true, flags: [] }, critic: { passed: true, score: 9, notes: [] } };
  expect(isClean(passed)).toBe(false);
  expect(isFlagged(passed)).toBe(true);
  expect(isClean({ ...passed, kayfabe: [] })).toBe(true);
  const live = source();
  const withQcPassed = { materials: async () => passed, editPackage: live.editPackage.bind(live), chooseWindow: live.chooseWindow.bind(live) };
  const room = await orderReview(db, withQcPassed, EDL_ORDER);
  expect(room!.pieces[0]).toMatchObject({ clean: false, batchable: false, waiting: true });
  expect(room!.batch.count).toBe(0);
  expect(room!.counts.flagged).toBe(1);
  // Rule 1: the flags are notes; Approve goes through.
  expect((await decideGate(db, gate.id, "approve", null, "rye", "web", gate.version)).ok).toBe(true);
});

test("a sincere lane's piece gets no spoken scan", async () => {
  await seed({ ...edlFixture(words, { lane: "regen-civics" }) }, "regen-civics");
  const m = await source().materials(db, await pieceRow());
  expect(m.kayfabe).toEqual([]);
});

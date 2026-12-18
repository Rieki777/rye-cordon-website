// WP 1.5 review fix 2 (MySQL): overlapping enhanced windows (an earlier Redo,
// other moments) never play a stretch twice. The plan clips each window to
// start where the one before it ended, so the pieces meet back to back; and
// only windows made with the current enhance recipes count.
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { enhanceWindows } from "../../shared/db/schema.ts";
import { MEDIA_DEFAULTS } from "../../shared/stations.ts";
import { recipeKey } from "../../stations/13-enhance/recipes.ts";
import { clipToCursor, dbLookup, type MediaPiece } from "../../stations/14-render/plan.ts";
import { createTestDb } from "../helpers/db.ts";
import { EDL_ORDER, EDL_SOURCE } from "../helpers/edl.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedOrder } from "../helpers/order-plans.ts";

let db: Db;
let drop: () => Promise<void>;
const PIC = recipeKey(MEDIA_DEFAULTS.enhance_picture);
const VOICE = recipeKey(MEDIA_DEFAULTS.enhance);

beforeAll(async () => {
  ({ db, drop } = await createTestDb());
  await seedOrder(db, new MemoryBlobStore(), { orderId: EDL_ORDER, sources: [{ sourceId: EDL_SOURCE }] });
  const row = (id: string, kind: "picture" | "voice", inSec: number, outSec: number, recipe: string, updatedAt: Date) => ({
    id,
    orderId: EDL_ORDER,
    sourceId: EDL_SOURCE,
    kind,
    inSec,
    outSec,
    recipeKey: recipe,
    status: "done" as const,
    pictureKey: kind === "picture" ? `enhanced/${id}.mp4` : null,
    voiceKey: kind === "voice" ? `enhanced/${id}.flac` : null,
    originalVoiceKey: kind === "voice" ? `enhanced/${id}-o.flac` : null,
    createdAt: updatedAt,
    updatedAt,
  });
  const t = (s: number) => new Date(Date.UTC(2026, 10, 17, 12, 0, s));
  await db.insert(enhanceWindows).values([
    // Two windows of the current recipes that overlap from 6 to 12 s.
    row("01JWINP0000000000000000001", "picture", 0, 12, PIC, t(1)),
    row("01JWINP0000000000000000002", "picture", 6, 30, PIC, t(2)),
    row("01JWINV0000000000000000001", "voice", 0, 12, VOICE, t(1)),
    row("01JWINV0000000000000000002", "voice", 6, 30, VOICE, t(2)),
    // A newer window of an older recipe covering everything: never used.
    row("01JWINP0000000000000000003", "picture", 0, 40, "enhance_picture@1#oldoldoldold", t(9)),
    row("01JWINV0000000000000000003", "voice", 0, 40, "enhance@1#oldoldoldold", t(9)),
  ]);
});
afterAll(() => drop());

const covered = (pieces: MediaPiece[]) => pieces.reduce((s, p) => s + (p.to - p.from), 0);
const backToBack = (pieces: MediaPiece[], from: number, to: number) => {
  expect(pieces[0]!.from).toBeCloseTo(from, 9);
  pieces.slice(1).forEach((p, i) => expect(p.from).toBeCloseTo(pieces[i]!.to, 9));
  expect(pieces.at(-1)!.to).toBeCloseTo(to, 9);
  expect(covered(pieces)).toBeCloseTo(to - from, 9);
};

test("overlapping windows play each moment once, back to back, from the current recipes only", async () => {
  const lookup = dbLookup(db);
  const picture = await lookup.picture(EDL_SOURCE, 2, 20);
  expect(picture.every((p) => p.kind === "enhanced")).toBe(true);
  expect(picture.some((p) => p.windowId === "01JWINP0000000000000000003")).toBe(false);
  backToBack(picture, 2, 20);
  const voice = await lookup.voice(EDL_SOURCE, 2, 20);
  expect(voice.some((p) => p.windowId === "01JWINV0000000000000000003")).toBe(false);
  backToBack(voice, 2, 20);
  // Each piece still seeks inside its own file from that file's start.
  const second = picture.find((p) => p.windowId === "01JWINP0000000000000000002")!;
  expect(second.fileStart).toBe(6);
  expect(second.from).toBeCloseTo(12, 9);
});

test("clipToCursor drops what an earlier piece already played", () => {
  const p = (from: number, to: number): MediaPiece => ({ kind: "enhanced", key: "k", fileStart: from, from, to, windowId: null, original: false });
  expect(clipToCursor([p(0, 10), p(5, 20), p(8, 12)], 1, 18).map((x) => [x.from, x.to])).toEqual([
    [1, 10],
    [10, 18],
  ]);
});

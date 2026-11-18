// WP 1.3: kept windows, the enhance_order family, enhancedWindowFor (the only
// way render finds enhanced media), and the review room's before and after
// toggle with its taste note.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { enhanceWindows, feedbackEvents, jobs, sourceMedia } from "../../shared/db/schema.ts";
import { childrenOf, getJob } from "../../shared/jobs.ts";
import { enhanceDone, enhanceOrder } from "../../stations/13-enhance/station.ts";
import { enhanceStep } from "../../stations/13-enhance/steps.ts";
import { beforeAfterFor, chooseWindow, enhancedKeyOf, enhancedWindowFor, ensureWindows, keptWindows, updateWindow } from "../../stations/13-enhance/windows.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(enhanceWindows);
  await db.delete(jobs);
  await db.delete(sourceMedia);
  await db.delete(feedbackEvents);
});

describe("keptWindows", () => {
  const d = new Map([["A", 100], ["B", 30]]);
  test("pads 2 s each side, clamps to the recording, merges what touches, per source", () => {
    const w = keptWindows(
      [
        { sourceId: "A", inSec: 10, outSec: 20 },
        { sourceId: "A", inSec: 23, outSec: 30 },
        { sourceId: "A", inSec: 60, outSec: 70 },
        { sourceId: "B", inSec: 0.5, outSec: 29 },
      ],
      d,
    );
    expect(w).toEqual([
      { sourceId: "A", inSec: 8, outSec: 32 },
      { sourceId: "A", inSec: 58, outSec: 72 },
      { sourceId: "B", inSec: 0, outSec: 30 },
    ]);
  });
  test("empty and backwards moments are dropped", () => {
    expect(keptWindows([{ sourceId: "A", inSec: 5, outSec: 5 }, { sourceId: "A", inSec: 9, outSec: 3 }], d)).toEqual([]);
  });
  test("keys name the window and the recipe", () => {
    expect(enhancedKeyOf("O1", { sourceId: "S", inSec: 8, outSec: 32.25 }, "abc", "flac", "a")).toBe("enhanced/O1/S/8.000-32.250-a-abc.flac");
  });
});

async function media(sourceId: string, durationSec: number) {
  await db.insert(sourceMedia).values({ sourceId, probe: { durationSec }, camera: "Apple iPhone 16 Pro", audioKey: `audio/${sourceId}.flac`, proxyKey: `proxy/${sourceId}.mp4` });
}

describe("the order's family", () => {
  test("one picture and one voice job per window under one enhance_order parent; again with the same moments makes nothing new", async () => {
    await media("SA", 120);
    await media("SB", 60);
    const moments = [{ sourceId: "SA", inSec: 10, outSec: 20 }, { sourceId: "SA", inSec: 21, outSec: 25 }, { sourceId: "SB", inSec: 5, outSec: 15 }];
    const first = await enhanceOrder(db, "ORD", "seeds", moments);
    expect(first.windows).toHaveLength(4);
    const kids = await childrenOf(db, first.parentId);
    expect(kids.map((k) => k.kind).sort()).toEqual(["enhance_picture", "enhance_picture", "enhance_voice", "enhance_voice"]);
    expect((await getJob(db, first.parentId))?.pendingChildren).toBe(4);
    const again = await enhanceOrder(db, "ORD", "seeds", moments);
    expect(again.parentId).toBe(first.parentId);
    expect(await db.select().from(jobs)).toHaveLength(5);
    // The step's enqueue hands back the same parent, so the flow's enqueue makes nothing new.
    const viaStep = await enhanceStep.enqueue({ db, orderId: "ORD", pieceId: "ORD-p01", lane: "seeds", moments });
    expect(viaStep[0]?.idempotencyKey).toBe(first.parentKey);
    expect(await enhanceDone(db, "ORD", moments)).toBe(false);
    for (const w of first.windows) await updateWindow(db, w.id, { status: w.kind === "voice" && w.sourceId === "SB" ? "failed" : "done" });
    expect(await enhanceStep.done({ db, orderId: "ORD", pieceId: "ORD-p01", lane: "seeds", moments })).toBe(true);
  });
});

describe("enhancedWindowFor and the toggle", () => {
  test("finds the done window holding the range; the original once Rye picks it; nothing outside", async () => {
    const [v] = await ensureWindows(db, "O", [{ sourceId: "S", inSec: 8, outSec: 32 }], "voice", "enhance.voice@1#x");
    const [p] = await ensureWindows(db, "O", [{ sourceId: "S", inSec: 8, outSec: 32 }], "picture", "enhance.picture@1#y");
    expect((await enhancedWindowFor(db, "S", 10, 20)).enhanced).toBe(false);
    await updateWindow(db, v!.id, { status: "done", voiceTier: "B", voiceKey: "enh/b.wav", originalVoiceKey: "enh/orig.flac", taste: true });
    await updateWindow(db, p!.id, { status: "done", pictureKey: "enh/p.mp4" });
    const found = await enhancedWindowFor(db, "S", 10, 20);
    expect(found).toMatchObject({
      enhanced: true,
      picture: { key: "enh/p.mp4", inSec: 8, outSec: 32 },
      voice: { key: "enh/b.wav", tier: "B", taste: true, original: false },
    });
    expect(await enhancedWindowFor(db, "S", 30, 40)).toEqual({ picture: null, voice: null, enhanced: false });
    await chooseWindow(db, v!.id, "original", { lane: "seeds", via: "web", note: "too dry" });
    const after = await enhancedWindowFor(db, "S", 10, 20);
    expect(after.voice).toMatchObject({ key: "enh/orig.flac", original: true });
    const [note] = await db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `window:${v!.id}`));
    expect(note).toMatchObject({ lane: "seeds", stage: "enhance", kind: "taste", via: "web" });
    expect(note!.text).toBe("Picked the original voice (tier B) over the enhanced one. too dry");
  });

  test("the review room's pairs: taste windows only, with before and after", async () => {
    const [v, quiet] = await ensureWindows(db, "O2", [{ sourceId: "S", inSec: 0, outSec: 10 }, { sourceId: "S", inSec: 20, outSec: 30 }], "voice", "enhance.voice@1#x");
    await updateWindow(db, v!.id, { status: "done", voiceTier: "C", voiceKey: "c.wav", originalVoiceKey: "o.flac", taste: true, flags: ["noisy"] });
    await updateWindow(db, quiet!.id, { status: "done", voiceTier: "A", voiceKey: "a.flac", originalVoiceKey: "o2.flac", taste: false });
    const pairs = await beforeAfterFor(db, "O2");
    expect(pairs).toEqual([{ windowId: v!.id, kind: "voice", sourceId: "S", inSec: 0, outSec: 10, before: "o.flac", after: "c.wav", choice: null, tier: "C", flags: ["noisy"] }]);
  });
});

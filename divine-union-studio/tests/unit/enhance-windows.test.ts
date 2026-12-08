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
  test("a long stretch is split into back-to-back windows of at most two minutes, on whole frames", () => {
    const w = keptWindows([{ sourceId: "A", inSec: 10, outSec: 500 }], new Map([["A", 600]]));
    expect(w.length).toBe(5);
    expect(w[0]!.inSec).toBe(8);
    expect(w.at(-1)!.outSec).toBe(502);
    for (let i = 1; i < w.length; i++) expect(w[i]!.inSec).toBe(w[i - 1]!.outSec);
    for (const x of w) {
      expect(x.outSec - x.inSec).toBeLessThanOrEqual(120);
      expect(Math.abs(x.inSec * 30 - Math.round(x.inSec * 30))).toBeLessThan(1e-6);
    }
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
    const first = await enhanceOrder(db, "ORD", "regen-civics", moments);
    expect(first.windows).toHaveLength(4);
    const kids = await childrenOf(db, first.parentId);
    expect(kids.map((k) => k.kind).sort()).toEqual(["enhance_picture", "enhance_picture", "enhance_voice", "enhance_voice"]);
    expect((await getJob(db, first.parentId))?.pendingChildren).toBe(4);
    const again = await enhanceOrder(db, "ORD", "regen-civics", moments);
    expect(again.parentId).toBe(first.parentId);
    expect(await db.select().from(jobs)).toHaveLength(5);
    // The step's enqueue hands back the same parent, so the flow's enqueue makes nothing new.
    const viaStep = await enhanceStep.enqueue({ db, orderId: "ORD", pieceId: "ORD-p01", lane: "regen-civics", moments });
    expect(viaStep[0]?.idempotencyKey).toBe(first.parentKey);
    expect(await enhanceDone(db, "ORD", moments)).toBe(false);
    for (const w of first.windows) await updateWindow(db, w.id, { status: w.kind === "voice" && w.sourceId === "SB" ? "failed" : "done" });
    expect(await enhanceStep.done({ db, orderId: "ORD", pieceId: "ORD-p01", lane: "regen-civics", moments })).toBe(true);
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
      picture: [{ key: "enh/p.mp4", inSec: 8, outSec: 32 }],
      voice: [{ key: "enh/b.wav", tier: "B", taste: true, original: false }],
    });
    expect(await enhancedWindowFor(db, "S", 30, 40)).toEqual({ picture: null, voice: null, enhanced: false });
    await chooseWindow(db, v!.id, "original", { lane: "regen-civics", via: "web", note: "too dry" });
    const after = await enhancedWindowFor(db, "S", 10, 20);
    expect(after.voice).toMatchObject([{ key: "enh/orig.flac", original: true }]);
    const [note] = await db.select().from(feedbackEvents).where(eq(feedbackEvents.target, `window:${v!.id}`));
    expect(note).toMatchObject({ lane: "regen-civics", stage: "enhance", kind: "taste", via: "web" });
    expect(note!.text).toBe("Picked the original voice (tier B) over the enhanced one. too dry");
  });

  test("the review room's pairs: taste windows only, with before and after", async () => {
    const [v, quiet] = await ensureWindows(db, "O2", [{ sourceId: "S", inSec: 0, outSec: 10 }, { sourceId: "S", inSec: 20, outSec: 30 }], "voice", "enhance.voice@1#x");
    await updateWindow(db, v!.id, { status: "done", voiceTier: "C", voiceKey: "c.wav", originalVoiceKey: "o.flac", taste: true, flags: ["noisy"] });
    // A taste picture window: its before is rendered beside it at the same size (not the 540p proxy).
    const [pic] = await ensureWindows(db, "O2", [{ sourceId: "S", inSec: 0, outSec: 10 }], "picture", "enhance_picture@1#y");
    await updateWindow(db, pic!.id, { status: "done", pictureKey: "p-after.mp4", originalPictureKey: "p-before.mp4", taste: true, flags: ["taste_stabilized"] });
    await updateWindow(db, quiet!.id, { status: "done", voiceTier: "A", voiceKey: "a.flac", originalVoiceKey: "o2.flac", taste: false });
    const pairs = await beforeAfterFor(db, "O2");
    expect(pairs).toEqual([
      { windowId: v!.id, kind: "voice", sourceId: "S", inSec: 0, outSec: 10, before: "o.flac", after: "c.wav", choice: null, tier: "C", flags: ["noisy"] },
      { windowId: pic!.id, kind: "picture", sourceId: "S", inSec: 0, outSec: 10, before: "p-before.mp4", after: "p-after.mp4", choice: null, tier: null, flags: ["taste_stabilized"] },
    ]);
  });
});

describe("split windows", () => {
  test("a range across a split comes back as its pieces in order; a gap means none; the enhance step waits for every piece", async () => {
    await media("SL", 600);
    const moments = [{ sourceId: "SL", inSec: 10, outSec: 300 }];
    const { windows } = await enhanceOrder(db, "ORDL", "regen-civics", moments);
    const voice = windows.filter((w) => w.kind === "voice").sort((a, b) => a.inSec - b.inSec);
    expect(voice.length).toBe(3);
    for (const w of windows) if (!(w.kind === "voice" && w.inSec === voice[1]!.inSec)) await updateWindow(db, w.id, { status: "done", voiceKey: `v-${w.inSec}.flac`, originalVoiceKey: "o.flac", pictureKey: `p-${w.inSec}.mp4` });
    expect(await enhanceDone(db, "ORDL", moments)).toBe(false);
    // The middle voice piece is missing: no voice for the range, the picture pieces in order.
    const partial = await enhancedWindowFor(db, "SL", 50, 250);
    expect(partial.voice).toBeNull();
    expect(partial.picture!.map((p) => p.inSec)).toEqual(windows.filter((w) => w.kind === "picture").map((w) => w.inSec).sort((a, b) => a - b));
    await updateWindow(db, voice[1]!.id, { status: "done", voiceKey: "v-mid.flac", originalVoiceKey: "o.flac" });
    expect(await enhanceDone(db, "ORDL", moments)).toBe(true);
    const whole = await enhancedWindowFor(db, "SL", 50, 250);
    expect(whole.voice!.map((v) => v.key)).toEqual([`v-${voice[0]!.inSec}.flac`, "v-mid.flac", `v-${voice[2]!.inSec}.flac`]);
  });
});

describe("H6: an enhanced window past the storage rules", () => {
  test("a done window made 86 days ago is not used, and asking for it again re-queues it for a fresh enhance", async () => {
    const now = new Date("2026-11-19T12:00:00Z");
    const old = new Date(now.getTime() - 86 * 86_400_000);
    const [row] = await ensureWindows(db, "O1", [{ sourceId: "S", inSec: 0, outSec: 30 }], "voice", "rk");
    await updateWindow(db, row!.id, { status: "done", voiceKey: "enhanced/O1/S/v.flac", originalVoiceKey: "enhanced/O1/S/o.flac", madeAt: old });
    expect((await enhancedWindowFor(db, "S", 5, 10, { now })).voice).toBeNull();
    // 84 days old is still trusted.
    await updateWindow(db, row!.id, { madeAt: new Date(now.getTime() - 84 * 86_400_000) });
    expect((await enhancedWindowFor(db, "S", 5, 10, { now })).voice).not.toBeNull();
    await updateWindow(db, row!.id, { madeAt: old });
    const [again] = await ensureWindows(db, "O2", [{ sourceId: "S", inSec: 0, outSec: 30 }], "voice", "rk", now);
    expect(again).toMatchObject({ id: row!.id, orderId: "O2", status: "queued", voiceKey: null, originalVoiceKey: null, madeAt: null });
  });

  test("a window marked done records when its media was made", async () => {
    const [row] = await ensureWindows(db, "O1", [{ sourceId: "T", inSec: 0, outSec: 30 }], "picture", "rk");
    expect(row!.madeAt).toBeNull();
    await updateWindow(db, row!.id, { status: "done", pictureKey: "enhanced/p.mp4" });
    const [done] = await db.select().from(enhanceWindows).where(eq(enhanceWindows.id, row!.id));
    expect(done!.madeAt).toBeInstanceOf(Date);
  });
});

describe("F9: a moment past its video's end", () => {
  test("a last moment whose end hold runs past the end is done once the windows inside the video settle", async () => {
    await media("SE", 100);
    // The long-form's last moment: speech to 99 s, then a 3 s hold the video doesn't have.
    const moments = [{ sourceId: "SE", inSec: 80, outSec: 102 }];
    const { windows } = await enhanceOrder(db, "ORDE", "divine-union", moments);
    expect(Math.max(...windows.map((w) => w.outSec))).toBe(100);
    expect(await enhanceDone(db, "ORDE", moments)).toBe(false);
    for (const w of windows) await updateWindow(db, w.id, { status: "done" });
    expect(await enhanceDone(db, "ORDE", moments)).toBe(true);
  });
});

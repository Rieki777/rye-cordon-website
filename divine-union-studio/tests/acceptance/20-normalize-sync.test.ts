// Acceptance test 20 (M1 1.3): an order of three generated sources, two of
// them the same moment on two phones (the second started 2.5 s later, at
// 44.1 kHz, with its own room noise), goes through this package's order
// steps as jobs: normalize (and the mezzanine), analyze, sync and the color
// fit, on real ffmpeg. The two phones sync at the right offset, the third
// stays apart, and order.json's sources carry the proxy, the signals, the
// voice tier and the sync. The order's status moving to `planning` is 1.2's
// flow (order_advance); at that rebase this test drives order_advance
// instead of the steps directly. Skips without ffmpeg.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { ulid } from "ulid";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getJson, putJson } from "../../shared/blob.ts";
import { colorFits, jobs, sourceMedia, syncMembers, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { applySourcesPatch, orderSourcesPatch } from "../../stations/09-normalize/order-patch.ts";
import { ORDER_STEPS_1_3, type OrderStepCtx } from "../../stations/09-normalize/steps.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { mix, noise, resample, speechLike } from "../helpers/signals.ts";
import { mediaTools } from "../integration/media.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "accept-20-"));

function wav(file: string, samples: Float32Array, rate: number): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

/** A phone video: a test picture with `audio` under it, and a creation time when given. */
function phone(name: string, audioFile: string, seconds: number, created: string | null, pattern: string): string {
  const out = path.join(dir, `${name}.mp4`);
  const meta = created ? ["-metadata", `creation_time=${created}`] : [];
  const r = spawnSync("ffmpeg", [
    "-hide_banner", "-nostdin", "-v", "error", "-y",
    "-f", "lavfi", "-i", `${pattern}=s=640x360:r=30:d=${seconds}`, "-i", audioFile,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", "-c:a", "aac", "-b:a", "128k", "-shortest", ...meta, out,
  ], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  return out;
}

describe.skipIf(!tools.ffmpeg)("acceptance 20: normalize and sync an order", () => {
  let t: TestApp;
  const orderId = ulid();
  const ids = { a: ulid(), b: ulid(), c: ulid() };

  beforeAll(async () => {
    t = await makeTestApp();
    // The moment: 40 s of speech-like sound in a room.
    const R = 48_000;
    const scene = speechLike(45, R, 101).samples;
    const a = mix(scene.subarray(0, 40 * R), noise(40 * R, 0.01, 102));
    // Phone B started 2.5 s later and records at 44.1 kHz with its own noise.
    const bAt48 = mix(scene.subarray(Math.round(2.5 * R), Math.round(2.5 * R) + 40 * R), noise(40 * R, 0.02, 103));
    const b = resample(bAt48, R, 44_100);
    const c = mix(speechLike(30, R, 201).samples, noise(30 * R, 0.01, 202));
    wav(path.join(dir, "a.wav"), a, R);
    wav(path.join(dir, "b.wav"), b, 44_100);
    wav(path.join(dir, "c.wav"), c, R);
    const files = {
      a: phone("a", path.join(dir, "a.wav"), 40, "2026-11-12T16:00:00.000000Z", "testsrc2"),
      b: phone("b", path.join(dir, "b.wav"), 40, "2026-11-12T16:00:02.000000Z", "smptebars"),
      c: phone("c", path.join(dir, "c.wav"), 30, null, "rgbtestsrc"),
    };
    for (const [k, file] of Object.entries(files) as [keyof typeof ids, string][]) {
      const key = `raw/seeds/${orderId}/${ids[k]}.mp4`;
      await t.blobs.put(key, (await import("node:fs")).readFileSync(file), "video/mp4");
      await t.db.insert(uploads).values({
        sourceId: ids[k], origin: "telegram", originRef: `accept20-${k}`, kind: "media", r2Key: key, mime: "video/mp4",
        bytes: 1, lane: "seeds", status: "transcribed",
      });
    }
  }, 300_000);

  afterAll(async () => {
    await t?.cleanup();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  test("the steps run as jobs: every source normalized and analyzed, the two phones synced at 2.5 s, the third apart", { timeout: 600_000 }, async () => {
    const ctx: OrderStepCtx = { db: t.db, orderId, lane: "seeds", sourceIds: [ids.a, ids.b, ids.c] };
    for (const step of [ORDER_STEPS_1_3.normalize, ORDER_STEPS_1_3.analyze, ORDER_STEPS_1_3.sync]) {
      expect(await step.done(ctx)).toBe(false);
      for (const job of await step.enqueue(ctx)) await enqueue(t.db, job);
      await t.app.drain();
      expect(await step.done(ctx)).toBe(true);
    }
    const media = await t.db.select().from(sourceMedia);
    expect(media).toHaveLength(3);
    for (const m of media) {
      expect(m.proxyKey && t.blobs.objects.has(m.proxyKey)).toBe(true);
      expect(m.audioKey && t.blobs.objects.has(m.audioKey)).toBe(true);
      expect(m.signalsKey && t.blobs.objects.has(m.signalsKey)).toBe(true);
      expect(m.mezzKey && t.blobs.objects.has(m.mezzKey)).toBe(true);
      expect(m.voiceTier).not.toBeNull();
    }
    const members = await t.db.select().from(syncMembers);
    expect(members.map((m) => m.sourceId).sort()).toEqual([ids.a, ids.b].sort());
    const ma = members.find((m) => m.sourceId === ids.a)!;
    const mb = members.find((m) => m.sourceId === ids.b)!;
    // tB = tA - 2.5, whichever phone is the reference.
    expect(Math.abs(mb.offsetSec - ma.offsetSec - -2.5)).toBeLessThan(0.005);
    expect(members.every((m) => !m.flagged && m.confidence >= 15)).toBe(true);
    // The color fit ran for the synced phone that isn't the reference.
    const fits = await t.db.select().from(colorFits).where(eq(colorFits.orderId, orderId));
    expect(fits).toHaveLength(1);
    const dead = await t.db.select().from(jobs).where(eq(jobs.status, "dead"));
    expect(dead).toEqual([]);
  });

  test("order.json's sources carry the proxy, signals, voice tier and sync", async () => {
    const key = `orders/${orderId}/order.json`;
    await putJson(t.blobs, key, {
      schema: "order/1",
      order_id: orderId,
      sources: [ids.a, ids.b, ids.c].map((source_id, i) => ({ source_id, n: i + 1, voice_tier: null, sync: null })),
    });
    const sheet = (await getJson(t.blobs, key)) as { sources: { source_id: string }[] };
    const patched = applySourcesPatch(sheet, await orderSourcesPatch(t.db, orderId, [ids.a, ids.b, ids.c]));
    await putJson(t.blobs, key, patched);
    const back = (await getJson(t.blobs, key)) as { sources: Record<string, unknown>[] };
    const [a, b, c] = back.sources as { sync: { group: string; offset_sec: number; flagged: boolean; confidence: number } | null; proxy_key: string; signals_key: string; voice_tier: string }[];
    expect(a!.sync?.group).toBe("g1");
    expect(b!.sync?.group).toBe("g1");
    expect(Math.abs(b!.sync!.offset_sec - a!.sync!.offset_sec + 2.5)).toBeLessThan(0.005);
    expect(c!.sync).toBeNull();
    for (const s of [a, b, c]) {
      expect(s!.proxy_key).toMatch(/^proxy\//);
      expect(s!.signals_key).toMatch(/^signals\/.*\/signals\.json$/);
      expect(["A", "B"]).toContain(s!.voice_tier);
    }
  });
});

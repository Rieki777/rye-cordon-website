// Acceptance test 20 (M1 1.3): a submitted order of three generated
// sources, two of them the same moment on two phones (the second started
// 2.5 s later, at 44.1 kHz, with its own room noise), is driven by
// order_advance through the flow on real ffmpeg: normalize (the mezzanine
// alongside), transcribe from the FLAC normalize made, analyze, sync and the
// color fit, then planning. The two phones sync at the right offset, the
// third stays apart, and order.json's sources carry the proxy, the signals,
// the voice tier and the sync. Skips without ffmpeg.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { colorFits, jobs, sourceMedia, syncMembers } from "../../shared/db/schema.ts";
import { orderJsonKey, type OrderSource } from "../../shared/order-contract.ts";
import { getOrder } from "../../shared/orders.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, seedOrder } from "../helpers/order-plans.ts";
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

const SOURCE_C = "01JSRCC0000000000000000000";

describe.skipIf(!tools.ffmpeg)("acceptance 20: normalize and sync an order", () => {
  let t: TestApp;
  const ids = { a: SOURCE_A, b: SOURCE_B, c: SOURCE_C };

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
    // A submitted order whose videos are in R2 and not yet understood: nothing normalized, nothing transcribed.
    await seedOrder(t.db, t.blobs, {
      status: "submitted",
      understood: false,
      sources: [{ sourceId: ids.a, status: "received" }, { sourceId: ids.b, status: "received" }, { sourceId: ids.c, status: "received" }],
    });
    const { readFileSync } = await import("node:fs");
    for (const [k, file] of Object.entries(files) as [keyof typeof ids, string][]) {
      await t.blobs.put(`raw/divine-union/${ORDER_ID}/${ids[k]}.mov`, readFileSync(file), "video/mp4");
    }
    // The planner's two runs, once understanding is done.
    t.agent.enqueue(
      success({ groups: [{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2, 3] }], deferred: [], clarify: [] }),
      success({ pieces: [modelPiece({ intent: "The two angles", videos: [{ video: 1, hint_lines: [] }, { video: 2, hint_lines: [] }] })], shoot_list: [], questions: [], deferred: [] }),
    );
  }, 300_000);

  afterAll(async () => {
    await t?.cleanup();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  test("order_advance drives normalize, transcribe (from the FLAC), analyze and sync, and the order reaches planning", { timeout: 900_000 }, async () => {
    // A source's transcription waits for its FLAC.
    for (let i = 0; i < 40 && (await getOrder(t.db, ORDER_ID))?.status !== "plan_review"; i++) await t.app.drain(200);
    const order = await getOrder(t.db, ORDER_ID);
    // Understanding done, planned, and out for G0.
    expect(order).toMatchObject({ status: "plan_review", planVersion: 1 });
    // Every source was transcribed from normalize's FLAC, never the raw video.
    expect(t.transcriber.calls).toHaveLength(3);
    for (const url of t.transcriber.calls) expect(url).toMatch(/audio\/01JSRC[ABC]0+\.flac/);
    const media = await t.db.select().from(sourceMedia);
    expect(media).toHaveLength(3);
    for (const m of media) {
      expect(m.proxyKey && t.blobs.objects.has(m.proxyKey)).toBe(true);
      expect(m.audioKey && t.blobs.objects.has(m.audioKey)).toBe(true);
      expect(m.signalsKey && t.blobs.objects.has(m.signalsKey)).toBe(true);
      expect(m.voiceTier).not.toBeNull();
    }
    // The mezzanine ran outside the flow, at the lowest priority.
    const mezz = await t.db.select().from(jobs).where(eq(jobs.kind, "mezz"));
    expect(mezz.every((j) => j.parentId === null && j.priority === -10)).toBe(true);
    // The steps' jobs hung under the driver.
    const driver = (await t.db.select().from(jobs).where(eq(jobs.kind, "order_advance")))[0]!;
    for (const kind of ["normalize", "analyze", "sync"] as const) {
      const rows = await t.db.select().from(jobs).where(eq(jobs.kind, kind));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((j) => j.status === "done" && j.parentId === driver.id)).toBe(true);
    }
    const members = await t.db.select().from(syncMembers);
    expect(members.map((m) => m.sourceId).sort()).toEqual([ids.a, ids.b].sort());
    const ma = members.find((m) => m.sourceId === ids.a)!;
    const mb = members.find((m) => m.sourceId === ids.b)!;
    // tB = tA - 2.5, whichever phone is the reference.
    expect(Math.abs(mb.offsetSec - ma.offsetSec - -2.5)).toBeLessThan(0.005);
    expect(members.every((m) => !m.flagged && m.confidence >= 15)).toBe(true);
    // The color fit ran for the synced phone that isn't the reference.
    expect(await t.db.select().from(colorFits).where(eq(colorFits.orderId, ORDER_ID))).toHaveLength(1);
    expect(await t.db.select().from(jobs).where(eq(jobs.status, "dead"))).toEqual([]);
  });

  test("order.json's sources carry the proxy, signals, voice tier and sync", async () => {
    const sheet = (await getJson(t.blobs, orderJsonKey(ORDER_ID))) as { sources: OrderSource[] };
    const [a, b, c] = sheet.sources;
    expect(a!.sync?.group).toBe("g1");
    expect(b!.sync?.group).toBe("g1");
    expect(Math.abs(b!.sync!.offset_sec - a!.sync!.offset_sec + 2.5)).toBeLessThan(0.005);
    expect(a!.sync!.confidence).toBeGreaterThan(0.5);
    expect(a!.sync!.confidence).toBeLessThanOrEqual(1);
    expect(c!.sync).toBeNull();
    for (const s of [a, b, c]) {
      expect(s!.proxy_key).toMatch(/^proxy\//);
      expect(s!.audio_key).toMatch(/^audio\/.*\.flac$/);
      expect(s!.signals_key).toMatch(/^signals\/.*\/signals\.json$/);
      expect(["A", "B"]).toContain(s!.voice_tier);
    }
    expect(a!.recorded_at).toBe("2026-11-12T16:00:00.000Z");
    expect(c!.recorded_at).toBeNull();
  });
});

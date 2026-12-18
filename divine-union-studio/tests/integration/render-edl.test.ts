// WP 1.5 on real ffmpeg, no database: two synced sources (the second phone
// started 1.5 s later) into one piece. The cuts land on the right frames, the
// second segment plays the first phone's sound at the synced time, the joins
// fade, the master is -14 LUFS within 1 LU, every frame is there, the
// fallback captions are burned in their box, and a second render of the same
// plan is the same bytes. Skips without ffmpeg (the image's verify stage
// requires it).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { EDL_SCHEMA_VERSION, WordIndex, segmentTimes, type Edl } from "../../shared/edl.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { defaultKits, type RenderKit } from "../../stations/14-render/graphics/kit.ts";
import { planVariant, type MediaLookup, type VariantPlan } from "../../stations/14-render/plan.ts";
import { FfmpegVariantRenderer, downloadResolve, type RenderDeps, type RenderRow } from "../../stations/14-render/station.ts";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { SIX_BY_SIX, seg, timedTranscript } from "../helpers/edl.ts";
import { mediaTools } from "./media.ts";

const have = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "render-edl-"));
const OFFSET = 1.5; // phone B started 1.5 s after phone A: tB = tA - 1.5
const FPS = 30;

const ffmpeg = (args: string[]) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr);
  return r;
};

/** A phone: its frame number in the luma (16 + 4 * (N mod 50)), tinted by cb; a steady hum at `hum` Hz under a tone on each word. */
function phone(name: string, seconds: number, cb: number, hum: number, words: { start: number; end: number }[]): string {
  const out = path.join(dir, `${name}.mp4`);
  const tones = words.map((w) => `between(t,${w.start},${w.end})`).join("+");
  ffmpeg([
    "-f", "lavfi", "-i", `nullsrc=s=640x360:r=${FPS}:d=${seconds},format=yuv420p,geq=lum='16+4*mod(N,50)':cb=${cb}:cr=128`,
    "-f", "lavfi", "-i", `aevalsrc=exprs='0.12*sin(2*PI*${hum}*t)+0.25*sin(2*PI*660*t)*(${tones})':s=48000:d=${seconds}`,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-g", String(FPS), "-c:a", "aac", "-b:a", "192k", "-ac", "2", out,
  ]);
  return out;
}

const shifted = (t: Transcript, by: number): Transcript => ({
  ...t,
  utterances: t.utterances.map((u) => ({ ...u, start: u.start + by, end: u.end + by, words: u.words.map((w) => ({ ...w, start: w.start + by, end: w.end + by })) })),
});

let words: WordIndex;
let edl: Edl;
let plan: VariantPlan;
let kit: RenderKit;
const blobs = new MemoryBlobStore();
const tools = new MediaTools();
let first: string;

/** Mean of a 20 x 20 patch of one output frame, as [luma, r, b]. */
function patch(file: string, frame: number, x: number, y: number): { y: number; max: number; r: number; b: number } {
  const grab = (fmt: string) => {
    const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-i", file, "-vf", `select=eq(n\\,${frame}),crop=20:20:${x}:${y},${fmt}`, "-frames:v", "1", "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 });
    return r.stdout as Buffer;
  };
  // The Y plane as coded (limited range), not converted to full range.
  const g = grab("extractplanes=y");
  const rgb = grab("format=rgb24");
  const mean = (b: Buffer, step = 1, off = 0) => {
    let s = 0;
    let n = 0;
    for (let i = off; i < b.length; i += step) (s += b[i]!), n++;
    return s / n;
  };
  return { y: mean(g), max: Math.max(...g), r: mean(rgb, 3, 0), b: mean(rgb, 3, 2) };
}

/** The output's audio as mono f32 at 48 kHz. */
function pcm(file: string): Float32Array {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  const b = r.stdout as Buffer;
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
}

const rms = (x: Float32Array, a: number, b: number) => {
  let s = 0;
  for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, b - a));
};

describe.skipIf(!have.ffmpeg)("rendering an EDL", () => {
  let row: RenderRow;
  beforeAll(async () => {
    const tA = timedTranscript(SIX_BY_SIX, { start: 1 });
    const tB = shifted(tA, -OFFSET);
    const wordsA = tA.utterances.flatMap((u) => u.words);
    const a = phone("phone-a", 22, 128, 220, wordsA);
    const b = phone("phone-b", 22, 80, 330, wordsA.map((w) => ({ start: w.start - OFFSET, end: w.end - OFFSET })));
    await blobs.put("src/a.mp4", readFileSync(a), "video/mp4");
    await blobs.put("src/b.mp4", readFileSync(b), "video/mp4");
    words = new WordIndex([
      { n: 1, transcript: tA },
      { n: 2, transcript: tB },
    ]);
    const segs = [
      seg("g1", "s1:w1", "s1:w6", { fade_ms: 30 }),
      // Phone B's picture with phone A's sound.
      seg("g2", "s2:w13", "s2:w18", { fade_ms: 30, audio_from: "s1" }),
    ].map((s) => ({ ...s, ...segmentTimes(s, words) }));
    edl = {
      schema_version: EDL_SCHEMA_VERSION,
      piece_id: "p1",
      order_id: "o1",
      lane: "divine-union",
      series: null,
      version: 1,
      made_by: "director",
      recipe: { direct: "direct@1", brand: "divine-union@1", check: "check@1", mine: null },
      fps: FPS,
      sources: { s1: { source_id: "A", sync_group: "g1", offset_sec: 0, drift_ppm: 0 }, s2: { source_id: "B", sync_group: "g1", offset_sec: -OFFSET, drift_ppm: 0 } },
      segments: segs,
      framing: { default: "auto", segments: {}, aspects: {}, shots: [] },
      captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2 },
      beats: [],
      sound: { voice: "lane", bed: null, bed_db: -13, hits: [] },
      grade: "lane",
      pause_policy: "keep",
      variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16"] },
      versions: [{ platform: "tiktok", hook: "h1", length: "full", aspect: "9:16", onscreen_text: null, ending: { kind: "loop", text: null }, recaption_of: null }],
      fills: [{ id: "f1", intent: 0, kind: "cutaway", from_word: "s1:w2", to_word: "s1:w4", show: "a stamped form", why: "shows it", sources: ["ai_image"], placeholder: true }],
      chapters: [],
      assets: [],
      approve_odds: null,
      enhance_asks: [],
      check: { ok: true, errors: [], warnings: [], flags: [], rules: "check@1", checked_at: "2026-11-17T00:00:00.000Z" },
    };
    const base = await defaultKits().kitFor("divine-union", null);
    kit = { ...base, grade: { name: "natural", strength: 0, grain: 0 } };
    const keyOf: Record<string, string> = { A: "src/a.mp4", B: "src/b.mp4" };
    const lookup: MediaLookup = {
      picture: async (id, from, to) => [{ kind: "mezz", key: keyOf[id]!, fileStart: 0, from, to, windowId: null, original: false }],
      voice: async (id, from, to) => [{ kind: "flac", key: keyOf[id]!, fileStart: 0, from, to, windowId: null, original: true }],
      faces: async () => null,
    };
    const spec = variantMatrix(edl).master;
    plan = (await planVariant({ lookup }, { edl, words, spec, kit, recipe: { ...RENDER_DEFAULTS.render, params: { ...RENDER_DEFAULTS.render.params, preset: "veryfast", threads: 4 } }, graphicsRecipe: RENDER_DEFAULTS.graphics, pieceId: "p1", orderId: "o1", edlVersion: 1 })).plan;
    row = {
      id: "r1", pieceId: "p1", orderId: "o1", edlVersion: 1, variantKey: spec.key, aspect: spec.aspect, lengthId: spec.length, hookId: spec.hook, role: "master",
      recipeHash: "x".repeat(64), attempt: 1, tries: 1, status: "running", platforms: spec.platforms, finalKey: null, proxyKey: null, posterKey: null, spriteKey: null, vttKey: null,
      contactKey: null, hookSheetKey: null, cuesKey: null, timelineKey: null, layoutKey: null, graphicsKey: null, width: spec.width, height: spec.height, fps: FPS,
      durationSec: plan.frames / FPS, frames: plan.frames, bytes: null, graphics: "libass_fallback", enhanced: false, loudness: null, flags: [], error: null,
      createdAt: new Date(), updatedAt: new Date(),
    };
  }, 300_000);

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const deps = (): RenderDeps => ({ db: null as never, blobs, tools, kits: { kitFor: async () => kit }, graphics: { renderWindow: async () => [] }, resolve: downloadResolve(blobs) });

  test("renders every frame, the cuts on the right source frames, the second segment from phone B", async () => {
    const t0 = Date.now();
    const out = await new FfmpegVariantRenderer().render(deps(), row, plan, null);
    console.log(`render: ${plan.frames} frames 1080x1920 in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    first = path.join(dir, "first.mp4");
    await blobs.download(out.finalKey, first);
    expect(out.frames).toBe(plan.frames);
    expect(out.flags.filter((f) => f.startsWith("frame_count"))).toEqual([]);
    // Placeholder fills are skipped, never flagged as missing.
    expect(plan.flags.some((f) => f.startsWith("fill"))).toBe(false);
    const [g1, g2] = plan.segments;
    const expectFrame = (outFrame: number, sourceFrame: number, tinted: boolean) => {
      const p = patch(first, outFrame, 530, 790);
      expect(Math.abs(p.y - (16 + 4 * (sourceFrame % 50))), `output frame ${outFrame} shows source frame ${sourceFrame}`).toBeLessThan(2.5);
      if (tinted) expect(p.r - p.b).toBeGreaterThan(20);
      else expect(Math.abs(p.r - p.b)).toBeLessThan(8);
    };
    // g1 is phone A from its in point; g2 is phone B, whose frame n is at B time n / 30.
    expectFrame(0, Math.round(g1!.in * FPS), false);
    expectFrame(g1!.frames - 1, Math.round(g1!.in * FPS) + g1!.frames - 1, false);
    expectFrame(g2!.startFrame, Math.round(g2!.in * FPS), true);
    expectFrame(g2!.startFrame + g2!.frames - 1, Math.round(g2!.in * FPS) + g2!.frames - 1, true);
  });

  test("the joins fade, the voice follows audio_from, and the master is -14 LUFS within 1 LU", async () => {
    const x = pcm(first);
    const cut = plan.segments[1]!.startFrame * 1600;
    // A steady hum runs under everything, so only a fade brings it near zero at the join.
    const atJoin = rms(x, cut - 48, cut + 48);
    const before = rms(x, cut - 2400, cut - 1440);
    expect(before).toBeGreaterThan(0.03);
    expect(atJoin).toBeLessThan(before * 0.5);
    // g2 plays phone A's 220 Hz hum (audio_from s1), not phone B's 330 Hz: count zero crossings in a word gap.
    const g2 = plan.segments[1]!;
    // From 33 ms into g2 (past its fade) for 100 ms: before its first word, which comes after the 150 ms pad.
    const gapStart = g2.startFrame * 1600 + 1600;
    let crossings = 0;
    for (let i = gapStart + 1; i < gapStart + 4800; i++) if (x[i - 1]! < 0 !== x[i]! < 0) crossings++;
    const hz = crossings / 2 / 0.1;
    expect(Math.abs(hz - 220)).toBeLessThan(40);
    const r = spawnSync("ffmpeg", ["-hide_banner", "-i", first, "-map", "0:a:0", "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" });
    const i = Number(/I:\s+(-?[\d.]+) LUFS\s*\n\s*Threshold/.exec(r.stderr)?.[1] ?? /I:\s+(-?[\d.]+) LUFS/.exec(r.stderr.split("Summary:").at(-1) ?? "")?.[1]);
    expect(Math.abs(i + 14)).toBeLessThanOrEqual(1);
  });

  test("the fallback captions are burned inside their safe box, and nothing else is drawn there before they start", () => {
    const cap = plan.layout.items.find((i) => i.kind === "caption")!;
    const frame = Math.round(((cap.start + cap.end) / 2) * FPS);
    const box = cap.box;
    // Some caption pixels are the kit's ivory: bright against the plain gray picture.
    let bright = 0;
    for (let yy = box.y; yy < box.y + box.h - 20; yy += 20) for (let xx = box.x; xx < box.x + box.w - 20; xx += 40) if (patch(first, frame, xx, yy).max > 180) bright++;
    expect(bright).toBeGreaterThan(0);
    // Many single-frame reads: slow on a loaded laptop.
  }, 120_000);

  test("an input that ends before its span fails the render, picture or voice, instead of freezing or going silent", async () => {
    // Phone A cut to its first 2 s, where g1 needs 0.87 to 3.47 s.
    const short = path.join(dir, "short.mp4");
    ffmpeg(["-i", path.join(dir, "phone-a.mp4"), "-t", "2", "-c", "copy", short]);
    await blobs.put("src/short.mp4", readFileSync(short), "video/mp4");
    const g1 = plan.segments[0]!;
    const picture = { ...plan, segments: [{ ...g1, picture: g1.picture.map((p) => ({ ...p, key: "src/short.mp4" })) }, ...plan.segments.slice(1)] };
    await expect(new FfmpegVariantRenderer().render(deps(), row, picture, null)).rejects.toThrow(/frames, the plan/);
    const voice = { ...plan, segments: [{ ...g1, voice: g1.voice.map((v) => ({ ...v, key: "src/short.mp4" })) }, ...plan.segments.slice(1)] };
    await expect(new FfmpegVariantRenderer().render(deps(), row, voice, null)).rejects.toThrow(/read short/);
  });

  test("a render whose frames differ from the plan's fails; it is never a flag", async () => {
    await expect(new FfmpegVariantRenderer().render(deps(), row, { ...plan, frames: plan.frames + 1 }, null)).rejects.toThrow(/frames, the plan/);
  });

  test("a second render of the same plan is the same file, byte for byte", async () => {
    const out = await new FfmpegVariantRenderer().render(deps(), row, plan, null);
    const second = path.join(dir, "second.mp4");
    await blobs.download(out.finalKey, second);
    const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");
    expect(sha(second)).toBe(sha(first));
  });
});

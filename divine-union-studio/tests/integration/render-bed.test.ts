// Upgrades v2 item 6 on real ffmpeg, no database: a short piece rendered with
// a generated 110 Hz tone as its music bed (2 s long, under a piece of about
// 6 s, so it loops). The voice is a 660 Hz tone on each word. The master is
// still -14 LUFS within 1 LU, the bed plays under the whole piece, sits at
// least 10 dB under the voice while a word sounds, is ducked under speech and
// comes back in the pause, and fades in. Skips without ffmpeg (the image's
// verify stage requires it).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { EDL_SCHEMA_VERSION, WordIndex, segmentTimes, type Edl } from "../../shared/edl.ts";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { defaultKits, type RenderKit } from "../../stations/14-render/graphics/kit.ts";
import { DUCK, RATE, mixGraph } from "../../stations/14-render/mix.ts";
import { planVariant, type MediaLookup, type VariantPlan } from "../../stations/14-render/plan.ts";
import { FfmpegVariantRenderer, downloadResolve, type RenderDeps, type RenderRow } from "../../stations/14-render/station.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { TRUE_PEAK_CEILING_DB } from "../../stations/15-qc/detectors.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { SIX_BY_SIX, seg, timedTranscript } from "../helpers/edl.ts";
import { mediaTools } from "./media.ts";

const have = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "render-bed-"));
const FPS = 30;
const BED_HZ = 110;
const VOICE_HZ = 660;

const ffmpeg = (args: string[]) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr);
  return r;
};

/** The output's audio as mono f32 at 48 kHz. */
function pcm(file: string): Float32Array {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  const b = r.stdout as Buffer;
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
}

/** The amplitude of one frequency over [a, b) seconds (Goertzel). */
function tone(x: Float32Array, hz: number, a: number, b: number): number {
  const from = Math.round(a * RATE);
  const to = Math.min(x.length, Math.round(b * RATE));
  const w = (2 * Math.PI * hz) / RATE;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = from; i < to; i++) {
    const s0 = x[i]! + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const n = Math.max(1, to - from);
  return (2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2))) / n;
}
const db = (r: number) => 20 * Math.log10(Math.max(r, 1e-9));

describe.skipIf(!have.ffmpeg)("a music bed under the voice", () => {
  const blobs = new MemoryBlobStore();
  const tools = new MediaTools();
  let plan: VariantPlan;
  let kit: RenderKit;
  let row: RenderRow;
  let master: string;
  let x: Float32Array;
  /** Output seconds of a source time. */
  let out: (t: number) => number;
  const transcript = timedTranscript(SIX_BY_SIX.slice(0, 2), { start: 1 });
  const ws = transcript.utterances.flatMap((u) => u.words);

  beforeAll(async () => {
    const src = path.join(dir, "phone.mp4");
    const tones = ws.map((w) => `between(t,${w.start},${w.end})`).join("+");
    ffmpeg([
      "-f", "lavfi", "-i", `nullsrc=s=640x360:r=${FPS}:d=9,format=yuv420p,geq=lum=96:cb=128:cr=128`,
      "-f", "lavfi", "-i", `aevalsrc=exprs='0.25*sin(2*PI*${VOICE_HZ}*t)*(${tones})':s=48000:d=9`,
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-g", String(FPS), "-c:a", "aac", "-b:a", "192k", "-ac", "2", src,
    ]);
    // The bed: a plain tone, 2 s long, much louder than it will sit.
    const bed = path.join(dir, "bed.wav");
    ffmpeg(["-f", "lavfi", "-i", `sine=frequency=${BED_HZ}:sample_rate=48000:duration=2`, "-af", "volume=-6dB", "-ac", "2", "-c:a", "pcm_s16le", bed]);
    await blobs.put("src/phone.mp4", readFileSync(src), "video/mp4");
    await blobs.put("beds/divine-union/1/bed.wav", readFileSync(bed), "audio/wav");
    const words = new WordIndex([{ n: 1, transcript }]);
    const segs = [seg("g1", "s1:w1", "s1:w12", { fade_ms: 30 })].map((s) => ({ ...s, ...segmentTimes(s, words) }));
    const edl: Edl = {
      schema_version: EDL_SCHEMA_VERSION,
      piece_id: "p1",
      order_id: "o1",
      lane: "regen-civics",
      series: null,
      version: 1,
      made_by: "director",
      recipe: { direct: "direct@1", brand: "regen-civics@1", check: "check@1", mine: null },
      fps: FPS,
      sources: { s1: { source_id: "A", sync_group: null, offset_sec: 0, drift_ppm: 0 } },
      segments: segs,
      framing: { default: "auto", segments: {}, aspects: {}, shots: [] },
      captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2 },
      beats: [],
      sound: { voice: "lane", bed: "bed-1", bed_db: -13, hits: [] },
      grade: "lane",
      pause_policy: "keep",
      variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16"] },
      versions: [{ platform: "tiktok", hook: "h1", length: "full", aspect: "9:16", onscreen_text: null, ending: { kind: "loop", text: null }, recaption_of: null }],
      fills: [],
      chapters: [],
      assets: [{ id: "bed-1", kind: "music", license: "generated", ai_generated: true, commercial_rights: true }],
      approve_odds: null,
      enhance_asks: [],
      check: { ok: true, errors: [], warnings: [], flags: [], rules: "check@1", checked_at: "2026-11-22T00:00:00.000Z" },
    };
    const base = await defaultKits().kitFor("regen-civics", null);
    kit = { ...base, grade: { name: "natural", strength: 0, grain: 0 } };
    const lookup: MediaLookup = {
      picture: async (_id, from, to) => [{ kind: "mezz", key: "src/phone.mp4", fileStart: 0, from, to, windowId: null, original: false }],
      voice: async (_id, from, to) => [{ kind: "flac", key: "src/phone.mp4", fileStart: 0, from, to, windowId: null, original: true }],
      faces: async () => null,
      // Loudness unknown: the mix measures the bed itself.
      bed: async (id) => (id === "bed-1" ? { key: "beds/divine-union/1/bed.wav", loudnessLufs: null } : null),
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
    const deps: RenderDeps = { db: null as never, blobs, tools, kits: { kitFor: async () => kit }, graphics: { renderWindow: async () => [] }, resolve: downloadResolve(blobs) };
    const res = await new FfmpegVariantRenderer().render(deps, row, plan, null);
    master = path.join(dir, "master.mp4");
    await blobs.download(res.finalKey, master);
    x = pcm(master);
    const start = plan.segments[0]!.in;
    out = (t) => t - start;
  }, 300_000);

  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  test("the plan carries the library's bed, and nothing is flagged missing", () => {
    expect(plan.bed).toEqual({ id: "bed-1", key: "beds/divine-union/1/bed.wav", db: -13, loudnessLufs: null });
    expect(plan.flags).not.toContain("sound_asset_missing");
  });

  test("the graph loops the bed, ducks it with sidechaincompress and sums it with amix ending on the voice (5.1 filters)", () => {
    const g = mixGraph([{ id: "g1", spans: [{ input: "v.wav", seek: 0, dur: 1 }], samples: RATE, fadeMs: 20 }], {
      gains: [0],
      target: { lufs: -14, truePeakDb: -1.5 },
      measured: null,
      measure: true,
      bed: { input: "bed.wav", gainDb: -9 },
    });
    expect(g.inputs.at(-1)).toMatchObject({ input: "bed.wav", loop: true });
    expect(g.graph).toContain("[acat]asplit=2[avoice][akey]");
    expect(g.graph).toContain(`[abed][akeyp]sidechaincompress=threshold=${DUCK.threshold}:ratio=${DUCK.ratio}:attack=${DUCK.attackMs}:release=${DUCK.releaseMs}:knee=${DUCK.knee},aformat=`);
    expect(g.graph).toContain("[avoice][aduck]amix=inputs=2:duration=first:dropout_transition=0,");
    expect(g.graph).toMatch(/\[amix\]loudnorm=/);
    // Nothing newer than 5.1: no amix weights or normalize, no sidechaincompress mode, mix or level_sc; and no amerge race.
    expect(g.graph).not.toMatch(/amix=[^,;]*(weights|normalize)=|sidechaincompress=[^,;]*(mode|mix|level_sc)=|amerge/);
  });

  test("the master is -14 LUFS within 1 LU and under QC's true-peak ceiling", async () => {
    const r = spawnSync("ffmpeg", ["-hide_banner", "-i", master, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
    const summary = r.stderr.split("Summary:").at(-1) ?? "";
    const i = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
    const tp = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
    expect(Math.abs(i + 14), `integrated ${i} LUFS`).toBeLessThanOrEqual(1);
    expect(tp, `true peak ${tp} dBTP`).toBeLessThanOrEqual(TRUE_PEAK_CEILING_DB);
  });

  test("the bed plays under the whole piece: looped past its 2 s, and faded in", () => {
    const dur = x.length / RATE;
    expect(dur).toBeGreaterThan(5);
    // Every second after the fade-in holds the bed's tone, well past where a 2 s file would end.
    for (let t = 1.2; t < dur - 1.6; t += 1) expect(db(tone(x, BED_HZ, t, t + 0.2)), `bed at ${t.toFixed(1)} s`).toBeGreaterThan(-60);
    // The first 50 ms are inside the fade-in.
    expect(db(tone(x, BED_HZ, 0, 0.05))).toBeLessThan(db(tone(x, BED_HZ, 1.2, 1.4)) - 12);
  });

  test("while a word sounds the bed sits at least 10 dB under the voice, and it comes back up in the pause", () => {
    // A word in the middle of the second sentence, and the second half of the 1 s pause between the sentences.
    const word = ws[8]!;
    const pauseFrom = ws[5]!.end + 0.55;
    const pauseTo = ws[6]!.start - 0.05;
    const voice = tone(x, VOICE_HZ, out(word.start) + 0.05, out(word.end) - 0.05);
    const underWord = tone(x, BED_HZ, out(word.start) + 0.05, out(word.end) - 0.05);
    const inPause = tone(x, BED_HZ, out(pauseFrom), out(pauseTo));
    console.log(`bed: ${(db(voice) - db(underWord)).toFixed(1)} dB under the voice on a word, ducked ${(db(inPause) - db(underWord)).toFixed(1)} dB`);
    expect(db(voice) - db(underWord), "voice over the bed").toBeGreaterThanOrEqual(10);
    // Ducked: lower under speech than in the pause.
    expect(db(inPause) - db(underWord), "ducking").toBeGreaterThanOrEqual(3);
    // And the voice itself is not ducked: nothing of it in the pause.
    expect(db(tone(x, VOICE_HZ, out(pauseFrom), out(pauseTo)))).toBeLessThan(db(voice) - 30);
  });
});

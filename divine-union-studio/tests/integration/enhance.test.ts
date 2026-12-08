// WP 1.3: the Enhance station's media on real ffmpeg. Tier A on a generated
// noisy tone keeps the tone within 1 dB and cuts the noise; the window
// outputs exist with the right length; a shaky window whose crop would pass
// 10% is not stabilized, and one under it is. Runs on the image's own ffmpeg
// in the Docker verify stage (deep-filter when the image has it, else afftdn).
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { fft } from "../../shared/sync.ts";
import { normalizeMedia } from "../../stations/09-normalize/normalize.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { planPicture, enhancePictureMedia } from "../../stations/13-enhance/picture.ts";
import { VOICE_PRESETS, pictureParams } from "../../stations/13-enhance/recipes.ts";
import { conformAudio } from "../../stations/13-enhance/station.ts";
import type { WindowRow } from "../../stations/13-enhance/windows.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { deepFilterFrom, planVoice, tierA } from "../../stations/13-enhance/voice.ts";
import { analyzeMedia } from "../../stations/09-normalize/analyze.ts";
import { mediaInfo, mediaTools } from "./media.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "enhance-it-"));
const media = new MediaTools();
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));

function ffmpeg(args: string[]): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
}

/** Power (dB) in [lo, hi] Hz of the middle of a mono 48 kHz signal. */
function bandDb(x: Float32Array, lo: number, hi: number): number {
  const n = 65536;
  const start = Math.max(0, Math.floor((x.length - n) / 2));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = ((x[start + i] ?? 0) as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im);
  let p = 0;
  for (let k = Math.floor((lo * n) / 48000); k <= Math.ceil((hi * n) / 48000); k++) p += (re[k] as number) ** 2 + (im[k] as number) ** 2;
  return 10 * Math.log10(p + 1e-20);
}

const PIC = pictureParams();

describe.skipIf(!tools.ffmpeg)("enhance", () => {
  test("tier A keeps a voice-level tone within 1 dB and cuts the noise around it", { timeout: 180_000 }, async () => {
    // A 1 kHz tone at about -15.8 dBFS RMS (measured with the limiter's auto-level off: where this chain's compression and makeup gain
    // cancel, with the knee and the EQ skirts), over white noise at -40 dBFS.
    const src = path.join(dir, "noisy.flac");
    ffmpeg(["-f", "lavfi", "-i", "aevalsrc=exprs='0.23*sin(2*PI*1000*t)+0.01*(random(0)-0.5)*3.46':s=48000:d=8", "-ac", "2", "-c:a", "flac", src]);
    const sub = path.join(dir, "a");
    mkdirSync(sub);
    const w = { sourceId: "S", inSec: 1, outSec: 7 };
    // The chain with the afftdn denoiser: deep-filter treats a steady tone as noise (spike S4), so it has its own test below.
    const AFFTDN = { bin: null, attenFlag: "--atten-lim-db" };
    const plan = planVoice({ preset: VOICE_PRESETS["divine-union"], noisy: false, musicLikely: false, deepFilter: AFFTDN });
    const r = await tierA(media, src, w, plan, sub, { deepFilter: AFFTDN });
    const before = await media.pcmAll(r.original, { rate: 48000 });
    const after = await media.pcmAll(r.enhanced, { rate: 48000 });
    // The right length: 6 s at 48 kHz.
    expect(Math.abs(after.length - 6 * 48000)).toBeLessThan(48 * 25);
    const toneBefore = bandDb(before, 990, 1010);
    const toneAfter = bandDb(after, 990, 1010);
    expect(Math.abs(toneAfter - toneBefore)).toBeLessThan(1);
    const noiseBefore = bandDb(before, 6000, 9000);
    const noiseAfter = bandDb(after, 6000, 9000);
    expect(noiseBefore - noiseAfter).toBeGreaterThan(6);
    expect(r.denoiser).toBe("afftdn");
  });

  test.skipIf(!deepFilterFrom().bin)("deep-filter never takes more than its cap: a 12 dB cap removes at most about 12 dB of anything", { timeout: 180_000 }, async () => {
    const df = deepFilterFrom();
    const src = path.join(dir, "capped.flac");
    // A steady tone over noise: deep-filter calls the tone noise too, so this is the worst case for the cap.
    ffmpeg(["-f", "lavfi", "-i", "aevalsrc=exprs='0.23*sin(2*PI*220*t)+0.03*(random(0)-0.5)*3.46':s=48000:d=8", "-ac", "2", "-c:a", "flac", src]);
    const sub = path.join(dir, "df");
    mkdirSync(sub);
    const plan = planVoice({ preset: VOICE_PRESETS["divine-union"], noisy: false, musicLikely: false, deepFilter: df });
    expect(plan).toMatchObject({ denoiser: "deep-filter", capDb: 12 });
    const r = await tierA(media, src, { sourceId: "S", inSec: 1, outSec: 7 }, plan, sub, { deepFilter: df });
    expect(r.denoiser).toBe("deep-filter");
    const before = await media.pcmAll(r.original, { rate: 48000 });
    const after = await media.pcmAll(r.enhanced, { rate: 48000 });
    const db = (x: Float32Array) => 10 * Math.log10(x.reduce((acc, v) => acc + v * v, 0) / x.length);
    // The cap, plus the chain's own EQ and compression (a few dB either way).
    expect(db(before) - db(after)).toBeLessThan(12 + 4);
  });

  test("a music-likely window gets no denoiser", () => {
    expect(planVoice({ preset: VOICE_PRESETS["regen-civics"], noisy: true, musicLikely: true, deepFilter: { bin: "/x", attenFlag: "--atten-lim" } })).toMatchObject({ denoiser: "none", capDb: 18, ambience: 0.15 });
  });

  test("picture windows: the right length and size; shaky under the crop limit is stabilized, over it is refused", { timeout: 300_000 }, async () => {
    // A still scene (testsrc2's own picture moves, which would read as camera motion), shot
    // handheld: a small jitter (well under a 10% crop), then a wild sway.
    const still = path.join(dir, "still.png");
    ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1920x1080:d=1", "-frames:v", "1", still]);
    const steadyish = path.join(dir, "jitter.mp4");
    ffmpeg(["-loop", "1", "-framerate", "30", "-t", "4", "-i", still, "-vf", "crop=1728:972:96+18*sin(t*23):54+12*cos(t*29),scale=1280:720,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", steadyish]);
    const wild = path.join(dir, "wild.mp4");
    ffmpeg(["-loop", "1", "-framerate", "30", "-t", "4", "-i", still, "-vf", "crop=1280:720:320+300*sin(t*3):180+170*cos(t*2.3),scale=1280:720,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", wild]);
    const filters = await media.filters();
    for (const [name, file, expectApply] of [["jitter", steadyish, true], ["wild", wild, false]] as const) {
      const sub = path.join(dir, `p-${name}`);
      mkdirSync(sub);
      const n = await normalizeMedia(media, file, sub);
      const sig = await analyzeMedia(media, { sourceId: name, proxy: n.proxy, audio: n.audio, durationSec: n.probe.durationSec, words: null });
      const w = { sourceId: name, inSec: 0.5, outSec: 3.5 };
      const plan = planPicture({ probe: n.probe, window: w, shots: sig.shots, motion: sig.motion, match: null, filters, params: PIC });
      if (expectApply) {
        expect(plan.stabilize).toMatchObject({ apply: true, reason: "shaky" });
      } else {
        expect(plan.stabilize).toMatchObject({ apply: false, reason: "crop_over_limit" });
        expect(plan.stabilize.crop).toBeGreaterThan(0.1);
        expect(plan.flags).toContain("stabilize_refused_crop");
      }
      const out = path.join(sub, "window.mp4");
      const before = path.join(sub, "before.mp4");
      await enhancePictureMedia(media, file, n.probe, plan, PIC, { after: out, before }, sub);
      // The before for the review room: the same size and rate as the after.
      const b = mediaInfo(before);
      expect([b.width, b.height, b.frameRate]).toEqual([1920, 1080, "30/1"]);
      const info = mediaInfo(out);
      expect(Math.abs(info.videoSec - 3)).toBeLessThan(0.1);
      expect([info.width, info.height]).toEqual([1920, 1080]);
      expect(info.frameRate).toBe("30/1");
      expect(info.transfer).toBe("bt709");
    }
  });
});

describe.skipIf(!tools.ffmpeg)("remote results are conformed (review fix)", () => {
  test("a result within a frame of the window becomes 48 kHz stereo FLAC; one a few frames off is refused", async () => {
    const blobs = new MemoryBlobStore();
    const make = (name: string, seconds: number) => {
      const f = path.join(dir, name);
      ffmpeg(["-f", "lavfi", "-i", `sine=f=300:sample_rate=44100:d=${seconds}`, "-ac", "1", f]);
      return f;
    };
    const w = { id: "W1", orderId: "O", sourceId: "S", inSec: 10, outSec: 40 } as unknown as WindowRow;
    const { readFileSync } = await import("node:fs");
    await blobs.put("providers/regen-civics/CALL1/0.wav", readFileSync(make("ok.wav", 30.01)), "audio/wav");
    await blobs.put("providers/regen-civics/CALL2/0.wav", readFileSync(make("short.wav", 29.8)), "audio/wav");
    const key = await conformAudio({ blobs, tools: media }, w, "providers/regen-civics/CALL1/0.wav", 30, "B");
    expect(key).toMatch(/^enhanced\/O\/S\/10\.000-40\.000-b-CALL1\.flac$/);
    const out = path.join(dir, "conformed.flac");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(out, await blobs.get(key!));
    const info = await media.audioInfo(out);
    expect(info).toMatchObject({ sampleRate: 48000, channels: 2 });
    expect(await conformAudio({ blobs, tools: media }, w, "providers/regen-civics/CALL2/0.wav", 30, "B")).toBeNull();
  });
});

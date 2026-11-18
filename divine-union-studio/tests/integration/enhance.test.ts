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
import { planPicture, enhancePictureMedia, type PictureParams } from "../../stations/13-enhance/picture.ts";
import { DEFAULT_RECIPES, VOICE_PRESETS } from "../../stations/13-enhance/recipes.ts";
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

const PIC = DEFAULT_RECIPES["enhance.picture"].params as unknown as PictureParams;

describe.skipIf(!tools.ffmpeg)("enhance", () => {
  test("tier A keeps a voice-level tone within 1 dB and cuts the noise around it", { timeout: 180_000 }, async () => {
    // A 1 kHz tone at about -13.5 dBFS RMS (measured: where this chain's compression and makeup gain
    // cancel, with the knee and the EQ skirts), over white noise at -40 dBFS.
    const src = path.join(dir, "noisy.flac");
    ffmpeg(["-f", "lavfi", "-i", "aevalsrc=exprs='0.3*sin(2*PI*1000*t)+0.01*(random(0)-0.5)*3.46':s=48000:d=8", "-ac", "2", "-c:a", "flac", src]);
    const sub = path.join(dir, "a");
    mkdirSync(sub);
    const w = { sourceId: "S", inSec: 1, outSec: 7 };
    const plan = planVoice({ preset: VOICE_PRESETS.rye, noisy: false, musicLikely: false, deepFilter: deepFilterFrom() });
    const r = await tierA(media, src, w, plan, sub, { deepFilter: deepFilterFrom() });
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
    expect(["deep-filter", "afftdn"]).toContain(r.denoiser);
  });

  test("a music-likely window gets no denoiser", () => {
    expect(planVoice({ preset: VOICE_PRESETS.seeds, noisy: true, musicLikely: true, deepFilter: { bin: "/x", attenFlag: "--atten-lim" } })).toMatchObject({ denoiser: "none", capDb: 18, ambience: 0.15 });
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
      await enhancePictureMedia(media, file, plan, PIC, out, sub);
      const info = mediaInfo(out);
      expect(Math.abs(info.videoSec - 3)).toBeLessThan(0.1);
      expect([info.width, info.height]).toEqual([1920, 1080]);
      expect(info.frameRate).toBe("30/1");
      expect(info.transfer).toBe("bt709");
    }
  });
});

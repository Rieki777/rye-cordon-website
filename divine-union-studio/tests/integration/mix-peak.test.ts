// QA M7 (fix-flow, 2026-11-19): the long-form's true peak overshot QC's
// ceiling (-0.8 dBTP against -1.0) after loudnorm's linear pass and the AAC
// encode. The master now ends on a true-peak limiter (oversampled, with a
// margin under the profile's ceiling), so QC's loudness and true-peak checks
// pass on their own, after the encode. Real ffmpeg on generated audio.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { TRUE_PEAK_CEILING_DB } from "../../stations/15-qc/detectors.ts";
import { RATE, measureLoudness, mixAudio, mixGraph } from "../../stations/14-render/mix.ts";
import { mix, noise, speechLike } from "../helpers/signals.ts";
import { mediaTools } from "./media.ts";

const has = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "mix-peak-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

function wav(file: string, samples: Float32Array): void {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

/** Speech with hard transients: claps and plosives a phone records near the mic, far above the voice's level. */
function peaky(seconds: number): Float32Array {
  const x = mix(speechLike(seconds, RATE, 71, 0.12).samples, noise(seconds * RATE, 0.004, 72));
  for (let t = 1.3; t < seconds - 0.1; t += 2.7) {
    const at = Math.round(t * RATE);
    // A clap: a few ms of full-scale alternating samples, the kind that makes intersample peaks.
    for (let k = 0; k < 96; k++) x[at + k] = (k % 2 ? -0.98 : 0.98) * Math.exp(-k / 40);
  }
  return x;
}

describe.skipIf(!has.ffmpeg)("the master's true peak (M7)", () => {
  test("the graph ends on an oversampled limiter under the profile's ceiling (5.1 filters)", () => {
    const g = mixGraph([{ id: "g1", spans: [{ input: "x.wav", seek: 0, dur: 1 }], samples: RATE, fadeMs: 20 }], {
      gains: [0],
      target: { lufs: -14, truePeakDb: -1.5 },
      measured: { input_i: -20, input_tp: -3, input_lra: 5, input_thresh: -30, target_offset: 0 } as never,
      measure: false,
    });
    expect(g.graph).toMatch(/loudnorm=[^,]*linear=true,aresample=192000,alimiter=limit=-2\.0dB:level=disabled[^,]*,aresample=48000/);
  });

  test("after loudnorm and the AAC encode, QC's loudness and true-peak checks pass on their own", { timeout: 120_000 }, async () => {
    const tools = new MediaTools();
    const src = path.join(dir, "peaky.wav");
    const seconds = 40;
    wav(src, peaky(seconds));
    const target = { lufs: -14, truePeakDb: -1.5 };
    const out = path.join(dir, "master.wav");
    await mixAudio(tools, [{ id: "g1", spans: [{ input: src, seek: 0, dur: seconds }], samples: seconds * RATE, fadeMs: 20 }], target, out);
    // The encode the renderer does (stations/14-render/assemble.ts): AAC at 48 kHz stereo.
    const m4a = path.join(dir, "master.m4a");
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", out, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", m4a], { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    const l = await measureLoudness(tools, m4a, target);
    expect(l).not.toBeNull();
    expect(l!.tp, `true peak ${l!.tp} dBTP`).toBeLessThanOrEqual(TRUE_PEAK_CEILING_DB);
    expect(Math.abs(l!.i - target.lufs), `integrated ${l!.i} LUFS`).toBeLessThanOrEqual(1);
  });
});

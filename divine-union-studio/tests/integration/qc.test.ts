// Technical QC on real ffmpeg (WP 1.8): generated files with a black gap, a
// freeze, a loudness miss, a 120 ms A/V offset and a frozen first frame are
// each caught; a clean file passes; a 1 s deadpan hold passes, and so does a
// 4 s hold with small motion. Skips without ffmpeg.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { NoFaceDetector } from "../../stations/09-normalize/faces.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import type { QcProfile } from "../../stations/15-qc/detectors.ts";
import { parseEbur128 } from "../../stations/15-qc/detectors.ts";
import { technicalQc, type TechnicalInput } from "../../stations/15-qc/technical.ts";
import { mediaTools } from "./media.ts";

const tools = mediaTools();
const W = 180;
const H = 320;
const TARGET_LUFS = -20;
const PROFILE: QcProfile = {
  width: W,
  height: H,
  fps: { min: 24, max: 60 },
  durationSec: { min: 1, max: 60 },
  maxBytes: 50 * 1024 ** 2,
  lufs: TARGET_LUFS,
  truePeakDb: -1.5,
  container: "mp4",
  videoCodec: "h264",
  audioCodec: "aac",
};

let dir = "";
const f = (name: string) => path.join(dir, name);

function ffmpeg(args: string[]): string {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw new Error(`ffmpeg failed making a QC fixture:\n${(r.stderr ?? "").slice(-2000)}`);
  return r.stderr ?? "";
}

/** A moving picture with grain on every frame, so only a held frame is a still. */
const moving = (sec: number, n = 0) => `testsrc2=s=${W}x${H}:r=30:d=${sec},geq=lum='lum(X,Y)+${n}':cb='cb(X,Y)':cr='cr(X,Y)',noise=alls=14:allf=t`;
/** One frame held for sec seconds. */
const held = (sec: number, grain = 0) => `testsrc2=s=${W}x${H}:r=30:d=0.03,tpad=stop_mode=clone:stop_duration=${sec}${grain ? `,noise=alls=${grain}:allf=t` : ""},trim=duration=${sec}`;
const black = (sec: number) => `color=black:s=${W}x${H}:r=30:d=${sec}`;
const VIDEO_OUT = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", "30"];
const AUDIO_OUT = ["-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "1", "-movflags", "+faststart", "-shortest"];

/** Pictures in order, joined, over the reference sound (after an audio filter). */
function make(name: string, parts: string[], audio = "anull"): string {
  const inputs = parts.flatMap((p) => ["-f", "lavfi", "-i", p]);
  const v = parts.map((_, i) => `[${i}:v]setsar=1,format=yuv420p[v${i}]`).join(";");
  const graph = `${v};${parts.map((_, i) => `[v${i}]`).join("")}concat=n=${parts.length}:v=1:a=0[v];[${parts.length}:a]${audio}[a]`;
  ffmpeg([...inputs, "-i", f("ref.wav"), "-filter_complex", graph, "-map", "[v]", "-map", "[a]", ...VIDEO_OUT, ...AUDIO_OUT, f(name)]);
  return f(name);
}

const base = (file: string, over: Partial<TechnicalInput> = {}): TechnicalInput => ({
  file,
  lane: "divine-union",
  profile: PROFILE,
  segments: [{ id: "g1", start: 0, end: 6 }],
  protected: [],
  layout: null,
  speech: [],
  fills: [],
  references: [{ segment: "g1", outAt: 1, file: f("ref.wav"), at: 1, span: 3 }],
  ...over,
});

const run = (input: TechnicalInput) => technicalQc({ tools: new MediaTools(), faces: new NoFaceDetector() }, input);
const codes = (r: Awaited<ReturnType<typeof run>>) => r.issues.map((i) => i.code);

beforeAll(() => {
  if (!tools.ffmpeg) return;
  dir = mkdtempSync(path.join(tmpdir(), "qc-"));
  // The reference sound: white-noise bursts (0.8 s on, 0.2 off), set to -20 LUFS.
  const raw = f("raw.wav");
  ffmpeg(["-f", "lavfi", "-i", "anoisesrc=color=white:amplitude=0.2:seed=7:d=10:r=48000", "-af", "volume='if(lt(mod(t,1),0.8),1,0)':eval=frame", "-ac", "1", raw]);
  const measured = parseEbur128(ffmpeg(["-i", raw, "-af", "ebur128=peak=true", "-f", "null", "-"]))!;
  ffmpeg(["-i", raw, "-af", `volume=${(TARGET_LUFS - measured.i).toFixed(2)}dB`, "-ac", "1", f("ref.wav")]);
}, 300_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(!tools.ffmpeg)("technical QC on real files", () => {
  test("a clean file passes, with its loudness and a zero offset measured", async () => {
    const r = await run(base(make("clean.mp4", [moving(6)])));
    expect(r.issues.filter((i) => i.fail)).toEqual([]);
    expect(r.pass).toBe(true);
    expect(Math.abs((r.metrics.loudness as { i: number }).i - TARGET_LUFS)).toBeLessThan(1);
    expect(Math.abs(r.metrics.av_offset_ms as number)).toBeLessThan(15);
    expect(r.metrics).toMatchObject({ width: W, height: H, video_codec: "h264", audio_codec: "aac", face_model: "none" });
  });

  test("a black gap of 1 s is caught", async () => {
    const r = await run(base(make("black.mp4", [moving(2), black(1), moving(3, 20)])));
    expect(r.pass).toBe(false);
    expect(r.issues.find((i) => i.code === "black")).toMatchObject({ fail: true, class: "rye", at: expect.closeTo(2, 1) });
  });

  test("a 4 s freeze is caught", async () => {
    const r = await run(base(make("freeze.mp4", [moving(1), held(4), moving(1, 20)])));
    expect(r.issues.find((i) => i.code === "freeze")).toMatchObject({ fail: true, at: expect.closeTo(1, 0) });
  });

  test("a loudness miss is caught, auto-fixable with its gain", async () => {
    const r = await run(base(make("quiet.mp4", [moving(6)], "volume=-8dB")));
    const miss = r.issues.find((i) => i.code === "loudness");
    expect(miss).toMatchObject({ fail: true, class: "auto" });
    expect(miss!.data!.gain_db as number).toBeGreaterThan(7);
    expect(miss!.data!.gain_db as number).toBeLessThan(10);
  });

  test("a 120 ms A/V offset is caught and measured", async () => {
    const r = await run(base(make("late.mp4", [moving(6)], "adelay=120")));
    const av = r.issues.find((i) => i.code === "av_offset");
    expect(av).toMatchObject({ fail: true, class: "auto" });
    expect(av!.data!.offset_ms as number).toBeGreaterThan(105);
    expect(av!.data!.offset_ms as number).toBeLessThan(135);
  });

  test("W10: a clip that opens on a frozen frame is flagged, and still passes", async () => {
    const file = make("frozen-start.mp4", [moving(2), `${held(0.2)}`, moving(3.8, 20)]);
    const r = await run(base(file, { segments: [{ id: "g1", start: 0, end: 2 }, { id: "g2", start: 2, end: 6 }] }));
    expect(r.issues.find((i) => i.code === "frozen_first_frame")).toMatchObject({ fail: false, at: 2, message: expect.stringContaining("clip g2") });
    expect(r.issues.filter((i) => i.code === "frozen_first_frame").length).toBe(1);
  });

  test("a 1 s deadpan hold (still picture, silent) passes; so does a 4 s hold with small motion", async () => {
    const hold = await run(base(make("hold.mp4", [moving(2), held(1), moving(3, 20)], "volume='if(between(t,2,3),0,1)':eval=frame")));
    expect(hold.issues.filter((i) => i.fail)).toEqual([]);
    const breathing = await run(base(make("breathing.mp4", [moving(1), held(4, 4), moving(1, 20)])));
    expect(codes(breathing)).not.toContain("freeze");
    expect(breathing.issues.filter((i) => i.fail)).toEqual([]);
  });

  test("dead air past the lane's maximum fails; the same silence as a protected pause passes", async () => {
    const file = make("pause.mp4", [moving(6)], "volume='if(between(t,2,4.2),0,1)':eval=frame");
    expect(codes(await run(base(file)))).toContain("dead_air");
    const protectedPause = await run(base(file, { protected: [{ start: 2, end: 4.2 }] }));
    expect(codes(protectedPause)).not.toContain("dead_air");
    // The same silence under the end card is the card holding, not dead air.
    const layout = { width: W, height: H, safe: { x: 0, y: 0, w: W, h: H }, items: [{ id: "e1", kind: "end_card", text: "Now booking.", start: 2, end: 4.4, box: { x: 20, y: 100, w: 140, h: 60 } }] };
    expect(codes(await run(base(file, { layout })))).not.toContain("dead_air");
  });
});

// WP 1.3: analyze on real ffmpeg. A source with a hard cut between two
// pictures, the first half handheld (jittered crop) and the second on a
// tripod, under the tone "speech" the other tests use: loudness every 100 ms,
// the silences, the cut, two shots with the shaky one scoring higher, and
// voice scores from the word times.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { analyzeMedia } from "../../stations/09-normalize/analyze.ts";
import { normalizeMedia } from "../../stations/09-normalize/normalize.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { makeSource, mediaTools, speech } from "./media.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "analyze-it-"));
const media = new MediaTools();
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }));

function ffmpeg(args: string[]): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
}

describe.skipIf(!tools.ffmpeg)("analyze", () => {
  test("loudness, silences, the cut, shots with shake, voice scores", { timeout: 180_000 }, async () => {
    const voice = makeSource(path.join(dir, "voice.mp4"), { width: 640, height: 360, seconds: 8, speech: { from: 1, to: 7.5 } });
    // 4 s handheld (a crop that jitters), then a cut to a steady, different picture.
    const picture = path.join(dir, "picture.mp4");
    ffmpeg([
      "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=4",
      "-f", "lavfi", "-i", "smptehdbars=s=960x540:r=30:d=4",
      "-i", voice,
      "-filter_complex",
      "[0:v]crop=960:540:160+60*sin(t*19)+30*sin(t*31):90+40*cos(t*23),setsar=1[a];[1:v]setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]",
      "-map", "[v]", "-map", "2:a:0", "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", "-c:a", "aac", "-shortest", picture,
    ]);
    const sub = path.join(dir, "n");
    mkdirSync(sub);
    const n = await normalizeMedia(media, picture, sub);
    const words = speech(1, 7.5).map((w) => ({ start: w.start, end: w.end }));
    const s = await analyzeMedia(media, { sourceId: "S1", proxy: n.proxy, audio: n.audio, durationSec: n.probe.durationSec, words });
    expect(s.loudness.momentary.length).toBeGreaterThan(70);
    expect(s.loudness.integratedLufs).not.toBeNull();
    // The first second is quiet.
    expect(s.silences[0]?.start ?? 9).toBeLessThan(0.1);
    expect(s.silences[0]?.end ?? 0).toBeGreaterThan(0.8);
    expect(s.scenes.some((t) => Math.abs(t - 4) < 0.2)).toBe(true);
    expect(s.shots).toHaveLength(2);
    const [handheld, tripod] = s.shots;
    expect(handheld!.shake ?? 0).toBeGreaterThan((tripod!.shake ?? 0) + 0.005);
    expect(s.voice.speechSec).toBeGreaterThan(2);
    expect(s.voice.snrDb).toBeGreaterThan(20);
    expect(s.voiceTier).toBe("A");
    expect(s.faceDetector).toBe("none");
  });
});

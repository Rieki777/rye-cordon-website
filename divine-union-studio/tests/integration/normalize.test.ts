// WP 1.3: normalize on real ffmpeg, the spike S2 fixture matrix. HEVC 10-bit
// HLG and PQ, variable frame rate, rotated 90 and 270, 4K60, mono and 5.1
// sources all come out as an SDR BT.709, constant 30 fps, 540p proxy with a
// keyframe every second, a 48 kHz stereo FLAC of the right length, 12 stills
// and a contact sheet. Each source is read through a local server that
// answers Range requests the way R2 serves a presigned link, and a late
// window read through it touches only a small part of the file. Runs on the
// image's own ffmpeg in the Docker verify stage.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { normalizeMedia, stillTimes } from "../../stations/09-normalize/normalize.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { makeSource, mediaInfo, mediaTools, type SourceSpec } from "./media.ts";
import { rangeServer, type RangeServer } from "./range-server.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "normalize-it-"));
const media = new MediaTools();
let server: RangeServer;

beforeAll(async () => {
  server = await rangeServer(dir);
});
afterAll(async () => {
  await server?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

const speech = { from: 0.3, to: 3.6 };

type Case = { name: string; spec: SourceSpec; x265?: boolean; vfr?: boolean; fullRange?: boolean; display: [number, number] };

/** The proxy's luma range over a few frames (signalstats YMIN, YMAX). */
function lumaRange(file: string): { min: number; max: number } {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-i", file, "-vf", "signalstats,metadata=mode=print", "-an", "-frames:v", "10", "-f", "null", "-"], { encoding: "utf8" });
  const mins = [...r.stderr.matchAll(/lavfi\.signalstats\.YMIN=(\d+)/g)].map((m) => Number(m[1]));
  const maxs = [...r.stderr.matchAll(/lavfi\.signalstats\.YMAX=(\d+)/g)].map((m) => Number(m[1]));
  return { min: Math.min(...mins), max: Math.max(...maxs) };
}
const CASES: Case[] = [
  { name: "hlg", spec: { width: 1920, height: 1080, seconds: 4, speech, hdr: "hlg" }, x265: true, display: [960, 540] },
  { name: "pq", spec: { width: 1920, height: 1080, seconds: 4, speech, hdr: "pq" }, x265: true, display: [960, 540] },
  { name: "vfr", spec: { width: 1280, height: 720, seconds: 4, speech }, vfr: true, display: [960, 540] },
  { name: "rot90", spec: { width: 1080, height: 1920, seconds: 4, speech, rotate: 90 }, display: [540, 960] },
  { name: "rot270", spec: { width: 1080, height: 1920, seconds: 4, speech, rotate: 270 }, display: [540, 960] },
  { name: "4k60", spec: { width: 3840, height: 2160, seconds: 3, speech: { from: 0.3, to: 2.6 }, fps: 60 }, display: [960, 540] },
  { name: "mono", spec: { width: 1280, height: 720, seconds: 4, speech, audio: "mono" }, display: [960, 540] },
  { name: "5.1", spec: { width: 1280, height: 720, seconds: 4, speech, audio: "5.1" }, display: [960, 540] },
  { name: "silent", spec: { width: 640, height: 360, seconds: 3, audio: "none" }, display: [640, 360] },
  // Review fixes: BT.2020 with no transfer tag still tone-maps; full range is converted, not relabeled.
  { name: "bt2020-untagged", spec: { width: 1920, height: 1080, seconds: 3, speech: { from: 0.3, to: 2.6 }, hdr: "untagged" }, x265: true, display: [960, 540] },
  { name: "yuvj420p", spec: { width: 1280, height: 720, seconds: 3, speech: { from: 0.3, to: 2.6 }, fullRange: true }, display: [960, 540], fullRange: true },
];

/** Re-times a constant-rate file's frames unevenly, so it reads back as variable frame rate. */
function makeVfr(cfr: string, out: string): void {
  const base = ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", cfr, "-vf", "setpts=(N/30+0.008*mod(N\\,4))/TB", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "copy"];
  let r = spawnSync("ffmpeg", [...base, "-fps_mode", "passthrough", out], { encoding: "utf8" });
  if (r.status !== 0) r = spawnSync("ffmpeg", [...base, "-vsync", "passthrough", out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`could not make the VFR fixture:\n${r.stderr}`);
}

function keyframeTimes(file: string): number[] {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-show_entries", "frame=pts_time", "-of", "csv=p=0", file], { encoding: "utf8" });
  return r.stdout
    .split(/\r?\n/)
    .map((l) => Number.parseFloat(l))
    .filter(Number.isFinite);
}

function imageSize(file: string): [number, number] {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [w, h] = r.stdout.trim().split(",").map(Number);
  return [w ?? 0, h ?? 0];
}

describe.skipIf(!tools.ffmpeg)("normalize: the fixture matrix", () => {
  for (const c of CASES) {
    test.skipIf(c.x265 && !tools.x265)(`${c.name}: SDR BT.709 CFR 30 proxy, stereo 48 kHz FLAC, stills`, { timeout: 180_000 }, async () => {
      const sub = path.join(dir, c.name);
      mkdirSync(sub, { recursive: true });
      let file = makeSource(path.join(dir, `${c.name}.mp4`), c.spec);
      if (c.vfr) {
        const vfr = path.join(dir, `${c.name}-vfr.mp4`);
        makeVfr(file, vfr);
        file = vfr;
      }
      const probe = await media.probe(file);
      if (c.fullRange) expect(probe.range).toBe("pc");
      if (c.spec.hdr === "untagged") expect([probe.transfer, probe.hdr]).toEqual([null, "hlg"]);
      if (c.vfr) expect(probe.vfr).toBe(true);
      if (c.spec.hdr) expect(probe.hdr).toBe(c.spec.hdr === "pq" || c.spec.hdr === true ? "pq" : "hlg");
      const out = await normalizeMedia(media, server.url(file), sub);
      expect(out.flags).not.toContain("hdr_untonemapped");
      const proxy = mediaInfo(out.proxy);
      expect([proxy.width, proxy.height]).toEqual(c.display);
      expect(proxy.rotation).toBe(0);
      expect(proxy.videoCodec).toBe("h264");
      expect(proxy.pixFmt).toBe("yuv420p");
      expect(proxy.frameRate).toBe("30/1");
      expect(proxy.transfer).toBe("bt709");
      expect(proxy.primaries).toBe("bt709");
      // Limited range for real: the source's 0 and 255 land near 16 and 235 (a relabel would leave 0 and 255).
      if (c.fullRange) {
        const y = lumaRange(out.proxy);
        expect(y.min).toBeGreaterThanOrEqual(12);
        expect(y.min).toBeLessThanOrEqual(20);
        expect(y.max).toBeGreaterThanOrEqual(230);
        expect(y.max).toBeLessThanOrEqual(240);
      }
      expect(Math.abs(proxy.formatSec - c.spec.seconds)).toBeLessThan(0.15);
      // A keyframe every second.
      const keys = keyframeTimes(out.proxy);
      expect(keys.length).toBeGreaterThanOrEqual(Math.floor(c.spec.seconds));
      for (let i = 1; i < keys.length; i++) expect((keys[i] as number) - (keys[i - 1] as number)).toBeLessThanOrEqual(1.01);
      const a = audioInfo(out.audio);
      expect(a).toMatchObject({ codec: "flac", sampleRate: 48000, channels: 2 });
      expect(Math.abs(a.seconds - c.spec.seconds)).toBeLessThan(0.1);
      expect(out.stills).toHaveLength(12);
      for (const s of out.stills) expect(statSync(s).size).toBeGreaterThan(500);
      const [cw, ch] = imageSize(out.contact);
      expect(Math.max(cw, ch)).toBeLessThanOrEqual(1568);
      expect(existsSync(out.contact)).toBe(true);
    });
  }

  test("a late two-second window read through the link touches a small part of the file", { timeout: 120_000 }, async () => {
    const file = makeSource(path.join(dir, "long.mp4"), { width: 1280, height: 720, seconds: 40, speech: { from: 0.5, to: 39 } });
    server.reset();
    const samples = await media.pcmAll(server.url(file), { rate: 8000, at: 35, span: 2 });
    expect(samples.length).toBeGreaterThan(15_000);
    expect(server.bytesSent()).toBeLessThan(statSync(file).size / 3);
  });

  // QA M9: G0 needs transcripts, not pictures: the FLAC is handed over before the proxy is made.
  test("the FLAC is handed over as soon as it is made, before the proxy", { timeout: 120_000 }, async () => {
    const file = makeSource(path.join(dir, "early.mp4"), { width: 1280, height: 720, seconds: 6, speech });
    const sub = path.join(dir, "early-out");
    mkdirSync(sub, { recursive: true });
    const seen: { audio: boolean; proxy: boolean; seconds: number }[] = [];
    await normalizeMedia(media, server.url(file), sub, {
      onAudio: async (audio) => void seen.push({ audio: existsSync(audio), proxy: existsSync(path.join(sub, "proxy.mp4")), seconds: audioInfo(audio).seconds }),
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ audio: true, proxy: false });
    expect(Math.abs(seen[0]!.seconds - 6)).toBeLessThan(0.1);
  });

  test("stills sit in the middle of twelve equal parts", () => {
    expect(stillTimes(12, 12)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5]);
  });
});

function audioInfo(file: string): { codec: string; sampleRate: number; channels: number; seconds: number } {
  const r = spawnSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8" });
  const j = JSON.parse(r.stdout) as { streams: { codec_type: string; codec_name: string; sample_rate: string; channels: number }[]; format: { duration: string } };
  const s = j.streams.find((x) => x.codec_type === "audio");
  if (!s) throw new Error(`${file} has no audio`);
  return { codec: s.codec_name, sampleRate: Number(s.sample_rate), channels: s.channels, seconds: Number(j.format.duration) };
}

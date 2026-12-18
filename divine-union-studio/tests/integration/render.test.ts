// FfmpegRenderer on real files: generated sources, real ffmpeg, every output
// checked with ffprobe. The whole file skips when ffmpeg or ffprobe is not on
// PATH; the HDR cases also need libx265 to make their sources. The image's
// verify stage runs this file on the image's own ffmpeg, where nothing may
// skip (pnpm test:integration, DU_REQUIRE_MEDIA_TOOLS=1).
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { Edit, Segment } from "../../shared/contract.ts";
import { FfmpegRenderer, type SourceProbe } from "../../stations/04-cut/ffmpeg.ts";
import { buildSrt, gridSegments, keepSegments, longformInputs, retime, srtCues, totalDuration } from "../../stations/04-cut/plan.ts";
import type { Rendered, ShortRequest, TimedWord } from "../../stations/04-cut/renderer.ts";
import { firstSound, makeSource, mediaInfo, mediaTools, speech, type SourceSpec } from "./media.ts";

const tools = mediaTools();
const SLOW = { timeout: 120_000 };

type Row = { name: string; expected: number; video: number; audio: number; renderMs: number };
const rows: Row[] = [];

describe.skipIf(!tools.ffmpeg)("FfmpegRenderer on real files", () => {
  const renderer = new FfmpegRenderer();
  let dir = "";
  let landscape = "";
  let phone = "";
  let silent = "";
  let long = "";

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "cut-"));
    landscape = makeSource(path.join(dir, "landscape.mp4"), { width: 1280, height: 720, seconds: 20, speech: { from: 0.6, to: 19.5 } });
    phone = makeSource(path.join(dir, "phone.mp4"), { width: 720, height: 1280, seconds: 12, speech: { from: 0.4, to: 11.6 }, audio: "mono", rotate: true });
    silent = makeSource(path.join(dir, "silent.mp4"), { width: 640, height: 360, seconds: 8, audio: "none" });
    long = makeSource(path.join(dir, "long.mp4"), { width: 640, height: 360, seconds: 90, speech: { from: 0.5, to: 89.5 } });
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (rows.length) {
      const table = rows.map(
        (r) =>
          `| ${r.name} | ${r.expected.toFixed(3)} | ${r.video.toFixed(3)} | ${((r.audio - r.video) * 1000).toFixed(1)} ms | ${(r.renderMs / 1000).toFixed(1)} s |`,
      );
      console.log(["| case | expected s | video s | A-V drift | render |", "|---|---|---|---|---|", ...table].join("\n"));
    }
  });

  /** Renders, then checks what every output must be: size, codecs, 30 fps, 48 kHz stereo AAC, duration, drift, BT.709. */
  async function renderAndCheck(
    name: string,
    run: () => Promise<Rendered>,
    expected: number,
    size: { width: number; height: number },
  ): Promise<ReturnType<typeof mediaInfo>> {
    const started = Date.now();
    const r = await run();
    const renderMs = Date.now() - started;
    const info = mediaInfo(r.path);
    rows.push({ name, expected, video: info.videoSec, audio: info.audioSec ?? Number.NaN, renderMs });
    expect(info).toMatchObject({
      ...size,
      videoCodec: "h264",
      pixFmt: "yuv420p",
      frameRate: "30/1",
      audioCodec: "aac",
      sampleRate: 48_000,
      channels: 2,
      primaries: "bt709",
      transfer: "bt709",
      matrix: "bt709",
      rotation: 0,
    });
    expect(Math.abs(info.videoSec - expected)).toBeLessThanOrEqual(0.15);
    expect(Math.abs((info.audioSec ?? 0) - info.videoSec)).toBeLessThanOrEqual(0.1);
    // What the renderer reports is the file as it really is.
    expect(r).toMatchObject({ width: size.width, height: size.height, bytes: statSync(r.path).size });
    expect(r.durationSec).toBeCloseTo(info.formatSec, 3);
    return info;
  }

  const SHORT = { width: 1080, height: 1920 };

  test("a landscape clip: tightened, fit on a blurred copy, karaoke captions and an overlay hook", SLOW, async () => {
    const probe = await renderer.probe(landscape);
    expect(probe).toMatchObject({ width: 1280, height: 720, fps: 30, hasAudio: true, hdr: false });
    expect(probe.durationSec).toBeCloseTo(20, 1);
    const words = speech(0.6, 19.5);
    const edit: Edit = { pace: "tight", keep_pauses: [], framing: "auto", captions: "karaoke", caption_position: "low" };
    const expected = totalDuration(keepSegments(words, 2, 16, edit));
    // The source's long pauses make tight cut something.
    expect(expected).toBeLessThan(13);
    const out = path.join(dir, "landscape-short.mp4");
    let fonts: string[] | undefined;
    await renderAndCheck(
      "landscape, tight, fit, karaoke low, hook",
      async () => {
        const r = await renderer.renderShort({ source: landscape, probe, words, start: 2, end: 16, edit, hook: { line: "Nobody tells you this", mode: "overlay" }, out });
        fonts = r.fonts;
        return r;
      },
      expected,
      SHORT,
    );
    expect(existsSync(`${out}.ass`)).toBe(false);
    // Captions and hook share one font: Inter Bold where it is installed, this machine's stand-in elsewhere.
    expect(fonts).toHaveLength(1);
  });

  test("a phone clip stored turned with mono audio: upright, filling the frame, stereo out, the kept pause intact", SLOW, async () => {
    const probe = await renderer.probe(phone);
    expect(probe).toMatchObject({ width: 720, height: 1280, hasAudio: true });
    const words = speech(0.4, 11.6);
    const i = words.findIndex((w, k) => k > 0 && w.start - (words[k - 1] as { end: number }).end > 0.8);
    const pause: Segment = { start: (words[i - 1] as Segment).end, end: (words[i] as Segment).start };
    const edit: Edit = { pace: "tighter", keep_pauses: [pause], framing: "auto", captions: "plain", caption_position: "high" };
    const segments = keepSegments(words, 0, probe.durationSec, edit);
    expect(segments.some((s) => s.start <= pause.start && s.end >= pause.end)).toBe(true);
    await renderAndCheck(
      "phone turned, mono, tighter, kept pause, plain high",
      () =>
        renderer.renderShort({
          source: phone,
          probe,
          words,
          start: 0,
          end: 30, // past the end: the window stops where the recording does
          edit,
          hook: { line: "My first job interview", mode: "overlay" },
          out: path.join(dir, "phone-short.mp4"),
        }),
      totalDuration(segments),
      SHORT,
    );
  });

  test("a source with no audio gets a silent AAC track; no words means one segment and no captions", SLOW, async () => {
    const probe = await renderer.probe(silent);
    expect(probe.hasAudio).toBe(false);
    const edit: Edit = { pace: "tighter", keep_pauses: [], framing: "center", captions: "karaoke", caption_position: "low" };
    let fonts: string[] | undefined;
    await renderAndCheck(
      "silent source, no words, center",
      async () => {
        const r = await renderer.renderShort({ source: silent, probe, words: [], start: 1, end: 7, edit, hook: { line: "Hook", mode: "spoken" }, out: path.join(dir, "silent-short.mp4") });
        fonts = r.fonts;
        return r;
      },
      6,
      SHORT,
    );
    // Nothing to draw, so no font was needed.
    expect(fonts).toEqual([]);
  });

  test.skipIf(!tools.x265)("an HDR source (10-bit HEVC, PQ, BT.2020) is tone-mapped to BT.709", SLOW, async () => {
    const hdr = makeSource(path.join(dir, "hdr.mp4"), { width: 1280, height: 720, seconds: 6, speech: { from: 0.5, to: 5.6 }, hdr: true });
    const probe = await renderer.probe(hdr);
    expect(probe).toMatchObject({ width: 1280, height: 720, hdr: true });
    const edit: Edit = { pace: "natural", keep_pauses: [], framing: "auto", captions: "karaoke", caption_position: "center" };
    await renderAndCheck(
      "HDR PQ 10-bit HEVC, fit, karaoke center",
      () => renderer.renderShort({ source: hdr, probe, words: speech(0.5, 5.6), start: 0.5, end: 5.5, edit, hook: { line: "Hook", mode: "spoken" }, out: path.join(dir, "hdr-short.mp4") }),
      5,
      SHORT,
    );
  });

  test("the long-form: 4 far-apart segments of a 90 s recording, 1920x1080, with an SRT on its timeline", SLOW, async () => {
    const probe = await renderer.probe(long);
    const words = speech(0.5, 89.5);
    const segments = [
      { start: 3.1, end: 9.0 },
      { start: 30.2, end: 36.05 },
      { start: 55.0, end: 61.3 },
      { start: 80.4, end: 86.1 },
    ];
    const played = longformInputs(gridSegments(segments, probe.durationSec)).flatMap((g) => g.segments);
    const out = path.join(dir, "longform.mp4");
    const srtOut = path.join(dir, "longform.srt");
    let srtPath = "";
    const info = await renderAndCheck(
      "long-form, 4 segments of a 90 s source",
      async () => {
        const r = await renderer.renderLongform({ source: long, probe, words, segments, out, srtOut });
        srtPath = r.srtPath;
        return r;
      },
      totalDuration(played),
      { width: 1920, height: 1080 },
    );
    expect(srtPath).toBe(srtOut);
    const srt = readFileSync(srtOut, "utf8");
    const retimed = retime(words, played);
    expect(srt).toBe(buildSrt(retimed));
    // Every cue: numbered in order, starting when its first word is heard on the long-form's timeline.
    const cues = [...srt.matchAll(/^(\d+)\n(\d\d):(\d\d):(\d\d),(\d{3}) --> (\d\d):(\d\d):(\d\d),(\d{3})\n(.+)$/gm)];
    const expectedCues = srtCues(retimed);
    expect(cues).toHaveLength(expectedCues.length);
    expect(cues.length).toBeGreaterThan(8);
    const sec = (h?: string, m?: string, s?: string, ms?: string): number => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms) / 1000;
    cues.forEach((c, k) => {
      expect(Number(c[1])).toBe(k + 1);
      const start = sec(c[2], c[3], c[4], c[5]);
      const end = sec(c[6], c[7], c[8], c[9]);
      expect(start).toBeCloseTo((expectedCues[k]?.[0] as { start: number }).start, 3);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(info.videoSec + 0.5);
    });
  });

  test("aborting kills ffmpeg, rejects, and leaves no files", SLOW, async () => {
    const probe = await renderer.probe(landscape);
    const controller = new AbortController();
    const out = path.join(dir, "aborted.mp4");
    const req: ShortRequest = {
      source: landscape,
      probe,
      words: speech(0.6, 19.5),
      start: 0,
      end: 19,
      edit: { pace: "tight", keep_pauses: [], framing: "fit", captions: "karaoke", caption_position: "low" },
      hook: { line: "Hook", mode: "overlay" },
      out,
      signal: controller.signal,
    };
    const started = Date.now();
    const render = renderer.renderShort(req);
    setTimeout(() => controller.abort(), 300);
    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(existsSync(out)).toBe(false);
    expect(existsSync(`${out}.ass`)).toBe(false);
  });

  test("a render past its limit is killed, and its error says so", SLOW, async () => {
    const quick = new FfmpegRenderer({ shortTimeoutMs: 500 });
    const probe = await quick.probe(landscape);
    const out = path.join(dir, "late.mp4");
    const edit: Edit = { pace: "natural", keep_pauses: [], framing: "fit", captions: "none", caption_position: "low" };
    const render = quick.renderShort({ source: landscape, probe, words: [], start: 0, end: 19, edit, hook: { line: "", mode: "spoken" }, out });
    await expect(render).rejects.toThrow(/ran past the 0\.5-second limit and was killed/);
    expect(existsSync(out)).toBe(false);
  });

  test("a file that isn't a video fails with ffprobe's own words", SLOW, async () => {
    const bad = path.join(dir, "not-a-video.mp4");
    writeFileSync(bad, "this is not a video");
    await expect(renderer.probe(bad)).rejects.toThrow(/ffprobe(\.exe)? exited with code 1\n.*Invalid data found/s);
  });

  // What phones hand over. Each source goes through a short and the long-form,
  // and each is checked where it could go wrong: the sound must start at the
  // first word (1 s in), which a wrong track, a wrong channel or lost sync
  // would move.
  const PHONE_SPEECH = { from: 1, to: 5.6 };
  type PhoneCase = { name: string; file: string; spec: SourceSpec; probe: Partial<SourceProbe>; x265?: boolean };
  const phones: PhoneCase[] = [
    {
      name: "an iPhone MOV (10-bit HLG HEVC stored turned, AAC at 44.1 kHz, a silent four-channel second track, a timecode track)",
      file: "iphone.mov",
      spec: { width: 720, height: 1280, seconds: 6, speech: PHONE_SPEECH, rotate: true, hdr: "hlg", phoneTracks: true },
      probe: { width: 720, height: 1280, hdr: true, videoCodec: "hevc", transfer: "arib-std-b67", audioCodec: "aac", channels: 2, channelLayout: "stereo" },
      x265: true,
    },
    {
      name: "four AAC channels in a layout ffmpeg can't place",
      file: "four.mp4",
      spec: { width: 1280, height: 720, seconds: 6, speech: PHONE_SPEECH, audio: "4ch" },
      probe: { videoCodec: "h264", audioCodec: "aac", channels: 4, channelLayout: null },
    },
    {
      name: "mono AAC",
      file: "mono.mp4",
      spec: { width: 720, height: 1280, seconds: 6, speech: PHONE_SPEECH, audio: "mono" },
      probe: { audioCodec: "aac", channels: 1, channelLayout: "mono" },
    },
    {
      name: "audio that starts 0.7 s after the picture",
      file: "late.mp4",
      spec: { width: 1280, height: 720, seconds: 6, speech: PHONE_SPEECH, audioDelay: 0.7 },
      probe: { audioCodec: "aac", channels: 2, channelLayout: "stereo" },
    },
  ];

  describe.each(phones)("$name", (c) => {
    const skip = c.x265 === true && !tools.x265;
    const words: TimedWord[] = speech(PHONE_SPEECH.from, PHONE_SPEECH.to);
    // A warning here would be an HDR source left washed out, or a loudness pass that failed.
    const warn = vi.fn();
    const phoneRenderer = new FfmpegRenderer({ warn });
    let source = "";
    beforeAll(() => {
      if (!skip) source = makeSource(path.join(dir, c.file), c.spec);
    });

    test.skipIf(skip)("as a short: probed as it is, then cut to 1080x1920 stereo with the speech in step", SLOW, async () => {
      const probe = await phoneRenderer.probe(source);
      expect(probe).toMatchObject({ ...c.probe, hasAudio: true });
      const edit: Edit = { pace: "natural", keep_pauses: [], framing: "auto", captions: "karaoke", caption_position: "low" };
      const out = path.join(dir, `${c.file}-short.mp4`);
      const hook = { line: "Nobody tells you this", mode: "overlay" } as const;
      await renderAndCheck(`${c.file} short`, () => phoneRenderer.renderShort({ source, probe, words, start: 0, end: 5, edit, hook, out }), 5, SHORT);
      expect(firstSound(out)).toBeCloseTo(1, 1);
      expect(warn).not.toHaveBeenCalled();
    });

    test.skipIf(skip)("as the long-form: two segments at 1920x1080, the speech in step", SLOW, async () => {
      const probe = await phoneRenderer.probe(source);
      const segments = [
        { start: 0, end: 2.4 },
        { start: 3, end: 5.4 },
      ];
      const played = longformInputs(gridSegments(segments, probe.durationSec)).flatMap((g) => g.segments);
      const out = path.join(dir, `${c.file}-long.mp4`);
      await renderAndCheck(
        `${c.file} long-form`,
        () => phoneRenderer.renderLongform({ source, probe, words, segments, out, srtOut: `${out}.srt` }),
        totalDuration(played),
        { width: 1920, height: 1080 },
      );
      expect(firstSound(out)).toBeCloseTo((retime(words, played)[0] as TimedWord).start, 1);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});

// Acceptance test 17 (v2): the whole pipeline on a real video. A generated
// 40-second 1080p recording comes in through the fake Telegram, the fake
// Deepgram returns the words its tones say, the fake Claude returns two clips
// and a long-form on those words, and the production FfmpegRenderer cuts them
// with real ffmpeg. Every render is read back from R2 and checked with
// ffprobe. The file skips when ffmpeg or ffprobe is not on PATH.
import { asc } from "drizzle-orm";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Segment } from "../../shared/contract.ts";
import { feedback } from "../../shared/db/schema.ts";
import type { ClipSnapshot } from "../../shared/feedback.ts";
import { clipsOf, getBrief, getUpload } from "../../shared/repo.ts";
import { FfmpegRenderer } from "../../stations/04-cut/ffmpeg.ts";
import { buildSrt, gridSegments, keepSegments, longformInputs, retime, totalDuration } from "../../stations/04-cut/plan.ts";
import type { LongformRequest, Rendered, ShortRequest } from "../../stations/04-cut/renderer.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { longformOf, modelClip, modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeSource, mediaInfo, mediaTools, speech, speechTranscript } from "../integration/media.ts";

const tools = mediaTools();
const SECONDS = 40;
const SPEECH = { from: 0.5, to: 39.5 };
const WORDS = speech(SPEECH.from, SPEECH.to);

/** The first time `word` is said at or after `t` seconds. */
function said(word: string, t: number): Segment {
  const w = WORDS.find((x) => x.word === word && x.start >= t);
  if (!w) throw new Error(`"${word}" is never said after ${t} s`);
  return { start: w.start, end: w.end };
}

/** The production renderer, with each render timed for the table printed at the end. */
class TimedFfmpegRenderer extends FfmpegRenderer {
  readonly ms = new Map<string, number>();

  override renderShort(req: ShortRequest): Promise<Rendered> {
    return this.timed(req.out, () => super.renderShort(req));
  }

  override renderLongform(req: LongformRequest): Promise<Rendered & { srtPath: string }> {
    return this.timed(req.out, () => super.renderLongform(req));
  }

  private async timed<T>(out: string, run: () => Promise<T>): Promise<T> {
    const started = Date.now();
    try {
      return await run();
    } finally {
      this.ms.set(path.basename(out), Date.now() - started);
    }
  }
}

type Row = { name: string; expected: number; video: number; audio: number; renderMs: number };
const rows: Row[] = [];

describe.skipIf(!tools.ffmpeg)("the whole pipeline on a real video", () => {
  let dir = "";
  let source = Buffer.alloc(0);
  let t: TestApp<TimedFfmpegRenderer>;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "accept17-"));
    source = readFileSync(makeSource(path.join(dir, "take1.mp4"), { width: 1920, height: 1080, seconds: SECONDS, speech: SPEECH }));
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (rows.length) {
      const table = rows.map(
        (r) =>
          `| ${r.name} | ${r.expected.toFixed(3)} | ${r.video.toFixed(3)} | ${((r.audio - r.video) * 1000).toFixed(1)} ms | ${(r.renderMs / 1000).toFixed(1)} s |`,
      );
      console.log(["| render | expected s | video s | A-V drift | render |", "|---|---|---|---|---|", ...table].join("\n"));
    }
  });

  beforeEach(async () => {
    t = await makeTestApp({
      transcript: speechTranscript(SPEECH, SECONDS),
      renderer: new TimedFfmpegRenderer(),
      // Big-file mode, as in production: a phone-sized 1080p file is far over the cloud server's 20 MB.
      config: telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }),
    });
    t.telegramFiles.files.set("file-1", source);
  });
  afterEach(() => t.cleanup());

  /** A render in R2, copied to a local file and read with ffprobe: its size, H.264 and AAC, its length, and its sound in step with its picture. */
  async function checkRender(name: string, key: string, size: { width: number; height: number }, expected: number): Promise<void> {
    expect(t.blobs.objects.get(key)?.contentType).toBe("video/mp4");
    const file = path.join(dir, path.posix.basename(key));
    await t.blobs.download(key, file);
    const info = mediaInfo(file);
    const renderMs = t.renderer.ms.get(path.posix.basename(key)) ?? Number.NaN;
    rows.push({ name, expected, video: info.videoSec, audio: info.audioSec ?? Number.NaN, renderMs });
    expect(info).toMatchObject({ ...size, videoCodec: "h264", audioCodec: "aac" });
    expect(Math.abs(info.videoSec - expected)).toBeLessThanOrEqual(0.15);
    expect(Math.abs((info.audioSec ?? 0) - info.videoSec)).toBeLessThanOrEqual(0.1);
  }

  test("a real 1080p video is cut into real shorts and a rough cut, and Rye's reviews of them are saved", { timeout: 120_000 }, async () => {
    // The 1.4 s pause before "you," is the joke: tight shortens the other long gaps and keeps it.
    const pause = { start: said("tells", 10).end, end: said("you,", 10).start };
    const tight = modelClip({
      start: said("So", 10).start,
      end: said("It", 10).end,
      hook_line: "Nobody tells you this.",
      hook_mode: "spoken",
      risk_flags: [],
      flag_notes: [],
      edit: { pace: "tight", keep_pauses: [pause], framing: "auto", captions: "karaoke", caption_position: "low" },
      approve_odds: 0.7,
    });
    const natural = modelClip({
      start: said("So", 20).start,
      end: said("wait.", 20).end,
      hook_line: "Still waiting.",
      hook_mode: "overlay",
      risk_flags: [],
      flag_notes: [],
      edit: { pace: "natural", keep_pauses: [], framing: "center", captions: "plain", caption_position: "high" },
      approve_odds: 0.4,
    });
    const segments = [
      { start: said("So", 0).start, end: said("tells", 0).end },
      { start: said("you,", 10).start, end: said("It", 10).end },
      { start: said("So", 30).start, end: said("You", 30).end },
    ];
    const gold = { start: pause.start, end: said("you,", 10).end, why: "The pause is the joke", laugh_type: "silence" as const, clip_score: 0.8, quote: "Nobody tells you," };
    t.agent.enqueue(success(modelOutput({ gold: [gold], clips: [tight, natural], longform: longformOf({ segments, approve_odds: 0.6 }) })));

    // Rye sends the video as a file.
    await t.app.handle(video({ fileSize: source.length }));
    await t.app.drain();

    const sourceId = t.agent.requests[0]?.sourceId ?? "";
    expect((await getUpload(t.db, sourceId)).status).toBe("cut");
    expect(t.messenger.texts().at(-1)).toBe("#1 ready: 3 cards. They go out Saturday 9:00, or now with /rush 1.");

    // Each short is a real vertical MP4, exactly as long as its edit says.
    const brief = await getBrief(t.db, sourceId);
    const lengths = brief.clips.map((c) => totalDuration(keepSegments(WORDS, c.start, c.end, c.edit)));
    expect(keepSegments(WORDS, tight.start, tight.end, tight.edit).some((s) => s.start <= pause.start && s.end >= pause.end)).toBe(true);
    expect(lengths[0]).toBeLessThan(tight.end - tight.start - 1);
    expect(lengths[1]).toBeCloseTo(natural.end - natural.start, 1);
    for (const [i, clip] of brief.clips.entries()) {
      expect(clip.render).toMatchObject({ width: 1080, height: 1920 });
      await checkRender(`#1-${i + 1} ${clip.edit.pace}`, clip.render?.path ?? "", { width: 1080, height: 1920 }, lengths[i] as number);
    }

    // The rough cut is 1920x1080 and plays the three segments back to back; its SRT has the captions.
    const longform = brief.longform?.render;
    const played = longformInputs(gridSegments(segments, SECONDS)).flatMap((g) => g.segments);
    await checkRender("#1-long, 3 segments", longform?.path ?? "", { width: 1920, height: 1080 }, totalDuration(played));
    const srt = t.blobs.objects.get(longform?.srt_path ?? "");
    expect(srt?.contentType).toBe("application/x-subrip");
    const srtText = srt?.body.toString("utf8") ?? "";
    expect(srtText.match(/^\d+\n\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}\n.+$/gm)?.length).toBeGreaterThan(3);
    expect(srtText).toBe(buildSrt(retime(WORDS, played)));

    // /rush: one video card per render, each carrying its own file.
    await t.app.handle(command("rush", "1"));
    const cards = t.messenger.videos();
    expect(t.messenger.cards()).toEqual(cards);
    expect(cards.map((c) => [c.text.split("\n")[0], c.opts.buttons?.[0]?.map((b) => b.text)])).toEqual([
      ["#1-long  Divine Union  rough cut, 0:16", ["Approve", "Kill"]],
      ["#1-1  Divine Union  0:10.5 to 0:20.0 (9.5s), silence", ["Approve", "Redo", "Kill"]],
      ["#1-2  Divine Union  0:20.5 to 0:29.7 (9.2s)", ["Approve", "Redo", "Kill"]],
    ]);
    const renders = [longform, ...brief.clips.map((c) => c.render)];
    expect(cards.map((c) => [c.file?.bytes, c.video?.width, c.video?.height])).toEqual(renders.map((r) => [r?.bytes, r?.width, r?.height]));

    // Approve #1-1. Kill #1-2 and say why. Approve the long-form, which sends its SRT.
    await t.app.handle(button(`a:${sourceId}-c01`));
    await t.app.handle(button(`k:${sourceId}-c02`));
    const why = t.messenger.sent.at(-1);
    expect([why?.text, why?.opts.forceReply]).toEqual(["Killed #1-2. Why? One line teaches the system. Or skip it.", true]);
    await t.app.handle(text("the title covers the joke", 70, why?.id ?? null));
    expect(t.messenger.texts().at(-1)).toBe("Got it. That goes into the lessons.");
    await t.app.handle(button(`a:${sourceId}-long`));
    expect(t.messenger.documents().map((d) => [d.text, d.file?.filename, d.file?.bytes])).toEqual([
      ["Captions for YouTube: upload this .srt", "divine-union-1-long.srt", srt?.body.length],
    ]);

    const saved = await t.db.select().from(feedback).orderBy(asc(feedback.id));
    expect(saved.map((f) => [f.verdict, f.clip.code, f.text])).toEqual([
      ["approve", "#1-1", null],
      ["kill", "#1-2", "the title covers the joke"],
      ["approve", "#1-long", null],
    ]);
    // Rye reviewed the rendered shorts, not text cards.
    expect(saved.slice(0, 2).map((f) => (f.clip as ClipSnapshot).rendered)).toEqual([true, true]);
    expect((await clipsOf(t.db, sourceId)).map((c) => c.state)).toEqual(["approved", "approved", "killed"]);
    // Nothing failed along the way.
    expect(t.messenger.texts().filter((m) => /^(Failed:|Something broke|Redo failed)/.test(m))).toEqual([]);
  });
});

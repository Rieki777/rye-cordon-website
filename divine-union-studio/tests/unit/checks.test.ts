import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  briefSchemaCheck,
  claudeCheck,
  deepgramCheck,
  driveCheck,
  ffmpegVersion,
  r2Check,
  renderCheck,
  runChecks,
  type AskClaude,
} from "../../shared/checks.ts";
import { FfmpegRenderer } from "../../stations/04-cut/ffmpeg.ts";
import { FakeDrive } from "../helpers/fake-drive.ts";
import { FakeRenderer } from "../helpers/fake-renderer.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { mediaTools } from "../integration/media.ts";

const tools = mediaTools();

test("the R2 check writes, streams, and reads back through a presigned link", async () => {
  const store = new MemoryBlobStore();
  // MemoryBlobStore's presigned links are https://r2.test/<key>?ttl=...
  const fetchFn = (async (url: string) =>
    new Response((await store.get(new URL(url).pathname.slice(1))).toString())) as unknown as typeof fetch;
  expect(await r2Check(store, "divine-union", fetchFn).run()).toBe(
    "put, streamed put, presigned read, and get all work on divine-union (test files under smoke/)",
  );
});

test("the Deepgram check transcribes silence from a presigned R2 link", async () => {
  const store = new MemoryBlobStore();
  const urls: string[] = [];
  const check = deepgramCheck(store, {
    transcribeUrl: async (url) => {
      urls.push(url);
      return { duration_sec: 2 };
    },
  });
  expect(await check.run()).toBe("transcribed 2.0 s of silence from a presigned R2 link");
  expect(urls[0]).toMatch(/^https:\/\/r2\.test\/smoke\/\d+\.wav\?ttl=600$/);
});

test("the Claude checks want exact structured output", async () => {
  const ok: AskClaude = async () => ({ output: { ok: true }, costUsd: 0.004 });
  expect(await claudeCheck(ok).run()).toBe("structured output works ($0.004)");
  const wrong: AskClaude = async () => ({ output: { ok: false }, costUsd: 0 });
  await expect(claudeCheck(wrong).run()).rejects.toThrow('unexpected output {"ok":false}');
  const empty: AskClaude = async () => ({ output: {}, costUsd: 0.01 });
  await expect(briefSchemaCheck(empty).run()).rejects.toThrow(/gold/);
});

test("the Drive check reads the folder", async () => {
  const drive = new FakeDrive();
  expect(await driveCheck(drive, "folder-1").run()).toBe("the folder is shared and readable");
  drive.folderError = new Error("File not found: folder-1.");
  await expect(driveCheck(drive, "folder-1").run()).rejects.toThrow("File not found: folder-1.");
});

test("ffmpeg's version, short, from the first line of ffmpeg -version", () => {
  expect(ffmpegVersion("ffmpeg version 5.1.6-0+deb12u1 Copyright (c) 2000-2024 the FFmpeg developers\nbuilt with gcc 12")).toBe("5.1.6");
  expect(ffmpegVersion("ffmpeg version 8.1-full_build-www.gyan.dev Copyright (c) 2000-2026 the FFmpeg developers")).toBe("8.1");
  expect(ffmpegVersion("ffmpeg version n7.1.1 Copyright (c) 2000-2025 the FFmpeg developers")).toBe("7.1.1");
  expect(ffmpegVersion("ffmpeg version N-121234-g5f5a3b2c0d Copyright (c) 2000-2026 the FFmpeg developers")).toBe("N-121234-g5f5a3b2c0d");
  expect(ffmpegVersion("something else")).toBeNull();
});

describe("the render check", () => {
  // Each test gets its own parent folder, so "no temp folder left" is checked exactly.
  let parent = "";
  beforeEach(() => {
    parent = mkdtempSync(path.join(tmpdir(), "render-check-"));
  });
  afterEach(() => rmSync(parent, { recursive: true, force: true }));

  test("without ffmpeg it fails with the error, renders nothing, and leaves no temp folder", async () => {
    const renderer = new FakeRenderer();
    await expect(renderCheck(renderer, { ffmpeg: "no-such-ffmpeg", tmpDir: parent }).run()).rejects.toThrow(
      /^no-such-ffmpeg could not run: .*ENOENT/,
    );
    expect([renderer.probes, renderer.shorts, readdirSync(parent)]).toEqual([[], [], []]);
  });

  test.skipIf(!tools.ffmpeg)("a failed render fails the check with its error, and the temp folder is deleted", async () => {
    const renderer = new FakeRenderer();
    renderer.failNext(/short\.mp4$/);
    await expect(renderCheck(renderer, { tmpDir: parent }).run()).rejects.toThrow(
      "ffmpeg exited with code 1: Invalid data found when processing input",
    );
    // It got as far as a real request: two words for the captions, framed fit, with an overlay hook.
    expect(renderer.shorts).toHaveLength(1);
    expect(renderer.shorts[0]).toMatchObject({ start: 0, end: 3, edit: { pace: "tight", framing: "fit", captions: "karaoke" }, hook: { mode: "overlay" } });
    expect(renderer.shorts[0]?.words.map((w) => w.word)).toEqual(["Divine", "union."]);
    expect(readdirSync(parent)).toEqual([]);
  });

  test.skipIf(!tools.ffmpeg)("a short that comes out the wrong shape fails the check", async () => {
    // The fake's probe calls every file a landscape 1920x1080.
    await expect(renderCheck(new FakeRenderer(), { tmpDir: parent }).run()).rejects.toThrow("the short came out 1920x1080, not 1080x1920");
    expect(readdirSync(parent)).toEqual([]);
  });

  test.skipIf(!tools.ffmpeg)("a render that hangs is stopped at the limit, and the temp folder is deleted", async () => {
    const renderer = new FakeRenderer();
    renderer.renderShort = (req) => new Promise((_, reject) => req.signal?.addEventListener("abort", () => reject(new Error("ffmpeg was aborted"))));
    await expect(renderCheck(renderer, { tmpDir: parent, timeoutMs: 3000 }).run()).rejects.toThrow("the test render took over 3 s and was stopped");
    expect(readdirSync(parent)).toEqual([]);
  });

  test.skipIf(!tools.ffmpeg)("for real: a 3-second short through the production renderer", { timeout: 60_000 }, async () => {
    const detail = await renderCheck(new FfmpegRenderer(), { tmpDir: parent }).run();
    console.log(`PASS  render: ${detail}`);
    // tight takes out most of the pause between the two words, so 3 seconds play as 2.2.
    expect(detail).toMatch(/^1080x1920, 2\.2 s in \d+\.\d s, font \S+, ffmpeg \S+$/);
    expect(readdirSync(parent)).toEqual([]);
  });
});

test("a check that never answers fails at its deadline, and the rest still run", async () => {
  const results = await runChecks(
    [
      { name: "slow", run: () => new Promise<string>(() => {}) },
      { name: "fast", run: async () => "fine" },
    ],
    20,
  );
  expect(results).toEqual([
    { name: "slow", ok: false, detail: "no answer within 0.02 s" },
    { name: "fast", ok: true, detail: "fine" },
  ]);
});

// M12 on real ffprobe: a finished upload is probed once over a link that
// answers Range requests the way R2 serves a presigned GET. A real video is
// ok; a file of random bytes, and a recording cut off before its index was
// written, are refused in plain words; and the probe reads only a small part
// of a video, never the whole file.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { ffprobeUploadProber } from "../../stations/09-normalize/upload-probe.ts";
import { makeSource, mediaTools } from "./media.ts";
import { rangeServer, type RangeServer } from "./range-server.ts";

const tools = mediaTools();
const dir = mkdtempSync(path.join(tmpdir(), "upload-probe-it-"));
let server: RangeServer;

beforeAll(async () => {
  server = await rangeServer(dir);
});
afterAll(async () => {
  await server?.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

describe.skipIf(!tools.ffmpeg)("probing a finished upload", () => {
  const probe = ffprobeUploadProber();

  test("a real video is ok, and the probe reads a small part of it", async () => {
    const file = makeSource(path.join(dir, "take.mov"), { width: 640, height: 360, seconds: 20 });
    server.reset();
    const v = await probe(server.url(file));
    expect(v).toMatchObject({ verdict: "ok", kind: "video" });
    expect(server.bytesSent()).toBeLessThan(statSync(file).size / 2);
  });

  test("random bytes are refused as not a video, and the link isn't in the reason", async () => {
    const file = path.join(dir, "notes.mov");
    writeFileSync(file, randomBytes(200_000));
    const v = await probe(server.url(file));
    expect(v.verdict).toBe("unreadable");
    expect(JSON.stringify(v)).not.toMatch(/127\.0\.0\.1|Signature/);
  });

  test("a recording cut off before its index was written is refused as cut off", async () => {
    // The mp4 muxer's default writes the index (moov) last, as a phone does while recording.
    const whole = path.join(dir, "whole.mp4");
    const made = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x240:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", whole]);
    expect(made.status).toBe(0);
    const cut = path.join(dir, "cut.mp4");
    const bytes = readFileSync(whole);
    writeFileSync(cut, bytes.subarray(0, Math.floor(bytes.length / 2)));
    const v = await probe(server.url(cut));
    expect(v).toEqual({ verdict: "unreadable", reason: "the file is cut off: its index is missing, so the recording may not have finished saving" });
  });
});

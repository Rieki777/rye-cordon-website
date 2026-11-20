// H6: the lifecycle rules as the code knows them, and R2's NoSuchKey in plain words.
import { expect, test } from "vitest";
import { deadLine } from "../../app/worker.ts";
import type { Job } from "../../shared/jobs.ts";
import { MediaExpired, expiredText, expiryDaysOf, isNoSuchKey } from "../../shared/storage-rules.ts";

test("each deleting prefix has its days; kept prefixes have none", () => {
  expect(expiryDaysOf("review/O/p/x/proxy.mp4")).toBe(60);
  expect(expiryDaysOf("enhanced/O/S/1-2-h.flac")).toBe(90);
  expect(expiryDaysOf("raw/du/O/f.mov")).toBe(180);
  expect(expiryDaysOf("checkpoints/claude/k.json")).toBe(60);
  expect(expiryDaysOf("transcripts/calls/k.json")).toBeNull();
  for (const k of ["audio/S.flac", "mezz/S.mp4", "orders/O/renders/R/r1/cues.json", "backups/db/2026-11-19.sql.gz", "final/O/x.mp4"]) expect(expiryDaysOf(k)).toBeNull();
  expect(expiredText("review/x")).toBe("This media expired under the storage rules (60 days). Redo re-renders it.");
  expect(new MediaExpired("enhanced/x").message).toContain("(90 days)");
});

test("NoSuchKey in any of R2's shapes", () => {
  expect(isNoSuchKey({ name: "NoSuchKey" })).toBe(true);
  expect(isNoSuchKey({ name: "NotFound", $metadata: { httpStatusCode: 404 } })).toBe(true);
  expect(isNoSuchKey(new Error("The specified key does not exist."))).toBe(true);
  expect(isNoSuchKey(new Error("ffmpeg exited with code 1"))).toBe(false);
});

test("a dead job that hit NoSuchKey says a stored file is gone, in plain words", () => {
  const job = { kind: "render_variant", subject: "R1", attempts: 2, lastError: "NoSuchKey: The specified key does not exist." } as Job;
  const line = deadLine(job);
  expect(line).toContain("a file it needs is gone from storage");
  expect(line).not.toContain("NoSuchKey");
});

test("a dead job's line carries no link, no query string and no secret", async () => {
  const { withoutLinks } = await import("../../app/worker.ts");
  process.env.TEST_SECRET_TOKEN = "s3cr3t-value-123";
  try {
    const job = {
      kind: "normalize",
      subject: "S1",
      attempts: 3,
      lastError: "ffprobe exited with code 1\nhttps://acct.r2.cloudflarestorage.com/divine-union/raw/x.mov?X-Amz-Algorithm=AWS4&X-Amz-Signature=abcdef: Server returned 403 (s3cr3t-value-123)",
    } as Job;
    const line = deadLine(job);
    expect(line).toContain("[link]");
    expect(line).not.toMatch(/X-Amz|Signature|r2\.cloudflarestorage|s3cr3t/);
    expect(withoutLinks("see mysql://root:pw@db:3306/x")).toBe("see [link]");
  } finally {
    delete process.env.TEST_SECRET_TOKEN;
  }
});

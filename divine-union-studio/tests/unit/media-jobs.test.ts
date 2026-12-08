// WP 1.3 review fixes: time limits scale with the work, and a run past its
// limit is settled once (the window fails to the raw source, Rye hears)
// instead of being retried until the job dies.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { enhanceWindows, jobs, sourceMedia, uploads } from "../../shared/db/schema.ts";
import { enqueue } from "../../shared/jobs.ts";
import { isMediaTimeout, mediaLimitMs } from "../../stations/09-normalize/sdr.ts";
import { MediaTools } from "../../stations/09-normalize/tools.ts";
import { ensureWindows, getWindow } from "../../stations/13-enhance/windows.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => (t = await makeTestApp()));
afterEach(() => t.cleanup());

test("limits grow with seconds times pixels, and HDR costs more", () => {
  const hd = { width: 1920, height: 1080 };
  const four = { width: 3840, height: 2160 };
  expect(mediaLimitMs(600, four)).toBeGreaterThan(mediaLimitMs(600, hd) * 3);
  expect(mediaLimitMs(600, hd, { hdr: true })).toBeGreaterThan(mediaLimitMs(600, hd) * 2);
  expect(mediaLimitMs(0, hd)).toBe(5 * 60_000);
  expect(isMediaTimeout(new Error("ffmpeg ran past the 12-minute limit and was killed\n..."))).toBe(true);
  expect(isMediaTimeout(new Error("ffmpeg exited with code 1"))).toBe(false);
});

test("a picture window that runs past its limit fails to the raw source once, is not retried, and Rye hears", async () => {
  const probe = JSON.stringify({ streams: [{ codec_type: "video", codec_name: "h264", width: 1920, height: 1080, avg_frame_rate: "30/1", r_frame_rate: "30/1" }], format: { duration: "60" } });
  let ffmpegRuns = 0;
  t.app.ctx.deps.media = new MediaTools({
    run: async (cmd) => {
      if (cmd === "ffprobe") return { stdout: probe, stderr: "" };
      ffmpegRuns++;
      throw new Error("ffmpeg ran past the 6-minute limit and was killed\n[out] frame=12");
    },
  });
  await t.db.insert(uploads).values({ sourceId: "SRC1", origin: "telegram", originRef: "mj-1", kind: "media", r2Key: "raw/x.mp4", mime: "video/mp4", status: "transcribed" });
  await t.db.insert(sourceMedia).values({ sourceId: "SRC1", probe: JSON.parse(JSON.stringify({ durationSec: 60, width: 1920, height: 1080, hdr: null, range: null })), camera: "x" });
  const [w] = await ensureWindows(t.db, "ORD", [{ sourceId: "SRC1", inSec: 0, outSec: 30 }], "picture", "enhance_picture@1#x");
  await enqueue(t.db, { kind: "enhance_picture", subject: w!.id, idempotencyKey: `enhance_picture:${w!.id}`, laneId: "regen-civics", payload: { orderId: "ORD" } });
  await t.app.drain();
  const after = await getWindow(t.db, w!.id);
  expect(after).toMatchObject({ status: "failed" });
  expect(after.flags).toContain("timeout");
  const [job] = await t.db.select().from(jobs).where(eq(jobs.kind, "enhance_picture"));
  expect(job).toMatchObject({ status: "done", attempts: 1 });
  expect(ffmpegRuns).toBe(1);
  expect(t.messenger.texts().some((m) => /ran past its time limit/.test(m))).toBe(true);
  expect(await t.db.select().from(enhanceWindows).where(eq(enhanceWindows.status, "queued"))).toHaveLength(0);
});

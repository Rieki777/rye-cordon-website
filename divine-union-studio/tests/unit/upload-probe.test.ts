// M12: one bad file doesn't sink the order. Each file is probed once when
// its upload completes, over a presigned link; one that isn't readable video
// or audio is refused alone, named on the page and in the ack, and the rest
// of the order goes on. Normalize never downloads a big file whole to probe it.
import { afterEach, beforeEach, expect, test } from "vitest";
import { completeFile, createDraft, getOrder, orderView, requestSend, setBriefText, type UploadProbe } from "../../shared/orders.ts";
import { uploads } from "../../shared/db/schema.ts";
import { DOWNLOAD_FALLBACK_MAX_BYTES, UnreadableSource, sourceInput } from "../../stations/09-normalize/normalize.ts";
import type { MediaTools } from "../../stations/09-normalize/tools.ts";
import { classifyProbeError, classifyProbeJson, ffprobeUploadProber } from "../../stations/09-normalize/upload-probe.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { makeOrderDeps, putAll, sourceFile } from "../helpers/orders.ts";

let t: Awaited<ReturnType<typeof makeOrderDeps>>;
const probed: string[] = [];
beforeEach(async () => {
  t = await makeOrderDeps();
  probed.length = 0;
});
afterEach(() => t.cleanup());

const TOGGLES = { shorts: true, longform: false, rush: false };

test("a file that isn't readable video is refused alone; the order goes on with the rest and the ack names it", async () => {
  let badId = "(none yet)";
  t.deps.probe = async (url): Promise<UploadProbe> => {
    probed.push(url);
    return url.includes(badId) ? { verdict: "unreadable", reason: "it isn't a video or audio file the Studio can read" } : { verdict: "ok", kind: "video", durationSec: 12 };
  };
  const order = await createDraft(t.deps, { lane: "divine-union", toggles: TOGGLES });
  const good = await putAll(t.s3, t.deps, order.id, sourceFile("good.mov", 1500));
  const bad = await putAll(t.s3, t.deps, order.id, sourceFile("bad.mov", 1500));
  badId = bad.fileId;
  await requestSend(t.deps, order.id);
  await setBriefText(t.deps, order.id, "the aura tax");
  await completeFile(t.deps, good.fileId, good.parts);
  const refused = await completeFile(t.deps, bad.fileId, bad.parts);
  expect(refused.file).toMatchObject({ status: "refused", refusedReason: "it isn't a video or audio file the Studio can read", sourceId: null });
  // Probed once each, over a link (never downloaded).
  expect(probed).toHaveLength(2);
  expect(probed.every((u) => u.startsWith("https://r2.test/"))).toBe(true);
  // The order went on without it: one upload row, submitted.
  expect(refused.submitted).toBe(true);
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect((await getOrder(t.db, order.id))?.status).toBe("submitted");
  expect(t.messenger.texts()).toEqual([
    "Order 1: 1 video, 0.0 GB, brief: 'the aura tax'. Planning now.\nLeft out: bad.mov (it isn't a video or audio file the Studio can read).",
  ]);
  // The page shows it, with why.
  const view = await orderView(t.db, order.id);
  expect(view.files.find((f) => f.name === "bad.mov")).toMatchObject({ status: "refused", refusedReason: "it isn't a video or audio file the Studio can read" });
  // A second complete (the page retrying) is a no-op.
  expect((await completeFile(t.deps, bad.fileId, bad.parts)).file.status).toBe("refused");
  expect(probed).toHaveLength(2);
});

test("a probe that doesn't finish keeps the file; normalize decides", async () => {
  t.deps.probe = async () => ({ verdict: "unknown", reason: "the probe ran out of time" });
  const order = await createDraft(t.deps, { lane: "divine-union", toggles: TOGGLES });
  const f = await putAll(t.s3, t.deps, order.id, sourceFile("slow.mov", 1500));
  expect((await completeFile(t.deps, f.fileId, f.parts)).file.status).toBe("complete");
});

test("an order whose every file is refused waits for a good one", async () => {
  t.deps.probe = async () => ({ verdict: "unreadable", reason: "it has no picture or sound in it" });
  const order = await createDraft(t.deps, { lane: "divine-union", toggles: TOGGLES });
  const f = await putAll(t.s3, t.deps, order.id, sourceFile("notes.mov", 1500));
  await requestSend(t.deps, order.id);
  await setBriefText(t.deps, order.id, "x");
  expect((await completeFile(t.deps, f.fileId, f.parts)).submitted).toBe(false);
  expect((await getOrder(t.db, order.id))?.status).toBe("draft");
});

test("ffprobe's words sorted: a bad file is unreadable in plain words, a probe that didn't finish is unknown", () => {
  expect(classifyProbeError("ffprobe exited with code 1\nhttps://x/y?X-Amz-Signature=abc: Invalid data found when processing input")).toEqual({
    verdict: "unreadable",
    reason: "it isn't a video or audio file the Studio can read",
  });
  expect(classifyProbeError("ffprobe exited with code 1\n[mov,mp4] moov atom not found").verdict).toBe("unreadable");
  expect(classifyProbeError("ffprobe ran past the 60-second limit and was killed").verdict).toBe("unknown");
  expect(classifyProbeError("ffprobe exited with code 1\nServer returned 403 Forbidden").verdict).toBe("unknown");
  expect(classifyProbeJson({ streams: [{ codec_type: "data" }] })).toEqual({ verdict: "unreadable", reason: "it has no picture or sound in it" });
  expect(classifyProbeJson({ format: { duration: "3.5" }, streams: [{ codec_type: "audio" }] })).toEqual({ verdict: "ok", kind: "audio", durationSec: 3.5 });
  // A cover image alone isn't a picture.
  expect(classifyProbeJson({ streams: [{ codec_type: "video", disposition: { attached_pic: 1 } }] }).verdict).toBe("unreadable");
});

test("the production prober runs ffprobe on the link with a time limit, and never puts the link in a reason", async () => {
  const calls: { args: readonly string[]; deadline: number }[] = [];
  const prober = ffprobeUploadProber({
    run: async (_cmd, args, limits) => {
      calls.push({ args, deadline: limits.deadline });
      throw new Error(`ffprobe exited with code 1\n${args.at(-1)}: Invalid data found when processing input`);
    },
  });
  const v = await prober("https://acct.r2.cloudflarestorage.com/b/raw/x.mov?X-Amz-Signature=secret");
  expect(v.verdict).toBe("unreadable");
  expect(JSON.stringify(v)).not.toContain("Signature");
  expect(calls[0]!.args.at(-1)).toContain("raw/x.mov");
  expect(calls[0]!.deadline - Date.now()).toBeLessThanOrEqual(60_000);
});

const failingTools = (message: string) => ({ probe: async () => Promise.reject(new Error(message)) }) as unknown as MediaTools;

test("normalize: a file ffprobe refuses isn't downloaded; a big one whose link fails isn't downloaded whole either", async () => {
  const blobs = new MemoryBlobStore();
  await blobs.put("raw/a.mov", Buffer.alloc(10), "video/quicktime");
  let downloads = 0;
  const original = blobs.download.bind(blobs);
  blobs.download = async (k, p) => (downloads++, original(k, p));
  await expect(sourceInput(failingTools("ffprobe exited with code 1\nInvalid data found when processing input"), blobs, "raw/a.mov", "unused")).rejects.toBeInstanceOf(UnreadableSource);
  // A 5 GB take behind a link that won't resolve: an error, no download.
  blobs.head = async () => ({ bytes: DOWNLOAD_FALLBACK_MAX_BYTES * 10 });
  await expect(sourceInput(failingTools("ffprobe exited with code 1\nConnection refused"), blobs, "raw/a.mov", "unused")).rejects.toThrow(/isn't downloaded whole/);
  expect(downloads).toBe(0);
});

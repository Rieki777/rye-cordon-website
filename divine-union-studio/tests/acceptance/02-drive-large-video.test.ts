// PLAN.md acceptance test 2: a 400 MB video dropped in the Drive folder is
// briefed within 20 minutes, and the ack says "origin: drive".
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getUpload } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const SIZE = 400 * 1024 * 1024;
const CHUNK = Buffer.alloc(1024 * 1024);

function fourHundredMegabytes(): Readable {
  return Readable.from(
    (function* () {
      for (let sent = 0; sent < SIZE; sent += CHUNK.length) yield CHUNK;
    })(),
  );
}

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a 400 MB Drive video streams to R2 and is briefed, acked as origin: drive", async () => {
  // A poll every 5 minutes leaves 15 of the 20 minutes for the pipeline.
  expect(t.config.drive?.pollMinutes).toBeLessThanOrEqual(5);
  t.blobs.keepStreams = false;
  t.drive.add({ id: "drive-big", name: "long-take.mov", mimeType: "video/quicktime", size: SIZE }, fourHundredMegabytes);
  t.agent.enqueue(success(modelOutput()));

  expect(await t.app.pollDrive()).toBe(1);
  const ack = t.messenger.find(/^Got it\. #1 \(([0-9A-Z]{26})\), origin: drive\. Transcribing\.$/);
  expect(ack).toBeDefined();

  await t.app.drain();

  const sourceId = /\(([0-9A-Z]{26})\)/.exec(ack?.text ?? "")?.[1] ?? "";
  const up = await getUpload(t.db, sourceId);
  expect(up.status).toBe("briefed");
  expect(up.bytes).toBe(SIZE);
  expect(t.blobs.streamedBytes.get(up.r2Key)).toBe(SIZE);
});

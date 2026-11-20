// Acceptance test 10: in big-file mode, a 400 MB video sent to the bot as a
// file is acked at once, streamed to R2, briefed, and its local copy freed.
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getUpload } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { telegramConfig } from "../helpers/config.ts";
import { video } from "../helpers/events.ts";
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
  t = await makeTestApp({ config: { ...telegramConfig({ localServer: { apiId: 1, apiHash: "test-hash", stateDir: null } }), drive: null } });
});
afterEach(() => t.cleanup());

test("a 400 MB video sent as a file is acked in under 5 seconds, streamed to R2, and briefed", async () => {
  t.blobs.keepStreams = false;
  t.telegramFiles.streams.set("big-file", fourHundredMegabytes);
  t.agent.enqueue(success(modelOutput()));

  const started = Date.now();
  await t.app.handle(video({ fileId: "big-file", fileUniqueId: "big-uniq", fileSize: SIZE, mime: "video/quicktime", fileName: "long-take.mov" }));
  const ack = t.messenger.find(/^Got it\. #1 \(([0-9A-Z]{26})\) for Divine Union \(no lane tag, so the default; tag #civics, #rye or #du to choose\)\. Transcribing\.$/);
  expect(ack).toBeDefined();
  expect(Date.now() - started).toBeLessThan(5000);

  await t.app.drain();

  const up = await getUpload(t.db, /\(([0-9A-Z]{26})\)/.exec(ack?.text ?? "")?.[1] ?? "");
  expect(up.status).toBe("cut");
  expect(up.bytes).toBe(SIZE);
  expect(t.blobs.streamedBytes.get(up.r2Key)).toBe(SIZE);
  expect(t.telegramFiles.released).toEqual(["big-file"]);
});

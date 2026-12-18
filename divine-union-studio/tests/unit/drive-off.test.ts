import { afterEach, beforeEach, expect, test } from "vitest";
import { ingest } from "../../stations/01-capture/ingest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ config: { drive: null } });
});
afterEach(() => t.cleanup());

test("with the Drive door off, the poll and the boot check do nothing", async () => {
  t.drive.add({ id: "vid-1" });
  expect(await t.app.pollDrive()).toBe(0);
  expect(await t.app.checkDrive()).toBe(true);
  expect(t.messenger.sent).toHaveLength(0);
});

test("a Drive upload left over from before the door was turned off fails loudly", async () => {
  await ingest(t.app.ctx.deps, {
    origin: "drive",
    originRef: "drive-1",
    contentHash: "md5:x",
    kind: "media",
    filename: "a.mov",
    mime: "video/quicktime",
    bytes: 1,
    note: null,
  });
  await t.app.drain();
  expect(t.messenger.find(/^Failed: #1 at download/)?.text).toContain("the Drive door is off");
});

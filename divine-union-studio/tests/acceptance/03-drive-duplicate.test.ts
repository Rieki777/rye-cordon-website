// PLAN.md acceptance test 3: the same Drive file again makes no new row and
// no new brief.
import { afterEach, beforeEach, expect, test } from "vitest";
import { briefs, uploads } from "../../shared/db/schema.ts";
import { modelOutput } from "../helpers/builders.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  t.drive.add({ id: "drive-1", md5Checksum: "abc123" });
  await t.app.pollDrive();
  await t.app.drain();
  t.messenger.clear();
});
afterEach(() => t.cleanup());

test("the next poll sees the same file and does nothing", async () => {
  expect(await t.app.pollDrive()).toBe(0);
  await t.app.drain();
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect(await t.db.select().from(briefs)).toHaveLength(1);
  expect(t.messenger.sent).toHaveLength(0);
});

test("the same video uploaded to Drive again (new file id, same checksum) is caught", async () => {
  t.drive.add({ id: "drive-2", md5Checksum: "abc123" });
  expect(await t.app.pollDrive()).toBe(0);
  expect(await t.app.pollDrive()).toBe(0);
  await t.app.drain();
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect(await t.db.select().from(briefs)).toHaveLength(1);
  expect(t.messenger.texts()).toEqual(["Already have that: #1."]);
});

import { afterAll, beforeAll, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { uploads } from "../../shared/db/schema.ts";
import { Alerter, failLoudly } from "../../shared/notify.ts";
import { getUpload } from "../../shared/repo.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("a failure is announced once, with the upload number and source_id", async () => {
  const id = "01J8X0000000000000000000NT";
  await db.insert(uploads).values({ sourceId: id, origin: "drive", originRef: "d", kind: "media", r2Key: "k", mime: "video/mp4", status: "received" });
  const messenger = new FakeMessenger();
  await failLoudly({ db, messenger }, id, "transcribe", new Error("Deepgram 503: busy"));
  await failLoudly({ db, messenger }, id, "transcribe", new Error("Deepgram 503: busy"));
  expect(messenger.texts()).toEqual([`Failed: #1 at transcription (${id}).\nDeepgram 503: busy\n/retry 1`]);
});

test("a failed cut is announced as the cut, with /retry", async () => {
  const id = "01J8X0000000000000000000CT";
  await db.insert(uploads).values({ sourceId: id, origin: "telegram", originRef: "c", kind: "media", r2Key: "k", mime: "video/mp4", status: "briefed" });
  const messenger = new FakeMessenger();
  expect(await failLoudly({ db, messenger }, id, "cut", new Error("ffmpeg exited with code 1"))).toBe(true);
  const { seq } = await getUpload(db, id);
  expect(messenger.texts()).toEqual([`Failed: #${seq} at cut (${id}).\nffmpeg exited with code 1\n/retry ${seq}`]);
});

test("alerts with the same key stay quiet inside the mute window", async () => {
  const messenger = new FakeMessenger();
  const alerter = new Alerter(messenger);
  await alerter.alert("drive", "Drive poll failed", 3_600_000, 0);
  await alerter.alert("drive", "Drive poll failed", 3_600_000, 1_000);
  await alerter.alert("drive", "Drive poll failed", 3_600_000, 3_600_001);
  expect(messenger.texts()).toHaveLength(2);
});

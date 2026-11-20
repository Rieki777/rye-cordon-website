// M10: a message to Rye that Telegram refuses is kept and sent again, never
// lost. failLoudly fails the upload and then tells Rye; if that send fails the
// line waits in the outbox. The Alerter mutes a key only once its message is
// sent or kept.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { outbox, uploads } from "../../shared/db/schema.ts";
import { Alerter, failLoudly } from "../../shared/notify.ts";
import { flushOutbox, sendOrKeep } from "../../shared/outbox.ts";
import { getUpload } from "../../shared/repo.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(outbox);
});

const T0 = new Date("2026-11-19T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

test("a failure whose Telegram send fails still reaches Rye: kept, then sent on the next pass", async () => {
  const id = "01J8X0000000000000000000OB";
  await db.insert(uploads).values({ sourceId: id, origin: "drive", originRef: "ob", kind: "media", r2Key: "k", mime: "video/mp4", status: "received" });
  const messenger = new FakeMessenger();
  messenger.failNext(/^Failed/);
  expect(await failLoudly({ db, messenger }, id, "transcribe", new Error("Deepgram 503"))).toBe(true);
  expect((await getUpload(db, id)).status).toBe("failed");
  expect(messenger.texts()).toEqual([]);
  expect(await db.select().from(outbox)).toHaveLength(1);
  // The first retry waits out its backoff.
  expect(await flushOutbox(db, messenger, at(1000))).toBe(0);
  expect(await flushOutbox(db, messenger, new Date(Date.now() + 60_000))).toBe(1);
  expect(messenger.texts()).toEqual([expect.stringMatching(/^Failed: #\d+ at transcription/)]);
  expect(await db.select().from(outbox)).toHaveLength(0);
});

test("a kept message that fails again backs off, doubling, and keeps its place", async () => {
  const messenger = new FakeMessenger();
  messenger.failNext(/hello/);
  expect(await sendOrKeep({ db, messenger }, "hello", T0)).toBeNull();
  messenger.failNext(/hello/);
  expect(await flushOutbox(db, messenger, at(31_000))).toBe(0);
  const [row] = await db.select().from(outbox);
  expect(row).toMatchObject({ attempts: 2, lastError: "Telegram: 502 Bad Gateway" });
  expect(row!.nextAt.getTime()).toBeGreaterThan(at(31_000 + 29_000).getTime());
  expect(await flushOutbox(db, messenger, at(10 * 60_000))).toBe(1);
  expect(messenger.texts()).toEqual(["hello"]);
});

test("two processes flushing at once send a kept message once", async () => {
  const messenger = new FakeMessenger();
  messenger.failNext(/once/);
  await sendOrKeep({ db, messenger }, "once", T0);
  const sent = await Promise.all([flushOutbox(db, messenger, at(60_000)), flushOutbox(db, messenger, at(60_000))]);
  expect(sent.reduce((a, b) => a + b, 0)).toBe(1);
  expect(messenger.texts()).toEqual(["once"]);
});

test("the Alerter mutes only after a send that worked, or a message kept for later", async () => {
  const messenger = new FakeMessenger();
  // No outbox: a failed send isn't muted, so the next alert goes out.
  const bare = new Alerter(messenger);
  messenger.failNext(/Drive/);
  await expect(bare.alert("drive", "Drive poll failed", 3_600_000, 0)).rejects.toThrow("502");
  await bare.alert("drive", "Drive poll failed", 3_600_000, 1000);
  expect(messenger.texts()).toEqual(["Drive poll failed"]);
  // With the outbox: a failed send is kept, and then it is muted.
  const kept = new Alerter(messenger, db);
  messenger.failNext(/Bot API/);
  await kept.alert("telegram", "Bot API down", 3_600_000, 0);
  await kept.alert("telegram", "Bot API down", 3_600_000, 1000);
  expect(await db.select().from(outbox)).toHaveLength(1);
  expect(messenger.texts()).toEqual(["Drive poll failed"]);
});

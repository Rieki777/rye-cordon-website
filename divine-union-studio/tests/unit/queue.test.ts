import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { clips, uploads } from "../../shared/db/schema.ts";
import { claimRedoClip, claimUpload } from "../../shared/queue.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const upload = (sourceId: string, createdAt: Date, rush = false) => ({
  sourceId,
  origin: "telegram" as const,
  originRef: sourceId,
  kind: "media" as const,
  r2Key: "k",
  mime: "video/mp4",
  status: "received" as const,
  rush,
  createdAt,
});

beforeEach(async () => {
  await db.delete(uploads);
  await db.delete(clips);
});

test("claims the oldest row in the status, rush first", async () => {
  await db.insert(uploads).values([
    upload("A".padEnd(26, "0"), new Date("2026-01-01T00:00:00Z")),
    upload("B".padEnd(26, "0"), new Date("2026-01-02T00:00:00Z"), true),
  ]);
  expect(await claimUpload(db, "received", 60_000)).toBe("B".padEnd(26, "0"));
  expect(await claimUpload(db, "received", 60_000)).toBe("A".padEnd(26, "0"));
  expect(await claimUpload(db, "received", 60_000)).toBeNull();
});

test("an expired lease can be claimed again, which is how a crash recovers", async () => {
  await db.insert(uploads).values(upload("C".padEnd(26, "0"), new Date()));
  const t0 = new Date("2026-05-01T12:00:00Z");
  expect(await claimUpload(db, "received", 60_000, t0)).not.toBeNull();
  expect(await claimUpload(db, "received", 60_000, new Date(t0.getTime() + 30_000))).toBeNull();
  expect(await claimUpload(db, "received", 60_000, new Date(t0.getTime() + 61_000))).not.toBeNull();
});

test("redo claims only clips that have their note", async () => {
  await db.insert(clips).values([
    { clipId: "c-waiting", sourceId: "s", n: 1, state: "redo" },
    { clipId: "c-ready", sourceId: "s", n: 2, state: "redo", redoNote: "tighter" },
  ]);
  expect(await claimRedoClip(db, 60_000)).toBe("c-ready");
  expect(await claimRedoClip(db, 60_000)).toBeNull();
});

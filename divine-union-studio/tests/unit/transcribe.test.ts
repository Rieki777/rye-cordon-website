import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { transcripts } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { Transcript } from "../../shared/transcript.ts";
import { transcribeStation } from "../../stations/02-transcribe/station.ts";
import { FallbackTranscriber } from "../../stations/02-transcribe/transcriber.ts";
import { AURA_TAX } from "../helpers/builders.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { FakeTranscriber } from "../helpers/fake-transcriber.ts";
import { seedUpload } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

test("a recording is transcribed from a presigned R2 link and stored", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX);
  const id = await seedUpload(db, { status: "received" });

  const t = await transcribeStation({ db, blobs, transcriber }, id);

  expect(transcriber.calls).toEqual([`https://r2.test/inbox/${id}/take.mp4?ttl=3600`]);
  expect(Transcript.parse(await getJson(blobs, `transcripts/${id}.json`))).toEqual(t);
  const [row] = await db.select().from(transcripts).where(eq(transcripts.sourceId, id));
  expect([row?.engine, row?.wordCount, row?.speakers, row?.durationSec]).toEqual(["deepgram", 40, 2, 30]);
  expect((await getUpload(db, id)).status).toBe("transcribed");
});

test("a text upload gets a synthetic transcript without calling Deepgram", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX);
  const id = await seedUpload(db, { kind: "idea", mime: "text/plain", r2Key: "inbox/idea/note.txt" });
  await blobs.put("inbox/idea/note.txt", "A refund policy for past lives.", "text/plain");

  const t = await transcribeStation({ db, blobs, transcriber }, id);

  expect(transcriber.calls).toHaveLength(0);
  expect([t.engine, t.duration_sec, t.utterances[0]?.text]).toEqual(["synthetic", 0, "A refund policy for past lives."]);
});

test("falls back to whisper only after Deepgram fails twice", async () => {
  const deepgram = new FakeTranscriber(new Error("Deepgram 503"));
  const whisper = new FakeTranscriber({ ...AURA_TAX, engine: "whisper" });
  const t = await new FallbackTranscriber(deepgram, whisper, 0).transcribeUrl("u");
  expect(deepgram.calls).toHaveLength(2);
  expect(t.engine).toBe("whisper");
});

test("without a fallback, the Deepgram error surfaces", async () => {
  const deepgram = new FakeTranscriber(new Error("Deepgram 503"));
  await expect(new FallbackTranscriber(deepgram, null, 0).transcribeUrl("u")).rejects.toThrow("Deepgram 503");
});

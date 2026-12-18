import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { getJson } from "../../shared/blob.ts";
import type { Db } from "../../shared/db/client.ts";
import { BudgetExceeded } from "../../shared/budget.ts";
import { DEFAULT_MONTHLY_BUDGETS } from "../../shared/config.ts";
import { spendLedger, transcripts } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { Transcript } from "../../shared/transcript.ts";
import { DEEPGRAM_USD_PER_MINUTE } from "../../stations/02-transcribe/deepgram.ts";
import { deepgramEstimateUsd, transcribeStation } from "../../stations/02-transcribe/station.ts";
import { FallbackTranscriber, TranscriptionRefused } from "../../stations/02-transcribe/transcriber.ts";
import { AURA_TAX } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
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

  const t = await transcribeStation({ db, blobs, transcriber, config: testConfig() }, id);

  expect(transcriber.calls).toEqual([`https://r2.test/inbox/${id}/take.mp4?ttl=3600`]);
  expect(Transcript.parse(await getJson(blobs, `transcripts/${id}.json`))).toEqual(t);
  const [row] = await db.select().from(transcripts).where(eq(transcripts.sourceId, id));
  expect([row?.engine, row?.wordCount, row?.speakers, row?.durationSec]).toEqual(["deepgram", 40, 2, 30]);
  expect((await getUpload(db, id)).status).toBe("transcribed");
});

test("M1 1.2: an order's upload asks for filler words; a Telegram upload doesn't", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX);
  const fromOrder = await seedUpload(db, { status: "received", origin: "web", orderId: "01JORDER00000000000000ZZZZ" });
  const fromTelegram = await seedUpload(db, { status: "received" });
  await transcribeStation({ db, blobs, transcriber, config: testConfig() }, fromOrder);
  await transcribeStation({ db, blobs, transcriber, config: testConfig() }, fromTelegram);
  expect(transcriber.options.map((o) => o.fillerWords ?? false)).toEqual([true, false]);
});

test("a text upload gets a synthetic transcript without calling Deepgram", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX);
  const id = await seedUpload(db, { kind: "idea", mime: "text/plain", r2Key: "inbox/idea/note.txt" });
  await blobs.put("inbox/idea/note.txt", "A refund policy for past lives.", "text/plain");

  const t = await transcribeStation({ db, blobs, transcriber, config: testConfig() }, id);

  expect(transcriber.calls).toHaveLength(0);
  expect([t.engine, t.duration_sec, t.utterances[0]?.text]).toEqual(["synthetic", 0, "A refund policy for past lives."]);
});

const ledgerOf = async (subject: string) =>
  (await db.select().from(spendLedger).where(eq(spendLedger.subject, subject)).orderBy(spendLedger.id)).map((r) => [
    r.kind,
    Number(r.amountUsd.toFixed(5)),
    r.provider,
    r.laneId,
    r.idempotencyKey,
  ]);

test("Deepgram's cost is estimated from the file's size, reserved, then settled at the real duration", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX); // 30 seconds
  // About 10 minutes of phone video at 8 Mbps.
  const id = await seedUpload(db, { status: "received", bytes: 600_000_000, lane: "regen-civics" });
  let during: unknown[] = [];
  transcriber.transcribeUrl = async () => {
    during = await ledgerOf(id);
    return structuredClone(AURA_TAX);
  };
  await transcribeStation({ db, blobs, transcriber, config: testConfig() }, id, { jobKey: `transcribe:${id}:0`, jobId: "01J8XJOB00000000000000000A" });
  const key = `transcribe:${id}:0:transcribe`;
  expect(during).toEqual([["reserve", Number((10 * DEEPGRAM_USD_PER_MINUTE).toFixed(5)), "deepgram", "regen-civics", key]]);
  expect(await ledgerOf(id)).toEqual([
    ["reserve", Number((10 * DEEPGRAM_USD_PER_MINUTE).toFixed(5)), "deepgram", "regen-civics", key],
    ["actual", Number((0.5 * DEEPGRAM_USD_PER_MINUTE).toFixed(5)), "deepgram", "regen-civics", key],
  ]);
  const [row] = await db.select().from(spendLedger).where(eq(spendLedger.subject, id));
  expect([row?.jobId, row?.note]).toEqual(["01J8XJOB00000000000000000A", "transcription"]);
});

test("the Deepgram estimate: audio at a voice note's rate, at least a minute, at most four hours", () => {
  expect(deepgramEstimateUsd(0, "video/mp4")).toBeCloseTo(DEEPGRAM_USD_PER_MINUTE);
  expect(deepgramEstimateUsd(4_800_000, "audio/ogg")).toBeCloseTo(10 * DEEPGRAM_USD_PER_MINUTE);
  expect(deepgramEstimateUsd(1e12, "video/quicktime")).toBeCloseTo(240 * DEEPGRAM_USD_PER_MINUTE);
});

test("a whisper transcript costs nothing", async () => {
  const blobs = new MemoryBlobStore();
  const whisperId = await seedUpload(db, { status: "received" });
  await transcribeStation({ db, blobs, transcriber: new FakeTranscriber({ ...AURA_TAX, engine: "whisper" }), config: testConfig() }, whisperId);
  expect((await ledgerOf(whisperId)).map(([kind, usd]) => [kind, usd])).toEqual([
    ["reserve", Number(DEEPGRAM_USD_PER_MINUTE.toFixed(5))],
    ["actual", 0],
  ]);
});

/** Runs the station on a fresh upload with this transcriber, and returns the ledger's kinds and amounts. */
async function afterFailure(transcriber: FakeTranscriber, error: string | RegExp): Promise<unknown[]> {
  const id = await seedUpload(db, { status: "received" });
  await expect(transcribeStation({ db, blobs: new MemoryBlobStore(), transcriber, config: testConfig() }, id)).rejects.toThrow(error);
  return (await ledgerOf(id)).map(([kind, usd]) => [kind, usd]);
}

test("only a clear refusal before Deepgram processed anything gives the reservation back", async () => {
  const estimate = Number(DEEPGRAM_USD_PER_MINUTE.toFixed(5));
  expect(await afterFailure(new FakeTranscriber(new TranscriptionRefused("Deepgram 401: bad key", 401)), "Deepgram 401")).toEqual([
    ["reserve", estimate],
    ["release", estimate],
  ]);
  // A server error, a dropped connection or a stop may come after Deepgram did the work: it keeps the estimate.
  expect(await afterFailure(new FakeTranscriber(new Error("Deepgram 503")), "Deepgram 503")).toEqual([
    ["reserve", estimate],
    ["actual", estimate],
  ]);
  // So does an answer that came back but can't be read.
  const garbled = new FakeTranscriber(AURA_TAX);
  garbled.transcribeUrl = async () => ({ engine: "deepgram" }) as unknown as typeof AURA_TAX;
  expect(await afterFailure(garbled, /./)).toEqual([
    ["reserve", estimate],
    ["actual", estimate],
  ]);
});

test("a ledger that fails after the call keeps the transcript, and never hides the call's own error", async () => {
  const blobs = new MemoryBlobStore();
  let down = false;
  const flaky = new Proxy(db, {
    get(target, prop, receiver) {
      if (down && prop === "transaction") {
        return () => {
          throw new Error("MySQL went away");
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const ok = new FakeTranscriber(AURA_TAX);
    ok.transcribeUrl = async () => ((down = true), structuredClone(AURA_TAX));
    const id = await seedUpload(db, { status: "received" });
    const t = await transcribeStation({ db: flaky, blobs, transcriber: ok, config: testConfig() }, id);
    expect(t.duration_sec).toBe(30);
    expect((await getUpload(db, id)).status).toBe("transcribed");
    down = false;
    const failing = new FakeTranscriber(AURA_TAX);
    failing.transcribeUrl = async () => {
      down = true;
      throw new TranscriptionRefused("Deepgram 400: bad url", 400);
    };
    const id2 = await seedUpload(db, { status: "received" });
    await expect(transcribeStation({ db: flaky, blobs, transcriber: failing, config: testConfig() }, id2)).rejects.toThrow("Deepgram 400");
    expect(log.mock.calls.map((c) => String(c[0])).filter((m) => m.startsWith("Couldn't record a paid call"))).toHaveLength(2);
  } finally {
    log.mockRestore();
  }
});

test("a text upload pays nothing and writes nothing to the ledger", async () => {
  const blobs = new MemoryBlobStore();
  const id = await seedUpload(db, { kind: "idea", mime: "text/plain", r2Key: "inbox/x/idea.txt" });
  await blobs.put("inbox/x/idea.txt", "An idea.", "text/plain");
  await transcribeStation({ db, blobs, transcriber: new FakeTranscriber(AURA_TAX), config: testConfig() }, id);
  expect(await ledgerOf(id)).toEqual([]);
});

test("transcription waits when the Studio's monthly cap is reached", async () => {
  const blobs = new MemoryBlobStore();
  const transcriber = new FakeTranscriber(AURA_TAX);
  const id = await seedUpload(db, { status: "received" });
  await expect(
    transcribeStation({ db, blobs, transcriber, config: testConfig({ budgets: { ...DEFAULT_MONTHLY_BUDGETS, capUsd: 0 } }) }, id),
  ).rejects.toThrow(BudgetExceeded);
  expect(transcriber.calls).toHaveLength(0);
  expect((await getUpload(db, id)).status).toBe("received");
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

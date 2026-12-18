// Red team M4 (2026-11-19): every Deepgram request is reserved on its own,
// and a retry reuses Deepgram's saved answer instead of paying again.
// Deepgram's /v1/listen takes no idempotency key (its API reference lists
// only Authorization and Content-Type, and request_id only in responses), so
// the raw response is checkpointed in R2 by the paid-call key.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { spendLedger } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { defaultRecipe } from "../../shared/stations.ts";
import { DEEPGRAM_USD_PER_MINUTE, DeepgramTranscriber } from "../../stations/02-transcribe/deepgram.ts";
import { deepgramCheckpointKey, deepgramEstimateUsd, transcribeMedia } from "../../stations/02-transcribe/station.ts";
import { FallbackTranscriber } from "../../stations/02-transcribe/transcriber.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedUpload } from "../helpers/seed.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());
beforeEach(async () => {
  await db.delete(spendLedger);
});

const config = testConfig();
const RESPONSE = { metadata: { duration: 120 }, results: { utterances: [{ start: 0, end: 1, speaker: 0, transcript: "Hi.", words: [{ word: "hi", punctuated_word: "Hi.", start: 0, end: 1 }] }] } };

/** A Deepgram whose answers are these statuses in turn (200 answers RESPONSE). */
function deepgramAnswering(...statuses: number[]) {
  const calls: number[] = [];
  const fetchImpl = (async () => {
    const status = statuses[calls.length] ?? 200;
    calls.push(status);
    return status === 200 ? new Response(JSON.stringify(RESPONSE), { status }) : new Response("busy", { status });
  }) as unknown as typeof fetch;
  return { calls, transcriber: new FallbackTranscriber(new DeepgramTranscriber("key", "nova-3", fetchImpl), null, 0) };
}

const ledger = async () => (await db.select().from(spendLedger).orderBy(spendLedger.id)).map((r) => [r.kind, r.amountUsd, r.idempotencyKey]);

test("Deepgram failing once, then answering: two requests, two reservations, each settled on its own", async () => {
  const id = await seedUpload(db, { status: "received" });
  const up = await getUpload(db, id);
  const { calls, transcriber } = deepgramAnswering(503, 200);
  const t = await transcribeMedia({ db, blobs: new MemoryBlobStore(), config }, up, transcriber, defaultRecipe(config, "transcribe"), { key: "transcribe:x:0:transcribe" });
  expect(calls).toEqual([503, 200]);
  expect(t.duration_sec).toBe(120);
  const estimate = Number(deepgramEstimateUsd(up.bytes, up.mime).toFixed(6));
  expect(await ledger()).toEqual([
    ["reserve", estimate, "transcribe:x:0:transcribe"],
    // The 503 may have come after Deepgram did the work: it keeps its estimate.
    ["actual", estimate, "transcribe:x:0:transcribe"],
    ["reserve", estimate, "transcribe:x:0:transcribe#2"],
    ["actual", Number((2 * DEEPGRAM_USD_PER_MINUTE).toFixed(6)), "transcribe:x:0:transcribe#2"],
  ]);
});

test("a retry after Deepgram answered (the job crashed before the transcript was saved) reads the saved answer and pays nothing", async () => {
  const id = await seedUpload(db, { status: "received" });
  const up = await getUpload(db, id);
  const blobs = new MemoryBlobStore();
  const key = "transcribe:y:0:transcribe";
  const first = deepgramAnswering(200);
  await transcribeMedia({ db, blobs, config }, up, first.transcriber, defaultRecipe(config, "transcribe"), { key });
  expect(await blobs.head(deepgramCheckpointKey(key))).not.toBeNull();
  const retry = deepgramAnswering(200);
  const t = await transcribeMedia({ db, blobs, config }, up, retry.transcriber, defaultRecipe(config, "transcribe"), { key });
  expect(retry.calls).toEqual([]);
  expect(t.utterances[0]?.text).toBe("Hi.");
  expect((await db.select().from(spendLedger).where(eq(spendLedger.kind, "reserve"))).length).toBe(1);
});

test("an answer is kept only once Deepgram has given one: a refusal saves nothing", async () => {
  const id = await seedUpload(db, { status: "received" });
  const up = await getUpload(db, id);
  const blobs = new MemoryBlobStore();
  const { transcriber } = deepgramAnswering(401, 401);
  await expect(transcribeMedia({ db, blobs, config }, up, transcriber, defaultRecipe(config, "transcribe"), { key: "transcribe:z:0:transcribe" })).rejects.toThrow("Deepgram 401");
  expect(await blobs.head(deepgramCheckpointKey("transcribe:z:0:transcribe"))).toBeNull();
  expect((await ledger()).map(([kind]) => kind)).toEqual(["reserve", "release", "reserve", "release"]);
});

// QA M9 (fix-flow, 2026-11-19): G0 needs transcripts, not mezzanines. The
// mezzanine (and nothing else of making's picture work) runs before G0's
// Approve; after it, each source's mezzanine is queued once, at the lowest
// priority, outside the flow. Two sources normalize at once by default.
// (The FLAC's early hand-off to transcription is tests/integration/normalize.test.ts.)
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { concurrencyOf } from "../../shared/config.ts";
import { jobs } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { enqueueMakingMedia } from "../../stations/09-normalize/steps.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("no mezzanine before G0; after Approve, one per source at the lowest priority, queued once", async () => {
  await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2] }])), success({ pieces: [modelPiece()], shoot_list: [], questions: [], deferred: [] }));
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  expect(gate?.status).toBe("open");
  expect(await t.db.select().from(jobs).where(eq(jobs.kind, "mezz"))).toEqual([]);
  await t.app.handle(button(`g:${gate!.id}:a`));
  await t.app.drain(200);
  const mezz = await t.db.select().from(jobs).where(eq(jobs.kind, "mezz"));
  expect(mezz.map((j) => [j.subject, j.priority, j.parentId]).sort()).toEqual([
    [SOURCE_A, -10, null],
    [SOURCE_B, -10, null],
  ]);
  expect(await enqueueMakingMedia(t.db, ORDER_ID, "divine-union")).toBe(0);
});

test("two sources normalize at once unless JOB_CONCURRENCY says otherwise", () => {
  expect(concurrencyOf({ jobConcurrency: {} }, "normalize")).toBe(2);
  expect(concurrencyOf({ jobConcurrency: { normalize: 1 } }, "normalize")).toBe(1);
  expect(concurrencyOf({ jobConcurrency: {} }, "mezz")).toBe(1);
});

// QA (2026-11-19, branch claude/qa-e2e): the dead ends after a failure.
// Each case is what Rye can actually do from Telegram today. They are written
// as the behavior Rye needs, so they FAIL until it exists.
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { jobs, orderFiles, orders, pieces, uploads } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { createDraft, getOrder, registerFile, requestSend, setBriefText } from "../../shared/orders.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { button, command, text } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { ORDER_ID, SOURCE_A, SOURCE_B, modelPiece, routeOut, seedOrder } from "../helpers/order-plans.ts";
import { fakeTranscript } from "../helpers/order-plans.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const planRuns = () => [
  success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1, 2] }])),
  success({ pieces: [modelPiece({ intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }),
];

test("a source that fails to transcribe twice fails the order; /retry of that upload should bring the order back", async () => {
  const { seq } = await seedOrder(t.db, t.blobs, { status: "submitted", sources: [{ sourceId: SOURCE_A }, { sourceId: SOURCE_B, status: "received" }] });
  t.transcriber.result = new Error("Deepgram 503 Service Unavailable");
  await t.app.drain();
  expect(await getOrder(t.db, ORDER_ID)).toMatchObject({ status: "failed", failedStage: "transcribe" });
  const [b] = await t.db.select().from(uploads).where(eq(uploads.sourceId, SOURCE_B));
  expect(t.messenger.texts()).toContain(`Order ${seq} stopped at transcribe: upload #${b!.seq} failed to transcribe`);

  // Rye does what the failure message says: /retry <upload>.
  t.transcriber.result = fakeTranscript();
  t.agent.enqueue(...planRuns());
  await t.app.handle(command("retry", String(b!.seq)));
  await t.app.drain();
  expect((await t.db.select().from(uploads).where(eq(uploads.sourceId, SOURCE_B)))[0]?.status).toBe("transcribed");
  // Expected: the order picks up where it stopped and its plan card arrives. Observed: it stays failed forever.
  expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
});

test("an Edit whose note is sent as a plain message (not a swipe-reply) still replans", async () => {
  await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(...planRuns());
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:r`));
  expect(t.messenger.sent.at(-1)?.text).toMatch(/What should change/);
  t.agent.enqueue(success({ pieces: [modelPiece({ keep: 1, intent: "The aura tax, shorter" })], shoot_list: [], questions: [], deferred: [] }));
  // Rye types his note as a new message, as most people do on a phone.
  await t.app.handle(text("Make it shorter.", 77, null));
  await t.app.drain();
  const said = t.messenger.texts().slice(-3);
  console.log("QA27-2", JSON.stringify({ said, gate: await latestGate(t.db, ORDER_ID) }));
  // Expected: plan v2. Observed: the gate is already decided (redo) with no note, and the order sits in planning or plan_review with no way back.
  expect({ status: (await getOrder(t.db, ORDER_ID))?.status, planVersion: (await getOrder(t.db, ORDER_ID))?.planVersion, said }).toMatchObject({ status: "plan_review", planVersion: 2 });
});

test("a piece that fails in production still lets the order finish, and Rye hears about it", async () => {
  await seedOrder(t.db, t.blobs, { status: "submitted" });
  t.agent.enqueue(
    success(routeOut([{ lane: "divine-union", series: null, ask: "two shorts", videos: [1] }])),
    success({ pieces: [modelPiece({ intent: "One", length_sec: { min: 3, max: 30 } }), modelPiece({ intent: "Two", length_sec: { min: 3, max: 30 } })], shoot_list: [], questions: [], deferred: [] }),
  );
  await t.app.drain();
  const gate = await latestGate(t.db, ORDER_ID);
  await t.app.handle(button(`g:${gate!.id}:a`));
  // Mining dies on every attempt (a Claude outage): every piece fails at mine.
  t.agent.otherwise(() => {
    throw new Error("Claude API overloaded");
  });
  for (let i = 0; i < 8; i++) {
    try {
      await t.app.drain(200);
    } catch {
      /* busy */
    }
    await t.db.update(jobs).set({ runAfter: new Date(0) }).where(inArray(jobs.status, ["queued", "failed"]));
  }
  const ps = await t.db.select().from(pieces).where(eq(pieces.orderId, ORDER_ID));
  const [o] = await t.db.select().from(orders).where(eq(orders.id, ORDER_ID));
  const told = t.messenger.texts().filter((s) => /fail|couldn|stopped|dead/i.test(s));
  console.log("QA27-3", JSON.stringify({ pieces: ps.map((p) => [p.status, p.step, p.failedStage, p.lastError]), order: o!.status, texts: t.messenger.texts(), jobs: (await t.db.select().from(jobs)).map((j) => [j.kind, j.status, j.attempts]) }));
  // Expected: Rye is told each piece failed and how to retry; the order isn't stuck in producing forever.
  expect({ pieces: ps.map((p) => p.status), order: o!.status, toldRye: told.length > 0 }).toMatchObject({ toldRye: true });
  expect(o!.status).not.toBe("producing");
});

test("dropping the same video again in a new order (the natural workaround for a dead order) gets planned", async () => {
  // Order 1: one video, finished understanding (seeded).
  await seedOrder(t.db, t.blobs, { status: "submitted", sources: [{ sourceId: SOURCE_A }] });
  t.agent.enqueue(success(routeOut([{ lane: "divine-union", series: null, ask: "shorts", videos: [1] }])), success({ pieces: [modelPiece({ intent: "The aura tax" })], shoot_list: [], questions: [], deferred: [] }));
  await t.app.drain();
  expect((await getOrder(t.db, ORDER_ID))?.status).toBe("plan_review");
  const [fileA] = await t.db.select().from(orderFiles).where(eq(orderFiles.sourceId, SOURCE_A));
  // Order 2, in Regen Civics: he picks the same file again; the page sends the same fingerprint.
  const deps = { db: t.db, blobs: t.blobs, multipart: t.s3, messenger: t.messenger, partSize: 1000 };
  const draft = await createDraft(deps, { lane: "regen-civics", toggles: { shorts: true, longform: false, rush: false } });
  const ticket = await registerFile(deps, draft.id, { name: fileA!.filename, size: fileA!.bytes, type: "video/quicktime", lastModified: fileA!.lastModified, fingerprint: fileA!.fingerprint });
  expect(ticket.status).toBe("reused");
  await setBriefText(deps, draft.id, "Two shorts for me from this one.");
  await requestSend(deps, draft.id);
  t.agent.enqueue(success(routeOut([{ lane: "regen-civics", series: null, ask: "two shorts", videos: [1] }])), success({ pieces: [modelPiece({ intent: "Mine", platforms: ["instagram_reel"] })], shoot_list: [], questions: [], deferred: [] }));
  for (let i = 0; i < 6; i++) {
    try {
      await t.app.drain(200);
    } catch {
      /* busy */
    }
    await t.db.update(jobs).set({ runAfter: new Date(0) }).where(inArray(jobs.status, ["queued", "failed"]));
  }
  const second = await getOrder(t.db, draft.id);
  const ups = await t.db.select({ s: uploads.sourceId, o: uploads.orderId, st: uploads.status }).from(uploads);
  const js = (await t.db.select().from(jobs)).map((j) => [j.kind, j.subject.slice(-6), j.status]);
  console.log("QA27-4", JSON.stringify({ status: second?.status, lastError: second?.lastError, texts: t.messenger.texts().slice(-4), ups, js }));
  // Expected: plan_review. Observed: see QA27-4.
  expect(second?.status).toBe("plan_review");
});

// M1 1.1: an order on the drop page, from draft to submitted, on MySQL. Send
// may come first; the order is submitted once every source is safe and a
// brief exists, and Telegram hears once. Cancel, the sweep, the brief's note.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { putJson } from "../../shared/blob.ts";
import { feedbackEvents, orderFiles, transcripts } from "../../shared/db/schema.ts";
import {
  OrderError,
  abortFile,
  cancelDraft,
  completeFile,
  createDraft,
  getOrder,
  latestDraft,
  recordBriefFeedback,
  registerFile,
  requestSend,
  setBriefText,
  sweepLine,
  sweepOrders,
  trySubmit,
  updateDraft,
  type OrderDeps,
} from "../../shared/orders.ts";
import { syntheticTranscript } from "../../shared/transcript.ts";
import { makeOrderDeps, putAll, sourceFile } from "../helpers/orders.ts";

let t: Awaited<ReturnType<typeof makeOrderDeps>>;
let deps: OrderDeps;
beforeEach(async () => {
  t = await makeOrderDeps();
  deps = t.deps;
});
afterEach(() => t.cleanup());

const TOGGLES = { shorts: true, longform: false, rush: false };
const HOUR = 3600_000;
const later = (ms: number) => (t.clock.now = new Date(t.clock.now.getTime() + ms));

async function uploaded(orderId: string, name: string, size = 1500) {
  const f = sourceFile(name, size);
  const ticket = await putAll(t.s3, deps, orderId, f);
  return { ...ticket, f };
}

test("draft to submitted only once Send was asked, every source is complete and a brief exists", async () => {
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  expect(order).toMatchObject({ status: "draft", lane: "regen-civics", createdBy: "rye", toggles: TOGGLES });
  const a = await uploaded(order.id, "a.mov");
  const b = await uploaded(order.id, "b.mov");
  await completeFile(deps, a.fileId, a.parts);

  // No Send yet.
  await completeFile(deps, b.fileId, b.parts);
  expect((await getOrder(t.db, order.id))?.status).toBe("draft");
  // Send, but no brief.
  const waiting = await requestSend(deps, order.id);
  expect(waiting).toMatchObject({ submitted: false, waitingFor: { files: 0, brief: true } });
  expect((await getOrder(t.db, order.id))?.sendRequestedAt).toEqual(t.clock.now);
  // The brief is the last thing: it submits.
  const res = await setBriefText(deps, order.id, "  never use music on Regen Civics  ");
  expect(res.submitted).toBe(true);
  const o = await getOrder(t.db, order.id);
  expect(o).toMatchObject({ status: "submitted", briefText: "never use music on Regen Civics", submittedAt: t.clock.now });
  expect(t.messenger.texts()).toEqual(["Order 1: 2 videos, 0.0 GB, brief: 'never use music on Regen Civics'. Planning now."]);
  expect(o?.tgAckMessageId).toBe(t.messenger.sent[0]?.id);
  // Nothing moves it twice.
  expect(await trySubmit(deps, order.id)).toBe(false);
  expect(t.messenger.sent).toHaveLength(1);
});

test("Send before the last file finishes: the last complete submits it, with one ack", async () => {
  const order = await createDraft(deps, { lane: "divine-union", toggles: TOGGLES });
  const a = await uploaded(order.id, "a.mov", 2500);
  const b = await uploaded(order.id, "b.mov");
  await completeFile(deps, a.fileId, a.parts);
  await setBriefText(deps, order.id, "x".repeat(130));
  const res = await requestSend(deps, order.id);
  expect(res).toMatchObject({ submitted: false, waitingFor: { files: 1, brief: false } });
  expect(t.messenger.sent).toHaveLength(0);
  const done = await completeFile(deps, b.fileId, b.parts);
  expect(done.submitted).toBe(true);
  expect((await getOrder(t.db, order.id))?.status).toBe("submitted");
  expect(t.messenger.texts()).toEqual([`Order 1: 2 videos, 0.0 GB, brief: '${"x".repeat(120)}...'. Planning now.`]);
  // Too late for more files once it is submitted.
  await expect(registerFile(deps, order.id, sourceFile("c.mov", 10).input)).rejects.toMatchObject({ status: 409 });
});

test("the ack adds up the sizes, counts reused files, and reads a voice brief as a voice note", async () => {
  const first = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const a = await uploaded(first.id, "a.mov");
  await completeFile(deps, a.fileId, a.parts);
  await setBriefText(deps, first.id, "first");
  await requestSend(deps, first.id);
  t.messenger.clear();

  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const reused = await registerFile(deps, order.id, a.f.input);
  expect(reused.status).toBe("reused");
  // 14.2 GB, as the plan's example: the bytes the order holds, whether uploaded or reused.
  await t.db.update(orderFiles).set({ bytes: 14_200_000_000 - 1500 }).where(eq(orderFiles.id, reused.fileId));
  const b = await uploaded(order.id, "b.mov");
  await completeFile(deps, b.fileId, b.parts);
  const voice = sourceFile("brief.m4a", 500, "audio/mp4");
  const ticket = await registerFile(deps, order.id, { ...voice.input, role: "brief" });
  if (ticket.status !== "uploading" || ticket.role !== "brief") throw new Error("expected a brief upload");
  await t.s3.put(ticket.putUrl, voice.body);
  await requestSend(deps, order.id);
  expect((await getOrder(t.db, order.id))?.status).toBe("draft");
  const done = await completeFile(deps, ticket.fileId, []);
  expect(done.submitted).toBe(true);
  expect(t.messenger.texts()).toEqual(["Order 2: 2 videos, 14.2 GB, brief: voice note. Planning now."]);
});

test("aborted sources don't hold the order up, but it needs at least one source", async () => {
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  await setBriefText(deps, order.id, "just this one");
  const a = await uploaded(order.id, "a.mov");
  const b = await uploaded(order.id, "b.mov");
  await requestSend(deps, order.id);
  await abortFile(deps, a.fileId);
  await abortFile(deps, b.fileId);
  expect((await getOrder(t.db, order.id))?.status).toBe("draft");
  const c = await uploaded(order.id, "c.mov");
  expect((await completeFile(deps, c.fileId, c.parts)).submitted).toBe(true);
});

test("cancel: open multiparts are aborted and the draft is killed; a submitted order can't be cancelled", async () => {
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const a = await registerFile(deps, order.id, sourceFile("a.mov", 1500).input);
  if (a.status !== "uploading" || a.role !== "source") throw new Error("expected an upload");
  await cancelDraft(deps, order.id);
  expect((await getOrder(t.db, order.id))?.status).toBe("killed");
  expect(t.s3.aborted).toEqual([a.uploadId]);
  const [row] = await t.db.select().from(orderFiles).where(eq(orderFiles.id, a.fileId));
  expect(row?.status).toBe("aborted");
  expect(await latestDraft(t.db)).toBeNull();

  const sent = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const b = await uploaded(sent.id, "b.mov");
  await completeFile(deps, b.fileId, b.parts);
  await setBriefText(deps, sent.id, "go");
  await requestSend(deps, sent.id);
  await expect(cancelDraft(deps, sent.id)).rejects.toThrow(OrderError);
});

test("a draft's lane and toggles can change until it is sent; the latest draft is the one a reopened page continues", async () => {
  const old = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  later(1000);
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  expect((await latestDraft(t.db))?.id).toBe(order.id);
  await updateDraft(deps, order.id, { lane: "divine-union", toggles: { shorts: false, longform: true, rush: true } });
  expect(await getOrder(t.db, order.id)).toMatchObject({ lane: "divine-union", rush: true, toggles: { shorts: false, longform: true, rush: true } });
  await cancelDraft(deps, order.id);
  expect((await latestDraft(t.db))?.id).toBe(old.id);
  await expect(updateDraft(deps, order.id, { lane: "regen-civics" })).rejects.toMatchObject({ status: 409 });
});

test("the sweep aborts multiparts idle for 2 days and kills drafts idle for 7, telling Rye once", async () => {
  const live = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const stale = await registerFile(deps, live.id, sourceFile("a.mov", 1500).input);
  if (stale.status !== "uploading" || stale.role !== "source") throw new Error("expected an upload");
  later(47 * HOUR);
  expect(await sweepOrders(deps)).toMatchObject({ aborted: 0, killed: [] });
  later(2 * HOUR);
  const busy = await registerFile(deps, live.id, sourceFile("b.mov", 1500).input);
  expect(await sweepOrders(deps)).toMatchObject({ aborted: 1, killed: [] });
  expect(t.s3.aborted).toEqual([stale.uploadId]);
  expect(t.messenger.sent).toHaveLength(0);

  // A week after the last activity on the order or its files, the draft goes.
  later(6 * 24 * HOUR);
  expect(await sweepOrders(deps)).toMatchObject({ killed: [] });
  later(2 * 24 * HOUR);
  const res = await sweepOrders(deps);
  expect(res.killed).toEqual([live.seq]);
  expect((await getOrder(t.db, live.id))?.status).toBe("killed");
  if (busy.status !== "uploading" || busy.role !== "source") throw new Error("expected an upload");
  expect(t.s3.aborted).toContain(busy.uploadId);
  // Both uploads were already stopped at 2 days idle, so dropping the order stopped none.
  expect(t.messenger.texts()).toEqual([`Dropped unsent order ${live.seq}: nothing done on it for a week. No uploads were running.`]);
  expect(await sweepOrders(deps)).toMatchObject({ aborted: 0, killed: [] });
  expect(t.messenger.sent).toHaveLength(1);
});

test("the sweep's line says exactly what it cleared and what it kept", () => {
  expect(sweepLine([12], 0, 0)).toBe("Dropped unsent order 12: nothing done on it for a week. No uploads were running.");
  expect(sweepLine([12, 13, 14], 3, 1)).toBe(
    "Dropped unsent orders 12, 13 and 14: nothing done on them for a week. Stopped 3 unfinished uploads; their parts are deleted. 1 finished video stays in the Studio.",
  );
  expect(sweepLine([12, 13], 1, 2)).toBe(
    "Dropped unsent orders 12 and 13: nothing done on them for a week. Stopped 1 unfinished upload; its parts are deleted. 2 finished videos stay in the Studio.",
  );
});

test("at most 3 open drafts at once", async () => {
  for (let i = 0; i < 3; i++) await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  await expect(createDraft(deps, { lane: "regen-civics", toggles: TOGGLES })).rejects.toMatchObject({ status: 409, code: "too_many_drafts" });
  const open = await latestDraft(t.db);
  await cancelDraft(deps, open!.id);
  expect((await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES })).status).toBe("draft");
});

test("the brief and its transcript become one taste note for the order, once", async () => {
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  const a = await uploaded(order.id, "a.mov");
  await completeFile(deps, a.fileId, a.parts);
  await setBriefText(deps, order.id, "never use music on Regen Civics");
  const voice = sourceFile("brief.m4a", 500, "audio/mp4");
  const ticket = await registerFile(deps, order.id, { ...voice.input, role: "brief" });
  if (ticket.status !== "uploading" || ticket.role !== "brief") throw new Error("expected a brief upload");
  await t.s3.put(ticket.putUrl, voice.body);
  const done = await completeFile(deps, ticket.fileId, []);
  await requestSend(deps, order.id);
  expect((await getOrder(t.db, order.id))?.status).toBe("submitted");

  // The voice brief isn't transcribed yet: the note waits for it.
  const notes = () => t.db.select().from(feedbackEvents).where(and(eq(feedbackEvents.target, `order:${order.id}`)));
  expect(await notes()).toHaveLength(0);
  expect(await recordBriefFeedback(deps, order.id)).toBe(false);

  const briefId = done.file.sourceId ?? "";
  await putJson(t.blobs, `transcripts/${briefId}.json`, syntheticTranscript("and keep the pirate bits"));
  await t.db.insert(transcripts).values({ sourceId: briefId, r2Key: `transcripts/${briefId}.json`, engine: "synthetic", durationSec: 3, wordCount: 5, speakers: 1 });
  const swept = await sweepOrders(deps);
  expect(swept.briefNotes).toBe(1);
  const [note] = await notes();
  expect(note).toMatchObject({
    lane: "regen-civics",
    kind: "taste",
    stage: "order",
    via: "web",
    by: "rye",
    text: "never use music on Regen Civics\n\nVoice brief: and keep the pirate bits",
  });
  expect(await recordBriefFeedback(deps, order.id)).toBe(false);
  expect((await sweepOrders(deps)).briefNotes).toBe(0);
  expect(await notes()).toHaveLength(1);
});

test("a text-only brief becomes its note at submit", async () => {
  const order = await createDraft(deps, { lane: "divine-union", toggles: TOGGLES });
  const a = await uploaded(order.id, "a.mov");
  await completeFile(deps, a.fileId, a.parts);
  await setBriefText(deps, order.id, "make Bertrand sweat");
  await requestSend(deps, order.id);
  const rows = await t.db.select().from(feedbackEvents);
  expect(rows.map((r) => [r.target, r.stage, r.kind, r.text])).toEqual([[`order:${order.id}`, "order", "taste", "make Bertrand sweat"]]);
});

test("a brief over 4000 characters or a bad lane is refused", async () => {
  const order = await createDraft(deps, { lane: "regen-civics", toggles: TOGGLES });
  await expect(setBriefText(deps, order.id, "x".repeat(4001))).rejects.toMatchObject({ status: 413 });
  await expect(createDraft(deps, { lane: "nope" as "regen-civics", toggles: TOGGLES })).rejects.toMatchObject({ status: 400 });
});

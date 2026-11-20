// End-to-end flows through the wired app that the acceptance tests don't cover.
import { desc, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { gates } from "../../shared/db/schema.ts";
import { latestGate } from "../../shared/gates.ts";
import { getClip, getUpload } from "../../shared/repo.ts";
import { longformOf, modelClip, modelOutput, transcriptOf } from "../helpers/builders.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
afterEach(() => t.cleanup());

async function cardOut(): Promise<string> {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  return `${t.agent.requests[0]?.sourceId}-c01`;
}

test("a recording, once cut, says how many cards wait for Saturday", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  expect(t.messenger.texts()).toContain("#1 ready: 1 card. They go out Saturday 9:00, or now with /rush 1.");
});

test("a failed cut is announced, and /retry picks up after the last saved file", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput({ longform: longformOf() })));
  t.renderer.failNext(/-longform-/);
  await t.app.handle(video());
  await t.app.drain();
  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect(t.messenger.texts().at(-1)).toBe(
    `Failed: #1 at cut (${sourceId}).\nffmpeg exited with code 1: Invalid data found when processing input\n/retry 1`,
  );

  await t.app.handle(command("retry", "1"));
  expect(t.messenger.texts().at(-1)).toBe("Retrying #1 from the cut.");
  await t.app.drain();

  expect([t.renderer.shorts.length, t.renderer.longforms.length]).toEqual([1, 2]);
  expect((await getUpload(t.db, sourceId)).status).toBe("cut");
  expect(t.messenger.texts().at(-1)).toBe("#1 ready: 2 cards. They go out Saturday 9:00, or now with /rush 1.");
});

test("/kill stops a cut in flight and stays quiet about it", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  let started!: () => void;
  const rendering = new Promise<void>((resolve) => {
    started = resolve;
  });
  t.renderer.renderShort = (req) =>
    new Promise((_resolve, reject) => {
      started();
      req.signal?.addEventListener("abort", () => reject(new Error("ffmpeg was stopped")));
    });
  await t.app.handle(video());

  const draining = t.app.drain();
  await rendering;
  await t.app.handle(command("kill", "1"));
  await draining;

  expect((await getUpload(t.db, t.agent.requests[0]?.sourceId ?? "")).status).toBe("killed");
  expect(t.messenger.texts().at(-1)).toBe("Killed #1.");
  expect(t.messenger.find(/failed/i)).toBeUndefined();
});

test("Redo end to end: button, note, re-run, fresh card", async () => {
  t = await makeTestApp();
  const clipId = await cardOut();
  await t.app.handle(button(`r:${clipId}`));
  const prompt = t.messenger.find(/^One line for #1-1/);

  t.agent.enqueue(success(modelClip({ hook_line: "Your aura owes us.", start: 15.0 })));
  await t.app.handle(text("open on the price", 50, prompt?.id ?? null));
  expect(t.messenger.texts()).toContain("Redoing #1-1.");
  await t.app.drain();

  const row = await getClip(t.db, clipId);
  expect([row.state, row.redoCount, row.redoNote]).toEqual(["in_review", 1, null]);
  expect(t.messenger.cards().at(-1)?.text).toContain("Hook (spoken): Your aura owes us.");
});

test("a failed Redo leaves the original card working", async () => {
  t = await makeTestApp();
  const clipId = await cardOut();
  await t.app.handle(button(`r:${clipId}`));
  const prompt = t.messenger.find(/^One line for #1-1/);
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.3, turns: 12 });
  await t.app.handle(text("funnier", 51, prompt?.id ?? null));
  await t.app.drain();
  expect(t.messenger.find(/^Redo failed for #1-1: redo stopped: error_max_turns/)).toBeDefined();
  expect((await getClip(t.db, clipId)).state).toBe("in_review");
});

test("an emergency phrase pings Rye right after transcription, even if no brief follows", async () => {
  t = await makeTestApp({
    transcript: transcriptOf([
      { at: 0.5, text: "Welcome back to the field." },
      { at: 12.4, text: "There is a tax on your aura." },
      { at: 15.0, text: "The aura tax is four hundred. Per aura." },
      { at: 20.0, text: "We accept gratitude units." },
      { at: 26.0, text: "Honestly some days I want to die." },
    ]),
  });
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.3, turns: 12 });
  await t.app.handle(video());
  await t.app.drain();
  const texts = t.messenger.texts();
  const ping = texts.indexOf("Emergency flag in #1: emergency: 'want to die' at 27.2s. Look at this one yourself.");
  expect(ping).toBeGreaterThan(-1);
  expect(ping).toBeLessThan(texts.findIndex((m) => m.startsWith("Failed: #1 at story brain")));
});

test("a note that arrives mid-run gets a second run with the note in it", async () => {
  t = await makeTestApp();
  t.agent.enqueue(async () => {
    await t.app.handle(text("open on the price"));
    return success(modelOutput());
  }, success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  expect(t.agent.requests[1]?.prompt).toContain('Rye\'s note:\n<data name="note">\nopen on the price\n</data>');
  expect(t.messenger.texts().slice(-3)).toEqual([
    "Added that note to #1.",
    "Your note on #1 came in mid-run. Running the story brain again with it.",
    "#1 ready: 1 card. They go out Saturday 9:00, or now with /rush 1.",
  ]);
});

test("a failure after the cut still reaches Rye", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  t.messenger.failNext(/^#1 ready/);
  await t.app.handle(video());
  await t.app.drain();
  expect(t.messenger.texts().at(-1)).toBe(
    "#1 is cut, but a step after that failed: Telegram: 502 Bad Gateway. The cards are saved; /rush 1 sends them now.",
  );
});

test("a deploy mid-run hands the upload to the next process without a failure notice", async () => {
  t = await makeTestApp();
  let started!: () => void;
  const running = new Promise<void>((resolve) => {
    started = resolve;
  });
  t.agent.enqueue(
    (req) =>
      new Promise((resolve) => {
        started();
        req.signal?.addEventListener("abort", () => resolve({ outcome: "aborted", output: null, costUsd: 0, turns: 0 }));
      }),
  );
  await t.app.handle(video());
  t.app.start(10);
  await running;
  await t.app.stop(50);
  const up = await getUpload(t.db, t.agent.requests[0]?.sourceId ?? "");
  expect([up.status, up.leaseUntil]).toEqual(["transcribed", null]);
  expect(t.messenger.find(/^Failed:/)).toBeUndefined();
});

test("a Drive folder the service account can't read is reported at boot", async () => {
  t = await makeTestApp();
  expect(await t.app.checkDrive()).toBe(true);
  t.drive.folderError = new Error("File not found: folder-1. Share the folder with bot@example.iam.gserviceaccount.com as Viewer.");
  expect(await t.app.checkDrive()).toBe(false);
  expect(t.messenger.texts()).toEqual([
    "Can't read the Drive folder, so Drive uploads won't arrive: File not found: folder-1. Share the folder with bot@example.iam.gserviceaccount.com as Viewer.",
  ]);
});

test("after a failed Redo, the original card's own buttons decide its reopened gate", async () => {
  t = await makeTestApp();
  const clipId = await cardOut();
  const approve = t.messenger.videos()[0]?.opts.buttons?.[0]?.find((b) => b.text === "Approve")?.data ?? "";
  const redo = t.messenger.videos()[0]?.opts.buttons?.[0]?.find((b) => b.text === "Redo")?.data ?? "";
  expect(approve).toMatch(/^g:[0-9A-Z]{26}:a$/);
  await t.app.handle(button(redo));
  const prompt = t.messenger.find(/^One line for #1-1/);
  t.agent.enqueue({ outcome: "error_max_turns", output: null, costUsd: 0.3, turns: 12 });
  await t.app.handle(text("funnier", 51, prompt?.id ?? null));
  await t.app.drain();
  expect(t.messenger.find(/^Redo failed for #1-1/)).toBeDefined();
  t.messenger.clear();

  await t.app.handle(button(approve));
  expect(t.messenger.answers).toEqual([{ callbackId: "cb-1", text: "Approved" }]);
  expect((await getClip(t.db, clipId)).state).toBe("approved");
  expect(await latestGate(t.db, clipId)).toMatchObject({ status: "approved", version: 4 });
});

test("a Redo whose new card fails to send puts the original card back, and that card still decides", async () => {
  t = await makeTestApp();
  const clipId = await cardOut();
  const original = t.messenger.videos()[0]?.opts.buttons?.[0] ?? [];
  const data = (text: string) => original.find((b) => b.text === text)?.data ?? "";
  await t.app.handle(button(data("Redo")));
  const prompt = t.messenger.find(/^One line for #1-1/);
  t.agent.enqueue(success(modelClip({ start: 15.0, hook_line: "The aura tax is four hundred." })));
  // The redone card is rendered and saved, then Telegram drops the send.
  t.messenger.failNext(/^#1-1 .*0:15\.0/);
  await t.app.handle(text("start on the price", 52, prompt?.id ?? null));
  await t.app.drain();
  expect(t.messenger.find(/^Redo failed for #1-1: .*Bad Gateway.*The original card still works\.$/)).toBeDefined();
  const [newest] = await t.db.select().from(gates).where(eq(gates.subjectRef, clipId)).orderBy(desc(gates.openedAt), desc(gates.id)).limit(1);
  expect(newest).toMatchObject({ status: "expired", tgMessageId: null });
  t.messenger.clear();

  await t.app.handle(button(data("Approve")));
  expect(t.messenger.answers).toEqual([{ callbackId: "cb-1", text: "Approved" }]);
  expect((await getClip(t.db, clipId)).state).toBe("approved");
});

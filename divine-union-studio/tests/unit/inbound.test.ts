import { afterEach, beforeEach, expect, test } from "vitest";
import { uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { transitionUpload } from "../../shared/status.ts";
import { modelOutput } from "../helpers/builders.ts";
import { command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("text within an hour of a video is that video's note", async () => {
  await t.app.handle(video());
  await t.app.handle(text("cut it hard"));
  const [up] = await t.db.select().from(uploads);
  expect(up?.note).toBe("cut it hard");
  expect(t.messenger.texts()).toContain("Added that note to #1.");
});

test("a late note on a briefed upload re-runs the story brain if no card has gone out", async () => {
  t.agent.enqueue(success(modelOutput()), success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const ack = t.messenger.find(/^Got it\./);
  await t.app.handle(text("make it about the late fee", 7, ack?.id ?? null));
  expect(t.messenger.texts()).toContain("Added that note to #1. Re-running the story brain with it.");
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(2);
  expect(t.agent.requests[1]?.prompt).toContain("Rye's note: make it about the late fee");
});

test("a late note after cards went out says to use Redo", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  await t.app.handle(text("tighter"));
  expect(t.messenger.texts()).toContain("Saved the note on #1, but its cards are already out. Use Redo on a card to apply it.");
});

test("a late note on a cut upload re-runs the story brain if no card has gone out", async () => {
  t.agent.enqueue(success(modelOutput()), success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const [up] = await t.db.select().from(uploads);
  await transitionUpload(t.db, up?.sourceId ?? "", "cut");
  await t.app.handle(text("make it about the late fee"));
  expect(t.messenger.texts()).toContain("Added that note to #1. Re-running the story brain with it.");
  await t.app.drain();
  expect(t.agent.requests[1]?.prompt).toContain("Rye's note: make it about the late fee");
});

test("a late note on a cut upload whose cards are out says to use Redo", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  const [up] = await t.db.select().from(uploads);
  await transitionUpload(t.db, up?.sourceId ?? "", "cut");
  await t.app.handle(text("tighter"));
  expect(t.messenger.texts()).toContain("Saved the note on #1, but its cards are already out. Use Redo on a card to apply it.");
});

test("a file over 20 MB is sent to the Drive folder instead", async () => {
  await t.app.handle(video({ fileSize: 25 * 1024 * 1024 }));
  expect(t.messenger.texts()).toEqual(["That file is 25 MB. Telegram bots can only fetch 20 MB, so drop this one in the Drive folder."]);
  expect(await t.db.select().from(uploads)).toHaveLength(0);
});

test("the same Telegram file twice is caught by its unique id", async () => {
  await t.app.handle(video());
  await t.app.handle(video({ messageId: 99, fileId: "different-file-id" }));
  expect(await t.db.select().from(uploads)).toHaveLength(1);
  expect(t.messenger.texts()).toContain("Already have that: #1.");
});

test("a broken handler fails loudly instead of silently", async () => {
  t.telegramFiles.files.clear();
  await t.app.handle(video());
  await t.app.drain();
  const sourceId = /\(([0-9A-Z]{26})\)/.exec(t.messenger.find(/^Got it/)?.text ?? "")?.[1] ?? "";
  expect((await getUpload(t.db, sourceId)).status).toBe("failed");
  expect(t.messenger.find(/^Failed: #1 at download/)?.text).toContain("FakeTelegramFiles: no file file-1");
});

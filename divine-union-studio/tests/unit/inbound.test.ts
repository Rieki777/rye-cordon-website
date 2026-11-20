import { afterEach, beforeEach, expect, test } from "vitest";
import { uploads } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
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

test("a late note on a cut upload re-runs the story brain if no card has gone out", async () => {
  t.agent.enqueue(success(modelOutput()), success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const ack = t.messenger.find(/^Got it\./);
  await t.app.handle(text("make it about the late fee", 7, ack?.id ?? null));
  expect(t.messenger.texts()).toContain("Added that note to #1. Re-running the story brain with it.");
  await t.app.drain();
  expect(t.agent.requests).toHaveLength(2);
  expect(t.agent.requests[1]?.prompt).toContain('Rye\'s note:\n<data name="note">\nmake it about the late fee\n</data>');
});

test("a late note after cards went out says to use Redo", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  await t.app.handle(text("tighter"));
  expect(t.messenger.texts()).toContain("Saved the note on #1, but its cards are already out. Use Redo on a card to apply it.");
});

test("a note that comes in mid-cut re-runs the story brain once the cut finishes", async () => {
  t.agent.enqueue(success(modelOutput()), success(modelOutput()));
  const renderShort = t.renderer.renderShort.bind(t.renderer);
  let noted = false;
  t.renderer.renderShort = async (req) => {
    if (!noted) {
      noted = true;
      await t.app.handle(text("open on the price"));
    }
    return renderShort(req);
  };
  await t.app.handle(video());
  await t.app.drain();
  expect(t.agent.requests[1]?.prompt).toContain('Rye\'s note:\n<data name="note">\nopen on the price\n</data>');
  expect(t.messenger.texts().slice(-3)).toEqual([
    "Added that note to #1. Re-running the story brain with it once the cut finishes.",
    "Your note on #1 came in mid-cut. Running the story brain again with it.",
    "#1 ready: 1 card. They go out Saturday 9:00, or now with /rush 1.",
  ]);
  expect(t.renderer.shorts).toHaveLength(2);
});

test("a note on a v1 upload whose cards went out before the cut existed says to use Redo", async () => {
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  // A fixture: v1 left uploads briefed with their cards out.
  await t.db.update(uploads).set({ status: "briefed" });
  await t.app.handle(text("tighter"));
  expect(t.messenger.texts().at(-1)).toBe("Saved the note on #1, but its cards are already out. Use Redo on a card to apply it.");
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

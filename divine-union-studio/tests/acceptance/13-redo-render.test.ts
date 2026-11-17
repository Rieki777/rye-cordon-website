// Acceptance test 13 (v2): Redo with a note re-renders that clip and sends a
// new video card. A render that fails leaves the card that is out as it was.
import { afterEach, beforeEach, expect, test } from "vitest";
import { DEFAULT_EDIT } from "../../shared/contract.ts";
import { getBrief, getClip } from "../../shared/repo.ts";
import { modelClip, modelOutput } from "../helpers/builders.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let sourceId: string;
let clipId: string;
beforeEach(async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  sourceId = t.agent.requests[0]?.sourceId ?? "";
  clipId = `${sourceId}-c01`;
  await t.app.handle(button(`r:${clipId}`));
});
afterEach(() => t.cleanup());

/** Rye's reply to "One line for #1-1: what should change?" */
async function redoNote(note: string): Promise<void> {
  const prompt = t.messenger.find(/^One line for #1-1/);
  await t.app.handle(text(note, 50, prompt?.id ?? null));
}

test("Redo with a note re-renders that clip and sends a new video card", async () => {
  t.agent.enqueue(success(modelClip({ start: 15.0, hook_line: "The aura tax is four hundred.", edit: { ...DEFAULT_EDIT, captions: "none" } })));
  await redoNote("start on the price, no captions");
  await t.app.drain();

  const redone = t.renderer.shorts.at(-1);
  expect([t.renderer.shorts.length, redone?.start, redone?.edit.captions]).toEqual([2, 15.0, "none"]);
  const clip = (await getBrief(t.db, sourceId)).clips[0];
  expect(clip?.render?.path).toBe(`cuts/${sourceId}/${clipId}-r1.mp4`);
  // The first card's file stays, so that video still plays.
  expect(t.blobs.objects.has(`cuts/${sourceId}/${clipId}-r0.mp4`)).toBe(true);

  const cards = t.messenger.videos();
  expect(cards).toHaveLength(2);
  const card = cards[1];
  expect(card?.text.split("\n").slice(0, 2)).toEqual(["#1-1  Divine Union  0:15.0 to 0:21.1 (6.1s), deadpan", "Hook (spoken): The aura tax is four hundred."]);
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
  expect(card?.file?.bytes).toBe(clip?.render?.bytes);
  const row = await getClip(t.db, clipId);
  expect([row.state, row.redoCount, row.cardMessageId]).toEqual(["in_review", 1, card?.id]);
});

test("a failed re-render leaves the brief and the card that is out as they were", async () => {
  const before = (await getBrief(t.db, sourceId)).clips[0];
  const { cardMessageId } = await getClip(t.db, clipId);
  t.renderer.failNext(/-r1\.mp4$/);
  t.agent.enqueue(success(modelClip({ start: 15.0 })));
  await redoNote("start on the price");
  await t.app.drain();

  expect(t.messenger.texts().at(-1)).toBe(
    "Redo failed for #1-1: ffmpeg exited with code 1: Invalid data found when processing input. The original card still works.",
  );
  expect((await getBrief(t.db, sourceId)).clips[0]).toEqual(before);
  const row = await getClip(t.db, clipId);
  expect([row.state, row.redoCount, row.cardMessageId]).toEqual(["in_review", 0, cardMessageId]);
  expect(t.messenger.videos()).toHaveLength(1);
});

// Every Approve, Redo note, Kill (with its reason) and reply to a card is
// saved with a snapshot of the card as Rye saw it.
import { asc } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_EDIT, type Clip } from "../../shared/contract.ts";
import { feedback } from "../../shared/db/schema.ts";
import { clipSnapshot } from "../../shared/feedback.ts";
import { getClip, getUpload } from "../../shared/repo.ts";
import { briefOf, longformOf, modelClip, modelOutput } from "../helpers/builders.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const SOURCE = "01J8X0000000000000000000FB";
const RENDER = { path: "cuts/x/x-c01-r0.mp4", duration_sec: 8.75, width: 1080, height: 1920, bytes: 1, rendered_at: "2026-09-28T20:11:02Z" };

describe("snapshots", () => {
  const brief = briefOf(SOURCE, { longform: longformOf() });
  const clip = brief.clips[0] as Clip;

  test("a clip as Rye saw it: hook, length, laugh type, edit, title, the story brain's guess, and whether it was a video", () => {
    expect(clipSnapshot(brief, { ...clip, render: RENDER }, 1, 42, 0)).toEqual({
      code: "#42-1",
      n: 1,
      hook_line: "There is a tax on your aura.",
      hook_mode: "spoken",
      length_sec: 8.7,
      laugh_type: "deadpan",
      edit: DEFAULT_EDIT,
      title: "A Gentle Transmission on the Aura Tax",
      approve_odds: 0.7,
      rendered: true,
      redos: 0,
    });
  });

  test("a clip with no render and no gold moment still has a snapshot", () => {
    const bare = briefOf(SOURCE, { gold: [] });
    expect(clipSnapshot(bare, bare.clips[0] as Clip, 1, 42, 2)).toMatchObject({ laugh_type: null, rendered: false, redos: 2 });
  });

  test("the long-form: the length of its kept segments", () => {
    expect(clipSnapshot(brief, longformOf(), 0, 42, 0)).toEqual({
      code: "#42-long",
      n: 0,
      length_sec: 18,
      segments: longformOf().segments,
      title: "A",
      approve_odds: 0.6,
    });
  });

  test("a v1 long-form has no segments, so its length is the target", () => {
    expect(clipSnapshot(brief, longformOf({ segments: [] }), 0, 42, 0)).toMatchObject({ length_sec: 480, segments: [] });
  });
});

describe("capture", () => {
  let t: TestApp;
  let sourceId: string;
  beforeEach(async () => {
    t = await makeTestApp();
    const units = modelClip({ start: 20.0, end: 28.95, hook_line: "We accept gratitude units.", risk_flags: [], flag_notes: [], approve_odds: 0.3 });
    t.agent.enqueue(success(modelOutput({ clips: [modelClip(), units], longform: longformOf() })));
    await t.app.handle(video());
    await t.app.drain();
    await t.app.handle(command("rush", "1"));
    sourceId = t.agent.requests[0]?.sourceId ?? "";
    t.messenger.clear();
  });
  afterEach(() => t.cleanup());

  const saved = () => t.db.select().from(feedback).orderBy(asc(feedback.id));

  test("Approve saves the verdict and the clip as Rye saw it, before the copy-ready text", async () => {
    t.messenger.failNext(/^Approved #1-1/);
    await t.app.handle(button(`a:${sourceId}-c01`));

    const [row] = await saved();
    expect(row).toMatchObject({
      clipId: `${sourceId}-c01`,
      sourceId,
      verdict: "approve",
      text: null,
      promptMessageId: null,
      approveOdds: 0.7,
      firstPass: true,
      foldedAt: null,
    });
    expect(row?.clip).toMatchObject({ code: "#1-1", hook_line: "There is a tax on your aura.", rendered: true, redos: 0 });
  });

  test("Kill saves the verdict and asks why; the answer is saved as the reason", async () => {
    await t.app.handle(button(`k:${sourceId}-c02`));
    const ask = t.messenger.sent.at(-1);
    expect([ask?.text, ask?.opts.forceReply]).toEqual(["Killed #1-2. Why? One line teaches the Studio. Or skip it.", true]);
    expect(await saved()).toMatchObject([{ verdict: "kill", text: null, promptMessageId: ask?.id, approveOdds: 0.3, firstPass: true }]);

    await t.app.handle(text("ran on into the explanation", 60, ask?.id ?? null));

    expect(t.messenger.texts().at(-1)).toBe("Got it. That goes into the lessons.");
    expect(await saved()).toMatchObject([{ verdict: "kill", text: "ran on into the explanation" }]);
    // Not a note on the upload, though the video came in less than an hour ago.
    expect((await getUpload(t.db, sourceId)).note).toBeNull();
  });

  test("a Redo note is saved as a review of the clip it replaces, and the new clip's Approve is not a first pass", async () => {
    await t.app.handle(button(`r:${sourceId}-c01`));
    const prompt = t.messenger.find(/^One line for #1-1/);
    t.agent.enqueue(success(modelClip({ start: 15.0, hook_line: "The aura tax is four hundred.", approve_odds: 0.9 })));
    await t.app.handle(text("start on the price", 61, prompt?.id ?? null));
    expect(t.messenger.texts().at(-1)).toBe("Redoing #1-1.");
    await t.app.drain();
    await t.app.handle(button(`a:${sourceId}-c01`));

    const [redo, approve] = await saved();
    expect(redo).toMatchObject({ verdict: "redo", text: "start on the price", approveOdds: 0.7, firstPass: true });
    expect(redo?.clip).toMatchObject({ hook_line: "There is a tax on your aura.", redos: 0 });
    expect(approve).toMatchObject({ verdict: "approve", approveOdds: 0.9, firstPass: false });
    expect(approve?.clip).toMatchObject({ hook_line: "The aura tax is four hundred.", redos: 1 });
  });

  test("a reply to a card is a note on that clip, not on the upload", async () => {
    const { cardMessageId } = await getClip(t.db, `${sourceId}-c02`);
    await t.app.handle(text("keep the stare after the price", 62, cardMessageId));

    expect(t.messenger.texts()).toEqual(["Noted for #1-2."]);
    expect(await saved()).toMatchObject([{ verdict: "note", clipId: `${sourceId}-c02`, text: "keep the stare after the price", firstPass: true }]);
    expect((await getUpload(t.db, sourceId)).note).toBeNull();
  });

  test("the long-form's reviews are saved too", async () => {
    await t.app.handle(button(`k:${sourceId}-long`));

    expect(t.messenger.texts().at(-1)).toBe("Killed #1-long. Why? One line teaches the Studio. Or skip it.");
    const [row] = await saved();
    expect(row).toMatchObject({ clipId: `${sourceId}-long`, verdict: "kill", approveOdds: 0.6 });
    expect(row?.clip).toMatchObject({ code: "#1-long", n: 0, length_sec: 18 });
  });

  test("a reply to anything else still reaches the upload", async () => {
    const ack = (await getUpload(t.db, sourceId)).ackMessageId;
    await t.app.handle(text("tighter", 63, ack));
    expect(t.messenger.texts()).toEqual(["Saved the note on #1, but its cards are already out. Use Redo on a card to apply it."]);
    expect(await saved()).toEqual([]);
  });
});

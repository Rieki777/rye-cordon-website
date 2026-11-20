// Acceptance test 14 (v2): Kill asks why and saves the reason; five reviews
// trigger a lessons run; the next story-brain prompt carries the lessons and
// the recent reviews.
import { asc } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { feedback, feedbackEvents, lessons } from "../../shared/db/schema.ts";
import { getClip } from "../../shared/repo.ts";
import { modelClip, modelOutput } from "../helpers/builders.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a Kill's reason and four more reviews teach two lessons, and the next brief's prompt carries them", async () => {
  const units = modelClip({ start: 20.0, end: 28.95, hook_line: "We accept gratitude units.", risk_flags: [], flag_notes: [], approve_odds: 0.8 });
  const welcome = modelClip({ start: 0.5, end: 14.45, hook_line: "Welcome back to the field.", risk_flags: [], flag_notes: [], approve_odds: 0.4 });
  t.agent.enqueue(success(modelOutput({ clips: [modelClip(), units, welcome] })));
  await t.app.handle(video());
  await t.app.drain();
  await t.app.handle(command("rush", "1"));
  const sourceId = t.agent.requests[0]?.sourceId ?? "";

  // 1. Approve #1-1.
  await t.app.handle(button(`a:${sourceId}-c01`));
  // 2. Kill #1-2, and say why.
  await t.app.handle(button(`k:${sourceId}-c02`));
  const why = t.messenger.sent.at(-1);
  expect([why?.text, why?.opts.forceReply]).toEqual(["Killed #1-2. Why? One line teaches the system. Or skip it.", true]);
  await t.app.handle(text("ran on into the explanation", 70, why?.id ?? null));
  expect(t.messenger.texts().at(-1)).toBe("Got it. That goes into the lessons.");
  // 3. Redo #1-3 with a note. Three reviews wait, so no lessons run yet.
  await t.app.handle(button(`r:${sourceId}-c03`));
  const ask = t.messenger.find(/^One line for #1-3/);
  t.agent.enqueue(success(modelClip({ approve_odds: 0.6 })));
  await t.app.handle(text("never start on the setup", 71, ask?.id ?? null));
  await t.app.drain();
  expect(t.agent.requests.map((r) => r.purpose)).toEqual(["story_brain", "redo"]);
  // 4. A reply to #1-1's card.
  const { cardMessageId } = await getClip(t.db, `${sourceId}-c01`);
  await t.app.handle(text("the stare after the price is the joke", 72, cardMessageId));
  expect(t.messenger.texts().at(-1)).toBe("Noted for #1-1.");
  // 5. Approve the redone #1-3.
  await t.app.handle(button(`a:${sourceId}-c03`));

  const saved = await t.db.select().from(feedback).orderBy(asc(feedback.id));
  expect(saved.map((f) => [f.verdict, f.clip.code, f.text, f.firstPass])).toEqual([
    ["approve", "#1-1", null, true],
    ["kill", "#1-2", "ran on into the explanation", true],
    ["redo", "#1-3", "never start on the setup", true],
    ["note", "#1-1", "the stare after the price is the joke", true],
    ["approve", "#1-3", null, false],
  ]);
  const [, kill, redo, note] = saved.map((f) => f.id);
  // The memory engine holds every note Rye wrote, each tied to its review, so the lessons run reads it once.
  const notes = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(notes.map((n) => [n.kind, n.text, n.reviewId])).toEqual([
    ["taste", "ran on into the explanation", kill],
    ["taste", "never start on the setup", redo],
    ["taste", "the stare after the price is the joke", note],
  ]);
  t.agent.enqueue(
    success({
      ops: [
        { op: "add", text: "End one beat after the laugh, never on the explanation.", scope: "clips", source: "learned", review_ids: [kill, redo] },
        { op: "add", text: "Never start on the setup.", scope: "clips", source: "rye", review_ids: [redo] },
      ],
      summary: "End on the laugh, and never start on the setup.",
    }),
  );

  await t.app.drain();

  const run = t.agent.requests.at(-1);
  expect([run?.purpose, run?.maxTurns, run?.maxBudgetUsd]).toEqual(["lessons", 4, 0.5]);
  expect(run?.prompt).toContain(`- review ${kill}: kill. Rye's words: "ran on into the explanation"`);
  expect(run?.prompt).toContain("Cite these ids in note_ids.\n\n(none yet)");
  expect(t.messenger.texts().at(-1)).toBe("Learned from 5 reviews: End on the laugh, and never start on the setup.\n/lessons shows them all.");

  const [beat, setup] = (await t.db.select().from(lessons).orderBy(asc(lessons.id))).map((l) => l.id);
  await t.app.handle(command("lessons"));
  expect(t.messenger.texts().at(-1)).toBe(
    [
      "Lessons from your reviews:",
      `${beat}. [clips] End one beat after the laugh, never on the explanation. (2 for, 0 against)`,
      `${setup}. [clips] Never start on the setup. (yours, 1 for, 0 against)`,
      "/lesson <number> shows why. /forget <number> drops one.",
    ].join("\n"),
  );

  // The next upload's story brain reads them.
  t.telegramFiles.files.set("file-2", Buffer.from("more fake mp4 bytes"));
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video({ messageId: 9, fileId: "file-2", fileUniqueId: "uniq-2" }));
  await t.app.drain();

  const brain = t.agent.requests.at(-1);
  expect(brain?.purpose).toBe("story_brain");
  expect(brain?.prompt).toContain(
    [
      "# Rye's taste: lessons from reviews",
      // Red-team M13: fenced as data.
      '<data name="lessons">\n- [clips] End one beat after the laugh, never on the explanation. (2 for, 0 against)\n- [clips] Never start on the setup. (Rye\'s own words, 1 for, 0 against)\n</data>',
      "# Recent reviews",
      [
        '<data name="reviews">',
        "- #1-3 approved",
        '- #1-1 note: "the stare after the price is the joke"',
        '- #1-3 Redo: "never start on the setup"',
        '- #1-2 killed: "ran on into the explanation"',
        "- #1-1 approved",
      ].join("\n"),
    ].join("\n\n"),
  );
  expect(brain?.prompt).toContain(
    'Killed examples:\n- #1-2: hook "We accept gratitude units." (spoken), 8.9s, no gold moment. Rye: "ran on into the explanation"',
  );
});

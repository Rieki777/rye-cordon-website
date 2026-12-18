// Rye, 2026-11-25: "/bible du", one lane's live bible as one file to paste
// into any other session. It holds what the Studio's runs read for that lane,
// and nothing from another lane or the lane's source/ folder.
import { existsSync } from "node:fs";
import { afterEach, beforeEach, expect, test } from "vitest";
import { bibleFileName, laneBible } from "../../shared/lane-bible.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { command } from "../helpers/events.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const DAY = new Date("2026-11-25T12:00:00Z");

test("/bible du sends one Markdown file named for the lane and the day, then deletes its temp copy", async () => {
  await t.app.handle(command("bible", "du"));
  const docs = t.messenger.documents();
  expect(docs).toHaveLength(1);
  const sent = docs[0]!;
  expect(sent.file?.filename).toMatch(/^divine-union-bible-\d{4}-\d{2}-\d{2}\.md$/);
  expect(sent.file?.bytes).toBeGreaterThan(1000);
  expect(sent.text).toBe("The Divine Union bible as of today. Paste or upload it into any session. Send new ideas back with /idea.");
  expect(existsSync(sent.file!.path)).toBe(false);
});

test("an unknown lane gets one line and no file", async () => {
  await t.app.handle(command("bible", "tiktok"));
  expect(t.messenger.documents()).toHaveLength(0);
  expect(t.messenger.texts()[0]).toMatch(/^No lane tiktok\. Lanes: /);
});

test("the Divine Union bible holds the lane files, the rules and the rubrics, and never the source folder", async () => {
  const md = await laneBible(t.db, t.config.docsDir, "divine-union", DAY);
  expect(md.startsWith("# Divine Union: the live bible (2026-11-25)")).toBe(true);
  for (const f of ["bible.md", "canon.md", "voice.md", "kayfabe.md", "story-brain.md", "mining.md", "critic.md"]) {
    expect(md).toContain(`# docs/lanes/divine-union/${f}`);
  }
  expect(md).toContain("first-lifer");
  expect(md).toContain("# What Rye's reviews taught the Studio");
  // source/ is raw material: the partner's Creative Bible never ships as the bible.
  expect(md).not.toContain("Creative Bible, Brand Guide");
  expect(md).not.toContain("source/creative-bible-v2.md |");
  expect(bibleFileName("divine-union", DAY)).toBe("divine-union-bible-2026-11-25.md");
});

test("the lane wall: a Regen Civics bible has nothing from Divine Union", async () => {
  const md = await laneBible(t.db, t.config.docsDir, "regen-civics", DAY);
  expect(md).toContain("# docs/lanes/regen-civics/");
  expect(md).not.toContain("docs/lanes/divine-union");
  expect(md).not.toContain("kayfabe.md is the hard line");
  expect(md).not.toContain("Field Adjacency");
  expect(md).not.toContain("first-lifer");
});

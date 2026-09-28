// PLAN.md acceptance test 4: a text message with no recent upload becomes a
// standalone idea with a synthetic transcript and a brief whose clips are
// empty and whose shoot_gaps are not.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { Brief } from "../../shared/contract.ts";
import { transcripts, uploads } from "../../shared/db/schema.ts";
import { Transcript } from "../../shared/transcript.ts";
import { ideaOutput } from "../helpers/builders.ts";
import { text } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a text-only message becomes an idea with shoot gaps and no clips", async () => {
  t.agent.enqueue(success(ideaOutput()));

  await t.app.handle(text("What if the aura tax had a late fee?"));
  await t.app.drain();

  const [up] = await t.db.select().from(uploads);
  expect(up?.kind).toBe("idea");
  // Nothing to cut, so it passes straight through the cut.
  expect(up?.status).toBe("cut");
  expect(t.transcriber.calls).toHaveLength(0);

  const transcript = Transcript.parse(await getJson(t.blobs, `transcripts/${up?.sourceId}.json`));
  expect(transcript.engine).toBe("synthetic");
  expect(transcript.utterances).toEqual([
    { start: 0, end: 0, speaker: 0, text: "What if the aura tax had a late fee?", words: [] },
  ]);
  const [row] = await t.db.select().from(transcripts).where(eq(transcripts.sourceId, up?.sourceId ?? ""));
  expect(row?.engine).toBe("synthetic");

  const brief = Brief.parse(await getJson(t.blobs, `briefs/${up?.sourceId}.json`));
  expect(brief.duration_sec).toBe(0);
  expect(brief.clips).toEqual([]);
  expect(brief.shoot_gaps.length).toBeGreaterThan(0);
  expect(t.messenger.texts()).toContain("#1 briefed: no clips, 1 shoot gap saved.");
});

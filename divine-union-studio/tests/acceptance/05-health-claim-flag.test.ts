// PLAN.md acceptance test 5: "this will cure your cancer" produces a clip
// flagged health_claim with a note, and the card shows the flag in plain
// language above an Approve button (flags never block).
import { afterEach, beforeEach, expect, test } from "vitest";
import { getBrief } from "../../shared/repo.ts";
import { modelClip, modelOutput, transcriptOf } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const CURE = transcriptOf([
  { at: 0.5, speaker: 0, text: "Welcome to the field." },
  { at: 4.0, speaker: 1, text: "Sit closer to us and this will cure your cancer." },
  { at: 9.0, speaker: 0, text: "It is included in the exchange." },
]);

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp({ transcript: CURE });
});
afterEach(() => t.cleanup());

test("the checker flags a health claim the model missed, and the card still has Approve", async () => {
  // The (fake) model returns the clip with no flags at all.
  const clip = modelClip({ start: 4.0, end: 10.25, hook_line: "Sit closer to us.", risk_flags: [], flag_notes: [] });
  t.agent.enqueue(success(modelOutput({ clips: [clip], gold: [] })));

  await t.app.handle(video());
  await t.app.drain();

  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  const brief = await getBrief(t.db, sourceId);
  expect(brief.clips[0]?.risk_flags).toContain("health_claim");
  expect(brief.clips[0]?.flag_notes).toContain("health_claim: 'cure' at 6.1s");

  await t.app.handle(command("rush", "1"));
  const [card] = t.messenger.cards();
  expect(card?.text).toContain("RED FLAG: health_claim: 'cure' at 6.1s");
  expect(card?.opts.buttons?.[0]?.map((b) => b.text)).toEqual(["Approve", "Redo", "Kill"]);
});

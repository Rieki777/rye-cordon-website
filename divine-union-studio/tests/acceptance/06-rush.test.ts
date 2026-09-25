// PLAN.md acceptance test 6: /rush on an upload sends its review cards
// immediately instead of waiting for Saturday.
import { afterEach, beforeEach, expect, test } from "vitest";
import { clipsOf } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { command, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
});
afterEach(() => t.cleanup());

test("/rush on a briefed upload sends its cards now", async () => {
  await t.app.handle(video());
  await t.app.drain();
  expect(t.messenger.cards()).toHaveLength(0);

  await t.app.handle(command("rush", "1"));

  expect(t.messenger.cards()).toHaveLength(1);
  const sourceId = t.agent.requests[0]?.sourceId ?? "";
  expect((await clipsOf(t.db, sourceId)).map((c) => c.state)).toEqual(["in_review"]);
});

test("/rush before the brief exists sends the cards the moment it is written", async () => {
  await t.app.handle(video());
  await t.app.handle(command("rush", "1"));
  expect(t.messenger.texts()).toContain("#1 is receiving. Its cards go out the moment the brief is ready.");
  expect(t.messenger.cards()).toHaveLength(0);

  await t.app.drain();

  expect(t.messenger.cards()).toHaveLength(1);
});

test("a reply of /rush to the ack message works without a number", async () => {
  await t.app.handle(video());
  await t.app.drain();
  const ack = t.messenger.find(/^Got it\./);

  await t.app.handle(command("rush", "", ack?.id ?? null));

  expect(t.messenger.cards()).toHaveLength(1);
});

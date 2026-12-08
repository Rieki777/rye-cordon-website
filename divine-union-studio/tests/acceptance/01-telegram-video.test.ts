// PLAN.md acceptance test 1: a 30-second video via Telegram is acked within
// 5 seconds and briefed, with a valid brief.json in R2, within 5 minutes.
// (v2: the cut follows the brief, so the upload ends up cut.)
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { validateBrief } from "../../shared/contract.ts";
import { getUpload } from "../../shared/repo.ts";
import { AURA_TAX, modelOutput } from "../helpers/builders.ts";
import { text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

test("a Telegram video is acked in under 5 seconds and briefed", async () => {
  t.agent.enqueue(success(modelOutput()));

  const started = Date.now();
  // G6 (2026-12-06): a captioned video is an order now (acceptance 38), so the clip path's line comes as a note.
  await t.app.handle(video());
  const ack = t.messenger.find(/^Got it\. #1 \(([0-9A-Z]{26})\) for Divine Union \(no lane tag, so the default; tag #civics or #du to choose\)\. Transcribing\.$/);
  expect(ack).toBeDefined();
  expect(Date.now() - started).toBeLessThan(5000);
  const sourceId = /\(([0-9A-Z]{26})\)/.exec(ack?.text ?? "")?.[1] ?? "";
  await t.app.handle(text("this is the aura tax bit, cut it hard", 2, ack!.id));

  await t.app.drain();

  const up = await getUpload(t.db, sourceId);
  expect(up.status).toBe("cut");
  expect(up.note).toBe("this is the aura tax bit, cut it hard");
  expect(t.blobs.objects.has(up.r2Key)).toBe(true);
  const stored = await getJson(t.blobs, `briefs/${sourceId}.json`);
  const v = validateBrief(stored, { enabledPlatforms: t.config.enabledPlatforms, realOffersAvailable: false, transcript: AURA_TAX });
  expect(v.ok).toBe(true);
  expect(t.agent.requests[0]?.prompt).toContain("this is the aura tax bit, cut it hard");
});

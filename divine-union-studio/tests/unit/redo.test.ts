import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import type { Brief } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { clips } from "../../shared/db/schema.ts";
import { getBrief } from "../../shared/repo.ts";
import { redoStation } from "../../stations/03-story-brain/redo.ts";
import { briefOf, longformOf, modelClip, v1BriefOf } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { createTestDb } from "../helpers/db.ts";
import { FakeAgent, success } from "../helpers/fake-agent.ts";
import { MemoryBlobStore } from "../helpers/fake-storage.ts";
import { seedBriefed } from "../helpers/seed-brief.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

async function setup(make?: (sourceId: string) => Brief) {
  const blobs = new MemoryBlobStore();
  const agent = new FakeAgent();
  const { sourceId } = await seedBriefed(db, blobs, make);
  const clipId = `${sourceId}-c01`;
  await db.update(clips).set({ redoNote: "open on the price" }).where(eq(clips.clipId, clipId));
  return { deps: { db, blobs, agent, config: testConfig() }, agent, sourceId, clipId };
}

test("Redo replaces one clip, keeps the old version, and saves the brief", async () => {
  const { deps, agent, sourceId, clipId } = await setup();
  agent.enqueue(success(modelClip({ hook_line: "Your aura owes us.", start: 15.0 })));

  const clip = await redoStation(deps, clipId);

  const req = agent.requests[0];
  expect([req?.purpose, req?.maxTurns, req?.maxBudgetUsd]).toEqual(["redo", 12, 2]);
  expect(req?.prompt).toContain('Rye pressed Redo on this clip and wrote: "open on the price"');
  expect(req?.prompt).toContain("# Transcript window (2.4s to 30.0s)");
  const saved = (await getBrief(db, sourceId)).clips[0];
  expect(saved).toEqual(clip);
  expect([saved?.clip_id, saved?.hook_line]).toEqual([clipId, "Your aura owes us."]);
  expect((saved?.ext.review as { history: { hook_line: string; note: string }[] }).history).toMatchObject([
    { hook_line: "There is a tax on your aura.", note: "open on the price" },
  ]);
});

test("the replacement clip has no render, so Station 4 renders it again", async () => {
  const render = { path: "cuts/x/x-c01-r0.mp4", duration_sec: 8.8, width: 1080, height: 1920, bytes: 1000, rendered_at: "2026-09-28T20:11:02Z" };
  const { deps, agent, sourceId, clipId } = await setup((id) => {
    const brief = briefOf(id);
    return { ...brief, clips: brief.clips.map((c) => ({ ...c, render })) };
  });
  // Even a model that echoes the render back from the prompt can't carry it over.
  agent.enqueue(success({ ...modelClip({ start: 15.0 }), render }));

  const clip = await redoStation(deps, clipId);

  expect(clip).not.toHaveProperty("render");
  expect((await getBrief(db, sourceId)).clips[0]).not.toHaveProperty("render");
});

test("a v1 brief takes a Redo, and is saved as v2", async () => {
  // A worthwhile v1 long-form has no segments. A Redo doesn't ask for them.
  const { deps, agent, sourceId, clipId } = await setup((id) => v1BriefOf(id, { longform: longformOf() }) as Brief);
  agent.enqueue(success(modelClip({ start: 15.0 })));

  await redoStation(deps, clipId);

  const stored = (await getJson(deps.blobs, `briefs/${sourceId}.json`)) as Brief;
  expect([stored.schema_version, stored.longform?.segments, stored.clips[0]?.start]).toEqual([2, [], 15.0]);
});

test("an invalid Redo is retried once, then throws", async () => {
  const { deps, agent, clipId } = await setup();
  const bad = success(modelClip({ title_options: [] }));
  agent.enqueue(bad, bad);
  await expect(redoStation(deps, clipId)).rejects.toThrow(/redo output failed validation twice/);
  expect(agent.requests[1]?.prompt).toContain("# Your previous output failed validation");
});

test("the long-form has no Redo", async () => {
  const blobs = new MemoryBlobStore();
  const longform = { worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d", thumbnail_concepts: [], edit_notes: "e", risk_flags: [], flag_notes: [], segments: [] };
  const { sourceId } = await seedBriefed(db, blobs, (id) => ({ ...briefOf(id), longform }));
  const deps = { db, blobs, agent: new FakeAgent(), config: testConfig() };
  await expect(redoStation(deps, `${sourceId}-long`)).rejects.toThrow(/long-form has no Redo/);
});

// WP 0.5: a role's loops make and claim only its own kinds of job. ROLE=all is today's single process.
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, expect, test, vi } from "vitest";
import type { Role } from "../../shared/jobs.ts";
import { enqueue } from "../../shared/jobs.ts";
import { jobs } from "../../shared/db/schema.ts";
import { getUpload } from "../../shared/repo.ts";
import { modelOutput } from "../helpers/builders.ts";
import { success } from "../helpers/fake-agent.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedBriefed } from "../helpers/seed-brief.ts";
import { seedUpload } from "../helpers/seed.ts";

let t: TestApp;
afterEach(async () => {
  await t.app.stop(5000);
  await t.cleanup();
});

/** Work for every role: a download (api), a transcription (worker), a cut (render). */
async function oneOfEach(): Promise<{ capture: string; transcribe: string; cut: string }> {
  const capture = await seedUpload(t.db, { status: "receiving", originRef: "file-1" });
  const transcribe = await seedUpload(t.db, { status: "received" });
  await t.blobs.put(`inbox/${transcribe}/take.mp4`, Buffer.from("fake mp4 bytes"), "video/mp4");
  const { sourceId: cut } = await seedBriefed(t.db, t.blobs);
  await t.blobs.put(`inbox/${cut}/take.mp4`, Buffer.from("fake mp4 bytes"), "video/mp4");
  return { capture, transcribe, cut };
}

const status = async (id: string) => (await getUpload(t.db, id)).status;
const kindsInTable = async () => [...new Set((await t.db.select({ kind: jobs.kind }).from(jobs)).map((r) => r.kind))].sort();

async function startAs(role: Role) {
  t = await makeTestApp({ config: { role } });
  const ids = await oneOfEach();
  t.agent.enqueue(success(modelOutput()));
  t.app.start(5);
  return ids;
}

test("render cuts, and leaves downloads and transcriptions alone", async () => {
  const ids = await startAs("render");
  await vi.waitFor(() => expect(status(ids.cut)).resolves.toBe("cut"));
  await sleep(150);
  expect(await status(ids.capture)).toBe("receiving");
  expect(await status(ids.transcribe)).toBe("received");
  expect(await kindsInTable()).toEqual(["cut"]);
});

test("worker transcribes and briefs, and leaves the download and every cut alone", async () => {
  const ids = await startAs("worker");
  // Transcribed, then briefed by the story brain; the cut is the render role's.
  await vi.waitFor(() => expect(status(ids.transcribe)).resolves.toBe("briefed"));
  await sleep(150);
  expect(await status(ids.transcribe)).toBe("briefed");
  expect(await status(ids.cut)).toBe("briefed");
  expect(await status(ids.capture)).toBe("receiving");
  expect(await kindsInTable()).toEqual(["db_backup", "lessons", "numbers_digest", "sort", "story_brain", "transcribe"]);
});

test("api downloads, and runs no station work after it", async () => {
  const ids = await startAs("api");
  await vi.waitFor(() => expect(status(ids.capture)).resolves.toBe("received"));
  await sleep(150);
  expect(await status(ids.capture)).toBe("received");
  expect(await status(ids.transcribe)).toBe("received");
  expect(await status(ids.cut)).toBe("briefed");
  expect(await kindsInTable()).toEqual(["capture", "multipart_sweep"]);
});

test("a job of another role's kind, already queued, is never claimed", async () => {
  t = await makeTestApp({ config: { role: "render" } });
  const id = await seedUpload(t.db, { status: "received" });
  const { id: jobId } = await enqueue(t.db, { kind: "transcribe", subject: id, idempotencyKey: `transcribe:${id}:0` });
  t.app.start(5);
  await sleep(150);
  expect(await t.app.tick()).toBe(false);
  const [row] = await t.db.select().from(jobs);
  expect(row).toMatchObject({ id: jobId, status: "queued", attempts: 0 });
});

test("ROLE=all runs every kind in one process, as today", async () => {
  const ids = await startAs("all");
  t.agent.enqueue(success(modelOutput()));
  await vi.waitFor(() => expect(status(ids.transcribe)).resolves.toBe("cut"), { timeout: 10_000 });
  await vi.waitFor(() => expect(status(ids.cut)).resolves.toBe("cut"));
  await vi.waitFor(() => expect(status(ids.capture)).resolves.not.toBe("receiving"));
  expect(await kindsInTable()).toEqual(["capture", "cut", "db_backup", "lessons", "multipart_sweep", "numbers_digest", "sort", "story_brain", "transcribe"]);
});

test("tick and drain follow the role too, and default to every kind", async () => {
  t = await makeTestApp();
  expect(t.config.role).toBe("all");
  const ids = await oneOfEach();
  t.agent.enqueue(success(modelOutput()));
  t.agent.enqueue(success(modelOutput()));
  await t.app.drain();
  expect(await status(ids.transcribe)).toBe("cut");
  expect(await status(ids.cut)).toBe("cut");
  expect(await status(ids.capture)).toBe("cut");
});

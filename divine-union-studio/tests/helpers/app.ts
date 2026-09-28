import type { Check } from "../../shared/checks.ts";
import type { Config } from "../../shared/config.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { buildApp } from "../../app/build.ts";
import { AURA_TAX } from "./builders.ts";
import { createTestDb } from "./db.ts";
import { testConfig } from "./config.ts";
import { FakeAgent } from "./fake-agent.ts";
import { FakeDrive } from "./fake-drive.ts";
import { FakeRenderer } from "./fake-renderer.ts";
import { MemoryBlobStore } from "./fake-storage.ts";
import { FakeMessenger, FakeTelegramFiles } from "./fake-telegram.ts";
import { FakeTranscriber } from "./fake-transcriber.ts";

/** The whole pipeline wired to fakes and a fresh database. Call cleanup() in afterEach. */
export async function makeTestApp(opts: { transcript?: Transcript; config?: Partial<Config> } = {}) {
  const { db, drop } = await createTestDb();
  const messenger = new FakeMessenger();
  const blobs = new MemoryBlobStore();
  const telegramFiles = new FakeTelegramFiles();
  const drive = new FakeDrive();
  const transcriber = new FakeTranscriber(opts.transcript ?? AURA_TAX);
  const agent = new FakeAgent();
  const renderer = new FakeRenderer();
  const config = testConfig(opts.config);
  /** What /check runs. Tests push fakes. */
  const checks: Check[] = [];
  const app = buildApp({
    config,
    db,
    blobs,
    messenger,
    telegramFiles,
    // The fake Drive always exists so tests can fill it; the app only sees it when the door is on.
    drive: config.drive ? drive : null,
    transcriber,
    agent,
    renderer,
    checks: () => checks,
  });
  telegramFiles.files.set("file-1", Buffer.from("fake mp4 bytes"));
  return { app, db, messenger, blobs, telegramFiles, drive, transcriber, agent, renderer, config, checks, cleanup: drop };
}

export type TestApp = Awaited<ReturnType<typeof makeTestApp>>;

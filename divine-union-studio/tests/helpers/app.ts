import type { Check } from "../../shared/checks.ts";
import type { Config } from "../../shared/config.ts";
import type { Transcript } from "../../shared/transcript.ts";
import type { Renderer } from "../../stations/04-cut/renderer.ts";
import { buildApp } from "../../app/build.ts";
import { FixtureReviewSource } from "../../shared/review-source.ts";
import { AURA_TAX } from "./builders.ts";
import { createTestDb } from "./db.ts";
import { testConfig } from "./config.ts";
import { FakeAgent } from "./fake-agent.ts";
import { FakeDrive } from "./fake-drive.ts";
import { FakeGoogle } from "./fake-google.ts";
import { makeTestLayer } from "./fake-providers.ts";
import { FakeRenderer } from "./fake-renderer.ts";
import { FakeGraphics, FakeVariantRenderer, fakeMediaTools } from "./fake-render.ts";
import { FakeS3 } from "./fake-s3.ts";
import { MemoryBlobStore } from "./fake-storage.ts";
import { FakeMessenger, FakeTelegramFiles } from "./fake-telegram.ts";
import { FakeTranscriber } from "./fake-transcriber.ts";

/**
 * The whole pipeline wired to fakes and a fresh database. Call cleanup() in afterEach.
 * A renderer passed in replaces the FakeRenderer, as the real FfmpegRenderer does in test 17.
 */
export async function makeTestApp<R extends Renderer = FakeRenderer>(
  opts: { transcript?: Transcript; config?: Partial<Config>; renderer?: R } = {},
) {
  const { db, drop } = await createTestDb();
  const messenger = new FakeMessenger();
  const blobs = new MemoryBlobStore();
  const s3 = new FakeS3(blobs);
  const telegramFiles = new FakeTelegramFiles();
  const drive = new FakeDrive();
  const transcriber = new FakeTranscriber(opts.transcript ?? AURA_TAX);
  const agent = new FakeAgent();
  // R is FakeRenderer whenever no renderer is passed.
  const renderer = opts.renderer ?? (new FakeRenderer() as Renderer as R);
  const config = testConfig(opts.config);
  // The real provider layer over fake adapters, on this database and these blobs, on the real clock.
  const providers = makeTestLayer(db, { blobs, clock: () => new Date(), routes: config.providers.routes });
  /** What /check runs. Tests push fakes. */
  const checks: Check[] = [];
  /** M1 1.7: the review room's fixture materials. */
  const review = new FixtureReviewSource();
  const google = new FakeGoogle();
  const app = buildApp({
    review,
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
    providers: providers.layer,
    multipart: s3,
    checks: () => checks,
    // M1 1.5: the render station's fakes, as the cut renderer's FakeRenderer above (a test passes the real ones when it renders).
    variantRenderer: new FakeVariantRenderer(),
    graphics: new FakeGraphics(),
    renderTools: fakeMediaTools(),
    // Upgrades v2 item 9: the weekly digest reads YouTube from a fake Google; it is only asked when config.youtube is set.
    googleFetch: google.fetch,
  });
  telegramFiles.files.set("file-1", Buffer.from("fake mp4 bytes"));
  return { app, db, messenger, blobs, s3, telegramFiles, drive, transcriber, agent, renderer, providers, config, checks, review, google, cleanup: drop };
}

export type TestApp<R extends Renderer = FakeRenderer> = Awaited<ReturnType<typeof makeTestApp<R>>>;

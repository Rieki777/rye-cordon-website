import type { AgentRunner } from "../shared/agent.ts";
import type { BlobStore } from "../shared/blob.ts";
import type { Check } from "../shared/checks.ts";
import type { Config } from "../shared/config.ts";
import type { Db } from "../shared/db/client.ts";
import type { Messenger, TelegramFiles } from "../shared/messenger.ts";
import type { Alerter } from "../shared/notify.ts";
import type { DriveClient } from "../stations/01-capture/drive.ts";
import type { Transcriber } from "../stations/02-transcribe/transcriber.ts";
import type { Renderer } from "../stations/04-cut/renderer.ts";

/** Every external system, behind an interface. Tests swap in fakes. */
export type Deps = {
  config: Config;
  db: Db;
  blobs: BlobStore;
  messenger: Messenger;
  telegramFiles: TelegramFiles;
  /** Null when the Drive door is off (config.drive is null). */
  drive: DriveClient | null;
  transcriber: Transcriber;
  agent: AgentRunner;
  /** Cuts clips and long-form rough cuts (ffmpeg in production). */
  renderer: Renderer;
  /** The live checks /check runs: one real call to each outside service, and a real render. */
  checks: () => Check[];
};

export type Ctx = {
  deps: Deps;
  /** Running Claude calls and renders by source_id, so /kill and shutdown can stop them mid-flight. */
  inflight: Map<string, AbortController>;
  /** Rows this process holds a lease on, so shutdown can hand them back. */
  claimed: { uploads: Set<string>; clips: Set<string> };
  /** Set on SIGTERM: stop claiming work, and release instead of failing. */
  shuttingDown: boolean;
  alerter: Alerter;
  /** Strangers Rye has been told about today (UTC), so each is named once and the notes stop at a cap. */
  strangers: { day: string; told: Set<number>; capped: boolean };
  /**
   * The lessons stage: one run at a time, a /lessons refresh waiting (forced),
   * and when it next looks for reviews (a ms timestamp). The live loops look
   * every everyMs; tick() and drain() look on every pass.
   */
  lessons: { running: boolean; forced: boolean; nextCheck: number; everyMs: number };
};

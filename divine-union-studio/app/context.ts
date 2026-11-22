import type { BrandKits } from "../shared/brand.ts";
import type { AgentRunner } from "../shared/agent.ts";
import type { BlobStore } from "../shared/blob.ts";
import type { Check } from "../shared/checks.ts";
import type { Config } from "../shared/config.ts";
import type { Db } from "../shared/db/client.ts";
import type { DbDumper } from "../shared/db-backup.ts";
import type { Job } from "../shared/jobs.ts";
import type { LaneId } from "../shared/lanes.ts";
import type { Messenger, TelegramFiles } from "../shared/messenger.ts";
import type { MultipartStore } from "../shared/multipart.ts";
import type { Alerter } from "../shared/notify.ts";
import type { ProviderLayer } from "../shared/providers/layer.ts";
import type { ReviewSource } from "../shared/review-source.ts";
import type { Recipe } from "../shared/stations.ts";
import type { DriveClient } from "../stations/01-capture/drive.ts";
import type { Transcriber } from "../stations/02-transcribe/transcriber.ts";
import type { Renderer } from "../stations/04-cut/renderer.ts";
import type { MediaTools } from "../stations/09-normalize/tools.ts";
import type { DeepFilter } from "../stations/13-enhance/voice.ts";
import type { GraphicsRenderer } from "../stations/14-render/graphics/render.ts";
import type { RenderDeps, VariantRenderer } from "../stations/14-render/station.ts";
import type { FaceDetector } from "../stations/09-normalize/faces.ts";
import type { QcRenderSource } from "../stations/15-qc/loop.ts";
import type { TechnicalInput, TechnicalResult } from "../stations/15-qc/technical.ts";
// M1 1.6b: package
import type { CoverRenderer, PackageRenderSource } from "../stations/16-package/render-source.ts";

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
  /** Every paid generation or enhancement call (shared/providers): routes, ledger, fakes in tests. */
  providers: ProviderLayer;
  // M1 1.1: drop
  /** R2 multipart uploads for the drop page (shared/multipart.ts); a fake S3 in tests. */
  multipart: MultipartStore;
  // M1 1.7: review
  /**
   * What the review room shows about a piece that other stations make
   * (shared/review-source.ts). Unset: noMaterials, until 1.5, 1.6b and 1.8
   * land; tests and pnpm review:dev pass the fixture.
   */
  review?: ReviewSource;
  /** QA M7: the room's Retry on a failed piece (app/web/retry.ts); fix-flow wires its retry here. Unset: Retry answers 501. */
  pieceRetry?: import("./web/retry.ts").PieceRetry;
  /** The live checks /check runs: one real call to each outside service, and a real render. */
  checks: () => Check[];
  /**
   * The transcriber for a recipe other than the default (WP 0.8: an adopted
   * one, or a trial's candidate). Unset in production, where it is built
   * from the recipe and config; tests pass fakes.
   */
  makeTranscriber?: (recipe: Recipe) => Transcriber | null;
  // M1 1.3: the media stations' ffmpeg and ffprobe (default: the ones on PATH) and deep-filter.
  media?: MediaTools;
  deepFilter?: DeepFilter;
  // M1 1.4: the lanes' brand kits (shared/brand.ts). Unset: each lane's docs/lanes/<lane>/brand.json.
  brandKits?: BrandKits;
  // M1 1.5: render. Defaults: the ffmpeg variant renderer, the pinned HyperFrames CLI, presigned inputs. The kits are brandKits (1.4).
  variantRenderer?: VariantRenderer;
  /** ffmpeg for the render station only (default: the media stations' tools); tests keep it apart from 1.3's. */
  renderTools?: MediaTools;
  graphics?: GraphicsRenderer;
  renderResolve?: RenderDeps["resolve"];
  // M1 1.8: what QC reads of a render (stations/15-qc/loop.ts). The 1.5 merge sets it over its renders
  // table; unset, the QC steps pass through. faces: the face model QC samples the finished file with
  // (unset: YuNet when the image has it, else none).
  qcRenders?: QcRenderSource;
  faces?: FaceDetector;
  /** Technical QC on a local file. Unset in production (ffmpeg, stations/15-qc/technical.ts); tests pass a fake. */
  qcTechnical?: (input: TechnicalInput) => Promise<TechnicalResult>;
  // M1 1.6b: package. What packaging reads of a render (stations/16-package/render-source.ts) and what
  // draws its covers. Unset: 1.5's renders table (RendersTableSource) and HyperFrames through `graphics`
  // (stations/16-package/sources.ts). Tests pass fakes.
  packageRenders?: PackageRenderSource;
  covers?: CoverRenderer;
  /** M12: probes a dropped file once its upload completes (stations/09-normalize/upload-probe.ts). Unset: no probe. */
  uploadProbe?: import("../shared/orders.ts").UploadProber;
  /** C1: what the backup dumps with. Unset: mysqldump (MYSQLDUMP_BIN) over DATABASE_URL. Tests pass a fake. */
  dumper?: DbDumper;
  /** Upgrades v2 item 9: the fetch the weekly digest reads YouTube with. Unset: the global fetch. Tests pass a FakeGoogle's. */
  googleFetch?: typeof fetch;
};

export type Ctx = {
  deps: Deps;
  /** Running Claude calls and renders by source_id, so /kill and shutdown can stop them mid-flight. */
  inflight: Map<string, AbortController>;
  /** Jobs this process is running, by job id, so shutdown can hand them back. */
  running: Map<string, { job: Job; release(): Promise<unknown> }>;
  /** Set on SIGTERM: stop claiming work, and release instead of failing. */
  shuttingDown: boolean;
  alerter: Alerter;
  /** Strangers Rye has been told about today (UTC), so each is named once and the notes stop at a cap. */
  strangers: { day: string; told: Set<number>; capped: boolean };
  /**
   * How long the recurring lessons job waits between looks for reviews. The
   * live loops look every minute; tick() and drain() look on every pass.
   */
  lessons: { everyMs: number };
  /**
   * H7: set when the live loops start. Runs this process picks up again that a
   * restart cut short, counted for one "Restarted; N jobs picked up again" line.
   */
  restart?: { bootAt: number; picked: number; told: boolean };
  /** Picks which side a trial's card shows as A (WP 0.8). Math.random unless a test sets it. */
  random?: () => number;
};

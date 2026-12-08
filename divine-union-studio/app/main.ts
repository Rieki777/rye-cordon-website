// Production entry: `node app/main.ts` (Node 22 runs TypeScript directly).
// ROLE picks what this process runs (docs/deploy-roles.md):
// - all (the default): everything below in one process, the single service.
// - api: the bot and its Bot API server, commands and taps, the Drive and
//   Saturday crons, capture jobs, the drop page (M1 1.1) and its sweep.
// - worker: the station jobs except renders; agent runs.
// - render: the cut jobs (ffmpeg).
// Every role runs the jobs housekeeping and the HTTP server (/health).
import { autoRetry } from "@grammyjs/auto-retry";
import { Cron } from "croner";
import { sql } from "drizzle-orm";
import { Api, Bot } from "grammy";
import { setTimeout as sleep } from "node:timers/promises";
import { SdkAgentRunner, describeStop, runAgent } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { BotApiServer, botIdOf, forgetCloudLogout, moveToLocalServer } from "../shared/bot-api-server.ts";
import {
  briefSchemaCheck,
  claudeCheck,
  deepgramCheck,
  driveCheck,
  jobsCheck,
  r2Check,
  renderCheck,
  type AskClaude,
} from "../shared/checks.ts";
import { loadConfig } from "../shared/config.ts";
import { makeDb, migrateDbLocked } from "../shared/db/client.ts";
import { hasRole, parseRole } from "../shared/jobs.ts";
import { logLongWaits } from "../shared/order-log.ts";
import { onLedgerError } from "../shared/ledger.ts";
import type { Messenger } from "../shared/messenger.ts";
import { R2Multipart } from "../shared/multipart.ts";
import { errorText } from "../shared/notify.ts";
import { buildAdapters, providerChecks, secretsOf } from "../shared/providers/index.ts";
import { deepFilterCheck, deepFilterFrom } from "../stations/13-enhance/voice.ts";
import { graphicsCheck } from "../stations/14-render/graphics/check.ts";
import { MediaTools } from "../stations/09-normalize/tools.ts";
import { ffprobeUploadProber } from "../stations/09-normalize/upload-probe.ts";
import { ProviderLayer } from "../shared/providers/layer.ts";
import { flushSentry, initSentry, report, scrubText, secretsIn } from "../shared/sentry.ts";
import { bareAlert, retryUntilUp } from "../shared/boot.ts";
import {
  BIG_FILE_UPLOAD_BYTES,
  CLOUD_UPLOAD_BYTES,
  GrammyMessenger,
  LocalTelegramFiles,
  TelegramFileDownloader,
} from "../shared/telegram.ts";
import { versionOf } from "../shared/version.ts";
import { GoogleDriveClient } from "../stations/01-capture/drive.ts";
import { registerTelegramEar } from "../stations/01-capture/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";
import { FallbackTranscriber } from "../stations/02-transcribe/transcriber.ts";
import { WhisperTranscriber } from "../stations/02-transcribe/whisper.ts";
import { FfmpegRenderer } from "../stations/04-cut/ffmpeg.ts";
import { buildApp } from "./build.ts";
import { closeHttpServer, listen, makeHttpServer } from "./http.ts";
import { pollTelegram, shutdownGraceMs, shutdownSequence } from "./lifecycle.ts";
import { NO_TELEGRAM_FILES, RoutedMessenger, bigFileInDb } from "./roles.ts";
import { webRoutes } from "./web/routes.ts";
import { roomPieceRetry } from "../stations/10-plan/recovery.ts";
// M1 1.8: QC in the review room
import { RendersReviewSource } from "../stations/14-render/review-source.ts";
import { withQc } from "../stations/15-qc/review.ts";
import { rendersSource } from "../stations/15-qc/renders-source.ts";
// M1 1.6b: packages in the review room
import { packageSource } from "../stations/16-package/review.ts";
// Upgrades v2 item 3: decisions as buttons
import { syncDecisionsFile } from "../shared/decisions.ts";

// M11: Railway waits drainingSeconds (railway.json: 600) between SIGTERM and
// SIGKILL. Running work gets all of it but 30 s to finish (shutdownGraceMs).
const SHUTDOWN_GRACE_MS = shutdownGraceMs(process.env);

// Sentry first, so a bad config is reported too. A no-op without SENTRY_DSN.
const role = parseRole(process.env.ROLE);
initSentry(process.env, role);
// A ledger write that fails after a paid call is logged, never thrown; Sentry keeps the record.
onLedgerError((err, context) => report.error(err, { where: context }));
const version = versionOf();

const config = loadConfig();
const { db, pool } = makeDb(config.databaseUrl, config.ops.dbPoolSize);
// Every role migrates at boot; a lock keeps services started by one deploy from racing.
// H8: a database that isn't there yet (a MySQL restart, a deploy racing it) is retried with
// backoff, never a silent crash loop; after 3 minutes Rye hears once, through the local Bot
// API server only (never Telegram's cloud server), and the retries go on.
const bootAs = role === "all" ? "The Studio" : `The Studio's ${role} service`;
await retryUntilUp("Database and migrations", () => migrateDbLocked(pool), {
  onLongWait: async (err, waitedMs) => {
    const why = scrubText(errorText(err), secretsIn(process.env)).slice(0, 300);
    report.error(err, { where: "boot" });
    const sent = await bareAlert({
      apiRoot: config.telegram.apiRoot,
      token: config.telegram.botToken,
      chatId: config.telegram.ownerChatId,
      text: `${bootAs} can't start: the database has failed for ${Math.round(waitedMs / 60_000)} minutes (${why}). It keeps trying; the running deployment keeps serving until this one is up.`,
    });
    if (!sent) console.error("No local Bot API server is configured (DU_TELEGRAM_API_ROOT), so no Telegram alert: only this log and Sentry have it.");
  },
});

/** Only the api owns the bot: its long poll and its Bot API server. ROLE=all and ROLE=core are the api too. */
const ownsBot = hasRole(role, "api");

// Big-file mode: Telegram's own Bot API server runs next to the app, so files
// up to 2 GB come through. On a Railway volume its login and message queue
// survive deploys and restarts; without one, each start logs in fresh.
const botId = botIdOf(config.telegram.botToken);
const local = ownsBot ? config.telegram.localServer : null;
// If the server keeps crashing, exit 1 so Railway restarts the service. Until
// the app is up there is no work to finish, so it exits at once; once it is
// up, it shuts down cleanly first (set below, next to the signal handlers).
let serverGaveUp = (): void => {
  console.error("Telegram's Bot API server keeps crashing. Exiting so Railway restarts the service.");
  process.exit(1);
};
const telegramServer = local
  ? new BotApiServer({
      apiId: local.apiId,
      apiHash: local.apiHash,
      listen: config.telegram.serverListen,
      ...(local.stateDir ? { dir: local.stateDir } : {}),
      onGiveUp: () => serverGaveUp(),
    })
  : null;
if (telegramServer) await telegramServer.start();
// Back on Telegram's cloud server: a later switch to big-file mode must log out of the cloud again.
// Only the bot's owner decides that; a worker without the api's variables must not undo it.
else if (ownsBot) await forgetCloudLogout(db, botId);

const bot = ownsBot
  ? new Bot(config.telegram.botToken, telegramServer ? { client: { apiRoot: telegramServer.apiRoot } } : undefined)
  : null;
// Waits out Telegram's rate limit instead of failing (the Saturday reel sends many cards at once).
bot?.api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
if (bot && telegramServer) {
  // Proves the keys work on the local server before the bot leaves the cloud one.
  await moveToLocalServer(db, botId, () => bot.init(), () => new Api(config.telegram.botToken).logOut()).catch(async (err) => {
    console.error(errorText(err));
    await telegramServer.stop();
    process.exit(1);
  });
}

/**
 * The api sends through its own bot. Worker and render send through a bare
 * Api that never polls: to Telegram's cloud server, or in big-file mode to
 * the api's Bot API server (DU_TELEGRAM_API_ROOT). The mode is read from the
 * database before sends (cached 30 s), so they follow the api's switches.
 * They refuse to start in big-file mode without DU_TELEGRAM_API_ROOT, and
 * refuse each send if the bot moves there later, rather than pull it back
 * to the cloud.
 */
async function makeMessenger(): Promise<Messenger> {
  // Big-file mode also lifts what the bot can send, so a long-form rough cut goes out as a video.
  if (bot) return new GrammyMessenger(bot.api, config.telegram.ownerChatId, telegramServer ? BIG_FILE_UPLOAD_BYTES : CLOUD_UPLOAD_BYTES);
  const routed = new RoutedMessenger(config.telegram.botToken, config.telegram.ownerChatId, {
    apiRoot: config.telegram.apiRoot,
    // The api's big-file variables on this service mean big-file mode.
    staticBigFile: config.telegram.localServer !== null,
    isBigFile: () => bigFileInDb(db, config.telegram.botToken),
  });
  try {
    await routed.bootCheck();
    return routed;
  } catch (err) {
    console.error(errorText(err));
    report.error(err, { where: "boot" });
    await flushSentry();
    process.exit(1);
  }
}
const messenger = await makeMessenger();
const whisper = config.whisper ? new WhisperTranscriber(config.whisper.bin, config.whisper.model) : null;
const blobs = new R2BlobStore(config.r2);
const deepgram = new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model);
const drive = config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null;
const agent = new SdkAgentRunner();
const renderer = new FfmpegRenderer();
// Every paid generation goes through here: only the providers whose keys are set (shared/providers).
const providers = new ProviderLayer({
  db,
  timeZone: config.timezone,
  budgets: config.budgets,
  blobs,
  adapters: buildAdapters(config.providers.keys),
  routes: config.providers.routes,
  downloadCaps: config.providers.downloadCaps,
  // A call that ran but couldn't be recorded: Rye hears once. app is built just below.
  alert: (key, text) => app.ctx.alerter.alert(key, text),
});

// /check's Claude calls go through runAgent, so they count toward the daily
// budget, show in /status, and go in the ledger under the reserve. Each is
// cut off after 2 minutes.
const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
  const res = await runAgent(
    { db, agent, dailyBudgetUsd: config.dailyClaudeBudgetUsd, timeZone: config.timezone, budgets: config.budgets },
    {
      purpose: "check",
      sourceId: null,
      lane: null,
      model: config.storyBrain.model,
      systemPrompt: "You are a smoke test. Follow the instructions exactly.",
      prompt,
      jsonSchema,
      ...caps,
      signal: AbortSignal.timeout(2 * 60_000),
    },
  );
  if (res.outcome !== "success") throw new Error(`run ended with ${describeStop(res)}`);
  return res;
};

const app = buildApp({
  config,
  db,
  messenger,
  blobs,
  telegramFiles: !bot
    ? NO_TELEGRAM_FILES
    : telegramServer
      ? new LocalTelegramFiles(telegramServer.apiRoot, config.telegram.botToken)
      : new TelegramFileDownloader(bot.api, config.telegram.botToken),
  drive,
  transcriber: new FallbackTranscriber(deepgram, whisper),
  agent,
  renderer,
  providers,
  // M1 1.1: drop. The drop page's uploads, on the same R2 client.
  multipart: new R2Multipart(blobs),
  // M12: each dropped file probed once, when its upload completes.
  uploadProbe: ffprobeUploadProber(),
  // M1 1.8: QC reads 1.5's renders table.
  qcRenders: rendersSource(db),
  // M1 1.7: the review room shows the renders' media (stations/14-render/review-source.ts) with QC's
  // and the critic's verdicts on top (batch approve reads them). M1 1.6b: each platform's package from
  // the packages table, and Rye's edits back to it (stations/16-package/review.ts).
  review: withQc(new RendersReviewSource({ blobs, packages: packageSource(config), priceFloorUsd: config.kayfabe.priceFloorUsd }), () => app.ctx.deps.qcRenders),
  // QA B3: the room's Retry on a failed piece is fix-flow's retry (stations/10-plan/recovery.ts).
  pieceRetry: roomPieceRetry,
  checks: () => [
    // /check arriving at all proves the bot works; this line says which mode it is in.
    { name: "telegram", run: async () => (telegramServer ? "big-file mode, files up to 2 GB" : "files up to 20 MB") },
    r2Check(blobs, config.r2.bucket),
    // Deepgram on its own: through the fallback, a bad key would hide behind whisper.
    deepgramCheck(blobs, deepgram),
    claudeCheck(askClaude),
    briefSchemaCheck(askClaude),
    // A real 3-second render on the image's ffmpeg (5.1 on Railway), with the font libass picked.
    renderCheck(renderer),
    ...(drive && config.drive ? [driveCheck(drive, config.drive.folderId)] : []),
    // One free call per provider whose key is set (account or model list, never a generation): "OK" or the error.
    ...providerChecks(providers.adapters(), secretsOf(config.providers.keys)),
    // Counts by status, the oldest queued job, and any dead ones.
    jobsCheck(db),
    // M1 1.3: tier A's denoiser on this image (spike S4).
    deepFilterCheck(deepFilterFrom()),
    // M1 1.5: a real 2-second HyperFrames overlay on this image's Chrome (spike S1).
    graphicsCheck(new MediaTools(), { role }),
  ],
});

const logAlertFailure = (err: unknown) => console.error("Could not send an alert to Telegram:", err);

// Upgrades v2 item 3: the coordinator's decisions file (docs/setup/decisions.json), upserted by
// key on the api. Answered ones are never touched. A file that doesn't parse is told, never fatal.
if (ownsBot) {
  await syncDecisionsFile(db, { docsDir: config.docsDir, defaultLane: config.defaultLane }).then(
    (r) => {
      if (r && (r.added.length || r.updated.length || r.withdrawn.length)) {
        console.log(`Decisions: ${r.added.length} added, ${r.updated.length} updated, ${r.withdrawn.length} withdrawn.`);
      }
    },
    (err) => app.ctx.alerter.alert("decisions", `The decisions file didn't load: ${errorText(err).slice(0, 300)}`).catch(logAlertFailure),
  );
}

// The last line of defense: log it, tell Rye, keep running. Sentry's own handler records it too.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
  app.ctx.alerter.alert("unhandled", `Unexpected error: ${errorText(reason)}`).catch(logAlertFailure);
});

if (bot) {
  registerTelegramEar(bot, { ownerChatId: config.telegram.ownerChatId, senderIds: config.telegram.senderIds }, app.handle);
  bot.catch((err) => {
    report.error(err.error, { where: "telegram" });
    app.ctx.alerter.alert("telegram", `Telegram handler error: ${errorText(err.error)}`).catch(logAlertFailure);
  });
}

// Only this role's kinds of job (shared/jobs.ts ROLE_OF_KIND); every kind for ROLE=all.
app.start();
if (ownsBot) app.checkDrive().catch(logAlertFailure);
// F9 follow-up: at boot, a line per piece in making or redo for over 30 minutes and the jobs that hold it.
if (hasRole(role, "worker")) void logLongWaits(db);

// /health on PORT, for Railway's healthcheck. A port that can't be had is
// logged, not fatal: the pipeline matters more than the probe.
// M1 1.1: drop. The api also serves the drop page and its API, once STUDIO_SESSION_SECRET is set.
const web = ownsBot ? webRoutes(app.ctx.deps) : null;
if (ownsBot && !web) console.log("The drop page is off: STUDIO_SESSION_SECRET isn't set.");
const http = makeHttpServer({ role, sha: version.sha, pingDb: () => db.execute(sql`SELECT 1`) }, web?.routes ?? [], {
  ...(web?.web ?? {}),
  // H8: a 500 goes to Sentry with the route's pattern only (never the path's ids or the query), scrubbed like every event.
  onError: (err, route) => report.error(err, { where: "http", route }),
});
await listen(http, config.port).then(
  () => console.log(`HTTP on port ${config.port}: /health${web ? `, the drop page at ${config.studio.publicUrl}/drop` : ""}`),
  (err) => {
    console.error(`The HTTP server couldn't listen on port ${config.port}: ${errorText(err)}`);
    report.error(err, { where: "http" });
  },
);

const onJobError = (err: unknown) => console.error("Scheduled job failed:", err);
// The doors and the Saturday reel belong to the api, like the bot.
const jobs = ownsBot
  ? [
      // The Drive door is optional; with it off there is nothing to poll.
      ...(config.drive
        ? [
            new Cron(`*/${config.drive.pollMinutes} * * * *`, { protect: true, catch: onJobError }, async () => {
              await app.pollDrive().catch((err) => app.ctx.alerter.alert("drive", `Drive poll failed: ${errorText(err)}`));
            }),
          ]
        : []),
      // Upgrades v2 item 5: the post today list, due at POST_TODAY_HOUR of Rye's day; every
      // 15 minutes it sends whatever of today's list hasn't gone (nothing, once it all has).
      new Cron("*/15 * * * *", { protect: true, catch: onJobError }, async () => {
        await app.postToday();
      }),
      new Cron("0 9 * * 6", { timezone: config.timezone, protect: true, catch: onJobError }, async () => {
        await app
          .saturdayBatch()
          .catch((err) => app.ctx.alerter.alert("saturday", `Saturday review failed: ${errorText(err)}. /reel sends it now.`));
      }),
    ]
  : [];

let stopping = false;
async function shutdown(reason: string, exitCode: number): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`${reason}: finishing running work, then exiting.`);
  // Whatever hangs below, never outlive Railway's drain window.
  setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS + 25_000).unref();
  await shutdownSequence(
    {
      stopJobs: () => {
        for (const job of jobs) job.stop();
      },
      stopBot: async () => {
        await bot?.stop();
      },
      stopApp: (graceMs) => app.stop(graceMs),
      releaseTelegram: async () => {
        if (!telegramServer || !bot) return;
        try {
          // Without a volume, the next deployment's server logs in fresh, and Telegram only
          // promises updates to one server, so this one logs out. On a volume the login stays.
          if (!local?.stateDir) {
            const loggedOut = bot.api
              .logOut()
              .catch((err) => console.warn(`Logging out of the local Bot API server failed: ${errorText(err)}`));
            await Promise.race([loggedOut, sleep(5000, undefined, { ref: false })]);
          }
        } finally {
          await telegramServer.stop(2500);
        }
      },
      closeDb: () => pool.end(),
    },
    SHUTDOWN_GRACE_MS,
    { keepPollingWhileDraining: telegramServer !== null },
  );
  await Promise.race([closeHttpServer(http), sleep(2000, undefined, { ref: false })]);
  await flushSentry();
  process.exit(exitCode);
}
const onSignal = (reason: string, exitCode = 0) =>
  shutdown(reason, exitCode).catch((err) => {
    console.error("Shutdown failed:", err);
    process.exit(1);
  });
process.once("SIGTERM", () => void onSignal("SIGTERM"));
process.once("SIGINT", () => void onSignal("SIGINT"));
serverGaveUp = () => void onSignal("Telegram's Bot API server keeps crashing", 1);

if (bot) {
  const mode = !telegramServer ? "files up to 20 MB" : local?.stateDir ? "big-file mode, login kept on the volume" : "big-file mode";
  const as = role === "all" ? "" : `, role ${role}`;
  await pollTelegram(
    () => bot.start({ onStart: (me) => console.log(`Divine Union Studio listening as @${me.username} (${mode}${as})`) }),
    () => stopping,
  );
} else {
  // No poll here: the job loops and the HTTP server keep the process alive.
  const via = messenger.maxUploadBytes === BIG_FILE_UPLOAD_BYTES ? "the api's Bot API server" : "Telegram's cloud server";
  console.log(`Divine Union Studio ${version.label} running as ${role}: sending through ${via} for now, no polling.`);
}

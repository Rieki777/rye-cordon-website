// Production entry: `node app/main.ts` (Node 22 runs TypeScript directly).
import { autoRetry } from "@grammyjs/auto-retry";
import { Cron } from "croner";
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
import { makeDb, migrateDb } from "../shared/db/client.ts";
import { errorText } from "../shared/notify.ts";
import {
  BIG_FILE_UPLOAD_BYTES,
  CLOUD_UPLOAD_BYTES,
  GrammyMessenger,
  LocalTelegramFiles,
  TelegramFileDownloader,
} from "../shared/telegram.ts";
import { GoogleDriveClient } from "../stations/01-capture/drive.ts";
import { registerTelegramEar } from "../stations/01-capture/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";
import { FallbackTranscriber } from "../stations/02-transcribe/transcriber.ts";
import { WhisperTranscriber } from "../stations/02-transcribe/whisper.ts";
import { FfmpegRenderer } from "../stations/04-cut/ffmpeg.ts";
import { buildApp } from "./build.ts";
import { pollTelegram, shutdownSequence } from "./lifecycle.ts";

// Railway waits RAILWAY_DEPLOYMENT_DRAINING_SECONDS (120) between SIGTERM and
// SIGKILL. Running stages get 90 seconds of that to finish.
const SHUTDOWN_GRACE_MS = 90_000;

const config = loadConfig();
const { db, pool } = makeDb(config.databaseUrl);
await migrateDb(db);

// Big-file mode: Telegram's own Bot API server runs next to the app, so files
// up to 2 GB come through. On a Railway volume its login and message queue
// survive deploys and restarts; without one, each start logs in fresh.
const botId = botIdOf(config.telegram.botToken);
const local = config.telegram.localServer;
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
      ...(local.stateDir ? { dir: local.stateDir } : {}),
      onGiveUp: () => serverGaveUp(),
    })
  : null;
if (telegramServer) await telegramServer.start();
// Back on Telegram's cloud server: a later switch to big-file mode must log out of the cloud again.
else await forgetCloudLogout(db, botId);

const bot = new Bot(config.telegram.botToken, telegramServer ? { client: { apiRoot: telegramServer.apiRoot } } : undefined);
// Waits out Telegram's rate limit instead of failing (the Saturday reel sends many cards at once).
bot.api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
if (telegramServer) {
  // Proves the keys work on the local server before the bot leaves the cloud one.
  await moveToLocalServer(db, botId, () => bot.init(), () => new Api(config.telegram.botToken).logOut()).catch(async (err) => {
    console.error(errorText(err));
    await telegramServer.stop();
    process.exit(1);
  });
}
// Big-file mode also lifts what the bot can send, so a long-form rough cut goes out as a video.
const messenger = new GrammyMessenger(bot.api, config.telegram.ownerChatId, telegramServer ? BIG_FILE_UPLOAD_BYTES : CLOUD_UPLOAD_BYTES);
const whisper = config.whisper ? new WhisperTranscriber(config.whisper.bin, config.whisper.model) : null;
const blobs = new R2BlobStore(config.r2);
const deepgram = new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model);
const drive = config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null;
const agent = new SdkAgentRunner();
const renderer = new FfmpegRenderer();

// /check's Claude calls go through runAgent, so they count toward the daily
// budget and show in /status. Each is cut off after 2 minutes.
const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
  const res = await runAgent(
    { db, agent, dailyBudgetUsd: config.dailyClaudeBudgetUsd, timeZone: config.timezone },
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
  telegramFiles: telegramServer
    ? new LocalTelegramFiles(telegramServer.apiRoot, config.telegram.botToken)
    : new TelegramFileDownloader(bot.api, config.telegram.botToken),
  drive,
  transcriber: new FallbackTranscriber(deepgram, whisper),
  agent,
  renderer,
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
    // Counts by status, the oldest queued job, and any dead ones.
    jobsCheck(db),
  ],
});

const logAlertFailure = (err: unknown) => console.error("Could not send an alert to Telegram:", err);

// The last line of defense: log it, tell Rye, keep running.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
  app.ctx.alerter.alert("unhandled", `Unexpected error: ${errorText(reason)}`).catch(logAlertFailure);
});

registerTelegramEar(bot, { ownerChatId: config.telegram.ownerChatId, senderIds: config.telegram.senderIds }, app.handle);
bot.catch((err) =>
  app.ctx.alerter.alert("telegram", `Telegram handler error: ${errorText(err.error)}`).catch(logAlertFailure),
);

app.start();
app.checkDrive().catch(logAlertFailure);

const onJobError = (err: unknown) => console.error("Scheduled job failed:", err);
const jobs = [
  // The Drive door is optional; with it off there is nothing to poll.
  ...(config.drive
    ? [
        new Cron(`*/${config.drive.pollMinutes} * * * *`, { protect: true, catch: onJobError }, async () => {
          await app.pollDrive().catch((err) => app.ctx.alerter.alert("drive", `Drive poll failed: ${errorText(err)}`));
        }),
      ]
    : []),
  new Cron("0 9 * * 6", { timezone: config.timezone, protect: true, catch: onJobError }, async () => {
    await app
      .saturdayBatch()
      .catch((err) => app.ctx.alerter.alert("saturday", `Saturday review failed: ${errorText(err)}. /reel sends it now.`));
  }),
];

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
      stopBot: () => bot.stop(),
      stopApp: (graceMs) => app.stop(graceMs),
      releaseTelegram: async () => {
        if (!telegramServer) return;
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

const mode = !telegramServer ? "files up to 20 MB" : local?.stateDir ? "big-file mode, login kept on the volume" : "big-file mode";
await pollTelegram(
  () => bot.start({ onStart: (me) => console.log(`Divine Union Studio listening as @${me.username} (${mode})`) }),
  () => stopping,
);

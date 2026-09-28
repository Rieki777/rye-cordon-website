// Production entry: `node app/main.ts` (Node 22 runs TypeScript directly).
import { autoRetry } from "@grammyjs/auto-retry";
import { Cron } from "croner";
import { Bot } from "grammy";
import { SdkAgentRunner } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { loadConfig } from "../shared/config.ts";
import { makeDb, migrateDb } from "../shared/db/client.ts";
import { errorText } from "../shared/notify.ts";
import { GrammyMessenger, TelegramFileDownloader } from "../shared/telegram.ts";
import { GoogleDriveClient } from "../stations/01-capture/drive.ts";
import { registerTelegramEar } from "../stations/01-capture/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";
import { FallbackTranscriber } from "../stations/02-transcribe/transcriber.ts";
import { WhisperTranscriber } from "../stations/02-transcribe/whisper.ts";
import { buildApp } from "./build.ts";
import { pollTelegram, shutdownSequence } from "./lifecycle.ts";

// Railway waits RAILWAY_DEPLOYMENT_DRAINING_SECONDS (120) between SIGTERM and
// SIGKILL. Running stages get 90 seconds of that to finish.
const SHUTDOWN_GRACE_MS = 90_000;

const config = loadConfig();
const { db, pool } = makeDb(config.databaseUrl);
await migrateDb(db);
const bot = new Bot(config.telegram.botToken);
// Waits out Telegram's rate limit instead of failing (the Saturday reel sends many cards at once).
bot.api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
const messenger = new GrammyMessenger(bot.api, config.telegram.ownerChatId);
const whisper = config.whisper ? new WhisperTranscriber(config.whisper.bin, config.whisper.model) : null;

const app = buildApp({
  config,
  db,
  messenger,
  blobs: new R2BlobStore(config.r2),
  telegramFiles: new TelegramFileDownloader(bot.api, config.telegram.botToken),
  drive: config.drive ? GoogleDriveClient.fromServiceAccount(config.drive.serviceAccountJson) : null,
  transcriber: new FallbackTranscriber(new DeepgramTranscriber(config.deepgram.apiKey, config.deepgram.model), whisper),
  agent: new SdkAgentRunner(),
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
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: finishing running work, then exiting.`);
  // Whatever hangs below, never outlive Railway's drain window.
  setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS + 25_000).unref();
  await shutdownSequence(
    {
      stopJobs: () => {
        for (const job of jobs) job.stop();
      },
      stopBot: () => bot.stop(),
      stopApp: (graceMs) => app.stop(graceMs),
      closeDb: () => pool.end(),
    },
    SHUTDOWN_GRACE_MS,
  );
  process.exit(0);
}
const onSignal = (signal: string) =>
  shutdown(signal).catch((err) => {
    console.error("Shutdown failed:", err);
    process.exit(1);
  });
process.once("SIGTERM", () => void onSignal("SIGTERM"));
process.once("SIGINT", () => void onSignal("SIGINT"));

await pollTelegram(
  () => bot.start({ onStart: (me) => console.log(`Divine Union Studio listening as @${me.username}`) }),
  () => stopping,
);

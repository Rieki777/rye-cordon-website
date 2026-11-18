// Telegram for the roles that don't own the bot (worker, render). Only the
// api role long-polls and runs the Bot API server. The others send through
// a bare grammY Api: no Bot, no getUpdates, so no 409s and no stolen updates.
// Sending from many processes is fine on both Telegram's cloud server and
// the api's own Bot API server; only polling has to be single.
import { autoRetry } from "@grammyjs/auto-retry";
import { Api } from "grammy";
import { getState } from "../shared/app-state.ts";
import { botIdOf, cloudLogoutKey } from "../shared/bot-api-server.ts";
import type { Config } from "../shared/config.ts";
import type { Db } from "../shared/db/client.ts";
import type { Messenger, TelegramFiles } from "../shared/messenger.ts";
import { BIG_FILE_UPLOAD_BYTES, CLOUD_UPLOAD_BYTES, GrammyMessenger } from "../shared/telegram.ts";

export type SendRoute = {
  /** The api's Bot API server; null for Telegram's cloud server. */
  apiRoot: string | null;
  maxUploadBytes: number;
};

/**
 * Where a worker or render process sends. bigFileInDb: the api recorded that
 * the bot left the cloud server (app_state), which a worker sees even
 * without the api's DU_TELEGRAM_API_ID. In big-file mode a call to the cloud
 * server would log the bot back in there and could swallow Rye's messages,
 * so without DU_TELEGRAM_API_ROOT this refuses to start.
 */
export function sendRoute(config: Pick<Config, "telegram">, bigFileInDb: boolean): SendRoute {
  const bigFile = config.telegram.localServer !== null || bigFileInDb;
  const { apiRoot } = config.telegram;
  if (bigFile && !apiRoot) {
    throw new Error(
      "The bot is in big-file mode, so this role can't send through Telegram's cloud server. " +
        "Set DU_TELEGRAM_API_ROOT to the api's Bot API server (http://studio-api.railway.internal:8081) and " +
        "DU_TELEGRAM_SERVER_LISTEN=:: on studio-api. See docs/deploy-roles.md.",
    );
  }
  return { apiRoot, maxUploadBytes: bigFile ? BIG_FILE_UPLOAD_BYTES : CLOUD_UPLOAD_BYTES };
}

/** True if the api has logged the bot out of the cloud server (big-file mode). */
export async function bigFileInDb(db: Db, botToken: string): Promise<boolean> {
  return (await getState(db, cloudLogoutKey(botIdOf(botToken)))) !== null;
}

/** A messenger that only sends, with the same rate-limit waits as the bot's. */
export function sendOnlyMessenger(config: Pick<Config, "telegram">, route: SendRoute, fetchFn?: typeof fetch): Messenger {
  const api = new Api(config.telegram.botToken, {
    ...(route.apiRoot ? { apiRoot: route.apiRoot } : {}),
    ...(fetchFn ? { fetch: fetchFn } : {}),
  });
  api.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
  return new GrammyMessenger(api, config.telegram.ownerChatId, route.maxUploadBytes);
}

/** Worker and render never claim capture (shared/jobs.ts ROLE_OF_KIND), so they never read Telegram's files. */
export const NO_TELEGRAM_FILES: TelegramFiles = {
  download: async () => {
    throw new Error("Telegram files are read by the api role only (capture runs there)");
  },
};

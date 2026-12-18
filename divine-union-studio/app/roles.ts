// Telegram for the roles that don't own the bot (worker, render). Only the
// api role long-polls and runs the Bot API server. The others send through
// a bare grammY Api: no Bot, no getUpdates, so no 409s and no stolen updates.
// Sending from many processes is fine on both Telegram's cloud server and
// the api's own Bot API server; only polling has to be single.
//
// The route follows the bot. The api can move it between Telegram's cloud
// server and its own Bot API server (big-file mode) with a redeploy, and a
// worker isn't restarted when that happens, so big-file mode is read from the
// database before sends, cached for about 30 seconds.
import { autoRetry } from "@grammyjs/auto-retry";
import { Api } from "grammy";
import { getState } from "../shared/app-state.ts";
import { botIdOf, cloudLogoutKey } from "../shared/bot-api-server.ts";
import type { Db } from "../shared/db/client.ts";
import type { LocalFile, Messenger, SendOptions, TelegramFiles, VideoOptions } from "../shared/messenger.ts";
import { errorText } from "../shared/notify.ts";
import { report } from "../shared/sentry.ts";
import { BIG_FILE_UPLOAD_BYTES, CLOUD_UPLOAD_BYTES, GrammyMessenger } from "../shared/telegram.ts";

/** How long a reading of big-file mode is trusted. */
export const MODE_TTL_MS = 30_000;

/** True if the api has logged the bot out of the cloud server (big-file mode). */
export async function bigFileInDb(db: Db, botToken: string): Promise<boolean> {
  return (await getState(db, cloudLogoutKey(botIdOf(botToken)))) !== null;
}

/**
 * The bot is in big-file mode and this service has no DU_TELEGRAM_API_ROOT.
 * A call to Telegram's cloud server would log the bot back in there and
 * could swallow Rye's messages, so the message isn't sent at all.
 */
export class TelegramRouteRefused extends Error {}

const NO_ROOT =
  "The bot is in big-file mode, so this service can't send through Telegram's cloud server. " +
  "Set DU_TELEGRAM_API_ROOT to the api's Bot API server (http://studio-api.railway.internal:8081) and " +
  "DU_TELEGRAM_SERVER_LISTEN=:: on studio-api. See docs/deploy-roles.md.";
const ROOT_UNUSED =
  "DU_TELEGRAM_API_ROOT is set, but the bot is on Telegram's cloud server (not in big-file mode), so this service sends there.";

export type RoutedOptions = {
  /** The api's Bot API server (DU_TELEGRAM_API_ROOT), or null. */
  apiRoot: string | null;
  /** This service has the api's big-file variables: big-file mode, whatever the database says. */
  staticBigFile: boolean;
  /** Reads big-file mode (bigFileInDb). */
  isBigFile: () => Promise<boolean>;
  ttlMs?: number;
  now?: () => number;
  fetchFn?: typeof fetch;
  warn?: (message: string) => void;
  reportRefusal?: (err: TelegramRouteRefused) => void;
};

/** A messenger that only sends, routed by the bot's current mode, with the bot's rate-limit waits. */
export class RoutedMessenger implements Messenger {
  private readonly cloud: GrammyMessenger;
  private readonly local: GrammyMessenger | null;
  private readonly opts: Required<Omit<RoutedOptions, "fetchFn" | "apiRoot">>;
  private known: { bigFile: boolean; at: number } | null = null;
  private checking: Promise<boolean> | null = null;
  private warned = false;

  constructor(token: string, chatId: number, opts: RoutedOptions) {
    const api = (apiRoot?: string) => {
      const a = new Api(token, { ...(apiRoot ? { apiRoot } : {}), ...(opts.fetchFn ? { fetch: opts.fetchFn } : {}) });
      a.config.use(autoRetry({ maxRetryAttempts: 5, maxDelaySeconds: 300 }));
      return a;
    };
    this.cloud = new GrammyMessenger(api(), chatId, CLOUD_UPLOAD_BYTES);
    this.local = opts.apiRoot ? new GrammyMessenger(api(opts.apiRoot), chatId, BIG_FILE_UPLOAD_BYTES) : null;
    this.opts = {
      staticBigFile: opts.staticBigFile,
      isBigFile: opts.isBigFile,
      ttlMs: opts.ttlMs ?? MODE_TTL_MS,
      now: opts.now ?? Date.now,
      warn: opts.warn ?? ((m) => console.warn(m)),
      reportRefusal: opts.reportRefusal ?? ((err) => report.error(err, { where: "telegram-route" })),
    };
  }

  /** Big-file mode now, read at most once per ttl. A failed read keeps the last known answer. */
  async bigFile(): Promise<boolean> {
    if (this.opts.staticBigFile) return true;
    const now = this.opts.now();
    if (this.known && now - this.known.at < this.opts.ttlMs) return this.known.bigFile;
    this.checking ??= this.opts
      .isBigFile()
      .then((bigFile) => {
        this.known = { bigFile, at: this.opts.now() };
        return bigFile;
      })
      .catch((err: unknown) => {
        if (!this.known) throw err;
        console.warn(`Couldn't read the bot's Telegram mode; keeping the last one: ${errorText(err)}`);
        return this.known.bigFile;
      })
      .finally(() => {
        this.checking = null;
      });
    return this.checking;
  }

  /** At boot: refuses big-file mode without an api root, and warns about an api root the bot doesn't use. */
  async bootCheck(): Promise<void> {
    const bigFile = await this.bigFile();
    if (bigFile && !this.local) throw new TelegramRouteRefused(NO_ROOT);
    if (!bigFile && this.local) this.opts.warn(ROOT_UNUSED);
  }

  private async route(): Promise<GrammyMessenger> {
    if (await this.bigFile()) {
      if (this.local) return this.local;
      const err = new TelegramRouteRefused(`Message not sent. ${NO_ROOT}`);
      console.error(err.message);
      this.opts.reportRefusal(err);
      throw err;
    }
    if (this.local && !this.warned) {
      this.warned = true;
      this.opts.warn(ROOT_UNUSED);
    }
    return this.cloud;
  }

  /** The last known route's limit; the cloud's until a send has read the mode. */
  get maxUploadBytes(): number {
    return (this.opts.staticBigFile || this.known?.bigFile) && this.local ? BIG_FILE_UPLOAD_BYTES : CLOUD_UPLOAD_BYTES;
  }

  async send(text: string, opts?: SendOptions): Promise<number> {
    return (await this.route()).send(text, opts);
  }

  async sendVideo(file: LocalFile, opts: VideoOptions): Promise<number> {
    return (await this.route()).sendVideo(file, opts);
  }

  async sendDocument(file: LocalFile, opts?: { caption?: string }): Promise<number> {
    return (await this.route()).sendDocument(file, opts);
  }

  async sendPhoto(file: LocalFile, opts: SendOptions & { caption: string }): Promise<number> {
    return (await this.route()).sendPhoto(file, opts);
  }

  async sendTo(chatId: number, text: string): Promise<void> {
    return (await this.route()).sendTo(chatId, text);
  }

  async answerButton(callbackId: string, text?: string): Promise<void> {
    return (await this.route()).answerButton(callbackId, text);
  }

  async edit(messageId: number, text: string, opts?: Pick<SendOptions, "buttons">): Promise<void> {
    return (await this.route()).edit(messageId, text, opts);
  }
}

/** Worker and render never claim capture (shared/jobs.ts ROLE_OF_KIND), so they never read Telegram's files. */
export const NO_TELEGRAM_FILES: TelegramFiles = {
  download: async () => {
    throw new Error("Telegram files are read by the api role only (capture runs there)");
  },
};

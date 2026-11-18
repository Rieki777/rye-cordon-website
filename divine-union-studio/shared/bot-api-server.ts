// Big-file mode: Telegram's own Bot API server, run next to the app in
// --local mode, lets the bot fetch files up to 2 GB instead of 20 MB.
import { spawn as spawnProcess, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { GrammyError } from "grammy";
import { deleteState, getState, setState } from "./app-state.ts";
import type { Db } from "./db/client.ts";
import { errorText } from "./notify.ts";

export type BotApiServerOptions = {
  apiId: number;
  apiHash: string;
  port?: number;
  /**
   * The address it listens on. 127.0.0.1 (the default) keeps it to this
   * machine; "::" opens it to Railway's private network, so studio-worker
   * and studio-render can send through it (docs/deploy-roles.md).
   */
  listen?: string;
  /**
   * The server's working directory: its login and message queue. On a Railway
   * volume they survive deploys and restarts.
   */
  dir?: string;
  /** Where downloaded files land until they are in R2. Kept off the volume. */
  filesDir?: string;
  bin?: string;
  spawn?: (bin: string, args: string[], env: NodeJS.ProcessEnv) => ChildProcess;
  /** True once the server answers HTTP at all (it answers 404 at /). */
  probe?: (url: string) => Promise<boolean>;
  restartDelayMs?: number;
  /** When it keeps crashing. The default exits, so Railway restarts the whole service. */
  onGiveUp?: () => void;
};

/** How this process reaches a server listening on `listen`: loopback for any wildcard address. */
function selfAddress(listen: string): string {
  if (listen === "::") return "[::1]";
  if (listen === "0.0.0.0") return "127.0.0.1";
  return listen.includes(":") ? `[${listen}]` : listen;
}

const CRASH_WINDOW_MS = 10 * 60_000;
const MAX_CRASHES = 5;

async function answersHttp(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}

/** Runs telegram-bot-api as a child process, restarts it if it crashes, and stops it on shutdown. */
export class BotApiServer {
  readonly apiRoot: string;
  private readonly bin: string;
  private readonly dir: string;
  private readonly filesDir: string;
  private readonly args: string[];
  private readonly env: NodeJS.ProcessEnv;
  private readonly spawnFn: NonNullable<BotApiServerOptions["spawn"]>;
  private readonly probe: (url: string) => Promise<boolean>;
  private readonly restartDelayMs: number;
  private readonly onGiveUp: () => void;
  private child: ChildProcess | null = null;
  private startError: Error | null = null;
  private stopping = false;
  private crashes: number[] = [];

  constructor(opts: BotApiServerOptions) {
    const port = opts.port ?? 8081;
    const listen = opts.listen ?? "127.0.0.1";
    this.apiRoot = `http://${selfAddress(listen)}:${port}`;
    this.bin = opts.bin ?? "telegram-bot-api";
    this.dir = opts.dir ?? "/tmp/telegram-bot-api";
    this.filesDir = opts.filesDir ?? "/tmp/telegram-bot-api-files";
    this.args = [
      "--local",
      `--dir=${this.dir}`,
      `--files-dir=${this.filesDir}`,
      `--temp-dir=${this.filesDir}/http-tmp`,
      `--http-ip-address=${listen}`,
      `--http-port=${port}`,
    ];
    // The keys go in its environment, not its arguments, so a process list never shows them.
    // Nothing else from the app's environment goes along.
    this.env = { PATH: process.env.PATH, TELEGRAM_API_ID: String(opts.apiId), TELEGRAM_API_HASH: opts.apiHash };
    this.spawnFn = opts.spawn ?? ((bin, args, env) => spawnProcess(bin, args, { env, stdio: ["ignore", "inherit", "inherit"] }));
    this.probe = opts.probe ?? answersHttp;
    this.restartDelayMs = opts.restartDelayMs ?? 2000;
    this.onGiveUp =
      opts.onGiveUp ??
      (() => {
        console.error("Telegram's Bot API server keeps crashing. Exiting so Railway restarts the service.");
        process.exit(1);
      });
  }

  /** Starts the server and waits until it answers. */
  async start(timeoutMs = 30_000): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    mkdirSync(`${this.filesDir}/http-tmp`, { recursive: true });
    this.launch();
    const deadline = Date.now() + timeoutMs;
    while (!(await this.probe(`${this.apiRoot}/`))) {
      if (this.startError) throw new Error(`Couldn't run ${this.bin}: ${this.startError.message}`);
      if (Date.now() > deadline) throw new Error(`Telegram's Bot API server didn't answer within ${timeoutMs / 1000} s`);
      await sleep(100);
    }
  }

  private launch(): void {
    const child = this.spawnFn(this.bin, this.args, this.env);
    child.once("error", (err) => {
      this.startError = err;
      console.error(`Couldn't run ${this.bin}:`, err);
    });
    child.once("exit", (code, signal) => this.exited(code, signal));
    this.child = child;
  }

  private exited(code: number | null, signal: NodeJS.Signals | null): void {
    this.child = null;
    if (this.stopping) return;
    const now = Date.now();
    this.crashes = [...this.crashes.filter((t) => now - t < CRASH_WINDOW_MS), now];
    if (this.crashes.length >= MAX_CRASHES) return this.onGiveUp();
    console.error(`Telegram's Bot API server exited (${signal ?? `code ${code}`}); restarting it.`);
    setTimeout(() => {
      if (!this.stopping) this.launch();
    }, this.restartDelayMs).unref();
  }

  /** SIGTERM, then SIGKILL if it hasn't exited within graceMs. */
  async stop(graceMs = 5000): Promise<void> {
    this.stopping = true;
    const child = this.child;
    if (!child) return;
    const exited = new Promise<boolean>((resolve) => child.once("exit", () => resolve(true)));
    child.kill("SIGTERM");
    if (!(await Promise.race([exited, sleep(graceMs, false, { ref: false })]))) child.kill("SIGKILL");
  }
}

/** The bot's numeric id: the part of its token before the colon. */
export function botIdOf(token: string): string {
  return token.split(":")[0] ?? "";
}

/** The app_state row that says the bot left the cloud server. Worker and render read it to know big-file mode. */
export const cloudLogoutKey = (botId: string) => `telegram_cloud_logout:${botId}`;

/**
 * Big-file mode starts here. It first proves the local server accepts these
 * keys (getMe), and only then logs the bot out of api.telegram.org, because
 * Telegram only promises every update to one server at a time. The logout
 * happens once per bot and is recorded: any later call to the cloud server
 * would log the bot back in there and could swallow messages.
 */
export async function moveToLocalServer(
  db: Db,
  botId: string,
  getMe: () => Promise<unknown>,
  logOutOfCloud: () => Promise<true>,
): Promise<void> {
  try {
    await getMe();
  } catch (err) {
    const why = err instanceof GrammyError ? err.description : errorText(err);
    throw new Error(
      `Telegram's Bot API server won't run the bot: ${why}. Check DU_TELEGRAM_API_ID and DU_TELEGRAM_API_HASH against my.telegram.org, and DU_TELEGRAM_BOT_TOKEN.`,
    );
  }
  const key = cloudLogoutKey(botId);
  if (await getState(db, key)) return;
  try {
    await logOutOfCloud();
  } catch (err) {
    // An answer from Telegram (say, "already logged out") settles it. A network error doesn't.
    if (!(err instanceof GrammyError)) {
      console.warn(`Couldn't reach Telegram's cloud server to log the bot out; trying again next start. ${errorText(err)}`);
      return;
    }
    console.warn(`Telegram's cloud server answered the logout with: ${err.description}`);
  }
  await setState(db, key, new Date().toISOString());
}

/** Back on the cloud server: if big-file mode returns later, it must log out of the cloud again. */
export async function forgetCloudLogout(db: Db, botId: string): Promise<void> {
  await deleteState(db, cloudLogoutKey(botId));
}

import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { DEFAULT_BIO_TELL, DEFAULT_PRICE_FLOOR_USD, currentExtraTells, plausiblePrice, setExtraTells, tellsIn, usd } from "./absurdity.ts";
import { r2Endpoint } from "./blob.ts";
import { JOB_KINDS, SERIAL_KINDS, parseRole, type JobKind, type Role } from "./jobs.ts";
import { DEFAULT_LANE_ID, LANE_IDS, resolveLane, type LaneId } from "./lanes.ts";
import { PLATFORM_IDS, type PlatformId } from "./platforms.ts";
import { DEFAULT_DOWNLOAD_CAPS, type DownloadCaps } from "./providers/download.ts";
import { providerKeysFrom, type ProviderKeys } from "./providers/index.ts";
import { DEFAULT_ROUTES, type Routes } from "./providers/routes.ts";

/** The surfaces a piece can go to: the profile ids (shared/platforms.ts, WP 1.6a). */
export const PLATFORMS = PLATFORM_IDS;
export type Platform = PlatformId;

/**
 * The platform names brief.json v2 uses, unchanged since v1 (ENABLED_PLATFORMS
 * lists these). Each is a profile id or an alias of one (resolvePlatform).
 */
export const BRIEF_PLATFORMS = ["youtube_shorts", "tiktok", "instagram", "x", "threads"] as const;
export type BriefPlatform = (typeof BRIEF_PLATFORMS)[number];

/** What a monthly budget belongs to: a lane, or the reserve (retakes, Ship transforms, spend outside every lane). */
export const BUDGET_LANES = [...LANE_IDS, "reserve"] as const;
export type BudgetLane = (typeof BUDGET_LANES)[number];

/** Monthly budgets in USD: each lane's for generation, and the cap on all paid spend. /budget overrides them. */
export type MonthlyBudgets = { lanes: Record<BudgetLane, number>; capUsd: number };

/** docs/plans/2026-11-17-the-studio.md section 9. */
export const DEFAULT_MONTHLY_BUDGETS: MonthlyBudgets = {
  // Regen Civics took SEEDS' 150 when the lanes merged (2026-11-17): 150 plus its own 30. Rye's 0 folded in on 2026-11-22.
  lanes: { "divine-union": 20, "regen-civics": 180, reserve: 30 },
  capUsd: 450,
};

/** A zone name Intl knows. */
function validZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Rye's zone when nothing says otherwise: Hawaii (UTC-10, no DST). */
export const DEFAULT_STUDIO_TZ = "Pacific/Honolulu";

/** Item 5: the one zone Rye reads times in: STUDIO_TZ, else POST_TODAY_TZ (Pacific/Honolulu by default). */
export const studioZone = (e: { STUDIO_TZ?: string | undefined; POST_TODAY_TZ: string }): string => e.STUDIO_TZ?.trim() || e.POST_TODAY_TZ;

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("divine-union"),
  DU_TELEGRAM_BOT_TOKEN: z.string().min(1),
  DU_TELEGRAM_OWNER_CHAT_ID: z.coerce.number().int().positive(),
  DU_TELEGRAM_SENDER_IDS: z.string().default(""),
  DU_TELEGRAM_API_ID: z.coerce.number().int().positive().optional(),
  DU_TELEGRAM_API_HASH: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  DIVINE_UNION_DRIVE_FOLDER_ID: z.string().optional(),
  // Railway sets this when a volume is attached to the service.
  RAILWAY_VOLUME_MOUNT_PATH: z.string().optional(),
  DEEPGRAM_API_KEY: z.string().min(1),
  DEEPGRAM_MODEL: z.string().min(1).default("nova-3"),
  ANTHROPIC_API_KEY: z.string().min(1),
  STORY_BRAIN_MODEL: z.string().min(1),
  STORY_BRAIN_MODEL_LONG: z.string().min(1),
  // The feedback sorter (WP 0.7): a small, cheap model is enough to say taste, process or bug.
  SORTER_MODEL: z.string().min(1).default("claude-haiku-5-5"),
  // /reply (stations/07-community/reply.ts): sorts a Divine Union comment and drafts in character. SORTER_MODEL unless set.
  REPLY_MODEL: z.string().min(1).optional(),
  // M1 1.2: a model per order purpose, each STORY_BRAIN_MODEL unless set.
  PLANNER_MODEL: z.string().min(1).optional(),
  MINER_MODEL: z.string().min(1).optional(),
  DIRECTOR_MODEL: z.string().min(1).optional(),
  CRITIC_MODEL: z.string().min(1).optional(),
  PACKAGER_MODEL: z.string().min(1).optional(),
  // M1 1.2: the most pieces one order may plan (count expanded).
  MAX_PIECES_PER_ORDER: z.coerce.number().int().min(1).max(200).default(40),
  // Red team H5: an order may spend its G0 estimate times this (and at least $2 over it) before it pauses for Rye.
  ORDER_BUDGET_MARGIN: z.coerce.number().min(1).default(1.5),
  // First-order defaults: while the Studio has fewer than 3 approved orders, a plan makes at most this many
  // pieces (count expanded), and each piece goes to at most MAX_PLATFORMS_PER_PIECE platforms.
  FIRST_ORDER_MAX_PIECES: z.coerce.number().int().min(1).max(200).default(12),
  MAX_PLATFORMS_PER_PIECE: z.coerce.number().int().min(1).max(13).default(3),
  // M1 1.4: the most one mining job (an order's lane) may spend on Claude, in USD.
  MINE_JOB_CEILING_USD: z.coerce.number().positive().default(6),
  // The Blender station (stations/19-blender): the most one render may cost on Modal, in USD (estimated before it runs),
  // and the model that writes its scenes (STORY_BRAIN_MODEL unless set).
  BLENDER_JOB_CAP_USD: z.coerce.number().positive().max(20).default(3),
  BLENDER_MODEL: z.string().min(1).optional(),
  // Upgrades v2 item 6: music beds come from Suno (Rye, 2026-11-22). 1 turns on /beds make, the Eleven Music fallback.
  BEDS_ELEVEN_MUSIC: z.enum(["0", "1", "true", "false"]).default("0"),
  // M1 1.8: the longest stretch QC excuses as a protected pause or reaction hold (silence, a held frame), in s.
  QC_PROTECTED_MAX_SEC_KAYFABE: z.coerce.number().positive().default(4),
  QC_PROTECTED_MAX_SEC: z.coerce.number().positive().default(2),
  DAILY_CLAUDE_BUDGET_USD: z.coerce.number().positive().default(10),
  ENABLED_PLATFORMS: z.string().default("youtube_shorts,tiktok,instagram"),
  DRIVE_POLL_MINUTES: z.coerce.number().int().min(1).max(59).default(5),
  // Node's own process zone only. Every time Rye reads uses STUDIO_TZ (below).
  TZ: z.string().default("America/Los_Angeles"),
  // Item 5 (Ask and Learn batch C): the one time zone for everything Rye reads
  // and every "Rye's day" (plan cards, ready-by lines, the posting list, the
  // digests, the Saturday cards, the budgets' day and month). Unset: POST_TODAY_TZ.
  STUDIO_TZ: z
    .string()
    .optional()
    .refine((tz) => tz === undefined || tz.trim() === "" || validZone(tz), "STUDIO_TZ must be a time zone name, such as Pacific/Honolulu"),
  // The hand-posting bridge (upgrades v2 item 5): the "post today" list goes out at this
  // hour (0 to 23) of Rye's day, in POST_TODAY_TZ (he is in Hawaii, UTC-10, no DST).
  POST_TODAY_HOUR: z.coerce.number().int().min(0).max(23).default(8),
  POST_TODAY_TZ: z
    .string()
    .default(DEFAULT_STUDIO_TZ)
    .refine(validZone, "POST_TODAY_TZ must be a time zone name, such as Pacific/Honolulu"),
  // Upgrades v2 item 9: the weekly numbers digest reads YouTube with this OAuth
  // client and one refresh token per lane channel (YOUTUBE_REFRESH_TOKEN_<LANE>,
  // made by pnpm youtube:auth <lane>). All optional: unset, the digest runs on the posts table.
  YOUTUBE_OAUTH_CLIENT_ID: z.string().optional(),
  YOUTUBE_OAUTH_CLIENT_SECRET: z.string().optional(),
  // The lane for uploads with no lane hashtag in the caption or note.
  // A merged lane's name (seeds) means the lane it joined.
  DEFAULT_LANE: z.preprocess((v) => (typeof v === "string" ? (resolveLane(v) ?? v) : v), z.enum(LANE_IDS).default(DEFAULT_LANE_ID)),
  WHISPER_BIN: z.string().optional(),
  WHISPER_MODEL: z.string().optional(),
  // "cut=1,transcribe=3": how many jobs of each kind one process runs at once.
  JOB_CONCURRENCY: z.string().default(""),
  // all (default) | api | worker | render. See docs/deploy-roles.md.
  ROLE: z.string().optional(),
  // The HTTP server (/health). Railway sets PORT.
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  // Worker and render, big-file mode: the api's Bot API server on the private network.
  DU_TELEGRAM_API_ROOT: z.string().url().optional(),
  // The api, big-file mode: "::" lets worker and render reach its Bot API server.
  DU_TELEGRAM_SERVER_LISTEN: z.string().default("127.0.0.1"),
  // The provider layer (shared/providers). Each is optional: a provider with no key refuses its calls.
  REPLICATE_API_TOKEN: z.string().optional(),
  FAL_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  ELEVENLABS_API_KEY: z.string().optional(),
  // Optional: without it the Enhance station hands audio on untouched.
  AUPHONIC_API_KEY: z.string().optional(),
  MODAL_TOKEN_ID: z.string().optional(),
  MODAL_TOKEN_SECRET: z.string().optional(),
  // M1 1.3: the Modal endpoint (tier D) and deep-filter (tier A's denoiser).
  MODAL_WORKSPACE: z.string().optional(),
  MODAL_PROXY_TOKEN_ID: z.string().optional(),
  MODAL_PROXY_TOKEN_SECRET: z.string().optional(),
  DEEP_FILTER_BIN: z.string().optional(),
  DEEP_FILTER_ATTEN_FLAG: z.string().optional(),
  FACE_MODEL_PATH: z.string().optional(),
  // Caps on each provider output saved to R2, in MB.
  PROVIDER_MAX_VIDEO_MB: z.coerce.number().positive().optional(),
  PROVIDER_MAX_AUDIO_MB: z.coerce.number().positive().optional(),
  PROVIDER_MAX_IMAGE_MB: z.coerce.number().positive().optional(),
  // M1 1.1: drop. The drop page's address (the one-time links point here), the
  // secret its links and sessions are signed with (unset: the page is off), and
  // R2's S3 API endpoint for presigned uploads.
  STUDIO_PUBLIC_URL: z.string().url().optional(),
  STUDIO_SESSION_SECRET: z.string().min(32).optional(),
  R2_S3_ENDPOINT: z.string().url().optional(),
  // Divine Union (Rye, 2026-11-17): the absurdity is the tell. A price under the
  // floor in a normal unit is flagged price_too_plausible; the bio carries the tell.
  DU_PRICE_FLOOR_USD: z.coerce.number().positive().default(DEFAULT_PRICE_FLOOR_USD),
  KAYFABE_BIO_TELL: z.string().min(1).default(DEFAULT_BIO_TELL),
  // Red-team M7: extra words that name the joke, comma separated. Rye, 2026-11-21: #funny,
  // #skit, #sketch and #humor give the joke away, so they are the default.
  KAYFABE_EXTRA_TELLS: z.string().default("funny,skit,sketch,humor"),
  // C1: the dump tool the nightly backup runs (the image's MariaDB client).
  MYSQLDUMP_BIN: z.string().min(1).default("mariadb-dump"),
  // LOW: MySQL connections per process.
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  // H7: heavy media jobs this process runs at once (shared/media-slots.ts). Unset: 2, or 4 on render.
  MEDIA_SLOTS: z.coerce.number().int().min(1).max(16).optional(),
  // H7: x264 threads per variant encode, a ceiling on the render recipe's. Unset: 4, or 8 on render.
  X264_THREADS: z.coerce.number().int().min(1).max(32).optional(),
});

export type Config = {
  /** Which part of the Studio this process runs. `all` is everything, as one service. */
  role: Role;
  /** Where the HTTP server (/health) listens. */
  port: number;
  databaseUrl: string;
  /** endpoint: R2's S3 API (R2_S3_ENDPOINT, default from the account id). Presigned URLs only work there. */
  r2: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; endpoint: string };
  // M1 1.1: drop
  /**
   * The drop page (and later the review room). publicUrl has no trailing
   * slash. sessionSecret null: the web routes are off and /drop says why.
   */
  studio: { publicUrl: string; sessionSecret: string | null };
  telegram: {
    botToken: string;
    ownerChatId: number;
    /** Others who may send material, such as Rye's partner. Only Rye runs commands and gets cards. */
    senderIds: number[];
    /**
     * Big-file mode: Telegram's own Bot API server runs next to the app, so
     * files up to 2 GB come through. stateDir is where it keeps its login and
     * message queue: a Railway volume if there is one, so both survive deploys.
     */
    localServer: { apiId: number; apiHash: string; stateDir: string | null } | null;
    /** The api's Bot API server, for worker and render to send through in big-file mode. Null: Telegram's cloud server. */
    apiRoot: string | null;
    /** The address the api's Bot API server listens on. 127.0.0.1 keeps it to this machine. */
    serverListen: string;
  };
  /** The optional second door. Null unless both Drive variables are set. */
  drive: { serviceAccountJson: string; folderId: string; pollMinutes: number } | null;
  deepgram: { apiKey: string; model: string };
  storyBrain: { model: string; modelLong: string };
  /** The feedback sorter (stations/05-review/sort.ts): Haiku-class. */
  sorter: { model: string };
  /** /reply (stations/07-community/reply.ts): SORTER_MODEL unless REPLY_MODEL is set. */
  reply: { model: string };
  /** M1 1.2: the model for each order purpose (each defaults to STORY_BRAIN_MODEL). */
  models: { planner: string; miner: string; director: string; critic: string; packager: string };
  /** M1 1.2: order limits. */
  /** firstOrderMaxPieces and maxPlatformsPerPiece hold while fewer than FIRST_ORDERS orders are approved (stations/10-plan/plan-notes.ts). */
  orders: { maxPieces: number; budgetMargin: number; firstOrderMaxPieces: number; maxPlatformsPerPiece: number };
  /** M1 1.4: one mining job stops before a run would take it past this, in USD. */
  mining: { jobCeilingUsd: number };
  /** The Blender station: a render estimated over jobCapUsd (BLENDER_JOB_CAP_USD, $3) is refused; model writes the scenes (BLENDER_MODEL). */
  blender: { jobCapUsd: number; model: string };
  /** Upgrades v2 item 6: elevenMusic (BEDS_ELEVEN_MUSIC, off by default) turns on /beds make, beds from Eleven Music's music route. Suno is the source. */
  beds: { elevenMusic: boolean };
  /** M1 1.8: the longest protected pause QC excuses: in a kayfabe lane (Divine Union's held reactions), and in the others. */
  qc: { protectedMaxSec: { kayfabe: number; other: number } };
  dailyClaudeBudgetUsd: number;
  /** The ledger's defaults (shared/ledger.ts). Overrides from /budget live in the database. */
  budgets: MonthlyBudgets;
  /** The brief's platforms the story brain may use (brief v2 names). */
  enabledPlatforms: BriefPlatform[];
  /** Rye's zone (STUDIO_TZ, else POST_TODAY_TZ): every time he reads, and every "Rye's day". */
  timezone: string;
  /**
   * The hand-posting bridge: the hour of Rye's day the "post today" list goes
   * out (POST_TODAY_HOUR, 8 by default), and his zone (the same as timezone).
   */
  posting: { listHour: number; timeZone: string };
  /**
   * Upgrades v2 item 9: the weekly digest's read-only YouTube access. Null
   * unless the OAuth client is set; refreshTokens has a lane only once its
   * channel is connected (YOUTUBE_REFRESH_TOKEN_<LANE>).
   */
  youtube: { clientId: string; clientSecret: string; refreshTokens: Partial<Record<LaneId, string>> } | null;
  /** Where an upload goes when no hashtag picks a lane. */
  defaultLane: LaneId;
  whisper: { bin: string; model: string } | null;
  /** Jobs of a kind this process runs at once. A kind not listed runs one at a time. */
  jobConcurrency: Partial<Record<JobKind, number>>;
  /** The provider layer: the keys that are set, and the routing table (shared/providers/routes.ts). */
  providers: { keys: ProviderKeys; routes: Routes; downloadCaps: DownloadCaps };
  /**
   * Divine Union's absurdity floor (DU_PRICE_FLOOR_USD) and the in-world bio
   * line every account bio carries (KAYFABE_BIO_TELL, checked by the M3 publisher).
   * extraTells: KAYFABE_EXTRA_TELLS, words added to the tell list (loadConfig sets them).
   */
  kayfabe: { priceFloorUsd: number; bioTell: string; extraTells: readonly string[] };
  /** Operations (the 2026-11-19 red-team fixes): the backup's dump tool. */
  ops: {
    mysqldumpBin: string;
    /** LOW: MySQL connections per process (DB_POOL_SIZE, default 10). */
    dbPoolSize: number;
    /** H7: heavy media jobs at once in this process; null means the role's default (mediaSlotsOf). */
    mediaSlots: number | null;
    /** H7: x264 threads per encode; null means the role's default (x264ThreadsOf). */
    x264Threads: number | null;
  };
  docsDir: string;
  promptsDir: string;
};

export const REPO_DOCS_DIR = fileURLToPath(new URL("../docs/", import.meta.url));
export const REPO_PROMPTS_DIR = fileURLToPath(new URL("../prompts/", import.meta.url));

export function parsePlatforms(list: string): BriefPlatform[] {
  const names = list.split(",").map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (!(BRIEF_PLATFORMS as readonly string[]).includes(name)) {
      throw new Error(`ENABLED_PLATFORMS: unknown platform "${name}"`);
    }
  }
  return names as BriefPlatform[];
}

/** "111, 222" to [111, 222]. A private chat's id is the person's Telegram user ID. */
/** "cut=1, transcribe=3" to { cut: 1, transcribe: 3 }. */
export function parseConcurrency(list: string): Partial<Record<JobKind, number>> {
  const out: Partial<Record<JobKind, number>> = {};
  for (const entry of list.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^([a-z_]+)\s*=\s*(\d+)$/.exec(entry);
    if (!m || Number(m[2]) < 1) throw new Error(`JOB_CONCURRENCY: "${entry}" is not kind=count with a count of 1 or more`);
    const kind = m[1] as JobKind;
    if (!JOB_KINDS.includes(kind)) throw new Error(`JOB_CONCURRENCY: unknown job kind "${kind}" (kinds: ${JOB_KINDS.join(", ")})`);
    if (SERIAL_KINDS.has(kind) && Number(m[2]) > 1) throw new Error(`JOB_CONCURRENCY: ${kind} runs one job at a time; "${entry}" can't be set`);
    out[kind] = Number(m[2]);
  }
  return out;
}

/**
 * Kinds that run more than one at a time unless JOB_CONCURRENCY says
 * otherwise. QA M9: two sources normalize at once (an iPhone 4K HDR proxy
 * peaks near 1 GB of ffmpeg memory, and the mezzanine no longer runs
 * beside it before G0). MEDIA_SLOTS (shared/media-slots.ts) still holds the
 * process-wide limit: each normalize loop takes a slot before it claims.
 */
export const DEFAULT_CONCURRENCY: Partial<Record<JobKind, number>> = { normalize: 2 };

export function concurrencyOf(config: Pick<Config, "jobConcurrency">, kind: JobKind): number {
  return config.jobConcurrency[kind] ?? DEFAULT_CONCURRENCY[kind] ?? 1;
}

/** H7: MEDIA_SLOTS, else 4 on an 8 GB render service and 2 everywhere else (ROLE=all at 6 GB). */
export function mediaSlotsOf(config: Pick<Config, "role" | "ops">): number {
  return config.ops.mediaSlots ?? (config.role === "render" ? 4 : 2);
}

/** H7: X264_THREADS, else 8 on a render service and 4 everywhere else. */
export function x264ThreadsOf(config: Pick<Config, "role" | "ops">): number {
  return config.ops.x264Threads ?? (config.role === "render" ? 8 : 4);
}

export function parseSenderIds(list: string): number[] {
  const ids = list.split(",").map((s) => s.trim()).filter(Boolean);
  for (const id of ids) {
    if (!/^\d+$/.test(id)) throw new Error(`DU_TELEGRAM_SENDER_IDS: "${id}" is not a numeric Telegram user ID`);
  }
  return ids.map(Number);
}

/** Upgrades v2 item 9: YOUTUBE_REFRESH_TOKEN_REGEN_CIVICS, the variable with a lane channel's refresh token. */
export const youtubeTokenVar = (lane: LaneId): string => `YOUTUBE_REFRESH_TOKEN_${lane.toUpperCase().replace(/-/g, "_")}`;

/** Two variables that only work together: both set, or neither. */
function pair<T>(a: [string, T | undefined], b: [string, unknown]): T | undefined {
  if ((a[1] === undefined) !== (b[1] === undefined)) throw new Error(`Set both ${a[0]} and ${b[0]}, or neither.`);
  return a[1];
}

/**
 * Railway's raw editor leaves a variable with no value as NAME=. A blank or
 * all-space value counts as unset, for every variable: a required one is
 * named as missing, and an optional one falls back to its default.
 */
function withoutBlanks(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((kv): kv is [string, string] => (kv[1] ?? "").trim() !== ""));
}

// M1 1.1: drop
/**
 * With the drop page on (STUDIO_SESSION_SECRET set), its address must be
 * set and https: the session cookies are Secure and __Host-. Plain http only
 * for this machine (localhost, 127.0.0.1), for local tests. Anything else
 * stops the boot, loudly.
 */
export function checkStudioUrl(url: string | undefined): void {
  if (!url) throw new Error("STUDIO_SESSION_SECRET is set, so set STUDIO_PUBLIC_URL too (https://studio.multiplayer.earth).");
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) {
    throw new Error(`STUDIO_PUBLIC_URL must be https (got ${u.origin}). Plain http is only for localhost.`);
  }
}

/**
 * The bio tell is in-world (Rye, 2026-11-17): it never says "comedy", and its
 * own prices clear the floor. Anything else stops the boot.
 */
export function checkBioTell(tell: string, floorUsd: number): void {
  const named = tellsIn(tell)[0];
  if (named) throw new Error(`KAYFABE_BIO_TELL must not say "${named}": the absurdity is the tell.`);
  const plausible = plausiblePrice(tell, floorUsd);
  if (plausible) throw new Error(`KAYFABE_BIO_TELL: '${plausible.match}' is under the ${usd(floorUsd)} floor (DU_PRICE_FLOOR_USD).`);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const set = withoutBlanks(env);
  const parsed = Env.safeParse(set);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Bad or missing env vars: ${missing}`);
  }
  const e = parsed.data;
  const role = parseRole(e.ROLE);
  // M1 1.1: drop
  if (e.STUDIO_SESSION_SECRET) checkStudioUrl(e.STUDIO_PUBLIC_URL);
  // Every tell check (package lint, Check C14, the brand kit) reads the extra tells from here.
  setExtraTells(e.KAYFABE_EXTRA_TELLS.split(","));
  checkBioTell(e.KAYFABE_BIO_TELL, e.DU_PRICE_FLOOR_USD);
  const apiId = pair(["DU_TELEGRAM_API_ID", e.DU_TELEGRAM_API_ID], ["DU_TELEGRAM_API_HASH", e.DU_TELEGRAM_API_HASH]);
  const youtubeClient = pair(["YOUTUBE_OAUTH_CLIENT_ID", e.YOUTUBE_OAUTH_CLIENT_ID], ["YOUTUBE_OAUTH_CLIENT_SECRET", e.YOUTUBE_OAUTH_CLIENT_SECRET]);
  const serviceAccountJson = pair(
    ["GOOGLE_SERVICE_ACCOUNT_JSON", e.GOOGLE_SERVICE_ACCOUNT_JSON],
    ["DIVINE_UNION_DRIVE_FOLDER_ID", e.DIVINE_UNION_DRIVE_FOLDER_ID],
  );
  return {
    role,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    r2: {
      accountId: e.R2_ACCOUNT_ID,
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      bucket: e.R2_BUCKET,
      endpoint: r2Endpoint({ accountId: e.R2_ACCOUNT_ID, endpoint: e.R2_S3_ENDPOINT }),
    },
    studio: {
      publicUrl: (e.STUDIO_PUBLIC_URL ?? `http://localhost:${e.PORT}`).replace(/\/+$/, ""),
      sessionSecret: e.STUDIO_SESSION_SECRET ?? null,
    },
    telegram: {
      botToken: e.DU_TELEGRAM_BOT_TOKEN,
      ownerChatId: e.DU_TELEGRAM_OWNER_CHAT_ID,
      senderIds: parseSenderIds(e.DU_TELEGRAM_SENDER_IDS),
      localServer:
        apiId !== undefined && e.DU_TELEGRAM_API_HASH
          ? {
              apiId,
              apiHash: e.DU_TELEGRAM_API_HASH,
              // The volume is always a Linux path, even when this runs on Windows.
              stateDir: e.RAILWAY_VOLUME_MOUNT_PATH ? path.posix.join(e.RAILWAY_VOLUME_MOUNT_PATH, "telegram-bot-api") : null,
            }
          : null,
      // No trailing slash, so grammY's URLs come out right.
      apiRoot: e.DU_TELEGRAM_API_ROOT ? e.DU_TELEGRAM_API_ROOT.replace(/\/+$/, "") : null,
      serverListen: e.DU_TELEGRAM_SERVER_LISTEN.trim(),
    },
    drive:
      serviceAccountJson && e.DIVINE_UNION_DRIVE_FOLDER_ID
        ? { serviceAccountJson, folderId: e.DIVINE_UNION_DRIVE_FOLDER_ID, pollMinutes: e.DRIVE_POLL_MINUTES }
        : null,
    deepgram: { apiKey: e.DEEPGRAM_API_KEY, model: e.DEEPGRAM_MODEL },
    storyBrain: { model: e.STORY_BRAIN_MODEL, modelLong: e.STORY_BRAIN_MODEL_LONG },
    sorter: { model: e.SORTER_MODEL },
    reply: { model: e.REPLY_MODEL ?? e.SORTER_MODEL },
    models: {
      planner: e.PLANNER_MODEL ?? e.STORY_BRAIN_MODEL,
      miner: e.MINER_MODEL ?? e.STORY_BRAIN_MODEL,
      director: e.DIRECTOR_MODEL ?? e.STORY_BRAIN_MODEL,
      critic: e.CRITIC_MODEL ?? e.STORY_BRAIN_MODEL,
      packager: e.PACKAGER_MODEL ?? e.STORY_BRAIN_MODEL,
    },
    orders: { maxPieces: e.MAX_PIECES_PER_ORDER, budgetMargin: e.ORDER_BUDGET_MARGIN, firstOrderMaxPieces: e.FIRST_ORDER_MAX_PIECES, maxPlatformsPerPiece: e.MAX_PLATFORMS_PER_PIECE },
    mining: { jobCeilingUsd: e.MINE_JOB_CEILING_USD },
    blender: { jobCapUsd: e.BLENDER_JOB_CAP_USD, model: e.BLENDER_MODEL ?? e.STORY_BRAIN_MODEL },
    beds: { elevenMusic: e.BEDS_ELEVEN_MUSIC === "1" || e.BEDS_ELEVEN_MUSIC === "true" },
    qc: { protectedMaxSec: { kayfabe: e.QC_PROTECTED_MAX_SEC_KAYFABE, other: e.QC_PROTECTED_MAX_SEC } },
    dailyClaudeBudgetUsd: e.DAILY_CLAUDE_BUDGET_USD,
    budgets: DEFAULT_MONTHLY_BUDGETS,
    enabledPlatforms: parsePlatforms(e.ENABLED_PLATFORMS),
    timezone: studioZone(e),
    posting: { listHour: e.POST_TODAY_HOUR, timeZone: studioZone(e) },
    youtube: youtubeClient
      ? {
          clientId: youtubeClient,
          clientSecret: e.YOUTUBE_OAUTH_CLIENT_SECRET!,
          refreshTokens: Object.fromEntries(LANE_IDS.flatMap((lane) => (set[youtubeTokenVar(lane)] ? [[lane, set[youtubeTokenVar(lane)]!.trim()]] : []))),
        }
      : null,
    defaultLane: e.DEFAULT_LANE,
    whisper: e.WHISPER_BIN && e.WHISPER_MODEL ? { bin: e.WHISPER_BIN, model: e.WHISPER_MODEL } : null,
    jobConcurrency: parseConcurrency(e.JOB_CONCURRENCY),
    providers: {
      keys: providerKeysFrom(set),
      routes: DEFAULT_ROUTES,
      downloadCaps: {
        video: e.PROVIDER_MAX_VIDEO_MB ? e.PROVIDER_MAX_VIDEO_MB * 1024 ** 2 : DEFAULT_DOWNLOAD_CAPS.video,
        audio: e.PROVIDER_MAX_AUDIO_MB ? e.PROVIDER_MAX_AUDIO_MB * 1024 ** 2 : DEFAULT_DOWNLOAD_CAPS.audio,
        image: e.PROVIDER_MAX_IMAGE_MB ? e.PROVIDER_MAX_IMAGE_MB * 1024 ** 2 : DEFAULT_DOWNLOAD_CAPS.image,
      },
    },
    kayfabe: { priceFloorUsd: e.DU_PRICE_FLOOR_USD, bioTell: e.KAYFABE_BIO_TELL, extraTells: currentExtraTells() },
    ops: { mysqldumpBin: e.MYSQLDUMP_BIN, dbPoolSize: e.DB_POOL_SIZE, mediaSlots: e.MEDIA_SLOTS ?? null, x264Threads: e.X264_THREADS ?? null },
    docsDir: REPO_DOCS_DIR,
    promptsDir: REPO_PROMPTS_DIR,
  };
}

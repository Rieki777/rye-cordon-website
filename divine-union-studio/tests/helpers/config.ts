import { DEFAULT_BIO_TELL, DEFAULT_PRICE_FLOOR_USD } from "../../shared/absurdity.ts";
import { DEFAULT_MONTHLY_BUDGETS, REPO_DOCS_DIR, REPO_PROMPTS_DIR, type Config } from "../../shared/config.ts";
import { DEFAULT_DOWNLOAD_CAPS } from "../../shared/providers/download.ts";
import { DEFAULT_ROUTES } from "../../shared/providers/routes.ts";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    role: "all",
    port: 0,
    databaseUrl: "set-by-tests",
    r2: { accountId: "test", accessKeyId: "test", secretAccessKey: "test", bucket: "divine-union-test", endpoint: "https://test.r2.cloudflarestorage.com" },
    studio: { publicUrl: "https://studio.test", sessionSecret: "a-test-secret-that-is-at-least-32-characters" },
    telegram: { botToken: "test-token", ownerChatId: 4242, senderIds: [], localServer: null, apiRoot: null, serverListen: "127.0.0.1" },
    drive: { serviceAccountJson: "", folderId: "folder-1", pollMinutes: 5 },
    deepgram: { apiKey: "test", model: "nova-3" },
    storyBrain: { model: "test-model", modelLong: "test-model-long" },
    sorter: { model: "test-sorter-model" },
    reply: { model: "test-reply-model" },
    models: { planner: "test-planner-model", miner: "test-model", director: "test-model", critic: "test-model", packager: "test-model" },
    // The first-order limits are off here (as high as the order cap); their own tests turn them on.
    orders: { maxPieces: 40, budgetMargin: 1.5, firstOrderMaxPieces: 40, maxPlatformsPerPiece: 13 },
    mining: { jobCeilingUsd: 6 },
    blender: { jobCapUsd: 3, model: "test-blender-model" },
    beds: { elevenMusic: false },
    qc: { protectedMaxSec: { kayfabe: 4, other: 2 } },
    dailyClaudeBudgetUsd: 10,
    budgets: DEFAULT_MONTHLY_BUDGETS,
    enabledPlatforms: ["youtube_shorts", "tiktok", "instagram"],
    // Item 5: one zone, Rye's, as config.ts reads it (STUDIO_TZ, else POST_TODAY_TZ).
    timezone: "Pacific/Honolulu",
    posting: { listHour: 8, timeZone: "Pacific/Honolulu" },
    // Upgrades v2 item 9: YouTube off, as with none of its variables set; the digest's tests turn it on.
    youtube: null,
    defaultLane: "divine-union",
    whisper: null,
    jobConcurrency: {},
    providers: { keys: {}, routes: DEFAULT_ROUTES, downloadCaps: DEFAULT_DOWNLOAD_CAPS },
    kayfabe: { priceFloorUsd: DEFAULT_PRICE_FLOOR_USD, bioTell: DEFAULT_BIO_TELL, extraTells: [] },
    ops: { mysqldumpBin: "mariadb-dump", dbPoolSize: 10, mediaSlots: null, x264Threads: null },
    docsDir: REPO_DOCS_DIR,
    promptsDir: REPO_PROMPTS_DIR,
    ...overrides,
  };
}

/** Changes part of the telegram block and keeps the rest of the test values. */
export function telegramConfig(over: Partial<Config["telegram"]>): Pick<Config, "telegram"> {
  return { telegram: { ...testConfig().telegram, ...over } };
}

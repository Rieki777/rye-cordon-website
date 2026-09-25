import { fileURLToPath } from "node:url";
import { z } from "zod";

export const PLATFORMS = ["youtube_shorts", "tiktok", "instagram", "x", "threads"] as const;
export type Platform = (typeof PLATFORMS)[number];

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("divine-union"),
  DU_TELEGRAM_BOT_TOKEN: z.string().min(1),
  DU_TELEGRAM_OWNER_CHAT_ID: z.coerce.number().int(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().min(1),
  DIVINE_UNION_DRIVE_FOLDER_ID: z.string().min(1),
  DEEPGRAM_API_KEY: z.string().min(1),
  DEEPGRAM_MODEL: z.string().min(1).default("nova-3"),
  ANTHROPIC_API_KEY: z.string().min(1),
  STORY_BRAIN_MODEL: z.string().min(1),
  STORY_BRAIN_MODEL_LONG: z.string().min(1),
  DAILY_CLAUDE_BUDGET_USD: z.coerce.number().positive().default(10),
  ENABLED_PLATFORMS: z.string().default("youtube_shorts,tiktok,instagram"),
  DRIVE_POLL_MINUTES: z.coerce.number().int().min(1).max(59).default(5),
  TZ: z.string().default("America/Los_Angeles"),
  WHISPER_BIN: z.string().optional(),
  WHISPER_MODEL: z.string().optional(),
});

export type Config = {
  databaseUrl: string;
  r2: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };
  telegram: { botToken: string; ownerChatId: number };
  drive: { serviceAccountJson: string; folderId: string; pollMinutes: number };
  deepgram: { apiKey: string; model: string };
  storyBrain: { model: string; modelLong: string };
  dailyClaudeBudgetUsd: number;
  enabledPlatforms: Platform[];
  timezone: string;
  whisper: { bin: string; model: string } | null;
  docsDir: string;
  promptsDir: string;
};

export const REPO_DOCS_DIR = fileURLToPath(new URL("../docs/", import.meta.url));
export const REPO_PROMPTS_DIR = fileURLToPath(new URL("../prompts/", import.meta.url));

export function parsePlatforms(list: string): Platform[] {
  const names = list.split(",").map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (!(PLATFORMS as readonly string[]).includes(name)) {
      throw new Error(`ENABLED_PLATFORMS: unknown platform "${name}"`);
    }
  }
  return names as Platform[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Bad or missing env vars: ${missing}`);
  }
  const e = parsed.data;
  return {
    databaseUrl: e.DATABASE_URL,
    r2: {
      accountId: e.R2_ACCOUNT_ID,
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      bucket: e.R2_BUCKET,
    },
    telegram: { botToken: e.DU_TELEGRAM_BOT_TOKEN, ownerChatId: e.DU_TELEGRAM_OWNER_CHAT_ID },
    drive: {
      serviceAccountJson: e.GOOGLE_SERVICE_ACCOUNT_JSON,
      folderId: e.DIVINE_UNION_DRIVE_FOLDER_ID,
      pollMinutes: e.DRIVE_POLL_MINUTES,
    },
    deepgram: { apiKey: e.DEEPGRAM_API_KEY, model: e.DEEPGRAM_MODEL },
    storyBrain: { model: e.STORY_BRAIN_MODEL, modelLong: e.STORY_BRAIN_MODEL_LONG },
    dailyClaudeBudgetUsd: e.DAILY_CLAUDE_BUDGET_USD,
    enabledPlatforms: parsePlatforms(e.ENABLED_PLATFORMS),
    timezone: e.TZ,
    whisper: e.WHISPER_BIN && e.WHISPER_MODEL ? { bin: e.WHISPER_BIN, model: e.WHISPER_MODEL } : null,
    docsDir: REPO_DOCS_DIR,
    promptsDir: REPO_PROMPTS_DIR,
  };
}

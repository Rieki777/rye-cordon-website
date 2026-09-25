import { REPO_DOCS_DIR, REPO_PROMPTS_DIR, type Config } from "../../shared/config.ts";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    databaseUrl: "set-by-tests",
    r2: { accountId: "test", accessKeyId: "test", secretAccessKey: "test", bucket: "divine-union-test" },
    telegram: { botToken: "test-token", ownerChatId: 4242 },
    drive: { serviceAccountJson: "", folderId: "folder-1", pollMinutes: 5 },
    deepgram: { apiKey: "test", model: "nova-3" },
    storyBrain: { model: "test-model", modelLong: "test-model-long" },
    dailyClaudeBudgetUsd: 10,
    enabledPlatforms: ["youtube_shorts", "tiktok", "instagram"],
    timezone: "America/Los_Angeles",
    whisper: null,
    docsDir: REPO_DOCS_DIR,
    promptsDir: REPO_PROMPTS_DIR,
    ...overrides,
  };
}

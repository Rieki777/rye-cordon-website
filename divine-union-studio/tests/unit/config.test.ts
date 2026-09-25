import { expect, test } from "vitest";
import { loadConfig, parsePlatforms } from "../../shared/config.ts";

const ENV = {
  DATABASE_URL: "mysql://root@localhost/du",
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  DU_TELEGRAM_BOT_TOKEN: "123:abc",
  DU_TELEGRAM_OWNER_CHAT_ID: "987654",
  GOOGLE_SERVICE_ACCOUNT_JSON: "e30=",
  DIVINE_UNION_DRIVE_FOLDER_ID: "folder",
  DEEPGRAM_API_KEY: "dg",
  ANTHROPIC_API_KEY: "sk",
  STORY_BRAIN_MODEL: "model-a",
  STORY_BRAIN_MODEL_LONG: "model-b",
};

test("loads a full env with defaults filled in", () => {
  const c = loadConfig(ENV);
  expect(c.telegram.ownerChatId).toBe(987654);
  expect(c.r2.bucket).toBe("divine-union");
  expect(c.dailyClaudeBudgetUsd).toBe(10);
  expect(c.enabledPlatforms).toEqual(["youtube_shorts", "tiktok", "instagram"]);
  expect(c.drive.pollMinutes).toBe(5);
  expect(c.whisper).toBeNull();
  expect(c.docsDir.endsWith("/docs/")).toBe(true);
});

test("names every missing variable", () => {
  const { STORY_BRAIN_MODEL: _a, DEEPGRAM_API_KEY: _b, ...partial } = ENV;
  expect(() => loadConfig(partial)).toThrow(/DEEPGRAM_API_KEY, STORY_BRAIN_MODEL/);
});

test("rejects a platform the system does not know", () => {
  expect(() => parsePlatforms("tiktok,myspace")).toThrow(/myspace/);
});

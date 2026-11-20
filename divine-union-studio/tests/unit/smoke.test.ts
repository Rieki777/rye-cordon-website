import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const run = promisify(execFile);

test("pnpm smoke skips every check whose keys are missing, and exits 0", async () => {
  const { stdout } = await run("node", ["scripts/smoke.ts"], { env: { PATH: process.env.PATH } });
  expect(stdout.trim().split("\n")).toEqual([
    "SKIP  telegram: set DU_TELEGRAM_BOT_TOKEN, DU_TELEGRAM_OWNER_CHAT_ID",
    "SKIP  r2: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY",
    "SKIP  deepgram: set DEEPGRAM_API_KEY, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, DATABASE_URL",
    "SKIP  claude: set ANTHROPIC_API_KEY, STORY_BRAIN_MODEL, DATABASE_URL",
    "SKIP  claude-brief-schema: set ANTHROPIC_API_KEY, STORY_BRAIN_MODEL, DATABASE_URL",
    "SKIP  replicate: set REPLICATE_API_TOKEN",
    "SKIP  fal: set FAL_KEY",
    "SKIP  gemini: set GEMINI_API_KEY",
    "SKIP  elevenlabs: set ELEVENLABS_API_KEY",
    "SKIP  auphonic: set AUPHONIC_API_KEY",
  ]);
});

test("in big-file mode pnpm smoke never calls Telegram's cloud server", async () => {
  const env = { PATH: process.env.PATH, DU_TELEGRAM_BOT_TOKEN: "123:abc", DU_TELEGRAM_OWNER_CHAT_ID: "4242", DU_TELEGRAM_API_ID: "12345" };
  const { stdout } = await run("node", ["scripts/smoke.ts"], { env });
  expect(stdout.split("\n")[0]).toBe(
    "SKIP  telegram: big-file mode is on, and a cloud call would pull the bot off its own server. Send /check in Telegram instead.",
  );
});

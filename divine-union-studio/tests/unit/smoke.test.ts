import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const run = promisify(execFile);

test("pnpm smoke skips every check whose keys are missing, and exits 0", async () => {
  const { stdout } = await run("node", ["scripts/smoke.ts"], { env: { PATH: process.env.PATH } });
  expect(stdout.trim().split("\n")).toEqual([
    "SKIP  telegram: set DU_TELEGRAM_BOT_TOKEN, DU_TELEGRAM_OWNER_CHAT_ID",
    "SKIP  r2: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY",
    "SKIP  deepgram: set DEEPGRAM_API_KEY, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY",
    "SKIP  claude: set ANTHROPIC_API_KEY, STORY_BRAIN_MODEL",
    "SKIP  claude-brief-schema: set ANTHROPIC_API_KEY, STORY_BRAIN_MODEL",
  ]);
});

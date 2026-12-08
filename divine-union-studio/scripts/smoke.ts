// pnpm smoke: one live call to each outside service, so a wrong key or a
// rejected schema shows up before anything is built on top of it. The paid
// checks (Claude, Deepgram) need DATABASE_URL: they go through the ledger,
// tagged manual, so /costs shows them. A check whose env vars are unset is
// skipped. Costs a few cents.
// Each generation provider gets one free call (account info or a model list,
// never a generation), and its line is the provider and OK, or the error.
// Exits 1 if any check fails. The deployed app runs the same checks on /check.
import { Bot } from "grammy";
import { ulid } from "ulid";
import { SdkAgentRunner, runAgent } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { briefSchemaCheck, claudeCheck, deepgramCheck, r2Check, type AskClaude } from "../shared/checks.ts";
import { DEFAULT_MONTHLY_BUDGETS, type Config } from "../shared/config.ts";
import { makeDb } from "../shared/db/client.ts";
import { errorText } from "../shared/notify.ts";
import { PROVIDER_ENV, buildAdapters, providerChecks, providerKeysFrom, secretsOf } from "../shared/providers/index.ts";
import type { ProviderId } from "../shared/providers/types.ts";
import { GrammyMessenger } from "../shared/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";
import { deepgramEstimateUsd, paidTranscribe } from "../stations/02-transcribe/station.ts";

type SmokeCheck = { name: string; needs: string[]; skip?: string; run: () => Promise<string> };

const env = process.env;
const R2_VARS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
const CLAUDE_VARS = ["ANTHROPIC_API_KEY", "STORY_BRAIN_MODEL"];
const bucket = env.R2_BUCKET || "divine-union";

const r2 = () =>
  new R2BlobStore({
    accountId: env.R2_ACCOUNT_ID ?? "",
    accessKeyId: env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: env.R2_SECRET_ACCESS_KEY ?? "",
    bucket,
  });

// The paid checks (Claude, Deepgram) go through the ledger like every paid
// call, tagged manual, so their spend shows in /costs (red team, 2026-11-19).
// They need the database the app uses: DATABASE_URL.
let database: ReturnType<typeof makeDb> | null = null;
const db = () => (database ??= makeDb(env.DATABASE_URL ?? "")).db;
const ledgerDeps = () => ({ db: db(), timeZone: env.TZ || "America/Los_Angeles", budgets: DEFAULT_MONTHLY_BUDGETS });

const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
  const res = await runAgent(
    { ...ledgerDeps(), agent: new SdkAgentRunner(), dailyBudgetUsd: Number(env.DAILY_CLAUDE_BUDGET_USD) || 10 },
    {
      purpose: "check",
      sourceId: null,
      lane: null,
      model: env.STORY_BRAIN_MODEL ?? "",
      systemPrompt: "You are a smoke test. Follow the instructions exactly.",
      prompt,
      jsonSchema,
      ...caps,
      manual: true,
    },
  );
  if (res.outcome !== "success") throw new Error(`run ended with ${res.outcome}`);
  return res;
};

/** Deepgram, metered in the ledger as a manual call. */
const meteredDeepgram = () => {
  const deepgram = new DeepgramTranscriber(env.DEEPGRAM_API_KEY ?? "", env.DEEPGRAM_MODEL || "nova-3");
  const config = { timezone: ledgerDeps().timeZone, budgets: ledgerDeps().budgets } as Config;
  return {
    transcribeUrl: (url: string) =>
      paidTranscribe({ db: db(), blobs: r2(), config }, deepgram, async () => url, {}, {
        lane: null,
        estimateUsd: deepgramEstimateUsd(SMOKE_WAV_BYTES, "audio/wav"),
        key: `smoke:deepgram:${ulid()}`,
        note: "transcription (manual: smoke)",
      }),
  };
};
/** The smoke check's two seconds of silence: well under a minute, which the estimate rounds up to. */
const SMOKE_WAV_BYTES = 64_000;

const CHECKS: SmokeCheck[] = [
  {
    name: "telegram",
    needs: ["DU_TELEGRAM_BOT_TOKEN", "DU_TELEGRAM_OWNER_CHAT_ID"],
    // In big-file mode the bot lives on the app's own Bot API server. Any call
    // to the cloud server would log it back in there and could swallow messages.
    skip: env.DU_TELEGRAM_API_ID
      ? "big-file mode is on, and a cloud call would pull the bot off its own server. Send /check in Telegram instead."
      : undefined,
    run: async () => {
      const bot = new Bot(env.DU_TELEGRAM_BOT_TOKEN ?? "");
      const messenger = new GrammyMessenger(bot.api, Number(env.DU_TELEGRAM_OWNER_CHAT_ID));
      await messenger.send("Smoke test: the bot can reach you.");
      return "sent you a message";
    },
  },
  { name: "r2", needs: R2_VARS, run: () => r2Check(r2(), bucket).run() },
  {
    name: "deepgram",
    needs: ["DEEPGRAM_API_KEY", ...R2_VARS, "DATABASE_URL"],
    run: () => deepgramCheck(r2(), meteredDeepgram()).run(),
  },
  { name: "claude", needs: [...CLAUDE_VARS, "DATABASE_URL"], run: () => claudeCheck(askClaude).run() },
  { name: "claude-brief-schema", needs: [...CLAUDE_VARS, "DATABASE_URL"], run: () => briefSchemaCheck(askClaude).run() },
  ...Object.entries(PROVIDER_ENV).map(([provider, name]) => ({
    name: provider,
    needs: [name],
    run: async () => {
      const keys = providerKeysFrom(env);
      const adapter = buildAdapters(keys)[provider as ProviderId];
      const [check] = providerChecks(adapter ? [adapter] : [], secretsOf(keys));
      if (!check) throw new Error(`no adapter for ${provider}`);
      return check.run();
    },
  })),
];

let failed = false;
for (const check of CHECKS) {
  const missing = check.needs.filter((name) => !env[name]);
  if (missing.length) {
    console.log(`SKIP  ${check.name}: set ${missing.join(", ")}`);
    continue;
  }
  if (check.skip) {
    console.log(`SKIP  ${check.name}: ${check.skip}`);
    continue;
  }
  try {
    console.log(`PASS  ${check.name}: ${await check.run()}`);
  } catch (err) {
    failed = true;
    console.log(`FAIL  ${check.name}: ${errorText(err)}`);
  }
}
await (database as ReturnType<typeof makeDb> | null)?.pool.end();
process.exit(failed ? 1 : 0);

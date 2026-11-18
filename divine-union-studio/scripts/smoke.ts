// pnpm smoke: one live call to each outside service, so a wrong key or a
// rejected schema shows up before anything is built on top of it. Needs no
// database. A check whose env vars are unset is skipped. Costs a few cents.
// Each generation provider gets one free call (account info or a model list,
// never a generation), and its line is the provider and OK, or the error.
// Exits 1 if any check fails. The deployed app runs the same checks on /check.
import { Bot } from "grammy";
import { SdkAgentRunner } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { briefSchemaCheck, claudeCheck, deepgramCheck, r2Check, type AskClaude } from "../shared/checks.ts";
import { errorText } from "../shared/notify.ts";
import { PROVIDER_ENV, buildAdapters, providerChecks, providerKeysFrom, secretsOf } from "../shared/providers/index.ts";
import type { ProviderId } from "../shared/providers/types.ts";
import { GrammyMessenger } from "../shared/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";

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

// Attended and tiny, so these call the runner directly, without the cost
// log. The caps are still required by AgentRequest.
const askClaude: AskClaude = async (prompt, jsonSchema, caps) => {
  const res = await new SdkAgentRunner().run({
    purpose: "check",
    sourceId: null,
    lane: null,
    model: env.STORY_BRAIN_MODEL ?? "",
    systemPrompt: "You are a smoke test. Follow the instructions exactly.",
    prompt,
    jsonSchema,
    ...caps,
  });
  if (res.outcome !== "success") throw new Error(`run ended with ${res.outcome}`);
  return res;
};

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
    needs: ["DEEPGRAM_API_KEY", ...R2_VARS],
    run: () => deepgramCheck(r2(), new DeepgramTranscriber(env.DEEPGRAM_API_KEY ?? "", env.DEEPGRAM_MODEL || "nova-3")).run(),
  },
  { name: "claude", needs: CLAUDE_VARS, run: () => claudeCheck(askClaude).run() },
  { name: "claude-brief-schema", needs: CLAUDE_VARS, run: () => briefSchemaCheck(askClaude).run() },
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
process.exit(failed ? 1 : 0);

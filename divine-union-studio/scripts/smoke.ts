// pnpm smoke: one live call to each outside service, so a wrong key or a
// rejected schema shows up before anything is built on top of it. Needs no
// database. A check whose env vars are unset is skipped. Costs a few cents.
// Exits 1 if any check fails.
import { Bot } from "grammy";
import { Readable } from "node:stream";
import { SdkAgentRunner, type AgentRequest } from "../shared/agent.ts";
import { R2BlobStore } from "../shared/blob.ts";
import { ModelOutput, modelOutputJsonSchema } from "../shared/contract.ts";
import { errorText } from "../shared/notify.ts";
import { GrammyMessenger } from "../shared/telegram.ts";
import { DeepgramTranscriber } from "../stations/02-transcribe/deepgram.ts";

type Check = { name: string; needs: string[]; run: () => Promise<string> };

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

/** Silence as a 16 kHz, 16-bit mono WAV. */
function silentWav(seconds: number): Buffer {
  const rate = 16_000;
  const size = seconds * rate * 2;
  const b = Buffer.alloc(44 + size);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + size, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(size, 40);
  return b;
}

// Attended and tiny, so these call the runner directly, without the cost
// log. The caps are still required by AgentRequest.
async function askClaude(prompt: string, jsonSchema: Record<string, unknown>, caps: Pick<AgentRequest, "maxTurns" | "maxBudgetUsd">) {
  const res = await new SdkAgentRunner().run({
    purpose: "story_brain",
    sourceId: null,
    model: env.STORY_BRAIN_MODEL ?? "",
    systemPrompt: "You are a smoke test. Follow the instructions exactly.",
    prompt,
    jsonSchema,
    ...caps,
  });
  if (res.outcome !== "success") throw new Error(`run ended with ${res.outcome}`);
  return res;
}

const CHECKS: Check[] = [
  {
    name: "telegram",
    needs: ["DU_TELEGRAM_BOT_TOKEN", "DU_TELEGRAM_OWNER_CHAT_ID"],
    run: async () => {
      const bot = new Bot(env.DU_TELEGRAM_BOT_TOKEN ?? "");
      const messenger = new GrammyMessenger(bot.api, Number(env.DU_TELEGRAM_OWNER_CHAT_ID));
      await messenger.send("Smoke test: the bot can reach you.");
      return "sent you a message";
    },
  },
  {
    name: "r2",
    needs: R2_VARS,
    run: async () => {
      const store = r2();
      const key = `smoke/${Date.now()}`;
      await store.put(`${key}.txt`, "put", "text/plain");
      await store.putStream(`${key}-stream.txt`, Readable.from([Buffer.from("stream")]), "text/plain");
      const viaUrl = await (await fetch(await store.presignGet(`${key}.txt`, 300))).text();
      const direct = (await store.get(`${key}-stream.txt`)).toString();
      if (viaUrl !== "put" || direct !== "stream") throw new Error(`read back "${viaUrl}" and "${direct}"`);
      return `put, streamed put, presigned read, and get all work on ${bucket} (test files under smoke/)`;
    },
  },
  {
    name: "deepgram",
    needs: ["DEEPGRAM_API_KEY", ...R2_VARS],
    run: async () => {
      const store = r2();
      const key = `smoke/${Date.now()}.wav`;
      await store.put(key, silentWav(2), "audio/wav");
      const deepgram = new DeepgramTranscriber(env.DEEPGRAM_API_KEY ?? "", env.DEEPGRAM_MODEL || "nova-3");
      const t = await deepgram.transcribeUrl(await store.presignGet(key, 600));
      return `transcribed ${t.duration_sec.toFixed(1)} s of silence from a presigned R2 link`;
    },
  },
  {
    name: "claude",
    needs: CLAUDE_VARS,
    run: async () => {
      const schema = { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false };
      const res = await askClaude("Return ok: true.", schema, { maxTurns: 3, maxBudgetUsd: 0.25 });
      if ((res.output as { ok?: unknown } | null)?.ok !== true) throw new Error(`unexpected output ${JSON.stringify(res.output)}`);
      return `structured output works ($${res.costUsd.toFixed(3)})`;
    },
  },
  {
    name: "claude-brief-schema",
    needs: CLAUDE_VARS,
    run: async () => {
      const res = await askClaude(
        "A text-only idea came in: 'The aura needs a passport.' Return a brief with gold [], clips [], longform null, canon_updates [], arcs_touched ['aura-tax'], and one shoot gap for arc 'aura-tax' at priority 1.",
        modelOutputJsonSchema(),
        { maxTurns: 4, maxBudgetUsd: 0.5 },
      );
      const parsed = ModelOutput.safeParse(res.output);
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      return `the real brief schema is accepted ($${res.costUsd.toFixed(3)})`;
    },
  },
];

let failed = false;
for (const check of CHECKS) {
  const missing = check.needs.filter((name) => !env[name]);
  if (missing.length) {
    console.log(`SKIP  ${check.name}: set ${missing.join(", ")}`);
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

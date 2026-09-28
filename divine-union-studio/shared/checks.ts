// One live call to each outside service, so a wrong key shows up before
// anything is built on top of it. `pnpm smoke` runs these from a laptop;
// `/check` runs them from inside the deployed app.
import { Readable } from "node:stream";
import type { DriveClient } from "../stations/01-capture/drive.ts";
import type { BlobStore } from "./blob.ts";
import { ModelOutput, modelOutputJsonSchema } from "./contract.ts";
import { errorText } from "./notify.ts";

/** Resolves with a line saying what worked, or throws saying what didn't. */
export type Check = { name: string; run: () => Promise<string> };
export type CheckResult = { name: string; ok: boolean; detail: string };

/** Structured output from Claude, with the caps every call must carry. */
export type AskClaude = (
  prompt: string,
  jsonSchema: Record<string, unknown>,
  caps: { maxTurns: number; maxBudgetUsd: number },
) => Promise<{ output: unknown; costUsd: number }>;

/** Rejects if the promise hasn't settled within ms. The timer never keeps the process alive. */
function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
    timer.unref();
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** Runs every check in order, each within perCheckMs. One failing never stops the rest. */
export async function runChecks(checks: Check[], perCheckMs = 3 * 60_000): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of checks) {
    try {
      results.push({ name: check.name, ok: true, detail: await withDeadline(check.run(), perCheckMs) });
    } catch (err) {
      results.push({ name: check.name, ok: false, detail: errorText(err) });
    }
  }
  return results;
}

/** Silence as a 16 kHz, 16-bit mono WAV. */
export function silentWav(seconds: number): Buffer {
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

export function r2Check(store: BlobStore, bucket: string, fetchFn: typeof fetch = fetch): Check {
  return {
    name: "r2",
    run: async () => {
      const key = `smoke/${Date.now()}`;
      await store.put(`${key}.txt`, "put", "text/plain");
      await store.putStream(`${key}-stream.txt`, Readable.from([Buffer.from("stream")]), "text/plain");
      const viaUrl = await (await fetchFn(await store.presignGet(`${key}.txt`, 300))).text();
      const direct = (await store.get(`${key}-stream.txt`)).toString();
      if (viaUrl !== "put" || direct !== "stream") throw new Error(`read back "${viaUrl}" and "${direct}"`);
      return `put, streamed put, presigned read, and get all work on ${bucket} (test files under smoke/)`;
    },
  };
}

export function deepgramCheck(store: BlobStore, deepgram: { transcribeUrl(url: string): Promise<{ duration_sec: number }> }): Check {
  return {
    name: "deepgram",
    run: async () => {
      const key = `smoke/${Date.now()}.wav`;
      await store.put(key, silentWav(2), "audio/wav");
      const t = await deepgram.transcribeUrl(await store.presignGet(key, 600));
      return `transcribed ${t.duration_sec.toFixed(1)} s of silence from a presigned R2 link`;
    },
  };
}

export function claudeCheck(ask: AskClaude): Check {
  return {
    name: "claude",
    run: async () => {
      const schema = { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false };
      const res = await ask("Return ok: true.", schema, { maxTurns: 3, maxBudgetUsd: 0.25 });
      if ((res.output as { ok?: unknown } | null)?.ok !== true) throw new Error(`unexpected output ${JSON.stringify(res.output)}`);
      return `structured output works ($${res.costUsd.toFixed(3)})`;
    },
  };
}

/** Sends the real brief schema, so a keyword the API rejects shows up now, not on the first upload. */
export function briefSchemaCheck(ask: AskClaude): Check {
  return {
    name: "claude-brief-schema",
    run: async () => {
      const res = await ask(
        "A text-only idea came in: 'The aura needs a passport.' Return a brief with gold [], clips [], longform null, canon_updates [], arcs_touched ['aura-tax'], and one shoot gap for arc 'aura-tax' at priority 1.",
        modelOutputJsonSchema(),
        { maxTurns: 4, maxBudgetUsd: 0.5 },
      );
      const parsed = ModelOutput.safeParse(res.output);
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      return `the real brief schema is accepted ($${res.costUsd.toFixed(3)})`;
    },
  };
}

export function driveCheck(drive: DriveClient, folderId: string): Check {
  return {
    name: "drive",
    run: async () => {
      await drive.checkFolder(folderId);
      return "the folder is shared and readable";
    },
  };
}

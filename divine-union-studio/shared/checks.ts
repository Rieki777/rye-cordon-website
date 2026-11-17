// One live call to each outside service, so a wrong key shows up before
// anything is built on top of it. `pnpm smoke` runs these from a laptop;
// `/check` runs them from inside the deployed app, plus a real render.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import type { DriveClient } from "../stations/01-capture/drive.ts";
import { runProcess } from "../stations/04-cut/ffmpeg.ts";
import { SHORT_SIZE, keepSegments, totalDuration } from "../stations/04-cut/plan.ts";
import type { Renderer, TimedWord } from "../stations/04-cut/renderer.ts";
import type { BlobStore } from "./blob.ts";
import { ModelOutput, modelOutputJsonSchema, type Edit } from "./contract.ts";
import type { Db } from "./db/client.ts";
import { JOB_STATUSES } from "./db/schema.ts";
import { jobStats } from "./jobs.ts";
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

/** "under a minute", "12 min", "3 h", "2 days". */
export function ageText(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

/**
 * The jobs line: counts by status and the oldest queued job. It fails when a
 * job is dead or a running job's lease ran out with nobody reclaiming it.
 */
export function jobsCheck(db: Db, clock: () => Date = () => new Date()): Check {
  return {
    name: "jobs",
    run: async () => {
      const now = clock();
      const s = await jobStats(db, now);
      const counts = JOB_STATUSES.map((st) => `${s.counts[st]} ${st}`).join(", ");
      const oldest = s.oldestQueued
        ? `oldest queued: ${s.oldestQueued.kind} on ${s.oldestQueued.subject}, ${ageText(now.getTime() - s.oldestQueued.createdAt.getTime())}`
        : "nothing queued";
      const problems: string[] = [];
      if (s.counts.dead > 0) {
        const named = s.dead.slice(0, 3).map((j) => `${j.kind} on ${j.subject}`).join(", ");
        problems.push(`dead: ${named}${s.counts.dead > 3 ? `, and ${s.counts.dead - 3} more` : ""}`);
      }
      if (s.expired > 0) problems.push(`${s.expired} running past their lease`);
      const line = [counts, oldest, ...problems].join("; ");
      if (problems.length) throw new Error(line);
      return line;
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

/** "ffmpeg version 5.1.6-0+deb12u1 Copyright ..." is 5.1.6. A build with no plain version number keeps its own name. */
export function ffmpegVersion(versionOutput: string): string | null {
  const name = /^ffmpeg version (\S+)/.exec(versionOutput)?.[1];
  if (!name) return null;
  return /^n?(\d+(?:\.\d+)+)/.exec(name)?.[1] ?? name;
}

/** The test render: 3 seconds, two words far enough apart that tight cuts between them. */
const RENDER_CHECK_SEC = 3;
const RENDER_CHECK_WORDS: readonly TimedWord[] = [
  { word: "Divine", start: 0.3, end: 0.8 },
  { word: "union.", start: 1.9, end: 2.5 },
];
const RENDER_CHECK_EDIT: Edit = { pace: "tight", keep_pauses: [], framing: "fit", captions: "karaoke", caption_position: "low" };

/** A landscape 1080p test picture with a 440 Hz tone, made with lavfi. */
const testSourceArgs = (file: string): string[] => [
  "-hide_banner", "-nostdin", "-v", "error", "-y",
  "-f", "lavfi", "-i", `testsrc2=s=1920x1080:r=30:d=${RENDER_CHECK_SEC}`,
  "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${RENDER_CHECK_SEC}`,
  "-map", "0:v", "-map", "1:a",
  "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-movflags", "+faststart", file,
];

export type RenderCheckOptions = {
  /** The ffmpeg that makes the test source and reports its version. Default: the one on PATH, which the renderer uses. */
  ffmpeg?: string;
  /** Where the temp folder goes. Default: the system's. */
  tmpDir?: string;
  /** When the check gives up and stops ffmpeg. Default: 150 seconds, inside /check's 3 minutes. */
  timeoutMs?: number;
};

/**
 * A real render on this machine's ffmpeg, through the production renderer:
 * a 3-second test source cut tight, framed fit, with karaoke captions and an
 * overlay hook, then probed. It proves the filters, the encoders and the
 * caption font work before Rye sends anything, and names the font libass
 * picked. It touches nothing outside its temp folder, which is always deleted.
 */
export function renderCheck(renderer: Renderer, opts: RenderCheckOptions = {}): Check {
  const ffmpeg = opts.ffmpeg ?? "ffmpeg";
  const limitMs = opts.timeoutMs ?? 150_000;
  return {
    name: "render",
    run: async () => {
      const signal = AbortSignal.timeout(limitMs);
      const deadline = Date.now() + limitMs;
      const limits = { signal, deadline, limit: `${limitMs / 1000}-second` };
      try {
        const version = ffmpegVersion((await runProcess(ffmpeg, ["-version"], limits)).stdout);
        const dir = await mkdtemp(path.join(opts.tmpDir ?? tmpdir(), "du-check-"));
        try {
          const source = path.join(dir, "source.mp4");
          await runProcess(ffmpeg, testSourceArgs(source), limits);
          const probe = await renderer.probe(source, signal);
          const started = Date.now();
          const out = await renderer.renderShort({
            source,
            probe,
            words: RENDER_CHECK_WORDS,
            start: 0,
            end: RENDER_CHECK_SEC,
            edit: RENDER_CHECK_EDIT,
            hook: { line: "Render check", mode: "overlay" },
            out: path.join(dir, "short.mp4"),
            signal,
          });
          const took = (Date.now() - started) / 1000;
          const made = await renderer.probe(out.path, signal);
          const expected = totalDuration(keepSegments(RENDER_CHECK_WORDS, 0, RENDER_CHECK_SEC, RENDER_CHECK_EDIT));
          const size = `${made.width}x${made.height}`;
          if (made.width !== SHORT_SIZE.width || made.height !== SHORT_SIZE.height) {
            throw new Error(`the short came out ${size}, not ${SHORT_SIZE.width}x${SHORT_SIZE.height}`);
          }
          if (!made.hasAudio) throw new Error("the short came out with no sound");
          if (Math.abs(made.durationSec - expected) > 0.15) {
            throw new Error(`the short came out ${made.durationSec.toFixed(1)} s long, not ${expected.toFixed(1)} s`);
          }
          const font = out.fonts?.length ? `font ${out.fonts.join("/")}` : null;
          return [size, `${made.durationSec.toFixed(1)} s in ${took.toFixed(1)} s`, font, version && `ffmpeg ${version}`]
            .filter(Boolean)
            .join(", ");
        } finally {
          await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch((err) =>
            console.warn(`Couldn't delete the temp folder ${dir}: ${errorText(err)}`),
          );
        }
      } catch (err) {
        if (signal.aborted || Date.now() >= deadline) throw new Error(`the test render took over ${limitMs / 1000} s and was stopped`);
        throw err;
      }
    },
  };
}

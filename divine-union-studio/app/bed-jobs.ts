// Music beds' jobs (upgrades v2 item 6; stations/01-capture/beds.ts):
//   bed_capture  (api) a #bed file from Telegram to R2
//   bed_analyze  (render) its duration and loudness; ready, and one line to Rye
//   bed_compose  (worker) the Eleven Music fallback, /beds make, only with
//                BEDS_ELEVEN_MUSIC on: one paid call per prompt of the lane's
//                bed sheet, each reserved in the ledger by the provider layer
//                and keyed to the job, so a retry never pays twice
import { and, eq, inArray } from "drizzle-orm";
import { bedSheet } from "../shared/bed-sheet.ts";
import { FileBrandKits } from "../shared/brand.ts";
import { beds } from "../shared/db/schema.ts";
import { ensureJob, paidCallKey, type Job } from "../shared/jobs.ts";
import { isLaneId, laneOf, type LaneId } from "../shared/lanes.ts";
import { errorText } from "../shared/notify.ts";
import { NotABed, analyzeBed, captureBed, failBed, readyLine } from "../stations/01-capture/beds.ts";
import { mediaTools } from "./media-jobs.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

const subjectOf = (id: number): string => `bed:${id}`;
const idOf = (job: Job): number => Number(job.subject.replace(/^bed:/, ""));

/** A job for every bed waiting in `status`. */
async function scheduleBeds(ctx: Ctx, kind: "bed_capture" | "bed_analyze", status: "receiving" | "received"): Promise<void> {
  const rows = await ctx.deps.db.select({ id: beds.id, lane: beds.lane }).from(beds).where(eq(beds.status, status));
  for (const r of rows) await ensureJob(ctx.deps.db, { kind, subject: subjectOf(r.id), laneId: r.lane, maxAttempts: 4 });
}

const stopping = (ctx: Ctx, signal: AbortSignal): boolean => ctx.shuttingDown || signal.aborted;

/** A dead bed job: the bed fails, and Rye hears why. */
const deadBed = async (ctx: Ctx, job: Job): Promise<string> => {
  await failBed(ctx.deps, idOf(job), job.lastError ?? "the job died").catch((err) => console.error(`Couldn't fail bed ${job.subject}:`, err));
  return "";
};

export const bedCaptureSpec: JobSpec = {
  kind: "bed_capture",
  schedule: (ctx) => scheduleBeds(ctx, "bed_capture", "receiving"),
  run: async (ctx, job, signal): Promise<Outcome> => {
    try {
      await captureBed(ctx.deps, idOf(job), { signal });
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      throw err;
    }
    return { done: true };
  },
  onDead: deadBed,
};

export const bedAnalyzeSpec: JobSpec = {
  kind: "bed_analyze",
  schedule: (ctx) => scheduleBeds(ctx, "bed_analyze", "received"),
  run: async (ctx, job, signal): Promise<Outcome> => {
    const id = idOf(job);
    try {
      const bed = await analyzeBed({ db: ctx.deps.db, blobs: ctx.deps.blobs, tools: mediaTools(ctx) }, id, { signal });
      if (bed) await ctx.deps.messenger.send(readyLine(bed));
      return { done: true, worked: !!bed };
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      // Not a bed (no audio, too short, silent): no retry will change that.
      if (err instanceof NotABed) {
        await failBed(ctx.deps, id, err.message);
        return { done: true };
      }
      throw err;
    }
  },
  onDead: deadBed,
};

// ---- The Eleven Music fallback ----------------------------------------------------------

/** How many beds one /beds make asks for at most. */
export const MAX_COMPOSE = 10;

/** /beds make du 3: a bed_compose job. Off unless BEDS_ELEVEN_MUSIC is on. */
export async function requestCompose(ctx: Ctx, lane: LaneId, n: number): Promise<{ queued: boolean; count: number }> {
  const count = Math.max(1, Math.min(MAX_COMPOSE, Math.round(n)));
  if (!ctx.deps.config.beds.elevenMusic) return { queued: false, count };
  // One at a time per lane: a second /beds make waits for the first.
  const { created } = await ensureJob(ctx.deps.db, { kind: "bed_compose", subject: `beds:${lane}`, laneId: lane, payload: { lane, count }, maxAttempts: 3 });
  return { queued: created, count };
}

export const bedComposeSpec: JobSpec = {
  kind: "bed_compose",
  // Made by /beds make only.
  schedule: async () => undefined,
  run: async (ctx, job, signal): Promise<Outcome> => {
    const { config, db, providers, messenger } = ctx.deps;
    const lane = String(job.payload.lane ?? "");
    if (!isLaneId(lane)) return { done: true, worked: false };
    if (!config.beds.elevenMusic) {
      await messenger.send("Eleven Music beds are off (BEDS_ELEVEN_MUSIC), so nothing was made. Suno is the source: /beds sheet.");
      return { done: true, worked: false };
    }
    const count = Math.min(MAX_COMPOSE, Number(job.payload.count ?? 1));
    const prompts = bedSheet(await (ctx.deps.brandKits ?? new FileBrandKits(config.docsDir)).kitFor(lane, null)).slice(0, count);
    let made = 0;
    for (const p of prompts) {
      // Each call is keyed to this job and prompt: a retry gets the same result back, never a second charge.
      const key = paidCallKey(job, `bed-${p.n}`);
      const [have] = await db.select({ id: beds.id }).from(beds).where(eq(beds.contentHash, key.slice(0, 128)));
      if (have) continue;
      try {
        const res = await providers.music.compose({ prompt: p.style, durationSec: p.lengthSec, instrumental: true }, { lane, purpose: `music bed ${p.n}`, key, signal, subject: `beds:${lane}`, jobId: job.id });
        const src = res.assets[0]?.r2Key;
        if (!src) throw new Error("Eleven Music returned no file");
        const [row] = await db
          .insert(beds)
          .values({ lane, r2Key: src, title: p.title, source: "eleven_music", originRef: res.callId, contentHash: key.slice(0, 128), status: "received", moods: p.moods, bpm: null, licenceTier: "paid", licenceNote: "Eleven Music, the Studio's paid plan" })
          .$returningId();
        // The file stays where the provider layer copied it in R2.
        if (row) made++;
      } catch (err) {
        if (ctx.shuttingDown || signal.aborted) return { release: true };
        await messenger.send(`Eleven Music bed ${p.n} for ${laneOf(lane).label} failed: ${errorText(err)}. ${made} made before it.`);
        throw err;
      }
    }
    await messenger.send(`Made ${made} Eleven Music bed${made === 1 ? "" : "s"} for ${laneOf(lane).label}. Each says when it's in the library.`);
    return { done: true, worked: made > 0 };
  },
};

export const BED_SPECS: readonly JobSpec[] = [bedCaptureSpec, bedAnalyzeSpec, bedComposeSpec];

/** Beds still on their way in, for /beds. */
export async function bedsInFlight(ctx: Ctx, lane: LaneId): Promise<number> {
  const rows = await ctx.deps.db.select({ id: beds.id }).from(beds).where(and(eq(beds.lane, lane), inArray(beds.status, ["receiving", "received"])));
  return rows.length;
}

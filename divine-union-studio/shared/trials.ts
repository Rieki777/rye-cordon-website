// Shadow trials (WP 0.8, docs/plans/wp-0.8-stations.md): a candidate recipe
// runs beside a station's current one on a sample of real jobs, and Rye
// compares the two blind. The only writer of `trials` and `trial_samples`
// (decideGate records the pick on a sample, in its own transaction).
//
// - One active trial per station.
// - Sampling is by count: every job the trial sees is a row, unique per
//   subject, and the 1st, then every Nth, is sampled. A retried or re-run
//   station never counts twice.
// - Which side the card shows as A is chosen at random when a job is sampled.
// - Nothing here touches a station's real output. The candidate's output
//   lives under trials/ in R2 and in trial_samples, which nothing downstream reads.
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { monotonicFactory } from "ulid";
import type { Db } from "./db/client.ts";
import { trialSamples, trials, type SAMPLE_STATUSES } from "./db/schema.ts";
import { adoptRecipe, recipeRef, sameRecipe, type Recipe, type StationId } from "./stations.ts";

export type Trial = typeof trials.$inferSelect;
export type TrialSample = typeof trialSamples.$inferSelect;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

/** 1 in this many jobs, unless /trial says every=N. */
export const DEFAULT_SAMPLE_EVERY = 5;
/** What a trial may spend, unless /trial says cap=N. */
export const DEFAULT_TRIAL_CAP_USD = 5;

const newId = monotonicFactory();

/** Where a sample's two outputs are kept. Nothing downstream reads trials/. */
export const sampleKey = (trialId: number, sampleId: string, side: "current" | "candidate"): string => `trials/${trialId}/${sampleId}/${side}.json`;

export async function getTrial(db: Db, id: number): Promise<Trial | null> {
  const [row] = await db.select().from(trials).where(eq(trials.id, id));
  return row ?? null;
}

export async function activeTrial(db: Db, station: StationId): Promise<Trial | null> {
  const [row] = await db
    .select()
    .from(trials)
    .where(and(eq(trials.station, station), eq(trials.status, "active")))
    .limit(1);
  return row ?? null;
}

export type NewTrial = {
  station: StationId;
  current: Recipe;
  candidate: Recipe;
  lane: string | null;
  sampleEvery: number;
  capUsd: number;
};

/** Starts a trial, or says which one is already running on the station. */
export async function startTrial(db: Db, t: NewTrial, now = new Date()): Promise<{ ok: true; trial: Trial } | { ok: false; running: Trial }> {
  return db.transaction(async (tx) => {
    // Serializes starts on one station, so two /trial taps can't both start one.
    const running = await tx
      .select()
      .from(trials)
      .where(and(eq(trials.station, t.station), eq(trials.status, "active")))
      .for("update");
    if (running[0]) return { ok: false, running: running[0] } as const;
    const [{ id }] = await tx
      .insert(trials)
      .values({
        station: t.station,
        status: "active",
        currentRecipe: t.current,
        candidateRecipe: t.candidate,
        lane: t.lane,
        sampleEvery: t.sampleEvery,
        capUsd: t.capUsd,
        startedAt: now,
      })
      .$returningId();
    const [trial] = await tx.select().from(trials).where(eq(trials.id, id));
    return { ok: true, trial: trial! } as const;
  });
}

/**
 * Stops an active trial: Rye's /trial stop (the current recipe stays:
 * decision kept), or its cap. Null when it wasn't active.
 */
export async function stopTrial(db: Db, id: number, reason: "rye" | "cap", by = "rye", now = new Date()): Promise<Trial | null> {
  const set =
    reason === "rye"
      ? { status: "stopped" as const, stopReason: reason, stoppedAt: now, decision: "kept" as const, decidedBy: by }
      : { status: "stopped" as const, stopReason: reason, stoppedAt: now };
  const [res] = await db
    .update(trials)
    .set(set)
    .where(and(eq(trials.id, id), eq(trials.status, "active")));
  return res.affectedRows === 1 ? getTrial(db, id) : null;
}

/**
 * /trial adopt, on Rye's word only: the station runs the candidate from now
 * on, and the trial closes. Works on a stopped trial too, so Rye can look at
 * the score first. Null when there is no such trial or it was adopted already.
 */
export async function adoptTrial(db: Db, id: number, recipe: Recipe, by: string, now = new Date()): Promise<Trial | null> {
  return db.transaction(async (tx) => {
    const [trial] = await tx.select().from(trials).where(eq(trials.id, id)).for("update");
    if (!trial || trial.decision === "adopted") return null;
    // The recipe to run in production: the candidate with its trial-only settings put back (the caller's job).
    await adoptRecipe(tx, recipe, trial.id, by);
    await tx
      .update(trials)
      .set({ status: "stopped", stopReason: trial.stopReason ?? "rye", stoppedAt: trial.stoppedAt ?? now, decision: "adopted", decidedBy: by })
      .where(eq(trials.id, id));
    const [after] = await tx.select().from(trials).where(eq(trials.id, id));
    return after ?? null;
  });
}

/**
 * The trial sees one job: counts it once, and decides whether it is sampled
 * (the 1st, then every Nth). Null when the trial isn't active or the job is
 * outside its lane. A subject it already saw comes back as it was.
 */
export async function sampleFor(
  db: Db,
  trialId: number,
  job: { subject: string; lane: string },
  random: () => number = Math.random,
  now = new Date(),
): Promise<{ sample: TrialSample; created: boolean } | null> {
  return db.transaction(async (tx) => {
    // The trial's row lock keeps two jobs from taking the same number.
    const [trial] = await tx.select().from(trials).where(eq(trials.id, trialId)).for("update");
    if (!trial || trial.status !== "active") return null;
    if (trial.lane !== null && trial.lane !== job.lane) return null;
    const [seen] = await tx
      .select()
      .from(trialSamples)
      .where(and(eq(trialSamples.trialId, trialId), eq(trialSamples.subject, job.subject)));
    if (seen) return { sample: seen, created: false };
    const [{ n }] = await tx.select({ n: count() }).from(trialSamples).where(eq(trialSamples.trialId, trialId));
    const seq = n + 1;
    const sampled = (seq - 1) % Math.max(1, trial.sampleEvery) === 0;
    const row = {
      id: newId(now.getTime()),
      trialId,
      subject: job.subject,
      lane: job.lane,
      seq,
      status: sampled ? ("queued" as const) : ("passed" as const),
      aIs: sampled ? (random() < 0.5 ? ("current" as const) : ("candidate" as const)) : null,
      createdAt: now,
    };
    await tx.insert(trialSamples).values(row);
    const [sample] = await tx.select().from(trialSamples).where(eq(trialSamples.id, row.id));
    return { sample: sample!, created: true };
  });
}

export async function getSample(db: Db, id: string): Promise<TrialSample | null> {
  const [row] = await db.select().from(trialSamples).where(eq(trialSamples.id, id));
  return row ?? null;
}

export async function sampleByGate(db: Db, gateId: string): Promise<TrialSample | null> {
  const [row] = await db.select().from(trialSamples).where(eq(trialSamples.gateId, gateId));
  return row ?? null;
}

/** The sample whose "add a note" prompt this message is. */
export async function sampleByNotePrompt(db: Db, messageId: number): Promise<TrialSample | null> {
  const [row] = await db.select().from(trialSamples).where(eq(trialSamples.notePromptMessageId, messageId));
  return row ?? null;
}

type SampleUpdate = Partial<
  Pick<TrialSample, "currentKey" | "currentRecipe" | "candidateKey" | "candidateRecipe" | "gateId" | "status" | "error" | "notePromptMessageId">
>;

/** onlyFrom: change it only while it is in one of these statuses, so a pick that landed first is never overwritten. False when nothing changed. */
export async function updateSample(db: Db, id: string, set: SampleUpdate, onlyFrom?: readonly SampleStatus[]): Promise<boolean> {
  const where = onlyFrom ? and(eq(trialSamples.id, id), inArray(trialSamples.status, [...onlyFrom])) : eq(trialSamples.id, id);
  const [res] = await db.update(trialSamples).set(set).where(where);
  return res.affectedRows === 1;
}

/** A sampled job that won't be compared: the trial stopped, the upload went, or the candidate failed. */
export async function endSample(db: Db, id: string, status: "skipped" | "failed", why: string): Promise<void> {
  await db
    .update(trialSamples)
    .set({ status, error: why.slice(0, 4000) })
    .where(and(eq(trialSamples.id, id), inArray(trialSamples.status, ["queued"])));
}

export type TrialScore = {
  /** Jobs the trial saw. */
  seen: number;
  sampled: number;
  /** Sampled, not yet decided: the candidate is running or the card is out. */
  waiting: number;
  failed: number;
  skipped: number;
  current: number;
  candidate: number;
  same: number;
  neither: number;
};

export async function trialScore(db: Db, trialId: number): Promise<TrialScore> {
  const rows = await db
    .select({ status: trialSamples.status, verdict: trialSamples.verdict })
    .from(trialSamples)
    .where(eq(trialSamples.trialId, trialId));
  const is = (s: SampleStatus) => rows.filter((r) => r.status === s).length;
  const picked = (v: string) => rows.filter((r) => r.status === "decided" && r.verdict === v).length;
  return {
    seen: rows.length,
    sampled: rows.filter((r) => r.status !== "passed").length,
    waiting: is("queued") + is("shown"),
    failed: is("failed"),
    skipped: is("skipped"),
    current: picked("current"),
    candidate: picked("candidate"),
    same: picked("same"),
    neither: picked("neither"),
  };
}

/** The candidate's most recent run on a sample: shown or decided (it worked), or failed. Null before any. */
export async function latestCandidateRun(db: Db, trialId: number): Promise<TrialSample | null> {
  const [row] = await db
    .select()
    .from(trialSamples)
    .where(and(eq(trialSamples.trialId, trialId), inArray(trialSamples.status, ["shown", "decided", "failed"])))
    .orderBy(desc(trialSamples.seq))
    .limit(1);
  return row ?? null;
}

/** The same recipe, whatever its prompt file's hash says now (an edit to the file is not an adoption). */
export function sameSetup(a: Recipe, b: Recipe): boolean {
  const bare = (r: Recipe): Recipe => ({ ...r, prompt: r.prompt ? { file: r.prompt.file, hash: "" } : null });
  return sameRecipe(bare(a), bare(b));
}

/**
 * Why a trial shouldn't be adopted on its record, in Rye's words: nothing
 * compared, the candidate's latest run failed, or the station has moved on
 * from the recipe the trial was measured against. Empty: nothing stands in the way.
 */
export async function adoptBlockers(db: Db, trial: Trial, stationNow: Recipe): Promise<string[]> {
  const reasons: string[] = [];
  const score = await trialScore(db, trial.id);
  if (score.current + score.candidate + score.same + score.neither === 0) reasons.push("no comparison has been decided yet");
  const latest = await latestCandidateRun(db, trial.id);
  if (latest?.status === "failed") reasons.push(`its candidate's latest run failed (${latest.error ?? "no error saved"})`);
  if (!sameSetup(trial.currentRecipe, stationNow)) {
    reasons.push(`it was measured against ${recipeRef(trial.currentRecipe)}, but ${trial.station} runs ${recipeRef(stationNow)} now`);
  }
  return reasons;
}

/** Active trials first, then the most recent stopped ones. */
export async function recentTrials(db: Db, stopped = 5): Promise<Trial[]> {
  const active = await db.select().from(trials).where(eq(trials.status, "active")).orderBy(asc(trials.id));
  const ended = await db.select().from(trials).where(eq(trials.status, "stopped")).orderBy(desc(trials.id)).limit(stopped);
  return [...active, ...ended];
}

// The enhance bake-off (WP 1.3; `pnpm enhance:bakeoff`) as a WP 0.8 trial
// set. On Rye's first real order, for each source, a 20-second snippet (the
// stretch with the most speech) through tier A as the lane runs it (the
// current recipe, 12 dB), tier A at 18 dB, tier B (Auphonic, when its key is
// set) and the original. Each other take is one blind pair against the
// current one: a trial_samples row on a trial on the `enhance` station, with
// its compare gate, which the review room's Compare view shows and Rye
// decides through decideGate (recordBakeoffPick). His verdicts become the
// lane's next enhance recipe (suggestedVoiceRecipe), adopted only on his
// word (adoptBakeoff, which is 0.8's adoptTrial).
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { getJson, putFile, putJson, type BlobStore } from "../../shared/blob.ts";
import type { BudgetLane } from "../../shared/config.ts";
import type { Db } from "../../shared/db/client.ts";
import { sourceMedia, trialSamples } from "../../shared/db/schema.ts";
import { decideGate, getGate, openGate, type ComparePick, type Surface } from "../../shared/gates.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import type { LaneId } from "../../shared/lanes.ts";
import type { ProviderLayer } from "../../shared/providers/layer.ts";
import type { Recipe } from "../../shared/stations.ts";
import { activeTrial, adoptTrial, getTrial, sampleFor, sampleKey, startTrial, updateSample, type Trial } from "../../shared/trials.ts";
import { wordsOf } from "../09-normalize/analyze.ts";
import type { MediaTools } from "../09-normalize/tools.ts";
import type { TimedSpan, VoiceScores } from "../09-normalize/voice-scores.ts";
import { mediaRecipe, presetParams, voicePreset, type VoicePreset } from "./recipes.ts";
import { scoreFile, wordsInWindow } from "./station.ts";
import { planVoice, tierA, type DeepFilter } from "./voice.ts";

export const SNIPPET_SEC = 20;
export const CHALLENGERS = ["a18", "b", "original"] as const;
export type Challenger = (typeof CHALLENGERS)[number];
/** The bake-off's trial cap: tier B on 20 s snippets costs cents. */
export const BAKEOFF_CAP_USD = 2;

/** What each side of a pair shows: the take, where it came from, its scores. Never the engine's name. */
export type BakeoffSide = { sourceId: string; inSec: number; outSec: number; audioKey: string; scores: VoiceScores | null; take: "a12" | Challenger };

/** The 20 s with the most words in it (the start, with no transcript). */
export function bestSnippet(words: readonly TimedSpan[] | null, durationSec: number, len = SNIPPET_SEC): { inSec: number; outSec: number } {
  const span = Math.min(len, durationSec);
  if (!words?.length || durationSec <= len) return { inSec: 0, outSec: Math.round(span * 1000) / 1000 };
  let best = 0;
  let bestAt = 0;
  for (let at = 0; at + len <= durationSec; at += 1) {
    const talk = words.reduce((s, w) => s + Math.max(0, Math.min(w.end, at + len) - Math.max(w.start, at)), 0);
    if (talk > best) {
      best = talk;
      bestAt = at;
    }
  }
  return { inSec: bestAt, outSec: bestAt + len };
}

/** The recipe a challenger stands for: the lane's preset at 18 dB, forced tier B, or no cleaning. */
export function challengerRecipe(current: Recipe, lane: LaneId, take: Challenger): Recipe {
  if (take === "a18") return { ...current, params: { ...current.params, ...presetParams(lane, { denoiseDb: 18, noisyDenoiseDb: 18 }) } };
  if (take === "b") return { ...current, params: { ...current.params, [`${lane}.force_tier`]: "B" } };
  return { ...current, impl: "none", routes: [], params: {} };
}

export const bakeoffSubject = (orderId: string, sourceId: string, take: Challenger) => `bakeoff:${orderId}:${sourceId}:${take}`;

export type BakeoffDeps = { db: Db; blobs: BlobStore; tools: MediaTools; providers: Pick<ProviderLayer, "enhance">; deepFilter: DeepFilter };

export type BakeoffPair = { sourceId: string; take: Challenger; sampleId: string; gateId: string };
export type BakeoffResult = { trial: Trial; pairs: BakeoffPair[]; notes: string[] };

/**
 * Starts (or continues) the bake-off trial on `enhance` and makes the pairs.
 * Refused while another trial runs on the station.
 */
export async function runBakeoff(deps: BakeoffDeps, opts: { orderId: string; lane: LaneId; sourceIds?: readonly string[]; signal?: AbortSignal }): Promise<BakeoffResult> {
  const current = await mediaRecipe(deps.db, "enhance");
  const candidate = challengerRecipe(current, opts.lane, "a18");
  const running = await activeTrial(deps.db, "enhance");
  let trial: Trial;
  if (running) {
    if (running.lane !== opts.lane) throw new Error(`Trial ${running.id} is already running on enhance; stop it first (/trial stop ${running.id}).`);
    trial = running;
  } else {
    const started = await startTrial(deps.db, { station: "enhance", current, candidate, lane: opts.lane, sampleEvery: 1, capUsd: BAKEOFF_CAP_USD });
    if (!started.ok) throw new Error(`Trial ${started.running.id} is already running on enhance.`);
    trial = started.trial;
  }
  const rows = opts.sourceIds?.length
    ? await deps.db.select().from(sourceMedia).where(inArray(sourceMedia.sourceId, [...opts.sourceIds]))
    : await deps.db.select().from(sourceMedia).where(eq(sourceMedia.orderId, opts.orderId));
  const preset = voicePreset(current, opts.lane);
  const signal = opts.signal ?? new AbortController().signal;
  const pairs: BakeoffPair[] = [];
  const notes: string[] = [];
  const dir = await mkdtemp(path.join(tmpdir(), "bakeoff-"));
  try {
    for (const row of rows) {
      if (!row.audioKey) continue;
      const durationSec = Number((row.probe as { durationSec?: number }).durationSec ?? 0);
      const { words } = await wordsOf(deps.db, deps.blobs, row.sourceId);
      const snip = bestSnippet(words, durationSec);
      const local = wordsInWindow(words, snip);
      const sub = path.join(dir, row.sourceId);
      await mkdir(sub, { recursive: true });
      const audio = path.join(sub, "source.flac");
      await deps.blobs.download(row.audioKey, audio);
      const base = `trials/bakeoff/${opts.orderId}/${row.sourceId}`;
      const w = { sourceId: row.sourceId, inSec: snip.inSec, outSec: snip.outSec };
      const takes: Partial<Record<"a12" | Challenger, BakeoffSide>> = {};
      for (const cap of [preset.denoiseDb, 18]) {
        const capDir = path.join(sub, `a${cap}`);
        await mkdir(capDir, { recursive: true });
        const p: VoicePreset = { ...preset, denoiseDb: cap, noisyDenoiseDb: cap };
        const a = await tierA(deps.tools, audio, w, planVoice({ preset: p, noisy: false, musicLikely: false, deepFilter: deps.deepFilter }), capDir, { deepFilter: deps.deepFilter, signal });
        if (!takes.original) {
          await putFile(deps.blobs, `${base}/original.flac`, a.original, "audio/flac");
          takes.original = { ...w, audioKey: `${base}/original.flac`, scores: await scoreFile(deps.tools, a.original, local, signal), take: "original" };
        }
        const take = cap === 18 ? "a18" : "a12";
        await putFile(deps.blobs, `${base}/${take}.flac`, a.enhanced, "audio/flac");
        takes[take] = { ...w, audioKey: `${base}/${take}.flac`, scores: await scoreFile(deps.tools, a.enhanced, local, signal), take };
      }
      const b = await deps.providers.enhance.clean(
        { audio: { r2Key: `${base}/original.flac` }, ...(preset.auphonicPreset ? { preset: preset.auphonicPreset } : {}) },
        {
          lane: opts.lane as BudgetLane,
          purpose: "bake-off tier B",
          key: paidCallKey(`bakeoff:${opts.orderId}`, `${row.sourceId}:B`),
          signal,
          subject: opts.orderId,
          trial: { id: trial.id, capUsd: trial.capUsd },
        },
      );
      const bKey = b.assets.find((x) => x.r2Key)?.r2Key ?? null;
      if (b.skipped || !bKey) notes.push(`${row.sourceId}: no tier B (AUPHONIC_API_KEY is not set)`);
      else takes.b = { ...w, audioKey: bKey, scores: null, take: "b" };
      const mine = takes.a12 as BakeoffSide;
      for (const take of CHALLENGERS) {
        const challenger = takes[take];
        if (!challenger) continue;
        const got = await sampleFor(deps.db, trial.id, { subject: bakeoffSubject(opts.orderId, row.sourceId, take), lane: opts.lane });
        if (!got) continue;
        const s = got.sample;
        if (s.gateId) {
          pairs.push({ sourceId: row.sourceId, take, sampleId: s.id, gateId: s.gateId });
          continue;
        }
        const currentKey = sampleKey(trial.id, s.id, "current");
        const candidateKey = sampleKey(trial.id, s.id, "candidate");
        await putJson(deps.blobs, currentKey, mine);
        await putJson(deps.blobs, candidateKey, challenger);
        const gate = await openGate(deps.db, { laneId: opts.lane, kind: "compare", subjectRef: `trial:${s.id}` });
        // In one write, so the trial runner (which picks up queued samples with a snapshot) never sees it half made.
        await updateSample(
          deps.db,
          s.id,
          { currentKey, candidateKey, currentRecipe: trial.currentRecipe, candidateRecipe: challengerRecipe(trial.currentRecipe, opts.lane, take), gateId: gate.id, status: "shown" },
          ["queued"],
        );
        pairs.push({ sourceId: row.sourceId, take, sampleId: s.id, gateId: gate.id });
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return { trial: (await getTrial(deps.db, trial.id)) ?? trial, pairs, notes };
}

/** Rye's pick on one pair, through decideGate like every compare card: the trial sample and the memory (stage enhance) get it. */
export async function recordBakeoffPick(db: Db, gateId: string, pick: ComparePick, opts: { via: Surface; note?: string | null; by?: string }) {
  const gate = await getGate(db, gateId);
  if (!gate) throw new Error(`No compare gate ${gateId}`);
  return decideGate(db, gateId, pick, opts.note ?? null, opts.by ?? "rye", opts.via, gate.version);
}

/**
 * The lane's next enhance recipe from the decided pairs: the 18 dB cap when
 * it won more pairs than it lost; the SNR line for tier B moved to the
 * middle between the sources where B won and where tier A held. Null until
 * at least one pair is decided. A new version; nothing adopts it but Rye.
 */
export async function suggestedVoiceRecipe(db: Db, blobs: BlobStore, trialId: number): Promise<Recipe | null> {
  const trial = await getTrial(db, trialId);
  if (!trial || !trial.lane) return null;
  const lane = trial.lane as LaneId;
  const decided = (await db.select().from(trialSamples).where(eq(trialSamples.trialId, trialId))).filter((s) => s.verdict && s.candidateKey && s.currentKey);
  if (!decided.length) return null;
  const sides = await Promise.all(decided.map(async (s) => ({ s, cand: (await getJson(blobs, s.candidateKey!)) as BakeoffSide, cur: (await getJson(blobs, s.currentKey!)) as BakeoffSide })));
  const score = (take: Challenger) => sides.filter((x) => x.cand.take === take).reduce((n, x) => n + (x.s.verdict === "candidate" ? 1 : x.s.verdict === "current" ? -1 : 0), 0);
  const params: Record<string, Recipe["params"][string]> = { ...trial.currentRecipe.params };
  if (score("a18") > 0) Object.assign(params, presetParams(lane, { denoiseDb: 18, noisyDenoiseDb: 18 }));
  const snr = (x: (typeof sides)[number]) => x.cur.scores?.snrDb ?? null;
  const bWon = sides.filter((x) => x.cand.take === "b" && x.s.verdict === "candidate").map(snr).filter((v): v is number => v !== null);
  const aHeld = sides.filter((x) => x.cand.take === "b" && x.s.verdict === "current").map(snr).filter((v): v is number => v !== null);
  if (bWon.length && aHeld.length) params.min_snr_db = Math.round(((Math.max(...bWon) + Math.min(...aHeld)) / 2) * 10) / 10;
  return { ...trial.currentRecipe, version: trial.currentRecipe.version + 1, params };
}

/** On Rye's word only: the enhance station runs the suggested recipe from now on (0.8's adoptTrial). */
export async function adoptBakeoff(db: Db, blobs: BlobStore, trialId: number, by: string): Promise<Trial | null> {
  const recipe = await suggestedVoiceRecipe(db, blobs, trialId);
  if (!recipe) return null;
  return adoptTrial(db, trialId, recipe, by);
}

import { and, eq } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describeStop, runAgent, stopped, type AgentRunner } from "../../shared/agent.ts";
import { getJson, putJson, type BlobStore } from "../../shared/blob.ts";
import { addCanonItems, clearPendingFor } from "../../shared/canon.ts";
import type { Config } from "../../shared/config.ts";
import {
  ModelOutput,
  modelOutputJsonSchema,
  validateBrief,
  type Brief,
  type ValidationContext,
} from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import { briefs, clips } from "../../shared/db/schema.ts";
import { clipIdFor } from "../../shared/ids.ts";
import { paidCallKey, recordRecipe } from "../../shared/jobs.ts";
import type { TrialTag } from "../../shared/ledger.ts";
import { currentRecipe, resolveRecipe, type Recipe } from "../../shared/stations.ts";
import { applyKayfabe, applyRequiredHandling } from "../../shared/kayfabe.ts";
import { laneOf } from "../../shared/lanes.ts";
import { lanePrompt, loadLearningDocs, type LearningDocs } from "../../shared/learning-docs.ts";
import { getUpload, type UploadRow } from "../../shared/repo.ts";
import { briefUpload } from "../../shared/status.ts";
import { Transcript } from "../../shared/transcript.ts";
import { continuityDigest } from "./digest.ts";
import { LONG_RECORDING_SEC, buildStoryBrainPrompt } from "./prompt.ts";

/** PLAN.md station 3. Required on every run; never defaults. */
export const STORY_BRAIN_CAPS = { maxTurns: 12, maxBudgetUsd: 2.0 } as const;

export type StoryBrainDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; config: Config };

export class StoryBrainFailed extends Error {}

export const briefKey = (sourceId: string): string => `briefs/${sourceId}.json`;

export function modelFor(config: Config, t: Transcript): string {
  return t.duration_sec > LONG_RECORDING_SEC ? config.storyBrain.modelLong : config.storyBrain.model;
}

/** The model a story-brain recipe runs on this transcript: its long model past LONG_RECORDING_SEC. */
export function modelOf(recipe: Recipe, t: Transcript): string {
  return String(t.duration_sec > LONG_RECORDING_SEC ? recipe.params.long : recipe.params.model);
}

export const agentDeps = (deps: StoryBrainDeps) => ({
  db: deps.db,
  agent: deps.agent,
  dailyBudgetUsd: deps.config.dailyClaudeBudgetUsd,
  timeZone: deps.config.timezone,
  budgets: deps.config.budgets,
  // A finished run is checkpointed by its paid-call key (runAgent), so a retry of the job reuses it.
  blobs: deps.blobs,
});

/** prompts/story-brain.md, filled in for the lane whose docs these are. */
export async function readSystemPrompt(config: Config, docs: LearningDocs, file = "story-brain.md"): Promise<string> {
  return lanePrompt(await readFile(path.join(config.promptsDir, file), "utf8"), docs);
}

/**
 * The lane's checks in code: its flag triggers, and the absurdity floor its
 * price trigger uses (DU_PRICE_FLOOR_USD). No caption gets #satire (Rye, 2026-11-17).
 */
export function laneHandling(docs: LearningDocs, config: Pick<Config, "kayfabe">) {
  return { flags: docs.flagTriggers, opts: { priceFloorUsd: config.kayfabe.priceFloorUsd, tells: docs.lane.kayfabe } };
}

export function assembleBrief(
  up: UploadRow,
  t: Transcript,
  out: ModelOutput,
  run: { model: string; turns: number; costUsd: number; retries: number },
): Brief {
  // brief.json v2 is unchanged: drop page uploads belong to an order (M1 1.1), and
  // the story brain's scheduler never picks them (shared/queue.ts).
  if (up.origin === "web") throw new Error(`#${up.seq} came from the drop page with an order; the story brain doesn't brief it`);
  return {
    schema_version: 2,
    source_id: up.sourceId,
    origin: up.origin,
    transcript_path: `transcripts/${up.sourceId}.json`,
    duration_sec: t.duration_sec,
    rye_note: up.note,
    lane: laneOf(up.lane).id,
    series: up.series,
    arcs_touched: out.arcs_touched,
    gold: out.gold,
    clips: out.clips.map((c, i) => ({ ...c, clip_id: clipIdFor(up.sourceId, i + 1), ext: {} })),
    longform: out.longform,
    canon_updates: out.canon_updates,
    shoot_gaps: out.shoot_gaps,
    run: {
      model: run.model,
      turns: run.turns,
      cost_usd: run.costUsd,
      engine_transcribe: t.engine,
      validated_at: new Date().toISOString(),
      retries: run.retries,
    },
    ext: {},
  };
}

/** Writes brief.json to R2 and the briefs table. */
export async function storeBrief(deps: { db: Db; blobs: BlobStore }, brief: Brief): Promise<void> {
  const key = briefKey(brief.source_id);
  await putJson(deps.blobs, key, brief);
  await deps.db
    .insert(briefs)
    .values({ sourceId: brief.source_id, r2Key: key, lane: brief.lane, series: brief.series, brief })
    .onDuplicateKeyUpdate({ set: { r2Key: key, lane: brief.lane, series: brief.series, brief } });
}

/** Saves the brief and its clip rows. False when Rye's note changed mid-run, so the upload stays with the story brain. */
async function saveNewBrief(deps: StoryBrainDeps, brief: Brief): Promise<boolean> {
  const sourceId = brief.source_id;
  await storeBrief(deps, brief);
  // A re-run replaces clips nobody has reviewed yet.
  await deps.db.delete(clips).where(and(eq(clips.sourceId, sourceId), eq(clips.state, "drafted")));
  const rows = brief.clips.map((c, i) => ({ clipId: c.clip_id, sourceId, n: i + 1, state: "drafted" as const }));
  if (brief.longform?.worth_it) rows.push({ clipId: clipIdFor(sourceId, 0), sourceId, n: 0, state: "drafted" });
  if (rows.length) await deps.db.insert(clips).values(rows);
  await clearPendingFor(deps.db, sourceId);
  await addCanonItems(deps.db, sourceId, brief.canon_updates, brief.lane);
  return briefUpload(deps.db, sourceId, brief.rye_note);
}

/**
 * jobKey: the running job's idempotency key, so a retry of the job pays under
 * the same keys. jobId: the job row the recipe is recorded on. recipe: run
 * this one instead of the station's current recipe (a trial's candidate,
 * always with dryRun). trial: the ledger tag for a trial's candidate run.
 */
export type StoryBrainOptions = {
  signal?: AbortSignal;
  dryRun?: boolean;
  jobKey?: string;
  jobId?: string;
  recipe?: Recipe;
  trial?: TrialTag | null;
  /** pnpm brain:dry: a run made by hand, shown as manual in /costs. */
  manual?: boolean;
};
/** noteChanged: a note came in mid-run, so this brief never reached the cut and the story brain runs again. */
export type StoryBrainResult = { brief: Brief; transcript: Transcript; noteChanged: boolean };

export async function storyBrainStation(
  deps: StoryBrainDeps,
  sourceId: string,
  opts: StoryBrainOptions = {},
): Promise<StoryBrainResult> {
  const up = await getUpload(deps.db, sourceId);
  const transcript = Transcript.parse(await getJson(deps.blobs, `transcripts/${sourceId}.json`));
  const lane = laneOf(up.lane);
  // The wall: this run reads this lane's docs, lessons, reviews and briefs, and nothing else.
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, lane.id);
  // The recipe (WP 0.8): its models and prompt file, recorded on the job row and in the brief.
  const recipe = opts.recipe ? await resolveRecipe(deps.config, opts.recipe) : await currentRecipe(deps.db, deps.config, "story_brain");
  if (opts.jobId && !opts.dryRun) await recordRecipe(deps.db, opts.jobId, recipe);
  const systemPrompt = await readSystemPrompt(deps.config, docs, recipe.prompt?.file);
  const { flags, opts: kayfabe } = laneHandling(docs, deps.config);
  const model = modelOf(recipe, transcript);
  const ctx: ValidationContext = {
    enabledPlatforms: deps.config.enabledPlatforms,
    realOffersAvailable: docs.realOffersAvailable,
    transcript,
    requireLongformSegments: true,
  };
  let prompt = buildStoryBrainPrompt({
    transcript,
    docs,
    digest: await continuityDigest(deps.db, sourceId, lane.id),
    note: up.note,
    kind: up.kind,
    series: up.series,
    enabledPlatforms: deps.config.enabledPlatforms,
  });
  let errors: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await runAgent(agentDeps(deps), {
      purpose: "story_brain",
      sourceId,
      lane: lane.id,
      model,
      systemPrompt,
      prompt,
      jsonSchema: modelOutputJsonSchema(lane.id),
      ...STORY_BRAIN_CAPS,
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `claude-${attempt + 1}`) } : {}),
      ...(opts.trial ? { trial: opts.trial } : {}),
      ...(opts.manual ? { manual: true } : {}),
    });
    if (res.outcome !== "success") throw stopped(new StoryBrainFailed(`story brain stopped: ${describeStop(res)}`), res);
    const out = ModelOutput.safeParse(res.output);
    if (out.success) {
      const brief = assembleBrief(up, transcript, out.data, { model, turns: res.turns, costUsd: res.costUsd, retries: attempt });
      // The contract's ext.{station} rule: the recipe this brief was made with.
      brief.ext.story_brain = { recipe };
      applyKayfabe(brief, transcript, flags, kayfabe);
      applyRequiredHandling(brief);
      const v = validateBrief(brief, ctx);
      if (v.ok) {
        const briefed = opts.dryRun ? true : await saveNewBrief(deps, v.brief);
        return { brief: v.brief, transcript, noteChanged: !briefed };
      }
      errors = v.errors;
    } else {
      errors = out.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    prompt = `${prompt}\n\n# Your previous output failed validation\n${errors.map((e) => `- ${e}`).join("\n")}\nReturn a corrected brief.`;
  }
  throw new StoryBrainFailed(`story brain output failed validation twice: ${errors.slice(0, 5).join("; ")}`);
}

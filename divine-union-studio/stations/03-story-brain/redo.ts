// Redo: re-run the story brain on one clip's window with Rye's note.
import { describeStop, runAgent, stopped } from "../../shared/agent.ts";
import { getJson } from "../../shared/blob.ts";
import { ModelClip, modelClipJsonSchema, validateBrief, type Brief, type Clip } from "../../shared/contract.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { applyKayfabeToClip, applyRequiredHandlingToClip } from "../../shared/kayfabe.ts";
import { loadLearningDocs } from "../../shared/learning-docs.ts";
import { getBrief, getClip } from "../../shared/repo.ts";
import { currentRecipe } from "../../shared/stations.ts";
import { Transcript } from "../../shared/transcript.ts";
import { buildRedoPrompt } from "./prompt.ts";
import {
  STORY_BRAIN_CAPS,
  StoryBrainFailed,
  agentDeps,
  laneHandling,
  modelOf,
  readSystemPrompt,
  type StoryBrainDeps,
} from "./station.ts";

const PAD_SEC = 10;

export type RedoResult = { clip: Clip; brief: Brief };

/**
 * The new clip, and the brief with it in place. Nothing is saved: the worker
 * cuts the clip first, so a failed render leaves the card that is out as it was.
 */
/** jobKey: the running job's idempotency key, so a retry of the job pays under the same keys. */
export async function redoStation(
  deps: StoryBrainDeps,
  clipId: string,
  opts: { signal?: AbortSignal; jobKey?: string } = {},
): Promise<RedoResult> {
  const row = await getClip(deps.db, clipId);
  const brief = await getBrief(deps.db, row.sourceId);
  const index = brief.clips.findIndex((c) => c.clip_id === clipId);
  const current = brief.clips[index];
  if (!current) throw new StoryBrainFailed(`clip ${clipId} is not in the brief (long-form has no Redo)`);
  const transcript = Transcript.parse(await getJson(deps.blobs, brief.transcript_path));
  // The wall: the brief's lane, and only its docs and lessons.
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, brief.lane);
  // A Redo is a story-brain run: the station's current recipe (WP 0.8), an adopted one included.
  const recipe = await currentRecipe(deps.db, deps.config, "story_brain");
  const systemPrompt = await readSystemPrompt(deps.config, docs, recipe.prompt?.file);
  const { flags, opts: kayfabe } = laneHandling(docs, deps.config);
  const model = modelOf(recipe, transcript);
  const from = Math.max(0, current.start - PAD_SEC);
  const to = Math.min(transcript.duration_sec, current.end + PAD_SEC);
  let prompt = buildRedoPrompt({
    docs,
    clip: current,
    transcript,
    from,
    to,
    note: row.redoNote ?? "",
    series: brief.series,
    enabledPlatforms: deps.config.enabledPlatforms,
  });
  const history = Array.isArray((current.ext.review as { history?: unknown[] } | undefined)?.history)
    ? ((current.ext.review as { history: unknown[] }).history)
    : [];
  let errors: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await runAgent(agentDeps(deps), {
      purpose: "redo",
      sourceId: row.sourceId,
      lane: brief.lane,
      model,
      systemPrompt,
      prompt,
      jsonSchema: modelClipJsonSchema(),
      ...STORY_BRAIN_CAPS,
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `claude-${attempt + 1}`) } : {}),
    });
    if (res.outcome !== "success") throw stopped(new StoryBrainFailed(`redo stopped: ${describeStop(res)}`), res);
    const parsed = ModelClip.safeParse(res.output);
    if (parsed.success) {
      const { ext: _ext, ...previous } = current;
      const clip: Clip = {
        ...parsed.data,
        clip_id: clipId,
        ext: { ...current.ext, review: { history: [...history, { ...previous, note: row.redoNote }] } },
      };
      applyKayfabeToClip(clip, transcript, flags, kayfabe);
      applyRequiredHandlingToClip(clip);
      const next = { ...brief, clips: brief.clips.map((c, i) => (i === index ? clip : c)) };
      const v = validateBrief(next, {
        enabledPlatforms: deps.config.enabledPlatforms,
        realOffersAvailable: docs.realOffersAvailable,
        transcript,
      });
      if (v.ok) return { clip, brief: v.brief };
      errors = v.errors;
    } else {
      errors = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    prompt = `${prompt}\n\n# Your previous output failed validation\n${errors.map((e) => `- ${e}`).join("\n")}\nReturn a corrected clip.`;
  }
  throw new StoryBrainFailed(`redo output failed validation twice: ${errors.slice(0, 5).join("; ")}`);
}

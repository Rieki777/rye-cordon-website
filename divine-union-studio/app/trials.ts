// Shadow trials in the app (WP 0.8, docs/plans/wp-0.8-stations.md): each
// station's TrialPlugin, the offer a station makes after its real output is
// saved, the trial job that runs the candidate dry, the blind compare card,
// and /recipes, /trial and /trials.
//
// A later station plugs in with a TrialPlugin below and one line after its
// real output is saved: `await offerTrial(ctx, "<station>", subject)`.
import path from "node:path";
import { and, eq, isNotNull } from "drizzle-orm";
import { getJson, putJson } from "../shared/blob.ts";
import { BudgetExceeded } from "../shared/budget.ts";
import type { Brief } from "../shared/contract.ts";
import { trialSamples } from "../shared/db/schema.ts";
import { decideGate, getGate, isComparePick, openGate, setGateMessage, type ComparePick } from "../shared/gates.ts";
import { enqueue, paidCallKey, type Job } from "../shared/jobs.ts";
import { laneOf, parseLaneArg } from "../shared/lanes.ts";
import { TrialCapReached, TrialHeadroom, trialSpendUsd, type TrialTag } from "../shared/ledger.ts";
import type { Button } from "../shared/messenger.ts";
import { errorText } from "../shared/notify.ts";
import { getBrief, getUpload, type UploadRow } from "../shared/repo.ts";
import { report } from "../shared/sentry.ts";
import {
  IMPL_VERSION,
  STATIONS,
  STATION_IDS,
  currentRecipe,
  defaultRecipe,
  isPromptFile,
  parseStation,
  promptHash,
  recipeRef,
  resolveRecipe,
  sameRecipe,
  type Recipe,
  type StationId,
} from "../shared/stations.ts";
import { Transcript, wordCountOf } from "../shared/transcript.ts";
import {
  DEFAULT_SAMPLE_EVERY,
  DEFAULT_TRIAL_CAP_USD,
  activeTrial,
  adoptBlockers,
  adoptTrial,
  endSample,
  getSample,
  getTrial,
  recentTrials,
  sampleByGate,
  sampleByNotePrompt,
  sampleFor,
  sampleKey,
  startTrial,
  stopTrial,
  trialScore,
  updateSample,
  type Trial,
  type TrialSample,
  type TrialScore,
} from "../shared/trials.ts";
import { isTextUpload, transcribeMedia, transcriberFor } from "../stations/02-transcribe/station.ts";
import { storyBrainStation } from "../stations/03-story-brain/station.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

/** Who decides and runs trials. Partners never reach these commands or cards. */
const RYE = "rye";
/** Each side of a compare card, at most: two sides and the header stay under Telegram's 4096. */
const SIDE_CHARS = 1700;
/** Tries of a trial job before it is dead (and its sample failed). */
const TRIAL_MAX_ATTEMPTS = 3;

export type CandidateRun = {
  sample: TrialSample;
  trial: Trial;
  job: Job;
  /** The candidate recipe, resolved (its prompt hash as the file is now). */
  recipe: Recipe;
  tag: TrialTag;
  signal: AbortSignal;
};

/** What a station brings to a trial. */
export type TrialPlugin = {
  station: StationId;
  /** What Rye compares: "transcript", "brief". */
  noun: string;
  /** Whether this upload is worth comparing on this station. */
  eligible(ctx: Ctx, up: UploadRow): Promise<boolean> | boolean;
  /** A candidate recipe from /trial's words, or what's wrong with them. */
  candidate(ctx: Ctx, current: Recipe, impl: string, params: Record<string, string>): Promise<Recipe | string>;
  /** The station's real output for this subject, as saved, to snapshot beside the candidate's. */
  current(ctx: Ctx, subject: string): Promise<unknown>;
  /** The candidate's output: made dry, paid under the trial's tag, written nowhere a station reads. */
  run(ctx: Ctx, r: CandidateRun): Promise<unknown>;
  /** One side of the compare card. Never names the engine, model or cost: Rye judges blind. */
  show(output: unknown): string;
  /**
   * The candidate as production runs it: settings a trial turns off (such
   * as transcribe's whisper fallback) come back from config. Trial-only
   * overrides never go live. Without it, the candidate as tried.
   */
  forProduction?(ctx: Ctx, candidate: Recipe): Recipe;
};

const MODEL_NAME = /^[a-z0-9][a-z0-9.:_-]{0,80}$/i;

/** The settings Rye named that a recipe doesn't take. */
function unknownKeys(params: Record<string, string>, allowed: readonly string[]): string[] {
  return Object.keys(params).filter((k) => !allowed.includes(k));
}

const clip = (text: string, max = SIDE_CHARS): string => (text.length <= max ? text : `${text.slice(0, max - 3).trimEnd()}...`);

/** Lines added while they fit. */
function fit(head: string, lines: string[]): string {
  let out = head;
  for (const line of lines) {
    if (out.length + line.length + 1 > SIDE_CHARS) return `${out}\n...`;
    out = `${out}\n${line}`;
  }
  return out;
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

const transcribePlugin: TrialPlugin = {
  station: "transcribe",
  noun: "transcript",
  eligible: (_ctx, up) => !isTextUpload(up),
  candidate: async (ctx, _current, impl, params): Promise<Recipe | string> => {
    const { config } = ctx.deps;
    if (impl === "deepgram") {
      const extra = unknownKeys(params, ["model"]);
      if (extra.length) return `Deepgram takes model=, not ${extra.join(", ")}.`;
      const model = params.model;
      if (!model) return "Which Deepgram model? /trial transcribe deepgram model=nova-2";
      if (!MODEL_NAME.test(model)) return `${model} isn't a model name.`;
      // No fallback in a trial: a failure should show, not hide behind whisper.
      return { station: "transcribe", impl, version: IMPL_VERSION.deepgram ?? 1, routes: ["deepgram"], prompt: null, params: { model, fallback: "none" } };
    }
    if (impl === "whisper") {
      if (Object.keys(params).length) return "Whisper takes no settings here: it runs the WHISPER_MODEL set in Railway.";
      if (!config.whisper) return "Whisper isn't set up: WHISPER_BIN and WHISPER_MODEL need setting in Railway first.";
      return { station: "transcribe", impl, version: IMPL_VERSION.whisper ?? 1, routes: [], prompt: null, params: { model: path.basename(config.whisper.model) } };
    }
    return "Transcribe trials take deepgram (with model=) or whisper.";
  },
  current: async (ctx, subject) => getJson(ctx.deps.blobs, `transcripts/${subject}.json`),
  run: async (ctx, r) => {
    const up = await getUpload(ctx.deps.db, r.sample.subject);
    return transcribeMedia(ctx.deps, up, transcriberFor(ctx.deps, r.recipe), r.recipe, {
      key: paidCallKey(r.job, "transcribe"),
      jobId: r.job.id,
      signal: r.signal,
      trial: r.tag,
    });
  },
  show: (output) => {
    const t = Transcript.parse(output);
    const head = `${t.speakers} ${t.speakers === 1 ? "speaker" : "speakers"}, ${wordCountOf(t)} words, ${clock(t.duration_sec)}`;
    return fit(
      head,
      t.utterances.map((u) => clip(`S${u.speaker}: ${u.text}`, 400)),
    );
  },
  // A trial runs Deepgram with no fallback so its failures show; production keeps the fallback config sets.
  forProduction: (ctx, candidate) =>
    candidate.impl === "deepgram"
      ? { ...candidate, params: { ...candidate.params, fallback: defaultRecipe(ctx.deps.config, "transcribe").params.fallback ?? "none" } }
      : candidate,
};

const storyBrainPlugin: TrialPlugin = {
  station: "story_brain",
  noun: "brief",
  eligible: () => true,
  candidate: async (ctx, current, impl, params) => {
    if (impl !== "claude") return "Story brain trials take claude, with model=, long= or prompt=.";
    const extra = unknownKeys(params, ["model", "long", "prompt"]);
    if (extra.length) return `The story brain takes model=, long= and prompt=, not ${extra.join(", ")}.`;
    const model = params.model ?? String(current.params.model);
    const long = params.long ?? String(current.params.long);
    for (const m of [model, long]) if (!MODEL_NAME.test(m)) return `${m} isn't a model name.`;
    const file = params.prompt ?? current.prompt?.file ?? "story-brain.md";
    if (!isPromptFile(file)) return `${file} isn't a prompt file. Name a .md file in prompts/.`;
    try {
      await promptHash(ctx.deps.config.promptsDir, file);
    } catch {
      return `There's no prompts/${file}.`;
    }
    return resolveRecipe(ctx.deps.config, {
      station: "story_brain",
      impl,
      version: IMPL_VERSION.claude ?? 1,
      routes: ["anthropic"],
      prompt: { file, hash: "" },
      params: { model, long },
    });
  },
  current: async (ctx, subject) => getBrief(ctx.deps.db, subject),
  run: async (ctx, r) => {
    // dryRun: no brief row, no clips, no canon, no status change.
    const res = await storyBrainStation(ctx.deps, r.sample.subject, {
      dryRun: true,
      recipe: r.recipe,
      trial: r.tag,
      jobKey: r.job.idempotencyKey,
      signal: r.signal,
    });
    return res.brief;
  },
  show: (output) => {
    const b = output as Brief;
    const lf = b.longform;
    const longform = lf ? (lf.worth_it ? `long-form: yes, about ${Math.max(1, Math.round(lf.target_length_sec / 60))} min` : "long-form: no") : "no long-form";
    const head = `${b.clips.length} ${b.clips.length === 1 ? "clip" : "clips"}, ${longform}`;
    return fit(
      head,
      b.clips.map((c, i) => clip(`${i + 1}. ${c.start.toFixed(1)}-${c.end.toFixed(1)} s: "${c.hook_line}" Title: ${c.title_options[0] ?? "(none)"}`, 400)),
    );
  },
};

/** The stations a trial can run on today. */
export const PLUGINS: Partial<Record<StationId, TrialPlugin>> = { transcribe: transcribePlugin, story_brain: storyBrainPlugin };

const TRIAL_STATIONS = Object.keys(PLUGINS).join(" and ");

/**
 * A station's real output for `subject` is saved: if the station has an
 * active trial and this job is sampled, snapshot the output and queue the
 * candidate. Never throws: a trial's trouble never touches the real work.
 */
export async function offerTrial(ctx: Ctx, station: StationId, subject: string): Promise<void> {
  const { db, blobs, config } = ctx.deps;
  try {
    const plugin = PLUGINS[station];
    if (!plugin) return;
    const trial = await activeTrial(db, station);
    if (!trial) return;
    const up = await getUpload(db, subject);
    if (!(await plugin.eligible(ctx, up))) return;
    const seen = await sampleFor(db, trial.id, { subject, lane: up.lane }, ctx.random ?? Math.random);
    if (!seen || seen.sample.status !== "queued") return;
    const sample = seen.sample;
    if (!sample.currentKey) {
      const key = sampleKey(trial.id, sample.id, "current");
      await putJson(blobs, key, await plugin.current(ctx, subject));
      await updateSample(db, sample.id, { currentKey: key, currentRecipe: await currentRecipe(db, config, station) });
    }
    await queueCandidate(ctx, sample);
  } catch (err) {
    console.error(`Couldn't offer ${subject} to the ${station} trial:`, err);
    report.error(err, { where: "trial offer", station, subject });
  }
}

async function queueCandidate(ctx: Ctx, sample: TrialSample): Promise<void> {
  await enqueue(ctx.deps.db, {
    kind: "trial",
    subject: sample.id,
    idempotencyKey: `trial:${sample.id}`,
    laneId: laneOf(sample.lane).id,
    maxAttempts: TRIAL_MAX_ATTEMPTS,
  });
}

const usd = (n: number): string => `$${n.toFixed(2)}`;

export function scoreLine(s: TrialScore): string {
  return `candidate better ${s.candidate}, current better ${s.current}, same ${s.same}, neither ${s.neither}`;
}

const label = (station: StationId): string => STATIONS[station].label;
const stationOf = (trial: Trial): StationId => parseStation(trial.station) ?? "transcribe";

/** The compare card: both outputs, in the sample's random order, with nothing that says which is which. */
export function compareCard(trial: Trial, sample: TrialSample, seq: number, current: unknown, candidate: unknown, plugin: TrialPlugin): { text: string; buttons: Button[][] } {
  const [a, b] = sample.aIs === "candidate" ? [candidate, current] : [current, candidate];
  const text = [
    `Trial ${trial.id}, #${seq}: which ${plugin.noun} is better? Judge blind.`,
    "",
    "A",
    plugin.show(a),
    "",
    "B",
    plugin.show(b),
  ].join("\n");
  const data = (letter: string) => `c:${sample.gateId}:${letter}`;
  return {
    text,
    buttons: [
      [
        { text: "A better", data: data("a") },
        { text: "B better", data: data("b") },
      ],
      [
        { text: "Same", data: data("s") },
        { text: "Neither", data: data("n") },
      ],
    ],
  };
}

/** Stopping for a deploy, or this worker lost the job. */
const stopping = (ctx: Ctx, signal: AbortSignal): boolean => ctx.shuttingDown || signal.aborted;

/** The candidate's turn: run it dry, keep its output under trials/, open the compare gate, send the card. */
async function runCandidate(ctx: Ctx, job: Job, signal: AbortSignal): Promise<Outcome> {
  const { db, blobs, messenger, config } = ctx.deps;
  const sample = await getSample(db, job.subject);
  if (!sample || sample.status !== "queued") return { done: true, worked: false };
  const trial = await getTrial(db, sample.trialId);
  const station = trial ? parseStation(trial.station) : null;
  const plugin = station ? PLUGINS[station] : undefined;
  if (!trial || !station || !plugin) {
    await endSample(db, sample.id, "skipped", "no such trial or station");
    return { done: true, worked: false };
  }
  const up = await getUpload(db, sample.subject);
  if (!sample.candidateKey) {
    if (trial.status !== "active") {
      await endSample(db, sample.id, "skipped", "the trial stopped before the candidate ran");
      return { done: true, worked: false };
    }
    if (up.status === "killed") {
      await endSample(db, sample.id, "skipped", "the upload was killed");
      return { done: true, worked: false };
    }
    const controller = new AbortController();
    const onLost = () => controller.abort();
    signal.addEventListener("abort", onLost, { once: true });
    const flight = `trial:${sample.id}`;
    ctx.inflight.set(flight, controller);
    let output: unknown;
    const recipe = await resolveRecipe(config, trial.candidateRecipe);
    try {
      output = await plugin.run(ctx, { sample, trial, job, recipe, tag: { id: trial.id, capUsd: trial.capUsd }, signal: controller.signal });
    } catch (err) {
      if (stopping(ctx, signal)) return { release: true };
      if (err instanceof TrialCapReached) {
        await endSample(db, sample.id, "skipped", err.message);
        if (await stopTrial(db, trial.id, "cap")) {
          const score = await trialScore(db, trial.id);
          await messenger.send(
            `Trial ${trial.id} reached its ${usd(trial.capUsd)} cap and stopped. Score: ${scoreLine(score)}. /trial adopt ${trial.id} switches ${station}; otherwise nothing changes.`,
          );
        }
        return { done: true };
      }
      if (err instanceof TrialHeadroom) {
        // The last fifth of a budget is for real work. Rye hears once a day for each budget.
        await endSample(db, sample.id, "skipped", err.message);
        const said = err.message.replace(/^The /, "the ");
        await ctx.alerter.alert(
          err.alertKey,
          `Trial ${trial.id} is waiting: ${said} The real work goes on; trials pick up again when there is room.`,
          24 * 60 * 60_000,
        );
        return { done: true };
      }
      if (err instanceof BudgetExceeded) {
        // The lane or the Studio is out of money: the real work says so; the trial just skips this one.
        await endSample(db, sample.id, "skipped", err.message);
        return { done: true };
      }
      await endSample(db, sample.id, "failed", errorText(err));
      await messenger.send(`Trial ${trial.id}'s candidate failed on #${up.seq}: ${errorText(err)}. The real ${plugin.noun} is fine.`);
      return { done: true };
    } finally {
      signal.removeEventListener("abort", onLost);
      if (ctx.inflight.get(flight) === controller) ctx.inflight.delete(flight);
    }
    const key = sampleKey(trial.id, sample.id, "candidate");
    await putJson(blobs, key, output);
    await updateSample(db, sample.id, { candidateKey: key, candidateRecipe: recipe });
  }
  const fresh = (await getSample(db, sample.id))!;
  const current = await getJson(blobs, fresh.currentKey!);
  const candidate = await getJson(blobs, fresh.candidateKey!);
  const gate = await openGate(db, { laneId: laneOf(fresh.lane).id, kind: "compare", subjectRef: `trial:${fresh.id}` });
  await updateSample(db, fresh.id, { gateId: gate.id });
  const card = compareCard(trial, { ...fresh, gateId: gate.id }, up.seq, current, candidate, plugin);
  const messageId = await messenger.send(card.text, { buttons: card.buttons });
  await setGateMessage(db, gate.id, messageId);
  // Only from queued: a tap that beat this line has already decided the sample.
  await updateSample(db, fresh.id, { status: "shown" }, ["queued"]);
  return { done: true };
}

/** Queues a candidate for any sampled job whose offer saved the snapshot but never queued it (a crash between). */
async function scheduleCandidates(ctx: Ctx): Promise<void> {
  const waiting = await ctx.deps.db
    .select()
    .from(trialSamples)
    .where(and(eq(trialSamples.status, "queued"), isNotNull(trialSamples.currentKey)));
  for (const sample of waiting) await queueCandidate(ctx, sample);
}

export const trialSpec: JobSpec = {
  kind: "trial",
  schedule: (ctx) => scheduleCandidates(ctx),
  run: (ctx, job, signal) => runCandidate(ctx, job, signal),
  onDead: async (ctx, job) => {
    await endSample(ctx.deps.db, job.subject, "failed", job.lastError ?? "the trial job died");
    return " The real work is unaffected.";
  },
};

// ---- Rye's picks --------------------------------------------------------------

const PICK: Record<string, ComparePick> = { a: "a", b: "b", s: "same", n: "neither" };
const PICKED: Record<ComparePick, string> = { a: "A better", b: "B better", same: "Same", neither: "Neither" };

// Only a compare card's c:<gate>:<a|b|s|n>. A clarifying answer (c:<order>:<q>:<answer>, stations/10-plan/clarify.ts)
// shares the c: prefix and must fall through to the review station.
export const isCompareButton = (data: string): boolean => /^c:[0-9A-Za-z]{1,40}:[absn]$/.test(data);

/** A compare card's button, through decideGate. Then one line says which was which, and Rye's reply to it is the note. */
export async function onCompareButton(ctx: Ctx, callbackId: string, data: string): Promise<void> {
  const { db, messenger } = ctx.deps;
  const m = /^c:([0-9A-Za-z]{1,40}):([absn])$/.exec(data);
  const gate = m?.[1] ? await getGate(db, m[1]) : null;
  const pick = m?.[2] ? PICK[m[2]] : undefined;
  if (!gate || !pick || gate.kind !== "compare") return void (await messenger.answerButton(callbackId, "Unknown button"));
  const res = await decideGate(db, gate.id, pick, null, RYE, "telegram", gate.version);
  if (!res.ok) return void (await messenger.answerButton(callbackId, "Already decided."));
  await messenger.answerButton(callbackId, PICKED[pick]);
  const sample = await sampleByGate(db, gate.id);
  if (!sample) return;
  const trial = await getTrial(db, sample.trialId);
  const up = await getUpload(db, sample.subject);
  const score = await trialScore(db, sample.trialId);
  const said = pick === "a" || pick === "b" ? `you picked ${pick.toUpperCase()}` : `you said ${PICKED[pick]}`;
  const sides = sample.aIs === "candidate" ? "A was the candidate, B the current recipe" : "A was the current recipe, B the candidate";
  const promptId = await messenger.send(
    `Trial ${trial?.id ?? sample.trialId}, #${up.seq}: ${said}. ${sides}. Score so far: ${scoreLine(score)}. Reply with a note if you want one on it.`,
    { forceReply: true },
  );
  await updateSample(db, sample.id, { notePromptMessageId: promptId });
}

/** Rye's reply to the line after a pick: the pick's note, through decideGate. False if the message wasn't that line. */
export async function answerCompareNote(ctx: Ctx, promptMessageId: number, text: string): Promise<boolean> {
  const { db, messenger } = ctx.deps;
  const sample = await sampleByNotePrompt(db, promptMessageId);
  if (!sample?.gateId || !sample.pick || !isComparePick(sample.pick)) return false;
  const gate = await getGate(db, sample.gateId);
  if (!gate) return false;
  const res = await decideGate(db, gate.id, sample.pick, text, RYE, "telegram", gate.version);
  await messenger.send(res.ok ? "Got it. That goes into the lessons." : "That comparison has moved on; the note wasn't saved.");
  return true;
}

// ---- Commands -------------------------------------------------------------------

/** /recipes: every station and the recipe it runs now. */
export async function recipesCommand(ctx: Ctx): Promise<void> {
  const { db, config, messenger } = ctx.deps;
  const built: string[] = [];
  const planned: string[] = [];
  for (const id of STATION_IDS) {
    const info = STATIONS[id];
    const r = await currentRecipe(db, config, id);
    if (!info.built) {
      planned.push(r.routes.length ? `${id} (${r.routes.join(", ")})` : id);
      continue;
    }
    const trial = PLUGINS[id] ? await activeTrial(db, id) : null;
    built.push(`${id}: ${recipeRef(r)}${trial ? ` (trial ${trial.id} running)` : ""}`);
  }
  await messenger.send(
    ["Stations and their recipes:", ...built, `Not built yet: ${planned.join(", ")}.`, "/trial <station> <recipe> tries a new one in shadow."].join("\n"),
  );
}

const TRIAL_USAGE = [
  "Usage: /trial <station> <recipe> [setting=value ...]",
  "/trial transcribe whisper, /trial transcribe deepgram model=nova-2",
  "/trial story_brain claude model=<id>, or prompt=<file in prompts/>",
  "Options: every=5 (1 in 5 jobs), lane=civics, cap=5 (dollars).",
  "/trial stop 3, /trial adopt 3, /trials",
].join("\n");

const idArg = (arg: string): number | null => {
  const m = /^#?(\d+)$/.exec(arg.trim());
  return m ? Number(m[1]) : null;
};

/** /trial <station> <impl> [k=v ...], /trial stop <id>, /trial adopt <id>. Rye only: the ear turns everyone else's commands away. */
export async function trialCommand(ctx: Ctx, args: string): Promise<void> {
  const { db, config, messenger } = ctx.deps;
  const words = args.trim().split(/\s+/).filter(Boolean);
  const [verb = "", ...rest] = words;
  if (verb === "stop" || verb === "adopt") {
    // "/trial adopt 3 anyway": Rye's word over the record.
    const anyway = verb === "adopt" && rest.length === 2 && rest[1]!.toLowerCase() === "anyway";
    const id = rest.length === 1 || anyway ? idArg(rest[0]!) : null;
    if (id === null) return void (await messenger.send(`Which one? /trial ${verb} 3`));
    const trial = await getTrial(db, id);
    if (!trial) return void (await messenger.send(`No trial ${id}.`));
    const station = stationOf(trial);
    if (verb === "stop") {
      const stopped = await stopTrial(db, id, "rye", RYE);
      if (!stopped) {
        const why = trial.decision === "adopted" ? `Trial ${id} was adopted already.` : `Trial ${id} already stopped. /trial adopt ${id} still switches ${station}.`;
        return void (await messenger.send(why));
      }
      const score = await trialScore(db, id);
      await messenger.send(
        `Stopped trial ${id}. ${label(station)} keeps ${recipeRef(await currentRecipe(db, config, station))}. Score: ${scoreLine(score)}. /trial adopt ${id} still switches it.`,
      );
      return;
    }
    if (trial.decision === "adopted") return void (await messenger.send(`Trial ${id} was adopted already.`));
    const before = await currentRecipe(db, config, station);
    if (!anyway) {
      const reasons = await adoptBlockers(db, trial, before);
      if (reasons.length) {
        return void (await messenger.send(`Not adopting trial ${id}: ${reasons.join("; ")}. /trial adopt ${id} anyway switches ${station} regardless.`));
      }
    }
    const plugin = PLUGINS[station];
    const live = plugin?.forProduction ? plugin.forProduction(ctx, trial.candidateRecipe) : trial.candidateRecipe;
    const adopted = await adoptTrial(db, id, live, RYE);
    if (!adopted) return void (await messenger.send(`Trial ${id} was adopted already.`));
    const score = await trialScore(db, id);
    await messenger.send(
      `${label(station)} now runs ${recipeRef(await currentRecipe(db, config, station))} (was ${recipeRef(before)}). Trial ${id} is closed: ${scoreLine(score)}.`,
    );
    return;
  }
  const station = verb ? parseStation(verb) : null;
  const impl = rest[0]?.toLowerCase();
  if (!station || !impl) return void (await messenger.send(TRIAL_USAGE));
  const plugin = PLUGINS[station];
  if (!plugin) return void (await messenger.send(`Trials run on ${TRIAL_STATIONS} for now.`));
  const params: Record<string, string> = {};
  let every = DEFAULT_SAMPLE_EVERY;
  let capUsd = DEFAULT_TRIAL_CAP_USD;
  let lane: string | null = null;
  for (const word of rest.slice(1)) {
    const kv = /^([a-z_]+)=(.+)$/i.exec(word);
    if (!kv) return void (await messenger.send(`${word} isn't a setting=value.\n${TRIAL_USAGE}`));
    const [, k, v] = kv as unknown as [string, string, string];
    const key = k.toLowerCase();
    if (key === "every" || key === "rate") {
      every = Number(v);
      if (!Number.isInteger(every) || every < 1 || every > 100) return void (await messenger.send("every= takes a whole number from 1 to 100: 1 in that many jobs."));
    } else if (key === "cap") {
      capUsd = Number(v.replace(/^\$/, ""));
      if (!Number.isFinite(capUsd) || capUsd < 0 || capUsd > 100) return void (await messenger.send("cap= takes dollars, from 0 to 100."));
    } else if (key === "lane") {
      lane = parseLaneArg(v);
      if (!lane) return void (await messenger.send(`No lane ${v}.`));
    } else {
      params[key] = v;
    }
  }
  const current = await currentRecipe(db, config, station);
  const candidate = await plugin.candidate(ctx, current, impl, params);
  if (typeof candidate === "string") return void (await messenger.send(candidate));
  if (sameRecipe(candidate, current)) return void (await messenger.send(`That's the recipe ${station} runs now: ${recipeRef(current)}.`));
  const started = await startTrial(db, { station, current, candidate, lane, sampleEvery: every, capUsd });
  if (!started.ok) {
    return void (await messenger.send(`${label(station)} already has trial ${started.running.id} running. /trial stop ${started.running.id} first.`));
  }
  const where = lane ? `${laneOf(lane).label} only` : "every lane";
  const often = every === 1 ? "every job" : `1 in ${every} jobs`;
  await messenger.send(
    `Trial ${started.trial.id} started on ${station}: ${recipeRef(candidate)} against ${recipeRef(current)}. ${often}, ${where}, up to ${usd(capUsd)}. /trials shows the score.`,
  );
}

/** "Nov 17", in the Studio's time zone. */
const day = (ctx: Ctx, at: Date): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: ctx.deps.config.timezone, month: "short", day: "numeric" }).format(at);

function endedLine(ctx: Ctx, t: Trial): string {
  const on = t.stoppedAt ? ` ${day(ctx, t.stoppedAt)}` : "";
  if (t.decision === "adopted") return `adopted${on}`;
  if (t.stopReason === "cap") return `stopped at its cap${on}`;
  return `stopped${on}, current recipe kept`;
}

/** /trials: active trials and the last few stopped ones, with the score so far. */
export async function trialsCommand(ctx: Ctx): Promise<void> {
  const { db, messenger } = ctx.deps;
  const list = await recentTrials(db);
  if (list.length === 0) return void (await messenger.send("No trials yet. /trial transcribe whisper starts one; /recipes shows what runs now."));
  const lines = ["Trials:"];
  for (const t of list) {
    const s = await trialScore(db, t.id);
    const spent = await trialSpendUsd(db, t.id);
    const when = t.status === "active" ? `running since ${day(ctx, t.startedAt)}` : endedLine(ctx, t);
    const often = t.sampleEvery === 1 ? "every job" : `1 in ${t.sampleEvery} jobs`;
    const where = t.lane ? laneOf(t.lane).label : "every lane";
    lines.push(
      `${t.id}. ${t.station}, ${when}: ${recipeRef(t.candidateRecipe)} vs ${recipeRef(t.currentRecipe)}. ${often}, ${where}.`,
      `   Score: ${scoreLine(s)}. Seen ${s.seen}, sampled ${s.sampled}, waiting ${s.waiting}, failed ${s.failed}. ${usd(spent)} of ${usd(t.capUsd)}.`,
    );
  }
  lines.push("/trial stop 3 ends one. /trial adopt 3 switches the station to its candidate.");
  await messenger.send(lines.join("\n"));
}

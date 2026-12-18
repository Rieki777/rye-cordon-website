// WP 0.8: shadow trials. A candidate recipe runs beside the current one on a
// sample of real jobs; Rye compares the two blind; only his word adopts it.
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { clips, feedbackEvents, gates, spendLedger, stageMetrics, trialSamples, trials, transcripts } from "../../shared/db/schema.ts";
import { TrialCapReached, TrialHeadroom, reserve, settle, trialSpendUsd } from "../../shared/ledger.ts";
import { unfoldedTaste } from "../../shared/feedback-events.ts";
import { decideGate } from "../../shared/gates.ts";
import { TranscriptionRefused } from "../../stations/02-transcribe/transcriber.ts";
import { stageStatLines } from "../../app/memory.ts";
import { getBrief, getUpload } from "../../shared/repo.ts";
import { currentRecipe, defaultRecipe, type Recipe } from "../../shared/stations.ts";
import { sampleFor, startTrial, stopTrial } from "../../shared/trials.ts";
import type { Transcript } from "../../shared/transcript.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { AURA_TAX, modelClip, modelOutput, transcriptOf } from "../helpers/builders.ts";
import { button, command, text, video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { FakeTranscriber } from "../helpers/fake-transcriber.ts";

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.cleanup());

const CANDIDATE_TITLE = "A Fresh Angle on Auras";
const realOutput = () => modelOutput();
const candidateOutput = () => modelOutput({ clips: [modelClip({ title_options: [CANDIDATE_TITLE, "Second Pick", "Third Pick"] })] });

/** The real run answers on the current model, the candidate's on cand-model, in whatever order they run. */
function scriptBrains(n: number): void {
  for (let i = 0; i < n; i++) t.agent.enqueue((req) => success(req.model === "cand-model" ? candidateOutput() : realOutput()));
}

/** A second, third... upload: each video its own file. */
async function upload(n: number): Promise<void> {
  const fileId = `file-${n}`;
  t.telegramFiles.files.set(fileId, Buffer.from(`fake mp4 bytes ${n}`));
  await t.app.handle(video({ messageId: 100 + n, fileId, fileUniqueId: `uniq-${n}` }));
}

const compareCards = () => t.messenger.cards().filter((m) => /which (brief|transcript) is better/.test(m.text));
const samples = () => t.db.select().from(trialSamples).orderBy(asc(trialSamples.seq));

const CANDIDATE_TRANSCRIPT: Transcript = transcriptOf([
  { at: 0.5, speaker: 0, text: "Welcome back to the field." },
  { at: 3.0, speaker: 0, text: "Today we talk about the aura tax." },
]);

test("sampling: the 1st job, then every Nth; each subject counts once; a lane filter and a stopped trial sample nothing", async () => {
  const current = defaultRecipe(t.config, "transcribe");
  const candidate: Recipe = { ...current, params: { model: "nova-2", fallback: "none" } };
  const started = await startTrial(t.db, { station: "transcribe", current, candidate, lane: null, sampleEvery: 3, capUsd: 5 });
  if (!started.ok) throw new Error("no trial");
  const id = started.trial.id;
  const out: string[] = [];
  for (let i = 1; i <= 7; i++) out.push((await sampleFor(t.db, id, { subject: `s${i}`, lane: "divine-union" }))!.sample.status);
  expect(out).toEqual(["queued", "passed", "passed", "queued", "passed", "passed", "queued"]);
  // A retried station sees the same row, and counts nothing.
  const again = await sampleFor(t.db, id, { subject: "s1", lane: "divine-union" });
  expect([again?.created, again?.sample.seq]).toEqual([false, 1]);
  expect(await samples()).toHaveLength(7);
  // One active trial per station.
  expect((await startTrial(t.db, { station: "transcribe", current, candidate, lane: null, sampleEvery: 1, capUsd: 5 })).ok).toBe(false);

  await stopTrial(t.db, id, "rye");
  expect(await sampleFor(t.db, id, { subject: "s8", lane: "divine-union" })).toBeNull();
  const civics = await startTrial(t.db, { station: "transcribe", current, candidate, lane: "regen-civics", sampleEvery: 1, capUsd: 5 });
  if (!civics.ok) throw new Error("no trial");
  expect(await sampleFor(t.db, civics.trial.id, { subject: "s9", lane: "divine-union" })).toBeNull();
  expect((await sampleFor(t.db, civics.trial.id, { subject: "s9", lane: "regen-civics" }))?.sample.status).toBe("queued");
});

test("a story-brain trial runs the candidate dry: the brief, the clips and the cards are the current recipe's, and the candidate lives only under trials/", async () => {
  await t.app.handle(command("trial", "story_brain claude model=cand-model every=1"));
  expect(t.messenger.texts().at(-1)).toMatch(
    /^Trial 1 started on story_brain: claude@1 model=cand-model long=test-model-long prompt=story-brain\.md#[0-9a-f]{12} against claude@1 model=test-model long=test-model-long prompt=story-brain\.md#[0-9a-f]{12}\. every job, every lane, up to \$5\.00\. \/trials shows the score\.$/,
  );
  scriptBrains(2);
  await t.app.handle(video());
  await t.app.drain();
  const sourceId = t.agent.requests[0]!.sourceId!;
  expect(t.agent.requests.map((r) => r.model)).toEqual(["test-model", "cand-model"]);

  // The real output is the current recipe's, in the database and in R2.
  const brief = await getBrief(t.db, sourceId);
  expect(brief.clips.map((c) => c.title_options[0])).toEqual([modelClip().title_options[0]]);
  expect((brief.ext.story_brain as { recipe: Recipe }).recipe.params.model).toBe("test-model");
  expect(JSON.stringify(await getJson(t.blobs, `briefs/${sourceId}.json`))).not.toContain(CANDIDATE_TITLE);
  expect(await t.db.select().from(clips)).toHaveLength(1);
  expect((await getUpload(t.db, sourceId)).status).toBe("cut");
  // The candidate's output is only under trials/.
  const holding = [...t.blobs.objects.entries()].filter(([, o]) => o.body.toString("utf8").includes(CANDIDATE_TITLE)).map(([k]) => k);
  expect(holding).toHaveLength(1);
  expect(holding[0]).toMatch(/^trials\/1\/[0-9A-Z]{26}\/candidate\.json$/);

  // The review cards carry only the real clip; the compare card is its own thing.
  expect(compareCards()).toHaveLength(1);
  await t.app.handle(command("rush", "1"));
  const clipCards = t.messenger.cards().filter((m) => !/which brief is better/.test(m.text));
  expect(clipCards).toHaveLength(1);
  expect(clipCards[0]!.text).not.toContain(CANDIDATE_TITLE);
  expect(clipCards[0]!.opts.buttons?.flat().map((b) => b.data.slice(0, 2))).not.toContain("c:");
  const [sample] = await samples();
  expect(sample?.status).toBe("shown");
  expect(sample?.candidateRecipe?.params.model).toBe("cand-model");
  expect(sample?.currentRecipe?.params.model).toBe("test-model");
});

test("the compare card is blind: A and B in the sample's random order, no recipe named, and the pick maps back through it", async () => {
  t.app.ctx.random = () => 0.9; // A is the candidate.
  await t.app.handle(command("trial", "story_brain claude model=cand-model every=1"));
  scriptBrains(2);
  await t.app.handle(video());
  await t.app.drain();
  const card = compareCards()[0]!;
  const [a, b] = card.text.split(/\nB\n/);
  expect(a).toContain(CANDIDATE_TITLE);
  expect(b).not.toContain(CANDIDATE_TITLE);
  for (const giveaway of ["cand-model", "test-model", "candidate", "current", "claude", "$"]) expect(card.text.toLowerCase()).not.toContain(giveaway.toLowerCase());
  expect(card.text.startsWith("Trial 1, #1: which brief is better? Judge blind.\n\nA\n1 clip, no long-form\n1. 12.4-21.1 s:")).toBe(true);
  const [sample] = await samples();
  expect(sample?.aIs).toBe("candidate");
  expect(card.opts.buttons).toEqual([
    [
      { text: "A better", data: `c:${sample!.gateId}:a` },
      { text: "B better", data: `c:${sample!.gateId}:b` },
    ],
    [
      { text: "Same", data: `c:${sample!.gateId}:s` },
      { text: "Neither", data: `c:${sample!.gateId}:n` },
    ],
  ]);

  await t.app.handle(button(`c:${sample!.gateId}:a`));
  expect(t.messenger.answers.at(-1)?.text).toBe("A better");
  const reveal = t.messenger.sent.at(-1)!;
  expect(reveal.text).toBe(
    "Trial 1, #1: you picked A. A was the candidate, B the current recipe. Score so far: candidate better 1, current better 0, same 0, neither 0. Reply with a note if you want one on it.",
  );
  expect(reveal.opts.forceReply).toBe(true);
  const [decided] = await samples();
  expect([decided?.status, decided?.pick, decided?.verdict]).toEqual(["decided", "a", "candidate"]);
  const [gate] = await t.db.select().from(gates).where(eq(gates.kind, "compare"));
  expect([gate?.status, gate?.decidedBy, gate?.decidedVia]).toEqual(["decided", "rye", "telegram"]);
  // A second tap changes nothing.
  await t.app.handle(button(`c:${sample!.gateId}:b`));
  expect(t.messenger.answers.at(-1)?.text).toBe("Already decided.");

  // A bare pick is kept in the memory, folded, so no lessons run reads it.
  const bare = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(bare.map((e) => [e.lane, e.kind, e.stage, e.target, e.foldedAt !== null])).toEqual([
    ["divine-union", "taste", "story", `trial:${sample!.id}`, true],
  ]);
  expect(await unfoldedTaste(t.db, "divine-union")).toEqual([]);

  // Rye's note on it is taste at the story brain's stage, for the lessons run, and names no recipe or model.
  await t.app.handle(text("the candidate picked the stronger window", 50, reveal.id));
  expect(t.messenger.texts().at(-1)).toBe("Got it. That goes into the lessons.");
  const taste = await unfoldedTaste(t.db, "divine-union");
  expect(taste.map((e) => [e.kind, e.stage, e.target])).toEqual([["taste", "story", `trial:${sample!.id}`]]);
  expect(taste[0]!.text).toBe("On a blind comparison of two briefs, Rye preferred the new one: the candidate picked the stronger window");
  for (const e of await t.db.select().from(feedbackEvents)) {
    for (const name of ["cand-model", "test-model", "claude@", "story-brain.md"]) expect(e.text).not.toContain(name);
  }
  const [noted] = await samples();
  expect(noted?.note).toBe("the candidate picked the stronger window");
  // The pick counts in the stage metrics as its own stage, apart from the clip cards.
  const metrics = await t.db.select().from(stageMetrics);
  expect(metrics.filter((m) => m.stage === "compare").map((m) => m.status)).toEqual(["decided"]);
  const lines = await stageStatLines(t.app.ctx, "divine-union");
  expect(lines.filter((l) => l.startsWith("Blind comparisons:"))).toEqual([expect.stringMatching(/^Blind comparisons: 1 pick, \d+ s to decide$/)]);
  expect(lines.some((l) => /^Compare/.test(l))).toBe(false);
});

test("a transcribe trial: the other side shows first when the draw says so, and Same and Neither count as such", async () => {
  t.app.ctx.random = () => 0.1; // A is the current recipe.
  const candidate = new FakeTranscriber(CANDIDATE_TRANSCRIPT);
  t.app.ctx.deps.makeTranscriber = (r) => (r.params.model === "nova-2" ? candidate : null);
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Trial 1 started on transcribe: deepgram@1 model=nova-2 fallback=none against deepgram@1 model=nova-3 fallback=none. every job, every lane, up to $5.00. /trials shows the score.",
  );
  scriptBrains(2);
  await upload(1);
  await upload(2);
  await t.app.drain();
  const cards = compareCards();
  expect(cards).toHaveLength(2);
  expect(cards[0]!.text).toBe(
    [
      "Trial 1, #1: which transcript is better? Judge blind.",
      "",
      "A",
      "2 speakers, 40 words, 0:30",
      ...AURA_TAX.utterances.map((u) => `S${u.speaker}: ${u.text}`),
      "",
      "B",
      "1 speaker, 12 words, 0:07",
      "S0: Welcome back to the field.",
      "S0: Today we talk about the aura tax.",
    ].join("\n"),
  );
  // The real transcripts are the current recipe's, and the candidate's key is its own.
  for (const row of await t.db.select().from(transcripts)) expect(row.speakers).toBe(2);
  expect(candidate.keys).toEqual((await samples()).map((s) => `trial:${s.id}:transcribe`));
  const [one, two] = await samples();
  await t.app.handle(button(`c:${one!.gateId}:s`));
  await t.app.handle(button(`c:${two!.gateId}:b`));
  expect((await samples()).map((s) => s.verdict)).toEqual(["same", "candidate"]);
  // Transcribe isn't a lesson stage: its picks and notes are kept, folded, and never reach a lessons run.
  await t.app.handle(text("B kept both speakers apart", 60, t.messenger.sent.at(-1)!.id));
  const events = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(events.map((e) => [e.stage, e.foldedAt !== null])).toEqual([
    ["transcribe", true],
    ["transcribe", true],
    ["transcribe", true],
  ]);
  expect(events[2]!.text).toBe("On a blind comparison of two transcripts, Rye preferred the new one: B kept both speakers apart");
  expect(await unfoldedTaste(t.db, "divine-union")).toEqual([]);
  await t.app.handle(command("trials"));
  expect(t.messenger.texts().at(-1)).toMatch(
    /^Trials:\n1\. transcribe, running since \w{3} \d{1,2}: deepgram@1 model=nova-2 fallback=none vs deepgram@1 model=nova-3 fallback=none\. every job, every lane\.\n {3}Score: candidate better 1, current better 0, same 1, neither 0\. Seen 2, sampled 2, waiting 0, failed 0\. \$0\.00 of \$5\.00\.\n\/trial stop 3 ends one/,
  );
});

test("the candidate's paid calls go through the ledger in the lane, tagged with the trial", async () => {
  t.app.ctx.deps.makeTranscriber = () => new FakeTranscriber(CANDIDATE_TRANSCRIPT);
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  t.agent.enqueue(success(realOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const rows = await t.db.select().from(spendLedger).where(isNotNull(spendLedger.trialId));
  expect(rows.map((r) => [r.kind, r.provider, r.laneId, r.trialId, r.note])).toEqual([
    ["reserve", "deepgram", "divine-union", 1, "transcription (trial 1)"],
    ["actual", "deepgram", "divine-union", 1, "transcription, 0.1 min"],
  ]);
  // The real call is untagged.
  const real = await t.db.select().from(spendLedger).where(sql`${spendLedger.trialId} IS NULL AND ${spendLedger.provider} = 'deepgram'`);
  expect(real.map((r) => r.kind)).toEqual(["reserve", "actual"]);
});

test("a trial stops itself at its cap, tells Rye once, and the real work goes on", async () => {
  const candidate = new FakeTranscriber(CANDIDATE_TRANSCRIPT);
  t.app.ctx.deps.makeTranscriber = () => candidate;
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1 cap=0"));
  t.agent.enqueue(success(realOutput()));
  await t.app.handle(video());
  await t.app.drain();
  expect(candidate.calls).toEqual([]);
  expect(t.messenger.texts()).toContain(
    "Trial 1 reached its $0.00 cap and stopped. Score: candidate better 0, current better 0, same 0, neither 0. /trial adopt 1 switches transcribe; otherwise nothing changes.",
  );
  const [trial] = await t.db.select().from(trials);
  expect([trial?.status, trial?.stopReason, trial?.decision]).toEqual(["stopped", "cap", null]);
  expect((await samples()).map((s) => s.status)).toEqual(["skipped"]);
  expect(await t.db.select().from(spendLedger).where(isNotNull(spendLedger.trialId))).toEqual([]);
  expect((await getUpload(t.db, t.agent.requests[0]!.sourceId!)).status).toBe("cut");
});

test("a candidate that fails is a line to Rye and a failed sample, never a failed upload", async () => {
  const broken = new FakeTranscriber(new Error("Deepgram 500: try later"));
  t.app.ctx.deps.makeTranscriber = () => broken;
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  t.agent.enqueue(success(realOutput()));
  await t.app.handle(video());
  await t.app.drain();
  expect(t.messenger.texts()).toContain("Trial 1's candidate failed on #1: Deepgram 500: try later. The real transcript is fine.");
  expect((await samples()).map((s) => s.status)).toEqual(["failed"]);
  expect((await getUpload(t.db, t.agent.requests[0]!.sourceId!)).status).toBe("cut");
  expect(compareCards()).toEqual([]);
});

test("/trial adopt switches the station's recipe on Rye's word; /trial stop keeps it", async () => {
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2"));
  await t.app.handle(command("trial", "stop 1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Stopped trial 1. Transcribe keeps deepgram@1 model=nova-3 fallback=none. Score: candidate better 0, current better 0, same 0, neither 0. /trial adopt 1 still switches it.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-3");
  expect((await t.db.select().from(trials))[0]?.decision).toBe("kept");

  await t.app.handle(command("trial", "transcribe deepgram model=nova-2"));
  // Nothing compared yet: Rye hears why, and anyway goes ahead on his word.
  await t.app.handle(command("trial", "adopt 2"));
  expect(t.messenger.texts().at(-1)).toBe("Not adopting trial 2: no comparison has been decided yet. /trial adopt 2 anyway switches transcribe regardless.");
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-3");
  await t.app.handle(command("trial", "adopt 2 anyway"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Transcribe now runs deepgram@1 model=nova-2 fallback=none (was deepgram@1 model=nova-3 fallback=none). Trial 2 is closed: candidate better 0, current better 0, same 0, neither 0.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-2");
  const [, second] = await t.db.select().from(trials).orderBy(asc(trials.id));
  expect([second?.status, second?.decision, second?.decidedBy]).toEqual(["stopped", "adopted", "rye"]);
  await t.app.handle(command("trial", "adopt 2"));
  expect(t.messenger.texts().at(-1)).toBe("Trial 2 was adopted already.");
  await t.app.handle(command("recipes"));
  expect(t.messenger.texts().at(-1)).toContain("\ntranscribe: deepgram@1 model=nova-2 fallback=none\n");
});

const WHISPER = { bin: "/usr/local/bin/whisper-cli", model: "/models/ggml-base.en.bin" };

test("adopting brings production-only settings back from config: a trial's fallback=none never goes live", async () => {
  await t.cleanup();
  t = await makeTestApp({ config: { whisper: WHISPER } });
  t.app.ctx.random = () => 0.1; // A is the current recipe, so B is the candidate.
  t.app.ctx.deps.makeTranscriber = (r) => (r.params.model === "nova-2" ? new FakeTranscriber(CANDIDATE_TRANSCRIPT) : null);
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  expect(t.messenger.texts().at(-1)).toContain("deepgram@1 model=nova-2 fallback=none against deepgram@1 model=nova-3 fallback=whisper");
  scriptBrains(1);
  await t.app.handle(video());
  await t.app.drain();
  const [sample] = await samples();
  await t.app.handle(button(`c:${sample!.gateId}:b`));
  await t.app.handle(command("trial", "adopt 1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Transcribe now runs deepgram@1 model=nova-2 fallback=whisper (was deepgram@1 model=nova-3 fallback=whisper). Trial 1 is closed: candidate better 1, current better 0, same 0, neither 0.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params).toEqual({ model: "nova-2", fallback: "whisper" });
  // The trial keeps the candidate as it was tried.
  expect((await t.db.select().from(trials))[0]?.candidateRecipe.params).toEqual({ model: "nova-2", fallback: "none" });
});

test("a typo'd model whose every run is refused can't be adopted by accident; anyway still can", async () => {
  t.app.ctx.deps.makeTranscriber = () => new FakeTranscriber(new TranscriptionRefused("Deepgram 400: No such model nova-3x", 400));
  await t.app.handle(command("trial", "transcribe deepgram model=nova-3x every=1"));
  scriptBrains(2);
  await upload(1);
  await upload(2);
  await t.app.drain();
  expect((await samples()).map((s) => s.status)).toEqual(["failed", "failed"]);
  await t.app.handle(command("trial", "adopt 1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Not adopting trial 1: no comparison has been decided yet; its candidate's latest run failed (Deepgram 400: No such model nova-3x). /trial adopt 1 anyway switches transcribe regardless.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-3");
  await t.app.handle(command("trial", "adopt 1 anyway"));
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-3x");
});

test("a candidate whose latest run failed isn't adopted, even with picks for it", async () => {
  const candidate = new FakeTranscriber(CANDIDATE_TRANSCRIPT);
  t.app.ctx.deps.makeTranscriber = () => candidate;
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  scriptBrains(2);
  await upload(1);
  await t.app.drain();
  const [first] = await samples();
  await t.app.handle(button(`c:${first!.gateId}:a`));
  candidate.result = new Error("Deepgram 503: overloaded");
  await upload(2);
  await t.app.drain();
  await t.app.handle(command("trial", "adopt 1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Not adopting trial 1: its candidate's latest run failed (Deepgram 503: overloaded). /trial adopt 1 anyway switches transcribe regardless.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-3");
});

test("a trial measured against a recipe the station no longer runs isn't adopted over a later adoption", async () => {
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2"));
  await t.app.handle(command("trial", "stop 1"));
  await t.app.handle(command("trial", "transcribe deepgram model=enhanced"));
  await t.app.handle(command("trial", "adopt 2 anyway"));
  await t.app.handle(command("trial", "adopt 1"));
  expect(t.messenger.texts().at(-1)).toBe(
    "Not adopting trial 1: no comparison has been decided yet; it was measured against deepgram@1 model=nova-3 fallback=none, but transcribe runs deepgram@1 model=enhanced fallback=none now. /trial adopt 1 anyway switches transcribe regardless.",
  );
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("enhanced");
  await t.app.handle(command("trial", "adopt 1 anyway"));
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-2");
});

test("a pick that lands while the card is still going out is never overwritten", async () => {
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2 every=1"));
  t.app.ctx.deps.makeTranscriber = () => new FakeTranscriber(CANDIDATE_TRANSCRIPT);
  const send = t.messenger.send.bind(t.messenger);
  t.messenger.send = async (body, opts) => {
    const id = await send(body, opts);
    // Rye taps A the instant the card arrives, before the trial job marks it shown.
    if (/which transcript is better/.test(body)) {
      const [s] = await samples();
      const gate = (await t.db.select().from(gates).where(eq(gates.id, s!.gateId!)))[0]!;
      await decideGate(t.db, gate.id, "a", null, "rye", "telegram", gate.version);
    }
    return id;
  };
  scriptBrains(1);
  await t.app.handle(video());
  await t.app.drain();
  const [s] = await samples();
  expect([s?.status, s?.pick]).toEqual(["decided", "a"]);
});

test("a trial waits when its call would take the lane, the Studio or the day past 80%, and the real work never does", async () => {
  // The day's Claude budget: the real run settles at $0.40; a $2 candidate cap would pass 80% of $2.90.
  // The real runs' own $2 caps still fit the ceiling ($0.80 + $2 of $2.90).
  await t.cleanup();
  t = await makeTestApp({ config: { dailyClaudeBudgetUsd: 2.9 } });
  await t.app.handle(command("trial", "story_brain claude model=cand-model every=1"));
  scriptBrains(2);
  await upload(1);
  await upload(2);
  await t.app.drain();
  expect(t.agent.requests.map((r) => r.model)).toEqual(["test-model", "test-model"]);
  for (const s of await samples()) expect(s.status).toBe("skipped");
  const notes = t.messenger.texts().filter((m) => m.startsWith("Trial 1 is waiting"));
  // Told once, whichever real runs came first.
  expect(notes).toEqual([
    expect.stringMatching(
      /^Trial 1 is waiting: the day's Claude budget would pass 80% \(\$0\.[48]0 of \$2\.90 spent, and the run needs up to \$2\.00\)\. The real work goes on; trials pick up again when there is room\.$/,
    ),
  ]);
  const ups = await t.db.select().from(transcripts);
  expect(ups).toHaveLength(2);
});

test("the ledger keeps a trial clear of the last 20% of a lane's budget and of the Studio cap", async () => {
  const deps = { db: t.db, timeZone: t.config.timezone, budgets: { lanes: { ...t.config.budgets.lanes, "regen-civics": 10 }, capUsd: 100 } };
  const trial = { id: 4, capUsd: 50 };
  await reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 6, key: "real-1" });
  const lane = reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 2.5, key: "trial-1", trial });
  await expect(lane).rejects.toBeInstanceOf(TrialHeadroom);
  await expect(lane).rejects.toThrow("Regen Civics's monthly budget would pass 80% ($6.00 of $10.00 spent, and the call needs about $2.50).");
  // Real work may still use the room.
  await reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 2.5, key: "real-2" });
  // Running costs aren't drawn from a lane's budget, but the Studio cap counts them.
  const cap = { ...deps, budgets: { ...deps.budgets, capUsd: 12 } };
  await expect(reserve(cap, { lane: "regen-civics", provider: "deepgram", estimateUsd: 1.5, key: "trial-2", trial })).rejects.toThrow(
    "The Studio's monthly cap would pass 80% ($8.50 of $12.00 spent, and the call needs about $1.50).",
  );
  expect(await t.db.select().from(spendLedger).where(isNotNull(spendLedger.trialId))).toEqual([]);
});

test("/trial refuses what it can't run", async () => {
  const asks = [
    "",
    "cut ffmpeg",
    "transcribe deepgram model=nova-3",
    "transcribe deepgram speed=2",
    "transcribe whisper",
    "transcribe sonix",
    "story_brain claude prompt=missing.md",
    "story_brain claude prompt=../secrets.md",
    "story_brain claude model=cand-model every=0",
    "story_brain claude model=cand-model lane=mars",
    "stop",
    "adopt 9",
  ];
  for (const a of asks) await t.app.handle(command("trial", a));
  const said = t.messenger.texts();
  expect(said[0]).toMatch(/^Usage: \/trial <station> <recipe>/);
  expect(said.slice(1)).toEqual([
    "Trials run on transcribe and story_brain for now.",
    "That's the recipe transcribe runs now: deepgram@1 model=nova-3 fallback=none.",
    "Deepgram takes model=, not speed.",
    "Whisper isn't set up: WHISPER_BIN and WHISPER_MODEL need setting in Railway first.",
    "Transcribe trials take deepgram (with model=) or whisper.",
    "There's no prompts/missing.md.",
    "../secrets.md isn't a prompt file. Name a .md file in prompts/.",
    "every= takes a whole number from 1 to 100: 1 in that many jobs.",
    "No lane mars.",
    "Which one? /trial stop 3",
    "No trial 9.",
  ]);
  await t.app.handle(command("trial", "story_brain claude model=cand-model"));
  await t.app.handle(command("trial", "brain claude model=other-model"));
  expect(t.messenger.texts().at(-1)).toBe("Story brain already has trial 1 running. /trial stop 1 first.");
  expect(await t.db.select().from(trials)).toHaveLength(1);
});

test("/recipes lists every station and what it runs, and the trial on it", async () => {
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2"));
  await t.app.handle(command("recipes"));
  const lines = t.messenger.texts().at(-1)!.split("\n");
  expect(lines[0]).toBe("Stations and their recipes:");
  expect(lines.slice(1, 7).map((l) => l.replace(/#[0-9a-f]{12}/, "#hash"))).toEqual([
    "capture: telegram@1 big_files=false drive=true",
    "transcribe: deepgram@1 model=nova-3 fallback=none (trial 1 running)",
    "story_brain: claude@1 model=test-model long=test-model-long prompt=story-brain.md#hash",
    "cut: ffmpeg@1",
    "review: telegram-cards@1",
    "lessons: claude@1 model=test-model prompt=lessons.md#hash",
  ]);
  // WP 1.3's media stations, built.
  expect(lines[7]).toBe("normalize: ffmpeg@1 flac_rate=48000 fps=30 mezz_short_edge=1080 proxy_crf=28 proxy_short_edge=540 stills=12");
  expect(lines[8]).toBe("sync: gcc-phat@1 late_window=true min_confidence=15 rate=8000 search_sec=30 window_sec=60");
  expect(lines[9]).toMatch(/^enhance: tiers@1 max_clipping=0\.002 .* presets=v1 still_bad_snr_db=12$/);
  expect(lines[10]).toMatch(/^enhance_picture: ffmpeg@1 crf=16 .* max_exposure_stops=0\.7 .* wb_strength=0\.5$/);
  // WP 1.4: mining and the Director, built.
  expect(lines[11]?.replace(/#[0-9a-f]{12}/, "#hash")).toBe("mine: claude@1 model=test-model judge=mine-judge.md select=mine-select.md prompt=mine-chunk.md#hash");
  expect(lines[12]?.replace(/#[0-9a-f]{12}/, "#hash")).toBe("direct: claude@1 model=test-model long=test-model-long check=check@1 revise=direct-revise.md prompt=direct.md#hash");
  // WP 1.8: QC's thresholds and the critic, built.
  expect(lines[13]).toBe("qc: ffmpeg@1 av_ms=40 black_sec=0.5 face_fps=2 freeze_sec=3 loudness_lu=1 true_peak_db=-1");
  expect(lines[14]?.replace(/#[0-9a-f]{12}/, "#hash")).toBe("critic: claude@1 model=test-model fix_rounds=2 prompt=critic.md#hash");
  // WP 1.5: the graphics layer and the render, built.
  expect(lines[15]).toBe("graphics: hyperframes@1 browser=chrome-headless-shell@152.0.7977.30 hyperframes=0.8.160 window_merge_sec=2 workers=2");
  // WP 1.6b: packaging, built.
  expect(lines[16]?.replace(/#[0-9a-f]{12}/, "#hash")).toBe("package: claude@1 model=test-model covers=hyperframes prompt=package.md#hash");
  expect(lines[17]).toBe("render: ffmpeg@1 audio_kbps=192 crf=18 grain_seed=1111 level_lufs=-20 preset=medium proxy_crf=26 proxy_long_edge=1280 threads=8");
  // The Blender station, built.
  expect(lines[18]?.replace(/#[0-9a-f]{12}/, "#hash")).toBe(
    "blender: blender@1 model=test-blender-model blender=4.5.16 cap_usd=3 engine=cycles gpu=l40s kit=1 samples=96 prompt=blender-scene.md#hash",
  );
  expect(lines[19]).toBe(
    "Not built yet: voice (voice), music (music, sfx), broll (general, wide), generate (cheap, general, performance, wide, transform, stills), publish.",
  );
  expect(lines[20]).toBe("/trial <station> <recipe> tries a new one in shadow.");
});

test("trials are Rye's: a partner's /trial, /trials and /recipes are turned away and change nothing", async () => {
  const partner = { chatId: 555, name: "Sam" };
  await t.app.handle(command("trial", "transcribe deepgram model=nova-2", null, partner));
  await t.app.handle(command("trials", "", null, partner));
  await t.app.handle(command("recipes", "", null, partner));
  await t.app.handle(command("trial", "adopt 1", null, partner));
  expect(t.messenger.sentTo.map((m) => m.text)).toEqual(Array(4).fill("Commands are Rye's. Send video, voice notes, audio, or text."));
  expect(t.messenger.sent).toEqual([]);
  expect(await t.db.select().from(trials)).toEqual([]);
});

test("the ledger holds a trial to its own cap, over its whole life, counting settled calls at their actuals", async () => {
  const deps = { db: t.db, timeZone: t.config.timezone, budgets: t.config.budgets };
  const trial = { id: 9, capUsd: 1 };
  const first = await reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 0.6, key: "k1", trial });
  await settle(t.db, first.key, 0.5);
  expect(await trialSpendUsd(t.db, 9)).toBe(0.5);
  const over = reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 0.6, key: "k2", trial });
  await expect(over).rejects.toBeInstanceOf(TrialCapReached);
  await expect(over).rejects.toThrow("Trial 9 reached its $1.00 cap: $0.50 spent, and this call needs about $0.60.");
  // Another trial, or untagged work, is not held to it.
  await reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 0.6, key: "k3", trial: { id: 10, capUsd: 1 } });
  await reserve(deps, { lane: "regen-civics", provider: "fal", estimateUsd: 0.6, key: "k4" });
  const tagged = await t.db.select().from(spendLedger).where(eq(spendLedger.trialId, 9));
  expect(tagged.map((r) => [r.kind, r.note])).toEqual([
    ["reserve", "call (trial 9)"],
    ["actual", "call (trial 9)"],
  ]);
});

test("/trials with none says how to start one", async () => {
  await t.app.handle(command("trials"));
  expect(t.messenger.texts()).toEqual(["No trials yet. /trial transcribe whisper starts one; /recipes shows what runs now."]);
});

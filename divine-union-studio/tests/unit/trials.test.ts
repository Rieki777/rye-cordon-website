// WP 0.8: shadow trials. A candidate recipe runs beside the current one on a
// sample of real jobs; Rye compares the two blind; only his word adopts it.
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { clips, feedbackEvents, gates, spendLedger, stageMetrics, trialSamples, trials, transcripts } from "../../shared/db/schema.ts";
import { TrialCapReached, reserve, settle, trialSpendUsd } from "../../shared/ledger.ts";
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
  const seeds = await startTrial(t.db, { station: "transcribe", current, candidate, lane: "seeds", sampleEvery: 1, capUsd: 5 });
  if (!seeds.ok) throw new Error("no trial");
  expect(await sampleFor(t.db, seeds.trial.id, { subject: "s9", lane: "divine-union" })).toBeNull();
  expect((await sampleFor(t.db, seeds.trial.id, { subject: "s9", lane: "seeds" }))?.sample.status).toBe("queued");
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

  // The decision is a feedback event at the station's stage, so the memory learns from it; the note adds another.
  await t.app.handle(text("the candidate picked the stronger window", 50, reveal.id));
  expect(t.messenger.texts().at(-1)).toBe("Got it. That goes into the lessons.");
  const events = await t.db.select().from(feedbackEvents).orderBy(asc(feedbackEvents.id));
  expect(events.map((e) => [e.lane, e.kind, e.stage, e.target])).toEqual([
    ["divine-union", "taste", "story", `trial:${sample!.id}`],
    ["divine-union", "taste", "story", `trial:${sample!.id}`],
  ]);
  expect(events[0]!.text).toMatch(
    /^Blind comparison, trial 1 \(story brain\): Rye preferred the candidate, claude@1 model=cand-model long=test-model-long prompt=story-brain\.md#[0-9a-f]{12}, over the current recipe, claude@1 model=test-model long=test-model-long prompt=story-brain\.md#[0-9a-f]{12}\.$/,
  );
  expect(events[1]!.text).toContain("the candidate picked the stronger window");
  const [noted] = await samples();
  expect(noted?.note).toBe("the candidate picked the stronger window");
  // Compare gates stay out of the clip numbers.
  const metrics = await t.db.select().from(stageMetrics);
  expect(metrics.filter((m) => m.stage === "compare")).toEqual([]);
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
  await t.app.handle(command("trial", "adopt 2"));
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
  expect(lines[7]).toBe(
    "Not built yet: enhance (enhance, isolate), direct, graphics (stills), voice (voice), music (music, sfx), broll (general, wide), generate (cheap, general, performance, wide, transform, stills), package, publish.",
  );
  expect(lines[8]).toBe("/trial <station> <recipe> tries a new one in shadow.");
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
  const first = await reserve(deps, { lane: "seeds", provider: "fal", estimateUsd: 0.6, key: "k1", trial });
  await settle(t.db, first.key, 0.5);
  expect(await trialSpendUsd(t.db, 9)).toBe(0.5);
  const over = reserve(deps, { lane: "seeds", provider: "fal", estimateUsd: 0.6, key: "k2", trial });
  await expect(over).rejects.toBeInstanceOf(TrialCapReached);
  await expect(over).rejects.toThrow("Trial 9 reached its $1.00 cap: $0.50 spent, and this call needs about $0.60.");
  // Another trial, or untagged work, is not held to it.
  await reserve(deps, { lane: "seeds", provider: "fal", estimateUsd: 0.6, key: "k3", trial: { id: 10, capUsd: 1 } });
  await reserve(deps, { lane: "seeds", provider: "fal", estimateUsd: 0.6, key: "k4" });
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

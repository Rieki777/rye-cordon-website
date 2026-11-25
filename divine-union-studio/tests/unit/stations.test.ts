// WP 0.8: the station registry. Every station has a recipe; every run
// records the recipe it ran with; an adopted recipe is what the next run uses.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { getJson } from "../../shared/blob.ts";
import { REPO_PROMPTS_DIR } from "../../shared/config.ts";
import { jobs } from "../../shared/db/schema.ts";
import { getBrief } from "../../shared/repo.ts";
import {
  STATIONS,
  STATION_IDS,
  adoptRecipe,
  currentRecipe,
  defaultRecipe,
  fingerprint,
  parseStation,
  promptHash,
  recipeRef,
  resolveRecipe,
  sameRecipe,
  type Recipe,
} from "../../shared/stations.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { AURA_TAX } from "../helpers/builders.ts";
import { testConfig } from "../helpers/config.ts";
import { modelOutput } from "../helpers/builders.ts";
import { video } from "../helpers/events.ts";
import { success } from "../helpers/fake-agent.ts";
import { FakeTranscriber } from "../helpers/fake-transcriber.ts";

let t: TestApp | null = null;
afterEach(async () => {
  await t?.cleanup();
  t = null;
});

test("every station has a stable id; the built ones have a real recipe, the rest name the routes they will use", () => {
  expect(STATION_IDS).toEqual([
    "capture",
    "transcribe",
    "story_brain",
    "cut",
    "review",
    "lessons",
    // WP 1.3
    "normalize",
    "sync",
    "enhance",
    "enhance_picture",
    "mine",
    "direct",
    // M1 1.8
    "qc",
    "critic",
    "graphics",
    "voice",
    "music",
    "broll",
    "generate",
    "package",
    "publish",
    // WP 1.5
    "render",
    // The Blender station
    "blender",
  ]);
  const config = testConfig();
  expect(defaultRecipe(config, "transcribe")).toEqual({
    station: "transcribe",
    impl: "deepgram",
    version: 1,
    routes: ["deepgram"],
    prompt: null,
    params: { model: "nova-3", fallback: "none" },
  });
  expect(defaultRecipe(testConfig({ whisper: { bin: "/usr/bin/whisper", model: "/models/ggml-base.bin" } }), "transcribe").params.fallback).toBe("whisper");
  expect(defaultRecipe(config, "story_brain")).toEqual({
    station: "story_brain",
    impl: "claude",
    version: 1,
    routes: ["anthropic"],
    prompt: { file: "story-brain.md", hash: "" },
    params: { model: "test-model", long: "test-model-long" },
  });
  // WP 1.3: the voice tiers call Auphonic, the isolator and Modal; their feedback lands at the enhance stage.
  expect(defaultRecipe(config, "enhance")).toMatchObject({ impl: "tiers", version: 1, routes: ["enhance", "isolate", "gpu"] });
  expect(STATIONS.enhance).toMatchObject({ built: true, stage: "enhance" });
  expect(defaultRecipe(config, "normalize")).toMatchObject({ impl: "ffmpeg", params: { proxy_short_edge: 540, fps: 30 } });
  expect(defaultRecipe(config, "sync")).toMatchObject({ impl: "gcc-phat", params: { min_confidence: 15 } });
  expect(defaultRecipe(config, "enhance_picture").params).toMatchObject({ max_exposure_stops: 0.7, max_match_gain: 1.25 });
  // M1 1.4: mining and the Director are built, each with its Claude recipe.
  expect(defaultRecipe(config, "mine")).toEqual({
    station: "mine",
    impl: "claude",
    version: 1,
    routes: ["anthropic"],
    prompt: { file: "mine-chunk.md", hash: "" },
    params: { model: "test-model", judge: "mine-judge.md", select: "mine-select.md" },
  });
  expect(defaultRecipe(config, "direct")).toMatchObject({ impl: "claude", prompt: { file: "direct.md" }, params: { model: "test-model", long: "test-model-long", check: "check@1", revise: "direct-revise.md" } });
  expect(STATIONS.direct.built).toBe(true);
  // M1 1.6b: packaging is built, a Claude run on package.md that learns at the package stage.
  expect(defaultRecipe(config, "package")).toMatchObject({ impl: "claude", routes: ["anthropic"], prompt: { file: "package.md" }, params: { model: "test-model", covers: "hyperframes" } });
  expect(STATIONS.package).toMatchObject({ built: true, stage: "package" });
  // Mining learns moment choice; the Director learns editing.
  expect(STATIONS.mine.stage).toBe("story");
  expect(STATIONS.direct.stage).toBe("edit");
  // WP 1.5: render and its HyperFrames layer are built; their recipes are in every render's content address.
  expect(defaultRecipe(config, "render")).toMatchObject({ impl: "ffmpeg", version: 1, params: { crf: 18, grain_seed: 1111 } });
  expect(defaultRecipe(config, "graphics")).toMatchObject({ impl: "hyperframes", params: { hyperframes: "0.8.160", workers: 2 } });
  expect(STATIONS.graphics.built).toBe(true);
  expect(STATIONS.render).toMatchObject({ built: true, stage: "edit" });
  // The story brain's verdicts land where its runs load lessons from.
  expect(STATIONS.story_brain.stage).toBe("story");
  expect(STATIONS.transcribe.stage).toBe("transcribe");
});

test("the prompt's version is a hash of the file as it is when the recipe is resolved", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "prompts-"));
  try {
    await writeFile(path.join(dir, "story-brain.md"), "You are the head writer.");
    const r = defaultRecipe(testConfig(), "story_brain");
    const first = await resolveRecipe({ promptsDir: dir }, r);
    expect(first.prompt?.hash).toMatch(/^[0-9a-f]{12}$/);
    expect(first.prompt?.hash).toBe(await promptHash(dir, "story-brain.md"));
    await writeFile(path.join(dir, "story-brain.md"), "You are the head writer. Be brief.");
    const second = await resolveRecipe({ promptsDir: dir }, r);
    expect(second.prompt?.hash).not.toBe(first.prompt?.hash);
    expect(sameRecipe(first, second)).toBe(false);
    await expect(promptHash(dir, "../secrets.md")).rejects.toThrow("Not a prompt file");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a recipe reads as one line, and its fingerprint ignores key order", () => {
  const r: Recipe = { station: "story_brain", impl: "claude", version: 1, routes: ["anthropic"], prompt: { file: "story-brain.md", hash: "ab12cd34ef56" }, params: { model: "m", long: "l" } };
  expect(recipeRef(r)).toBe("claude@1 model=m long=l prompt=story-brain.md#ab12cd34ef56");
  const shuffled = { params: { long: "l", model: "m" }, prompt: r.prompt, routes: r.routes, version: 1, impl: "claude", station: "story_brain" } as Recipe;
  expect(fingerprint(shuffled)).toBe(fingerprint(r));
  expect(fingerprint({ ...r, version: 2 })).not.toBe(fingerprint(r));
  expect(["story_brain", "story-brain", "Brain", "storybrain", "transcribe", "b-roll", "nope"].map(parseStation)).toEqual([
    "story_brain",
    "story_brain",
    "story_brain",
    "story_brain",
    "transcribe",
    "broll",
    null,
  ]);
});

test("each run records the recipe it ran with: on its job row, and in the brief", async () => {
  t = await makeTestApp();
  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  const sourceId = t.agent.requests[0]!.sourceId!;
  const [transcribeJob] = await t.db.select().from(jobs).where(eq(jobs.kind, "transcribe"));
  expect(transcribeJob?.recipe).toEqual(defaultRecipe(t.config, "transcribe"));
  const hash = await promptHash(REPO_PROMPTS_DIR, "story-brain.md");
  const brainRecipe = { ...defaultRecipe(t.config, "story_brain"), prompt: { file: "story-brain.md", hash } };
  const [brainJob] = await t.db.select().from(jobs).where(eq(jobs.kind, "story_brain"));
  expect(brainJob?.recipe).toEqual(brainRecipe);
  // The contract: ext.story_brain, in the stored brief and the one in R2.
  expect((await getBrief(t.db, sourceId)).ext.story_brain).toEqual({ recipe: brainRecipe });
  expect(((await getJson(t.blobs, `briefs/${sourceId}.json`)) as { ext: Record<string, unknown> }).ext.story_brain).toEqual({ recipe: brainRecipe });
});

test("an adopted recipe is what the station runs next", async () => {
  t = await makeTestApp();
  const story: Recipe = { ...defaultRecipe(t.config, "story_brain"), params: { model: "adopted-model", long: "adopted-long" }, prompt: { file: "sort.md", hash: "" } };
  await adoptRecipe(t.db, story, null, "rye");
  const nova2: Recipe = { ...defaultRecipe(t.config, "transcribe"), params: { model: "nova-2", fallback: "none" } };
  await adoptRecipe(t.db, nova2, null, "rye");
  const adoptedTranscriber = new FakeTranscriber(AURA_TAX);
  const built: Recipe[] = [];
  t.app.ctx.deps.makeTranscriber = (r) => (built.push(r), adoptedTranscriber);
  expect((await currentRecipe(t.db, t.config, "transcribe")).params.model).toBe("nova-2");

  t.agent.enqueue(success(modelOutput()));
  await t.app.handle(video());
  await t.app.drain();
  // The adopted transcriber ran, not the default one.
  expect(built).toEqual([nova2]);
  expect([adoptedTranscriber.calls.length, t.transcriber.calls.length]).toEqual([1, 0]);
  const req = t.agent.requests[0]!;
  expect(req.model).toBe("adopted-model");
  const sortPrompt = await readFile(path.join(REPO_PROMPTS_DIR, "sort.md"), "utf8");
  expect(req.systemPrompt.slice(0, 40)).toBe(sortPrompt.slice(0, 40));
  const [brainJob] = await t.db.select().from(jobs).where(eq(jobs.kind, "story_brain"));
  expect(brainJob?.recipe?.params).toEqual({ model: "adopted-model", long: "adopted-long" });
  expect(brainJob?.recipe?.prompt).toEqual({ file: "sort.md", hash: await promptHash(REPO_PROMPTS_DIR, "sort.md") });
});

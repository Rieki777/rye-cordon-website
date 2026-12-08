// The station registry (WP 0.8, docs/plans/wp-0.8-stations.md): every
// station's stable id, and the recipe it runs. A recipe names the
// implementation and its code version, the provider routes it calls, the
// prompt file and the hash of what is in it, and the key settings. Every run
// records the recipe it ran with (jobs.recipe, and brief.ext.story_brain for
// the story brain), so any output traces to exactly what made it.
//
// A station runs its default recipe (from config) until Rye adopts another
// with /trial adopt; that one lives in station_recipes.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { Config } from "./config.ts";
import type { Conn } from "./db/client.ts";
import { stationRecipes } from "./db/schema.ts";

export const STATION_IDS = [
  "capture",
  "transcribe",
  "story_brain",
  "cut",
  "review",
  "lessons",
  // M1 1.3: normalize and sync run on every order source; enhance is the voice, enhance_picture the picture.
  "normalize",
  "sync",
  "enhance",
  "enhance_picture",
  // M1 1.4: mining, per order and lane.
  "mine",
  "direct",
  // M1 1.8: technical QC on every render, and the vision critic on each master.
  "qc",
  "critic",
  "graphics",
  "voice",
  "music",
  "broll",
  "generate",
  "package",
  "publish",
  // M1 1.5: render assembles, grades, mixes and encodes; graphics (above) is its HyperFrames layer.
  "render",
  // The Blender station (stations/19-blender): procedural 3D inserts on Modal.
  "blender",
] as const;
export type StationId = (typeof STATION_IDS)[number];

export type ParamValue = string | number | boolean | null;

export type Recipe = {
  station: StationId;
  /** The implementation: "deepgram", "whisper", "claude", "ffmpeg". */
  impl: string;
  /** The implementation's code version. Bumped when its code changes what it makes. */
  version: number;
  /** The provider routes (shared/providers/routes.ts) or providers it calls. */
  routes: string[];
  /** The prompt file in prompts/ and the first 12 hex of its SHA-256 when the recipe was resolved. */
  prompt: { file: string; hash: string } | null;
  /** The key settings: models, the fallback. */
  params: Record<string, ParamValue>;
};

export type StationInfo = {
  id: StationId;
  /** How Rye reads it. */
  label: string;
  /**
   * The stage its feedback events carry, so the memory engine files Rye's
   * compare verdicts where that station's runs load lessons from.
   */
  stage: string;
  built: boolean;
  /** What it makes, as Rye reads it: "transcript", "brief". */
  noun: string;
};

export const STATIONS: Record<StationId, StationInfo> = {
  capture: { id: "capture", label: "Capture", stage: "capture", built: true, noun: "upload" },
  transcribe: { id: "transcribe", label: "Transcribe", stage: "transcribe", built: true, noun: "transcript" },
  story_brain: { id: "story_brain", label: "Story brain", stage: "story", built: true, noun: "brief" },
  cut: { id: "cut", label: "Cut", stage: "edit", built: true, noun: "cut" },
  review: { id: "review", label: "Review", stage: "review", built: true, noun: "card" },
  lessons: { id: "lessons", label: "Lessons", stage: "lessons", built: true, noun: "lesson set" },
  normalize: { id: "normalize", label: "Normalize", stage: "enhance", built: true, noun: "proxy" },
  sync: { id: "sync", label: "Sync", stage: "enhance", built: true, noun: "sync" },
  enhance: { id: "enhance", label: "Enhance voice", stage: "enhance", built: true, noun: "cleaned voice" },
  enhance_picture: { id: "enhance_picture", label: "Enhance picture", stage: "enhance", built: true, noun: "cleaned picture" },
  // M1 1.4: mining learns moment choice (stage story); the Director learns editing (stage edit), where its runs load lessons from.
  mine: { id: "mine", label: "Mine", stage: "story", built: true, noun: "moment set" },
  direct: { id: "direct", label: "Direct", stage: "edit", built: true, noun: "edit list" },
  // M1 1.8: QC measures; the critic learns from Rye's calls on the pieces it judged (stage critic).
  qc: { id: "qc", label: "QC", stage: "critic", built: true, noun: "QC report" },
  critic: { id: "critic", label: "Critic", stage: "critic", built: true, noun: "critique" },
  graphics: { id: "graphics", label: "Graphics", stage: "graphics", built: true, noun: "graphics layer" },
  voice: { id: "voice", label: "Voice", stage: "voice", built: false, noun: "voiceover" },
  music: { id: "music", label: "Music", stage: "music", built: false, noun: "cue" },
  broll: { id: "broll", label: "B-roll", stage: "broll", built: false, noun: "B-roll pick" },
  generate: { id: "generate", label: "Generate", stage: "generate", built: false, noun: "shot" },
  // M1 1.6b: built. Its notes are about titles and captions (stage package).
  package: { id: "package", label: "Package", stage: "package", built: true, noun: "package" },
  publish: { id: "publish", label: "Publish", stage: "publish", built: false, noun: "post plan" },
  // M1 1.5: a render's notes are about the edit.
  render: { id: "render", label: "Render", stage: "edit", built: true, noun: "render" },
  blender: { id: "blender", label: "Blender", stage: "generate", built: true, noun: "3D insert" },
};

export const isStationId = (s: string): s is StationId => (STATION_IDS as readonly string[]).includes(s);

/** "story_brain", "story-brain", "storybrain", "brain": the station Rye means, or null. */
export function parseStation(arg: string): StationId | null {
  const s = arg.trim().toLowerCase().replace(/-/g, "_");
  if (isStationId(s)) return s;
  if (s === "storybrain" || s === "brain") return "story_brain";
  if (s === "b_roll") return "broll";
  return null;
}

/** The code version of each implementation. Bump one when its code changes what it makes. */
export const IMPL_VERSION: Record<string, number> = {
  telegram: 1,
  deepgram: 1,
  whisper: 1,
  claude: 1,
  ffmpeg: 1,
  "telegram-cards": 1,
  // M1 1.3
  "gcc-phat": 1,
  tiers: 1,
  // M1 1.5
  hyperframes: 1,
  blender: 1,
};

/** The routes a station not built yet will call, from shared/providers/routes.ts. */
const PLANNED_ROUTES: Partial<Record<StationId, string[]>> = {
  graphics: ["stills"],
  voice: ["voice"],
  music: ["music", "sfx"],
  broll: ["general", "wide"],
  generate: ["cheap", "general", "performance", "wide", "transform", "stills"],
};

const recipe = (station: StationId, impl: string, routes: string[], params: Record<string, ParamValue>, promptFile?: string): Recipe => ({
  station,
  impl,
  version: IMPL_VERSION[impl] ?? 1,
  routes,
  prompt: promptFile ? { file: promptFile, hash: "" } : null,
  params,
});

/** The recipe a station runs when Rye hasn't adopted another. The prompt hash is filled in by resolveRecipe. */
export function defaultRecipe(config: Config, station: StationId): Recipe {
  switch (station) {
    case "capture":
      return recipe(station, "telegram", [], { drive: config.drive !== null, big_files: config.telegram.localServer !== null });
    case "transcribe":
      return recipe(station, "deepgram", ["deepgram"], { model: config.deepgram.model, fallback: config.whisper ? "whisper" : "none" });
    case "story_brain":
      return recipe(station, "claude", ["anthropic"], { model: config.storyBrain.model, long: config.storyBrain.modelLong }, "story-brain.md");
    case "cut":
      return recipe(station, "ffmpeg", [], {});
    case "review":
      return recipe(station, "telegram-cards", [], {});
    case "lessons":
      return recipe(station, "claude", ["anthropic"], { model: config.storyBrain.model }, "lessons.md");
    // M1 1.3: the media stations' defaults; stations/13-enhance/recipes.ts reads them.
    case "normalize":
    case "sync":
    case "enhance":
    case "enhance_picture":
      return MEDIA_DEFAULTS[station];
    case "mine":
      return recipe(station, "claude", ["anthropic"], { model: config.models.miner, judge: "mine-judge.md", select: "mine-select.md" }, "mine-chunk.md");
    case "direct":
      return recipe(station, "claude", ["anthropic"], { model: config.models.director, long: config.storyBrain.modelLong, check: "check@1", revise: "direct-revise.md" }, "direct.md");
    // M1 1.5: render and its graphics layer; stations/14-render/recipe.ts reads them.
    case "render":
    case "graphics":
      return RENDER_DEFAULTS[station];
    // M1 1.8: the thresholds QC holds a render to (stations/15-qc/technical.ts), and the critic's run.
    case "qc":
      return recipe(station, "ffmpeg", [], { loudness_lu: 1, true_peak_db: -1, black_sec: 0.5, freeze_sec: 3, av_ms: 40, face_fps: 2 });
    case "critic":
      return recipe(station, "claude", ["anthropic"], { model: config.models.critic, fix_rounds: 2 }, "critic.md");
    // M1 1.6b: package. The copy run's prompt and model; covers render from the lane's templates.
    case "package":
      return recipe(station, "claude", ["anthropic"], { model: config.models.packager, covers: "hyperframes" }, "package.md");
    case "blender":
      return recipe(station, "blender", ["anthropic", "blender"], { model: config.blender.model, blender: "4.5.16", engine: "cycles", gpu: "l40s", kit: 1, samples: 96, cap_usd: config.blender.jobCapUsd }, "blender-scene.md");
    default:
      return { station, impl: "none", version: 0, routes: PLANNED_ROUTES[station] ?? [], prompt: null, params: {} };
  }
}

/**
 * M1 1.3: the media stations' default recipes, with no config in them, so
 * the media jobs can resolve a recipe from the database alone
 * (mediaRecipe in stations/13-enhance/recipes.ts). The voice presets per lane
 * live in code; a `<lane>.<field>` param overrides one (the bake-off's picks).
 */
export const MEDIA_DEFAULTS: Record<"normalize" | "sync" | "enhance" | "enhance_picture", Recipe> = {
  normalize: recipe("normalize", "ffmpeg", [], { proxy_short_edge: 540, fps: 30, proxy_crf: 28, stills: 12, flac_rate: 48_000, mezz_short_edge: 1080 }),
  sync: recipe("sync", "gcc-phat", [], { rate: 8000, window_sec: 60, min_confidence: 15, search_sec: 30, late_window: true }),
  enhance: recipe("enhance", "tiers", ["enhance", "isolate", "gpu"], {
    presets: "v1",
    pad_sec: 2,
    min_snr_db: 18,
    max_wind: 0.35,
    max_reverb: 0.04,
    max_clipping: 0.002,
    music_likely: 0.5,
    still_bad_snr_db: 12,
  }),
  enhance_picture: recipe("enhance_picture", "ffmpeg", [], {
    wb_strength: 0.5,
    normalize: "smoothing=30:independence=0:strength=0.4",
    max_exposure_stops: 0.7,
    exposure_target: 0.45,
    match_strength: 0.7,
    match_flag_delta: 0.08,
    max_match_gain: 1.25,
    max_stabilize_crop: 0.1,
    taste_exposure_stops: 0.3,
    taste_wb_shift: 0.06,
    crf: 16,
    max_long_edge: 3840,
    fps: 30,
  }),
};

/**
 * M1 1.5: the render station's default recipes, with no config in them, so
 * the render jobs resolve a recipe from the database alone. Every value
 * here is in each render's content address (renders.recipe_hash).
 */
export const RENDER_DEFAULTS: Record<"render" | "graphics", Recipe> = {
  render: recipe("render", "ffmpeg", [], {
    preset: "medium",
    crf: 18,
    threads: 8,
    audio_kbps: 192,
    level_lufs: -20,
    grain_seed: 1111,
    proxy_long_edge: 1280,
    proxy_crf: 26,
  }),
  graphics: recipe("graphics", "hyperframes", [], {
    hyperframes: "0.8.160",
    browser: "chrome-headless-shell@152.0.7977.30",
    workers: 2,
    window_merge_sec: 2,
  }),
};

/** A prompt file's name as /trial takes it: a plain .md file in prompts/, never a path. */
export const isPromptFile = (file: string): boolean => /^[a-z0-9][a-z0-9._-]*\.md$/i.test(file) && !file.includes("..");

/** The first 12 hex of the SHA-256 of a prompt file: the prompt's version. */
export async function promptHash(promptsDir: string, file: string): Promise<string> {
  if (!isPromptFile(file)) throw new Error(`Not a prompt file: ${file}`);
  const body = await readFile(path.join(promptsDir, file));
  return createHash("sha256").update(body).digest("hex").slice(0, 12);
}

/** The recipe with its prompt's hash as the file is now, so a run records the prompt it really used. */
export async function resolveRecipe(config: Pick<Config, "promptsDir">, r: Recipe): Promise<Recipe> {
  if (!r.prompt) return r;
  return { ...r, prompt: { file: r.prompt.file, hash: await promptHash(config.promptsDir, r.prompt.file) } };
}

/** The recipe the station runs now: the one Rye adopted, or its default, resolved. */
export async function currentRecipe(db: Conn, config: Config, station: StationId): Promise<Recipe> {
  const [row] = await db.select().from(stationRecipes).where(eq(stationRecipes.station, station));
  return resolveRecipe(config, row?.recipe ?? defaultRecipe(config, station));
}

/** /trial adopt: the station runs this recipe from now on. */
export async function adoptRecipe(db: Conn, r: Recipe, trialId: number | null, by: string): Promise<void> {
  const set = { recipe: r, trialId, adoptedBy: by };
  await db
    .insert(stationRecipes)
    .values({ station: r.station, ...set })
    .onDuplicateKeyUpdate({ set });
}

const value = (v: ParamValue): string => (v === null ? "none" : String(v));

/** The settings in a fixed order (a JSON column hands keys back in its own order): these first, the rest alphabetical. */
const PARAM_ORDER = ["model", "long", "fallback"];
const rank = (k: string): number => (PARAM_ORDER.includes(k) ? PARAM_ORDER.indexOf(k) : PARAM_ORDER.length);

/** One line: "claude@1 model=x long=y prompt=story-brain.md#ab12cd34ef56". */
export function recipeRef(r: Recipe): string {
  const params = Object.entries(r.params)
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([k, v]) => `${k}=${value(v)}`);
  const prompt = r.prompt ? [`prompt=${r.prompt.file}${r.prompt.hash ? `#${r.prompt.hash}` : ""}`] : [];
  return [`${r.impl}@${r.version}`, ...params, ...prompt].join(" ");
}

/** JSON with sorted keys, so the same recipe always hashes the same. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/** A short hash of the whole recipe: two recipes are the same when their fingerprints are. */
export function fingerprint(r: Recipe): string {
  return createHash("sha256").update(stable(r)).digest("hex").slice(0, 12);
}

export const sameRecipe = (a: Recipe, b: Recipe): boolean => fingerprint(a) === fingerprint(b);

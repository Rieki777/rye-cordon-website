// brief.json, as specified in docs/contract.md. Every station validates on
// read and on write. Tests never mock this module.
import { z } from "zod";
import { BRIEF_PLATFORMS, type BriefPlatform } from "./config.ts";
import { CANON_TYPES } from "./db/schema.ts";
import { FLAGS } from "./flags.ts";
import { DEFAULT_LANE_ID, LANE_IDS, laneOf, type LaneId } from "./lanes.ts";
import { hasWordTimings, type Transcript } from "./transcript.ts";

const Flag = z.enum(FLAGS);
const PlatformName = z.enum(BRIEF_PLATFORMS);
const Ext = z.record(z.string(), z.unknown());

export const LAUGH_TYPES = ["deadpan", "escalation", "callback", "corpse", "audience_reaction", "visual", "silence"] as const;

// A gold moment: the best stretch of the recording. In a satire lane
// (Divine Union) it names its laugh type; checkBrief requires it there, and
// the model's schema for that lane asks for it. Sincere lanes never see it.
const Gold = z.object({
  start: z.number(),
  end: z.number(),
  why: z.string(),
  laugh_type: z.enum(LAUGH_TYPES).optional(),
  clip_score: z.number(),
  quote: z.string(),
});
const SatireGold = Gold.extend({ laugh_type: z.enum(LAUGH_TYPES) });
const SincereGold = Gold.omit({ laugh_type: true });

const Captions = z.object({
  youtube_shorts: z.string().optional(),
  tiktok: z.string().optional(),
  instagram: z.string().optional(),
  x: z.string().optional(),
  threads: z.string().optional(),
});

/** A range of the recording, in seconds. */
export const Segment = z.object({ start: z.number(), end: z.number() });
export type Segment = z.infer<typeof Segment>;

// How Station 4 cuts a clip. The story brain decides it; the renderer carries it out.
export const Edit = z.object({
  pace: z.enum(["natural", "tight", "tighter"]),
  keep_pauses: z.array(Segment),
  framing: z.enum(["auto", "fit", "center"]),
  captions: z.enum(["karaoke", "plain", "none"]),
  caption_position: z.enum(["low", "center", "high"]),
});
export type Edit = z.infer<typeof Edit>;

/** The edit a v1 clip upgrades to. Copy it (structuredClone) before changing anything. */
export const DEFAULT_EDIT: Edit = {
  pace: "natural",
  keep_pauses: [],
  framing: "auto",
  captions: "karaoke",
  caption_position: "low",
};

// A rendered file in R2. Only Station 4 writes one; the model never does.
export const Render = z.object({
  path: z.string().min(1),
  duration_sec: z.number().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().min(0),
  rendered_at: z.string(),
});
export type Render = z.infer<typeof Render>;

export const LongformRender = Render.extend({ srt_path: z.string().min(1) });
export type LongformRender = z.infer<typeof LongformRender>;

// What the model writes for one clip. Code adds clip_id and ext; Station 4 adds render.
// approve_odds is the story brain's guess that Rye approves the clip as is.
// It never shows on a card; feedback compares it with Rye's verdict.
export const ModelClip = z.object({
  start: z.number(),
  end: z.number(),
  platforms: z.array(PlatformName),
  hook_line: z.string(),
  hook_mode: z.enum(["spoken", "overlay"]),
  title_options: z.array(z.string()),
  caption_by_platform: Captions,
  thumbnail_prompt: z.string(),
  cta: z.enum(["none", "follow", "longform", "real_offer"]),
  risk_flags: z.array(Flag),
  flag_notes: z.array(z.string()),
  edit: Edit,
  approve_odds: z.number(),
});
export type ModelClip = z.infer<typeof ModelClip>;

// What the model writes for the long-form. segments are the kept ranges, in playback order.
export const LongformModel = z.object({
  worth_it: z.boolean(),
  target_length_sec: z.number(),
  title_options: z.array(z.string()),
  description: z.string(),
  thumbnail_concepts: z.array(z.string()),
  edit_notes: z.string(),
  risk_flags: z.array(Flag),
  flag_notes: z.array(z.string()),
  segments: z.array(Segment),
  approve_odds: z.number(),
});
export type LongformModel = z.infer<typeof LongformModel>;

export const Longform = LongformModel.extend({ render: LongformRender.optional() });
export type Longform = z.infer<typeof Longform>;

// Everything the story brain decides. Code fills in the rest of the brief.
export const ModelOutput = z.object({
  arcs_touched: z.array(z.string()),
  gold: z.array(Gold),
  clips: z.array(ModelClip),
  longform: LongformModel.nullable(),
  canon_updates: z.array(z.object({ type: z.enum(CANON_TYPES), text: z.string() })),
  shoot_gaps: z.array(z.object({ arc: z.string(), need: z.string(), priority: z.number().int() })),
});
export type ModelOutput = z.infer<typeof ModelOutput>;

export const Clip = ModelClip.extend({ clip_id: z.string().min(1), ext: Ext.default({}), render: Render.optional() });
export type Clip = z.infer<typeof Clip>;

const BriefV2 = ModelOutput.extend({
  schema_version: z.literal(2),
  source_id: z.string().length(26),
  origin: z.enum(["telegram", "drive"]),
  transcript_path: z.string().min(1),
  duration_sec: z.number().min(0),
  rye_note: z.string().nullable(),
  // The lane, and a series inside it. Briefs from before lanes are Divine Union's.
  lane: z.enum(LANE_IDS).default(DEFAULT_LANE_ID),
  series: z.string().min(1).nullable().default(null),
  clips: z.array(Clip),
  longform: Longform.nullable(),
  run: z.object({
    model: z.string(),
    turns: z.number().int(),
    cost_usd: z.number(),
    engine_transcribe: z.enum(["deepgram", "whisper", "synthetic"]),
    validated_at: z.string(),
    retries: z.number().int(),
  }),
  ext: Ext.default({}),
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** v1 never guessed whether Rye would approve, so its clips and long-forms get even odds. */
const V1_APPROVE_ODDS = 0.5;

/**
 * Reads a stored v1 brief as v2: every clip gets the default edit, the
 * long-form gets no segments, so it keeps its v1 text card, and both get
 * even approve_odds. Anything else passes through untouched for the schema
 * to judge. Never changes its input.
 */
export function upgradeBrief(input: unknown): unknown {
  if (!isRecord(input) || input.schema_version !== 1) return input;
  const clips = Array.isArray(input.clips)
    ? input.clips.map((c: unknown) =>
        isRecord(c)
          ? { ...c, edit: c.edit ?? structuredClone(DEFAULT_EDIT), approve_odds: c.approve_odds ?? V1_APPROVE_ODDS }
          : c,
      )
    : input.clips;
  const lf = input.longform;
  const longform = isRecord(lf) ? { ...lf, segments: lf.segments ?? [], approve_odds: lf.approve_odds ?? V1_APPROVE_ODDS } : lf;
  return { ...input, schema_version: 2, clips, longform };
}

// A v2 brief, or a stored v1 brief upgraded on the way in.
export const Brief = z.preprocess(upgradeBrief, BriefV2);
export type Brief = z.infer<typeof Brief>;

export type ValidationContext = {
  enabledPlatforms: readonly BriefPlatform[];
  realOffersAvailable: boolean;
  transcript?: Transcript;
  /**
   * A worthwhile long-form must list its segments. The story brain sets this
   * for the briefs it writes; stored briefs skip it, since an upgraded v1
   * long-form has none.
   */
  requireLongformSegments?: boolean;
};

export type ValidationResult = { ok: true; brief: Brief } | { ok: false; errors: string[] };

const BOUNDARY_TOLERANCE_SEC = 1.0;

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** docs/lanes/divine-union/kayfabe.md: what a money_mention caption must carry, in a kayfabe lane. */
export const SATIRE_TELL = /#satire|comedy ministry/i;

function flagNoteErrors(at: string, flags: readonly string[], notes: readonly string[]): string[] {
  return flags
    .filter((flag) => !notes.some((note) => note.startsWith(`${flag}:`)))
    .map((flag) => `${at}: flag ${flag} has no note in flag_notes`);
}

function nearWordBoundary(t: Transcript, time: number): boolean {
  return t.utterances.some((u) =>
    u.words.some(
      (w) => Math.abs(w.start - time) <= BOUNDARY_TOLERANCE_SEC || Math.abs(w.end - time) <= BOUNDARY_TOLERANCE_SEC,
    ),
  );
}

/** Rules docs/contract.md states in prose, which a schema alone cannot check. */
export function checkBrief(brief: Brief, ctx: ValidationContext): string[] {
  const errors: string[] = [];
  const lane = laneOf(brief.lane);
  const textOnly = brief.duration_sec === 0;
  if (textOnly) {
    if (brief.gold.length) errors.push("text-only upload: gold must be empty");
    if (brief.clips.length) errors.push("text-only upload: clips must be empty");
    if (brief.longform !== null) errors.push("text-only upload: longform must be null");
  }
  const timed = ctx.transcript !== undefined && hasWordTimings(ctx.transcript);
  const seen = new Set<string>();
  brief.clips.forEach((c, i) => {
    const at = `clips[${i}]`;
    if (!c.clip_id.startsWith(brief.source_id)) errors.push(`${at}: clip_id must start with the source_id`);
    if (seen.has(c.clip_id)) errors.push(`${at}: clip_id ${c.clip_id} is duplicated`);
    seen.add(c.clip_id);
    if (!(c.start >= 0 && c.start < c.end)) errors.push(`${at}: start must be >= 0 and before end`);
    if (c.end > brief.duration_sec + 0.5) {
      errors.push(`${at}: end ${c.end} is past the end of the recording (${brief.duration_sec}s)`);
    }
    const length = c.end - c.start;
    if (length < 5 || length > 90) errors.push(`${at}: clip is ${length.toFixed(1)}s; shorts must be 5 to 90 seconds`);
    if (c.title_options.length !== 3) errors.push(`${at}: title_options must have exactly 3 entries`);
    if (words(c.hook_line) > 10) errors.push(`${at}: hook_line is ${words(c.hook_line)} words; the maximum is 10`);
    if (c.platforms.length === 0) errors.push(`${at}: platforms is empty`);
    for (const p of c.platforms) {
      if (!ctx.enabledPlatforms.includes(p)) errors.push(`${at}: platform ${p} is not enabled`);
      const caption = c.caption_by_platform[p];
      if (!caption) errors.push(`${at}: no caption for ${p}`);
      // docs/lanes/divine-union/kayfabe.md: money_mention captions carry #satire or the bio tell.
      else if (lane.kayfabe && c.risk_flags.includes("money_mention") && !SATIRE_TELL.test(caption)) {
        errors.push(`${at}: money_mention, so the ${p} caption needs #satire or "a comedy ministry"`);
      }
    }
    // docs/lanes/divine-union/voice.md: no em-dashes anywhere.
    const texts = [c.hook_line, ...c.title_options, ...Object.values(c.caption_by_platform)];
    if (texts.some((s) => s?.includes("\u2014"))) errors.push(`${at}: no em-dashes in hooks, titles, or captions`);
    errors.push(...flagNoteErrors(at, c.risk_flags, c.flag_notes));
    if (c.cta === "real_offer" && !ctx.realOffersAvailable) {
      errors.push(`${at}: cta real_offer, but ${lane.docsDir}/real-offers.md has no real offers yet`);
    }
    if (timed && ctx.transcript) {
      if (!nearWordBoundary(ctx.transcript, c.start)) errors.push(`${at}: start ${c.start} is not near any word`);
      if (!nearWordBoundary(ctx.transcript, c.end)) errors.push(`${at}: end ${c.end} is not near any word`);
    }
    c.edit.keep_pauses.forEach((p, j) => {
      if (!(p.start < p.end)) errors.push(`${at}: keep_pauses[${j}]: start must be before end`);
      if (p.start < c.start - BOUNDARY_TOLERANCE_SEC || p.end > c.end + BOUNDARY_TOLERANCE_SEC) {
        errors.push(`${at}: keep_pauses[${j}] ${p.start} to ${p.end} is outside the clip (${c.start} to ${c.end})`);
      }
    });
    if (c.approve_odds < 0 || c.approve_odds > 1) errors.push(`${at}: approve_odds must be between 0 and 1`);
  });
  if (brief.longform) {
    const lf = brief.longform;
    if (lf.title_options.length !== 3) errors.push("longform: title_options must have exactly 3 entries");
    if (lf.approve_odds < 0 || lf.approve_odds > 1) errors.push("longform: approve_odds must be between 0 and 1");
    if ([...lf.title_options, lf.description].some((s) => s.includes("\u2014"))) {
      errors.push("longform: no em-dashes in titles or the description");
    }
    errors.push(...flagNoteErrors("longform", lf.risk_flags, lf.flag_notes));
    if (ctx.requireLongformSegments && lf.worth_it && lf.segments.length === 0) {
      errors.push("longform: worth_it is true, so segments must list the ranges to keep");
    }
    lf.segments.forEach((s, i) => {
      const at = `longform.segments[${i}]`;
      if (!(s.start >= 0 && s.start < s.end)) errors.push(`${at}: start must be >= 0 and before end`);
      if (s.end > brief.duration_sec + 0.5) {
        errors.push(`${at}: end ${s.end} is past the end of the recording (${brief.duration_sec}s)`);
      }
      const prev = lf.segments[i - 1];
      if (prev && s.start < prev.start) errors.push(`${at}: starts before segments[${i - 1}]; segments go in playback order`);
      else if (prev && s.start < prev.end) errors.push(`${at}: overlaps segments[${i - 1}]`);
      if (timed && ctx.transcript) {
        if (!nearWordBoundary(ctx.transcript, s.start)) errors.push(`${at}: start ${s.start} is not near any word`);
        if (!nearWordBoundary(ctx.transcript, s.end)) errors.push(`${at}: end ${s.end} is not near any word`);
      }
    });
  }
  brief.gold.forEach((g, i) => {
    if (!(g.start < g.end)) errors.push(`gold[${i}]: start must be before end`);
    if (g.clip_score < 0 || g.clip_score > 1) errors.push(`gold[${i}]: clip_score must be between 0 and 1`);
    if (lane.satire && g.laugh_type === undefined) errors.push(`gold[${i}]: laugh_type is required in the ${lane.label} lane`);
  });
  brief.shoot_gaps.forEach((g, i) => {
    if (g.priority < 1) errors.push(`shoot_gaps[${i}]: priority starts at 1`);
  });
  return errors;
}

export function validateBrief(input: unknown, ctx: ValidationContext): ValidationResult {
  const parsed = Brief.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    };
  }
  const errors = checkBrief(parsed.data, ctx);
  return errors.length ? { ok: false, errors } : { ok: true, brief: parsed.data };
}

const UNSUPPORTED_KEYWORDS = new Set(["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]);

/** The JSON schema handed to the model: plain keywords only. checkBrief (or the caller) enforces the rest. */
export function plainJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => !UNSUPPORTED_KEYWORDS.has(key))
        .map(([key, value]) => [key, strip(value)]),
    );
  };
  return strip(z.toJSONSchema(schema)) as Record<string, unknown>;
}

/** What the model fills in for one lane: laugh types only where the lane is satire. */
export const modelOutputJsonSchema = (lane: LaneId = DEFAULT_LANE_ID): Record<string, unknown> =>
  plainJsonSchema(ModelOutput.extend({ gold: z.array(laneOf(lane).satire ? SatireGold : SincereGold) }));
export const modelClipJsonSchema = (): Record<string, unknown> => plainJsonSchema(ModelClip);

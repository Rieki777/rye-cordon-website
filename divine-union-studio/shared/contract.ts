// brief.json, as specified in docs/contract.md. Every station validates on
// read and on write. Tests never mock this module.
import { z } from "zod";
import { PLATFORMS, type Platform } from "./config.ts";
import { CANON_TYPES } from "./db/schema.ts";
import { FLAGS } from "./flags.ts";
import { hasWordTimings, type Transcript } from "./transcript.ts";

const Flag = z.enum(FLAGS);
const PlatformName = z.enum(PLATFORMS);
const Ext = z.record(z.string(), z.unknown());

export const LAUGH_TYPES = ["deadpan", "escalation", "callback", "corpse", "audience_reaction", "visual", "silence"] as const;

const Captions = z.object({
  youtube_shorts: z.string().optional(),
  tiktok: z.string().optional(),
  instagram: z.string().optional(),
  x: z.string().optional(),
  threads: z.string().optional(),
});

// What the model writes for one clip. Code adds clip_id and ext.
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
});
export type ModelClip = z.infer<typeof ModelClip>;

export const Longform = z.object({
  worth_it: z.boolean(),
  target_length_sec: z.number(),
  title_options: z.array(z.string()),
  description: z.string(),
  thumbnail_concepts: z.array(z.string()),
  edit_notes: z.string(),
  risk_flags: z.array(Flag),
  flag_notes: z.array(z.string()),
});
export type Longform = z.infer<typeof Longform>;

// Everything the story brain decides. Code fills in the rest of the brief.
export const ModelOutput = z.object({
  arcs_touched: z.array(z.string()),
  gold: z.array(
    z.object({
      start: z.number(),
      end: z.number(),
      why: z.string(),
      laugh_type: z.enum(LAUGH_TYPES),
      clip_score: z.number(),
      quote: z.string(),
    }),
  ),
  clips: z.array(ModelClip),
  longform: Longform.nullable(),
  canon_updates: z.array(z.object({ type: z.enum(CANON_TYPES), text: z.string() })),
  shoot_gaps: z.array(z.object({ arc: z.string(), need: z.string(), priority: z.number().int() })),
});
export type ModelOutput = z.infer<typeof ModelOutput>;

export const Clip = ModelClip.extend({ clip_id: z.string().min(1), ext: Ext.default({}) });
export type Clip = z.infer<typeof Clip>;

export const Brief = ModelOutput.extend({
  schema_version: z.literal(1),
  source_id: z.string().length(26),
  origin: z.enum(["telegram", "drive"]),
  transcript_path: z.string().min(1),
  duration_sec: z.number().min(0),
  rye_note: z.string().nullable(),
  clips: z.array(Clip),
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
export type Brief = z.infer<typeof Brief>;

export type ValidationContext = {
  enabledPlatforms: readonly Platform[];
  realOffersAvailable: boolean;
  transcript?: Transcript;
};

export type ValidationResult = { ok: true; brief: Brief } | { ok: false; errors: string[] };

const BOUNDARY_TOLERANCE_SEC = 1.0;

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** docs/kayfabe.md: what a money_mention caption must carry. */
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
      // docs/kayfabe.md: money_mention captions carry #satire or the bio tell.
      else if (c.risk_flags.includes("money_mention") && !SATIRE_TELL.test(caption)) {
        errors.push(`${at}: money_mention, so the ${p} caption needs #satire or "a comedy ministry"`);
      }
    }
    // docs/voice.md: no em-dashes anywhere.
    const texts = [c.hook_line, ...c.title_options, ...Object.values(c.caption_by_platform)];
    if (texts.some((s) => s?.includes("\u2014"))) errors.push(`${at}: no em-dashes in hooks, titles, or captions`);
    errors.push(...flagNoteErrors(at, c.risk_flags, c.flag_notes));
    if (c.cta === "real_offer" && !ctx.realOffersAvailable) {
      errors.push(`${at}: cta real_offer, but docs/real-offers.md has no real offers yet`);
    }
    if (timed && ctx.transcript) {
      if (!nearWordBoundary(ctx.transcript, c.start)) errors.push(`${at}: start ${c.start} is not near any word`);
      if (!nearWordBoundary(ctx.transcript, c.end)) errors.push(`${at}: end ${c.end} is not near any word`);
    }
  });
  if (brief.longform) {
    if (brief.longform.title_options.length !== 3) errors.push("longform: title_options must have exactly 3 entries");
    if ([...brief.longform.title_options, brief.longform.description].some((s) => s.includes("\u2014"))) {
      errors.push("longform: no em-dashes in titles or the description");
    }
    errors.push(...flagNoteErrors("longform", brief.longform.risk_flags, brief.longform.flag_notes));
  }
  brief.gold.forEach((g, i) => {
    if (!(g.start < g.end)) errors.push(`gold[${i}]: start must be before end`);
    if (g.clip_score < 0 || g.clip_score > 1) errors.push(`gold[${i}]: clip_score must be between 0 and 1`);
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

/** The JSON schema handed to the model: plain keywords only. checkBrief enforces the rest. */
function plainJsonSchema(schema: z.ZodType): Record<string, unknown> {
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

export const modelOutputJsonSchema = (): Record<string, unknown> => plainJsonSchema(ModelOutput);
export const modelClipJsonSchema = (): Record<string, unknown> => plainJsonSchema(ModelClip);

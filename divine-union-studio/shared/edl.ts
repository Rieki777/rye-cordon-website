// The edit decision list, contract v3 (M1 plan 1.4; WP 1.4):
// orders/{orderId}/pieces/{pieceId}/edl-v{n}.json. The Director (1.4) writes
// it, the critic's fixes go through 1.4's applyEdlOps (1.8), and the renderer
// (1.5), packaging (1.6), the review room (1.7) and QC (1.8) read it.
//
// Every anchor is a transcript word id (s{n}:w{k}, shared/transcript-lines.ts),
// never a time and never text. Segment times are filled by code from the
// words; the renderer turns word ids into output times after the cuts with
// timeline() and outputTime() below, so a Redo that moves a cut never strands
// a beat. captionCues() is the one caption phrasing: Check measures it and the
// renderer draws it.
//
// Live spine, AI fills (the Studio plan 2b): segments are real footage only.
// `fills` are the planned fill intents placed on words; in M1 every one is a
// placeholder the renderer skips (M2's 2.5 renders them).
import { z } from "zod";
import { StoredLaneId } from "./lanes.ts";
import { FILL_KINDS, FILL_SOURCES } from "./order-contract.ts";
import { ASPECTS, PLATFORM_IDS, type Aspect } from "./platforms.ts";
import type { Transcript } from "./transcript.ts";
import { transcriptLines } from "./transcript-lines.ts";

export const EDL_SCHEMA_VERSION = 3;

/** Where version n of a piece's EDL lives (lifecycle "keep"). */
export const edlKey = (orderId: string, pieceId: string, version: number): string => `orders/${orderId}/pieces/${pieceId}/edl-v${version}.json`;

// ---- Vocabulary ----------------------------------------------------------------

export const EDL_MAKERS = ["director", "revise", "critic_fix", "fallback"] as const;
export type EdlMaker = (typeof EDL_MAKERS)[number];
export const FRAMING_MODES = ["auto", "speaker", "two_shot", "fit", "center"] as const;
export const SHOT_SIZES = ["wide", "medium", "close"] as const;
export const CAPTION_MODES = ["calm", "plain", "none"] as const;
/**
 * M1 1.8: where the caption band sits. kit: the kit's caption box; upper: the
 * box mirrored into the top half; lower: the box at the bottom of the safe
 * zone. The critic's caption_band fix sets it (shared/brand.ts captionBox).
 */
export const CAPTION_BANDS = ["kit", "upper", "lower"] as const;
export type CaptionBand = (typeof CAPTION_BANDS)[number];
export const BEAT_KINDS = ["hook_card", "lower_third", "chapter_card", "title", "signature", "disclosure", "end_card"] as const;
export type BeatKind = (typeof BEAT_KINDS)[number];
/** How a beat moves in and out. The kit's tone ceiling allows a subset (Check C13). */
export const MOTION_PRESETS = ["cut", "fade", "rise", "draw", "settle", "grow", "slide", "pop", "whip", "flash", "zoom", "bounce", "shake"] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number];
/** The ending a platform version closes on (the social plan 3.2). */
export const ENDINGS = ["loop", "button", "end_card", "send_line", "point_to_related"] as const;
export type Ending = (typeof ENDINGS)[number];
export const ASSET_KINDS = ["font", "music", "sfx", "image", "template", "lut"] as const;
export const LICENSES = ["own", "CC0", "OFL", "Apache-2.0", "generated", "other"] as const;
export type License = (typeof LICENSES)[number];
export const PAUSE_POLICIES = ["keep", "natural"] as const;

/** A transcript word id: s{n}:w{k}. n is the source's number in the order. */
export const WordId = z.string().regex(/^s\d+:w\d+$/, "a word id is s{n}:w{k}");
/** A source key in the EDL: s{n}, the prefix of its word ids. */
export const SourceKey = z.string().regex(/^s\d+$/, "a source key is s{n}");

// ---- The parts -----------------------------------------------------------------

/** M1 1.8: no pause or hold runs past this; Check refuses a longer one (QC never excuses one this long anyway). */
export const MAX_HOLD_MS = 10_000;
export const ProtectedPause = z.object({ after_word: WordId, ms: z.number().int().min(0).max(MAX_HOLD_MS) });
export type ProtectedPause = z.infer<typeof ProtectedPause>;

/** A segment as the Director writes it: word ids only. */
export const ModelSegment = z.object({
  id: z.string().min(1),
  src: SourceKey,
  in_word: WordId,
  out_word: WordId,
  pad_in_ms: z.number().int().min(0),
  pad_out_ms: z.number().int().min(0),
  fade_ms: z.number().int().min(0),
  /** A synced source with better sound may differ from src. */
  audio_from: SourceKey,
  /** Silence kept after out_word: a Divine Union reaction hold. Never shortened (Check C05). */
  hold_after_ms: z.number().int().min(0).max(MAX_HOLD_MS),
  protected_pauses: z.array(ProtectedPause),
});
export type ModelSegment = z.infer<typeof ModelSegment>;

/** A segment with its source times, filled by code from the words (never by the model). */
export const Segment = ModelSegment.extend({ in: z.number().min(0), out: z.number().min(0) });
export type Segment = z.infer<typeof Segment>;

/** A shot size change after a word (null: from the segment's start). */
export const Shot = z.object({ segment: z.string().min(1), after_word: WordId.nullable(), size: z.enum(SHOT_SIZES) });

export const Framing = z.object({
  default: z.enum(FRAMING_MODES),
  segments: z.record(z.string(), z.enum(FRAMING_MODES)),
  aspects: z.partialRecord(z.enum(ASPECTS as [Aspect, ...Aspect[]]), z.enum(FRAMING_MODES)),
  /** Explicit shot sizes (the virtual camera). Empty: the renderer frames by itself. */
  shots: z.array(Shot),
});

export const Captions = z.object({
  mode: z.enum(CAPTION_MODES),
  /** Words set in italic. */
  emphasis: z.array(WordId),
  max_words: z.number().int().min(1),
  /** How many frames a cue may fade in before its first word. At most 2 (Check C07). */
  lead_frames: z.number().int().min(0),
  /** M1 1.8: the caption band (left out: the kit's box). Check C08 measures the banded box. */
  band: z.enum(CAPTION_BANDS).optional(),
  /**
   * Red-team H2: words never captioned. Each shows as MASK_TEXT ("[ ]") in
   * the burned-in captions and the SRT and VTT, timed on its own word. Divine
   * Union masks a tell or Rye's name the audio still says (Check C27), and
   * Rye's card then asks him to bleep or cut it. Left out: none.
   */
  mask: z.array(WordId).optional(),
});

export const Beat = z.object({
  id: z.string().min(1),
  kind: z.enum(BEAT_KINDS),
  /** The word it lands on. Null: an end card or disclosure, placed at the end. */
  at: WordId.nullable(),
  text: z.string().nullable(),
  /** lower_third: who it names. */
  who: z.string().nullable(),
  /** end_card: the call to action. */
  cta: z.string().nullable(),
  motion: z.enum(MOTION_PRESETS),
  /** The entrance, in seconds: one of the kit's motion durations. The exit is 60% of it. */
  duration: z.number().positive(),
  /** How long it stays after the entrance. Null: the template's own. */
  hold_sec: z.number().min(0).nullable(),
});
export type Beat = z.infer<typeof Beat>;

export const Sound = z.object({
  voice: z.string(),
  bed: z.string().nullable(),
  bed_db: z.number(),
  hits: z.array(z.object({ id: z.string().min(1), at: WordId })),
});

/** A hook variant: its card text and, for a cold open, the segment played first. */
/**
 * A hook or length variant's id: short, and safe in a storage key and a column
 * (renders.hook_id and length_id, varchar 16; M1 1.5 review fix 9).
 */
export const VariantId = z.string().regex(/^[A-Za-z0-9_-]{1,16}$/, "a hook or length id is 1 to 16 letters, digits, - or _");
export const HookVariant = z.object({ id: VariantId, hook_card: z.string().nullable(), open_segment: z.string().nullable() });
export const LengthVariant = z.object({ id: VariantId, drop_segments: z.array(z.string()) });
export const Variants = z.object({
  hooks: z.array(HookVariant).min(1),
  lengths: z.array(LengthVariant).min(1),
  aspects: z.array(z.enum(ASPECTS as [Aspect, ...Aspect[]])).min(1),
});

/**
 * One platform's version of the piece (the social plan 3.1): its own hook,
 * length, on-screen text and ending. recaption_of: the same render as that
 * platform's version (Facebook Reels from Instagram Reels only).
 */
export const Version = z.object({
  platform: z.enum(PLATFORM_IDS),
  hook: VariantId,
  length: VariantId,
  aspect: z.enum(ASPECTS as [Aspect, ...Aspect[]]),
  onscreen_text: z.string().nullable(),
  ending: z.object({ kind: z.enum(ENDINGS), text: z.string().nullable() }),
  recaption_of: z.enum(PLATFORM_IDS).nullable(),
});
export type Version = z.infer<typeof Version>;

/** A planned fill intent placed on words. In M1 always a placeholder: the renderer skips it. */
export const EdlFill = z.object({
  id: z.string().min(1),
  /** Its fill intent: the index in the piece's plan fills. */
  intent: z.number().int().min(0),
  kind: z.enum(FILL_KINDS),
  from_word: WordId,
  to_word: WordId,
  show: z.string().min(1),
  why: z.string().min(1),
  sources: z.array(z.enum(FILL_SOURCES)).min(1),
  placeholder: z.boolean(),
});
export type EdlFill = z.infer<typeof EdlFill>;

export const Chapter = z.object({ at: WordId, title: z.string().min(1) });

export const Asset = z.object({
  id: z.string().min(1),
  kind: z.enum(ASSET_KINDS),
  license: z.enum(LICENSES),
  ai_generated: z.boolean(),
  /** Generated assets only: made with commercial rights. */
  commercial_rights: z.boolean(),
});
export type Asset = z.infer<typeof Asset>;

export const EdlSource = z.object({
  source_id: z.string().min(1),
  sync_group: z.string().nullable(),
  offset_sec: z.number(),
  drift_ppm: z.number(),
});

export const Flag = z.object({ flag: z.string().min(1), note: z.string().min(1) });

export const EdlCheck = z.object({
  ok: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  /** Kayfabe flags (Divine Union): notes for Rye's card, never a block. */
  flags: z.array(Flag),
  /** The rules' version: check@1. */
  rules: z.string(),
  checked_at: z.string(),
});
export type EdlCheck = z.infer<typeof EdlCheck>;

// ---- The model part: what the Director returns -----------------------------------
// Arrays instead of maps, and no times: code fills everything else.

export const ModelFraming = z.object({
  default: z.enum(FRAMING_MODES),
  per_segment: z.array(z.object({ segment: z.string().min(1), mode: z.enum(FRAMING_MODES) })),
  per_aspect: z.array(z.object({ aspect: z.enum(ASPECTS as [Aspect, ...Aspect[]]), mode: z.enum(FRAMING_MODES) })),
  shots: z.array(Shot),
});

export const ModelEdl = z.object({
  segments: z.array(ModelSegment).min(1),
  framing: ModelFraming,
  captions: Captions,
  beats: z.array(Beat),
  sound: Sound,
  grade: z.string().min(1),
  pause_policy: z.enum(PAUSE_POLICIES),
  variants: Variants,
  versions: z.array(Version).min(1),
  fills: z.array(EdlFill),
  chapters: z.array(Chapter),
  /** The Director's guess that Rye approves the piece as is. */
  approve_odds: z.number().min(0).max(1),
  /** G5: how the edit follows the piece's direction line from the plan, in one line. Check C28 looks for it. */
  direction: z.string().optional(),
});
export type ModelEdl = z.infer<typeof ModelEdl>;

// ---- The whole EDL ----------------------------------------------------------------

export const Edl = z.object({
  schema_version: z.literal(EDL_SCHEMA_VERSION),
  piece_id: z.string().min(1),
  order_id: z.string().min(1),
  lane: StoredLaneId,
  series: z.string().nullable(),
  version: z.number().int().min(1),
  made_by: z.enum(EDL_MAKERS),
  /** direct@1, <lane>@<kit version>, check@1, mine@1. */
  recipe: z.object({ direct: z.string(), brand: z.string(), check: z.string(), mine: z.string().nullable() }),
  fps: z.number().positive(),
  sources: z.record(SourceKey, EdlSource),
  segments: z.array(Segment).min(1),
  framing: Framing,
  captions: Captions,
  beats: z.array(Beat),
  sound: Sound,
  grade: z.string().min(1),
  pause_policy: z.enum(PAUSE_POLICIES),
  variants: Variants,
  versions: z.array(Version).min(1),
  fills: z.array(EdlFill),
  /** Long-form only. */
  chapters: z.array(Chapter),
  assets: z.array(Asset),
  approve_odds: z.number().min(0).max(1).nullable(),
  /** G5: how the edit follows the piece's direction line, in the Director's words. Missing on a fallback and on EDLs from before. */
  direction: z.string().optional(),
  /** The source ranges the piece wants enhanced windows for (1.3). */
  enhance_asks: z.array(z.object({ src: SourceKey, in: z.number().min(0), out: z.number().min(0) })),
  check: EdlCheck,
}).superRefine((edl, ctx) => {
  // What every reader may rely on without running Check: each segment runs forward, on its own source's words, from listed sources.
  edl.segments.forEach((s, i) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["segments", i], message });
    if (s.in > s.out) issue(`${s.id}: in ${s.in} is after out ${s.out}`);
    if (!edl.sources[s.src]) issue(`${s.id}: ${s.src} is not in sources`);
    if (!edl.sources[s.audio_from]) issue(`${s.id}: audio_from ${s.audio_from} is not in sources`);
    for (const [what, id] of [["in_word", s.in_word], ["out_word", s.out_word]] as const) if (wordParts(id).src !== s.src) issue(`${s.id}: ${what} ${id} is not a word of ${s.src}`);
  });
});
export type Edl = z.infer<typeof Edl>;

export type EdlValidation = { ok: true; edl: Edl } | { ok: false; errors: string[] };

/** The shape check every reader runs. The craft rules are Check's (stations/12-direct/check.ts). */
export function parseEdl(input: unknown): EdlValidation {
  const parsed = Edl.safeParse(input);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) };
  return { ok: true, edl: parsed.data };
}

// ---- EDL ops: Redo notes and the critic's fixes (applied by applyEdlOps, 1.4) ------------

const SegmentPatch = ModelSegment.omit({ id: true }).partial();
export const EdlOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_segment"), segment: z.string().min(1), set: SegmentPatch }),
  z.object({ op: z.literal("drop_segment"), segment: z.string().min(1) }),
  z.object({ op: z.literal("add_segment"), after: z.string().nullable(), segment: ModelSegment }),
  z.object({ op: z.literal("move_segment"), segment: z.string().min(1), after: z.string().nullable() }),
  z.object({ op: z.literal("set_beat"), beat: z.string().min(1), set: Beat.omit({ id: true }).partial() }),
  z.object({ op: z.literal("add_beat"), beat: Beat }),
  z.object({ op: z.literal("remove_beat"), beat: z.string().min(1) }),
  z.object({ op: z.literal("set_captions"), set: Captions.partial() }),
  z.object({ op: z.literal("set_framing"), segment: z.string().nullable(), mode: z.enum(FRAMING_MODES) }),
  z.object({ op: z.literal("set_hook"), hook: VariantId, hook_card: z.string().nullable(), open_segment: z.string().nullable() }),
  z.object({ op: z.literal("set_version"), platform: z.enum(PLATFORM_IDS), set: Version.omit({ platform: true }).partial() }),
  /** A platform the EDL has no version for (a fallback keeps one per account): its own version, back. */
  z.object({ op: z.literal("add_version"), version: Version }),
  /** A length variant, made or changed: the segments it drops. */
  z.object({ op: z.literal("set_length"), length: VariantId, drop_segments: z.array(z.string()) }),
  z.object({ op: z.literal("set_sound"), set: Sound.omit({ hits: true }).partial() }),
  z.object({ op: z.literal("remove_fill"), fill: z.string().min(1) }),
]);
export type EdlOp = z.infer<typeof EdlOp>;
export const EdlOps = z.array(EdlOp);

// ---- Words ---------------------------------------------------------------------------

export type WordInfo = {
  id: string;
  /** s{n} */
  src: string;
  k: number;
  text: string;
  start: number;
  end: number;
  speaker: number;
  /** Its line, s{n}:L{k}. */
  line: string;
};

export const wordParts = (id: string): { src: string; k: number } => {
  const m = /^(s\d+):w(\d+)$/.exec(id);
  return { src: m?.[1] ?? "", k: Number(m?.[2] ?? 0) };
};

/** Every word of an order's sources, by id, with its neighbours. */
export class WordIndex {
  private readonly byId = new Map<string, WordInfo>();
  private readonly bySrc = new Map<string, WordInfo[]>();

  /** n: the source's number in the order (its word ids' s{n}). */
  constructor(sources: readonly { n: number; transcript: Transcript }[]) {
    for (const { n, transcript } of sources) {
      const src = `s${n}`;
      const lines = transcriptLines(transcript, n);
      // Each word's line, in one pass over the lines (a long recording has tens of thousands of words).
      const lineOfK: string[] = [];
      for (const l of lines) {
        if (!l.firstWord || !l.lastWord) continue;
        for (let k = wordParts(l.firstWord).k; k <= wordParts(l.lastWord).k; k++) lineOfK[k] = l.id;
      }
      const lineOf = (k: number): string => lineOfK[k] ?? `${src}:L0`;
      const list: WordInfo[] = [];
      let k = 0;
      for (const u of transcript.utterances) {
        for (const w of u.words) {
          k++;
          const info: WordInfo = { id: `${src}:w${k}`, src, k, text: w.word, start: w.start, end: w.end, speaker: u.speaker, line: lineOf(k) };
          list.push(info);
          this.byId.set(info.id, info);
        }
      }
      this.bySrc.set(src, list);
    }
  }

  get(id: string): WordInfo | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** The source's words, in order. */
  of(src: string): readonly WordInfo[] {
    return this.bySrc.get(src) ?? [];
  }

  /** The word after (or before) this one in its source. */
  next(id: string): WordInfo | undefined {
    const w = this.byId.get(id);
    return w ? this.bySrc.get(w.src)?.[w.k] : undefined;
  }

  prev(id: string): WordInfo | undefined {
    const w = this.byId.get(id);
    return w && w.k > 1 ? this.bySrc.get(w.src)?.[w.k - 2] : undefined;
  }

  /** The words from one id to another, inclusive, in one source. */
  range(from: string, to: string): WordInfo[] {
    const a = wordParts(from);
    const b = wordParts(to);
    if (a.src !== b.src) return [];
    return (this.bySrc.get(a.src) ?? []).slice(a.k - 1, b.k);
  }
}

// ---- The output timeline ----------------------------------------------------------------

/** A segment's source times from its words: pads before and after, and the hold kept after the last word. */
export function segmentTimes(seg: Pick<ModelSegment, "in_word" | "out_word" | "pad_in_ms" | "pad_out_ms" | "hold_after_ms">, words: WordIndex): { in: number; out: number } {
  const a = words.get(seg.in_word);
  const b = words.get(seg.out_word);
  if (!a || !b) throw new Error(`segment words ${seg.in_word}-${seg.out_word} are not in the transcripts`);
  const inT = Math.max(0, a.start - seg.pad_in_ms / 1000);
  const outT = b.end + Math.max(seg.pad_out_ms, seg.hold_after_ms) / 1000;
  return { in: round3(inT), out: round3(outT) };
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

export type TimelineSegment = { segment: Segment; start: number; end: number };
export type VersionPick = { length?: string; hook?: string };

/**
 * The segments one version plays, in order, with their output times: the
 * hook's cold-open segment first, the length variant's drops left out.
 */
export function timeline(edl: Pick<Edl, "segments" | "variants">, pick: VersionPick = {}): TimelineSegment[] {
  const drop = new Set(edl.variants.lengths.find((l) => l.id === pick.length)?.drop_segments ?? []);
  const open = edl.variants.hooks.find((h) => h.id === pick.hook)?.open_segment ?? null;
  const kept = edl.segments.filter((s) => !drop.has(s.id));
  const first = open ? kept.filter((s) => s.id === open) : [];
  const ordered = [...first, ...kept.filter((s) => s.id !== open)];
  let t = 0;
  return ordered.map((segment) => {
    const start = t;
    t = round3(t + Math.max(0, segment.out - segment.in));
    return { segment, start, end: t };
  });
}

export const timelineDuration = (tl: readonly TimelineSegment[]): number => tl.at(-1)?.end ?? 0;

/** Whether a segment plays this word. */
export function segmentHas(seg: Pick<ModelSegment, "src" | "in_word" | "out_word">, wordId: string): boolean {
  const w = wordParts(wordId);
  return w.src === seg.src && wordParts(seg.in_word).k <= w.k && w.k <= wordParts(seg.out_word).k;
}

/** A word's start (or end) on the output timeline, or null when this version doesn't play it. */
export function outputTime(tl: readonly TimelineSegment[], words: WordIndex, wordId: string, edge: "start" | "end" = "start"): number | null {
  const w = words.get(wordId);
  if (!w) return null;
  const at = tl.find((t) => segmentHas(t.segment, wordId));
  if (!at) return null;
  return round3(at.start + (edge === "start" ? w.start : w.end) - at.segment.in);
}

/** What plays at an output time: the segment, the word under it (or the last before it) and the beats on screen. For frame pins. */
export function locate(edl: Edl, words: WordIndex, sec: number, pick: VersionPick = {}): { segment: string; word: string | null; beats: string[] } | null {
  const tl = timeline(edl, pick);
  const at = tl.find((t) => sec >= t.start && sec < t.end) ?? (sec >= timelineDuration(tl) ? tl.at(-1) : undefined);
  if (!at) return null;
  const src = sec - at.start + at.segment.in;
  const own = words.range(at.segment.in_word, at.segment.out_word);
  const word = [...own].reverse().find((w) => w.start <= src)?.id ?? own[0]?.id ?? null;
  const beats = beatWindows(edl, words, pick)
    .filter((b) => sec >= b.start && sec <= b.end)
    .map((b) => b.beat.id);
  return { segment: at.segment.id, word, beats };
}

// ---- Beats on the timeline --------------------------------------------------------------

/** The exit takes this share of the entrance (the studio design's motion rules). */
export const EXIT_SHARE = 0.6;
/** A beat with no hold stays this long after its entrance. */
export const DEFAULT_BEAT_HOLD_SEC = 2.0;

export type BeatWindow = { beat: Beat; start: number; end: number; enter: [number, number]; exit: [number, number] };

/** Each beat's time on screen and its two moving windows (entrance and exit), on one version's timeline. */
export function beatWindows(edl: Pick<Edl, "segments" | "variants" | "beats">, words: WordIndex, pick: VersionPick = {}): BeatWindow[] {
  const tl = timeline(edl, pick);
  const total = timelineDuration(tl);
  return edl.beats.flatMap((beat) => {
    const hold = beat.hold_sec ?? DEFAULT_BEAT_HOLD_SEC;
    const exitDur = beat.duration * EXIT_SHARE;
    const span = beat.duration + hold + exitDur;
    let start: number | null;
    if (beat.at === null) start = Math.max(0, total - span);
    else start = outputTime(tl, words, beat.at);
    if (start === null) return [];
    const end = round3(start + span);
    return [{ beat, start, end, enter: [start, round3(start + beat.duration)], exit: [round3(end - exitDur), end] } as BeatWindow];
  });
}

// ---- Captions --------------------------------------------------------------------------

/** The least time a caption of this text stays on screen (the studio design's reading time). */
export const readingTimeSec = (text: string): number => Math.max(0.7, 0.25 + text.length / 17);
/** A gap this long or a sentence end may close a cue. */
export const CUE_BREAK_GAP_SEC = 0.3;
/** A cue never lingers more than this after its last word. */
export const CUE_LINGER_SEC = 1.5;
/** F7: a phrase too quick to read may join a neighbour, up to max_words plus this many words. */
export const MERGE_EXTRA = 2;
/** F7: how late a phrase may come up after its first word, to give the one before it its reading time. */
export const MAX_CAPTION_LAG_SEC = 0.5;

/** What a masked word reads as in the captions (Captions.mask). */
export const MASK_TEXT = "[ ]";

/** texts: each word as captioned, in order (a masked word is MASK_TEXT; cues saved before it have none); text is them joined by spaces. */
export type Cue = { words: string[]; texts?: string[]; text: string; emphasis: string[]; start: number; end: number; segment: string };

const sentenceEnd = (text: string): boolean => /[.?!]["')\]]*$/.test(text);

/**
 * The caption cues of one version, on its output timeline: phrases of up to
 * max_words, one at a time, never across a join. A phrase may close at a
 * sentence end or a pause once it has had its reading time; it always closes
 * at max_words. Each cue fades in lead_frames before its first word and stays
 * until the next one (or up to CUE_LINGER_SEC after its last word).
 */
export function captionCues(edl: Pick<Edl, "segments" | "variants" | "captions" | "fps">, words: WordIndex, pick: VersionPick = {}): Cue[] {
  if (edl.captions.mode === "none") return [];
  const lead = edl.captions.lead_frames / edl.fps;
  const emphasis = new Set(edl.captions.emphasis);
  const mask = new Set(edl.captions.mask ?? []);
  // A masked word keeps its punctuation, so the phrase still breaks where it did ("[ ].").
  const shown = (w: WordInfo): string => (mask.has(w.id) ? `${/^[("'“‘]+/.exec(w.text)?.[0] ?? ""}${MASK_TEXT}${/[.,;:!?…"'”’)]+$/.exec(w.text)?.[0] ?? ""}` : w.text);
  const cues: Cue[] = [];
  for (const t of timeline(edl, pick)) {
    const own = words.range(t.segment.in_word, t.segment.out_word);
    const at = (w: WordInfo, edge: "start" | "end") => round3(t.start + (edge === "start" ? w.start : w.end) - t.segment.in);
    const mine: { words: WordInfo[] }[] = [];
    let cur: WordInfo[] = [];
    own.forEach((w, i) => {
      cur.push(w);
      const next = own[i + 1];
      const nextStart = next ? at(next, "start") : t.end;
      const sofar = nextStart - (at(cur[0]!, "start") - lead);
      const text = cur.map((x) => x.text).join(" ");
      const natural = sentenceEnd(w.text) || (next !== undefined && next.start - w.end >= CUE_BREAK_GAP_SEC);
      if (!next || cur.length >= edl.captions.max_words || (natural && sofar >= readingTimeSec(text))) {
        mine.push({ words: cur });
        cur = [];
      }
    });
    // F7: a phrase too quick to read (fast speech filled max_words, or a segment's last few
    // words) is repaired before Check C06 reads it, the same way here for the renderer:
    // 1. it joins a neighbour, when the two together read in time and stay within MERGE_EXTRA
    //    words of max_words (so the caption still fits its box);
    // 2. else the next phrase comes up to MAX_CAPTION_LAG_SEC later, giving this one the time.
    // Where neither is enough, the phrases stay as they were and Check says so.
    const cap = edl.captions.max_words + MERGE_EXTRA;
    const startOf = (c: { words: WordInfo[] }): number => Math.max(t.start, round3(at(c.words[0]!, "start") - lead));
    const onScreen = (list: readonly { words: WordInfo[] }[], i: number, lag: readonly number[] = []): number => {
      const c = list[i]!;
      const next = list[i + 1];
      const until = next ? startOf(next) + (lag[i + 1] ?? 0) : t.end;
      return Math.min(until, round3(at(c.words.at(-1)!, "end") + CUE_LINGER_SEC), t.end) - (startOf(c) + (lag[i] ?? 0));
    };
    const need = (c: { words: WordInfo[] }): number => readingTimeSec(c.words.map(shown).join(" "));
    const readable = (list: readonly { words: WordInfo[] }[], i: number): boolean => onScreen(list, i) >= need(list[i]!) - 1e-3;
    for (let i = 0; i < mine.length; ) {
      if (readable(mine, i)) {
        i++;
        continue;
      }
      // Each way to join it, the smaller join first: with the next phrase, or with the one before.
      const joins = [i, i - 1]
        .filter((j) => j >= 0 && j + 1 < mine.length && mine[j]!.words.length + mine[j + 1]!.words.length <= cap)
        .map((j) => ({ j, list: [...mine.slice(0, j), { words: [...mine[j]!.words, ...mine[j + 1]!.words] }, ...mine.slice(j + 2)] }))
        .sort((x, y) => x.list[x.j]!.words.length - y.list[y.j]!.words.length);
      const ok = joins.find((x) => readable(x.list, x.j));
      if (!ok) {
        i++;
        continue;
      }
      mine.splice(0, mine.length, ...ok.list);
      i = Math.max(0, ok.j - 1);
    }
    const lag = mine.map(() => 0);
    for (let i = 0; i + 1 < mine.length; i++) {
      const short = need(mine[i]!) - onScreen(mine, i, lag);
      if (short <= 1e-3) continue;
      const more = lag[i + 1]! + short;
      // The next phrase may come up a little late, never after its own last word is said.
      if (more <= MAX_CAPTION_LAG_SEC + 1e-6 && startOf(mine[i + 1]!) + more < at(mine[i + 1]!.words.at(-1)!, "end")) lag[i + 1] = round3(more);
    }
    mine.forEach((c, i) => {
      const last = c.words.at(-1)!;
      const next = mine[i + 1];
      const start = round3(startOf(c) + lag[i]!);
      const until = next ? round3(startOf(next) + lag[i + 1]!) : t.end;
      const end = Math.min(until, round3(at(last, "end") + CUE_LINGER_SEC), t.end);
      const texts = c.words.map(shown);
      cues.push({
        words: c.words.map((w) => w.id),
        texts,
        text: texts.join(" "),
        emphasis: c.words.filter((w) => emphasis.has(w.id) && !mask.has(w.id)).map((w) => w.id),
        start,
        end: Math.max(end, start),
        segment: t.segment.id,
      });
    });
  }
  return cues;
}

/** Every text a viewer can read in the EDL, with where it is: for the text rules (Check C14, C15). */
export function viewerTexts(edl: Pick<Edl, "beats" | "variants" | "versions" | "chapters">): [string, string][] {
  const out: [string, string][] = [];
  for (const b of edl.beats) {
    if (b.text) out.push([`beat ${b.id}`, b.text]);
    if (b.who) out.push([`beat ${b.id} name`, b.who]);
    if (b.cta) out.push([`beat ${b.id} call to action`, b.cta]);
  }
  for (const h of edl.variants.hooks) if (h.hook_card) out.push([`hook ${h.id}`, h.hook_card]);
  for (const v of edl.versions) {
    if (v.onscreen_text) out.push([`the ${v.platform} on-screen text`, v.onscreen_text]);
    if (v.ending.text) out.push([`the ${v.platform} ending`, v.ending.text]);
  }
  for (const c of edl.chapters) out.push([`chapter at ${c.at}`, c.title]);
  return out;
}

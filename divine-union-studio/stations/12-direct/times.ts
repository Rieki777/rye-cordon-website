// The model part of an EDL becomes a whole EDL (WP 1.4): code fills the
// sources, the segment times from the words (never the model's), the
// moments' end holds, the assets, the recipe and the enhance asks. Check runs
// after (check.ts).
import { segmentTimes, wordParts, type Edl, type EdlCheck, type ModelEdl, type WordIndex } from "../../shared/edl.ts";
import type { CheckMoment } from "./check.ts";

export type EdlMeta = Pick<Edl, "piece_id" | "order_id" | "lane" | "series" | "version" | "made_by" | "recipe" | "fps" | "sources" | "assets">;

/** Anchors that name no word: the model's output can't become an EDL. */
export class BadAnchors extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors.join("; "));
    this.errors = errors;
  }
}

const UNCHECKED: EdlCheck = { ok: false, errors: ["not checked yet"], warnings: [], flags: [], rules: "", checked_at: "" };

/**
 * The whole EDL from the model part. A moment's hold after its punchline is
 * carried onto the segment that ends on it and can never come out smaller
 * than mined (live spine: the pause is the joke). Throws BadAnchors when a
 * segment's words aren't in the transcripts.
 */
export function buildEdl(model: ModelEdl, meta: EdlMeta, words: WordIndex, moments: readonly CheckMoment[] = []): Edl {
  const errors: string[] = [];
  const segments = model.segments.flatMap((s) => {
    const hold = moments.find((m) => m.out_word === s.out_word && m.end_hold_ms > 0)?.end_hold_ms ?? 0;
    const holdAfter = Math.max(s.hold_after_ms, hold);
    const pauses = hold > 0 && !s.protected_pauses.some((p) => p.after_word === s.out_word && p.ms >= hold) ? [...s.protected_pauses.filter((p) => p.after_word !== s.out_word), { after_word: s.out_word, ms: hold }] : s.protected_pauses;
    const fixed = { ...s, hold_after_ms: holdAfter, protected_pauses: pauses };
    if (!words.has(s.in_word) || !words.has(s.out_word)) {
      errors.push(`C11 ${s.id}: ${[s.in_word, s.out_word].filter((w) => !words.has(w)).join(" and ")} not in the transcripts`);
      return [];
    }
    if (wordParts(s.in_word).src !== s.src || wordParts(s.out_word).src !== s.src) {
      errors.push(`C11 ${s.id}: its words are not ${s.src}'s`);
      return [];
    }
    return [{ ...fixed, ...segmentTimes(fixed, words) }];
  });
  if (errors.length) throw new BadAnchors(errors);
  return {
    schema_version: 3,
    ...meta,
    segments,
    framing: {
      default: model.framing.default,
      segments: Object.fromEntries(model.framing.per_segment.map((x) => [x.segment, x.mode])),
      aspects: Object.fromEntries(model.framing.per_aspect.map((x) => [x.aspect, x.mode])),
      shots: model.framing.shots,
    },
    captions: model.captions,
    beats: model.beats,
    sound: model.sound,
    grade: model.grade,
    pause_policy: model.pause_policy,
    variants: model.variants,
    versions: model.versions,
    fills: model.fills,
    chapters: model.chapters,
    approve_odds: meta.made_by === "fallback" ? null : model.approve_odds,
    ...(model.direction?.trim() ? { direction: model.direction.trim() } : {}),
    enhance_asks: segments.map((s) => ({ src: s.src, in: s.in, out: s.out })),
    check: UNCHECKED,
  };
}

/** The model part of an EDL again: what revise and the critic's ops work on. */
export function toModel(edl: Edl): ModelEdl {
  return {
    segments: edl.segments.map(({ in: _in, out: _out, ...s }) => s),
    framing: {
      default: edl.framing.default,
      per_segment: Object.entries(edl.framing.segments).map(([segment, mode]) => ({ segment, mode })),
      per_aspect: Object.entries(edl.framing.aspects).map(([aspect, mode]) => ({ aspect: aspect as ModelEdl["framing"]["per_aspect"][number]["aspect"], mode: mode! })),
      shots: edl.framing.shots,
    },
    captions: edl.captions,
    beats: edl.beats,
    sound: edl.sound,
    grade: edl.grade,
    pause_policy: edl.pause_policy,
    variants: edl.variants,
    versions: edl.versions,
    fills: edl.fills,
    chapters: edl.chapters,
    approve_odds: edl.approve_odds ?? 0,
    ...(edl.direction ? { direction: edl.direction } : {}),
  };
}

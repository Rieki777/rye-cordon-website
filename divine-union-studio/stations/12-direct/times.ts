// The model part of an EDL becomes a whole EDL (WP 1.4): code fills the
// sources, the segment times from the words (never the model's), the
// moments' end holds, the assets, the recipe and the enhance asks. Check runs
// after (check.ts).
import { segmentTimes, wordParts, type Edl, type EdlCheck, type ModelEdl, type ModelSegment, type WordIndex, type WordInfo } from "../../shared/edl.ts";
import { DIP_SEC, PAD_MARGIN_SEC, type CheckMoment } from "./check.ts";

export type EdlMeta = Pick<Edl, "piece_id" | "order_id" | "lane" | "series" | "version" | "made_by" | "recipe" | "fps" | "sources" | "assets">;

/** Anchors that name no word: the model's output can't become an EDL. */
export class BadAnchors extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors.join("; "));
    this.errors = errors;
  }
}

/** F7: how far, in words, an edge may move to reach a clean boundary. */
export const SNAP_WORDS = 6;

/**
 * F7: a segment's edges on clean word boundaries, before Check C01 looks. An
 * in word joined to the word before it (a gap under DIP_SEC, connected speech)
 * moves to the nearest word that starts after a real gap; an out word joined to
 * the next moves to the nearest that ends before one. Moving out keeps more of
 * the moment, so it wins a tie. An edge with a hold or a protected pause after
 * it never moves, and no move drops a word a protected pause follows. A pad
 * that would reach into the next word over is cut to the room there is.
 */
export function snapToWords(s: ModelSegment, words: WordIndex): ModelSegment {
  const a = words.get(s.in_word);
  const b = words.get(s.out_word);
  if (!a || !b || a.src !== b.src || a.k > b.k) return s;
  const own = words.of(a.src);
  const at = (k: number): WordInfo | undefined => own[k - 1];
  const paused = new Set(s.protected_pauses.map((p) => p.after_word));
  const cleanBefore = (w: WordInfo): boolean => {
    const prev = at(w.k - 1);
    return !prev || w.start - prev.end >= DIP_SEC;
  };
  const cleanAfter = (w: WordInfo): boolean => {
    const next = at(w.k + 1);
    return !next || next.start - w.end >= DIP_SEC;
  };
  let inK = a.k;
  if (!cleanBefore(a)) {
    for (let d = 1; d <= SNAP_WORDS; d++) {
      const out = at(a.k - d);
      if (out && cleanBefore(out)) {
        inK = out.k;
        break;
      }
      // Inward drops words a..k-1: never past the out word or a protected pause.
      const dropped = own.slice(a.k - 1, a.k - 1 + d);
      const inn = at(a.k + d);
      if (inn && inn.k <= b.k && !dropped.some((w) => paused.has(w.id)) && cleanBefore(inn)) {
        inK = inn.k;
        break;
      }
    }
  }
  let outK = b.k;
  const held = s.hold_after_ms > 0 || paused.has(b.id);
  if (!held && !cleanAfter(b)) {
    for (let d = 1; d <= SNAP_WORDS; d++) {
      const out = at(b.k + d);
      if (out && cleanAfter(out)) {
        outK = out.k;
        break;
      }
      const dropped = own.slice(b.k - d, b.k);
      const inn = at(b.k - d);
      if (inn && inn.k >= inK && !dropped.some((w) => paused.has(w.id)) && cleanAfter(inn)) {
        outK = inn.k;
        break;
      }
    }
  }
  const first = at(inK)!;
  const last = at(outK)!;
  const prev = at(inK - 1);
  const next = at(outK + 1);
  // A pad longer than the gap would start (or end) the cut inside the next word over.
  const fit = (pad: number, gap: number | null): number => (gap !== null && pad / 1000 > gap - 1e-6 ? Math.max(0, Math.floor((gap - PAD_MARGIN_SEC) * 1000 + 1e-6)) : pad);
  return {
    ...s,
    in_word: first.id,
    out_word: last.id,
    pad_in_ms: fit(s.pad_in_ms, prev ? first.start - prev.end : null),
    pad_out_ms: fit(s.pad_out_ms, next ? next.start - last.end : null),
  };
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
    // F7: edges on clean word boundaries, so a mechanical cut never fails C01.
    const fixed = snapToWords({ ...s, hold_after_ms: holdAfter, protected_pauses: pauses }, words);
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

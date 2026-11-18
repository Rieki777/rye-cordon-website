// Fixture EDLs for WP 1.4's tests (and 1.5's, until real ones exist): a
// transcript with exact word timings and a valid EDL v3 over it.
import { EDL_SCHEMA_VERSION, WordIndex, segmentTimes, type Edl, type ModelSegment } from "../../shared/edl.ts";
import type { Transcript } from "../../shared/transcript.ts";

export const EDL_ORDER = "01JORDER00000000000000AAAA";
export const EDL_PIECE = `${EDL_ORDER}-p01`;
export const EDL_SOURCE = "01JSRCA0000000000000000000";
export const EDL_SOURCE_B = "01JSRCB0000000000000000000";

export type TimedOptions = { start?: number; wordSec?: number; gapSec?: number; sentenceGapSec?: number; speaker?: number };

/**
 * A transcript from sentences, one utterance each: every word wordSec long,
 * gapSec between words, sentenceGapSec after each sentence.
 */
export function timedTranscript(sentences: readonly string[], o: TimedOptions = {}): Transcript {
  const wordSec = o.wordSec ?? 0.3;
  const gap = o.gapSec ?? 0.1;
  const sentenceGap = o.sentenceGapSec ?? 1.0;
  let t = o.start ?? 1;
  const utterances = sentences.map((s) => {
    const start = t;
    const words = s.split(" ").map((word, i, all) => {
      const w = { word, start: round(t), end: round(t + wordSec) };
      t += wordSec + (i === all.length - 1 ? sentenceGap : gap);
      return w;
    });
    return { start: round(start), end: words.at(-1)!.end, speaker: o.speaker ?? 0, text: s, words };
  });
  return { engine: "deepgram", duration_sec: round(t + 1), speakers: 1, utterances };
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

/** Six sentences of six words: w1-w6, w7-w12, ... w31-w36. */
export const SIX_BY_SIX = [
  "There is a tax on auras.",
  "Yours has been assessed this morning.",
  "It is four hundred, per aura.",
  "We have held it for lifetimes.",
  "Nobody pays it in this lifetime.",
  "The Ministry will be in touch.",
];

export const sixBySix = (o: TimedOptions = {}): Transcript => timedTranscript(SIX_BY_SIX, o);

export const wordsOf = (...sources: Transcript[]): WordIndex => new WordIndex(sources.map((transcript, i) => ({ n: i + 1, transcript })));

export function seg(id: string, inWord: string, outWord: string, over: Partial<ModelSegment> = {}): ModelSegment {
  const src = inWord.split(":")[0]!;
  return { id, src, in_word: inWord, out_word: outWord, pad_in_ms: 150, pad_out_ms: 150, fade_ms: 30, audio_from: src, hold_after_ms: 0, protected_pauses: [], ...over };
}

/** A valid Divine Union EDL over sixBySix(): two segments, calm captions, a hook card. Pass segments (word ids) to change the cut. */
export function edlFixture(words: WordIndex, over: Partial<Omit<Edl, "segments">> & { segments?: ModelSegment[] } = {}): Edl {
  const { segments: model, ...rest } = over;
  const segments = (model ?? [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900, protected_pauses: [{ after_word: "s1:w18", ms: 900 }] })]).map((s) => ({
    ...s,
    ...segmentTimes(s, words),
  }));
  return {
    schema_version: EDL_SCHEMA_VERSION,
    piece_id: EDL_PIECE,
    order_id: EDL_ORDER,
    lane: "divine-union",
    series: null,
    version: 1,
    made_by: "director",
    recipe: { direct: "direct@1", brand: "divine-union@1", check: "check@1", mine: "mine@1" },
    fps: 30,
    sources: { s1: { source_id: EDL_SOURCE, sync_group: null, offset_sec: 0, drift_ppm: 0 } },
    segments,
    framing: { default: "auto", segments: {}, aspects: {}, shots: [] },
    captions: { mode: "calm", emphasis: ["s1:w6"], max_words: 6, lead_frames: 2 },
    beats: [{ id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura has been assessed.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 }],
    sound: { voice: "lane", bed: null, bed_db: -13, hits: [] },
    grade: "lane",
    pause_policy: "keep",
    variants: { hooks: [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: ["9:16"] },
    versions: [{ platform: "tiktok", hook: "h1", length: "full", aspect: "9:16", onscreen_text: "Your aura has been assessed.", ending: { kind: "loop", text: null }, recaption_of: null }],
    fills: [],
    chapters: [],
    assets: [{ id: "font-newsreader", kind: "font", license: "OFL", ai_generated: false, commercial_rights: false }],
    approve_odds: 0.55,
    enhance_asks: [],
    check: { ok: true, errors: [], warnings: [], flags: [], rules: "check@1", checked_at: "2026-11-17T12:00:00.000Z" },
    ...rest,
  };
}

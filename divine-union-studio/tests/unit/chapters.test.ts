// WP 1.6b: chapters for long-form, from the EDL's chapters on the version's timeline.
import { expect, test } from "vitest";
import { chapterClock, chaptersBlock, chaptersFor } from "../../stations/16-package/chapters.ts";
import { edlFixture, seg, timedTranscript, wordsOf } from "../helpers/edl.ts";

// 12 sentences of 6 words, each word 1 s with 1 s gaps: about 13 s a sentence.
const SENTENCES = Array.from({ length: 12 }, (_, i) => `Line ${i + 1} says one two three.`);
const words = wordsOf(timedTranscript(SENTENCES, { wordSec: 1, gapSec: 1, sentenceGapSec: 1 }));
const w = (sentence: number, k = 1) => `s1:w${(sentence - 1) * 6 + k}`;
const longEdl = (chapters: { at: string; title: string }[], over: Parameters<typeof edlFixture>[1] = {}) =>
  edlFixture(words, { segments: [seg("g1", w(1), w(12, 6))], chapters, ...over });

test("three chapters at least 10 s apart: the first moves to 00:00, the rest land on their words' output times", () => {
  const edl = longEdl([
    { at: w(1, 2), title: "The assessment" },
    { at: w(4), title: "The  findings" },
    { at: w(8), title: "What you owe" },
  ]);
  const ch = chaptersFor("youtube_long", edl, words, { hook: "h1", length: "full" });
  expect(ch.map((c) => c.title)).toEqual(["The assessment", "The findings", "What you owe"]);
  expect(ch[0]!.at_sec).toBe(0);
  // Sentence 4 starts 3 sentences of 12 s in, less the segment's 150 ms pad before word 1.
  expect(ch[1]!.at_sec).toBeCloseTo(36 + 0.15, 2);
  expect(chaptersBlock(ch)).toBe("00:00 The assessment\n00:36 The findings\n01:24 What you owe");
});

test("fewer than 3, one shorter than 10 s, or a platform with no chapters: none", () => {
  const two = longEdl([{ at: w(1), title: "A" }, { at: w(6), title: "B" }]);
  expect(chaptersFor("youtube_long", two, words, {})).toEqual([]);
  const short = longEdl([{ at: w(1), title: "A" }, { at: w(5), title: "B" }, { at: w(5, 4), title: "C" }]);
  expect(chaptersFor("youtube_long", short, words, {})).toEqual([]);
  const ok = longEdl([{ at: w(1), title: "A" }, { at: w(4), title: "B" }, { at: w(8), title: "C" }]);
  expect(chaptersFor("youtube_short", ok, words, {})).toEqual([]);
  expect(chaptersFor("tiktok", ok, words, {})).toEqual([]);
});

test("a chapter on a word the version drops doesn't count", () => {
  const edl = longEdl([{ at: w(1), title: "A" }, { at: w(4), title: "B" }, { at: w(8), title: "C" }], {});
  const cut = { ...edl, segments: [{ ...edl.segments[0]!, id: "g1" }], variants: { ...edl.variants, lengths: [{ id: "full", drop_segments: [] }, { id: "cut", drop_segments: ["g1"] }] } };
  expect(chaptersFor("youtube_long", cut, words, { length: "cut" })).toEqual([]);
});

test("the clock reads as YouTube wants it", () => {
  expect(chapterClock(0)).toBe("00:00");
  expect(chapterClock(65.9)).toBe("01:05");
  expect(chapterClock(3723)).toBe("1:02:03");
});

import { expect, test } from "vitest";
import { Transcript, hasWordTimings, syntheticTranscript, wordCountOf } from "../../shared/transcript.ts";

test("a text-only upload gets one untimed utterance", () => {
  const t = syntheticTranscript("  Tax the chakras.  ");
  expect(Transcript.parse(t)).toEqual({
    engine: "synthetic",
    duration_sec: 0,
    speakers: 1,
    utterances: [{ start: 0, end: 0, speaker: 0, text: "Tax the chakras.", words: [] }],
  });
  expect(hasWordTimings(t)).toBe(false);
  expect(wordCountOf(t)).toBe(3);
});

test("word counts come from word timings when there are any", () => {
  const t: Transcript = {
    engine: "deepgram",
    duration_sec: 2,
    speakers: 1,
    utterances: [
      { start: 0, end: 1, speaker: 0, text: "Per aura.", words: [{ word: "Per", start: 0, end: 0.4 }, { word: "aura.", start: 0.4, end: 1 }] },
    ],
  };
  expect(hasWordTimings(t)).toBe(true);
  expect(wordCountOf(t)).toBe(2);
});

test("a transcript with a bad engine name fails validation", () => {
  expect(Transcript.safeParse({ ...syntheticTranscript("x"), engine: "guess" }).success).toBe(false);
});

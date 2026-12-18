// Transcript lines (shared/transcript-lines.ts): sentences with ids, times,
// speakers and pause markers, kept at any length, about a third of the tokens.
import { expect, test } from "vitest";
import { estimateTokens, renderLines, skimLines, transcriptLines, wordId } from "../../shared/transcript-lines.ts";
import { syntheticTranscript, type Transcript } from "../../shared/transcript.ts";
import { renderTranscript } from "../../stations/03-story-brain/prompt.ts";

const words = (startAt: number, text: string, gapAfter: Record<number, number> = {}) => {
  let t = startAt;
  return text.split(" ").map((word, i) => {
    const w = { word, start: Number(t.toFixed(3)), end: Number((t + 0.25).toFixed(3)) };
    t += 0.3 + (gapAfter[i] ?? 0);
    return w;
  });
};

const T: Transcript = {
  engine: "deepgram",
  duration_sec: 20,
  speakers: 2,
  utterances: [
    { start: 1, end: 4, speaker: 0, text: "", words: words(1, "So the roof goes on Thursday. Probably.", { 5: 0.5 }) },
    { start: 6, end: 8, speaker: 1, text: "", words: words(6, "Um, which Thursday?") },
  ],
};

test("one line per sentence, with ids, times, speakers and pause markers", () => {
  const lines = transcriptLines(T, 2);
  expect(renderLines(lines)).toBe(
    ["s2:L1 @1.0 S0: So the roof goes on Thursday.", "s2:L2 @3.3 S0: Probably.", "s2:L3 @6.0 S1: Um, which Thursday?"].join("\n"),
  );
  expect(lines[0]).toMatchObject({ firstWord: "s2:w1", lastWord: "s2:w6", end: 2.75 });
  expect(lines[1]).toMatchObject({ firstWord: "s2:w7", lastWord: "s2:w7" });
  expect(lines[2]).toMatchObject({ firstWord: "s2:w8", lastWord: "s2:w10", speaker: 1 });
});

test("a pause of 0.3 s or more inside a sentence is written into it", () => {
  const t: Transcript = { ...T, utterances: [{ start: 0, end: 3, speaker: 1, text: "", words: words(0, "It is four hundred dollars.", { 1: 0.85 }) }] };
  expect(renderLines(transcriptLines(t, 1))).toBe("s1:L1 @0.0 S1: It is [p0.9] four hundred dollars.");
});

test("pauses and timing are kept past 30 minutes, unlike the story brain's long-recording form", () => {
  const late: Transcript = {
    engine: "deepgram",
    duration_sec: 3700,
    speakers: 1,
    utterances: [{ start: 3600, end: 3603, speaker: 0, text: "", words: words(3600, "Per aura. Every aura.", { 1: 1.2 }) }],
  };
  expect(renderLines(transcriptLines(late, 3))).toBe("s3:L1 @3600.0 S0: Per aura.\ns3:L2 @3601.8 S0: Every aura.");
});

test("ids are stable: the same transcript gives the same lines, and a word id finds its word", () => {
  const a = transcriptLines(T, 4);
  const b = transcriptLines(structuredClone(T), 4);
  expect(a).toEqual(b);
  const all = T.utterances.flatMap((u) => u.words);
  expect(all[7]?.word).toBe("Um,");
  expect(a[2]?.firstWord).toBe(wordId(4, 8));
});

test("a run-on sentence still breaks, and a transcript without word timings is one line per utterance", () => {
  const long = Array.from({ length: 90 }, (_, i) => `w${i}`).join(" ");
  const runOn: Transcript = { ...T, utterances: [{ start: 0, end: 30, speaker: 0, text: "", words: words(0, long) }] };
  expect(transcriptLines(runOn, 1)).toHaveLength(3);
  expect(renderLines(transcriptLines(syntheticTranscript("Make a pirate short."), 1))).toBe("s1:L1 @0.0 S0: Make a pirate short.");
});

test("about a third of the tokens of the word-by-word form, and the skim fits a budget", () => {
  const sentence = "We put the solar panels on the stern so the deck stays clear for the crew.";
  const many: Transcript = {
    engine: "deepgram",
    duration_sec: 600,
    speakers: 1,
    utterances: Array.from({ length: 60 }, (_, i) => ({ start: i * 10, end: i * 10 + 5, speaker: 0, text: sentence, words: words(i * 10, sentence) })),
  };
  const lines = renderLines(transcriptLines(many, 1));
  const raw = renderTranscript(many);
  expect(estimateTokens(lines) / estimateTokens(raw)).toBeLessThan(0.4);
  const skim = skimLines(transcriptLines(many, 1), 500);
  expect(skim.split("\n")).toHaveLength(60);
  expect(skim.split("\n")[0]).toBe("s1:L1 @0.0 S0: We put the solar panels on the stern so the deck stays ...");
  expect(estimateTokens(skim)).toBeLessThan(estimateTokens(lines));
  // Under budget, the skim is the full lines.
  expect(skimLines(transcriptLines(many, 1), 1e6)).toBe(lines);
  // F6: the planner's skim keeps each line's word range too.
  expect(skimLines(transcriptLines(many, 1), 500, { words: true }).split("\n")[1]).toBe("s1:L2 w17-w32 @10.0 S0: We put the solar panels on the stern so the deck stays ...");
});

test("F6: with words, each line shows its word range, the ids a fill or protected range names", () => {
  const lines = transcriptLines(T, 2);
  expect(renderLines(lines, { words: true })).toBe(
    ["s2:L1 w1-w6 @1.0 S0: So the roof goes on Thursday.", "s2:L2 w7-w7 @3.3 S0: Probably.", "s2:L3 w8-w10 @6.0 S1: Um, which Thursday?"].join("\n"),
  );
  // A transcript with no word timings has no range to show.
  expect(renderLines(transcriptLines({ ...T, utterances: [{ start: 0, end: 2, speaker: 0, text: "Hello there.", words: [] }] }, 1), { words: true })).toBe("s1:L1 @0.0 S0: Hello there.");
});

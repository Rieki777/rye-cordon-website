// WP 1.6b: SRT and VTT from a variant's cues, on its output timeline.
import { expect, test } from "vitest";
import { captionCues, timeline } from "../../shared/edl.ts";
import { captionsFormatsOf, fileCues, toSrt, toVtt } from "../../stations/16-package/captions-files.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const cue = (start: number, end: number, text: string) => ({ words: [], text, emphasis: [], start, end, segment: "g1" });

test("SRT is numbered, comma milliseconds, a blank line between cues", () => {
  expect(toSrt([cue(0, 1.5, "There is a tax"), cue(1.5, 3.25, "on auras.")])).toBe(
    "1\n00:00:00,000 --> 00:00:01,500\nThere is a tax\n\n2\n00:00:01,500 --> 00:00:03,250\non auras.\n",
  );
});

test("VTT has its header and dot milliseconds, and passes hours", () => {
  expect(toVtt([cue(3661.0042, 3662.5, "An hour in.")])).toBe("WEBVTT\n\n01:01:01.004 --> 01:01:02.500\nAn hour in.\n");
});

test("VTT escapes & and < (and >) in cue text; SRT keeps the words as said", () => {
  expect(toVtt([cue(0, 1, "Fees & dues <3 > all")])).toBe("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nFees &amp; dues &lt;3 &gt; all\n");
  expect(toSrt([cue(0, 1, "Fees & dues")])).toBe("1\n00:00:00,000 --> 00:00:01,000\nFees & dues\n");
});

test("cues never overlap, empty ones go, a zero-length cue gets a millisecond", () => {
  expect(fileCues([cue(2, 3, "b"), cue(0, 2.5, "a  \n line"), cue(4, 4, "c"), cue(5, 6, "  ")])).toEqual([
    { start: 0, end: 2, text: "a line" },
    { start: 2, end: 3, text: "b" },
    { start: 4, end: 4.001, text: "c" },
  ]);
});

test("timing follows the output timeline: a cue after a cut starts where its segment plays", () => {
  const words = wordsOf(sixBySix());
  const edl = edlFixture(words);
  const cues = captionCues(edl, words);
  const tl = timeline(edl);
  const second = cues.find((c) => c.segment === "g2")!;
  // g2 starts on the output timeline where g1 ends, not at its source time.
  expect(second.start).toBeGreaterThanOrEqual(tl[1]!.start);
  expect(second.start).toBeLessThan(tl[1]!.start + 0.5);
  const srt = toSrt(cues);
  expect(srt.split("\n\n")).toHaveLength(cues.length);
  expect(srt).toMatch(/^1\n00:00:00,\d{3} --> /);
  for (const block of toVtt(cues).split("\n\n").slice(1)) expect(block).toMatch(/^\d\d:\d\d:\d\d\.\d{3} --> \d\d:\d\d:\d\d\.\d{3}\n.+/);
});

test("only the platforms that take a captions file get one", () => {
  expect(captionsFormatsOf("youtube_long")).toEqual(["srt", "vtt"]);
  expect(captionsFormatsOf("linkedin")).toEqual(["srt"]);
  expect(captionsFormatsOf("x")).toEqual(["srt", "vtt"]);
  expect(captionsFormatsOf("tiktok")).toEqual([]);
  expect(captionsFormatsOf("instagram_reel")).toEqual([]);
});

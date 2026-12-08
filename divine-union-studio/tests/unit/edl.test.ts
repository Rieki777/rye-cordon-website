// The EDL v3 contract (WP 1.4): the zod round trip, word ids to output times
// after the cuts, a moved cut keeping its beats, variants, captions and frame pins.
import { describe, expect, test } from "vitest";
import {
  Edl,
  MERGE_EXTRA,
  ModelEdl,
  WordIndex,
  beatWindows,
  captionCues,
  edlKey,
  locate,
  outputTime,
  parseEdl,
  readingTimeSec,
  segmentTimes,
  timeline,
  timelineDuration,
  viewerTexts,
} from "../../shared/edl.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import { EdlOps } from "../../shared/edl.ts";
import { transcriptLines } from "../../shared/transcript-lines.ts";
import { applyEdlOps } from "../../stations/12-direct/ops.ts";
import { BadAnchors, buildEdl, toModel, type EdlMeta } from "../../stations/12-direct/times.ts";
import { EDL_ORDER, EDL_PIECE, edlFixture, seg, sixBySix, timedTranscript, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());
const metaOf = (e: Edl): EdlMeta => ({ piece_id: e.piece_id, order_id: e.order_id, lane: e.lane, series: e.series, version: e.version, made_by: e.made_by, recipe: e.recipe, fps: e.fps, sources: e.sources, assets: e.assets });

describe("the contract", () => {
  test("an EDL survives JSON and the schema unchanged", () => {
    const edl = edlFixture(words);
    expect(Edl.parse(JSON.parse(JSON.stringify(edl)))).toEqual(edl);
    expect(parseEdl(edl)).toEqual({ ok: true, edl });
  });

  test("a wrong version, a text anchor or a time from nowhere is refused", () => {
    const edl = edlFixture(words);
    expect(parseEdl({ ...edl, schema_version: 2 }).ok).toBe(false);
    const textAnchor = parseEdl({ ...edl, beats: [{ ...edl.beats[0]!, at: "aura" }] });
    expect(textAnchor.ok).toBe(false);
    if (!textAnchor.ok) expect(textAnchor.errors.join(" ")).toContain("a word id is s{n}:w{k}");
    const { in: _in, ...noTimes } = edl.segments[0]!;
    expect(parseEdl({ ...edl, segments: [noTimes] }).ok).toBe(false);
  });

  test("the contract itself refuses a segment that runs backwards, a source it doesn't list, and words of another source", () => {
    const edl = edlFixture(words);
    const g1 = edl.segments[0]!;
    const fails = (segments: unknown[]) => {
      const res = parseEdl({ ...edl, segments });
      return res.ok ? [] : res.errors;
    };
    expect(fails([{ ...g1, in: 7, out: 6 }]).join(" ")).toContain("in 7 is after out 6");
    expect(fails([{ ...g1, src: "s4", audio_from: "s4", in_word: "s4:w1", out_word: "s4:w6" }]).join(" ")).toContain("s4 is not in sources");
    expect(fails([{ ...g1, audio_from: "s3" }]).join(" ")).toContain("audio_from s3 is not in sources");
    expect(fails([{ ...g1, out_word: "s2:w12" }]).join(" ")).toContain("out_word s2:w12 is not a word of s1");
  });

  test("the model part has no times and no ids code fills, and turns into a plain JSON schema", () => {
    const shape = ModelEdl.shape;
    expect(Object.keys(shape)).not.toContain("check");
    expect(Object.keys(shape)).not.toContain("sources");
    expect(Object.keys(ModelEdl.shape.segments.element.shape)).not.toContain("in");
    const schema = JSON.stringify(plainJsonSchema(ModelEdl));
    expect(schema).not.toContain("minimum");
    expect(schema).toContain("in_word");
  });

  test("the EDL's key", () => {
    expect(edlKey(EDL_ORDER, EDL_PIECE, 3)).toBe(`orders/${EDL_ORDER}/pieces/${EDL_PIECE}/edl-v3.json`);
  });
});

describe("words", () => {
  test("word ids count across utterances the way transcript lines do", () => {
    const t = sixBySix();
    const lines = transcriptLines(t, 1);
    expect(lines[2]).toMatchObject({ firstWord: "s1:w13", lastWord: "s1:w18" });
    expect(words.get("s1:w13")).toMatchObject({ text: "It", start: 7.6, end: 7.9, line: "s1:L3", src: "s1" });
    expect(words.next("s1:w18")?.id).toBe("s1:w19");
    expect(words.prev("s1:w1")).toBeUndefined();
    expect(words.range("s1:w13", "s1:w15").map((w) => w.text)).toEqual(["It", "is", "four"]);
  });

  test("segment times come from the words: pads before, the larger of pad and hold after", () => {
    expect(segmentTimes(seg("g1", "s1:w1", "s1:w6"), words)).toEqual({ in: 0.85, out: 3.45 });
    expect(segmentTimes(seg("g2", "s1:w13", "s1:w18", { hold_after_ms: 900 }), words)).toEqual({ in: 7.45, out: 10.8 });
    expect(() => segmentTimes(seg("g3", "s1:w1", "s1:w99"), words)).toThrow(/not in the transcripts/);
  });
});

describe("the output timeline", () => {
  test("word ids become output times after the cuts", () => {
    const edl = edlFixture(words);
    const tl = timeline(edl);
    expect(tl.map((t) => [t.segment.id, t.start, t.end])).toEqual([
      ["g1", 0, 5.9],
      ["g2", 5.9, 9.25],
    ]);
    expect(outputTime(tl, words, "s1:w1")).toBe(0.15);
    expect(outputTime(tl, words, "s1:w13")).toBe(6.05);
    expect(outputTime(tl, words, "s1:w18", "end")).toBe(8.35);
    // A word the cut leaves out has no output time.
    expect(outputTime(tl, words, "s1:w30")).toBeNull();
  });

  test("a moved cut keeps its beats on their words", () => {
    const before = edlFixture(words, { beats: [{ id: "b2", kind: "lower_third", at: "s1:w14", text: "Divine Father", who: "father", cta: null, motion: "fade", duration: 0.7, hold_sec: 1 }] });
    expect(beatWindows(before, words)[0]?.start).toBe(6.45);
    // Rye's Redo trims the first word of g2: the beat moves with w14, never stranded at 6.45.
    const after = edlFixture(words, {
      beats: before.beats,
      segments: [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w14", "s1:w18", { hold_after_ms: 900 })],
    });
    expect(beatWindows(after, words)[0]?.start).toBe(6.05);
    // A cut that drops its word drops the beat from that version.
    const dropped = edlFixture(words, { beats: before.beats, segments: [seg("g1", "s1:w1", "s1:w12")] });
    expect(beatWindows(dropped, words)).toEqual([]);
  });

  test("a length variant drops segments and a hook variant opens cold on its segment", () => {
    const edl = edlFixture(words, {
      segments: [seg("g1", "s1:w1", "s1:w6"), seg("g2", "s1:w7", "s1:w12"), seg("g3", "s1:w13", "s1:w18")],
      variants: {
        hooks: [
          { id: "h1", hook_card: null, open_segment: null },
          { id: "h2", hook_card: "Per aura.", open_segment: "g3" },
        ],
        lengths: [
          { id: "full", drop_segments: [] },
          { id: "L5", drop_segments: ["g2"] },
        ],
        aspects: ["9:16"],
      },
    });
    expect(timeline(edl).map((t) => t.segment.id)).toEqual(["g1", "g2", "g3"]);
    expect(timeline(edl, { length: "L5" }).map((t) => t.segment.id)).toEqual(["g1", "g3"]);
    expect(timeline(edl, { hook: "h2", length: "L5" }).map((t) => t.segment.id)).toEqual(["g3", "g1"]);
    expect(timelineDuration(timeline(edl, { length: "L5" }))).toBeLessThan(timelineDuration(timeline(edl)));
  });

  test("an end card with no anchor sits at the end", () => {
    const edl = edlFixture(words, { beats: [{ id: "e", kind: "end_card", at: null, text: "Now booking.", who: null, cta: "Field Adjacency from $111,111.", motion: "fade", duration: 0.7, hold_sec: 1.5 }] });
    const [w] = beatWindows(edl, words);
    expect(w?.end).toBeCloseTo(9.25, 5);
    expect(w?.exit[1]).toBeCloseTo(9.25, 5);
    expect(w!.enter[1] - w!.enter[0]).toBeCloseTo(0.7, 5);
    expect(w!.exit[1] - w!.exit[0]).toBeCloseTo(0.42, 5);
  });
});

describe("captions", () => {
  test("calm phrases of at most max_words, never across a join, in on the word minus the lead", () => {
    const edl = edlFixture(words, { captions: { mode: "calm", emphasis: ["s1:w6"], max_words: 4, lead_frames: 2 } });
    const cues = captionCues(edl, words);
    // F7: "this morning." at the segment's end is too quick to read alone, so it joins the phrase before (max_words plus at most 2).
    expect(cues.every((c) => c.words.length <= 4 + MERGE_EXTRA)).toBe(true);
    expect(cues.map((c) => c.words.length)).toEqual([4, 2, 6, 4, 2]);
    expect(cues.map((c) => c.segment)).toEqual(["g1", "g1", "g1", "g2", "g2"]);
    // First word at 0.15 s on the output, two frames early.
    expect(cues[0]?.start).toBeCloseTo(0.15 - 2 / 30, 2);
    expect(cues.find((c) => c.words.includes("s1:w6"))?.emphasis).toEqual(["s1:w6"]);
    // One at a time: each ends before the next starts.
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.start).toBeGreaterThanOrEqual(cues[i - 1]!.end);
  });

  test("a phrase stays open past a sentence end until it has had its reading time", () => {
    // Fast speech, short sentences: "Yes." alone would be on screen too briefly.
    const fast = timedTranscript(["Yes.", "It is real.", "Per aura."], { wordSec: 0.2, gapSec: 0.05, sentenceGapSec: 0.1 });
    const w = wordsOf(fast);
    const edl = edlFixture(w, { segments: [seg("g1", "s1:w1", "s1:w6", { pad_in_ms: 120, pad_out_ms: 120 })], beats: [], captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 0 } });
    const cues = captionCues(edl, w);
    expect(cues[0]?.text).not.toBe("Yes.");
    for (const c of cues.slice(0, -1)) expect(c.end - c.start).toBeGreaterThanOrEqual(readingTimeSec(c.text) - 1e-9);
  });

  test("captions off: no cues", () => {
    expect(captionCues(edlFixture(words, { captions: { mode: "none", emphasis: [], max_words: 6, lead_frames: 0 } }), words)).toEqual([]);
  });
});

test("a frame pin maps to its segment, word and beats", () => {
  const edl = edlFixture(words);
  expect(locate(edl, words, 0.5)).toEqual({ segment: "g1", word: "s1:w1", beats: ["b1"] });
  expect(locate(edl, words, 6.5)).toMatchObject({ segment: "g2", word: "s1:w14", beats: [] });
  expect(locate(edl, words, 99)).toMatchObject({ segment: "g2" });
});

test("every text a viewer reads is listed with where it is", () => {
  const edl = edlFixture(words, { chapters: [{ at: "s1:w1", title: "I. The Unburdening" }] });
  expect(viewerTexts(edl)).toEqual([
    ["beat b1", "Your aura has been assessed."],
    ["the tiktok on-screen text", "Your aura has been assessed."],
    ["chapter at s1:w1", "I. The Unburdening"],
  ]);
});

test("a 3-hour transcript is indexed in one pass, fast", () => {
  // About 27,000 words: three hours at two and a half words a second.
  const sentences = Array.from({ length: 4500 }, (_, i) => `Line ${i} has six words here.`);
  const t = timedTranscript(sentences, { wordSec: 0.3, gapSec: 0.1, sentenceGapSec: 0.4 });
  expect(t.duration_sec).toBeGreaterThan(3 * 3600 - 600);
  const started = performance.now();
  const big = wordsOf(t);
  const ms = performance.now() - started;
  expect(big.of("s1")).toHaveLength(27000);
  expect(big.get("s1:w26995")?.line).toBe("s1:L4500");
  expect(big.get("s1:w7")?.line).toBe("s1:L2");
  expect(ms).toBeLessThan(1500);
});

test("a second source has its own words", () => {
  const two = new WordIndex([
    { n: 1, transcript: sixBySix() },
    { n: 2, transcript: timedTranscript(["Hello from the other phone."]) },
  ]);
  expect(two.get("s2:w1")?.text).toBe("Hello");
  expect(two.of("s2")).toHaveLength(5);
});

describe("applyEdlOps", () => {
  const base = () => toModel(edlFixture(words, { segments: [seg("g1", "s1:w1", "s1:w6"), seg("g2", "s1:w7", "s1:w12"), seg("g3", "s1:w13", "s1:w18", { hold_after_ms: 900 })] }));

  test("moves a cut, drops and reorders segments, and rebuilds times from the words", () => {
    const res = applyEdlOps(base(), [
      { op: "set_segment", segment: "g3", set: { in_word: "s1:w14" } },
      { op: "drop_segment", segment: "g2" },
      { op: "move_segment", segment: "g3", after: null },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.model.segments.map((s) => [s.id, s.in_word])).toEqual([
      ["g3", "s1:w14"],
      ["g1", "s1:w1"],
    ]);
    const edl = buildEdl(res.model, metaOf(edlFixture(words)), words);
    // F7: the 150 ms pad before w14 would start inside w13 (100 ms gap), so it is cut to the 80 ms there is room for.
    expect(edl.segments[0]).toMatchObject({ in: 7.92, out: 10.8, pad_in_ms: 80 });
  });

  test("beats, captions, hooks, versions, sound and framing", () => {
    const res = applyEdlOps(base(), [
      { op: "set_beat", beat: "b1", set: { text: "Per aura." } },
      { op: "add_beat", beat: { id: "e", kind: "end_card", at: null, text: "Now booking.", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.5 } },
      { op: "set_captions", set: { max_words: 5 } },
      { op: "set_hook", hook: "h2", hook_card: "Your aura is overdue.", open_segment: "g3" },
      { op: "set_version", platform: "tiktok", set: { hook: "h2" } },
      { op: "set_sound", set: { bed_db: -14 } },
      { op: "set_framing", segment: "g2", mode: "speaker" },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.model.beats.map((b) => b.text)).toEqual(["Per aura.", "Now booking."]);
    expect(res.model.captions.max_words).toBe(5);
    expect(res.model.variants.hooks.map((h) => h.id)).toEqual(["h1", "h2"]);
    expect(res.model.versions[0]?.hook).toBe("h2");
    expect(res.model.sound.bed_db).toBe(-14);
    expect(res.model.framing.per_segment).toEqual([{ segment: "g2", mode: "speaker" }]);
  });

  test("an op that doesn't apply is named and nothing changes", () => {
    const before = base();
    const res = applyEdlOps(before, [{ op: "drop_segment", segment: "g9" }, { op: "remove_beat", beat: "zz" }, { op: "set_version", platform: "linkedin", set: { hook: "h1" } }]);
    expect(res).toEqual({ ok: false, errors: ["op 1 (drop_segment): no segment g9", "op 2 (remove_beat): no beat zz", "op 3 (set_version): no linkedin version"] });
    expect(before.segments).toHaveLength(3);
  });

  test("add_version restores a platform once, and set_length makes or changes a length variant", () => {
    const v = { platform: "youtube_short" as const, hook: "h1", length: "L1", aspect: "9:16" as const, onscreen_text: "Per aura.", ending: { kind: "button" as const, text: null }, recaption_of: null };
    const res = applyEdlOps(base(), [{ op: "set_length", length: "L1", drop_segments: ["g2"] }, { op: "add_version", version: v }]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.model.variants.lengths).toEqual([{ id: "full", drop_segments: [] }, { id: "L1", drop_segments: ["g2"] }]);
    expect(res.model.versions.map((x) => x.platform)).toEqual(["tiktok", "youtube_short"]);
    expect(applyEdlOps(res.model, [{ op: "add_version", version: { ...v, platform: "tiktok" } }])).toEqual({ ok: false, errors: ["op 1 (add_version): tiktok has a version; use set_version"] });
    expect(applyEdlOps(res.model, [{ op: "set_length", length: "L2", drop_segments: ["g9"] }])).toEqual({ ok: false, errors: ["op 1 (set_length): no segment g9"] });
  });

  test("ops parse from JSON", () => {
    expect(EdlOps.safeParse([{ op: "drop_segment", segment: "g1" }]).success).toBe(true);
    expect(EdlOps.safeParse([{ op: "explode" }]).success).toBe(false);
  });
});

describe("buildEdl", () => {
  test("times come from the words and a moment's hold can't come out smaller", () => {
    const model = toModel(edlFixture(words));
    model.segments[1] = { ...model.segments[1]!, hold_after_ms: 200, protected_pauses: [] };
    const edl = buildEdl(model, metaOf(edlFixture(words)), words, [{ src: "s1", in_word: "s1:w13", out_word: "s1:w18", end_hold_ms: 900 }]);
    expect(edl.segments[1]).toMatchObject({ hold_after_ms: 900, protected_pauses: [{ after_word: "s1:w18", ms: 900 }], out: 10.8 });
    expect(edl.enhance_asks).toEqual([
      { src: "s1", in: 0.85, out: 6.75 },
      { src: "s1", in: 7.45, out: 10.8 },
    ]);
  });

  test("a segment on a word nobody said can't become an EDL", () => {
    const model = toModel(edlFixture(words));
    model.segments[0] = { ...model.segments[0]!, out_word: "s1:w400" };
    expect(() => buildEdl(model, metaOf(edlFixture(words)), words)).toThrow(BadAnchors);
  });

  test("toModel and buildEdl round trip an EDL", () => {
    const edl = edlFixture(words, { framing: { default: "auto", segments: { g2: "speaker" }, aspects: { "16:9": "fit" }, shots: [] } });
    const again = buildEdl(toModel(edl), metaOf(edl), words);
    expect({ ...again, check: edl.check, enhance_asks: [] }).toEqual(edl);
    expect(again.enhance_asks).toHaveLength(2);
  });
});

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Edit, Segment } from "../../shared/contract.ts";
import {
  FADE_SAMPLES,
  FfmpegRenderer,
  buildGraph,
  cutFades,
  ffmpegArgs,
  fontsSelected,
  framingGraph,
  inputPlan,
  longformFraming,
  parseLoudnorm,
  parseProbe,
  renderFailure,
  runProcess,
  shortFraming,
  sourceSummary,
  stderrTail,
  stereoStep,
  toneMapFor,
  toneMapSize,
  type GraphOptions,
  type RunLimits,
  type Runner,
  type SourceProbe,
} from "../../stations/04-cut/ffmpeg.ts";
import {
  FPS,
  LAYOUT,
  LONGFORM_SIZE,
  SHORT_SIZE,
  buildAss,
  buildSrt,
  escapeFilterValue,
  filterPath,
  framesBetween,
  framesToSamples,
  gridSegments,
  keepSegments,
  keptRanges,
  longformInputs,
  phrases,
  retime,
  snapToGrid,
  srtCues,
  subtractRanges,
  totalDuration,
} from "../../stations/04-cut/plan.ts";
import type { Probe, TimedWord } from "../../stations/04-cut/renderer.ts";

const FRAME = 1 / FPS;
const W: TimedWord[] = [
  { word: "one", start: 1.0, end: 1.4 },
  { word: "two", start: 1.6, end: 2.0 }, // gap 0.2: always kept
  { word: "three", start: 3.5, end: 3.9 }, // gap 1.5: shortened by tight and tighter
  { word: "four", start: 4.45, end: 4.8 }, // gap 0.55: kept by tight, shortened by tighter
  { word: "five", start: 6.0, end: 6.3 }, // gap 1.2: shortened unless kept
];
const natural = { pace: "natural", keep_pauses: [] } as const;
const tight = { pace: "tight", keep_pauses: [] } as const;
const tighter = { pace: "tighter", keep_pauses: [] } as const;

const onGrid = (segs: Segment[], anchor: number): boolean =>
  segs.every((s) => [s.start, s.end].every((t) => Math.abs((t - anchor) * FPS - Math.round((t - anchor) * FPS)) < 1e-4));
const gapsBetween = (ws: TimedWord[]): number[] => ws.slice(1).map((w, i) => +(w.start - (ws[i] as TimedWord).end).toFixed(4));
const covered = (segs: Segment[], a: number, b: number): boolean => segs.some((s) => s.start <= a + 1e-9 && s.end >= b - 1e-9);

describe("the frame grid", () => {
  test("frames count from the seek point, with float noise absorbed", () => {
    expect(framesBetween(4, 5)).toBe(30);
    expect(framesBetween(0, 7.0 - 6.3 + 0.3, "floor")).toBe(30);
    expect(framesBetween(0, 0.05, "floor")).toBe(1);
    expect(framesBetween(0, 0.05, "ceil")).toBe(2);
    expect(framesBetween(0, 0.05)).toBe(2);
  });
  test("snapping lands on the grid anchored at the seek point", () => {
    expect(snapToGrid(0.5, 1.01)).toBe(1);
    expect(snapToGrid(0.5, 1.01, "ceil")).toBeCloseTo(0.5 + 16 / 30, 6);
    expect(snapToGrid(0.51, 1.0, "floor")).toBeCloseTo(0.51 + 14 / 30, 6);
  });
  test("one frame is exactly 1600 samples at 48 kHz", () => {
    expect(framesToSamples(1)).toBe(1600);
    expect(framesToSamples(30)).toBe(48_000);
  });
  test("total duration adds the kept ranges", () => {
    expect(totalDuration([{ start: 1, end: 2.5 }, { start: 4, end: 4.1 }])).toBe(1.6);
  });
});

describe("keepSegments", () => {
  test("natural keeps the whole window, its end floored onto the grid", () => {
    expect(keepSegments(W, 0.5, 7.0, natural)).toEqual([{ start: 0.5, end: 7 }]);
    const s = keepSegments(W, 0.5, 7.01, natural);
    expect(s).toHaveLength(1);
    expect(onGrid(s, 0.5)).toBe(true);
  });

  test("tight shortens gaps over 0.7 s to 0.25 s and never clips a word", () => {
    const segs = keepSegments(W, 0.5, 7.0, tight);
    expect(onGrid(segs, 0.5)).toBe(true);
    expect(segs.every((s) => s.end - s.start >= 0.08)).toBe(true);
    for (const w of W) expect(covered(segs, w.start - 0.05, w.end + 0.05)).toBe(true);
    const g = gapsBetween(retime(W, segs));
    expect(g[0]).toBe(0.2);
    expect(Math.abs((g[1] as number) - 0.25)).toBeLessThanOrEqual(FRAME + 1e-6);
    expect(g[2]).toBe(0.55);
    expect(Math.abs((g[3] as number) - 0.25)).toBeLessThanOrEqual(FRAME + 1e-6);
    expect(totalDuration(segs)).toBeCloseTo(6.5 - (1.5 - (g[1] as number)) - (1.2 - (g[3] as number)), 3);
    // A 0.7 s tail is not longer than 0.7 s, so it stays.
    expect(segs.at(-1)?.end).toBe(7);
  });

  test("tighter shortens gaps over 0.45 s to 0.15 s", () => {
    const g = gapsBetween(retime(W, keepSegments(W, 0.5, 7.0, tighter)));
    expect(g[0]).toBe(0.2);
    for (const i of [1, 2, 3]) expect(Math.abs((g[i] as number) - 0.15)).toBeLessThanOrEqual(FRAME + 1e-6);
  });

  test("keep_pauses are never shortened, and the other gaps still are", () => {
    const segs = keepSegments(W, 0.5, 7.0, { pace: "tight", keep_pauses: [{ start: 4.8, end: 6.0 }] });
    const g = gapsBetween(retime(W, segs));
    expect(g[3]).toBeCloseTo(1.2, 6);
    expect(covered(segs, 4.8, 6.0)).toBe(true);
    expect(Math.abs((g[1] as number) - 0.25)).toBeLessThanOrEqual(FRAME + 1e-6);
  });

  test("a tiny kept pause inside a cut survives, widened to 0.08 s", () => {
    const segs = keepSegments(W, 0.5, 7.0, { pace: "tight", keep_pauses: [{ start: 2.9, end: 2.93 }] });
    expect(covered(segs, 2.9, 2.93)).toBe(true);
    expect(segs.every((s) => s.end - s.start >= 0.08 - 1e-9)).toBe(true);
    expect(onGrid(segs, 0.5)).toBe(true);
  });

  test("a long lead-in and tail are trimmed; what is left is one piece", () => {
    const segs = keepSegments([{ word: "hi", start: 3.0, end: 3.4 }], 0.0, 6.0, tight);
    expect(segs).toHaveLength(1);
    const [only] = segs as [Segment];
    expect(only.start).toBeGreaterThanOrEqual(2.8);
    expect(only.start).toBeLessThanOrEqual(2.9);
    expect(only.end).toBeGreaterThanOrEqual(3.5);
    expect(only.end).toBeLessThanOrEqual(3.6);
  });

  test("a window that cuts through words keeps their parts inside it", () => {
    const segs = keepSegments(W, 1.2, 3.7, natural);
    const r = retime(W, segs);
    expect(r.map((w) => w.word)).toEqual(["one", "two", "three"]);
    expect(r[0]?.start).toBe(0);
    expect(r[2]?.end).toBeCloseTo(2.5, 6);
  });

  test("no words (a text idea, or whisper without timings): the whole window is one segment at any pace", () => {
    expect(keepSegments([], 2, 9.5, tighter)).toEqual([{ start: 2, end: 9.5 }]);
    expect(keepSegments(W, 20, 30, tight)).toEqual([{ start: 20, end: 30 }]);
  });

  test("overlapping word timings never open a gap inside a word", () => {
    const ws = [
      { word: "long", start: 1.0, end: 4.0 },
      { word: "inside", start: 1.5, end: 1.8 },
      { word: "after", start: 4.2, end: 4.5 },
    ];
    expect(keepSegments(ws, 0.5, 5, tighter)).toHaveLength(1);
  });

  test("a window too short to cut is refused", () => {
    expect(() => keepSegments(W, 5, 5, natural)).toThrow(/bad clip window/);
    expect(() => keepSegments(W, 5, 5.05, natural)).toThrow(/too short/);
  });
});

describe("keptRanges", () => {
  test("a silent sliver under 0.08 s is dropped", () => {
    const kept = keptRanges(0, 10, [{ start: 0.5, end: 2 }, { start: 2.05, end: 5 }], []);
    expect(kept).toEqual([{ start: 0, end: 0.5 }, { start: 5, end: 10 }]);
  });
  test("a sliver holding speech is widened to 0.08 s instead", () => {
    const kept = keptRanges(0, 10, [{ start: 0.5, end: 2 }, { start: 2.05, end: 5 }], [{ start: 2.01, end: 2.04 }]);
    expect(kept).toHaveLength(3);
    const middle = kept[1] as Segment;
    expect(middle.end - middle.start).toBeGreaterThanOrEqual(0.08 - 1e-9);
    expect(onGrid(kept, 0)).toBe(true);
  });
  test("pieces closer than 0.1 s merge, since that cut isn't worth a join", () => {
    expect(keptRanges(0, 3, [{ start: 1, end: 1 + 2 / 30 }], [])).toEqual([{ start: 0, end: 3 }]);
    expect(keptRanges(0, 3, [{ start: 1, end: 1.2 }], [])).toEqual([{ start: 0, end: 1 }, { start: 1.2, end: 3 }]);
  });
  test("subtractRanges takes every hole out", () => {
    expect(subtractRanges({ start: 0, end: 10 }, [{ start: 2, end: 3 }, { start: 5, end: 12 }])).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 5 },
    ]);
  });
});

describe("long-form segments", () => {
  test("each keeps whole frames from its own start; past the source it is cut short, under a frame it drops out", () => {
    expect(gridSegments([{ start: 12.4, end: 58.0 }], 3600)).toEqual([{ start: 12.4, end: 58.0 }]);
    const [a] = gridSegments([{ start: 1.234, end: 2.25 }], 3600) as [Segment];
    expect(framesBetween(a.start, a.end, "floor")).toBe(30);
    expect(a.start).toBe(1.234);
    expect(gridSegments([{ start: 50, end: 70 }], 60)).toEqual([{ start: 50, end: 60 }]);
    expect(gridSegments([{ start: 5, end: 5.02 }, { start: 70, end: 80 }], 60)).toEqual([]);
  });

  test("one input per segment, so far-apart segments never decode what lies between", () => {
    const segs = gridSegments([{ start: 10, end: 20 }, { start: 900, end: 930 }, { start: 3000, end: 3010 }], 3600);
    const groups = longformInputs(segs);
    expect(groups.map((g) => g.at)).toEqual([10, 900, 3000]);
    expect(groups.flatMap((g) => g.segments)).toEqual(segs);
  });

  test("past the input cap, the closest neighbors share an input and keep their lengths", () => {
    const segs = gridSegments(
      [
        { start: 0, end: 2 },
        { start: 2.51, end: 4 }, // 0.51 s after the first: the closest pair
        { start: 100, end: 101 },
        { start: 200, end: 203 },
      ],
      3600,
    );
    const groups = longformInputs(segs, 3);
    expect(groups).toHaveLength(3);
    const first = groups[0] as { at: number; segments: Segment[] };
    expect(first.at).toBe(0);
    expect(first.segments).toHaveLength(2);
    const moved = first.segments[1] as Segment;
    expect(Math.abs(moved.start - 2.51)).toBeLessThanOrEqual(FRAME / 2 + 1e-6);
    expect(onGrid(first.segments, 0)).toBe(true);
    expect(totalDuration(groups.flatMap((g) => g.segments))).toBeCloseTo(totalDuration(segs), 6);
  });
});

describe("retime", () => {
  test("drops words inside removed gaps and keeps the kept part of a straddler", () => {
    const segs = [{ start: 0, end: 1 }, { start: 2, end: 3 }];
    const r = retime(
      [
        { word: "a", start: 0.2, end: 0.5 },
        { word: "gone", start: 1.2, end: 1.5 },
        { word: "c", start: 2.1, end: 2.4 },
        { word: "d", start: 0.9, end: 2.2 },
      ],
      segs,
    );
    expect(r).toEqual([
      { word: "a", start: 0.2, end: 0.5 },
      { word: "d", start: 0.9, end: 1.2 },
      { word: "c", start: 1.1, end: 1.4 },
    ]);
  });
  test("segments far apart in the source play back to back", () => {
    const r = retime([{ word: "late", start: 901, end: 901.5 }], [{ start: 10, end: 20 }, { start: 900, end: 910 }]);
    expect(r).toEqual([{ word: "late", start: 11, end: 11.5 }]);
  });
});

describe("phrases", () => {
  const timed = (text: string, step = 0.3): TimedWord[] =>
    text.split(" ").map((word, i) => ({ word, start: i * step, end: i * step + step - 0.05 }));

  test("1 to 4 words, split evenly, with breaks at sentence and clause marks", () => {
    const p = phrases(timed("So here is the thing nobody tells you. Okay")).map((x) => x.map((w) => w.word).join(" "));
    expect(p).toEqual(["So here is the", "thing nobody", "tells you.", "Okay"]);
    const clause = phrases(timed("Well, honestly\u2014 it works")).map((x) => x.length);
    expect(clause).toEqual([1, 1, 2]);
  });
  test("a pause over 0.35 s starts a new phrase", () => {
    expect(phrases([{ word: "a", start: 0, end: 0.2 }, { word: "b", start: 1.0, end: 1.2 }])).toHaveLength(2);
    expect(phrases([{ word: "a", start: 0, end: 0.2 }, { word: "b", start: 0.4, end: 0.6 }])).toHaveLength(1);
  });
  test("a phrase too long for one line halves until it fits in 20 characters", () => {
    const p = phrases(timed("extraordinary unbelievable magnificent")).map((x) => x.map((w) => w.word).join(" "));
    expect(p.every((s) => s.length <= 20 || !s.includes(" "))).toBe(true);
    expect(p).toHaveLength(3);
  });
});

type Event = { layer: number; start: number; end: number; style: string; marginV: number; text: string };
const events = (ass: string): Event[] =>
  ass
    .split("\n")
    .filter((l) => l.startsWith("Dialogue:"))
    .map((l) => {
      const f = l.slice(10).split(",");
      const cs = (s: string): number => {
        const [h, m, sec] = s.split(":");
        return Math.round((Number(h) * 3600 + Number(m) * 60 + Number(sec)) * 100);
      };
      return { layer: Number(f[0]), start: cs(f[1] as string), end: cs(f[2] as string), style: f[3] as string, marginV: Number(f[7]), text: f.slice(9).join(",") };
    });
const styleOf = (ass: string, name: string): string[] => (ass.split("\n").find((l) => l.startsWith(`Style: ${name},`)) ?? "").split(",");

describe("buildAss", () => {
  const three: TimedWord[] = [
    { word: "you", start: 0.5, end: 0.7 },
    { word: "need", start: 0.75, end: 1.0 },
    { word: "this.", start: 1.05, end: 1.4 },
  ];

  test("karaoke: one event per word, back to back, each with only the current word in yellow", () => {
    const ev = events(buildAss(three, { captions: "karaoke", position: "low", duration: 5 }) ?? "");
    expect(ev).toHaveLength(3);
    for (const [i, e] of ev.entries()) {
      expect(e.text.match(/\\1c&H00E5FF&/g)).toHaveLength(1);
      expect(e.text).not.toMatch(/\\k/);
      if (i > 0) expect(e.start).toBe(ev[i - 1]?.end);
    }
    expect(ev[0]?.start).toBe(50);
    // The last word ends at 1.4 s and holds 0.3 s.
    expect(ev[2]?.end).toBe(170);
    expect(ev[1]?.text).toContain("{\\fsp10} {\\fsp0}");
  });

  test("plain with an overlay hook: the hook on layer 1 for 3 s, escaped, captions untouched", () => {
    const ws: TimedWord[] = [
      { word: "a{b}", start: 0.1, end: 0.4 },
      { word: "c\\N", start: 0.5, end: 0.8 },
    ];
    const ass = buildAss(ws, { captions: "plain", position: "center", duration: 10, hook: { line: "Hook {x} \\ y", mode: "overlay" } }) ?? "";
    const ev = events(ass);
    const hook = ev.find((e) => e.style === "Hook");
    expect(hook).toMatchObject({ layer: 1, start: 0, end: 300 });
    expect(hook?.text.endsWith("Hook (x) / y")).toBe(true);
    const caps = ev.filter((e) => e.style === "Cap");
    expect(caps).toHaveLength(1);
    expect((caps[0]?.text ?? "").replace(/\{\\fsp\d+\}/g, "")).not.toMatch(/\{/);
    expect(caps[0]?.text).toContain("a(b)");
    expect(caps[0]?.text).toContain("c/N");
    expect(ass).toMatch(/PlayResX: 1080\nPlayResY: 1920/);
    expect(styleOf(ass, "Hook")[15]).toBe("3");
  });

  test("the caption style: Inter Bold 84, outline 7, shadow 3, 140 px from each side", () => {
    const cap = styleOf(buildAss(three, { captions: "plain", position: "low", duration: 5 }) ?? "", "Cap");
    expect(cap.slice(1, 3)).toEqual(["Inter", "84"]);
    expect(cap[7]).toBe("-1");
    expect(cap.slice(16, 18)).toEqual(["7", "3"]);
    expect(cap.slice(19, 21)).toEqual(["140", "140"]);
  });

  test.each([
    ["low", "2", "470"],
    ["center", "5", "0"],
    ["high", "8", "470"],
  ] as const)("caption_position %s: alignment %s, MarginV %s", (position, align, marginV) => {
    const cap = styleOf(buildAss(three, { captions: "karaoke", position, duration: 5 }) ?? "", "Cap");
    expect(cap[18]).toBe(align);
    expect(cap[21]).toBe(marginV);
  });

  test("high captions drop below a tall hook while it shows, and only then", () => {
    const ws: TimedWord[] = [
      { word: "early", start: 0.5, end: 0.9 },
      { word: "late", start: 5.0, end: 5.4 },
    ];
    const hook = { line: "A long hook that will certainly wrap onto three separate lines of text here", mode: "overlay" } as const;
    const ev = events(buildAss(ws, { captions: "plain", position: "high", duration: 8, hook }) ?? "");
    expect(ev.find((e) => e.text.includes("early"))?.marginV).toBeGreaterThan(LAYOUT.highMarginV);
    expect(ev.find((e) => e.text.includes("late"))?.marginV).toBe(0);
  });

  test("a spoken hook is never drawn; with no captions either there is nothing to burn in", () => {
    const spoken = { line: "Nobody tells you this", mode: "spoken" } as const;
    const ev = events(buildAss(three, { captions: "karaoke", position: "low", duration: 5, hook: spoken }) ?? "");
    expect(ev.some((e) => e.style === "Hook")).toBe(false);
    expect(buildAss(three, { captions: "none", position: "low", duration: 5, hook: spoken })).toBeNull();
    expect(buildAss([], { captions: "karaoke", position: "low", duration: 5 })).toBeNull();
  });

  test("captions none with an overlay hook draws only the hook", () => {
    const ev = events(buildAss(three, { captions: "none", position: "low", duration: 2, hook: { line: "Wait", mode: "overlay" } }) ?? "");
    expect(ev.map((e) => e.style)).toEqual(["Hook"]);
    // The clip is 2 s long, so the hook stops there.
    expect(ev[0]?.end).toBe(200);
  });
});

describe("buildSrt", () => {
  const said = (text: string, from: number): TimedWord[] =>
    text.split(" ").map((word, i) => ({ word, start: from + i * 0.4, end: from + i * 0.4 + 0.3 }));

  test("numbered cues, HH:MM:SS,mmm times, each held 0.4 s unless the next starts first", () => {
    const srt = buildSrt([...said("Hello there.", 1), ...said("Welcome back", 2.9)]);
    expect(srt).toBe(
      "1\n00:00:01,000 --> 00:00:02,100\nHello there.\n\n" + "2\n00:00:02,900 --> 00:00:04,000\nWelcome back\n",
    );
  });
  test("a new cue after a sentence, a pause over 0.6 s, or 42 characters", () => {
    const ws = [...said("one two", 0), ...said("three", 2), ...said("a very long run of words that keeps going on and on", 3)];
    const cues = srtCues(ws);
    expect(cues[0]?.map((w) => w.word)).toEqual(["one", "two"]);
    expect(cues[1]?.[0]?.word).toBe("three");
    for (const c of cues) expect(c.map((w) => w.word).join(" ").length).toBeLessThanOrEqual(42);
  });
  test("times past an hour, and no words at all", () => {
    expect(buildSrt([{ word: "late", start: 3723.4567, end: 3724 }])).toBe("1\n01:02:03,457 --> 01:02:04,400\nlate\n");
    expect(buildSrt([])).toBe("");
  });
});

describe("filtergraph paths", () => {
  test("a Linux path passes unchanged; the drive colon and graph characters are escaped", () => {
    expect(escapeFilterValue("/srv/jobs/42/captions.ass")).toBe("/srv/jobs/42/captions.ass");
    expect(escapeFilterValue("C:/Users/rye/x.ass")).toBe("C\\\\:/Users/rye/x.ass");
    expect(escapeFilterValue("C:/a b/it's [x],y;z.ass")).toBe("C\\\\:/a b/it\\\\\\'s \\[x\\]\\,y\\;z.ass");
  });
  test("filterPath is absolute with forward slashes", () => {
    const p = path.join(tmpdir(), "cut", "c01.mp4.ass");
    const unescaped = filterPath(p).replace(/\\\\:/g, ":");
    expect(unescaped).toBe(path.resolve(p).replace(/\\/g, "/"));
    expect(unescaped).not.toContain("\\");
  });
});

// ---------------------------------------------------------------------------
// ffmpeg.ts: the parts that need no ffmpeg
// ---------------------------------------------------------------------------

describe("parseProbe", () => {
  const video = { codec_type: "video", width: 1920, height: 1080, avg_frame_rate: "30000/1001" };

  test("a quarter-turn display matrix swaps width and height", () => {
    const p = parseProbe({ streams: [{ ...video, side_data_list: [{ rotation: -90 }] }], format: { duration: "12.5" } });
    expect(p).toMatchObject({ width: 1080, height: 1920, durationSec: 12.5, hasAudio: false, hdr: false });
    expect(p.fps).toBeCloseTo(29.97, 2);
  });
  test("so does the old rotate tag; a half turn doesn't", () => {
    expect(parseProbe({ streams: [{ ...video, tags: { rotate: "90" } }] })).toMatchObject({ width: 1080, height: 1920 });
    expect(parseProbe({ streams: [{ ...video, side_data_list: [{ rotation: 180 }] }] })).toMatchObject({ width: 1920, height: 1080 });
  });
  test("non-square pixels stretch the width; the first audio stream counts", () => {
    const p = parseProbe({ streams: [{ ...video, width: 1440, sample_aspect_ratio: "4:3" }, { codec_type: "audio" }], format: {} });
    expect(p).toMatchObject({ width: 1920, height: 1080, hasAudio: true });
  });
  test("PQ, HLG, or BT.2020 primaries mean HDR", () => {
    expect(parseProbe({ streams: [{ ...video, color_transfer: "smpte2084" }] }).hdr).toBe(true);
    expect(parseProbe({ streams: [{ ...video, color_transfer: "arib-std-b67" }] }).hdr).toBe(true);
    expect(parseProbe({ streams: [{ ...video, color_primaries: "bt2020", color_transfer: "bt2020-10" }] }).hdr).toBe(true);
    expect(parseProbe({ streams: [{ ...video, color_primaries: "bt709", color_transfer: "bt709" }] }).hdr).toBe(false);
  });
  test("cover art is not the video; no video at all is an error", () => {
    const art = { codec_type: "video", width: 600, height: 600, disposition: { attached_pic: 1 } };
    expect(parseProbe({ streams: [art, video] }).width).toBe(1920);
    expect(() => parseProbe({ streams: [art, { codec_type: "audio" }] })).toThrow(/no video/);
  });
  test("an iPhone file: both codecs, the transfer, and the first audio stream's channels and layout", () => {
    const p = parseProbe({
      streams: [
        { ...video, codec_name: "hevc", color_transfer: "arib-std-b67", color_primaries: "bt2020" },
        { codec_type: "audio", codec_name: "aac", channels: 2, channel_layout: "stereo" },
        // The spatial audio track and the metadata tracks come after it.
        { codec_type: "audio", codec_tag_string: "apac", channels: 4 },
        { codec_type: "data", codec_tag_string: "mebx" },
      ],
    });
    expect(p).toMatchObject({ hasAudio: true, hdr: true, videoCodec: "hevc", transfer: "arib-std-b67", audioCodec: "aac", channels: 2, channelLayout: "stereo" });
  });
  test("a layout the file leaves unspecified is null, however ffprobe leaves it out", () => {
    const four = { codec_type: "audio", codec_name: "aac", channels: 4 };
    expect(parseProbe({ streams: [video, four] })).toMatchObject({ channels: 4, channelLayout: null });
    expect(parseProbe({ streams: [video, { ...four, channel_layout: "unknown" }] }).channelLayout).toBeNull();
  });
  test("a stream ffmpeg can't decode is named by its tag; no audio means no audio fields", () => {
    expect(parseProbe({ streams: [video, { codec_type: "audio", codec_tag_string: "apac", channels: 4 }] }).audioCodec).toBe("apac");
    const silent = parseProbe({ streams: [video] });
    expect(silent).toMatchObject({ hasAudio: false, transfer: null });
    expect(Object.keys(silent)).not.toContain("channels");
    expect(Object.keys(silent)).not.toContain("audioCodec");
  });
});

describe("every source goes stereo by channel index, chosen from the probe", () => {
  const DUPLICATE = "pan=stereo|c0=c0|c1=c0";
  const FIRST_TWO = "pan=stereo|c0=c0|c1=c1";
  const DOWNMIX = "aformat=channel_layouts=stereo";
  test.each([
    [1, "mono", DUPLICATE],
    [1, null, DUPLICATE],
    [2, "stereo", null],
    [2, null, FIRST_TWO],
    [2, "downmix", FIRST_TWO],
    [3, "2.1", DOWNMIX],
    [3, "3.0", DOWNMIX],
    [4, null, FIRST_TWO],
    [4, "4.0", DOWNMIX],
    [4, "quad", DOWNMIX],
    [4, "4 channels (FL+FR+FLC+FRC)", FIRST_TWO],
    [4, "ambisonic 1", FIRST_TWO],
    [6, "5.1", DOWNMIX],
    [6, "5.1(side)", DOWNMIX],
    [6, "6 channels (FL+FR+FC+LFE+USR0+USR1)", FIRST_TWO],
    [8, "7.1", DOWNMIX],
    [8, "7.1(wide-side)", DOWNMIX],
    [10, "5.1.4", DOWNMIX],
    [24, "22.2", DOWNMIX],
  ] as const)("%i channels, layout %s: %s", (channels, channelLayout, step) => {
    expect(stereoStep({ channels, channelLayout })).toBe(step);
  });
  test("a probe that can't tell the channels leaves it to the resampler", () => {
    expect(stereoStep({})).toBeNull();
    expect(stereoStep({ channels: 0, channelLayout: null })).toBeNull();
  });
});

const LANDSCAPE: Probe = { width: 1920, height: 1080, durationSec: 60, fps: 30, hasAudio: true };
const PORTRAIT: Probe = { width: 1080, height: 1920, durationSec: 60, fps: 30, hasAudio: true };

describe("framing", () => {
  test("auto fits a landscape source and fills with a portrait one; the long-form does the opposite", () => {
    expect(shortFraming("auto", LANDSCAPE)).toBe("fit");
    expect(shortFraming("auto", PORTRAIT)).toBe("fill");
    expect(shortFraming("center", PORTRAIT)).toBe("center");
    expect(longformFraming(LANDSCAPE)).toBe("fill");
    expect(longformFraming(PORTRAIT)).toBe("fit");
  });
  test("fit blurs the background at a quarter size (270x480) before scaling it back up", () => {
    const g = framingGraph("fit", SHORT_SIZE, "[vcat]", "[vfr]");
    expect(g).toMatch(/\[bgin\]scale=w=270:h=480:[^;]*crop=w=270:h=480,boxblur=[^;]*,scale=w=1080:h=1920/);
    expect(g).toContain("[fgin]scale=w=1080:h=1920:force_original_aspect_ratio=decrease");
    expect(framingGraph("fit", LONGFORM_SIZE, "[vcat]", "[vfr]")).toMatch(/scale=w=480:h=270:[^;]*boxblur/);
  });
  test("center crops to the frame's shape; fill scales and pads", () => {
    expect(framingGraph("center", SHORT_SIZE, "[vcat]", "[vfr]")).toContain("crop=w=2*trunc(min(iw\\,ih*1080/1920)/2)");
    expect(framingGraph("fill", LONGFORM_SIZE, "[vcat]", "[vfr]")).toContain("pad=w=1920:h=1080");
  });
});

describe("HDR", () => {
  const hdr = { ...LANDSCAPE, width: 3840, height: 2160, hdr: true };

  test("tone-maps at the smallest size the framing needs", () => {
    expect(toneMapSize("fit", hdr, SHORT_SIZE)).toEqual({ width: 1080, height: 608 });
    expect(toneMapSize("center", hdr, SHORT_SIZE)).toEqual({ width: 3414, height: 1920 });
    expect(toneMapSize("fill", { ...hdr, width: 2160, height: 3840 }, SHORT_SIZE)).toEqual({ width: 1080, height: 1920 });
    expect(toneMapSize("fit", { ...hdr, width: 1280, height: 720 }, LONGFORM_SIZE)).toBeNull();
  });
  test("an HDR source gets zscale and mobius; SDR gets nothing", () => {
    const chain = toneMapFor(hdr, new Set(["zscale", "tonemap"]), "fit", SHORT_SIZE) ?? "";
    expect(chain).toBe(
      "zscale=w=1080:h=608:f=spline36:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709," +
        "tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p",
    );
    expect(toneMapFor({ ...hdr, hdr: false }, new Set(), "fit", SHORT_SIZE)).toBeNull();
  });
  test("without zscale it warns and renders untouched", () => {
    const warn = vi.fn();
    expect(toneMapFor(hdr, new Set(["tonemap"]), "fit", SHORT_SIZE, warn)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/no zscale/));
  });
});

describe("ffmpeg argv", () => {
  const segments = [
    { start: 4, end: 5 },
    { start: 6, end: 7.5 },
    { start: 9, end: 10 },
  ];
  const short: GraphOptions = {
    inputs: [inputPlan(4, segments)],
    hasAudio: true,
    toStereo: null,
    toneMap: null,
    framing: "fit",
    size: SHORT_SIZE,
    subtitles: { path: "/tmp/job/c01.mp4.ass", fontsDir: "/usr/share/fonts/opentype/inter" },
    loudnorm: { input_i: -23.1, input_tp: -6.2, input_lra: 4.1, input_thresh: -33.5, target_offset: 0.4 },
  };
  const STEREO_OUT = "aformat=sample_rates=48000:channel_layouts=stereo[aout]";

  test("one input seeked to the clip, read just past its last kept frame, its data and subtitle streams dropped", () => {
    const args = ffmpegArgs("/tmp/job/source.mp4", short, "/tmp/job/c01.mp4");
    expect(args.slice(0, 12)).toEqual([
      "-hide_banner", "-nostdin", "-nostats", "-y",
      // An iPhone file's metadata tracks never reach the demuxer's output.
      "-dn", "-sn", "-ss", "4.000000", "-t", "6.500000", "-i", "/tmp/job/source.mp4",
    ]);
    expect(args.at(-1)).toBe("/tmp/job/c01.mp4");
  });

  test("the picture is the first video stream that isn't cover art, as the probe reads it", () => {
    expect(buildGraph(short)).toMatch(/^\[0:V:0\]fps=30/);
    expect(buildGraph(short)).not.toContain(":v:0]");
  });

  test("the stereo step runs first in every input's audio chain", () => {
    const g = buildGraph({ ...short, toStereo: "pan=stereo|c0=c0|c1=c0" });
    expect(g).toContain("[0:a:0]pan=stereo|c0=c0|c1=c0,aresample=48000:async=1:first_pts=0,aformat=");
    const groups = longformInputs(gridSegments([{ start: 10, end: 20 }, { start: 900, end: 930 }], 3600));
    const long = buildGraph({ ...short, toStereo: "pan=stereo|c0=c0|c1=c1", inputs: groups.map((x) => inputPlan(x.at, x.segments)) });
    expect(long).toContain("[0:a:0]pan=stereo|c0=c0|c1=c1,aresample=");
    expect(long).toContain("[1:a:0]pan=stereo|c0=c0|c1=c1,aresample=");
    // A stereo source passes as it is.
    expect(buildGraph(short)).toContain("[0:a:0]aresample=48000:async=1:first_pts=0,");
  });

  test("both passes end pinned to 48 kHz stereo: ffmpeg 5.1 never settles that last link by itself", () => {
    // The production failure: pass 1 on 5.1 stopped at "Cannot select channel layout for the link between filters Parsed_aresample_7 and format_out_0_0".
    const pass1 = ffmpegArgs("/in.mp4", short, null);
    expect(pass1[pass1.indexOf("-filter_complex") + 1]).toMatch(/loudnorm=[^;]*:print_format=json,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo\[aout\]$/);
    expect(buildGraph({ ...short, loudnorm: null })).toContain(`[acat]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,${STEREO_OUT}`);
  });

  test("frame-exact trims, 1600 samples a frame, joined by concat", () => {
    const g = buildGraph(short);
    expect(g).toContain("[0:V:0]fps=30:start_time=0,tpad=stop=-1:stop_mode=clone,format=yuv420p,split=3[s0][s1][s2]");
    expect(g).toContain("[s0]trim=start_frame=0:end_frame=30,setpts=PTS-STARTPTS[v0]");
    expect(g).toContain("[s1]trim=start_frame=60:end_frame=105,setpts=PTS-STARTPTS[v1]");
    expect(g).toMatch(/\[t0\]atrim=start_sample=0:end_sample=48000,asetpts=PTS-STARTPTS/);
    expect(g).toMatch(/\[t1\]atrim=start_sample=96000:end_sample=168000,asetpts=PTS-STARTPTS/);
    expect(g).toContain("[0:a:0]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad,asplit=3");
    expect(g).toContain("[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[vcat][acat]");
    expect(g).not.toMatch(/select|aselect/);
  });

  test("12 ms fades at every cut, none at the very start or end", () => {
    const g = buildGraph(short);
    expect(g).toContain(`asetpts=PTS-STARTPTS,afade=t=out:ss=${48_000 - FADE_SAMPLES}:ns=${FADE_SAMPLES}[a0]`);
    expect(g).toContain(`asetpts=PTS-STARTPTS,afade=t=in:ss=0:ns=${FADE_SAMPLES},afade=t=out:ss=${72_000 - FADE_SAMPLES}:ns=${FADE_SAMPLES}[a1]`);
    expect(g).toContain(`asetpts=PTS-STARTPTS,afade=t=in:ss=0:ns=${FADE_SAMPLES}[a2]`);
    expect(FADE_SAMPLES / 48_000).toBe(0.012);
    const single = buildGraph({ ...short, inputs: [inputPlan(4, [{ start: 4, end: 9 }])] });
    expect(single).not.toContain("afade");
    expect(cutFades(0, 1, 48_000)).toBe("");
  });

  test("captions burn in with the fonts folder; frames are tagged BT.709", () => {
    const g = buildGraph(short);
    // On Linux these are the plain paths; on a Windows test machine the drive colon comes escaped.
    const ass = filterPath("/tmp/job/c01.mp4.ass");
    expect(g).toContain(`[vfr]ass=filename=${ass}:fontsdir=${filterPath("/usr/share/fonts/opentype/inter")},`);
    expect(g).toContain("setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[vout]");
    const bare = buildGraph({ ...short, subtitles: null });
    expect(bare).not.toContain("ass=");
    expect(bare).toContain("[vfr]setparams=");
  });

  test("pass 2 normalizes linearly with pass 1's numbers and encodes the one master", () => {
    const g = buildGraph(short);
    expect(g).toContain(
      `[acat]loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-23.1:measured_TP=-6.2:measured_LRA=4.1:measured_thresh=-33.5:offset=0.4:linear=true,aresample=48000,${STEREO_OUT}`,
    );
    const args = ffmpegArgs("/in.mp4", short, "/out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("-map [vout] -map [aout] -c:v libx264 -preset veryfast -crf 21 -pix_fmt yuv420p -r 30");
    expect(joined).toContain("-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv");
    expect(joined).toContain("-c:a aac -b:a 160k -ar 48000 -ac 2 -movflags +faststart");
  });

  test("pass 1 is audio only and ends in loudnorm's JSON", () => {
    const args = ffmpegArgs("/in.mp4", short, null);
    const g = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(g).not.toContain(":V:0]");
    expect(g).toContain("concat=n=3:v=0:a=1[acat]");
    expect(g).toContain("loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json");
    expect(args.slice(-5)).toEqual(["-map", "[aout]", "-f", "null", "-"]);
  });

  test("one range needs no concat", () => {
    const g = buildGraph({ ...short, inputs: [inputPlan(0, [{ start: 0, end: 8 }])] });
    expect(g).not.toContain("concat");
    expect(g).toContain("[v0]null[vcat]");
    expect(g).toContain("[a0]anull[acat]");
  });

  test("a silent source gets anullsrc per range and no loudnorm", () => {
    const g = buildGraph({ ...short, hasAudio: false, loudnorm: null });
    expect(g).not.toContain(":a:0]");
    expect(g).toContain("anullsrc=r=48000:cl=stereo,atrim=end_sample=48000[a0]");
    expect(g).toContain("anullsrc=r=48000:cl=stereo,atrim=end_sample=72000[a1]");
    expect(g).toContain("[acat]anull[aout]");
    expect(g).not.toContain("loudnorm");
  });

  test("an HDR source stays 10-bit through the cuts and is tone-mapped once, before framing", () => {
    const chain = toneMapFor({ ...LANDSCAPE, hdr: true }, new Set(["zscale", "tonemap"]), "fit", SHORT_SIZE) ?? "";
    const g = buildGraph({ ...short, toneMap: chain });
    expect(g).toContain("tpad=stop=-1:stop_mode=clone,split=3");
    expect(g).toContain(`[vcat]${chain},scale=w=trunc(iw*sar/2)*2:h=ih,setsar=1,split=2[fgin][bgin]`);
  });

  test("the long-form seeks one input per segment and fills 1920x1080", () => {
    const groups = longformInputs(gridSegments([{ start: 12.4, end: 58 }, { start: 1800, end: 1830.5 }], 3600));
    const long: GraphOptions = { ...short, inputs: groups.map((g) => inputPlan(g.at, g.segments)), framing: "fill", size: LONGFORM_SIZE, subtitles: null };
    const args = ffmpegArgs("/in.mp4", long, "/lf.mp4");
    expect(args.filter((a) => a === "-i")).toHaveLength(2);
    expect(args.slice(4, 12)).toEqual(["-dn", "-sn", "-ss", "12.400000", "-t", "46.100000", "-i", "/in.mp4"]);
    expect(args.slice(12, 20)).toEqual(["-dn", "-sn", "-ss", "1800.000000", "-t", "31.000000", "-i", "/in.mp4"]);
    const g = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(g).toContain("[0:V:0]fps=30:start_time=0");
    expect(g).toContain("[1:V:0]fps=30:start_time=0");
    expect(g).toContain("[s1]trim=start_frame=0:end_frame=915,");
    expect(g).toContain("pad=w=1920:h=1080");
    expect(g).not.toContain("ass=");
  });
});

describe("loudnorm and stderr", () => {
  const report = (i: string) =>
    `[Parsed_loudnorm_12 @ 0x55]\n{\n\t"input_i" : "${i}",\n\t"input_tp" : "-6.20",\n\t"input_lra" : "4.10",\n\t"input_thresh" : "-33.52",\n\t"output_i" : "-14.02",\n\t"normalization_type" : "dynamic",\n\t"target_offset" : "0.02"\n}\n`;
  test("reads pass 1's report", () => {
    expect(parseLoudnorm(`frame= 10\n${report("-23.10")}`)).toEqual({ input_i: -23.1, input_tp: -6.2, input_lra: 4.1, input_thresh: -33.52, target_offset: 0.02 });
  });
  test("silence measures -inf, which pass 2 can't use; no report at all is the same", () => {
    expect(parseLoudnorm(report("-inf"))).toBeNull();
    expect(parseLoudnorm("nothing here")).toBeNull();
  });
  test("an error keeps the last 15 lines", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
    expect(stderrTail(`${lines}\n\n`).split("\n")).toEqual(Array.from({ length: 15 }, (_, i) => `line ${25 + i}`));
  });
  test("names each font libass picked, once, from fontconfig's paths or Windows' font names", () => {
    const log = [
      "[Parsed_ass_9 @ 0x55d5c8a0b2c0] Added subtitle file: 'c01-r0.mp4.ass' (2 styles, 12 events)",
      "[Parsed_ass_9 @ 0x55d5c8a0b2c0] fontselect: (Inter, 700, 0) -> /usr/share/fonts/opentype/inter/Inter-Bold.otf, 0, Inter-Bold",
      "[Parsed_ass_9 @ 0x55d5c8a0b2c0] fontselect: (Inter, 700, 0) -> /usr/share/fonts/opentype/inter/Inter-Bold.otf, 0, Inter-Bold",
      "[Parsed_ass_9 @ 0000025eee1d2000] fontselect: (Inter, 700, 0) -> Arial-BoldMT, 0, Arial-BoldMT\r",
      "[libx264 @ 0x55d5c8a0c000] frame I:1     Avg QP:18.00  size: 41234",
    ].join("\n");
    expect(fontsSelected(log)).toEqual(["Inter-Bold", "Arial-BoldMT"]);
    expect(fontsSelected("[Parsed_ass_9 @ 0x1] fontselect: failed to find any fallback with glyph 0x44 for font: (Inter, 700, 0)")).toEqual([]);
  });
});

const IPHONE: SourceProbe = {
  width: 1080,
  height: 1920,
  durationSec: 52,
  fps: 30,
  hasAudio: true,
  hdr: true,
  videoCodec: "hevc",
  transfer: "arib-std-b67",
  audioCodec: "aac",
  channels: 2,
  channelLayout: "stereo",
};

describe("a failed render tells Rye what the source was first", () => {
  test("one line: video codec, size, HDR or not; audio codec, channels, layout", () => {
    expect(sourceSummary(IPHONE)).toBe("Source: hevc 1080x1920 HDR (HLG), aac 2 ch stereo");
    expect(sourceSummary({ ...IPHONE, transfer: "smpte2084" })).toBe("Source: hevc 1080x1920 HDR (PQ), aac 2 ch stereo");
    expect(sourceSummary({ ...IPHONE, hdr: false, videoCodec: "h264", transfer: "bt709", channels: 4, channelLayout: null })).toBe(
      "Source: h264 1080x1920 SDR, aac 4 ch unknown layout",
    );
    expect(sourceSummary({ width: 640, height: 360, durationSec: 8, fps: 30, hasAudio: false, hdr: false, videoCodec: "h264" })).toBe(
      "Source: h264 640x360 SDR, no audio",
    );
  });

  // The production failure of 2026-10-03 (pass 1 on ffmpeg 5.1), as runProcess reported it.
  const PRODUCTION = [
    "ffmpeg exited with code 1",
    "    Metadata:",
    "      creation_time   : 2026-09-29T21:40:03.000000Z",
    "      handler_name    : Core Media Metadata",
    "  Stream #0:8[0x9](und): Data: none (mebx / 0x7862656D), 0 kb/s (default)",
    "    Metadata:",
    "      creation_time   : 2026-09-29T21:40:03.000000Z",
    "      handler_name    : Core Media Metadata",
    "Stream mapping:",
    "  Stream #0:1 (aac) -> aresample:default",
    "  aresample:default -> Stream #0:0 (pcm_s16le)",
    "[Parsed_aresample_7 @ 0x55cd0dae8100] Cannot select channel layout for the link between filters Parsed_aresample_7 and format_out_0_0.",
    "Error reinitializing filters!",
    "Failed to inject frame into filter network: Invalid argument",
    "Error while processing the decoded data for stream #0:1",
    "Conversion failed!",
  ].join("\n");

  test("then why ffmpeg stopped, without its dump of the file, inside the 300 characters Telegram shows", () => {
    const err = renderFailure(new Error(PRODUCTION), IPHONE);
    expect(err.message.split("\n")).toEqual([
      "Source: hevc 1080x1920 HDR (HLG), aac 2 ch stereo",
      "ffmpeg exited with code 1",
      "[Parsed_aresample_7] Cannot select channel layout for the link between filters Parsed_aresample_7 and format_out_0_0.",
      "Error reinitializing filters!",
      "Failed to inject frame into filter network: Invalid argument",
      "Error while processing the decoded data for stream #0:1",
      "Conversion failed!",
    ]);
    expect(err.message.slice(0, 300)).toContain("Cannot select channel layout for the link");
    expect(err.cause).toBeInstanceOf(Error);
  });

  test("log prefixes lose their addresses, as newer ffmpeg and Windows print them", () => {
    const err = renderFailure(new Error("ffmpeg exited with code 1\n[aist#0:1/aac @ 0x5601] [dec:aac @ 000001fd73a56a80] Decoding error"), IPHONE);
    expect(err.message.split("\n").at(-1)).toBe("[aist#0:1/aac] [dec:aac] Decoding error");
  });

  test("an abort passes through untouched", () => {
    const abort = Object.assign(new Error("ffmpeg was aborted"), { name: "AbortError" });
    expect(renderFailure(abort, IPHONE)).toBe(abort);
  });
});

describe("FfmpegRenderer, with ffmpeg faked", () => {
  /** An iPhone-like source whose AAC has four channels and no layout. */
  const FOUR: SourceProbe = { ...IPHONE, width: 1920, height: 1080, hdr: false, videoCodec: "h264", transfer: "bt709", channels: 4, channelLayout: null };
  // What ffprobe says about the finished short.
  const MADE = JSON.stringify({
    streams: [
      { codec_type: "video", codec_name: "h264", width: 1080, height: 1920, avg_frame_rate: "30/1" },
      { codec_type: "audio", codec_name: "aac", channels: 2, channel_layout: "stereo" },
    ],
    format: { duration: "5.000000" },
  });
  const EDIT: Edit = { pace: "natural", keep_pauses: [], framing: "auto", captions: "none", caption_position: "low" };
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "fake-ffmpeg-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  type Pass = (args: readonly string[], limits: RunLimits) => Promise<{ stdout: string; stderr: string }>;
  const quiet: Pass = async () => ({ stdout: "", stderr: "" });
  const writesFile: Pass = async (args) => {
    await writeFile(args.at(-1) as string, "mp4");
    return { stdout: "", stderr: "" };
  };

  /** ffmpeg and ffprobe, faked: every call recorded, the two passes as given, ffprobe describing the finished short. */
  function fake(pass1: Pass, pass2: Pass = writesFile): { run: Runner; calls: string[][] } {
    const calls: string[][] = [];
    const run: Runner = async (cmd, args, limits) => {
      calls.push([cmd, ...args]);
      if (cmd === "ffprobe") return { stdout: MADE, stderr: "" };
      return args.at(-1) === "-" ? pass1(args, limits) : pass2(args, limits);
    };
    return { run, calls };
  }
  const passes = (calls: string[][]): string[][] => calls.filter((c) => c[0] === "ffmpeg");
  const graphOf = (call: readonly string[] | undefined): string => call?.[call.indexOf("-filter_complex") + 1] ?? "";
  const render = (renderer: FfmpegRenderer, probe: SourceProbe = FOUR, signal?: AbortSignal) =>
    renderer.renderShort({ source: "/in.mp4", probe, words: [], start: 0, end: 5, edit: EDIT, hook: { line: "", mode: "spoken" }, out: path.join(dir, "c01.mp4"), signal });

  test("four channels with no layout keep their first two, in both passes", async () => {
    const { run, calls } = fake(quiet);
    await render(new FfmpegRenderer({ run, fontsDir: null }));
    expect(passes(calls)).toHaveLength(2);
    for (const pass of passes(calls)) expect(graphOf(pass)).toContain("[0:a:0]pan=stereo|c0=c0|c1=c1,aresample=48000:async=1:first_pts=0,");
  });

  test("a loudness pass that fails renders in one pass instead, with a warning in the log", async () => {
    const warn = vi.fn();
    const { run, calls } = fake(async () => {
      throw new Error("ffmpeg exited with code 1\n[Parsed_aresample_7 @ 0x55cd0dae8100] Cannot select channel layout");
    });
    const made = await render(new FfmpegRenderer({ run, warn, fontsDir: null }));
    expect(made).toMatchObject({ width: 1080, height: 1920, durationSec: 5, bytes: 3 });
    const pass2 = passes(calls).find((c) => c.at(-1) === made.path);
    expect(graphOf(pass2)).toContain("[acat]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=");
    expect(graphOf(pass2)).not.toContain("measured_I");
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toBe(
      "The loudness pass failed, so c01.mp4 is normalized in one pass.\nSource: h264 1920x1080 SDR, aac 4 ch unknown layout\nffmpeg exited with code 1\n[Parsed_aresample_7] Cannot select channel layout",
    );
  });

  test("an abort during the loudness pass stops the render; nothing runs after it", async () => {
    const controller = new AbortController();
    const { run, calls } = fake(async () => {
      controller.abort();
      throw Object.assign(new Error("ffmpeg was aborted"), { name: "AbortError" });
    });
    await expect(render(new FfmpegRenderer({ run, warn: vi.fn(), fontsDir: null }), FOUR, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(passes(calls)).toHaveLength(1);
  });

  test("a loudness pass cut off by the time limit stops the render too", async () => {
    const { run, calls } = fake(async (_, limits) => {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, limits.deadline - Date.now()) + 5));
      throw new Error("ffmpeg ran past the 0.05-second limit and was killed");
    });
    await expect(render(new FfmpegRenderer({ run, warn: vi.fn(), fontsDir: null, shortTimeoutMs: 50 }))).rejects.toThrow(
      /^Source: h264 1920x1080 SDR, aac 4 ch unknown layout\nffmpeg ran past the 0\.05-second limit/,
    );
    expect(passes(calls)).toHaveLength(1);
  });

  test("a failed render leads with the source and leaves no file", async () => {
    const { run } = fake(quiet, async () => {
      throw new Error("ffmpeg exited with code 1\n  Stream #0:0: Video: h264\n[vist#0:0/h264 @ 0x5601] Decoding error");
    });
    const err = (await render(new FfmpegRenderer({ run, fontsDir: null })).catch((e: unknown) => e)) as Error;
    expect(err.message).toBe("Source: h264 1920x1080 SDR, aac 4 ch unknown layout\nffmpeg exited with code 1\n[vist#0:0/h264] Decoding error");
    expect(existsSync(path.join(dir, "c01.mp4"))).toBe(false);
  });

  test("a probe that doesn't say how many channels the audio has is read again first", async () => {
    const { run, calls } = fake(quiet);
    await render(new FfmpegRenderer({ run, fontsDir: null }), { width: 1920, height: 1080, durationSec: 60, fps: 30, hasAudio: true, hdr: false });
    expect(calls[0]?.slice(0, 2)).toEqual(["ffprobe", "-v"]);
    // ffprobe found plain stereo, which passes as it is.
    expect(graphOf(passes(calls)[0])).toContain("[0:a:0]aresample=48000:async=1:first_pts=0,");
  });
});

describe("runProcess", () => {
  const node = process.execPath;
  const far = { deadline: Date.now() + 60_000, limit: "1-minute" };

  test("resolves with stdout", async () => {
    await expect(runProcess(node, ["-e", "process.stdout.write('hi')"], far)).resolves.toMatchObject({ stdout: "hi" });
  });
  test("a failure carries the last 15 lines of stderr", async () => {
    const script = "for (let i = 0; i < 30; i++) console.error('err ' + i); process.exit(3)";
    const err = (await runProcess(node, ["-e", script], far).catch((e: unknown) => e)) as Error;
    expect(err.message).toMatch(/^node(\.exe)? exited with code 3\n/);
    expect(err.message).toContain("err 29");
    expect(err.message).toContain("err 15");
    expect(err.message).not.toContain("err 14\n");
  });
  test("the signal kills it and rejects with an AbortError", async () => {
    const controller = new AbortController();
    const started = Date.now();
    const run = runProcess(node, ["-e", "setTimeout(() => {}, 60000)"], { ...far, signal: controller.signal });
    setTimeout(() => controller.abort(), 200);
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(Date.now() - started).toBeLessThan(10_000);
  });
  test("an aborted signal never starts the process", async () => {
    await expect(runProcess(node, ["-e", ""], { ...far, signal: AbortSignal.abort() })).rejects.toThrow(/aborted before it started/);
  });
  test("past the deadline it is killed", async () => {
    const run = runProcess(node, ["-e", "setTimeout(() => {}, 60000)"], { deadline: Date.now() + 300, limit: "0.3-second" });
    await expect(run).rejects.toThrow(/ran past the 0\.3-second limit and was killed/);
  });
  test("a binary that isn't there says so", async () => {
    await expect(runProcess("no-such-ffmpeg-binary", [], far)).rejects.toThrow(/no-such-ffmpeg-binary could not run/);
  });
});

import path from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "vitest";
import type { Segment } from "../../shared/contract.ts";
import {
  FPS,
  LAYOUT,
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
import type { TimedWord } from "../../stations/04-cut/renderer.ts";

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

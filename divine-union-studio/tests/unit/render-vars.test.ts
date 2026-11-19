// WP 1.5: the graphics layer's plan. Every text box inside the safe zone on
// every aspect and lane, cues exactly captionCues(), placeholders skipped,
// endings and on-screen text per version, and the overlay windows.
import { describe, expect, test } from "vitest";
import { captionCues, type Edl, type EdlFill } from "../../shared/edl.ts";
import { ASPECTS, type Aspect } from "../../shared/platforms.ts";
import { defaultKits } from "../../stations/14-render/graphics/kit.ts";
import { graphicsLayout, outsideSafe, overlayWindows } from "../../stations/14-render/graphics/vars.ts";
import { variantMatrix, type VariantSpec } from "../../stations/14-render/variants.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());
const kits = defaultKits();

const beats: Edl["beats"] = [
  { id: "b1", kind: "hook_card", at: "s1:w1", text: "Your aura has been *assessed.*", who: null, cta: null, motion: "fade", duration: 0.7, hold_sec: 1.4 },
  { id: "b2", kind: "lower_third", at: "s1:w7", text: "11,111 lifetimes together", who: "Divine Father", cta: null, motion: "rise", duration: 0.7, hold_sec: 1.4 },
  { id: "b3", kind: "end_card", at: null, text: "Book a Field Adjacency session", who: null, cta: "Four hours. You sit near us.", motion: "fade", duration: 0.7, hold_sec: 1.4 },
];

const specFor = (edl: Edl, aspect: Aspect): VariantSpec => ({ ...variantMatrix(edl).master, aspect, ...sizes[aspect] });
const sizes: Record<Aspect, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "2:3": { width: 1000, height: 1500 },
};

describe("the safe zone", () => {
  test.each(["divine-union", "regen-civics", "rye"] as const)("no text box outside it, on any aspect (%s)", async (lane) => {
    const kit = await kits.kitFor(lane, null);
    for (const aspect of ASPECTS) {
      const edl = edlFixture(words, { lane, beats, versions: [{ ...edlFixture(words).versions[0]!, ending: { kind: "end_card", text: "Now booking." } }] });
      const layout = graphicsLayout(edl, words, specFor(edl, aspect), kit);
      expect(layout.items.length).toBeGreaterThan(3);
      expect(outsideSafe(layout)).toEqual([]);
      for (const i of layout.items) {
        expect(i.box.w).toBeGreaterThan(0);
        expect(i.box.h).toBeGreaterThan(0);
        expect(i.overflow, `${lane} ${aspect} ${i.id} "${i.text}"`).toBe(false);
        expect(i.lines * i.px * 1.2).toBeLessThanOrEqual(i.box.h + 1);
      }
    }
  });

  test("the kit narrows the profile's zone and never widens it", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats });
    const layout = graphicsLayout(edl, words, specFor(edl, "9:16"), kit);
    // Divine Union's kit keeps 288 from the top and 672 from the bottom; the profile says 270 and 670.
    expect(layout.safe).toEqual({ x: 120, y: 288, w: 1080 - 120 - 192, h: 1920 - 288 - 672 });
  });

  test("an overlong line shrinks to fit, and past the floor it is marked and clipped", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const long = "Your aura has been assessed by the Ministry of Auras this morning and will be taxed";
    const edl = edlFixture(words, { beats: [{ ...beats[0]!, text: long }] });
    const [hook] = graphicsLayout(edl, words, specFor(edl, "9:16"), kit).items.filter((i) => i.kind === "hook_card");
    expect(hook!.px).toBeLessThan(90);
    expect(hook!.lines * hook!.px * 1.2).toBeLessThanOrEqual(hook!.box.h + 1);
    const huge = graphicsLayout(edlFixture(words, { beats: [{ ...beats[0]!, text: `${long} ${long} ${long}` }] }), words, specFor(edl, "9:16"), kit).items.find((i) => i.kind === "hook_card")!;
    expect(huge.overflow).toBe(true);
  });
});

describe("the caption band (M1 1.8)", () => {
  test("captions sit in the EDL's band, through captionBox, and stay inside the safe zone", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const yOf = (band?: "kit" | "upper" | "lower") => {
      const edl = edlFixture(words, { captions: { mode: "calm", emphasis: [], max_words: 6, lead_frames: 2, ...(band ? { band } : {}) } });
      const layout = graphicsLayout(edl, words, specFor(edl, "9:16"), kit);
      expect(outsideSafe(layout)).toEqual([]);
      return layout.items.find((i) => i.kind === "caption")!.box.y;
    };
    const kitY = yOf();
    expect(yOf("kit")).toBe(kitY);
    expect(yOf("upper")).toBeLessThan(960);
    expect(yOf("upper")).toBeLessThan(kitY);
    expect(yOf("lower")).toBeGreaterThanOrEqual(kitY);
  });
});

describe("what it draws", () => {
  test("captions are captionCues() exactly, drawn last", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats });
    const spec = specFor(edl, "9:16");
    const layout = graphicsLayout(edl, words, spec, kit);
    const caps = layout.items.filter((i) => i.kind === "caption");
    const cues = captionCues(edl, words, { length: spec.length, hook: spec.hook });
    expect(caps.map((c) => [c.text, c.start, c.end])).toEqual(cues.map((c) => [c.text, c.start, Math.min(c.end, spec.durationSec)]));
    // The emphasis word (s1:w6, "auras.") is italic.
    expect(caps[0]!.html).toContain("<em>auras.</em>");
    // No burned captions for a platform that takes a captions file.
    expect(graphicsLayout(edl, words, { ...spec, burnCaptions: false }, kit).items.some((i) => i.kind === "caption")).toBe(false);
  });

  test("fills are never drawn: a placeholder changes nothing", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const fill: EdlFill = { id: "f1", intent: 0, kind: "cutaway", from_word: "s1:w2", to_word: "s1:w5", show: "an aura form, stamped", why: "shows the tax", sources: ["ai_image"], placeholder: true };
    const edl = edlFixture(words, { beats });
    const withFill = { ...edl, fills: [fill] };
    expect(graphicsLayout(withFill, words, specFor(edl, "9:16"), kit)).toEqual(graphicsLayout(edl, words, specFor(edl, "9:16"), kit));
  });

  test("a loop ending leaves the end card out; an end_card ending keeps it with the version's text", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats });
    const loop = graphicsLayout(edl, words, { ...specFor(edl, "9:16"), ending: { kind: "loop", text: null } }, kit);
    expect(loop.items.some((i) => i.kind === "end_card")).toBe(false);
    expect(loop.notes.join(" ")).toContain("end card b3 left out");
    const card = graphicsLayout(edl, words, { ...specFor(edl, "9:16"), ending: { kind: "end_card", text: "Sessions from $111,111." } }, kit);
    const end = card.items.find((i) => i.kind === "end_card")!;
    expect(end).toMatchObject({ card: true, text: "Book a Field Adjacency session", sub: { text: "Sessions from $111,111." } });
    expect(end.end).toBeCloseTo(card.durationSec, 3);
  });

  test("a send line closes the version; on-screen text waits for the hook card in its box", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats: [beats[0]!] });
    const spec = { ...specFor(edl, "9:16"), ending: { kind: "send_line" as const, text: "Send this to your aura." }, onscreenText: "Your aura has been assessed." };
    const layout = graphicsLayout(edl, words, spec, kit);
    const ending = layout.items.find((i) => i.kind === "ending")!;
    expect(ending.end).toBeCloseTo(layout.durationSec, 3);
    const hook = layout.items.find((i) => i.kind === "hook_card")!;
    const onscreen = layout.items.find((i) => i.kind === "onscreen")!;
    expect(onscreen.start).toBeGreaterThanOrEqual(hook.end);
  });

  test("the hook variant's card text replaces the first hook card", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats, variants: { ...edlFixture(words).variants, hooks: [{ id: "h1", hook_card: "An aura tax. Assessed.", open_segment: null }] } });
    const hooks = graphicsLayout(edl, words, specFor(edl, "9:16"), kit).items.filter((i) => i.kind === "hook_card");
    expect(hooks.map((h) => h.text)).toEqual(["An aura tax. Assessed."]);
  });
});

describe("overlay windows", () => {
  test("items merge into windows on whole frames, with times relative to each window", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const edl = edlFixture(words, { beats });
    const layout = graphicsLayout(edl, words, specFor(edl, "9:16"), kit);
    const windows = overlayWindows(layout);
    expect(windows.length).toBeGreaterThanOrEqual(1);
    for (const w of windows) {
      expect(Number.isInteger(w.startFrame)).toBe(true);
      expect(w.start).toBeCloseTo(w.startFrame / 30, 6);
      for (const i of w.items) expect(i.start).toBeGreaterThanOrEqual(0);
      expect(w.startFrame + w.frames).toBeLessThanOrEqual(Math.round(layout.durationSec * 30));
    }
    // Beats alone far apart (a long-form with captions as a file) make separate windows.
    const sparse = overlayWindows({
      fps: 30,
      durationSec: 120,
      items: [
        { ...layout.items[0]!, start: 10, end: 13 },
        { ...layout.items[0]!, start: 80, end: 83 },
      ],
    });
    expect(sparse.map((w) => [w.startFrame, w.frames])).toEqual([
      [300, 91],
      [2400, 91],
    ]);
  });
});

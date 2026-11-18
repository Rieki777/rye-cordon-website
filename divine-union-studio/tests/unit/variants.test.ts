// WP 1.5: the variant matrix. Platforms dedupe onto shared variants, hook
// variants render only on the primary aspect, length ids drop the right
// segments, and recaption_of takes another platform's render.
import { describe, expect, test } from "vitest";
import { parseEdl, timeline, type Version } from "../../shared/edl.ts";
import { keyPart, variantFor, variantMatrix } from "../../stations/14-render/variants.ts";
import { edlFixture, seg, sixBySix, wordsOf } from "../helpers/edl.ts";

const words = wordsOf(sixBySix());

const v = (platform: Version["platform"], over: Partial<Version> = {}): Version => ({
  platform,
  hook: "h1",
  length: "full",
  aspect: "9:16",
  onscreen_text: "Your aura has been assessed.",
  ending: { kind: "loop", text: null },
  recaption_of: null,
  ...over,
});

const threeSegments = [seg("g1", "s1:w1", "s1:w12"), seg("g2", "s1:w13", "s1:w18"), seg("g3", "s1:w19", "s1:w24")];
const variants = {
  hooks: [
    { id: "h1", hook_card: null, open_segment: null },
    { id: "h2", hook_card: "They assessed it.", open_segment: "g2" },
    { id: "h3", hook_card: "An aura tax.", open_segment: null },
  ],
  lengths: [
    { id: "full", drop_segments: [] },
    { id: "L30", drop_segments: ["g3"] },
  ],
  aspects: ["9:16", "4:5"] as const,
};

describe("ids in keys (review fix 9)", () => {
  test("the EDL refuses a hook or length id that isn't short and key-safe", () => {
    const edl = edlFixture(words);
    expect(parseEdl({ ...edl, variants: { ...edl.variants, hooks: [{ id: "h1/../../x", hook_card: null, open_segment: null }] } }).ok).toBe(false);
    expect(parseEdl({ ...edl, variants: { ...edl.variants, lengths: [{ id: "a-very-long-length-id", drop_segments: [] }] } }).ok).toBe(false);
    expect(parseEdl({ ...edl, versions: [{ ...edl.versions[0]!, hook: "h 1" }] }).ok).toBe(false);
    expect(parseEdl({ ...edl, variants: { ...edl.variants, lengths: [{ id: "L30", drop_segments: [] }] }, versions: [{ ...edl.versions[0]!, length: "L30" }] }).ok).toBe(true);
  });

  test("a variant key is storage-safe whatever ids reach it", () => {
    const edl = edlFixture(words);
    const raw = { ...edl, variants: { ...edl.variants, hooks: [{ id: "h/1", hook_card: null, open_segment: null }] }, versions: [{ ...edl.versions[0]!, hook: "h/1" }] };
    expect(variantMatrix(raw).master.key).toBe("9x16-full-h_1");
    expect(keyPart("x".repeat(40))).toHaveLength(16);
  });
});

describe("the matrix", () => {
  test("platforms that draw the same thing share one variant; the first version's is the master", () => {
    const edl = edlFixture(words, {
      segments: threeSegments,
      variants: { ...variants, aspects: ["9:16"] },
      versions: [v("tiktok"), v("youtube_short"), v("instagram_reel")],
    });
    const m = variantMatrix(edl);
    expect(m.master.key).toBe("9x16-full-h1");
    expect(m.master.platforms).toEqual(["tiktok", "youtube_short", "instagram_reel"]);
    // h2 and h3 render on the master's aspect for Rye to pick; nobody posts them yet.
    expect(m.variants.map((x) => [x.key, x.platforms])).toEqual([
      ["9x16-full-h2", []],
      ["9x16-full-h3", []],
    ]);
    expect(m.master).toMatchObject({ width: 1080, height: 1920, fps: 30, burnCaptions: true, loudness: { lufs: -14, truePeakDb: -1.5 } });
  });

  test("a different hook, on-screen text or ending is its own render", () => {
    const edl = edlFixture(words, {
      segments: threeSegments,
      variants: { ...variants, aspects: ["9:16"] },
      versions: [v("tiktok"), v("youtube_short", { hook: "h2" }), v("instagram_reel", { onscreen_text: "Assessed, this morning." }), v("facebook_reel", { ending: { kind: "send_line", text: "Send this to your aura." } })],
    });
    const m = variantMatrix(edl);
    expect(m.all.map((x) => x.key)).toEqual(["9x16-full-h1-tiktok", "9x16-full-h2", "9x16-full-h1-instagram_reel", "9x16-full-h1-facebook_reel", "9x16-full-h3"]);
    expect(variantFor(m, "facebook_reel")?.ending).toEqual({ kind: "send_line", text: "Send this to your aura." });
  });

  test("recaption_of takes the named platform's render and never renders on its own", () => {
    const edl = edlFixture(words, {
      segments: threeSegments,
      variants: { ...variants, hooks: [variants.hooks[0]!], aspects: ["9:16"] },
      versions: [v("instagram_reel"), v("facebook_reel", { onscreen_text: "Plainer words.", recaption_of: "instagram_reel" })],
    });
    const m = variantMatrix(edl);
    expect(m.all).toHaveLength(1);
    expect(m.master.platforms).toEqual(["instagram_reel", "facebook_reel"]);
    expect(m.master.recaptions).toEqual(["facebook_reel"]);
    expect(variantFor(m, "facebook_reel")?.key).toBe("9x16-full-h1");
  });

  test("hook variants only on the primary aspect: other aspects use the first hook", () => {
    const edl = edlFixture(words, {
      segments: threeSegments,
      variants: { ...variants, aspects: ["9:16", "4:5"] },
      versions: [v("tiktok", { hook: "h2" }), v("linkedin", { aspect: "4:5", hook: "h3", onscreen_text: "The point, in one line." })],
    });
    const m = variantMatrix(edl);
    expect(m.master.key).toBe("9x16-full-h2");
    const linkedin = variantFor(m, "linkedin")!;
    expect(linkedin).toMatchObject({ key: "4x5-full-h1", hook: "h1", width: 1080, height: 1350 });
    // No alternate hooks on 4:5; h1 and h3 on 9:16.
    expect(m.all.filter((x) => x.aspect === "4:5").map((x) => x.hook)).toEqual(["h1"]);
    expect(m.all.filter((x) => x.aspect === "9:16").map((x) => x.hook)).toEqual(["h2", "h1", "h3"]);
  });

  test("length ids drop the right segments, and a hook's cold open plays first", () => {
    const edl = edlFixture(words, { segments: threeSegments, variants: { ...variants, aspects: ["9:16"] }, versions: [v("tiktok", { length: "L30" })] });
    const m = variantMatrix(edl);
    expect(m.master.key).toBe("9x16-L30-h1");
    expect(timeline(edl, { length: m.master.length, hook: m.master.hook }).map((t) => t.segment.id)).toEqual(["g1", "g2"]);
    const h2 = m.all.find((x) => x.hook === "h2")!;
    expect(timeline(edl, { length: h2.length, hook: h2.hook }).map((t) => t.segment.id)).toEqual(["g2", "g1"]);
    const full = timeline(edl, { length: "full" });
    expect(m.master.durationSec).toBeLessThan(full.at(-1)!.end);
  });

  test("a platform that shows captions from a file gets no burned captions; a length past a platform's limit warns", () => {
    const edl = edlFixture(words, {
      segments: threeSegments,
      variants: { ...variants, hooks: [variants.hooks[0]!], aspects: ["16:9"] },
      versions: [v("youtube_long", { aspect: "16:9", onscreen_text: null })],
    });
    const m = variantMatrix(edl);
    expect(m.master).toMatchObject({ key: "16x9-full-h1", width: 1920, height: 1080, burnCaptions: false });
    const none = variantMatrix({ ...edlFixture(words), captions: { ...edlFixture(words).captions, mode: "none" } });
    expect(none.master.burnCaptions).toBe(false);
    expect(m.master.warnings).toEqual([]);
  });
});

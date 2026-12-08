// WP 1.5 review fixes 10 and 14: the plan's content address covers the
// look, and a broken segment is an error, never a quiet one-frame render.
import { beforeAll, describe, expect, test } from "vitest";
import { RENDER_DEFAULTS } from "../../shared/stations.ts";
import { defaultKits, type RenderKit } from "../../stations/14-render/graphics/kit.ts";
import { planVariant, type MediaLookup } from "../../stations/14-render/plan.ts";
import { variantMatrix } from "../../stations/14-render/variants.ts";
import { edlFixture, sixBySix, wordsOf } from "../helpers/edl.ts";
import type { Edl } from "../../shared/edl.ts";

const words = wordsOf(sixBySix());
const lookup: MediaLookup = {
  picture: async (_id, from, to) => [{ kind: "mezz", key: "mezz/a.mp4", fileStart: 0, from, to, windowId: null, original: false }],
  voice: async (_id, from, to) => [{ kind: "flac", key: "audio/a.flac", fileStart: 0, from, to, windowId: null, original: true }],
  faces: async () => null,
};
let kit: RenderKit;
beforeAll(async () => {
  kit = await defaultKits().kitFor("divine-union", null);
});

const hashOf = async (k: RenderKit, edl: Edl = edlFixture(words)) =>
  (await planVariant({ lookup }, { edl, words, spec: variantMatrix(edl).master, kit: k, recipe: RENDER_DEFAULTS.render, graphicsRecipe: RENDER_DEFAULTS.graphics, pieceId: "p", orderId: "o", edlVersion: 1 })).hash;

describe("a broken segment is an error (review fix 14)", () => {
  test("audio_from naming a source the EDL doesn't list", async () => {
    const edl = edlFixture(words);
    const bad = { ...edl, segments: edl.segments.map((s, i) => (i === 1 ? { ...s, audio_from: "s9" } : s)) };
    await expect(hashOf(kit, bad)).rejects.toThrow(/audio_from s9 is not in the EDL's sources/);
  });

  test("a segment whose out is not after its in", async () => {
    const edl = edlFixture(words);
    const bad = { ...edl, segments: edl.segments.map((s, i) => (i === 0 ? { ...s, out: s.in } : s)) };
    await expect(hashOf(kit, bad)).rejects.toThrow(/ends where it starts/);
  });
});

describe("the content address covers the look", () => {
  test("the same kit hashes the same; a new grade, color, caption font or end card does not", async () => {
    const same = await hashOf(kit);
    expect(await hashOf({ ...kit })).toBe(same);
    expect(await hashOf({ ...kit, grade: { ...kit.grade, grain: kit.grade.grain + 0.05 } })).not.toBe(same);
    expect(await hashOf({ ...kit, colors: { ...kit.colors, ivory: "#FFFFFF" } })).not.toBe(same);
    expect(await hashOf({ ...kit, captions: { ...kit.captions, font: "schibsted" } })).not.toBe(same);
    expect(await hashOf({ ...kit, end_card: { ...kit.end_card, text: "Sessions from $111,111." } })).not.toBe(same);
    // Even with the kit's ref unchanged: the values are what count.
    expect(await hashOf({ ...kit, ref: kit.ref, layouts: { ...kit.layouts, default: { ...kit.layouts.default, caption_px: 40 } } })).not.toBe(same);
  });
});

describe("the music bed (upgrades v2 item 6)", () => {
  const planOf = async (edl: Edl, l: MediaLookup = lookup) =>
    planVariant({ lookup: l }, { edl, words, spec: variantMatrix(edl).master, kit, recipe: RENDER_DEFAULTS.render, graphicsRecipe: RENDER_DEFAULTS.graphics, pieceId: "p", orderId: "o", edlVersion: 1 });
  const withBed = () => edlFixture(words, { sound: { voice: "lane", bed: "bed-3", bed_db: -13, hits: [] } });
  const beds: MediaLookup = { ...lookup, bed: async (id) => (id === "bed-3" ? { key: "beds/divine-union/3/a.mp3", loudnessLufs: -18 } : null) };

  test("a library bed is in the plan, at the kit's level, and flags nothing", async () => {
    const { plan } = await planOf(withBed(), beds);
    expect(plan.bed).toEqual({ id: "bed-3", key: "beds/divine-union/3/a.mp3", db: -13, loudnessLufs: -18 });
    expect(plan.flags).not.toContain("sound_asset_missing");
  });

  test("a bed the library doesn't have is flagged, and renders without one", async () => {
    const { plan } = await planOf(withBed(), lookup);
    expect(plan.bed).toBeUndefined();
    expect(plan.flags).toContain("sound_asset_missing");
  });

  test("no bed: the plan hashes as it did before beds (no cache miss on deploy)", async () => {
    const { plan } = await planOf(edlFixture(words), beds);
    expect("bed" in plan).toBe(false);
    expect((await planOf(edlFixture(words), beds)).hash).toBe((await planOf(edlFixture(words), lookup)).hash);
    // A bed changes the content address.
    expect((await planOf(withBed(), beds)).hash).not.toBe((await planOf(edlFixture(words), beds)).hash);
  });
});

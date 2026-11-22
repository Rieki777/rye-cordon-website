// QA M2 (fix-flow, 2026-11-19): a fallback EDL passes Check by construction,
// for every lane, series and platform. Divine Union's kit requires an end
// card: a version ending on one gets the kit's card as a beat (C25). Regen
// Civics' kit has no card text: its youtube_long and facebook_video, whose
// profiles lead with an end card, end on the next ending they take instead.
import { beforeAll, describe, expect, test } from "vitest";
import type { BrandKit } from "../../../shared/brand.ts";
import type { LaneId } from "../../../shared/lanes.ts";
import { laneOf } from "../../../shared/lanes.ts";
import { PROFILES, type PlatformId } from "../../../shared/platforms.ts";
import { checkEdl } from "../../../stations/12-direct/check.ts";
import { fallbackEnding, fallbackModel } from "../../../stations/12-direct/fallback.ts";
import { buildEdl } from "../../../stations/12-direct/times.ts";
import { FIXTURE_MOMENTS, kitOf, lintContext } from "../../helpers/check.ts";
import { edlFixture, sixBySix, wordsOf } from "../../helpers/edl.ts";

const words = wordsOf(sixBySix());
const LANES: LaneId[] = ["divine-union", "regen-civics", "rye"];
const PLATFORMS = Object.keys(PROFILES) as PlatformId[];
const kits = new Map<string, BrandKit>();
beforeAll(async () => {
  for (const lane of LANES) {
    kits.set(`${lane}:`, await kitOf(lane));
    for (const series of laneOf(lane).series) kits.set(`${lane}:${series}`, await kitOf(lane, series));
  }
});

function fallbackFor(lane: LaneId, kit: BrandKit, platforms: PlatformId[]) {
  const fb = fallbackModel({ lane, platforms, moments: FIXTURE_MOMENTS, kit, words });
  const edl = buildEdl(fb.model, { ...edlFixture(words), lane, series: kit.series, made_by: "fallback" }, words, FIXTURE_MOMENTS);
  const piece = { length_sec: { min: 1, max: 900 }, platforms, fills: [], protect: [] };
  return { edl, check: checkEdl(edl, lintContext(words, kit, { piece })) };
}

describe("every lane x platform fallback passes Check (M2)", () => {
  test("one platform at a time", () => {
    const failed: string[] = [];
    for (const [key, kit] of kits) {
      const lane = key.split(":")[0] as LaneId;
      for (const p of PLATFORMS) {
        const { check } = fallbackFor(lane, kit, [p]);
        if (!check.ok) failed.push(`${key} ${p}: ${check.errors.join("; ")}`);
      }
    }
    expect(failed).toEqual([]);
  });

  test("a whole piece's platforms at once", () => {
    for (const [key, kit] of kits) {
      const lane = key.split(":")[0] as LaneId;
      const { check } = fallbackFor(lane, kit, ["youtube_short", "tiktok", "instagram_reel", "youtube_long", "facebook_video", "linkedin"]);
      expect(check.errors, key).toEqual([]);
    }
  });

  test("Divine Union's long-form gets the kit's end card; Regen Civics' ends on what it can say", () => {
    const du = fallbackFor("divine-union", kits.get("divine-union:")!, ["youtube_long"]);
    expect(du.edl.versions[0]!.ending.kind).toBe("end_card");
    expect(du.edl.beats.filter((b) => b.kind === "end_card").map((b) => b.text)).toEqual(["The Field is at capacity. Remain adjacent."]);
    const civ = fallbackFor("regen-civics", kits.get("regen-civics:")!, ["youtube_long", "facebook_video"]);
    expect(civ.edl.versions.map((v) => [v.platform, v.ending.kind])).toEqual([
      ["youtube_long", "point_to_related"],
      ["facebook_video", "button"],
    ]);
    expect(civ.edl.beats.some((b) => b.kind === "end_card")).toBe(false);
  });

  test("the ending rule", () => {
    const civ = kits.get("regen-civics:")!;
    const du = kits.get("divine-union:")!;
    expect(fallbackEnding(["end_card", "point_to_related"], civ)).toBe("point_to_related");
    expect(fallbackEnding(["end_card", "point_to_related"], du)).toBe("end_card");
    expect(fallbackEnding(["end_card", "point_to_related"], du, true)).toBe("point_to_related");
    expect(fallbackEnding(["loop", "end_card"], civ)).toBe("loop");
    expect(fallbackEnding(["end_card"], civ)).toBe("end_card");
  });
});

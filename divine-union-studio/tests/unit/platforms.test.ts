// WP 1.6a: platform profiles as data (shared/platforms.ts). Every profile is
// complete, the old names still resolve, safe zones sit inside the frame,
// and every lane's bible says where it posts and whether it is made for kids.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { BRIEF_PLATFORMS, PLATFORMS, REPO_DOCS_DIR } from "../../shared/config.ts";
import { FORMATS, LANES, laneDir } from "../../shared/lanes.ts";
import {
  PLATFORM_ALIASES,
  PLATFORM_IDS,
  PROFILES,
  SAFE_ZONES,
  allowsFormat,
  lanePlatformsFrom,
  madeForKidsFrom,
  maxLengthSec,
  platformLabel,
  platformMatches,
  platformNames,
  platformsFor,
  profileOf,
  resolvePlatform,
  safeZoneOf,
  textLength,
} from "../../shared/platforms.ts";

describe("every profile is complete", () => {
  test("thirteen surfaces, one profile each, keyed by its own id", () => {
    expect(PLATFORM_IDS).toEqual([
      "youtube_long",
      "youtube_short",
      "tiktok",
      "instagram_reel",
      "instagram_feed",
      "instagram_story",
      "facebook_reel",
      "facebook_video",
      "linkedin",
      "x",
      "threads",
      "pinterest",
      "bluesky",
    ]);
    expect(Object.keys(PROFILES).sort()).toEqual([...PLATFORM_IDS].sort());
    for (const id of PLATFORM_IDS) expect(PROFILES[id].id).toBe(id);
  });

  test.each(PLATFORM_IDS)("%s has every field, with sane values", (id) => {
    const p = PROFILES[id];
    expect(p.checkedOn).toBe("2026-11-17");
    expect(p.label.length).toBeGreaterThan(0);
    expect(p.aspectsAccepted).toContain(p.aspect);
    expect(p.resolution.width).toBeGreaterThan(0);
    expect(p.resolution.height).toBeGreaterThan(0);
    // The render size is the profile's own aspect.
    const frame = SAFE_ZONES[p.aspect];
    expect(p.resolution.width / p.resolution.height).toBeCloseTo(frame.width / frame.height, 2);
    expect(p.fps.min).toBeGreaterThanOrEqual(23);
    expect(p.fps.max).toBeGreaterThanOrEqual(p.fps.min);
    expect(p.durationSec.min).toBeGreaterThan(0);
    expect(p.durationSec.max).toBeGreaterThan(p.durationSec.min);
    expect(p.fileMaxBytes).toBeGreaterThan(50 * 1024 ** 2);
    expect(p.loudness.lufs).toBeLessThan(0);
    expect(p.loudness.truePeakDb).toBeLessThan(0);
    expect(["burned", "file", "burned_and_file"]).toContain(p.captions);
    // A surface that says captions come as a file takes one.
    if (p.captions !== "burned") expect(p.captionsFile?.formats.length).toBeGreaterThan(0);
    expect(p.text.descriptionMax).toBeGreaterThanOrEqual(0);
    expect(["chars", "bytes", "utf16", "graphemes"]).toContain(p.text.descriptionUnit);
    if (p.text.hashtags.shown !== null && p.text.hashtags.max !== null) expect(p.text.hashtags.shown).toBeLessThanOrEqual(p.text.hashtags.max);
    if (p.text.firstComment.pinByApi) expect(p.text.firstComment.supported).toBe(true);
    expect(["image", "frame", "image_or_frame", "none"]).toContain(p.cover.kind);
    if (p.chapters.supported) expect(p.chapters).toMatchObject({ first: "00:00", minCount: 3, minLenSec: 10 });
    expect(p.formats.length).toBeGreaterThan(0);
    expect(p.idealPostWindows.length).toBeGreaterThan(0);
    for (const w of p.idealPostWindows) {
      expect(w.days.length).toBeGreaterThan(0);
      expect(w.days.every((d) => d >= 0 && d <= 6)).toBe(true);
      expect(w.from).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      expect(w.to).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      expect(w.from < w.to).toBe(true);
    }
  });

  test("the research's hard limits, as transcribed", () => {
    expect(PROFILES.youtube_short).toMatchObject({ durationSec: { max: 180 }, aiLabelField: "status.containsSyntheticMedia", madeForKidsField: "status.selfDeclaredMadeForKids" });
    expect(PROFILES.youtube_short.text).toMatchObject({ titleMax: 100, descriptionMax: 5000, descriptionUnit: "bytes", titleForbidden: ["<", ">"], hashtags: { shown: 3, max: 60 } });
    expect(PROFILES.youtube_long.chapters).toEqual({ supported: true, first: "00:00", minCount: 3, minLenSec: 10 });
    expect(PROFILES.youtube_long.cover.size).toEqual({ width: 1280, height: 720 });
    expect(PROFILES.tiktok).toMatchObject({ aiLabelField: "is_aigc", captionsFile: null, cover: { kind: "frame" }, durationSec: { min: 3, max: 600 } });
    expect(PROFILES.tiktok.text).toMatchObject({ descriptionMax: 2200, descriptionUnit: "utf16" });
    expect(PROFILES.instagram_reel.text.hashtags.max).toBe(5);
    expect(PROFILES.instagram_reel.gridCrop).toEqual({ width: 1080, height: 1440 });
    expect(PROFILES.instagram_reel.fileMaxBytes).toBe(300 * 1024 ** 2);
    expect(PROFILES.instagram_story.durationSec.max).toBe(60);
    expect(PROFILES.facebook_reel.durationSec).toEqual({ min: 3, max: 90 });
    expect(PROFILES.linkedin).toMatchObject({ aiLabelField: null, captionsFile: { formats: ["srt"] }, text: { descriptionMax: 3000 } });
    expect(PROFILES.x.text.descriptionMax).toBe(280);
    expect(PROFILES.threads.text.descriptionMax).toBe(500);
    expect(PROFILES.pinterest.text).toMatchObject({ titleMax: 100, descriptionMax: 800 });
    expect(PROFILES.bluesky.text).toMatchObject({ descriptionMax: 300, descriptionUnit: "graphemes" });
    // Only YouTube asks "made for kids" by API.
    expect(PLATFORM_IDS.filter((id) => PROFILES[id].madeForKidsField)).toEqual(["youtube_long", "youtube_short"]);
    // Captions files go where the platform takes them: YouTube, LinkedIn, X (and Facebook video, unconfirmed).
    expect(PLATFORM_IDS.filter((id) => PROFILES[id].captionsFile)).toEqual(["youtube_long", "youtube_short", "facebook_video", "linkedin", "x"]);
  });
});

describe("old names still resolve", () => {
  test("config.PLATFORMS is the profile ids; the brief keeps its five names", () => {
    expect(PLATFORMS).toEqual(PLATFORM_IDS);
    expect(BRIEF_PLATFORMS).toEqual(["youtube_shorts", "tiktok", "instagram", "x", "threads"]);
    // Every name a brief or a stored row ever held means a profile.
    for (const name of BRIEF_PLATFORMS) expect(resolvePlatform(name)).not.toBeNull();
  });

  test("aliases, ids, and unknown names", () => {
    expect(PLATFORM_ALIASES).toEqual({ youtube_shorts: "youtube_short", instagram: "instagram_reel" });
    expect(resolvePlatform("youtube_shorts")).toBe("youtube_short");
    expect(resolvePlatform("instagram")).toBe("instagram_reel");
    expect(resolvePlatform("tiktok")).toBe("tiktok");
    expect(resolvePlatform("myspace")).toBeNull();
    expect(resolvePlatform(null)).toBeNull();
    expect(profileOf("instagram").id).toBe("instagram_reel");
    expect(() => profileOf("myspace")).toThrow("Unknown platform myspace");
  });

  test("labels read the same for an id and its alias; an unknown name reads as itself", () => {
    expect(platformLabel("youtube_shorts")).toBe("YouTube Shorts");
    expect(platformLabel("youtube_short")).toBe("YouTube Shorts");
    expect(platformLabel("instagram")).toBe(platformLabel("instagram_reel"));
    expect(platformLabel("tiktok")).toBe("TikTok");
    expect(platformLabel("myspace")).toBe("myspace");
  });

  test("an id's names are itself and every alias that means it", () => {
    expect(platformNames("youtube_short")).toEqual(["youtube_short", "youtube_shorts"]);
    expect(platformNames("instagram_reel")).toEqual(["instagram_reel", "instagram"]);
    expect(platformNames("tiktok")).toEqual(["tiktok"]);
  });

  test("an old name covers its family when reading rows: instagram is every Instagram surface", () => {
    expect(platformNames("instagram_feed")).toEqual(["instagram_feed", "instagram"]);
    expect(platformNames("instagram_story")).toEqual(["instagram_story", "instagram"]);
    expect(platformMatches("instagram", "instagram_story")).toBe(true);
    expect(platformMatches("instagram_reel", "instagram_feed")).toBe(false);
    expect(platformMatches("youtube_shorts", "youtube_short")).toBe(true);
    expect(platformMatches("youtube_shorts", "youtube_long")).toBe(false);
    expect(platformMatches(null, "tiktok")).toBe(false);
    // Labels and profiles still read the old name as its first surface.
    expect(resolvePlatform("instagram")).toBe("instagram_reel");
  });
});

describe("safe zones sit inside the frame", () => {
  test("the 9:16 zone is the research's strictest one", () => {
    expect(SAFE_ZONES["9:16"]).toEqual({ width: 1080, height: 1920, zone: { top: 270, bottom: 670, left: 65, right: 190 } });
    expect(safeZoneOf("tiktok")).toEqual(SAFE_ZONES["9:16"].zone);
    expect(safeZoneOf("youtube_long")).toEqual(SAFE_ZONES["16:9"].zone);
  });

  test.each(Object.entries(SAFE_ZONES))("%s leaves a usable middle", (_aspect, { width, height, zone }) => {
    for (const v of Object.values(zone)) expect(v).toBeGreaterThanOrEqual(0);
    expect(zone.left + zone.right).toBeLessThan(width * 0.5);
    expect(zone.top + zone.bottom).toBeLessThan(height * 0.6);
    // Burned-in captions around y = 1150 to 1250 sit inside the vertical zone.
    if (height === 1920) expect(1250).toBeLessThanOrEqual(height - zone.bottom);
  });
});

describe("formats and lengths", () => {
  test("every format has a surface; shorts never render 16:9; long-form never to TikTok", () => {
    for (const f of FORMATS) expect(platformsFor(f).length).toBeGreaterThan(0);
    expect(platformsFor("short").every((id) => PROFILES[id].aspect !== "16:9")).toBe(true);
    expect(platformsFor("short").filter((id) => PROFILES[id].aspect !== "9:16")).toEqual(["instagram_feed"]);
    expect(platformsFor("longform")).toEqual(["youtube_long", "facebook_video"]);
    expect(allowsFormat("tiktok", "longform")).toBe(false);
    expect(allowsFormat("youtube_short", "short")).toBe(true);
  });

  test("the longest a piece may run is the strictest surface's limit", () => {
    expect(maxLengthSec(["youtube_short", "tiktok", "instagram_reel"])).toBe(180);
    expect(maxLengthSec(["tiktok", "facebook_reel"])).toBe(90);
  });

  test("YouTube counts bytes, TikTok UTF-16 units, Bluesky graphemes", () => {
    const text = "Aura tax 🙏";
    expect(textLength(text, "bytes")).toBe(13);
    expect(textLength(text, "utf16")).toBe(11);
    expect(textLength(text, "chars")).toBe(10);
    expect(textLength("👨‍👩‍👧 hi", "graphemes")).toBe(4);
    expect(textLength("é".repeat(2600), "bytes")).toBeGreaterThan(PROFILES.youtube_short.text.descriptionMax);
  });
});

describe("lane settings in the bibles", () => {
  const bible = (dir: string) => readFile(path.join(dir, "bible.md"), "utf8");

  test.each(LANES.map((l) => [l.id, l] as const))("%s says where it posts, and that it is not made for kids", async (_id, lane) => {
    const text = await bible(laneDir(REPO_DOCS_DIR, lane));
    const platforms = lanePlatformsFrom(text, `${lane.docsDir}/bible.md`);
    expect(platforms.length).toBeGreaterThan(0);
    expect(new Set(platforms).size).toBe(platforms.length);
    // Every surface takes at least one format the lane makes.
    for (const p of platforms) expect(lane.defaultFormats.some((f) => allowsFormat(p, f))).toBe(true);
    expect(madeForKidsFrom(text)).toBe(false);
  });

  test("the account map: Divine Union is on YouTube, TikTok and Reels; only Regen Civics is on LinkedIn among the studio lanes", async () => {
    const of = async (id: string) => lanePlatformsFrom(await bible(laneDir(REPO_DOCS_DIR, LANES.find((l) => l.id === id)!)));
    expect(await of("divine-union")).toEqual(["youtube_long", "youtube_short", "tiktok", "instagram_reel"]);
    expect(await of("seeds")).toContain("pinterest");
    expect(await of("regen-civics")).toContain("linkedin");
    expect(await of("seeds")).not.toContain("linkedin");
  });

  test("the parsers: aliases resolve, a typo throws, no line is none, only yes is yes", () => {
    expect(lanePlatformsFrom("Platforms: youtube_shorts, instagram")).toEqual(["youtube_short", "instagram_reel"]);
    expect(lanePlatformsFrom("# A bible\n\nNo platforms yet.")).toEqual([]);
    expect(lanePlatformsFrom("Platforms: none")).toEqual([]);
    expect(() => lanePlatformsFrom("Platforms: tiktok, tik_tok", "docs/lanes/x/bible.md")).toThrow("docs/lanes/x/bible.md: Platforms: tik_tok is not a platform");
    expect(madeForKidsFrom("Made for kids: no (family co-viewing is not made for kids)")).toBe(false);
    expect(madeForKidsFrom("nothing said")).toBe(false);
    expect(madeForKidsFrom("Made for kids: yes")).toBe(true);
    expect(() => madeForKidsFrom("Made for kids: maybe")).toThrow('say yes or no, not "maybe"');
  });
});

// Finals coming back (stations/18-resolve/final.ts), the pure parts: the
// #final caption, which platform a word means, the platform default, the
// card's buttons and text, and /resolve's arguments.
import { describe, expect, test } from "vitest";
import { parseResolveArgs, parseResolveButton, resolveButtonData, sizeText } from "../../stations/18-resolve/command.ts";
import { finalButtonData, finalCardText, finalPlatforms, isFinalCaption, parseFinalButton, parseFinalCaption, platformFor } from "../../stations/18-resolve/final.ts";
import { parsePieceRef } from "../../stations/18-resolve/refs.ts";

describe("the #final caption", () => {
  test("is a #final tag anywhere, never a word that starts with it", () => {
    expect(isFinalCaption("#final 14-2")).toBe(true);
    expect(isFinalCaption("Done! #FINAL 14-2 tiktok")).toBe(true);
    expect(isFinalCaption("#finalcut 14-2")).toBe(false);
    expect(isFinalCaption("final 14-2")).toBe(false);
    expect(isFinalCaption(null)).toBe(false);
  });

  test("reads the piece, a platform word and a lane tag, as /posted reads a piece", () => {
    expect(parseFinalCaption("#final 14-2")).toEqual({ ref: { seq: 14, code: "2" }, platform: null, lane: null });
    expect(parseFinalCaption("#final 14 2a TikTok")).toEqual({ ref: { seq: 14, code: "2a" }, platform: "tiktok", lane: null });
    expect(parseFinalCaption("Here it is #final #14-p3 reels #du")).toMatchObject({ ref: { seq: 14, code: "3" }, platform: "reels", lane: { lane: "divine-union" } });
    expect(parseFinalCaption("#final")).toEqual({ error: expect.stringMatching(/^Send the finished video with the caption #final 14-2/) });
    expect(parseFinalCaption("#final tiktok")).toHaveProperty("error");
  });

  test("piece refs", () => {
    expect(parsePieceRef("14-2")).toEqual({ ref: { seq: 14, code: "2" }, rest: "" });
    expect(parsePieceRef(" #14 - 2b new")).toEqual({ ref: { seq: 14, code: "2b" }, rest: "new" });
    expect(parsePieceRef("14-2x9")).toBeNull();
    expect(parsePieceRef("hello")).toBeNull();
  });
});

describe("which platform", () => {
  const have = ["youtube_short", "tiktok", "instagram_reel"];

  test("an id, an everyday word, or the one account surface the piece has", () => {
    expect(platformFor("tiktok", have)).toEqual({ platform: "tiktok" });
    expect(platformFor("Reels", have)).toEqual({ platform: "instagram_reel" });
    expect(platformFor("shorts", have)).toEqual({ platform: "youtube_short" });
    expect(platformFor("youtube-short", have)).toEqual({ platform: "youtube_short" });
    expect(platformFor("youtube", have)).toEqual({ platform: "youtube_short" });
    expect(platformFor("instagram", have)).toEqual({ platform: "instagram_reel" });
  });

  test("a real platform the piece doesn't go to, an ambiguous account, a word that is no platform", () => {
    // Divine Union never goes to LinkedIn: its packages never have it.
    expect(platformFor("linkedin", have)).toEqual({ error: "doesn't go to LinkedIn. It goes to YouTube Shorts, TikTok and Instagram Reels" });
    expect(platformFor("youtube", ["youtube_long", "youtube_short"])).toEqual({ error: "goes to YouTube and YouTube Shorts. Name one" });
    expect(platformFor("myspace", have)).toEqual({ error: 'has no platform called "myspace". It goes to YouTube Shorts, TikTok and Instagram Reels' });
  });

  test("the default: every approved package whose Studio render has the first one's shape; a named one alone", () => {
    const pkgs = [
      { platform: "youtube_short", aspect: "9:16" },
      { platform: "tiktok", aspect: "9:16" },
      { platform: "youtube_long", aspect: "16:9" },
      { platform: "instagram_reel", aspect: "9:16" },
    ];
    expect(finalPlatforms(pkgs, null)).toEqual(["youtube_short", "tiktok", "instagram_reel"]);
    expect(finalPlatforms(pkgs, "youtube_long")).toEqual(["youtube_long"]);
    expect(finalPlatforms([], null)).toEqual([]);
  });
});

describe("the card", () => {
  test("its buttons round-trip, and nothing else reads as one", () => {
    const gate = "01JGATE0000000000000000000";
    expect(parseFinalButton(finalButtonData(gate, "a"))).toEqual({ gateId: gate, decision: "approve" });
    expect(parseFinalButton(finalButtonData(gate, "k"))).toEqual({ gateId: gate, decision: "kill" });
    expect(parseFinalButton("fc:short:a")).toBeNull();
    expect(parseFinalButton("mp:01JGATE0000000000000000000")).toBeNull();
    expect(parseResolveButton(resolveButtonData("01JORDER-p01a"))).toBe("01JORDER-p01a");
    expect(parseResolveButton("rx:")).toBeNull();
  });

  test("says what came back, QC's verdict, the package checks, and what each button does; long-form says it needs his Approve", () => {
    const base = {
      code: "14-2",
      platforms: ["tiktok", "instagram_reel"],
      from: "Mira",
      probe: { durationSec: 42.4, width: 1080, height: 1920, fps: 29.97 },
      bytes: 38_000_000,
      expected: { width: 1080, height: 1920, durationSec: 41 },
      lint: ["lint: the caption names a price under the floor", "final: hand-finished in DaVinci Resolve; Rye approves it on its card"],
      longForm: false,
    };
    const passed = finalCardText({ ...base, qc: { pass: true, issues: [] } });
    expect(passed.split("\n")).toEqual([
      "Hand-finished final for piece 14-2: TikTok and Instagram Reels. From Mira.",
      "0:42, 1080x1920, 29.97 fps, 38 MB. The Studio's cut: 0:41, 1080x1920.",
      "QC: passed.",
      "Package checks: lint: the caption names a price under the floor",
      "Approve final puts it in place of the Studio's cut. Keep Studio cut leaves the Studio's.",
    ]);
    const failed = finalCardText({ ...base, longForm: true, qc: { pass: false, issues: [{ message: "loudness -19.2 LUFS, wants -14", fail: true }, { message: "a 3.4 s freeze at 12 s", fail: false }] } });
    expect(failed).toContain("QC: failed.\nProblem: loudness -19.2 LUFS, wants -14\nNote: a 3.4 s freeze at 12 s");
    expect(failed).toContain("Long-form: it posts only with your Approve on this cut.");
    expect(finalCardText({ ...base, qc: null })).toContain("QC: not run here. Watch it before you approve.");
    for (const t of [passed, failed]) expect(t).not.toMatch(/—/);
  });
});

describe("/resolve", () => {
  test("arguments: a piece, and new for a fresh bundle", () => {
    expect(parseResolveArgs("14-2")).toEqual({ ref: { seq: 14, code: "2" }, fresh: false });
    expect(parseResolveArgs("14 2a new")).toEqual({ ref: { seq: 14, code: "2a" }, fresh: true });
    expect(parseResolveArgs("")).toHaveProperty("error");
    expect(parseResolveArgs("14-2 tiktok")).toHaveProperty("error");
  });

  test("sizes as Rye reads them", () => {
    expect(sizeText(1_400_000_000)).toBe("1.4 GB");
    expect(sizeText(820_400_000)).toBe("820 MB");
    expect(sizeText(96_000)).toBe("96 KB");
  });
});

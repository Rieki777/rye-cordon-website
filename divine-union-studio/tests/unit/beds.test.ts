// Music beds (upgrades v2 item 6): what a #bed caption says, the pick, Rye's
// music asks, the licence, and the bed sheet.
import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { FileBrandKits } from "../../shared/brand.ts";
import { ALWAYS, BadBedSheet, LOOPABLE, MAX_PROMPT_CHARS, ROOM_FOR_SPEECH, SHEET_SIZE, bedSheet, bedSheetPages, bedSheetText } from "../../shared/bed-sheet.ts";
import { bedAsset, bedFor, isBedCaption, licenceKnown, moodsIn, musicAsk, parseBedCaption, parseBedId, pickBed, titleFrom } from "../../shared/beds.ts";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { LANE_IDS } from "../../shared/lanes.ts";

const kits = new FileBrandKits(REPO_DOCS_DIR);
const bed = (id: number, over: Partial<{ favorite: boolean; moods: string[]; useCount: number }> = {}) => ({ id, favorite: false, moods: [] as string[], useCount: 0, ...over });

describe("a #bed caption", () => {
  test("is #bed as its own tag", () => {
    expect(isBedCaption("#bed #du serene")).toBe(true);
    expect(isBedCaption("for the #Bed")).toBe(true);
    expect(isBedCaption("#bedroom tour")).toBe(false);
    expect(isBedCaption("bed music")).toBe(false);
    expect(isBedCaption(null)).toBe(false);
  });

  test("gives the lane, the moods, the plan, the source and the tempo", () => {
    expect(parseBedCaption("#bed #civics hopeful warm 84bpm premier")).toEqual({ lane: "regen-civics", moods: ["hopeful", "warm"], tier: "premier", source: "suno", bpm: 84 });
    expect(parseBedCaption("#bed calm")).toEqual({ lane: null, moods: ["calm"], tier: "unknown", source: "suno", bpm: null });
    expect(parseBedCaption("#bed free plan test").tier).toBe("free");
    // Eleven Music is the Studio's paid plan unless said otherwise; a file Rye made is his own.
    expect(parseBedCaption("#bed eleven").source).toBe("eleven_music");
    expect(parseBedCaption("#bed eleven").tier).toBe("paid");
    expect(parseBedCaption("#bed mine").source).toBe("upload");
  });

  test("mood words come from the vocabulary only", () => {
    expect(moodsIn("Serene, CALM and very expensive. calm again")).toEqual(["serene", "calm"]);
  });

  test("a title from the file name", () => {
    expect(titleFrom("DU-B01_serene_new_age (2).mp3", "Bed 3")).toBe("DU-B01 serene new age");
    expect(titleFrom(null, "Bed 3")).toBe("Bed 3");
  });

  test("an id from 12, bed-12 or #12", () => {
    expect([parseBedId("12"), parseBedId("bed-12"), parseBedId("#12"), parseBedId("twelve"), parseBedId("")]).toEqual([12, 12, 12, null, null]);
  });
});

describe("the pick", () => {
  test("favorites first, then mood matches, then the least used", () => {
    const lib = [bed(1, { useCount: 5 }), bed(2, { moods: ["calm"], useCount: 3 }), bed(3, { moods: ["calm"], useCount: 1 }), bed(4, { favorite: true, useCount: 9 })];
    expect(pickBed(lib, { moods: ["calm"] })?.id).toBe(4);
    expect(pickBed(lib.slice(0, 3), { moods: ["calm"] })?.id).toBe(3);
    expect(pickBed(lib.slice(0, 3))?.id).toBe(3);
    expect(pickBed(lib.slice(0, 3), { exclude: [3] , moods: ["calm"] })?.id).toBe(2);
  });

  test("an empty library picks nothing", () => {
    expect(pickBed([])).toBeNull();
    expect(bedFor([], { silenceByDefault: false, ask: "on" })).toBeNull();
  });

  test("a silence lane gets a bed only when Rye asks; no music is always none", () => {
    const lib = [bed(1), bed(2)];
    expect(bedFor(lib, { silenceByDefault: true, ask: null })).toBeNull();
    expect(bedFor(lib, { silenceByDefault: true, ask: "on" })?.id).toBe(1);
    expect(bedFor(lib, { silenceByDefault: false, ask: null })?.id).toBe(1);
    expect(bedFor(lib, { silenceByDefault: false, ask: "off" })).toBeNull();
    expect(bedFor(lib, { silenceByDefault: false, ask: "different", current: 1 })?.id).toBe(2);
    expect(bedFor([bed(1)], { silenceByDefault: false, ask: "different", current: 1 })).toBeNull();
  });

  test("Rye's notes: no music, different music, add music", () => {
    expect(musicAsk("No music on this one")).toBe("off");
    expect(musicAsk("lose the music, keep the room")).toBe("off");
    expect(musicAsk("music off please")).toBe("off");
    expect(musicAsk("different music")).toBe("different");
    expect(musicAsk("try another bed")).toBe("different");
    expect(musicAsk("the music is wrong")).toBe("different");
    expect(musicAsk("add some music under it")).toBe("on");
    expect(musicAsk("with a bed this time")).toBe("on");
    expect(musicAsk("tighter, cut the second pause")).toBeNull();
    expect(musicAsk(null)).toBeNull();
  });
});

describe("the licence", () => {
  test("paid plans are commercial; free and unknown are not", () => {
    expect(["pro", "premier", "platinum", "paid"].every((t) => licenceKnown(t as never))).toBe(true);
    expect(licenceKnown("free")).toBe(false);
    expect(licenceKnown("unknown")).toBe(false);
  });

  test("the EDL asset carries the rights the record gives", () => {
    expect(bedAsset({ id: 7, source: "suno", licenceTier: "pro" })).toEqual({ id: "bed-7", kind: "music", license: "generated", ai_generated: true, commercial_rights: true });
    expect(bedAsset({ id: 7, source: "suno", licenceTier: "unknown" }).commercial_rights).toBe(false);
    expect(bedAsset({ id: 7, source: "upload", licenceTier: "unknown" })).toEqual({ id: "bed-7", kind: "music", license: "own", ai_generated: false, commercial_rights: true });
  });
});

describe("the bed sheet", () => {
  test.each(LANE_IDS)("%s: ten instrumental prompts with every required part", async (lane) => {
    const prompts = bedSheet(await kits.kitFor(lane, null));
    expect(prompts).toHaveLength(SHEET_SIZE);
    for (const p of prompts) {
      for (const part of [...ALWAYS, ROOM_FOR_SPEECH, LOOPABLE, "bpm", "seconds"]) expect(p.style, `${p.n} says ${part}`).toContain(part);
      expect(p.lengthSec).toBeGreaterThanOrEqual(60);
      expect(p.lengthSec).toBeLessThanOrEqual(90);
      expect(p.style.length).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
      // Never a name: the prompt is lowercase words from the kit.
      expect(p.style).not.toMatch(/\p{Lu}/u);
      expect(p.style.toLowerCase()).not.toMatch(/satie|debussy|enya|eno\b|in the style of|like /);
      expect(p.exclude.startsWith("vocals")).toBe(true);
      expect(p.caption).toMatch(/^#bed #\w+ /);
    }
    // Ten different prompts.
    expect(new Set(prompts.map((p) => p.style)).size).toBe(SHEET_SIZE);
  });

  test("Divine Union's is a hushed spa, overly earnest; Regen Civics' is warm and hopeful", async () => {
    const du = bedSheet(await kits.kitFor("divine-union", null)).map((p) => p.style).join("\n");
    expect(du).toContain("spa");
    expect(du).toContain("overly earnest");
    expect(du).toMatch(/new age/);
    expect(du).toMatch(/pads/);
    const civics = bedSheet(await kits.kitFor("regen-civics", null)).map((p) => p.style).join("\n");
    expect(civics).toContain("warm and hopeful");
  });

  test("a sheet word with a capital letter, likely a name, is refused", async () => {
    const kit = await kits.kitFor("divine-union", null);
    const named = { ...kit, sound: { ...kit.sound, sheet: { ...kit.sound.sheet!, instruments: ["piano like Satie"] } } };
    expect(() => bedSheet(named)).toThrow(BadBedSheet);
  });

  test("the Telegram reply holds the ten prompts and how to send them back", async () => {
    const text = bedSheetText("divine-union", bedSheet(await kits.kitFor("divine-union", null)));
    const lines = text.split("\n");
    expect(lines.filter((l) => /^\d+\. instrumental, no vocals/.test(l))).toHaveLength(10);
    expect(text).toContain("#bed #du");
    expect(text).not.toMatch(/—/);
  });

  test("docs/lanes/<lane>/bed-sheet.md is the sheet as written now (pnpm beds:sheet)", async () => {
    const pages = await bedSheetPages(REPO_DOCS_DIR);
    expect(pages.map((p) => p.lane)).toEqual([...LANE_IDS]);
    // A Windows checkout may hold the page with CRLF line ends.
    for (const p of pages) expect((await readFile(p.file, "utf8")).replace(/\r\n/g, "\n"), `${p.file} is stale: run pnpm beds:sheet`).toBe(p.text);
  });
});

// Brand kits as data (WP 1.4) and the edit profiles: every lane's DRAFT kit
// parses and keeps its own rules; series overrides; nothing hardcodes a look.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { BrandKitFile, CEILING_MOTIONS, FileBrandKits, kitErrors, layoutFor, readBrandFile, resolveKit, safeZoneFor, templateCatalog, type BrandKits } from "../../shared/brand.ts";
import { EDIT_PROFILES, accountOf, editProfileFor } from "../../shared/edit-profiles.ts";
import { EXPLICIT_TELL } from "../../shared/absurdity.ts";
import { LANE_IDS } from "../../shared/lanes.ts";
import { PLATFORM_IDS, PROFILES, SAFE_ZONES } from "../../shared/platforms.ts";

const DOCS = path.resolve("docs");

describe("brand kits", () => {
  test.each(LANE_IDS)("%s has a DRAFT kit that parses and passes its own rules", async (lane) => {
    const file = await readBrandFile(DOCS, lane);
    expect(file.status).toBe("draft");
    expect(file.lane).toBe(lane);
    expect(kitErrors(file)).toEqual([]);
    const kit = await new FileBrandKits(DOCS).kitFor(lane, null);
    expect(kit.ref).toBe(`${lane}@1-draft`);
    for (const f of kit.fonts) expect(f.license).toBe("OFL");
    // Every kit's text boxes sit inside every profile's safe zone it may render.
    for (const aspect of Object.keys(SAFE_ZONES) as (keyof typeof SAFE_ZONES)[]) {
      const { width, height } = SAFE_ZONES[aspect];
      const zone = safeZoneFor(kit, aspect);
      const layout = layoutFor(kit, aspect);
      for (const b of [layout.caption, ...Object.values(layout.beats).map((x) => x!.box)]) {
        expect(b.x * width).toBeGreaterThanOrEqual(zone.left);
        expect((b.x + b.w) * width).toBeLessThanOrEqual(width - zone.right + 1e-6);
        expect(b.y * height).toBeGreaterThanOrEqual(zone.top);
        expect((b.y + b.h) * height).toBeLessThanOrEqual(height - zone.bottom + 1e-6);
      }
    }
  });

  test("Divine Union: the Ministry draft, premium, keep the pauses, no disclosure that says comedy, no lower third", async () => {
    const kit = await new FileBrandKits(DOCS).kitFor("divine-union", null);
    expect(kit.direction).toMatch(/provisional/);
    expect(kit.tone_ceiling).toBe("premium");
    expect(kit.pause_policy).toBe("keep");
    expect(kit.pad_ms).toEqual({ min: 120, max: 200 });
    expect(kit.cut_floor_sec).toBe(3);
    expect(kit.beats.allowed).not.toContain("lower_third");
    expect(kit.beats.allowed).toContain("signature");
    expect(JSON.stringify(kit)).not.toMatch(/comedy|satire/i);
  });

  test("a sincere lane has no signature beat and Regen Civics pads tight", async () => {
    const kits = new FileBrandKits(DOCS);
    const civics = await kits.kitFor("regen-civics", null);
    expect(civics.pad_ms).toEqual({ min: 30, max: 120 });
    expect(civics.pause_policy).toBe("natural");
    for (const lane of ["regen-civics", "rye"] as const) expect((await kits.kitFor(lane, null)).beats.allowed).not.toContain("signature");
  });

  test("a series override: the ReGen Ship is playful with its own end card; the Priestess discloses AI as craft", async () => {
    const kits = new FileBrandKits(DOCS);
    const ship = await kits.kitFor("regen-civics", "ReGen Ship");
    expect(ship.tone_ceiling).toBe("playful");
    expect(ship.end_card.text).toBe("Next voyage on the playlist.");
    expect(ship.ref).toBe("regen-civics+regen-ship@1-draft");
    expect((await kits.kitFor("regen-civics", null)).tone_ceiling).toBe("warm");
    expect((await kits.kitFor("regen-civics", "Priestess")).disclosure_line).toBe("Animated with AI tools from Rye's original story.");
    expect((await kits.kitFor("regen-civics", "Amora")).tone_ceiling).toBe("warm");
    await expect(kits.kitFor("regen-civics", "Atlantis")).rejects.toThrow(/not a series of Regen Civics/);
  });

  test("a kit's rules: a pad past 200 ms, a widened safe box, a comedy end card in Divine Union", async () => {
    const raw = JSON.parse(await readFile(path.join(DOCS, "lanes/divine-union/brand.json"), "utf8"));
    const bad = BrandKitFile.parse({
      ...raw,
      pad_ms: { min: 120, max: 260 },
      safe_box: { "9:16": { top: 100, bottom: 672, left: 120, right: 192 } },
      end_card: { ...raw.end_card, text: "A comedy ministry." },
    });
    const errors = kitErrors(bad).join("\n");
    expect(errors).toContain("pads stay inside 30 to 200 ms");
    expect(errors).toContain("widens the profile's 270");
    expect(errors).toContain("the absurdity is the tell");
  });

  test.each(["A satirical ministry.", "Comedic relief, per aura.", "It parodies nothing.", "#satire", "Just kidding."])("Divine Union's kit refuses the explicit tell %j, the same words Check refuses", async (line) => {
    const raw = BrandKitFile.parse(JSON.parse(await readFile(path.join(DOCS, "lanes/divine-union/brand.json"), "utf8")));
    expect(kitErrors({ ...raw, disclosure_line: line }).join("\n")).toContain("the absurdity is the tell");
    expect(kitErrors({ ...raw, end_card: { ...raw.end_card, text: line } }).join("\n")).toContain("the absurdity is the tell");
    expect(EXPLICIT_TELL.test(line)).toBe(true);
    // A sincere lane may say what it likes about comedy.
    const civics = BrandKitFile.parse(JSON.parse(await readFile(path.join(DOCS, "lanes/regen-civics/brand.json"), "utf8")));
    expect(kitErrors({ ...civics, disclosure_line: line })).toEqual([]);
  });

  test("the look is swappable: any BrandKits implementation serves a run", async () => {
    const raw = BrandKitFile.parse(JSON.parse(await readFile(path.join(DOCS, "lanes/divine-union/brand.json"), "utf8")));
    const retreat = { ...raw, direction: "B-retreat", colors: { greige: "#DDD5C8", ink: "#2A2622", plum: "#5B3A4C" } };
    const kits: BrandKits = { kitFor: async (lane, series) => resolveKit(retreat, lane, series) };
    expect((await kits.kitFor("divine-union", null)).colors.plum).toBe("#5B3A4C");
    expect(() => resolveKit(retreat, "regen-civics", null)).toThrow(/loaded for regen-civics/);
  });

  test("the template catalog lists each allowed beat with its fields", async () => {
    const kit = await new FileBrandKits(DOCS).kitFor("divine-union", null);
    const catalog = templateCatalog(kit);
    expect(catalog).toContain("- hook_card: template divine-union/hook_card, fields text, at most 48 characters");
    expect(catalog).not.toContain("lower_third");
  });

  test("tone ceilings: premium never whips, flashes or zooms", () => {
    for (const bad of ["whip", "flash", "zoom", "bounce", "shake", "pop"] as const) expect(CEILING_MOTIONS.premium).not.toContain(bad);
    expect(CEILING_MOTIONS.playful).toContain("whip");
  });
});

describe("edit profiles", () => {
  test("every platform has one, and its window fits inside the platform's hard limit", () => {
    for (const id of PLATFORM_IDS) {
      const p = EDIT_PROFILES[id];
      expect(p.lengthSec.max).toBeLessThanOrEqual(PROFILES[id].durationSec.max);
      expect(p.lengthSec.min).toBeLessThanOrEqual(p.lengthSec.max);
    }
  });

  test("slots A to D, the only re-caption, and accounts", () => {
    expect([EDIT_PROFILES.tiktok.slot, EDIT_PROFILES.youtube_short.slot, EDIT_PROFILES.instagram_reel.slot, EDIT_PROFILES.linkedin.slot]).toEqual(["A", "B", "C", "D"]);
    expect(PLATFORM_IDS.filter((p) => EDIT_PROFILES[p].recaptionOf)).toEqual(["facebook_reel"]);
    expect(accountOf("youtube_long")).toBe(accountOf("youtube_short"));
    expect(accountOf("instagram_feed")).toBe(accountOf("instagram_reel"));
  });

  test("a lane narrows a platform: Divine Union never ends on a send line, and its pace is the stricter", () => {
    const reel = editProfileFor("instagram_reel", "divine-union");
    expect(reel.endings).toEqual(["loop", "end_card"]);
    expect(editProfileFor("tiktok", "divine-union").maxCutsPerSec).toBe(0.33);
    expect(editProfileFor("tiktok", "regen-civics").maxCutsPerSec).toBe(0.5);
    expect(editProfileFor("instagram_reel", "regen-civics").endings).toContain("send_line");
  });
});

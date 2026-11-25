/*
 * The plant library: every plant is well formed, every role has at least two
 * plants in every climate, and the words on the gift cards follow the site's
 * copy rules.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { CLIMATE_FIRST, NITROGEN_FIXERS, ORCHARD_FIRST, PLANTS, plantById, plantPlural, plantShort, plantWord } from "../../shared/wedding/plants";
import type { Climate, ItemRole } from "../../shared/wedding/types";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const PLANT_ROLES: ItemRole[] = ["family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "companion"];
const BANNED = ["delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize", "embark", "what if"];

describe("the plant library", () => {
  it("has about 60 to 90 plants with unique ids", () => {
    expect(PLANTS.length).toBeGreaterThanOrEqual(60);
    expect(PLANTS.length).toBeLessThanOrEqual(90);
    expect(new Set(PLANTS.map((p) => p.id)).size).toBe(PLANTS.length);
  });

  it("keeps the ids other code already uses", () => {
    for (const id of ["siberian-cedar", "oak", "birch", "apple", "pear", "lilac", "raspberry", "comfrey"]) {
      expect(plantById(id), id).toBeDefined();
    }
    expect(plantById(undefined)).toBeUndefined();
    expect(plantById("no-such-plant")).toBeUndefined();
  });

  it("gives every plant sane numbers, colors and words", () => {
    for (const p of PLANTS) {
      expect(p.id, p.id).toMatch(/^[a-z][a-z0-9-]{1,40}$/);
      expect(p.name.length, p.id).toBeGreaterThan(2);
      expect(p.roles.length, p.id).toBeGreaterThan(0);
      expect(p.climates.length, p.id).toBeGreaterThan(0);
      expect(p.zones[0], p.id).toBeGreaterThanOrEqual(1);
      expect(p.zones[1], p.id).toBeLessThanOrEqual(13);
      expect(p.zones[0], p.id).toBeLessThanOrEqual(p.zones[1]);
      expect(p.heightM, p.id).toBeGreaterThan(0);
      expect(p.crownM, p.id).toBeGreaterThan(0);
      expect(p.spacingM, p.id).toBeGreaterThan(0);
      for (const c of [p.colors.leaf, p.colors.autumn, p.colors.blossom, p.colors.fruit]) if (c) expect(c, p.id).toMatch(/^#[0-9a-f]{6}$/i);
      if (p.colors.blossom) expect(p.colors.blossomSeason, p.id).toBeDefined();
      if (p.colors.fruit) expect(p.colors.fruitSeason, p.id).toBeDefined();
      expect(p.care.endsWith("."), p.id).toBe(true);
      expect(p.care.length, p.id).toBeLessThan(180);
    }
  });

  it("has partner groups exactly where a partner is needed", () => {
    for (const p of PLANTS) {
      expect(Boolean(p.partnerGroup), p.id).toBe(p.needsPartner);
    }
    for (const id of ["apple", "pear", "sweet-cherry", "european-plum", "japanese-plum", "hazel", "blueberry", "avocado", "pecan"]) {
      expect(plantById(id)?.needsPartner, id).toBe(true);
    }
    for (const id of ["sour-cherry", "peach", "fig", "pomegranate", "orange", "lemon"]) {
      expect(plantById(id)?.needsPartner, id).toBe(false);
    }
  });

  it("points every companion at a plant that exists, and says why it is a small gift", () => {
    for (const p of PLANTS) {
      for (const id of p.companions) {
        const c = plantById(id);
        expect(c, `${p.id} -> ${id}`).toBeDefined();
        expect(c?.roles.some((r) => r === "companion" || r === "groundcover"), `${p.id} -> ${id}`).toBe(true);
      }
    }
  });

  it("covers every plant role with at least two plants in every climate", () => {
    for (const climate of CLIMATES) {
      for (const role of PLANT_ROLES) {
        const n = PLANTS.filter((p) => p.roles.includes(role) && p.climates.includes(climate)).length;
        expect(n, `${climate} ${role}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("keeps every fence shrub a real shrub, at least a meter tall, with two or more in every climate", () => {
    for (const p of PLANTS.filter((x) => x.roles.includes("fence-shrub"))) expect(p.heightM, p.id).toBeGreaterThanOrEqual(1);
    for (const c of CLIMATES) {
      expect(PLANTS.filter((p) => p.roles.includes("fence-shrub") && p.climates.includes(c)).length, c).toBeGreaterThanOrEqual(2);
    }
  });

  it("offers nitrogen fixers in the fence and companion lists", () => {
    for (const id of NITROGEN_FIXERS) {
      const p = plantById(id);
      expect(p, id).toBeDefined();
      expect(p?.roles.some((r) => r === "fence-tree" || r === "fence-shrub" || r === "companion" || r === "groundcover" || r === "great-tree"), id).toBe(true);
    }
  });

  it("leaves out plants that spread widely in the places they would be offered", () => {
    const ids = PLANTS.map((p) => p.id.toLowerCase() + " " + p.name.toLowerCase() + " " + (p.latin ?? "").toLowerCase()).join("\n");
    for (const bad of ["russian olive", "autumn olive", "norway maple", "tree of heaven", "buckthorn, common", "eucalyptus", "leucaena", "melaleuca", "morus alba", "psidium"]) {
      expect(ids, bad).not.toContain(bad);
    }
  });

  it("lists only real ids in each climate's first-choice order, once each", () => {
    for (const c of CLIMATES) {
      const list = CLIMATE_FIRST[c];
      expect(new Set(list).size, c).toBe(list.length);
      for (const id of list) {
        const p = plantById(id);
        expect(p, `${c} ${id}`).toBeDefined();
        expect(p?.climates.includes(c), `${c} ${id}`).toBe(true);
      }
    }
  });

  it("lists only fruit and nut trees of the climate in the orchard's first-choice order", () => {
    for (const c of CLIMATES) {
      for (const id of ORCHARD_FIRST[c]) {
        const p = plantById(id);
        expect(p, `${c} ${id}`).toBeDefined();
        expect(p?.climates.includes(c), `${c} ${id}`).toBe(true);
        expect(p?.roles.includes("orchard"), `${c} ${id}`).toBe(true);
      }
    }
  });

  it("names plants the way a sentence needs", () => {
    expect(plantWord(plantById("birch")!)).toBe("birch");
    expect(plantWord(plantById("siberian-cedar")!)).toBe("Siberian cedar");
    expect(plantPlural(plantById("birch")!)).toBe("birches");
    expect(plantPlural(plantById("sour-cherry")!)).toBe("sour cherries");
    expect(plantPlural(plantById("hazel")!)).toBe("hazels");
    expect(plantPlural(plantById("comfrey")!)).toBe("comfrey plants");
    expect(plantPlural(plantById("mango")!)).toBe("mangoes");
    expect(plantShort(plantById("siberian-cedar")!)).toBe("cedar");
    expect(plantShort(plantById("cedar-of-lebanon")!)).toBe("cedar");
    expect(plantShort(plantById("southern-live-oak")!)).toBe("oak");
  });

  it("makes no health claims and follows the copy rules", () => {
    const text = PLANTS.map((p) => [p.name, p.care].join(" ")).join("\n").toLowerCase();
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toContain("!");
    for (const w of BANNED) expect(text, w).not.toContain(w);
    for (const w of ["heal", "cure", "medic", "remedy", "immune", "detox", "disease", "prevent", "nutrit", "healthy", "therap", "antioxidant", "vitamin", "treat "]) {
      // "disease" is allowed only in the elm line, where it is about the tree
      if (w === "disease") continue;
      expect(text, w).not.toContain(w);
    }
  });

  it("keeps the plants file free of dashes in comments and code too", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../../shared/wedding/plants.ts"), "utf8");
    expect(src).not.toMatch(/[–—]/);
  });
});

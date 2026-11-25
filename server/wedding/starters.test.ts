/*
 * The starters of a land design: what each one holds for every climate, that
 * every plant suits the land it is for, that nothing leaves the land or is
 * offered as a gift, that the same land always gives the same items, and
 * that the steps a new design sends for a starter or for a shared design are
 * ones the reducer accepts, in an order that works.
 */

import { describe, expect, it } from "vitest";
import { fromParam, fromSteps, itemFromPublic, startParam, starterSteps } from "../../client/src/components/wedding/journey/newBody";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { publicCopy, type PublicDesign } from "../../shared/wedding/commons";
import { demoDocs } from "../../shared/wedding/demo";
import { onTheLand } from "../../shared/wedding/geometry";
import { layerOf } from "../../shared/wedding/land";
import { plantById } from "../../shared/wedding/plants";
import { itemIn, type Step } from "../../shared/wedding/steps";
import { POT_MAP_M, starterById, starterLand, STARTERS } from "../../shared/wedding/starters";
import { LIMITS, ROLE_KIND, type Climate, type Docs, type Shared } from "../../shared/wedding/types";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const NOW = "2026-11-25T10:00:00.000Z";
const partner = { role: "partner", seat: "a", guestId: "t" } as const;

/** a land design that has just been made, as New leaves it */
const fresh = (): Docs => newDocs("w1", { kind: "land", name: "Hillside", a: { word: "Goddess" }, b: { word: "God" } }, { now: NOW, id: () => "i1" });

/** send each step as a partner would, with ids that never repeat */
function send(docs: Docs, steps: Step[]): Docs {
  let n = 0;
  let d = docs;
  for (const s of steps) d = applyStep(d, s, partner, { now: NOW, id: () => `id${(n++).toString(36).padStart(5, "0")}` }).docs;
  return d;
}

describe("the starters", () => {
  it("are five: one tree in a pot, a small yard, a quarter acre, a full hectare and bare land", () => {
    expect(STARTERS.map((s) => s.id)).toEqual(["pot", "yard", "quarter", "hectare", "bare"]);
    expect(STARTERS.map((s) => [s.widthM, s.depthM])).toEqual([
      [POT_MAP_M, POT_MAP_M],
      [10, 15],
      [32, 32],
      [100, 100],
      [100, 100],
    ]);
    for (const s of STARTERS) {
      expect(s.name.length).toBeGreaterThan(3);
      expect(s.line.length).toBeGreaterThan(20);
      expect(s.size.length).toBeGreaterThan(3);
      expect(starterById(s.id)).toBe(s);
    }
    expect(starterById("nonsense")).toBeUndefined();
  });

  it("hold the pot to a map no smaller than the app allows", () => {
    expect(POT_MAP_M).toBeGreaterThanOrEqual(LIMITS.landMinM);
  });

  for (const climate of CLIMATES) {
    for (const s of STARTERS) {
      it(`${s.id} for a ${climate} land: plants that suit it, all on the land, nothing a gift`, () => {
        const land = starterLand(s, climate);
        const items = s.itemsFor(land);
        if (s.id === "bare") expect(items).toEqual([]);
        else expect(items.length).toBeGreaterThan(s.id === "pot" ? 1 : 10);
        for (const it of items) {
          expect(itemIn.safeParse(it).success, it.label).toBe(true);
          expect(it.gift.open, it.label).toBe(false);
          if (it.plantId) {
            const p = plantById(it.plantId);
            expect(p, it.plantId).toBeTruthy();
            // a library plant of any role must suit the climate it was chosen for
            if (ROLE_KIND[it.role] === "plant") expect(p!.climates, `${it.plantId} in ${climate}`).toContain(climate);
          }
          for (const pt of [it.at, it.row, ...(it.path ?? [])]) if (pt) expect(onTheLand(land, pt), `${it.label} at ${JSON.stringify(pt)}`).toBe(true);
          if (it.role === "layer-plant") expect(layerOf(it) ?? it.layer).toBeTruthy();
        }
      });
    }
  }

  it("make the pot one small tree or shrub with basil or strawberry (or a herb that suits) at its feet", () => {
    for (const climate of CLIMATES) {
      const land = starterLand(starterById("pot")!, climate);
      const [tree, foot, ...rest] = starterById("pot")!.itemsFor(land);
      expect(rest).toEqual([]);
      expect(tree.qty).toBe(1);
      expect(tree.size).toBe("potted");
      expect(plantById(tree.plantId)!.crownM).toBeLessThanOrEqual(6);
      expect(foot.size).toBe("potted");
      expect(plantById(foot.plantId)!.heightM).toBeLessThan(1.5);
    }
    const temperate = starterById("pot")!.itemsFor(starterLand(starterById("pot")!, "temperate"));
    expect(temperate[1].plantId).toBe("wild-strawberry");
    const warm = starterById("pot")!.itemsFor(starterLand(starterById("pot")!, "tropical"));
    expect(warm[1].plantId).toBe("holy-basil");
  });

  it("are the same every time for the same land, and differ with the climate", () => {
    for (const s of STARTERS) {
      for (const climate of CLIMATES) {
        const a = JSON.stringify(s.itemsFor(starterLand(s, climate)));
        expect(JSON.stringify(s.itemsFor(starterLand(s, climate)))).toBe(a);
      }
    }
    const cold = JSON.stringify(starterById("quarter")!.itemsFor(starterLand(starterById("quarter")!, "cold")));
    const dry = JSON.stringify(starterById("quarter")!.itemsFor(starterLand(starterById("quarter")!, "arid")));
    expect(cold).not.toBe(dry);
  });

  it("keep to a zone when one is given", () => {
    const s = starterById("quarter")!;
    const land = starterLand(s, "temperate", 5);
    for (const it of s.itemsFor(land)) {
      const p = plantById(it.plantId);
      if (p && ROLE_KIND[it.role] === "plant") expect(p.climates).toContain("temperate");
    }
  });

  it("never say wedding, and use none of the gendered words", () => {
    const all = JSON.stringify(STARTERS.map((s) => [s.name, s.line, s.size, ...s.itemsFor(starterLand(s, "temperate")).map((i) => i.label)]));
    expect(all).not.toMatch(/wedding|bride|groom|husband|wife|crown\b/i);
    expect(all).not.toMatch(/[–—]/);
  });
});

describe("what a new design sends for a starter", () => {
  it("sends the size and climate first, then the items, in an order the reducer accepts", () => {
    for (const s of STARTERS) {
      for (const climate of CLIMATES) {
        const steps = starterSteps(s, climate);
        const items = s.itemsFor(starterLand(s, climate));
        const lands = steps.filter((x) => x.step === "land.set");
        if (steps.length) {
          const first = steps[0];
          if (first.step === "land.set") {
            expect(first.widthM).toBe(s.widthM);
            expect(first.depthM).toBe(s.depthM);
            expect(first.climate).toBe(climate);
            expect(first.gate).toBeTruthy();
          }
        }
        expect(lands.length).toBeLessThanOrEqual(1);
        const replace = steps.find((x) => x.step === "items.replace");
        if (items.length) expect(replace && replace.step === "items.replace" && replace.items.length).toBe(items.length);
        else expect(replace).toBeUndefined();
        const made = send(fresh(), steps);
        expect(made.plan.land.widthM).toBe(s.widthM);
        expect(made.plan.land.depthM).toBe(s.depthM);
        expect(made.plan.land.climate).toBe(climate);
        expect(made.plan.items.length).toBe(items.length);
        expect(made.plan.items.every((i) => !i.gift.open)).toBe(true);
        expect(made.plan.kind).toBe("land");
      }
    }
  });

  it("sends nothing at all for bare land in the usual climate", () => {
    expect(starterSteps(starterById("bare")!, "temperate")).toEqual([]);
    expect(starterSteps(starterById("bare")!, "arid").map((x) => x.step)).toEqual(["land.set"]);
  });

  it("reads ?start= and keeps only a starter that exists", () => {
    expect(startParam("?way=land&start=pot")).toBe("pot");
    expect(startParam("start=hectare")).toBe("hectare");
    expect(startParam("start=moon")).toBeNull();
    expect(startParam("")).toBeNull();
  });
});

describe("what a new design sends when it begins from a shared design", () => {
  const shared: Shared = { id: "abcdefghijkl", title: "The south meadow", by: "Ana", picture: false, at: NOW, renewedAt: NOW };
  const docs = demoDocs();
  docs.plan.land.zone = 7;
  docs.plan.land.ecoregion = "Western European broadleaf forests";
  docs.plan.land.boundary = [
    { x: 4, y: 4 },
    { x: docs.plan.land.widthM - 4, y: 4 },
    { x: docs.plan.land.widthM - 4, y: docs.plan.land.depthM - 4 },
    { x: 4, y: docs.plan.land.depthM - 4 },
  ];
  const pub: PublicDesign = publicCopy(docs, shared);

  it("reads ?from= and keeps only a well-formed id", () => {
    expect(fromParam("?way=land&from=abcdefghijkl")).toBe("abcdefghijkl");
    expect(fromParam("from=short")).toBeNull();
    expect(fromParam("from=abcdefghijk$")).toBeNull();
    expect(fromParam("")).toBeNull();
  });

  it("maps a public item to one that is closed, for later, and valid", () => {
    expect(pub.items.length).toBeGreaterThan(5);
    for (const p of pub.items) {
      const it = itemFromPublic(p);
      expect(it.gift).toEqual({ open: false });
      expect(it.when).toBe("later");
      expect(itemIn.safeParse(it).success, p.label).toBe(true);
    }
  });

  it("is one land.set with the shape, then one items.replace", () => {
    const steps = fromSteps(pub);
    expect(steps.map((s) => s.step)).toEqual(["land.set", "items.replace"]);
    const land = steps[0];
    if (land.step !== "land.set") throw new Error("land.set first");
    expect(land.widthM).toBe(pub.land.widthM);
    expect(land.depthM).toBe(pub.land.depthM);
    expect(land.climate).toBe(pub.land.climate);
    expect(land.zone).toBe(7);
    expect(land.boundary).toEqual(pub.land.boundary);
    expect(land.ecoregion).toBe("Western European broadleaf forests");
    const replace = steps[1];
    if (replace.step !== "items.replace") throw new Error("items.replace second");
    expect(replace.items.length).toBe(pub.items.length);
  });

  it("makes a design with the same land and the same items, none of them a gift", () => {
    const made = send(fresh(), fromSteps(pub));
    expect(made.plan.land.widthM).toBe(pub.land.widthM);
    expect(made.plan.land.zone).toBe(7);
    expect(made.plan.land.boundary?.length).toBe(4);
    expect(made.plan.land.ecoregion).toBe("Western European broadleaf forests");
    expect(made.plan.items.length).toBe(pub.items.length);
    expect(made.plan.items.every((i) => !i.gift.open && i.when === "later")).toBe(true);
    // nothing private came along
    expect(JSON.stringify(made.plan)).not.toMatch(/Hollis|Rosa|Sarah|John/);
  });

  it("sends more than 400 items in batches", () => {
    const many: PublicDesign = { ...pub, items: Array.from({ length: 900 }, (_, i) => ({ ...pub.items[i % pub.items.length] })) };
    const steps = fromSteps(many);
    expect(steps.map((s) => s.step)).toEqual(["land.set", "items.replace", "item.addMany", "item.addMany"]);
    const sizes = steps.slice(1).map((s) => (s.step === "items.replace" || s.step === "item.addMany" ? s.items.length : 0));
    expect(sizes).toEqual([400, 400, 100]);
  });
});

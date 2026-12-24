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
import { inPoly, landArea, onTheLand, plantPoints } from "../../shared/wedding/geometry";
import { booksLayout, layerOf } from "../../shared/wedding/land";
import { plantById } from "../../shared/wedding/plants";
import { polycultureFor, sunWindow } from "../../shared/wedding/polyculture";
import { itemIn, type Step } from "../../shared/wedding/steps";
import { POT_MAP_M, starterById, starterLand, starterLandFields, STARTERS } from "../../shared/wedding/starters";
import { LIMITS, ROLE_KIND, gardenStyle, type Climate, type Docs, type Shared } from "../../shared/wedding/types";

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
    // the pot is its small square map; every other starter is an oblong frame holding a soft, uneven line, never a square
    expect([STARTERS[0].widthM, STARTERS[0].depthM]).toEqual([POT_MAP_M, POT_MAP_M]);
    const target: Record<string, number> = { yard: 150, quarter: 1000, hectare: 10000, bare: 10000 };
    for (const s of STARTERS.slice(1)) {
      expect(s.widthM, s.id).toBeGreaterThan(s.depthM);
      const land = starterLand(s, "temperate");
      expect(land.boundarySoft, s.id).toBe(true);
      expect(land.boundary!.length, s.id).toBeGreaterThanOrEqual(12);
      expect(landArea(land) / target[s.id], s.id).toBeGreaterThan(0.95);
      expect(landArea(land) / target[s.id], s.id).toBeLessThan(1.05);
      // the gate stands on the line
      expect(land.gate, s.id).toBeTruthy();
    }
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

describe("the gardens in the starters grow like a forest", () => {
  const gardens = (id: string, climate: Climate) => {
    const s = starterById(id)!;
    return s.itemsFor(starterLand(s, climate)).filter((i) => i.role === "garden");
  };

  it("plant the yard, the quarter acre and the hectare's garden as a mixed polyculture with a mix", () => {
    for (const climate of CLIMATES) {
      for (const id of ["yard", "quarter", "hectare"]) {
        const land = starterLand(starterById(id)!, climate);
        const poly = gardens(id, climate).filter((g) => gardenStyle(g) === "polyculture");
        expect(poly, `${id} ${climate}`).toHaveLength(1);
        expect(poly[0].mix!.length, `${id} ${climate}`).toBeGreaterThanOrEqual(12);
        expect(poly[0].mix!.length).toBeLessThanOrEqual(LIMITS.mix);
        expect(poly[0].mix).toEqual(polycultureFor(land, { areaM2: poly[0].area!.w * poly[0].area!.h, seed: "garden" }).ids);
        for (const m of poly[0].mix!) expect(plantById(m)!.climates).toContain(climate);
        expect(itemIn.safeParse(poly[0]).success).toBe(true);
      }
      // a pot and bare land have no garden at all
      expect(gardens("pot", climate)).toEqual([]);
      expect(gardens("bare", climate)).toEqual([]);
    }
  });

  it("lay a young forest garden between the young fruit trees in the larger starters, in every climate", () => {
    for (const climate of CLIMATES) {
      for (const id of ["quarter", "hectare"]) {
        const s = starterById(id)!;
        const land = starterLand(s, climate);
        const items = s.itemsFor(land);
        const young = items.filter((i) => i.role === "garden" && gardenStyle(i) === "young-forest");
        expect(young, `${id} ${climate}`).toHaveLength(1);
        const g = young[0];
        expect(g.label).toMatch(/^the young forest garden between the /);
        expect(g.when).toBe("later");
        expect(g.gift.open).toBe(false);
        expect(g.mix!.length, `${id} ${climate}`).toBeGreaterThanOrEqual(12);
        expect(g.mix!.length).toBeLessThanOrEqual(LIMITS.mix);
        expect(new Set(g.mix).size).toBe(g.mix!.length);
        expect(itemIn.safeParse(g).success, `${id} ${climate}`).toBe(true);
        for (const m of g.mix!) {
          expect(plantById(m)!.climates, `${climate} ${m}`).toContain(climate);
          expect(plantById(m)!.spreads, m).toBeFalsy();
        }
        // it is a sunny mix for the first years, with annuals in it
        expect(g.mix!.some((m) => plantById(m)!.life !== "perennial"), `${id} ${climate}`).toBe(true);
        // it sits among fruit trees of one kind, and the sun there lasts a few years at least
        const kind = items.filter((i) => i.role === "orchard" && i.plantId && g.label.includes(plantById(i.plantId)!.name.toLowerCase().split(" ")[0]));
        expect(kind.length, `${id} ${climate}`).toBeGreaterThanOrEqual(1);
        const window = sunWindow(kind, land);
        expect(window?.none, `${id} ${climate}`).toBe(false);
        // and it never lies on the house, the pond or any other place with an area
        const box = (i: { at?: { x: number; y: number }; area?: { w: number; h: number } }) => ({ x0: i.at!.x - i.area!.w / 2, x1: i.at!.x + i.area!.w / 2, y0: i.at!.y - i.area!.h / 2, y1: i.at!.y + i.area!.h / 2 });
        const gb = box(g);
        for (const o of items) {
          if (o === g || o.role === "orchard" || !o.at || !o.area) continue;
          const ob = box(o);
          expect(gb.x0 < ob.x1 && ob.x0 < gb.x1 && gb.y0 < ob.y1 && ob.y0 < gb.y1, `${id} ${climate} overlaps ${o.label}`).toBe(false);
        }
      }
    }
  });

  it("keep the wedding layout as it was: the young forest garden belongs to a land design's starters only", () => {
    const land = starterLand(starterById("hectare")!, "temperate");
    expect(booksLayout(land).filter((i) => i.role === "garden" && gardenStyle(i) === "young-forest")).toEqual([]);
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

  it("sends no items at all for bare land, in any climate", () => {
    for (const climate of CLIMATES) {
      const steps = starterSteps(starterById("bare")!, climate).map((x) => x.step);
      expect(steps.filter((x) => x !== "land.set")).toEqual([]);
      expect(steps.length).toBeLessThanOrEqual(1);
    }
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

  it("maps a public item to one that is closed, drawn in full, with no word of where the other design's plant stands, and valid", () => {
    expect(pub.items.length).toBeGreaterThan(5);
    for (const p of pub.items) {
      const it = itemFromPublic(p);
      expect(it.gift).toEqual({ open: false });
      expect(it.when).toBe("day");
      expect(it.growing).toBeUndefined();
      expect(itemIn.safeParse(it).success, p.label).toBe(true);
    }
  });

  it("keeps the family grove's mark, on a zone only, through to the design it becomes", () => {
    const grove = { role: "zone" as const, label: "the family grove", at: { x: 40, y: 40 }, area: { w: 12, h: 10 }, qty: 1, grove: true };
    expect(itemFromPublic(grove).grove).toBe(true);
    expect(itemIn.safeParse(itemFromPublic(grove)).success).toBe(true);
    expect(itemFromPublic({ ...grove, role: "garden" }).grove).toBeUndefined();
    const made = send(fresh(), fromSteps({ ...pub, items: [...pub.items.filter((i) => !i.grove), grove] }));
    expect(made.plan.items.filter((i) => i.grove).map((i) => i.label)).toEqual(["the family grove"]);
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
    expect(made.plan.items.every((i) => !i.gift.open && i.when === "day" && !i.growing)).toBe(true);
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

describe("the starters' soft land", () => {
  const CLIMATE_LIST: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
  const organic = STARTERS.filter((s) => s.organic);

  it("gives every starter but the pot a land with a soft line, and the pot none", () => {
    expect(organic.map((s) => s.id)).toEqual(["yard", "quarter", "hectare", "bare"]);
    const pot = starterLandFields(starterById("pot")!);
    expect(pot.boundary).toBeUndefined();
    expect(pot.widthM).toBe(POT_MAP_M);
    for (const s of organic) {
      const f = starterLandFields(s);
      expect(f.widthM).toBe(s.widthM);
      expect(f.depthM).toBe(s.depthM);
      expect(f.boundarySoft).toBe(true);
      expect(f.boundary).toBeTruthy();
    }
  });

  it("gives the same shape for the same seed, and another shape for another", () => {
    const s = starterById("quarter")!;
    expect(JSON.stringify(starterLandFields(s, "one"))).toBe(JSON.stringify(starterLandFields(s, "one")));
    expect(JSON.stringify(starterLandFields(s, "one").boundary)).not.toBe(JSON.stringify(starterLandFields(s, "two").boundary));
    const a = landArea(starterLand(s, "temperate", undefined, "two"));
    expect(a).toBeGreaterThan(950);
    expect(a).toBeLessThan(1050);
  });

  it("keeps every starter inside its line: each point, row end, area corner and plant", () => {
    for (const s of organic) {
      for (const climate of CLIMATE_LIST) {
        for (const seed of [undefined, "a", "b"]) {
          const land = starterLand(s, climate, undefined, seed);
          const line = land.boundary!;
          for (const it of s.itemsFor(land)) {
            const pts = [it.at, it.row, ...(it.path ?? [])].filter((p): p is { x: number; y: number } => !!p);
            if (it.at && it.area) {
              for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push({ x: it.at.x + (dx * it.area.w) / 2, y: it.at.y + (dy * it.area.h) / 2 });
            }
            pts.push(...plantPoints({ id: "x", at: it.at, row: it.row, area: it.area, qty: it.qty }));
            for (const p of pts) expect(inPoly(p, line), `${s.id} ${climate} ${seed}: ${it.label} at ${JSON.stringify(p)}`).toBe(true);
          }
        }
      }
    }
  });

  it("gives the yard, the quarter acre and the hectare their own parts, with no two equal boxes in a row", () => {
    for (const s of organic.filter((x) => x.id !== "bare")) {
      const items = s.itemsFor(starterLand(s, "temperate"));
      const places = items.filter((i) => (["house", "pond"].includes(i.role) || (i.role === "garden" && gardenStyle(i) === "polyculture")) && i.area);
      expect(places.length, s.id).toBe(3);
      // the garden and the pond are longer one way than the other
      for (const i of places.filter((x) => x.role !== "house")) expect(Math.abs(i.area!.w - i.area!.h), `${s.id} ${i.role}`).toBeGreaterThan(0.05);
    }
  });

  it("leaves the pot's one tree where it was, in the middle of its small map", () => {
    const land = starterLand(starterById("pot")!, "temperate");
    const [tree] = starterById("pot")!.itemsFor(land);
    expect(tree.at).toEqual({ x: POT_MAP_M / 2, y: POT_MAP_M / 2 });
    expect(land.boundary).toBeUndefined();
  });
});

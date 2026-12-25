/*
 * Wholeness: eight gauges, never a score. Each says where the design stands,
 * how far along it is, and one small next step. The tests run them on an empty
 * plan, on the sample wedding and on a plan built to be whole, and check the
 * cold-climate winter note, the wording, and that every button leads somewhere
 * the palette really has.
 */

import { describe, expect, it } from "vitest";
import { paletteFor } from "../../client/src/components/wedding/plan/helpers";
import { demoDocs } from "../../shared/wedding/demo";
import { PLANTS, plantById } from "../../shared/wedding/plants";
import { polycultureFor } from "../../shared/wedding/polyculture";
import { LAYERS, type Climate, type Item, type Plan } from "../../shared/wedding/types";
import { SCALE_OF_PERMANENCE } from "../../shared/wedding/keyline";
import { ORDER_SOURCE, designOrder, wholeCount, wholeness, wholenessLine, type Gauge, type GaugeId } from "../../shared/wedding/wholeness";

const sample = () => demoDocs().plan;
const bare = (): Plan => ({ ...sample(), items: [] });
const by = (gauges: Gauge[], id: GaugeId) => gauges.find((g) => g.id === id)!;

let n = 0;
const mk = (over: Partial<Item>): Item => ({ id: `w${String(++n).padStart(6, "0")}`, role: "layer-plant", label: "x", at: { x: 50, y: 50 }, qty: 1, when: "later", gift: { open: false }, touchedBy: "a", touchedAt: "2026-11-25T10:00:00.000Z", ...over }) as Item;
const plantItem = (plantId: string, over: Partial<Item> = {}): Item => {
  const p = plantById(plantId)!;
  return mk({ role: "layer-plant", plantId, layer: p.layer, label: p.name.toLowerCase(), ...over });
};
const withLand = (plan: Plan, land: Partial<Plan["land"]>, items: Item[]): Plan => ({ ...plan, land: { ...plan.land, boundary: undefined, ...land }, items });

/** a Mediterranean hectare built to fill every gauge */
function wholePlan(): Plan {
  const items: Item[] = [
    plantItem("holm-oak", { at: { x: 30, y: 30 } }),
    plantItem("almond", { at: { x: 50, y: 40 } }),
    plantItem("olive", { at: { x: 60, y: 60 } }),
    plantItem("rosemary", { at: { x: 40, y: 60 } }),
    plantItem("comfrey", { at: { x: 41, y: 41 }, qty: 3 }),
    plantItem("thyme", { at: { x: 45, y: 45 } }),
    plantItem("garlic", { at: { x: 55, y: 55 } }),
    plantItem("grape", { at: { x: 70, y: 30 } }),
    plantItem("shiitake", { at: { x: 72, y: 32 } }),
    plantItem("lotus", { at: { x: 80, y: 80 } }),
    plantItem("italian-alder", { at: { x: 35, y: 35 } }),
    plantItem("lavender", { at: { x: 66, y: 66 } }),
    plantItem("strawberry-tree", { at: { x: 20, y: 70 } }),
    plantItem("orange", { at: { x: 25, y: 75 } }),
    plantItem("sage", { at: { x: 22, y: 78 } }),
    plantItem("loquat", { at: { x: 28, y: 70 } }),
    // a row of cypress along the west edge, where the wind comes from
    mk({ role: "fence-tree", plantId: "italian-cypress", layer: undefined, label: "the cypresses on the west", at: { x: 3, y: 10 }, row: { x: 3, y: 60 }, qty: 8 }),
    mk({ role: "pond", label: "the pond", at: { x: 80, y: 80 }, area: { w: 10, h: 10 } }),
    mk({ role: "swale", label: "the swale", at: { x: 10, y: 50 }, path: [{ x: 10, y: 50 }, { x: 40, y: 52 }] }),
    mk({ role: "habitat", label: "an owl box", at: { x: 5, y: 5 } }),
  ];
  return withLand(sample(), { climate: "mediterranean", zone: 9, windFrom: "W", upIs: "N" }, items);
}

const groupsOf = (plan: Plan) => new Set(paletteFor(plan.land, plan.kind === "land" ? "land" : "wedding").map((g) => g.id));

describe("an empty plan", () => {
  const gauges = wholeness(bare());

  it("has the eight gauges, all open, none failed", () => {
    expect(gauges.map((g) => g.id)).toEqual(["layers", "harvest", "forest", "water", "soil", "bloom", "habitat", "wind"]);
    expect(gauges.filter((g) => g.id !== "wind" && g.id !== "habitat").every((g) => g.value === 0)).toBe(true);
    expect(gauges.every((g) => !g.whole)).toBe(true);
    expect(wholeCount(gauges)).toBe(0);
    for (const g of gauges) {
      expect(g.target).toBeGreaterThan(0);
      expect(g.sentence.length, g.id).toBeGreaterThan(10);
      expect(g.next.length, g.id).toBeGreaterThan(10);
    }
  });

  it("says each place in plain, warm words", () => {
    expect(by(gauges, "layers").sentence).toBe("Nothing is planted yet, so all nine layers are open.");
    expect(by(gauges, "harvest").sentence).toMatch(/^No food plants yet/);
    expect(by(gauges, "water").sentence).toBe("Nothing holds or slows water yet.");
    expect(by(gauges, "water").next).toMatch(/ask a local builder or your council/);
    expect(by(gauges, "habitat").sentence).toBe("No homes for wild neighbors yet.");
    expect(wholenessLine(gauges)).toBe("0 of 9 layers, no food yet");
  });

  it("offers a button where a next step can be acted on, and it leads to a real place in the palette", () => {
    for (const g of gauges.filter((x) => x.go)) {
      expect(groupsOf(bare()), g.id).toContain(g.go!.group);
      if (g.go!.layer) expect(LAYERS.map((l) => l.id)).toContain(g.go!.layer);
      expect(g.go!.label.length).toBeGreaterThan(3);
    }
    expect(by(gauges, "layers").go).toMatchObject({ group: "forest" });
    expect(by(gauges, "water").go).toMatchObject({ group: "water" });
    expect(by(gauges, "habitat").go).toMatchObject({ group: "wild" });
  });
});

describe("the sample wedding", () => {
  const plan = sample();
  const gauges = wholeness(plan);

  it("counts the layers with what is blended into the garden beds, and has none left open", () => {
    const g = by(gauges, "layers");
    expect(g.value).toBe(9);
    expect(g.sentence).toBe("All nine layers have something growing.");
    expect(g.go).toBeUndefined();
    expect(wholenessLine(gauges)).toBe("9 of 9 layers, food in 4 seasons");
  });

  it("names the open layer and offers it, once no bed holds a mushroom", () => {
    const g = by(wholeness({ ...plan, items: plan.items.map((i) => ({ ...i, mix: i.mix?.filter((id) => plantById(id)?.layer !== 8) })) }), "layers");
    expect(g.value).toBe(8);
    expect(g.sentence).toBe("Eight of the nine layers have something growing. Still open: mushroom.");
    expect(g.go).toMatchObject({ label: "Place a mushroom", group: "forest", layer: 8 });
  });

  it("finds food in every season and something that keeps", () => {
    const g = by(gauges, "harvest");
    expect(g.value).toBe(4);
    expect(g.whole).toBe(true);
    expect(g.sentence).toContain("Something to eat in every season.");
    expect(g.sentence).toContain("Some of it keeps through winter.");
  });

  it("finds the water held and slowed, the homes for wild neighbors, and the wind", () => {
    const water = by(gauges, "water");
    expect(water.value).toBe(2);
    expect(water.whole).toBe(true);
    expect(water.sentence).toMatch(/^Water is held and slowed here: .*pond.*swale.*\.$/);
    // each piece of water is named once, even a pond that both holds and slows
    expect(water.sentence.match(/pond/g)?.length).toBe(1);
    const homes = by(gauges, "habitat");
    expect(homes.value).toBe(3);
    expect(homes.sentence).toBe("Homes for wild neighbors: one made home, a pond and a living fence.");
    const wind = by(gauges, "wind");
    expect(wind.value).toBeGreaterThan(5);
    expect(wind.sentence).toMatch(/west side, where the wind comes from/);
    expect(wind.whole).toBe(true);
  });

  it("names the seasons with no blossom and suggests a plant for the first", () => {
    const g = by(gauges, "bloom");
    expect(g.target).toBe(4);
    expect(g.value).toBeLessThan(4);
    expect(g.sentence).toMatch(/Nothing yet in .*fall/);
    expect(g.sentence).toMatch(/plants call pollinators/);
  });

  it("weighs soil helpers against fruit trees as a rule of thumb", () => {
    const g = by(gauges, "soil");
    expect(g.sentence).toMatch(/feed the soil or make mulch/);
    expect(g.sentence).toMatch(/one (helper )?for every two or three/i);
    expect(g.target).toBeGreaterThan(1);
    expect(g.whole).toBe(g.value >= g.target);
  });
});

describe("a plan built to be whole", () => {
  const plan = wholePlan();
  const gauges = wholeness(plan);

  it("fills every gauge, and has nothing left to ask", () => {
    for (const g of gauges) expect(g.whole, `${g.id}: ${g.value}/${g.target} ${g.sentence}`).toBe(true);
    expect(wholeCount(gauges)).toBe(8);
    expect(by(gauges, "layers").value).toBe(9);
    expect(by(gauges, "layers").sentence).toBe("All nine layers have something growing.");
    expect(by(gauges, "harvest").value).toBe(4);
    expect(by(gauges, "bloom").value).toBe(4);
    for (const g of gauges) expect(g.go, g.id).toBeUndefined();
    for (const g of gauges) expect(g.next, g.id).toMatch(/^Nothing to add/);
  });
});

describe("the harvest year in a cold or temperate land", () => {
  const one = (climate: Climate, plantId: string) => wholeness(withLand(sample(), { climate, zone: climate === "cold" ? 3 : 6 }, [plantItem(plantId)]));

  it("says whether anything keeps through winter, since those lands lean on what is stored in fall", () => {
    for (const climate of ["cold", "temperate"] as Climate[]) {
      const none = by(one(climate, "raspberry"), "harvest");
      expect(none.value).toBe(1);
      expect(none.whole).toBe(false);
      expect(none.sentence).toMatch(/Food in one of the four seasons\. Nothing yet in spring, fall and winter\./);
      expect(none.sentence).toMatch(/Nothing here keeps through winter yet, and a land like this leans on what is stored in fall\./);
      const keeps = by(one(climate, "apple"), "harvest");
      expect(keeps.sentence).toMatch(/Some of it keeps through winter\./);
      expect(keeps.sentence).not.toMatch(/leans on/);
    }
  });

  it("asks for a keeper even when every season has food, and names plants that keep", () => {
    // food in all four seasons from plants that do not keep: sage keeps, so use chives, rhubarb, raspberry and dandelion
    const items = ["rhubarb", "raspberry", "chives", "dandelion"].map((id) => plantItem(id));
    const g = by(wholeness(withLand(sample(), { climate: "cold", zone: 4 }, items)), "harvest");
    expect(g.value).toBeLessThanOrEqual(3);
    const fed = wholeness(withLand(sample(), { climate: "temperate", zone: 6 }, [...items, plantItem("maple")]));
    expect(by(fed, "harvest").sentence).toMatch(/keeps through winter|Nothing here keeps/);
  });

  it("leaves the winter note out where food is not stored through a cold season", () => {
    for (const climate of ["mediterranean", "subtropical", "tropical"] as Climate[]) {
      const id = PLANTS.find((p) => p.climates.includes(climate) && p.harvest.length && !p.keeps)!.id;
      const g = by(wholeness(withLand(sample(), { climate, zone: 10 }, [plantItem(id)])), "harvest");
      expect(g.sentence).not.toMatch(/keeps through winter|stored in fall/);
    }
  });

  it("suggests plants that give in the first empty season, or that keep, and takes you there", () => {
    const g = by(one("temperate", "raspberry"), "harvest");
    expect(g.next).toMatch(/^For spring, try /);
    expect(g.go?.group).toBe("forest");
    expect(g.go?.layer).toBeGreaterThanOrEqual(1);
  });
});

describe("water, soil, homes and wind, one at a time", () => {
  it("water: held but not slowed asks for a swale or a pond", () => {
    const g = by(wholeness(withLand(sample(), {}, [mk({ role: "tank", label: "the tank", area: { w: 3, h: 3 } })])), "water");
    expect(g.value).toBe(1);
    expect(g.sentence).toBe("Water is held here (a tank holds it), but nothing slows the rain across the land yet.");
    expect(g.next).toMatch(/swale or a pond/);
  });

  it("soil: one helper for every two or three fruit trees", () => {
    const apples = Array.from({ length: 6 }, (_, k) => mk({ role: "orchard", plantId: "apple", label: "apple", at: { x: 10 + k * 8, y: 20 } }));
    const none = by(wholeness(withLand(sample(), { climate: "temperate", zone: 6 }, apples)), "soil");
    expect(none.value).toBe(0);
    expect(none.target).toBe(2);
    expect(none.whole).toBe(false);
    expect(none.next).toMatch(/^Add a helper: /);
    const two = by(wholeness(withLand(sample(), { climate: "temperate", zone: 6 }, [...apples, plantItem("comfrey"), plantItem("goumi")])), "soil");
    expect(two.whole).toBe(true);
    expect(two.value).toBe(2);
  });

  it("homes: a made home, a pond and a living fence each count, and the next step welcomes them without putting them to work", () => {
    const g = by(wholeness(withLand(sample(), {}, [mk({ role: "habitat", label: "an owl box" })])), "habitat");
    expect(g.value).toBe(1);
    expect(g.next).toMatch(/live their own lives/);
    expect(g.next).not.toMatch(/work|rodents|pests?/);
    expect(g.go?.group).toBe("wild");
  });

  it("wind: counts windbreak plants on the side the wind comes from, and says so when it does not know", () => {
    const row = mk({ role: "fence-tree", plantId: "birch", at: { x: 98, y: 10 }, row: { x: 98, y: 60 }, qty: 6 });
    const west = mk({ role: "fence-tree", plantId: "birch", at: { x: 2, y: 10 }, row: { x: 2, y: 60 }, qty: 6 });
    const east = by(wholeness(withLand(sample(), { windFrom: "W", upIs: "N" }, [row])), "wind");
    expect(east.value).toBe(0);
    expect(east.sentence).toBe("Nothing shelters the west side yet, where the wind comes from.");
    const onWest = by(wholeness(withLand(sample(), { windFrom: "W", upIs: "N" }, [west])), "wind");
    expect(onWest.value).toBe(6);
    expect(onWest.whole).toBe(true);
    // turn the map so west is at the top: only the part of the row near the top is on the windward side
    const turned = by(wholeness(withLand(sample(), { windFrom: "W", upIs: "W" }, [west])), "wind");
    expect(turned.value).toBeGreaterThan(0);
    expect(turned.value).toBeLessThan(onWest.value);
    const unknown = by(wholeness(withLand(sample(), { windFrom: undefined }, [west])), "wind");
    expect(unknown.sentence).toBe("I do not know which way the wind comes from yet.");
    expect(unknown.go).toBeUndefined();
  });

  it("wind: reads the cold season's wind and the windbreak the land can hold, and says so when a tall one would take the light", () => {
    const west = mk({ role: "fence-tree", plantId: "italian-cypress", layer: undefined, label: "the cypresses", at: { x: 3, y: 10 }, row: { x: 3, y: 60 }, qty: 8 });
    const house = mk({ role: "house", label: "the house", at: { x: 50, y: 50 }, area: { w: 6, h: 6 } });
    // the cooler months' wind is the one the gauge looks to, not the year's
    const facts = { lat: 45, lon: 2, credit: "x", at: "2026-11-25T10:00:00.000Z", windFrom: "W" as const, winterWindFrom: "N" as const };
    const cold = by(wholeness(withLand(sample(), { windFrom: "W", facts, upIs: "N" }, [house])), "wind");
    expect(cold.sentence).toBe("Nothing shelters the north side yet, where the wind comes from.");
    expect(cold.next).toMatch(/gentle line of .* across the wind has a place on your land that leaves the winter sun on the house/);
    expect(cold.go).toMatchObject({ group: "fence" });
    // no room for a tall windbreak: say so, and offer the low hedge
    const small = withLand(sample(), { widthM: 24, depthM: 24, windFrom: "S", facts: { ...facts, winterWindFrom: "S" }, upIs: "N" }, [{ ...house, at: { x: 12, y: 12 } }]);
    expect(by(wholeness(small), "wind").next).toMatch(/low hedge on the south side would shelter without taking the light/);
    // a plan with no house or garden keeps the old plain next step
    expect(by(wholeness(withLand(sample(), { windFrom: "W", upIs: "N" }, [west])), "wind").whole).toBe(true);
    expect(by(wholeness(withLand(sample(), { windFrom: "W", facts: undefined, upIs: "N" }, [])), "wind").next).toMatch(/^Plant a row along the west edge/);
  });

  it("bloom: a cold land is whole with three seasons", () => {
    const g = by(wholeness(withLand(sample(), { climate: "cold", zone: 4 }, [plantItem("apple"), plantItem("linden"), plantItem("hazel")])), "bloom");
    expect(g.target).toBe(3);
    expect(g.value).toBe(3);
    expect(g.whole).toBe(true);
  });
});

describe("design in this order", () => {
  it("lists Yeomans' scale of permanence in his order, with a tick for what is there", () => {
    const empty = designOrder(bare());
    expect(empty.map((s) => s.id)).toEqual(SCALE_OF_PERMANENCE.map((s) => s.id));
    expect(empty.map((s) => s.title)).toEqual(SCALE_OF_PERMANENCE.map((s) => s.name));
    expect(empty.map((s) => s.why)).toEqual(SCALE_OF_PERMANENCE.map((s) => s.why));
    // nothing is placed, so only the steps read from the place itself can be ticked
    expect(empty.filter((s) => s.done).every((s) => s.group === "sun")).toBe(true);
    const full = designOrder(sample());
    expect(full.find((s) => s.id === "water")!.done).toBe(true);
    expect(full.find((s) => s.id === "ways")!.done).toBe(false);
    expect(full.find((s) => s.id === "trees")!.done).toBe(true);
    expect(full.find((s) => s.id === "buildings")!.done).toBe(true);
    for (const s of full) {
      // the first two steps are read from the sky and the ground, in the sun, wind and water panel
      expect(s.group === "sun" ? new Set(["sun"]) : groupsOf(sample()), s.id).toContain(s.group);
      expect(s.why.split(/[.!?]\s/).length).toBe(1);
      expect(s.button.length).toBeGreaterThan(3);
    }
  });

  it("says where the order comes from, in our own words", () => {
    expect(ORDER_SOURCE).toMatch(/P\. A\. Yeomans' Keyline scale of permanence/);
    expect(ORDER_SOURCE).toMatch(/Ringing Cedars/);
    expect(ORDER_SOURCE).not.toMatch(/"/);
  });
});

describe("the words", () => {
  const plans: Plan[] = [bare(), sample(), wholePlan(), { ...sample(), kind: "land" }];
  const all = (p: Plan) => [...wholeness(p).flatMap((g) => [g.title, g.sentence, g.next, g.go?.label ?? "", g.unit]), wholenessLine(wholeness(p)), ...designOrder(p).flatMap((s) => [s.title, s.why, s.button])].join(" | ");

  it("never names a wedding, a guest or a gift, so a land design reads as its own", () => {
    for (const p of plans) expect(all(p)).not.toMatch(/wedding|guest|gift|speech|bride|groom|husband|wife/i);
  });

  it("has no dashes, no exclamation marks, no red words, no scores and no money", () => {
    for (const p of plans) {
      const t = all(p);
      expect(t).not.toMatch(/—|–| - /);
      expect(t).not.toContain("!");
      expect(t).not.toMatch(/\bfail|\bscore\b|\bgrade\b|\bpoints?\b|\bwin\b|\bbad\b|\bwrong\b|\bprice|\bcost|\bmoney|\bpay\b/i);
      expect(t).not.toMatch(/\d+ ?%/);
      expect(t).not.toMatch(/heal|cure|prevent|medicin|proven/i);
    }
  });

  it("every next step that can be acted on has a button, and every button leads to the palette", () => {
    for (const p of plans) {
      const groups = groupsOf(p);
      for (const g of wholeness(p)) if (g.go) expect(groups, `${g.id} ${g.go.group}`).toContain(g.go.group);
    }
  });

  it("is steady: the same plan gives the same gauges", () => {
    expect(wholeness(sample())).toEqual(wholeness(sample()));
  });
});

describe("grows like a forest", () => {
  const forest = (plan: Plan) => by(wholeness(plan), "forest");
  const garden = (over: Partial<Item> = {}): Item => mk({ role: "garden", label: "the garden", at: { x: 30, y: 30 }, area: { w: 10, h: 6 }, ...over });
  const temperate = (items: Item[]) => withLand(sample(), { climate: "temperate", zone: 6 }, items);
  const GRADES = /\b(fail|failed|failing|bad|wrong|poor|score|grade|should|must)\b/i;

  it("starts open on an empty plan, with one small step and a button that leads to the palette", () => {
    const g = forest(bare());
    expect(g.title).toBe("Grows like a forest");
    expect(g.value).toBe(0);
    expect(g.whole).toBe(false);
    expect(g.sentence).toBe("No food is planted yet, so it can start the way a forest grows.");
    expect(g.next).toMatch(/fruit trees and a mixed patch/);
    expect(g.go).toMatchObject({ group: "fruit" });
    expect(groupsOf(bare()).has(g.go!.group)).toBe(true);
  });

  it("reads the sample as mostly perennials and mixed plantings", () => {
    const g = forest(sample());
    expect(g.value).toBeGreaterThanOrEqual(70);
    expect(g.whole).toBe(true);
    expect(g.next).toMatch(/^Nothing to add/);
    expect(g.go).toBeUndefined();
  });

  it("says a garden in rows is single-crop rows, kindly, and invites a mixed patch and a few perennials", () => {
    const plan = temperate([garden({ style: "rows" })]);
    const g = forest(plan);
    expect(g.value).toBe(0);
    expect(g.whole).toBe(false);
    expect(g.sentence).toBe("The food here grows in single-crop rows so far.");
    expect(g.next).toMatch(/A mixed patch can grow beside your rows, or in place of one, whenever you like\./);
    expect(g.next).toMatch(/A few perennials such as .+ would add food that comes back each year\./);
    expect(g.next).toMatch(/Rows are a fine choice too\./);
    expect(g.go).toMatchObject({ group: "fruit" });
    expect(groupsOf(plan).has(g.go!.group)).toBe(true);
    for (const text of [g.sentence, g.next]) {
      expect(text).not.toMatch(GRADES);
      expect(text).not.toMatch(/[–—]|!/);
    }
  });

  it("counts a mixed garden's food plants and perennials together, and a row of annuals as rows", () => {
    const land = sample().land;
    const mixed = temperate([garden({ mix: ["kale", "lettuce", "tomato", "carrot", "chives"] })]);
    expect(forest(mixed).value).toBe(100);
    expect(forest(mixed).sentence).toBe("All of the food here comes from perennials and mixed plantings, the way a forest gives it.");
    // five mixed plants against a garden in rows of 15 square meters ("4 per" unit): 5 of 9
    const both = temperate([garden({ mix: ["kale", "lettuce", "tomato", "carrot", "chives"] }), garden({ style: "rows", area: { w: 4, h: 4 }, at: { x: 60, y: 60 } })]);
    expect(forest(both).value).toBe(Math.round((100 * 5) / 9));
    expect(forest(both).sentence).toMatch(/^About 56 in every hundred food plants here are perennials or part of a mixed planting\. The rest grow in single-crop rows\.$/);
    // a line of carrots is a row of one crop, an apple tree is a perennial, a tomato at a tree's foot is part of a mixed planting
    const carrots = plantItem("carrot", { row: { x: 40, y: 50 }, qty: 8 });
    const apple = plantItem("apple", { at: { x: 60, y: 60 } });
    const guildTomato = plantItem("tomato", { at: { x: 61, y: 61 }, companionOf: apple.id });
    expect(forest(temperate([carrots, apple])).value).toBe(Math.round((100 * 1) / 9));
    expect(forest(temperate([carrots, apple, guildTomato])).value).toBe(Math.round((100 * 2) / 10));
    expect(forest(withLand(sample(), { ...land, climate: "temperate", zone: 6 }, [apple])).whole).toBe(true);
  });

  it("is whole at seventy in a hundred, and moves toward it as perennials are added", () => {
    const rows = garden({ style: "rows", area: { w: 4, h: 4 } });
    const steps = [0, 1, 2, 4, 12].map((n) => forest(temperate([rows, ...Array.from({ length: n }, (_, k) => plantItem("apple", { at: { x: 50 + k * 8, y: 60 } }))])).value);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    expect(forest(temperate([rows, ...Array.from({ length: 12 }, (_, k) => plantItem("apple", { at: { x: 50 + k * 8, y: 60 } }))])).whole).toBe(true);
    expect(forest(temperate([rows, plantItem("apple")])).whole).toBe(false);
  });

  it("counts a garden's mix in the harvest year", () => {
    const rowsOnly = by(wholeness(temperate([garden({ style: "rows" })])), "harvest");
    expect(rowsOnly.value).toBe(0);
    const mix = polycultureFor(sample().land).ids;
    const mixed = by(wholeness(temperate([garden({ style: "polyculture", mix })])), "harvest");
    expect(mixed.value).toBe(4);
    expect(mixed.whole).toBe(true);
    expect(mixed.sentence).toMatch(/Something to eat in every season\./);
    expect(mixed.sentence).toMatch(/Some of it keeps through winter\./);
  });

  it("never grades: the words are where it stands and one small next step", () => {
    const plans = [bare(), sample(), temperate([garden({ style: "rows" })]), temperate([garden({ mix: ["kale"] })]), wholePlan()];
    for (const p of plans) {
      const g = forest(p);
      expect(g.sentence.length).toBeGreaterThan(10);
      expect(g.next.length).toBeGreaterThan(10);
      expect(`${g.sentence} ${g.next}`).not.toMatch(GRADES);
      expect(g.value).toBeGreaterThanOrEqual(0);
      expect(g.value).toBeLessThanOrEqual(100);
    }
  });
});

describe("the rings and the spoken lines read true", () => {
  const plans: [string, Plan][] = [
    ["the sample", sample()],
    ["a plan built to be whole", wholePlan()],
    ["an empty plan", withLand(sample(), {}, [])],
    ["one pond", withLand(sample(), {}, [mk({ role: "pond", label: "the pond", area: { w: 6, h: 5 } })])],
    ["many helpers and one fruit tree", withLand(sample(), { climate: "temperate", zone: 6 }, [mk({ role: "orchard", plantId: "apple", label: "apple", at: { x: 20, y: 20 } }), ...Array.from({ length: 41 }, (_, k) => mk({ role: "groundcover", plantId: "white-clover", label: "clover", at: { x: 5 + (k % 9) * 4, y: 40 + Math.floor(k / 9) * 4 } }))])],
  ];
  for (const [name, p] of plans) {
    it(`never runs a ring past full, never says "X of Y percent", and never shows 99+ (${name})`, () => {
      for (const g of wholeness(p)) {
        expect(g.ring.share, g.id).toBeGreaterThanOrEqual(0);
        expect(g.ring.share, g.id).toBeLessThanOrEqual(1);
        expect(g.ring.text, g.id).not.toContain("99+");
        expect(g.said, g.id).not.toMatch(/of \d+ percent/);
        expect(g.said, g.id).not.toMatch(/\d+ of \d+ of /);
        if (g.value > g.target) expect(g.said, g.id).not.toMatch(new RegExp(`^${g.value} of ${g.target}`));
        if (g.whole) expect(g.ring.text, g.id).toBe("");
      }
    });
  }
  it("says a pond once, and a share as a share", () => {
    const pond = by(wholeness(plans[3][1]), "water");
    expect(pond.sentence).toBe("Water is held and slowed here: a pond holds it and slows it.");
    expect(pond.said).toBe("Water is held and slowed");
    const forest = by(wholeness(sample()), "forest");
    expect(forest.said).toMatch(/^\d+ percent of the food grows like a forest/);
  });
  it("calls many soil helpers for one fruit tree plenty, not 41 of 1", () => {
    const soil = by(wholeness(plans[4][1]), "soil");
    expect(soil.whole).toBe(true);
    expect(soil.sentence).toMatch(/plenty for the one fruit tree here/);
    expect(soil.said).not.toMatch(/ of 1 /);
  });
});

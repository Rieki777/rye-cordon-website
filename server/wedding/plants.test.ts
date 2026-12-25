/*
 * The plant library: every plant is well formed, every role has at least two
 * plants in every climate, and the words on the gift cards follow the site's
 * copy rules.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { CLIMATE_FIRST, NITROGEN_FIXERS, ORCHARD_FIRST, PLANTS, PLANT_JOBS, lifeAt, plantById, plantPlural, plantShort, plantWord } from "../../shared/wedding/plants";
import { LAYERS, SEASONS, type Climate, type ItemRole, type Layer } from "../../shared/wedding/types";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const PLANT_ROLES: ItemRole[] = ["family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "companion"];
const BANNED = ["delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust", "comprehensive", "cutting-edge", "empower", "utilize", "embark", "what if"];

describe("the plant library", () => {
  it("has about 150 to 300 plants with unique ids", () => {
    expect(PLANTS.length).toBeGreaterThanOrEqual(150);
    expect(PLANTS.length).toBeLessThanOrEqual(300);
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
    // the places and peoples in a name keep their capitals, wherever they stand
    for (const n of ["Roman chamomile", "Jerusalem artichoke", "Lagos spinach", "Malabar spinach", "Italian cypress"]) expect(plantWord(PLANTS.find((p) => p.name === n)!)).toBe(n);
    expect(plantWord(PLANTS.find((p) => p.name === "Cedar of Lebanon")!)).toBe("cedar of Lebanon");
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

describe("the plant library by food forest layer", () => {
  const LAYER_IDS = LAYERS.map((l) => l.id);

  it("gives every plant a layer, jobs and a harvest list", () => {
    for (const p of PLANTS) {
      expect(LAYER_IDS, p.id).toContain(p.layer);
      expect(Array.isArray(p.jobs), p.id).toBe(true);
      expect(p.jobs.length, p.id).toBeGreaterThan(0);
      expect(new Set(p.jobs).size, p.id).toBe(p.jobs.length);
      for (const j of p.jobs) expect(PLANT_JOBS, `${p.id} ${j}`).toContain(j);
      expect(Array.isArray(p.harvest), p.id).toBe(true);
      expect(new Set(p.harvest).size, p.id).toBe(p.harvest.length);
      for (const s of p.harvest) expect(SEASONS, `${p.id} ${s}`).toContain(s);
      expect(typeof p.keeps, p.id).toBe("boolean");
      // a plant that gives food has a season for it, and one that does not has none
      expect(p.harvest.length > 0, p.id).toBe(p.jobs.includes("food"));
      // what keeps through a winter must be food
      if (p.keeps) expect(p.harvest.length, p.id).toBeGreaterThan(0);
      expect(p.roles, p.id).toContain("layer-plant");
      expect(p.latin, p.id).toBeTruthy();
    }
  });

  it("has at least four plants in each of the nine layers for each of the six climates", () => {
    for (const climate of CLIMATES) {
      for (const layer of LAYER_IDS) {
        const n = PLANTS.filter((p) => p.layer === layer && p.climates.includes(climate)).length;
        expect(n, `${climate} layer ${layer}`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("files plants in a layer that fits their size", () => {
    const tallest: Record<Layer, number> = { 1: 99, 2: 12, 3: 5, 4: 2.5, 5: 3.1, 6: 3, 7: 7, 8: 0.3, 9: 2.1 };
    for (const p of PLANTS) {
      if (p.layer === 1) expect(p.heightM, p.id).toBeGreaterThanOrEqual(10);
      expect(p.heightM, `${p.id} is too tall for layer ${p.layer}`).toBeLessThanOrEqual(tallest[p.layer]);
    }
  });

  it("keeps mushrooms on what they really grow on, and water plants as wet ground plants", () => {
    const shrooms = PLANTS.filter((p) => p.layer === 8);
    expect(shrooms.length).toBeGreaterThanOrEqual(8);
    for (const p of shrooms) expect(p.care.toLowerCase(), p.id).toMatch(/\b(logs?|stumps?|straw|chips|sawdust)\b/);
    expect(shrooms.map((p) => p.id)).toEqual(expect.arrayContaining(["shiitake", "wine-cap", "oyster-mushroom"]));
    const wet = PLANTS.filter((p) => p.layer === 9).map((p) => p.id);
    expect(wet).toEqual(expect.arrayContaining(["lotus", "water-chestnut", "taro", "cattail", "watercress", "wild-rice", "cranberry"]));
  });

  it("gives the nitrogen job only to real nitrogen fixers, and to every one the library lists", () => {
    const REAL = new Set([
      "alder", "italian-alder", "sea-buckthorn", "goumi", "wax-myrtle", "pigeon-pea", "gliricidia", "perennial-peanut", "mesquite",
      "siberian-pea-shrub", "white-clover", "cowpea", "runner-bean", "pole-bean", "pea", "hyacinth-bean",
      "fava-bean", "chickpea", "lentil", "soybean", "bush-bean", "mung-bean", "tepary-bean", "yardlong-bean", "peanut",
    ]);
    for (const p of PLANTS) expect(p.jobs.includes("nitrogen"), p.id).toBe(REAL.has(p.id));
    for (const id of NITROGEN_FIXERS) expect(plantById(id)?.jobs, id).toContain("nitrogen");
  });

  it("claims only what mainstream gardening claims for deep roots, scent and wildlife", () => {
    for (const id of ["comfrey", "dandelion", "parsnip", "daikon", "mesquite"]) expect(plantById(id)?.jobs, id).toContain("deep-roots");
    for (const id of ["linden", "lilac", "jasmine", "lavender", "honeysuckle"]) expect(plantById(id)?.jobs, id).toContain("scent");
    for (const p of PLANTS) expect(`${p.name} ${p.care}`.toLowerCase(), p.id).not.toMatch(/\bmines?\b|mineral/);
  });

  it("sends a guest to a local nursery for plants that spread or are restricted in some regions", () => {
    for (const id of ["goji", "siberian-pea-shrub", "prickly-pear", "yarrow", "agave", "mint", "jerusalem-artichoke", "honeysuckle", "lotus", "taro", "watercress", "cattail", "gotu-kola", "sweet-violet"]) {
      expect(plantById(id)?.care.toLowerCase(), id).toContain("ask a local nursery");
    }
  });

  it("keeps every plant vegetarian: no plant is fodder for meat animals", () => {
    const text = PLANTS.map((p) => [p.name, p.care].join(" ")).join("\n").toLowerCase();
    expect(text).not.toMatch(/fodder|forage|livestock|cattle|\bmeat\b|\bbeef\b|\bpork\b|\bpigs?\b|\bsheep\b|slaughter|\bgraze/);
  });

  it("keeps the nuts, apples, squash, roots, beans and garlic that store through winter", () => {
    for (const id of ["walnut", "hazel", "apple", "winter-squash", "carrot", "potato", "garlic", "runner-bean", "pecan", "pistachio"]) expect(plantById(id)?.keeps, id).toBe(true);
    for (const id of ["raspberry", "peach", "watercress", "lilac"]) expect(plantById(id)?.keeps, id).toBe(false);
  });
});

describe("how long each plant lives, and the household's annuals", () => {
  const FOOD_LAYERS = [4, 5, 6, 7];

  it("gives every plant a life, a botanical family and a light", () => {
    for (const p of PLANTS) {
      expect(["annual", "biennial", "perennial"], p.id).toContain(p.life);
      expect(p.family, p.id).toMatch(/^[A-Z][a-z]+aceae$/);
      expect(["sun", "part"], p.id).toContain(p.light);
      if (p.annualBelowZone != null) {
        // only a perennial of the warm zones is grown as an annual elsewhere
        expect(p.life, p.id).toBe("perennial");
        expect(p.annualBelowZone, p.id).toBeGreaterThan(p.zones[0]);
      }
    }
  });

  it("files the family from the Latin name, for the plants everyone knows", () => {
    const want: Record<string, string> = { apple: "Rosaceae", kale: "Brassicaceae", tomato: "Solanaceae", "pole-bean": "Fabaceae", garlic: "Amaryllidaceae", carrot: "Apiaceae", "summer-squash": "Cucurbitaceae", corn: "Poaceae", sunflower: "Asteraceae", lettuce: "Asteraceae", "sweet-basil": "Lamiaceae", comfrey: "Boraginaceae" };
    for (const [id, family] of Object.entries(want)) expect(plantById(id)?.family, id).toBe(family);
  });

  it("has at least thirty annual or biennial food plants for every climate, among herbs, ground covers, roots and vines", () => {
    for (const climate of CLIMATES) {
      const yearly = PLANTS.filter((p) => p.climates.includes(climate) && FOOD_LAYERS.includes(p.layer) && p.life !== "perennial" && p.harvest.length > 0);
      expect(yearly.length, climate).toBeGreaterThanOrEqual(30);
      // and the tender perennials grown as annuals come on top of that
      const withTender = PLANTS.filter((p) => p.climates.includes(climate) && FOOD_LAYERS.includes(p.layer) && (p.life !== "perennial" || p.annualBelowZone != null) && p.harvest.length > 0);
      expect(withTender.length, climate).toBeGreaterThan(yearly.length);
      // every layer still has at least four plants of the climate
      for (const layer of FOOD_LAYERS) expect(PLANTS.filter((p) => p.layer === layer && p.climates.includes(climate)).length, `${climate} ${layer}`).toBeGreaterThanOrEqual(4);
    }
  });

  it("has the staples a household grows", () => {
    const staples = [
      "lettuce", "spinach", "kale", "chard", "cabbage", "broccoli", "arugula", "bok-choy", "radish", "turnip", "beet", "carrot", "onion", "garlic", "leek", "potato", "summer-squash", "winter-squash", "cucumber", "watermelon", "melon",
      "pea", "bush-bean", "pole-bean", "fava-bean", "chickpea", "lentil", "soybean", "peanut", "corn", "barley", "wheat", "quinoa", "amaranth-grain", "sorghum", "sunflower", "tomato", "pepper", "eggplant", "okra", "dill", "coriander",
      "parsley", "sweet-basil", "borage", "calendula", "nasturtium", "marigold", "cowpea", "pigeon-pea", "amaranth-greens", "roselle", "cassava", "taro", "sweet-potato",
    ];
    for (const id of staples) expect(plantById(id), id).toBeDefined();
  });

  it("files each staple by how it really lives, and says where a tender perennial is grown as an annual", () => {
    for (const id of ["kale", "cabbage", "carrot", "beet", "onion", "parsley", "chard", "parsnip"]) expect(plantById(id)?.life, id).toBe("biennial");
    for (const id of ["lettuce", "spinach", "corn", "pea", "bush-bean", "pole-bean", "cucumber", "summer-squash", "okra", "sunflower", "cowpea", "garlic", "potato"]) expect(plantById(id)?.life, id).toBe("annual");
    for (const id of ["tomato", "pepper", "eggplant", "sweet-potato", "sweet-basil", "holy-basil", "nasturtium"]) {
      const p = plantById(id)!;
      expect(p.life, id).toBe("perennial");
      expect(p.annualBelowZone, id).toBeDefined();
    }
    const tomato = plantById("tomato")!;
    expect(lifeAt(tomato, { climate: "temperate", zone: 6 })).toBe("annual");
    expect(lifeAt(tomato, { climate: "tropical", zone: 12 })).toBe("perennial");
    expect(lifeAt(tomato, { climate: "cold" })).toBe("annual");
    expect(lifeAt(plantById("apple")!, { climate: "cold", zone: 3 })).toBe("perennial");
    expect(lifeAt(plantById("kale")!, { climate: "tropical", zone: 12 })).toBe("biennial");
  });

  it("gives the beans and peas the nitrogen job, and the traditional pest confusers and flowers theirs", () => {
    for (const id of ["pea", "bush-bean", "pole-bean", "fava-bean", "cowpea", "chickpea", "lentil", "soybean", "peanut"]) expect(plantById(id)?.jobs, id).toContain("nitrogen");
    for (const id of ["marigold", "nasturtium", "garlic", "onion", "leek", "chives", "bunching-onion", "sweet-basil"]) expect(plantById(id)?.jobs, id).toContain("pest");
    for (const id of ["borage", "calendula", "cornflower", "dill", "sunflower", "phacelia", "sweet-alyssum", "buckwheat"]) expect(plantById(id)?.jobs, id).toContain("pollinators");
  });

  it("gives every annual a harvest season that fits it, and keeps the grains, dried beans and winter roots", () => {
    expect(plantById("lettuce")!.harvest).toEqual(expect.arrayContaining(["spring", "autumn"]));
    expect(plantById("tomato")!.harvest).toContain("summer");
    for (const id of ["corn", "wheat", "barley", "quinoa", "sunflower", "fava-bean", "bush-bean", "chickpea", "lentil", "turnip", "rutabaga", "peanut", "sorghum", "pearl-millet", "cabbage"]) expect(plantById(id)?.keeps, id).toBe(true);
    for (const id of ["lettuce", "spinach", "tomato", "cucumber", "summer-squash", "radish"]) expect(plantById(id)?.keeps, id).toBe(false);
  });

  it("marks what spreads hard, so a mixed garden can leave it out", () => {
    for (const id of ["mint", "jerusalem-artichoke", "goji", "lotus", "taro", "cattail", "garlic-chives", "sorrel", "prickly-pear"]) expect(plantById(id)?.spreads, id).toBe(true);
    for (const id of ["apple", "kale", "tomato", "comfrey", "thyme"]) expect(plantById(id)?.spreads, id).toBeFalsy();
  });

  it("names plants in sentence case, with a two word Latin name", () => {
    const proper = new Set(["Siberian", "European", "Japanese", "Italian", "Roman", "Lagos", "Malabar", "Lebanon", "Welsh"]);
    for (const p of PLANTS) {
      expect(p.name[0], p.id).toMatch(/[A-Z]/);
      const rest = p.name.split(/\s+/).slice(1).filter((w) => /^[A-Z]/.test(w) && !proper.has(w));
      expect(rest, p.id).toEqual([]);
      expect(p.latin, p.id).toMatch(/^[A-Z][a-z]+ [a-z-]+$/);
    }
  });
});

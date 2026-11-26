import { describe, expect, it } from "vitest";
import { FOREST_KEY, clearForest, forestKey, forestSummary, forestTally, loadForest, parseForest, saveForest } from "../client/src/components/living/forestStore";

describe("parseForest", () => {
  it("returns an empty forest for nothing, junk or another version", () => {
    for (const raw of [null, "", "not json", "[]", JSON.stringify({ v: 2, plants: [] })]) {
      expect(parseForest(raw)).toEqual({ v: 1, plants: [], found: [], ships: [], village: [], nets: [], fungi: [] });
    }
  });

  it("keeps known plants, ships and buildings and drops the rest", () => {
    const raw = JSON.stringify({
      v: 1,
      plants: [
        { id: "mango", u: 0.3, v: 0.5, s: 0.95, f: true },
        { id: "nope", u: 0.3, v: 0.5, s: 0.95 },
        { id: "papaya", u: "x", v: 0.5, s: 1 },
      ],
      found: ["banana", "banana", "ghost"],
      ships: ["whale", "whale", "ufo"],
      village: [
        { id: "greenhouse", u: 0.4, v: 0.6, s: 1 },
        { id: "castle", u: 0.4, v: 0.6, s: 1 },
      ],
    });
    const s = parseForest(raw);
    expect(s.plants).toEqual([{ id: "mango", u: 0.3, v: 0.5, s: 0.95, f: true }]);
    // every plant still standing counts as found
    expect(s.found.sort()).toEqual(["banana", "mango"]);
    expect(s.ships).toEqual(["whale"]);
    expect(s.village).toEqual([{ id: "greenhouse", u: 0.4, v: 0.6, s: 1 }]);
    const sum = forestSummary(s);
    expect(sum).toMatchObject({ n: 2, ships: ["whale"], village: 1 });
    expect(sum.layers).toBe(2);
  });
});

describe("a garden on every page", () => {
  it("keeps each garden's plants apart, and counts what you found in every garden", () => {
    const mem = new Map<string, string>();
    const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const g = globalThis as unknown as { localStorage?: unknown };
    const was = g.localStorage;
    g.localStorage = ls;
    try {
      saveForest({ v: 1, plants: [{ id: "mango", u: 0.3, v: 0.5, s: 1, f: false }], found: ["mango"], ships: ["whale"], village: [] });
      saveForest({ v: 1, plants: [{ id: "banana", u: 0.6, v: 0.4, s: 1, f: false }], found: ["banana"], ships: [], village: [] }, "roles");
      saveForest({ v: 1, plants: [], found: [], ships: [], village: [{ id: "greenhouse", u: 0.4, v: 0.6, s: 1 }] }, "sources");
      // the home page keeps the original key, so older gardens come back
      expect(mem.has(FOREST_KEY)).toBe(true);
      expect(mem.has(forestKey("roles"))).toBe(true);
      const golden = loadForest("roles");
      expect(golden.plants.map((p) => p.id)).toEqual(["banana"]);
      expect(golden.found.sort()).toEqual(["banana", "mango"]);
      expect(golden.ships).toEqual(["whale"]);
      expect(loadForest().plants.map((p) => p.id)).toEqual(["mango"]);
      expect(loadForest("contact").plants).toEqual([]);
      // the whole forest, and the whole forest but one garden
      expect(forestTally()).toEqual({ plants: 2, buildings: 1, networks: 0, gardens: 3 });
      expect(forestTally("roles")).toEqual({ plants: 1, buildings: 1, networks: 0, gardens: 2 });
      clearForest();
      expect(mem.size).toBe(0);
    } finally {
      g.localStorage = was;
    }
  });
});

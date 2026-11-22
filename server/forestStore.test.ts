import { describe, expect, it } from "vitest";
import { parseForest, forestSummary } from "../client/src/components/living/forestStore";

describe("parseForest", () => {
  it("returns an empty forest for nothing, junk or another version", () => {
    for (const raw of [null, "", "not json", "[]", JSON.stringify({ v: 2, plants: [] })]) {
      expect(parseForest(raw)).toEqual({ v: 1, plants: [], found: [], ships: [], village: [] });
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

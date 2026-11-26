import { describe, expect, it } from "vitest";
import { addPlantings, cleanTrail, recentOn } from "./trail";

describe("the shared trail", () => {
  it("counts plantings and first-time travelers, and keeps a capped sample", () => {
    let s = cleanTrail(null);
    s = addPlantings(s, [{ id: "banana", u: 0.123456, v: 0.5 }], true);
    s = addPlantings(s, [{ id: "clover", u: 0.2, v: 0.6 }, { id: "grape", u: 0.3, v: 0.7 }], false);
    expect(s.plants).toBe(3);
    expect(s.travelers).toBe(1);
    expect(s.recent[0]).toEqual({ id: "banana", u: 0.1235, v: 0.5 });
    for (let i = 0; i < 200; i++) s = addPlantings(s, [{ id: "banana", u: 0.1, v: 0.1 }], false);
    expect(s.recent.length).toBe(160);
  });
  it("throws away malformed stored state", () => {
    const s = cleanTrail({ plants: -4, travelers: "x", recent: [{ id: "ok-id", u: 0.5, v: 0.5 }, { id: "<script>", u: 2, v: 0 }] });
    expect(s).toEqual({ plants: 0, travelers: 0, recent: [{ id: "ok-id", u: 0.5, v: 0.5 }], lands: {} });
  });
  it("keeps each garden's plantings apart, and counts them all together", () => {
    let s = cleanTrail(null);
    s = addPlantings(s, [{ id: "banana", u: 0.2, v: 0.4 }], true);
    s = addPlantings(s, [{ id: "clover", u: 0.6, v: 0.5 }], false, "roles");
    s = addPlantings(s, [{ id: "grape", u: 0.7, v: 0.3 }], true, "contact");
    expect(s.plants).toBe(3);
    expect(s.travelers).toBe(2);
    expect(recentOn(s).map((p) => p.id)).toEqual(["banana"]);
    expect(recentOn(s, "home").map((p) => p.id)).toEqual(["banana"]);
    expect(recentOn(s, "roles").map((p) => p.id)).toEqual(["clover"]);
    expect(recentOn(s, "contact").map((p) => p.id)).toEqual(["grape"]);
    expect(recentOn(s, "sources")).toEqual([]);
    // an unknown land in storage is dropped
    expect(cleanTrail({ ...s, lands: { ...s.lands, mars: [{ id: "banana", u: 0.1, v: 0.1 }] } }).lands).toEqual(s.lands);
  });
});

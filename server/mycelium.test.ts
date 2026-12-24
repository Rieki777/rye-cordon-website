import { describe, expect, it } from "vitest";
import { FUNGI, GROW_MS, buildNet, netBusy } from "../client/src/components/living/mycelium";
import { CLEARED_KEY, clearForest, forestTally, loadForest, parseForest, saveForest, emptyForest } from "../client/src/components/living/forestStore";

const soil = (_u: number, v: number) => v > 0.8;

describe("mycelial networks", () => {
  it("are three fungi, each with a name and a note", () => {
    expect(FUNGI.map((f) => f.id)).toEqual(["mycorrhiza", "cords", "foxfire"]);
    for (const f of FUNGI) expect(f.name.length && f.note.length).toBeTruthy();
  });

  it("grow the same way from the same seed, between the two spores", () => {
    const f = FUNGI[0];
    const a = buildNet(f, [0.2, 0.85], [0.7, 0.9], 1234, 1440, 5494, soil);
    const b = buildNet(f, [0.2, 0.85], [0.7, 0.9], 1234, 1440, 5494, soil);
    expect(a.segs).toEqual(b.segs);
    const trunk = a.segs[0].pts;
    expect(trunk[0][0]).toBeCloseTo(0.2, 2);
    expect(trunk[trunk.length - 1][0]).toBeCloseTo(0.7, 2);
    expect(a.segs.length).toBeGreaterThan(4);
    // side branches stay in the soil
    for (const s of a.segs.slice(f.strands)) for (const [, v] of s.pts.slice(1)) expect(v).toBeGreaterThan(0.8);
    // growth runs from 0 to 1
    expect(Math.max(...a.segs.map((s) => s.t1))).toBeLessThanOrEqual(1);
  });

  it("each fungus grows its own shape", () => {
    const shapes = FUNGI.map((f) => buildNet(f, [0.1, 0.85], [0.9, 0.88], 99, 1440, 5494, soil).segs.length);
    expect(new Set(shapes).size).toBeGreaterThan(1);
  });

  it("keep the canvas awake until their mushrooms are up, and then let it rest", () => {
    const net = buildNet(FUNGI[0], [0.2, 0.85], [0.7, 0.9], 1, 1440, 5494, soil, 1000);
    expect(netBusy(net, 1000 + GROW_MS + 900)).toBe(true);
    expect(netBusy(net, 1000 + GROW_MS + 1300)).toBe(false);
  });

  it("are saved per garden, cleaned on the way in, and found once across gardens", () => {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: Storage };
    const was = g.localStorage;
    g.localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    try {
      const raw = JSON.stringify({
        v: 1,
        plants: [],
        nets: [
          { k: "cords", a: [0.2, 0.9], b: [0.6, 0.92], s: 7 },
          { k: "ghost", a: [0.2, 0.9], b: [0.6, 0.92], s: 7 },
          { k: "foxfire", a: [0.2], b: [0.6, 0.92], s: 7 },
        ],
        fungi: ["mycorrhiza", "nope"],
      });
      const s = parseForest(raw);
      expect(s.nets).toEqual([{ k: "cords", a: [0.2, 0.9], b: [0.6, 0.92], s: 7 }]);
      expect(s.fungi.sort()).toEqual(["cords", "mycorrhiza"]);
      saveForest(s, "roles");
      saveForest({ ...emptyForest(), fungi: ["foxfire"] }, "sources");
      expect(loadForest("home").fungi.sort()).toEqual(["cords", "foxfire", "mycorrhiza"]);
      expect(loadForest("home").nets).toEqual([]);
      expect(forestTally()).toMatchObject({ networks: 1, gardens: 1 });
      clearForest();
      expect(Array.from(mem.keys())).toEqual([CLEARED_KEY]);
    } finally {
      g.localStorage = was;
    }
  });
});

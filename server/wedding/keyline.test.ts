/*
 * Keyline, kept honest: the scale of permanence as data, a swale on contour at
 * right angles to the fall and inside the land, a pond low on the land, and a
 * plain, modest account of the keypoint.
 */

import { describe, expect, it } from "vitest";
import { inPoly, organicBoundary } from "../../shared/wedding/geometry";
import { KEYLINE_CAUTION, KEYPOINT_WORDS, keylineGuide, SCALE_OF_PERMANENCE } from "../../shared/wedding/keyline";
import { compassVector } from "../../shared/wedding/land";
import { COMPASS, type Compass, type Land, type Point } from "../../shared/wedding/types";

function land(over: Partial<Land> = {}): Land {
  return { mode: "have", widthM: 100, depthM: 100, hemisphere: "N", climate: "temperate", upIs: "N", gate: { x: 50, y: 100 }, places: [], ...over };
}
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const corners = (l: Land): Point[] => l.boundary ?? [{ x: 0, y: 0 }, { x: l.widthM, y: 0 }, { x: l.widthM, y: l.depthM }, { x: 0, y: l.depthM }];

describe("the scale of permanence", () => {
  it("has Yeomans' eight steps in his order, each with one plain line on why", () => {
    expect(SCALE_OF_PERMANENCE.map((s) => s.id)).toEqual(["climate", "land-shape", "water", "ways", "trees", "buildings", "fences", "soil"]);
    expect(SCALE_OF_PERMANENCE.map((s) => s.name)).toEqual(["Climate", "The shape of the land", "Water", "Ways in", "Trees", "Buildings", "Fences and divisions", "Soil"]);
    for (const s of SCALE_OF_PERMANENCE) {
      expect(s.why.length).toBeGreaterThan(30);
      expect(s.why).not.toMatch(/\n/);
      expect(s.why).not.toMatch(/[–—]/);
      expect((s.why.match(/\./g) ?? []).length, s.id).toBe(1);
    }
  });
});

describe("the keyline guide", () => {
  it("lays a swale at right angles to the fall, on the land, for every way the ground can fall", () => {
    for (const upIs of ["N", "E", "SW"] as Compass[]) {
      for (const falls of COMPASS) {
        const l = land({ slopeFaces: falls, upIs });
        const g = keylineGuide(l);
        expect(g.ok, `${upIs} ${falls}`).toBe(true);
        const down = compassVector(falls, upIs);
        expect(g.down!.x).toBeCloseTo(down.x, 6);
        const path = g.swale!.path;
        expect(path.length).toBeGreaterThanOrEqual(5);
        // the two ends lie on one contour: no difference in height between them
        const a = path[0];
        const b = path[path.length - 1];
        expect(Math.abs(dot({ x: b.x - a.x, y: b.y - a.y }, down)), `${upIs} ${falls}`).toBeLessThan(0.3);
        // and the line itself runs across the fall, not along it
        const run = { x: b.x - a.x, y: b.y - a.y };
        expect(Math.hypot(run.x, run.y)).toBeGreaterThan(30);
        expect(Math.abs(dot(run, down)) / Math.hypot(run.x, run.y)).toBeLessThan(0.01);
        for (const p of path) expect(inPoly(p, corners(l)), `${upIs} ${falls} ${JSON.stringify(p)}`).toBe(true);
      }
    }
  });

  it("puts the swale about a third of the way down the land, and the pond low on it", () => {
    const l = land({ slopeFaces: "S" });
    const g = keylineGuide(l);
    const ys = g.swale!.path.map((p) => p.y);
    expect(ys[0]).toBeCloseTo(33.3, 0);
    expect(Math.max(...ys)).toBeLessThan(40); // a slight bow, never a different line
    expect(g.pond!.at.y).toBeGreaterThan(70);
    expect(g.pond!.at.y).toBeGreaterThan(Math.max(...ys));
  });

  it("curves the line gently, as a real contour does", () => {
    const path = keylineGuide(land({ slopeFaces: "S" })).swale!.path;
    const ys = new Set(path.map((p) => p.y));
    expect(ys.size).toBeGreaterThan(2);
    expect(path[0].y).toBeCloseTo(path[path.length - 1].y, 0);
  });

  it("stays inside a drawn boundary and an organic one", () => {
    const drawn = [{ x: 10, y: 20 }, { x: 70, y: 5 }, { x: 95, y: 55 }, { x: 60, y: 95 }, { x: 15, y: 70 }];
    for (const boundary of [drawn, organicBoundary(100, 100, "keyline-seed"), organicBoundary(140, 60, "wide")]) {
      for (const falls of COMPASS) {
        const l = land({ widthM: 140, depthM: 100, slopeFaces: falls, boundary });
        const g = keylineGuide(l);
        for (const p of g.swale?.path ?? []) expect(inPoly(p, boundary), `${falls} ${JSON.stringify(p)}`).toBe(true);
        if (g.pond) {
          for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            expect(inPoly({ x: g.pond.at.x + (dx * g.pond.area.w) / 2, y: g.pond.at.y + (dy * g.pond.area.h) / 2 }, boundary), falls).toBe(true);
          }
        }
        expect(g.ok, falls).toBe(true);
      }
    }
  });

  it("leans the pond toward where the water runs", () => {
    const toWest = keylineGuide(land({ slopeFaces: "S", waterRunsTo: "SW" })).pond!;
    const toEast = keylineGuide(land({ slopeFaces: "S", waterRunsTo: "SE" })).pond!;
    expect(toWest.at.x).toBeLessThan(50);
    expect(toEast.at.x).toBeGreaterThan(50);
    expect(toEast.sentence).toContain("southeast");
  });

  it("reads the fall from the place facts when the land has not set one", () => {
    const l = land({ facts: { lat: 46.8, lon: 8.2, slopePct: 9, slopeFaces: "NW", credit: "x", at: "2026-11-25" } });
    const g = keylineGuide(l);
    expect(g.ok).toBe(true);
    expect(g.falls).toBe("NW");
    expect(g.pct).toBe(9);
    expect(g.lieSentence).toBe("The ground falls to the northwest, about 9 in 100, so a line on contour runs northeast to southwest, across the fall.");
    // the land's own setting wins over the open data
    expect(keylineGuide({ ...l, slopeFaces: "E" }).falls).toBe("E");
  });

  it("names the contour as the two points across the fall", () => {
    expect(keylineGuide(land({ slopeFaces: "SE" })).contourWords).toBe("northeast to southwest");
    expect(keylineGuide(land({ slopeFaces: "N" })).contourWords).toBe("east to west");
    expect(keylineGuide(land({ slopeFaces: "W" })).contourWords).toBe("north to south");
  });

  it("gives an invitation and no lines when the fall is not known", () => {
    const g = keylineGuide(land());
    expect(g.ok).toBe(false);
    expect(g.swale).toBeUndefined();
    expect(g.pond).toBeUndefined();
    expect(g.invite).toMatch(/which way your land falls/);
    expect(g.scale).toHaveLength(8);
  });

  it("says flat ground has no contour to follow", () => {
    const g = keylineGuide(land({ facts: { lat: 52.4, lon: 4.9, slopePct: 0, credit: "x", at: "2026-11-25" } }));
    expect(g.ok).toBe(false);
    expect(g.invite).toMatch(/close to flat/);
    expect(g.swale).toBeUndefined();
  });

  it("does not claim a swale fits on land too small for one", () => {
    const g = keylineGuide(land({ widthM: 9, depthM: 9, slopeFaces: "S" }));
    expect(g.ok).toBe(false);
    expect(g.swale).toBeUndefined();
    expect(g.pond).toBeUndefined();
    expect(g.invite).toMatch(/too small/);
  });
});

describe("the keypoint and the caution are honest", () => {
  const g = keylineGuide(land({ slopeFaces: "E" }));
  it("explains the keypoint, and says a phone and coarse data cannot find the true one", () => {
    expect(KEYPOINT_WORDS).toMatch(/where the steep upper slope eases/);
    expect(KEYPOINT_WORDS).toMatch(/walk in the rain/);
    expect(KEYPOINT_WORDS).toMatch(/level/);
    expect(KEYPOINT_WORDS).toMatch(/A phone and coarse data cannot replace that/);
    expect(g.keypoint).toBe(KEYPOINT_WORDS);
  });
  it("calls every dam, swale and pond something to consider and sends people to a local builder", () => {
    expect(KEYLINE_CAUTION).toMatch(/something to consider/);
    expect(KEYLINE_CAUTION).toMatch(/local builder or your council/);
    expect(g.swale!.sentence).toMatch(/to consider/);
    expect(g.swale!.sentence).toMatch(/local builder or your council/);
    expect(g.pond!.sentence).toMatch(/something to consider/);
    expect(g.pond!.sentence).toMatch(/local builder or your council/);
    expect(g.caution).toBe(KEYLINE_CAUTION);
  });
  it("uses no dashes and speaks plainly", () => {
    const all = [KEYPOINT_WORDS, KEYLINE_CAUTION, g.swale!.sentence, g.pond!.sentence, g.lieSentence!, ...SCALE_OF_PERMANENCE.map((s) => s.why)].join(" ");
    expect(all).not.toMatch(/[–—]/);
    expect(all).not.toMatch(/\bwedding|bride|groom\b/i);
  });
});

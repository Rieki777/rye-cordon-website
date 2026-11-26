/*
 * Walking the land: the sums that tie a map to the earth from two spots
 * (meters from latitude and longitude, then a shift, a turn and a scale), the
 * words for a phone's accuracy, and the refusals that keep a bad pair from
 * turning the whole map.
 */

import { describe, expect, it } from "vitest";
import {
  EARTH_M,
  MIN_SEPARATION_M,
  PHONE_LINE,
  accuracyOnMap,
  accuracyWords,
  fitFromPairs,
  fitKey,
  fromMap,
  groundDistance,
  localMeters,
  parseFit,
  placeAtReading,
  toMap,
  tooCoarse,
  type Fit,
  type LatLon,
  type Pair,
} from "../../shared/wedding/walk";

const RAD = Math.PI / 180;

/** A latitude and longitude `east` and `north` meters from an origin, by the same flat-earth rule the code uses. */
function at(origin: LatLon, east: number, north: number): LatLon {
  const lat = origin.lat + north / EARTH_M / RAD;
  const mid = ((origin.lat + lat) / 2) * RAD;
  return { lat, lon: origin.lon + east / (EARTH_M * Math.cos(mid)) / RAD };
}

/** What the map would show for a spot, when the map is turned by `deg` degrees and its scale is `k`. */
function onMapOf(spot: { east: number; north: number }, deg: number, k: number, shift: { x: number; y: number }) {
  const zx = spot.east;
  const zy = -spot.north;
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return { x: shift.x + k * (c * zx - s * zy), y: shift.y + k * (s * zx + c * zy) };
}

const HOME: LatLon = { lat: 47.6, lon: -122.3 };

function pairs(deg: number, k: number, shift = { x: 40, y: 60 }, far = { east: 70, north: 30 }): [Pair, Pair] {
  const a = { east: 0, north: 0 };
  return [
    { reading: { ...HOME, accuracyM: 5 }, map: onMapOf(a, deg, k, shift) },
    { reading: { ...at(HOME, far.east, far.north), accuracyM: 8 }, map: onMapOf(far, deg, k, shift) },
  ];
}

describe("meters from latitude and longitude", () => {
  it("is as long for a degree of longitude as for a degree of latitude at the equator", () => {
    const o = { lat: 0, lon: 10 };
    const east = localMeters(o, { lat: 0, lon: 11 });
    const north = localMeters(o, { lat: 1, lon: 10 });
    expect(east.north).toBeCloseTo(0, 6);
    expect(north.east).toBeCloseTo(0, 6);
    expect(east.east).toBeCloseTo((EARTH_M * Math.PI) / 180, 0);
    expect(north.north).toBeCloseTo(east.east, 0);
    expect(east.east).toBeGreaterThan(111000);
    expect(east.east).toBeLessThan(111400);
  });

  it("shortens a degree of longitude to half at 60 degrees north", () => {
    const equator = localMeters({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }).east;
    const sixty = localMeters({ lat: 60, lon: 0 }, { lat: 60, lon: 1 }).east;
    expect(sixty / equator).toBeCloseTo(0.5, 3);
    // a degree of latitude is the same length there
    expect(localMeters({ lat: 60, lon: 0 }, { lat: 61, lon: 0 }).north).toBeCloseTo(equator, 0);
  });

  it("points east and north the right way, and back", () => {
    const p = localMeters(HOME, at(HOME, 30, -40));
    expect(p.east).toBeCloseTo(30, 3);
    expect(p.north).toBeCloseTo(-40, 3);
    expect(groundDistance(HOME, at(HOME, 30, -40))).toBeCloseTo(50, 3);
  });

  it("goes the short way across the date line", () => {
    const m = localMeters({ lat: 0, lon: 179.9999 }, { lat: 0, lon: -179.9999 });
    expect(m.east).toBeGreaterThan(0);
    expect(m.east).toBeLessThan(30);
  });
});

describe("tying the map to the land from two spots", () => {
  it("finds a map that is not turned and has the true scale", () => {
    const [a, b] = pairs(0, 1);
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fit.k).toBeCloseTo(1, 4);
    expect(r.fit.theta).toBeCloseTo(0, 4);
    expect(r.separationM).toBeCloseTo(Math.hypot(70, 30), 2);
    expect(r.worstAccuracyM).toBe(8);
  });

  it("puts a third spot where the map really has it, whatever the turn", () => {
    const third = { east: -25, north: 55 };
    for (const deg of [0, 30, 90, 135, 180, 270, -45]) {
      const [a, b] = pairs(deg, 1, { x: 12, y: 80 });
      const r = fitFromPairs(a, b);
      expect(r.ok, `turn ${deg}`).toBe(true);
      if (!r.ok) continue;
      const got = toMap(r.fit, at(HOME, third.east, third.north));
      const want = onMapOf(third, deg, 1, { x: 12, y: 80 });
      expect(got.x).toBeCloseTo(want.x, 2);
      expect(got.y).toBeCloseTo(want.y, 2);
    }
  });

  it("works when the top of the map is south, which can look like a mirror but is only a turn", () => {
    const [a, b] = pairs(180, 1);
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Math.abs(r.fit.theta)).toBeCloseTo(Math.PI, 4);
    // north on the ground is down the screen, so a spot north of the first lands below it
    const north = toMap(r.fit, at(HOME, 0, 10));
    expect(north.y).toBeGreaterThan(a.map.y);
  });

  it("tells the second spot's side no matter which spot is taken first", () => {
    const [a, b] = pairs(20, 1);
    const one = fitFromPairs(a, b);
    const two = fitFromPairs(b, a);
    expect(one.ok && two.ok).toBe(true);
    if (!one.ok || !two.ok) return;
    const probe = at(HOME, 10, 20);
    const p1 = toMap(one.fit, probe);
    const p2 = toMap(two.fit, probe);
    expect(p1.x).toBeCloseTo(p2.x, 3);
    expect(p1.y).toBeCloseTo(p2.y, 3);
  });

  it("accepts a map that is a little off true meters, and says so in its scale", () => {
    const [a, b] = pairs(10, 1.2);
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.scale).toBeCloseTo(1.2, 3);
    const [c, d] = pairs(10, 0.8);
    expect(fitFromPairs(c, d).ok).toBe(true);
  });

  it("works at 60 degrees north, where a degree of longitude is short", () => {
    const origin = { lat: 60, lon: 24 };
    const far = { east: 40, north: 0 };
    const a: Pair = { reading: origin, map: { x: 10, y: 10 } };
    const b: Pair = { reading: at(origin, far.east, far.north), map: { x: 50, y: 10 } };
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.fit.k).toBeCloseTo(1, 3);
      expect(r.fit.theta).toBeCloseTo(0, 3);
    }
  });

  it("refuses two spots that are too close, kindly", () => {
    const a: Pair = { reading: HOME, map: { x: 10, y: 10 } };
    const b: Pair = { reading: at(HOME, 8, 6), map: { x: 18, y: 16 } };
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe("too-close");
    expect(r.message).toContain(`${MIN_SEPARATION_M} meters`);
    expect(r.message).toContain("about 10 meters");
    expect(r.message).not.toMatch(/error|invalid|failed/i);
  });

  it("takes exactly the minimum", () => {
    const a: Pair = { reading: HOME, map: { x: 10, y: 10 } };
    const b: Pair = { reading: at(HOME, MIN_SEPARATION_M, 0), map: { x: 10 + MIN_SEPARATION_M, y: 10 } };
    expect(fitFromPairs(a, b).ok).toBe(true);
  });

  it("refuses a scale more than a quarter from true meters", () => {
    for (const k of [1.3, 0.7, 2, 0.4]) {
      const [a, b] = pairs(0, k);
      const r = fitFromPairs(a, b);
      expect(r.ok, `scale ${k}`).toBe(false);
      if (!r.ok) {
        expect(r.reason).toBe("bad-scale");
        expect(r.message).toContain("more than a quarter off");
        expect(r.message).toContain("scale");
      }
    }
  });

  it("refuses the same place tapped twice on the map", () => {
    const a: Pair = { reading: HOME, map: { x: 30, y: 30 } };
    const b: Pair = { reading: at(HOME, 50, 0), map: { x: 30.2, y: 30.1 } };
    const r = fitFromPairs(a, b);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("same-map-spot");
  });

  it("refuses a reading that is not a place", () => {
    const r = fitFromPairs({ reading: { lat: Number.NaN, lon: 0 }, map: { x: 0, y: 0 } }, { reading: HOME, map: { x: 40, y: 0 } });
    expect(r.ok).toBe(false);
    const s = fitFromPairs({ reading: { lat: 95, lon: 0 }, map: { x: 0, y: 0 } }, { reading: HOME, map: { x: 40, y: 0 } });
    expect(s.ok).toBe(false);
  });
});

describe("from the earth to the map and back", () => {
  it("goes there and back to a centimeter", () => {
    const [a, b] = pairs(63, 1.1, { x: 5, y: 9 });
    const r = fitFromPairs(a, b);
    if (!r.ok) throw new Error("no fit");
    for (const m of [{ x: 0, y: 0 }, { x: 70, y: 20 }, { x: 33.3, y: 91.7 }]) {
      const back = toMap(r.fit, fromMap(r.fit, m));
      expect(back.x).toBeCloseTo(m.x, 3);
      expect(back.y).toBeCloseTo(m.y, 3);
    }
  });

  it("scales the accuracy circle with the map", () => {
    const fit: Fit = { v: 1, lat0: 0, lon0: 0, mx: 0, my: 0, k: 1.2, theta: 0 };
    expect(accuracyOnMap(fit, 10)).toBeCloseTo(12, 6);
  });

  it("places 'here' only on the land, to a tenth of a meter", () => {
    const [a, b] = pairs(0, 1, { x: 40, y: 60 });
    const r = fitFromPairs(a, b);
    if (!r.ok) throw new Error("no fit");
    const land = { widthM: 100, depthM: 100 };
    const inside = placeAtReading(r.fit, at(HOME, 10.04, 5.0), land);
    expect(inside.ok).toBe(true);
    if (inside.ok) {
      expect(inside.at.x).toBeCloseTo(50, 0);
      expect(Math.round(inside.at.x * 10)).toBe(inside.at.x * 10);
    }
    const off = placeAtReading(r.fit, at(HOME, 400, 0), land);
    expect(off.ok).toBe(false);
    if (!off.ok) expect(off.message).toContain("off the edge of the map");
    expect(placeAtReading(r.fit, { lat: Number.NaN, lon: 0 }, land).ok).toBe(false);
  });
});

describe("how good the reading is, in words", () => {
  it("says good, fair and rough", () => {
    expect(accuracyWords(6)).toBe("Good to about 6 meters");
    expect(accuracyWords(5.6)).toBe("Good to about 6 meters");
    expect(accuracyWords(1)).toBe("Good to about 1 meter");
    expect(accuracyWords(0.2)).toBe("Good to about 1 meter");
    expect(accuracyWords(8)).toBe("Good to about 8 meters");
    expect(accuracyWords(15)).toBe("Fair, to about 15 meters");
    expect(accuracyWords(25)).toBe("Fair, to about 25 meters");
    expect(accuracyWords(60)).toMatch(/^Rough, to about 60 meters\. Try again in the open/);
  });
  it("has words for no reading at all", () => {
    for (const v of [null, undefined, Number.NaN, -3]) expect(accuracyWords(v as number)).toBe("I do not have a reading yet.");
  });
  it("says what a phone is good for", () => {
    expect(PHONE_LINE).toContain("trees across a field");
    expect(PHONE_LINE).toContain("small yard");
    expect(PHONE_LINE).toContain("tapping the picture");
  });
  it("calls a reading too coarse when its circle is a tenth of the land or more, and over 10 meters", () => {
    expect(tooCoarse(6, { widthM: 20, depthM: 20 })).toBe(false);
    expect(tooCoarse(15, { widthM: 40, depthM: 40 })).toBe(true);
    expect(tooCoarse(15, { widthM: 400, depthM: 400 })).toBe(false);
    expect(tooCoarse(undefined, { widthM: 10, depthM: 10 })).toBe(false);
  });
  it("uses no dashes and no warning words", () => {
    for (const w of [accuracyWords(3), accuracyWords(20), accuracyWords(90), PHONE_LINE]) expect(w).not.toMatch(/[–—]/);
  });
});

describe("keeping the fit on this phone", () => {
  const fit: Fit = { v: 1, lat0: 47.6, lon0: -122.3, mx: 10, my: 20, k: 1.02, theta: 0.4 };
  it("is named for the design and nothing else", () => {
    expect(fitKey("abc")).toBe("wr-walk-fit-abc");
  });
  it("reads back what was written, from text or from an object", () => {
    expect(parseFit(JSON.stringify(fit))).toEqual(fit);
    expect(parseFit(fit)).toEqual(fit);
  });
  it("holds only the fit", () => {
    expect(Object.keys(fit).sort()).toEqual(["k", "lat0", "lon0", "mx", "my", "theta", "v"]);
  });
  it("drops anything that is not a fit", () => {
    for (const bad of [null, "", "nope", "{", 3, [], { v: 2 }, { ...fit, k: 3 }, { ...fit, lat0: 120 }, { ...fit, theta: "x" }, { ...fit, mx: Number.NaN }]) expect(parseFit(bad as never)).toBeNull();
  });
});

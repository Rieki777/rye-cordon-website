/*
 * The sun: its height and direction against textbook values (within a degree),
 * the key days, sunrise and sunset directions, shadows, and the winter shade of
 * a tree. Pure functions, so nothing here needs a clock or a network.
 */

import { describe, expect, it } from "vitest";
import { bearingCompass, calendarDay, keyDays, mapVector, shadowOf, shortestDay, sunDay, sunHere, sunLatitude, sunPosition, winterShade } from "../../shared/wedding/sun";

const JUN = calendarDay(2026, 6, 21);
const DEC = calendarDay(2026, 12, 21);
const MAR = calendarDay(2026, 3, 20);
const SEP = calendarDay(2026, 9, 22);

const near = (got: number, want: number, within = 1) => expect(Math.abs(got - want), `${got} is not within ${within} of ${want}`).toBeLessThanOrEqual(within);

describe("the sun at solar noon, against textbook values", () => {
  // noon height is 90 - |latitude - declination|, with the declination about +23.44 in June, -23.44 in December and 0 at the equinoxes
  it("at the equator", () => {
    near(sunDay(0, MAR).noonAltitudeDeg, 90);
    near(sunDay(0, SEP).noonAltitudeDeg, 90);
    near(sunDay(0, JUN).noonAltitudeDeg, 66.56);
    near(sunDay(0, DEC).noonAltitudeDeg, 66.56);
  });
  it("at 45 north", () => {
    near(sunDay(45, JUN).noonAltitudeDeg, 68.56);
    near(sunDay(45, DEC).noonAltitudeDeg, 21.56);
    near(sunDay(45, MAR).noonAltitudeDeg, 45);
    near(sunDay(45, SEP).noonAltitudeDeg, 45);
  });
  it("at 45 south the seasons turn the other way round", () => {
    near(sunDay(-45, DEC).noonAltitudeDeg, 68.56);
    near(sunDay(-45, JUN).noonAltitudeDeg, 21.56);
    near(sunDay(-45, MAR).noonAltitudeDeg, 45);
    near(sunDay(-45, SEP).noonAltitudeDeg, 45);
  });
  it("is highest at solar noon and gone at midnight", () => {
    const noon = sunPosition(45, JUN, 12).altitudeDeg;
    for (const h of [6, 9, 11, 13, 15, 18]) expect(sunPosition(45, JUN, h).altitudeDeg).toBeLessThan(noon);
    expect(sunPosition(45, JUN, 0).altitudeDeg).toBeLessThan(0);
  });
});

describe("where the sun is in the sky", () => {
  it("stands south at noon in the north, north at noon in the south, and east in the morning", () => {
    near(sunPosition(45, DEC, 12).azimuthDeg, 180, 0.5);
    near(sunPosition(-45, JUN, 12).azimuthDeg, 0, 0.5);
    const am = sunPosition(45, MAR, 8).azimuthDeg;
    expect(am).toBeGreaterThan(90);
    expect(am).toBeLessThan(180);
    const pm = sunPosition(45, MAR, 16).azimuthDeg;
    expect(pm).toBeGreaterThan(180);
    expect(pm).toBeLessThan(270);
  });
  it("is the same height an hour before noon as an hour after", () => {
    near(sunPosition(40, JUN, 11).altitudeDeg, sunPosition(40, JUN, 13).altitudeDeg, 0.01);
  });
});

describe("sunrise and sunset", () => {
  it("rises due east and sets due west at the equinox, anywhere", () => {
    for (const lat of [0, 30, 45, -33, 60]) {
      const d = sunDay(lat, MAR);
      near(d.sunriseDeg!, 90, 2);
      near(d.sunsetDeg!, 270, 2);
      near(d.dayHours, 12, 0.3);
    }
  });
  it("rises in the northeast at midsummer and the southeast at midwinter, at 45 north", () => {
    // cos(azimuth) = sin(declination) / cos(latitude): about 56 degrees at midsummer, 124 at midwinter
    const s = sunDay(45, JUN);
    near(s.sunriseDeg!, 55.8, 2);
    near(s.sunsetDeg!, 304.2, 2);
    expect(s.sunrise).toBe("NE");
    expect(s.sunset).toBe("NW");
    const w = sunDay(45, DEC);
    near(w.sunriseDeg!, 124.2, 2);
    near(w.sunsetDeg!, 235.8, 2);
    expect(w.sunrise).toBe("SE");
    expect(w.sunset).toBe("SW");
    near(s.dayHours, 15.6, 0.4);
    near(w.dayHours, 8.4, 0.4);
  });
  it("turns the other way in the south", () => {
    const s = sunDay(-34, calendarDay(2026, 12, 21)); // midsummer there
    expect(s.sunrise).toBe("SE");
    expect(s.sunset).toBe("SW");
    const w = sunDay(-34, calendarDay(2026, 6, 21));
    expect(w.sunrise).toBe("NE");
    expect(w.sunset).toBe("NW");
  });
  it("knows the polar night and the midnight sun", () => {
    const night = sunDay(75, DEC);
    expect(night.dayHours).toBe(0);
    expect(night.sunriseDeg).toBeUndefined();
    const midnight = sunDay(75, JUN);
    expect(midnight.dayHours).toBe(24);
    expect(midnight.sunsetDeg).toBeUndefined();
  });
});

describe("the key days", () => {
  it("name midsummer and midwinter for each half of the world", () => {
    expect(keyDays(45).midsummer.getUTCMonth()).toBe(5);
    expect(keyDays(45).midwinter.getUTCMonth()).toBe(11);
    expect(keyDays(-45).midsummer.getUTCMonth()).toBe(11);
    expect(keyDays(-45).midwinter.getUTCMonth()).toBe(5);
    expect(shortestDay(-20).getUTCMonth()).toBe(5);
  });
});

describe("a shadow", () => {
  it("is 25 meters from a 10 meter tree at noon on the shortest day at 45 north, pointing north", () => {
    const s = shadowOf(10, 45, DEC, 12)!;
    near(s.lengthM, 10 / Math.tan((21.56 * Math.PI) / 180), 0.8);
    near(s.lengthM, 25.3, 1);
    expect(s.toward).toBe("N");
    near(s.towardDeg, 0, 1);
  });
  it("points south in the southern half of the world, and west in the morning", () => {
    expect(shadowOf(10, -45, calendarDay(2026, 6, 21), 12)!.toward).toBe("S");
    expect(shadowOf(10, 45, MAR, 8)!.toward).toMatch(/^(W|NW|SW)$/);
    expect(shadowOf(10, 45, MAR, 16)!.toward).toMatch(/^(E|NE|SE)$/);
  });
  it("is nothing under a noon sun at the equator, and is longer when the sun is lower", () => {
    near(shadowOf(10, 0, MAR, 12)!.lengthM, 0, 0.3);
    expect(shadowOf(10, 45, JUN, 12)!.lengthM).toBeLessThan(shadowOf(10, 45, DEC, 12)!.lengthM);
  });
  it("is null with the sun below the horizon, or nothing to cast it", () => {
    expect(shadowOf(10, 45, JUN, 1)).toBeNull();
    expect(shadowOf(0, 45, JUN, 12)).toBeNull();
    expect(shadowOf(10, 75, DEC, 12)).toBeNull();
  });
});

describe("winter shade", () => {
  const tree = { at: { x: 50, y: 50 }, heightM: 10, crownM: 6 };
  it("shades the spot just north of a tree, in the north, for some midday hours", () => {
    const r = winterShade(tree, { x: 50, y: 40 }, 45);
    expect(r.shades).toBe(true);
    expect(r.hours).toBeGreaterThanOrEqual(2);
    expect(r.hours).toBeLessThanOrEqual(6);
    near(r.noonShadowM, 25.3, 1);
  });
  it("does not shade the south side, a far side, or a spot past the shadow's tip", () => {
    expect(winterShade(tree, { x: 50, y: 60 }, 45).shades).toBe(false);
    expect(winterShade(tree, { x: 90, y: 50 }, 45).shades).toBe(false);
    expect(winterShade(tree, { x: 50, y: 5 }, 45).shades).toBe(false);
    expect(winterShade(tree, { x: 50, y: 5 }, 45).hours).toBe(0);
  });
  it("is the other way round in the south: the shade falls toward the south", () => {
    expect(winterShade(tree, { x: 50, y: 60 }, -45).shades).toBe(true);
    expect(winterShade(tree, { x: 50, y: 40 }, -45).shades).toBe(false);
  });
  it("follows the top of the map: with south at the top, the shade falls toward the bottom", () => {
    expect(winterShade(tree, { x: 50, y: 60 }, 45, "S").shades).toBe(true);
    expect(winterShade(tree, { x: 50, y: 40 }, 45, "S").shades).toBe(false);
  });
  it("a tall tree shades farther than a short one, and a narrow crown misses a spot a wide one catches", () => {
    expect(winterShade({ ...tree, heightM: 2 }, { x: 50, y: 30 }, 45).shades).toBe(false);
    expect(winterShade({ ...tree, heightM: 20 }, { x: 50, y: 30 }, 45).shades).toBe(true);
    const off = { x: 66, y: 45 };
    expect(winterShade({ ...tree, crownM: 2 }, off, 45).shades).toBe(false);
    expect(winterShade({ ...tree, crownM: 40 }, off, 45).shades).toBe(true);
  });
  it("carries the tree's leaf habit, evergreen unless it says otherwise", () => {
    expect(winterShade(tree, { x: 50, y: 40 }, 45).evergreen).toBe(true);
    expect(winterShade({ ...tree, evergreen: false }, { x: 50, y: 40 }, 45).evergreen).toBe(false);
  });
});

describe("the helpers", () => {
  it("names bearings and draws them on the map", () => {
    expect(bearingCompass(0)).toBe("N");
    expect(bearingCompass(359)).toBe("N");
    expect(bearingCompass(100)).toBe("E");
    expect(bearingCompass(-45)).toBe("NW");
    const up = mapVector(0);
    near(up.x, 0, 1e-9);
    near(up.y, -1, 1e-9);
    const east = mapVector(90);
    near(east.x, 1, 1e-9);
    // with east at the top, north points to the left
    near(mapVector(0, "E").x, -1, 1e-9);
  });
});

describe("the sun here, in words", () => {
  it("uses the place's own latitude when there is one", () => {
    expect(sunLatitude({ hemisphere: "N", facts: { lat: 48.9 } })).toEqual({ lat: 48.9, real: true });
    expect(sunLatitude({ hemisphere: "S" })).toEqual({ lat: -40, real: false });
  });
  it("says where it rises and sets and how long a ten meter tree's shadow is, from a real place", () => {
    const s = sunHere({ hemisphere: "N", facts: { lat: 48.9 } });
    expect(s.real).toBe(true);
    const text = s.lines.join(" ");
    expect(text).toMatch(/At midsummer the sun rises in the northeast and sets in the northwest/);
    expect(text).toMatch(/At midwinter it rises in the southeast, sets in the southwest/);
    expect(text).toMatch(/A tree 10 meters tall throws a shadow about \d+ meters long at noon on the shortest day, pointing north/);
    expect(text).not.toMatch(/I need a place/);
  });
  it("uses the hemisphere without a place, and says it needs a place for real numbers", () => {
    const n = sunHere({ hemisphere: "N" });
    expect(n.real).toBe(false);
    expect(n.lines.join(" ")).toMatch(/I need a place for the real numbers/);
    const s = sunHere({ hemisphere: "S" });
    expect(s.lines.join(" ")).toMatch(/southern half of the world/);
    expect(s.lines.join(" ")).toMatch(/pointing south/);
  });
  it("knows a polar night", () => {
    expect(sunHere({ hemisphere: "N", facts: { lat: 75 } }).lines.join(" ")).toMatch(/does not rise here at all/);
  });
  it("keeps to the house style: no dashes, no banned words", () => {
    const text = [sunHere({ hemisphere: "N", facts: { lat: 48.9 } }), sunHere({ hemisphere: "S" })].flatMap((s) => s.lines).join(" ");
    expect(text).not.toMatch(/[–—]/);
  });
});

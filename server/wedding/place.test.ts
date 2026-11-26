/*
 * The place lookup: the pure functions that turn ten years of daily weather
 * into a hardiness zone, frost dates, wind, Koppen class and our six
 * climates; the pin parser; the ecoregion grid reader; the polite client
 * (with a fake fetch, so nothing here touches the network); and the route,
 * over real HTTP, including that only the rounded pin is ever kept or told.
 */

import express from "express";
import { statSync } from "fs";
import type { AddressInfo } from "net";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  climateFacts,
  coldHalf,
  compassOf,
  dayOfYear,
  decodeEcoGrid,
  ecoAt,
  elevationPoints,
  fitSlope,
  GRID_N,
  GRID_STEP_M,
  heightsFrom,
  SLOPE_CAUTION,
  slopeWords,
  ecoNames,
  frostDates,
  frostFreeDays,
  frostWords,
  hardiness,
  koppen,
  monthlyNormals,
  ourClimate,
  parsePin,
  placeCredit,
  prevailingWind,
  roundPin,
  validPin,
  zoneFromColdest,
  type Daily,
} from "../../shared/wedding/place";
import { elevationPoints, fitSlope, GRID_N, GRID_STEP_M, heightsFrom, SLOPE_CAUTION, slopeWords } from "../../shared/wedding/place";
import type { Climate, Compass, PlaceFacts } from "../../shared/wedding/types";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { createPlace, dailyFrom, loadEcoData, type EcoData, type PlaceClient } from "./place";
import { memoryStore } from "./store";

/* ---------------- a made-up weather series ---------------- */

interface Day {
  y: number;
  m: number;
  d: number;
  doy: number;
}

function* days(from: number, to: number): Generator<Day> {
  for (let y = from; y <= to; y++) {
    const t0 = Date.UTC(y, 0, 1);
    for (let n = 0; ; n++) {
      const dt = new Date(t0 + n * 86400000);
      if (dt.getUTCFullYear() !== y) break;
      yield { y, m: dt.getUTCMonth(), d: dt.getUTCDate(), doy: n };
    }
  }
}

const iso = (x: Day) => `${x.y}-${String(x.m + 1).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;

function series(
  from: number,
  to: number,
  f: { tmean?: (x: Day) => number | null; tmin?: (x: Day) => number | null; rain?: (x: Day) => number | null; dir?: (x: Day) => number | null; speed?: (x: Day) => number | null } = {},
): Daily {
  const out: Daily = { time: [], tmean: [], tmin: [], rain: [], windDir: [], windMax: [] };
  for (const x of days(from, to)) {
    out.time.push(iso(x));
    out.tmean.push((f.tmean ?? (() => 10))(x));
    out.tmin.push((f.tmin ?? (() => 5))(x));
    out.rain.push((f.rain ?? (() => 2))(x));
    out.windDir.push((f.dir ?? (() => 270))(x));
    out.windMax.push((f.speed ?? (() => 20))(x));
  }
  return out;
}

const mmdd = (m: number, d: number) => (x: Day) => x.m * 100 + x.d >= m * 100 + d;

describe("the pin", () => {
  it("rounds to one decimal, never to negative zero", () => {
    expect(roundPin(48.8566)).toBe(48.9);
    expect(roundPin(-3.1234)).toBe(-3.1);
    expect(roundPin(2.35)).toBe(2.4);
    expect(Object.is(roundPin(-0.04), 0)).toBe(true);
    expect(roundPin(179.96)).toBe(180);
  });
  it("accepts the whole earth and nothing past it", () => {
    expect(validPin(90, 180)).toBe(true);
    expect(validPin(-90, -180)).toBe(true);
    expect(validPin(0, 0)).toBe(true);
    for (const [a, b] of [[90.1, 0], [0, 180.1], [-91, 0], [0, -181], [NaN, 0], [0, Infinity], ["1", 2], [null, 2], [undefined, undefined]] as const) {
      expect(validPin(a, b)).toBe(false);
    }
  });
});

describe("hardiness zone", () => {
  it("follows the USDA bands: zone 1 below -45.6, then about 5.6 wide, to 13", () => {
    const cases: [number, number][] = [
      [-60, 1],
      [-45.7, 1],
      [-45.6, 2],
      [-40.1, 2],
      [-40, 3],
      [-34.5, 3],
      [-34.4, 4],
      [-12.3, 7],
      [-12.2, 8],
      [-1.2, 9],
      [-1.1, 10],
      [4.4, 11],
      [10, 12],
      [15.5, 12],
      [15.6, 13],
      [28, 13],
    ];
    for (const [c, z] of cases) expect(zoneFromColdest(c), `${c} C`).toBe(z);
  });

  it("averages each year's coldest night", () => {
    // -10 one night a year in the first nine years and -14 in the tenth: the mean is -10.4
    const d = series(2015, 2024, { tmin: (x) => (x.doy === 20 ? (x.y === 2024 ? -14 : -10) : 3) });
    expect(hardiness(d)).toEqual({ zone: 8, coldestC: -10.4 });
  });

  it("ignores a year with most of its days missing, and gives up when none is whole", () => {
    const d = series(2015, 2016, { tmin: (x) => (x.y === 2015 ? (x.doy === 5 ? -30 : null) : x.doy === 5 ? -5 : 4) });
    expect(hardiness(d)?.coldestC).toBe(-5);
    expect(hardiness(series(2015, 2015, { tmin: () => null }))).toBeNull();
  });
});

describe("frost dates", () => {
  const cold = (from: [number, number], to: [number, number]) => (x: Day) => {
    // frost from `from` of one year through `to` of the next (north), as a plain range of month and day
    const k = x.m * 100 + x.d;
    return k >= from[0] * 100 + from[1] || k <= to[0] * 100 + to[1] ? -3 : 6;
  };

  it("finds the last spring and first autumn frost in the north", () => {
    // frost from November 15 to April 10, every year (months are 0 based: 10 is November, 3 is April)
    const d = series(2015, 2024, { tmin: cold([10, 15], [3, 10]) });
    expect(frostDates(d, "N")).toEqual({ lastFrost: "04-10", firstFrost: "11-15" });
  });

  it("finds them in the south, where the cold season sits in the middle of the calendar year", () => {
    // frost from May 20 to September 5 (the month is counted from 0 here, so May is 4 and September is 8)
    const d = series(2015, 2024, { tmin: (x) => (x.m * 100 + x.d >= 420 && x.m * 100 + x.d <= 805 ? -2 : 7) });
    expect(frostDates(d, "S")).toEqual({ lastFrost: "09-05", firstFrost: "05-20" });
  });

  it("takes the median of the years, so one odd year does not move it", () => {
    // last frost April 1, April 10, April 20 in three years, and November 15 first frost each time
    const last: Record<number, [number, number]> = { 2020: [3, 1], 2021: [3, 10], 2022: [3, 20] };
    const d = series(2020, 2022, {
      tmin: (x) => {
        const [m, dd] = last[x.y];
        const k = x.m * 100 + x.d;
        return k <= m * 100 + dd || k >= 1015 ? -2 : 6;
      },
    });
    expect(frostDates(d, "N")).toEqual({ lastFrost: "04-10", firstFrost: "11-15" });
  });

  it("says there is none where it does not freeze, and where it freezes in fewer than half the years", () => {
    expect(frostDates(series(2015, 2024, { tmin: () => 5 }), "N")).toEqual({});
    expect(frostDates(series(2015, 2024, { tmin: () => 5 }), "S")).toEqual({});
    // a single frost in 2 of 10 years
    const rare = series(2015, 2024, { tmin: (x) => (x.doy === 10 && x.y < 2017 ? -1 : 5) });
    expect(frostDates(rare, "N")).toEqual({});
  });

  it("counts the frost-free days, even across New Year", () => {
    expect(frostFreeDays("04-10", "11-15")).toBe(219);
    expect(frostFreeDays("09-05", "05-20")).toBe(257);
    expect(frostFreeDays(undefined, "05-20")).toBeNull();
    expect(dayOfYear("02-30")).toBeNull();
    expect(dayOfYear("01-01")).toBe(0);
    expect(dayOfYear("12-31")).toBe(364);
    expect(frostWords("04-08")).toBe("April 8");
    expect(frostWords("nope")).toBe("");
  });
});

describe("wind", () => {
  it("names the eight points by degrees", () => {
    expect(compassOf(0)).toBe("N");
    expect(compassOf(22)).toBe("N");
    expect(compassOf(23)).toBe("NE");
    expect(compassOf(225)).toBe("SW");
    expect(compassOf(359)).toBe("N");
    expect(compassOf(-90)).toBe("W");
    expect(compassOf(450)).toBe("E");
  });

  it("finds where it comes from, weighting a day by how hard it blew", () => {
    // 200 calm days from the south, 100 gale days from the west: the gales count for more
    const d = series(2015, 2015, { dir: (x) => (x.doy < 200 ? 180 : 270), speed: (x) => (x.doy < 200 ? 5 : 30) });
    expect(prevailingWind(d)).toBe("W");
    const calm = series(2015, 2015, { dir: () => 90 });
    expect(prevailingWind(calm)).toBe("E");
    expect(prevailingWind(series(2015, 2015, { dir: () => null }))).toBeUndefined();
  });

  it("can look at the cold months alone", () => {
    const d = series(2015, 2015, { dir: (x) => (x.m < 3 || x.m > 8 ? 0 : 180) });
    expect(prevailingWind(d)).toBe("S");
    expect(prevailingWind(d, new Set([0, 1, 2, 9, 10, 11]))).toBe("N");
    expect(Array.from(coldHalf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("monthly normals", () => {
  it("averages rain per month and temperature per month over the years", () => {
    // 2 mm every day in January and 0 elsewhere; 10 degrees in July and 0 elsewhere
    const d = series(2015, 2024, { rain: (x) => (x.m === 0 ? 2 : 0), tmean: (x) => (x.m === 6 ? 10 : 0) });
    const n = monthlyNormals(d)!;
    expect(n.rainMm[0]).toBe(62);
    expect(n.rainMm[1]).toBe(0);
    expect(n.tempC[6]).toBe(10);
    expect(n.tempC[0]).toBe(0);
    expect(n.rainMm).toHaveLength(12);
  });

  it("scales a month with a few missing days, and drops one with too many", () => {
    const some = series(2015, 2024, { rain: (x) => (x.m === 2 && x.d <= 3 ? null : 1) });
    expect(monthlyNormals(some)!.rainMm[2]).toBe(31);
    const gone = series(2015, 2024, { rain: (x) => (x.m === 2 ? null : 1) });
    expect(monthlyNormals(gone)).toBeNull();
  });
});

describe("Koppen", () => {
  const cases: { name: string; temp: number[]; rain: number[]; hemi?: "N" | "S"; want: string }[] = [
    { name: "Paris", temp: [4.5, 6, 8.1, 10.9, 14.7, 19, 20.6, 20.4, 17.1, 13.1, 8.1, 5.9], rain: [79, 56, 73, 50, 75, 73, 60, 61, 66, 74, 69, 80], want: "Cfb" },
    { name: "Manaus", temp: [26.8, 26.6, 26.7, 26.6, 26.7, 26.7, 27.4, 28.4, 28.8, 28.5, 27.8, 26.8], rain: [208, 242, 273, 235, 201, 122, 49, 49, 71, 96, 148, 269], want: "Am" },
    { name: "Fairbanks", temp: [-17.7, -14.8, -9.1, 0, 9.8, 16.3, 17.4, 13.7, 7.8, -0.8, -11.4, -17.1], rain: [17, 20, 15, 20, 35, 55, 82, 94, 51, 39, 23, 30], want: "Dfc" },
    { name: "rain forest", temp: Array(12).fill(26), rain: Array(12).fill(200), want: "Af" },
    { name: "savanna", temp: Array(12).fill(26), rain: [210, 190, 170, 90, 40, 10, 10, 25, 60, 120, 170, 200], want: "Aw" },
    { name: "Rome", temp: [8, 9, 11, 14, 18, 22, 25, 25, 21, 17, 12, 9], rain: [70, 70, 60, 60, 45, 25, 15, 25, 70, 100, 110, 90], want: "Csa" },
    { name: "Perth, south", temp: [24, 24, 22, 19, 16, 14, 13, 13, 15, 17, 20, 22], rain: [8, 10, 20, 40, 110, 170, 160, 125, 80, 55, 20, 13], hemi: "S", want: "Csa" },
    { name: "Houston", temp: [11, 13, 16, 20, 24, 27, 29, 29, 26, 21, 16, 12], rain: [90, 80, 90, 90, 130, 150, 100, 100, 110, 110, 100, 90], want: "Cfa" },
    { name: "Hong Kong", temp: [16, 16, 19, 23, 26, 28, 29, 29, 28, 25, 21, 17], rain: [33, 30, 75, 130, 300, 490, 380, 430, 300, 100, 40, 25], want: "Cwa" },
    { name: "Moscow", temp: [-6.5, -6, -1, 6.5, 13, 17, 19, 17, 11.5, 5.5, -0.5, -5], rain: [50, 40, 36, 38, 52, 80, 85, 80, 70, 68, 56, 50], want: "Dfb" },
    { name: "Seoul", temp: [-2, 1, 6, 12, 18, 22, 25, 26, 21, 14, 6, 0], rain: [20, 25, 45, 65, 105, 135, 390, 365, 170, 50, 45, 25], want: "Dwa" },
    { name: "Phoenix", temp: [12, 14, 17, 21, 26, 31, 34, 33, 30, 23, 16, 11], rain: [20, 20, 20, 8, 3, 2, 25, 30, 20, 15, 15, 20], want: "BWh" },
    { name: "Denver", temp: [0, 1, 5, 9, 14, 20, 24, 23, 18, 11, 4, 0], rain: [10, 12, 30, 45, 60, 45, 45, 38, 28, 25, 18, 12], want: "BSk" },
    { name: "tundra", temp: [-20, -20, -15, -8, -2, 4, 8, 6, 1, -6, -14, -19], rain: Array(12).fill(20), want: "ET" },
    { name: "ice cap", temp: [-30, -32, -34, -36, -38, -40, -41, -40, -38, -35, -32, -30], rain: Array(12).fill(5), want: "EF" },
    { name: "very cold continental", temp: [-45, -40, -28, -10, 4, 13, 16, 11, 3, -12, -33, -43], rain: [3, 2, 2, 8, 18, 35, 45, 40, 22, 8, 5, 4], want: "Dwd" },
    { name: "highland", temp: [2, 3, 4, 6, 8, 10, 11, 11, 9, 7, 4, 2], rain: Array(12).fill(100), want: "Cfc" },
  ];
  for (const c of cases) {
    it(`reads ${c.name} as ${c.want}`, () => {
      expect(koppen(c.rain, c.temp, c.hemi ?? "N")).toBe(c.want);
    });
  }
  it("reads the seasons the other way up in the south", () => {
    // the same numbers: dry months in the northern summer are a dry summer in the north, a dry winter in the south
    const temp = [8, 9, 11, 14, 18, 22, 25, 25, 21, 17, 12, 9];
    const rain = [70, 70, 60, 60, 45, 25, 15, 25, 70, 100, 110, 90];
    expect(koppen(rain, temp, "N")).toBe("Csa");
    expect(koppen(rain, temp, "S")).not.toBe("Csa");
  });
});

describe("our six climates", () => {
  const cases: [string, number | undefined, Climate][] = [
    ["Af", 13, "tropical"],
    ["Am", 12, "tropical"],
    ["Aw", 13, "tropical"],
    ["BWh", 10, "arid"],
    ["BSk", 6, "arid"],
    ["Csa", 9, "mediterranean"],
    ["Csb", 8, "mediterranean"],
    ["Cfa", 8, "subtropical"],
    ["Cwa", 10, "subtropical"],
    ["Cfb", 9, "temperate"],
    ["Cwb", 10, "temperate"],
    ["Cfc", 8, "temperate"],
    ["Dfa", 6, "temperate"],
    ["Dfb", 5, "temperate"],
    ["Dfb", 4, "cold"],
    ["Dfb", undefined, "temperate"],
    ["Dwa", 3, "cold"],
    ["Dfc", 6, "cold"],
    ["Dfd", 2, "cold"],
    ["Dwc", 5, "cold"],
    ["Dwd", 2, "cold"],
    ["ET", 1, "cold"],
    ["EF", 1, "cold"],
  ];
  for (const [k, zone, want] of cases) {
    it(`${k}${zone ? ` in zone ${zone}` : ""} is ${want}`, () => expect(ourClimate(k, zone)).toBe(want));
  }
});

describe("everything together", () => {
  it("works out a cold northern place", () => {
    const d = series(2015, 2024, {
      tmean: (x) => (x.m < 3 || x.m >= 9 ? -8 : 14),
      tmin: (x) => (x.m < 3 || x.m >= 9 ? -22 : 2),
      rain: () => 1.5,
      dir: (x) => (x.m < 3 || x.m >= 9 ? 315 : 225),
      speed: () => 15,
    });
    const f = climateFacts(d, 60.2)!;
    // -22 C is zone 6: from -23.3 to -17.8
    expect(f.zone).toBe(6);
    expect(f.rainMm).toHaveLength(12);
    expect(f.tempC).toHaveLength(12);
    expect(f.lastFrost).toBeTruthy();
    expect(f.firstFrost).toBeTruthy();
    expect(f.windFrom).toBeTruthy();
    expect(f.winterWindFrom).toBe("NW");
    expect(f.koppen).toMatch(/^[ABCDE]/);
    expect(f.climate).toBeTypeOf("string");
  });

  it("leaves out the winter wind when it is the same as the year's", () => {
    const f = climateFacts(series(2015, 2024), 10)!;
    expect(f.windFrom).toBe("W");
    expect(f.winterWindFrom).toBeUndefined();
  });

  it("gives no frost dates and a warm zone where it never freezes", () => {
    const f = climateFacts(series(2015, 2024, { tmean: () => 26, tmin: () => 21, rain: () => 6 }), -3.1)!;
    expect(f.zone).toBe(13);
    expect(f.lastFrost).toBeUndefined();
    expect(f.firstFrost).toBeUndefined();
    expect(f.climate).toBe("tropical");
  });

  it("gives nothing when there is too little data", () => {
    expect(climateFacts(series(2020, 2020, { tmean: () => null }), 10)).toBeNull();
  });

  it("names every source in the credit line", () => {
    const both = placeCredit({ weather: true, ecoregion: true });
    expect(both).toContain("Open-Meteo");
    expect(both).toContain("ERA5");
    expect(both).toContain("RESOLVE Ecoregions 2017");
    expect(both.match(/CC BY 4\.0/g)).toHaveLength(2);
    expect(placeCredit({ weather: true, ecoregion: false })).not.toContain("RESOLVE");
  });
});

describe("reading a pin from what a person pastes", () => {
  const ok = (s: string, lat: number, lon: number) => expect(parsePin(s), s).toEqual({ ok: true, lat, lon });
  it("reads two numbers, in the usual ways", () => {
    ok("12.34, -56.78", 12.34, -56.78);
    ok("12.34 -56.78", 12.34, -56.78);
    ok("12.34,-56.78", 12.34, -56.78);
    ok("  -33.9;151.2 ", -33.9, 151.2);
    ok("(48.8566, 2.3522)", 48.8566, 2.3522);
    ok("48 2", 48, 2);
    ok("12.34 N, 56.78 W", 12.34, -56.78);
    ok("33.9° S 151.2° E", -33.9, 151.2);
  });
  it("reads Google Maps links", () => {
    ok("https://www.google.com/maps/@12.34,-56.78,15z", 12.34, -56.78);
    ok("https://www.google.com/maps/place/Some+Farm/@12.34,-56.78,17z/data=!3m1!4b1", 12.34, -56.78);
    // the place's own pin beats the middle of the view
    ok("https://www.google.com/maps/place/X/@12.0,-56.0,15z/data=!3d12.345!4d-56.789", 12.345, -56.789);
    ok("https://www.google.com/maps?q=12.34,-56.78", 12.34, -56.78);
    ok("https://maps.google.com/?ll=12.34,-56.78&z=10", 12.34, -56.78);
    ok("https://www.google.com/maps/search/?api=1&query=12.34%2C-56.78", 12.34, -56.78);
    ok("www.google.com/maps/@-33.9,151.2,12z", -33.9, 151.2);
  });
  it("reads OpenStreetMap links", () => {
    ok("https://www.openstreetmap.org/#map=15/12.34/-56.78", 12.34, -56.78);
    ok("https://www.openstreetmap.org/?mlat=12.34&mlon=-56.78#map=16/12.3/-56.7", 12.34, -56.78);
    ok("https://openstreetmap.org/?lat=12.34&lon=-56.78&zoom=12", 12.34, -56.78);
    ok("https://osm.org/#map=3/-10.50/120.25", -10.5, 120.25);
  });
  it("reads an Apple Maps link", () => {
    ok("https://maps.apple.com/?ll=12.34,-56.78&q=Farm", 12.34, -56.78);
  });
  it("says why when it cannot", () => {
    const why = (s: string) => {
      const r = parsePin(s);
      return r.ok ? "ok" : r.why;
    };
    expect(why("")).toBe("empty");
    expect(why("   ")).toBe("empty");
    expect(why("hello")).toBe("bad");
    expect(why("12.34")).toBe("bad");
    expect(why("1,2,3")).toBe("bad");
    expect(why("91, 0")).toBe("range");
    expect(why("0, 181")).toBe("range");
    expect(why("N 12.34")).toBe("bad");
    expect(why("https://maps.app.goo.gl/AbC123")).toBe("short");
    expect(why("https://goo.gl/maps/AbC")).toBe("short");
    expect(why("https://www.google.com/maps/place/Paris")).toBe("bad");
    expect(why("https://evil.example/?q=12.34,-56.78")).toBe("bad");
    expect(why("javascript:alert(1)")).toBe("bad");
    expect(why("ftp://www.google.com/maps/@1,2,3z")).toBe("bad");
    expect(why("https://www.openstreetmap.org/node/12345")).toBe("bad");
    expect(why("x".repeat(3000))).toBe("bad");
  });
});

/* ---------------- the ecoregion grid ---------------- */

/** "ECO1", width, height, then runs of (id, length) */
function grid(w: number, h: number, runs: [number, number][]): Uint8Array {
  const b: number[] = [0x45, 0x43, 0x4f, 0x31, w & 255, w >> 8, h & 255, h >> 8];
  const varint = (v: number) => {
    while (v >= 128) {
      b.push((v & 127) | 128);
      v = Math.floor(v / 128);
    }
    b.push(v);
  };
  for (const [id, n] of runs) {
    varint(id);
    varint(n);
  }
  return new Uint8Array(b);
}

describe("the ecoregion grid", () => {
  // 8 by 4 cells of 45 degrees: row 0 is 90 to 45 north
  const bytes = grid(8, 4, [
    [0, 8], // row 0: nothing
    [0, 2], [1, 3], [0, 3], // row 1: ecoregion 1 in columns 2 to 4
    [300, 1], [0, 7], // row 2: a big id in column 0
    [2, 8], // row 3: ecoregion 2 all along
  ]);
  const g = decodeEcoGrid(bytes)!;

  it("reads the runs into cells", () => {
    expect(g.w).toBe(8);
    expect(g.h).toBe(4);
    expect(g.cell).toBe(45);
    expect(g.ids[8 + 2]).toBe(1);
    expect(g.ids[8 + 4]).toBe(1);
    expect(g.ids[8 + 5]).toBe(0);
    expect(g.ids[16]).toBe(300);
  });

  it("finds the cell a spot is in", () => {
    // column 3 covers -45 to 0 east, row 1 covers 45 to 0 north
    expect(ecoAt(g, 20, -20)).toBe(1);
    expect(ecoAt(g, -60, 100)).toBe(2);
    expect(ecoAt(g, -10, -170)).toBe(300);
    // the very edges stay on the grid
    expect(ecoAt(g, -90, 180)).toBe(2);
    expect(ecoAt(g, -90, -180)).toBe(2);
  });

  it("lets a shore spot take the nearest land cell one step away, and open sea take none", () => {
    // row 1, column 5 is empty: its neighbor in column 4 is ecoregion 1
    expect(ecoAt(g, 20, 50)).toBe(1);
    // row 0 is empty and so are its neighbors in row 1 at the far east: nothing
    expect(ecoAt(g, 80, 170)).toBe(0);
    // across the date line the grid wraps around
    expect(ecoAt(g, -10, -179)).toBe(300);
  });

  it("looks the names up", () => {
    const t = { biomes: ["Tundra", "Deserts"], regions: [["Arctic desert", 0], ["Dry place", 1]] as [string, number][] };
    expect(ecoNames(t, 1)).toEqual({ ecoregion: "Arctic desert", biome: "Tundra" });
    expect(ecoNames(t, 2)).toEqual({ ecoregion: "Dry place", biome: "Deserts" });
    expect(ecoNames(t, 0)).toBeNull();
    expect(ecoNames(t, 3)).toBeNull();
    expect(ecoNames({ biomes: [], regions: [["Odd", 4]] }, 1)).toEqual({ ecoregion: "Odd" });
  });

  it("refuses a file that does not add up", () => {
    expect(decodeEcoGrid(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(decodeEcoGrid(grid(8, 4, [[1, 31]]))).toBeNull(); // one cell short
    expect(decodeEcoGrid(grid(8, 4, [[1, 33]]))).toBeNull(); // one cell over
    expect(decodeEcoGrid(grid(8, 4, [[1, 0], [1, 32]]))).toBeNull(); // an empty run
    expect(decodeEcoGrid(grid(8, 4, [[70000, 32]]))).toBeNull(); // an id that does not fit
    expect(decodeEcoGrid(new Uint8Array([0x58, 0x43, 0x4f, 0x31, 8, 0, 4, 0, 0, 32]))).toBeNull(); // wrong name
    expect(decodeEcoGrid(new Uint8Array([0x45, 0x43, 0x4f, 0x31, 255, 255, 255, 255, 0, 1]))).toBeNull(); // absurd size
    const cut = grid(8, 4, [[1, 32]]);
    expect(decodeEcoGrid(cut.slice(0, cut.length - 1))).toBeNull(); // cut short
  });
});

describe("the committed ecoregion files", () => {
  const dir = path.resolve(import.meta.dirname, "data");
  it("are small", () => {
    const total = statSync(path.join(dir, "ecoregions.bin")).size + statSync(path.join(dir, "ecoregions.json")).size;
    expect(total).toBeLessThan(700_000);
  });
  it("name the ecoregion of places we know", async () => {
    const eco = (await loadEcoData())!;
    expect(eco).toBeTruthy();
    expect(eco.grid.w).toBe(1440);
    expect(eco.grid.h).toBe(720);
    const at = (lat: number, lon: number) => ecoNames(eco.table, ecoAt(eco.grid, lat, lon));
    expect(at(48.9, 2.4)?.ecoregion).toBe("European Atlantic mixed forests");
    expect(at(-3.1, -60)?.biome).toBe("Tropical & Subtropical Moist Broadleaf Forests");
    expect(at(64.8, -147.7)?.biome).toBe("Boreal Forests/Taiga");
    expect(at(23.5, 10)?.biome).toBe("Deserts & Xeric Shrublands");
    expect(at(-33.9, 151.2)?.ecoregion).toMatch(/Sydney|Eastern Australian|Temperate/i);
    // the middle of the Pacific has none
    expect(at(0, -150)).toBeNull();
  });
  it("is not found when the folder is wrong", async () => {
    expect(await loadEcoData([path.join(dir, "nowhere")])).toBeNull();
  });
});

/* ---------------- the polite client ---------------- */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** ten made-up years: cold winters, wet summers, wind from the northwest */
function archiveBody(lat = 48.9) {
  const d = series(2016, 2025, {
    tmean: (x) => 10 + 12 * Math.sin(((x.doy - 100) / 365) * 2 * Math.PI) * (lat < 0 ? -1 : 1),
    tmin: (x) => 4 + 12 * Math.sin(((x.doy - 100) / 365) * 2 * Math.PI) * (lat < 0 ? -1 : 1) - 5,
    rain: (x) => (x.m >= 4 && x.m <= 8 ? 3 : 1),
    dir: () => 315,
  });
  return {
    daily: {
      time: d.time,
      temperature_2m_mean: d.tmean,
      temperature_2m_min: d.tmin,
      precipitation_sum: d.rain,
      wind_direction_10m_dominant: d.windDir,
      wind_speed_10m_max: d.windMax,
    },
  };
}

interface Call {
  url: string;
}

/** a fake Open-Meteo: records the calls, tracks how many were out at once for each host */
function fakeMeteo(over: { archive?: (n: number) => Response | Promise<Response>; elevation?: () => Response | Promise<Response>; delayMs?: number } = {}) {
  const calls: Call[] = [];
  const out = new Map<string, number>();
  const peak = new Map<string, number>();
  let archives = 0;
  const fn = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url });
    const host = new URL(url).host;
    out.set(host, (out.get(host) ?? 0) + 1);
    peak.set(host, Math.max(peak.get(host) ?? 0, out.get(host) ?? 0));
    try {
      if (over.delayMs) {
        await new Promise<void>((go, stop) => {
          const t = setTimeout(go, over.delayMs);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(t);
            stop(new Error("aborted"));
          });
        });
      }
      if (host.startsWith("archive-api")) {
        archives++;
        return over.archive ? await over.archive(archives) : json(archiveBody(Number(new URL(url).searchParams.get("latitude"))));
      }
      if (over.elevation) return await over.elevation();
      // the lie of the land: a plane that falls toward the south east, 6 in 100 (0.0424 each way), with the pin at 56
      const q = new URL(url).searchParams;
      const las = (q.get("latitude") ?? "").split(",").map(Number);
      const los = (q.get("longitude") ?? "").split(",").map(Number);
      const la0 = las[(las.length - 1) / 2];
      const lo0 = los[(los.length - 1) / 2];
      return json({ elevation: las.map((la, i) => Math.round((56 + (la - la0) * 111320 * 0.0424 - (los[i] - lo0) * 111320 * Math.cos((la0 * Math.PI) / 180) * 0.0424) * 10) / 10) });
    } finally {
      out.set(host, (out.get(host) ?? 1) - 1);
    }
  }) as unknown as typeof fetch;
  return { fn, calls, peak, archives: () => archives };
}

const smallEco: EcoData = {
  grid: decodeEcoGrid(grid(8, 4, [[1, 32]]))!,
  table: { biomes: ["Temperate Broadleaf & Mixed Forests"], regions: [["Test woods", 0]] },
};

const T0 = Date.parse("2026-11-25T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

describe("the place client", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks for ten full years at the rounded pin, and answers the facts with a credit", async () => {
    const m = fakeMeteo();
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: smallEco });
    const f = (await p.lookup(48.8566, 2.3522))!;
    expect(f.lat).toBe(48.9);
    expect(f.lon).toBe(2.4);
    expect(f.ecoregion).toBe("Test woods");
    expect(f.biome).toBe("Temperate Broadleaf & Mixed Forests");
    expect(f.koppen).toMatch(/^[ABCDE]/);
    expect(f.zone).toBeGreaterThan(0);
    expect(f.rainMm).toHaveLength(12);
    expect(f.tempC).toHaveLength(12);
    expect(f.windFrom).toBe("NW");
    expect(f.elevationM).toBe(56);
    expect(f.at).toBe("2026-11-25T10:00:00.000Z");
    expect(f.credit).toContain("Open-Meteo");
    expect(f.credit).toContain("RESOLVE Ecoregions 2017");

    const archive = m.calls.find((c) => c.url.includes("archive-api.open-meteo.com"))!;
    const q = new URL(archive.url).searchParams;
    expect(q.get("latitude")).toBe("48.9");
    expect(q.get("longitude")).toBe("2.4");
    expect(q.get("start_date")).toBe("2016-01-01");
    expect(q.get("end_date")).toBe("2025-12-31");
    expect(q.get("daily")).toBe("temperature_2m_mean,temperature_2m_min,precipitation_sum,wind_direction_10m_dominant,wind_speed_10m_max");
    // the exact numbers never go out
    for (const c of m.calls) expect(c.url).not.toMatch(/48\.85|2\.35/);
    expect(m.calls).toHaveLength(2);
  });

  it("leaves the ecoregion out, and the credit for it, when it has none", async () => {
    const f = (await createPlace({ fetch: fakeMeteo().fn, now: () => T0, eco: null }).lookup(48.9, 2.4))!;
    expect(f.ecoregion).toBeUndefined();
    expect(f.biome).toBeUndefined();
    expect(f.credit).not.toContain("RESOLVE");
    expect(f.credit).toContain("Open-Meteo");
  });

  it("leaves the elevation out when that call fails", async () => {
    const m = fakeMeteo({ elevation: () => json({ reason: "no" }, 400) });
    const f = (await createPlace({ fetch: m.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(48.9, 2.4))!;
    expect(f).toBeTruthy();
    expect(f.elevationM).toBeUndefined();
  });

  it("keeps an answer for 30 days per rounded pin", async () => {
    let t = T0;
    const m = fakeMeteo();
    const p = createPlace({ fetch: m.fn, now: () => t, eco: null });
    await p.lookup(48.86, 2.35);
    await p.lookup(48.9, 2.4);
    await p.lookup(48.94, 2.44); // rounds to the same pin
    expect(m.calls).toHaveLength(2);
    await p.lookup(48.7, 2.4); // a different pin
    expect(m.calls).toHaveLength(4);
    t += 29 * DAY;
    await p.lookup(48.9, 2.4);
    expect(m.calls).toHaveLength(4);
    t += 2 * DAY;
    await p.lookup(48.9, 2.4);
    expect(m.calls).toHaveLength(6);
  });

  it("hands each caller its own copy", async () => {
    const p = createPlace({ fetch: fakeMeteo().fn, now: () => T0, eco: null });
    const a = (await p.lookup(48.9, 2.4))!;
    a.rainMm!.fill(0);
    a.credit = "changed";
    const b = (await p.lookup(48.9, 2.4))!;
    expect(b.credit).not.toBe("changed");
    expect(b.rainMm!.some((x) => x > 0)).toBe(true);
  });

  it("shares one lookup between callers who ask for the same pin at the same moment", async () => {
    const m = fakeMeteo({ delayMs: 10 });
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null });
    const [a, b] = await Promise.all([p.lookup(48.9, 2.4), p.lookup(48.92, 2.41)]);
    expect(a).toEqual(b);
    expect(m.calls).toHaveLength(2);
  });

  it("is offline, never an error, when Open-Meteo cannot be reached", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = fakeMeteo({
      archive: () => {
        throw new Error("network down");
      },
    });
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null, retryDelayMs: 0 });
    expect(await p.lookup(48.9, 2.4)).toBeNull();
    // one retry, no more: two tries at the archive, and the elevation call
    expect(m.archives()).toBe(2);
    // the log says it did not answer and does not say where
    for (const call of warn.mock.calls) expect(String(call.join(" "))).not.toMatch(/48|2\.4|latitude/);
    expect(warn).toHaveBeenCalled();
  });

  it("tries again once after a server error or a slow-down, then takes the answer", async () => {
    const m = fakeMeteo({ archive: (n) => (n === 1 ? new Response("busy", { status: 503 }) : json(archiveBody())) });
    expect(await createPlace({ fetch: m.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(48.9, 2.4)).toBeTruthy();
    expect(m.archives()).toBe(2);
    const m2 = fakeMeteo({ archive: (n) => (n === 1 ? new Response("slow", { status: 429 }) : json(archiveBody())) });
    expect(await createPlace({ fetch: m2.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(48.9, 2.4)).toBeTruthy();
    // a plain refusal is not tried again
    const m3 = fakeMeteo({ archive: () => new Response("no", { status: 400 }) });
    expect(await createPlace({ fetch: m3.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(48.9, 2.4)).toBeNull();
    expect(m3.archives()).toBe(1);
  });

  it("gives up after its timeout and does not try a slow answer twice", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = fakeMeteo({ delayMs: 500 });
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null, timeoutMs: 20, retryDelayMs: 0 });
    expect(await p.lookup(48.9, 2.4)).toBeNull();
    expect(m.calls).toHaveLength(2); // the archive and the elevation, once each
  });

  it("does not accept an answer that is not ten years of the right series", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const short = fakeMeteo({ archive: () => json({ daily: { time: ["2020-01-01"], temperature_2m_mean: [1] } }) });
    expect(await createPlace({ fetch: short.fn, now: () => T0, eco: null }).lookup(48.9, 2.4)).toBeNull();
    const junk = fakeMeteo({ archive: () => new Response("<html>", { status: 200 }) });
    expect(await createPlace({ fetch: junk.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(48.9, 2.4)).toBeNull();
    expect(dailyFrom(null)).toBeNull();
    expect(dailyFrom({ daily: { time: [1] } })).toBeNull();
  });

  it("has at most 2 requests in flight to any one host", async () => {
    const m = fakeMeteo({ delayMs: 15 });
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null });
    const pins: [number, number][] = [[10, 10], [11, 11], [12, 12], [13, 13], [14, 14], [15, 15]];
    const all = await Promise.all(pins.map(([a, b]) => p.lookup(a, b)));
    expect(all.every(Boolean)).toBe(true);
    expect(m.calls).toHaveLength(12);
    for (const [host, n] of Array.from(m.peak)) expect(n, host).toBeLessThanOrEqual(2);
    expect(m.peak.get("archive-api.open-meteo.com")).toBe(2);
  });

  it("reads the southern hemisphere's seasons", async () => {
    const f = (await createPlace({ fetch: fakeMeteo().fn, now: () => T0, eco: null }).lookup(-33.9, 151.2))!;
    expect(f.lat).toBe(-33.9);
    expect(f.tempC![0]).toBeGreaterThan(f.tempC![6]);
  });

  it("refuses a pin that is not on the earth", async () => {
    const m = fakeMeteo();
    expect(await createPlace({ fetch: m.fn, eco: null }).lookup(95, 0)).toBeNull();
    expect(m.calls).toHaveLength(0);
  });
});

/* ---------------- the lie of the land ---------------- */

/** heights on the 5 by 5 grid (row 0 is the north edge) for a plane: east and north are the rise per meter toward each */
function plane(east: number, north: number, base = 100, n = GRID_N, step = GRID_STEP_M): number[] {
  const mid = (n - 1) / 2;
  return Array.from({ length: n * n }, (_, i) => base + east * ((i % n) - mid) * step + north * (mid - Math.floor(i / n)) * step);
}

describe("the lie of the land", () => {
  it("asks about a 5 by 5 grid, 90 meters apart, around the rounded pin", () => {
    const pts = elevationPoints(48.9, 2.4);
    expect(pts).toHaveLength(25);
    expect(pts[12]).toEqual({ lat: 48.9, lon: 2.4 }); // the middle is the pin
    expect(pts[0].lat).toBeGreaterThan(pts[24].lat); // row 0 is the north
    expect(pts[0].lon).toBeLessThan(pts[24].lon);
    expect((pts[0].lat - pts[20].lat) * 111320).toBeCloseTo(4 * GRID_STEP_M, -1);
    // a degree of longitude is shorter in the north
    expect((pts[4].lon - pts[0].lon) * 111320 * Math.cos((48.9 * Math.PI) / 180)).toBeCloseTo(4 * GRID_STEP_M, -1);
  });

  it("calls flat ground flat and gives it no direction", () => {
    expect(fitSlope(plane(0, 0))).toEqual({ slopePct: 0 });
    expect(fitSlope(plane(0.01, 0.005))).toEqual({ slopePct: 1 });
    expect(fitSlope(plane(0.0199, 0))!.slopeFaces).toBeUndefined();
  });

  it("reads the compass way the ground falls, in all eight directions", () => {
    const D = 0.04 / Math.SQRT2;
    // the rise per meter toward the east and the north; the ground falls toward the lower side
    const cases: [Compass, number, number][] = [
      ["N", 0, -0.04],
      ["NE", -D, -D],
      ["E", -0.04, 0],
      ["SE", -D, D],
      ["S", 0, 0.04],
      ["SW", D, D],
      ["W", 0.04, 0],
      ["NW", D, -D],
    ];
    for (const [way, east, north] of cases) {
      const s = fitSlope(plane(east, north))!;
      expect(s.slopeFaces, way).toBe(way);
      expect(s.slopePct, way).toBe(4);
    }
  });

  it("measures a steep slope", () => {
    expect(fitSlope(plane(0.3, 0))).toEqual({ slopePct: 30, slopeFaces: "W" });
    expect(fitSlope(plane(0.3, 0.4))).toEqual({ slopePct: 50, slopeFaces: "SW" });
  });

  it("is not thrown by a little noise, a missing height or a different base height", () => {
    const noisy = plane(0, -0.06, 800).map((z, i) => z + (i % 2 ? 0.4 : -0.4));
    expect(fitSlope(noisy)).toMatchObject({ slopePct: 6, slopeFaces: "N" });
    const gaps: (number | null)[] = plane(-0.06, 0);
    gaps[3] = null;
    gaps[17] = null;
    expect(fitSlope(gaps)).toEqual({ slopePct: 6, slopeFaces: "E" });
  });

  it("gives nothing when too few heights are there to fit a plane", () => {
    const few: (number | null)[] = plane(0.05, 0);
    for (let i = 0; i < 12; i++) few[i] = null;
    expect(fitSlope(few)).toBeNull();
    expect(fitSlope([1, 2, 3])).toBeNull();
  });

  it("reads the elevation answer and drops wild heights", () => {
    expect(heightsFrom({ elevation: plane(0, 0) })).toHaveLength(25);
    expect(heightsFrom({ elevation: [1, 2] })).toBeNull();
    expect(heightsFrom(null)).toBeNull();
    const odd = heightsFrom({ elevation: [...plane(0, 0).slice(0, 24), -9999] })!;
    expect(odd[24]).toBeNull();
  });

  it("says it in plain words, with the honest caution", () => {
    expect(slopeWords(6, "SE")).toBe("The ground falls gently to the southeast, about 6 in 100.");
    expect(slopeWords(12, "N")).toContain("moderately");
    expect(slopeWords(20, "W")).toContain("steeply");
    expect(slopeWords(40, "W")).toContain("very steeply");
    expect(slopeWords(1, undefined)).toBe("The ground around here is close to flat.");
    expect(slopeWords(undefined, undefined)).toBe("");
    expect(SLOPE_CAUTION).toMatch(/first look/);
    expect(SLOPE_CAUTION).toMatch(/never a survey/);
    expect(`${slopeWords(6, "SE")} ${SLOPE_CAUTION}`).not.toMatch(/[–—]/);
  });

  it("credits the height data", () => {
    expect(placeCredit({ weather: true, ecoregion: false })).toMatch(/heights.*Copernicus DEM/);
  });
});

const EXACT = { lat: 48.8566, lon: 2.3522 };
const DIGITS = /48\.85|2\.352|2\.35\b/;
const isGrid = (url: string) => url.includes("/v1/elevation") && (new URL(url).searchParams.get("latitude") ?? "").split(",").length === 25;

describe("the place client reads the slope only at an exact spot, by request", () => {
  afterEach(() => vi.restoreAllMocks());

  it("without an exact spot asks no elevation grid, and has no slope (the pin's own height stays)", async () => {
    const m = fakeMeteo();
    const f = (await createPlace({ fetch: m.fn, now: () => T0, eco: null }).lookup(EXACT.lat, EXACT.lon))!;
    expect(f.slopePct).toBeUndefined();
    expect(f.slopeFaces).toBeUndefined();
    expect(f.elevationM).toBe(56);
    expect(m.calls).toHaveLength(2);
    expect(m.calls.some((c) => isGrid(c.url))).toBe(false);
  });

  it("with an exact spot centers one 5 by 5 grid on it and reads the slope", async () => {
    const m = fakeMeteo();
    const f = (await createPlace({ fetch: m.fn, now: () => T0, eco: null }).lookup(EXACT.lat, EXACT.lon, EXACT))!;
    expect(f.slopePct).toBe(6);
    expect(f.slopeFaces).toBe("SE");
    expect(f.lat).toBe(48.9);
    expect(f.lon).toBe(2.4);
    const grids = m.calls.filter((c) => isGrid(c.url));
    expect(grids).toHaveLength(1);
    const q = new URL(grids[0].url).searchParams;
    expect(Number(q.get("latitude")!.split(",")[12])).toBeCloseTo(EXACT.lat, 4);
    expect(Number(q.get("longitude")!.split(",")[12])).toBeCloseTo(EXACT.lon, 4);
    // the weather and the pin's height still go out for the rounded pin only
    for (const c of m.calls.filter((c) => !isGrid(c.url))) expect(c.url).not.toMatch(DIGITS);
  });

  it("keeps nothing of the exact spot: the answer, a later lookup and the slope are not cached", async () => {
    const m = fakeMeteo();
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null });
    const a = (await p.lookup(EXACT.lat, EXACT.lon, EXACT))!;
    expect(JSON.stringify(a)).not.toMatch(DIGITS);
    // the weather is cached by the rounded pin, the slope is read again each time and never kept
    expect(m.calls).toHaveLength(3);
    const again = (await p.lookup(EXACT.lat, EXACT.lon, EXACT))!;
    expect(again.slopeFaces).toBe("SE");
    expect(m.calls).toHaveLength(4);
    const plain = (await p.lookup(EXACT.lat, EXACT.lon))!;
    expect(plain.slopePct).toBeUndefined();
    expect(plain.slopeFaces).toBeUndefined();
    expect(m.calls).toHaveLength(4);
    expect(JSON.stringify(plain)).not.toMatch(DIGITS);
  });

  it("ignores an exact spot that is not near the pin, and one that is not a place", async () => {
    const m = fakeMeteo();
    const p = createPlace({ fetch: m.fn, now: () => T0, eco: null });
    expect((await p.lookup(48.9, 2.4, { lat: 49.5, lon: 2.4 }))!.slopePct).toBeUndefined();
    expect((await p.lookup(48.9, 2.4, { lat: Number.NaN, lon: 2.4 }))!.slopePct).toBeUndefined();
    expect(m.calls.some((c) => isGrid(c.url))).toBe(false);
  });

  it("answers with the weather alone when the grid cannot be read, and says nothing of the spot in a log", async () => {
    const logs: string[] = [];
    const spy = vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
    const m = fakeMeteo({ elevation: () => json({ reason: "no" }, 400) });
    const f = (await createPlace({ fetch: m.fn, now: () => T0, eco: null, retryDelayMs: 0 }).lookup(EXACT.lat, EXACT.lon, EXACT))!;
    expect(f.koppen).toBeTruthy();
    expect(f.slopePct).toBeUndefined();
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toMatch(/48\.|2\.3|latitude/);
    spy.mockRestore();
  });

  it("reads the southern hemisphere the same way", async () => {
    const f = (await createPlace({ fetch: fakeMeteo().fn, now: () => T0, eco: null }).lookup(-33.87, 151.21, { lat: -33.87, lon: 151.21 }))!;
    expect(f.slopeFaces).toBe("SE");
  });
});

/* ---------------- the route ---------------- */

const PARIS = { lat: 48.8566, lon: 2.3522 };

function fakeFacts(lat: number, lon: number, over: Partial<PlaceFacts> = {}): PlaceFacts {
  return {
    lat,
    lon,
    ecoregion: "European Atlantic mixed forests",
    biome: "Temperate Broadleaf & Mixed Forests",
    koppen: "Cfb",
    zone: 9,
    rainMm: [79, 56, 73, 50, 75, 73, 60, 61, 66, 74, 69, 80],
    tempC: [4.5, 6, 8.1, 10.9, 14.7, 19, 20.6, 20.4, 17.1, 13.1, 8.1, 5.9],
    lastFrost: "04-08",
    firstFrost: "11-20",
    windFrom: "SW",
    winterWindFrom: "N",
    elevationM: 56,
    credit: placeCredit({ weather: true, ecoregion: true }),
    at: "2026-11-25T10:00:00.000Z",
    ...over,
  };
}

describe("POST /api/w/place", () => {
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";
  let handle: WeddingHandle;
  const asked: [number, number][] = [];
  const exacts: ({ lat: number; lon: number } | undefined)[] = [];
  let offline = false;
  const place: PlaceClient = {
    async lookup(lat, lon, exact) {
      asked.push([lat, lon]);
      exacts.push(exact);
      return offline ? null : fakeFacts(lat, lon, exact ? { slopePct: 6, slopeFaces: "SE" } : {});
    },
  };
  let ipN = 0;

  beforeAll(async () => {
    const app = express();
    // as in the real server: one proxy in front, so the test browsers' addresses come from X-Forwarded-For
    app.set("trust proxy", 1);
    handle = registerWeddingRoutes(app, {
      store: memoryStore(),
      now: () => T0,
      place,
      limits: { create: 1000, steps: 100000, stepsPartner: 100000, stepsGuest: 100000, stepsAddr: 100000, place: 3 },
      mailer: async () => true,
    });
    server = app.listen(0);
    await new Promise<void>((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));
  afterEach(() => {
    offline = false;
    asked.length = 0;
    exacts.length = 0;
  });

  /** one browser with its own cookie and address */
  function browser() {
    const jar = new Map<string, string>();
    const ip = `10.7.0.${++ipN}`;
    const req = async (method: string, url: string, o: { body?: unknown; sid?: string | null; raw?: string; type?: string } = {}) => {
      const headers: Record<string, string> = { "x-forwarded-for": ip };
      if (o.sid) headers["x-wedding"] = o.sid;
      if (jar.size) headers.cookie = Array.from(jar).map(([k, v]) => `${k}=${v}`).join("; ");
      let body: string | undefined;
      if (o.raw !== undefined) {
        body = o.raw;
        headers["content-type"] = o.type ?? "application/json";
      } else if (o.body !== undefined) {
        body = JSON.stringify(o.body);
        headers["content-type"] = "application/json";
      }
      const res = await fetch(base + url, { method, headers, body });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
      }
      const text = await res.text();
      let parsed: any = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        /* plain */
      }
      return { status: res.status, body: parsed, text };
    };
    return { req };
  }

  async function design() {
    const a = browser();
    const made = await a.req("POST", "/api/w", {
      body: { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" }, email: `p${ipN}@example.com` },
    });
    return { a, sid: made.body.sid as string, wid: made.body.view.plan.id as string, links: made.body.links as { elder: string; invite?: string } };
  }
  const look = (w: { a: ReturnType<typeof browser>; sid: string }, body: unknown) => w.a.req("POST", "/api/w/place", { sid: w.sid, body });

  it("looks the place up from the rounded pin, stores the facts, and fills the land", async () => {
    const w = await design();
    const r = await look(w, PARIS);
    expect(r.status).toBe(200);
    // the lookup was asked for the rounded pin, never the exact one
    expect(asked).toEqual([[48.9, 2.4]]);
    const land = r.body.view.plan.land;
    expect(land.facts).toMatchObject({ lat: 48.9, lon: 2.4, koppen: "Cfb", zone: 9, ecoregion: "European Atlantic mixed forests", windFrom: "SW", winterWindFrom: "N" });
    expect(land.facts.credit).toContain("Open-Meteo");
    expect(land.climate).toBe("temperate");
    expect(land.zone).toBe(9);
    expect(land.hemisphere).toBe("N");
    expect(land.ecoregion).toBe("European Atlantic mixed forests");
    expect(land.windFrom).toBe("SW");
  });

  it("passes an exact spot on only when it is sent, and then never stores, answers, exports or logs it", async () => {
    const logs: string[] = [];
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))));
    try {
      const w = await design();
      const exact = { lat: 48.856614, lon: 2.352222 };
      const none = await look(w, exact);
      expect(none.status).toBe(200);
      expect(exacts).toEqual([undefined]); // a pin alone is not an exact spot
      expect(none.body.view.plan.land.facts.slopePct).toBeUndefined();
      expect(none.body.view.plan.land.slopeFaces).toBeUndefined();

      const r = await look(w, { ...exact, exact });
      expect(r.status).toBe(200);
      expect(exacts[1]).toEqual(exact);
      expect(asked).toEqual([[48.9, 2.4], [48.9, 2.4]]);
      expect(r.body.view.plan.land.facts).toMatchObject({ lat: 48.9, lon: 2.4, slopePct: 6, slopeFaces: "SE" });
      expect(r.body.view.plan.land.slopeFaces).toBe("SE");
      const everything = [r.text, JSON.stringify(await handle.repo.load(w.wid)), (await w.a.req("GET", "/api/w/export", { sid: w.sid })).text, (await w.a.req("GET", "/api/w/me", { sid: w.sid })).text];
      for (const t of everything) expect(t).not.toMatch(/48\.856|2\.352/);
      expect(logs.join("\n")).not.toMatch(/48\.856|2\.352/);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("refuses an exact spot that is far from the pin, or is not a place, as bad, and looks nothing up", async () => {
    const w = await design();
    for (const exact of [{ lat: 49.5, lon: 2.35 }, { lat: 48.85, lon: 3.1 }, { lat: "x", lon: 2.35 }, { lat: 91, lon: 2.35 }, "48.85,2.35", 7]) {
      const r = await look(w, { ...PARIS, exact });
      expect(r.status, JSON.stringify(exact)).toBe(400);
      expect(r.body).toEqual({ error: "bad" });
    }
    expect(asked).toEqual([]);
  });

  it("never stores, answers or logs the exact pin", async () => {
    const logs: string[] = [];
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))));
    try {
      const w = await design();
      const exact = { lat: 48.856614, lon: 2.352222 };
      const r = await look(w, exact);
      expect(r.status).toBe(200);
      // not in the answer
      expect(r.text).not.toMatch(/48\.8566|2\.3522|48\.856|2\.352/);
      // not in anything the server stored for this design
      const docs = await handle.repo.load(w.wid);
      expect(JSON.stringify(docs)).not.toMatch(/48\.8566|2\.3522|48\.856|2\.352/);
      expect(docs!.plan.land.facts).toMatchObject({ lat: 48.9, lon: 2.4 });
      // not in the export
      const ex = await w.a.req("GET", "/api/w/export", { sid: w.sid });
      expect(ex.text).not.toMatch(/48\.856|2\.352/);
      // not in a log line, and a failed lookup writes none with the pin either
      offline = true;
      await look(w, exact);
      expect(logs.join("\n")).not.toMatch(/48\.856|2\.352|48\.9|2\.4\b/);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("is for partners only, and for someone who has a session", async () => {
    const w = await design();
    // no header at all
    expect((await w.a.req("POST", "/api/w/place", { body: PARIS })).status).toBe(403);
    // a header that names no session
    const stranger = browser();
    expect((await stranger.req("POST", "/api/w/place", { sid: "AAAAAAAAAA", body: PARIS })).status).toBe(401);
    expect((await stranger.req("POST", "/api/w/place", { sid: "short", body: PARIS })).status).toBe(401);
    // an elder (another pair of eyes) cannot
    const elder = browser();
    const opened = await elder.req("POST", "/api/w/open", { body: { key: w.links.elder } });
    expect(opened.status).toBe(200);
    const denied = await elder.req("POST", "/api/w/place", { sid: opened.body.sid, body: PARIS });
    expect(denied.status).toBe(403);
    expect(denied.body).toEqual({ error: "not-allowed" });
    expect(asked).toEqual([]);
    // the second partner can
    const b = browser();
    const joined = await b.req("POST", "/api/w/open", { body: { key: w.links.invite } });
    expect((await b.req("POST", "/api/w/place", { sid: joined.body.sid, body: PARIS })).status).toBe(200);
  });

  it("refuses a pin that is not on the earth, and anything that is not JSON", async () => {
    const w = await design();
    const bad = [
      {},
      { lat: 91, lon: 0 },
      { lat: -90.01, lon: 0 },
      { lat: 0, lon: 180.5 },
      { lat: 0, lon: -181 },
      { lat: "48.9", lon: "2.4" },
      { lat: null, lon: 2 },
      { lat: 48.9 },
      { forget: "yes" },
    ];
    for (const body of bad) {
      const r = await look(w, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body).toEqual({ error: "bad" });
    }
    expect((await w.a.req("POST", "/api/w/place", { sid: w.sid, raw: "lat=1&lon=2", type: "application/x-www-form-urlencoded" })).status).toBe(400);
    expect(asked).toEqual([]);
    // the edges themselves are fine
    expect((await look(w, { lat: 90, lon: 180 })).status).toBe(200);
    expect((await look(w, { lat: -90, lon: -180 })).status).toBe(200);
  });

  it("answers offline and changes nothing when the open data cannot be reached", async () => {
    const w = await design();
    const before = (await w.a.req("GET", "/api/w/me", { sid: w.sid })).body.plan;
    offline = true;
    const r = await look(w, PARIS);
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: "offline" });
    const after = (await w.a.req("GET", "/api/w/me", { sid: w.sid })).body.plan;
    expect(after).toEqual(before);
    expect(after.land.facts).toBeUndefined();
  });

  it("limits a design to 3 lookups an hour here (20 by default), and says slow-down", async () => {
    const w = await design();
    for (let i = 0; i < 3; i++) expect((await look(w, PARIS)).status).toBe(200);
    const r = await look(w, PARIS);
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "slow-down" });
    // another design has its own allowance
    expect((await look(await design(), PARIS)).status).toBe(200);
  });

  it("forgets the place on request, and keeps what was filled in", async () => {
    const w = await design();
    await look(w, PARIS);
    const r = await look(w, { forget: true });
    expect(r.status).toBe(200);
    expect(r.body.view.plan.land.facts).toBeUndefined();
    expect(r.body.view.plan.land.zone).toBe(9);
    const docs = await handle.repo.load(w.wid);
    expect(docs!.plan.land.facts).toBeUndefined();
    expect(JSON.stringify(docs)).not.toMatch(/"facts"/);
    // forgetting when there is nothing to forget is fine, and costs no lookup
    expect((await look(w, { forget: true })).status).toBe(200);
  });

  it("a second look at the same place leaves hand changes alone, and a different place replaces them", async () => {
    const w = await design();
    await look(w, PARIS);
    await w.a.req("POST", "/api/w/do", { sid: w.sid, body: { step: "land.set", climate: "cold", zone: 5 } });
    const same = await look(w, PARIS);
    expect(same.body.view.plan.land.climate).toBe("cold");
    expect(same.body.view.plan.land.zone).toBe(5);
    const other = await look(w, { lat: -33.9, lon: 151.2 });
    const land = other.body.view.plan.land;
    expect(land.hemisphere).toBe("S");
    expect(land.climate).toBe("temperate");
    expect(land.zone).toBe(9);
    expect(land.facts.lat).toBe(-33.9);
  });

  it("serves the facts to the other eyes of a design, without the pin changing", async () => {
    const w = await design();
    await look(w, PARIS);
    const elder = browser();
    const opened = await elder.req("POST", "/api/w/open", { body: { key: w.links.elder } });
    const me = await elder.req("GET", "/api/w/me", { sid: opened.body.sid });
    expect(me.status).toBe(200);
    expect(me.text).not.toMatch(/48\.856|2\.352/);
  });
});

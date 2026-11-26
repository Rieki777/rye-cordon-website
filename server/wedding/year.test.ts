/*
 * The year of the eight holidays: dates for both hemispheres checked against
 * the almanac (the equinoxes and solstices of 2024 and 2025, by their UTC
 * dates), the four midpoints, the next holiday, the season on a day, and the
 * small date helpers. A day either way is allowed, as the dates are worked
 * out from the sun and shown as approximate.
 */

import { describe, expect, it } from "vitest";
import { LIVING } from "../../shared/wedding/copy";
import { awayWords, daysBetween, familyDayOn, holidaysOf, nextHoliday, roundFrom, seasonOn, sunDays } from "../../shared/wedding/year";

/** whole days between two dates, ignoring the sign */
const apart = (a: string, b: string) => Math.abs(daysBetween(a, b));

// the almanac, in UTC: 2024 March 20 03:06, June 20 20:51, Sept 22 12:44, Dec 21 09:20
//                      2025 March 20 09:01, June 21 02:42, Sept 22 18:19, Dec 21 15:03
const ALMANAC: Record<number, [string, string, string, string]> = {
  2024: ["2024-03-20", "2024-06-20", "2024-09-22", "2024-12-21"],
  2025: ["2025-03-20", "2025-06-21", "2025-09-22", "2025-12-21"],
};

describe("the four sun days", () => {
  for (const year of [2024, 2025]) {
    it(`fall within a day of the almanac in ${year}`, () => {
      const d = sunDays(year);
      [d.mar, d.jun, d.sep, d.dec].forEach((got, i) => expect(apart(got, ALMANAC[year][i]), `${year} #${i}`).toBeLessThanOrEqual(1));
    });
  }

  it("counts the day on the land's own clock when it has a longitude", () => {
    // the 2025 June solstice is 02:42 UTC on the 21st, so on the Pacific coast it is still the evening of the 20th
    expect(sunDays(2025).jun).toBe("2025-06-21");
    expect(sunDays(2025, -120).jun).toBe("2025-06-20");
    expect(sunDays(2025, 120).jun).toBe("2025-06-21");
  });
});

describe("the eight holidays in the northern hemisphere", () => {
  const h = holidaysOf(2025, "N");
  const by = Object.fromEntries(h.map((x) => [x.id, x.date]));

  it("gives all eight, once each, in date order, all inside the year", () => {
    expect(h.map((x) => x.id)).toEqual(["wreaths", "planting", "bees", "long-fire", "races", "harvest", "ancestors", "long-night"]);
    expect(h.map((x) => x.date)).toEqual([...h.map((x) => x.date)].sort());
    for (const x of h) expect(x.date.startsWith("2025-")).toBe(true);
  });

  it("puts the four sun holidays on the equinoxes and solstices", () => {
    expect(apart(by.planting, "2025-03-20")).toBeLessThanOrEqual(1);
    expect(apart(by["long-fire"], "2025-06-21")).toBeLessThanOrEqual(1);
    expect(apart(by.harvest, "2025-09-22")).toBeLessThanOrEqual(1);
    expect(apart(by["long-night"], "2025-12-21")).toBeLessThanOrEqual(1);
  });

  it("puts the four between at the midpoints, near the old cross-quarter days", () => {
    expect(apart(by.bees, "2025-05-05")).toBeLessThanOrEqual(1);
    expect(apart(by.races, "2025-08-06")).toBeLessThanOrEqual(1);
    expect(apart(by.ancestors, "2025-11-06")).toBeLessThanOrEqual(1);
    expect(apart(by.wreaths, "2025-02-03")).toBeLessThanOrEqual(1);
  });

  it("carries the names and words of the copy, and says which are sun days", () => {
    const planting = h.find((x) => x.id === "planting")!;
    expect(planting.name).toBe("The planting");
    expect(planting.text).toBe(LIVING.holidays[0].text);
    expect(planting.kind).toBe("sun");
    expect(h.find((x) => x.id === "bees")!.kind).toBe("between");
  });

  it("works for another year as well", () => {
    const d24 = holidaysOf(2024, "N");
    expect(d24).toHaveLength(8);
    expect(apart(d24.find((x) => x.id === "long-fire")!.date, "2024-06-20")).toBeLessThanOrEqual(1);
    expect(apart(d24.find((x) => x.id === "harvest")!.date, "2024-09-22")).toBeLessThanOrEqual(1);
  });
});

describe("the eight holidays in the southern hemisphere", () => {
  const h = holidaysOf(2025, "S");
  const by = Object.fromEntries(h.map((x) => [x.id, x.date]));

  it("turns the seasons round: the planting is in September and the long night in June", () => {
    expect(apart(by.planting, "2025-09-22")).toBeLessThanOrEqual(1);
    expect(apart(by["long-fire"], "2025-12-21")).toBeLessThanOrEqual(1);
    expect(apart(by.harvest, "2025-03-20")).toBeLessThanOrEqual(1);
    expect(apart(by["long-night"], "2025-06-21")).toBeLessThanOrEqual(1);
  });

  it("turns the four between round too, and still gives eight in the year", () => {
    expect(h).toHaveLength(8);
    expect(apart(by.bees, "2025-11-06")).toBeLessThanOrEqual(1);
    expect(apart(by.races, "2025-02-03")).toBeLessThanOrEqual(1);
    expect(apart(by.ancestors, "2025-05-05")).toBeLessThanOrEqual(1);
    expect(apart(by.wreaths, "2025-08-06")).toBeLessThanOrEqual(1);
  });

  it("works for a second year", () => {
    const d24 = holidaysOf(2024, "S");
    expect(apart(d24.find((x) => x.id === "planting")!.date, "2024-09-22")).toBeLessThanOrEqual(1);
    expect(apart(d24.find((x) => x.id === "long-night")!.date, "2024-06-20")).toBeLessThanOrEqual(1);
  });
});

describe("the next holiday", () => {
  it("finds it and counts the days", () => {
    const n = nextHoliday("2025-03-21", "N");
    expect(n.holiday.id).toBe("bees");
    expect(n.daysAway).toBe(daysBetween("2025-03-21", n.holiday.date));
    expect(n.daysAway).toBeGreaterThan(40);
    expect(n.daysAway).toBeLessThan(50);
  });

  it("counts today as day zero", () => {
    const day = holidaysOf(2025, "N").find((x) => x.id === "long-night")!.date;
    expect(nextHoliday(day, "N")).toMatchObject({ daysAway: 0, holiday: { id: "long-night" } });
  });

  it("rolls into the next year after the last holiday", () => {
    const n = nextHoliday("2025-12-25", "N");
    expect(n.holiday.id).toBe("wreaths");
    expect(n.holiday.date.startsWith("2026-")).toBe(true);
  });

  it("is different in the south on the same day", () => {
    expect(nextHoliday("2025-03-21", "S").holiday.id).toBe("ancestors");
  });
});

describe("the round of the year", () => {
  it("lists the eight holidays and My Family Day from today, in order", () => {
    const r = roundFrom("2025-03-21", "N", { familyDay: "08-29" });
    expect(r).toHaveLength(9);
    expect(r.map((e) => e.date)).toEqual([...r.map((e) => e.date)].sort());
    const fam = r.find((e) => e.familyDay)!;
    expect(fam.date).toBe("2025-08-29");
    expect(fam.name).toBe("My Family Day");
    expect(r[0].id).toBe("bees");
  });

  it("is eight long without a family day, and starts on or after today", () => {
    const r = roundFrom("2026-01-10", "S");
    expect(r).toHaveLength(8);
    expect(r.every((e) => e.date >= "2026-01-10")).toBe(true);
  });
});

describe("the season on a day", () => {
  it("follows the sun days, and flips in the south", () => {
    expect(seasonOn("2025-07-01", "N")).toBe("summer");
    expect(seasonOn("2025-07-01", "S")).toBe("winter");
    expect(seasonOn("2025-03-10", "N")).toBe("winter");
    expect(seasonOn("2025-03-25", "N")).toBe("spring");
    expect(seasonOn("2025-10-15", "N")).toBe("autumn");
    expect(seasonOn("2025-10-15", "S")).toBe("spring");
    expect(seasonOn("2026-01-05", "N")).toBe("winter");
  });
});

describe("small date helpers", () => {
  it("counts days between two dates", () => {
    expect(daysBetween("2025-03-01", "2025-03-04")).toBe(3);
    expect(daysBetween("2025-03-04", "2025-03-01")).toBe(-3);
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
  });

  it("puts a family day in a year, and moves February 29 where there is none", () => {
    expect(familyDayOn("08-29", 2026)).toBe("2026-08-29");
    expect(familyDayOn("02-29", 2025)).toBe("2025-02-28");
    expect(familyDayOn("02-29", 2024)).toBe("2024-02-29");
  });

  it("says how far away in words", () => {
    expect(awayWords(0)).toBe("today");
    expect(awayWords(1)).toBe("tomorrow");
    expect(awayWords(12)).toBe("in 12 days");
  });
});

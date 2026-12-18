// WP 1.6b: the suggested posting time (a suggestion in M1; posting is M3).
import { expect, test } from "vitest";
import { PROFILES } from "../../shared/platforms.ts";
import { fromLocal, suggestPostAt } from "../../stations/16-package/schedule.ts";

const LA = "America/Los_Angeles";
const shorts = PROFILES.tiktok.idealPostWindows;
// Wednesday 2026-11-18, 12:00 in Los Angeles (PST, UTC-8).
const noonLA = new Date("2026-11-18T20:00:00Z");

test("the next slot inside the profile's window, in the Studio's time zone", () => {
  expect(suggestPostAt({ now: noonLA, timeZone: LA, windows: shorts, postWindow: null, taken: [] })?.toISOString()).toBe("2026-11-18T20:00:00.000Z");
  // 13:10 is past the lunch window: the evening one, 18:00 PST.
  const late = new Date("2026-11-18T21:10:00Z");
  expect(suggestPostAt({ now: late, timeZone: LA, windows: shorts, postWindow: null, taken: [] })?.toISOString()).toBe("2026-11-19T02:00:00.000Z");
});

test("spacing: never within 20 hours of another package on the same account", () => {
  const taken = [new Date("2026-11-18T20:00:00Z")];
  // 20 h later is 08:00 PST on the 19th; the first window slot after that is 11:00 PST.
  expect(suggestPostAt({ now: noonLA, timeZone: LA, windows: shorts, postWindow: null, taken })?.toISOString()).toBe("2026-11-19T19:00:00.000Z");
  expect(suggestPostAt({ now: noonLA, timeZone: LA, windows: shorts, postWindow: null, taken, spacingHours: 4 })?.toISOString()).toBe("2026-11-19T02:00:00.000Z");
});

test("the piece's own window: starts no earlier, and nothing past its end", () => {
  const postWindow = { after: "2026-11-21", before: "2026-11-21" };
  expect(suggestPostAt({ now: noonLA, timeZone: LA, windows: shorts, postWindow, taken: [] })?.toISOString()).toBe("2026-11-21T19:00:00.000Z");
  const taken = [new Date("2026-11-21T19:00:00Z")];
  expect(suggestPostAt({ now: noonLA, timeZone: LA, windows: shorts, postWindow, taken })).toBeNull();
});

test("weekday windows skip the weekend; another time zone gives another instant", () => {
  const saturday = new Date("2026-11-21T18:00:00Z");
  expect(suggestPostAt({ now: saturday, timeZone: LA, windows: PROFILES.linkedin.idealPostWindows, postWindow: null, taken: [] })?.toISOString()).toBe("2026-11-23T16:00:00.000Z");
  expect(suggestPostAt({ now: saturday, timeZone: "Europe/Berlin", windows: PROFILES.linkedin.idealPostWindows, postWindow: null, taken: [] })?.toISOString()).toBe("2026-11-23T07:00:00.000Z");
});

test("wall-clock times convert across a DST change", () => {
  expect(fromLocal(2026, 3, 9, 11, 0, LA).toISOString()).toBe("2026-03-09T18:00:00.000Z");
  expect(fromLocal(2026, 3, 7, 11, 0, LA).toISOString()).toBe("2026-03-07T19:00:00.000Z");
});

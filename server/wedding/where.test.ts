/*
 * lane LOC: the day with no phones in hand. Each person's "Where your things
 * go", Share locations, the fit kept with the design as a choice (and never in
 * a public copy), the dot's sums, Google Maps links, the calm day page for the
 * people putting it on, marking what was planted on the living map, and the
 * print additions.
 */

import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import DayStage from "../../client/src/components/wedding/day/DayStage";
import MarkPlanted from "../../client/src/components/wedding/day/MarkPlanted";
import PrintPack, { partsFor } from "../../client/src/components/wedding/day/PrintPack";
import { peopleWhoChose } from "../../client/src/components/wedding/day/ShareSheet";
import { guestCards } from "../../client/src/components/wedding/day/logic";
import { applyStep } from "../../shared/wedding/apply";
import { leaks, publicCopy, thumbOf } from "../../shared/wedding/commons";
import { DAY_PAGE, KEEP_FIT, SHARE_LOC, WHERE, dayHolds, roundGatheringTitle } from "../../shared/wedding/dayWords";
import { demoDocs } from "../../shared/wedding/demo";
import { plantPoints } from "../../shared/wedding/geometry";
import { rowShares, spotNumbers } from "../../shared/wedding/land";
import { STEP_ROLES, stepSchema } from "../../shared/wedding/steps";
import { ROLE_KIND, type Actor, type Docs, type Item, type Shared, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { fitFromPairs, fitOfLand, fitQuality, fitToKeep, fromMap, googleMapsUrl, headingOnMap, mapsLinkAt, toMap, type Fit } from "../../shared/wedding/walk";
import { bearingOf, boxAround, landmarkWalk, mergeStretches, metersWalk, myThings, onePerPerson, pageLink, roundSpots, shareMessage, smallLand, startEndWords, towardWords } from "../../shared/wedding/whereGo";
import { makeCtx } from "./testkit";

(globalThis as unknown as { React: typeof React }).React = React;

const PARTNER: Actor = { role: "partner", seat: "a", guestId: "t-a" };
const HOUSEHOLD: Actor = { role: "household", householdId: "h001", guestId: "t-h1" };
const ELDER: Actor = { role: "elder", guestId: "t-e" };
const OPEN_GUEST: Actor = { role: "guest", guestId: "t-open" };

const textOf = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test", ground: null, setGround: async () => false };
}
function drawWith(el: React.ReactElement, actor: Actor, docs: Docs, path = "/w/test/day"): string {
  swap.ctx = ctxFor(viewFor(docs, actor));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, el));
  } finally {
    swap.ctx = null;
  }
}

/** a point on the earth near Lisbon, and a fit for the sample land tied to it with the map in true meters, turned a little */
const ORIGIN = { lat: 38.7, lon: -9.1 };
const M_PER_DEG_LAT = (6371008.8 * Math.PI) / 180;
const reading = (east: number, north: number) => ({ lat: ORIGIN.lat + north / M_PER_DEG_LAT, lon: ORIGIN.lon + east / (M_PER_DEG_LAT * Math.cos((ORIGIN.lat * Math.PI) / 180)), accuracyM: 4 });
/** the map: x east, y south, with the first spot at (10, 90) and north up */
function tiedFit(): Fit {
  const r = fitFromPairs({ reading: reading(0, 0), map: { x: 10, y: 90 } }, { reading: reading(60, 40), map: { x: 70, y: 50 } });
  if (!r.ok) throw new Error(r.message);
  return r.fit;
}

/** the sample wedding with a planting-day land twin, and the household h001 bringing two stretches of one row and a plant for later */
function richDay(kind: "wedding" | "land" = "wedding"): Docs {
  const d = demoDocs();
  if (kind === "land") {
    d.plan.kind = "land";
    d.plan.plantingDay = true;
    d.plan.name = "Hill Farm";
    for (const i of d.plan.items) i.label = i.label.replace(/wedding\s+/gi, "").replace(/crown/gi, "top");
  }
  const row = d.plan.items.find((i) => i.row && ROLE_KIND[i.role] === "plant" && i.when === "day" && i.qty >= 12)!;
  // clear the row, then: h001 takes 3, someone else 2, h001 2 more (one person, two stretches)
  d.circle.claims = d.circle.claims.filter((c) => c.itemId !== row.id);
  d.circle.claims.push(
    { id: "cr0001", itemId: row.id, householdId: "h001", guestId: "g001", name: "Anders Lindqvist", qty: 3, createdAt: "2026-11-20T10:00:00.000Z" },
    { id: "cr0002", itemId: row.id, guestId: "g-open-1", name: "Maya Open", qty: 2, createdAt: "2026-11-20T10:01:00.000Z" },
    { id: "cr0003", itemId: row.id, householdId: "h001", guestId: "g001", name: "Anders Lindqvist", qty: 2, createdAt: "2026-11-20T10:02:00.000Z" },
  );
  const later = d.plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.at && !i.row && i.qty === 1 && !d.circle.claims.some((c) => c.itemId === i.id))!;
  later.when = "later";
  later.round = "The second spring";
  later.gift.open = true;
  d.circle.claims.push({ id: "cr0004", itemId: later.id, householdId: "h001", guestId: "g001", name: "Anders Lindqvist", qty: 1, createdAt: "2026-11-21T10:00:00.000Z" });
  // and an open-link guest with a pear on the day
  const free = d.plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.at && !i.row && i.when === "day" && !d.circle.claims.some((c) => c.itemId === i.id))!;
  d.circle.claims.push({ id: "cr0005", itemId: free.id, guestId: "t-open", name: "Maya Open", qty: 1, createdAt: "2026-11-21T11:00:00.000Z" });
  d.priv.guestEmails.cr0005 = "maya@example.org";
  return d;
}
const rowOf = (d: Docs) => d.plan.items.find((i) => d.circle.claims.some((c) => c.id === "cr0001" && c.itemId === i.id))!;
const laterOf = (d: Docs) => d.plan.items.find((i) => d.circle.claims.some((c) => c.id === "cr0004" && c.itemId === i.id))!;

const keepFit = (d: Docs, fit = tiedFit()) => applyStep(d, { step: "land.fit", fit: fitToKeep(fit) }, PARTNER, makeCtx(5)).docs;

/* ---------------- the words of the walk ---------------- */

describe("the walk from the gate, landmarks first and meters second", () => {
  const plan = demoDocs().plan;
  it("walks toward a landmark that lies on the way, and says which side", () => {
    const pond = plan.items.find((i) => i.role === "pond")!;
    const gate = plan.land.gate;
    const past = { id: "x1", at: { x: gate.x + (pond.at!.x - gate.x) * 1.6 + 6, y: gate.y + (pond.at!.y - gate.y) * 1.6 } };
    const words = landmarkWalk(past, { ...plan, items: [pond] });
    expect(words).toMatch(/^From the gate, walk toward the pond and on past it/);
    const beside = landmarkWalk({ id: "x2", at: { x: pond.at!.x + 2, y: pond.at!.y } }, { ...plan, items: [pond] });
    expect(beside).toBe("From the gate, walk to the pond. It is right by the pond.");
  });
  it("uses a compass word only when nothing lies on the way, and knows a thing at the gate", () => {
    const land = { ...plan.land, gate: { x: 50, y: 100 }, upIs: "N" as const };
    expect(landmarkWalk({ id: "a", at: { x: 50, y: 60 } }, { items: [], land })).toBe("From the gate, walk north.");
    expect(landmarkWalk({ id: "a", at: { x: 51, y: 99 } }, { items: [], land })).toBe("It is right by the gate.");
    expect(landmarkWalk({ id: "a" }, { items: [], land })).toBe("It has no spot on the land, so bring it to the gate.");
    expect(metersWalk({ at: { x: 58, y: 55 } }, land)).toBe("About 45 m from the gate: 45 m north and 8 m east.");
    expect(metersWalk({ at: { x: 50.5, y: 100 } }, land)).toBe("At the gate.");
  });
  it("turns compass words with the map: a map with east at the top", () => {
    const land = { gate: { x: 50, y: 100 }, upIs: "E" as const };
    expect(bearingOf({ x: 0, y: -1 }, land)).toBeCloseTo(90);
    expect(metersWalk({ at: { x: 50, y: 60 } }, land)).toBe("About 40 m from the gate: 40 m east.");
  });
  it("names the end of a row to count from", () => {
    const land = { gate: { x: 0, y: 0 }, upIs: "N" as const };
    expect(startEndWords({ at: { x: 1, y: 1 }, row: { x: 30, y: 1 } }, land)).toBe("the end nearer the gate");
    expect(startEndWords({ at: { x: 30, y: 1 }, row: { x: 1, y: 1 } }, land)).toBe("the end farther from the gate");
    expect(startEndWords({ at: { x: 10, y: 20 }, row: { x: 20, y: 10 } }, land)).toBe("the southwest end");
  });
});

/* ---------------- one person's things ---------------- */

describe("one person's things: one entry each, the day first, later seasons apart", () => {
  it("makes two stretches of one row one entry, joined where they touch, and gives each its own words", () => {
    expect(mergeStretches([{ from: 6, to: 7 }, { from: 1, to: 3 }])).toEqual([{ from: 1, to: 3 }, { from: 6, to: 7 }]);
    expect(mergeStretches([{ from: 1, to: 3 }, { from: 4, to: 5 }])).toEqual([{ from: 1, to: 5 }]);
    const d = richDay();
    const view = viewFor(d, HOUSEHOLD);
    const mine = view.circle.claims.filter((c) => c.mine);
    const t = myThings(view.plan, view.day, mine, view.circle.claims);
    const row = rowOf(d);
    const entries = t.day.filter((x) => x.item.id === row.id);
    expect(entries.length).toBe(1);
    expect(entries[0].claimIds.sort()).toEqual(["cr0001", "cr0003"]);
    expect(entries[0].qty).toBe(5);
    expect(entries[0].stretches).toEqual([{ from: 1, to: 3 }, { from: 6, to: 7 }]);
    expect(entries[0].stretchWords).toMatch(/^Your stretches are plants 1 to 3 and plants 6 to 7, of \d+ in the row, counting from the (end nearer the gate|end farther from the gate|\w+ end)\.$/);
    expect(entries[0].stretchPts.length).toBe(5);
    expect(entries[0].stretchPts[0]).toEqual(plantPoints(row)[0]);
    expect(entries[0].start).toEqual(row.at);
    const spots = spotNumbers(d.plan, d.day);
    expect(entries[0].spot).toBe(spots[row.id]);
    expect(entries[0].title).toMatch(new RegExp(`^Spot ${spots[row.id]}(, (by|near) the [a-z ]+)?: your `));
  });
  it("lists a thing for a later season under its round, numbered on that round's own list", () => {
    const d = richDay();
    const view = viewFor(d, HOUSEHOLD);
    const t = myThings(view.plan, view.day, view.circle.claims.filter((c) => c.mine), view.circle.claims);
    const later = laterOf(d);
    expect(t.day.some((x) => x.item.id === later.id)).toBe(false);
    expect(t.later.map((r) => r.round)).toEqual(["The second spring"]);
    const entry = t.later[0].things[0];
    expect(entry.item.id).toBe(later.id);
    expect(entry.spot).toBe(roundSpots(d.plan, d.day, "The second spring")[later.id]);
    expect(entry.spot).toBeGreaterThanOrEqual(1);
    expect(entry.round).toBe("The second spring");
  });
  it("says a thing with no spot goes to the gate, and keeps one waiting for an answer marked", () => {
    const d = demoDocs();
    const dish = d.plan.items.find((i) => !i.at && i.when === "day" && i.role !== "work")!;
    const t = myThings(d.plan, d.day, [{ id: "z1", itemId: dish.id, qty: 1, createdAt: "2026-11-01T00:00:00.000Z", pending: true }]);
    expect(t.day[0].title).toMatch(/^At the gate: your /);
    expect(t.day[0].walk).toBe("It has no spot on the land, so bring it to the gate.");
    expect(t.day[0].pending).toBe(true);
  });
  it("never asks a day of work to be carried to the gate: it says the day it is done, or that hands are the gift", () => {
    const d = demoDocs();
    const pond = d.plan.items.find((i) => i.label === "dig the pond")!;
    const mine = [{ id: "z1", itemId: pond.id, qty: 2, createdAt: "2026-11-01T00:00:00.000Z" }];
    const read = () => myThings(d.plan, d.day, mine).day[0];
    pond.gift.date = "2027-02-20";
    expect(read().title).toBe("Saturday, February 20: dig the pond");
    expect(read().walk).toBe("This one is done together on Saturday, February 20.");
    // the app's own work party, with no date yet
    delete pond.gift.date;
    expect(read().title).toBe("A gift of hands: dig the pond");
    expect(read().walk).toBe("This one is done before the day. Sarah and John will tell you when.");
    // the same party when its words were added to, or changed altogether: the app's own note still says it comes before the day
    pond.label = "Dig the pond with the diggers";
    expect(read().walk).toBe("This one is done before the day. Sarah and John will tell you when.");
    pond.gift = { open: true };
    expect(read().walk).toBe("This one is done before the day. Sarah and John will tell you when.");
    pond.label = "Make the water";
    pond.gift.note = "A work party before the wedding. Bring a spade and a friend.";
    expect(read().walk).toBe("This one is done before the day. Sarah and John will tell you when.");
    // hands for the day itself
    pond.label = "Our first shelter and table";
    delete pond.gift.note;
    expect(read().title).toBe("A gift of hands: our first shelter and table");
    expect(read().walk).toBe("Come to the gate. Your hands are the gift.");
    pond.gift.date = d.day.date;
    expect(read().walk).toBe("Come to the gate. Your hands are the gift.");
  });
});

describe("who tells a person when their work party is", () => {
  const walkOf = (d: Docs) => {
    const pond = d.plan.items.find((i) => i.label === "dig the pond")!;
    delete pond.gift.date;
    return myThings(d.plan, d.day, [{ id: "z1", itemId: pond.id, qty: 2, createdAt: "2026-11-01T00:00:00.000Z" }]).day[0].walk;
  };
  const unnamed = (kind: "wedding" | "land") => {
    const d = demoDocs();
    d.plan.kind = kind;
    d.plan.name = kind === "land" ? "Hill Farm" : undefined;
    for (const s of ["a", "b"] as const) d.plan.couple.seats[s].name = undefined;
    return d;
  };
  it("is the couple by name, or the one name there is", () => {
    expect(walkOf(demoDocs())).toBe("This one is done before the day. Sarah and John will tell you when.");
    const one = demoDocs();
    one.plan.couple.seats.b.name = undefined;
    expect(walkOf(one)).toBe("This one is done before the day. Sarah will tell you when.");
  });
  it("is the people themselves while no name is given, never the design's title", () => {
    expect(walkOf(unnamed("wedding"))).toBe("This one is done before the day. We will tell you when.");
    const land = unnamed("land");
    land.plan.couple.seats.b.joined = true;
    expect(walkOf(land)).toBe("This one is done before the day. We will tell you when.");
    land.plan.couple.seats.b.joined = false;
    expect(walkOf(land)).toBe("This one is done before the day. I will tell you when.");
  });
});

describe("a planting day that was called orders a person's own page", () => {
  it("puts a round called for an earlier day first", () => {
    const d = demoDocs();
    const [fall, year] = d.plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.at);
    Object.assign(fall, { when: "later", round: "First fall" });
    Object.assign(year, { when: "later", round: "First anniversary" });
    const mine = [fall, year].map((i, n) => ({ id: `z${n}`, itemId: i.id, qty: 1, createdAt: "2026-11-01T00:00:00.000Z" }));
    const rounds = (gatherings?: { title: string; date: string }[]) => myThings(d.plan, d.day, mine, mine, gatherings).later.map((r) => r.round);
    expect(rounds()).toEqual(["First fall", "First anniversary"]);
    expect(rounds([{ title: roundGatheringTitle("First anniversary"), date: "2027-05-01" }])).toEqual(["First anniversary", "First fall"]);
  });
});

/* ---------------- the map closed in, and the dot ---------------- */

describe("the map closed in on my spots, and where I am", () => {
  it("opens on the gate and the spots with room around them, never more than the land", () => {
    const land = { widthM: 200, depthM: 150 };
    const b = boxAround([{ x: 100, y: 150 }, { x: 120, y: 110 }], land, 1.3);
    expect(b.x).toBeLessThanOrEqual(100);
    expect(b.x + b.w).toBeGreaterThanOrEqual(120);
    expect(b.y).toBeLessThanOrEqual(110);
    expect(b.w / b.h).toBeCloseTo(1.3, 1);
    expect(b.w).toBeLessThan(200);
    expect(b.y + b.h).toBeLessThanOrEqual(150.01);
    expect(boxAround([{ x: 0, y: 0 }, { x: 200, y: 150 }], land)).toEqual({ x: 0, y: 0, w: 200, h: 150 });
    expect(boxAround([], land)).toEqual({ x: 0, y: 0, w: 200, h: 150 });
  });
  it("says how far and which way, by the phone's heading or by compass", () => {
    const land = { upIs: "N" as const };
    expect(towardWords({ x: 0, y: 0 }, { x: 0, y: -30 }, land, null)).toBe("About 30 m to the north.");
    expect(towardWords({ x: 0, y: 0 }, { x: 0, y: -30 }, land, 0)).toBe("About 30 m, straight ahead.");
    expect(towardWords({ x: 0, y: 0 }, { x: -21, y: -21 }, land, 0)).toBe("About 30 m, ahead and to your left.");
    expect(towardWords({ x: 0, y: 0 }, { x: 30, y: 0 }, land, 0)).toBe("About 30 m, to your right.");
    expect(towardWords({ x: 0, y: 0 }, { x: 0, y: 30 }, land, 0)).toBe("About 30 m, behind you.");
    expect(towardWords({ x: 0, y: 0 }, { x: 0, y: -30 }, land, 180)).toBe("About 30 m, behind you.");
    expect(towardWords({ x: 0, y: 0 }, { x: 2, y: 2 }, land, 0, 6)).toBe("You are about there.");
  });
  it("calls land small where a phone only says which side you are on", () => {
    expect(smallLand({ widthM: 15, depthM: 12 })).toBe(true);
    expect(smallLand({ widthM: 100, depthM: 100 })).toBe(false);
    expect(smallLand({ widthM: 60, depthM: 40 }, 12)).toBe(true);
  });
  it("puts the dot where the phone stands: tied at two known spots, a third lands within a meter", () => {
    const fit = tiedFit();
    // the map is in true meters with north up: 25 m east and 15 m south of the first spot is (35, 105)
    const third = toMap(fit, reading(25, -15));
    expect(Math.hypot(third.x - 35, third.y - 105)).toBeLessThan(1);
    // and the same through the fit as the design keeps it
    const kept = fitOfLand({ ...fitToKeep(fit) })!;
    const again = toMap(kept, reading(25, -15));
    expect(Math.hypot(again.x - 35, again.y - 105)).toBeLessThan(1);
    expect(headingOnMap(90, "N")).toBe(90);
    expect(headingOnMap(90, "E")).toBe(0);
  });
  it("opens Google Maps at a spot with six decimals and nothing else", () => {
    expect(googleMapsUrl({ lat: 38.7, lon: -9.1 })).toBe("https://www.google.com/maps/search/?api=1&query=38.700000,-9.100000");
    const fit = tiedFit();
    const url = mapsLinkAt(fit, { x: 35, y: 105 })!;
    const m = /query=(-?\d+\.\d{6}),(-?\d+\.\d{6})$/.exec(url)!;
    const want = reading(25, -15);
    expect(Math.abs(Number(m[1]) - want.lat) * M_PER_DEG_LAT).toBeLessThan(1);
    expect(Math.abs(Number(m[2]) - want.lon) * M_PER_DEG_LAT * Math.cos((38.7 * Math.PI) / 180)).toBeLessThan(1);
    expect(mapsLinkAt(null, { x: 1, y: 1 })).toBeNull();
    const back = fromMap(fit, toMap(fit, want));
    expect(Math.abs(back.lat - want.lat)).toBeLessThan(1e-9);
  });
});

/* ---------------- how good the fit is ---------------- */

describe("how good a fit is", () => {
  it("says the residual in meters, and warns when the map's scale was never set from a picture", () => {
    const good = fitQuality({ k: 1.004, sepM: 72 }, { image: { scaled: true } });
    expect(good.words).toContain("Over the 72 meters between the two spots you tied, the map and the land agree to within about 1 meter.");
    expect(good.warn).toBe(false);
    const off = fitQuality({ k: 0.92, sepM: 50 }, { image: { scaled: true } });
    expect(off.words).toContain("The map is about 8 percent smaller than the land");
    expect(off.mismatchM).toBeCloseTo(4);
    expect(off.warn).toBe(true);
    const unscaled = fitQuality({ k: 1, sepM: 50 }, {});
    expect(unscaled.unscaled).toBe(true);
    expect(unscaled.words).toContain("never set from a picture of the land");
    expect(fitQuality({ k: 1, sepM: 50, accM: 30 }, { image: { scaled: true } }).words).toContain("only sure to about 30 meters");
  });
});

/* ---------------- the model: the kept fit ---------------- */

describe("keeping the fit with the design (land.fit)", () => {
  it("is a partner's step only, checked for its shape", () => {
    expect(STEP_ROLES["land.fit"]).toEqual(["partner"]);
    const ok = stepSchema.safeParse({ step: "land.fit", fit: fitToKeep(tiedFit()) });
    expect(ok.success).toBe(true);
    expect(stepSchema.safeParse({ step: "land.fit", fit: null }).success).toBe(true);
    expect(stepSchema.safeParse({ step: "land.fit", fit: { ...fitToKeep(tiedFit()), k: 2 } }).success).toBe(false);
    expect(stepSchema.safeParse({ step: "land.fit", fit: { ...fitToKeep(tiedFit()), lat0: 95 } }).success).toBe(false);
    expect(stepSchema.safeParse({ step: "land.fit", fit: { ...fitToKeep(tiedFit()), v: 2 } }).success).toBe(false);
  });
  it("is set and cleared by the step, and old designs without it stay valid", () => {
    const d = demoDocs();
    expect(d.plan.land.fit).toBeUndefined();
    const on = keepFit(d);
    expect(on.plan.land.fit).toMatchObject({ v: 1, lat0: ORIGIN.lat, mx: 10, my: 90 });
    expect(on.plan.land.fit?.at).toBeTruthy();
    const off = applyStep(on, { step: "land.fit", fit: null }, PARTNER, makeCtx(9)).docs;
    expect(off.plan.land.fit).toBeUndefined();
    expect(JSON.stringify(off.plan.land)).not.toContain("lat0");
  });
  it("goes to the elders, households and guests only while it is on, and leaves every view when it is turned off", () => {
    const d = keepFit(richDay());
    for (const actor of [PARTNER, ELDER, HOUSEHOLD, OPEN_GUEST]) expect(viewFor(d, actor).plan.land.fit, actor.role).toBeDefined();
    const off = applyStep(d, { step: "land.fit", fit: null }, PARTNER, makeCtx(9)).docs;
    for (const actor of [PARTNER, ELDER, HOUSEHOLD, OPEN_GUEST]) {
      const v = viewFor(off, actor);
      expect(v.plan.land.fit, actor.role).toBeUndefined();
      expect(JSON.stringify(v), actor.role).not.toContain("lat0");
    }
  });
  it("never reaches a public copy or a library card, and the leak check stops it if it ever did", () => {
    const d = keepFit(richDay());
    const shared: Shared = { id: "pub1pub1pub1", title: "Our land", picture: false, at: "2026-11-26T10:00:00.000Z", renewedAt: "2026-11-26T10:00:00.000Z" };
    const pub = publicCopy(d, shared);
    const text = JSON.stringify(pub);
    for (const k of ['"fit"', '"lat0"', '"lon0"', String(ORIGIN.lat)]) expect(text, k).not.toContain(k);
    expect(JSON.stringify(thumbOf(pub))).not.toContain("lat0");
    expect(leaks(pub, d).filter((x) => x.startsWith("field:"))).toEqual([]);
    const smuggled = { ...pub, land: { ...pub.land, fit: d.plan.land.fit } } as unknown as typeof pub;
    expect(leaks(smuggled, d)).toEqual(expect.arrayContaining(["field: fit", "field: lat0", "field: lon0"]));
  });
});

/* ---------------- one person, one key ---------------- */

describe("one key per person, for the people designing it", () => {
  it("gives a household's claims one key and an open guest's phone another, and sends it to partners only", () => {
    const d = richDay();
    const claims = viewFor(d, PARTNER).circle.claims;
    const byId = new Map(claims.map((c) => [c.id, c]));
    expect(byId.get("cr0001")!.who).toBe(byId.get("cr0003")!.who);
    expect(byId.get("cr0001")!.who).not.toBe(byId.get("cr0002")!.who);
    expect(byId.get("cr0002")!.who).not.toContain("g-open-1");
    for (const actor of [HOUSEHOLD, OPEN_GUEST, ELDER]) expect(JSON.stringify(viewFor(d, actor).circle.claims)).not.toContain('"who"');
  });
  it("makes one Share locations entry per person, with an email only where one was given", () => {
    const d = richDay();
    const v = viewFor(d, PARTNER);
    const people = peopleWhoChose(v.circle.households, v.circle.claims);
    const anders = people.filter((p) => p.householdId === "h001");
    expect(anders.length).toBe(1);
    expect(anders[0].kind).toBe("household");
    const maya = people.filter((p) => p.kind === "guest" && p.name === "Maya Open");
    // two different phones chose as "Maya Open": two people
    expect(maya.length).toBe(2);
    expect(maya.find((p) => p.things === 1 && p.email === "maya@example.org")).toBeTruthy();
    expect(people.every((p) => p.things >= 1)).toBe(true);
  });
  it("prints one card for a person who brings two stretches of one row", () => {
    const d = richDay();
    const v = viewFor(d, PARTNER);
    const row = rowOf(d);
    const cards = guestCards(v.plan, v.day, v.circle.claims).filter((c) => c.itemId === row.id);
    expect(cards.length).toBe(2);
    const anders = cards.find((c) => c.name === "Anders Lindqvist")!;
    expect(anders.stretch).toBe(`Your stretches are plants 1 to 3 and plants 6 to 7, of ${row.qty} in the row.`);
    expect(anders.walk).toBe(landmarkWalk(row, v.plan));
    expect(anders.meters).toBe(metersWalk(row, v.plan.land));
    expect(rowShares(row, v.circle.claims).length).toBe(3);
  });
});

/* ---------------- the screens ---------------- */

const NOT_A_PLANTING_DAY = /wedding|beloved|\bgod\b|goddess|crown|\bvows?\b|our words|\bgifts?\b/i;

describe("the day page for the people putting it on", () => {
  it("is calm: the day in words, Share locations and Print the pack, and no reader", () => {
    const text = textOf(drawWith(h(DayStage), PARTNER, richDay()));
    expect(text).toContain(DAY_PAGE.holdsTitle);
    expect(text).toContain(SHARE_LOC.title);
    expect(text).toContain(DAY_PAGE.print);
    expect(text).toContain("The rite is read from paper");
    expect(text).toContain("everyone plants at once");
    expect(text).toContain("Lock the stake numbers");
    expect(text).not.toContain("Fix the stake numbers");
    expect(text).toContain(DAY_PAGE.close);
    for (const gone of ["Begin the speech", "Next plant", "Pass to", "I am on my spot", "Your turn", "The screen stays awake"]) expect(text).not.toContain(gone);
  });
  it("says the stake numbers follow the order of the telling only while they are not locked", () => {
    const d = richDay();
    expect(textOf(drawWith(h(DayStage), PARTNER, d))).toContain("The printed telling and the stake numbers follow this order.");
    d.day.spots = spotNumbers(d.plan, d.day);
    const text = textOf(drawWith(h(DayStage), PARTNER, d));
    expect(text).toContain("The printed telling follows this order. The stake numbers are locked, so they stay as they are.");
    expect(text).not.toContain("the stake numbers follow this order");
  });
  it("shows a design stored mid-speech, in the words or the planting, as the same page", () => {
    for (const phase of ["speech", "words", "planting"] as const) {
      const d = richDay();
      d.day.phase = phase;
      d.day.at = 3;
      d.plan.couple.seats.a.vows = { you: "Sarah words to John." };
      const html = drawWith(h(DayStage), PARTNER, d);
      expect(textOf(html), phase).toContain(DAY_PAGE.holdsTitle);
      expect(html, phase).not.toContain("Sarah words to John.");
    }
  });
  it("offers to open the day again once it is closed, and the living map to mark what was planted", () => {
    const d = richDay();
    d.day.phase = "done";
    const text = textOf(drawWith(h(DayStage), PARTNER, d));
    expect(text).toContain(DAY_PAGE.closed);
    expect(text).toContain(DAY_PAGE.open);
    expect(text).toContain(DAY_PAGE.living);
  });
  it("words a planting day's page with no word of a wedding", () => {
    const d = richDay("land");
    const text = textOf(drawWith(h(DayStage), PARTNER, d));
    expect(text).toContain("The naming is read from paper");
    expect(text).toContain("The planting day");
    expect(text.match(NOT_A_PLANTING_DAY)?.[0]).toBeUndefined();
    expect(dayHolds(d.plan, "3 plants", 1)[1]).toContain("at the mound");
  });
});

describe("Where your things go, on each person's phone", () => {
  it("gives a household one screen: the map closed in with its gold spots, and its list with the walk from the gate", () => {
    const d = richDay();
    const html = drawWith(h(DayStage), HOUSEHOLD, d);
    const text = textOf(html);
    expect(text).toContain(WHERE.title);
    expect(html).toContain("data-where-overlay");
    expect(html).toContain("data-gate-name");
    expect(text).toContain("The gate");
    const view = viewFor(d, HOUSEHOLD);
    const t = myThings(view.plan, view.day, view.circle.claims.filter((c) => c.mine), view.circle.claims);
    for (const x of t.day) {
      expect(text).toContain(x.title);
      if (x.spot !== undefined && x.item.at) expect(html).toContain(`data-my-spot="${x.spot}"`);
    }
    // one entry for the two stretches, with its own stretch drawn and its start named
    const row = rowOf(d);
    expect(html.split(`data-where-row="${row.id}"`).length - 1).toBe(1);
    expect(html).toContain(`data-stretch="${row.id}"`);
    expect(html).toContain("data-row-start");
    // the later season has its own heading
    expect(html).toContain("data-where-later");
    expect(text).toContain(WHERE.laterTitle);
    expect(text).toContain("The second spring");
    // the map opens on the box around the gate and these spots (here they reach across the land)
    const vb = /viewBox="([^"]+)"/.exec(html.slice(html.indexOf("wr-map")))?.[1].split(" ").map(Number);
    expect(vb && vb[2]).toBeLessThanOrEqual(d.plan.land.widthM);
    // nothing of anyone else's choices beyond the circle: no other person's name
    expect(text).not.toContain("Rosa Marchetti");
    // and how the morning goes, in the order of the rite
    expect(html).toContain("data-morning");
    expect(text).toContain(WHERE.morningTitle);
    // no dot, no Google, until the design keeps a fit
    expect(text).not.toContain(WHERE.meSwitch);
    expect(html).not.toContain("google.com/maps");
  });
  it("tells an open-link guest with nothing chosen, kindly, and links to what can be brought", () => {
    const d = demoDocs();
    const text = textOf(drawWith(h(DayStage), { role: "guest", guestId: "t-nobody" }, d));
    expect(text).toContain(WHERE.none);
    expect(text).toContain(WHERE.seeGifts);
    const land = richDay("land");
    const lt = textOf(drawWith(h(DayStage), { role: "guest", guestId: "t-nobody" }, land));
    expect(lt).toContain(WHERE.seeWhat);
    // someone who brings nothing comes too, and reads how the morning goes. A planting day has no rite
    expect(text).toContain(WHERE.morningTitle);
    expect(lt).not.toContain(WHERE.morningTitle);
  });
  it("shows an open-link guest their own pear and nobody else's", () => {
    const d = richDay();
    const html = drawWith(h(DayStage), OPEN_GUEST, d);
    const free = d.plan.items.find((i) => i.id === d.circle.claims.find((c) => c.id === "cr0005")!.itemId)!;
    expect(html).toContain(`data-where-row="${free.id}"`);
    expect(html.split("data-where-row=").length - 1).toBe(1);
  });
  it("offers Show where I am, and Google Maps for each spot and the gate, once the design keeps its fit", () => {
    const d = keepFit(richDay());
    const html = drawWith(h(DayStage), HOUSEHOLD, d);
    const text = textOf(html);
    expect(text).toContain(WHERE.meSwitch);
    expect(text).toContain("Nothing about where you are leaves your phone");
    expect(html).toContain('role="switch"');
    expect(html).toContain("data-maps-gate");
    const row = rowOf(d);
    const link = new RegExp(`href="(https://www\\.google\\.com/maps/search/\\?api=1&amp;query=[-0-9.]+,[-0-9.]+)"[^>]*data-maps-link="${row.id}"`).exec(html)?.[1].replace(/&amp;/g, "&");
    expect(link).toBe(mapsLinkAt(fitOfLand(d.plan.land.fit), row.at));
  });
  it("words a planting day's page with no word of a wedding, for a household and an open guest", () => {
    const d = keepFit(richDay("land"));
    for (const actor of [HOUSEHOLD, OPEN_GUEST]) {
      const text = textOf(drawWith(h(DayStage), actor, d));
      expect(text).toContain(WHERE.title);
      expect(text.match(NOT_A_PLANTING_DAY)?.[0], actor.role).toBeUndefined();
    }
  });
});

describe("Share locations and the dot, in words", () => {
  it("says the choice plainly: kept with the design, link holders only, never public, can be removed", () => {
    expect(KEEP_FIT.body).toContain("keeps exactly where the land is with this design");
    expect(KEEP_FIT.body).toContain("Only people who hold a link to this design can use it");
    expect(KEEP_FIT.body).toContain("never goes into the shared library or a public copy");
    expect(KEEP_FIT.body).toContain("turn it off again, and that removes it");
  });
  it("writes a short message in the hosts' voice with the person's own link", () => {
    const d = richDay();
    expect(shareMessage(d.plan, "https://x.test/w?to=day#k", "Anders Lindqvist")).toBe("Anders, here is where your things go on the day: https://x.test/w?to=day#k");
    expect(shareMessage(richDay("land").plan, "U")).toBe("Here is where your things go on the planting day: U");
    expect(pageLink("https://multiplayer.earth/", "abcdefghijklmnopqr")).toBe("https://multiplayer.earth/w?to=day#abcdefghijklmnopqr");
  });
  it("keeps every word free of dashes and banned words", () => {
    const all = JSON.stringify({ DAY_PAGE, WHERE: { ...WHERE, mapLabel: WHERE.mapLabel(3), onDay: WHERE.onDay("The day"), sure: WHERE.sure(5) }, SHARE_LOC: { ...SHARE_LOC, things: SHARE_LOC.things(2) }, KEEP_FIT, holds: dayHolds(demoDocs().plan, "3 plants", 1) });
    expect(all).not.toMatch(/[–—]/);
    expect(all).not.toMatch(/\b(delve|tapestry|foster|leverage|vibrant|crucial|seamless|robust|empower|utilize|embark)\b/i);
  });
});

/* ---------------- after the day, and on paper ---------------- */

describe("marking what went in the ground, on the living map", () => {
  it("marks everything from the day at once, then lists each to untick", () => {
    const d = richDay();
    const html = drawWith(h(MarkPlanted), PARTNER, d, "/w/test/living");
    const text = textOf(html);
    expect(text).toContain("Mark everything from the day as planted");
    expect(text).toContain("Untick what is still waiting");
    expect(html).toContain("data-mark=");
    // all marked: the button goes and it says so
    d.day.planted = d.plan.items.filter((i) => i.when === "day").map((i) => i.id);
    expect(textOf(drawWith(h(MarkPlanted), PARTNER, d, "/w/test/living"))).toContain("Everything from the day is marked as planted.");
    // never for a household
    expect(drawWith(h(MarkPlanted), HOUSEHOLD, d, "/w/test/living")).toBe("");
  });
});

describe("the print pack keeps the speech, and the cards and map gain the gate", () => {
  const drawPack = (d: Docs) => {
    const view = viewFor(d, PARTNER);
    const parts = Object.fromEntries(partsFor(view).map((p) => [p.id, true]));
    swap.ctx = ctxFor(view);
    try {
      return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/print" } as never, h(PrintPack, { view, parts })));
    } finally {
      swap.ctx = null;
    }
  };
  it("prints the whole rite for a wedding, with the crown and everyone planting at once", () => {
    const html = drawPack(richDay());
    const text = textOf(html);
    expect(text).toContain("The rite");
    expect(text).toContain("The land is told");
    expect(text).toContain("The crown");
    expect(html).toContain("data-plant-at-once");
    expect(html).toContain("data-gate-name");
    expect(text).toContain("The gate is named on the map.");
  });
  it("prints the naming for a planting day, and each card carries the walk in the page's words", () => {
    const d = richDay("land");
    const html = drawPack(d);
    expect(html).toContain("data-naming");
    expect(textOf(html)).toContain("Then everyone plants at once.");
    const row = rowOf(d);
    expect(textOf(html)).toContain(landmarkWalk(row, d.plan));
    expect(textOf(html)).toContain(metersWalk(row, d.plan.land));
  });
});

describe("one line per person (claimants.onePerPerson, as the day pages use it)", () => {
  it("merges by who, sums quantities, keeps first-seen order, and lets a page key its own claims", () => {
    const cs = [
      { id: "1", qty: 2, name: "A", who: "x" },
      { id: "2", qty: 1, name: "B" },
      { id: "3", qty: 3, name: "A", who: "x" },
    ];
    expect(onePerPerson(cs).map((l) => [l.key, l.qty, l.claims.length])).toEqual([["w:x", 5, 2], ["c:2", 1, 1]]);
    const mine = onePerPerson([{ id: "a", qty: 1, mine: true }, { id: "b", qty: 2, mine: true }], (c) => (c.mine ? "me" : c.id));
    expect(mine.map((l) => [l.key, l.qty])).toEqual([["me", 3]]);
  });
});

// a later plant from the sample that h001 brings is a real plant with a spot
it("the fixture holds what these tests stand on", () => {
  const d = richDay();
  const later: Item = laterOf(d);
  expect(later.when).toBe("later");
  expect(rowOf(d).row).toBeDefined();
});

/*
 * "Today": one thing to consider today, the daily companions and the weekly
 * rest day (lane NUDGE). The pure list of nudges is tested over a table of
 * designs, the rest day at the edges of the land's clock, the copy rules,
 * what each role is sent, what this browser keeps, and the card itself
 * rendered for each role.
 */

import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { demoDocs } from "../../shared/wedding/demo";
import { publicCopy } from "../../shared/wedding/commons";
import { starterById } from "../../shared/wedding/starters";
import { stagesFor } from "../../shared/wedding/stages";
import { stepSchema } from "../../shared/wedding/steps";
import { designingAlone } from "../../shared/wedding/terms";
import { PLANTING_SEASONS, TODAY_MAX, isRestDay, seedOf, todayNudge, todayNudges, weekdayOf, type Nudge, type TodayView } from "../../shared/wedding/today";
import { NUDGE, REST, REST_PANEL, TODAY, TODAY_BANNED, WEEKDAYS, livingGo } from "../../shared/wedding/todayCopy";
import { HOLIDAYS_PANEL } from "../../shared/wedding/canon";
import { viewFor } from "../../shared/wedding/view";
import { landToday, seasonOn } from "../../shared/wedding/year";
import type { Actor, Climate, Docs, View } from "../../shared/wedding/types";
import { starterSteps } from "../../client/src/components/wedding/journey/newBody";
import { greetsOnArrival, lastVisit, markVisit, remindOn, restingOn, restUntilTomorrow, setRemind, type TodayStore } from "../../client/src/components/wedding/today/memory";
import { ELDER, GUEST, PA, hh } from "./testkit";

(globalThis as { React?: unknown }).React = React;
const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});
import { TodayCard } from "../../client/src/components/wedding/today/TodayCard";
import LivingStage from "../../client/src/components/wedding/ring/LivingStage";

const NOW = "2026-11-25T10:00:00.000Z";
const TODAY_D = "2026-11-26";
const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];

/* ---------------- the designs ---------------- */

function landDesign(starter: "bare" | "hectare", climate: Climate = "temperate", over: { together?: boolean } = {}): Docs {
  let d = newDocs("wtoday-land1", { kind: "land", name: "Hillside", a: { word: "Goddess" }, b: { word: "God" }, ...over }, { now: NOW, id: () => "i1" });
  let n = 0;
  for (const s of starterSteps(starterById(starter)!, climate)) d = applyStep(d, s, PA, { now: NOW, id: () => `id${(n++).toString(36).padStart(4, "0")}` }).docs;
  return d;
}

/** both partners designing together */
const two = (d: Docs): Docs => {
  d.plan.couple.seats.b.joined = true;
  return d;
};

/** the hectare with its place looked up, its true line traced and a picture under it */
function halfGrown(): Docs {
  const d = two(landDesign("hectare"));
  d.plan.land.facts = { lat: 51.5, lon: -0.1, credit: "x", at: NOW, slopeFaces: "S" };
  d.plan.land.slopeFaces = "S";
  delete d.plan.land.boundarySoft;
  d.plan.land.image = { id: "picturepicture01", pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 0.8, scaled: true };
  return d;
}

const view = (d: Docs, actor: Actor = PA): View => viewFor(d, actor);
const kinds = (list: Nudge[]) => list.map((n) => n.kind);
const LAND_TIER = new Set(["place", "shape", "picture", "water"]);

/** a wedding (the sample's shape of data) with its day `days` from today */
function weddingIn(days: number | null): Docs {
  const d = demoDocs();
  d.plan.land.facts = { lat: 51.5, lon: -0.1, credit: "x", at: NOW };
  if (days === null) delete d.day.date;
  else {
    const t = new Date(Date.parse(`${TODAY_D}T00:00:00Z`) + days * 86400000);
    d.day.date = t.toISOString().slice(0, 10);
  }
  return d;
}

describe("the order of nudges", () => {
  it("a bare land begins with where the land is, then its shape, a picture and water", () => {
    const list = todayNudges(view(landDesign("bare")), TODAY_D);
    expect(list[0].kind).toBe("place");
    expect(kinds(list)).toEqual(expect.arrayContaining(["shape", "picture", "water"]));
    // the land's own things come before the people and the long things
    expect(kinds(list).indexOf("shape")).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(TODAY_MAX);
  });

  it("a land dreamed of, not yet had, is asked only where in the world, never to trace a line or lay a picture", () => {
    const d = landDesign("bare");
    d.plan.land.mode = "dream";
    const list = todayNudges(view(d), TODAY_D);
    expect(list[0].text).toBe(NUDGE.dreamPlace.text);
    expect(kinds(list)).not.toContain("shape");
    expect(kinds(list)).not.toContain("picture");
  });

  it("the hectare starter begins with the place, and has water already", () => {
    const list = todayNudges(view(landDesign("hectare")), TODAY_D);
    expect(list[0].kind).toBe("place");
    expect(kinds(list)).not.toContain("water");
  });

  it("a half grown design has moved past the land, to the order of design and the forest's gaps", () => {
    const list = todayNudges(view(halfGrown()), TODAY_D);
    for (const n of list) expect(LAND_TIER.has(n.kind)).toBe(false);
    expect(["order", "gauge", "quiet-note"]).toContain(list[0].kind);
    // "Another" brings a different kind of thing each time: the first few are not all the same kind
    expect(new Set(kinds(list).slice(0, 4)).size).toBeGreaterThan(1);
  });

  it("an elder's thought waiting comes in the people's turn, and only once the design is past its land", () => {
    const d = halfGrown();
    d.plan.elders.suggestions.push({ id: "s1", at: { x: 1, y: 1 }, name: "Ana", text: "a hedge here?", createdAt: NOW });
    const list = todayNudges(view(d), TODAY_D);
    expect(kinds(list)).toContain("elder");
    expect(list.find((n) => n.kind === "elder")!.go.stage).toBe("elders");
  });

  it("a note from the other partner waits for an answer; one's own does not", () => {
    const d = halfGrown();
    d.plan.notes.push({ id: "n1", at: { x: 1, y: 1 }, by: "b", text: "here?", createdAt: NOW, replies: [] });
    expect(kinds(todayNudges(view(d), TODAY_D))).toContain("note");
    expect(kinds(todayNudges(view(d, { role: "partner", seat: "b", guestId: "b" }), TODAY_D))).not.toContain("note");
    d.plan.notes[0].agreedAt = NOW;
    expect(kinds(todayNudges(view(d), TODAY_D))).not.toContain("note");
  });

  it("every nudge leads to a stage this person has", () => {
    const designs = [landDesign("bare"), landDesign("hectare"), halfGrown(), weddingIn(10), weddingIn(null), weddingIn(-30)];
    for (const d of designs) {
      const has = new Set(stagesFor("partner", d.plan.kind, !!d.plan.plantingDay, designingAlone(d.plan), !!d.plan.couple.together).map((s) => s.id));
      for (const n of todayNudges(view(d), TODAY_D)) expect(has.has(n.go.stage), `${n.id} -> ${n.go.stage}`).toBe(true);
    }
  });
});

describe("a wedding at each distance from its day", () => {
  const first = (days: number | null) => todayNudges(view(weddingIn(days)), TODAY_D);

  it("the eve and the print pack come first the day before", () => {
    expect(kinds(first(1)).slice(0, 2)).toEqual(["eve", "print"]);
  });

  it("the print pack comes first within two weeks", () => {
    expect(first(10)[0].kind).toBe("print");
    expect(kinds(first(20))).not.toContain("print");
  });

  it("households not yet visited, and words not yet written, as the day nears", () => {
    const d = weddingIn(30);
    d.plan.couple.seats.a.vows = undefined;
    const list = todayNudges(view(d), TODAY_D);
    expect(d.circle.households.some((x) => !x.openedAt)).toBe(true);
    expect(kinds(list).slice(0, 2)).toEqual(["visit", "words"]);
    d.circle.households.forEach((x) => (x.openedAt = NOW));
    d.plan.couple.seats.a.vows = { you: "a line" };
    expect(kinds(todayNudges(view(d), TODAY_D))).not.toContain("visit");
    expect(kinds(todayNudges(view(d), TODAY_D))).not.toContain("words");
  });

  it("far from the day, the rite's next stage not yet begun waits its turn after the land", () => {
    const d = weddingIn(200);
    d.plan.couple.seats.a.vows = undefined;
    const list = todayNudges(view(d), TODAY_D);
    expect(kinds(list)).not.toContain("print");
    const rite = list.find((n) => n.kind === "rite");
    expect(rite?.go.stage).toBe("words");
  });

  it("with no day chosen, it offers to choose one when the earlier stages are begun", () => {
    const d = weddingIn(null);
    const list = todayNudges(view(d), TODAY_D);
    const rite = list.find((n) => n.kind === "rite");
    expect(rite?.id).toBe("rite:day");
    expect(rite?.text).toBe(NUDGE.dayDate.text);
  });

  it("after the day, nothing of the rite is asked", () => {
    for (const k of kinds(first(-30))) expect(["eve", "print", "visit", "words", "rite", "nobody"]).not.toContain(k);
  });
});

describe("a person designing alone", () => {
  const d = landDesign("hectare");
  it("is designing alone", () => expect(designingAlone(d.plan)).toBe(true));

  it("is never told 'we', 'us', 'our' or 'the two of you', on any day", () => {
    d.plan.settings.restDay = weekdayOf(TODAY_D);
    for (let i = 0; i < 14; i++) {
      const day = new Date(Date.parse(`${TODAY_D}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
      for (const n of todayNudges(view(d), day)) expect(`${n.text} ${n.why} ${n.label}`).not.toMatch(/\b(we|us|our|ours)\b|two of you/i);
    }
    const rest = todayNudges(view(d), TODAY_D)[0];
    expect(rest.kind).toBe("rest");
    expect(rest.why).toBe(REST.whyOne);
    expect(rest.label).toBe(REST.callOne);
  });
});

describe("a nudge that points at a part of Living on it (lane FINAL2)", () => {
  it("names the section to bring into view, so the tap never does nothing", () => {
    const want: Record<string, string> = { kin: "kin-title", "for-whom": "forwhom", journal: "live-journal", years: "live-years" };
    let seen = 0;
    for (const d of [landDesign("bare"), landDesign("hectare"), halfGrown()]) {
      for (const day of ["2026-11-26", "2027-02-10", "2027-05-01", "2027-08-15"]) {
        for (const n of todayNudges(view(d), day)) {
          if (!(n.kind in want)) continue;
          seen++;
          expect(n.go).toMatchObject({ stage: "living", anchor: want[n.kind] });
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("the season, in every climate", () => {
  const DATES = ["2026-01-15", "2026-04-20", "2026-07-15", "2026-10-15"];
  for (const climate of CLIMATES) {
    for (const hemisphere of ["N", "S"] as const) {
      it(`${climate}, ${hemisphere === "N" ? "north" : "south"}: a plant ready to go in is offered only in its planting seasons`, () => {
        const d = halfGrown();
        d.plan.land.climate = climate;
        d.plan.land.hemisphere = hemisphere;
        const tree = d.plan.items.find((i) => i.role === "orchard" || i.role === "great-tree")!;
        tree.growing = "ready";
        for (const date of DATES) {
          const v = view(d);
          const season = seasonOn(date, hemisphere, v.clock);
          const has = todayNudges(v, date).some((n) => n.kind === "ground" && n.go.id === tree.id);
          expect(has, `${date} is ${season}`).toBe(PLANTING_SEASONS[climate].includes(season));
          if (has) expect(todayNudges(v, date).find((n) => n.kind === "ground")!.text).toMatch(season === "autumn" ? /fall/ : new RegExp(season));
        }
      });
    }
  }

  it("a holiday within two weeks is offered, and not one further away", () => {
    // the winter solstice of 2026 falls on December 21
    const d = halfGrown();
    expect(todayNudges(view(d), "2026-12-12").some((n) => n.kind === "holiday")).toBe(true);
    expect(todayNudges(view(d), "2026-11-26").some((n) => n.kind === "holiday")).toBe(false);
  });

  it("something ripe is offered from what is in the ground", () => {
    const d = halfGrown();
    const apple = d.plan.items.find((i) => i.role === "orchard" && i.plantId)!;
    apple.growing = "ground";
    // fall in the north: an apple's season
    expect(todayNudges(view(d), "2026-10-15").some((n) => n.kind === "ripe" && n.go.id === apple.id)).toBe(true);
  });
});

describe("stable within a day", () => {
  it("gives the same list every time it is asked on the same day", () => {
    const d = halfGrown();
    const a = todayNudges(view(d), TODAY_D);
    const b = todayNudges(view(structuredClone(d)), TODAY_D);
    expect(b).toEqual(a);
    expect(todayNudge(view(d), TODAY_D)).toEqual(a[0]);
  });

  it("turns the forest's gaps from one day to the next, by the design and the land's date", () => {
    const d = halfGrown();
    const firsts = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const day = new Date(Date.parse(`${TODAY_D}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
      firsts.add(todayNudges(view(d), day).find((n) => n.kind === "gauge")!.id);
    }
    expect(firsts.size).toBeGreaterThan(1);
    expect(seedOf("a|2026-11-26")).toBe(seedOf("a|2026-11-26"));
  });
});

describe("only partners have a Today", () => {
  it("gives nothing to an elder, a household or a guest", () => {
    const d = weddingIn(10);
    for (const actor of [ELDER, GUEST, hh("h001")]) expect(todayNudges(view(d, actor), TODAY_D)).toEqual([]);
  });
});

describe("the weekly rest day", () => {
  it("2026-11-29 is a Sunday", () => {
    expect(weekdayOf("2026-11-29")).toBe(0);
    expect(WEEKDAYS[weekdayOf("2026-11-26")]).toBe("Thursday");
  });

  it("comes first on its day, and not the day before or after", () => {
    const d = two(halfGrown());
    d.plan.settings.restDay = 0;
    const on = todayNudges(view(d), "2026-11-29");
    expect(on[0].kind).toBe("rest");
    expect(on[0].text).toBe(REST.today);
    expect(on[0].why).toBe(REST.whyTwo);
    expect(todayNudges(view(d), "2026-11-28")[0].kind).not.toBe("rest");
    expect(todayNudges(view(d), "2026-11-30")[0].kind).not.toBe("rest");
  });

  it("is counted on the land's own clock, at the edges of the day", () => {
    // late Saturday by UTC is already Sunday on a land an hour east, and early Sunday by UTC is still Saturday an hour west
    expect(landToday({ offsetMin: 60 }, new Date("2026-11-28T23:30:00Z"))).toBe("2026-11-29");
    expect(isRestDay(0, landToday({ offsetMin: 60 }, new Date("2026-11-28T23:30:00Z")))).toBe(true);
    expect(isRestDay(0, landToday({ offsetMin: -60 }, new Date("2026-11-28T23:30:00Z")))).toBe(false);
    expect(isRestDay(0, landToday({ offsetMin: -60 }, new Date("2026-11-29T00:30:00Z")))).toBe(false);
    expect(isRestDay(0, landToday({ offsetMin: 840 }, new Date("2026-11-28T10:30:00Z")))).toBe(true);
    expect(isRestDay(6, landToday({ offsetMin: -720 }, new Date("2026-11-29T11:00:00Z")))).toBe(true);
    expect(isRestDay(undefined, "2026-11-29")).toBe(false);
  });

  it("is kept by settings.set, cleared with null, and refuses a day that is not one", () => {
    let d = landDesign("bare");
    d = applyStep(d, { step: "settings.set", restDay: 3 }, PA, { now: NOW, id: () => "x" }).docs;
    expect(d.plan.settings.restDay).toBe(3);
    d = applyStep(d, { step: "settings.set", holidays: true }, PA, { now: NOW, id: () => "x" }).docs;
    expect(d.plan.settings.restDay).toBe(3);
    d = applyStep(d, { step: "settings.set", restDay: null }, PA, { now: NOW, id: () => "x" }).docs;
    expect("restDay" in d.plan.settings).toBe(false);
    expect(stepSchema.safeParse({ step: "settings.set", restDay: 7 }).success).toBe(false);
    expect(stepSchema.safeParse({ step: "settings.set", restDay: 1.5 }).success).toBe(false);
    expect(stepSchema.safeParse({ step: "settings.set", restDay: 6 }).success).toBe(true);
  });

  it("an old design with no rest day stays valid and simply has none", () => {
    const d = landDesign("bare");
    expect(d.plan.settings.restDay).toBeUndefined();
    expect(todayNudges(view(d), "2026-11-29").some((n) => n.kind === "rest")).toBe(false);
  });

  it("is sent only to the partners, and never into a public copy", () => {
    const d = weddingIn(60);
    d.plan.settings.restDay = 0;
    expect(view(d).plan.settings.restDay).toBe(0);
    for (const actor of [ELDER, GUEST, hh("h001")]) expect(view(d, actor).plan.settings).not.toHaveProperty("restDay");
    const pub = publicCopy(d, { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: NOW, renewedAt: NOW });
    expect(JSON.stringify(pub)).not.toContain("restDay");
  });

  it("cites the books as the canon panels do", () => {
    // the weekly fire has its own pages, and the canon panel of the holidays names them too
    expect(REST_PANEL.source[0]).toBe("Book 8 part 2, Rites of Love (chapter 10, page 129)");
    expect(HOLIDAYS_PANEL.source).toContain(REST_PANEL.source[0]);
    for (const p of REST_PANEL.paraphrase) expect(p).toMatch(/^In the books|^She says/);
  });
});

describe("the copy rules", () => {
  const every = (): string[] => {
    const out: string[] = [];
    const walk = (x: unknown) => {
      if (typeof x === "string") out.push(x);
      else if (typeof x === "function") {
        const r = (x as (...a: string[]) => unknown)("the pear", "fall");
        walk(r);
      } else if (x && typeof x === "object") Object.values(x).forEach(walk);
    };
    walk(TODAY);
    walk(REST);
    walk(NUDGE);
    walk(REST_PANEL.paraphrase);
    out.push(livingGo(true), livingGo(false));
    const designs = [landDesign("bare"), landDesign("hectare"), halfGrown(), weddingIn(1), weddingIn(10), weddingIn(30), weddingIn(null)];
    for (const d of designs) {
      d.plan.settings.restDay = 0;
      for (const day of ["2026-11-29", "2026-12-12", "2026-04-20"]) for (const n of todayNudges(view(d), day)) out.push(n.text, n.why, n.label);
    }
    return out;
  };

  it("uses none of this card's banned words: no tasks, streaks, scores or guilt", () => {
    for (const s of every()) for (const w of TODAY_BANNED) expect(s, s).not.toMatch(new RegExp(`\\b${w}\\b`, "i"));
  });

  it("has no em or en dashes and never says 'we' or 'us'", () => {
    for (const s of every()) {
      expect(s).not.toMatch(/[–—]/);
      expect(s, s).not.toMatch(/\b(we|us)\b/i);
    }
  });

  it("a land design never says wedding, bride, gift or feast; a couple already together never says wedding", () => {
    const lands = [landDesign("bare"), landDesign("hectare"), halfGrown()];
    for (const d of lands) for (const n of todayNudges(view(d), "2026-12-12")) expect(`${n.text} ${n.why} ${n.label}`).not.toMatch(/wedding|bride|gift|feast/i);
    const together = weddingIn(10);
    together.plan.couple.together = true;
    for (const n of todayNudges(view(together), TODAY_D)) expect(`${n.text} ${n.why} ${n.label}`).not.toMatch(/wedding/i);
  });

  it("says plainly that reminding stores nothing on the server and sends nothing", () => {
    expect(TODAY.remindHint).toMatch(/only in this browser/);
    expect(TODAY.remindHint).toMatch(/Nothing is sent/);
  });

  it("never counts what is left: no number of nudges in any line", () => {
    for (const s of [TODAY.title, TODAY.another, TODAY.notToday, TODAY.resting, TODAY.roundAgain]) expect(s).not.toMatch(/\d/);
  });
});

/* ---------------- what this browser keeps ---------------- */

function memStore(): TodayStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe("what this browser keeps", () => {
  it("'Not today' rests until the land's next day", () => {
    const s = memStore();
    expect(restingOn("p", "a", "2026-11-26", s)).toBe(false);
    restUntilTomorrow("p", "a", "2026-11-26", s);
    expect(restingOn("p", "a", "2026-11-26", s)).toBe(true);
    expect(restingOn("p", "a", "2026-11-27", s)).toBe(false);
    expect(restingOn("p", "b", "2026-11-26", s)).toBe(false);
  });

  it("'Remind me here' is on or off, and storage that throws simply forgets", () => {
    const s = memStore();
    setRemind("p", "a", true, s);
    expect(remindOn("p", "a", s)).toBe(true);
    setRemind("p", "a", false, s);
    expect(remindOn("p", "a", s)).toBe(false);
    const broken: TodayStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(remindOn("p", "a", broken)).toBe(false);
    expect(() => setRemind("p", "a", true, broken)).not.toThrow();
    expect(lastVisit("p", "a", broken)).toBeNull();
  });

  it("greets a partner back after a day or more away, or each new day when reminded, and never on a first visit", () => {
    const s = memStore();
    const t0 = Date.parse("2026-11-25T20:00:00Z");
    markVisit("p", "a", t0, "2026-11-25", s);
    const last = lastVisit("p", "a", s);
    expect(last).toEqual({ at: t0, day: "2026-11-25" });
    const at = (hours: number, today: string, remind = false, resting = false) => greetsOnArrival({ last, now: t0 + hours * 3600000, today, remind, resting });
    expect(at(11, "2026-11-26")).toBe(false);
    expect(at(11, "2026-11-26", true)).toBe(true);
    expect(at(2, "2026-11-25", true)).toBe(false);
    expect(at(25, "2026-11-26")).toBe(true);
    expect(at(25, "2026-11-26", false, true)).toBe(false);
    expect(greetsOnArrival({ last: null, now: t0, today: "2026-11-26", remind: true, resting: false })).toBe(false);
  });
});

/* ---------------- the card ---------------- */

function ctxFor(v: View) {
  return { view: v, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
}
function render(el: () => React.ReactElement, v: View): string {
  swap.ctx = ctxFor(v);
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/living" } as never, el()));
  } finally {
    swap.ctx = null;
  }
}

describe("the Today card", () => {
  it("shows one nudge, with Another and Not today, and the daily companions, to a partner", () => {
    const v = view(halfGrown());
    const html = render(() => h(TodayCard, { today: TODAY_D }), v);
    const first = todayNudges(v as TodayView, TODAY_D)[0];
    expect(html).toContain(TODAY.title);
    expect(html).toContain(first.text.replace(/'/g, "&#x27;").replace(/"/g, "&quot;"));
    expect(html).toContain(TODAY.another);
    expect(html).toContain(TODAY.notToday);
    expect(html).toContain(TODAY.silence);
    expect(html).toContain(TODAY.domain);
    expect(html).toContain(TODAY.restChoose);
    expect(html).toContain(TODAY.remind);
    // never more than one nudge on screen
    expect(html.match(/data-today-nudge=/g)).toHaveLength(1);
  });

  it("names the rest day once it is chosen, and on that day offers a gathering or simply rest", () => {
    const d = halfGrown();
    d.plan.settings.restDay = 0;
    const html = render(() => h(TodayCard, { today: "2026-11-29" }), view(d));
    expect(html).toContain(TODAY.restIs("Sunday"));
    expect(html).toContain(REST.today);
    expect(html).toContain(REST.call);
    expect(html).toContain(REST.rest);
  });

  it("is not shown to an elder, a household or a guest, and Living on it carries it for the partners only", () => {
    const d = weddingIn(60);
    for (const actor of [ELDER, GUEST, hh("h001")]) expect(render(() => h(TodayCard, { today: TODAY_D }), view(d, actor))).toBe("");
    expect(render(() => h(LivingStage), view(d))).toContain(TODAY.title);
    expect(render(() => h(LivingStage), view(d, hh("h001")))).not.toContain(TODAY.title);
    expect(render(() => h(LivingStage), view(d, GUEST))).not.toContain(TODAY.title);
  });
});

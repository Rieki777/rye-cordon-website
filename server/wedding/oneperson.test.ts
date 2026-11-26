/*
 * The words a land design speaks. One person designing a land on their own is
 * never spoken to as two: no "the two of you", "us", "our" or "your beloved",
 * on any stage, before or after a planting day. And a land design's circle,
 * day, print and invitation never borrow a wedding's words: no couple, gift,
 * feast, guest cards, claimed, wedding, bride or "wedding mound" (the mound
 * itself is the land's own gathering rise and stays), for its designer, a
 * household or a guest. Every stage is rendered whole, inside its frame, from
 * the sample with every word a person wrote taken out, so only the app's own
 * words are read. Also here: the phone sheet gives focus back to what opened it.
 */

import React, { createElement as h, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { viewFor } from "../../shared/wedding/view";
import { stagesFor } from "../../shared/wedding/stages";
import { designingAlone, noteBy } from "../../shared/wedding/terms";
import { dayWords } from "../../shared/wedding/dayWords";
import type { Actor, Day, Docs } from "../../shared/wedding/types";

(globalThis as { React?: unknown }).React = React;

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  // usePace reads the real context inside the store, so it is stood in for too
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import Shell from "../../client/src/components/wedding/journey/Shell";
import PlaceStage from "../../client/src/components/wedding/journey/PlaceStage";
import DesignStage from "../../client/src/components/wedding/plan/DesignStage";
import EldersStage from "../../client/src/components/wedding/journey/EldersStage";
import VisitingStage from "../../client/src/components/wedding/circle/VisitingStage";
import InvitationStage from "../../client/src/components/wedding/circle/InvitationStage";
import CircleStage from "../../client/src/components/wedding/circle/CircleStage";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import DayStage from "../../client/src/components/wedding/day/DayStage";
import PrintStage from "../../client/src/components/wedding/day/PrintStage";
import LivingStage from "../../client/src/components/wedding/ring/LivingStage";
import SettingsStage from "../../client/src/components/wedding/journey/SettingsStage";
import ItemPanel from "../../client/src/components/wedding/plan/ItemPanel";
import { ChildCards } from "../../client/src/components/wedding/ring/ChildCards";
import { openerNow } from "../../client/src/components/wedding/plan/DetailSheet";

const VIEWS: Record<string, ComponentType> = {
  place: PlaceStage,
  design: DesignStage,
  elders: EldersStage,
  visiting: VisitingStage,
  invitation: InvitationStage,
  circle: CircleStage,
  festivities: FestivitiesStage,
  day: DayStage,
  print: PrintStage,
  living: LivingStage,
  settings: SettingsStage,
};
const ACTORS: Record<"partner" | "household" | "guest", Actor> = {
  partner: { role: "partner", seat: "a", guestId: "t-a" },
  household: { role: "household", householdId: "h003", guestId: "t-h" },
  guest: { role: "guest", guestId: "t-g" },
};

/** a tree that is open to bring, and one that is a plain plant, for the pages of one thing */
const TREE = "i010";

/**
 * A land begun by one person, with every word a person wrote taken out: the
 * labels say only what each thing is, and the notes, the praise, the offers,
 * the rhymes and the places say nothing. Nobody has joined. The mound stays:
 * it is where a planting day's reader stands.
 */
function aloneLand(d: Docs): void {
  d.plan.kind = "land";
  d.plan.name = "Hill Farm";
  delete d.plan.plantingDay;
  d.plan.couple.seats.b.joined = false;
  delete d.plan.couple.seats.a.name;
  delete d.plan.couple.seats.b.name;
  delete d.plan.couple.howWeMet;

  d.plan.items.forEach((i, n) => {
    i.label = `planting ${n + 1}`;
    i.gift = { open: false };
    delete i.round;
    delete i.growing;
    if (i.childName) i.childName = "Ash";
  });
  d.plan.notes = [];
  d.plan.elders = { suggestions: [] };
  d.plan.land.places = (d.plan.land.places ?? []).map((p) => ({ id: p.id, name: "The field" }));
  d.circle = { ...d.circle, households: [], claims: [], offers: [], rhymes: [], songs: [], gatherings: [] };
  d.day = { ...d.day, phase: "before", planted: [], arrived: [] };
  d.after.journal = [];
  d.after.kin = [];
  d.plan.settings.holidays = true;
  d.priv.addons = { "child-tree": true, remembrance: true };
}

/** the same land after it called a planting day, still with one person designing it: its people are asked, and some bring things */
function calledLand(d: Docs): void {
  const households = d.circle.households.map((hh) => ({ ...hh, praise: "They keep a fine garden." }));
  const claims = d.circle.claims.filter((c) => !c.pending).map((c) => ({ ...c, note: undefined }));
  aloneLand(d);
  d.plan.plantingDay = true;
  for (const i of d.plan.items) i.gift = { open: true };
  d.circle.households = households.map(({ wishItemId: _w, ...hh }) => hh);
  d.circle.claims = claims.filter((c) => d.plan.items.some((i) => i.id === c.itemId));
}

const text = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
/** what the aria labels and other attributes say, which a screen reader reads aloud */
const said = (html: string) => Array.from(html.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)"/g), (m) => m[1]).join(" ");
/** the books' own chapter titles, under "From the books" and in a panel's sources, are the books' words and are not read here */
const withoutSources = (html: string) =>
  html.replace(/<ul[^>]*aria-label="Sources"[^>]*>[\s\S]*?<\/ul>/g, "").replace(/<p class="wr-hint m-0"><span class="block">From the books: [\s\S]*?<\/p>/g, "");
const all = (html: string) => `${text(withoutSources(html))} ${said(html)}`.replace(/&#x27;/g, "'");

function page(path: string, who: keyof typeof ACTORS, tweak: (d: Docs) => void, El: ComponentType, phase?: Day["phase"]): string {
  const d = demoDocs();
  tweak(d);
  if (phase) d.day.phase = phase;
  swap.ctx = { view: viewFor(d, ACTORS[who]), act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, h(Shell, null, h(El))));
  } finally {
    swap.ctx = null;
  }
}

/** every stage this person has, with the page of one thing on the circle and in Living on it */
function everyPage(who: keyof typeof ACTORS, tweak: (d: Docs) => void, called: boolean): [string, string][] {
  const out: [string, string][] = [];
  for (const s of stagesFor(ACTORS[who].role, "land", called)) {
    const paths = [`/w/test/${s.id}`];
    if (s.id === "living" || s.id === "circle") paths.push(`/w/test/${s.id}/${TREE}`);
    for (const path of paths) out.push([path, all(page(path, who, tweak, VIEWS[s.id]))]);
    if (s.id === "day") for (const phase of ["speech", "planting", "done"] as const) out.push([`${s.id} (${phase})`, all(page(`/w/test/day`, who, tweak, DayStage, phase))]);
  }
  return out;
}

/** "the two of you" and its kin, each with a little of what is around it, so a failure says where */
const TWO = /.{0,40}(the two of you|both of you|your beloved|each other|\bus\b|\bour\b|couple).{0,40}/gi;
const WEDDING = /.{0,40}(couple|gifts?\b|feast|guest cards?|claimed|wedding|bride).{0,40}/gi;

describe("one person designing a land alone", () => {
  it("is never spoken to as two, on any stage, before a planting day is called", () => {
    const pages = everyPage("partner", aloneLand, false);
    expect(pages.length).toBeGreaterThanOrEqual(7);
    for (const [path, t] of pages) expect(t.match(TWO) ?? [], path).toEqual([]);
  });

  it("is never spoken to as two after calling a planting day either", () => {
    for (const [path, t] of everyPage("partner", calledLand, true)) expect(t.match(TWO) ?? [], path).toEqual([]);
  });

  it("is never spoken to as two in a thing's details, or in the child cards opened", () => {
    const d = demoDocs();
    aloneLand(d);
    swap.ctx = { view: viewFor(d, ACTORS.partner), act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
    try {
      for (const id of [TREE, d.plan.items.find((i) => i.role === "pond")!.id]) {
        const item = d.plan.items.find((i) => i.id === id)!;
        const html = renderToStaticMarkup(h(Router, { ssrPath: "/w/test/design" } as never, h(ItemPanel, { item, plan: d.plan, seat: "a", years: 20, notes: [], taken: 0, onGone: () => {}, onSelect: () => {}, onStamp: () => {} })));
        expect(all(html).match(TWO) ?? [], id).toEqual([]);
      }
      const cards = all(renderToStaticMarkup(h(Router, { ssrPath: "/w/test/living" } as never, h(ChildCards, { open: true }))));
      expect(cards).toContain("Keep a note, just for me");
      expect(cards.match(TWO) ?? []).toEqual([]);
    } finally {
      swap.ctx = null;
    }
  });

  it("speaks as I to the people asked, and as we once someone has joined", () => {
    const d = demoDocs();
    calledLand(d);
    expect(designingAlone(d.plan)).toBe(true);
    expect(dayWords(d.plan).invitation.heading).toBe("Come and plant with me");
    expect(dayWords(d.plan).visiting.title).toBe("Who I ask");
    d.plan.couple.seats.b.joined = true;
    expect(designingAlone(d.plan)).toBe(false);
    expect(dayWords(d.plan).invitation.heading).toBe("Come and plant with us");
    // a wedding is always two, even before the second one opens the link
    d.plan.kind = "wedding";
    d.plan.couple.seats.b.joined = false;
    expect(designingAlone(d.plan)).toBe(false);
  });
});

describe("one person's stage names, their planting day card and their notes", () => {
  it("names the stage Who I ask for one person, and Who we ask for two", () => {
    const visiting = (alone: boolean) => stagesFor("partner", "land", true, alone).find((s) => s.id === "visiting")?.title;
    expect(visiting(true)).toBe("Who I ask");
    expect(visiting(false)).toBe("Who we ask");
    // a wedding's stage keeps its own name, alone or not
    expect(stagesFor("partner", "wedding", false, true).find((s) => s.id === "visiting")?.title).toBe("The visiting");
    const d = demoDocs();
    calledLand(d);
    expect(dayWords(d.plan).visitingName).toBe("Who I ask");
    d.plan.couple.seats.b.joined = true;
    expect(dayWords(d.plan).visitingName).toBe("Who we ask");
  });

  it("never says we in the stage row, the planting day card, the elder's view or the land form", () => {
    const WE = /.{0,40}\b(we|We)\b.{0,40}/g;
    const called = page("/w/test/design", "partner", calledLand, DesignStage);
    expect(called).toContain("Who I ask");
    expect(called).toContain("Open who I ask");
    expect(called).not.toContain("Who we ask");
    const before = page("/w/test/design", "partner", aloneLand, DesignStage);
    expect(before).toContain("Calling one adds four parts for you: Who I ask");
    const elder = (() => {
      const d = demoDocs();
      aloneLand(d);
      swap.ctx = { view: viewFor(d, { role: "elder", guestId: "t-e" }), act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
      try {
        return all(renderToStaticMarkup(h(Router, { ssrPath: "/w/test/elders" } as never, h(Shell, null, h(EldersStage)))));
      } finally {
        swap.ctx = null;
      }
    })();
    expect(elder).toContain("A few things I would love your answer to");
    expect(elder.match(WE) ?? []).toEqual([]);
  });

  it("signs a note with a name, with me for its own writer, and never with a seat word", () => {
    const d = demoDocs();
    aloneLand(d);
    const note = { by: "partner" as const, seat: "a" as const, name: "the Goddess" };
    expect(noteBy(d.plan, note, "a")).toBe("me");
    expect(noteBy(d.plan, note)).toBe("");
    d.plan.couple.seats.a.name = "Ash";
    expect(noteBy(d.plan, note)).toBe("Ash");
    // a household's note keeps the name it gave, and a wedding signs as it always has
    expect(noteBy(d.plan, { by: "guest", name: "The river house" }, "a")).toBe("The river house");
    d.plan.kind = "wedding";
    expect(noteBy(d.plan, note, "a")).toBe("the Goddess");
  });
});

describe("a land design's planting day and circle", () => {
  it("never borrows a wedding's words, for its designer, a household or a guest", () => {
    const seen = new Set<string>();
    for (const who of ["partner", "household", "guest"] as const) {
      for (const [path, t] of everyPage(who, calledLand, true)) {
        if (/\/(invitation|circle|day|print|visiting)|day \(/.test(path)) seen.add(path.split("/").slice(3, 4)[0] ?? path);
        expect(t.match(WEDDING) ?? [], `${who} ${path}`).toEqual([]);
      }
    }
    // the circle, the day, the print and the invitation were all read
    for (const s of ["invitation", "circle", "day", "print", "visiting"]) expect([...seen].some((p) => p.startsWith(s)), s).toBe(true);
  });

  it("names what a household brings, and where it stands, in its own words", () => {
    // a tree nobody is bringing yet, so its form to bring it shows
    const d = demoDocs();
    calledLand(d);
    const open = d.plan.items.find((i) => i.role === "orchard" && i.qty === 1 && !d.circle.claims.some((c) => c.itemId === i.id))!;
    const t = all(page(`/w/test/circle/${open.id}`, "household", calledLand, CircleStage));
    expect(t).toContain("Everything to bring");
    expect(t).toContain("A note for Hill Farm, if you like");
    expect(t).toContain("Email, if you like. Only the person designing Hill Farm sees it.");
    const circle = all(page("/w/test/circle", "household", calledLand, CircleStage));
    expect(circle).toContain("What to bring");
    expect(circle).toContain("tell me here");
    expect(circle).toContain("Nothing here is bought or sold. What people bring is trees, tools and helping hands.");
    expect(circle).not.toContain("money");
  });
});

/* ---------------- the phone sheet gives focus back ---------------- */

describe("the phone sheet's focus", () => {
  it("goes back to the very element that opened it while it is still on the page", () => {
    const el = { isConnected: true, focus() {} } as unknown as Element & { focus: () => void };
    expect(openerNow(el, "i010", { querySelector: () => null } as unknown as Document)).toBe(el);
  });

  it("finds the same map spot again when the map drew it anew, and gives up quietly when it is gone", () => {
    const gone = { isConnected: false, focus() {} } as unknown as Element & { focus: () => void };
    const again = { focus() {} };
    const asked: string[] = [];
    const doc = { querySelector: (q: string) => (asked.push(q), again) } as unknown as Document;
    expect(openerNow(gone, "i010", doc)).toBe(again);
    expect(asked).toEqual(['[data-hit="i010"]']);
    expect(openerNow(gone, null, doc)).toBeNull();
    expect(openerNow(null, null, doc)).toBeNull();
  });
});

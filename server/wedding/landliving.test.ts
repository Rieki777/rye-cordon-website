/*
 * Living on a land design from its first day, its gatherings once it calls a
 * planting day, and the remembrance tree. The stage lists, the living map and
 * a tree's page rendered for a land design with no circle, the festivities as
 * "Gatherings", and the remembrance mark: kept by the reducer, sent to the
 * partners only, and never in a public copy.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { leaks, publicCopy } from "../../shared/wedding/commons";
import { DAYS, LAND_COPY, REMEMBRANCE, STAGE_COPY } from "../../shared/wedding/copy";
import { stagesFor } from "../../shared/wedding/stages";
import { stepSchema } from "../../shared/wedding/steps";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, Docs, Item, Shared, View } from "../../shared/wedding/types";
import { ELDER, GUEST, PA, freshWedding, hh, itemIn, makeCtx, run } from "./testkit";

(globalThis as { React?: unknown }).React = React;

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});

import LivingStage from "../../client/src/components/wedding/ring/LivingStage";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import TreePage, { isRemembrance, readRemembrance, remembranceText } from "../../client/src/components/wedding/ring/TreePage";
import { inGroundIds } from "../../client/src/components/wedding/ring/helpers";
import { remembranceChoice, singleItem } from "../../client/src/components/wedding/plan/helpers";

const ACTORS: Record<string, Actor> = {
  partner: { role: "partner", seat: "a", guestId: "t-a" },
  household: { role: "household", householdId: "h003", guestId: "t-h" },
  guest: { role: "guest", guestId: "t-g" },
  elder: { role: "elder", guestId: "t-e" },
};

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
}

function renderAt(path: string, el: (d: Docs) => ReactElement, who: keyof typeof ACTORS, tweak?: (d: Docs) => void): string {
  const docs = demoDocs();
  tweak?.(docs);
  swap.ctx = ctxFor(viewFor(docs, ACTORS[who]));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, el(docs)));
  } finally {
    swap.ctx = null;
  }
}

const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
/** the canon panels' source lines (book and chapter) are the books' own titles */
const withoutSources = (html: string) => html.replace(/<ul[^>]*aria-label="Sources"[^>]*>[\s\S]*?<\/ul>/g, "");

/** a homestead designed alone: no planting day, no circle, nothing planted, and the sample's own wedding words taken out */
const alone = (d: Docs) => {
  d.plan.kind = "land";
  d.plan.name = "Hill Farm";
  delete d.plan.plantingDay;
  d.plan.couple.seats.b.joined = false;
  for (const i of d.plan.items) {
    i.label = i.label.replace(/wedding\s*/gi, "");
    i.gift = { open: false };
    delete i.growing;
    if (i.childName) i.childName = "Ash";
  }
  d.circle = { ...d.circle, households: [], claims: [], offers: [], rhymes: [], songs: [], gatherings: [] };
  d.day = { ...d.day, phase: "before", planted: [], arrived: [] };
  delete d.day.date;
  d.after.journal = d.after.journal.filter((j) => j.by === "partner");
  d.plan.settings.holidays = true;
};
const called = (d: Docs) => {
  alone(d);
  d.plan.plantingDay = true;
};

/* ---------------- the stage lists ---------------- */

describe("the stages of a land design", () => {
  const titles = (role: Actor["role"], plantingDay = false) => stagesFor(role, "land", plantingDay).map((s) => s.title);

  it("gives its partners Living on it from the first day, before any planting day", () => {
    expect(titles("partner")).toEqual(["The land", "The design", "Other eyes", "Print", "Living on it", "Settings"]);
  });

  it("adds who we ask, the circle, gatherings and the planting day once one is called", () => {
    expect(titles("partner", true)).toEqual(["The land", "The design", "Other eyes", "Who we ask", "The circle", "Gatherings", "The planting day", "Print", "Living on it", "Settings"]);
  });

  it("gives a household or guest nothing before a planting day, and living on it and gatherings after", () => {
    for (const role of ["household", "guest"] as const) {
      expect(titles(role)).toEqual([]);
      expect(titles(role, true)).toEqual(["Your invitation", "The circle", "Gatherings", "The planting day", "Living on it"]);
    }
  });

  it("gives other eyes only other eyes, called or not", () => {
    expect(titles("elder")).toEqual(["Other eyes"]);
    expect(titles("elder", true)).toEqual(["Other eyes"]);
  });

  it("leaves a wedding's stages and names as they were", () => {
    const w = stagesFor("partner", "wedding").map((s) => s.title);
    expect(w).toContain("The festivities");
    expect(w).toContain("The living map");
    expect(w).not.toContain("Gatherings");
    expect(w).not.toContain("Living on it");
  });
});

/* ---------------- living on it, alone ---------------- */

describe("living on a land design with no planting day", () => {
  const page = (who: keyof typeof ACTORS = "partner", tweak: (d: Docs) => void = alone) => renderAt("/w/test/living", () => h(LivingStage), who, tweak);

  it("is called Living on it and counts the design as it is, with nothing in the ground yet", () => {
    const t = text(page());
    expect(t).toContain(LAND_COPY.living.title);
    expect(t).toMatch(/\d+ plantings[^.]* in the design\. None is in the ground yet\./);
    expect(t).toContain(LAND_COPY.livingAlone.now);
    expect(t).toContain(LAND_COPY.livingAlone.every);
  });

  it("says nothing of a wedding, guests, gifts or a day, and nothing that needs a circle", () => {
    const t = text(withoutSources(page()));
    expect(t.match(/.{30}(wedding|guests?\b|gifts?\b|planting day|wedding day|on the day|brought by|who brought|what you brought).{30}/gi) ?? []).toEqual([]);
    // no gathering can be called: there is no one to call
    expect(t).not.toContain("Call a gathering");
    expect(t).not.toContain("Gatherings on the calendar");
  });

  it("still gives the journal, the days after, the year, kin, who the land is for and remembrance", () => {
    const t = text(page(undefined, (d) => (alone(d), (d.priv.addons = { "child-tree": true }))));
    for (const s of ["The trees and their journals", "Notes for the whole land", DAYS.title, DAYS.silence.title, DAYS.beloved.alone, DAYS.ripe.title, DAYS.tending.title, "The next holiday", "My kin, remembered by name", "Who this land is for", REMEMBRANCE.card, "Welcoming a child"])
      expect(t, s).toContain(s);
    // the first night and the two nights apart are a wedding's
    expect(t).not.toContain("first night");
  });

  it("counts a plant a partner marked in the ground, and the map draws it planted", () => {
    const html = page("partner", (d) => {
      alone(d);
      d.plan.items.find((i) => i.id === "i010")!.growing = "ground";
    });
    expect(text(html)).toMatch(/\d+ plantings[^.]* in the design\. 1 planting is in the ground\./);
    expect(text(html)).toContain("in the ground");
  });

  it("is not given to a household or a guest before the planting day", () => {
    for (const who of ["household", "guest"] as const) expect(stagesFor(who, "land", false).some((s) => s.id === "living")).toBe(false);
  });

  it("keeps the planting day wording once one is called", () => {
    expect(text(page("partner", called))).toMatch(/plantings[^.]* wait for the planting day/);
  });

  it("counts in the ground for a land design from both the day and the mark, and for a wedding from the day only", () => {
    const items = [{ id: "a", role: "orchard", growing: "ground" }, { id: "b", role: "orchard" }, { id: "c", role: "pond", growing: "ground" }] as Item[];
    expect(inGroundIds({ kind: "land", items }, ["b"]).sort()).toEqual(["a", "b"]);
    expect(inGroundIds({ kind: "wedding", items }, ["b"])).toEqual(["b"]);
  });
});

/* ---------------- a tree's page, alone ---------------- */

describe("a tree's page on a land design with no planting day", () => {
  const tree = (id: string, who: keyof typeof ACTORS, tweak: (d: Docs) => void = alone) =>
    renderAt(`/w/test/living/${id}`, (d) => h(TreePage, { item: d.plan.items.find((i) => i.id === id)!, nowYear: 2030 }), who, tweak);

  it("says where it stands and lets a partner mark it in the ground, with no word of who brought it", () => {
    const t = text(tree("i010", "partner"));
    expect(t).toContain("Where it is");
    expect(t).toContain("In the design, and not in the ground yet.");
    expect(t).toContain("It is in the ground");
    expect(t).toContain("Back to Living on it");
    expect(t).not.toMatch(/who brought|brought by|wedding|planting day|guest|gift/i);
  });

  it("says a marked plant is in the ground and offers to take it back", () => {
    const t = text(tree("i010", "partner", (d) => (alone(d), (d.plan.items.find((i) => i.id === "i010")!.growing = "ground"))));
    expect(t).toContain("In the ground.");
    expect(t).toContain("Take it back out of the ground");
    expect(t).not.toContain("Not in the ground yet");
  });
});

/* ---------------- gatherings ---------------- */

describe("gatherings on a land design that called a planting day", () => {
  const fest = (who: keyof typeof ACTORS, tweak: (d: Docs) => void) => text(withoutSources(renderAt("/w/test/festivities", () => h(FestivitiesStage), who, tweak)));

  it("is called Gatherings and speaks of the year, never of a wedding or the ten days before it", () => {
    for (const who of ["partner", "household", "guest"] as const) {
      const t = fest(who, called);
      expect(t).toContain(LAND_COPY.festivities.title);
      expect(t).toContain(LAND_COPY.festivities.lead);
      expect(t).toContain(LAND_COPY.games.title);
      expect(t, who).not.toMatch(/wedding|ten days|two weeks|before the day|festivities/i);
    }
  });

  it("gives a partner the calendar and the form", () => {
    const t = fest("partner", called);
    expect(t).toContain(LAND_COPY.calendar);
    expect(t).toContain("Add a gathering");
  });

  it("leaves a wedding's festivities as they were", () => {
    const t = fest("partner", () => {});
    expect(t).toContain(STAGE_COPY.festivities.title);
    expect(t).toContain("The games of the ten days");
  });
});

/* ---------------- the remembrance tree ---------------- */

describe("a remembrance tree", () => {
  const fresh = () => {
    const d = freshWedding();
    d.plan.kind = "land";
    return d;
  };
  const tree = () => itemIn({ role: "great-tree", plantId: "oak", label: "the oak by the gate", gift: { open: false }, remembrance: true } as never);

  it("is kept by the reducer on a plant, and never on a place", () => {
    const r = run(fresh(), { step: "item.add", item: tree() }, PA);
    expect(r.docs.plan.items.find((i) => i.id === r.id)?.remembrance).toBe(true);
    const pond = run(fresh(), { step: "item.add", item: itemIn({ role: "pond", label: "the pond", remembrance: true } as never) }, PA);
    expect(pond.docs.plan.items.find((i) => i.id === pond.id)?.remembrance).toBeUndefined();
  });

  it("can be taken off again, and leaves no false behind", () => {
    const a = run(fresh(), { step: "item.add", item: tree() }, PA);
    const b = run(a.docs, { step: "item.update", id: a.id, patch: { remembrance: false } }, PA);
    expect("remembrance" in b.docs.plan.items.find((i) => i.id === a.id)!).toBe(false);
  });

  it("is an optional mark: an item without it is still a valid step, and anything but a boolean is refused", () => {
    expect(stepSchema.safeParse({ step: "item.add", item: itemIn() }).success).toBe(true);
    expect(stepSchema.safeParse({ step: "item.add", item: tree() }).success).toBe(true);
    expect(stepSchema.safeParse({ step: "item.add", item: { ...tree(), remembrance: "yes" } }).success).toBe(false);
  });

  /** a land design that has called its day, with a remembrance tree, its kept words and a guest who holds it */
  const withWords = () => {
    const ctx = makeCtx();
    let d = fresh();
    d.plan.plantingDay = true;
    const go = (step: Record<string, unknown>, actor: Actor) => {
      const r = run(d, step, actor, ctx);
      d = r.docs;
      return r;
    };
    const id = go({ step: "item.add", item: tree() }, PA).id!;
    go({ step: "journal.add", itemId: id, private: true, text: remembranceText("Grandmother Elsbeth", "She kept bees on the hill.") }, PA);
    return { d, id };
  };

  it("is sent to the partners only: anyone else sees an ordinary tree and never the kept words", () => {
    const { d, id } = withWords();
    const mine = viewFor(d, PA);
    expect(mine.plan.items.find((i) => i.id === id)?.remembrance).toBe(true);
    expect(mine.after.journal.some((j) => j.text.includes("Elsbeth"))).toBe(true);
    for (const actor of [ELDER, GUEST, hh("h1")]) {
      const v = viewFor(d, actor);
      const it = v.plan.items.find((i) => i.id === id)!;
      expect(it, actor.role).toBeDefined();
      expect("remembrance" in it, actor.role).toBe(false);
      expect(JSON.stringify(v), actor.role).not.toMatch(/Elsbeth|remembrance/i);
    }
  });

  it("is never in a public copy, and leaks would name the mark if it were", () => {
    const { d } = withWords();
    const shared: Shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z" };
    const pub = publicCopy(d, shared);
    expect(JSON.stringify(pub)).not.toMatch(/remembrance|Elsbeth/i);
    expect(pub.items.some((i) => i.plantId === "oak")).toBe(true);
    expect(leaks(pub, d)).toEqual([]);
    const tainted = structuredClone(pub) as unknown as { items: Record<string, unknown>[] };
    tainted.items[0].remembrance = true;
    expect(leaks(tainted as never, d).length).toBeGreaterThan(0);
  });

  it("is placed from the design as an ordinary great tree for this land, closed to gifts", () => {
    const d = fresh();
    const c = remembranceChoice(d.plan.land)!;
    expect(c).toMatchObject({ kind: "plant", role: "great-tree", remembrance: true });
    const it = singleItem(c, { x: 10, y: 10 }, { ...d.plan, kind: "wedding" })!;
    expect(it.remembrance).toBe(true);
    expect(it.gift).toEqual({ open: false });
    expect(it.label).not.toMatch(/remembrance/i);
    // an ordinary choice makes an ordinary tree
    expect(singleItem({ kind: "plant", role: "great-tree", plantId: c.plantId }, { x: 10, y: 10 }, d.plan)!.remembrance).toBeUndefined();
  });

  it("keeps a name and a few words as one private note, and reads them back", () => {
    const t = remembranceText("  Elsbeth. ", " She kept bees. ");
    expect(t).toBe(`${REMEMBRANCE.prefix} Elsbeth.\nShe kept bees.`);
    expect(readRemembrance(t)).toEqual({ name: "Elsbeth", words: "She kept bees." });
    expect(readRemembrance(remembranceText("Elsbeth", ""))).toEqual({ name: "Elsbeth", words: "" });
    expect(isRemembrance({ private: true, text: t })).toBe(true);
    expect(isRemembrance({ private: false, text: t })).toBe(false);
  });

  const page = (who: keyof typeof ACTORS, words = true) =>
    renderAt(
      "/w/test/living/i010",
      (d) => h(TreePage, { item: d.plan.items.find((i) => i.id === "i010")!, nowYear: 2030 }),
      who,
      (d) => {
        called(d);
        d.plan.items.find((i) => i.id === "i010")!.remembrance = true;
        if (words) d.after.journal.push({ id: "jr1", itemId: "i010", name: "Sarah", by: "partner", seat: "a", text: remembranceText("Elsbeth", "She kept bees."), createdAt: "2028-05-02T10:00:00.000Z", private: true });
      },
    );

  it("shows its partners a quiet card with the books' telling, the law and the kept words, listed once", () => {
    const html = page("partner");
    const t = text(html);
    for (const s of [REMEMBRANCE.treeTitle, REMEMBRANCE.treeLine, REMEMBRANCE.treeBooks, REMEMBRANCE.law, REMEMBRANCE.change, REMEMBRANCE.unmark]) expect(t, s).toContain(s);
    // once a name is kept the card shows it with a quiet Change, not an empty form under it
    for (const s of [REMEMBRANCE.nameLabel, REMEMBRANCE.wordsLabel, REMEMBRANCE.keep]) expect(t, s).not.toContain(s);
    expect(t).toContain("Elsbeth");
    expect(t).toContain("She kept bees.");
    // the kept words are on the card, not again in the notes below
    expect(html.match(/She kept bees\./g)).toHaveLength(1);
    expect(t).not.toMatch(/headstone|afterlife|heaven|grave/i);
  });

  it("shows nobody else the card or the words", () => {
    for (const who of ["household", "guest", "elder"] as const) {
      const t = text(page(who));
      expect(t, who).not.toContain(REMEMBRANCE.treeTitle);
      expect(t, who).not.toContain("Elsbeth");
    }
  });
});

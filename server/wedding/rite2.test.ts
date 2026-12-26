/*
 * The second pass over the lived wedding: text that keeps itself as it is
 * typed, a waiting delete shown on every stage, what an elder learns back,
 * the shorter "Leave a thought about" menu, closed links for the circle,
 * where a partner lands, the open guest link that asks before it closes,
 * the tree page's first year, counts written one way, and the light page
 * that opens a link.
 */

import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import type { WeddingCtx } from "../../client/src/components/wedding/store";
import { createKeeper, KEEP_REST_MS, type KeepState } from "../../client/src/components/wedding/kit/Kept";
import { num } from "../../client/src/components/wedding/kit/num";
import { keepsAlive, keyFromHash } from "../../client/src/components/wedding/api";
import { deleteWaitWords, DELETE_WAIT_MS } from "../../client/src/components/wedding/journey/deleteWait";
import { aboutGroups, aboutSpot, whereOnMap, WHOLE_DESIGN } from "../../client/src/components/wedding/journey/elderAbout";
import { fingerprint, lastStage, linkRole, rememberLink, rememberStage } from "../../client/src/components/wedding/journey/linkMemory";
import { landingStage, welcomeKey } from "../../client/src/components/wedding/journey/welcome";
import Shell, { Fallback, stageAllowed } from "../../client/src/components/wedding/journey/Shell";
import EldersStage, { DECIDED_WORDS } from "../../client/src/components/wedding/journey/EldersStage";
import { CircleClosed, CIRCLE_CLOSED } from "../../client/src/components/wedding/journey/EnterHelp";
import { addedLine } from "../../client/src/components/wedding/ring/helpers";
import { rowStart, yearOfDay, yearRow } from "../../client/src/components/wedding/ring/photos";
import { countWords } from "../../client/src/components/wedding/day/logic";
import { GUEST_LINK } from "../../client/src/components/wedding/circle/VisitingStage";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { stagesFor } from "../../shared/wedding/stages";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, Docs, Item, Plan, View } from "../../shared/wedding/types";
import type { Step } from "../../shared/wedding/steps";

const held: { ctx: WeddingCtx | null } = { ctx: null };
vi.mock("../../client/src/components/wedding/store", async (orig) => {
  const real = await orig<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => held.ctx ?? real.useWedding() };
});
(globalThis as { React?: typeof React }).React = React;

const NOW = "2026-11-25T10:00:00.000Z";
const partner: Actor = { role: "partner", seat: "a", guestId: "t" };
const partnerB: Actor = { role: "partner", seat: "b", guestId: "u" };
const elder: Actor = { role: "elder", guestId: "e" };
let ids = 0;
const ctx = () => ({ now: NOW, id: () => `x${(++ids).toString(36).padStart(4, "0")}` });

const ctxOf = (view: View): WeddingCtx =>
  ({ view, act: async () => null, busy: false, error: null, clearError: () => {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, ground: null, setGround: async () => false, sample: false, base: "/w/abc123xyz9" }) as unknown as WeddingCtx;

function render(view: View, stage: string, el: ReactElement, withShell = false) {
  held.ctx = ctxOf(view);
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: `/w/abc123xyz9/${stage}` } as never, withShell ? h(Shell, null, el) : el));
  } finally {
    held.ctx = null;
  }
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");

function wedding(): Docs {
  return newDocs("w1", { a: { word: "Goddess", name: "Asha" }, b: { word: "God", name: "Ben" } }, ctx());
}
function step(docs: Docs, s: Step, actor: Actor): Docs {
  return applyStep(docs, s, actor, ctx()).docs;
}

/** A tiny store standing in for localStorage. */
function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

/* ---------------- text that keeps itself ---------------- */

/** Timers a test moves by hand. */
function handTimers() {
  let due: { f: () => void; at: number } | null = null;
  let now = 0;
  return {
    timers: { set: (f: () => void, ms: number) => (due = { f, at: now + ms }), clear: () => (due = null) },
    pass(ms: number) {
      now += ms;
      if (due && due.at <= now) {
        const f = due.f;
        due = null;
        f();
      }
    },
  };
}
const settle = () => new Promise((ok) => setTimeout(ok, 0));

describe("a kept text", () => {
  it("saves once when typing rests, with the newest words, as Our words does", async () => {
    const sent: string[] = [];
    const t = handTimers();
    const k = createKeeper({ save: (s) => (sent.push(s), true), timers: t.timers });
    k.write("W");
    t.pass(300);
    k.write("Wh");
    t.pass(300);
    k.write("What my hands");
    expect(sent).toEqual([]);
    t.pass(KEEP_REST_MS);
    await settle();
    expect(sent).toEqual(["What my hands"]);
    expect(k.dirty).toBe(false);
    expect(KEEP_REST_MS).toBeLessThanOrEqual(1000);
  });

  it("saves at once when the field is left or the page is hidden, and never twice", async () => {
    const sent: string[] = [];
    const t = handTimers();
    const k = createKeeper({ save: (s) => (sent.push(s), true), timers: t.timers });
    k.write("a carved spoon");
    await k.flush();
    t.pass(KEEP_REST_MS * 2);
    await settle();
    expect(sent).toEqual(["a carved spoon"]);
    await k.flush();
    expect(sent).toEqual(["a carved spoon"]);
  });

  it("stays unsaved when the save is refused, says so, and tries again on the next leave", async () => {
    const states: KeepState[] = [];
    let ok = false;
    const sent: string[] = [];
    const k = createKeeper({ save: async (s) => (sent.push(s), ok ? { id: "x" } : null), timers: handTimers().timers, onState: (s) => states.push(s) });
    k.write("words");
    await k.flush();
    expect(k.dirty).toBe(true);
    // what waits can still be read, so a field that goes away hands it on
    expect(k.text).toBe("words");
    expect(states).toContain("trouble");
    ok = true;
    await k.flush();
    expect(k.dirty).toBe(false);
    expect(states.at(-1)).toBe("saved");
    expect(sent).toEqual(["words", "words"]);
  });

  it("keeps typing that arrives while a save is on its way, and sends it after", async () => {
    const sent: string[] = [];
    let release: () => void = () => {};
    const k = createKeeper({
      save: (s) => {
        sent.push(s);
        return s === "first" ? new Promise<boolean>((ok) => (release = () => ok(true))) : true;
      },
      timers: handTimers().timers,
    });
    k.write("first");
    const one = k.flush();
    k.write("first and more");
    const two = k.flush();
    release();
    await one;
    await two;
    expect(sent).toEqual(["first", "first and more"]);
    expect(k.dirty).toBe(false);
  });

  it("asks the browser to finish a small step even as the page closes, never a large one", () => {
    expect(keepsAlive("/do", JSON.stringify({ step: "couple.story", howWeMet: "x" }))).toBe(true);
    expect(keepsAlive("/do", "x".repeat(25_000))).toBe(false);
    expect(keepsAlive("/me", undefined)).toBe(false);
    expect(keepsAlive("/open", "{}")).toBe(false);
  });

  it("is what every story field and the places walked use, and none of them saves only on leaving; the day's form keeps a draft", () => {
    const root = path.resolve(__dirname, "../../client/src/components/wedding");
    // the day is kept on purpose, with a button, so what is typed there waits as a draft for as long as the tab is open
    const day = readFileSync(path.join(root, "day/PartnerDay.tsx"), "utf8");
    expect(day).toMatch(/waiting\.set\(base, /);
    expect(day).toMatch(/useState<DayDraft>\(\(\) => waiting\.get\(base\)/);
    for (const f of ["journey/StoryStage.tsx", "journey/PlaceStage.tsx"]) {
      const src = readFileSync(path.join(root, f), "utf8");
      expect(src, f).toContain("KeptField");
      expect(src, f).not.toMatch(/onBlur=\{\(e\) => \{\s*const v = e\.currentTarget\.value/);
    }
    // Our words: the four parts keep themselves as the page closes, and a line said their own way uses the kept field
    expect(readFileSync(path.join(root, "words/MoreWords.tsx"), "utf8")).toContain("pagehide");
    expect(readFileSync(path.join(root, "words/OwnLine.tsx"), "utf8")).toContain("useKept(start, onKeep, { as })");
    // and what could not be sent waits for the signal, even when the field goes away meanwhile
    for (const f of ["kit/Kept.tsx", "words/MoreWords.tsx"]) {
      const src = readFileSync(path.join(root, f), "utf8");
      expect(src, f).toContain('window.addEventListener("online", hide)');
      expect(src, f).toMatch(/unsent\.set\(/);
    }
  });
});

/* ---------------- a waiting delete ---------------- */

describe("a delete that is waiting", () => {
  const at = "2026-11-25T10:00:00.000Z";
  it("says who asked and the day it happens, and only the one who asked gets to cancel", () => {
    const mine = deleteWaitWords({ by: "a", at }, "a", "Asha", false);
    expect(mine.mine).toBe(true);
    expect(mine.line).toBe("You asked to delete this wedding on November 25, 2026. It will be deleted on November 28, 2026.");
    expect(mine.note).toBeUndefined();
    const theirs = deleteWaitWords({ by: "a", at }, "b", "Asha", true);
    expect(theirs.mine).toBe(false);
    expect(theirs.line).toBe("Asha asked to delete this design on November 25, 2026. It will be deleted on November 28, 2026.");
    expect(theirs.note).toBe("Only the one who asked can cancel it.");
    expect(DELETE_WAIT_MS).toBe(3 * 86_400_000);
  });

  it("shows above every stage for both partners, with the cancel only for the one who asked, and leaves Settings its own card", () => {
    let docs = step(wedding(), { step: "couple.set", seat: "b", name: "Ben" } as Step, partner);
    docs = { ...docs, plan: { ...docs.plan, couple: { ...docs.plan.couple, seats: { ...docs.plan.couple.seats, b: { ...docs.plan.couple.seats.b, joined: true } } } } };
    docs = { ...docs, priv: { ...docs.priv, deleteAsk: { by: "a", at } } };
    const asker = render(viewFor(docs, partner), "story", h("p", null, "the stage"), true);
    expect(asker).toContain("data-delete-waiting");
    expect(text(asker)).toContain("You asked to delete this wedding");
    expect(asker).toContain("Cancel the delete");
    for (const stage of ["story", "design", "circle", "words"]) {
      const other = text(render(viewFor(docs, partnerB), stage, h("p", null, "the stage"), true));
      expect(other, stage).toContain("Asha asked to delete this wedding");
      expect(other, stage).toContain("Only the one who asked can cancel it.");
      expect(other, stage).not.toContain("Cancel the delete");
    }
    expect(render(viewFor(docs, partner), "settings", h("p", null, "the stage"), true)).not.toContain("data-delete-waiting");
    // with nothing waiting there is no banner
    const calm = { ...docs, priv: { ...docs.priv, deleteAsk: undefined } };
    expect(render(viewFor(calm, partner), "story", h("p", null, "x"), true)).not.toContain("data-delete-waiting");
  });
});

/* ---------------- the elder learns what happened ---------------- */

describe("what an elder sees after the couple answers", () => {
  function answered() {
    let docs = wedding();
    docs = step(docs, { step: "suggestion.add", at: { x: 10, y: 10 }, text: "Plant the oak lower.", name: "Grandfather Tom" } as Step, elder);
    docs = step(docs, { step: "suggestion.add", at: { x: 20, y: 20 }, text: "A pond would sing.", name: "Grandmother Rosa" } as Step, elder);
    docs = step(docs, { step: "suggestion.add", at: { x: 30, y: 30 }, text: "Still thinking.", name: "Aunt May" } as Step, elder);
    const [one, two] = docs.plan.elders.suggestions;
    docs = step(docs, { step: "suggestion.decide", id: one.id, accept: true } as Step, partner);
    docs = step(docs, { step: "suggestion.decide", id: two.id, accept: false } as Step, partner);
    return docs;
  }

  it("marks each thought Taken up or Thanked, and left as it is, and leaves an open one unmarked", () => {
    const t = text(render(viewFor(answered(), elder), "elders", h(EldersStage)));
    expect(t).toContain(DECIDED_WORDS.accepted);
    expect(t).toContain(DECIDED_WORDS.declined);
    expect(t.split(DECIDED_WORDS.declined).length - 1).toBe(1);
    expect(t.split(`${DECIDED_WORDS.accepted} `).length - 1).toBe(1);
  });

  it("tells the elder when the design is blessed, and not before", () => {
    const before = render(viewFor(answered(), elder), "elders", h(EldersStage));
    expect(before).not.toContain("data-elder-blessed");
    const blessed = step(answered(), { step: "elders.bless", blessed: true } as Step, partner);
    const t = text(render(viewFor(blessed, elder), "elders", h(EldersStage)));
    expect(t).toContain("Asha and Ben marked this design as blessed by their elders on");
  });

  it("gives the couple a kinder second answer", () => {
    const t = text(render(viewFor(step(wedding(), { step: "suggestion.add", at: { x: 10, y: 10 }, text: "Hm.", name: "Tom" } as Step, elder), partner), "elders", h(EldersStage)));
    expect(t).toContain("Thank them, and leave it as it is");
    expect(t).not.toContain("Thank them, not now");
  });

  it("is told only the answers and the blessing: the elder view carries no new private field", () => {
    const v = viewFor(answered(), elder);
    expect(v.plan.elders.suggestions.map((s) => s.decided)).toEqual(["accepted", "declined", undefined]);
    expect(v.couple).toBeUndefined();
    expect(v.circle.households).toEqual([]);
  });
});

/* ---------------- the shorter menu ---------------- */

describe("the Leave a thought about menu", () => {
  const land = { widthM: 90, depthM: 60 } as Plan["land"];
  const it_ = (id: string, role: Item["role"], at: { x: number; y: number }, extra: Partial<Item> = {}) => ({ id, role, at, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: NOW, ...extra }) as Item;
  const items: Item[] = [
    it_("p1", "pond", { x: 45, y: 30 }),
    it_("o1", "great-tree", { x: 5, y: 5 }, { label: "the wedding oak" }),
    it_("o2", "great-tree", { x: 85, y: 55 }, { label: "the wedding oak" }),
    ...Array.from({ length: 12 }, (_, i) => it_(`f${i}`, "fence-tree", { x: i * 7, y: 1 })),
    ...Array.from({ length: 8 }, (_, i) => it_(`a${i}`, "orchard", { x: 10 + i, y: 40 }, { plantId: "apple" })),
  ];
  const groups = aboutGroups({ items, land });

  it("starts with the whole design, then places, then trees and plants", () => {
    expect(groups.map((g) => g.label)).toEqual(["The whole design", "Places", "Trees and plants"]);
    expect(groups[0].options).toEqual([{ value: WHOLE_DESIGN, label: "The whole design" }]);
  });

  it("folds the fence rows and a name that repeats many times into one entry each, and tells a few of one name apart by place", () => {
    const labels = groups[2].options.map((o) => o.label);
    expect(labels.filter((l) => /fence/i.test(l))).toEqual(["The fence rows, 12 of them"]);
    expect(labels.filter((l) => /of them/.test(l)).length).toBe(2);
    const oaks = labels.filter((l) => /wedding oak/.test(l));
    expect(oaks.length).toBe(2);
    expect(new Set(oaks).size).toBe(2);
    expect(oaks[0]).toContain("top left of the map");
    expect(oaks[1]).toContain("bottom right of the map");
    expect(groups.reduce((n, g) => n + g.options.length, 0)).toBeLessThan(10);
  });

  it("pins a thought about the whole design in the middle, and about a thing on the thing", () => {
    expect(aboutSpot({ items, land }, WHOLE_DESIGN)).toEqual({ at: { x: 45, y: 30 } });
    expect(aboutSpot({ items, land }, "o2")).toEqual({ at: { x: 85, y: 55 }, itemId: "o2" });
    expect(aboutSpot({ items, land }, "nope")).toBeNull();
    expect(whereOnMap({ land }, { x: 45, y: 30 })).toBe("the middle of the map");
    expect(whereOnMap({ land }, { x: 45, y: 2 })).toBe("the top of the map");
    expect(whereOnMap({ land }, { x: 2, y: 30 })).toBe("the left side of the map");
  });
});

/* ---------------- closed links and where a partner lands ---------------- */

describe("links remembered in this browser", () => {
  it("remembers that a key opened for someone in the circle by a fingerprint, never the key", () => {
    const s = memStore();
    const key = "AbCdEfGhIjKlMnOpQrSt";
    rememberLink(key, "elder", s);
    rememberLink("ZZZZZZZZZZZZZZZZZZZZ", "partner", s);
    expect(linkRole(key, s)).toBe("elder");
    expect(linkRole("ZZZZZZZZZZZZZZZZZZZZ", s)).toBeNull();
    expect(Array.from(s.m.keys()).join(" ")).not.toContain(key);
    expect(fingerprint(key)).toBe(fingerprint(key));
    expect(fingerprint(key)).not.toBe(fingerprint(`${key}x`));
  });

  it("forgets quietly when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    expect(() => rememberLink("AbCdEfGhIjKlMnOpQrSt", "guest", blocked)).not.toThrow();
    expect(linkRole("AbCdEfGhIjKlMnOpQrSt", blocked)).toBeNull();
    expect(lastStage("p", ["story"], blocked)).toBeNull();
  });

  it("brings a partner back to the stage they were last on, the first time ever to the story, and the circle home", () => {
    const view = viewFor(wedding(), partner);
    const s = memStore();
    expect(landingStage(view, s)).toBe("story");
    rememberStage(view.plan.id, "festivities", s);
    expect(landingStage(view, s)).toBe("festivities");
    // a stage this person no longer has is not where they land
    rememberStage(view.plan.id, "invitation", s);
    expect(landingStage(view, s)).toBe("story");
    expect(landingStage(viewFor(wedding(), elder), s)).toBe("elders");
  });

  it("still gives the second partner their welcome first", () => {
    const docs = wedding();
    const b = viewFor(docs, partnerB);
    const s = memStore();
    rememberStage(b.plan.id, "design", s);
    expect(landingStage(b, s)).toBe("story");
    s.setItem(welcomeKey(b.plan.id), "1");
    expect(landingStage(b, s)).toBe("design");
  });

  it("lands a land design, which has no story, on its home", () => {
    const land = viewFor(newDocs("w9", { kind: "land", name: "Hill", a: { word: "Goddess" }, b: { word: "God" } }, ctx()), partner);
    expect(landingStage(land, memStore())).toBe("design");
  });

  it("gives the circle its own closed page, with no email to ask for and a way back", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/w" } as never, h(CircleClosed)));
    const t = text(html);
    expect(t).toContain(CIRCLE_CLOSED.title);
    expect(t).toContain("Ask the person who sent it to you for a new link");
    expect(t).not.toMatch(/email/i);
    expect(html).toMatch(/href="\/space"/);
    expect(text(renderToStaticMarkup(h(Router, { ssrPath: "/w" } as never, h(Fallback, { status: "closed", circle: true }))))).toContain(CIRCLE_CLOSED.title);
    expect(text(renderToStaticMarkup(h(Router, { ssrPath: "/w" } as never, h(Fallback, { status: "closed" }))))).toMatch(/email/i);
  });

  it("reads a key out of the address the light page uses", () => {
    expect(keyFromHash("#AbCdEfGhIjKlMnOpQrSt")).toEqual({ key: "AbCdEfGhIjKlMnOpQrSt" });
    expect(keyFromHash("")).toBeNull();
  });
});

/* ---------------- stages a person does not have ---------------- */

describe("a stage address a person does not have", () => {
  it("is not theirs, so the frame sends them home before it draws", () => {
    const landStages = stagesFor("partner", "land", false);
    expect(stageAllowed(landStages, "invitation", "partner", true)).toBe(false);
    expect(stageAllowed(landStages, "design", "partner", true)).toBe(true);
    expect(stageAllowed(stagesFor("elder", "wedding"), "circle", "elder", false)).toBe(false);
    expect(stageAllowed(stagesFor("guest", "wedding"), "design", "guest", false)).toBe(false);
    // the couple of a wedding may still look at the invitation their households read
    expect(stageAllowed(stagesFor("partner", "wedding"), "invitation", "partner", false)).toBe(true);
  });

  it("draws nothing of the wrong stage", () => {
    const land = viewFor(newDocs("w9", { kind: "land", name: "Hill", a: { word: "Goddess" }, b: { word: "God" } }, ctx()), partner);
    expect(render(land, "invitation", h("p", null, "THE WRONG STAGE"), true)).not.toContain("THE WRONG STAGE");
  });
});

/* ---------------- small ones ---------------- */

describe("the smaller fixes", () => {
  it("writes every count one way", () => {
    expect(num(1200)).toBe("1,200");
    expect(num(7)).toBe("7");
    expect(countWords({ plants: 1200, places: 3 })).toBe("1,200 plants and 3 places");
  });

  it("starts a tree's photo row at a wedding still to come, not at today", () => {
    expect(yearOfDay("2027-06-12")).toBe(2027);
    expect(yearOfDay(undefined)).toBeUndefined();
    expect(rowStart(undefined, [], 2026, 2027)).toBe(2027);
    expect(yearRow([], rowStart(undefined, [], 2026, 2027), 2026).map((t) => t.year)).toEqual([2027]);
    // a day already past, or a tree already planted, starts where it did
    expect(rowStart(undefined, [], 2026, 2024)).toBe(2026);
    expect(rowStart(2025, [], 2026, 2027)).toBe(2025);
  });

  it("says what was added to the schedule", () => {
    expect(addedLine({ title: "The brook game", date: "2027-06-12" })).toBe("Added to the schedule: The brook game, Saturday, June 12.");
  });

  it("names the open guest link's box as an action, and asks before it closes for good", () => {
    expect(GUEST_LINK.turnOn).toMatch(/^Make /);
    expect(GUEST_LINK.closeAsk).toContain("for good");
    expect(GUEST_LINK.closeYes).toContain("for good");
  });


  it("calls the books' panel What the books say", () => {
    const src = readFileSync(path.resolve(__dirname, "../../client/src/components/wedding/kit/CanonPanel.tsx"), "utf8");
    expect(src).toContain("<summary>What the books say</summary>");
  });

  it("opens a link from a page that loads neither the store nor the reducer", () => {
    const src = readFileSync(path.resolve(__dirname, "../../client/src/pages/wedding/Enter.tsx"), "utf8");
    const imports = src.split("\n").filter((l) => /^import /.test(l)).join("\n");
    expect(imports).not.toMatch(/wedding\/store"|wedding\/journey\/Shell"|shared\/wedding\/apply"/);
  });
});

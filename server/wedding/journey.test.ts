/*
 * The journey screens: the public door, the first screen of a new wedding,
 * and the four stages of the first half (story, place, elders, settings),
 * rendered on the server inside the sample wedding. Small checks on the
 * things that matter: one h1, the right controls for the right role, and
 * never a word that assumes who is God and who is Goddess.
 */

import { readFileSync } from "fs";
import path from "path";
import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import EldersStage from "../../client/src/components/wedding/journey/EldersStage";
import EnterHelp from "../../client/src/components/wedding/journey/EnterHelp";
import PlaceStage from "../../client/src/components/wedding/journey/PlaceStage";
import SettingsStage from "../../client/src/components/wedding/journey/SettingsStage";
import Shell, { Fallback } from "../../client/src/components/wedding/journey/Shell";
import StoryStage from "../../client/src/components/wedding/journey/StoryStage";
import { SampleProvider, type SampleAs, type WeddingCtx } from "../../client/src/components/wedding/store";
import { buildCreateBody, wayFrom, wordsToChoose, type NewForm } from "../../client/src/components/wedding/journey/newBody";
import Space from "../../client/src/pages/wedding/Space";
import { newDocs } from "../../shared/wedding/apply";
import { stagesFor } from "../../shared/wedding/stages";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, PlaceFacts, View } from "../../shared/wedding/types";
import Door from "../../client/src/pages/wedding/Door";
import Library from "../../client/src/pages/wedding/Library";
import New, { CHOOSE, READY_MS } from "../../client/src/pages/wedding/New";
import { MIN_FILL_MS } from "../questReply";
import { dayWords, visitNote, visitsInOrder, walkKey, WALK_STEPS } from "../../client/src/components/wedding/journey/PlaceStage";
import { composeMet, MET_PROMPTS, metParts } from "../../client/src/components/wedding/journey/StoryStage";
import { wildList } from "../../client/src/pages/wedding/Library";
import { applyStep } from "../../shared/wedding/apply";
import type { Step } from "../../shared/wedding/steps";
import { NEIGHBORS, NEIGHBOR_LICENSE, REALMS } from "../../shared/wedding/neighbors";
import { STARTERS } from "../../shared/wedding/starters";
import { LIMITS } from "../../shared/wedding/types";
import { DOOR, ELDER_PROMPTS, KINFOLK, LAND_COPY, SETTINGS_MORE, SPACE, TAKEN_DOWN, TAKEN_DOWN_BEFORE, TOGETHER_STORY, WHO_MEET } from "../../shared/wedding/copy";
import { PLANTING_CALL } from "../../shared/wedding/dayWords";
import { WhoIHopeToMeetBody } from "../../client/src/components/wedding/ring/WhoIHopeToMeet";

/**
 * A land design or a couple who are already together cannot be had from the
 * sample, so a test can hand the screens its own wedding. When `held.ctx` is
 * set, useWedding answers with it; otherwise the real one answers.
 */
const held: { ctx: WeddingCtx | null } = { ctx: null };
vi.mock("../../client/src/components/wedding/store", async (orig) => {
  const real = await orig<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => held.ctx ?? real.useWedding() };
});

// store.tsx has no JSX pragma, so under vitest its JSX needs React in scope
(globalThis as { React?: typeof React }).React = React;

const BASE = "/games/wedding/sample";

/** Render a stage as `as` would see it, at the stage's own address. */
function stage(el: ReactElement, name: string, as: SampleAs = "partner", withShell = false) {
  const inner = withShell ? h(Shell, null, el) : el;
  return renderToStaticMarkup(h(Router, { ssrPath: `${BASE}/${name}` } as never, h(SampleProvider, { as }, inner)));
}
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("the public door", () => {
  const html = renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding" } as never, h(Door)));
  it("has one h1 and both ways in", () => {
    expect(count(html, /<h1[ >]/g)).toBe(1);
    expect(html).toContain(DOOR.begin);
    expect(html).toContain(DOOR.sample);
    expect(html).toMatch(/href="\/w\/new"/);
    expect(html).toMatch(/href="\/games\/wedding\/sample"/);
  });
  it("links back to Space of Love", () => {
    expect(html).toMatch(/href="\/space"/);
  });
  it("shows the painting with real alt text, the seven steps and where this comes from", () => {
    expect(html).toMatch(/<img[^>]*alt="[^"]{20,}"/);
    expect(html).toContain("golden-mobile.avif");
    expect(count(html, /<li/g)).toBe(DOOR.steps.length);
    expect(html).toContain("Where this comes from");
  });
});

describe("a new wedding", () => {
  const html = renderToStaticMarkup(h(Router, { ssrPath: "/w/new" } as never, h(New)));
  it("offers God and Goddess to each partner, with the honeypot hidden from everyone", () => {
    expect(count(html, /aria-pressed/g)).toBeGreaterThanOrEqual(6);
    expect(html).toMatch(/aria-hidden="true"[^>]*><input[^>]*name="company"/);
    expect(html).toMatch(/name="company"[^>]*tabindex="-1"|tabindex="-1"[^>]*name="company"/);
    expect(html).toContain("adults planning their own wedding");
    expect(html).toContain("<details");
  });
  it("starts with neither word chosen, for a wedding and for a couple already together, and the vow waits and says for what", () => {
    for (const search of ["", "way=together"]) {
      const page = renderToStaticMarkup(h(Router, { ssrPath: "/w/new", ssrSearch: search } as never, h(New)));
      expect(count(page, /aria-pressed="false"[^>]*>(Goddess|God)</g), search).toBe(4);
      // the one choice that stands is the words from the books
      expect(page.match(/aria-pressed="true"[^>]*>[^<]*/g)?.map((m) => m.replace(/^.*>/, "")), search).toEqual(["The words from the books"]);
      expect(page, search).not.toContain("With you, my beautiful");
      expect(page, search).toContain(CHOOSE.line);
      expect(page, search).toContain("Any pairing of the two words is at home here.");
      // nobody is told anything is missing before they have pressed Begin
      expect(page, search).not.toMatch(/aria-invalid|role="alert"[^>]*>[^<]/);
      expect(page, search).not.toContain(CHOOSE.b);
    }
  });
  it("never shows the two words, or what waits for them, to a land design", () => {
    const land = renderToStaticMarkup(h(Router, { ssrPath: "/w/new", ssrSearch: "way=land" } as never, h(New)));
    for (const line of Object.values(CHOOSE)) expect(land).not.toContain(line);
    expect(land).not.toContain("Any pairing");
  });
});

describe("the shell and its fallbacks", () => {
  it("shows the couple, who you are, the stage links and a report control to an elder", () => {
    const html = stage(h("p", null, "inside"), "elders", "elder", true);
    expect(html).toContain("You are here as an elder");
    expect(html).toContain("Stages of the rite");
    expect(html).toContain("Report this page");
    expect(html).toContain("wr-noprint");
  });
  it("gives a partner a way to settings instead of a report control", () => {
    const html = stage(h("p", null, "inside"), "story", "partner", true);
    expect(html).toContain("Settings, links and your privacy");
    expect(html).not.toContain("Report this page");
  });
  it("answers every status with one h1", () => {
    for (const s of ["loading", "closed", "resting", "gone", "offline"] as const) {
      const html = renderToStaticMarkup(h(Router, { ssrPath: "/w/x" } as never, h(Fallback, { status: s })));
      expect(count(html, /<h1[ >]/g), s).toBe(1);
    }
  });
  it("offers a way back to Space of Love on every page that cannot show a design", () => {
    for (const s of ["closed", "resting", "gone", "offline"] as const) {
      const html = renderToStaticMarkup(h(Router, { ssrPath: "/w/x" } as never, h(Fallback, { status: s })));
      expect(html, s).toMatch(/href="\/space"/);
    }
  });
  it("explains how to get back in", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/w" } as never, h(EnterHelp, { trouble: "closed" })));
    expect(html).toContain("Send a sign-in link");
    expect(html).toContain("Go to Space of Love");
  });
});

describe("the story stage", () => {
  const html = stage(h(StoryStage), "story");
  it("never assumes who is who", () => {
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
    expect(html).toContain("Goddess");
    expect(html).toContain("God");
  });
  it("shows the first words each partner says", () => {
    expect(html).toContain("As each of you says them");
    // the first words belong to the day two people choose each other, and the page says so
    expect(html).toContain("say these words when they choose each other");
    expect(html).not.toContain("at the start of the day");
    expect(html).toContain("We have children");
  });
});

describe("the place stage", () => {
  const html = stage(h(PlaceStage), "place");
  it("lists the hectare as the size in the books", () => {
    expect(html).toContain("About a hectare");
    expect(html).toContain("The size in the books");
  });
  it("has the four ways in, the place log and the land's facts", () => {
    for (const w of ["We have land", "Borrowed land", "Still looking", "Our dream place"]) expect(html).toContain(w);
    expect(html).toContain("This is the place");
    expect(html).toContain("What we felt there");
    expect(html).toContain("Which way is up on your map");
    expect(html).toContain("The wind comes from");
  });
});

describe("the elders stage", () => {
  it("gives an elder the prompts and the pin form", () => {
    const html = stage(h(EldersStage), "elders", "elder");
    expect(html).toContain("ask for your eyes");
    expect(html).toContain("Leave a thought about");
    expect(html).toContain("Leave this with them");
    expect(html).toContain(ELDER_PROMPTS[0]);
    expect(html).not.toContain("Take it up");
  });
  it("gives the couple the decide buttons and the blessing", () => {
    const html = stage(h(EldersStage), "elders");
    expect(html).toContain("Take it up");
    expect(html).toContain("Thank them, and leave it as it is");
    expect(html).toContain("Blessed by our elders");
    expect(html).not.toContain("Leave this with them");
  });
});

describe("the settings stage", () => {
  const html = stage(h(SettingsStage), "settings");
  it("lets a partner choose who tells the land and who crowns, and delete everything", () => {
    expect(html).toContain("Who tells the land from the mound");
    expect(html).toContain("Who sets the crown");
    expect(html).toContain("Delete everything");
    expect(html).toContain("My Family Day");
  });
  it("says plainly that the sample has no real links and hides the download", () => {
    expect(html).toContain("no real links");
    expect(html).not.toContain("Download everything");
  });
  it("is not part of what an elder sees in the stage list", () => {
    const elder = stage(h("p", null, "x"), "elders", "elder", true);
    expect(elder).not.toContain("Delete everything");
    expect(elder).not.toMatch(/>Settings</);
  });
});

/* ---------------- Space of Love, the app ---------------- */

const NOW = "2026-11-25T10:00:00.000Z";
const ctxOf = (view: View, base = "/w/abc123xyz9"): WeddingCtx => ({
  view,
  act: async () => null,
  busy: false,
  error: null,
  clearError: () => {},
  links: async () => null,
  refresh: async () => {},
  pace: () => () => {},
  ground: null,
  setGround: async () => false,
  sample: false,
  base,
});
const partner: Actor = { role: "partner", seat: "a", guestId: "t" };
const elder: Actor = { role: "elder", guestId: "t" };
const landView = (actor: Actor = partner) =>
  viewFor(newDocs("w1", { kind: "land", name: "Hillside homestead", a: { word: "Goddess" }, b: { word: "God" } }, { now: NOW, id: () => "i1" }), actor);
const togetherView = () =>
  viewFor(newDocs("w2", { together: true, a: { word: "Goddess", name: "Sarah" }, b: { word: "God", name: "John" } }, { now: NOW, id: () => "i1" }), partner);

/** Render with a held wedding, then let go of it. */
function held_(view: View, name: string, el: ReactElement, withShell = false) {
  held.ctx = ctxOf(view);
  try {
    const inner = withShell ? h(Shell, null, el) : el;
    return renderToStaticMarkup(h(Router, { ssrPath: `/w/abc123xyz9/${name}` } as never, inner));
  } finally {
    held.ctx = null;
  }
}

describe("Space of Love, the app's home", () => {
  const html = renderToStaticMarkup(h(Router, { ssrPath: "/space" } as never, h(Space)));
  it("has one h1 and the name of the app", () => {
    expect(count(html, /<h1[ >]/g)).toBe(1);
    expect(html).toContain("Space of Love");
  });
  it("offers the three ways in as large links to the right addresses", () => {
    expect(html).toMatch(/href="\/w\/new\?way=wedding"/);
    expect(html).toMatch(/href="\/w\/new\?way=together"/);
    expect(html).toMatch(/href="\/w\/new\?way=land"/);
    for (const w of SPACE.ways) expect(html).toContain(w.title);
    expect(SPACE.ways.map((w) => w.title)).toEqual([
      "Planning a wedding",
      "Already together, and ready to marry a land",
      "Designing a piece of land",
    ]);
    expect(SPACE.ways[2].text).toContain("One person can begin alone");
  });
  it("opens a design, walks the sample, and says what is here and what is coming", () => {
    expect(html).toMatch(/href="\/w"/);
    expect(html).toMatch(/href="\/games\/wedding\/sample"/);
    expect(html).toContain("What is here today");
    // everything promised is here now, so nothing is listed as coming
    expect(SPACE.coming.length).toBe(0);
    expect(html).not.toContain("What is coming");
    expect(html).toContain("Plant guilds");
    expect(html).toContain("wild neighbors");
    expect(html).toContain("shared library");
  });
  it("holds the marriage in four parts and draws the door's painting", () => {
    expect(SPACE.marriage.map((m) => m.title)).toEqual(["Two people", "The land", "The life there", "God"]);
    expect(html).toContain("golden-mobile.avif");
    expect(html).toMatch(/<img[^>]*alt="[^"]{20,}"/);
  });
  it("makes no promise with a date", () => {
    expect([...SPACE.today, ...SPACE.coming, SPACE.comingNote].join(" ")).not.toMatch(/\b(20\d\d|january|february|march|april|may|june|july|august|september|october|november|december|soon)\b/i);
  });
});

describe("what the first page of a new design sends", () => {
  const base: NewForm = {
    way: "wedding",
    wordA: "Goddess",
    wordB: "God",
    nameA: " Sarah ",
    nameB: "",
    own: false,
    ownWords: "",
    email: " ",
    landName: "  Hillside  ",
    company: "",
    startedAt: 1000,
  };
  it("reads the way from the address and defaults to a wedding", () => {
    expect(wayFrom("?way=land")).toBe("land");
    expect(wayFrom("way=together")).toBe("together");
    expect(wayFrom("?way=wedding")).toBe("wedding");
    expect(wayFrom("")).toBe("wedding");
    expect(wayFrom("?way=nonsense")).toBe("wedding");
  });
  it("names the words still to be chosen, the first one first, and never for a land design", () => {
    const { wordA: _a, wordB: _b, ...empty } = base;
    expect(wordsToChoose(empty)).toEqual(["a", "b"]);
    expect(wordsToChoose({ ...empty, way: "together" })).toEqual(["a", "b"]);
    expect(wordsToChoose({ ...empty, wordA: "God" })).toEqual(["b"]);
    expect(wordsToChoose({ ...empty, wordB: "God" })).toEqual(["a"]);
    expect(wordsToChoose(base)).toEqual([]);
    expect(wordsToChoose({ ...empty, way: "land" })).toEqual([]);
  });
  it("never sends a word for somebody who did not choose one", () => {
    for (const way of ["wedding", "together"] as const) {
      expect(() => buildCreateBody({ ...base, way, wordA: undefined }), way).toThrow(/still to be chosen/);
      expect(() => buildCreateBody({ ...base, way, wordB: undefined }), way).toThrow(/still to be chosen/);
    }
    // a land design has nobody to name: its two seats keep the quiet words no screen shows
    expect(buildCreateBody({ ...base, way: "land", wordA: undefined, wordB: undefined }).kind).toBe("land");
  });
  it("any pairing goes as it was chosen", () => {
    for (const a of ["God", "Goddess"] as const) for (const b of ["God", "Goddess"] as const) {
      const sent = buildCreateBody({ ...base, wordA: a, wordB: b });
      expect([sent.a.word, sent.b.word]).toEqual([a, b]);
    }
  });
  it("a wedding sends what it always did", () => {
    expect(buildCreateBody(base)).toEqual({ a: { word: "Goddess", name: "Sarah" }, b: { word: "God" }, company: "", startedAt: 1000 });
    const own = buildCreateBody({ ...base, own: true, ownWords: " Hello ", email: "a@b.co" });
    expect(own.ownWords).toBe("Hello");
    expect(own.email).toBe("a@b.co");
    expect("together" in own).toBe(false);
    expect("kind" in own).toBe(false);
  });
  it("together sends together: true", () => {
    const b = buildCreateBody({ ...base, way: "together", nameB: "John" });
    expect(b.together).toBe(true);
    expect(b.kind).toBeUndefined();
    expect(b.b).toEqual({ word: "God", name: "John" });
  });
  it("a land design sends kind land, its name and quiet words for the two seats", () => {
    const b = buildCreateBody({ ...base, way: "land" });
    expect(b.kind).toBe("land");
    expect(b.name).toBe("Hillside");
    expect(b.a).toEqual({ word: "Goddess", name: "Sarah" });
    expect(b.b).toEqual({ word: "God" });
    expect(b.together).toBeUndefined();
    expect(b.ownWords).toBeUndefined();
    expect(b.company).toBe("");
    expect(b.startedAt).toBe(1000);
  });
  it("a land design with no name sends none, and the honeypot is carried as it is", () => {
    const b = buildCreateBody({ ...base, way: "land", landName: " ", nameA: "", company: "bot" });
    expect("name" in b).toBe(false);
    expect(b.a).toEqual({ word: "Goddess" });
    expect(b.company).toBe("bot");
  });
  it("the new page asks a land design only for the land's name and yours, and keeps the trap and the timer", () => {
    const land = renderToStaticMarkup(h(Router, { ssrPath: "/w/new", ssrSearch: "way=land" } as never, h(New)));
    expect(land).toContain("What do you call this land?");
    expect(land).toContain("Your name, if you like");
    expect(land).not.toContain("aria-pressed");
    expect(land).not.toMatch(/beloved|Goddess|God\b/);
    expect(land).toMatch(/name="company"/);
    expect(count(land, /<h1[ >]/g)).toBe(1);
  });
});

describe("the shell of a land design", () => {
  it("offers exactly The land, The design, Other eyes, Print, Living on it and Settings, and never says wedding", () => {
    const html = held_(landView(), "place", h("p", null, "inside"), true);
    const nav = html.match(/<nav[^>]*aria-label="Parts of this design"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const titles = [...nav.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    expect(titles).toEqual(["The land", "The design", "Other eyes", "Print", "Living on it", "Settings"]);
    expect(stagesFor("partner", "land").map((s) => s.title)).toEqual(titles);
    expect(html).toContain("Hillside homestead");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });
  it("greets another pair of eyes as that, not as an elder", () => {
    const html = held_(landView(elder), "elders", h("p", null, "inside"), true);
    expect(html).toContain(LAND_COPY.elderYouAre);
    expect(html).toContain("Report this page");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess|\belder\b/i);
  });
  it("sends a stage a land design does not have to the design", () => {
    const html = held_(landView(), "circle", h("p", null, "inside"), true);
    expect(html).not.toContain("inside");
  });
  it("words the closed, resting and gone pages for a wedding and a land design alike", () => {
    for (const s of ["loading", "closed", "resting", "gone"] as const) {
      const html = renderToStaticMarkup(h(Router, { ssrPath: "/w/x" } as never, h(Fallback, { status: s })));
      expect(html, s).not.toMatch(/wedding|beloved/i);
    }
  });
});

describe("the stages of a land design", () => {
  it("calls the place stage The land and speaks in the first person", () => {
    const html = held_(landView(), "place", h(PlaceStage));
    expect(html).toContain("The land");
    expect(html).toContain(LAND_COPY.modes.dream);
    expect(html).toContain(LAND_COPY.walked);
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess|We have land/i);
  });
  it("calls the elders stage Other eyes, for the designer and for someone who is asked", () => {
    const mine = held_(landView(), "elders", h(EldersStage));
    expect(mine).toContain("Other eyes");
    expect(mine).toContain("How to share it");
    expect(mine).not.toContain("Blessed by our elders");
    expect(mine).not.toMatch(/wedding|beloved|God\b|Goddess/i);
    const theirs = held_(landView(elder), "elders", h(EldersStage));
    expect(theirs).toContain(LAND_COPY.prompts[0]);
    expect(theirs).toContain("asks for your eyes");
    expect(theirs).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });
  it("shows settings only what applies: links, email, download, delete", () => {
    const html = held_(landView(), "settings", h(SettingsStage));
    expect(html).toContain("Your email");
    expect(html).toContain("The links");
    expect(html).toContain("Download everything");
    expect(html).toContain("Delete everything");
    expect(html).not.toContain("Who speaks from the mound");
    expect(html).not.toContain("Who crowns whom");
    expect(html).not.toContain("My Family Day");
    expect(html).not.toContain("Your guests");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess|guest link/i);
  });
});

describe("the story stage for a couple who are already together", () => {
  it("speaks to them as people who chose each other long ago", () => {
    const html = held_(togetherView(), "story", h(StoryStage));
    expect(html).toContain(TOGETHER_STORY.title);
    expect(html).toContain("Two people who chose each other");
    expect(html).toContain(TOGETHER_STORY.metTitle);
    expect(html).toContain("How we found each other");
    expect(html).not.toContain("How we met");
    expect(html).not.toContain("Who is this union for?");
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
  });
  it("keeps the usual wording for a wedding", () => {
    const html = stage(h(StoryStage), "story");
    expect(html).toContain("How we met");
    expect(html).toContain("Who is this union for?");
  });
});

/* ---------------- "Where is your land?" ---------------- */

const FACTS: PlaceFacts = {
  lat: 48.9,
  lon: 2.4,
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
  credit: "Climate and elevation from Open-Meteo (weather data from ERA5, Copernicus), CC BY 4.0. Ecoregion from RESOLVE Ecoregions 2017, CC BY 4.0.",
  at: NOW,
};

/** a land design that has looked a place up; `land` says what else is true of the land */
function withFacts(facts: PlaceFacts | undefined, land: Partial<View["plan"]["land"]> = {}): View {
  const v = landView();
  const l = { ...v.plan.land, ...land, ...(facts ? { facts } : {}) };
  return { ...v, plan: { ...v.plan, land: l } } as View;
}

describe("the place stage asks where the land is", () => {
  const html = stage(h(PlaceStage), "place");
  it("offers the three ways in, above the fields, and says only a rounded spot is kept", () => {
    expect(html).toContain("Where is your land?");
    expect(html).toContain("Use where you are now");
    expect(html).toContain("Paste a map link or coordinates");
    expect(html).toContain("Choose by hand");
    expect(html).toContain("Only a rounded spot, about ten kilometers wide, is kept");
    expect(html.indexOf("Where is your land?")).toBeLessThan(html.indexOf("Which half of the world"));
    expect(html.indexOf("Where is your land?")).toBeLessThan(html.indexOf("We have land"));
  });
  it("is a named section with its own heading, and the buttons are real buttons", () => {
    expect(html).toMatch(/<section[^>]*aria-labelledby="where-land"/);
    expect(html).toMatch(/<h2[^>]*id="where-land"/);
    expect(html).toMatch(/<button[^>]*>Use where you are now<\/button>/);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Paste a map link or coordinates<\/button>/);
  });
  it("explains in the sample that the sample cannot look a place up", () => {
    expect(html).toContain("The sample cannot look a place up");
    expect(html).not.toContain("What the open data says about your area");
  });
  it("shows no facts card and no filled-in notes for a design that has not looked", () => {
    const real = held_(landView(), "place", h(PlaceStage));
    expect(real).toContain("Where is your land?");
    expect(real).not.toContain("The sample cannot look a place up");
    expect(real).not.toContain("What the open data says");
    expect(real).not.toContain("Filled from the open data");
    expect(real).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });
});

describe("the facts card", () => {
  const filled = withFacts(FACTS, { climate: "temperate", zone: 9, windFrom: "SW", hemisphere: "N", ecoregion: FACTS.ecoregion });
  const html = held_(filled, "place", h(PlaceStage));

  it("says in plain words what the open data holds", () => {
    expect(html).toContain("What the open data says about your area");
    expect(html).toContain("Around 48.9, 2.4");
    expect(html).toContain("European Atlantic mixed forests");
    expect(html).toContain("Temperate Broadleaf &amp; Mixed Forests biome");
    expect(html).toContain("Cfb");
    expect(html).toMatch(/a temperate climate/);
    expect(html).toContain("zone 9");
    expect(html).toContain("56 meters above the sea");
    expect(html).toContain("around April 8");
    expect(html).toContain("around November 20");
    expect(html).toMatch(/about 226 frost-free days/);
    expect(html).toContain("The wind comes most often from the southwest, and in the cooler months from the north");
  });

  it("draws the rain and warmth, the frost-free window and the wind, each with a text description", () => {
    const imgs = html.match(/<svg[^>]*role="img"[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(4);
    for (const svg of imgs) expect(svg).toMatch(/aria-label="[^"]{30,}"/);
    expect(html).toContain("Rain and temperature by month. The wettest month is");
    expect(html).toContain("frost-free stretch from April 8 to November 20");
    expect(html).toContain("the wind most often comes from the southwest");
    // twelve rain bars, and a table for anyone who cannot see them
    expect((html.match(/<rect[^>]*fill="var\(--wr-river\)"/g) ?? []).length).toBe(12);
    expect(html).toMatch(/<div class="sr-only"><table/);
    expect(html).toContain("Rain in millimeters");
  });

  it("carries the credit, the honest note, and the two buttons", () => {
    expect(html).toContain(FACTS.credit);
    expect(html).toContain("long-run averages for the area");
    expect(html).toContain("not a measurement of this land");
    expect(html).toMatch(/<button[^>]*>Look again<\/button>/);
    expect(html).toMatch(/<button[^>]*>Forget this place<\/button>/);
  });

  it("says which fields were filled from the open data, and the fields stay editable", () => {
    expect(count(html, /Filled from the open data/g)).toBe(4);
    expect(html).toContain("Hardiness zone, if you know it");
    expect(html).toContain("The wind comes from");
    expect(html).toMatch(/<select[^>]*>/);
  });

  it("does not claim a field the person has since changed", () => {
    const edited = held_(withFacts(FACTS, { climate: "cold", zone: 5, windFrom: "N", hemisphere: "N" }), "place", h(PlaceStage));
    expect(count(edited, /Filled from the open data/g)).toBe(1); // only the half of the world
    expect(edited).toContain("What the open data says about your area");
  });

  it("says it does not freeze where it does not, and leaves the wind out when there is none", () => {
    const warm: PlaceFacts = { ...FACTS, lastFrost: undefined, firstFrost: undefined, windFrom: undefined, winterWindFrom: undefined, koppen: "Am", zone: 13 };
    const out = held_(withFacts(warm, {}), "place", h(PlaceStage));
    expect(out).toContain("It does not usually freeze here.");
    expect(out).toContain("The year as a line, all of it frost free.");
    expect(out).not.toContain("The wind comes most often");
    expect((out.match(/<svg[^>]*role="img"/g) ?? []).length).toBe(3); // rain, frost and the sun
    expect(out).toMatch(/a tropical climate/);
  });

  it("shows the lie of the land in plain words, with a drawing and the honest caution", () => {
    const hill = held_(withFacts({ ...FACTS, slopePct: 6, slopeFaces: "SE" }, {}), "place", h(PlaceStage));
    expect(hill).toContain("The lie of the land");
    expect(hill).toContain("The ground falls gently to the southeast, about 6 in 100.");
    expect(hill).toMatch(/aria-label="A compass with an arrow showing the ground falls toward the southeast, about 6 in 100\."/);
    expect(hill).toContain("never a survey");
    expect(hill).toContain("Walk your own ground");
    const flat = held_(withFacts({ ...FACTS, slopePct: 0 }, {}), "place", h(PlaceStage));
    expect(flat).toContain("The ground around here is close to flat.");
    expect(flat).toMatch(/aria-label="A level line: the ground here is close to flat\."/);
    // a place looked up without the box has no slope: the card says so and invites the box or the fields
    expect(html).toContain("The lie of the land");
    expect(html).toContain("I have not read how the ground slopes at your spot");
    expect(html).not.toContain("The ground falls");
    expect(html).not.toContain("The ground around here is close to flat");
    expect(hill).toContain("I read this at your spot from open height data with cells about 90 meters across");
    expect(hill).toContain("general fall of the land and no more");
    expect(hill).not.toContain("I have not read how the ground slopes");
  });

  it("offers one unticked box to read the slope at the exact spot, and says the spot is not kept", () => {
    const box = held_(landView(), "place", h(PlaceStage));
    expect(box).toContain("Also read how the ground slopes where you are");
    expect(box).toMatch(/<input[^>]*type="checkbox"(?![^>]*checked)[^>]*>/);
    expect(box).toContain("The exact spot is sent once to work that out and is not kept, only the slope is.");
    expect(box).toContain("Use where you are now");
    expect(box).toContain("Paste a map link or coordinates");
    expect(box).toContain("Choose by hand");
  });

  it("shows the sun here: where it rises and sets, and a ten meter tree's shadow", () => {
    expect(html).toContain("The sun here");
    expect(html).toContain("At midsummer the sun rises in the northeast and sets in the northwest");
    expect(html).toContain("At midwinter it rises in the southeast, sets in the southwest");
    expect(html).toMatch(/A tree 10 meters tall throws a shadow about \d+ meters long at noon on the shortest day, pointing north\./);
    expect(html).toMatch(/aria-label="A compass of the sun\. At midsummer it rises in the northeast and sets in the northwest\./);
    expect(html).not.toContain("I need a place for the real numbers");
    const south = held_(withFacts({ ...FACTS, lat: -33.9, lon: 151.2 }, { hemisphere: "S" }), "place", h(PlaceStage));
    expect(south).toContain("At midsummer the sun rises in the southeast and sets in the southwest");
    expect(south).toContain("pointing south.");
  });

  it("leaves the buttons to the kit, with no sizes of their own", () => {
    for (const b of html.match(/<button[^>]*>/g) ?? []) expect(b).not.toMatch(/style=/);
    expect(html).not.toMatch(/overflow-x|min-width:\s*\d{3}/);
  });
});

describe("the share card in settings", () => {
  const sharedAs = { id: "abcdefghijkl", title: "Hillside food forest", picture: false, at: NOW, renewedAt: NOW };

  it("tells a land design what sharing does and does not make public, in its own words", () => {
    const html = held_(landView(), "settings", h(SettingsStage));
    expect(html).toContain("Share this design with everyone");
    expect(html).toContain("What becomes public");
    expect(html).toContain("What never does");
    expect(html).toContain("The shape and size of your land");
    expect(html).toContain("Where exactly your land is");
    expect(html).toContain("A title for it");
    expect(html).toContain("A few words about it");
    expect(html).toContain("Sign it with");
    // no picture on this design, so nothing to tick
    expect(html).not.toContain("Share the picture under the map too");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });

  it("offers the ground picture only when there is one, with the plain warning", () => {
    const v = landView();
    v.plan.land.image = { id: "pic0000000000001", pxW: 800, pxH: 600, at: { x: 0, y: 0 }, mPerPx: 0.1, fade: 1, scaled: true };
    const html = held_(v, "settings", h(SettingsStage));
    expect(html).toContain("Share the picture under the map too");
    expect(html).toContain("An aerial picture can show where your land is");
    expect(html).toMatch(/<input[^>]*type="checkbox"(?![^>]*checked)/);
  });

  it("tells a wedding that only its land design is shared, never the rite or its people", () => {
    const html = stage(h(SettingsStage), "settings");
    expect(html).toContain("Share this design with everyone");
    expect(html).toContain("A wedding shares only its land design, never anything of the rite or its people");
    expect(html).toContain("The circle, the households, who is coming, who is bringing what, and the day");
    expect(html).toContain("This is the sample, so nothing is shared");
  });

  it("holds the button back when a name is in the labels, and says which", () => {
    const v = landView();
    v.plan.couple.seats.a.name = "Sarah";
    v.plan.items.push({ id: "i9", role: "orchard", label: "Sarah's pear", at: { x: 5, y: 5 }, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: NOW });
    const html = held_(v, "settings", h(SettingsStage));
    expect(html).toContain("Something private is in what you would share");
    expect(html).toContain("I found Sarah");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Share this design with everyone/);
  });

  it("once shared: the public link, renewing (and that it does not follow by itself), and making it private", () => {
    const v = landView();
    v.plan.shared = sharedAs;
    const html = held_(v, "settings", h(SettingsStage));
    expect(html).toContain("Shared with everyone");
    expect(html).toContain("/space/d/abcdefghijkl");
    expect(html).toContain("Renew the public copy");
    expect(html).toContain("Make it private again");
    expect(html).toContain("It does not follow your later changes by itself");
    expect(html).not.toContain("A title for it");
  });
});

describe("the library link on the home page", () => {
  it("points /space at the shared library", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/space" } as never, h(Space)));
    expect(html).toMatch(/href="\/space\/library"/);
    expect(html).toContain("Look in the shared library");
  });
});

describe("the public pages of the commons", () => {
  it("draws the library: one h1, five tabs, and the designs tab first", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/space/library" } as never, h(Library)));
    expect(count(html, /<h1[ >]/g)).toBe(1);
    for (const t of ["Designs", "Plants", "Guilds", "Wild neighbors", "Settlements"]) expect(html).toContain(`>${t}<`);
    expect(count(html, /role="tab"/g)).toBe(5);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Designs/);
    expect(html).toContain("Search by title, signature or ecoregion");
  });

  it("draws the plants and the guilds from our own library, and a plain card for the neighbors still to come", () => {
    const ask = (tab: string) => renderToStaticMarkup(h(Router, { ssrPath: "/space/library", ssrSearch: `tab=${tab}` } as never, h(Library)));
    const plants = ask("plants");
    expect(plants).toContain("Thousands more plants come from Permapeople.org");
    expect(plants).toContain("Keeps through winter");
    expect(plants).toMatch(/\d+ plants/);
    const guilds = ask("guilds");
    expect(guilds).toContain("The apple guild");
    expect(guilds).toContain("Handed down by growers");
    const wild = ask("wild");
    expect(wild).not.toContain("Coming");
    expect(wild).toContain("Part of the world");
  });
});

describe("the wild neighbors tab", () => {
  const ask = (search = "tab=wild") => renderToStaticMarkup(h(Router, { ssrPath: "/space/library", ssrSearch: search } as never, h(Library)));
  const html = ask();

  it("lists every neighbor we hold, with the job, its strength word, the home and the caution", () => {
    expect(wildList("", "")).toHaveLength(NEIGHBORS.length);
    expect(html).toContain(`${NEIGHBORS.length} neighbors`);
    const n = wildList("", "")[0];
    expect(html).toContain(n.name.charAt(0).toUpperCase() + n.name.slice(1));
    expect(html).toContain("The home it needs.");
    expect(html).toContain("A caution.");
    expect(count(html, /The home it needs\./g)).toBe(NEIGHBORS.length);
    expect(html).toMatch(/Well shown|Widely practiced|Tradition says/);
    expect(html).toContain(NEIGHBOR_LICENSE);
  });

  it("filters by climate and by part of the world, and says plainly when nothing is left", () => {
    for (const climate of ["cold", "tropical", "arid"] as const) {
      const list = wildList(climate, "");
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThan(NEIGHBORS.length);
      expect(list.every((n) => n.climates.includes(climate))).toBe(true);
    }
    for (const realm of REALMS) {
      const list = wildList("", realm);
      expect(list.length, realm).toBeGreaterThan(0);
      expect(list.every((n) => n.realms.includes(realm))).toBe(true);
    }
    const both = wildList("temperate", "Palearctic");
    expect(both.every((n) => n.climates.includes("temperate") && n.realms.includes("Palearctic"))).toBe(true);
    expect(both.length).toBeLessThanOrEqual(wildList("temperate", "").length);
    expect(both.length).toBeLessThanOrEqual(wildList("", "Palearctic").length);
  });

  it("names the parts of the world in plain words", () => {
    expect(html).toContain("Europe and northern Asia");
    expect(html).toContain("Central and South America");
    expect(html).not.toMatch(/>Palearctic</);
    expect(html).toContain("Any climate");
  });

  it("keeps the library to one h1, two named selects and a live count, with no money and no gendered words", () => {
    expect(count(html, /<h1[ >]/g)).toBe(1);
    expect(count(html, /<select/g)).toBe(2);
    expect(html).toMatch(/<label[^>]*>Climate<\/label>/);
    expect(html).toMatch(/<label[^>]*>Part of the world<\/label>/);
    expect(html).toMatch(/<h2[^>]*aria-live="polite"/);
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
  });
});

/* ---------------- courting the land and walking it ---------------- */

/** a land design with docs made by real steps, so the markup shows what the reducer keeps */
function landWith(steps: Step[], kind: "land" | "wedding" = "land"): View {
  let docs = newDocs("w9", { ...(kind === "land" ? { kind: "land" as const, name: "Hillside homestead" } : {}), a: { word: "Goddess", name: "Sarah" }, b: { word: "God", name: "John" } }, { now: NOW, id: () => "i1" });
  let n = 0;
  for (const s of steps) docs = applyStep(docs, s, partner, { now: NOW, id: () => `p${(n++).toString(36).padStart(5, "0")}` }).docs;
  return viewFor(docs, partner);
}
const PLACE = "p00000";
const addPlace: Step = { step: "place.add", name: "The south meadow" };

describe("going back to a place", () => {
  it("keeps visits in time order, whatever order they were added in, and takes one away by its place in the list", () => {
    const view = landWith([
      addPlace,
      { step: "place.visit", id: PLACE, date: "2026-06-20", note: "The swallows were back." },
      { step: "place.visit", id: PLACE, date: "2026-03-14" },
      { step: "place.visit", id: PLACE, date: "2026-09-02", note: "We slept there under the stars." },
    ]);
    const place = view.plan.land.places[0];
    expect(visitsInOrder(place.visits).map((v) => v.date)).toEqual(["2026-03-14", "2026-06-20", "2026-09-02"]);
    // what the screen sends to take one away is the place in the stored list
    const gone = visitsInOrder(place.visits)[1];
    const after = landWith([addPlace, { step: "place.visit", id: PLACE, date: "2026-06-20", note: "The swallows were back." }, { step: "place.visit", id: PLACE, date: "2026-03-14" }, { step: "place.visit", id: PLACE, date: "2026-09-02" }, { step: "place.unvisit", id: PLACE, index: gone.index }]);
    expect(after.plan.land.places[0].visits?.map((v) => v.date)).toEqual(["2026-03-14", "2026-09-02"]);
  });

  it("writes a night under the stars into the line, for a person or a couple", () => {
    expect(visitNote(true, " the owl called ", true)).toBe("I slept there under the stars. the owl called");
    expect(visitNote(true, "", false)).toBe("We slept there under the stars.");
    expect(visitNote(false, " just light ", false)).toBe("just light");
    expect(visitNote(false, " ", false)).toBe("");
    expect(visitNote(false, "x".repeat(LIMITS.note + 50), true)).toHaveLength(LIMITS.note);
  });

  it("says a day as words, with no time zone to move it", () => {
    expect(dayWords("2026-03-14")).toBe("March 14, 2026");
    expect(dayWords("2026-12-01")).toBe("December 1, 2026");
    expect(dayWords("nonsense")).toBe("nonsense");
  });

  it("shows the visits, the day they both knew, and the buttons that keep and take them away", () => {
    const view = landWith(
      [addPlace, { step: "place.visit", id: PLACE, date: "2026-03-14", note: "Frost on the grass." }, { step: "place.update", id: PLACE, knewOn: "2026-03-14" }, { step: "place.choose", id: PLACE }],
      "wedding",
    );
    const html = held_(view, "place", h(PlaceStage));
    expect(html).toContain("When you go back");
    expect(html).toContain("March 14, 2026");
    expect(html).toContain("Frost on the grass.");
    expect(html).toContain("The day we both knew");
    expect(html).toContain("Change the day");
    expect(html).toContain("Clear the day");
    expect(html).toContain("Add a visit");
    expect(html).toMatch(/aria-label="Remove the visit to [^"]+ on March 14, 2026"/);
    expect(html).toContain("What the books say");
    expect(html).toContain("Book 6, The Book of Kin");
  });

  it("offers the day of knowing when there is none yet, and no visits list", () => {
    const html = held_(landWith([addPlace], "wedding"), "place", h(PlaceStage));
    expect(html).toContain("No visits kept yet");
    expect(count(html, /Add the day you both knew/g)).toBe(1);
    expect(html).not.toContain("Clear the day");
  });

  it("speaks for one person or a household in a land design, with no both and no wedding", () => {
    const view = landWith([addPlace, { step: "place.visit", id: PLACE, date: "2026-03-14" }, { step: "place.update", id: PLACE, knewOn: "2026-03-14" }, { step: "place.choose", id: PLACE }]);
    const html = held_(view, "place", h(PlaceStage));
    expect(html).toContain("When you go back");
    expect(html).toContain("Add a visit");
    expect(html).toContain("The day I knew");
    expect(html).toContain("Walk it before you draw it");
    expect(html).not.toMatch(/\bboth\b/i);
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess|\bwe\b/i);
    expect(html).not.toMatch(/[–—]/);
  });
});

describe("walking it before drawing it", () => {
  it("shows the walk only once a place is chosen", () => {
    const none = held_(landWith([]), "place", h(PlaceStage));
    expect(none).not.toContain("Walk it before you draw it");
    const unchosen = held_(landWith([addPlace]), "place", h(PlaceStage));
    expect(unchosen).not.toContain("Walk it before you draw it");
    const chosen = held_(landWith([addPlace, { step: "place.choose", id: PLACE }]), "place", h(PlaceStage));
    expect(chosen).toContain("Walk it before you draw it");
  });

  it("lists the three walks as ticks, says they are only a reminder kept here, and ends with a link to the design stage", () => {
    const html = held_(landWith([addPlace, { step: "place.choose", id: PLACE }], "wedding"), "place", h(PlaceStage));
    for (const s of WALK_STEPS) expect(html).toContain(s.text);
    expect(WALK_STEPS).toHaveLength(3);
    expect(count(html.slice(html.indexOf("Walk it before you draw it")), /type="checkbox"/g)).toBeGreaterThanOrEqual(3);
    expect(html).toContain("just a reminder for you");
    expect(html).toContain("stay in this browser");
    expect(html).toMatch(/href="\/w\/abc123xyz9\/design"[^>]*>On to drawing it</);
    expect(html).toContain("Book 8 part 2");
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
  });

  it("keeps its ticks under a key of its own for each design", () => {
    expect(walkKey("abc")).toBe("wr-walk-abc");
    expect(walkKey("abc")).not.toBe(walkKey("abd"));
  });
});

/* ---------------- how we met ---------------- */

describe("the story prompts", () => {
  const met = (text: string | undefined, key: Parameters<typeof composeMet>[1], value: string) => composeMet(text, key, value);

  it("compose three lines into the one saved text, above what was written freely, in the order of the prompts", () => {
    let t = met("We have been friends for years.", "hands", "a carved spoon");
    t = met(t, "where", "the midsummer festival");
    t = met(t, "hour", "we talked at the edge of the dancing");
    expect(t.split("\n")).toEqual([
      "Where we met: the midsummer festival",
      "The hour we first talked: we talked at the edge of the dancing",
      "What my hands made for you: a carved spoon",
      "We have been friends for years.",
    ]);
    expect(metParts(t)).toEqual({ where: "the midsummer festival", hour: "we talked at the edge of the dancing", hands: "a carved spoon" });
  });

  it("changes a line in place, takes it out when it is emptied, and leaves the free text alone", () => {
    const start = "Where we met: a market\nWhat my hands made for you: a bowl\nIt rained.";
    expect(met(start, "where", "the orchard sale")).toBe("Where we met: the orchard sale\nWhat my hands made for you: a bowl\nIt rained.");
    expect(met(start, "hands", "  ")).toBe("Where we met: a market\nIt rained.");
    expect(met("Where we met: a market", "where", "")).toBe("");
    expect(met(undefined, "where", "")).toBe("");
    expect(met(undefined, "hour", "an hour")).toBe("The hour we first talked: an hour");
    expect(met("x", "where", "a  b\n c")).toBe("Where we met: a b c\nx");
  });

  it("show above the free text for a wedding, with the books' telling in a closed panel", () => {
    const html = stage(h(StoryStage), "story");
    for (const p of MET_PROMPTS) expect(html).toContain(p.label);
    expect(html).toContain("Where we met");
    expect(html).toContain("The hour we first talked");
    expect(html).toContain("What my hands made for you");
    expect(html).toContain("What the books say");
    expect(html).toContain("Book 8 part 2");
    expect(html.indexOf("The hour we first talked")).toBeLessThan(html.indexOf("In a few lines, if you like"));
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
  });

  it("show the saved lines, and look back for a couple who are already together", () => {
    const view = togetherView();
    const withLines = { ...view, plan: { ...view.plan, couple: { ...view.plan.couple, howWeMet: "Where we met: a market" } } } as View;
    const html = held_(withLines, "story", h(StoryStage));
    expect(html).toContain("Where we met, long ago");
    expect(html).toContain("Think back");
    expect(html).toContain('value="a market"');
    expect(html).not.toContain("Three small questions, if they help you begin");
  });

  it("are not shown in a land design", () => {
    const html = held_(landView(), "story", h(StoryStage));
    expect(html).not.toContain("The hour we first talked");
    expect(html).not.toContain("What my hands made for you");
    expect(html).not.toContain("Three small questions");
  });
});

describe("the new page offers the starters and a shared design", () => {
  const land = (search: string) => renderToStaticMarkup(h(Router, { ssrPath: "/w/new", ssrSearch: search } as never, h(New)));

  it("asks Where would you like to begin after the land's name, with all five starters, and the books' line about beginning with one seed", () => {
    const html = land("way=land");
    expect(html).toContain("Where would you like to begin?");
    expect(html.indexOf("What do you call this land?")).toBeLessThan(html.indexOf("Where would you like to begin?"));
    for (const s of STARTERS) {
      expect(html).toContain(s.name);
      // the pot's card says plainly that the smallest map is five meters across
      expect(html).toContain(s.id === "pot" ? "A small corner, on the smallest map I draw" : s.size);
    }
    expect(count(html, /type="radio"/g)).toBe(5);
    expect(html).toContain("plant the seed of your family tree in a clay pot");
    expect(html).toContain("Book 5, Who Are We?: Making it come true, page 118.");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess/i);
    expect(html).not.toMatch(/[–—]/);
  });

  it("keeps the trap and the timer, and has exactly one h1", () => {
    const html = land("way=land&start=pot");
    expect(html).toMatch(/name="company"/);
    expect(html).toMatch(/tabindex="-1"/);
    expect(count(html, /<h1[ >]/g)).toBe(1);
    expect(html).toMatch(/type="radio"[^>]*checked=""[^>]*value="pot"/);
    expect(html).toContain("What is it like where you are?");
  });

  it("does not offer starters to a wedding or a couple who are already together", () => {
    expect(land("")).not.toContain("Where would you like to begin?");
    expect(land("way=together")).not.toContain("Where would you like to begin?");
    expect(land("from=abcdefghijkl")).not.toContain("Starting from");
  });

  it("keeps the submit button resting, longer than the server's bot check, with a calm line and a polite announcement", () => {
    expect(READY_MS).toBeGreaterThanOrEqual(MIN_FILL_MS + 1500);
    const land = renderToStaticMarkup(h(Router, { ssrPath: "/w/new", ssrSearch: "way=land" } as never, h(New)));
    expect(land).toMatch(/<button[^>]*disabled[^>]*>Getting your land ready/);
    expect(land).toMatch(/role="status"[^>]*aria-live="polite"[^>]*>I am getting this ready/);
    const wedding = renderToStaticMarkup(h(Router, { ssrPath: "/w/new" } as never, h(New)));
    expect(wedding).toMatch(/<button[^>]*disabled[^>]*>Getting ready/);
  });

  it("holds the form while a shared design is being found, and does not show starters over it", () => {
    const html = land("way=land&from=abcdefghijkl");
    expect(html).toContain("Looking for that shared design");
    expect(html).not.toContain("Where would you like to begin?");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Beginning|<button[^>]*disabled/);
  });
});

/* ---------------- round 7, lane U: what the settings and the story stage add ---------------- */

describe("the settings a land design and a wedding gain", () => {
  const withNote = (v: View, over: Partial<View["after"]["journal"][number]> = {}) => {
    v.after.journal.push({ id: "j1", name: "Rye", by: "partner", text: TAKEN_DOWN, createdAt: NOW, private: true, ...over });
    return v;
  };

  it("gives a land design the call for a planting day, who the land is for, and the share card's line on reports", () => {
    const html = held_(landView(), "settings", h(SettingsStage));
    expect(html).toContain(PLANTING_CALL.title);
    expect(html).toContain(PLANTING_CALL.call);
    // a land design has living on it from the first day, so who the land is for is written there, and linked from here
    expect(html).toContain("Who this land is for");
    expect(html).toContain(SETTINGS_MORE.forWhom.link);
    expect(html).toContain('href="/w/abc123xyz9/living#forwhom"');
    expect(html).not.toContain(KINFOLK.forWhom.label);
    expect(html).toContain("Anyone who reads a shared design can report it to me");
    expect(html).toContain("I read each report");
    expect(html).toContain("is never touched");
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });

  it("links a land design that has called its planting day to who the land is for, on the living map", () => {
    const v = landView();
    v.plan.plantingDay = true;
    const html = held_(v, "settings", h(SettingsStage));
    expect(html).toContain(PLANTING_CALL.called);
    expect(html).toContain(SETTINGS_MORE.forWhom.link);
    expect(html).toContain('href="/w/abc123xyz9/living#forwhom"');
    // the editor is on the living map, not here
    expect(html).not.toContain(KINFOLK.forWhom.label);
    expect(html).not.toMatch(/wedding|beloved|God\b|Goddess/i);
  });

  it("links a wedding to who the land is for, says the same about reports, and offers no planting day or solo page", () => {
    const html = stage(h(SettingsStage), "settings");
    expect(html).toContain(SETTINGS_MORE.forWhom.link);
    expect(html).toContain("/games/wedding/sample/living#forwhom");
    expect(html).toContain("Anyone who reads a shared design can report it to me");
    expect(html).not.toContain(PLANTING_CALL.call);
    expect(html).not.toContain(WHO_MEET.title);
  });

  it("offers a design begun alone the page on who it hopes to meet, closed, and not a design with two people in it", () => {
    const alone = held_(landView(), "settings", h(SettingsStage));
    expect(alone).toContain(WHO_MEET.title);
    expect(alone).toContain(WHO_MEET.chip);
    expect(alone).not.toContain(WHO_MEET.text);
    const two = landView();
    two.plan.couple.seats.b.joined = true;
    expect(held_(two, "settings", h(SettingsStage))).not.toContain(WHO_MEET.title);
  });

  it("shows the note a taken down design leaves, to the partners, only while it is not shared", () => {
    const down = held_(withNote(landView()), "settings", h(SettingsStage));
    expect(down).toContain("This design is no longer shared. If you wonder why, write to me, Rye.");
    // a note left before the line was reworded is still found, and reads in the new words
    expect(held_(withNote(landView(), { text: TAKEN_DOWN_BEFORE }), "settings", h(SettingsStage))).toContain(TAKEN_DOWN);
    expect(held_(landView(), "settings", h(SettingsStage))).not.toContain("no longer shared");
    // a public note by that name is not the private one
    expect(held_(withNote(landView(), { private: false }), "settings", h(SettingsStage))).not.toContain("no longer shared");
    // shared again: the note is not shown (the server also takes it away)
    const again = withNote(landView());
    again.plan.shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: NOW, renewedAt: NOW };
    expect(held_(again, "settings", h(SettingsStage))).not.toContain("no longer shared");
  });
});

describe("who I hope to meet, in the story stage of a land design begun alone", () => {
  it("replaces how we met with the page for one person, and keeps nobody's guests in it", () => {
    const html = held_(landView(), "story", h(StoryStage));
    expect(html).toContain(WHO_MEET.title);
    expect(html).toContain(WHO_MEET.label);
    expect(html).toContain("It is not a way to find anyone");
    expect(html).not.toContain("Your guests will read this on their invitation");
    expect(html).not.toContain("We have children");
    // the rest of this stage is the older land wording; the new page itself never says wedding or beloved
    expect(html.slice(html.indexOf(WHO_MEET.title))).not.toMatch(/wedding|beloved\b|God\b|Goddess/i);
  });

  it("saves the text as the design's one story field, worded for this case", () => {
    const v = landView();
    v.plan.couple.howWeMet = "Someone who keeps bees.";
    const html = held_(v, "story", h(StoryStage));
    expect(html).toContain("Someone who keeps bees.");
    expect(html).toContain(WHO_MEET.clear);
    expect(readFileSync(path.resolve(import.meta.dirname, "../../client/src/components/wedding/ring/WhoIHopeToMeet.tsx"), "utf8")).toContain('step: "couple.story", howWeMet');
  });

  it("is not shown once someone has joined the design, which has its own story", () => {
    const v = landView();
    v.plan.couple.seats.b.joined = true;
    const html = held_(v, "story", h(StoryStage));
    expect(html).not.toContain(WHO_MEET.title);
    expect(html).toContain("How we met");
  });

  it("never reaches a household, a guest or an elder", () => {
    for (const actor of [elder, { role: "guest", guestId: "g" } as Actor]) {
      expect(held_(landView(actor), "story", h(WhoIHopeToMeetBody))).toBe("");
    }
  });
});

/*
 * The journey screens: the public door, the first screen of a new wedding,
 * and the four stages of the first half (story, place, elders, settings),
 * rendered on the server inside the sample wedding. Small checks on the
 * things that matter: one h1, the right controls for the right role, and
 * never a word that assumes who is God and who is Goddess.
 */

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
import { buildCreateBody, wayFrom, type NewForm } from "../../client/src/components/wedding/journey/newBody";
import Space from "../../client/src/pages/wedding/Space";
import { newDocs } from "../../shared/wedding/apply";
import { stagesFor } from "../../shared/wedding/stages";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, PlaceFacts, View } from "../../shared/wedding/types";
import Door from "../../client/src/pages/wedding/Door";
import Library from "../../client/src/pages/wedding/Library";
import New from "../../client/src/pages/wedding/New";
import { DOOR, ELDER_PROMPTS, LAND_COPY, SPACE, TOGETHER_STORY } from "../../shared/wedding/copy";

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
  it("shows the books' words for the first partner as they will be said", () => {
    expect(html).toContain("With you, my beautiful God, I could create a Space of Love to last forever.");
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
  it("explains how to get back in", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/w" } as never, h(EnterHelp, { trouble: "closed" })));
    expect(html).toContain("Send me a sign-in link");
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
  it("shows the words each partner will say", () => {
    expect(html).toContain("As each of you will say them");
    expect(html).toContain("We have children");
  });
});

describe("the place stage", () => {
  const html = stage(h(PlaceStage), "place");
  it("lists the hectare as the books' ideal", () => {
    expect(html).toContain("One hectare");
    expect(html).toContain("The books&#x27; ideal");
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
    expect(html).toContain("Thank them, not now");
    expect(html).toContain("Blessed by our elders");
    expect(html).not.toContain("Leave this with them");
  });
});

describe("the settings stage", () => {
  const html = stage(h(SettingsStage), "settings");
  it("lets a partner choose who speaks and crowns, and delete everything", () => {
    expect(html).toContain("Who speaks from the mound");
    expect(html).toContain("Who crowns whom");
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
      "We are planning our wedding",
      "We are already together, and ready to marry a land",
      "I am designing a homestead",
    ]);
    expect(SPACE.ways[2].text).toContain("One person can begin alone");
  });
  it("opens a design, walks the sample, and says what is here and what is coming", () => {
    expect(html).toMatch(/href="\/w"/);
    expect(html).toMatch(/href="\/games\/wedding\/sample"/);
    expect(html).toContain("What is here today");
    expect(html).toContain("What is coming");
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
  it("offers exactly The land, The design, Other eyes, Print and Settings, and never says wedding", () => {
    const html = held_(landView(), "place", h("p", null, "inside"), true);
    const nav = html.match(/<nav[^>]*aria-label="Parts of this design"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const titles = [...nav.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    expect(titles).toEqual(["The land", "The design", "Other eyes", "Print", "Settings"]);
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
    expect(html).toContain("My email");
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
    expect(html).toContain("Use where I am now");
    expect(html).toContain("Paste a map link or coordinates");
    expect(html).toContain("I would rather choose by hand");
    expect(html).toContain("Only a rounded spot, about ten kilometers wide, is kept");
    expect(html.indexOf("Where is your land?")).toBeLessThan(html.indexOf("Which half of the world"));
    expect(html.indexOf("Where is your land?")).toBeLessThan(html.indexOf("We have land"));
  });
  it("is a named section with its own heading, and the buttons are real buttons", () => {
    expect(html).toMatch(/<section[^>]*aria-labelledby="where-land"/);
    expect(html).toMatch(/<h2[^>]*id="where-land"/);
    expect(html).toMatch(/<button[^>]*>Use where I am now<\/button>/);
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
    expect(imgs).toHaveLength(3);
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
    expect((out.match(/<svg[^>]*role="img"/g) ?? []).length).toBe(2);
    expect(out).toMatch(/a tropical climate/);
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
    expect(html).toContain("The circle, the households, who is bringing what, and the day");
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
  it("draws the library: one h1, four tabs, and the designs tab first", () => {
    const html = renderToStaticMarkup(h(Router, { ssrPath: "/space/library" } as never, h(Library)));
    expect(count(html, /<h1[ >]/g)).toBe(1);
    for (const t of ["Designs", "Plants", "Guilds", "Wild neighbors"]) expect(html).toContain(`>${t}<`);
    expect(count(html, /role="tab"/g)).toBe(4);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Designs/);
    expect(html).toContain("Search by title or ecoregion");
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
    expect(wild).toContain("Coming");
    expect(wild).toContain("Owls for rodents");
  });
});

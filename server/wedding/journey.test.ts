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
import type { Actor, View } from "../../shared/wedding/types";
import Door from "../../client/src/pages/wedding/Door";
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

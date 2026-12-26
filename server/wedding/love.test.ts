/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The love story (lane LOVE): loose dates, the old story lifted into its new
 * places without losing a word, the two steps and who may take them, that no
 * one but the two partners ever receives any of it (every other role, the
 * public copy, the share guard), the screens, and that the sky calculation
 * stays in its own lazy chunk.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { leaks, privateStrings, publicCopy } from "../../shared/wedding/commons";
import { CHARTS, LOVE, READING } from "../../shared/wedding/love/copy";
import { liftOld, loveTelling, looseKey, looseWords, parseLoose, readLove, timeline } from "../../shared/wedding/love/story";
import { stepSchema, STEP_ROLES, StepError, type Step } from "../../shared/wedding/steps";
import { viewFor } from "../../shared/wedding/view";
import type { Actor, Birth, Docs, Shared, View } from "../../shared/wedding/types";
import { ELDER, GUEST, hh, makeCtx, PA, PB, seededWedding } from "./testkit";
import type { WeddingCtx } from "../../client/src/components/wedding/store";
import StoryStage from "../../client/src/components/wedding/journey/StoryStage";
import { LoveStory } from "../../client/src/components/wedding/love/LoveStory";
import { LazyCharts } from "../../client/src/components/wedding/love/LazyCharts";
import { LandLoveStory } from "../../client/src/components/wedding/love/LandLoveStory";
import Charts, { chartOfBirth } from "../../client/src/components/wedding/love/Charts";
import { WhoIHopeToMeet, WhoIHopeToMeetBody } from "../../client/src/components/wedding/ring/WhoIHopeToMeet";
import { keepsakeData } from "../../client/src/components/wedding/day/KeepsakeParts";

const held: { ctx: WeddingCtx | null } = { ctx: null };
vi.mock("../../client/src/components/wedding/store", async (orig) => {
  const real = await orig<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => held.ctx ?? real.useWedding() };
});
(globalThis as { React?: typeof React }).React = React;

const ctxOf = (view: View): WeddingCtx =>
  ({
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
    base: "/w/abc123xyz9",
  }) as WeddingCtx;

function render(view: View, el: ReactElement, stage = "story") {
  held.ctx = ctxOf(view);
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: `/w/abc123xyz9/${stage}` } as never, el));
  } finally {
    held.ctx = null;
  }
}

const ctx = () => makeCtx(500);
const go = (d: Docs, step: Record<string, unknown>, actor: Actor) => applyStep(d, stepSchema.parse(step) as Step, actor, ctx()).docs;

const BIRTH_A: Birth = { date: "1990-06-15", time: "14:30", zone: "America/New_York", place: "New York City" };
const BIRTH_B: Birth = { date: "1995-03-03", time: "14:54", zone: "Asia/Tokyo", place: "Tokyo" };

/** the seeded wedding with a whole love story and both birth details in it */
function lovedDocs(): Docs {
  let d = seededWedding().docs;
  d = go(d, { step: "love.set", metPlace: "the midsummer fire at Velden", metOn: "2019-summer", hour: "we talked about bees until the dancing stopped" }, PA);
  d = go(d, { step: "love.set", hands: "a cedar spoon with a carved leaf" }, PA);
  d = go(d, { step: "love.set", hands: "a woven basket of willow" }, PB);
  d = go(d, { step: "love.set", daysFrom: "2019-09-12", daysTo: "2019-09-14", daysWords: "three days at the walnut farm", story: "Our telling, word for word." }, PB);
  d = go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, PA);
  d = go(d, { step: "love.birth", seat: "b", birth: BIRTH_B }, PB);
  return d;
}

/* ---------------- loose dates ---------------- */

describe("a date as loose as a couple likes", () => {
  it("reads a year, a season, a month and a day, and nothing else", () => {
    expect(parseLoose("2019")).toEqual({ year: 2019 });
    expect(parseLoose("2019-fall")).toEqual({ year: 2019, season: "fall" });
    expect(parseLoose("2019-06")).toEqual({ year: 2019, month: 6 });
    expect(parseLoose("2019-06-14")).toEqual({ year: 2019, month: 6, day: 14 });
    for (const bad of ["19", "2019-13", "2019-02-30", "2019-autumn", "2019-06-14T", "", "1700"]) expect(parseLoose(bad), bad).toBeNull();
  });
  it("says it in words, and orders it with a year alone first in its year", () => {
    expect(["2019", "2019-spring", "2019-06", "2019-06-14"].map(looseWords)).toEqual(["2019", "spring 2019", "June 2019", "June 14, 2019"]);
    const order = ["2020", "2019-06-14", "2019", "2019-fall", "2019-spring"].sort((a, b) => looseKey(a)! - looseKey(b)!);
    expect(order).toEqual(["2019", "2019-spring", "2019-06-14", "2019-fall", "2020"]);
  });
  it("refuses a loose date that is not one", () => {
    expect(() => stepSchema.parse({ step: "love.set", metOn: "last june" })).toThrow();
    expect(stepSchema.parse({ step: "love.set", metOn: null })).toBeTruthy();
  });
});

/* ---------------- the old story ---------------- */

describe("a story written before the love story", () => {
  const OLD = [
    "Where we met: the midsummer festival",
    "The hour we first talked: we talked at the edge of the dancing",
    "What my hands made for you: a carved spoon",
    "We have been friends for years.",
    "It rained the whole week.",
  ].join("\n");

  function oldDocs(): Docs {
    const d = seededWedding().docs;
    d.plan.couple.howWeMet = OLD;
    delete d.plan.couple.love;
    return d;
  }

  it("reads with its lines in their new places, before anything is changed", () => {
    const d = oldDocs();
    const { love, story } = readLove(d.plan);
    expect(love).toEqual({ metPlace: "the midsummer festival", hour: "we talked at the edge of the dancing" });
    expect(story).toBe("What my hands made for you: a carved spoon\nWe have been friends for years.\nIt rained the whole week.");
    // reading changed nothing
    expect(d.plan.couple.howWeMet).toBe(OLD);
  });

  it("is lifted on the first love step, and not one word is lost", () => {
    const d = go(oldDocs(), { step: "love.set", metOn: "2018-summer" }, PB);
    const c = d.plan.couple;
    expect(c.love).toEqual({ metPlace: "the midsummer festival", hour: "we talked at the edge of the dancing", metOn: "2018-summer" });
    expect(c.howWeMet).toBe("What my hands made for you: a carved spoon\nWe have been friends for years.\nIt rained the whole week.");
    const all = [c.howWeMet, c.love?.metPlace, c.love?.hour].join("\n");
    for (const line of OLD.split("\n")) {
      const words = line.includes(":") ? line.slice(line.indexOf(":") + 1).trim() : line;
      expect(all, line).toContain(words);
    }
  });

  it("keeps an old line in the text when its new place is already filled", () => {
    const d = oldDocs();
    d.plan.couple.love = { metPlace: "the seed swap" };
    expect(liftOld(d.plan.couple)).toEqual({
      love: { metPlace: "the seed swap", hour: "we talked at the edge of the dancing" },
      howWeMet: "Where we met: the midsummer festival\nWhat my hands made for you: a carved spoon\nWe have been friends for years.\nIt rained the whole week.",
    });
  });

  it("is unchanged by the old step, which still writes the text as it always has", () => {
    const d = go(oldDocs(), { step: "couple.story", children: true }, PA);
    expect(d.plan.couple.howWeMet).toBe(OLD);
  });

  it("reads as before in the couple's own keepsake book", () => {
    const d = go(oldDocs(), { step: "love.set", metOn: "2018" }, PA);
    const told = loveTelling(d.plan);
    expect(told).toContain("Where we met: the midsummer festival, 2018");
    expect(told).toContain("The hour we first talked: we talked at the edge of the dancing");
    expect(told).toContain("It rained the whole week.");
    expect(told).not.toContain("1990");
  });

  it("a free text with no old lines is the story, as it is", () => {
    const d = seededWedding().docs;
    d.plan.couple.howWeMet = "We met at a gate.";
    expect(readLove(d.plan)).toEqual({ love: {}, story: "We met at a gate." });
  });
});

/* ---------------- the steps ---------------- */

describe("the love story's steps", () => {
  it("are for partners only", () => {
    expect(STEP_ROLES["love.set"]).toEqual(["partner"]);
    expect(STEP_ROLES["love.birth"]).toEqual(["partner"]);
    const d = seededWedding().docs;
    for (const actor of [ELDER, GUEST, hh("h1")]) {
      expect(() => go(d, { step: "love.set", hour: "x" }, actor)).toThrow(StepError);
      expect(() => go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, actor)).toThrow(StepError);
    }
  });

  it("let each partner write only their own hands, and either partner the shared parts", () => {
    const d = lovedDocs();
    expect(d.plan.couple.love?.hands).toEqual({ a: "a cedar spoon with a carved leaf", b: "a woven basket of willow" });
    const cleared = go(d, { step: "love.set", hands: null }, PB);
    expect(cleared.plan.couple.love?.hands).toEqual({ a: "a cedar spoon with a carved leaf" });
    expect(d.plan.couple.love?.metPlace).toBe("the midsummer fire at Velden");
    expect(d.plan.couple.love?.daysWords).toBe("three days at the walnut farm");
    expect(d.plan.couple.howWeMet).toBe("Our telling, word for word.");
  });

  it("take a part out when it is emptied, and leave no empty story behind", () => {
    let d = seededWedding().docs;
    d = go(d, { step: "love.set", hour: "an hour" }, PA);
    d = go(d, { step: "love.set", hour: "  " }, PA);
    expect(d.plan.couple.love).toBeUndefined();
  });

  it("let each partner set only their own birth details, never the other's", () => {
    const d = seededWedding().docs;
    expect(() => go(d, { step: "love.birth", seat: "b", birth: BIRTH_B }, PA)).toThrow(/not-allowed/);
    expect(() => go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, PB)).toThrow(/not-allowed/);
    const mine = go(d, { step: "love.birth", seat: "b", birth: BIRTH_B }, PB);
    expect(mine.plan.couple.love?.birth).toEqual({ b: BIRTH_B });
  });

  it("let each partner remove only their own, which takes the chart away for both", () => {
    const d = lovedDocs();
    expect(() => go(d, { step: "love.birth", seat: "a", birth: null }, PB)).toThrow(/not-allowed/);
    const gone = go(d, { step: "love.birth", seat: "a", birth: null }, PA);
    expect(gone.plan.couple.love?.birth).toEqual({ b: BIRTH_B });
    for (const actor of [PA, PB]) expect(viewFor(gone, actor).plan.couple.love?.birth?.a).toBeUndefined();
  });

  it("keep only what was typed: a date, a time or a rough part of the day, a zone, a town; nothing worked out", () => {
    const d = go(seededWedding().docs, { step: "love.birth", seat: "a", birth: { date: "1990-06-15", about: "morning", zone: "Europe/London", place: "London" } }, PA);
    expect(d.plan.couple.love?.birth?.a).toEqual({ date: "1990-06-15", about: "morning", zone: "Europe/London", place: "London" });
    expect(() => stepSchema.parse({ step: "love.birth", seat: "a", birth: { ...BIRTH_A, type: "Projector" } })).not.toThrow();
    const stripped = go(seededWedding().docs, { step: "love.birth", seat: "a", birth: { ...BIRTH_A, type: "Projector", profile: "2/5" } }, PA);
    expect(Object.keys(stripped.plan.couple.love!.birth!.a!).sort()).toEqual(["date", "place", "time", "zone"]);
  });

  it("refuse a birth date not yet come, a day that is not one, and a zone no clock knows", () => {
    const d = seededWedding().docs;
    expect(() => go(d, { step: "love.birth", seat: "a", birth: { ...BIRTH_A, date: "2030-01-01" } }, PA)).toThrow(/bad/);
    expect(() => stepSchema.parse({ step: "love.birth", seat: "a", birth: { ...BIRTH_A, date: "1990-02-30" } })).toThrow();
    expect(() => go(d, { step: "love.birth", seat: "a", birth: { ...BIRTH_A, zone: "Mars/Olympus" } }, PA)).toThrow(/bad/);
    expect(() => stepSchema.parse({ step: "love.birth", seat: "a", birth: { ...BIRTH_A, zone: "<script>" } })).toThrow();
  });

  it("let a person designing alone keep their own", () => {
    const alone = newDocs("w-alone", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    const d = go(alone, { step: "love.birth", seat: "a", birth: BIRTH_A }, PA);
    expect(d.plan.couple.love?.birth?.a).toEqual(BIRTH_A);
  });
});

/* ---------------- privacy ---------------- */

const SECRETS = ["Velden", "bees until", "cedar spoon", "willow", "walnut farm", "word for word", "1990-06-15", "1995-03-03", "America/New_York", "Asia/Tokyo", "14:30", "New York City"];

describe("who receives the love story", () => {
  it("both partners see all of it, the other's birth details included", () => {
    const d = lovedDocs();
    for (const actor of [PA, PB]) {
      const v = viewFor(d, actor);
      expect(v.plan.couple.love?.birth).toEqual({ a: BIRTH_A, b: BIRTH_B });
      expect(v.plan.couple.love?.metPlace).toBe("the midsummer fire at Velden");
    }
  });

  for (const [who, actor] of [
    ["an elder", ELDER],
    ["a household", hh("hhX")],
    ["a guest", GUEST],
  ] as const) {
    it(`${who} receives none of it`, () => {
      const d = lovedDocs();
      // a real household of this wedding, so its own view is as full as it gets
      const real = actor.role === "household" ? hh(d.circle.households[0].id, "gA") : actor;
      const v = viewFor(d, real);
      expect(v.plan.couple.love).toBeUndefined();
      expect(v.plan.couple.howWeMet).toBeUndefined();
      const text = JSON.stringify(v);
      for (const s of SECRETS) expect(text, s).not.toContain(s);
      expect(text).not.toContain('"love"');
      expect(text).not.toContain('"birth"');
    });
  }

  it("a land design's elder and its planting-day circle receive none of it", () => {
    let d = newDocs("w-land2", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    d.plan.couple.seats.b.joined = true;
    d = go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, PA);
    d = go(d, { step: "love.set", hour: "we talked about bees until dark" }, PB);
    d = go(d, { step: "plan.plantingDay", on: true }, PA);
    for (const actor of [ELDER, GUEST]) {
      const text = JSON.stringify(viewFor(d, actor));
      expect(text).not.toContain("1990-06-15");
      expect(text).not.toContain("bees until");
    }
  });

  it("is never in the public copy, and the share guard knows its words", () => {
    const d = lovedDocs();
    const shared: Shared = { id: "abcdefghijkl", title: "Hill Farm", picture: false, at: "2026-11-25T10:00:00.000Z", renewedAt: "2026-11-25T10:00:00.000Z" };
    const pub = publicCopy(d, shared);
    expect(leaks(pub, d)).toEqual([]);
    const text = JSON.stringify(pub);
    for (const s of SECRETS) expect(text, s).not.toContain(s);
    const guarded = privateStrings(d).map((p) => p.text);
    for (const s of ["the midsummer fire at velden", "a cedar spoon with a carved leaf", "three days at the walnut farm", "1990-06-15"]) expect(guarded, s).toContain(s);
    // a title that carries words of the love story is refused
    expect(leaks(publicCopy(d, { ...shared, title: "The midsummer fire at Velden" }), d).length).toBeGreaterThan(0);
  });

  it("is in the owners' own download, which is a partner's view", () => {
    const v = viewFor(lovedDocs(), PA);
    expect(JSON.stringify({ plan: v.plan })).toContain("1990-06-15");
  });
});

/* ---------------- the screens ---------------- */

describe("the love story on the first stage", () => {
  it("shows the timeline in date order, undated things after, and every part", () => {
    const d = lovedDocs();
    d.plan.land.places = [{ id: "pl1", name: "Hill Farm", knewOn: "2020-04-02" }];
    const html = render(viewFor(d, PA), h(StoryStage));
    const entries = timeline(d.plan, "a", () => "Sarah").map((e) => [e.when, e.title]);
    expect(entries).toEqual([
      ["summer 2019", "We met: the midsummer fire at Velden"],
      ["summer 2019", "The hour we first talked"],
      ["September 12, 2019 to September 14, 2019", "Our first days together"],
      ["April 2, 2020", "The day we both knew, at Hill Farm"],
      ["", "What my hands made"],
      ["", "What Sarah's hands made"],
    ]);
    expect(html).toContain(LOVE.title);
    expect(html).toContain("data-love-timeline");
    expect(html.indexOf("summer 2019")).toBeLessThan(html.indexOf("April 2, 2020"));
    expect(html.indexOf("April 2, 2020")).toBeLessThan(html.indexOf(LOVE.undated));
    for (const t of ["How we met", LOVE.hour.label, LOVE.handsTitle, LOVE.daysTitle, LOVE.knewTitle, LOVE.ownTitle, "What the books say", "Book 8 part 2"]) expect(html, t).toContain(t);
    expect(html).toContain("You marked it in Finding the place: April 2, 2020, at Hill Farm.");
    // her hands are shown, written by her; mine is a field
    expect(html).toContain("a woven basket of willow");
    expect(html).toMatch(/value="a cedar spoon with a carved leaf"/);
    expect(html).toContain(">Our telling, word for word.</textarea>");
    expect(html).toContain(CHARTS.title);
    expect(html).toContain(CHARTS.privacy);
    expect(html).not.toMatch(/\b(bride|groom|husband|wife)\b/i);
  });

  it("shows an old story's lines in their new places", () => {
    const d = seededWedding().docs;
    d.plan.couple.howWeMet = "Where we met: a market\nIt rained.";
    const html = render(viewFor(d, PA), h(StoryStage));
    expect(html).toContain('value="a market"');
    expect(html).toContain(">It rained.</textarea>");
  });

  it("renders nothing of itself for anyone but a partner", () => {
    const d = lovedDocs();
    for (const actor of [ELDER, GUEST]) {
      const v = viewFor(d, actor);
      expect(render(v, h(LoveStory))).toBe("");
      expect(render(v, h(LazyCharts))).toBe("");
      expect(render(v, h(Charts))).toBe("");
    }
  });

  it("is in Settings, closed, for two people on a land design, and nowhere for one", () => {
    const d = newDocs("w-land3", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    expect(render(viewFor(d, PA), h(LandLoveStory), "settings")).toBe("");
    d.plan.couple.seats.b.joined = true;
    const html = render(viewFor(d, PA), h(LandLoveStory), "settings");
    expect(html).toContain(LOVE.title);
    expect(html).toContain("data-land-love");
  });

  it("never says wedding to two people on a land design", () => {
    const d = newDocs("w-land4", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    d.plan.couple.seats.b.joined = true;
    const html = render(viewFor(d, PA), h(React.Fragment, null, h(LoveStory), h(LazyCharts)), "settings");
    expect(html).not.toMatch(/wedding|bride|groom/i);
    expect(html).toContain("your co-designer");
  });
});

describe("the charts", () => {
  it("are worked out from the kept birth details alone, as the calculators say", () => {
    const a = chartOfBirth(BIRTH_A)!;
    expect([a.type, a.profile, a.authority]).toEqual(["Manifestor", "2/5", "Emotional"]);
    const b = chartOfBirth(BIRTH_B)!;
    expect([b.type, b.profile, b.authority]).toEqual(["Generator", "1/3", "Sacral"]);
    expect(chartOfBirth({ date: "1990-06-15", zone: "Nowhere/Here" })).toBeNull();
  });

  it("show each person, the two of them together, and what to do, in tabs", () => {
    const html = render(viewFor(lovedDocs(), PB), h(Charts));
    expect(html.match(/data-chart="true"/g)?.length).toBe(2);
    expect(html).toContain("data-love-pair");
    expect(html).toContain("data-love-practice");
    expect(html.match(/role="tab"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html).toContain(CHARTS.pairHeld(4));
    expect(html).toContain("Manifestor");
    expect(html).toContain("Generator");
    // both bodygraphs and the one of the two together
    expect(html.match(/data-center="Sacral"/g)?.length).toBe(3);
    expect(html).toContain(CHARTS.remove);
    // only one's own can be changed: one remove button
    expect(html.split(CHARTS.remove).length - 1).toBe(1);
  });

  it("credit Richard Rudd with the genekeys.com link and Ra Uru Hu in two short lines, the rest behind Sources", () => {
    const html = render(viewFor(lovedDocs(), PA), h(Charts));
    const credits = html.slice(html.indexOf("data-love-credits"));
    expect(credits).toContain("Richard Rudd");
    expect(credits).toContain("Ra Uru Hu");
    expect(credits).toMatch(/href="https:\/\/genekeys\.com\/[^"]*"/);
    expect(credits).toContain("<summary>Sources</summary>");
    const before = credits.slice(0, credits.indexOf("<details"));
    expect(before.match(/<p /g)?.length).toBe(2);
  });

  it("lane 6b: promise both kinds of people the truth: worked out in this browser, and nothing sent unless a reading is asked for", () => {
    // someone who never asks for a reading
    for (const p of [CHARTS.privacy, CHARTS.soloPrivacy]) {
      expect(p).toContain("worked out in this browser");
      expect(p).toMatch(/Nothing is sent to any other service unless (both of you|you) ask for a written reading/);
      expect(p).toContain("never a birth date, time or town");
      expect(p).toContain("work out roughly when you were born");
      expect(p).not.toMatch(/no other service is asked/);
    }
    expect(LOVE.lead).toContain("If you both ask for a written reading");
    // someone who asks: what is sent, to whom, and what is kept, before any yes
    for (const solo of [false, true]) {
      const said = READING.sent(solo).join(" ");
      expect(said).toContain("Anthropic, the company that makes Claude");
      expect(said).toContain("No birth date, time, town or time zone is written in it");
      // a chart is worked out from a birth: the consent says so plainly, before any yes, and never claims otherwise
      expect(said).toMatch(/a chart is worked out from a birth, so someone who knows these systems could work out roughly when (you were|each of you was) born from it/);
      expect(said).not.toMatch(/nothing is taken from your birth|never your birth details|nothing (comes|is taken) from (your|the) birth/i);
      // the truth about their own story: it is sent as they wrote it
      expect(said).toContain("Your own story is sent as you wrote it, so read it first");
      expect(said).toMatch(/say yes again/);
      expect(said).toContain("What is kept: the reading");
      expect(said).toContain("never in a shared copy");
      expect(said).toMatch(solo ? /until you say yes/ : /until both of you have said yes, each with your own link/);
    }
    expect(READING.termsLinks.map((l) => l.url)).toEqual(["https://www.anthropic.com/legal/commercial-terms", "https://www.anthropic.com/legal/privacy"]);
  });

  it("lane 6b: show the reading tab with what would be sent, built from the charts, and no birth detail in it", () => {
    const html = render(viewFor(lovedDocs(), PA), h(Charts));
    expect(html).toContain('data-tab="reading"');
    expect(html).toContain(READING.sentTitle);
    const sent = html.slice(html.indexOf("data-reading-sent"), html.indexOf("</details>", html.indexOf("data-reading-sent")));
    expect(sent).toContain("Write the reading for John and Sarah.");
    expect(sent).toContain("&lt;their_story&gt;");
    for (const s of ["1990", "1995", "14:30", "14:54", "New_York", "New York", "Tokyo"]) expect(sent, s).not.toContain(s);
    // nothing kept yet, so nothing to read, and neither has said yes
    expect(html).not.toContain("data-reading-text");
    expect(html).toContain('data-reading-yes="not-yet"');
    expect(html).toContain(READING.theirNotYet("Sarah"));
  });

  it("wait for the other, and never offer to fill in someone else's", () => {
    let d = seededWedding().docs;
    d = go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, PA);
    const html = render(viewFor(d, PA), h(Charts));
    expect(html).toContain(CHARTS.notYet("Sarah"));
    expect(html).toContain(CHARTS.pairWaiting);
    expect(html).not.toContain("data-love-pair");
    // the other partner's side has no form: Sarah sees the form for her own only
    const hers = render(viewFor(d, PB), h(Charts));
    expect(hers).toContain("data-birth-form");
    expect(hers.match(/data-birth-form/g)?.length).toBe(1);
  });

  it("speak to the person plainly, with no hedge, and give no health or money word", () => {
    const html = render(viewFor(lovedDocs(), PA), h(Charts));
    const said = html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    // Rye, 2026-12-04: no "lens not a verdict" line, no "is said to", no "not my claim"
    expect(said).not.toMatch(/In Human Design, |is said to|not my claim|not a verdict|a lens/);
    expect(CHARTS.intro).not.toMatch(/not my claim|lens|verdict|advice/);
    expect(CHARTS.intro).toContain("space of love");
    // and what a screen reader hears: every aria-label, title and alt on the page
    const heard = Array.from(html.matchAll(/\s(?:aria-label|title|alt)="([^"]*)"/g), (m) => m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'")).join(" | ");
    expect(heard.length).toBeGreaterThan(500);
    for (const words of [said, heard]) {
      expect(words).not.toMatch(/health|healing|prosperity|money|income|wealth|whom to marry/i);
      expect(words).not.toMatch(/In Human Design, |is said to|not my claim|not a verdict|a lens/);
      // a gift, in this app, is what a guest brings to the planting
      expect(words).not.toMatch(/gift/i);
    }
    // a word that could read as a verdict appears only as a pattern's name, never alone beside a name
    const verdicts = /Sterility|Fertility|Lust|Promiscuity|Frigidity|Entrapment|Sensuality|Shame|Humour|Repression|Guilt|Meanness|Aggression|Self-sabotage|Apathy|Disrespect|Alienation/g;
    for (const m of Array.from(said.matchAll(verdicts))) {
      const before = said.slice(Math.max(0, m.index! - 50), m.index);
      expect(before, m[0]).toMatch(/Gene Keys names this pattern "[^"]*$/);
    }
    // and each one is followed by its kind sentence
    expect(said).toMatch(/Gene Keys names this pattern "[^"]+" [^"]*What helps: /);
  });
});

describe("one person designing alone", () => {
  it("has their own chart in Who I hope to meet, worded for one", () => {
    let d = newDocs("w-alone2", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    d = go(d, { step: "love.birth", seat: "a", birth: BIRTH_A }, PA);
    const v = viewFor(d, PA);
    const body = render(v, h(WhoIHopeToMeetBody), "settings");
    expect(body).toContain(CHARTS.soloTitle);
    expect(body).toContain(CHARTS.soloPrivacy);
    const chart = render(v, h(Charts, { solo: true }), "settings");
    expect(chart).toContain("Manifestor");
    expect(chart).not.toContain("data-love-pair");
    const said = (body + chart).replace(/<[^>]+>/g, " ");
    expect(said).not.toMatch(/\b(we|us|our|the two of you)\b/i);
    expect(render(v, h(WhoIHopeToMeet, { open: true }), "settings")).toContain(CHARTS.soloTitle);
  });

  it("is not offered once a second person has joined (they have the love story)", () => {
    const d = newDocs("w-alone3", { kind: "land", a: { word: "Goddess" }, b: { word: "God" } }, ctx());
    d.plan.couple.seats.b.joined = true;
    expect(render(viewFor(d, PA), h(WhoIHopeToMeetBody), "settings")).not.toContain(CHARTS.soloTitle);
  });
});

describe("the keepsake book", () => {
  it("still tells how they met, from the love story, and never a birth date", () => {
    expect(keepsakeData(viewFor(lovedDocs(), PA)).met).toContain("the midsummer fire at Velden");
    const told = loveTelling(lovedDocs().plan);
    expect(told).toContain("Where we met: the midsummer fire at Velden, summer 2019");
    expect(told).toContain("Our telling, word for word.");
    expect(told).not.toMatch(/1990|1995|Tokyo/);
  });
});

/* ---------------- the lazy chunk ---------------- */

const ROOT = path.resolve(import.meta.dirname, "../..");
function filesIn(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesIn(p));
    else if (/\.(tsx?|mjs|js)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}
const rel = (p: string) => path.relative(ROOT, p).split(path.sep).join("/");

describe("the sky calculation loads only with the love story", () => {
  const app = [...filesIn(path.join(ROOT, "client/src")), ...filesIn(path.join(ROOT, "shared")), ...filesIn(path.join(ROOT, "server"))];

  it("astronomy-engine is imported by the sky file alone", () => {
    const hits = app.filter((f) => /from\s+["']astronomy-engine["']|import\(\s*["']astronomy-engine["']\s*\)/.test(readFileSync(f, "utf8"))).map(rel);
    expect(hits).toEqual(["shared/wedding/love/sky.ts"]);
  });

  it("the sky file is imported by the charts chunk alone, and the charts only through a lazy import", () => {
    const sky = app.filter((f) => /from\s+["'][^"']*love\/sky["']/.test(readFileSync(f, "utf8"))).map(rel);
    expect(sky).toEqual(["client/src/components/wedding/love/Charts.tsx"]);
    const statics = app.filter((f) => /from\s+["'][^"']*love\/Charts["']|from\s+["']\.\/Charts["']/.test(readFileSync(f, "utf8"))).map(rel);
    expect(statics).toEqual([]);
    const lazies = app.filter((f) => /import\(\s*["']\.\/Charts["']\s*\)/.test(readFileSync(f, "utf8"))).map(rel);
    expect(lazies).toEqual(["client/src/components/wedding/love/LazyCharts.tsx"]);
  });

  it("the server never reaches the sky", () => {
    const hits = filesIn(path.join(ROOT, "server")).filter((f) => /love\/sky|astronomy-engine|love\/Charts/.test(readFileSync(f, "utf8"))).map(rel);
    expect(hits).toEqual([]);
  });

  // after `pnpm build`: the library sits in a chunk of its own that the first load never names
  const assets = path.join(ROOT, "dist/public/assets");
  it.skipIf(!existsSync(assets))("the built app keeps it out of the entry chunk and every chunk it statically imports", () => {
    const js = readdirSync(assets).filter((f) => f.endsWith(".js"));
    const read = (f: string) => readFileSync(path.join(assets, f), "utf8");
    // a phrase only astronomy-engine carries
    const MARK = "Invalid precess direction";
    const holders = js.filter((f) => read(f).includes(MARK));
    // a build made before the love story existed holds none: nothing to check until the next build
    if (holders.length === 0) return;
    expect(holders.length).toBe(1);
    const html = readFileSync(path.join(ROOT, "dist/public/index.html"), "utf8");
    const entry = /src="\/assets\/([^"]+\.js)"/.exec(html)?.[1];
    expect(entry).toBeTruthy();
    // walk the entry's static imports
    const seen = new Set<string>();
    const walk = (f: string) => {
      if (seen.has(f)) return;
      seen.add(f);
      const src = read(f);
      for (const m of Array.from(src.matchAll(/(?:^|[;\n}])\s*import\s*(?:[^"'();]*?from\s*)?["']\.\/([^"']+\.js)["']/g))) walk(m[1]);
    };
    walk(entry!);
    expect(Array.from(seen)).not.toContain(holders[0]);
    for (const f of Array.from(seen)) expect(read(f).includes(MARK), f).toBe(false);
    // and the preloads in the page itself never name it
    expect(html).not.toContain(holders[0]);
  });
});

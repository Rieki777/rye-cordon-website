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
import { describe, expect, it } from "vitest";
import EldersStage from "../../client/src/components/wedding/journey/EldersStage";
import EnterHelp from "../../client/src/components/wedding/journey/EnterHelp";
import PlaceStage from "../../client/src/components/wedding/journey/PlaceStage";
import SettingsStage from "../../client/src/components/wedding/journey/SettingsStage";
import Shell, { Fallback } from "../../client/src/components/wedding/journey/Shell";
import StoryStage from "../../client/src/components/wedding/journey/StoryStage";
import { SampleProvider, type SampleAs } from "../../client/src/components/wedding/store";
import Door from "../../client/src/pages/wedding/Door";
import New from "../../client/src/pages/wedding/New";
import { DOOR, ELDER_PROMPTS } from "../../shared/wedding/copy";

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
    expect(html).toContain("Go to the door");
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

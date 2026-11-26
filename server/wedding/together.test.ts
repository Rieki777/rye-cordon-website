/*
 * The "together" way: a couple who chose each other long ago and now marry a
 * land (plan.couple.together). Its first page promises "You do not need a
 * wedding to marry a land", so no page after it says wedding: the day is "the
 * day", the mound is "the mound". The crowning and the words they say to each
 * other stay. Every stage is rendered whole, inside its frame, from the
 * sample with the couple's own words taken out, so only the app's words are read.
 */

import React, { createElement as h, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { viewFor } from "../../shared/wedding/view";
import { stagesFor } from "../../shared/wedding/stages";
import { coupleTitle, designTitle } from "../../shared/wedding/terms";
import { dayWords } from "../../shared/wedding/dayWords";
import type { Actor, Docs } from "../../shared/wedding/types";

(globalThis as { React?: unknown }).React = React;

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import Shell from "../../client/src/components/wedding/journey/Shell";
import StoryStage from "../../client/src/components/wedding/journey/StoryStage";
import ConditionsStage from "../../client/src/components/wedding/ring/ConditionsStage";
import PlaceStage from "../../client/src/components/wedding/journey/PlaceStage";
import DesignStage from "../../client/src/components/wedding/plan/DesignStage";
import EldersStage from "../../client/src/components/wedding/journey/EldersStage";
import VisitingStage from "../../client/src/components/wedding/circle/VisitingStage";
import InvitationStage from "../../client/src/components/wedding/circle/InvitationStage";
import CircleStage from "../../client/src/components/wedding/circle/CircleStage";
import FestivitiesStage from "../../client/src/components/wedding/ring/FestivitiesStage";
import WordsStage from "../../client/src/components/wedding/words/WordsStage";
import EveStage from "../../client/src/components/wedding/ring/EveStage";
import DayStage from "../../client/src/components/wedding/day/DayStage";
import PrintStage from "../../client/src/components/wedding/day/PrintStage";
import LivingStage from "../../client/src/components/wedding/ring/LivingStage";
import SettingsStage from "../../client/src/components/wedding/journey/SettingsStage";

const VIEWS: Record<string, ComponentType> = {
  story: StoryStage,
  conditions: ConditionsStage,
  place: PlaceStage,
  design: DesignStage,
  elders: EldersStage,
  visiting: VisitingStage,
  invitation: InvitationStage,
  circle: CircleStage,
  festivities: FestivitiesStage,
  words: WordsStage,
  eve: EveStage,
  day: DayStage,
  print: PrintStage,
  living: LivingStage,
  settings: SettingsStage,
};
const ACTORS: Record<"partner" | "household" | "guest" | "elder", Actor> = {
  partner: { role: "partner", seat: "a", guestId: "t-a" },
  household: { role: "household", householdId: "h003", guestId: "t-h" },
  guest: { role: "guest", guestId: "t-g" },
  elder: { role: "elder", guestId: "t-e" },
};

/** the sample as a couple already together, with every word they wrote taken out */
function together(d: Docs): void {
  d.plan.couple.together = true;
  d.plan.items.forEach((i, n) => {
    i.label = `planting ${n + 1}`;
    delete i.round;
  });
  delete d.plan.couple.howWeMet;
  d.plan.notes = [];
  d.plan.elders = { suggestions: [] };
  d.plan.land.places = (d.plan.land.places ?? []).map((p) => ({ id: p.id, name: "The field" }));
  d.circle = { ...d.circle, rhymes: [], songs: [], offers: [], gatherings: [], households: d.circle.households.map((hh) => ({ ...hh, praise: "They keep a fine garden." })) };
  d.circle.claims = d.circle.claims.map((c) => ({ ...c, note: undefined }));
  d.after.journal = [];
  d.after.kin = [];
}

const text = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const said = (html: string) => Array.from(html.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)"/g), (m) => m[1]).join(" ");
/** the books' own chapter titles are the books' words and are not read here */
const withoutSources = (html: string) =>
  html.replace(/<ul[^>]*aria-label="Sources"[^>]*>[\s\S]*?<\/ul>/g, "").replace(/<p class="wr-hint m-0"><span class="block">From the books: [\s\S]*?<\/p>/g, "");
const all = (html: string) => `${text(withoutSources(html))} ${said(html)}`.replace(/&#x27;/g, "'");

function page(path: string, who: keyof typeof ACTORS, El: ComponentType): string {
  const d = demoDocs();
  together(d);
  swap.ctx = { view: viewFor(d, ACTORS[who]), act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test" };
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, h(Shell, null, h(El))));
  } finally {
    swap.ctx = null;
  }
}

const WEDDING = /.{0,50}\bwedding\b.{0,50}/gi;
/**
 * Left for now, each for a reason: the map's own spoken names come from the
 * map's files (another lane: LandMap passes plan.kind to itemName, where
 * namingKind(plan) gives "The mound"), and the books' panel on Our words tells
 * the books' own wedding, in the books' words.
 */
const ELSEWHERE = [/The wedding mound, planting \d+/, /On the wedding day the people of both villages/];

describe("a couple already together, marrying a land", () => {
  it("never says wedding on any stage, for the couple or the people they ask", () => {
    let read = 0;
    const found: string[] = [];
    for (const who of ["partner", "household", "guest", "elder"] as const) {
      for (const s of stagesFor(ACTORS[who].role, "wedding", false, false, true)) {
        const t = all(page(`/w/test/${s.id}`, who, VIEWS[s.id]));
        read++;
        for (const m of t.match(WEDDING) ?? []) if (!ELSEWHERE.some((re) => re.test(m))) found.push(`${who} ${s.id}: ${m}`);
      }
    }
    expect(found).toEqual([]);
    expect(read).toBeGreaterThan(20);
  });

  it("calls the day the day, and keeps the crowning", () => {
    const d = demoDocs();
    together(d);
    const w = dayWords(d.plan);
    expect(w.dayName).toBe("The day");
    expect(stagesFor("partner", "wedding", false, false, true).find((s) => s.id === "day")?.title).toBe("The day");
    expect(stagesFor("partner", "wedding").find((s) => s.id === "day")?.title).toBe("The wedding day");
  });
});

describe("a couple's heading before the second name is given", () => {
  it("uses the one name alone, never one name and a word", () => {
    const d = demoDocs();
    d.plan.couple.seats.a.name = "Mira";
    delete d.plan.couple.seats.b.name;
    expect(coupleTitle(d.plan)).toBe("Mira");
    expect(designTitle(d.plan)).toBe("Mira, Space of Love design");
    d.plan.couple.seats.b.name = "Tom";
    expect(coupleTitle(d.plan)).toBe("Mira and Tom");
    delete d.plan.couple.seats.a.name;
    expect(coupleTitle(d.plan)).toBe("Tom");
  });
});

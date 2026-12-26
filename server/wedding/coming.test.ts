/*
 * Who is coming (shared/wedding/coming.ts): one question on a household's own
 * invitation, will you be there and how many of you, and what the couple reads
 * of the answers. Here: who may answer for which household and with what
 * number, until when, and what becomes of an answer when the day moves, is
 * called off or has gone by, when a household is taken out, when the design is
 * downloaded, shared, taken into another or deleted. Then the words and the
 * screens. Who is sent an answer is proved in view.test.ts, role by role.
 */

import * as React from "react";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { IfTheDayMoves } from "../../client/src/components/wedding/circle/Coming";
import InvitationStage from "../../client/src/components/wedding/circle/InvitationStage";
import PlantingDayCall from "../../client/src/components/wedding/circle/PlantingDayCall";
import VisitingStage from "../../client/src/components/wedding/circle/VisitingStage";
import { fromSteps } from "../../client/src/components/wedding/journey/newBody";
import { SampleProvider, WeddingProvider, sampleNow } from "../../client/src/components/wedding/store";
import { newDocs } from "../../shared/wedding/apply";
import { COMING, asksWhoComes, comingCount, comingSum, comingWords, dateOnLand, saidOf, saidOfAnother } from "../../shared/wedding/coming";
import { leaks, publicCopy } from "../../shared/wedding/commons";
import { PLANTING_CALL, dayWords } from "../../shared/wedding/dayWords";
import { demoDocs, sampleDocs } from "../../shared/wedding/demo";
import { stepSchema } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Household, type Links } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { registerWeddingRoutes, type WeddingHandle } from "./index";
import { memoryStore, type WeddingStore } from "./store";
import { ELDER, GUEST, hh, makeCtx, PA, PB, run, seededWedding } from "./testkit";

// store.tsx has no jsx pragma, so its markup needs React in scope when a test draws it
(globalThis as { React?: typeof React }).React = React;

const DAY = "2027-05-01";
const at = (now: string) => ({ ...makeCtx(700), now });
/** a wedding with a day, two households with links of their own, and nobody's answer yet */
function invited(date: string | null = DAY) {
  const { docs, ids } = seededWedding();
  return { docs: date ? run(docs, { step: "day.set", date }, PA).docs : docs, a: ids.hhA, b: ids.hhB };
}
const say = (docs: Docs, id: string, people: number, actor: Actor = hh(id), ctx = makeCtx(700)) => run(docs, { step: "household.coming", id, people }, actor, ctx).docs;
const answers = (docs: Docs) => docs.circle.households.map((x) => x.coming);
const refused = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return "nothing";
};

describe("who may answer, for whom, and with what number", () => {
  it("a household answers for itself: how many of them, or that they cannot come, and may change its mind", () => {
    const { docs, a } = invited();
    let d = say(docs, a, 4);
    expect(answers(d)).toEqual([{ people: 4, day: DAY }, undefined]);
    d = say(d, a, 0);
    expect(answers(d)[0]).toEqual({ people: 0, day: DAY });
    d = say(d, a, 6);
    expect(answers(d)[0]).toEqual({ people: 6, day: DAY });
    // only the circle changed, and only this: no gift was needed to answer, and none was made
    expect(d.circle.claims).toEqual(docs.circle.claims);
    expect(d.plan).toBe(docs.plan);
    expect(d.priv).toBe(docs.priv);
    // the same answer again is no change at all
    expect(say(d, a, 6)).toEqual(d);
    expect(run(d, { step: "household.coming", id: a, people: 6 }, hh(a)).touched).toEqual([]);
  });

  it("a gift and an answer wait for nothing from each other: either one comes first, or alone", () => {
    const { docs, a } = invited();
    const apple = docs.plan.items.find((i) => i.label === "the apple")!;
    const gift = { step: "claim.add", itemId: apple.id, qty: 1, name: "Rosa Lindqvist" };
    const brings = run(docs, gift, hh(a)).docs;
    expect(answers(brings)).toEqual([undefined, undefined]);
    // a household that cannot come may still send something, and one that lets its gift go is still expected
    const both = run(say(docs, a, 0), gift, hh(a));
    expect(answers(both.docs)[0]).toEqual({ people: 0, day: DAY });
    const left = run(say(both.docs, a, 3), { step: "claim.release", id: both.id! }, hh(a)).docs;
    expect(answers(left)[0]).toEqual({ people: 3, day: DAY });
  });

  it("no household answers for another, nor for one that is not there, and it cannot tell the two apart", () => {
    const { docs, a, b } = invited();
    expect(refused(() => say(docs, b, 3, hh(a)))).toBe("not-yours");
    expect(refused(() => say(docs, "nobody1", 3, hh(a)))).toBe("not-yours");
    // a household that was taken out has nobody to answer for
    const gone = run(docs, { step: "household.remove", id: a }, PA).docs;
    expect(refused(() => say(gone, a, 3))).toBe("not-found");
  });

  it("a guest from the open link and an elder are never asked, so they cannot answer", () => {
    const { docs, a } = invited();
    for (const who of [GUEST, ELDER]) expect(refused(() => say(docs, a, 2, who)), who.role).toBe("not-allowed");
  });

  it("either partner writes down what a household told them at the door", () => {
    const { docs, a, b } = invited();
    const d = say(say(docs, a, 3, PA), b, 0, PB);
    expect(answers(d)).toEqual([{ people: 3, day: DAY }, { people: 0, day: DAY }]);
    // the household reads it as its own, and changes it like its own
    expect(viewFor(d, hh(a)).circle.households[0].coming).toEqual({ people: 3, day: DAY });
    expect(answers(say(d, a, 5))[0]).toEqual({ people: 5, day: DAY });
    expect(refused(() => say(docs, "nobody1", 3, PA))).toBe("not-found");
  });

  it("takes whole people only, from none to the most one household can say", () => {
    const send = (people: unknown) => stepSchema.safeParse({ step: "household.coming", id: "abcd1234", people }).success;
    for (const ok of [0, 1, 2, LIMITS.coming]) expect(send(ok), String(ok)).toBe(true);
    for (const no of [-1, 1.5, LIMITS.coming + 1, 1e9, "3", null, undefined, Number.NaN]) expect(send(no), String(no)).toBe(false);
    expect(LIMITS.coming).toBeGreaterThanOrEqual(12);
    expect(LIMITS.coming).toBeLessThanOrEqual(40);
  });
});

describe("when the question is there", () => {
  const wedding = {};
  const land = { kind: "land" as const };
  const day = (over = {}) => ({ date: DAY, phase: "before" as const, ...over });

  it("once the day has a date, through the day itself, and not a day longer", () => {
    expect(asksWhoComes(wedding, day({ date: undefined }), "2027-01-01")).toBe(false);
    expect(asksWhoComes(wedding, day(), "2027-01-01")).toBe(true);
    expect(asksWhoComes(wedding, day(), DAY)).toBe(true);
    expect(asksWhoComes(wedding, day(), "2027-05-02")).toBe(false);
    // the day was closed
    expect(asksWhoComes(wedding, day({ phase: "done" }), "2027-01-01")).toBe(false);
    // a design from before the calm day page may be stored mid speech: it is still the day
    expect(asksWhoComes(wedding, day({ phase: "speech" }), DAY)).toBe(true);
  });

  it("on a land design, only while a planting day is called", () => {
    expect(asksWhoComes(land, day(), "2027-01-01")).toBe(false);
    expect(asksWhoComes({ ...land, plantingDay: true }, day(), "2027-01-01")).toBe(true);
  });

  it("the reducer refuses an answer before there is a day and after it has gone by, and keeps what was said", () => {
    const none = invited(null);
    expect(refused(() => say(none.docs, none.a, 2))).toBe("not-found");
    const { docs, a } = invited();
    const d = say(docs, a, 2);
    expect(refused(() => say(d, a, 3, hh(a), at("2027-05-03T00:00:00.000Z")))).toBe("not-found");
    const closed = run(d, { step: "day.phase", phase: "done" }, PA).docs;
    expect(refused(() => say(closed, a, 3))).toBe("not-found");
    expect(refused(() => say(closed, a, 3, PA))).toBe("not-found");
    // like what people brought, what they said stays with the design
    expect(answers(closed)).toEqual(answers(d));
    expect(viewFor(closed, PA).circle.households[0].coming).toEqual({ people: 2, day: DAY });
    // a day opened again can be answered again
    expect(answers(say(run(closed, { step: "day.phase", phase: "before" }, PA).docs, a, 3))[0]).toEqual({ people: 3, day: DAY });
  });

  it("counts the day on the land's own clock, and lets a day with no place run until it is over everywhere", () => {
    // far east, the first of May ends at 12:00 UTC; far west it has twelve hours more
    expect(dateOnLand(180, "2027-05-01T12:30:00.000Z")).toBe("2027-05-02");
    expect(dateOnLand(-180, "2027-05-02T11:30:00.000Z")).toBe("2027-05-01");
    expect(dateOnLand(undefined, "2027-05-02T11:30:00.000Z")).toBe("2027-05-01");
    expect(dateOnLand(undefined, "2027-05-02T12:30:00.000Z")).toBe("2027-05-02");
    const { docs, a } = invited();
    const east = { ...docs, plan: { ...docs.plan, land: { ...docs.plan.land, facts: { lat: -17, lon: 179, credit: "x", at: "x" } } } } as Docs;
    const late = at("2027-05-01T12:30:00.000Z");
    expect(refused(() => say(east, a, 2, hh(a), late))).toBe("not-found");
    expect(answers(say(docs, a, 2, hh(a), late))[0]).toEqual({ people: 2, day: DAY });
  });
});

describe("what becomes of an answer", () => {
  it("the day moves: the household is asked again, and an earlier answer stands again when the day moves back", () => {
    const { docs, a, b } = invited();
    const d = say(docs, a, 4);
    const moved = run(d, { step: "day.set", date: "2027-06-12" }, PA).docs;
    const [first, second] = moved.circle.households;
    expect(saidOf(first, moved.day.date)).toBeUndefined();
    expect(saidOfAnother(first, moved.day.date)).toBe(true);
    expect(saidOfAnother(second, moved.day.date)).toBe(false);
    expect(comingCount(moved.circle.households, moved.day.date)).toEqual({ people: 0, yes: 0, no: 0, unsaid: 2 });
    const back = run(moved, { step: "day.set", date: DAY }, PA).docs;
    expect(comingCount(back.circle.households, back.day.date)).toEqual({ people: 4, yes: 1, no: 0, unsaid: 1 });
    // answered for the new day, it is of the new day
    expect(answers(say(moved, a, 2))[0]).toEqual({ people: 2, day: "2027-06-12" });
    // the time and the place are not the day
    expect(saidOf(run(d, { step: "day.set", time: "09:00", placeName: "The other field" }, PA).docs.circle.households[0], DAY)).toBe(4);
    void b;
  });

  it("the day moves while an invitation is open: a yes is for the day that was read, and the household is asked about the new one", () => {
    const { docs, a } = invited();
    const NEW = "2027-06-12";
    const moved = run(docs, { step: "day.set", date: NEW }, PA).docs;
    const says = (d: Docs, people: number, day: string) => run(d, { step: "household.coming", id: a, people, day }, hh(a));
    // the phone still showed the first of May: nobody is counted for a day they never read, and nothing they said is lost
    const late = says(moved, 4, DAY).docs;
    expect(answers(late)[0]).toEqual({ people: 4, day: DAY });
    expect(saidOfAnother(late.circle.households[0], late.day.date)).toBe(true);
    expect(comingCount(late.circle.households, late.day.date)).toEqual({ people: 0, yes: 0, no: 0, unsaid: 2 });
    // once they have answered for the day as it is, a second phone that is behind changes nothing
    const said = says(moved, 2, NEW).docs;
    const behind = says(said, 4, DAY);
    expect(behind.touched).toEqual([]);
    expect(answers(behind.docs)[0]).toEqual({ people: 2, day: NEW });
    // a day is a date, whoever sends it
    expect(stepSchema.safeParse({ step: "household.coming", id: a, people: 2, day: "soon" }).success).toBe(false);
  });

  it("a household is taken out: its answer goes with it, as what it was bringing does", () => {
    const { docs, a, b } = invited();
    const d = run(say(say(docs, a, 4), b, 3), { step: "household.remove", id: a }, PA).docs;
    expect(d.circle.households.map((x) => x.id)).toEqual([b]);
    expect(comingCount(d.circle.households, DAY)).toEqual({ people: 3, yes: 1, no: 0, unsaid: 0 });
    expect(JSON.stringify(d)).not.toContain('"people":4');
  });

  it("its praise, its wish or its link changes: its answer stands", () => {
    const { docs, a } = invited();
    let d = say(docs, a, 4);
    d = run(d, { step: "household.update", id: a, name: "The Larsens of the hill", praise: "New words.", wishItemId: null }, PA).docs;
    d = run(d, { step: "link.rotate", kind: "household", id: a }, PA).docs;
    expect(answers(d)[0]).toEqual({ people: 4, day: DAY });
  });

  it("a planting day is called off: like the choices that had to be let go of first, the answers go with it, and a day called again asks everyone afresh", () => {
    let d = newDocs("wid-land-01", { kind: "land", name: "Hill Farm", a: { word: "Goddess", name: "Ife" }, b: { word: "God" } }, makeCtx());
    d = run(d, { step: "plan.plantingDay", on: true }, PA).docs;
    const made = run(d, { step: "household.add", name: "The Mensahs", praise: "Kind to all." }, PA);
    d = run(made.docs, { step: "day.set", date: DAY }, PA).docs;
    d = say(d, made.id!, 5);
    expect(answers(d)[0]).toEqual({ people: 5, day: DAY });
    const off = run(d, { step: "plan.plantingDay", on: false }, PA).docs;
    expect(off.circle.households.map((x) => x.name)).toEqual(["The Mensahs"]);
    expect(answers(off)).toEqual([undefined]);
    // nobody can answer about a day that is not called, whoever sends it
    expect(refused(() => say(off, made.id!, 5))).toBe("not-found");
    expect(refused(() => say(off, made.id!, 5, PA))).toBe("not-found");
    expect(answers(run(off, { step: "plan.plantingDay", on: true }, PA).docs)).toEqual([undefined]);
    // a day nobody had answered is called off without touching the circle
    const quiet = run(made.docs, { step: "plan.plantingDay", on: false }, PA);
    expect(quiet.touched).toEqual(["plan"]);
  });

  it("the design is shared or taken into another: no copy holds a trace of who is coming", () => {
    const { docs, a, b } = invited();
    const d = say(say(docs, a, 17), b, 0);
    const copyOf = (x: Docs) => publicCopy(x, { id: "pub0000000001", title: "An orchard land", picture: false, at: "t", renewedAt: "t" });
    const pub = copyOf(d);
    expect(leaks(pub, d)).toEqual([]);
    // the copy is what it would be if nobody had been asked, and so are the steps that lay it into another design
    expect(pub).toEqual(copyOf(docs));
    for (const copy of [pub, fromSteps(pub)]) expect(JSON.stringify(copy)).not.toMatch(/"coming"|"people"|household/);
    // and a copy that did hold one is caught before it is made public
    expect(leaks({ ...pub, coming: { people: 17, day: DAY } } as never, d)).toContain("field: coming");
  });
});

describe("the sum, and the words beside each household", () => {
  const house = (coming?: number, day = DAY): Pick<Household, "coming"> => (coming === undefined ? {} : { coming: { people: coming, day } });
  const line = (list: Pick<Household, "coming">[], asking = true) => {
    const c = comingCount(list, DAY);
    const s = comingSum(c, asking);
    return `${c.people} ${s.from}${s.rest ? ` | ${s.rest}` : ""}`;
  };

  it("adds up people, households, those who cannot come and those who have not said", () => {
    expect(line([house(5), house(1), house(0), house(), house(4, "2027-01-01")])).toBe("6 people from 2 households | 1 cannot come, and 2 have not said yet.");
    expect(line([house(1), house()])).toBe("1 person from 1 household | 1 has not said yet.");
    expect(line([house(2), house(0), house(0)])).toBe("2 people from 1 household | 2 cannot come. Every household has answered.");
    expect(line([house(2), house(3)])).toBe("5 people from 2 households | Every household has answered.");
    expect(line([house(), house()])).toBe("0 people so far | 2 households have not said yet.");
    expect(line([house(0), house(), house()])).toBe("0 people so far | 1 household cannot come, and 2 have not said yet.");
    expect(line([house(0)])).toBe("0 people | 1 household cannot come. Every household has answered.");
  });

  it("waits for nobody once the day has gone by", () => {
    expect(line([house(5), house(0), house()], false)).toBe("5 people from 1 household | 1 could not come.");
    expect(line([house(5), house()], false)).toBe("5 people from 1 household");
  });

  it("says each household's answer in a few words", () => {
    const say = (x: Pick<Household, "coming">, asking = true) => comingWords(x, DAY, asking);
    expect([say(house(5)), say(house(1)), say(house(0)), say(house()), say(house(3, "2027-01-01"))]).toEqual(["5 people are coming", "1 person is coming", "Cannot come", "Has not said yet", "Has not said yet, since the day moved"]);
    expect([say(house(5), false), say(house(1), false), say(house(0), false), say(house(), false)]).toEqual(["5 people said they were coming", "1 person said they were coming", "Could not come", ""]);
  });

  it("speaks as whoever asks: we for a couple, I for one person designing a land, and never a wedding word to a planting day", () => {
    const w = dayWords(demoDocs().plan).coming;
    expect([w.heard(4), w.heard(1), w.heard(0)]).toEqual(["We will look for 4 of you at the gate.", "We will look for you at the gate.", "Thank you for telling us."]);
    expect(w.sees).toBe("Only the two of us see your answer, and you can change it until the day.");
    const land = { ...demoDocs().plan, kind: "land" as const, name: "Hill Farm" };
    const alone = { ...land, couple: { ...land.couple, seats: { ...land.couple.seats, b: { ...land.couple.seats.b, joined: false } } } };
    const one = dayWords(alone).coming;
    expect([one.heard(4), one.heard(1), one.heard(0)]).toEqual(["I will look for 4 of you at the gate.", "I will look for you at the gate.", "Thank you for telling me."]);
    expect(one.sees).toBe("Only I see your answer, and you can change it until the day.");
    expect(one.moved).toContain("so I ask again");
    expect(JSON.stringify(one)).not.toMatch(/\b(we|us|our)\b/i);
    expect(dayWords(land).coming.sees).toBe(w.sees);
    expect(JSON.stringify([COMING, one, w.ask, w.yes, w.no, w.howMany, w.counted])).not.toMatch(/wedding|couple|beloved|guest|god|['\u2019]|!/i);
  });
});

/* ---------------- the screens ---------------- */

const base = "/w/abc1234567";
function draw(docs: Docs, actor: Actor, path: string, el: ReactElement) {
  return renderToStaticMarkup(h(Router, { ssrPath: `${base}/${path}` } as never, h(WeddingProvider, { sid: "abc1234567", first: viewFor(docs, actor), fallback: () => null } as never, el)));
}
const partner: Actor = { role: "partner", seat: "a", guestId: "p" };
const invitation = (docs: Docs, actor: Actor) => draw(docs, actor, "invitation", h(InvitationStage));
const visiting = (docs: Docs, id?: string) => draw(docs, partner, id ? `visiting/${id}` : "visiting", h(VisitingStage));
const slip = (html: string) => /<section[^>]*data-coming="[^"]*"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const pressed = (html: string) => Array.from(html.matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)).map((m) => m[1]);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("on a household's invitation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T09:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());
  const first = (docs: Docs) => hh(docs.circle.households[0].id);

  it("is one question right under the day and before any gift, with neither answer chosen, and says who sees it", () => {
    const docs = demoDocs();
    const html = invitation(docs, first(docs));
    const q = html.indexOf("Will you be there?");
    expect(q).toBeGreaterThan(html.indexOf("Saturday, March 13, 2027"));
    expect(q).toBeLessThan(html.indexOf("Look at the map."));
    expect(q).toBeLessThan(html.indexOf("A wish, if it feels right to you"));
    const s = slip(html);
    expect(s).toContain('data-coming="unsaid"');
    expect(pressed(s)).toEqual([]);
    for (const t of ["Yes, gladly", "Sadly, no", "Only the two of us see your answer, and you can change it until the day."]) expect(s).toContain(t);
    // how many waits for a yes, and nothing claims to be saved
    expect(s).not.toMatch(/How many of you|Saved|One more/);
    // paper has nothing to press
    expect(s).toMatch(/^<section class="[^"]*print:hidden/);
  });

  it("shows a household its own answer, with a stepper from one to the most, and what the couple says back", () => {
    const docs = demoDocs();
    const okafor = docs.circle.households[1];
    const s = slip(invitation(docs, hh(okafor.id)));
    expect(pressed(s)).toEqual(["Yes, gladly"]);
    expect(words(s)).toContain("How many of you? Children counted");
    expect(s).toMatch(/<output[^>]*>5<\/output>/);
    expect(s).toContain("We will look for 5 of you at the gate.");
    const one = slip(invitation(docs, hh(docs.circle.households[2].id)));
    expect(one).toMatch(/<button[^>]*aria-label="One fewer"[^>]*disabled=""|<button[^>]*disabled=""[^>]*aria-label="One fewer"/);
    expect(one).toContain("We will look for you at the gate.");
    okafor.coming = { people: LIMITS.coming, day: docs.day.date! };
    const all = slip(invitation(docs, hh(okafor.id)));
    expect(all).toMatch(/<button[^>]*aria-label="One more"[^>]*disabled=""|<button[^>]*disabled=""[^>]*aria-label="One more"/);
    // a button that goes no further says what to do instead
    expect(all).toContain("More than 20 of you? Tell us when we see you.");
    okafor.coming = { people: 0, day: docs.day.date! };
    const no = slip(invitation(docs, hh(okafor.id)));
    expect(pressed(no)).toEqual(["Sadly, no"]);
    expect(no).toContain("Thank you for telling us.");
    expect(no).not.toContain("How many of you");
  });

  it("asks again when the day has moved, and says why", () => {
    const docs = demoDocs();
    docs.day.date = "2027-04-10";
    const s = slip(invitation(docs, hh(docs.circle.households[1].id)));
    expect(s).toContain("The day has moved since you answered, so we ask again.");
    expect(pressed(s)).toEqual([]);
    // a household that never answered is simply asked
    expect(slip(invitation(docs, first(docs)))).not.toContain("The day has moved");
  });

  it("is not there before the day has a date, once it has gone by, or once it is closed", () => {
    const none = demoDocs();
    delete none.day.date;
    expect(invitation(none, first(none))).not.toContain("Will you be there?");
    const closed = demoDocs();
    closed.day.phase = "done";
    expect(invitation(closed, first(closed))).not.toContain("Will you be there?");
    vi.setSystemTime(new Date("2027-03-15T09:00:00.000Z"));
    const past = demoDocs();
    expect(invitation(past, first(past))).not.toContain("Will you be there?");
    // the rest of the letter is as it was
    expect(invitation(past, first(past))).toContain("Saturday, March 13, 2027");
  });

  it("never asks a guest from the open link, nor a partner who looks at the invitation", () => {
    const docs = demoDocs();
    for (const actor of [GUEST, partner]) expect(invitation(docs, actor), actor.role).not.toContain("Will you be there?");
  });

  it("asks a planting day's household the same, in the words of whoever called it", () => {
    const docs = demoDocs();
    Object.assign(docs.plan, { kind: "land", plantingDay: true, name: "Hill Farm" });
    docs.plan.couple.seats.b.joined = false;
    const s = slip(invitation(docs, hh(docs.circle.households[1].id)));
    expect(words(s)).toContain("Will you be there?");
    expect(s).toContain("I will look for 5 of you at the gate.");
    expect(s).toContain("Only I see your answer");
    expect(words(s)).not.toMatch(/wedding|couple|beloved|god|\bwe\b|\bus\b/i);
  });
});

describe("what the couple reads", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T09:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());
  const sum = (html: string) => words(/<div class="wr-card[^"]*"[^>]*data-coming-sum="[^"]*">[\s\S]*?(?=<\/section>)/.exec(html)?.[0] ?? "");
  const beside = (html: string) => Array.from(html.matchAll(/data-coming-beside="[^"]*">([^<]*)</g)).map((m) => m[1]);

  it("each household's answer beside its name, and one line that adds them up", () => {
    const docs = demoDocs();
    const html = visiting(docs);
    const said = beside(html);
    expect(said).toHaveLength(docs.circle.households.length);
    expect(said[0]).toBe("Has not said yet");
    expect(said[1]).toBe("5 people are coming");
    expect(said).toContain("1 person is coming");
    expect(said).toContain("Cannot come");
    const c = comingCount(docs.circle.households, docs.day.date);
    // the line is the list, added up
    expect(said.reduce((n, t) => n + (Number(/^\d+/.exec(t)?.[0]) || 0), 0)).toBe(c.people);
    expect(sum(html)).toMatch(new RegExp(`^Coming ${c.people} people from ${c.yes} households 1 cannot come, and ${c.unsaid} have not said yet\\.`));
    // the open link's people are not in the number, and the couple is told so while that link is on
    expect(sum(html)).toContain(COMING.openLink);
    docs.priv.gens.guest = 0;
    expect(sum(visiting(docs))).not.toContain(COMING.openLink);
  });

  it("before the day has a date: how the question begins, and nothing beside a household", () => {
    const docs = demoDocs();
    delete docs.day.date;
    const html = visiting(docs);
    expect(sum(html)).toBe(`Coming ${COMING.noDate} ${COMING.setDate}`);
    expect(html).toMatch(/href="\/w\/abc1234567\/day"[^>]*>Set the day/);
    expect(beside(html)).toEqual([]);
    // with nobody to ask there is nothing to say either
    docs.circle.households = [];
    docs.circle.claims = [];
    expect(visiting(docs)).not.toContain("data-coming-sum");
  });

  it("once the day has gone by: what was said, and nobody waited for; a day from before the question shows nothing of it", () => {
    vi.setSystemTime(new Date("2027-03-20T09:00:00.000Z"));
    const docs = demoDocs();
    const html = visiting(docs);
    expect(beside(html)).toContain("5 people said they were coming");
    expect(html).not.toMatch(/not said yet/);
    expect(sum(html)).toContain("1 could not come.");
    for (const x of docs.circle.households) delete x.coming;
    const old = visiting(docs);
    expect(old).not.toMatch(/data-coming|Coming</);
    expect(old).toContain("The Okafor family");
  });

  it("on a household's own page: the same question for what was said at the door, apart from the form it does not belong to", () => {
    const docs = demoDocs();
    const html = visiting(docs, docs.circle.households[1].id);
    const s = slip(html);
    expect(pressed(s)).toEqual(["Yes"]);
    expect(s).toMatch(/<output[^>]*>5<\/output>/);
    expect(s).toContain(COMING.tell);
    expect(html.indexOf("data-coming=")).toBeGreaterThan(html.indexOf("</form>"));
    expect(slip(visiting(docs, "new"))).toBe("");
  });

  it("in the form that moves the day: that the households are asked again, once one of them has answered for the day as it is", () => {
    const line = (d: Docs) => draw(d, partner, "day", h(IfTheDayMoves));
    const docs = demoDocs();
    expect(line(docs)).toContain(COMING.ifMoved);
    docs.day.date = "2027-04-10";
    expect(line(docs)).toBe("");
    delete docs.day.date;
    expect(line(docs)).toBe("");
  });

  it("where a planting day can be called off: how many said they are coming, so they can be told first", () => {
    const docs = demoDocs();
    Object.assign(docs.plan, { kind: "land", plantingDay: true, name: "Hill Farm" });
    const card = () => draw(docs, partner, "design", h(PlantingDayCall));
    const { people } = comingCount(docs.circle.households, docs.day.date);
    // while plants are being brought the day has to stay, and that is what the card says
    expect(card()).toContain(PLANTING_CALL.holds);
    expect(card()).not.toContain("data-call-coming");
    docs.circle.claims = [];
    expect(card()).toContain(PLANTING_CALL.off);
    expect(card()).toContain(`${people} people have said they are coming. If you call the day off, tell them first`);
    // once the day has gone by, or is closed, there is nobody left to tell
    vi.setSystemTime(new Date("2027-03-20T09:00:00.000Z"));
    expect(card()).not.toContain("data-call-coming");
    vi.setSystemTime(new Date("2027-01-15T09:00:00.000Z"));
    docs.day.phase = "done";
    expect(card()).not.toContain("data-call-coming");
    docs.day.phase = "before";
    expect(card()).toContain("data-call-coming");
    for (const x of docs.circle.households) delete x.coming;
    expect(card()).toContain(PLANTING_CALL.off);
    expect(card()).not.toContain("data-call-coming");
    expect(PLANTING_CALL.coming(1)).toMatch(/^1 person has said they are coming\./);
  });
});

/* ---------------- the sample ---------------- */

describe("the sample wedding has a few answers", () => {
  const docs = sampleDocs();
  const c = comingCount(docs.circle.households, docs.day.date);

  it("some yes, one no and some still to come, each one an answer a household could have given", () => {
    expect(c.yes).toBeGreaterThanOrEqual(6);
    expect(c.no).toBe(1);
    expect(c.unsaid).toBeGreaterThanOrEqual(3);
    for (const x of docs.circle.households) {
      if (!x.coming) continue;
      expect(stepSchema.safeParse({ step: "household.coming", id: x.id, people: x.coming.people }).success, x.name).toBe(true);
      expect(x.coming.day, x.name).toBe(docs.day.date);
      // nobody answers an invitation they have not opened
      expect(x.openedAt, x.name).toBeTruthy();
    }
  });

  it("leaves the question open for the household a visitor looks through, whenever they come by", () => {
    const [mine] = docs.circle.households;
    expect(mine.coming).toBeUndefined();
    const open = () => renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/invitation" } as never, h(SampleProvider, { as: "household" }, h(InvitationStage))));
    expect(slip(open())).toContain('data-coming="unsaid"');
    // years after its date the sample's wedding is still to come
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2029-08-01T09:00:00.000Z"));
      expect(slip(open())).toContain('data-coming="unsaid"');
      expect(renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/visiting" } as never, h(SampleProvider, { as: "partner" }, h(VisitingStage))))).toContain("have not said yet");
      // and what the visitor says then is taken: the sample's clock stops on the eve of its day
      expect(sampleNow(docs.day.date)).toBe("2027-03-12T12:00:00.000Z");
      expect(answers(say(docs, mine.id, 3, hh(mine.id), at(sampleNow(docs.day.date))))[0]).toEqual({ people: 3, day: docs.day.date });
      // before that it is simply now
      vi.setSystemTime(new Date("2027-01-02T09:00:00.000Z"));
      expect(sampleNow(docs.day.date)).toBe("2027-01-02T09:00:00.000Z");
      expect(sampleNow(undefined)).toBe("2027-01-02T09:00:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });
});

/* ---------------- over HTTP ---------------- */

interface Reply {
  status: number;
  body: any;
  bytes: Uint8Array;
}
let ipCounter = 0;
class Browser {
  jar = new Map<string, string>();
  ip = `10.44.0.${++ipCounter}`;
  constructor(private base: string) {}
  async raw(method: string, url: string, opts: { sid?: string | null; json?: unknown } = {}): Promise<Reply> {
    const headers: Record<string, string> = { "x-forwarded-for": this.ip };
    if (opts.sid) headers["x-wedding"] = opts.sid;
    if (this.jar.size) headers.cookie = Array.from(this.jar).map(([k, v]) => `${k}=${v}`).join("; ");
    if (opts.json !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(this.base + url, { method, headers, ...(opts.json !== undefined ? { body: JSON.stringify(opts.json) } : {}) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    let body: any = null;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      /* a zip */
    }
    return { status: res.status, body, bytes };
  }
  do(sid: string, step: Record<string, unknown>) {
    return this.raw("POST", "/api/w/do", { sid, json: step });
  }
}

describe("over HTTP, with a real link for each of them", () => {
  const S = { server: undefined as unknown as ReturnType<ReturnType<typeof express>["listen"]>, base: "", store: memoryStore() as WeddingStore, handle: undefined as unknown as WeddingHandle, clock: Date.parse("2027-01-10T10:00:00.000Z") };
  beforeAll(async () => {
    const app = express();
    app.set("trust proxy", 1);
    S.handle = registerWeddingRoutes(app, { store: S.store, now: () => S.clock, limits: { create: 1000 }, mailer: async () => true });
    S.server = app.listen(0);
    await new Promise<void>((r) => S.server.once("listening", r));
    S.base = `http://127.0.0.1:${(S.server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => S.server.close(() => r())));

  async function circle(kind?: "land") {
    const a = new Browser(S.base);
    const made = await a.raw("POST", "/api/w", { json: { a: { word: "God", name: "John" }, b: { word: "Goddess" }, ...(kind ? { kind, name: "Hill Farm" } : {}) } });
    const sid: string = made.body.sid;
    if (kind) await a.do(sid, { step: "plan.plantingDay", on: true });
    await a.do(sid, { step: "day.set", date: DAY });
    const one = (await a.do(sid, { step: "household.add", name: "The Larsens", praise: "Kind to all." })).body.id as string;
    const two = (await a.do(sid, { step: "household.add", name: "The Okafors", praise: "Their door is open." })).body.id as string;
    await a.do(sid, { step: "guestLink.set", on: true });
    const links: Links = (await a.raw("GET", "/api/w/links", { sid })).body;
    const enter = async (key: string) => {
      const b = new Browser(S.base);
      const r = await b.raw("POST", "/api/w/open", { json: { key } });
      expect(r.status).toBe(200);
      return { b, sid: r.body.sid as string, me: async () => (await b.raw("GET", "/api/w/me", { sid: r.body.sid })).body };
    };
    return { a, sid, wid: made.body.view.plan.id as string, one, two, h1: await enter(links.households[one]), h2: await enter(links.households[two]), guest: await enter(links.guest!), elder: await enter(links.elder), me: async () => (await a.raw("GET", "/api/w/me", { sid })).body };
  }

  it("a household answers on its own link; every other link is refused, and is sent nothing of it", async () => {
    const W = await circle();
    const ok = await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 17 });
    expect(ok.status).toBe(200);
    expect(ok.body.view.circle.households).toEqual([{ id: W.one, name: "The Larsens", praise: "Kind to all.", openedAt: expect.any(String), coming: { people: 17, day: DAY } }]);
    // the other household, a guest and an elder: not for the Larsens, and the last two for nobody
    expect((await W.h2.b.do(W.h2.sid, { step: "household.coming", id: W.one, people: 1 })).status).toBe(403);
    for (const who of [W.guest, W.elder]) for (const id of [W.one, W.two]) expect((await who.b.do(who.sid, { step: "household.coming", id, people: 1 })).status).toBe(403);
    for (const people of [-1, 1.5, LIMITS.coming + 1, "2"]) expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people })).status, String(people)).toBe(400);
    expect((await W.me()).circle.households.map((x: Household) => x.coming)).toEqual([{ people: 17, day: DAY }, undefined]);
    for (const [who, p] of [["the other household", W.h2], ["a guest", W.guest], ["an elder", W.elder]] as const) expect(JSON.stringify(await p.me()), who).not.toMatch(/"coming"|"people"/);
  });

  it("the partners' download and export hold the answers, and nobody else can have either", async () => {
    const W = await circle();
    await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 4 });
    await W.h2.b.do(W.h2.sid, { step: "household.coming", id: W.two, people: 0 });
    const held = [{ people: 4, day: DAY }, { people: 0, day: DAY }];
    const json = await W.a.raw("GET", "/api/w/export", { sid: W.sid });
    expect(json.body.circle.households.map((x: Household) => x.coming)).toEqual(held);
    const zip = await W.a.raw("GET", "/api/w/download", { sid: W.sid });
    expect(zip.status).toBe(200);
    // the zip keeps its files as they are, so the design in it can be read straight from its bytes
    const text = new TextDecoder().decode(zip.bytes);
    expect(text.replace(/\s+/g, "")).toContain('"coming":{"people":4,"day":"2027-05-01"}');
    expect(text).toContain("the circle, who is coming and who is bringing what");
    for (const p of [W.h1, W.h2, W.guest, W.elder]) for (const url of ["/api/w/download", "/api/w/export"]) expect((await p.b.raw("GET", url, { sid: p.sid })).status).toBe(403);
  });

  it("a planting day called off shuts the household's link, and the answers are gone when it is called again", async () => {
    const W = await circle("land");
    expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 5 })).status).toBe(200);
    expect((await W.a.do(W.sid, { step: "plan.plantingDay", on: false })).status).toBe(200);
    expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 6 })).status).toBe(401);
    expect((await W.a.do(W.sid, { step: "plan.plantingDay", on: true })).status).toBe(200);
    expect((await W.h1.me()).circle.households[0].coming).toBeUndefined();
    expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 6 })).status).toBe(200);
  });

  it("a household taken out can say nothing more, and a design that is deleted leaves no answer behind", async () => {
    const W = await circle();
    await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 13 });
    await W.h2.b.do(W.h2.sid, { step: "household.coming", id: W.two, people: 11 });
    expect((await W.a.do(W.sid, { step: "household.remove", id: W.one })).status).toBe(200);
    expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 2 })).status).toBe(401);
    const stored = async () => (await Promise.all((await S.store.list("weddings/")).map((k) => S.store.get(k)))).join("\n");
    expect(await stored()).toContain('"people":11');
    expect(await stored()).not.toContain('"people":13');
    expect((await W.a.do(W.sid, { step: "delete.ask" })).body).toEqual({ deleted: true });
    expect(await S.store.list(`weddings/${W.wid}/`)).toEqual([]);
    expect(await stored()).not.toContain('"people":11');
  });

  it("the question closes with the day: an answer sent the day after is refused, and the last one stands", async () => {
    const W = await circle();
    await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 3 });
    const was = S.clock;
    S.clock = Date.parse("2027-05-03T00:00:00.000Z");
    try {
      expect((await W.h1.b.do(W.h1.sid, { step: "household.coming", id: W.one, people: 2 })).status).toBe(404);
      expect((await W.me()).circle.households[0].coming).toEqual({ people: 3, day: DAY });
    } finally {
      S.clock = was;
    }
  });

  it("a design stored before the question loads, is asked, and answers like any other", async () => {
    const W = await circle();
    const key = `weddings/${W.wid}/circle.json`;
    const raw = JSON.parse((await S.store.get(key))!);
    expect(JSON.stringify(raw)).not.toContain("coming");
    const v = await W.me();
    expect(v.circle.households).toHaveLength(2);
    expect(comingCount(v.circle.households, v.day.date)).toEqual({ people: 0, yes: 0, no: 0, unsaid: 2 });
    expect((await W.h2.b.do(W.h2.sid, { step: "household.coming", id: W.two, people: 2 })).status).toBe(200);
  });
});

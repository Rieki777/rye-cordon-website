/*
 * The letter on /contact (client/src/components/quest): what survives a
 * reload, what the page checks before the server does, and how the booking
 * form and the roles board fold into the answers the server already takes.
 */

import { existsSync } from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_KEY, LIMITS, besideTheForm, emailTrouble, isAnswered, parseDraft, storeDraft, withNote, type Draft } from "../client/src/components/quest/draft";
import { characters } from "../client/src/components/quest/questData";
import { EMPTY_QUICK, FORMATS, formatInNote, quickAnswers, quickErrors, quickNote, talkInNote } from "../client/src/components/quest/quickBooking";
import { openFor } from "../client/src/components/quest/send";
import { FORMATS as TICKETS } from "../client/src/components/speaking/speakerData";
import { ROLES, VOYAGE, askAbout } from "../client/src/data/roles";
import { looksAutomatic } from "./questReply";
import { QUEST_PATHS, questSchema } from "./voiceQuest";

const letter = (over: Partial<Draft> = {}): Draft => ({
  who: { name: "Ada", email: "ada@example.com", place: "Ashland", link: "" },
  answers: {},
  asked: {},
  quick: { ...EMPTY_QUICK },
  carried: "",
  along: true,
  startedAt: 1000,
  ...over,
});
const take = { blob: new Blob(["x"]), url: "blob:x", mime: "audio/webm", seconds: 4 };

describe("a letter kept in the tab", () => {
  it("brings every word back after a reload, and remembers where a recording was", () => {
    const d = letter({ answers: { village: [{ audio: take, transcript: "our river" }, { text: "the hill" }] }, asked: { "vos-dev": { audio: take, text: "the ledger" } }, carried: "Event: River Fest", quick: { ...EMPTY_QUICK, event: "River Fest" } });
    const raw = storeDraft(d);
    expect(raw).not.toContain("blob:");
    const back = parseDraft(raw);
    expect(back.who).toEqual(d.who);
    expect(back.quick.event).toBe("River Fest");
    expect(back.answers.village?.[0]).toEqual({ text: undefined, transcript: "our river", lost: true });
    expect(back.answers.village?.[1].text).toBe("the hill");
    expect(back.asked["vos-dev"]).toEqual({ text: "the ledger", transcript: undefined, lost: true });
    expect(back.carried).toBe("Event: River Fest");
    expect(back.startedAt).toBe(1000);
  });

  it("reads nothing, junk and unknown characters as an empty letter", () => {
    for (const raw of [null, "", "nope", "[]", "7", JSON.stringify({ who: 3, answers: { ghost: [{ text: "x" }], stage: "x" }, asked: 4, quick: null })]) {
      const d = parseDraft(raw);
      expect(d.who).toEqual({ name: "", email: "", place: "", link: "" });
      expect(d.answers).toEqual({});
      expect(d.asked).toEqual({});
      expect(d.quick).toEqual(EMPTY_QUICK);
    }
  });

  it("remembers a no to the browser's writing along, and reads anything else as the box it starts with", () => {
    expect(parseDraft(storeDraft(letter({ along: false }))).along).toBe(false);
    expect(parseDraft(storeDraft(letter())).along).toBe(true);
    expect(parseDraft(JSON.stringify({ who: {} })).along).toBe(true); // a letter from before the box was kept
  });

  it("knows when the short booking form would leave something behind", () => {
    const words = "Event: River Fest";
    expect(besideTheForm(letter())).toBe(false);
    // the form's own words, copied along to the first answer, are not something else
    expect(besideTheForm(letter({ carried: words, answers: { stage: [{ text: words }] } }))).toBe(false);
    expect(besideTheForm(letter({ carried: words, answers: { stage: [{ text: `${words}\n\nThe elders eat at five.` }] } }))).toBe(true);
    expect(besideTheForm(letter({ answers: { stage: [{}, { audio: take }] } }))).toBe(true);
    expect(besideTheForm(letter({ answers: { village: [{ text: "our river" }] } }))).toBe(false);
  });

  it("a note from another page goes on top of what is written, once", () => {
    expect(withNote("", "I scored 12.")).toBe("I scored 12.");
    const both = withNote("My own words", "I scored 12.");
    expect(both).toBe("I scored 12.\n\nMy own words");
    expect(withNote(both, "I scored 12.")).toBe(both);
  });
});

describe("the store", () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.resetModules();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("each character keeps its own answers, and sending one leaves the others", async () => {
    const s = await import("../client/src/components/quest/draft");
    s.setWho({ name: "Ada" });
    s.setAnswer("village", 0, (a) => ({ ...a, text: "land" }));
    s.setAnswer("wildcard", 1, (a) => ({ ...a, text: "idea" }));
    expect(s.getDraft().answers.village?.[0].text).toBe("land");
    s.clearSent("village", false);
    expect(s.getDraft().answers.village).toBeUndefined();
    expect(s.getDraft().answers.wildcard?.[1].text).toBe("idea");
    expect(kept.get(DRAFT_KEY)).toContain("idea");
    s.clearSent("wildcard", false);
    expect(kept.has(DRAFT_KEY)).toBe(false);
    expect(s.getDraft().who.name).toBe("Ada"); // still in memory, for "Send me another"
  });

  it("what is said about one role never stands under another", async () => {
    const s = await import("../client/src/components/quest/draft");
    const first = (role: string | null) => s.answersOf(s.getDraft(), "crew", role)[0]?.text;
    s.setAnswer("crew", 0, (a) => ({ ...a, text: "I love the legal work." }), "amora");
    s.setAnswer("crew", 1, (a) => ({ ...a, text: "Contracts" }), "amora");
    expect(first("vos-dev")).toBeUndefined();
    expect(first(null)).toBeUndefined();
    expect(s.answersOf(s.getDraft(), "crew", "vos-dev")[1].text).toBe("Contracts"); // the same question, whichever role
    s.setAnswer("crew", 0, (a) => ({ ...a, text: "The ledger" }), "vos-dev");
    expect(first("amora")).toBe("I love the legal work.");
    s.clearSent("crew", false, "vos-dev");
    expect(first("vos-dev")).toBeUndefined();
    expect(first("amora")).toBe("I love the legal work.");
    expect(kept.get(DRAFT_KEY)).toContain("legal work");
    s.clearSent("crew", false, "amora");
    expect(kept.has(DRAFT_KEY)).toBe(false);
  });

  it("the short form's words come along to the voice version, once, and are sent once", async () => {
    const s = await import("../client/src/components/quest/draft");
    const said = () => s.getDraft().answers.stage?.[0].text;
    s.carryQuick();
    expect(said()).toBeUndefined();
    s.setQuick({ event: "River Fest", city: "Ashland", budget: "5k", notes: "Outdoors" });
    s.carryQuick();
    s.carryQuick();
    expect(said()).toBe("Event: River Fest\nCity: Ashland\nBudget range: 5k\nOutdoors");
    s.setAnswer("stage", 0, (a) => ({ ...a, text: `${a.text}\n\nIt's by the water.` }));
    s.setQuick({ city: "Talent" });
    s.carryQuick();
    expect(said()).toBe("Event: River Fest\nCity: Talent\nBudget range: 5k\nOutdoors\n\nIt's by the water.");
    // the short form is sent after all: only what was said beyond it is left
    s.clearSent("stage", true);
    expect(said()).toBe("It's by the water.");
    expect(s.getDraft().quick).toEqual(EMPTY_QUICK);
    s.clearSent("stage", false);
    expect(kept.has(DRAFT_KEY)).toBe(false);
  });

  it("thanks someone whose browser keeps nothing for a site", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } });
    const d = await import("../client/src/components/quest/draft");
    expect(d.lastSent()).toBeNull();
    d.rememberSent({ path: "stage", email: "ada@example.com", quick: true });
    expect(d.lastSent()).toEqual({ path: "stage", email: "ada@example.com", quick: true });
  });

  it("the messaging links stay in memory and never reach storage", async () => {
    const s = await import("../client/src/components/quest/draft");
    expect(s.chatLinks()).toEqual({ whatsapp: null, signal: null });
    s.rememberSent({ path: "crew", email: "ada@example.com", quick: false });
    s.rememberChat({ whatsapp: "https://example.com/w", signal: null });
    expect(s.chatLinks().whatsapp).toBe("https://example.com/w");
    expect([...kept.values()].join()).not.toContain("example.com/w");
  });
});

describe("nothing passes here and fails on the server", () => {
  const send = (over: object) => questSchema.safeParse({ path: "crew", name: "Ada", email: "ada@example.com", answers: [{ prompt: "p", text: "t" }], ...over }).success;

  it("checks an address the way the server does", () => {
    for (const email of ["ada@example.com", "a.b+c@mail.example.org", "o'neil@example.co", "josé@gmail.com", "ada@example", "ada", "", "a..b@example.com", ".a@example.com", "ada@exam_ple.com", "ada @example.com"]) {
      expect([email, emailTrouble(email) === null]).toEqual([email, send({ email })]);
    }
    expect(emailTrouble("josé@gmail.com")).toMatch(/letter/);
  });

  it("holds each field to the server's own length", () => {
    const x = (n: number) => "x".repeat(n);
    expect(send({ name: x(LIMITS.name), place: x(LIMITS.place), link: x(LIMITS.link), answers: [{ prompt: "p", text: x(LIMITS.text), transcript: x(LIMITS.transcript) }] })).toBe(true);
    expect(send({ name: x(LIMITS.name + 1) })).toBe(false);
    expect(send({ answers: [{ prompt: "p", text: x(LIMITS.text + 1) }] })).toBe(false);
  });

  it("a clock that is wrong never makes a person look like a script", () => {
    const now = 1_000_000;
    expect(looksAutomatic({ openMs: openFor(now - 60_000, now) })).toBe(false);
    expect(looksAutomatic({ openMs: openFor(now + 60_000, now) })).toBe(false); // the clock was set back while they wrote
    expect(looksAutomatic({ openMs: openFor(now - 500, now) })).toBe(true);
  });

  it("the refund is said the same way in short and in full", () => {
    for (const c of characters) expect(Boolean(c.refund)).toBe(Boolean(c.promise));
    for (const c of characters) if (c.refund) expect(c.promise?.startsWith(c.refund)).toBe(true);
  });

  it("the characters are the server's, with a prompt list it accepts", () => {
    expect(characters.map((c) => c.id).sort()).toEqual(Object.keys(QUEST_PATHS).sort());
    for (const c of characters) expect(send({ path: c.id, answers: c.prompts.map((prompt) => ({ prompt })) })).toBe(true);
  });
});

describe("booking a talk", () => {
  it("folds the talk and the kind of session into the event's answer", () => {
    const q = { ...EMPTY_QUICK, event: "River Fest", dates: "May", city: "Ashland", audience: "200", talk: "Help me choose", format: "Keynote" };
    expect(quickErrors(q)).toEqual({});
    expect(quickAnswers(q)).toEqual([
      { prompt: "Event and date", text: "Event: River Fest\nDate: May\nKind of session: Keynote\nTalk: Help me choose" },
      { prompt: "City and audience", text: "City: Ashland\nAudience size: 200" },
    ]);
    expect(quickNote(EMPTY_QUICK)).toBe("");
    expect(Object.keys(quickErrors(EMPTY_QUICK))).toEqual(["event", "dates", "city", "audience"]);
  });

  it("picks the talk that /speaking sent, and leaves any other note alone", () => {
    const titles = ["Governance Without Hierarchy"];
    expect(talkInNote(`I'd love your talk "Governance Without Hierarchy".`, titles)).toBe(titles[0]);
    expect(talkInNote("Something else", titles)).toBeUndefined();
    // the tickets on /speaking send their own names, and the form knows every one of them
    expect(TICKETS.map((f) => f.name)).toEqual(FORMATS);
    for (const f of TICKETS) expect(formatInNote(`Kind of session: ${f.name}.`)).toBe(f.name);
    expect(formatInNote("A keynote, please")).toBeUndefined();
  });
});

describe("asking about a role", () => {
  it("names the role in the first question and claims nothing", () => {
    for (const r of [...ROLES, VOYAGE]) {
      const a = askAbout(r.id);
      expect(a?.prompt.length).toBeLessThanOrEqual(400);
      expect(a?.prompt).toMatch(/^What would you like to know/);
      expect(a?.label).not.toMatch(/\(/);
      for (const words of [a?.prompt, a?.label]) expect(words?.match(/Village OS|Amora|ReGen Civics/g)?.length ?? 0).toBeLessThanOrEqual(1);
    }
    expect(askAbout("nope")).toBeNull();
    expect(askAbout(null)).toBeNull();
  });

  it("a link to one of the seats Amora's card used to name still asks about Amora", () => {
    for (const old of ["amora-legal-finance", "amora-land-building", "amora-community"]) expect(askAbout(old)).toEqual(askAbout("amora"));
  });

  it("every card has its picture, at both sizes", () => {
    const pictures = path.resolve(import.meta.dirname, "../client/public");
    for (const { picture } of ROLES) for (const src of [picture.src, ...picture.srcSet.split(",").map((s) => s.trim().split(" ")[0])]) expect(existsSync(path.join(pictures, src)), src).toBe(true);
  });

  it("a voyage is rented, so it isn't counted among the roles", () => {
    expect(ROLES.some((r) => r.id === VOYAGE.id)).toBe(false);
  });

  it("an empty answer is no answer", () => {
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered({ text: "  " })).toBe(false);
    expect(isAnswered({ audio: take })).toBe(true);
  });
});

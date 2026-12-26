/*
 * The rite as data (shared/wedding/rite.ts): the order of the wedding day as
 * the books tell it, for every choice of who tells the land and who sets the
 * crown, and who may read and write each of its words. What one partner will
 * add on the day is a surprise: the server never sends it to the other.
 */

import { describe, expect, it } from "vitest";
import { applyStep, newDocs } from "../../shared/wedding/apply";
import { leaks, privateStrings, publicCopy, SURPRISE } from "../../shared/wedding/commons";
import { dayHolds, dayWords } from "../../shared/wedding/dayWords";
import { demoDocs, sampleDocs } from "../../shared/wedding/demo";
import { askCards, hasSurprise, lineLabel, riteBeats, riteLines, riteRoles, wordsBegun, type Beat } from "../../shared/wedding/rite";
import { stepSchema, type Step } from "../../shared/wedding/steps";
import { LIMITS, RITE_LINES, type Actor, type Docs, type Plan, type Seat, type Settings } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { exportBody } from "./download";

const A: Actor = { role: "partner", seat: "a", guestId: "t-a" };
const B: Actor = { role: "partner", seat: "b", guestId: "t-b" };
const OTHERS: Actor[] = [
  { role: "household", householdId: "h003", guestId: "t-h" },
  { role: "guest", guestId: "t-g" },
  { role: "elder", guestId: "t-e" },
];
const ctx = { now: "2026-12-25T10:00:00.000Z", id: () => "x1" };

/** John (b) tells and Sarah (a) crowns, unless said otherwise */
function planWith(speakers: Seat[], crowning: Settings["crowning"], tweak?: (p: Plan) => void): Plan {
  const p = demoDocs().plan;
  p.settings = { ...p.settings, speakers, crowning };
  tweak?.(p);
  return p;
}
const beat = (p: Plan, id: Beat["id"]) => riteBeats(p).find((b) => b.id === id)!;
const order = (p: Plan) => riteLines(p).map((l) => l.id);
const EVERY: [Seat[], Settings["crowning"]][] = (["a", "b", "ab", "ba"] as const).flatMap((s) => (["a", "b", "each"] as const).map((c) => [s.split("") as Seat[], c] as [Seat[], Settings["crowning"]]));

describe("the order of the day, as the books tell it", () => {
  const p = planWith(["b"], "a");

  it("tells the land first, then both families ask, and only after the thanks does anyone plant", () => {
    expect(riteBeats(p).map((b) => b.id)).toEqual(["dawn", "telling", "inspired", "asked", "crown", "answered", "planting", "creatures", "last", "evening"]);
    expect(beat(p, "dawn").steps.map((s) => (s.k === "do" ? s.text : "")).join(" ")).toContain("Nobody plants yet");
    const planting = beat(p, "planting").steps;
    const at = (test: (i: number) => boolean) => planting.findIndex((_, i) => test(i));
    const thanks = at((i) => planting[i].k === "say");
    expect(thanks).toBeGreaterThanOrEqual(0);
    expect(thanks).toBeLessThan(at((i) => planting[i].k === "plant"));
    expect(riteBeats(p).flatMap((b) => b.steps).filter((s) => s.k === "plant")).toHaveLength(1);
  });

  it("gives every line to the one who says it in the books, and in that order", () => {
    expect(order(p)).toEqual([
      "b-inspired",
      "ask-see", "a-see", "ask-like", "a-like",
      "ask-crown", "a-crown",
      "ask-who", "b-child", "ask-task", "b-task", "ask-strength", "b-strength", "ask-love", "b-love",
      "b-thanks", "b-creatures", "b-everyone", "a-mothers", "a-together", "b-dreams",
    ]);
    const by = Object.fromEntries(riteLines(p).map((l) => [l.id, [l.by, l.to]]));
    expect(by["ask-see"]).toEqual(["family-a", "a"]);
    expect(by["ask-who"]).toEqual(["family-b", "b"]);
    expect(by["a-crown"]).toEqual(["a", "b"]);
    expect(by["b-thanks"]).toEqual(["b", "all"]);
  });

  it("sets the couple's names and chosen words in", () => {
    const text = riteLines(p).map((l) => l.text).join("\n");
    expect(text).toContain("the one who inspired it: my beloved Goddess, Sarah.");
    expect(text).toContain("With you, my Goddess,");
    expect(text).toContain("John, it is yours.");
    const nameless = planWith(["b"], "a", (q) => {
      delete q.couple.seats.a.name;
      delete q.couple.seats.b.name;
    });
    const all = JSON.stringify(riteBeats(nameless));
    expect(all).not.toMatch(/undefined|Sarah|John/);
    expect(all).toContain("It is yours, my beloved God.");
    // no family asks "Who are you, God": without a name the question stands alone
    expect(all).toContain("Who are you, that your thought can make a Space of Love?");
    expect(riteLines(nameless).filter((l) => l.id.startsWith("ask-")).map((l) => l.text).join(" ")).not.toMatch(/\b(God|Goddess)\b/);
  });
});

describe("every way a couple can choose who tells and who crowns", () => {
  it.each(EVERY)("speakers %j, crown %s: a whole rite, with each line said once and by the right one", (speakers, crowning) => {
    const p = planWith(speakers, crowning);
    const r = riteRoles(p.settings);
    const ids = order(p);
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.teller).toBe(speakers[0]);
    // both families ask, first the one of the one who crowns
    expect(ids.indexOf("ask-see")).toBeLessThan(ids.indexOf("ask-who"));
    const line = (id: string) => riteLines(p).find((l) => l.id === id)!;
    expect(line("ask-see").to).toBe(r.crowner);
    expect(line("ask-who").to).toBe(r.crowned);
    expect(r.crowned).not.toBe(r.crowner);
    // whoever crowns says so, and the one who is crowned answers their own family
    expect(ids).toContain(`${r.crowner}-crown`);
    expect(ids).toContain(`${r.crowned}-child`);
    // both tell: each names the other. One tells: only that one does
    expect(ids.filter((i) => i.endsWith("-inspired"))).toEqual(speakers.map((s) => `${s}-inspired`));
    // each crowns the other: a second crown, after the second family has asked
    const beats = riteBeats(p).map((b) => b.id);
    expect(beats.includes("second-crown")).toBe(crowning === "each");
    if (crowning === "each") {
      expect(beats.indexOf("second-crown")).toBe(beats.indexOf("answered") + 1);
      expect(ids.filter((i) => i.endsWith("-crown") && !i.startsWith("ask")).sort()).toEqual(["a-crown", "b-crown"]);
      // the one who told the land is crowned first
      expect(r.crowned).toBe(speakers[0]);
    }
    // the last word belongs to the one who told the land, about the one who inspires it
    expect(ids[ids.length - 1]).toBe(`${r.teller}-dreams`);
    // every line of the two may be said another way, and is named in the list a step can send
    for (const l of riteLines(p)) if (l.by === "a" || l.by === "b") expect(RITE_LINES).toContain(l.key);
    // nothing on a screen or on paper calls them anything but their names and words
    const all = JSON.stringify([riteBeats(p), askCards(p), dayHolds(p, "3 plants", 1), dayWords(p).guest.morning]);
    expect(all).not.toMatch(/\b(bride|groom|husband|wife|vow|he|she|his|her)\b|[\u2013\u2014!]|undefined/i);
  });

  it.each(EVERY)("speakers %j, crown %s: two with the same word and no names yet are told apart in every line", (speakers, crowning) => {
    const p = planWith(speakers, crowning, (q) => {
      q.couple.seats = { a: { word: "Goddess", joined: true }, b: { word: "Goddess", joined: true } };
    });
    const all = JSON.stringify([riteBeats(p), askCards(p), dayHolds(p, "3 plants", 1), dayWords(p).guest.morning]);
    expect(all).not.toMatch(/the Goddess/i);
    expect(all).toMatch(/the first Goddess/i);
    expect(all).toMatch(/the second Goddess/i);
    // one name is enough to tell them apart
    p.couple.seats.b.name = "Ines";
    expect(JSON.stringify(riteBeats(p))).not.toMatch(/first Goddess|second Goddess/i);
  });

  it("asks someone who told the land themselves as someone who told it", () => {
    const see = (p: Plan) => riteLines(p).find((l) => l.id === "ask-see")!.text;
    expect(see(planWith(["a"], "a"))).toContain("You have told us this land");
    expect(see(planWith(["a", "b"], "b"))).toContain("You have told us this land");
    expect(see(planWith(["b"], "a"))).not.toContain("You have told us this land");
  });

  it("says the same rite for a couple already together, with no wedding in it", () => {
    for (const [s, c] of EVERY) {
      const p = planWith(s, c, (q) => void (q.couple.together = true));
      const all = JSON.stringify([riteBeats(p), askCards(p), dayHolds(p, "3 plants", 1), dayWords(p).guest.morning]);
      expect(all).not.toMatch(/wedding/i);
      expect(all).toContain("as in all our years");
    }
  });

  it("begins a new wedding with one who tells and the other who crowns, and leaves what a couple chose", () => {
    const d = newDocs("w1", { a: { word: "God" }, b: { word: "Goddess" } }, ctx);
    const r = riteRoles(d.plan.settings);
    expect(r.crowned).toBe(r.teller);
    // one person for both was how a design began before, and it stays a choice with an order of its own
    d.plan.settings.crowning = "a";
    expect(riteRoles(viewFor(d, A).plan.settings)).toMatchObject({ teller: "a", crowner: "a", crowned: "b" });
  });
});

describe("the names over the lines", () => {
  const p = sampleDocs().plan;
  it("name who speaks to whom, say you to the one who reads, and are short in the middle of question and answer", () => {
    const l = (id: string) => riteLines(p).find((x) => x.id === id)!;
    expect(lineLabel(p, l("ask-see"))).toBe("Grandma Rosa asks Sarah");
    expect(lineLabel(p, l("ask-see"), "a")).toBe("Grandma Rosa asks you");
    expect(lineLabel(p, l("b-thanks"), "b")).toBe("You, to everyone");
    expect(lineLabel(p, l("a-see"), "a", l("ask-see"))).toBe("You");
    expect(lineLabel(p, l("a-see"), "b", l("ask-see"))).toBe("Sarah");
    const unnamed = demoDocs().plan;
    expect(lineLabel(unnamed, riteLines(unnamed).find((x) => x.id === "ask-who")!)).toBe("John's family asks John");
  });
  it("give each who asks a card with their questions, and no answer and no surprise", () => {
    const cards = askCards(p);
    expect(cards.map((c) => [c.seat, c.asker, c.questions.length])).toEqual([["a", "Grandma Rosa", 3], ["b", "Papa", 4]]);
    const said = JSON.stringify(cards);
    for (const l of riteLines(p)) if (l.key) expect(said).not.toContain(l.text);
    expect(said).not.toContain("lilac");
  });
});

describe("saying it their own way", () => {
  const step = (seat: Seat, rite: unknown) => stepSchema.parse({ step: "couple.set", seat, rite }) as Step;
  const line = (d: Docs, id: string) => riteLines(d.plan).find((l) => l.id === id)!;

  it("keeps a line, and gives the given one back when it is emptied", () => {
    const d = demoDocs();
    const given = line(d, "a-see").text;
    const mine = applyStep(d, step("a", { lines: { see: "  I see the pond.  " } }), A, ctx).docs;
    expect(mine.plan.couple.seats.a.rite).toEqual({ lines: { see: "I see the pond." } });
    expect(line(mine, "a-see")).toMatchObject({ text: "I see the pond.", given, own: true });
    const back = applyStep(mine, step("a", { lines: { see: "" } }), A, ctx).docs;
    expect(back.plan.couple.seats.a.rite).toBeUndefined();
    expect(line(back, "a-see")).toMatchObject({ text: given });
    expect(line(back, "a-see").own).toBeUndefined();
  });

  it("changes only what is sent: the name of who asks and the surprise stay when a line changes", () => {
    let d = demoDocs();
    d = applyStep(d, step("a", { asks: "Rosa", adds: "A plum by the well." }), A, ctx).docs;
    d = applyStep(d, step("a", { lines: { like: "All of it." } }), A, ctx).docs;
    expect(d.plan.couple.seats.a.rite).toEqual({ asks: "Rosa", adds: "A plum by the well.", lines: { like: "All of it." } });
    d = applyStep(d, step("a", { asks: null }), A, ctx).docs;
    expect(d.plan.couple.seats.a.rite).toEqual({ adds: "A plum by the well.", lines: { like: "All of it." } });
  });

  it("never lets anyone write another's lines, and never writes the mark a view carries", () => {
    const d = demoDocs();
    for (const rite of [{ lines: { see: "x" } }, { asks: "x" }, { adds: "x" }]) {
      expect(() => applyStep(d, step("b", rite), A, ctx)).toThrow();
      for (const o of OTHERS) expect(() => applyStep(d, step("a", rite), o, ctx)).toThrow();
    }
    // not even for a beloved who has not joined yet
    d.plan.couple.seats.b.joined = false;
    expect(() => applyStep(d, step("b", { lines: { see: "x" } }), A, ctx)).toThrow();
    expect(applyStep(d, step("a", { hasAdds: true }), A, ctx).docs.plan.couple.seats.a.rite).toBeUndefined();
    expect(stepSchema.safeParse({ step: "couple.set", seat: "a", rite: { lines: { see: "x".repeat(LIMITS.words + 1) } } }).success).toBe(false);
  });

  it("offers something to add only as a surprise, and the answer before it follows", () => {
    const none = demoDocs();
    expect(line(none, "a-like").text).toContain("I like all of it");
    expect(order(none.plan)).not.toContain("a-whole");
    const some = applyStep(none, step("a", { adds: "A plum by the well." }), A, ctx).docs;
    expect(line(some, "a-like").text).toContain("one small thing I would add");
    expect(order(some.plan)).toContain("a-whole");
  });

  it("counts as words begun: a line, a surprise or one of the four parts, and a name alone does not", () => {
    const p = demoDocs().plan;
    expect(wordsBegun(p, "a")).toBe(false);
    p.couple.seats.a.rite = { asks: "Rosa" };
    expect(wordsBegun(p, "a")).toBe(false);
    p.couple.seats.a.rite = { lines: { see: "Yes." } };
    expect(wordsBegun(p, "a")).toBe(true);
    p.couple.seats.a.rite = undefined;
    p.couple.seats.a.vows = { land: "Ground." };
    expect(wordsBegun(p, "a")).toBe(true);
  });
});

describe("who is sent what", () => {
  const written = () => {
    const d = demoDocs();
    d.plan.couple.seats.a.rite = { lines: { see: "SECRET-LINE-A" }, asks: "SECRET-ASKER-A", adds: "SECRET-SURPRISE-A" };
    d.plan.couple.seats.b.rite = { lines: { thanks: "SECRET-LINE-B" }, asks: "SECRET-ASKER-B", adds: "SECRET-SURPRISE-B" };
    return d;
  };

  it("sends each partner both of their lines and names, and of the other's surprise only that there is one", () => {
    const d = written();
    for (const [me, my, their] of [[A, "A", "B"], [B, "B", "A"]] as const) {
      const v = viewFor(d, me);
      for (const text of [JSON.stringify(v), JSON.stringify(exportBody(v, 0))]) {
        expect(text).toContain(`SECRET-SURPRISE-${my}`);
        expect(text).toContain(`SECRET-LINE-${their}`);
        expect(text).toContain(`SECRET-ASKER-${their}`);
        expect(text).not.toContain(`SECRET-SURPRISE-${their}`);
      }
      const other = v.plan.couple.seats[me.seat === "a" ? "b" : "a"];
      expect(other.rite?.hasAdds).toBe(true);
      expect(hasSurprise(v.plan, "a") && hasSurprise(v.plan, "b")).toBe(true);
    }
    // what is stored is untouched by what is sent
    expect(d.plan.couple.seats.b.rite?.adds).toBe("SECRET-SURPRISE-B");
    expect(d.plan.couple.seats.b.rite?.hasAdds).toBeUndefined();
  });

  it("draws the same rite for both, but for the surprise itself", () => {
    const d = written();
    const shape = (who: Actor) => riteBeats(viewFor(d, who).plan).map((b) => [b.id, b.steps.map((s) => (s.k === "add" ? [s.k, s.kept] : s.k === "say" ? [s.line.id, s.line.text] : s.k))]);
    expect(shape(A)).toEqual(shape(B));
    const add = (who: Actor) => beat(viewFor(d, who).plan, "asked").steps.find((s) => s.k === "add");
    expect(add(A)).toMatchObject({ kept: true, text: "SECRET-SURPRISE-A" });
    expect(add(B)).toEqual({ k: "add", seat: "a", kept: true });
  });

  it("sends a household, a guest and an elder none of it", () => {
    const d = written();
    for (const o of OTHERS) {
      const v = viewFor(d, o);
      expect(JSON.stringify(v), o.role).not.toContain("SECRET");
      for (const s of Object.values(v.plan.couple.seats)) expect(s.rite).toBeUndefined();
    }
  });

  it("stops a share that gives any of it away, and never says the surprise back", () => {
    const d = demoDocs();
    d.plan.couple.seats.a.rite = { lines: { see: "I see the Marchbanks spring rising." }, asks: "Ottoline", adds: "The crooked Hollowell quince from the ridge." };
    const share = (about: string) => leaks(publicCopy(d, { id: "abcdefghijkl", title: "A quiet land", about, picture: false, at: "t", renewedAt: "t" }), d);
    expect(share("A garden for everyone")).toEqual([]);
    expect(share("Near the Marchbanks spring")).toContain("Marchbanks");
    expect(share("For Ottoline")).toContain("Ottoline");
    const found = share("With a crooked Hollowell quince");
    expect(found).toContain(SURPRISE);
    expect(found.join(" ")).not.toMatch(/hollowell|quince/i);
    // an asker who is only "Mama" names nobody
    d.plan.couple.seats.a.rite = { asks: "Mama" };
    expect(privateStrings(d).some((p) => p.text === "mama")).toBe(false);
  });
});

describe("the day follows the rite", () => {
  it("holds the books' order: told, asked and crowned, asked again, thanked, and only then planted", () => {
    const holds = dayHolds(planWith(["b"], "a"), "3 plants", 1);
    const at = (re: RegExp) => holds.findIndex((l) => re.test(l));
    const seq = [at(/stands around the edge.*Nobody plants yet/), at(/^John tells the whole land/), at(/who inspired it/), at(/^Sarah's family.*crowns John/), at(/^John's family/), at(/thanks everyone, and everyone plants at once/), at(/last words to each other/), at(/two nights and a day/)];
    expect(seq).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it("tells a guest the same, shortly, and a planting day nothing of it", () => {
    const p = planWith(["b"], "each");
    const g = dayWords(p).guest.morning;
    expect(g).toHaveLength(4);
    expect(g[1]).toContain("John tells the whole land");
    expect(g[2]).toContain("crown each other");
    expect(g[3]).toContain("everyone plants at once");
    expect(dayWords({ ...p, kind: "land" }).guest.morning).toEqual([]);
  });
});

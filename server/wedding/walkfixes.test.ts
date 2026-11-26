/*
 * What the full walk of the app found, and the rule each fix now keeps:
 * words that read wrong aloud, a place that vanished in one click, a finger
 * drag the page stole, an empty circle on a land design's planting day.
 */

import { describe, expect, it } from "vitest";
import { laterPlanting } from "../../client/src/components/wedding/circle/GiftPage";
import { firstPlantingClosed, openFirstWords } from "../../client/src/components/wedding/circle/Registry";
import { plantedWords } from "../../client/src/components/wedding/day/GuestDay";
import { stakeName } from "../../client/src/components/wedding/day/logic";
import { placeHolds, removeWords } from "../../client/src/components/wedding/journey/PlaceStage";
import { holdsDrag } from "../../client/src/components/wedding/map/MapFrame";
import { anotherOf, placeItem, startLayout, withThe, wordsFor } from "../../client/src/components/wedding/plan/helpers";
import { deleteWaitWords } from "../../client/src/components/wedding/journey/deleteWait";
import { hostNames } from "../../client/src/components/wedding/ring/TreePage";
import { dayWords } from "../../shared/wedding/dayWords";
import { GIFT_NAME_KEY, readName } from "../../client/src/components/wedding/ring/helpers";
import { stepSchema, STEP_ROLES } from "../../shared/wedding/steps";
import { ELDER, PA, freshWedding, hh, itemIn, makeCtx, run } from "./testkit";

describe("names that are said aloud", () => {
  it("never puts two articles in a row", () => {
    expect(withThe("pond")).toBe("the pond");
    expect(withThe("a home for wild neighbors")).toBe("a home for wild neighbors");
    expect(withThe("another house")).toBe("another house");
    expect(`Tap the land to place ${withThe("a named area")}.`).not.toMatch(/\bthe an? /);
  });
  it("says more, not another, of a thing whose name is plural", () => {
    expect(anotherOf("log hives")).toBe("more log hives");
    expect(anotherOf("pond")).toBe("another pond");
    expect(anotherOf("hen shelter")).toBe("another hen shelter");
    // a word that only ends in a double s is not a plural
    expect(anotherOf("moss")).toBe("another moss");
  });
  it("names a second set of log hives so the speech can read it", () => {
    const docs = freshWedding();
    const first = placeItem("hives", { x: 10, y: 10 }, docs.plan);
    const withOne = run(docs, { step: "item.add", item: first }, PA).docs;
    const second = placeItem("hives", { x: 20, y: 20 }, withOne.plan);
    expect(second.label).not.toMatch(/^another /);
    expect(second.label).toMatch(/^more /);
  });
});

describe("when a thing comes, in words that fit it", () => {
  it("keeps Planted for plants and gives everything else its own line", () => {
    for (const kind of ["wedding", "together", "land"] as const) {
      const w = wordsFor(kind);
      expect(w.firstThing).not.toMatch(/plant/i);
      expect(w.first).toMatch(/plant/i);
    }
    expect(wordsFor("together").firstThing).not.toMatch(/wedding/i);
    expect(wordsFor("land").firstThing).not.toMatch(/wedding/i);
  });
  it("a song is here, a hive is in its place, and only a plant is in the ground", () => {
    expect(plantedWords({ role: "orchard", at: { x: 1, y: 1 } }).ask).toBe("It is in the ground");
    expect(plantedWords({ role: "music" }).ask).toBe("It is here");
    expect(plantedWords({ role: "hives", at: { x: 1, y: 1 } }).ask).toBe("It is in its place");
    expect(plantedWords({ role: "feast" }).done).not.toMatch(/ground/);
  });
  it("a plant kept for a later round is not told to come at dawn", () => {
    expect(laterPlanting({ when: "later", round: "First anniversary", role: "fence-shrub", gift: { open: true } })).toBe(true);
    expect(laterPlanting({ when: "day", role: "fence-shrub", gift: { open: true } })).toBe(false);
    // care after a birth and a dated work party have their own words
    expect(laterPlanting({ when: "later", round: "Care after a birth", role: "work", gift: { open: true } })).toBe(false);
    expect(laterPlanting({ when: "later", role: "work", gift: { open: true, date: "2027-05-01" } })).toBe(false);
  });
});

describe("a stake label", () => {
  it("keeps the whole name of a plant whose last word is only the kind of thing it is", () => {
    const item = (plantId: string) => itemIn({ plantId }) as never;
    expect(stakeName(item("strawberry-tree"))).toBe("strawberry tree");
    expect(stakeName(item("bay-laurel"))).toBe("laurel");
    expect(stakeName(item("holm-oak"))).toBe("oak");
  });
});

describe("removing a place", () => {
  it("lets an empty place go at once, and asks about one that holds something", () => {
    expect(placeHolds({})).toBe(false);
    expect(placeHolds({ note: "  " })).toBe(false);
    expect(placeHolds({ felt: "Quiet." })).toBe(true);
    expect(placeHolds({ visits: [{ date: "2026-10-04" }] })).toBe(true);
    expect(placeHolds({ knewOn: "2026-10-18" })).toBe(true);
    expect(placeHolds({ chosen: true })).toBe(true);
  });
  it("says plainly what goes with it, for two people and for one", () => {
    expect(removeWords({ felt: "Quiet." }, false)).toBe("What is written about it goes with it, and this cannot be taken back.");
    expect(removeWords({ visits: [{ date: "2026-10-04" }, { date: "2026-10-11" }] }, false)).toBe("The 2 visits kept there go with it, and this cannot be taken back.");
    const all = removeWords({ note: "A spring.", visits: [{ date: "2026-10-04" }], knewOn: "2026-10-18" }, false);
    expect(all).toBe("What is written about it, the visit kept there and the day we both knew go with it, and this cannot be taken back.");
    expect(removeWords({ knewOn: "2026-10-18" }, true)).toBe("The day I knew goes with it, and this cannot be taken back.");
    expect(removeWords({ knewOn: "2026-10-18" }, true)).not.toMatch(/\bwe\b|both/);
  });
});

describe("a finger on a drag handle", () => {
  const el = (marked: boolean) => ({ closest: (sel: string) => (marked && sel === "[data-wr-drag]" ? {} : null) });
  it("holds the page still only when the touch starts on something dragged by hand", () => {
    expect(holdsDrag(el(true))).toBe(true);
    expect(holdsDrag(el(false))).toBe(false);
    expect(holdsDrag(null)).toBe(false);
    expect(holdsDrag({})).toBe(false);
  });
});

describe("the name a guest gave once", () => {
  it("is offered on the rhyme wall too, and the wall's own name wins once there is one", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(readName("plan1", store)).toBe("");
    mem.set(GIFT_NAME_KEY, "Ada Okafor");
    expect(readName("plan1", store)).toBe("Ada Okafor");
    const own = [...mem.keys()];
    expect(own).toEqual([GIFT_NAME_KEY]);
  });
});

describe("opening the first planting to the circle", () => {
  const land = () => {
    const ctx = makeCtx();
    let d = freshWedding(ctx);
    d = { ...d, plan: { ...d.plan, kind: "land" as const, plantingDay: true } };
    const add = (over: Record<string, unknown>) => {
      const r = run(d, { step: "item.add", item: itemIn(over as never) }, PA, ctx);
      d = r.docs;
      return r.id!;
    };
    const ids = {
      pear: add({ label: "the pear", gift: { open: false } }),
      row: add({ role: "fence-shrub", label: "the hazels", gift: { open: false }, qty: 8 }),
      later: add({ label: "the plum", when: "later", gift: { open: false } }),
      pond: add({ role: "pond", label: "the pond", gift: { open: false }, area: { w: 6, h: 5 } }),
      hens: add({ role: "hens", label: "the hen shelter", gift: { open: false, talkFirst: true }, area: { w: 3, h: 3 } }),
      open: add({ label: "the apple", gift: { open: true, note: "From Ada's tree" } }),
    };
    return { d, ids, ctx };
  };
  it("is a step a partner may take, and nobody else", () => {
    expect(stepSchema.safeParse({ step: "gifts.openFirst" }).success).toBe(true);
    expect(STEP_ROLES["gifts.openFirst"]).toEqual(["partner"]);
    const { d } = land();
    expect(() => run(d, { step: "gifts.openFirst" }, hh("h1"))).toThrow();
    expect(() => run(d, { step: "gifts.openFirst" }, ELDER)).toThrow();
  });
  it("opens every plant of the first planting and leaves the rest as it was", () => {
    const { d, ids } = land();
    expect(d.plan.items.filter(firstPlantingClosed).map((i) => i.id).sort()).toEqual([ids.pear, ids.row].sort());
    const after = run(d, { step: "gifts.openFirst" }, PA).docs;
    const by = (id: string) => after.plan.items.find((i) => i.id === id)!;
    expect(by(ids.pear).gift.open).toBe(true);
    expect(by(ids.row).gift.open).toBe(true);
    // a later season is called on its own day; a pond and a hen shelter are not carried in by a household
    expect(by(ids.later).gift.open).toBe(false);
    expect(by(ids.pond).gift.open).toBe(false);
    expect(by(ids.hens).gift).toEqual({ open: false, talkFirst: true });
    // what was already open keeps its own words
    expect(by(ids.open).gift).toEqual({ open: true, note: "From Ada's tree" });
    expect(after.plan.items.filter(firstPlantingClosed)).toEqual([]);
    // taking it twice changes nothing more
    expect(run(after, { step: "gifts.openFirst" }, PA).docs.plan.items.map((i) => i.gift.open)).toEqual(after.plan.items.map((i) => i.gift.open));
  });
  it("tells the designer why it matters, with the right count", () => {
    expect(openFirstWords(1)).toContain("The one planting of the first planting can be opened");
    expect(openFirstWords(12)).toContain("All 12 plantings of the first planting can be opened");
    expect(openFirstWords(12)).not.toMatch(/gift|guest|wedding/i);
  });
});

describe("a couple already together, who marry a land", () => {
  const together = () => {
    const d = freshWedding();
    return { ...d, plan: { ...d.plan, couple: { ...d.plan.couple, together: true } } };
  };
  it("lays out the books' design with no wedding in any name or note", () => {
    const d = together();
    const items = startLayout(d.plan.land, "together");
    const said = items.map((i) => [i.label, i.round ?? "", i.gift.note ?? ""].join(" ")).join(" | ");
    expect(said).not.toMatch(/wedding|married|anniversary/i);
    expect(items.some((i) => i.label === "the mound")).toBe(true);
    expect(items.some((i) => i.label === "the feast")).toBe(true);
    // the circle's gifts are still there for them: only the words changed
    expect(items.filter((i) => i.gift.open).length).toBe(startLayout(d.plan.land, "wedding").filter((i) => i.gift.open).length);
    // a wedding keeps its own words
    expect(startLayout(d.plan.land, "wedding").some((i) => i.label === "the wedding mound")).toBe(true);
  });
  it("names a mound placed by hand without the word, and invites people to a planting, not a marriage", () => {
    const d = together();
    expect(placeItem("mound", { x: 5, y: 5 }, d.plan).label).toBe("the mound");
    expect(placeItem("mound", { x: 5, y: 5 }, freshWedding().plan).label).toBe("the wedding mound");
    expect(dayWords(d.plan).invitation.heading).toBe("We will plant our land at dawn");
    expect(dayWords(freshWedding().plan).invitation.heading).toBe("We will be married at dawn");
  });
  it("says Space of Love, never wedding, when a delete is waiting", () => {
    const w = deleteWaitWords({ by: "a", at: "2026-11-26T10:00:00.000Z" }, "b", "Your beloved", false, true);
    expect(w.line).toContain("delete this Space of Love");
    expect(w.line).not.toMatch(/wedding/i);
    expect(deleteWaitWords({ by: "a", at: "2026-11-26T10:00:00.000Z" }, "b", "Your beloved", false).line).toContain("delete this wedding");
  });
});

describe("who brought a tree, as a household reads it", () => {
  it("names the hosts, since me and us on a guest's phone would mean the guest", () => {
    const d = freshWedding();
    expect(hostNames(d.plan)).toBe("John and Sarah");
    const land = { ...d.plan, kind: "land" as const, couple: { ...d.plan.couple, seats: { a: { ...d.plan.couple.seats.a, name: undefined }, b: { ...d.plan.couple.seats.b, name: undefined } } } };
    expect(hostNames(land)).toBe("the people who tend this land");
  });
});

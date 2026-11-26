/*
 * The wedding day and the print pack: the pure rules (who reads which line,
 * whose turn it is, minutes left, how a date reads, which cards print) and a
 * render of each screen in the sample wedding.
 */

import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";

// a stand-in for the store, so a test can hand a screen any view it likes (the sample provider still works as before)
const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  // usePace reads the real context inside the store, so it is stood in for too when a test hands over a view
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import DayStage from "../../client/src/components/wedding/day/DayStage";
import { hasWords, partsFor } from "../../client/src/components/wedding/day/PrintPack";
import PrintStage from "../../client/src/components/wedding/day/PrintStage";
import { claimsToArrive, clockTime, dayLines, lineCounts, countWords, guestCards, isMyTurn, longDate, minutesLeft, moveLine, plantList, plantsByLayer, printName, scrub, seasonOf, speakerFor, stretchText, whenText } from "../../client/src/components/wedding/day/logic";
import { SampleProvider, type SampleAs } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import { areaWords, landArea } from "../../shared/wedding/geometry";
import { plantCounts, speechLines, spotNumbers } from "../../shared/wedding/land";
import { designTitle, openingWords } from "../../shared/wedding/terms";
import { ROLE_KIND, type Actor, type Claim, type Docs, type Item, type Layer, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { PART_COPY, PLANT_LIST } from "../../shared/wedding/wordsCopy";

// store.tsx (the lead's file) has no JSX pragma, so give it the classic global when run under vitest
(globalThis as unknown as { React: typeof React }).React = React;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const sample = () => demoDocs();
const lineList = (docs: Docs) => dayLines(docs.plan, docs.day, docs.circle.claims);
/** everything that goes in the ground on the day is in the ground */
const allPlanted = (d: Docs) => void (d.day.planted = d.plan.items.filter((i) => i.when === "day").map((i) => i.id));

function draw(el: React.ReactElement, as: SampleAs = "partner") {
  return renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/day" } as never, h(SampleProvider, { as }, el)));
}

describe("speaker and turn", () => {
  it("speakers take turns, and one speaker reads everything", () => {
    expect([0, 1, 2, 3].map((i) => speakerFor(["a", "b"], i))).toEqual(["a", "b", "a", "b"]);
    expect([0, 1, 2].map((i) => speakerFor(["b"], i))).toEqual(["b", "b", "b"]);
    expect(speakerFor(["b", "a"], 0)).toBe("b");
  });

  it("passing the turn flips who reads, and never goes out of range", () => {
    expect(speakerFor(["a", "b"], 0, 1)).toBe("b");
    expect(speakerFor(["a", "b"], 5, -3)).toBe("a");
    expect(speakerFor([], 4)).toBe("a");
  });

  const line = { itemId: "i1", spot: 4, text: "Here will grow the pear.", bringers: ["Maria"], claimIds: ["c1", "c2"] };
  it("is my turn when one of my claims is on the line and I have not arrived", () => {
    expect(isMyTurn(line, ["c1"], [])).toBe(true);
    expect(isMyTurn(line, ["c9"], [])).toBe(false);
    expect(isMyTurn(line, ["c1"], ["c1"])).toBe(false);
    expect(isMyTurn(undefined, ["c1"], [])).toBe(false);
  });

  it("asks only for the claims still to arrive", () => {
    expect(claimsToArrive(line, ["c1", "c2"], ["c1"])).toEqual(["c2"]);
  });
});

describe("minutes left", () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ itemId: `i${i}`, spot: i + 1, text: "x", bringers: ["A"], claimIds: [`c${i}`] }));
  it("counts down as the reader goes on, and is zero at the end", () => {
    const lines = mk(30);
    expect(minutesLeft(lines, 0)).toBeGreaterThan(minutesLeft(lines, 20));
    expect(minutesLeft(lines, 29)).toBe(1);
    expect(minutesLeft(lines, 30)).toBe(0);
    expect(minutesLeft([], 0)).toBe(0);
  });
});

describe("dates and times in plain American English", () => {
  it("writes the date with its weekday", () => {
    expect(longDate("2027-03-13")).toBe("Saturday, March 13, 2027");
    expect(longDate("2027-03-13", false)).toBe("March 13, 2027");
    expect(longDate(undefined)).toBe("");
    expect(longDate("2027-13-40")).toBe("");
  });
  it("writes the time on a 12 hour clock", () => {
    expect(clockTime("06:10")).toBe("6:10 AM");
    expect(clockTime("00:05")).toBe("12:05 AM");
    expect(clockTime("12:00")).toBe("12:00 PM");
    expect(clockTime("18:45")).toBe("6:45 PM");
    expect(clockTime("25:00")).toBe("");
  });
  it("puts them together with whatever is known", () => {
    expect(whenText({ date: "2027-03-13", time: "06:10" })).toBe("Saturday, March 13, 2027, 6:10 AM");
    expect(whenText({ date: "2027-03-13" })).toBe("Saturday, March 13, 2027");
    expect(whenText({})).toBe("");
  });
  it("turns the season around in the south", () => {
    expect(seasonOf("2027-03-13", "N")).toBe("spring");
    expect(seasonOf("2027-03-13", "S")).toBe("autumn");
  });
});

describe("reordering", () => {
  it("moves a line one place and holds at the ends", () => {
    expect(moveLine(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveLine(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveLine(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveLine(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });
});

describe("nothing private reaches paper", () => {
  it("drops email addresses and phone numbers typed into a name", () => {
    expect(scrub("Maria maria@example.com")).toBe("Maria");
    expect(scrub("Theo 555 123 4567")).toBe("Theo");
    expect(scrub("Theo (555) 123-4567 mobile")).toBe("Theo mobile");
    expect(scrub("Call 5551234567 now")).toBe("Call now");
    expect(printName("a@b.co")).toBe("A guest");
    expect(printName("The Lindqvist family")).toBe("The Lindqvist family");
  });
});

describe("guest cards", () => {
  it("make one card for each live claim on a wedding day item, never pending or released", () => {
    const docs = sample();
    const dayItems = new Set(docs.plan.items.filter((i) => i.when === "day").map((i) => i.id));
    const live = docs.circle.claims.filter((c) => !c.pending && !c.releasedAt && dayItems.has(c.itemId));
    expect(live.length).toBeGreaterThan(5);
    const extra: Claim[] = [
      { ...live[0], id: "cpend", pending: true },
      { ...live[0], id: "crel", releasedAt: "2026-11-20T10:00:00.000Z" },
    ];
    const cards = guestCards(docs.plan, docs.day, [...docs.circle.claims, ...extra]);
    expect(cards.length).toBe(live.length);
    expect(cards.map((c) => c.claimId)).not.toContain("cpend");
    expect(cards.map((c) => c.claimId)).not.toContain("crel");
  });

  it("skip a claim on a later planting", () => {
    const docs = sample();
    const later = docs.plan.items.find((i) => i.when === "later");
    if (!later) return;
    const c: Claim = { id: "clate", itemId: later.id, guestId: "g", name: "Lena", qty: 1, createdAt: "2026-11-20T10:00:00.000Z" };
    expect(guestCards(docs.plan, docs.day, [c])).toEqual([]);
  });

  it("come in stake order and carry the number, the gift and the way there", () => {
    const docs = sample();
    const cards = guestCards(docs.plan, docs.day, docs.circle.claims);
    const spots = cards.map((c) => c.spot ?? 1e6);
    expect(spots).toEqual([...spots].sort((a, b) => a - b));
    for (const c of cards) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.walk.length).toBeGreaterThan(10);
      expect(c.label.length).toBeGreaterThan(0);
    }
  });

  it("give a row's bringers their own stretch", () => {
    const docs = sample();
    const row = docs.plan.items.find((i) => i.row && docs.circle.claims.some((c) => c.itemId === i.id && !c.pending && !c.releasedAt));
    expect(row).toBeTruthy();
    const mine = docs.circle.claims.find((c) => c.itemId === row!.id && !c.pending && !c.releasedAt)!;
    expect(stretchText(row!, docs.circle.claims, mine.id)).toMatch(/plant/);
    const notRow = docs.plan.items.find((i) => !i.row)!;
    expect(stretchText(notRow, docs.circle.claims, "none")).toBe("");
  });
});

describe("the print pack in the sample wedding", () => {
  const docs = sample();
  const html = draw(h(PrintStage));

  it("never prints an @ sign", () => {
    expect(html).not.toContain("@");
  });

  it("prints each partner's opening words before the first plant, and the closing words after the last", () => {
    const t = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(t).toContain("Before the first plant");
    for (const seat of ["a", "b"] as const) expect(html).toContain(esc(openingWords(docs.plan, seat)));
    expect(t.indexOf("Before the first plant")).toBeLessThan(t.indexOf("After the last plant"));
  });

  it("lists every speech line", () => {
    const lines = lineList(docs);
    expect(lines.length).toBeGreaterThan(20);
    for (const l of lines) expect(html).toContain(esc(l.text));
    // the numbers are the stake numbers
    const spots = spotNumbers(docs.plan, docs.day);
    for (const l of lines) expect(l.spot).toBe(spots[l.itemId]);
  });

  it("has one guest card per live claim on a wedding day item", () => {
    const dayItems = new Set(docs.plan.items.filter((i) => i.when === "day").map((i) => i.id));
    const live = docs.circle.claims.filter((c) => !c.pending && !c.releasedAt && dayItems.has(c.itemId));
    expect((html.match(/data-card="/g) ?? []).length).toBe(live.length);
  });

  it("has the heading, the map in ink, the eve boxes and the stake labels", () => {
    expect(html).toContain("Sarah and John, Space of Love design");
    expect(html).toContain("Saturday, March 13, 2027");
    expect(html).toContain("The south meadow, Hollis farm");
    expect(html).toContain("<svg");
    expect(html).toContain("Who stands where");
    expect(html).toContain("The eve checklist");
    expect((html.match(/class="wp-stake"/g) ?? []).length).toBe(lineList(docs).length);
    expect((html.match(/class="wp-box"/g) ?? []).length).toBeGreaterThan(4);
    expect(html).toContain("crown each other");
  });
});

describe("the day stage in the sample wedding", () => {
  it("shows a household its gifts with their spot numbers", () => {
    const docs = sample();
    const view = viewFor(docs, { role: "household", householdId: docs.circle.households[0].id, guestId: "sample-guest" });
    const mine = view.circle.claims.filter((c) => c.mine && !c.pending);
    expect(mine.length).toBeGreaterThan(0);
    const spots = spotNumbers(docs.plan, docs.day);
    const html = draw(h(DayStage), "household");
    expect(html).toContain("Your gift");
    for (const c of mine) {
      const item = docs.plan.items.find((i) => i.id === c.itemId)!;
      if (item.when !== "day" || spots[item.id] === undefined) continue;
      expect(html).toContain(`aria-label="Spot ${spots[item.id]}"`);
      expect(html).toContain(esc(item.label));
    }
    expect(html).toContain("Paper still works when a phone does not.");
  });

  it("shows the couple the setup with the speech, the planting note and the big button", () => {
    const html = draw(h(DayStage));
    expect(html).toContain("Begin the speech");
    expect(html).toContain("Fix the stake numbers");
    expect(html).toContain("Change the order");
    expect(html).toContain("Open the print pack");
    expect(html).toContain("crown each other");
    for (const l of lineList(sample()).slice(0, 5)) expect(html).toContain(esc(l.text));
  });
});

/* ---------------- round 2: our words, the plant list, the land design ---------------- */

const PARTNER_A: Actor = { role: "partner", seat: "a", guestId: "t-a" };

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test", ground: null, setGround: async () => false };
}

/** render a screen with a view made for this actor, after `tweak` has changed the documents */
function drawFor(el: React.ReactElement, actor: Actor, tweak?: (d: Docs) => void): string {
  const docs = demoDocs();
  tweak?.(docs);
  swap.ctx = ctxFor(viewFor(docs, actor));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/day" } as never, el));
  } finally {
    swap.ctx = null;
  }
}

/** visible text: tags and React's text separators removed */
const textOf = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const count = (html: string, needle: string) => html.split(needle).length - 1;

const writeWords = (d: Docs) => {
  d.plan.couple.seats.a.vows = { you: "Sarah words to John.", god: "Sarah words to God." };
  d.plan.couple.seats.b.vows = { land: "John words to the land." };
};
const householdActor = (): Actor => ({ role: "household", householdId: demoDocs().circle.households[0].id, guestId: "t-h" });

describe("the day reader, in the words phase", () => {
  const inWords = (d: Docs) => {
    d.day.phase = "words";
  };

  it("shows only the parts each partner wrote, in order, after the lines of the books", () => {
    const html = drawFor(h(DayStage), PARTNER_A, (d) => {
      inWords(d);
      writeWords(d);
      d.plan.settings.speakers = ["a", "b"];
    });
    const a = html.slice(html.indexOf('data-own-words="a"'), html.indexOf('data-own-words="b"'));
    const b = html.slice(html.indexOf('data-own-words="b"'));
    expect(a).toContain("Sarah words to John.");
    expect(a).toContain("Sarah words to God.");
    expect(a.indexOf("Sarah words to John.")).toBeLessThan(a.indexOf("Sarah words to God."));
    expect(a).toContain(PART_COPY.you.short);
    expect(a).toContain(PART_COPY.god.short);
    expect(a).not.toContain(PART_COPY.land.short);
    expect(a).not.toContain(PART_COPY.life.short);
    expect(b).toContain("John words to the land.");
    expect(b).toContain(PART_COPY.land.short);
    expect(b).not.toContain(PART_COPY.you.short);
    // after the lines the reader already showed, before the crowning
    expect(html.indexOf("did not create this Space of Love alone")).toBeLessThan(html.indexOf('data-own-words="a"'));
    expect(html.indexOf('data-own-words="b"')).toBeLessThan(html.indexOf("crown each other"));
  });

  it("is large enough to read aloud on a phone held at arm's length", () => {
    const html = drawFor(h(DayStage), PARTNER_A, (d) => {
      inWords(d);
      writeWords(d);
    });
    const mine = html.slice(html.indexOf("Sarah words to John.") - 220, html.indexOf("Sarah words to John."));
    expect(mine).toMatch(/text-\[clamp\(1\.75rem/);
  });

  it("leaves out a partner who wrote nothing, and the whole block when no one did", () => {
    const one = drawFor(h(DayStage), PARTNER_A, (d) => {
      inWords(d);
      d.plan.couple.seats.b.vows = { life: "John words to all life." };
    });
    expect(count(one, "data-own-words")).toBe(1);
    expect(one).toContain("John words to all life.");
    const none = drawFor(h(DayStage), PARTNER_A, inWords);
    expect(none).not.toContain("data-own-words");
    expect(none).toContain("crown each other");
    expect(none).toContain("Everyone plants now");
  });

  it("is never shown to a household, and nothing crashes", () => {
    const html = drawFor(h(DayStage), householdActor(), (d) => {
      inWords(d);
      writeWords(d);
    });
    expect(html).not.toContain("words to");
    expect(html).not.toContain("data-own-words");
  });
});

describe("the print pack: Our words", () => {
  it("is not in the pack, and not an option, until someone has written something", () => {
    const html = drawFor(h(PrintStage), PARTNER_A);
    expect(html).not.toContain("data-our-words");
    expect(textOf(html)).not.toContain("Our words");
    const view = viewFor(sample(), PARTNER_A);
    expect(hasWords(view)).toBe(false);
    expect(partsFor(view).map((p) => p.id)).not.toContain("words");
  });

  it("is a page with both partners' parts, only those written, when something is", () => {
    const html = drawFor(h(PrintStage), PARTNER_A, writeWords);
    const page = html.slice(html.indexOf("data-our-words"));
    expect(textOf(html)).toContain("Our words");
    expect(count(html, "data-our-words")).toBe(1);
    expect(page).toContain("Sarah words to John.");
    expect(page).toContain("Sarah words to God.");
    expect(page).toContain("John words to the land.");
    expect(page).toContain('data-words-of="a"');
    expect(page).toContain('data-words-of="b"');
    expect(page).not.toContain(PART_COPY.life.short);
    expect(partsFor(viewFor(demoDocs(), PARTNER_A)).length).toBe(6);
  });

  it("starts the pack with the plant list before the cards and puts Our words after the speech", () => {
    const html = drawFor(h(PrintStage), PARTNER_A, writeWords);
    const at = (s: string) => html.indexOf(s);
    expect(at('aria-labelledby="wp-map-h"')).toBeLessThan(at('aria-labelledby="wp-plants-h"'));
    expect(at('aria-labelledby="wp-plants-h"')).toBeLessThan(at('aria-labelledby="wp-cards-h"'));
    expect(at('aria-labelledby="wp-speech-h"')).toBeLessThan(at("data-our-words"));
    expect(at("data-our-words")).toBeLessThan(at('aria-labelledby="wp-stakes-h"'));
  });

  it("never prints for a household or a guest, even when words are written", () => {
    const docs = demoDocs();
    writeWords(docs);
    for (const actor of [householdActor(), { role: "guest", guestId: "t-g" } as Actor]) {
      const view = viewFor(docs, actor);
      expect(hasWords(view)).toBe(false);
      expect(partsFor(view).map((p) => p.id)).not.toContain("words");
      const html = drawFor(h(PrintStage), actor, writeWords);
      expect(html).not.toContain("data-our-words");
      expect(html).not.toContain("words to");
    }
  });
});

describe("the plant list: the day's inventory", () => {
  const docs = sample();
  const plants = docs.plan.items.filter((i) => ROLE_KIND[i.role] === "plant");

  it("groups the day's plants in stake order, then each later planting by its round", () => {
    const groups = plantList(docs.plan, docs.day, docs.circle.claims);
    expect(groups[0].key).toBe("day");
    const spots = groups[0].rows.map((r) => r.spot ?? 1e6);
    expect(spots).toEqual([...spots].sort((a, b) => a - b));
    const counts = plantCounts(docs.plan);
    expect(groups.filter((g) => g.key === "day").reduce((n, g) => n + g.total, 0)).toBe(counts.day);
    expect(groups.filter((g) => g.key !== "day").reduce((n, g) => n + g.total, 0)).toBe(counts.later);
    expect(groups.flatMap((g) => g.rows).map((r) => r.itemId).sort()).toEqual(plants.map((p) => p.id).sort());
  });

  it("counts who is bringing each plant, never a pending or a released claim, and never an address", () => {
    const d = demoDocs();
    const item = d.plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.when === "day" && i.qty >= 4)!;
    const mk = (id: string, extra: Partial<Claim>): Claim => ({ id, itemId: item.id, guestId: id, name: "Maria", qty: 1, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...extra });
    d.circle.claims = [mk("c1", { qty: 2, name: "Maria maria@example.com" }), mk("c22", { pending: true, qty: 1 }), mk("c333", { releasedAt: "2026-11-10T10:00:00.000Z" })];
    const row = plantList(d.plan, d.day, d.circle.claims).flatMap((g) => g.rows).find((r) => r.itemId === item.id)!;
    expect(row.bringers).toEqual(["Maria"]);
    expect(row.open).toBe(item.qty - 2);
  });

  it("is one page with every plant, its count, its form when set, and who brings it or still open", () => {
    const html = drawFor(h(PrintStage), PARTNER_A, (d) => {
      d.circle.claims = [];
      const first = d.plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.when === "day")!;
      first.size = "bare-root";
    });
    expect(textOf(html)).toContain(PLANT_LIST.title);
    expect(count(html, "data-plant-row=")).toBe(plants.length);
    expect(html).toContain("Bare root");
    expect(count(html, ">Still open<")).toBe(plants.length);
    expect(textOf(html)).toContain("Planted on the day");
    expect(html).not.toContain("@");
  });

  it("says how many are still open after some are claimed", () => {
    const html = drawFor(h(PrintStage), PARTNER_A);
    expect(count(html, "data-plant-row=")).toBe(plants.length);
    expect(textOf(html)).toMatch(/\d+ still open/);
  });

  it("can be switched off like every other page", () => {
    expect(partsFor(viewFor(docs, PARTNER_A)).map((p) => p.id)).toContain("plants");
  });
});

/** a few plants for a land design, by layer and by the older roles */
function landDocs(): Docs {
  const d = demoDocs();
  const mk = (id: string, role: Item["role"], label: string, qty: number, layer?: Layer): Item => ({
    id,
    role,
    label,
    qty,
    ...(layer ? { layer } : {}),
    at: { x: 20 + qty * 3, y: 25 + qty * 2 },
    when: "day",
    gift: { open: false },
    touchedBy: "a",
    touchedAt: "2026-11-01T00:00:00.000Z",
  });
  d.plan.kind = "land";
  d.plan.name = "Hillside homestead";
  d.plan.items = [
    mk("l1", "layer-plant", "Walnut", 2, 1),
    mk("l2", "layer-plant", "Blueberry", 6, 3),
    mk("l3", "layer-plant", "Hazel", 3, 3),
    mk("l4", "layer-plant", "Comfrey", 5, 4),
    mk("l5", "layer-plant", "Watercress", 2, 9),
    mk("o1", "orchard", "Pear", 3),
    mk("o2", "berry", "Currant", 4),
    mk("o3", "family-tree", "Cedar", 1),
    mk("w1", "well", "The spring", 1),
  ];
  d.circle.claims = [];
  return d;
}

describe("the credit line on a land design's print", () => {
  const CREDIT = "Some plant data from Permapeople.org, CC BY-SA 4.0";
  const withPlants = (plantId?: string) => (d: Docs) => {
    const l = landDocs();
    Object.assign(d.plan, l.plan, { items: l.plan.items.map((i, n) => (n === 0 && plantId ? { ...i, plantId, custom: { name: "Pawpaw", crownM: 4, heightM: 6 } } : i)) });
  };

  it("appears under the plant list when a plant came from the open library", () => {
    const html = drawFor(h(PrintStage), PARTNER_A, withPlants("pp-1234"));
    const t = textOf(html);
    expect(t).toContain(CREDIT);
    expect(t.indexOf(CREDIT)).toBeGreaterThan(t.indexOf("26 plants in all"));
  });

  it("is left out when no plant did", () => {
    expect(textOf(drawFor(h(PrintStage), PARTNER_A, withPlants()))).not.toContain("Permapeople");
    expect(textOf(drawFor(h(PrintStage), PARTNER_A, withPlants("pear")))).not.toContain("Permapeople");
  });

  it("is not on a wedding's print pack, which another file owns", () => {
    expect(textOf(drawFor(h(PrintStage), PARTNER_A))).not.toContain(CREDIT);
  });

  it("says nothing of a wedding anywhere on the page", () => {
    const t = textOf(drawFor(h(PrintStage), PARTNER_A, withPlants("pp-1234")));
    expect(t).not.toMatch(/wedding|speech|guest|gift|beloved|bride|groom/i);
  });
});

describe("the print stage for a land design", () => {
  const docs = landDocs();
  const html = drawFor(h(PrintStage), PARTNER_A, (d) => Object.assign(d.plan, docs.plan, { items: docs.plan.items }));
  const text = textOf(html);

  it("shows the name, the map in ink with its key, and the size of the land", () => {
    expect(text).toContain(designTitle(docs.plan));
    expect(text).toContain("Hillside homestead");
    expect(html).toContain("<svg");
    expect(html).toContain('data-ink="true"');
    expect(html).toContain("What the marks on the map mean");
    expect(text).toContain(areaWords(landArea(docs.plan.land)));
  });

  it("lists the plants by layer with counts, using item.layer and the older roles", () => {
    expect(text).toContain("1. Tall tree · 3 plants");
    expect(text).toContain("2. Low tree · 3 plants");
    expect(text).toContain("3. Shrub · 13 plants");
    expect(text).toContain("4. Herb · 5 plants");
    expect(text).toContain("9. Water plant · 2 plants");
    expect(text).not.toContain("5. Ground cover");
    expect(text).toContain("26 plants in all");
    // the well is a place, not a plant
    expect(text).not.toContain("The spring");
    const layers = plantsByLayer(docs.plan);
    expect(layers.map((g) => g.layer)).toEqual([1, 2, 3, 4, 9]);
    expect(layers.find((g) => g.layer === 3)!.rows.map((r) => r.name).sort()).toEqual(["Blueberry", "Currant", "Hazel"]);
  });

  it("has none of the wedding's pages and never says wedding", () => {
    for (const gone of ["The speech", "Stake labels", "Guest cards", "eve checklist", "Who stands where", "Our words", "Fix the stake numbers"]) expect(text).not.toContain(gone);
    expect(html).not.toContain("data-card=");
    expect(html).not.toContain('class="wp-stake"');
    expect(html).not.toContain("wp-eve");
    expect(html.toLowerCase()).not.toContain("wedding");
    expect(html).not.toContain("@");
  });

  it("says plainly when there are no plants yet", () => {
    const empty = drawFor(h(PrintStage), PARTNER_A, (d) => {
      Object.assign(d.plan, docs.plan, { items: [] });
    });
    expect(textOf(empty)).toContain("No plants are on the design yet.");
  });

  it("is called A land design when it has no name", () => {
    expect(designTitle({ ...docs.plan, name: "  " })).toBe("A land design");
  });
});

/* ======================================================================
 * Round 5, lane C2: a planting day. A land design that has called one goes
 * from the gathering, to the naming from the mound or the gate, to everyone
 * planting at once, to thanks. It has no words step, no crowning and no
 * wedding pages, and its print pack is the planting day pack.
 * ====================================================================== */

import { PLANTING_PARTS } from "../../client/src/components/wedding/day/PrintPack";
import { roundFromId, roundLines, seedLineFor } from "../../client/src/components/wedding/day/logic";
import { SEED, ROUNDS, careItems, dayWords } from "../../shared/wedding/dayWords";
import { applyStep } from "../../shared/wedding/apply";

const NOT_A_PLANTING_DAY = /wedding|beloved|\bgod\b|goddess|crown|\bvows?\b|our words/i;
/** what a person reads and hears: the text, and the names a screen reader speaks */
/** the first stretch of words that does not belong to a planting day, so a failure shows where it is */
const found = (html: string) => said(html).match(/.{0,40}(wedding|beloved|\bgod\b|goddess|crown|\bvows?\b|our words).{0,40}/i)?.[0];
const said = (html: string) => {
  const attrs = Array.from(html.matchAll(/ (?:aria-label|alt|title|placeholder)="([^"]*)"/g)).map((m) => m[1]).join(" ");
  return `${html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")} ${attrs}`.replace(/\s+/g, " ");
};

/** the sample, made a land design with a planting day. `tweak` changes it further. */
function landDay(opts: { named?: boolean; tweak?: (d: Docs) => void } = {}): Docs {
  const d = demoDocs();
  d.plan.kind = "land";
  d.plan.plantingDay = true;
  d.plan.name = "Hill Farm";
  if (opts.named === false) for (const s of ["a", "b"] as const) delete d.plan.couple.seats[s].name;
  // the sample names some of its plants with a word of the wedding: this test is about our own words
  for (const i of d.plan.items) i.label = i.label.replace(/wedding\s+/gi, "").replace(/crown/gi, "top");
  d.circle.gatherings = [];
  opts.tweak?.(d);
  return d;
}

function drawLand(el: React.ReactElement, actor: Actor, docs: Docs, path = "/w/test/day"): string {
  swap.ctx = ctxFor(viewFor(docs, actor));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: path } as never, el));
  } finally {
    swap.ctx = null;
  }
}

const HOUSEHOLD: Actor = { role: "household", householdId: "h001", guestId: "t-h1" };
const OPEN_GUEST: Actor = { role: "guest", guestId: "t-open" };

describe("a planting day, for the designer: each phase", () => {
  for (const named of [true, false]) {
    it(`never says wedding, beloved, God, Goddess, crown, vow or our words (${named ? "names given" : "no names"})`, () => {
      const outs: string[] = [];
      for (const phase of ["before", "speech", "words", "planting", "done"] as const) {
        outs.push(drawLand(h(DayStage), PARTNER_A, landDay({ named, tweak: (d) => void (d.day.phase = phase) })));
      }
      outs.push(drawLand(h(DayStage), PARTNER_A, landDay({ named, tweak: (d) => void ((d.day.phase = "speech"), (d.day.at = 3)) })));
      expect(outs.length).toBe(6);
      for (const html of outs) expect(found(html)).toBeUndefined();
    });
  }

  it("sets up the gathering, then the naming from the mound", () => {
    const html = drawLand(h(DayStage), PARTNER_A, landDay());
    const text = textOf(html);
    expect(text).toContain("The planting day");
    expect(text).toContain("begin it from the mound");
    expect(text).toContain("Stand at the mound and say where each plant will go. Then everyone plants at once.");
    expect(text).not.toMatch(/wedding mound/i);
    expect(text).toContain("The naming");
    expect(text).toContain("Begin the naming");
    expect(text).toContain("Who reads");
    expect(text).toContain("take turns naming the plants");
    expect(text).toContain("Paper still works when a phone does not.");
    expect(text).not.toContain("Begin the speech");
    expect(text).not.toContain("Who speaks and who crowns");
  });

  it("begins the naming from the gate when the design has no mound", () => {
    const html = drawLand(h(DayStage), PARTNER_A, landDay({ tweak: (d) => void (d.plan.items = d.plan.items.filter((i) => i.role !== "mound")) }));
    expect(textOf(html)).toContain("begin it from the gate");
    expect(textOf(html)).toContain("Stand at the gate and say where each plant will go.");
  });

  it("reads the naming, and after the last plant goes to the planting, with no words and no crowning", () => {
    const docs = landDay({ tweak: (d) => void (d.day.phase = "speech") });
    const n = speechLines(docs.plan, docs.day, docs.circle.claims).length;
    const mid = textOf(drawLand(h(DayStage), PARTNER_A, docs));
    expect(mid).toContain("The naming");
    expect(mid).toContain("Next plant");
    expect(mid).toContain("reads");
    const last = landDay({ tweak: (d) => void ((d.day.phase = "speech"), (d.day.at = n - 1)) });
    const text = textOf(drawLand(h(DayStage), PARTNER_A, last));
    expect(text).toContain("That is the last one. Then everyone plants.");
    expect(text).toContain("Now we plant");
    expect(text).not.toContain("Now our words");
  });

  it("goes from the naming straight to the planting, and the planting steps back to the naming", () => {
    // a design that is somehow in the words phase shows the planting, never a words screen
    const html = drawLand(h(DayStage), PARTNER_A, landDay({ tweak: (d) => void (d.day.phase = "words") }));
    expect(textOf(html)).toContain("Everyone plants now.");
    expect(textOf(html)).toContain("Go back to the naming");
    expect(textOf(html)).not.toContain("Go back to the words");
    expect(textOf(drawLand(h(DayStage), PARTNER_A, landDay({ tweak: (d) => void (d.day.phase = "planting") })))).toContain("Go back to the naming");
  });

  it("ends with thanks that stand witness to the years ahead", () => {
    const text = textOf(drawLand(h(DayStage), PARTNER_A, landDay({ tweak: (d) => void ((d.day.phase = "done"), allPlanted(d)) })));
    expect(text).toContain("The land is planted");
    expect(text).toContain("The trees will stand witness to the years ahead.");
    expect(text).not.toContain("are the vow");
  });

  it("leaves the wedding's reader exactly as it was", () => {
    const wedding = (phase: Docs["day"]["phase"], at = 0) => drawFor(h(DayStage), PARTNER_A, (d) => void ((d.day.phase = phase), (d.day.at = at), phase === "done" ? allPlanted(d) : undefined));
    expect(textOf(wedding("before"))).toContain("Begin the speech");
    expect(textOf(wedding("before"))).toContain("Who speaks and who crowns");
    expect(textOf(wedding("before"))).toContain("Sarah and John take turns reading the speech. Sarah and John crown each other.");
    const n = speechLines(sample().plan, sample().day, sample().circle.claims).length;
    expect(textOf(wedding("speech", n - 1))).toContain("Now our words");
    expect(textOf(wedding("words"))).toContain("The crowning");
    expect(textOf(wedding("planting"))).toContain("Go back to the words");
    expect(textOf(wedding("done"))).toContain("The trees are the vow.");
  });
});

describe("a planting day, in a guest's hand", () => {
  /** the phase, and which line is being read: line `k` of the walk */
  const guestAt = (phase: Docs["day"]["phase"], at = 0, actor: Actor = HOUSEHOLD, named = true) => drawLand(h(DayStage), actor, landDay({ named, tweak: (d) => void ((d.day.phase = phase), (d.day.at = at), phase === "done" ? allPlanted(d) : undefined) }));

  for (const named of [true, false]) {
    it(`never says wedding, beloved, God, Goddess, crown, vow or our words, for a household and an open guest (${named ? "names given" : "no names"})`, () => {
      const docs = landDay({ named });
      const lines = speechLines(docs.plan, docs.day, docs.circle.claims);
      const mine = docs.circle.claims.find((c) => c.householdId === "h001" && !c.pending && docs.plan.items.find((i) => i.id === c.itemId)?.when === "day")!;
      const turn = lines.findIndex((l) => l.claimIds.includes(mine.id));
      expect(turn).toBeGreaterThanOrEqual(0);
      const outs: string[] = [];
      for (const actor of [HOUSEHOLD, OPEN_GUEST]) {
        for (const phase of ["before", "words", "planting", "done"] as const) outs.push(guestAt(phase, 0, actor, named));
        outs.push(guestAt("speech", turn, actor, named), guestAt("speech", turn === 0 ? 1 : 0, actor, named));
      }
      expect(outs.length).toBe(12);
      for (const html of outs) expect(found(html)).toBeUndefined();
    });
  }

  it("tells a household its gifts and when its turn will come", () => {
    const text = textOf(guestAt("before"));
    expect(text).toContain("The planting day");
    expect(text).toContain("What you are bringing");
    expect(text).toContain("On the day, this page will tell you when it is your turn.");
    expect(text).toContain("Paper still works when a phone does not.");
    expect(text).not.toContain("On the morning");
    expect(textOf(guestAt("before", 0, OPEN_GUEST))).toContain("You are not bringing anything yet.");
    const unset = landDay({ tweak: (d) => void (delete d.day.date, delete d.day.time) });
    expect(textOf(drawLand(h(DayStage), HOUSEHOLD, unset))).toContain("The day has not been set yet.");
  });

  it("turns gold on a household's turn, with where to walk, and calm otherwise", () => {
    const docs = landDay();
    const lines = speechLines(docs.plan, docs.day, docs.circle.claims);
    const mine = docs.circle.claims.find((c) => c.householdId === "h001" && !c.pending && docs.plan.items.find((i) => i.id === c.itemId)?.when === "day")!;
    const turn = lines.findIndex((l) => l.claimIds.includes(mine.id));
    const gold = guestAt("speech", turn);
    expect(gold).toContain('aria-label="Your turn"');
    expect(textOf(gold)).toContain("Your turn, Anders");
    expect(textOf(gold)).toContain(`Walk to spot ${lines[turn].spot}`);
    expect(textOf(gold)).toContain("I am on my spot");
    expect(textOf(gold)).toContain("Hill Farm");
    // the line said before it is shown without a speaker
    if (turn > 0) expect(textOf(guestAt("speech", turn))).toContain("Just now:");
    const calm = guestAt("speech", turn === 0 ? 1 : 0);
    expect(textOf(calm)).toContain("The naming has begun");
    expect(calm).not.toContain('aria-label="Your turn"');
    expect(textOf(guestAt("speech", 0, OPEN_GUEST))).toContain("The naming has begun");
  });

  it("goes to the planting after the naming, and ends with thanks", () => {
    expect(textOf(guestAt("words"))).toContain("Everyone plants now.");
    expect(textOf(guestAt("planting"))).toContain("It is in the ground");
    expect(textOf(guestAt("done"))).toContain("The land is planted");
    expect(textOf(guestAt("done"))).toContain("The trees will stand witness to the years ahead.");
  });
});

describe("the seed held between the lips, on the day", () => {
  /** the household's claimed plants get a seed, a bare root and a pot */
  function seededDay(phase: Docs["day"]["phase"]) {
    return landDay({
      tweak: (d) => {
        d.day.phase = phase;
        const mine = d.circle.claims.filter((c) => c.householdId === "h001" && !c.pending).map((c) => d.plan.items.find((i) => i.id === c.itemId)!).filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "day");
        mine.forEach((i, k) => void (i.size = (["seed", "bare-root", "potted"] as const)[k % 3]));
      },
    });
  }
  it("is in the planting step of the day for a seed and a bare root plant, and not for a plant in a pot", () => {
    const docs = seededDay("planting");
    const mine = docs.circle.claims.filter((c) => c.householdId === "h001" && !c.pending).map((c) => docs.plan.items.find((i) => i.id === c.itemId)!).filter((i) => ROLE_KIND[i.role] === "plant" && i.when === "day");
    const kinds = mine.map((i) => i.size);
    const html = drawLand(h(DayStage), HOUSEHOLD, docs);
    const seeds = kinds.filter((s) => s === "seed" || s === "bare-root").length;
    expect(seeds).toBeGreaterThan(0);
    expect((html.match(/data-seed-line=/g) ?? []).length).toBe(seeds);
    expect(textOf(html)).toContain("between the lips");
    expect(textOf(html)).toContain("Book 1, What she said about the dachniks");
    // the same line sits on the card before the day
    const before = drawLand(h(DayStage), HOUSEHOLD, seededDay("before"));
    expect((before.match(/data-seed-line=/g) ?? []).length).toBe(seeds);
    expect(said(html)).not.toMatch(/\b(heal|heals|healing|cure|cures|medicine|prevent|prevents)\b/i);
  });
});

describe("the planting day pack", () => {
  it("has the map, the plant list, guest cards, stake labels and the layers, and nothing of the wedding", () => {
    expect(PLANTING_PARTS.map((p) => p.id)).toEqual(["map", "plants", "layers", "cards", "stakes"]);
    const docs = landDay();
    expect(partsFor(viewFor(docs, PARTNER_A)).map((p) => p.id)).toEqual(["map", "plants", "layers", "cards", "stakes"]);
    const html = drawLand(h(PrintStage), PARTNER_A, docs, "/w/test/print");
    const text = textOf(html);
    expect(text).toContain("The planting day map");
    expect(text).toContain(PLANT_LIST.title);
    expect(text).toContain("Cards for each person");
    expect(text).toContain("Stake labels");
    expect(text).toContain("The plants, by layer");
    expect(text).toContain("Hill Farm");
    expect(text).toContain("the map, the plant list, a card for each person bringing a plant and a label for each stake");
    for (const gone of ["The speech", "The crowning", "After the last plant", "Our words", "The eve checklist", "The wedding day map", "did not create this Space of Love alone"]) expect(text).not.toContain(gone);
    expect(html).not.toContain("wp-eve");
    expect(html).not.toContain("wp-words");
    expect(found(html)).toBeUndefined();
    expect(html).not.toContain("@");
    expect(html).toContain('class="wp-card"');
    expect(html).toContain('class="wp-stake"');
  });

  it("is not the design's own print when no planting day has been called", () => {
    const docs = landDay({ tweak: (d) => void delete d.plan.plantingDay });
    const text = textOf(drawLand(h(PrintStage), PARTNER_A, docs, "/w/test/print"));
    expect(text).not.toContain("Cards for each person");
    expect(text).toContain("The plants, by layer");
    expect(partsFor(viewFor(docs, PARTNER_A)).length).toBe(5);
  });

  it("leaves the wedding's pack as it was", () => {
    const html = drawFor(h(PrintStage), PARTNER_A);
    expect(textOf(html)).toContain("The wedding day map");
    expect(textOf(html)).toContain("The speech");
    expect(textOf(html)).toContain("The eve checklist");
    expect(textOf(html)).not.toContain("The planting day map");
  });

  it("puts the books' seed line on the card of a seed or a bare root plant only", () => {
    const docs = landDay({
      tweak: (d) => {
        const mine = d.circle.claims.filter((c) => !c.pending && d.plan.items.find((i) => i.id === c.itemId)?.when === "day" && ROLE_KIND[d.plan.items.find((i) => i.id === c.itemId)!.role] === "plant");
        const items = Array.from(new Set(mine.map((c) => c.itemId))).map((id) => d.plan.items.find((i) => i.id === id)!);
        items.forEach((i, k) => void (i.size = (["seed", "bare-root", "potted", "cutting"] as const)[k % 4]));
      },
    });
    const cards = guestCards(docs.plan, docs.day, docs.circle.claims);
    const sized = new Map(docs.plan.items.map((i) => [i.id, i.size]));
    const seeded = cards.filter((c) => sized.get(c.itemId) === "seed" || sized.get(c.itemId) === "bare-root");
    expect(seeded.length).toBeGreaterThan(1);
    for (const c of cards) {
      if (sized.get(c.itemId) === "seed") expect(c.seed).toBe(SEED.cardSeed);
      else if (sized.get(c.itemId) === "bare-root") expect(c.seed).toBe(SEED.cardRoot);
      else if (sized.get(c.itemId) === "potted" || sized.get(c.itemId) === "cutting") expect(c.seed).toBe("");
    }
    const html = drawLand(h(PrintStage), PARTNER_A, docs, "/w/test/print");
    expect(count(html, "data-card-seed")).toBe(seeded.length);
    expect(textOf(html)).toContain("Books 1, 2 and 4");
    expect(textOf(html)).toContain("between the lips");
    // the same line sits on a wedding's card
    const wedding = drawFor(h(PrintStage), PARTNER_A, (d) => {
      const first = d.circle.claims.find((c) => d.plan.items.find((i) => i.id === c.itemId && i.when === "day" && ROLE_KIND[i.role] === "plant"));
      d.plan.items.find((i) => i.id === first!.itemId)!.size = "seed";
    });
    expect(count(wedding, "data-card-seed")).toBeGreaterThan(0);
    expect(seedLineFor({ role: "orchard", size: "potted" })).toBe("");
    expect(seedLineFor({ role: "pond", size: "seed" })).toBe("");
  });

  it("keeps gifts of care out of the cards and the stakes, since they are for another time", () => {
    const docs = landDay();
    let n = 0;
    const done = applyStep(docs, { step: "item.addMany", items: careItems("2027-05-01", ["meals", "chores", "company"]) }, { role: "partner", seat: "a", guestId: "p" }, { now: "2026-11-25T10:00:00.000Z", id: () => `cr${String(++n).padStart(4, "0")}` });
    const meal = done.docs.plan.items.find((i) => i.label === "A meal for the house")!;
    done.docs.circle.claims.push({ id: "cc9901", itemId: meal.id, guestId: "g9", name: "Ines", qty: 1, createdAt: "2026-11-26T10:00:00.000Z" });
    expect(guestCards(done.docs.plan, done.docs.day, done.docs.circle.claims).some((c) => c.itemId === meal.id)).toBe(false);
    const html = drawLand(h(PrintStage), PARTNER_A, done.docs, "/w/test/print");
    expect(html).not.toContain("A meal for the house");
  });
});

describe("the day for a later round", () => {
  const withRound = (d: Docs) => {
    const own = d.plan.items.filter((i) => ROLE_KIND[i.role] === "plant" && i.at && i.qty === 1).slice(0, 3);
    own.forEach((i) => {
      i.when = "later";
      i.round = "The second spring";
      i.gift.open = true;
    });
    // the household brings the first of them, for that round
    d.circle.claims.push({ id: "cc9902", itemId: own[0].id, householdId: "h001", guestId: "g1", name: "Anders Lindqvist", qty: 1, createdAt: "2026-12-01T10:00:00.000Z" });
    return own;
  };

  it("numbers a round's plants on its own, from 1, in the walk order", () => {
    const docs = landDay();
    const own = withRound(docs);
    const { lines, items } = roundLines(docs.plan, docs.day, docs.circle.claims, "The second spring");
    expect(items.map((i) => i.id).sort()).toEqual(own.map((i) => i.id).sort());
    expect(lines.map((l) => l.spot)).toEqual(lines.map((_, k) => k + 1));
    expect(lines.length).toBe(own.length);
    expect(lines[0].text).toMatch(/^Here will grow /);
    expect(lines.flatMap((l) => l.bringers)).toContain("Anders Lindqvist");
    expect(roundLines(docs.plan, docs.day, docs.circle.claims, "A round nobody named").lines).toEqual([]);
    // the day's own lines are untouched by it
    expect(speechLines(docs.plan, docs.day, docs.circle.claims).some((l) => own.some((i) => i.id === l.itemId))).toBe(false);
  });

  it("finds a round by the last part of the address", () => {
    const docs = landDay();
    withRound(docs);
    const names = [...new Set(docs.plan.items.filter((i) => i.when === "later" && ROLE_KIND[i.role] === "plant").map((i) => i.round?.trim() || "A later season"))];
    expect(roundFromId(docs.plan.items, "r1")).toBe(names[0]);
    expect(roundFromId(docs.plan.items, `r${names.length}`)).toBe(names[names.length - 1]);
    expect(roundFromId(docs.plan.items, `r${names.length + 1}`)).toBeUndefined();
    expect(roundFromId(docs.plan.items, "r0")).toBeUndefined();
    expect(roundFromId(docs.plan.items, "new")).toBeUndefined();
    expect(roundFromId(docs.plan.items, undefined)).toBeUndefined();
  });

  it("reads a round on the designer's phone, with its own numbers and a way back to the day", () => {
    const docs = landDay();
    withRound(docs);
    const names = [...new Set(docs.plan.items.filter((i) => i.when === "later" && ROLE_KIND[i.role] === "plant").map((i) => i.round?.trim() || "A later season"))];
    const k = names.indexOf("The second spring") + 1;
    const html = drawLand(h(DayStage), PARTNER_A, docs, `/w/test/day/r${k}`);
    const { lines } = roundLines(docs.plan, docs.day, docs.circle.claims, "The second spring");
    expect(html).toContain('aria-label="The naming: The second spring"');
    expect(textOf(html)).toContain(lines[0].text);
    expect(textOf(html)).toContain("Spot 1");
    expect(textOf(html)).toContain(`1 of ${lines.length}`);
    expect(textOf(html)).toContain(ROUNDS.back);
    expect(found(html)).toBeUndefined();
    // an address for a round that is not there shows the day itself
    expect(textOf(drawLand(h(DayStage), PARTNER_A, docs, "/w/test/day/r99"))).toContain("Begin the naming");
  });

  it("offers each later round after the day is done, and tells a household its own plants for it", () => {
    const docs = landDay({ tweak: (d) => void ((d.day.phase = "done"), allPlanted(d)) });
    withRound(docs);
    const partner = textOf(drawLand(h(DayStage), PARTNER_A, docs));
    expect(partner).toContain("The next planting days");
    expect(partner).toContain("The second spring");
    expect(partner).toContain("Read this round");
    const hh = drawLand(h(DayStage), HOUSEHOLD, docs);
    expect(hh).toContain("data-later-rounds");
    expect(textOf(hh)).toContain(ROUNDS.guestHeading);
    expect(textOf(hh)).toContain("The second spring");
    expect(textOf(hh)).toContain("It is in the ground");
    expect(textOf(hh)).toContain("Spot 1");
    expect(found(hh)).toBeUndefined();
    // a guest who brings nothing for a later round sees nothing about one
    expect(drawLand(h(DayStage), OPEN_GUEST, docs)).not.toContain("data-later-rounds");
    // a wedding shows the later plants only once its day is done
    const wedding = (phase: Docs["day"]["phase"]) =>
      drawFor(h(DayStage), householdActor(), (d) => {
        d.day.phase = phase;
        const mine = d.circle.claims.find((c) => c.householdId === d.circle.households[0].id)!;
        const it = d.plan.items.find((i) => i.id === mine.itemId)!;
        it.when = "later";
        it.round = "First anniversary";
      });
    expect(wedding("before")).not.toContain("data-later-rounds");
    expect(wedding("done")).toContain("data-later-rounds");
  });

  it("words every round string for a planting day and a wedding the same way", () => {
    expect(ROUNDS.title).toBe("The next planting days");
    expect(dayWords(demoDocs().plan).reader.backTo).toBe("words");
    expect(dayWords(landDay().plan).reader.backTo).toBe("speech");
  });
});

/* ======================================================================
 * The keepsake book: made from everyone's contributions, and never from
 * anything private. Each section is in the book only when it is ticked and
 * there is something to show.
 * ====================================================================== */

import KeepsakeBook from "../../client/src/components/wedding/day/KeepsakeBook";
import { keepsakeData, keepsakeOn, keepsakeSections, photosNeeded, type KeepsakeId } from "../../client/src/components/wedding/day/KeepsakeParts";

const PHOTO_A = { id: "photoAAAAAAAAAAAA", w: 1200, h: 900 };
const PHOTO_B = { id: "photoBBBBBBBBBBBB", w: 800, h: 1200 };
const PHOTO_C = { id: "photoCCCCCCCCCCCC", w: 1000, h: 1000 };
const PRIVATE_PHOTO = { id: "photoPRIVATE0000", w: 900, h: 600 };

/** the sample with journal photos, a private note with a photo, kin, emails and a few typed addresses */
function keepsakeDocs(tweak?: (d: Docs) => void): Docs {
  const d = demoDocs();
  d.after.journal.push(
    { id: "j101", itemId: "i010", name: "Anders Lindqvist", by: "guest", guestId: "g001", text: "Tall now, and full of buds.", createdAt: "2027-04-02T10:00:00.000Z", photo: PHOTO_A },
    { id: "j102", name: "Sarah", by: "partner", seat: "a", text: "The whole meadow from the gate.", createdAt: "2027-04-03T10:00:00.000Z", photo: PHOTO_B },
    { id: "j103", itemId: "i012", name: "Rosa Marchetti", by: "guest", guestId: "g002", text: "Write to me at rosa@example.com or call 555 123 4567.", createdAt: "2027-04-04T10:00:00.000Z", photo: PHOTO_C },
    { id: "j104", name: "John", by: "partner", seat: "b", text: "SECRETNOTE just for us.", createdAt: "2027-04-05T10:00:00.000Z", private: true, photo: PRIVATE_PHOTO },
    { id: "j105", name: "Sarah", by: "partner", seat: "a", text: "SECRETTEXT only for us two.", createdAt: "2027-04-06T10:00:00.000Z", private: true },
  );
  d.after.kin = [{ id: "k1", name: "KINNAME Ancestor", note: "KINNOTE" }];
  d.priv.emails = { a: "sarah@secret.example", b: "john@secret.example" };
  d.priv.guestEmails = { c001: "anders@secret.example" };
  d.priv.addons = { ...d.priv.addons, "first-night": true, remembrance: true };
  d.circle.songs.push({ id: "so09", title: "Song with a link", url: "https://example.com/linked-song" });
  tweak?.(d);
  return d;
}

const bookView = (docs: Docs, actor: Actor = PARTNER_A) => viewFor(docs, actor);
const bookHtml = (docs: Docs, choice: Partial<Record<KeepsakeId, boolean>> = {}, actor: Actor = PARTNER_A) => {
  const view = bookView(docs, actor);
  swap.ctx = ctxFor(view);
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/print" } as never, h(KeepsakeBook, { view, on: keepsakeOn(view, choice) })));
  } finally {
    swap.ctx = null;
  }
};
const partsIn = (html: string) => Array.from(html.matchAll(/data-keepsake-part="([a-z]+)"/g)).map((m) => m[1]);
const ALL_ON = Object.fromEntries((["cover", "map", "met", "households", "brought", "rhymes", "songs", "journal", "words", "closing"] as KeepsakeId[]).map((id) => [id, true])) as Record<KeepsakeId, boolean>;

describe("the keepsake book: what is offered", () => {
  it("offers every section the sample has something for, and Our words only when words are written", () => {
    const none = keepsakeSections(bookView(keepsakeDocs())).map((s) => s.id);
    expect(none).toEqual(["cover", "map", "met", "households", "brought", "rhymes", "songs", "journal", "closing"]);
    const withWords = keepsakeDocs((d) => void (d.plan.couple.seats.a.vows = { you: "I will stay." }));
    const all = keepsakeSections(bookView(withWords));
    expect(all.map((s) => s.id)).toContain("words");
    // the partners tick them in: off at first
    expect(all.find((s) => s.id === "words")!.defaultOn).toBe(false);
    expect(all.filter((s) => s.id !== "words" && s.id !== "met").every((s) => s.defaultOn)).toBe(true);
    expect(all.find((s) => s.id === "met")!.defaultOn).toBe(false);
  });

  it("leaves out a section with nothing in it", () => {
    const bare = keepsakeDocs((d) => {
      d.circle.households = [];
      d.circle.claims = [];
      d.circle.rhymes = [];
      d.circle.songs = [];
      d.after.journal = [];
      delete d.plan.couple.howWeMet;
    });
    expect(keepsakeSections(bookView(bare)).map((s) => s.id)).toEqual(["cover", "map", "closing"]);
  });

  it("gives a household, a guest and an elder no book at all", () => {
    for (const a of [HOUSEHOLD, OPEN_GUEST, { role: "elder", guestId: "t-e" } as Actor]) expect(keepsakeSections(bookView(keepsakeDocs(), a))).toEqual([]);
  });

  it("never offers how we met to a land design", () => {
    const land = landDay({ tweak: (d) => void (d.plan.couple.howWeMet = "We met at a gate.") });
    expect(keepsakeSections(bookView(land)).map((s) => s.id)).not.toContain("met");
    expect(keepsakeData(bookView(land)).met).toBe("");
  });
});

describe("the keepsake book: only what is ticked", () => {
  it("holds each section when it is on, and only that", () => {
    const docs = keepsakeDocs((d) => void (d.plan.couple.seats.a.vows = { you: "OURWORDSTEXT" }));
    const html = bookHtml(docs, { met: true });
    expect(partsIn(html)).toEqual(["cover", "map", "met", "households", "brought", "rhymes", "songs", "journal", "photos", "photos", "closing"]);
    expect(html).not.toContain("OURWORDSTEXT");
    for (const id of ["cover", "map", "met", "households", "brought", "rhymes", "songs", "journal", "closing"] as KeepsakeId[]) {
      const off = partsIn(bookHtml(docs, { met: id !== "met", [id]: false }));
      expect(off).toEqual(partsIn(html).filter((p) => p !== id && !(id === "journal" && p === "photos")));
    }
    // the journal switch takes its photo pages with it
    expect(partsIn(bookHtml(docs, { journal: false }))).not.toContain("photos");
    // our words come in only when they are ticked
    expect(partsIn(bookHtml(docs, { words: true }))).toContain("words");
    expect(bookHtml(docs, { words: true })).toContain("OURWORDSTEXT");
  });

  it("puts the cover, the map and the story in the right words", () => {
    const text = textOf(bookHtml(keepsakeDocs(), { met: true }));
    expect(text).toContain("Sarah and John, Space of Love design");
    expect(text).toContain("Saturday, March 13, 2027");
    expect(text).toContain("The south meadow, Hollis farm");
    expect(text).toContain("We met at a seed swap");
    expect(text).toContain("The Lindqvist family");
    expect(text).toContain("Their old apple tree by the gate");
    expect(text).toContain("The Rowan Song");
    expect(text).toContain("Thank you");
  });

  it("groups who brought which plant under each household", () => {
    const data = keepsakeData(bookView(keepsakeDocs()));
    const hh = data.brought.find((g) => g.title === "The Lindqvist family")!;
    expect(hh.rows).toEqual([{ name: "Anders Lindqvist", what: "the apple by the garden" }]);
    // a gift that is not a plant (the feast, the music) is not a plant someone brought
    expect(data.brought.flatMap((g) => g.rows.map((r) => r.what))).not.toContain("the wedding feast");
    // a gift waiting for the couple's yes is not in
    expect(data.brought.flatMap((g) => g.rows.map((r) => r.name))).not.toContain("Fiona Fraser");
  });

  it("sets the photographs two to a page, with their note and name", () => {
    const html = bookHtml(keepsakeDocs());
    expect(count(html, 'data-keepsake-part="photos"')).toBe(2);
    expect(count(html, "data-keepsake-photo=")).toBe(3);
    const pages = html.split('data-keepsake-part="photos"');
    expect(pages[1]).toContain("Tall now, and full of buds.");
    expect(pages[1]).toContain("Anders Lindqvist");
    expect(pages[1]).toContain("The whole meadow from the gate.");
    // the first page holds two, the second the third
    expect(count(pages[1], "<figure")).toBe(2);
    expect(count(pages[2], "<figure")).toBe(1);
  });

  it("waits for exactly the photos it will print", () => {
    const view = bookView(keepsakeDocs());
    expect(photosNeeded(view, keepsakeOn(view, {}))).toBe(3);
    expect(photosNeeded(view, keepsakeOn(view, { journal: false }))).toBe(0);
  });
});

describe("the keepsake book: nothing private, no email", () => {
  const docs = keepsakeDocs((d) => void (d.plan.couple.seats.b.vows = { god: "VOWSECRET" }));
  const html = bookHtml(docs, ALL_ON);

  it("leaves out private notes, with their photos, kin and the optional teachings", () => {
    expect(html).not.toContain("SECRETNOTE");
    expect(html).not.toContain("SECRETTEXT");
    expect(html).not.toContain(PRIVATE_PHOTO.id);
    expect(html).not.toContain("KINNAME");
    expect(html).not.toContain("KINNOTE");
    expect(textOf(html).toLowerCase()).not.toContain("first night");
    expect(textOf(html).toLowerCase()).not.toContain("remembrance");
    expect(keepsakeData(bookView(docs)).photos.map((p) => p.photo!.id)).not.toContain(PRIVATE_PHOTO.id);
  });

  it("never prints an email address or a phone number, even typed into a note", () => {
    expect(html).not.toContain("@");
    expect(html).not.toContain("example.com");
    expect(html).not.toContain("555 123");
    expect(html).not.toContain("linked-song");
    expect(html).toContain("Write to me at or call");
  });

  it("holds Our words only when they are ticked in", () => {
    expect(html).toContain("VOWSECRET");
    expect(bookHtml(docs, { ...ALL_ON, words: false })).not.toContain("VOWSECRET");
    expect(bookHtml(docs)).not.toContain("VOWSECRET");
  });

  it("skips a hidden rhyme", () => {
    const hid = keepsakeDocs((d) => void (d.circle.rhymes[0].hidden = true));
    const shown = keepsakeData(bookView(hid)).rhymes.map((r) => r.id);
    expect(shown).not.toContain(hid.circle.rhymes[0].id);
  });
});

describe("the keepsake book: the print stage", () => {
  it("offers the book to the partners as a part of its own, unticked", () => {
    const html = drawFor(h(PrintStage), PARTNER_A, () => undefined);
    expect(html).toContain("The keepsake book");
    expect(html).not.toContain("data-keepsake-options");
    expect(html).not.toContain("data-keepsake>");
  });

  it("is never offered to a household", () => {
    expect(drawFor(h(PrintStage), HOUSEHOLD, () => undefined)).not.toContain("The keepsake book");
  });

  it("is offered on a land design with a planting day, worded for it", () => {
    const html = drawLand(h(PrintStage), PARTNER_A, landDay(), "/w/test/print");
    expect(html).toContain("The keepsake book");
    expect(textOf(html)).toContain("A book of the planting day");
  });
});

describe("the keepsake book: a land design never says wedding", () => {
  const land = landDay({
    tweak: (d) => {
      d.after.journal.push({ id: "j201", itemId: "i010", name: "Anders Lindqvist", by: "guest", guestId: "g001", text: "Tall now.", createdAt: "2027-04-02T10:00:00.000Z", photo: PHOTO_A });
      d.plan.couple.seats.a.vows = { you: "A private promise" };
    },
  });
  it("is worded as a planting day, with the design's own name", () => {
    const view = bookView(land);
    const html = bookHtml(land, { words: true });
    expect(textOf(html)).toContain("Hill Farm");
    expect(textOf(html)).toContain("The planting day");
    expect(textOf(html).replace(/A private promise/g, "")).not.toMatch(/wedding|bride|groom|husband|wife/i);
    expect(partsIn(html)).not.toContain("met");
    expect(keepsakeData(view).land).toBe(true);
  });
});

describe("places are not plants", () => {
  const docs = sample();
  it("names a house as a place that will stand, and counts plants and places apart", () => {
    const lines = lineList(docs);
    const byId = new Map(docs.plan.items.map((i) => [i.id, i]));
    const places = lines.filter((l) => ROLE_KIND[byId.get(l.itemId)!.role] === "place");
    expect(places.length).toBeGreaterThan(0);
    for (const l of places) {
      expect(l.text).toMatch(/^Here will (stand|be) /);
      expect(l.text).not.toMatch(/^Here, /);
    }
    for (const l of lines.filter((x) => !places.includes(x))) expect(l.text).toMatch(/^Here will grow /);
    const c = lineCounts(lines, docs.plan);
    expect(c.places).toBe(places.length);
    expect(c.plants + c.places).toBe(lines.length);
    expect(countWords({ plants: 40, places: 16 })).toBe("40 plants and 16 places");
    expect(countWords({ plants: 1, places: 0 })).toBe("1 plant");
  });
  it("does not offer a house to be ticked as planted, and asks before closing a day with nothing planted", () => {
    const text = textOf(drawFor(h(DayStage), PARTNER_A, (d) => void (d.day.phase = "planting")));
    expect(text).toContain("Places to raise or build");
    expect(text).toContain("The land is planted");
    const closed = textOf(drawFor(h(DayStage), PARTNER_A, (d) => void ((d.day.phase = "done"), (d.day.planted = []))));
    expect(closed).toContain("is closed");
    expect(closed).toContain("0 of");
    expect(closed).not.toContain("The land is planted");
  });
});

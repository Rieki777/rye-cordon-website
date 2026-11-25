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
import { claimsToArrive, clockTime, guestCards, isMyTurn, longDate, minutesLeft, moveLine, plantList, plantsByLayer, printName, scrub, seasonOf, speakerFor, stretchText, whenText } from "../../client/src/components/wedding/day/logic";
import { SampleProvider, type SampleAs } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import { areaWords, landArea } from "../../shared/wedding/geometry";
import { plantCounts, speechLines, spotNumbers } from "../../shared/wedding/land";
import { designTitle } from "../../shared/wedding/terms";
import { ROLE_KIND, type Actor, type Claim, type Docs, type Item, type Layer, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { PART_COPY, PLANT_LIST } from "../../shared/wedding/wordsCopy";

// store.tsx (the lead's file) has no JSX pragma, so give it the classic global when run under vitest
(globalThis as unknown as { React: typeof React }).React = React;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const sample = () => demoDocs();
const lineList = (docs: Docs) => speechLines(docs.plan, docs.day, docs.circle.claims);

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
    expect(html).toContain("Phones are a help at dawn");
  });

  it("shows the couple the setup with the speech, the planting note and the big button", () => {
    const html = draw(h(DayStage));
    expect(html).toContain("Begin the speech");
    expect(html).toContain("Fix the stake numbers");
    expect(html).toContain("Back to the walking order");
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

/*
 * The wedding day and the print pack: the pure rules (who reads which line,
 * whose turn it is, minutes left, how a date reads, which cards print) and a
 * render of each screen in the sample wedding.
 */

import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import DayStage from "../../client/src/components/wedding/day/DayStage";
import PrintStage from "../../client/src/components/wedding/day/PrintStage";
import { claimsToArrive, clockTime, guestCards, isMyTurn, longDate, minutesLeft, moveLine, printName, scrub, seasonOf, speakerFor, stretchText, whenText } from "../../client/src/components/wedding/day/logic";
import { SampleProvider, type SampleAs } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import { speechLines, spotNumbers } from "../../shared/wedding/land";
import type { Claim, Docs } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";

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

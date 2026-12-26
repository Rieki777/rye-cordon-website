/*
 * "Our words": the words of the day in their order, as the books tell the
 * rite (shared/wedding/rite.ts, tested in rite.test.ts), each partner's own
 * lines theirs to say another way, and under them four parts for whoever
 * wants to say more: every one optional, open where something is written and
 * closed where nothing is. It shows the beloved's words read only,
 * and never reaches a household, a guest or an elder.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { WORDS_PANEL } from "../../shared/wedding/canon";
import { demoDocs } from "../../shared/wedding/demo";
import { riteLines } from "../../shared/wedding/rite";
import { other } from "../../shared/wedding/terms";
import { LIMITS, VOW_PARTS, type Actor, type Docs, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { MORE, PART_COPY, RITE_PAGE, partPrompt, starterFor } from "../../shared/wedding/wordsCopy";

// store.tsx is written for the browser build's JSX setting, so give the server a React to find
(globalThis as { React?: unknown }).React = React;

// a stand-in for the store, so a test can hand a stage any view it likes
const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()) };
});

import WordsStage from "../../client/src/components/wedding/words/WordsStage";

const A: Actor = { role: "partner", seat: "a", guestId: "t-a" };
const B: Actor = { role: "partner", seat: "b", guestId: "t-b" };
const HOUSEHOLD: Actor = { role: "household", householdId: "h003", guestId: "t-h" };
const GUEST: Actor = { role: "guest", guestId: "t-g" };
const ELDER: Actor = { role: "elder", guestId: "t-e" };

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test", ground: null, setGround: async () => false };
}

function render(actor: Actor, tweak?: (d: Docs) => void): string {
  const docs = demoDocs();
  tweak?.(docs);
  swap.ctx = ctxFor(viewFor(docs, actor));
  try {
    return renderToStaticMarkup(h(Router, { ssrPath: "/w/test/words" } as never, h(WordsStage) as ReactElement));
  } finally {
    swap.ctx = null;
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("the Our words stage, for a partner", () => {
  const html = render(A);
  const text = html.replace(/<!--[\s\S]*?-->/g, "");

  it("holds every line of the rite ready, in the order of the day, before anything a couple may add", () => {
    let at = 0;
    for (const l of riteLines(demoDocs().plan)) {
      const next = html.indexOf(`data-line="${l.id}"`, at);
      expect(next, l.id).toBeGreaterThan(at);
      expect(text).toContain(esc(l.text));
      at = next;
    }
    expect(html.indexOf('id="wrt-more-h"')).toBeGreaterThan(at);
    // nothing to fill in: a couple who changes nothing has a whole rite
    expect(html).not.toContain("<textarea");
  });

  it("offers a way of their own beside each of their own lines, and beside no one else's", () => {
    for (const [actor, seat] of [[A, "a"], [B, "b"]] as const) {
      const mine = riteLines(demoDocs().plan).filter((l) => l.by === seat);
      const page = render(actor).replace(/<!--[\s\S]*?-->/g, "");
      expect(count(page, RITE_PAGE.mine)).toBe(mine.length);
      expect(count(page, 'class="wrt-say is-mine"')).toBe(mine.length);
      for (const l of mine) expect(page).toContain(`${RITE_PAGE.mine}<span class="sr-only">: ${esc(l.text)}</span>`);
    }
  });

  it("shows a line they said their way in place of the given one, to both", () => {
    for (const actor of [A, B]) {
      const page = render(actor, (d) => void (d.plan.couple.seats.a.rite = { lines: { see: "I see the pond." } }));
      expect(page).toContain("I see the pond.");
      expect(page).not.toContain("Yes. I see it.");
    }
  });

  it("lets the one who crowns add something, and tells the other only that there is a surprise", () => {
    const adds = (d: Docs) => void (d.plan.couple.seats.a.rite = { adds: "A plum by the well." });
    expect(html).toContain(RITE_PAGE.addOpen);
    expect(render(B)).not.toContain(RITE_PAGE.addOpen);
    expect(render(A, adds)).toContain("A plum by the well.");
    const theirs = render(B, adds);
    expect(theirs).not.toContain("A plum by the well.");
    expect(theirs).toContain(esc(RITE_PAGE.addTheirs("Sarah")));
  });

  it("keeps a surprise in sight of the one who wrote it when the crown changes hands", () => {
    const page = render(A, (d) => {
      d.plan.couple.seats.a.rite = { adds: "A plum by the well." };
      d.plan.settings.crowning = "b";
    });
    expect(page).toContain("data-surprise-waits");
    expect(page).toContain("A plum by the well.");
  });

  it("names the ones who ask once they are named, and each partner names only their own", () => {
    expect(count(text, RITE_PAGE.unnamed)).toBe(2);
    expect(count(text, RITE_PAGE.nameAsker)).toBe(1);
    const named = render(A, (d) => {
      d.plan.couple.seats.a.rite = { asks: "Grandma Rosa" };
      d.plan.couple.seats.b.rite = { asks: "Papa" };
    });
    expect(named).toContain("Grandma Rosa asks you");
    expect(named).toContain("Papa asks John");
    expect(count(named, RITE_PAGE.changeAsker)).toBe(1);
  });

  it("says what is true of the books near the top, in nobody's name", () => {
    expect(html).toContain(esc(RITE_PAGE.books));
    expect(html.indexOf(esc(RITE_PAGE.books))).toBeLessThan(html.indexOf('id="wrt-h"'));
    expect(text).not.toMatch(/no vows|the planting is the vow|trees are the (vow|witness)|A note from Rye/i);
  });

  it("has the four parts under the rite, each a single line until something is written in it", () => {
    for (const p of VOW_PARTS) expect(html).toContain(esc(PART_COPY[p].title));
    expect(count(text, MORE.write)).toBe(4);
    const some = render(A, (d) => void (d.plan.couple.seats.a.vows = { land: "Bread, and bees.", life: "   " }));
    expect(count(some, "<textarea")).toBe(1);
    expect(some).toContain("Bread, and bees.</textarea>");
    expect(count(some, `maxLength="${LIMITS.words}"`) + count(some, `maxlength="${LIMITS.words}"`)).toBe(1);
    // words of their own need no line to begin from
    expect(some).not.toContain("data-starter");
  });

  it("asks each question kindly, naming the beloved in the first", () => {
    const docs = demoDocs();
    const them = docs.plan.couple.seats.b;
    expect(partPrompt("you", them.name ?? `the ${them.word}`)).toContain(them.name ?? them.word);
    const all = render(A, (d) => void (d.plan.couple.seats.a.vows = { you: "x", land: "x", life: "x", god: "x" }));
    for (const p of VOW_PARTS) expect(all).toContain(esc(partPrompt(p, "John")));
  });

  it("has the direct canon panel with the spoken rite, in a paraphrase with book and chapter", () => {
    expect(html).toContain("What the books say");
    for (const para of WORDS_PANEL.paraphrase) expect(html).toContain(esc(para));
    expect(html).toContain("Book 6");
    expect(html).toContain("A union of two");
    expect(html).toContain("Book 8 part 2");
    expect(html).toContain("The wedding rite (pages 139 to 147)");
    expect(WORDS_PANEL.quotes ?? []).toEqual([]);
  });

  it("speaks to a couple who are already together, only when they are", () => {
    expect(html).not.toContain(esc(RITE_PAGE.together));
    const together = render(A, (d) => {
      d.plan.couple.together = true;
    });
    expect(together).toContain(esc(RITE_PAGE.together));
  });
});

describe("the lines to begin from", () => {
  const docs = demoDocs();

  it("are our own short lines, one for each part, and the one to each other names the beloved", () => {
    for (const p of VOW_PARTS) {
      const line = starterFor(p, docs.plan, "a");
      expect(line.length).toBeGreaterThan(40);
      expect(line.length).toBeLessThan(LIMITS.words);
      expect(line).not.toMatch(/[\u2013\u2014!]/);
    }
    expect(starterFor("you", docs.plan, "a")).toContain("John");
    expect(starterFor("you", docs.plan, "b")).toContain("Sarah");
    // it is not a line of the rite a second time
    expect(riteLines(docs.plan).map((l) => l.text)).not.toContain(starterFor("you", docs.plan, "a"));
  });

  it("name the beloved by their word when they gave no name", () => {
    const d = demoDocs();
    delete d.plan.couple.seats.b.name;
    expect(starterFor("you", d.plan, "a")).toContain(d.plan.couple.seats.b.word);
  });
});

describe("what the beloved has written", () => {
  it("is not shown when they have written nothing", () => {
    expect(render(A)).toContain("has not written any yet");
  });

  it("is shown read only, only the parts written, once they have written some", () => {
    const html = render(A, (d) => {
      d.plan.couple.seats.b.vows = { land: "Ground, I will walk you every dawn.", god: "Thank you for all of it." };
    });
    expect(html).toContain("Ground, I will walk you every dawn.");
    expect(html).toContain("Thank you for all of it.");
    expect(html).not.toContain("has not written any yet");
    // read only: none of it stands in a box
    expect(html).not.toContain("<textarea");
    const theirs = html.slice(html.indexOf('id="words-theirs"'));
    expect(theirs).toContain(esc(PART_COPY.land.title));
    expect(theirs).toContain(esc(PART_COPY.god.title));
    expect(theirs).not.toContain(esc(PART_COPY.life.title));
  });

  it("fills my own boxes with what I wrote, not with theirs", () => {
    const html = render(B, (d) => {
      d.plan.couple.seats.a.vows = { you: "A's words to B." };
      d.plan.couple.seats.b.vows = { you: "B's own words." };
    });
    expect(html).toContain("B&#x27;s own words.</textarea>");
    expect(html).toContain("A&#x27;s words to B.");
    expect(html).not.toContain("A&#x27;s words to B.</textarea>");
  });
});

describe("who never sees our words", () => {
  const written = (d: Docs) => {
    d.plan.couple.seats.a.vows = { you: "Secret words A", land: "Secret land A" };
    d.plan.couple.seats.b.vows = { life: "Secret life B", god: "Secret god B" };
  };

  it("sends none to a household, a guest or an elder", () => {
    const docs = demoDocs();
    written(docs);
    for (const actor of [HOUSEHOLD, GUEST, ELDER]) {
      const view = viewFor(docs, actor);
      expect(JSON.stringify(view)).not.toContain("Secret");
      for (const s of Object.values(view.plan.couple.seats)) expect(s.vows).toBeUndefined();
    }
    const mine = viewFor(docs, A);
    expect(mine.plan.couple.seats.a.vows?.you).toBe("Secret words A");
    expect(mine.plan.couple.seats.b.vows?.god).toBe("Secret god B");
  });

  it("renders the stage for them as a quiet page, and nothing crashes", () => {
    for (const actor of [HOUSEHOLD, GUEST, ELDER]) {
      const html = render(actor, written);
      expect(html).toContain("This page is for the couple");
      expect(html).not.toContain("Secret");
      expect(html).not.toContain("<textarea");
    }
  });

  it("lets a partner write only their own seat", () => {
    const docs = demoDocs();
    const ctx = { now: "2026-11-25T10:00:00.000Z", id: () => "x1" };
    const done = applyStep(docs, { step: "couple.set", seat: "a", vows: { you: "  Mine.  ", land: "To the land." } }, A, ctx);
    expect(done.docs.plan.couple.seats.a.vows).toEqual({ you: "Mine.", land: "To the land." });
    expect(() => applyStep(docs, { step: "couple.set", seat: other("a"), vows: { you: "Not mine" } }, A, ctx)).toThrow();
    expect(() => applyStep(docs, { step: "couple.set", seat: "a", vows: { you: "Not mine" } }, HOUSEHOLD, ctx)).toThrow();
  });

  it("clears a part when it is saved empty", () => {
    const docs = demoDocs();
    const ctx = { now: "2026-11-25T10:00:00.000Z", id: () => "x1" };
    const a = applyStep(docs, { step: "couple.set", seat: "a", vows: { you: "Mine.", god: "Thanks." } }, A, ctx).docs;
    const b = applyStep(a, { step: "couple.set", seat: "a", vows: { you: "" } }, A, ctx).docs;
    expect(b.plan.couple.seats.a.vows).toEqual({ god: "Thanks." });
    const c = applyStep(b, { step: "couple.set", seat: "a", vows: { god: "" } }, A, ctx).docs;
    expect(c.plan.couple.seats.a.vows).toBeUndefined();
  });
});

describe("the spoken part of the rite, as the books tell it", () => {
  it("is a paraphrase with no quote and a book and chapter", () => {
    expect(WORDS_PANEL.paraphrase.length).toBeGreaterThanOrEqual(2);
    expect(WORDS_PANEL.quotes).toBeUndefined();
    expect(WORDS_PANEL.source.join(" ")).toMatch(/Book 6/);
    expect(WORDS_PANEL.source.join(" ")).toMatch(/A union of two/);
    expect(WORDS_PANEL.source.join(" ")).toMatch(/Book 8 part 2/);
    expect(WORDS_PANEL.source.join(" ")).toMatch(/The wedding rite/);
    // "Wedding rites" is another chapter of the same book, about weddings the books do not praise
    expect(WORDS_PANEL.source.join(" ")).not.toMatch(/Wedding rites|deep teaching/);
    const text = WORDS_PANEL.paraphrase.join(" ");
    // told in the books' order: the land, her family, the crown, his father, the thanks, and only then the planting
    const order = ["tells the whole land", "Her mother asks", "sets a garland", "his father asks", "He thanks everyone", "only now do they plant", "last word to each other"].map((w) => text.indexOf(w));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).not.toMatch(/no vows|trees are the/i);
    expect(text).not.toMatch(/[\u2013\u2014"\u201c\u201d]/);
  });
});

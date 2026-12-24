/*
 * "Our words": the stage where each partner writes what they will say on the
 * mound, in four parts. It says plainly that the books have no vows, keeps
 * every part optional, fills a starting line on request (the books' own for
 * "to each other", ours for the rest), shows the beloved's words read only,
 * and never reaches a household, a guest or an elder.
 */

import React, { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";
import { applyStep } from "../../shared/wedding/apply";
import { WORDS_PANEL } from "../../shared/wedding/canon";
import { demoDocs } from "../../shared/wedding/demo";
import { other, togetherWords } from "../../shared/wedding/terms";
import { LIMITS, VOW_PARTS, type Actor, type Docs, type View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { OUR_STARTERS, PART_COPY, WORDS_NOTE, partPrompt, starterFor, starterSource } from "../../shared/wedding/wordsCopy";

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

  it("shows the four parts, each with its own text area limited to the words limit", () => {
    for (const p of VOW_PARTS) expect(html).toContain(esc(PART_COPY[p].title));
    expect(count(html, "<textarea")).toBe(4);
    expect(count(html, `maxLength="${LIMITS.words}"`) + count(html, `maxlength="${LIMITS.words}"`)).toBe(4);
  });

  it("says near the top that the books have no vows and that these parts are ours", () => {
    expect(html).toContain("In the books there are no vows");
    expect(html).toContain(esc(WORDS_NOTE.books));
    expect(html).toContain(esc(WORDS_NOTE.ours));
    expect(html.indexOf("In the books there are no vows")).toBeLessThan(html.indexOf("<textarea"));
  });

  it("says that every part is optional and can be left empty", () => {
    expect(html).toContain("Every part is optional");
    // said once, at the top, and not again under every box
    expect(count(html, esc(WORDS_NOTE.optional))).toBe(1);
    expect(html).not.toContain("Empty is fine.");
  });

  it("shows a starting line for each part, and says whose it is", () => {
    expect(count(html, "Begin with this line")).toBe(4);
    const plan = demoDocs().plan;
    for (const p of VOW_PARTS) expect(html, p).toContain(esc(starterFor(p, plan, "a")));
    expect(count(html, esc("A starting line of mine, not the books'"))).toBe(3);
    expect(count(html, esc("The books' own line"))).toBe(1);
    expect(starterSource("you")).toBe("books");
    for (const p of ["land", "life", "god"] as const) expect(starterSource(p)).toBe("ours");
  });

  it("offers the line only while the box is empty: not under the line as they changed it, nor under words of their own", () => {
    const line = starterFor("land", demoDocs().plan, "a");
    const held = render(A, (d) => {
      // the line with its last letter taken away, and a few words that are all theirs
      d.plan.couple.seats.a.vows = { land: line.slice(0, -1), life: "Bread, and bees." };
    });
    expect(count(held, "Begin with this line")).toBe(2);
    expect(held).toContain('data-starter="you"');
    expect(held).toContain('data-starter="god"');
    expect(held).not.toContain('data-starter="land"');
    expect(held).not.toContain('data-starter="life"');
    // there once: in the box, as they left it
    expect(count(held, esc(line.slice(0, -1)))).toBe(1);
    // taken whole, it goes too; and a box holding only spaces is still empty
    const spaces = render(A, (d) => {
      d.plan.couple.seats.a.vows = { land: line, life: "   " };
    });
    expect(spaces).not.toContain('data-starter="land"');
    expect(spaces).toContain('data-starter="life"');
  });

  it("asks each question kindly, naming the beloved in the first", () => {
    const docs = demoDocs();
    const them = docs.plan.couple.seats.b;
    expect(partPrompt("you", them.name ?? `the ${them.word}`)).toContain(them.name ?? them.word);
    expect(html).toContain(esc(partPrompt("land", "x")));
    expect(html).toContain(esc(partPrompt("god", "x")));
  });

  it("has the direct canon panel with the spoken rite, in a paraphrase with book and chapter", () => {
    expect(html).toContain("What the books say");
    for (const para of WORDS_PANEL.paraphrase) expect(html).toContain(esc(para));
    expect(html).toContain("Book 6");
    expect(html).toContain("A union of two");
    expect(html).toContain("Book 8 part 2");
    expect(html).toContain("Wedding rites");
    expect(WORDS_PANEL.quotes ?? []).toEqual([]);
  });

  it("speaks to a couple who are already together, only when they are", () => {
    expect(html).not.toContain(esc(WORDS_NOTE.together));
    const together = render(A, (d) => {
      d.plan.couple.together = true;
    });
    expect(together).toContain(esc(WORDS_NOTE.together));
  });
});

describe("the starting lines", () => {
  const docs = demoDocs();

  it("is the books' line from the terms helper for the part to each other, for either seat", () => {
    expect(starterFor("you", docs.plan, "a")).toBe(togetherWords(docs.plan, "a"));
    expect(starterFor("you", docs.plan, "b")).toBe(togetherWords(docs.plan, "b"));
    expect(starterFor("you", docs.plan, "a")).toContain("I did not create this Space of Love alone");
    expect(starterFor("you", docs.plan, "a")).not.toBe(starterFor("you", docs.plan, "b"));
  });

  it("names the beloved by their word when they gave no name", () => {
    const d = demoDocs();
    delete d.plan.couple.seats.b.name;
    expect(starterFor("you", d.plan, "a")).toContain(`my beloved ${d.plan.couple.seats.b.word}`);
  });

  it("is our own short line for the land, the life and God", () => {
    for (const p of ["land", "life", "god"] as const) {
      expect(starterFor(p, docs.plan, "a")).toBe(OUR_STARTERS[p]);
      expect(OUR_STARTERS[p].length).toBeGreaterThan(40);
      expect(OUR_STARTERS[p].length).toBeLessThan(LIMITS.words);
      expect(OUR_STARTERS[p]).not.toMatch(/[–—!]/);
    }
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
    // read only: still just my own four text areas
    expect(count(html, "<textarea")).toBe(4);
    const theirs = html.slice(html.indexOf('id="words-theirs"'));
    expect(theirs).toContain(esc(PART_COPY.land.title));
    expect(theirs).toContain(esc(PART_COPY.god.title));
    expect(theirs).not.toContain(esc(PART_COPY.life.title));
  });

  it("starts my own text areas from what I wrote, not from theirs", () => {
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
    expect(WORDS_PANEL.source.join(" ")).toMatch(/Wedding rites/);
    const text = WORDS_PANEL.paraphrase.join(" ");
    expect(text).toContain("no vows, no rings and no priest");
    expect(text).toMatch(/no priest does it/);
    expect(text).not.toMatch(/[–—"“”]/);
  });
});

/*
 * Layout rules in the site's stylesheets (index.css and styles/*.css) that pages lean on.
 * They are plain CSS outside Tailwind's layers, so a `padding` shorthand
 * there beats a page's pt-/pb- utilities. .ex-wrap lost its top padding that
 * way once, and /roles and /sources slid under the fixed header.
 */

import { readFileSync, readdirSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

// comments out, so a note above a rule never hides it from the checks below
const SRC = path.resolve(import.meta.dirname, "../client/src");
const CSS = ["index.css", ...readdirSync(path.join(SRC, "styles")).map((f) => `styles/${f}`)]
  .map((f) => readFileSync(path.join(SRC, f), "utf8"))
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** every declaration block whose selector list is exactly `selector` */
const blocks = (selector: string) =>
  [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === selector).map((m) => m[2]);

describe("the stylesheets", () => {
  it(".ex-wrap sets only side padding, so a page's own top and bottom padding stays", () => {
    const found = blocks(".ex-wrap");
    expect(found.length).toBeGreaterThan(0);
    for (const b of found) {
      expect(b).not.toMatch(/(^|[;\s])padding\s*:/);
      expect(b).not.toMatch(/padding-(top|bottom|block)/);
    }
  });

  it("on a phone the Build chip sits beside the round chip, not beside the guide (which widens while a note shows)", () => {
    expect(CSS).toMatch(/@media \(max-width: 767px\) \{ \.lg-build-chip \{ left: 58px; \} \}/);
  });

  it("the phone hint chip wraps inside the guide instead of running under the back-to-top button", () => {
    const hint = blocks(".lg-chip.is-hint .lg-chip-t").join(" ");
    expect(hint).toMatch(/white-space: normal/);
    expect(blocks(".lg-chip.is-hint").join(" ")).toMatch(/max-width: 100%/);
  });

  it("the body paints no ground of its own, so the fixed paintings behind the page show (html carries the canvas colour)", () => {
    // an opaque body is a box over the paintings: the Story, Book and Speaking pages went flat cream for ten days that way
    const found = blocks("body");
    expect(found.length).toBeGreaterThan(0);
    for (const b of found) {
      expect(b).not.toMatch(/background|bg-background|bg-/);
    }
    const html = readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf8");
    expect(html).toMatch(/<style>\s*html\s*\{\s*background:\s*#[0-9a-f]{3,8}/i);
  });

  it("the reel keeps a heading on phones, where its side card is hidden", () => {
    expect(CSS).toMatch(/\.reel-side \{ display: none; \}/);
    expect(CSS).toMatch(/@media \(min-width: 1024px\) \{\s*\.reel-h1-phone \{ display: none; \}/);
  });
});

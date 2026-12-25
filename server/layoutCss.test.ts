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

  it("the bar, the cards and the footer share one measure: the same width and the same side padding at every size", () => {
    const sides = (selector: string) => [...blocks(selector).join(" ").matchAll(/padding-(?:inline|left): (\d+px)/g)].map((m) => m[1]);
    const width = (selector: string) => blocks(selector).join(" ").match(/max-width: ([\d.]+rem)/)?.[1];
    expect(sides(".container")).toEqual(["14px", "28px"]);
    expect(sides(".container")).toEqual(sides(".ex-wrap"));
    expect(width(".container")).toBe(width(".ex-wrap"));
  });

  it("the food forest button is a full tap target, and catches no click while it has stepped away", () => {
    expect(blocks(".lg-chip").join(" ")).toMatch(/width: 48px; height: 48px/);
    expect(blocks(".lg-pin.is-away .lg-chip").join(" ")).toMatch(/pointer-events: none/);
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

  it("the Media page has one heading, shown at every size", () => {
    const page = readFileSync(path.join(SRC, "pages/Reel.tsx"), "utf8");
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toMatch(/<h1 className="mpe-display reel-h1">Media<\/h1>/);
    for (const b of blocks(".reel-h1")) expect(b).not.toMatch(/display:\s*none/);
  });

  it("keeps the look the whole site shares: nothing of the older glass, night and gold comes back", () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(dir, f.name)) : /\.(?:tsx?|css)$/.test(f.name) ? [path.join(dir, f.name)] : []));
    for (const f of walk(SRC)) {
      const old = readFileSync(f, "utf8").match(/GlassCard|ParallaxPage|DM Serif|Cormorant|emerald-deep|gold-warm|mpe-night|framer-motion/);
      expect(old?.[0], path.relative(SRC, f)).toBeUndefined();
    }
  });
});

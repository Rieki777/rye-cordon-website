/*
 * The map's name cards and its zoom buttons: a tap opens a card that stays,
 * with a real button inside it for where the tap used to go; a note pin
 * shows its whole text; the zoom buttons look at the property line, not the
 * middle of the whole rectangle.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Callout, wrapWords } from "../../client/src/components/wedding/map/overlays";
import { zoomByButton, zoomFocus } from "../../client/src/components/wedding/map/view";

describe("a name card that stays, with a button that goes", () => {
  const base = { x: 50, y: 50, clear: 2, lines: ["The pear"], size: 3, w: 100, d: 100 };

  it("draws a focusable button inside the card when given an action, and none otherwise", () => {
    const plain = renderToStaticMarkup(h("svg", null, h(Callout, base)));
    expect(plain).not.toContain("wr-callout-btn");
    const html = renderToStaticMarkup(h("svg", null, h(Callout, { ...base, action: { label: "Open this gift", run: () => {}, minH: 8 } })));
    expect(html).toContain('class="wr-callout-btn"');
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Open this gift"');
    expect(html).toContain(">Open this gift</text>");
    // the button is at least as tall as a fingertip asks
    const hgt = Number(/class="wr-callout-btn"[^]*?<rect[^>]*height="([\d.]+)"/.exec(html)![1]);
    expect(hgt).toBeGreaterThanOrEqual(8);
  });

  it("keeps the words of the card out of the way of the button", () => {
    const html = renderToStaticMarkup(h("svg", null, h(Callout, { ...base, action: { label: "Open its page", run: () => {}, minH: 8 } })));
    const textY = Number(/<text[^>]*y="([\d.]+)"[^>]*>The pear</.exec(html)![1]);
    const btnY = Number(/class="wr-callout-btn"[^]*?<rect[^>]*y="([\d.]+)"/.exec(html)![1]);
    expect(btnY).toBeGreaterThan(textY);
  });

  it("shows a note pin's whole text, not only its first words", () => {
    const long = "Plant the walnut far from the vegetables, because its roots keep other plants small, and leave the old stump for the beetles to live in over many years";
    expect(wrapWords(long, 30, 14).join(" ")).toBe(long);
  });
});

describe("the zoom buttons look at the property line", () => {
  it("finds the middle of the property line's box, or of the land when there is none", () => {
    expect(zoomFocus({ widthM: 100, depthM: 50 })).toEqual({ fx: 0.5, fy: 0.5 });
    const f = zoomFocus({ widthM: 100, depthM: 50, boundary: [{ x: 10, y: 5 }, { x: 50, y: 5 }, { x: 50, y: 25 }, { x: 10, y: 25 }] });
    expect(f.fx).toBeCloseTo(0.3);
    expect(f.fy).toBeCloseTo(0.3);
  });

  it("puts that middle in the middle of the frame when zooming in from the whole land, and keeps the view's middle after", () => {
    const W = 400;
    const H = 200;
    const v = zoomByButton({ s: 1, x: 0, y: 0 }, 2, W, H, { fx: 0.3, fy: 0.3 }, 6);
    expect(v.s).toBe(2);
    // the land point at 30% across sits at the frame's middle
    expect(v.x + 0.3 * W * v.s).toBeCloseTo(W / 2);
    expect(v.y + 0.3 * H * v.s).toBeCloseTo(H / 2);
    // a second press keeps whatever is in the middle where it is
    const mid = (W / 2 - v.x) / v.s;
    const v2 = zoomByButton(v, 1.5, W, H, { fx: 0.9, fy: 0.9 }, 6);
    expect((W / 2 - v2.x) / v2.s).toBeCloseTo(mid);
    // never past the largest zoom, and zooming out keeps the middle too
    expect(zoomByButton({ s: 6, x: 0, y: 0 }, 2, W, H, { fx: 0.5, fy: 0.5 }, 6).s).toBe(6);
    const out = zoomByButton(v2, 1 / 1.5, W, H, { fx: 0.3, fy: 0.3 }, 6);
    expect((W / 2 - out.x) / out.s).toBeCloseTo(mid);
  });
});

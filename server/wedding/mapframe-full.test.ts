import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MapFrame, { TAP_SLOP, claimMapFull, startsDrag, viewKeeper } from "../../client/src/components/wedding/map/MapFrame";

/** a stand-in for the page's root: only the attribute matters */
const root = () => {
  const attrs = new Set<string>();
  return {
    attrs,
    setAttribute: (n: string) => void attrs.add(n),
    removeAttribute: (n: string) => void attrs.delete(n),
  };
};

describe("the page-wide mark of a full screen map", () => {
  it("stays until the last of two frames has closed, whichever closes first", () => {
    const html = root();
    const a = claimMapFull(html as never);
    const b = claimMapFull(html as never);
    expect(html.attrs.has("data-wr-map-full")).toBe(true);
    a();
    expect(html.attrs.has("data-wr-map-full")).toBe(true);
    b();
    expect(html.attrs.has("data-wr-map-full")).toBe(false);
  });

  it("is let go once: a second release of the same claim does not take another frame's mark away", () => {
    const html = root();
    const a = claimMapFull(html as never);
    const b = claimMapFull(html as never);
    a();
    a();
    expect(html.attrs.has("data-wr-map-full")).toBe(true);
    b();
    expect(html.attrs.has("data-wr-map-full")).toBe(false);
  });

  it("opens again after everything closed", () => {
    const html = root();
    claimMapFull(html as never)();
    expect(html.attrs.has("data-wr-map-full")).toBe(false);
    const again = claimMapFull(html as never);
    expect(html.attrs.has("data-wr-map-full")).toBe(true);
    again();
  });
});

describe("full screen from outside the frame", () => {
  const land = { widthM: 100, upIs: "N" as const };
  const slot = h("p", { id: "tools" }, "my tools");
  const frame = (props: Record<string, unknown>) => renderToStaticMarkup(h(MapFrame, { land, ...props } as never, h("svg")));

  it("draws nothing extra when no one asks: no slot, no full screen layer", () => {
    const html = frame({ fullSlot: slot });
    expect(html).not.toContain("my tools");
    expect(html).not.toContain("wr-frame-full");
    expect(html).not.toContain("data-wr-full-slot");
  });

  it("draws the parent's slot inside the layer, named, when the parent says it is full", () => {
    const html = frame({ full: true, fullSlot: slot });
    expect(html).toContain("wr-frame wr-frame-full");
    expect(html).toMatch(/<aside class="wr-frame-aside" data-wr-full-slot="" aria-label="Map tools"><p id="tools">my tools<\/p><\/aside>/);
    expect(html.indexOf("wr-frame-full")).toBeLessThan(html.indexOf("my tools"));
    expect(frame({ full: true, fullSlot: slot, fullSlotLabel: "The palette" })).toContain('aria-label="The palette"');
  });

  it("is full without a slot when the parent gives none, and the Close button is there", () => {
    const html = frame({ full: true });
    expect(html).toContain("wr-frame-full");
    expect(html).not.toContain("data-wr-full-slot");
    expect(html).toContain('aria-label="Close full screen map"');
  });

  it("keeps the Full screen button when the parent owns the state, and shows none when full screen is off", () => {
    expect(frame({ full: false })).toContain('aria-label="Full screen map"');
    expect(frame({ fullscreen: false })).not.toContain('aria-label="Full screen map"');
  });
});

describe("the view that is put back when full screen closes", () => {
  const at = (x: number) => ({ v: { s: 2, x, y: -10 }, w: 500, h: 400 });

  it("is the one from the click, handed back once", () => {
    const k = viewKeeper();
    k.keep(at(-100));
    expect(k.opened(at(-5))).toEqual(at(-100));
    expect(k.closed()).toEqual(at(-100));
    expect(k.closed()).toBeNull();
  });

  it("is forgotten when a parent refuses the click, so a later open by that parent starts from the view it has then", () => {
    const k = viewKeeper();
    k.keep(at(-100)); // the click that the parent ignored
    k.forgetUnlessFull(false);
    expect(k.opened(at(-250))).toEqual(at(-250));
    expect(k.closed()).toEqual(at(-250));
  });

  it("is kept when the click did open full screen", () => {
    const k = viewKeeper();
    k.keep(at(-100));
    k.forgetUnlessFull(true);
    expect(k.closed()).toEqual(at(-100));
  });

  it("is taken from the fallback when the parent opens full screen with no click", () => {
    const k = viewKeeper();
    expect(k.opened(at(-40))).toEqual(at(-40));
    expect(k.closed()).toEqual(at(-40));
  });
});

describe("when a press starts to move the map", () => {
  it("never does when the whole land is in view: a slide of any size is a tap there", () => {
    expect(startsDrag(8, 1)).toBe(false);
    expect(startsDrag(40, 1)).toBe(false);
    expect(startsDrag(300, 1.005)).toBe(false);
  });

  it("does once zoomed in, past the slop, and not before", () => {
    expect(startsDrag(8, 2)).toBe(false);
    expect(startsDrag(TAP_SLOP, 2)).toBe(false);
    expect(startsDrag(TAP_SLOP + 1, 2)).toBe(true);
    expect(startsDrag(40, 2)).toBe(true);
  });

  it("lets a 8 px slip be a tap everywhere", () => {
    expect(TAP_SLOP).toBeGreaterThan(8);
  });
});

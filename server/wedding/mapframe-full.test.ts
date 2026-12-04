import { describe, expect, it } from "vitest";
import { claimMapFull } from "../../client/src/components/wedding/map/MapFrame";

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

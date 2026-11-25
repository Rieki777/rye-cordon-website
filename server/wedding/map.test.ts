/*
 * The land map: it draws for every season and age, the right number of
 * marks, the overlays when asked, nothing glowing in print, and a real
 * focusable button for every item when the screen wants taps.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LandMap, { MapFrame, MapKey, itemAria } from "../../client/src/components/wedding/map";
import { plantPoints } from "../../shared/wedding/geometry";
import { ROLE_KIND, SEASONS, YEARS, type Item } from "../../shared/wedding/types";
import { fixtureItems, fixturePlan } from "./map.fixture";

const { plan, spots, claimed, planted, pins } = fixturePlan();
const render = (props: Record<string, unknown> = {}, p = plan) =>
  renderToStaticMarkup(h(LandMap, { plan: p, season: "summer", years: 20, ...props } as never));
const count = (html: string, needle: string | RegExp) => (html.match(typeof needle === "string" ? new RegExp(needle, "g") : needle) ?? []).length;

describe("LandMap drawing", () => {
  it("renders for every season and every age without throwing", () => {
    for (const season of SEASONS) for (const years of YEARS) expect(render({ season, years })).toContain("<svg");
  });

  it("draws one mark per plant in rows, groves and singles", () => {
    const expected = plan.items.filter((i) => ROLE_KIND[i.role] === "plant").reduce((n, i) => n + plantPoints(i).length, 0);
    expect(expected).toBeGreaterThan(300);
    for (const season of SEASONS) expect(count(render({ season }), 'class="wr-mark"')).toBe(expected);
  });

  it("uses the land as its viewBox, in meters", () => {
    expect(render()).toContain('viewBox="0 0 100 100"');
    const wide = { ...plan, land: { ...plan.land, widthM: 30, depthM: 20, gate: { x: 15, y: 19 } }, items: [] };
    expect(render({}, wide)).toContain('viewBox="0 0 30 20"');
  });

  it("draws stake numbers, claimed names, planted dots, highlight and pins when given", () => {
    const html = render({ spots, claimed, planted, pins, highlight: ["pear1"] });
    expect(html).toContain(">28<");
    expect(html).toContain("Grandpa Ivo");
    expect(html).toContain("Maria");
    expect(html).toContain("wr-highlight");
    expect(html).toContain("wr-pin-note");
    expect(html).toContain("wr-pin-suggestion");
    expect(html).toContain("Where will the bees live?");
    const bare = render();
    expect(bare).not.toContain("wr-highlight");
    expect(bare).not.toContain("wr-pin");
    expect(bare).not.toContain("Grandpa Ivo");
  });

  it("draws a dashed gold ring for a claim that still has room, and a glow under claims", () => {
    const html = render({ claimed });
    expect(html).toContain("#E9B54E");
    expect(html).toContain("stroke-dasharray");
  });

  it("print mode has no glow, no gold wash and still shows every number", () => {
    const html = render({ spots, claimed, ink: true });
    expect(html).not.toContain("#E9B54E");
    expect(html).not.toContain("#cfe0a8");
    expect(html).toContain('fill="#ffffff"');
    for (const n of Object.values(spots)) expect(html).toContain(`>${n}<`);
  });

  it("draws plants the library does not know, and custom plants", () => {
    const items = fixtureItems().filter((i) => i.id === "mystery" || i.id === "custom");
    expect(items).toHaveLength(2);
    const html = render({}, { ...plan, items });
    expect(count(html, 'class="wr-mark"')).toBe(2);
  });

  it("draws later items fainter with a dashed edge", () => {
    const later: Item = { ...fixtureItems().find((i) => i.id === "pear3")! };
    const html = render({}, { ...plan, items: [later] });
    expect(html).toContain("stroke-dasharray");
    expect(html).toContain('fill-opacity="0.55"');
  });

  it("shows bare pale branches for deciduous plants in winter and keeps evergreens green", () => {
    const items = fixtureItems().filter((i) => i.id === "family" || i.id === "pear1");
    const html = render({ season: "winter", years: 50 }, { ...plan, items });
    expect(html).toContain("#8f8470");
    expect(html).toContain(`fill-opacity="0.9"`);
  });

  it("a day-one planting is smaller than a fifty year one", () => {
    const items = fixtureItems().filter((i) => i.id === "family");
    const r = (y: number) => Number(render({ years: y }, { ...plan, items }).match(/class="wr-mark" cx="[\d.]+" cy="[\d.]+" r="([\d.]+)"/)![1]);
    expect(r(0)).toBeLessThan(r(50));
  });
});

describe("LandMap accessibility", () => {
  it("is an image with a label when nothing is tappable", () => {
    const html = render({ label: "Our hectare" });
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Our hectare"');
    expect(html).not.toContain('role="button"');
  });

  it("is a group with a button for every item when taps are on", () => {
    const html = render({ onItem: () => {}, spots, claimed, label: "Pick a plant" });
    expect(html).toContain('role="group"');
    expect(count(html, 'role="button"')).toBe(plan.items.length);
    expect(count(html, 'tabindex="0"')).toBe(plan.items.length);
    expect(html).toContain('aria-label="Pear, the pear by the pond, spot 16, you are bringing it"');
    expect(html).toContain("not claimed yet");
  });

  it("is a group when only the land can be tapped", () => {
    expect(render({ onLand: () => {} })).toContain('role="group"');
  });

  it("itemAria builds a sensible sentence", () => {
    const pear = plan.items.find((i) => i.id === "pear1")!;
    expect(itemAria(pear)).toBe("Pear, the pear by the pond");
    expect(itemAria(pear, { spot: 14, claim: { label: "Maria", full: true }, planted: true })).toBe("Pear, the pear by the pond, spot 14, brought by Maria, planted");
    expect(itemAria(pear, { claim: { full: false } })).toContain("claimed, some still open");
    expect(itemAria(pear, { unclaimed: true })).toContain("not claimed yet");
    const later = plan.items.find((i) => i.id === "pear3")!;
    expect(itemAria(later)).toContain("planted later, First anniversary");
    const row = plan.items.find((i) => i.id === "fence-n")!;
    expect(itemAria(row)).toContain("60 plants");
  });
});

describe("MapFrame and MapKey", () => {
  it("has three real buttons and a north badge that follows upIs", () => {
    const html = renderToStaticMarkup(h(MapFrame, { land: { widthM: 100, upIs: "E" } }, h(LandMap, { plan, season: "summer", years: 20 })));
    expect(count(html, "<button")).toBe(3);
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="See the whole land"');
    expect(html).toContain("rotate(-90deg)");
    expect(html).toContain("faces east");
    expect(html).toMatch(/Scale bar: \d+ meters/);
  });

  it("the key lists the plain marks and the extras that were asked for", () => {
    const html = renderToStaticMarkup(h(MapKey, { show: { claims: true, pins: true } }));
    expect(html).toContain("numbered spot");
    expect(html).toContain("gold glow");
    expect(html).toContain("red pin");
    expect(renderToStaticMarkup(h(MapKey, {}))).not.toContain("red pin");
  });
});

describe("places scale with the land", () => {
  const mound = fixtureItems().find((i) => i.id === "mound")!;
  const radius = (w: number, d: number) => {
    const html = render({}, { ...plan, land: { ...plan.land, widthM: w, depthM: d, gate: { x: w / 2, y: d - 1 } }, items: [{ ...mound, at: { x: w / 2, y: d / 2 } }] });
    return Number(html.match(/<circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)" fill="#c9b68a"/)![1]);
  };
  it("a mound is about 1.2 m across in a backyard and about 5 m on a hectare", () => {
    expect(radius(10, 15) * 2).toBeLessThan(1.6);
    expect(radius(100, 100) * 2).toBeGreaterThan(4.5);
    expect(radius(100, 100) * 2).toBeLessThan(5.6);
  });
  it("hive boxes are small boxes, not a clearing", () => {
    const hives = fixtureItems().find((i) => i.id === "hives")!;
    const html = render({}, { ...plan, items: [hives] });
    const w = Number(html.match(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="[\d.]+" rx="[\d.]+" fill="#e9b54e"/)![1]);
    expect(w).toBeLessThan(2);
  });
  it("a claimed grove is a soft outline, not a solid block", () => {
    const html = render({ claimed: { oaks: { label: "x", full: true } } });
    expect(html).toContain('fill-opacity="0.09"');
  });
});

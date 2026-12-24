/*
 * The land map: it draws for every season and age, the right number of
 * marks, the overlays when asked, nothing glowing in print, and a real
 * focusable button for every item when the screen wants taps.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LandMap, { CrownIcon, MapFrame, MapKey, MapThumb, itemAria, planFromThumb } from "../../client/src/components/wedding/map";
import { thumbOf } from "../../shared/wedding/commons";
import { organicBoundary, plantPoints } from "../../shared/wedding/geometry";
import { layerOf } from "../../shared/wedding/land";
import { BUILDING_LOOKS, ROLE_KIND, SEASONS, YEARS, type Item } from "../../shared/wedding/types";
import { footOf, grownPoint, hedgeRuns, keyFacts, lookOf, minCrown, pickAt, placeLabels, planSpots, potLand, scaleBar, scaleNote, stepFocus, footInWindow } from "../../client/src/components/wedding/map/model";
import { STARTERS } from "../../shared/wedding/starters";
import { Callout, PinsLayer, SPOT, wrapWords } from "../../client/src/components/wedding/map/overlays";
import { WALK_BARK, WALK_CASING, WhereOverlay } from "../../client/src/components/wedding/map/where";
import { ATLASES, SPRITES } from "../../client/src/components/wedding/map/atlas";
import { designerItems, designerPlan, fixtureItems, fixturePlan } from "./map.fixture";

const { plan, spots, claimed, planted, pins } = fixturePlan();
const render = (props: Record<string, unknown> = {}, p = plan) =>
  renderToStaticMarkup(h(LandMap, { plan: p, season: "summer", years: 20, callout: false, ...props } as never));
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
    expect(html).toContain("Where will the bees");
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
    const r = (y: number) => Number(render({ years: y }, { ...plan, items }).match(/class="wr-mark" data-r="([\d.]+)"/)![1]);
    expect(r(0)).toBeLessThan(r(50));
  });
});

describe("LandMap accessibility", () => {
  // lane 4 (QA3-02): the skip link stood at the land's own corner, outside a map that shows only part of the land
  it("draws Skip the map inside what the picture shows, a box or a spot, not at the land's corner", () => {
    // the box is drawn in screen pixels inside a group that places and scales it: translate(x y) scale(u), then a rect at 0,0
    const rectOf = (html: string) => {
      const m = html.match(/<a class="wr-skip"[^>]*>\s*<g transform="translate\(([\d.-]+) ([\d.-]+)\) scale\(([\d.e-]+)\)">\s*<rect x="0" y="0" width="([\d.]+)" height="([\d.]+)"/);
      expect(m, "no skip link drawn").toBeTruthy();
      const u = Number(m![3]);
      return { x: Number(m![1]), y: Number(m![2]), w: Number(m![4]) * u, h: Number(m![5]) * u };
    };
    const box = { x: 40, y: 30, w: 50, h: 40 };
    const r = rectOf(render({ onItem: () => {}, spots, box }));
    expect(r.x).toBeGreaterThanOrEqual(box.x);
    expect(r.y).toBeGreaterThanOrEqual(box.y);
    expect(r.x + r.w).toBeLessThanOrEqual(box.x + box.w);
    expect(r.y + r.h).toBeLessThanOrEqual(box.y + box.h);
    const focus = { at: { x: 60, y: 50 }, radiusM: 20 };
    const f = rectOf(render({ onItem: () => {}, spots, focus }));
    expect(f.x).toBeGreaterThanOrEqual(40);
    expect(f.y).toBeGreaterThanOrEqual(30);
  });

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
    // one thing holds the map's place in the tab order; the rest are reached with the arrow keys
    expect(count(html, 'tabindex="0"')).toBe(1);
    expect(count(html, 'tabindex="-1"')).toBe(plan.items.length - 1);
    expect(html).toContain('aria-label="Pear, the pear by the pond, spot 16, you are bringing it"');
    expect(html).toContain("not chosen yet");
  });

  it("is a group when only the land can be tapped", () => {
    expect(render({ onLand: () => {} })).toContain('role="group"');
  });

  it("itemAria builds a sensible sentence", () => {
    const pear = plan.items.find((i) => i.id === "pear1")!;
    expect(itemAria(pear)).toBe("Pear, the pear by the pond");
    expect(itemAria(pear, { spot: 14, claim: { label: "Maria", full: true }, planted: true })).toBe("Pear, the pear by the pond, spot 14, brought by Maria, planted");
    expect(itemAria(pear, { claim: { full: false } })).toContain("chosen, some still open");
    expect(itemAria(pear, { unclaimed: true })).toContain("not chosen yet");
    const later = plan.items.find((i) => i.id === "pear3")!;
    expect(itemAria(later)).toContain("planted later, First anniversary");
    const row = plan.items.find((i) => i.id === "fence-n")!;
    expect(itemAria(row)).toContain("60 plants");
  });
});

describe("MapFrame and MapKey", () => {
  it("has four real buttons (three for the view, one for full screen) and a north badge that follows upIs", () => {
    const html = renderToStaticMarkup(h(MapFrame, { land: { widthM: 100, upIs: "E" } }, h(LandMap, { plan, season: "summer", years: 20 })));
    expect(count(html, "<button")).toBe(4);
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="See the whole land"');
    expect(html).toContain('aria-label="Full screen map"');
    expect(html).toContain("rotate(-90deg)");
    expect(html).toContain("faces east");
    expect(html).toMatch(/Scale bar: \d+ meters/);
  });

  it("the key lists the plain marks and the extras that were asked for", () => {
    const html = renderToStaticMarkup(h(MapKey, { show: { claims: true, pins: true } }));
    expect(html).toContain("numbered spot");
    expect(html).toContain("gold glow");
    expect(html).toContain("brown pin");
    expect(renderToStaticMarkup(h(MapKey, {}))).not.toContain("brown pin");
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

/* ---------------- the land designer ---------------- */

const designer = designerPlan();
const GROUND = "/api/w/image/pic1";
const bare = () => ({ ...designer, land: { ...designer.land, boundary: undefined, image: undefined } });
const ids = (html: string, attr: string) => [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, "g"))].map((m) => m[1]);

describe("the ground picture", () => {
  it("is drawn only when both the address and land.image are there, at the right place and size", () => {
    const html = render({ ground: GROUND }, designer);
    expect(html).toContain("<image");
    expect(html).toContain(`href="${GROUND}"`);
    expect(html).toContain('x="0" y="0" width="80" height="60"');
    expect(html).toContain('opacity="0.8"');
    expect(html).toContain('preserveAspectRatio="none"');
    const moved = { ...designer, land: { ...designer.land, image: { ...designer.land.image!, at: { x: -2, y: 3 }, pxW: 400, pxH: 200, mPerPx: 0.25 } } };
    expect(render({ ground: GROUND }, moved)).toContain('x="-2" y="3" width="100" height="50"');
    expect(render({}, designer)).not.toContain("<image");
    expect(render({ ground: null }, designer)).not.toContain("<image");
    expect(render({ ground: GROUND }, bare())).not.toContain("<image");
  });

  it("turns the painted wash down so the photo reads, and caps ink at 0.35", () => {
    expect(render({ ground: GROUND }, designer)).toContain('<g opacity="0.3">');
    expect(render({}, designer)).not.toContain('<g opacity="0.3">');
    const ink = render({ ground: GROUND, ink: true }, designer);
    const tag = (html: string) => html.match(/<image[^>]*>/)![0];
    expect(tag(ink)).toContain('opacity="0.35"');
    expect(tag(render({ ground: GROUND }, designer))).toContain('opacity="0.8"');
    const faint = { ...designer, land: { ...designer.land, image: { ...designer.land.image!, fade: 0.2 } } };
    expect(render({ ground: GROUND, ink: true }, faint)).toContain('wr-ground-picture" href');
    expect(render({ ground: GROUND, ink: true }, faint)).toContain('opacity="0.2"');
  });
});

describe("the property line", () => {
  it("draws a dashed line and an outside wash only with a boundary", () => {
    const html = render({}, designer);
    expect(html).toContain("wr-property-line");
    expect(html).toContain('fill-rule="evenodd"');
    expect(html).toContain("wr-outside");
    const none = render({}, bare());
    expect(none).not.toContain("wr-property-line");
    expect(none).not.toContain("wr-outside");
    const two = { ...designer, land: { ...designer.land, boundary: [{ x: 1, y: 1 }, { x: 5, y: 5 }] } };
    expect(render({}, two)).not.toContain("wr-property-line");
  });

  it("is plain dark dashes with a hatch outside in ink", () => {
    const html = render({ ink: true }, designer);
    expect(html).toContain("wr-property-line");
    expect(html).toContain("<pattern");
    expect(html).not.toContain("#7a5230");
    // the line is bark, from the site's forest palette, not orange
    expect(render({}, designer)).toContain('class="wr-property-line"');
    expect(render({}, designer).match(/class="wr-property-line"[^>]*stroke="(#[0-9a-fA-F]{6})"/)![1]).toBe("#7a5230");
  });
});

describe("layer plants", () => {
  const glyphs = (html: string) => ids(html, "data-layer");
  const one = (layer: number) => designerItems().find((i) => i.id === `l${layer}`)!;

  it("draws one distinct glyph per layer, each tagged with its layer", () => {
    const shapes = new Set<string>();
    for (let layer = 1; layer <= 9; layer++) {
      const html = render({}, { ...designer, items: [one(layer)] });
      expect(glyphs(html)).toEqual([String(layer)]);
      expect(count(html, 'class="wr-mark"')).toBe(1);
      shapes.add(html.match(/<g class="wr-mark"[\s\S]*?<\/g><\/g>/)![0].replace(/[\d.\-]+/g, "#"));
    }
    expect(shapes.size).toBe(9);
  });

  it("is distinct in ink too", () => {
    const shapes = new Set<string>();
    for (let layer = 1; layer <= 9; layer++) {
      const html = render({ ink: true }, { ...designer, items: [one(layer)] });
      expect(glyphs(html)).toEqual([String(layer)]);
      shapes.add(html.match(/<g class="wr-mark"[\s\S]*?<\/g><\/g>/)![0].replace(/[\d.\-]+/g, "#"));
    }
    expect(shapes.size).toBe(9);
  });

  it("grows with the years and works as a row and a patch", () => {
    const radius = (years: number) => Number(render({ years }, { ...designer, items: [one(1)] }).match(/data-layer="1" data-r="([\d.]+)"/)![1]);
    expect(radius(0)).toBeLessThan(radius(50));
    const row = designerItems().find((i) => i.id === "lrow")!;
    const patch = designerItems().find((i) => i.id === "lpatch")!;
    expect(glyphs(render({}, { ...designer, items: [row] }))).toHaveLength(plantPoints(row).length);
    expect(glyphs(render({}, { ...designer, items: [patch] }))).toHaveLength(plantPoints(patch).length);
  });

  it("draws every layer in every season", () => {
    for (const season of SEASONS) {
      const html = render({ season }, designer);
      for (let layer = 1; layer <= 9; layer++) expect(glyphs(html)).toContain(String(layer));
    }
  });
});

describe("lines", () => {
  const roles = ["creek", "swale", "path"] as const;
  it("draws each line, with a wide hit line and a name", () => {
    for (const role of roles) {
      const it = designerItems().find((i) => i.role === role)!;
      const html = render({ onItem: () => {} }, { ...designer, items: [it] });
      expect(html).toContain(`data-line="${role}"`);
      expect(html).toContain("wr-hit-line");
      const width = Number(html.match(/class="wr-hit-line"[^>]*stroke-width="([\d.]+)"/)![1]);
      // 44 px on a 390 px phone is 44 / (390 / 80) meters
      expect(width).toBeGreaterThanOrEqual(44 / (390 / 80) - 0.01);
      expect(html).toContain('role="button"');
      expect(html).toMatch(/aria-label="[A-Z][a-z]+, \d+ meters long, the (creek|swale|path)"/);
      expect(count(html, 'role="button"')).toBe(1);
    }
  });

  it("the three look different, and a swale has a bank", () => {
    const out = roles.map((r) => render({}, { ...designer, items: [designerItems().find((i) => i.role === r)!] }).match(/data-line[\s\S]*<\/g>/)![0]);
    expect(new Set(out).size).toBe(3);
    expect(out[1]).toContain("#a88b5c");
    expect(out[1]).toContain("stroke-dasharray");
  });

  it("is named for a screen reader", () => {
    const creek = designerItems().find((i) => i.id === "creek1")!;
    expect(itemAria({ ...creek, label: "" })).toMatch(/^Creek, \d+ meters long$/);
    expect(itemAria(creek)).toContain("the creek");
  });
});

describe("the new places", () => {
  const places = ["well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone"];
  it("draws each one as its own small symbol", () => {
    const seen = new Set<string>();
    for (const role of places) {
      const it = designerItems().find((i) => i.role === role)!;
      const html = render({ onItem: () => {} }, { ...designer, items: [it] });
      expect(html).toContain(`data-item="${it.id}"`);
      seen.add(html.match(new RegExp(`<g[^>]*data-item="${it.id}"[\\s\\S]*?</g></g>`))![0].replace(/[\d.\-]+/g, "#"));
      expect(count(html, 'role="button"')).toBe(1);
    }
    expect(seen.size).toBe(places.length);
  });

  it("draws a habitat as a nest box or a bundle, by what the label says", () => {
    const box = render({}, { ...designer, items: [designerItems().find((i) => i.id === "habitat1")!] });
    const bundle = render({}, { ...designer, items: [designerItems().find((i) => i.id === "habitat2")!] });
    expect(box).not.toBe(bundle);
    expect(box).toContain("stroke-linejoin");  });

  it("draws a zone as a soft tinted patch under the plants", () => {
    const html = render({}, designer);
    expect(html.indexOf("wr-layer-zones")).toBeLessThan(html.indexOf("wr-layer-plants"));
    expect(html).toContain('data-zone="true"');
  });

  it("names them, and gives each a foot for rings", () => {
    expect(itemAria({ ...designerItems().find((i) => i.id === "tank1")!, label: "" })).toBe("Water tank");
    const comfrey = designerItems().find((i) => i.id === "l4")!;
    expect(itemAria({ ...comfrey, when: "later" })).toBe("Comfrey, an herb, the comfrey, to plant later");
    expect(itemAria({ ...comfrey, label: "", when: "later" })).toBe("Comfrey, an herb, to plant later");
    for (const it of designerItems()) {
      const f = footOf(it, 20, 80, 60);
      expect(f, it.id).not.toBeNull();
      expect(f!.rx).toBeGreaterThan(0);
      expect(f!.ry).toBeGreaterThan(0);
    }
    const creekFoot = footOf(designerItems().find((i) => i.id === "creek1")!, 20, 80, 60)!;
    expect(creekFoot.rx).toBeGreaterThan(30);
  });

  it("highlights and claims a line without throwing", () => {
    const html = render({ highlight: ["creek1", "well1"], claimed: { swale1: { label: "Ana", full: false } }, spots: { path1: 3 }, planted: ["creek1"] }, designer);
    expect(html).toContain("wr-highlight");
    expect(html).toContain("Ana");
  });
});

describe("labels", () => {
  it("are written only with showLabels", () => {
    const off = render({ ground: GROUND }, designer);
    expect(off).not.toContain("The walnut");
    expect(render({ ground: GROUND, showLabels: false }, designer)).toBe(off);
    const on = render({ showLabels: true }, designer);
    for (const t of ["The walnut", "The creek", "The well", "The tool shed", "The kitchen garden"]) expect(on).toContain(t);
  });

  it("do not pile on each other: a crowded plan drops labels instead", () => {
    const crowd = designerItems().filter((i) => i.id.startsWith("l") && i.layer);
    const items = crowd.map((it, i) => ({ ...it, id: `c${i}`, label: `plant number ${i}`, at: { x: 40 + (i % 3) * 0.2, y: 30 }, row: undefined, area: undefined, qty: 1 }));
    const html = render({ showLabels: true }, { ...designer, items });
    expect(count(html, "lant number")).toBeLessThan(items.length);
    expect(count(html, "lant number")).toBeGreaterThan(0);
  });
});

describe("the key", () => {
  const key = (props: Record<string, unknown>) => renderToStaticMarkup(h(MapKey, props as never));
  it("lists the new things only when the plan has them", () => {
    const plain = key({ plan });
    for (const t of ["layer", "creek", "property line", "picture", "water tank", "reed bed"]) expect(plain).not.toContain(t);
    const full = key({ plan: designer, ground: GROUND });
    for (const t of ["Tall tree, layer 1", "Water plant, layer 9", "A creek", "A swale", "A path", "A spring or well", "A water tank", "A reed bed for greywater", "A compost toilet or septic", "Compost", "A home for wild neighbors", "A building", "A named area", "The property line", "A picture of the real land"]) expect(full).toContain(t);
    expect(key({ plan: designer })).not.toContain("A picture of the real land");
    expect(key({ plan: bare(), ground: GROUND })).not.toContain("property line");
  });

  it("lists only the layers that are present", () => {
    const only = { ...designer, items: designerItems().filter((i) => i.id === "l3" || i.id === "l7") };
    const html = key({ plan: only });
    expect(html).toContain("Shrub, layer 3");
    expect(html).toContain("Vine, layer 7");
    expect(html).not.toContain("layer 1");
    expect(html).not.toContain("creek");
  });

  it("works in ink", () => {
    expect(key({ plan: designer, ground: GROUND, ink: true })).toContain("A picture of the real land");
  });
});

describe("a plan with none of the new things", () => {
  it("renders with none of the new markup", () => {
    for (const ink of [false, true]) {
      const html = render({ ink, onItem: () => {}, spots, claimed, planted, pins, ground: GROUND, showLabels: false });
      for (const t of ["<image", "data-layer", "wr-property-line", "wr-outside", "wr-layer-zones", "wr-layer-lines", "wr-hit-line", "data-line", "data-zone"]) expect(html, t).not.toContain(t);
    }
    // (with a plan to read, the key has one line more than the bare key: the gate)
    expect(renderToStaticMarkup(h(MapKey, { plan }))).toBe(renderToStaticMarkup(h(MapKey, { show: { gate: true } })));
    expect(renderToStaticMarkup(h(MapKey, { plan }))).toContain("The gate, where the way in begins");
    expect(renderToStaticMarkup(h(MapKey, {}))).not.toContain("The gate");
  });
});

describe("hiding layers", () => {
  const dp = designerPlan();
  const layerOfItem = (i: Item) => (ROLE_KIND[i.role] === "plant" ? layerOf(i) : undefined);
  const view = (props: Record<string, unknown>) => render({ onItem: () => {}, showLabels: true, ...props }, dp);

  it("leaves everything alone when the list is empty or missing", () => {
    expect(view({ hideLayers: [] })).toBe(view({}));
    expect(view({ hideLayers: undefined })).toBe(view({}));
  });

  it("does not draw, cannot tap and does not name the plants of a hidden layer", () => {
    const hidden = dp.items.filter((i) => layerOfItem(i) === 3);
    expect(hidden.map((i) => i.id)).toEqual(expect.arrayContaining(["l3", "lrow"]));
    const html = view({ hideLayers: [3] });
    const all = view({});
    // taps: one button for each item that is still shown
    expect(count(all, 'role="button"')).toBe(dp.items.length);
    expect(count(html, 'role="button"')).toBe(dp.items.length - hidden.length);
    for (const i of hidden) expect(html).not.toContain(i.label);
    // marks: exactly the plants of the other layers
    const shown = dp.items.filter((i) => ROLE_KIND[i.role] === "plant" && layerOfItem(i) !== 3);
    expect(count(html, 'class="wr-mark"')).toBe(shown.reduce((n, i) => n + plantPoints(i).length, 0));
    // everything else is still there
    for (const i of dp.items.filter((x) => layerOfItem(x) !== 3)) expect(html).toContain(i.label);
    expect(html).toContain("wr-hit-line");
  });

  it("hides every layer at once, and never a place or a line", () => {
    const html = view({ hideLayers: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
    expect(count(html, 'class="wr-mark"')).toBe(0);
    const left = dp.items.filter((i) => ROLE_KIND[i.role] !== "plant");
    expect(count(html, 'role="button"')).toBe(left.length);
    for (const i of left) expect(html).toContain(i.label);
  });

  it("follows the older roles to their layer too", () => {
    const base = designerItems()[0];
    const pear = { ...base, id: "o1", role: "orchard", at: { x: 10, y: 10 }, label: "the old pear", plantId: "pear", layer: undefined, area: undefined, row: undefined, qty: 1 } as Item;
    const clover = { ...base, id: "g1", role: "groundcover", at: { x: 20, y: 20 }, label: "the clover patch", plantId: undefined, layer: undefined, area: undefined, row: undefined, qty: 1 } as Item;
    const old = { ...dp, items: [pear, clover] };
    const html = render({ onItem: () => {}, hideLayers: [layerOf(pear)!] }, old);
    expect(html).not.toContain("the old pear");
    expect(html).toContain("the clover patch");
  });
});

/* ---------------- the painted look ---------------- */

const MAP_DIR = new URL("../../client/src/components/wedding/map/", import.meta.url);
const ART_DIR = new URL("../../client/public/images/space/", import.meta.url);

describe("the hand that paints the map", () => {
  it("draws the same picture every time, and never rolls dice while drawing", () => {
    for (const ink of [false, true]) expect(render({ ink, season: "autumn", spots, claimed })).toBe(render({ ink, season: "autumn", spots, claimed }));
    expect(render({}, designer)).toBe(render({}, designer));
    for (const file of readdirSync(MAP_DIR)) expect(readFileSync(new URL(file, MAP_DIR), "utf8"), file).not.toContain("Math.random");
  });

  it("gives every crown a ragged edge of its own: paths, not circles, and no two alike", () => {
    const oaks = fixtureItems().filter((i) => i.id === "oaks");
    const html = render({}, { ...plan, items: oaks });
    const crowns = [...html.matchAll(/<g class="wr-mark" data-r="[\d.]+">(?:<path[^>]*><\/path>)*?<path d="([^"]+)" fill="#[0-9a-f]{6}" fill-opacity="0.9"/g)].map((m) => m[1]);
    expect(crowns).toHaveLength(26);
    expect(new Set(crowns).size).toBe(26);
    for (const d of crowns) expect(d.split("Q").length).toBeGreaterThan(8);
    expect(html).not.toMatch(/<circle class="wr-mark"/);
  });

  it("keeps evergreens darker than their leafy neighbors, and gives a conifer a star of branches", () => {
    const cedar = render({}, { ...plan, items: fixtureItems().filter((i) => i.id === "family") });
    const pear = render({}, { ...plan, items: fixtureItems().filter((i) => i.id === "pear1") });
    const outline = (html: string) => html.match(/<path d="([^"]+)" fill="#[0-9a-f]{6}" fill-opacity="0.9"/)![1];
    expect(outline(cedar)).not.toContain("Q");
    expect(outline(pear)).toContain("Q");
  });

  it("stands a young tree in a ring of turned earth, and lets it go when the tree has grown", () => {
    const tree = fixtureItems().filter((i) => i.id === "family");
    expect(render({ years: 0 }, { ...plan, items: tree })).toContain('stroke="#b99a6a"');
    expect(render({ years: 50 }, { ...plan, items: tree })).not.toContain('stroke="#b99a6a"');
    expect(render({ years: 0, ink: true }, { ...plan, items: tree })).not.toContain("#b99a6a");
  });

  it("scatters small wild things under a grove, but not in winter and not in ink", () => {
    const oaks = fixtureItems().filter((i) => i.id === "oaks");
    expect(render({}, { ...plan, items: oaks })).toContain("#8e3b5a");
    expect(render({ season: "winter" }, { ...plan, items: oaks })).not.toContain("#8e3b5a");
    expect(render({ ink: true }, { ...plan, items: oaks })).not.toContain("#8e3b5a");
  });

  it("gives the small plants of a food forest a little more room than a sapling", () => {
    expect(minCrown({ role: "layer-plant", layer: 5 }, 100)).toBeGreaterThan(minCrown({ role: "layer-plant", layer: 1 }, 100));
    expect(minCrown({ role: "layer-plant", layer: 1 }, 100)).toBeGreaterThan(minCrown({ role: "orchard" }, 100));
  });

  it("sketches ink in black on white only, with hatched water", () => {
    const html = render({ ink: true, spots, claimed, planted });
    const colors = new Set([...html.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,6})"/g)].map((m) => m[1].toLowerCase()));
    for (const c of colors) expect(["#ffffff", "#2b2419", "#fffdf6", "#e3eff1", "#e9b54e"], c).toContain(c);
    const pond = html.match(/<g[^>]*data-item="pond"[\s\S]*?<\/g>/)![0];
    expect(pond.match(/H[\d.]+/g)!.length).toBeGreaterThan(6);
  });
});

describe("the painted art", () => {
  it("is never part of a page rendered to a string, and never part of ink", () => {
    for (const ink of [false, true]) {
      const html = render({ ink, spots, claimed, planted, pins });
      expect(html).not.toContain("<image");
      expect(html).not.toContain("/images/space/");
    }
    expect(renderToStaticMarkup(h(MapKey, { plan: designer }))).not.toContain("<image");
  });

  it("has every atlas on disk in both sizes, each small enough for a phone", () => {
    for (const key of Object.keys(ATLASES)) {
      for (const [file, most] of [[`${key}.webp`, 430_000], [`${key}-sm.webp`, 160_000]] as const) {
        const at = new URL(file, ART_DIR);
        expect(existsSync(at), file).toBe(true);
        expect(statSync(at).size, file).toBeLessThan(most);
      }
    }
    for (const season of SEASONS) for (const size of ["", "-sm"]) expect(existsSync(new URL(`meadow-${season}${size}.webp`, ART_DIR)), season).toBe(true);
  });

  it("keeps every painting inside its atlas, on even pixels so the half-size copy lines up", () => {
    const names = Object.keys(SPRITES);
    expect(names.length).toBeGreaterThan(150);
    for (const name of names) {
      const s = SPRITES[name];
      const [x, y, w, hgt] = s.r;
      const a = ATLASES[s.a];
      expect(a, name).toBeDefined();
      expect(x >= 0 && y >= 0 && x + w <= a.w && y + hgt <= a.h, name).toBe(true);
      for (const v of s.r) expect(v % 2, name).toBe(0);
      expect(s.c, name).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("has a painting for every kind of thing the map draws", () => {
    const kinds = new Set(Object.values(SPRITES).map((s) => s.k));
    for (const k of ["broad", "shrub", "conifer", "bare", "blossom", "herb", "cover", "root", "vine", "mushroom", "wet", "pond", "pondice", "garden", "house", "shed", "bath", "sleep", "gazebo", "mound", "well", "tank", "reedbed", "outhouse", "compostbays", "nestbox", "loghive", "pen", "gate"]) expect(kinds, k).toContain(k);
  });
});

/* ---------------- food that grows like a forest ---------------- */

describe("the three gardens", () => {
  const garden = (style?: string, over: Partial<Item> = {}) => ({ ...fixtureItems().find((i) => i.id === "garden")!, style, ...over }) as Item;
  const one = (style?: string, props: Record<string, unknown> = {}) => render(props, { ...plan, items: [garden(style)] });
  const body = (html: string) => html.match(/<g[^>]*data-garden="[^"]+"[\s\S]*$/)![0];

  it("each has its own mark, and a garden with no style is a mixed polyculture", () => {
    expect(one()).toContain('data-garden="polyculture"');
    expect(one("polyculture")).toBe(one());
    expect(one("young-forest")).toContain('data-garden="young-forest"');
    expect(one("rows")).toContain('data-garden="rows"');
    expect(render()).toContain('data-garden="polyculture"');
    expect(new Set([body(one()), body(one("young-forest")), body(one("rows"))]).size).toBe(3);
  });

  it("draws for every season and every age, in color and in ink, and adds no plant marks of its own", () => {
    for (const style of ["polyculture", "young-forest", "rows"]) {
      for (const season of SEASONS) for (const years of YEARS) for (const ink of [false, true]) {
        const html = one(style, { season, years, ink });
        expect(html).toContain(`data-garden="${style}"`);
        expect(count(html, 'class="wr-mark"')).toBe(0);
      }
    }
  });

  it("a polyculture has a winding path and no ruled beds; rows are ruled", () => {
    const beds = (html: string) => (body(html).match(/stroke="#6f8f3f"/g) ?? []).length;
    expect(beds(one())).toBe(0);
    expect(beds(one("rows"))).toBe(1);
    expect(body(one())).toContain("#e8d9ae");
    expect(body(one("rows"))).not.toContain("#e8d9ae");
  });

  it("a young forest garden grows: saplings in rings of earth at first, closed crowns later", () => {
    const young = body(one("young-forest", { years: 5 }));
    const grown = body(one("young-forest", { years: 20 }));
    expect(young).toContain("#8f6f43");
    expect(grown).not.toContain("#8f6f43");
    expect(body(one("young-forest", { years: 0 }))).toContain("#8f6f43");
    expect(grown).not.toBe(young);
    expect(body(one("young-forest", { years: 50 }))).not.toBe(grown);
    // the trees stand in the same places whatever the year
    const first = (html: string) => html.match(/<path d="M([\d.]+ [\d.]+)h0/);
    expect(first(young)![1]).toBe(first(body(one("young-forest", { years: 0 })))![1]);
  });

  it("keeps its proportions: a long garden gets more pieces, never one stretched", () => {
    const long = render({}, { ...plan, items: [garden(undefined, { area: { w: 30, h: 8 } })] });
    const square = render({}, { ...plan, items: [garden(undefined, { area: { w: 6, h: 6 } })] });
    expect(long.length).toBeGreaterThan(square.length);
    expect(long).not.toContain("scale(");
  });

  it("in ink is a sketch in black on white, and never uses the painted art", () => {
    const sketches = new Set<string>();
    for (const style of ["polyculture", "young-forest", "rows"]) {
      const html = body(one(style, { ink: true, years: 5 }));
      expect(html).not.toContain("<image");
      for (const c of [...html.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase())) expect(["#ffffff", "#2b2419"], c).toContain(c);
      sketches.add(html.replace(/[\d.\-]+/g, "#"));
    }
    expect(sketches.size).toBe(3);
    // sapling rings with dots between
    expect(count(body(one("young-forest", { ink: true, years: 5 })), "<circle")).toBeGreaterThan(3);
  });

  it("is named by how it is grown, for a screen reader and in the key", () => {
    expect(itemAria(garden())).toBe("Garden, a mixed polyculture, the garden");
    expect(itemAria(garden("young-forest"))).toBe("Garden, a young forest garden, the garden");
    expect(itemAria(garden("rows"))).toBe("Garden, in rows, the garden");
    const key = (items: Item[]) => renderToStaticMarkup(h(MapKey, { plan: { ...plan, items } }));
    const all = key([garden(), garden("young-forest", { id: "g2" }), garden("rows", { id: "g3" })]);
    for (const t of ["A mixed polyculture: many plants grown together", "A young forest garden", "A garden in rows"]) expect(all).toContain(t);
    expect(key([garden("rows")])).not.toContain("polyculture");
    expect(key([])).not.toContain("garden");
    expect(renderToStaticMarkup(h(MapKey, {}))).toContain("A mixed polyculture: many plants grown together");
    expect(renderToStaticMarkup(h(MapKey, {}))).not.toContain("A garden in rows");
  });
});

describe("a land that reads as a food forest", () => {
  it("plants herbs and ground covers round the feet of a young tree", () => {
    const tree = fixtureItems().filter((i) => i.id === "apple1");
    expect(render({ years: 0 }, { ...plan, items: tree })).toContain('fill="#5f8f45"');
    expect(render({ years: 50 }, { ...plan, items: tree })).not.toContain('fill="#5f8f45"');
    expect(render({ years: 0, season: "winter" }, { ...plan, items: tree })).not.toContain('fill="#5f8f45"');
    expect(render({ years: 0, ink: true }, { ...plan, items: tree })).not.toContain("#5f8f45");
  });

  it("keeps the rhythm of a fence row that is planted later: lighter, with one dashed line for the row", () => {
    const row = { ...fixtureItems().find((i) => i.id === "fence-e")!, when: "later" as const };
    const html = render({}, { ...plan, items: [row] });
    expect(html).toContain('fill-opacity="0.74"');
    expect(html).not.toContain('fill-opacity="0.55"');
    expect(count(html, "stroke-dasharray")).toBe(1);
    expect(count(html, 'class="wr-mark"')).toBe(60);
  });

  it("paints dry country as golden grass", () => {
    for (const climate of ["arid", "mediterranean"]) {
      const html = render({}, { ...plan, land: { ...plan.land, climate } });
      expect(html).toContain("#e6d99a");
      expect(html).not.toContain("#cfe0a8");
    }
    expect(render()).toContain("#cfe0a8");
    for (const season of SEASONS) for (const size of ["", "-sm"]) expect(existsSync(new URL(`meadow-dry-${season}${size}.webp`, ART_DIR)), season).toBe(true);
  });

  it("has the garden pieces for every season, the forest floor, and plan views of the small things", () => {
    const kinds = new Set(Object.values(SPRITES).map((s) => s.k));
    for (const season of SEASONS) for (const k of [`poly-${season}`, `annual-${season}`]) expect(kinds, k).toContain(k);
    for (const k of ["rows", "floor-green", "floor-autumn", "floor-winter", "henhouse", "goatshed", "skep", "bench"]) expect(kinds, k).toContain(k);
    for (const season of SEASONS) expect(SPRITES[`rows.${season}.0`], season).toBeDefined();
  });
});

/* ---------------- curvy thinking ---------------- */

describe("curvy thinking", () => {
  const soft = { ...plan, land: { ...plan.land, boundary: organicBoundary(100, 100, "test"), boundarySoft: true } };
  const traced = { ...plan, land: { ...plan.land, boundary: organicBoundary(100, 100, "test") } };
  const line = (html: string) => html.match(/class="wr-property-line" d="([^"]+)"/)![1];
  const group = (html: string, id: string) => html.match(new RegExp(`<g[^>]*data-item="${id}"[\\s\\S]*?</g>`))![0];

  it("draws a soft boundary as one flowing curve, and a traced one with its true straight sides", () => {
    for (const ink of [false, true]) {
      expect(line(render({ ink }, soft))).toContain("C");
      expect(line(render({ ink }, soft))).not.toContain("L");
      expect(line(render({ ink }, traced))).toContain("L");
      expect(line(render({ ink }, traced))).not.toContain("C");
    }
    // the wash outside follows the same line
    expect(render({}, soft).match(/class="wr-outside" d="([^"]+)"/)![1]).toContain(line(render({}, soft)));
    expect(line(render({}, designer))).not.toContain("C");
  });

  it("never draws an area as a plain rectangle in color: gardens, named areas and groves are grown shapes", () => {
    const fx = fixtureItems();
    const garden = (style: string) => ({ ...fx.find((i) => i.id === "garden")!, style }) as Item;
    for (const style of ["polyculture", "young-forest", "rows"]) expect(group(render({}, { ...plan, items: [garden(style)] }), "garden"), style).not.toContain("<rect");
    const zone = designerItems().find((i) => i.id === "zone-veg")!;
    expect(group(render({}, { ...designer, items: [zone] }), "zone-veg")).not.toContain("<rect");
    expect(group(render({}, { ...designer, items: [zone] }), "zone-veg")).toContain("Q");
    for (const id of ["oaks", "berries", "comfrey", "pond"]) expect(group(render({}, { ...plan, items: fx.filter((i) => i.id === id) }), id), id).not.toContain("<rect");
    // each grown shape is its own: two named areas of one size do not share an outline
    const twin = { ...zone, id: "zone-twin" };
    const outline = (html: string, id: string) => group(html, id).match(/ d="([^"]+)"/)![1];
    const both = render({}, { ...designer, items: [zone, twin] });
    expect(outline(both, "zone-veg")).not.toBe(outline(both, "zone-twin"));
  });

  it("lets land with no line round it fade into the paper, and keeps the fade off a drawn boundary, a picture and ink", () => {
    expect(render()).toContain('fill="#fbf6ea"');
    expect(render({}, soft)).not.toContain('fill="#fbf6ea"');
    expect(render({ ink: true })).not.toContain("#fbf6ea");
    expect(render({ ground: GROUND }, { ...designer, land: { ...designer.land, boundary: undefined } })).not.toContain('fill="#fbf6ea"');
  });

  it("lets a two point creek meander, so nothing runs ruler-straight", () => {
    const creek = { ...designerItems().find((i) => i.id === "creek1")!, path: [{ x: 5, y: 20 }, { x: 70, y: 24 }] };
    const html = render({}, { ...designer, items: [creek] });
    const water = html.match(/data-line="creek"[^>]*><path d="([^"]+)"/)![1];
    // the water is drawn as curves now, never as straight pieces: every point of every curve is read
    expect(water).toContain("Q");
    expect(water).not.toContain("L");
    const nums = (water.match(/-?[\d.]+/g) ?? []).map(Number);
    const pts = nums.flatMap((v, k) => (k % 2 ? [] : [[v, nums[k + 1]]]));
    expect(pts.length).toBeGreaterThan(40);
    // a straight ribbon between the two points would keep within its own width of the line; this one strays further
    const off = pts.map(([x, y]) => Math.abs(y - (20 + ((x - 5) / 65) * 4)));
    expect(Math.max(...off)).toBeGreaterThan(2.5);
  });

  it("bows a row toward a soft boundary it runs beside, and keeps every plant", () => {
    const row = fixtureItems().find((i) => i.id === "fence-n")!;
    // beside a soft line the same row is drawn differently: it follows the curve
    expect(render({ ink: true }, { ...soft, items: [row] })).not.toBe(render({ ink: true }, { ...traced, items: [row] }));
    expect(count(render({}, { ...soft, items: [row] }), 'class="wr-mark"')).toBe(60);
  });
});

/* ---------------- homes, the hedge, living water, dusk ---------------- */

describe("the look of a home", () => {
  const house = (over: Partial<Item> = {}) => ({ ...fixtureItems().find((i) => i.id === "house")!, ...over }) as Item;
  const body = (html: string) => html.match(/<g[^>]*data-look="[^"]+"[\s\S]*$/)![0];
  const one = (over: Partial<Item> = {}, props: Record<string, unknown> = {}) => render(props, { ...plan, items: [house(over)] });

  it("is a ceramic dome unless someone chose another, and every building says its look", () => {
    expect(one()).toContain('data-look="ceramic-dome"');
    for (const look of BUILDING_LOOKS) expect(one({ look }), look).toContain(`data-look="${look}"`);
    const shed = designerItems().find((i) => i.id === "building1")!;
    expect(render({}, { ...designer, items: [shed] })).toContain('data-look="ceramic-dome"');
    expect(render()).toContain('data-look="ceramic-dome"');
  });

  it("draws each look in its own way, in color and in ink, in every season", () => {
    for (const ink of [false, true]) {
      const seen = new Set<string>();
      for (const look of BUILDING_LOOKS) seen.add(body(one({ look, area: look === "earthship" || look === "pitched" ? { w: 10, h: 6 } : undefined }, { ink })).replace(/[\d.\-]+/g, "#"));
      expect(seen.size, ink ? "ink" : "color").toBe(BUILDING_LOOKS.length);
    }
    for (const look of BUILDING_LOOKS) for (const season of SEASONS) expect(one({ look }, { season })).toContain(`data-look="${look}"`);
    // snow lies on a roof in winter, and never in ink
    expect(body(one({}, { season: "winter" }))).toContain("#f8fafa");
    expect(body(one())).not.toContain("#f8fafa");
    expect(body(one({}, { season: "winter", ink: true }))).not.toContain("#f8fafa");
  });

  it("makes a long building an earthship unless it was given a pitched roof", () => {
    const long = { w: 12, h: 6 };
    expect(lookOf(house({ area: long }))).toBe("earthship");
    expect(lookOf(house({ area: long, look: "bamboo" }))).toBe("earthship");
    expect(lookOf(house({ area: long, look: "pitched" }))).toBe("pitched");
    expect(lookOf(house({ area: { w: 7, h: 7 }, look: "bamboo" }))).toBe("bamboo");
    expect(lookOf(house({ look: "timber" }))).toBe("timber");
    expect(lookOf(fixtureItems().find((i) => i.id === "pond")!)).toBeUndefined();
    expect(one({ area: long })).toContain('data-look="earthship"');
  });

  it("has paintings of every look, and names the look in the key", () => {
    const kinds = new Set(Object.values(SPRITES).map((s) => s.k));
    for (const look of BUILDING_LOOKS) if (look !== "pitched") expect(kinds, look).toContain(`home-${look}`);
    for (const k of ["workshop", "greenhouse", "gazebo", "bath", "sleep", "edge", "edge-winter"]) expect(kinds, k).toContain(k);
    const key = (items: Item[]) => renderToStaticMarkup(h(MapKey, { plan: { ...plan, items } }));
    expect(key([house()])).toContain("A ceramic dome home");
    expect(key([house({ look: "bamboo" })])).toContain("A bamboo pavilion");
    expect(key([house({ look: "bamboo" })])).not.toContain("ceramic");
    expect(key([house({ area: { w: 12, h: 6 } })])).toContain("An earthship");
    expect(renderToStaticMarkup(h(MapKey, {}))).toContain("A ceramic dome home");
  });
});

describe("the living fence as a hedge", () => {
  const fx = fixtureItems();
  const shrubs = fx.find((i) => i.id === "fence-e")!;
  const trees = fx.find((i) => i.id === "fence-n")!;

  it("paints a row of shrubs as one flowing band with every shrub still on it, and lets trees stand out of it", () => {
    for (const ink of [false, true]) {
      const html = render({ ink }, { ...plan, items: [shrubs] });
      // along the land's edge the band is the one hedge of the whole fence, painted once; the row itself draws only its shrubs
      expect(count(html, 'class="wr-hedge-ring"')).toBe(1);
      expect(html).not.toContain("data-hedge");
      expect(count(html, 'class="wr-mark"')).toBe(60);
      expect(render({ ink }, { ...plan, items: [trees] })).not.toContain("data-hedge");
      // a row of shrubs set well inside the land is still one flowing band of its own
      const inside = render({ ink }, { ...plan, items: [{ ...shrubs, at: { x: 30, y: 50 }, row: { x: 70, y: 52 } }] });
      expect(count(inside, 'data-hedge="true"')).toBe(1);
      expect(inside).not.toContain("wr-hedge-ring");
    }
    // the trees are drawn after the hedge, whatever order the plan holds them in
    const both = render({}, { ...plan, items: [trees, shrubs] });
    expect(both.indexOf('data-item="fence-e"')).toBeLessThan(both.indexOf('data-item="fence-n"'));
  });

  it("is a polyculture: many greens along it, in flower in spring and in fruit later", () => {
    const fills = (season: string) => new Set([...render({ season }, { ...plan, items: [shrubs] }).matchAll(/fill="(#[0-9a-f]{6})" fill-opacity="0\.9"/g)].map((m) => m[1]));
    expect(fills("summer").size).toBeGreaterThan(20);
    const spring = render({ season: "spring" }, { ...plan, items: [shrubs] });
    expect(["#f5f2ea", "#f3c9d6", "#e8c43a"].filter((c) => spring.includes(c)).length).toBeGreaterThan(1);
    expect(render({ season: "autumn" }, { ...plan, items: [shrubs] })).toMatch(/stroke="#(b32d3a|5a3a6a|d1502f|3f4a7a)"/);
  });

  it("keeps the same tap target and the same name", () => {
    const html = render({ onItem: () => {} }, { ...plan, items: [shrubs] });
    expect(count(html, 'role="button"')).toBe(1);
    expect(html).toContain(`aria-label="${itemAria(shrubs)}"`);
  });
});

describe("living water", () => {
  const pond = fixtureItems().filter((i) => i.id === "pond");
  const group = (html: string) => html.match(/<g[^>]*data-item="pond"[\s\S]*?<\/g>/)![0];

  it("gives the pond a green edge of moss and reeds in every season, and a sketch of it in ink", () => {
    for (const season of SEASONS) expect(render({ season }, { ...plan, items: pond })).toMatch(season === "winter" ? /#c9d2c0/ : season === "autumn" ? /#9aa552/ : /#6f9a4a/);
    const ink = group(render({ ink: true }, { ...plan, items: pond }));
    for (const c of [...ink.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase())) expect(["#ffffff", "#2b2419", "#e3eff1"], c).toContain(c);
  });

  it("draws a creek with banks, light, stones and riffles, and a swale as an earthwork with a planted mound", () => {
    const creek = designerItems().find((i) => i.id === "creek1")!;
    const swale = designerItems().find((i) => i.id === "swale1")!;
    const c = render({}, { ...designer, items: [creek] });
    for (const color of ["#8fb062", "#5c9aab", "#bfe0e8", "#9a9484"]) expect(c, color).toContain(color);
    const s = render({}, { ...designer, items: [swale] });
    for (const color of ["#a88b5c", "#5d7a4a", "#e6d9b4", "#8a7a5a"]) expect(s, color).toContain(color);
    // water never carries a ruled dash down its middle: the light on it is a few glints of their own lengths
    for (const html of [c, s]) expect(html.match(/class="wr-glints"[^>]*>/)![0]).not.toContain("stroke-dasharray");
    // ink: an earthwork is drawn with ticks down its bank
    expect(count(render({ ink: true }, { ...designer, items: [swale] }), "<path")).toBeGreaterThan(2);
  });

  it("keeps the tap target and the name of a redrawn line", () => {
    for (const id of ["creek1", "swale1", "path1"]) {
      const it = designerItems().find((i) => i.id === id)!;
      const html = render({ onItem: () => {} }, { ...designer, items: [it] });
      expect(count(html, 'role="button"')).toBe(1);
      expect(html).toContain(`aria-label="${itemAria(it)}"`);
      expect(Number(html.match(/class="wr-hit-line"[^>]*stroke-width="([\d.]+)"/)![1])).toBeGreaterThanOrEqual(44 / (390 / 80) - 0.01);
    }
  });
});

describe("the dusk of the evening before", () => {
  it("is day unless asked for, and never in ink", () => {
    for (const html of [render(), render({ mood: "day" }), render({ mood: "dusk", ink: true })]) {
      expect(html).not.toContain("wr-dusk");
      expect(html).not.toContain("data-mood");
      expect(html).not.toContain("wr-fireflies");
    }
    expect(render({ mood: "day" })).toBe(render());
  });

  it("lays a veil of dusk, lantern light, a glowing pond, glowing mushrooms and fireflies over the land", () => {
    const html = render({ mood: "dusk" });
    expect(html).toContain('data-mood="dusk"');
    expect(html).toContain("wr-dusk-veil");
    expect(html).toContain("wr-dusk-shadows");
    expect(count(html, 'class="wr-fireflies wr-ff-')).toBe(6);
    expect(count(html, 'class="wr-lantern"')).toBeGreaterThan(2);
    expect(html).toContain("wr-glowcaps");
    // a great many fireflies, drawn as a handful of paths
    expect(count(html.match(/class="wr-fireflies wr-ff-0"[\s\S]*?<\/g>/)![0], "h0")).toBeGreaterThan(20);
  });

  it("changes nothing a person can tap or hear", () => {
    const day = render({ onItem: () => {}, spots, claimed });
    const dusk = render({ onItem: () => {}, spots, claimed, mood: "dusk" });
    const labels = (html: string) => [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(labels(dusk)).toEqual(labels(day));
    expect(count(dusk, 'role="button"')).toBe(count(day, 'role="button"'));
  });
});

/* ---------------- the map as people use it ---------------- */

describe("spots: quiet dots, discs where they fit, and never one on another", () => {
  const apart = (m: Map<string, { x: number; y: number; as: string }>, r: number) => {
    const d = [...m.values()].filter((v) => v.as === "disc");
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) if (Math.hypot(d[i].x - d[j].x, d[i].y - d[j].y) < r * 2) return false;
    return true;
  };
  const crowd = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, x: 50 + (i % 4) * 1.2, y: 50 + Math.floor(i / 4) * 1.2, first: i === 5 }));

  it("shows only your own and the highlighted spot as discs when the whole land is on a small screen", () => {
    const m = planSpots(crowd, 2, "quiet", { w: 100, d: 100 });
    expect([...m.entries()].filter(([, v]) => v.as === "disc").map(([id]) => id)).toEqual(["s5"]);
    const html = render({ spots, claimed, highlight: ["family"], spotStyle: "dots" });
    expect(html).toContain("wr-spot-dots");
    expect(html).toContain(">16<"); // the pear is mine
    expect(html).toContain(`>${spots.family}<`);
    expect(html).not.toContain(">28<");
    // and only their names are written: the rest wait for a tap
    expect(html).toContain("Maria");
    expect(html).not.toContain("Rosa");
  });

  it("gives a disc wherever one fits and a dot where it would cover another", () => {
    const m = planSpots(crowd, 2, "fit", { w: 100, d: 100 });
    expect(apart(m, 2)).toBe(true);
    expect([...m.values()].some((v) => v.as === "dot")).toBe(true);
    expect(m.get("s5")!.as).toBe("disc");
    const roomy = planSpots(crowd.map((c, i) => ({ ...c, x: 10 + i * 7, y: 20 })), 2, "fit", { w: 100, d: 100 });
    expect([...roomy.values()].every((v) => v.as === "disc")).toBe(true);
    expect(apart(planSpots(fixtureItems().map((it, i) => ({ id: it.id, x: it.at!.x, y: it.at!.y, first: i === 3 })), 2.1, "fit", { w: 100, d: 100 }), 2.1)).toBe(true);
  });

  it("prints every number, moving one aside on a leader line before it would cover another", () => {
    const m = planSpots(crowd, 2, "print", { w: 100, d: 100 });
    expect([...m.values()].every((v) => v.as === "disc")).toBe(true);
    expect(apart(m, 2)).toBe(true);
    expect([...m.values()].filter((v) => v.from).length).toBeGreaterThan(5);
    const items = crowd.map((c) => ({ ...fixtureItems().find((i) => i.id === "apple1")!, id: c.id, at: { x: c.x, y: c.y } }));
    const html = render({ ink: true, spots: Object.fromEntries(crowd.map((c, i) => [c.id, i + 1])) }, { ...plan, items });
    expect(html).toContain("wr-leader");
    for (let n = 1; n <= 12; n++) expect(html).toContain(`>${n}<`);
    expect(render({ ink: true, spots, claimed })).not.toContain("wr-spot-dots");
  });

  it("never writes a name over a disc or another name", () => {
    const html = render({ spots, claimed });
    const names = [...html.matchAll(/<text[^>]*x="([\d.]+)" y="([\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([^<]+)<\/text>/g)].filter((m) => /[a-z]/.test(m[4]));
    expect(names.length).toBeGreaterThan(3);
    const boxes = names.map((m) => {
      const wide = m[4].length * 3.4 * 0.4;
      const x0 = m[3] === "middle" ? Number(m[1]) - wide / 2 : m[3] === "start" ? Number(m[1]) : Number(m[1]) - wide;
      return { x0, x1: x0 + wide, y0: Number(m[2]) - 2.7, y1: Number(m[2]) + 0.8 };
    });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(boxes[i].x0 < boxes[j].x1 && boxes[i].x1 > boxes[j].x0 && boxes[i].y0 < boxes[j].y1 && boxes[i].y1 > boxes[j].y0, `${names[i][4]} and ${names[j][4]}`).toBe(false);
  });
});

describe("a tap shows a name", () => {
  it("makes every thing on a map tappable for its name, unless the map is an editing tool, is ink, or was told not to", () => {
    const on = render({ callout: true, spots, claimed });
    expect(on).toContain('role="group"');
    expect(count(on, 'role="button"')).toBe(plan.items.length);
    expect(count(render({ callout: undefined }), 'role="button"')).toBe(plan.items.length);
    expect(render({ callout: false })).not.toContain('role="button"');
    expect(render({ callout: true, ink: true })).not.toContain('role="button"');
    expect(renderToStaticMarkup(h(LandMap, { plan, season: "summer", years: 20 } as never, h("g", { id: "handles" })))).not.toContain('role="button"');
    // a map that takes taps on bare land is a tool: a tap on a tree there must still reach the land
    expect(render({ callout: undefined, onLand: () => {} })).not.toContain('role="button"');
    expect(count(render({ callout: true, onLand: () => {} }), 'role="button"')).toBe(plan.items.length);
    // with onItem the buttons are there either way
    expect(count(render({ callout: false, onItem: () => {} }), 'role="button"')).toBe(plan.items.length);
  });

  it("gives a pin a short label, and a button that says all of it", () => {
    const long = [{ id: "p9", at: { x: 40, y: 40 }, kind: "note" as const, label: "Should the pond be larger? The books make it wide enough to swim a few strokes." }];
    const html = render({ callout: true, pins: long });
    expect(html).toContain("Should the pond be...");
    expect(html).toContain('aria-label="A note: Should the pond be larger? The books make it wide enough to swim a few strokes."');
    expect(count(html, 'data-hit="pin:p9"')).toBe(1);
    expect(render({ pins: long })).not.toContain("data-hit");
  });

  it("draws the card inside the map, with what it is called first, and tells a screen reader", () => {
    const card = (props: Record<string, unknown>) => renderToStaticMarkup(h("svg", null, h(Callout, { x: 50, y: 50, clear: 3, lines: ["The pear by the pond", "Pear", "Spot 16, brought by Maria"], size: 3, w: 100, d: 100, ...props } as never)));
    const html = card({});
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html.indexOf("The pear by the pond")).toBeLessThan(html.indexOf("Spot 16"));
    const box = (m: string) => { const r = m.match(/<rect x="([\d.\-]+)" y="([\d.\-]+)" width="([\d.]+)" height="([\d.]+)"/)!; return { x: Number(r[1]), y: Number(r[2]), w: Number(r[3]), h: Number(r[4]) }; };
    for (const at of [{ x: 1, y: 1 }, { x: 99, y: 2 }, { x: 99, y: 99 }, { x: 2, y: 98 }]) {
      const b = box(card(at));
      expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= 100 && b.y + b.h <= 100, JSON.stringify(at)).toBe(true);
    }
    expect(wrapWords("Should the pond be larger? The books make it wide enough to swim a few strokes.", 30).every((l) => l.length <= 30)).toBe(true);
    expect(wrapWords("one two three", 30)).toEqual(["one two three"]);
  });
});

describe("what a finger means", () => {
  const fx = fixtureItems();
  const pick = (items: Item[], at: { x: number; y: number }, reach = 5) => {
    const feet = items.map((i) => footOf(i, 20, 100, 100)!);
    return pickAt(at, feet, new Map(items.map((i) => [i.id, i])), reach, 1);
  };
  const garden = { ...fx.find((i) => i.id === "garden")!, at: { x: 50, y: 50 }, area: { w: 30, h: 20 } };
  const row = { ...fx.find((i) => i.id === "fence-e")!, at: { x: 30, y: 50 }, row: { x: 70, y: 50 }, qty: 14 };
  const tree = { ...fx.find((i) => i.id === "apple1")!, at: { x: 58, y: 44 } };

  it("chooses the garden in its open middle, and the row only near the row", () => {
    expect(pick([garden, row], { x: 50, y: 43 })).toBe("garden");
    expect(pick([garden, row], { x: 50, y: 57 })).toBe("garden");
    expect(pick([garden, row], { x: 50, y: 50.4 })).toBe("fence-e");
    expect(pick([row, garden], { x: 50, y: 43 })).toBe("garden");
  });

  it("chooses the smallest thing under the finger", () => {
    expect(pick([garden, row, tree], { x: 58, y: 44 })).toBe("apple1");
    expect(pick([tree, garden], { x: 58.5, y: 44.4 })).toBe("apple1");
    expect(pick([garden, tree], { x: 40, y: 55 })).toBe("garden");
  });

  it("gives a small thing a full tap target, and chooses nothing far from everything", () => {
    expect(pick([tree], { x: 62.5, y: 44 })).toBe("apple1");
    expect(pick([tree], { x: 80, y: 80 })).toBeNull();
    const creek = designerItems().find((i) => i.id === "creek1")!;
    const zone = designerItems().find((i) => i.id === "zone-veg")!;
    const feet = [creek, zone].map((i) => footOf(i, 20, 80, 60)!);
    const items = new Map([creek, zone].map((i) => [i.id, i]));
    expect(pickAt({ x: 22, y: 42 }, feet, items, 4, 0.8)).toBe("zone-veg");
    expect(pickAt({ x: 14, y: 20.3 }, feet, items, 4, 0.8)).toBe("creek1");
    expect(pickAt({ x: 60, y: 50 }, feet, items, 4, 0.8)).toBeNull();
  });

  it("lays the largest tap targets down first, so the smallest are on top", () => {
    const html = render({ onItem: () => {} });
    expect(html.indexOf('data-hit="oaks"')).toBeLessThan(html.indexOf('data-hit="apple1"'));
    expect(html.indexOf('data-hit="garden"')).toBeLessThan(html.indexOf('data-hit="mound"'));
  });
});

describe("one tab stop, and the arrow keys", () => {
  it("has a way past the map first, then one thing in the tab order", () => {
    const html = render({ onItem: () => {}, pins });
    expect(html).toContain("Skip the map");
    expect(html.indexOf("wr-skip")).toBeLessThan(html.indexOf("wr-layer-hits"));
    expect(count(html, 'tabindex="0"')).toBe(1);
    expect(render({ callout: false })).not.toContain("Skip the map");
    expect(render({ ink: true, callout: true })).not.toContain("Skip the map");
    // the names a screen reader hears are as they were
    expect(html).toContain(`aria-label="${itemAria(plan.items.find((i) => i.id === "pear1")!)}"`);
  });

  it("moves to the nearest thing in the direction of the arrow, and stays put at the edge", () => {
    const feet = ["apple1", "pear1", "apple2", "pear2"].map((id) => footOf(fixtureItems().find((i) => i.id === id)!, 20, 100, 100)!);
    expect(stepFocus("apple1", 1, 0, feet)).toBe("pear1");
    expect(stepFocus("pear1", -1, 0, feet)).toBe("apple1");
    expect(stepFocus("apple1", 0, 1, feet)).toBe("apple2");
    expect(stepFocus("pear2", 1, 0, feet)).toBeNull();
    expect(stepFocus("apple2", 0, 1, feet)).toBeNull();
  });
});

describe("a map on paper", () => {
  it("carries a scale bar in round meters and a north arrow inside every ink map, and none on screen", () => {
    const html = render({ ink: true });
    expect(html).toContain("wr-print-furniture");
    expect(html).toContain('data-scale="25"');
    expect(html).toMatch(/>25(<!-- -->)? m</);
    expect(html).toMatch(/>\s*N\s*</);
    expect(render()).not.toContain("wr-print-furniture");
    // the arrow turns with the land
    const east = render({ ink: true }, { ...plan, land: { ...plan.land, upIs: "E" } });
    expect(east).toContain("rotate(270 ");
    for (const [w, bar] of [[10, 2], [30, 5], [80, 20], [100, 25], [400, 100], [2000, 500]]) expect(scaleBar(w)).toBe(bar);
  });

  it("says the scale in plain words for a print page", () => {
    expect(scaleNote(100, 12.5)).toBe("1 cm is about 8 m");
    expect(scaleNote(100, 15)).toBe("1 cm is about 6.5 m");
    expect(scaleNote(30, 15)).toBe("1 cm is about 2 m");
    expect(scaleNote(1000, 15)).toBe("1 cm is about 67 m");
  });
});

describe("the last squares, the palette, and true directions", () => {
  it("pulls a patch in from the corners of its plot and still draws every plant", () => {
    const patch = fixtureItems().find((i) => i.id === "comfrey")!;
    const corner = grownPoint(patch, { x: patch.at!.x + patch.area!.w / 2, y: patch.at!.y + patch.area!.h / 2 });
    expect(Math.hypot(corner.x - patch.at!.x, corner.y - patch.at!.y)).toBeLessThan(Math.hypot(patch.area!.w / 2, patch.area!.h / 2) * 0.93);
    const side = grownPoint(patch, { x: patch.at!.x + patch.area!.w / 2, y: patch.at!.y });
    expect(Math.abs(side.x - patch.at!.x)).toBeGreaterThan((patch.area!.w / 2) * 0.85);
    expect(grownPoint(patch, patch.at!)).toEqual(patch.at);
    expect(count(render({}, { ...plan, items: [patch] }), 'class="wr-mark"')).toBe(12);
    expect(grownPoint(fixtureItems().find((i) => i.id === "apple1")!, { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });

  it("keeps to the forest palette: bark for an elder's pin, river for a note, no rust or red", () => {
    for (const file of readdirSync(MAP_DIR)) {
      const src = readFileSync(new URL(file, MAP_DIR), "utf8").toLowerCase();
      for (const c of ["#c4572f", "#8a3419"]) expect(src, `${file} ${c}`).not.toContain(c);
    }
    const html = render({ pins });
    expect(html).toContain('fill="#7a5230"');
    expect(html).toContain('fill="#2C6464"');
  });

  it("counts hives as hives, never as plants, and says what greywater is", () => {
    const hives = fixtureItems().find((i) => i.id === "hives")!;
    expect(itemAria(hives)).toBe("Log hives, the hives, 3 hives");
    expect(itemAria({ ...hives, role: "hens", qty: 4 })).not.toContain("plants");
    expect(itemAria(fixtureItems().find((i) => i.id === "fence-n")!)).toContain("60 plants");
    expect(renderToStaticMarkup(h(MapKey, { plan: designer }))).toContain("A reed bed for greywater, the used water from sinks and showers");
  });

  it("turns an earthship's earth to the pole, and puts a swale's mound downhill when the slope is known", () => {
    const ship = { ...fixtureItems().find((i) => i.id === "house")!, look: "earthship", area: { w: 12, h: 6 } } as Item;
    const north = render({}, { ...plan, items: [ship] });
    const south = render({}, { ...plan, land: { ...plan.land, hemisphere: "S" }, items: [ship] });
    expect(north).not.toContain("rotate(180");
    expect(south).toContain("rotate(180");
    expect(render({}, { ...plan, land: { ...plan.land, upIs: "S" }, items: [ship] })).toContain("rotate(180");
    const swale = designerItems().find((i) => i.id === "swale1")!;
    const flat = render({}, { ...designer, items: [swale] });
    const down = render({}, { ...designer, land: { ...designer.land, slopeFaces: "S" }, items: [swale] });
    const up = render({}, { ...designer, land: { ...designer.land, slopeFaces: "N" }, items: [swale] });
    expect(down).not.toBe(up);
    expect([down, up]).toContain(flat);
  });
});

/* ---------------- gentle spots ---------------- */

describe("spots that belong to the painting", () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const over = (top: string, under: string, a: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  it("keeps the number at least 4.5 to 1 against its disc on the darkest ground of any season, and at dusk", () => {
    // the disc lets the painting through, so the test is the palest disc over the darkest things it can sit on
    for (const ground of ["#1f3a2a", "#2f5236", "#3a2f22", "#2e3470", "#8f8470", "#e2e6d8", "#cfe0a8"]) {
      expect(contrast(SPOT.ink, over(SPOT.paper, ground, SPOT.open)), ground).toBeGreaterThanOrEqual(4.5);
      expect(contrast(SPOT.ink, over(SPOT.brought, ground, SPOT.fill)), ground).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(SPOT.ink, "#fff0c0")).toBeGreaterThan(7);
  });

  it("draws a painted spot with a thin bark ring and warm ink, never a near-black ring, and yours as the strongest by gold", () => {
    const html = render({ spots, claimed, highlight: ["family"], spotStyle: "discs" });
    const group = html.match(/<g pointer-events="none" font-family="Newsreader[\s\S]*?<\/g><\/g>/)![0];
    expect(group).not.toMatch(/stroke="#2B2419"/);
    expect(group).toContain('stroke="#7a5230"');
    expect(group).toContain(`fill="${SPOT.ink}"`);
    expect(count(group, 'class="wr-spot wr-spot-first"')).toBe(2); // the pear is mine, the family tree is highlighted
    expect(group).toContain('stroke="#c99a3b"');
    expect(SPOT.ringWidth).toBeLessThan(0.2);
    expect(SPOT.scale).toBeLessThan(1);
    // an open spot is told by a fine quiet dash, a brought one by warmth
    expect(group).toContain("stroke-dasharray");
    expect(group).toContain(`fill="${SPOT.brought}"`);
  });

  it("leaves print as it was: black on white", () => {
    const ink = render({ ink: true, spots, claimed });
    const group = ink.match(/<g pointer-events="none" font-family="Newsreader[\s\S]*?<\/g><\/g>/)![0];
    expect(group).toContain('stroke="#2B2419"');
    expect(group).not.toContain("#7a5230");
    expect(group).not.toContain("radialGradient");
    expect(group).toContain('font-weight="700"');
  });
});

/* ---------------- the second look review ---------------- */

describe("the second look review", () => {
  const fx = fixtureItems();
  const group = (html: string, id: string) => html.match(new RegExp(`<g[^>]*data-item="${id}"[\\s\\S]*?</g>`))![0];

  it("dots a berry patch with fruit instead of filling it red", () => {
    const patch = { ...fx.find((i) => i.id === "comfrey")!, plantId: "wild-strawberry", qty: 120, area: { w: 16, h: 12 } };
    const html = render({ season: "summer" }, { ...plan, items: [patch] });
    const red = html.match(/<path d="([^"]+)" stroke="#c0392b"/)![1];
    expect(count(red, "h0")).toBeLessThan(120 * 0.45);
    expect(count(red, "h0")).toBeGreaterThan(20);
  });

  it("draws a sapling as three leaves, and no grey disc behind a bare tree", () => {
    const tree = fx.filter((i) => i.id === "apple1");
    const young = render({ years: 0, season: "summer" }, { ...plan, items: tree });
    const leaves = young.match(/class="wr-mark" data-r="[\d.]+"><path d="([^"]+)"/)![1];
    expect(count(leaves, "Z")).toBe(3);
    const winter = render({ years: 20, season: "winter" }, { ...plan, items: tree });
    expect(winter).toMatch(/fill="#a39784" fill-opacity="0\.05"/);
    expect(winter).not.toContain('fill-opacity="0.13"');
  });

  it("keeps a ring on the painting to soft gold, and a conifer to a soft green with a shadow", () => {
    const html = render({ years: 20 }, { ...plan, items: fx.filter((i) => i.id === "family") });
    expect(html).toContain('stroke="#c99a3b"');
    expect(html).not.toContain("#d9a23a");
    expect(group(html, "family")).toContain('fill="#3a4a2a"');
  });

  it("mixes three colors of leaf along a row of one kind of tree in autumn", () => {
    const html = render({ season: "autumn" }, { ...plan, items: fx.filter((i) => i.id === "fence-n") });
    const fills = new Set([...html.matchAll(/fill="(#[0-9a-f]{6})" fill-opacity="0\.9"/g)].map((m) => m[1]));
    expect(fills.size).toBeGreaterThan(20);
    // a birch alone is gold; in a row some are amber and some olive
    expect(render({ season: "autumn" }, { ...plan, items: [{ ...fx.find((i) => i.id === "fence-n")!, row: undefined, qty: 1 }] })).toContain("wr-mark");
  });

  it("lays a path as a slight S of stepping stones, never a ruled chain of dots", () => {
    const html = render();
    const paths = html.match(/<g pointer-events="none" class="wr-paths"[\s\S]*?<\/g>/)![0];
    expect(paths).not.toContain("stroke-dasharray");
    expect(paths).toMatch(/d="M[\d.]+ [\d.]+C/);
    expect(count(paths, "Z")).toBeGreaterThan(8);
  });

  it("shows the faint shape of a hedge along a bare land's line, until a fence is planted there", () => {
    const line = { ...plan.land, boundary: organicBoundary(100, 100, "bare"), boundarySoft: true };
    const bare = render({}, { ...plan, land: line, items: fx.filter((i) => i.id === "pond") });
    expect(bare).toContain("wr-hedge-hint");
    expect(render({}, { ...plan, land: line })).not.toContain("wr-hedge-hint");
    expect(render({ ink: true }, { ...plan, land: line, items: [] })).not.toContain("wr-hedge-hint");
    expect(render({}, { ...plan, items: [] })).not.toContain("wr-hedge-hint");
  });

  it("stands a potted tree on a small land in its pot, on a round of paving", () => {
    const tree = { ...designerItems().find((i) => i.id === "l2")!, at: { x: 2.5, y: 2.5 }, size: "potted" } as Item;
    const small = { ...plan, land: { ...plan.land, widthM: 5, depthM: 5, gate: { x: 2.5, y: 5 } }, items: [tree] };
    expect(render({}, small)).toContain("wr-paving");
    expect(render({}, small)).toContain("wr-pot");
    expect(render({}, small)).toContain("#b9643c");
    // the pot is drawn in print too, as two fine rings
    expect(render({ ink: true }, small)).toContain("wr-pot");
    expect(render({}, { ...plan, items: [{ ...tree, at: { x: 50, y: 50 } }] })).not.toContain("wr-pot");
    expect(render({}, { ...small, items: [{ ...tree, size: "bare-root" } as Item] })).not.toContain("wr-pot");
    expect(render({}, { ...small, items: [{ ...tree, size: "bare-root" } as Item] })).not.toContain("wr-paving");
  });

  it("tints the eve instead of washing it grey, and lights real mushrooms along the hedge and under the trees", () => {
    const html = render({ mood: "dusk" });
    expect(html).toMatch(/class="wr-dusk-veil"[^>]*mix-blend-mode:\s*multiply/);
    const caps = html.match(/class="wr-glowcaps"[\s\S]*?<\/g>/)![0];
    expect(caps).toContain("#f6e7b0");
    expect(caps).toContain("#9fd3c7");
    expect(caps).not.toContain("#7ff0c8");
    expect(count(caps.match(/stroke="#f6e7b0" stroke-width="0\.72"[^>]*>/) ? caps.match(/<path d="([^"]+)" stroke="#f6e7b0" stroke-width="0\.72"/)![1] : "", "h0")).toBeGreaterThanOrEqual(12);
    expect(count(html, 'class="wr-fireflies wr-ff-')).toBe(6);
    expect(count(html, 'class="wr-lantern"')).toBeGreaterThan(2);
  });

  it("draws the name card as warm paper with a forest button, and a claimed grove with a hand-drawn gold loop", () => {
    const card = renderToStaticMarkup(h("svg", null, h(Callout, { x: 50, y: 50, clear: 3, lines: ["The pear by the pond"], size: 3, w: 100, d: 100, action: { label: "Open this gift", minH: 5, run: () => {} } } as never)));
    expect(card).toContain('fill="#fbf6ea"');
    expect(card).toContain('fill="#2f5236"');
    expect(card).toContain("--wr-serif");
    // the button is the page's own secondary pill: outlined, in mono capitals
    expect(card).toMatch(/<rect[^>]*fill="#fbf6ea" stroke="#2f5236"/);
    // (set in capitals by the style, so the words themselves stay as they were written)
    expect(card).toContain(">Open this gift</text>");
    expect(card).toMatch(/text-transform:\s*uppercase/);
    expect(card).toContain("--wr-mono");
    expect(card).not.toContain("NaN");
    expect(card).not.toContain('fill="#FFFDF6" stroke');
    const claimedHtml = render({ claimed: { oaks: { label: "x", full: false } } });
    expect(claimedHtml).toContain('stroke="#c99a3b"');
    expect(claimedHtml).not.toContain('stroke="#B8741A"');
  });
});

describe("names that never lie over each other", () => {
  const boxes = (html: string, size: number) =>
    [...html.matchAll(/<text[^>]*x="([\d.]+)" y="([\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([\s\S]*?)<\/text>/g)]
      .filter((m) => /[a-z]{3}/.test(m[4]))
      .map((m) => {
        const lines = m[4].includes("<tspan") ? [...m[4].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((t) => t[1]) : [m[4]];
        const wide = Math.max(...lines.map((l) => l.length)) * size * 0.4;
        const x0 = m[3] === "middle" ? Number(m[1]) - wide / 2 : m[3] === "start" ? Number(m[1]) : Number(m[1]) - wide;
        return { text: lines.join(" "), x0, x1: x0 + wide, y0: Number(m[2]) - size * 0.8, y1: Number(m[2]) + size * 0.25 + (lines.length - 1) * size };
      });

  it("writes no two names over each other, even on a land of hundreds of plants", () => {
    const html = render({ showLabels: true });
    const size = Number(html.match(/font-family="Caveat[^"]*" font-size="([\d.]+)"/)![1]);
    const b = boxes(html, size);
    expect(b.length).toBeGreaterThan(6);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(b[i].x0 < b[j].x1 && b[i].x1 > b[j].x0 && b[i].y0 < b[j].y1 && b[i].y1 > b[j].y0, `${b[i].text} / ${b[j].text}`).toBe(false);
  });

  it("names places and the great trees first, and the rest only as the person zooms in", () => {
    const whole = render({ showLabels: true });
    for (const t of ["The house", "The pond", "The mound", "The family tree"]) expect(whole, t).toContain(t);
    // a fence row and a small fruit tree wait for a closer look
    expect(whole).not.toContain("The north fence");
    const near = renderToStaticMarkup(h(MapFrame, { land: { widthM: 100, upIs: "N" } }, h(LandMap, { plan, season: "summer", years: 20, showLabels: true, callout: false } as never)));
    expect(near).toContain("The house");
    // a short plan is small enough to name everything at once
    const few = render({ showLabels: true }, { ...plan, items: fixtureItems().filter((i) => ["apple1", "pear1", "house"].includes(i.id)) });
    expect(few).toContain("The apple by");
  });

  it("wraps a long name onto a second line before it is ever cut", () => {
    const long = { ...fixtureItems().find((i) => i.id === "bath")!, label: "the clay bath house by the old pear" };
    const html = render({ showLabels: true }, { ...plan, items: [long] });
    expect(count(html, "<tspan")).toBe(2);
    expect(html).not.toContain("...");
    expect(html).toContain("The clay bath house");
    const short = render({ showLabels: true }, { ...plan, items: [{ ...long, label: "the bath" }] });
    expect(short).not.toContain("<tspan");
  });

  it("never sets a name smaller than about nine pixels on a phone", () => {
    const html = render({ showLabels: true });
    const size = Number(html.match(/font-family="Caveat[^"]*" font-size="([\d.]+)"/)![1]);
    expect(size * (390 / 100)).toBeGreaterThanOrEqual(9);
    const spotsHtml = render({ spots, claimed, spotStyle: "discs" });
    for (const m of spotsHtml.matchAll(/<text[^>]*font-size="([\d.]+)"/g)) expect(Number(m[1]) * 3.9, m[0]).toBeGreaterThanOrEqual(9);
  });
});

describe("small pictures in the map's own hand", () => {
  it("paints a library card from its marks with the map itself: no names, no taps, no gate", () => {
    const thumb = thumbOf({ land: designer.land, items: designer.items } as never);
    const p = planFromThumb(thumb);
    expect(p.land.widthM).toBe(80);
    // a card made today carries the design itself; an older card has only its marks and lines
    expect(p.items.length).toBe(thumb.items!.length);
    const old = planFromThumb({ ...thumb, items: undefined });
    expect(old.items.length).toBe(thumb.marks.length + thumb.lines.length);
    const html = renderToStaticMarkup(h(MapThumb, { thumb }));
    expect(html).toContain('class="wr-map"');
    // a card's picture has no words of its own (the card names it): it is kept from a screen reader, never an unnamed image
    expect(html).not.toContain('role="img"');
    expect(html).toContain('aria-hidden="true"');
    expect(render({ label: "The land" })).toContain('role="img"');
    expect(html).not.toContain('role="button"');
    expect(html).toContain("wr-property-line");
    expect(html).toContain('data-line="creek"');
    expect(count(html, 'class="wr-mark"')).toBeGreaterThan(8);
    expect(html).not.toContain("<text");
  });

  it("draws one plant's crown for a list, and the same tree small when it is young", () => {
    const icon = (props: Record<string, unknown>) => renderToStaticMarkup(h(CrownIcon, props as never));
    expect(icon({ plantId: "apple" })).toContain('aria-hidden="true"');
    expect(icon({ plantId: "apple" })).toContain('width="32"');
    expect(icon({ plantId: "siberian-cedar" })).not.toBe(icon({ plantId: "apple" }));
    expect(icon({ layer: 8 })).toContain("<svg");
    expect(icon({ plantId: "apple", fill: 0.2 })).not.toBe(icon({ plantId: "apple", fill: 1 }));
    expect(icon({ plantId: "comfrey" })).toContain("<path");
  });

  it("cuts the map to the land round one tree when asked", () => {
    const html = render({ focus: { at: { x: 44, y: 44 }, radiusM: 10 } });
    expect(html).toContain('viewBox="34 34 20 20"');
    expect(html).toContain("aspect-ratio:1 / 1");
    expect(render()).toContain('viewBox="0 0 100 100"');
  });

  it("has the paintings this round added", () => {
    const kinds = new Set(Object.values(SPRITES).map((s) => s.k));
    for (const k of ["sapling", "pot", "stones", "mound", "gate"]) expect(kinds, k).toContain(k);
    expect(SPRITES["mound.1"]).toBeDefined();
    expect(SPRITES["gate.0"].r[2]).toBeGreaterThan(SPRITES["gate.0"].r[3] * 1.5);
  });
});

describe("the last look review", () => {
  const organic = { ...plan, land: { ...plan.land, boundary: organicBoundary(100, 100, "test"), boundarySoft: true } };

  it("carries what each thing is into a library card, so the card paints the design and not another land", () => {
    // (the fixture's fence follows the land's own rectangle, so that is the land the card is made from)
    const thumb = thumbOf({ land: plan.land, items: plan.items } as never);
    expect(thumb.items!.length).toBe(plan.items.length);
    expect(thumbOf({ land: organic.land, items: plan.items } as never).soft).toBe(true);
    expect(planFromThumb(thumbOf({ land: organic.land, items: plan.items } as never)).land.boundarySoft).toBe(true);
    // a row keeps its two ends, a grove its width and depth, and every thing its role
    const row = thumb.items!.find((t) => t.r === "fence-tree")!;
    expect(row.to).toBeDefined();
    expect(row.q).toBeLessThanOrEqual(60);
    expect(thumb.items!.find((t) => t.r === "great-tree" && t.a)).toBeDefined();
    const p = planFromThumb(thumb);
    expect(p.items.map((i) => i.role)).toEqual(plan.items.map((i) => i.role));
    const html = renderToStaticMarkup(h(MapThumb, { thumb }));
    // one home, as in the design, and the hedge as a hedge
    expect(count(html, "data-look=")).toBe(count(render(), "data-look="));
    expect(html).toContain("wr-hedge-ring");
    expect(html).not.toContain("<text");
    expect(html).not.toContain('role="button"');
  });

  it("stands every potted plant of the smallest starter in a pot, on paving, with no gate and no meadow", () => {
    const pot = STARTERS.find((st) => st.id === "pot")!;
    const land = { ...plan.land, widthM: pot.widthM, depthM: pot.depthM, gate: { x: pot.widthM / 2, y: pot.depthM }, boundary: undefined };
    const items = pot.itemsFor(land as never).map((it, i) => ({ ...it, id: `p${i}`, touchedBy: "a", touchedAt: "" })) as unknown as Item[];
    const small = { ...plan, land, items };
    expect(potLand(small)).toBe(true);
    const wide = render();
    for (const ink of [false, true]) {
      const html = render({ ink }, small);
      expect(count(html, 'class="wr-pot"'), `ink ${ink}`).toBe(items.length);
      expect(html).toContain("wr-paving");
      // nothing of the gate's drawing is on the pot's land
      expect(html.length).toBeLessThan(wide.length);
    }
    // the key lists the pot and nothing that is not drawn
    const key = renderToStaticMarkup(h(MapKey, { plan: small } as never));
    expect(key).toContain("A plant in its pot");
    expect(key).not.toContain("The pond");
    expect(key).not.toContain("living fence");
    expect(keyFacts(small).has).toMatchObject({ pot: true, pond: false, row: false, grove: false });
    // the same plants on a wide land are not a pot's land
    expect(potLand({ ...plan, items })).toBe(false);
    expect(keyFacts(plan).has).toMatchObject({ pot: false, pond: true, row: true, grove: true, tree: true });
  });

  it("finds where the hedge runs: along the edge where a fence row is, open at the gate, and not for a stub", () => {
    const square = [0, 1, 2, 3].flatMap((k) => Array.from({ length: 25 }, (_, j) => [{ x: j * 4, y: 0 }, { x: 100, y: j * 4 }, { x: 100 - j * 4, y: 100 }, { x: 0, y: 100 - j * 4 }][k]));
    const north = { a: { x: 4, y: 3 }, b: { x: 96, y: 3 } };
    const runs = hedgeRuns(square, [north], { x: 50, y: 100 }, 1)!;
    expect(runs).toHaveLength(1);
    // it stands as far inside the line as the row does, and only along the north side
    for (const q of runs[0]) expect(q.y).toBeLessThan(12);
    expect(runs[0][Math.floor(runs[0].length / 2)].y).toBeCloseTo(3, 0);
    // all four sides: one ring, open at the gate
    const all = hedgeRuns(square, [north, { a: { x: 97, y: 4 }, b: { x: 97, y: 96 } }, { a: { x: 96, y: 97 }, b: { x: 4, y: 97 } }, { a: { x: 3, y: 96 }, b: { x: 3, y: 4 } }], { x: 50, y: 100 }, 1)!;
    expect(all).toHaveLength(1);
    for (const q of all[0]) expect(Math.hypot(q.x - 50, q.y - 100)).toBeGreaterThan(5);
    expect(hedgeRuns(square, [], { x: 50, y: 100 }, 1)).toBeNull();
    // a fence set far inside the land is no hedge along its edge, and a stretch too short to read is left out
    expect(hedgeRuns(square, [{ a: { x: 30, y: 50 }, b: { x: 70, y: 50 } }], { x: 50, y: 100 }, 1)).toBeNull();
    expect(hedgeRuns(square, [{ a: { x: 40, y: 3 }, b: { x: 48, y: 3 } }], { x: 50, y: 100 }, 1, 40)).toBeNull();
    // a fence planted in stretches is one hedge: a short way between two stretches is closed, a long one is left open
    const west = { a: { x: 4, y: 3 }, b: { x: 40, y: 3 } };
    const east = (from: number) => ({ a: { x: from, y: 3 }, b: { x: 96, y: 3 } });
    expect(hedgeRuns(square, [west, east(60)], { x: 50, y: 100 }, 1, 0, 0)).toHaveLength(2);
    expect(hedgeRuns(square, [west, east(60)], { x: 50, y: 100 }, 1, 0, 14)).toHaveLength(1);
    expect(hedgeRuns(square, [west, east(80)], { x: 50, y: 100 }, 1, 0, 14)).toHaveLength(2);
    // and the way through at the gate is never closed
    expect(hedgeRuns(square, [west, east(60)], { x: 50, y: 0 }, 1, 0, 30)).toHaveLength(2);
  });

  it("paints the living fence once along the whole edge, in color and in print, with every plant still drawn", () => {
    const fence = fixtureItems().filter((i) => i.role === "fence-tree" || i.role === "fence-shrub");
    const marks = fence.filter((i) => i.row).reduce((n, i) => n + plantPoints(i).length, 0);
    for (const ink of [false, true]) {
      const html = render({ ink }, { ...plan, items: fence });
      expect(count(html, 'class="wr-hedge-ring"')).toBe(1);
      expect(html).not.toContain("data-hedge");
      expect(count(html, 'class="wr-mark"')).toBeGreaterThanOrEqual(marks);
    }
    // the band is leaf by the clump (closed shapes), never one ruled stroke
    const ring = render({}, { ...plan, items: fence }).match(/class="wr-hedge-ring"[\s\S]*?<\/g>/)![0];
    expect(count(ring, "Z")).toBeGreaterThan(100);
    expect(ring).not.toContain("stroke-width");
  });

  it("draws a creek and a swale as flowing curves: no straight piece in the water, the moss or the earth", () => {
    const html = render({}, designer);
    for (const kind of ["creek", "swale"]) {
      const g = html.match(new RegExp(`data-line="${kind}"[\\s\\S]*?</g>`))![0];
      const bands = [...g.matchAll(/<path d="(M[^"]+Z)"/g)].map((m) => m[1]);
      expect(bands.length, kind).toBeGreaterThan(3);
      for (const d of bands) expect(d, kind).not.toMatch(/L/);
    }
    // the water's edge is a soft breath of blue, and the old hard edge color is gone
    const creek = html.match(/data-line="creek"[\s\S]*?<\/g>/)![0];
    expect(creek).toContain("#6f9fae");
    expect(creek).not.toContain("#4f8798");
  });

  it("marks the family tree with one soft gold ring under its crown, and the property line with a fine bark dash", () => {
    const html = render();
    expect(count(html, 'class="wr-family"')).toBe(1);
    const fam = html.match(/<circle class="wr-family"[^>]*>/)![0];
    expect(fam).toContain('stroke="#c99a3b"');
    expect(fam).toContain('fill-opacity="0.08"');
    expect(render({ ink: true })).not.toContain("wr-family");
    const line = render({}, organic).match(/<path[^>]*class="wr-property-line"[^>]*>/)![0];
    expect(line).toContain('stroke-opacity="0.7"');
    expect(render({}, organic)).not.toContain("#8a7a52");
  });

  it("never lets a place push its own name away, while another place still does", () => {
    const req = [{ id: "house", text: "The house", x: 50, y: 50, clear: 4 }];
    const own = placeLabels(req, 2, [{ id: "house", x0: 44, y0: 44, x1: 56, y1: 58 }], { w: 100, d: 100 }, { drop: true });
    expect(own.get("house")!.y).toBeGreaterThan(50);
    const pond = placeLabels(req, 2, [{ id: "pond", x0: 40, y0: 53, x1: 60, y1: 70 }], { w: 100, d: 100 }, { drop: true });
    // the name moves off the pond: above the house, not below it
    expect(pond.get("house")!.y).toBeLessThan(50);
  });

  it("thins a printed patch of very small plants to a light stipple", () => {
    const patch = { ...designerItems().find((i) => i.id === "l2")!, id: "berries", layer: 5, plantId: "strawberry", at: { x: 50, y: 50 }, area: { w: 16, h: 12 }, qty: 400 } as Item;
    const ink = render({ ink: true }, { ...plan, items: [patch] });
    const color = render({}, { ...plan, items: [patch] });
    expect(count(color, 'class="wr-mark"')).toBe(plantPoints(patch).length);
    expect(count(ink, 'class="wr-mark"')).toBeLessThanOrEqual(80);
    expect(count(ink, 'class="wr-mark"')).toBeGreaterThan(30);
  });
});

describe("art round 8: the family grove, the printed names, quiet marks", () => {
  const fam = fixtureItems().find((i) => i.role === "family-tree")!;
  const grove = { ...fixtureItems().find((i) => i.role === "mound")!, id: "grove", role: "zone", label: "the family grove", grove: true, at: fam.at, area: { w: 26, h: 17 } } as Item;
  const withGrove = { ...plan, items: [...plan.items, grove] };
  const groveOf = (html: string) => html.match(/<g[^>]*data-grove="true"[\s\S]*?<\/g>/)![0];

  it("paints the grove as a clearing with no line round it, no ring and no dashed circles, in every season", () => {
    for (const season of SEASONS) {
      const g = groveOf(render({ season }, withGrove));
      expect(g, season).not.toContain("<circle");
      expect(g, season).not.toContain("stroke-dasharray");
      // every wash is a fill with no stroke; only the grass blades and the flowers are strokes
      for (const m of g.matchAll(/<path[^>]*fill="#[0-9a-f]{6}"[^>]*>/g)) expect(m[0], season).not.toContain("stroke=");
      expect(g, season).not.toContain("#B8741A");
      expect(g, season).not.toContain("#c99a3b");
    }
    // the seasons differ, and the edge is the same wandering edge in each
    expect(groveOf(render({ season: "winter" }, withGrove))).not.toBe(groveOf(render({ season: "summer" }, withGrove)));
    // an edge that wanders: many curves, far from an ellipse of four arcs
    expect(count(groveOf(render({}, withGrove)).match(/<path d="([^"]+)"/)![1], "Q|C")).toBeGreaterThan(20);
  });

  it("stands the family tree on a trodden round in its grove, and keeps the soft gold ring where there is no grove", () => {
    const html = render({}, withGrove);
    expect(html).toContain('data-trodden="true"');
    expect(html).not.toMatch(/<circle class="wr-family"/);
    expect(html.indexOf('data-grove="true"')).toBeLessThan(html.indexOf('data-trodden="true"'));
    expect(render()).toMatch(/<circle class="wr-family"/);
    expect(render()).not.toContain("data-trodden");
    // a family tree outside the grove keeps its ring
    const far = { ...plan, items: [...plan.items, { ...grove, at: { x: 12, y: 88 }, area: { w: 8, h: 6 } } as Item] };
    expect(render({}, far)).toMatch(/<circle class="wr-family"/);
  });

  it("draws the grove in ink as one fine line and a few grass flicks, with no fill and no circles", () => {
    const g = groveOf(render({ ink: true }, withGrove));
    expect(g).toContain('fill="none"');
    expect(g).toContain('stroke="#2B2419"');
    expect(g).not.toContain("<circle");
    expect(count(g, "<path")).toBe(2);
  });

  it("writes the gate and the family grove on a printed map in the hand, and nowhere else", () => {
    const ink = render({ ink: true, spots }, withGrove);
    expect(ink).toMatch(/font-family="Caveat[^"]*"[^>]*>(?:(?!<\/g>)[\s\S])*>The gate</);
    expect(ink).toContain(">The family grove<");
    expect(render({ ink: true })).toContain(">The gate<");
    expect(render({ ink: true })).not.toContain("family grove");
    // a grove the family named keeps its own name
    expect(render({ ink: true }, { ...plan, items: [...plan.items, { ...grove, label: "grandmother's clearing" } as Item] })).toContain(">Grandmother&#x27;s clearing<");
    for (const html of [render({}, withGrove), render({ ink: true, showGate: false }, plan)]) expect(html).not.toContain(">The gate<");
    // the names lie on no numbered disc
    const texts = [...ink.matchAll(/<text[^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>The (gate|family grove)</g)];
    expect(texts).toHaveLength(2);
  });

  it("lists the gate in the key wherever a map draws one, and shows the grove's swatch as the grove", () => {
    const key = renderToStaticMarkup(h(MapKey, { plan: withGrove }));
    expect(key).toContain("The gate, where the way in begins");
    const row = key.match(/<li[^>]*>(?:(?!<\/li>)[\s\S])*family grove(?:(?!<\/li>)[\s\S])*<\/li>/)![0];
    expect(count(row, "<path")).toBeGreaterThan(3);
    expect(row).not.toContain("stroke-dasharray");
    const inkRow = renderToStaticMarkup(h(MapKey, { plan: withGrove, ink: true })).match(/<li[^>]*>(?:(?!<\/li>)[\s\S])*family grove(?:(?!<\/li>)[\s\S])*<\/li>/)![0];
    // in ink: the clearing's line and grass, and the trees that stand in it, with no fill of color
    expect(count(inkRow, "<path")).toBeGreaterThan(2);
    expect(inkRow).not.toContain("data-trodden");
    // in color the family tree stands on its trodden round, in the swatch as on the land
    expect(row).toContain('data-trodden="true"');
  });

  it("carries the grove's mark into a library card, so the card paints the clearing and not a plain named patch", () => {
    const thumb = thumbOf({ land: plan.land, items: withGrove.items } as never);
    expect(thumb.items!.filter((t) => t.g === 1)).toHaveLength(1);
    expect(planFromThumb(thumb).items.filter((i) => i.grove === true)).toHaveLength(1);
    const html = renderToStaticMarkup(h(MapThumb, { thumb }));
    expect(html).toContain('data-grove="true"');
    expect(html).toContain('data-trodden="true"');
    // a design with no grove has no mark
    expect(thumbOf({ land: plan.land, items: plan.items } as never).items!.some((t) => t.g)).toBe(false);
  });

  it("draws other people's spots as small plain dots when asked, and a private place as a quiet mark in bark", () => {
    const faint = render({ spots, spotStyle: "faint" });
    expect(faint).toContain("wr-spot-faint");
    const dots = faint.match(/<g class="wr-spot-dots wr-spot-faint"[\s\S]*?<\/g>/)![0];
    expect(dots).toContain('stroke="#8a7a55"');
    expect(dots).toContain('stroke-opacity="0.5"');
    expect(count(dots, "<path")).toBe(1);
    expect(render({ spots, spotStyle: "dots" })).not.toContain("wr-spot-faint");
    expect(render({ spots, spotStyle: "faint", ink: true })).not.toContain("wr-spot-faint");
    const pin = renderToStaticMarkup(h("svg", null, h(PinsLayer, { pins: [{ id: "a", at: { x: 40, y: 40 }, kind: "place", label: "Cot" }], s: 1, size: 3, w: 100 } as never)));
    expect(pin).toContain("wr-pin-place");
    expect(pin).toContain('stroke="#7a5230"');
    expect(pin).not.toContain("a2 2 0 1 1");
    expect(pin).toContain(">Cot<");
    const note = renderToStaticMarkup(h("svg", null, h(PinsLayer, { pins: [{ id: "a", at: { x: 40, y: 40 }, kind: "note" }], s: 1, size: 3, w: 100 } as never)));
    expect(note).toContain("a2 2 0 1 1");
  });

  it("draws the walk from the gate dark enough to follow over the map's greens, on a casing of paper", () => {
    const lum = (hex: string) => {
      const v = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const ratio = (x: string, y: string) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    // the meadow and the leaf greens: the bark itself is 3 to 1 or more
    for (const green of ["#a9c97a", "#b9d68f", "#5f8a42", "#74a04c", "#8ab45a"]) expect(ratio(WALK_BARK, green), green).toBeGreaterThanOrEqual(3);
    // the darkest hedge and forest greens: there the paper casing carries the line
    for (const dark of ["#3f6a40", "#4d7a3c", "#2f5236"]) expect(Math.max(ratio(WALK_BARK, dark), ratio(WALK_CASING, dark)), dark).toBeGreaterThanOrEqual(3);
    const html = renderToStaticMarkup(h("svg", null, h(WhereOverlay, { unit: 1, gate: { x: 50, y: 99 }, spots: [{ id: "a", n: 4, at: { x: 30, y: 40 } }], ringed: "a" } as never)));
    const lines = html.match(/<g[^>]*data-gate-lines[\s\S]*?<\/g><\/g>/)![0];
    expect(lines).toContain(`stroke="${WALK_BARK}"`);
    expect(lines).toContain('stroke="#fffaf0"');
    expect(lines).toContain("stroke-dasharray");
    expect(lines).not.toContain("#B8741A");
    // the ring round a tapped spot, and my own disc, each lie on paper
    expect(count(html, 'stroke="#fffaf0"')).toBeGreaterThanOrEqual(3);
    const ink = renderToStaticMarkup(h("svg", null, h(WhereOverlay, { unit: 1, gate: { x: 50, y: 99 }, spots: [{ id: "a", n: 4, at: { x: 30, y: 40 } }], ringed: "a", ink: true } as never)));
    expect(ink).not.toContain("#fffaf0");
  });
});

describe("a map drawn as a window on the land keeps the keyboard to what it shows (lane 4, CP-F2)", () => {
  const win = { x: 40, y: 40, w: 30, h: 20 };
  const foot = (o: Partial<Parameters<typeof footInWindow>[0]>) => ({ id: "a", shape: "box" as const, cx: 0, cy: 0, rx: 2, ry: 1, angle: 0, first: { x: 0, y: 0 }, crown: 0, kind: "place" as const, ...o });
  it("a thing wholly outside the window is out, one with any part inside is in", () => {
    expect(footInWindow(foot({ cx: 10, cy: 10 }), win)).toBe(false);
    expect(footInWindow(foot({ cx: 55, cy: 50 }), win)).toBe(true);
    // its box reaches over the left edge by a meter
    expect(footInWindow(foot({ cx: 39, cy: 50, rx: 2 }), win)).toBe(true);
    expect(footInWindow(foot({ cx: 37, cy: 50, rx: 2 }), win)).toBe(false);
  });
  it("a box turned a quarter swaps its sides, and one turned at a slant is read by its half diagonal", () => {
    // 10 by 1, its middle 4 m left of the window: in when it lies along x, out when turned upright
    expect(footInWindow(foot({ cx: 36, cy: 50, rx: 5, ry: 0.5 }), win)).toBe(true);
    expect(footInWindow(foot({ cx: 36, cy: 50, rx: 5, ry: 0.5, angle: 90 }), win)).toBe(false);
    expect(footInWindow(foot({ cx: 36, cy: 50, rx: 5, ry: 0.5, angle: 30 }), win)).toBe(true);
    // a long thin thing at a slant reaches as far as it does, no further: a 30 m swale at 45 degrees whose half diagonal
    // (15 m) would reach 3 m into the window, while its turned box stops 0.7 m short of it (the read of PR 101)
    expect(footInWindow(foot({ cx: 28, cy: 50, rx: 15, ry: 1, angle: 45 }), win)).toBe(false);
    expect(footInWindow(foot({ cx: 30, cy: 50, rx: 15, ry: 1, angle: 45 }), win)).toBe(true);
  });
  it("a shape of its own is read by its ring, not its box", () => {
    const ring = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
    expect(footInWindow(foot({ cx: 50, cy: 50, rx: 30, ry: 30, ring }), win)).toBe(false);
    expect(footInWindow(foot({ cx: 10, cy: 10, ring: ring.map((p) => ({ x: p.x + 30, y: p.y + 30 })) }), win)).toBe(true);
  });
});

import { gateNameBoxes } from "../../client/src/components/wedding/map/where";
describe("on paper the numbers keep clear of the gate and its name (lane 4, CP-F12)", () => {
  const gate = { x: 50, y: 90 };
  const keep = gateNameBoxes(gate, 1);
  const clear = (p: { x: number; y: number }, r: number) => keep.every((b) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1)) >= r);
  it("a stake on the gate, and one under its name, are moved off them on a leader line", () => {
    const wishes = [
      { id: "on", x: 50, y: 90 },
      { id: "name", x: 52, y: 86 },
      { id: "far", x: 20, y: 20 },
    ];
    const m = planSpots(wishes, 1.8, "print", { w: 100, d: 100 }, keep);
    for (const id of ["on", "name"]) {
      const p = m.get(id)!;
      expect(clear(p, 1.8)).toBe(true);
      expect(p.from).toBeDefined();
    }
    // what is not near the gate stays on its stake
    expect(m.get("far")).toMatchObject({ x: 20, y: 20, from: undefined });
  });
  it("with nothing to keep clear, the same stakes print as before", () => {
    const wishes = [{ id: "on", x: 50, y: 90 }];
    expect(planSpots(wishes, 1.8, "print", { w: 100, d: 100 }).get("on")).toMatchObject({ x: 50, y: 90 });
  });
  it("the name's box is above the marker, about as wide as its letters", () => {
    const [ring, name] = keep;
    expect(ring.x0).toBeLessThan(gate.x);
    expect(name.y1).toBeLessThan(gate.y);
    expect(name.x1 - name.x0).toBeGreaterThan(8 * 3.4 * 0.45);
  });
});

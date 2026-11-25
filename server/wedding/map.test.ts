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
import { layerOf } from "../../shared/wedding/land";
import { ROLE_KIND, SEASONS, YEARS, type Item } from "../../shared/wedding/types";
import { footOf } from "../../client/src/components/wedding/map/model";
import { designerItems, designerPlan, fixtureItems, fixturePlan } from "./map.fixture";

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
    expect(html).not.toContain("#B8741A");
    expect(render({}, designer)).toContain("#B8741A");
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
    const radius = (years: number) => Number(render({ years }, { ...designer, items: [one(1)] }).match(/data-layer="1"><circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)"/)![1]);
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
    for (const t of ["Tall tree, layer 1", "Water plant, layer 9", "A creek", "A swale", "A path", "A spring or well", "A water tank", "A reed bed for greywater", "A compost toilet or septic", "Compost", "A home for wildlife", "A building", "A named area", "The property line", "A picture of the real land"]) expect(full).toContain(t);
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
    expect(renderToStaticMarkup(h(MapKey, { plan }))).toBe(renderToStaticMarkup(h(MapKey, {})));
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

/*
 * Ruling bodies as a tag on each plant: the data (only plants the books name,
 * only the bodies the canon panel names), the chip's accessible name, the
 * filter, the card around the home with and without tagged plants, and the
 * words (every ruling line says "the books", none claims an effect).
 */

import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { RULING_BODIES, RULING_PANEL } from "../../shared/wedding/canon";
import { PLANTS, RULED_BY, plantById } from "../../shared/wedding/plants";
import { AROUND, RULING_ORDER, RULING_TAG, aroundTheHome, rulingLabel, rulingName, sideOf } from "../../shared/wedding/ruling";
import type { Item } from "../../shared/wedding/types";
import { starterLand } from "../../shared/wedding/starters";

(globalThis as { React?: unknown }).React = React;

import AroundHome from "../../client/src/components/wedding/plan/AroundHome";
import Palette, { ruledGroups } from "../../client/src/components/wedding/plan/Palette";
import { RulingChip, RulingFilter, rulingDefault } from "../../client/src/components/wedding/plan/ruling";
import { paletteFor } from "../../client/src/components/wedding/plan/helpers";

const item = (over: Partial<Item>): Item => ({ id: "x", role: "layer-plant", layer: 2, label: "a plant", qty: 1, when: "day", gift: { open: true }, touchedBy: "a", touchedAt: "", at: { x: 50, y: 50 }, ...over }) as Item;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/&#x27;/g, "'");

describe("ruling bodies as a tag on each plant: the data", () => {
  it("tags only plants that exist, and only with a body the canon panel names", () => {
    const named = new Set(RULING_BODIES.map((b) => b.id));
    for (const [id, body] of Object.entries(RULED_BY)) {
      expect(plantById(id), id).toBeDefined();
      expect(named.has(body), `${id} -> ${body}`).toBe(true);
    }
    // the field is on the plant, and nowhere else
    expect(PLANTS.filter((p) => p.ruling).map((p) => p.id).sort()).toEqual(Object.keys(RULED_BY).sort());
  });

  it("tags a plant only when the books name it: every tagged plant matches a plant the books list under that body", () => {
    for (const p of PLANTS.filter((x) => x.ruling)) {
      const body = RULING_BODIES.find((b) => b.id === p.ruling)!;
      const text = `${p.name} | ${p.latin ?? ""}`.toLowerCase();
      const ok = body.plants.some((bp) => !bp.not?.some((w) => text.includes(w)) && bp.match.some((w) => new RegExp(`(^|[^a-z])${w}($|[^a-z])`).test(text)));
      expect(ok, `${p.id} is not a plant the books list for ${p.ruling}`).toBe(true);
    }
  });

  it("leaves a plant that merely shares a family untagged, and keeps to the five bodies", () => {
    for (const id of ["bunching-onion", "garlic-chives", "black-pepper", "rosemary", "lilac"]) expect(plantById(id)?.ruling, id).toBeUndefined();
    expect(RULING_ORDER).toEqual(RULING_BODIES.map((b) => b.id));
    expect(plantById("garlic")?.ruling).toBe("mars");
    expect(plantById("sunflower")?.ruling).toBe("sun");
    // the source chapter sits with the data
    expect(RULING_PANEL.source[0]).toBe("Book 4, Co-Creation: A secret science");
    expect(RULING_TAG.source).toBe(RULING_PANEL.source[0]);
  });
});

describe("the chip", () => {
  it("has an accessible name in words, and a drawn glyph that is hidden from a screen reader", () => {
    expect(rulingLabel("venus")).toBe("Ruled by Venus, the books say");
    expect(rulingLabel("sun")).toBe("Ruled by the Sun, the books say");
    expect(rulingName("moon")).toBe("the Moon");
    for (const id of RULING_ORDER) {
      const html = renderToStaticMarkup(h(RulingChip, { id }));
      expect(html).toContain(`aria-label="${rulingLabel(id)}"`);
      expect(html).toContain("<svg");
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toMatch(/<img|emoji/);
    }
  });

  it("is on by default for a wedding design and off for a land design", () => {
    expect(rulingDefault("wedding")).toBe(true);
    expect(rulingDefault("land")).toBe(false);
    // a wedding's plan has no kind (only a land design stores one), and a couple already together is a wedding's rite
    expect(rulingDefault(undefined)).toBe(true);
    expect(rulingDefault("together")).toBe(true);
  });
});

describe("the filter", () => {
  const land = starterLand({ id: "hectare", widthM: 100, depthM: 100, organic: true }, "temperate");
  const groups = paletteFor(land, "land");
  const names = (html: string) => text(html);

  it("is one pressed-state chip per body", () => {
    const html = renderToStaticMarkup(h(RulingFilter, { value: "mars", onChange: () => {} }));
    expect(html.match(/<button/g)).toHaveLength(5);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain("By ruling body");
  });

  it("offers, for one body, only the plants the books name for it that suit the land, each placed already named", () => {
    const mars = ruledGroups("mars", groups, land);
    expect(mars).toHaveLength(1);
    const ids = mars[0].entries.map((e) => (e.choice.kind === "layer" ? e.choice.plantId : ""));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(plantById(id)?.ruling).toBe("mars");
    expect(ids).toContain("garlic");
    expect(ids).not.toContain("mint");
    // a plant that does not suit the land is not offered
    expect(ruledGroups("mars", groups, { ...land, climate: "tropical", zone: 12 }).flatMap((g) => g.entries).map((e) => e.key)).not.toContain("ruled:garlic");
  });

  it("shows the chip on a filtered tile when tags are on, and not when they are off", () => {
    const g = ruledGroups("mercury", groups, land);
    const render = (ruling: boolean) => renderToStaticMarkup(h(Palette, { groups: g, choice: null, onChoose: () => {}, onGift: () => {}, layout: "column", ruling }));
    expect(render(true)).toContain("data-ruling=\"mercury\"");
    expect(render(false)).not.toContain("data-ruling");
    // "By ruling body" is offered in Custom features (lane 4), after that group's own entries
    const all = names(renderToStaticMarkup(h(Palette, { groups, choice: null, onChoose: () => {}, onGift: () => {}, layout: "column", ruling: false })));
    expect(all).toContain("By ruling body");
    expect(all.indexOf("By ruling body")).toBeGreaterThan(all.indexOf("Custom features"));
    expect(all.indexOf("By ruling body")).toBeLessThan(all.indexOf("Spring or well"));
    // the strip for a phone carries it too
    const strip = renderToStaticMarkup(h(Palette, { groups: g, choice: null, onChoose: () => {}, onGift: () => {}, layout: "strip", ruling: true }));
    expect(strip).toContain("data-ruling=\"mercury\"");
  });
});

describe("around the home, as the books tell it", () => {
  const plan = demoDocs().plan;

  it("says which side of the house each tagged plant stands on, and where the books speak of it", () => {
    const items = [
      item({ id: "h", role: "house", label: "House", at: { x: 50, y: 50 } }),
      item({ id: "a", role: "layer-plant", plantId: "mint", label: "Mint", at: { x: 50, y: 20 } }),
      item({ id: "b", role: "layer-plant", plantId: "garlic", label: "Garlic", at: { x: 80, y: 50 }, qty: 4 }),
      item({ id: "c", role: "layer-plant", plantId: "rosemary", label: "Rosemary", at: { x: 10, y: 10 } }),
    ];
    const got = aroundTheHome(items, "N");
    expect(got.house).toBe(true);
    expect(got.groups.map((g) => g.id)).toEqual(["mars", "mercury"]);
    expect(got.groups[0].entries).toEqual([{ name: "Garlic", qty: 4, side: "east" }]);
    expect(got.groups[1].entries[0].side).toBe("north");
    // the compass follows which way is up on the map
    expect(sideOf({ x: 50, y: 50 }, { x: 50, y: 20 }, "E")).toBe("east");
    expect(sideOf({ x: 50, y: 50 }, { x: 51, y: 50 }, "N")).toBeNull();
  });

  it("renders for a design with tagged plants, in the books' words, with no direction the books did not give", () => {
    const p = { ...plan, items: [item({ id: "h", role: "house", label: "House" }), item({ id: "a", plantId: "mint", label: "Mint", at: { x: 70, y: 20 } })] };
    const t = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: p })));
    expect(t).toContain(AROUND.title);
    expect(t).toContain("The books do not say which side of the home");
    expect(t).toContain("Mint");
    expect(t).toContain("Mercury");
    expect(t).toContain("Book 4, Co-Creation: A secret science");
  });

  it("renders for a design with none, and for one with plants but no house", () => {
    const none = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: { ...plan, items: [item({ plantId: "rosemary", label: "Rosemary" })] } })));
    expect(none).toContain(AROUND.none);
    expect(none).not.toContain(AROUND.sideHead);
    const noHouse = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: { ...plan, items: [item({ plantId: "mint", label: "Mint" })] } })));
    expect(noHouse).toContain(AROUND.noHouse);
  });
});

describe("the words", () => {
  const lines = [RULING_TAG.toggle, RULING_TAG.toggleHint, RULING_TAG.filterHint, RULING_TAG.none, AROUND.title, AROUND.lead, AROUND.none, AROUND.noHouse, AROUND.sideHead, ...RULING_ORDER.map(rulingLabel)];

  it("every ruling line says the books say or tell", () => {
    for (const l of lines) expect(l, l).toMatch(/\bthe books\b|\bthe books'/i);
  });

  it("claims no effect on health or growth, and keeps Rye's rules for words", () => {
    for (const l of lines) {
      expect(l, l).not.toMatch(/[–—]/);
      expect(l, l).not.toMatch(/\b(heal|cure|boost|improve|grows better|health|medicine|treat)/i);
      expect(l, l).not.toMatch(/\b(delve|tapestry|foster|leverage|vibrant|crucial|seamless|robust|empower|utilize|embark|autumn)\b/i);
      expect(l, l).not.toMatch(/\b(we|us|our)\b/i);
    }
  });
});

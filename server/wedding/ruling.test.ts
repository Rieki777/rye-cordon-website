/*
 * Ruling bodies as a tag on each plant: the data (the plants that a story
 * added to Book 1 in 2021 gives to the Sun and the Moon, then the ones that
 * Nicholas Culpeper's herbal of 1653 names, each with the body he names), the
 * chip's accessible name, the filter, the card around the home with and
 * without tagged plants, and the words (every line says whose word it is, and
 * none claims an effect).
 */

import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { demoDocs } from "../../shared/wedding/demo";
import { PLANTS, RULED_BY, RULED_IN_STORY, RULING_SOURCE, RULING_STORY, plantById, type RulingId } from "../../shared/wedding/plants";
import { AROUND, RULING_BODIES, RULING_ORDER, RULING_TAG, aroundTheHome, rulingGroup, rulingLabel, rulingName, sideOf } from "../../shared/wedding/ruling";
import type { Item } from "../../shared/wedding/types";
import { starterLand } from "../../shared/wedding/starters";

(globalThis as { React?: unknown }).React = React;

import AroundHome from "../../client/src/components/wedding/plan/AroundHome";
import Palette, { ruledGroups } from "../../client/src/components/wedding/plan/Palette";
import { PlantRulingChip, RulingChip, RulingFilter, rulingDefault } from "../../client/src/components/wedding/plan/ruling";
import { paletteFor } from "../../client/src/components/wedding/plan/helpers";

const item = (over: Partial<Item>): Item => ({ id: "x", role: "layer-plant", layer: 2, label: "a plant", qty: 1, when: "day", gift: { open: true }, touchedBy: "a", touchedAt: "", at: { x: 50, y: 50 }, ...over }) as Item;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/&#x27;/g, "'");

describe("ruling bodies as a tag on each plant: the data", () => {
  it("tags only plants that exist, and only with a body the card names", () => {
    const named = new Set(RULING_BODIES.map((b) => b.id));
    for (const [id, body] of Object.entries(RULED_BY)) {
      expect(plantById(id), id).toBeDefined();
      expect(named.has(body), `${id} -> ${body}`).toBe(true);
    }
    // the field is on the plant, and nowhere else
    expect(PLANTS.filter((p) => p.ruling).map((p) => p.id).sort()).toEqual(Object.keys(RULED_BY).sort());
  });

  it("gives the plants of the story to the Sun and the Moon, as the boy reads them out", () => {
    // Book 1, the chapters added in 2021, beside the same names in our library
    const read: [RulingId, string[]][] = [
      ["sun", ["sunflower", "dandelion", "mint", "calendula", "stone-pine", "orange", "walnut"]],
      ["moon", ["sweet-violet", "lotus", "purslane", "watermelon", "melon", "cabbage", "sea-buckthorn", "apple"]],
    ];
    for (const [body, ids] of read)
      for (const id of ids) {
        expect(plantById(id)?.ruling, id).toBe(body);
        expect(plantById(id)?.ruledIn, id).toBe("story");
      }
    expect(Object.keys(RULED_IN_STORY).sort()).toEqual(read.flatMap(([, ids]) => ids).sort());
    // he reads no list for a planet, so the story never gives a plant to one
    expect(new Set(Object.values(RULED_IN_STORY))).toEqual(new Set(["sun", "moon"]));
  });

  it("gives the other plants the body Culpeper gives them, and leaves out the ones he does not name", () => {
    // read in the Complete Herbal, entry by entry: "Mars owns this herb", "It is an herb of the Sun, and under Leo"
    const his: [string, RulingId][] = [
      ["rosemary", "sun"], ["bay-laurel", "sun"], ["grape", "sun"], ["cucumber", "moon"], ["lettuce", "moon"], ["watercress", "moon"],
      ["parsley", "mercury"], ["dill", "mercury"], ["hazel", "mercury"], ["winter-savory", "mercury"], ["rhubarb", "mars"], ["pear", "venus"], ["peach", "venus"], ["birch", "venus"],
      ["garlic", "mars"], ["onion", "mars"], ["sweet-basil", "mars"], ["oak", "jupiter"], ["borage", "jupiter"], ["sage", "jupiter"],
      ["comfrey", "saturn"], ["elm", "saturn"], ["cornflower", "saturn"],
    ];
    for (const [id, body] of his) {
      expect(plantById(id)?.ruling, id).toBe(body);
      expect(plantById(id)?.ruledIn, id).toBe("herbal");
    }
    // the story does not name these, and he has no entry for them, or names no body for them, or knew only a cousin
    for (const id of ["roselle", "pepper", "holy-basil", "raspberry", "currant", "bunching-onion", "garlic-chives", "black-pepper", "lilac", "maple"]) {
      expect(plantById(id), id).toBeDefined();
      expect(plantById(id)?.ruling, id).toBeUndefined();
      expect(plantById(id)?.ruledIn, id).toBeUndefined();
    }
  });

  it("shows seven bodies, and never lists a plant under two of them", () => {
    expect(RULING_ORDER).toEqual(RULING_BODIES.map((b) => b.id));
    expect(RULING_ORDER).toHaveLength(7);
    const names = RULING_BODIES.flatMap((b) => b.plants.map((p) => p.name));
    expect(new Set(names).size).toBe(names.length);
    // a plant of the card that is also in our library carries the same body there
    for (const b of RULING_BODIES)
      for (const p of b.plants) {
        const ours = PLANTS.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
        if (ours) expect(ours.ruling, p.name).toBe(b.id);
      }
    // the sources sit with the data, the books' own first
    expect(RULING_STORY).toBe("Book 1, Anastasia, the chapters added in 2021");
    expect(RULING_SOURCE).toBe("Nicholas Culpeper, The Complete Herbal, 1653");
    expect(RULING_TAG.source).toEqual([RULING_STORY, RULING_SOURCE]);
  });
});

describe("the chip", () => {
  it("has an accessible name in words, and a drawn glyph that is hidden from a screen reader", () => {
    expect(rulingLabel("venus")).toBe("Ruled by Venus, an old English herbal says");
    expect(rulingLabel("sun")).toBe("Ruled by the Sun, an old English herbal says");
    expect(rulingLabel("sun", "story")).toBe("Ruled by the Sun, a story in Book 1 says");
    expect(rulingName("moon")).toBe("the Moon");
    expect(rulingGroup("moon")).toBe("Plants of the Moon");
    // on a plant it says whose word it is, and over a group, which may come from both, it does not
    const on = (plantId: string) => renderToStaticMarkup(h(PlantRulingChip, { plantId, on: true }));
    expect(on("apple")).toContain('aria-label="Ruled by the Moon, a story in Book 1 says"');
    expect(on("pear")).toContain('aria-label="Ruled by Venus, an old English herbal says"');
    expect(on("lilac")).toBe("");
    for (const id of RULING_ORDER) {
      expect(renderToStaticMarkup(h(RulingChip, { id }))).toContain(`aria-label="${rulingGroup(id)}"`);
      const html = renderToStaticMarkup(h(RulingChip, { id, from: "herbal" }));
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
    expect(html.match(/<button/g)).toHaveLength(7);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain("By ruling body");
  });

  it("offers, for one body, only the plants given to it that suit the land, each placed already named", () => {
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

describe("the sky around the home", () => {
  const plan = demoDocs().plan;

  it("says which side of the house each tagged plant stands on, and leaves an untagged plant out", () => {
    const items = [
      item({ id: "h", role: "house", label: "House", at: { x: 50, y: 50 } }),
      item({ id: "a", role: "layer-plant", plantId: "mint", label: "Mint", at: { x: 50, y: 20 } }),
      item({ id: "b", role: "layer-plant", plantId: "garlic", label: "Garlic", at: { x: 80, y: 50 }, qty: 4 }),
      item({ id: "c", role: "layer-plant", plantId: "lilac", label: "Lilac", at: { x: 10, y: 10 } }),
    ];
    const got = aroundTheHome(items, "N");
    expect(got.house).toBe(true);
    expect(got.groups.map((g) => g.id)).toEqual(["sun", "mars"]);
    expect(got.groups[1].entries).toEqual([{ name: "Garlic", qty: 4, side: "east" }]);
    expect(got.groups[0].entries[0].side).toBe("north");
    // the compass follows which way is up on the map
    expect(sideOf({ x: 50, y: 50 }, { x: 50, y: 20 }, "E")).toBe("east");
    expect(sideOf({ x: 50, y: 50 }, { x: 51, y: 50 }, "N")).toBeNull();
  });

  it("renders for a design with tagged plants, in the names of the two sources, with no direction they did not give", () => {
    const p = { ...plan, items: [item({ id: "h", role: "house", label: "House" }), item({ id: "a", plantId: "mint", label: "Mint", at: { x: 70, y: 20 } }), item({ id: "b", plantId: "pear", label: "Pear", at: { x: 20, y: 20 } })] };
    const t = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: p })));
    expect(t).toContain(AROUND.title);
    expect(t).toContain("Neither gives them a side of the home");
    expect(t).toContain("Mint");
    expect(t).toContain("Sun");
    expect(t).toContain("Pear");
    expect(t).toContain("Venus");
    expect(t).toContain(`From ${RULING_STORY}, and ${RULING_SOURCE}.`);
  });

  it("renders for a design with none, and for one with plants but no house", () => {
    const none = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: { ...plan, items: [item({ plantId: "lilac", label: "Lilac" })] } })));
    expect(none).toContain(AROUND.none);
    expect(none).not.toContain(AROUND.sideHead);
    const noHouse = text(renderToStaticMarkup(h(AroundHome, { defaultOpen: true, plan: { ...plan, items: [item({ plantId: "mint", label: "Mint" })] } })));
    expect(noHouse).toContain(AROUND.noHouse);
  });
});

describe("the words", () => {
  const labels = RULING_ORDER.map((id) => rulingLabel(id));
  const explained = [RULING_TAG.toggleHint, RULING_TAG.filterHint, RULING_TAG.none, AROUND.lead, AROUND.none];
  const lines = [RULING_TAG.toggle, ...explained, AROUND.title, AROUND.line, AROUND.noHouse, AROUND.sideHead, ...labels, rulingLabel("sun", "story"), rulingLabel("moon", "story"), ...RULING_ORDER.map(rulingGroup)];

  it("says whose word it is wherever a tag is explained: the story's, and the herbal's for the others", () => {
    for (const l of explained) {
      expect(l, l).toMatch(/\bstory\b/);
      expect(l, l).toMatch(/herbal/);
    }
    for (const l of labels) expect(l, l).toMatch(/an old English herbal says$/);
    // the books give no plant to a planet, so no line may put one in their mouth
    for (const l of lines) expect(l, l).not.toMatch(/Anastasia/i);
    for (const p of PLANTS) if (p.ruledIn === "story") expect(["sun", "moon"], p.id).toContain(p.ruling);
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

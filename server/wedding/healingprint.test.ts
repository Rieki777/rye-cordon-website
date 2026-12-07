/**
 * R-18 (lane 4, PR C, from the third review of PR 62): the healing whole is named softly on every printed and shared
 * page, even when a partner prints it. The print pages are drawn here for real, from the partner's own view, so a
 * page that one day passes `forPartners` to its map key turns this red. The shared design and the domain copy load
 * their design in the browser (an effect), which a page drawn on the server never runs, so for those two the source
 * itself is read: their map key may not be told it is for partners.
 */
import * as React from "react";
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it, vi } from "vitest";

const swap = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("../../client/src/components/wedding/store", async (original) => {
  const real = await original<typeof import("../../client/src/components/wedding/store")>();
  return { ...real, useWedding: () => (swap.ctx ?? real.useWedding()), usePace: (ms: number) => (swap.ctx ? undefined : real.usePace(ms)) };
});

import PrintPack, { partsFor } from "../../client/src/components/wedding/day/PrintPack";
import LandPrint from "../../client/src/components/wedding/day/LandPrint";
import KeepsakeBook from "../../client/src/components/wedding/day/KeepsakeBook";
import { keepsakeOn } from "../../client/src/components/wedding/day/KeepsakeParts";
import { viewFor, type View } from "../../shared/wedding/view";
import type { Docs, Point } from "../../shared/wedding/types";
import { itemIn, PA, run, seededWedding } from "./testkit";

const BEAN: Point[] = [{ x: -3, y: -2 }, { x: 0, y: -3 }, { x: 3, y: -2 }, { x: 3.5, y: 1 }, { x: 0, y: 2.5 }, { x: -3, y: 1.5 }];
const textOf = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

function ctxFor(view: View) {
  return { view, act: async () => null, busy: false, error: null, clearError() {}, links: async () => null, refresh: async () => {}, pace: () => () => {}, sample: false, base: "/w/test", ground: null, setGround: async () => false };
}
function draw(el: React.ReactElement, view: View): string {
  swap.ctx = ctxFor(view);
  try {
    return textOf(renderToStaticMarkup(h(Router, { ssrPath: "/w/test/print" } as never, el)));
  } finally {
    swap.ctx = null;
  }
}
/** a design with a healing whole, read as its partner reads it */
function withHealing(kind?: "land"): View {
  const { docs } = seededWedding();
  let d: Docs = docs;
  if (kind === "land") d = { ...d, plan: { ...d.plan, kind: "land" } } as Docs;
  d = run(d, { step: "item.add", item: itemIn({ role: "healing", label: "the healing whole", at: { x: 40, y: 60 }, area: { w: 7, h: 5.5 }, outline: BEAN, gift: { open: false } } as never) }, PA).docs;
  return viewFor(d, PA);
}

describe("the healing whole on paper and on shared pages (R-18)", () => {
  it("the print pack, the land's print and the keepsake book name it softly, even printed by a partner", () => {
    const view = withHealing();
    expect(JSON.stringify(view)).toMatch(/healing/);
    const pack = draw(h(PrintPack, { view, parts: Object.fromEntries(partsFor(view).map((p) => [p.id, true])) }), view);
    const land = draw(h(LandPrint, { view: withHealing("land") }), withHealing("land"));
    const book = draw(h(KeepsakeBook, { view, on: keepsakeOn(view, {}) }), view);
    for (const [name, text] of [["the print pack", pack], ["the land's print", land], ["the keepsake book", book]] as const) {
      expect(text, `${name} says humanure`).not.toMatch(/humanure/i);
    }
    // the map key is there, in the soft words: this is what the pages print
    expect(pack).toMatch(/healing whole: native trees planted close around a compost pit/i);
    expect(land).toMatch(/healing whole: native trees planted close around a compost pit/i);
  });

  it("the shared design and the domain copy never tell their map key it is for partners", () => {
    for (const f of ["client/src/pages/wedding/SharedDesign.tsx", "client/src/components/wedding/settlement/DomainCopy.tsx", "client/src/components/wedding/day/PrintPack.tsx", "client/src/components/wedding/day/LandPrint.tsx", "client/src/components/wedding/day/KeepsakeBook.tsx"]) {
      const src = readFileSync(f, "utf8");
      const keys = src.match(/<MapKey\b[^>]*>/g) ?? [];
      expect(keys.length, `${f} draws no map key`).toBeGreaterThan(0);
      for (const k of keys) expect(k, `${f}: ${k}`).not.toMatch(/forPartners/);
    }
  });
});

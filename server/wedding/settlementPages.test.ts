/*
 * Settlements on screen and in words (lane SETTLE): the routes the server
 * knows (private ones never indexed, a listed one public), the books'
 * telling with its sources and nothing left out on purpose, the site's words
 * with no money and no "we" for one person, and the map drawn to a string:
 * every land a button with its name, a still card with none.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import { KNOWN_ROUTES, LISTED_SETTLEMENT, isNightRoute, isPrivateSettlementPage, isWeddingPage, metaFor } from "../../shared/pageMeta";
import { SETTLEMENT_PANEL } from "../../shared/wedding/canon";
import { SETTLE_COPY } from "../../shared/wedding/settlementCopy";
import type { Thumb } from "../../shared/wedding/commons";
import { SettlementMap } from "../../client/src/components/wedding/settlement/SettlementMap";
import SettlementSpace from "../../client/src/components/wedding/settlement/SpaceSection";
import Library from "../../client/src/pages/wedding/Library";

const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);

describe("the settlement's routes", () => {
  it("knows the three pages, keeps the private two out of search, and the listed one public", () => {
    for (const p of ["/space/s", "/space/s/", "/space/settlement/new", "/space/s/abcdefghijkl"]) expect(KNOWN_ROUTES.test(p), p).toBe(true);
    for (const p of ["/space/s/short", "/space/settlement", "/space/s/abcdefghijkl/x", "/space/sx"]) expect(KNOWN_ROUTES.test(p), p).toBe(false);
    expect(isPrivateSettlementPage("/space/s")).toBe(true);
    expect(isWeddingPage("/space/settlement/new")).toBe(true);
    expect(isWeddingPage("/space/s/abcdefghijkl")).toBe(false);
    expect(LISTED_SETTLEMENT.test("/space/s/abcdefghijkl")).toBe(true);
    expect(isNightRoute("/space/s/abcdefghijkl")).toBe(true);
    // a private page's head says nothing of the settlement
    expect(metaFor("/space/s").title).toBe("A private Space of Love · multiplayer.earth");
    expect(metaFor("/space/s/abcdefghijkl").title).toBe("A settlement · Space of Love");
  });
});

describe("the settlement's words", () => {
  it("tells the books' telling with its book and chapter, and leaves out cost, trade and health", () => {
    expect(SETTLEMENT_PANEL.source.length).toBeGreaterThanOrEqual(3);
    for (const s of SETTLEMENT_PANEL.source) expect(s).toMatch(/^Book \d/);
    const text = SETTLEMENT_PANEL.paraphrase.join(" ").toLowerCase();
    expect(text).toContain("the books");
    for (const w of ["rouble", "money", "paid", "bought", "sell", "fair", "financ", "heal", "health", "diet", "russia"]) expect(text, w).not.toContain(w);
  });

  it("has no money words, no dashes, no wedding, and never says we in the site's own voice", () => {
    const all = flat(SETTLE_COPY).join("\n");
    for (const w of [/\bbuy\b/i, /\bsell\b/i, /\bprice\b/i, /\bpay\b/i, /\bmoney\b/i, /\bdonat/i, /[–—]/, /\bwedding\b/i, /\bfoster\b|\bjourney\b|\bempower\b/i]) expect(all).not.toMatch(w);
    // "we" stands only in a domain's own answer, and comingWords gives a person alone "I"
    const we = flat(SETTLE_COPY).filter((s) => /\bwe\b|\bour\b|\bus\b/i.test(s));
    expect(we).toEqual([]);
  });
});

describe("the settlement's map, drawn to a string", () => {
  const thumb = (w: number, d: number): Thumb => ({ w, d, marks: [], lines: [], boundary: [[1, 1], [w - 1, 2], [w - 2, d - 1], [2, d - 2]], items: [{ r: "orchard", x: w / 2, y: d / 2 }] });
  const domains = [
    { id: "aaaaaaaaaa", name: "The Hill family", thumb: thumb(120, 85), areaM2: 10000, mine: true },
    { id: "bbbbbbbbbb", name: "Tomas and Ruth", thumb: thumb(40, 25), areaM2: 1000 },
    { id: "cccccccccc", name: "Ana", thumb: thumb(14, 10), areaM2: 140 },
  ];

  it("makes every land a button that says whose it is", () => {
    const html = renderToStaticMarkup(h(SettlementMap, { domains, common: { house: true, school: true, grove: true }, onOpen: () => undefined, label: "Linden Hollow" }));
    expect(html).toContain('aria-label="The Hill family (yours): open its land"');
    expect(html).toContain('aria-label="Ana: open its land"');
    expect((html.match(/<button type="button"/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(html).toContain("Zoom in");
  });

  it("draws a still card with no buttons and no names", () => {
    const html = renderToStaticMarkup(h(SettlementMap, { domains: domains.map(({ name: _n, ...d }) => d), common: { house: true, school: false, grove: true }, still: true, label: "" }));
    expect(html).not.toContain("<button");
    for (const n of ["Hill", "Tomas", "Ana"]) expect(html).not.toContain(n);
  });

  it("offers a settlement on /space, and a Settlements tab in the library", () => {
    const space = renderToStaticMarkup(h(Router, { ssrPath: "/space" } as never, h(SettlementSpace)));
    expect(space).toContain(SETTLE_COPY.spaceTitle);
    expect(space).toContain('href="/space/settlement/new"');
    const lib = renderToStaticMarkup(h(Router, { ssrPath: "/space/library", ssrSearch: "tab=settlements" } as never, h(Library)));
    expect(lib).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Settlements/);
    expect(lib).toContain(SETTLE_COPY.libLead.split("'")[0]);
  });
});

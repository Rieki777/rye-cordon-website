/*
 * The design stage: the pure rules (labels, counts, moving, who is here) and
 * a server render of the stage in the sample wedding.
 */

import * as React from "react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import DesignStage from "../../client/src/components/wedding/plan/DesignStage";
import ListView from "../../client/src/components/wedding/plan/ListView";
import {
  ago,
  areaItem,
  areaQty,
  countsLine,
  edgeWord,
  keyStep,
  movedBy,
  nearestLandmark,
  paletteFor,
  placeItem,
  rowItem,
  rowLabel,
  rowQty,
  singleItem,
  singleLabel,
  plantInfo,
  whoIsHere,
  withMoved,
} from "../../client/src/components/wedding/plan/helpers";
import { SampleProvider, useWedding } from "../../client/src/components/wedding/store";
import { demoDocs } from "../../shared/wedding/demo";
import { landNotes } from "../../shared/wedding/land";
import type { Plan } from "../../shared/wedding/types";

// store.tsx has no automatic-runtime pragma, so give its classic JSX the React it asks for
(globalThis as { React?: unknown }).React = React;

const plan = () => demoDocs().plan;
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("labels", () => {
  it("calls a pear near the pond 'the pear by the pond'", () => {
    const p = plan();
    const pond = p.items.find((i) => i.role === "pond")!;
    const at = { x: (pond.at?.x ?? 0) + (pond.area?.w ?? 16) / 2 + 3, y: pond.at?.y ?? 0 };
    const info = plantInfo({ plantId: "pear" })!;
    expect(singleLabel(info, at, p)).toBe("the pear by the pond");
    expect(nearestLandmark(at, p.items)?.word).toBe("pond");
  });

  it("falls back to a part of the land when no landmark is near", () => {
    const p: Plan = { ...plan(), items: [] };
    const info = plantInfo({ plantId: "pear" })!;
    expect(singleLabel(info, { x: 10, y: 10 }, p)).toBe("the pear in the northwest");
    expect(singleLabel(info, { x: 50, y: 50 }, p)).toBe("the pear in the middle");
  });

  it("names a row along a side of the land as a fence", () => {
    const p: Plan = { ...plan(), items: [] };
    const info = plantInfo({ plantId: "hazel" })!;
    expect(edgeWord({ x: 98, y: 40 }, p.land)).toBe("east");
    expect(rowLabel(info, { x: 98, y: 10 }, { x: 98, y: 90 }, p)).toBe("the hazels along the east fence");
  });

  it("follows which way is up", () => {
    const p: Plan = { ...plan(), items: [] };
    const turned = { ...p.land, upIs: "E" as const };
    expect(edgeWord({ x: 50, y: 1 }, turned)).toBe("east");
  });
});

describe("how many", () => {
  it("fills a row with its length over the spacing, plus one", () => {
    expect(rowQty(30, 3)).toBe(11);
    expect(rowQty(10, 2.5)).toBe(5);
    expect(rowQty(0.5, 3)).toBe(1);
    expect(rowQty(0, 3)).toBe(1);
  });
  it("fills an area from its size and the room each plant takes", () => {
    expect(areaQty(10, 10, 2)).toBe(25);
    expect(areaQty(8, 5, 0.6)).toBe(111);
    expect(areaQty(1, 1, 5)).toBe(1);
    expect(areaQty(400, 400, 0.3)).toBe(2000);
  });
  it("builds a row and an area with those counts", () => {
    const p: Plan = { ...plan(), items: [] };
    const c = { kind: "plant", role: "fence-shrub", plantId: "hazel" } as const;
    const row = rowItem(c, { x: 2, y: 2 }, { x: 2, y: 27 }, p)!;
    expect(row.qty).toBe(rowQty(25, 2.5));
    expect(row.row).toEqual({ x: 2, y: 27 });
    const area = areaItem(c, { x: 50, y: 50 }, p, { w: 10, h: 10 })!;
    expect(area.qty).toBe(areaQty(10, 10, 2.5));
    const one = singleItem({ kind: "plant", role: "orchard", plantId: "pear" }, { x: 40, y: 40 }, p)!;
    expect(one.qty).toBe(1);
    expect(one.when).toBe("day");
    expect(placeItem("pond", { x: 30, y: 30 }, p).area).toBeTruthy();
  });
});

describe("moving", () => {
  it("steps 1 m, or 5 m with Shift, on the arrow keys only", () => {
    expect(keyStep("ArrowRight", false)).toEqual({ dx: 1, dy: 0 });
    expect(keyStep("ArrowUp", false)).toEqual({ dx: 0, dy: -1 });
    expect(keyStep("ArrowLeft", true)).toEqual({ dx: -5, dy: 0 });
    expect(keyStep("ArrowDown", true)).toEqual({ dx: 0, dy: 5 });
    expect(keyStep("a", false)).toBeNull();
  });
  it("moves a row whole, keeps it on the land, and moves an area by its middle", () => {
    const land = { widthM: 100, depthM: 100 };
    const row = { at: { x: 10, y: 10 }, row: { x: 10, y: 40 } };
    expect(movedBy(row, 5, 5, land)).toEqual({ at: { x: 15, y: 15 }, row: { x: 15, y: 45 } });
    expect(movedBy(row, 0, 200, land)).toEqual({ at: { x: 10, y: 70 }, row: { x: 10, y: 100 } });
    expect(movedBy({ at: { x: 50, y: 50 } }, -80, 0, land)).toEqual({ at: { x: 0, y: 50 } });
  });
  it("shows a moved item in the plan it hands the map, and leaves the real plan alone", () => {
    const p = plan();
    const it = p.items.find((i) => i.at && !i.row)!;
    const moved = withMoved(p, it.id, 3, 0);
    expect(moved.items.find((i) => i.id === it.id)!.at!.x).toBeCloseTo(Math.min(100, it.at!.x + 3), 1);
    expect(p.items.find((i) => i.id === it.id)!.at!.x).toBe(it.at!.x);
  });
});

describe("who is here", () => {
  it("names the other partner and what they are changing, for 30 seconds", () => {
    const p = plan();
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    const it = p.items[0];
    it.touchedBy = "b";
    it.touchedAt = new Date(now - 10_000).toISOString();
    expect(whoIsHere(p, "a", now)).toBe(`John is changing ${it.label}`);
    expect(whoIsHere(p, "b", now)).toBeNull();
    expect(whoIsHere(p, "a", now + 60_000)).toBeNull();
  });
  it("says how long ago in plain words", () => {
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    expect(ago(new Date(now - 5_000).toISOString(), now)).toBe("just now");
    expect(ago(new Date(now - 120_000).toISOString(), now)).toBe("2 minutes ago");
    expect(ago(new Date(now - 3 * 3600_000).toISOString(), now)).toBe("3 hours ago");
  });
  it("writes the gentle count", () => {
    expect(countsLine({ day: 264, later: 1166 })).toBe("264 plants on the wedding day, 1,166 in later seasons.");
    expect(countsLine({ day: 0, later: 0 })).toBe("No plants yet.");
  });
});

describe("the palette", () => {
  it("offers plants that suit the climate, and the places and gifts", () => {
    const land = plan().land;
    const groups = paletteFor(land);
    const names = groups.flatMap((g) => g.entries.map((e) => e.name));
    expect(names).toContain("Pear");
    expect(names).not.toContain("Ceiba");
    expect(groups.map((g) => g.title)).toContain("Gifts with no spot");
    expect(groups.map((g) => g.title)).toContain("Water, home and bees");
  });
});

/* ---------------- the stage, rendered on the server ---------------- */

function ListOfSample() {
  const { view } = useWedding();
  const claims = view.circle.claims.map((c) => ({ id: c.id, itemId: c.itemId, qty: c.qty, createdAt: c.createdAt, pending: c.pending }));
  return h(ListView, { plan: view.plan, claims, selectedId: null, onEdit: () => {} });
}

describe("the design stage", () => {
  const render = (child: React.ReactElement) =>
    renderToStaticMarkup(h(Router, { ssrPath: "/games/wedding/sample/design" } as never, h(SampleProvider, null, child)));

  it("shows the palette for the sample's climate and the quiet notes from the land", () => {
    const html = render(h(DesignStage));
    const t = text(html);
    expect(t).toContain("Great trees, for the great grandchildren");
    expect(t).toContain("Siberian cedar");
    expect(t).not.toContain("Ceiba");
    expect(t).toContain("Chosen for your climate. Add your own plant any time.");
    expect(t).toContain("Quiet notes from the land");
    const notes = landNotes(plan());
    expect(notes.length).toBeGreaterThan(0);
    expect(t).toContain(text(notes[0].text));
    expect(t).toMatch(/\d+ plants on the wedding day/);
    expect(html).toContain("<h1");
  });

  it("lists every item of the plan in the list view", () => {
    const t = text(render(h(ListOfSample)));
    const p = plan();
    for (const it of p.items) expect(t).toContain(it.label);
    expect(t).toContain("Add something without the map");
  });
});

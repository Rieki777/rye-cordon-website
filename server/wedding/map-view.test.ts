/*
 * The map's name cards and its zoom buttons: a tap opens a card that stays,
 * with a real button inside it for where the tap used to go; a note pin
 * shows its whole text; the zoom buttons look at the property line, not the
 * middle of the whole rectangle.
 */

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Callout, fitNote, wrapWords } from "../../client/src/components/wedding/map/overlays";
import { zoomByButton, zoomFocus } from "../../client/src/components/wedding/map/view";
import { placePrintSpots, planSpots } from "../../client/src/components/wedding/map/model";
import LandMap from "../../client/src/components/wedding/map";
import { crown } from "../../client/src/components/wedding/map/crowns";
import { rng } from "../../client/src/components/wedding/map/palette";
import { plantPoints } from "../../shared/wedding/geometry";
import { plantById } from "../../shared/wedding/plants";
import type { Item } from "../../shared/wedding/types";
import { fixturePlan } from "./map.fixture";

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("a name card that stays, with a button that goes", () => {
  const base = { x: 50, y: 50, clear: 2, lines: ["The pear"], size: 3, w: 100, d: 100 };

  it("draws a focusable button inside the card when given an action, and none otherwise", () => {
    const plain = renderToStaticMarkup(h("svg", null, h(Callout, base)));
    expect(plain).not.toContain("wr-callout-btn");
    const html = renderToStaticMarkup(h("svg", null, h(Callout, { ...base, action: { label: "Open this gift", run: () => {}, minH: 8 } })));
    expect(html).toContain('class="wr-callout-btn"');
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Open this gift"');
    expect(html).toContain(">Open this gift</text>");
    // the button is at least as tall as a fingertip asks
    const hgt = Number(/class="wr-callout-btn"[^]*?<rect[^>]*height="([\d.]+)"/.exec(html)![1]);
    expect(hgt).toBeGreaterThanOrEqual(8);
  });

  it("keeps the words of the card out of the way of the button", () => {
    const html = renderToStaticMarkup(h("svg", null, h(Callout, { ...base, action: { label: "Open its page", run: () => {}, minH: 8 } })));
    const textY = Number(/<text[^>]*y="([\d.]+)"[^>]*>The pear</.exec(html)![1]);
    const btnY = Number(/class="wr-callout-btn"[^]*?<rect[^>]*y="([\d.]+)"/.exec(html)![1]);
    expect(btnY).toBeGreaterThan(textY);
  });

  it("shows a note pin's whole text, not only its first words", () => {
    const long = "Plant the walnut far from the vegetables, because its roots keep other plants small, and leave the old stump for the beetles to live in over many years";
    expect(wrapWords(long, 30, 14).join(" ")).toBe(long);
  });

  describe("a note on the map", () => {
    const well =
      "The old well stands near here, under the ivy. My grandmother drew water from it every morning until the pipe came, and she always said the ground beside it stays damp right through August. I would love us to plant the willow there, and a bench facing the evening sun, so whoever comes for water can sit a while.";
    // the size of 12 px letters on a map this many pixels wide
    const at = (w: number, px: number) => 14.8 / (px / w);

    it("shows every word inside the card, on land of any shape", () => {
      for (const [w, d, px] of [[120, 88, 326], [80, 120, 520], [70, 140, 420], [60, 167, 300], [167, 60, 700], [70, 140, 200]]) {
        const { lines, size, heads } = fitNote(well, w, d, at(w, px));
        expect(lines.join(" ")).toBe(well);
        expect(heads).toBe(0);
        expect(size * (lines.length * 1.2 + 1)).toBeLessThan(d);
        expect(size * (Math.max(...lines.map((l) => l.length)) * 0.38 + 2)).toBeLessThanOrEqual(w);
      }
    });
    it("keeps its letters at their full size where there is room", () => {
      const size = at(120, 326);
      expect(fitNote(well, 120, 88, size).size).toBe(size);
      expect(fitNote("Grandmother's well", 120, 88, size)).toEqual({ lines: ["Grandmother's well"], heads: 1, size });
    });
    it("breaks a pasted link over its lines, and keeps the size of the other words", () => {
      const size = at(120, 326);
      const link = `https://maps.example.org/place/${"here-by-the-old-well-".repeat(7)}`;
      const { lines, size: letters } = fitNote(`The spring is here: ${link} and it never runs dry, my neighbour says.`, 120, 88, size);
      expect(letters).toBe(size);
      expect(lines.join("").replace(/\s/g, "")).toContain(link);
    });
    it("ends in dots where the land is too low for all of it, in letters one can still read", () => {
      const size = at(200, 326);
      const low = fitNote(`${well} ${well}`, 200, 50, size);
      expect(low.lines.at(-1)).toMatch(/\.\.\.$/);
      expect(low.size).toBeGreaterThanOrEqual(size * 0.69);
      expect(low.size * (low.lines.length * 1.2 + 1)).toBeLessThan(50);
    });
  });
});

describe("numbers on a printed map keep apart", () => {
  const r = 2;
  const bounds = { w: 100, d: 100 };
  // a tight cluster in the middle, as a crowded design prints, and a few that stand alone
  const cluster = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, x: 50 + (i % 7) * 0.9, y: 50 + Math.floor(i / 7) * 0.9 }));
  const alone = [
    { id: "a1", x: 10, y: 10 },
    { id: "a2", x: 90, y: 15 },
    { id: "a3", x: 20, y: 85 },
  ];
  const wishes = [...cluster, ...alone];
  const seg = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
  };

  it("places every number as a disc, none on another, with paper between", () => {
    const m = placePrintSpots(wishes, r, bounds);
    expect(m.size).toBe(wishes.length);
    const all = [...m.values()];
    expect(all.every((v) => v.as === "disc")).toBe(true);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y)).toBeGreaterThanOrEqual(r * 2.3 - 1e-9);
    // and every disc stays on the paper
    for (const v of all) expect(v.x >= r && v.y >= r && v.x <= bounds.w - r && v.y <= bounds.d - r).toBe(true);
  });

  it("leaves a lone number on its stake, nudges a near one without a line, and draws a line only for one moved far", () => {
    const m = placePrintSpots(wishes, r, bounds);
    for (const a of alone) expect(m.get(a.id)).toEqual({ x: a.x, y: a.y, as: "disc", from: undefined });
    const pair = placePrintSpots([{ id: "p", x: 30, y: 30 }, { id: "q", x: 30 + r * 1.6, y: 30 }], r, bounds);
    const q = pair.get("q")!;
    expect(q.from).toBeUndefined();
    expect(Math.hypot(q.x - (30 + r * 1.6), q.y - 30)).toBeLessThan(r);
    for (const [id, v] of m) {
      const w = wishes.find((x) => x.id === id)!;
      const far = Math.hypot(v.x - w.x, v.y - w.y);
      if (v.from) {
        expect(v.from).toEqual({ x: w.x, y: w.y });
        expect(far).toBeGreaterThan(r);
      } else expect(far).toBeLessThan(r);
    }
  });

  it("never sets a number on another number's leader line", () => {
    const m = placePrintSpots(wishes, r, bounds);
    const moved = [...m.entries()].filter(([, v]) => v.from);
    expect(moved.length).toBeGreaterThan(5);
    const order = wishes.map((w) => w.id);
    for (const [id, v] of moved)
      for (const [other, o] of m) {
        // only numbers placed after the line was drawn are held to it: the one that pushed it aside may sit on its stake
        if (other === id || order.indexOf(other) < order.indexOf(id)) continue;
        expect(seg(o, v.from!, v)).toBeGreaterThanOrEqual(r);
      }
  });

  it("is the same every time, and puts the first ones first", () => {
    expect([...placePrintSpots(wishes, r, bounds)]).toEqual([...placePrintSpots(wishes, r, bounds)]);
    const mine = placePrintSpots([...cluster, { id: "mine", x: 51, y: 51, first: true }], r, bounds);
    expect(mine.get("mine")).toEqual({ x: 51, y: 51, as: "disc", from: undefined });
    expect(planSpots(wishes, r, "print", bounds)).toEqual(placePrintSpots(wishes, r, bounds));
  });

  it("finds a place even for a cluster too tight for the rings", () => {
    const heap = Array.from({ length: 160 }, (_, i) => ({ id: `h${i}`, x: 50, y: 50 }));
    const m = placePrintSpots(heap, r, bounds);
    const all = [...m.values()];
    let touching = 0;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y) < r * 2) touching++;
    expect(touching).toBe(0);
  });
});

describe("a season change repaints, it does not rebuild", () => {
  const strawberries: Item = { id: "straw", role: "groundcover", plantId: "wild-strawberry", label: "the strawberries", qty: 120, when: "day", at: { x: 50, y: 50 }, area: { w: 30, h: 20 }, gift: { open: false } } as Item;
  const plan = { ...fixturePlan().plan, items: [strawberries] };
  const draw = (season: string) => renderToStaticMarkup(h(LandMap, { plan, season, years: 20, callout: false } as never));
  const shapes = (html: string) => [...html.matchAll(/<g class="wr-mark"[^>]*><path d="([^"]+)"/g)].map((m) => m[1]);

  it("keeps every plant's outline the same from spring to fall, and only its color changes", () => {
    const spring = shapes(draw("spring"));
    expect(spring.length).toBe(plantPoints(strawberries).length);
    for (const s of ["summer", "autumn"]) expect(shapes(draw(s))).toEqual(spring);
  });

  it("draws a patch's blossom and fruit dots as one path per color, not one per plant", () => {
    const html = draw("summer");
    const fruit = plantById("wild-strawberry")?.colors;
    const color = fruit?.fruitSeason === "summer" ? fruit.fruit : fruit?.blossomSeason === "summer" ? fruit.blossom : undefined;
    expect(color).toBeTruthy();
    expect(count(html, `stroke="${color!}"`)).toBe(1);
    // every plant still has its own mark
    expect(count(html, 'class="wr-mark"')).toBe(plantPoints(strawberries).length);
  });

  it("gives a crown the same outline whatever its blossom and fruit, when its colors have their own stream", () => {
    const at = (blossom?: string, fruit?: string) =>
      renderToStaticMarkup(h("svg", null, crown({ cx: 10, cy: 10, r: 3, u: 1, rnd: rng("c"), paint: rng("c:paint"), season: "summer", ink: false, later: false, leaf: "#5f8a42", blossom, fruit })));
    const first = (html: string) => /<path d="([^"]+)" fill="#/.exec(html)![1];
    expect(first(at("#ffffff"))).toBe(first(at()));
    expect(first(at(undefined, "#b32d3a"))).toBe(first(at()));
  });
});

describe("the zoom buttons look at the property line", () => {
  it("finds the middle of the property line's box, or of the land when there is none", () => {
    expect(zoomFocus({ widthM: 100, depthM: 50 })).toEqual({ fx: 0.5, fy: 0.5 });
    const f = zoomFocus({ widthM: 100, depthM: 50, boundary: [{ x: 10, y: 5 }, { x: 50, y: 5 }, { x: 50, y: 25 }, { x: 10, y: 25 }] });
    expect(f.fx).toBeCloseTo(0.3);
    expect(f.fy).toBeCloseTo(0.3);
  });

  it("puts that middle in the middle of the frame when zooming in from the whole land, and keeps the view's middle after", () => {
    const W = 400;
    const H = 200;
    const v = zoomByButton({ s: 1, x: 0, y: 0 }, 2, W, H, { fx: 0.3, fy: 0.3 }, 6);
    expect(v.s).toBe(2);
    // the land point at 30% across sits at the frame's middle
    expect(v.x + 0.3 * W * v.s).toBeCloseTo(W / 2);
    expect(v.y + 0.3 * H * v.s).toBeCloseTo(H / 2);
    // a second press keeps whatever is in the middle where it is
    const mid = (W / 2 - v.x) / v.s;
    const v2 = zoomByButton(v, 1.5, W, H, { fx: 0.9, fy: 0.9 }, 6);
    expect((W / 2 - v2.x) / v2.s).toBeCloseTo(mid);
    // never past the largest zoom, and zooming out keeps the middle too
    expect(zoomByButton({ s: 6, x: 0, y: 0 }, 2, W, H, { fx: 0.5, fy: 0.5 }, 6).s).toBe(6);
    const out = zoomByButton(v2, 1 / 1.5, W, H, { fx: 0.3, fy: 0.3 }, 6);
    expect((W / 2 - out.x) / out.s).toBeCloseTo(mid);
  });
});

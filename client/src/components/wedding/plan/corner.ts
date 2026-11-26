/*
 * A corner for a child, and the child's view of it. No React in here, so the
 * tests can reach all of it.
 *
 * A corner is a named area (role "zone") that carries the child's `childName`.
 * What the child places while holding the map is a real item of an existing
 * role, set inside the corner only, tagged with the same name, kept for a
 * later planting and closed as a gift. Nothing about the child is asked or
 * kept beyond that one name.
 */

import { dist, onTheLand } from "@shared/wedding/geometry";
import { plantsFor } from "@shared/wedding/land";
import type { ItemIn } from "@shared/wedding/steps";
import type { Compass, Item, Land, Plan, Point } from "@shared/wedding/types";
import { clipLabel, lineItem, placeArea } from "./helpers";

const r1 = (n: number) => Math.round(n * 10) / 10;
const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ---------------- the name ---------------- */

/** A child's name as it is kept: one line, spaces tidied, no longer than a pet name needs to be. */
export function cleanChildName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, 40).trim();
}

/** "Wren's". A name that ends in s takes the same 's, the way "Chris's" is written. */
export const possessive = (name: string) => `${name.trim()}'s`;

/** "Wren's corner". */
export const cornerLabel = (name: string) => clipLabel(`${possessive(name)} corner`);

/* ---------------- the corner itself ---------------- */

/** A named area that belongs to a child. */
export const isCorner = (item: Pick<Item, "role" | "childName" | "at" | "area">): boolean =>
  item.role === "zone" && !!item.childName && !!item.childName.trim() && !!item.at && !!item.area;

export const cornersOf = (plan: Pick<Plan, "items">): Item[] => plan.items.filter(isCorner);

/** The corner's rectangle, in meters on the land. */
export function cornerRect(corner: Pick<Item, "at" | "area">): { x0: number; y0: number; x1: number; y1: number; w: number; h: number } {
  const at = corner.at ?? { x: 0, y: 0 };
  const w = corner.area?.w ?? 0;
  const h = corner.area?.h ?? 0;
  return { x0: at.x - w / 2, y0: at.y - h / 2, x1: at.x + w / 2, y1: at.y + h / 2, w, h };
}

/** Whether a point is inside the corner's rectangle, edges included. */
export function insideCorner(corner: Pick<Item, "at" | "area">, p: Point): boolean {
  const r = cornerRect(corner);
  return r.w > 0 && p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
}

/** What stands in a corner: every other item whose point is inside it. A corner never lists itself, or another child's corner. */
export function standingIn(plan: Pick<Plan, "items">, corner: Item): Item[] {
  return plan.items.filter((i) => i.id !== corner.id && !isCorner(i) && !!i.at && insideCorner(corner, i.at));
}

/** A new corner's size: about 14 by 10 meters, and never more than two fifths of a small plot. */
export function cornerSize(land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  return { w: r1(clampTo(land.widthM * 0.4, 3, 14)), h: r1(clampTo(land.depthM * 0.4, 3, 10)) };
}

/** Move a corner's middle so the whole rectangle stays on the land. */
export function keepCornerOn(at: Point, size: { w: number; h: number }, land: Pick<Land, "widthM" | "depthM">): Point {
  const w = Math.min(size.w, land.widthM);
  const h = Math.min(size.h, land.depthM);
  return { x: r1(clampTo(at.x, w / 2, land.widthM - w / 2)), y: r1(clampTo(at.y, h / 2, land.depthM - h / 2)) };
}

const TURN: Record<Compass, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

/** Which way on the map the sunny side lies: toward the equator, whichever way the map is turned. */
export function sunnyWay(land: Pick<Land, "hemisphere" | "upIs">): Point {
  const toward: Compass = land.hemisphere === "S" ? "N" : "S";
  const a = ((TURN[toward] - TURN[land.upIs]) * Math.PI) / 180;
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/**
 * A free spot for a new corner: inside the land's line, clear of the areas
 * and things already there, and as near as it can be to the sunny side of the
 * home, where a child is close to the grown-ups. With no home, it leans toward
 * the sunny side of the middle.
 */
export function freeCornerSpot(plan: Pick<Plan, "items" | "land">): Point {
  const land = plan.land;
  const size = cornerSize(land);
  const home = plan.items.find((i) => i.role === "house" && i.at)?.at ?? { x: land.widthM / 2, y: land.depthM / 2 };
  const sun = sunnyWay(land);
  const reach = size.h / 2 + 6;
  const want = { x: home.x + sun.x * reach, y: home.y + sun.y * reach };
  const boxes = plan.items
    .filter((i) => i.at)
    .map((i) => {
      const w = i.area?.w ?? (i.role === "house" ? 10 : 2);
      const h = i.area?.h ?? (i.role === "house" ? 10 : 2);
      return { x0: i.at!.x - w / 2, y0: i.at!.y - h / 2, x1: i.at!.x + w / 2, y1: i.at!.y + h / 2 };
    });
  const step = Math.max(2, Math.min(size.w, size.h) / 2);
  let best: { at: Point; score: number } | null = null;
  for (let y = size.h / 2; y <= land.depthM - size.h / 2 + 0.01; y += step) {
    for (let x = size.w / 2; x <= land.widthM - size.w / 2 + 0.01; x += step) {
      const at = { x, y };
      const r = { x0: x - size.w / 2, y0: y - size.h / 2, x1: x + size.w / 2, y1: y + size.h / 2 };
      const corners = [at, { x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x0, y: r.y1 }, { x: r.x1, y: r.y1 }];
      if (!corners.every((p) => onTheLand(land, p))) continue;
      const overlaps = boxes.filter((b) => b.x0 < r.x1 && b.x1 > r.x0 && b.y0 < r.y1 && b.y1 > r.y0).length;
      const score = overlaps * 1000 + dist(at, want);
      if (!best || score < best.score) best = { at, score };
    }
  }
  const at = best?.at ?? want;
  return keepCornerOn({ x: Math.round(at.x * 10) / 10, y: Math.round(at.y * 10) / 10 }, size, land);
}

/** The item for a new corner: a named area that carries the child's name. */
export function cornerItem(name: string, at: Point, land: Pick<Land, "widthM" | "depthM">): ItemIn | null {
  const n = cleanChildName(name);
  if (!n) return null;
  const area = cornerSize(land);
  return { role: "zone", label: cornerLabel(n), childName: n, at: keepCornerOn(at, area, land), area, qty: 1, when: "later", gift: { open: false } };
}

/** The child's own tree for a corner, set in its middle, linked by the same name. Null when the land has no tree to offer. */
export function cornerTreeItem(corner: Item, plan: Pick<Plan, "land">): ItemIn | null {
  const n = corner.childName?.trim();
  const first = plantsFor("child-tree", plan.land as Land)[0];
  if (!n || !corner.at || !first) return null;
  return {
    role: "child-tree",
    plantId: first.id,
    label: clipLabel(`${possessive(n)} tree`),
    at: { x: r1(corner.at.x), y: r1(corner.at.y) },
    qty: 1,
    when: "later",
    size: first.bareRoot ? "bare-root" : "potted",
    childName: n,
    gift: { open: false },
  };
}

/** The child's tree that already stands in a corner, if one does: a child tree with the same name. */
export const treeOf = (plan: Pick<Plan, "items">, corner: Item): Item | undefined =>
  plan.items.find((i) => i.role === "child-tree" && !!i.childName && i.childName === corner.childName);

/* ---------------- what the child can place ---------------- */

export type KidKind = "tree" | "berry" | "flowers" | "hideout" | "pond" | "path";

export interface KidThing {
  kind: KidKind;
  /** the big button's words */
  name: string;
  /** what the child hears when it is chosen */
  prompt: string;
  /** the label's words after the name: "Wren's tree" */
  noun: string;
}

/** The six things on the child's palette, each a real item of a role the design already has. */
export const KID_THINGS: KidThing[] = [
  { kind: "tree", name: "A tree", prompt: "Tap your corner to plant your tree.", noun: "tree" },
  { kind: "berry", name: "A berry bush", prompt: "Tap your corner to plant a berry bush.", noun: "berry bush" },
  { kind: "flowers", name: "Flowers", prompt: "Tap your corner to plant flowers.", noun: "flowers" },
  { kind: "hideout", name: "A hiding place", prompt: "Tap your corner to make a hiding place.", noun: "hiding place" },
  { kind: "pond", name: "A little pond", prompt: "Tap your corner to dig a little pond.", noun: "little pond" },
  { kind: "path", name: "A path", prompt: "Tap where your path starts, then where it ends.", noun: "path" },
];

export const kidThing = (kind: KidKind): KidThing => KID_THINGS.find((t) => t.kind === kind) ?? KID_THINGS[0];

/** The gentle line for a tap outside the corner. */
export const OUTSIDE_LINE = "That is outside your corner. Tap inside the bright edge.";

/** The common marks on everything a child places: their name, a later planting, not offered as a gift. */
const common = (name: string) => ({ qty: 1, when: "later" as const, childName: name, gift: { open: false } });

/** The room a small thing takes: kept inside the corner, and small enough to look like a child's. */
function smallArea(role: "gazebo" | "pond", corner: Item, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } {
  const r = cornerRect(corner);
  const base = placeArea(role, land);
  const cap = role === "pond" ? { w: 5, h: 4 } : { w: 2.5, h: 2.5 };
  return { w: r1(Math.max(1, Math.min(base.w, cap.w, r.w * 0.5))), h: r1(Math.max(1, Math.min(base.h, cap.h, r.h * 0.5))) };
}

/** Keep a thing with an area wholly inside the corner: slide its middle in from the edge. */
function slideIn(corner: Item, at: Point, area: { w: number; h: number }): Point {
  const r = cornerRect(corner);
  // the bounds are rounded inward, so a tenth of a meter of rounding never pushes an edge out
  const up = (n: number) => Math.ceil(n * 10 - 1e-6) / 10;
  const down = (n: number) => Math.floor(n * 10 + 1e-6) / 10;
  return { x: clampTo(at.x, up(r.x0 + area.w / 2), down(r.x1 - area.w / 2)), y: clampTo(at.y, up(r.y0 + area.h / 2), down(r.y1 - area.h / 2)) };
}

export type KidResult = { ok: true; item: ItemIn } | { ok: false; reason: "outside" | "no-name"; message: string };

/**
 * What a tap places, or why it does not. A tap outside the corner places
 * nothing and answers with a gentle line. A path is two taps: pass the first
 * as `from`, and the second is this one.
 */
export function kidPlace(kind: KidKind, at: Point, corner: Item, plan: Pick<Plan, "land" | "items">, from?: Point | null): KidResult {
  const name = corner.childName?.trim();
  if (!name || !corner.at || !corner.area) return { ok: false, reason: "no-name", message: "This corner has no name yet." };
  if (!insideCorner(corner, at)) return { ok: false, reason: "outside", message: OUTSIDE_LINE };
  const mine = possessive(name);
  const here = { x: r1(at.x), y: r1(at.y) };
  const pre = common(name);

  if (kind === "tree") {
    const first = plantsFor("child-tree", plan.land as Land)[0];
    if (first) return { ok: true, item: { role: "child-tree", plantId: first.id, label: clipLabel(`${mine} tree`), at: here, size: first.bareRoot ? "bare-root" : "potted", ...pre } };
    return { ok: true, item: { role: "layer-plant", layer: 2, label: clipLabel(`${mine} tree`), at: here, ...pre } };
  }
  if (kind === "berry") {
    const first = plantsFor("berry", plan.land as Land)[0];
    if (first) return { ok: true, item: { role: "berry", plantId: first.id, label: clipLabel(`${mine} berry bush`), at: here, size: first.bareRoot ? "bare-root" : "potted", ...pre } };
    return { ok: true, item: { role: "layer-plant", layer: 3, label: clipLabel(`${mine} berry bush`), at: here, ...pre } };
  }
  if (kind === "flowers") return { ok: true, item: { role: "layer-plant", layer: 4, label: clipLabel(`${mine} flowers`), at: here, ...pre } };
  if (kind === "hideout" || kind === "pond") {
    const role = kind === "pond" ? "pond" : "gazebo";
    const area = smallArea(role, corner, plan.land);
    return { ok: true, item: { role, label: clipLabel(`${mine} ${kind === "pond" ? "little pond" : "hiding place"}`), at: slideIn(corner, here, area), area, ...pre } };
  }
  // a path runs from the first tap to this one
  if (!from) return { ok: false, reason: "outside", message: "" };
  const line = lineItem("path", [from, here], plan);
  if (!line || dist(from, here) < 0.3) return { ok: false, reason: "outside", message: "Tap a little farther along for the end of your path." };
  return { ok: true, item: { ...line, label: clipLabel(`${mine} path`), ...pre } };
}

/* ---------------- undo ---------------- */

/** The last thing placed, and what is left. Null when nothing was placed. */
export function undoLast<T>(stack: T[]): { last: T; rest: T[] } | null {
  if (!stack.length) return null;
  return { last: stack[stack.length - 1], rest: stack.slice(0, -1) };
}

/* ---------------- holding the map: a view of the corner ---------------- */

/** How much of the land around the corner the child still sees, so the edge is plain. */
export function marginOf(corner: Pick<Item, "area">): number {
  const w = corner.area?.w ?? 6;
  const h = corner.area?.h ?? 6;
  return r1(Math.max(2, Math.min(w, h) * 0.3));
}

export interface CornerView {
  /** a plan whose land is the corner and a little around it, so the map is zoomed to it */
  plan: Plan;
  /** where the view's top left sits on the real land: add it to a tap in the view to get the real place */
  origin: Point;
  /** the corner's own rectangle, in the view's meters */
  rect: { x: number; y: number; w: number; h: number };
}

/**
 * The land as the child sees it: the corner and a margin around it, drawn as
 * its own small land. Everything inside the view is moved to its new top left,
 * the ground picture goes with it, and the property line is dropped (it would
 * point at the wrong place).
 */
export function cornerView(plan: Plan, corner: Item): CornerView {
  const land = plan.land;
  const r = cornerRect(corner);
  const m = marginOf(corner);
  const x0 = Math.max(0, r1(r.x0 - m));
  const y0 = Math.max(0, r1(r.y0 - m));
  const x1 = Math.min(land.widthM, r1(r.x1 + m));
  const y1 = Math.min(land.depthM, r1(r.y1 + m));
  const origin = { x: x0, y: y0 };
  const shift = (p: Point): Point => ({ x: r1(p.x - x0), y: r1(p.y - y0) });
  const inView = (p: Point) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  const items: Item[] = plan.items
    .filter((i) => i.id !== corner.id && i.at && inView(i.at))
    .map((i) => ({ ...i, at: shift(i.at!), ...(i.row ? { row: shift(i.row) } : {}), ...(i.path ? { path: i.path.map(shift) } : {}) }));
  const { boundary: _boundary, image, ...rest } = land;
  void _boundary;
  const view: Plan = {
    ...plan,
    items,
    land: {
      ...rest,
      widthM: r1(x1 - x0),
      depthM: r1(y1 - y0),
      gate: shift({ x: clampTo(land.gate.x, x0, x1), y: clampTo(land.gate.y, y0, y1) }),
      ...(image ? { image: { ...image, at: { x: image.at.x - x0, y: image.at.y - y0 } } } : {}),
    },
  };
  return { plan: view, origin, rect: { x: r1(r.x0 - x0), y: r1(r.y0 - y0), w: r.w, h: r.h } };
}

/** A tap in the corner view, as a place on the real land. */
export const fromView = (view: Pick<CornerView, "origin">, p: Point): Point => ({ x: r1(p.x + view.origin.x), y: r1(p.y + view.origin.y) });

/* ---------------- the hold that ends the child's view ---------------- */

/** How long a finger must stay down to hand the map back. A child will not do this by accident. */
export const HOLD_MS = 2000;

export interface Timers<H = unknown> {
  set: (fn: () => void, ms: number) => H;
  clear: (handle: H) => void;
}

export interface HoldTimer {
  /** a finger or a key went down */
  start: () => void;
  /** it came up, left, or was taken away before the time was up */
  cancel: () => void;
  readonly holding: boolean;
}

/**
 * A timer that fires once, only if `start` is not followed by `cancel` within
 * `ms`. The browser's timers are the default; a test passes its own.
 */
export function holdTimer<H = unknown>(onDone: () => void, ms: number = HOLD_MS, timers?: Timers<H>): HoldTimer {
  const t = (timers ?? { set: (fn: () => void, n: number) => globalThis.setTimeout(fn, n), clear: (h: unknown) => globalThis.clearTimeout(h as number) }) as Timers<H>;
  let handle: H | null = null;
  return {
    start() {
      if (handle !== null) return;
      handle = t.set(() => {
        handle = null;
        onDone();
      }, ms);
    },
    cancel() {
      if (handle === null) return;
      t.clear(handle);
      handle = null;
    },
    get holding() {
      return handle !== null;
    },
  };
}

/** The words a child's palette uses in the live region for a thing that was just placed. */
export const placedLine = (name: string, thing: KidThing) => `${possessive(name)} ${thing.noun} ${thing.noun.endsWith('s') ? 'are' : 'is'} in your corner.`;

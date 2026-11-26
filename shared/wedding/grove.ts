/*
 * Lane GROVE: the family grove, pure. The grove is a named area (role "zone",
 * `grove: true`) around the family tree. Trees for a birth and trees in
 * remembrance gather there by default: this file finds the grove, the ring of
 * spots kept for the trees to come and the next free one, the trees that stand
 * in it, the items a birth or a remembrance adds, the forty-day welcome's
 * saplings, the gatherings held there, and a child's private pins.
 * Nothing here is private by itself: a remembrance mark and a pin reach only
 * the partners because view.ts never sends them to anyone else.
 */

import { GROVE } from "./copy";
import { onTheLand } from "./geometry";
import { plantsFor } from "./land";
import { plantWord, withZone } from "./plants";
import type { ItemIn } from "./steps";
import { ROLE_KIND, type Gathering, type Item, type Journal, type Land, type Plan, type Point } from "./types";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** This item is the family grove. */
export const isGrove = (it: Pick<Item, "role" | "grove">): boolean => it.role === "zone" && it.grove === true;

/** The design's family grove: the first one, when a person placed more than one. */
export const groveOf = (plan: Pick<Plan, "items">): Item | undefined => plan.items.find((i) => isGrove(i) && !!i.at && !!i.area);

/** The family tree at the grove's heart: the one nearest its center, or the design's first. */
export function familyTreeOf(plan: Pick<Plan, "items">, grove?: Item): Item | undefined {
  const trees = plan.items.filter((i) => i.role === "family-tree" && i.at);
  if (!grove?.at || trees.length < 2) return trees[0];
  const c = grove.at;
  return [...trees].sort((a, b) => Math.hypot(a.at!.x - c.x, a.at!.y - c.y) - Math.hypot(b.at!.x - c.x, b.at!.y - c.y))[0];
}

/** Whether a point stands inside the grove's soft oval (with a little give at its edge). */
export function inGrove(grove: Pick<Item, "at" | "area">, p: Point | undefined, give = 1.08): boolean {
  if (!grove.at || !grove.area || !p) return false;
  const rx = (grove.area.w / 2) * give;
  const ry = (grove.area.h / 2) * give;
  const dx = (p.x - grove.at.x) / rx;
  const dy = (p.y - grove.at.y) / ry;
  return dx * dx + dy * dy <= 1;
}

/** How far apart the grove's spots stand, in meters: closer on a small yard, never more than seven. */
export const groveGap = (grove: Pick<Item, "area">): number => {
  const r = Math.min(grove.area?.w ?? 4, grove.area?.h ?? 4) / 2;
  return Math.min(7, Math.max(0.9, r * 0.8));
};

/**
 * The ring of spots kept for the trees to come: evenly round a soft oval
 * inside the clearing, starting from the top and going clockwise. Never a row.
 */
export function groveRing(grove: Pick<Item, "at" | "area">): Point[] {
  if (!grove.at || !grove.area) return [];
  const a = (grove.area.w / 2) * 0.82;
  const b = (grove.area.h / 2) * 0.82;
  const around = 2 * Math.PI * Math.sqrt((a * a + b * b) / 2);
  const n = Math.max(3, Math.min(12, Math.round(around / groveGap(grove))));
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const t = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.35;
    out.push({ x: r1(grove.at.x + a * Math.cos(t)), y: r1(grove.at.y + b * Math.sin(t)) });
  }
  return out;
}

/** A plant that stands on its own spot (not a row, a patch or a hedge). */
const standsAlone = (i: Item) => ROLE_KIND[i.role] === "plant" && !!i.at && !i.row && !i.area;

/** The grove's spots with no tree on them yet, on the land, in order. */
export function freeGroveSpots(plan: Pick<Plan, "items" | "land">, grove: Item): Point[] {
  const gap = groveGap(grove);
  const taken = plan.items.filter(standsAlone).map((i) => i.at as Point);
  return groveRing(grove).filter((s) => onTheLand(plan.land, s) && !taken.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < gap * 0.5));
}

/** The next free spot in the grove, or null when there is no grove or every spot has a tree. */
export function nextGroveSpot(plan: Pick<Plan, "items" | "land">): Point | null {
  const grove = groveOf(plan);
  return grove ? (freeGroveSpots(plan, grove)[0] ?? null) : null;
}

/** The trees standing in the grove, the family tree left out (it has its own place at the heart). */
export function groveTrees(plan: Pick<Plan, "items">, grove: Item): Item[] {
  const heart = familyTreeOf(plan, grove);
  return plan.items.filter((i) => standsAlone(i) && i.id !== heart?.id && inGrove(grove, i.at));
}

/** A child's tree: one with a child's role, or a child's name. */
export const isChildTree = (i: Pick<Item, "role" | "childName">) => i.role === "child-tree" || !!i.childName?.trim();

/** A tree that suits the grove's room: a crown no wider than the clearing gives it. */
function groveTree(role: "child-tree" | "great-tree", land: Land, grove?: Item) {
  const l = withZone(land);
  const room = grove?.area ? Math.max(2.5, Math.min(grove.area.w, grove.area.h) * 0.9) : Math.max(3, Math.min(land.widthM, land.depthM) / 3);
  return plantsFor(role, l, { maxCrownM: room })[0] ?? plantsFor(role, l)[0];
}

/** The label a tree for a birth carries: "the tree for Wren", or "a tree for a child". */
export const birthTreeLabel = (name?: string) => (name?.trim() ? `the tree for ${name.trim()}` : "a tree for a child");

/** A new tree for a birth, at a spot. It is the family's to plant: never a gift. */
export function birthTreeItem(plan: Pick<Plan, "items" | "land">, at: Point, name?: string): ItemIn {
  const p = groveTree("child-tree", plan.land, groveOf(plan));
  const n = name?.trim();
  return {
    role: "child-tree",
    ...(p ? { plantId: p.id } : { custom: { name: "A young tree", crownM: 4, heightM: 6 } }),
    label: birthTreeLabel(n),
    at: { x: r1(at.x), y: r1(at.y) },
    qty: 1,
    when: "later",
    ...(n ? { childName: n } : {}),
    ...(p ? { size: p.bareRoot ? ("bare-root" as const) : ("potted" as const) } : {}),
    gift: { open: false },
  };
}

/**
 * A new remembrance tree, at a spot. Its label never says remembrance: to
 * anyone but the partners it is an ordinary tree in the grove.
 */
export function remembranceTreeItem(plan: Pick<Plan, "items" | "land">, at: Point): ItemIn {
  const grove = groveOf(plan);
  const p = groveTree("great-tree", plan.land, grove);
  const word = p ? plantWord(p) : "young tree";
  const here = grove && inGrove(grove, at) ? " in the family grove" : "";
  return {
    role: "great-tree",
    ...(p ? { plantId: p.id } : { custom: { name: "A young tree", crownM: 6, heightM: 10 } }),
    label: `the ${word}${here}`,
    at: { x: r1(at.x), y: r1(at.y) },
    qty: 1,
    when: "later",
    remembrance: true,
    ...(p ? { size: p.bareRoot ? ("bare-root" as const) : ("potted" as const) } : {}),
    gift: { open: false },
  };
}

/**
 * The forty-day welcome's saplings for the child's orchard: young fruit trees
 * on the grove's free spots, then just outside it, open for the circle to bring.
 */
export function saplingItems(plan: Pick<Plan, "items" | "land">, count = 4): ItemIn[] {
  const grove = groveOf(plan);
  const heart = familyTreeOf(plan, grove);
  const c = grove?.at ?? heart?.at;
  if (!c) return [];
  const spots: Point[] = grove ? freeGroveSpots(plan, grove).slice(1) : [];
  if (spots.length < count) {
    // beside the grove: a looser ring just past its edge, starting where the grove's own spots end
    const a = (grove?.area?.w ?? 6) / 2 + 1.5;
    const b = (grove?.area?.h ?? 5) / 2 + 1.5;
    for (let i = 0; i < 10 && spots.length < count; i++) {
      const t = Math.PI / 2 + (i * 2 * Math.PI) / 10;
      const s = { x: r1(c.x + a * Math.cos(t)), y: r1(c.y + b * Math.sin(t)) };
      if (onTheLand(plan.land, s)) spots.push(s);
    }
  }
  const fruit = plantsFor("orchard", withZone(plan.land), { maxCrownM: Math.max(3, Math.min(plan.land.widthM, plan.land.depthM) / 3) });
  return spots.slice(0, count).map((at, i) => {
    const p = fruit[i % Math.max(1, fruit.length)];
    return {
      role: "orchard" as const,
      ...(p ? { plantId: p.id } : { custom: { name: "A young fruit tree", crownM: 4, heightM: 5 } }),
      label: GROVE.welcome.saplingLabel,
      at,
      qty: 1,
      when: "later" as const,
      round: GROVE.welcome.round,
      ...(p ? { size: p.bareRoot ? ("bare-root" as const) : ("potted" as const) } : {}),
      gift: { open: true },
    };
  });
}

/** The gathering's name for a birth: "A tree for Wren", or "A tree for a child". */
export const birthGatheringTitle = (name?: string) => (name?.trim() ? `${GROVE.birth.titleFor} ${name.trim()}` : GROVE.birth.titleNone);

/** The gathering's name for a remembrance. It never carries the name of the one remembered: the partners type one in only if they wish. */
export const remembranceGatheringTitle = () => GROVE.remember.gatheringTitle;

/** A gathering held at the grove: its "where" names it. */
export const atGrove = (g: Pick<Gathering, "where">) => (g.where ?? "").trim().toLowerCase() === GROVE.where.toLowerCase();

/** The note a birth's gathering starts with: the placenta line only when the partners ask for it. */
export const birthGatheringNote = (withPlacenta: boolean) => (withPlacenta ? `${GROVE.birth.note} ${GROVE.birth.placentaNote}` : GROVE.birth.note);

/* ---------------- a child's private pins ---------------- */

/** The private notes pinned to the map for a child's tree, oldest first. */
export function pinsFor(journal: Journal[], treeId: string): Journal[] {
  return journal.filter((j) => j.private && j.at && j.itemId === treeId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* ---------------- the names spoken at the family tree ---------------- */

/** The note that keeps the names: "<prefix> <own names>" and, on the next line, the children hoped for. */
export function namesText(own: string, children: string): string {
  const o = own.replace(/\s+/g, " ").trim();
  const c = children.replace(/\s+/g, " ").trim();
  return [`${GROVE.names.prefix} ${o}`.trim(), c ? `${GROVE.names.childrenMark} ${c}` : ""].filter(Boolean).join("\n");
}

/** The names back out of a kept note. */
export function readNames(text: string): { own: string; children: string } {
  const [first, ...rest] = text.split("\n");
  const own = first.startsWith(GROVE.names.prefix) ? first.slice(GROVE.names.prefix.length).trim() : "";
  const line = rest.find((l) => l.startsWith(GROVE.names.childrenMark)) ?? "";
  return { own, children: line.slice(GROVE.names.childrenMark.length).trim() };
}

/** A note that keeps the names spoken at the family tree: private, and starting with the card's own words. */
export const isNamesNote = (n: Pick<Journal, "private" | "text">) => !!n.private && n.text.startsWith(GROVE.names.prefix);

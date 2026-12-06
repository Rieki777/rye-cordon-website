/*
 * The elder's "Leave a thought about" menu, made short enough for a phone:
 * the whole design first, then the places, then the trees and plants. Fence
 * rows are one entry, a name that repeats many times is one entry, and a
 * name that repeats a few times is told apart by where it stands on the map.
 * Pure, so it can be tested without a page.
 */

import { itemName } from "@shared/wedding/geometry";
import { ROLE_KIND, type Item, type Plan, type Point } from "@shared/wedding/types";
import { namingKind } from "@shared/wedding/terms";

/** The value of the "whole design" entry. A thought about it is pinned in the middle of the land. */
export const WHOLE_DESIGN = "whole";

export interface AboutOption {
  value: string;
  label: string;
}

export interface AboutGroup {
  label: string;
  options: AboutOption[];
}

/** More of one name than this and it becomes one entry. */
const MANY = 3;
const FENCE: Item["role"][] = ["fence-tree", "fence-shrub"];

/**
 * A thing's entry: its kind, then its own name when it has one ("Great tree:
 * the wedding oak"). A name that only repeats the kind is left out ("House",
 * never "House: the house"); a name that already says the kind stands alone
 * ("The linden for a child", never "Linden: the linden for a child"); and the
 * name after the colon starts small ("A home for wild neighbors: an owl box").
 */
export function nameOf(i: Item, kind?: Plan["kind"]): string {
  // a land design has "the mound", never "the wedding mound"
  const n = itemName(i, kind);
  const label = i.label?.trim();
  if (!label) return n;
  const core = label.replace(/^(the|a|an)\s+/i, "").toLowerCase();
  const kindWord = n.replace(/^(the|a|an)\s+/i, "").toLowerCase();
  if (core === kindWord) return n;
  // the kind, or its plural, as a whole word in the name: "the oaks in the north woods", "three comfrey plants"
  const words = core.split(/[\s,]+/);
  const forms = [kindWord, `${kindWord}s`, `${kindWord}es`, kindWord.replace(/y$/, "ies")];
  const k = kindWord.split(/\s+/).length;
  const says = words.some((_, at) => forms.includes(words.slice(at, at + k).join(" ")));
  if (says) return label.charAt(0).toUpperCase() + label.slice(1);
  // only an article is made small: "Wren's linden" keeps its capital
  const small = /^(The|A|An)\s/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
  return `${n}: ${small}`;
}

/** Where on the map a spot stands, in plain words: "top left of the map", "the middle of the map". */
export function whereOnMap(plan: Pick<Plan, "land">, at: Point): string {
  const third = (v: number, size: number) => (size > 0 ? Math.min(2, Math.max(0, Math.floor((v / size) * 3))) : 1);
  const row = ["top", "middle", "bottom"][third(at.y, plan.land.depthM)];
  const col = ["left", "middle", "right"][third(at.x, plan.land.widthM)];
  if (row === "middle" && col === "middle") return "the middle of the map";
  if (row === "middle") return `the ${col} side of the map`;
  if (col === "middle") return `the ${row} of the map`;
  return `the ${row} ${col} of the map`;
}

/** The menu, grouped. Each value is an item id, or WHOLE_DESIGN. */
export function aboutGroups(plan: Pick<Plan, "items" | "land"> & Partial<Pick<Plan, "kind">>): AboutGroup[] {
  const placed = plan.items.filter((i) => i.at);
  const group = (items: Item[]): AboutOption[] => {
    const byName = new Map<string, Item[]>();
    for (const i of items) {
      const n = nameOf(i, namingKind(plan));
      byName.set(n, [...(byName.get(n) ?? []), i]);
    }
    const out: AboutOption[] = [];
    for (const [name, list] of Array.from(byName)) {
      if (list.length === 1) out.push({ value: list[0].id, label: name });
      else if (list.length > MANY) out.push({ value: list[0].id, label: `${name}, ${list.length.toLocaleString("en-US")} of them` });
      else {
        // a few of one name: tell them apart by where they stand
        const seen = new Map<string, number>();
        for (const i of list) {
          const where = whereOnMap(plan, i.at!);
          const n = (seen.get(where) ?? 0) + 1;
          seen.set(where, n);
          out.push({ value: i.id, label: `${name}, at ${where}${n > 1 ? ` (${n})` : ""}` });
        }
      }
    }
    return out;
  };

  const places = placed.filter((i) => ROLE_KIND[i.role] === "place");
  const fences = placed.filter((i) => FENCE.includes(i.role));
  const plants = placed.filter((i) => ROLE_KIND[i.role] === "plant" && !FENCE.includes(i.role));
  const groups: AboutGroup[] = [{ label: "The whole design", options: [{ value: WHOLE_DESIGN, label: "The whole design" }] }];
  if (places.length) groups.push({ label: "Places", options: group(places) });
  const living = group(plants);
  if (fences.length) living.push({ value: fences[0].id, label: fences.length === 1 ? nameOf(fences[0], namingKind(plan)) : `The fence rows, ${fences.length.toLocaleString("en-US")} of them` });
  if (living.length) groups.push({ label: "Trees and plants", options: living });
  return groups;
}

/** Where a thought about this entry is pinned, and the item it is about (none for the whole design). */
export function aboutSpot(plan: Pick<Plan, "items" | "land">, value: string): { at: Point; itemId?: string } | null {
  if (value === WHOLE_DESIGN) return { at: { x: plan.land.widthM / 2, y: plan.land.depthM / 2 } };
  const it = plan.items.find((i) => i.id === value);
  return it?.at ? { at: it.at, itemId: it.id } : null;
}

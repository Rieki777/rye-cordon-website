/*
 * Ruling bodies as a tag on a plant: the words, and the one pure function that
 * says, for a design, which of its plants the books name and which side of the
 * house each stands on. The data is `ruling` on the plants in plants.ts, filled
 * only for plants the books name (Book 4, "A secret science"). Every line here
 * is the books' teaching, told as the books tell it, never the site's own
 * claim, and none says what a plant does for a body or a mind.
 */

import { RULING_BODIES } from "./canon";
import { COMPASS, ROLE_KIND, type Compass, type Item } from "./types";
import { plantById, RULING_SOURCE, type RulingId } from "./plants";

export const RULING_ORDER: RulingId[] = ["sun", "moon", "venus", "mars", "mercury"];

/** "Sun", "Moon", "Venus": the short name on a chip. */
export const RULING_SHORT: Record<RulingId, string> = { sun: "Sun", moon: "Moon", venus: "Venus", mars: "Mars", mercury: "Mercury" };

/** "the Sun", "the Moon", "Venus": the name in a sentence. */
export function rulingName(id: RulingId): string {
  const b = RULING_BODIES.find((x) => x.id === id);
  return (b?.name ?? RULING_SHORT[id]).replace(/^The /, "the ");
}

/** The accessible name of a plant's tag: "Ruled by Venus, the books say". */
export const rulingLabel = (id: RulingId): string => `Ruled by ${rulingName(id)}, the books say`;

export const RULING_TAG = {
  /** the View controls choice */
  toggle: "Ruling bodies, as the books tell them",
  toggleHint: "A small tag on each plant the books name: the Sun, the Moon, Venus, Mars or Mercury. It is the books' teaching, not mine.",
  /** the filter in the palette and the library */
  filter: "By ruling body",
  filterHint: "The books name some plants for each body. Choose one to see only those.",
  none: "None of these plants is one the books name for that body.",
  source: RULING_SOURCE,
};

export const AROUND = {
  title: "Around the home, as the books tell it",
  /** under the fold's head, while it is closed */
  line: "The plants the books name for the Sun, the Moon, Venus, Mars and Mercury",
  lead: "The books name plants of the Sun, the Moon, Venus, Mars and Mercury, and tell of planting a family's land with care as arranging those bodies around the home. The books do not say which side of the home each body's plants belong on, so I do not say it either.",
  none: "None of the plants in this design is one the books name yet. Nothing needs to be.",
  noHouse: "Place the house on the map, and I will say which side of it each plant the books name stands on, as you drew it.",
  sideHead: "Where each plant the books name stands in your design, from the house:",
  beside: "beside the house",
  source: [RULING_SOURCE],
};

const SIDE_WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** The compass word for where a point lies from another, on a map whose top is `upIs`. Null when they are almost one place. */
export function sideOf(from: { x: number; y: number }, to: { x: number; y: number }, upIs: Compass, near = 3): string | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) < near) return null;
  const steps = Math.round(Math.atan2(dx, -dy) / (Math.PI / 4));
  const up = COMPASS.indexOf(upIs);
  return SIDE_WORD[COMPASS[(((steps + up) % 8) + 8) % 8]];
}

export interface AroundEntry {
  name: string;
  qty: number;
  /** "northeast", or "beside the house"; absent when the design has no house */
  side?: string;
}
export interface AroundGroup {
  id: RulingId;
  entries: AroundEntry[];
}

/** The plants of a design that carry a ruling tag, grouped by body in the books' order, with the side of the house each stands on. */
export function aroundTheHome(items: Item[], upIs: Compass): { groups: AroundGroup[]; house: boolean } {
  const house = items.find((i) => i.role === "house");
  const groups: AroundGroup[] = [];
  for (const id of RULING_ORDER) {
    const entries: AroundEntry[] = [];
    for (const it of items) {
      if (ROLE_KIND[it.role] !== "plant") continue;
      const p = plantById(it.plantId);
      if (p?.ruling !== id) continue;
      const name = it.label?.trim() || p.name;
      const side = house && house.at ? (it.at ? (sideOf(house.at, it.at, upIs) ?? AROUND.beside) : undefined) : undefined;
      const same = entries.find((e) => e.name === name && e.side === side);
      if (same) same.qty += it.qty;
      else entries.push({ name, qty: it.qty, side });
    }
    if (entries.length) groups.push({ id, entries });
  }
  return { groups, house: !!house };
}

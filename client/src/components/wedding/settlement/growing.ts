/*
 * What grows on a design, layer by layer: each kind of plant once, with how
 * many of it, and the same plants as their people placed them. A shared
 * design's page (pages/wedding/SharedDesign.tsx) and a neighbor's land in a
 * settlement (DomainCopy.tsx) both draw their list from here.
 */

import { itemName } from "@shared/wedding/geometry";
import { layerOf } from "@shared/wedding/land";
import { plantById } from "@shared/wedding/plants";
import { ROLE_KIND, type Item, type Layer } from "@shared/wedding/types";

export interface Kind {
  key: string;
  name: string;
  plantId?: string;
  /** how many of it stand on the land */
  n: number;
}
export interface Growing {
  /** each kind of plant once, the most first */
  kinds: Kind[];
  /** the same plants as their people placed them: "The birches along the north fence", 10 */
  placed: [string, number][];
  total: number;
}

/** The plants on a design, layer by layer. A plant is known by its kind: the library's, one from the wider catalogue by its own name, or what it was placed as. */
export function growingOn(items: Item[]): Map<Layer, Growing> {
  const out = new Map<Layer, { kinds: Map<string, Kind>; placed: Map<string, number>; total: number }>();
  for (const it of items) {
    const layer = ROLE_KIND[it.role] === "plant" ? layerOf(it) : undefined;
    if (!layer) continue;
    const n = Math.max(1, Math.round(it.qty));
    const here = out.get(layer) ?? { kinds: new Map<string, Kind>(), placed: new Map<string, number>(), total: 0 };
    const name = itemName(it);
    const key = plantById(it.plantId) ? it.plantId! : name;
    const kind = here.kinds.get(key) ?? { key, name, plantId: it.plantId, n: 0 };
    here.kinds.set(key, { ...kind, n: kind.n + n });
    const as = it.label.trim() || name;
    here.placed.set(as, (here.placed.get(as) ?? 0) + n);
    here.total += n;
    out.set(layer, here);
  }
  const done = new Map<Layer, Growing>();
  out.forEach((g, l) => done.set(l, { kinds: Array.from(g.kinds.values()).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), placed: Array.from(g.placed), total: g.total }));
  return done;
}

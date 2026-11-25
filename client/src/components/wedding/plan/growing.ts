/*
 * "Where it is now": the books tell of seedlings raised from seed in pots at
 * home before the land exists (Book 5, Anastasia's Russia). A plant can say
 * where it is on that road: still a seed, growing in a pot at home, ready to
 * go into the ground, or in the ground.
 *
 * The plan has no field for this yet. Its `size` ("seed" or "potted") says
 * how a plant comes, which is close to the first two words but cannot tell
 * "ready" from "growing", or any of them from "in the ground". So the choice
 * is kept in this browser, per design and per item, and choosing "seed" or a
 * pot also sets the plant's size, which the plan does keep. The model change
 * that would make the whole choice real is one optional field on an item.
 */

import { useCallback, useEffect, useState } from "react";
import { ROLE_KIND, type Item, type PlantSize } from "@shared/wedding/types";

export type Growing = "seed" | "pot" | "ready" | "ground";

export interface GrowingStep {
  value: Growing;
  label: string;
}

export const GROWING_STEPS: GrowingStep[] = [
  { value: "seed", label: "Still a seed" },
  { value: "pot", label: "Growing in a pot at home" },
  { value: "ready", label: "Ready to go into the ground" },
  { value: "ground", label: "In the ground" },
];

export const growingLabel = (g: Growing): string => GROWING_STEPS.find((s) => s.value === g)?.label ?? "";

/** The line that cites the books where this idea comes from. */
export const GROWING_SOURCE = "In the books, families raise cedars and oaks from seed in clay pots in their city apartments, so the trees are already a meter high when the land is theirs (Book 5, Who Are We?: Anastasia's Russia).";

/** The line that says plainly where the choice is kept. */
export const GROWING_KEPT = "This note stays on this phone for now. The other person will not see it on theirs.";

/** What the plan keeps for a choice: a seed is a seed, a plant in a pot or ready to move is potted, and one in the ground says nothing new. */
export function sizeForGrowing(g: Growing): PlantSize | undefined {
  if (g === "seed") return "seed";
  if (g === "pot" || g === "ready") return "potted";
  return undefined;
}

/** Still at home: a seed, in a pot, or ready to go. */
export const atHome = (g: Growing | undefined): boolean => g === "seed" || g === "pot" || g === "ready";

/** Where this browser keeps the choices for one design. */
export const growingKey = (planId: string) => `wr-growing-${planId}`;

const VALUES: Growing[] = ["seed", "pot", "ready", "ground"];

/** The choices read back from storage. Anything that is not a known choice is dropped. */
export function parseGrowing(raw: unknown): Record<string, Growing> {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  const out: Record<string, Growing> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [id, g] of Object.entries(v as Record<string, unknown>)) {
    if (typeof g === "string" && (VALUES as string[]).includes(g)) out[id] = g as Growing;
  }
  return out;
}

/** What this page remembers while the browser keeps nothing (a private window), so the screen still follows the choice. */
const memory: Record<string, Record<string, Growing>> = {};

export function readGrowing(planId: string): Record<string, Growing> {
  try {
    return parseGrowing(window.localStorage.getItem(growingKey(planId)));
  } catch {
    return memory[planId] ?? {};
  }
}

/** Keep the choices. False where the browser keeps nothing. */
export function writeGrowing(planId: string, map: Record<string, Growing>): boolean {
  memory[planId] = map;
  try {
    if (Object.keys(map).length) window.localStorage.setItem(growingKey(planId), JSON.stringify(map));
    else window.localStorage.removeItem(growingKey(planId));
    return true;
  } catch {
    return false;
  }
}

/** The choices with one changed. A null takes the note away. */
export function withGrowing(map: Record<string, Growing>, itemId: string, value: Growing | null): Record<string, Growing> {
  const next = { ...map };
  if (value === null) delete next[itemId];
  else next[itemId] = value;
  return next;
}

/** The plants of a design that are still at home, by what each choice says. */
export function growingAtHome(items: Item[], map: Record<string, Growing>): Item[] {
  return items.filter((i) => ROLE_KIND[i.role] === "plant" && atHome(map[i.id]));
}

/** How many plants are still at home. */
export const countAtHome = (items: Item[], map: Record<string, Growing>) => growingAtHome(items, map).length;

/* ---------------- one shared copy while the page is open ---------------- */

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

/** The choices for a design, and a way to change one. Every screen that asks sees the same choices. */
export function useGrowing(planId: string): [Record<string, Growing>, (itemId: string, value: Growing | null) => boolean] {
  const [map, setMap] = useState<Record<string, Growing>>({});
  useEffect(() => {
    const read = () => setMap(readGrowing(planId));
    read();
    listeners.add(read);
    return () => void listeners.delete(read);
  }, [planId]);
  const set = useCallback(
    (itemId: string, value: Growing | null) => {
      const ok = writeGrowing(planId, withGrowing(readGrowing(planId), itemId, value));
      tell();
      return ok;
    },
    [planId],
  );
  return [map, set];
}

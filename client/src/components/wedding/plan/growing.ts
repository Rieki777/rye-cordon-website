/*
 * "Where it is now": the books tell of seedlings raised from seed in pots at
 * home before the land exists (Book 5, Anastasia's Russia). A plant can say
 * where it is on that road: still a seed, growing in a pot at home, ready to
 * go into the ground, or in the ground.
 *
 * The choice lives on the plant itself (`Item.growing`), so both partners see
 * it. An earlier version kept it in this browser; `choicesToMove` finds any
 * such choice for a design so the screen can move it onto its plant once, then
 * clear it. Choosing "seed" or a pot also sets how the plant comes (`size`).
 */

import { ROLE_KIND, type Growing, type Item, type PlantSize } from "@shared/wedding/types";

export type { Growing };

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
export const GROWING_SOURCE = "In the books, Anastasia pictures families who raise cedars and oaks from seed in clay pots in their city apartments, so the trees are already a meter high when the land is theirs (Book 5, Who Are We?: Anastasia's Russia).";

/** What the plan keeps for a choice: a seed is a seed, a plant in a pot or ready to move is potted, and one in the ground says nothing new. */
export function sizeForGrowing(g: Growing): PlantSize | undefined {
  if (g === "seed") return "seed";
  if (g === "pot" || g === "ready") return "potted";
  return undefined;
}

/** Still at home: a seed, in a pot, or ready to go. */
export const atHome = (g: Growing | undefined): boolean => g === "seed" || g === "pot" || g === "ready";

/** Where this browser kept the choices for one design, before they lived on the plants. */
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

/** What this browser still holds for a design from before. Never throws. */
export function oldChoices(planId: string): Record<string, Growing> {
  try {
    return parseGrowing(window.localStorage.getItem(growingKey(planId)));
  } catch {
    return {};
  }
}

/** Let the old choices go. */
export function clearOldChoices(planId: string): void {
  try {
    window.localStorage.removeItem(growingKey(planId));
  } catch {
    /* a browser that keeps nothing has nothing to clear */
  }
}

/** The choices still to move onto their plants: only for plants that are here and have said nothing yet. */
export function choicesToMove(items: Item[], old: Record<string, Growing>): { id: string; growing: Growing }[] {
  const out: { id: string; growing: Growing }[] = [];
  for (const it of items) {
    const g = old[it.id];
    if (g && ROLE_KIND[it.role] === "plant" && !it.growing) out.push({ id: it.id, growing: g });
  }
  return out;
}

/** The plants of a design that are still at home, by what each says. */
export function growingAtHome(items: Item[]): Item[] {
  return items.filter((i) => ROLE_KIND[i.role] === "plant" && atHome(i.growing));
}

/** How many plants are still at home. */
export const countAtHome = (items: Item[]) => growingAtHome(items).length;

/*
 * The few things every guest screen of the circle reads from the view:
 * stake numbers, what each gift's map claim looks like, and the names of the
 * people the circle is for. One hook so the list, the land and a single gift
 * agree. `couple` is the couple's title in a wedding and the land's own name
 * in a planting day, and `w` is every other word that differs between them.
 */

import { useWedding } from "@/components/wedding/store";
import { dayWords } from "@shared/wedding/dayWords";
import { spotNumbers } from "@shared/wedding/land";
import { claimedForMap } from "./helpers";

import type { View } from "@shared/wedding/types";

/**
 * Everything worked out from one view. A long list draws a card for each
 * gift and every card asks for this, so the answer is kept for as long as
 * the view is the same view: the stake numbers are worked out once for the
 * whole list, not once for each card.
 */
const known = new WeakMap<View, ReturnType<typeof work>>();

function work(view: View) {
  const items = view.plan.items;
  const claims = view.circle.claims;
  const spots = spotNumbers(view.plan, view.day);
  const claimed = claimedForMap(items, claims);
  const mine = claims.filter((c) => c.mine);
  const byId = new Map(items.map((i) => [i.id, i]));
  const w = dayWords(view.plan);
  return { view, items, claims, spots, claimed, mine, byId, couple: w.host, w };
}

export function useCircleData() {
  const { view } = useWedding();
  let got = known.get(view);
  if (!got) {
    got = work(view);
    known.set(view, got);
  }
  return got;
}

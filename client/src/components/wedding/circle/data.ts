/*
 * The few things every guest screen of the circle reads from the view:
 * stake numbers, what each gift's map claim looks like, and the couple's
 * names. One hook so the list, the land and a single gift agree.
 */

import { useMemo } from "react";
import { useWedding } from "@/components/wedding/store";
import { spotNumbers } from "@shared/wedding/land";
import { coupleTitle } from "@shared/wedding/terms";
import { claimedForMap } from "./helpers";

export function useCircleData() {
  const { view } = useWedding();
  const items = view.plan.items;
  const claims = view.circle.claims;
  const spots = useMemo(() => spotNumbers(view.plan, view.day), [view.plan, view.day]);
  const claimed = useMemo(() => claimedForMap(items, claims), [items, claims]);
  const mine = useMemo(() => claims.filter((c) => c.mine), [claims]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  return { view, items, claims, spots, claimed, mine, byId, couple: coupleTitle(view.plan) };
}

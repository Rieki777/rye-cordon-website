/*
 * The few things every guest screen of the circle reads from the view:
 * stake numbers, what each gift's map claim looks like, and the names of the
 * people the circle is for. One hook so the list, the land and a single gift
 * agree. `couple` is the couple's title in a wedding and the land's own name
 * in a planting day, and `w` is every other word that differs between them.
 */

import { useMemo } from "react";
import { useWedding } from "@/components/wedding/store";
import { dayWords } from "@shared/wedding/dayWords";
import { spotNumbers } from "@shared/wedding/land";
import { claimedForMap } from "./helpers";

export function useCircleData() {
  const { view } = useWedding();
  const items = view.plan.items;
  const claims = view.circle.claims;
  const spots = useMemo(() => spotNumbers(view.plan, view.day), [view.plan, view.day]);
  const claimed = useMemo(() => claimedForMap(items, claims), [items, claims]);
  const mine = useMemo(() => claims.filter((c) => c.mine), [claims]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const w = useMemo(() => dayWords(view.plan), [view.plan]);
  return { view, items, claims, spots, claimed, mine, byId, couple: w.host, w };
}

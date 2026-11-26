/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The one line of scale text that sits under every printed map. The map
 * module is adding a scale bar and a `scaleNote` function; when that function
 * is there, its words are used. Until then the line says how big the land is,
 * in whole meters, so a printed map is never left with no scale at all.
 */

import * as MapModule from "@/components/wedding/map";
import type { Plan } from "@shared/wedding/types";

type Note = (land: Plan["land"]) => string;

/** The scale line for a land: the map module's own words when it has them, else the land's size in meters. */
export function scaleLine(plan: Pick<Plan, "land">): string {
  const note = (MapModule as unknown as { scaleNote?: Note }).scaleNote;
  if (typeof note === "function") {
    try {
      const said = note(plan.land);
      if (typeof said === "string" && said.trim()) return said.trim();
    } catch {
      /* fall back to the size */
    }
  }
  const { widthM, depthM } = plan.land;
  return `The land is ${Math.round(widthM)} by ${Math.round(depthM)} meters`;
}

/** Under a printed map: a marked place for one line of scale. */
export function ScaleLine({ plan }: { plan: Pick<Plan, "land"> }) {
  return (
    <p className="wp-scale" data-scale-note>
      {scaleLine(plan)}
    </p>
  );
}

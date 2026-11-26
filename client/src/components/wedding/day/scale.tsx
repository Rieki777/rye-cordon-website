/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The one line of scale text that sits under every printed map: the land's
 * size in whole meters, and what a centimeter on the page stands for. The ink
 * map itself carries a scale bar and a north arrow.
 */

import { scaleNote } from "@/components/wedding/map";
import type { Plan } from "@shared/wedding/types";

/** The width a printed map is laid out at, in centimeters (the print box is 150 mm wide). */
const PRINTED_CM = 15;

/** The scale line for a land. */
export function scaleLine(plan: Pick<Plan, "land">): string {
  const { widthM, depthM } = plan.land;
  const size = `The land is ${Math.round(widthM).toLocaleString("en-US")} by ${Math.round(depthM).toLocaleString("en-US")} meters`;
  let note = "";
  try {
    note = scaleNote(widthM, PRINTED_CM).trim();
  } catch {
    /* the size alone is enough */
  }
  return note ? `${size}. ${note.replace(/\.$/, "")}.` : size;
}

/** Under a printed map: one line of scale. */
export function ScaleLine({ plan }: { plan: Pick<Plan, "land"> }) {
  return (
    <p className="wp-scale" data-scale-note>
      {scaleLine(plan)}
    </p>
  );
}

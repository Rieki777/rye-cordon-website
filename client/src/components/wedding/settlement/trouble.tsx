/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Why something did not go through, said beside the button that was pressed
 * (space-13). The settlement's page is long: a notice above the map is never
 * seen by someone calling a work party far below it. The page keeps the one
 * trouble there is and which spot it belongs to; each form and card draws the
 * line for its own spot, and takes it back when it is opened, shut or typed in:
 * a refusal never outlives the words it was about.
 */

import { createContext, useContext, useMemo } from "react";
import type { SettleStep } from "@shared/wedding/settlement";

/** the spot of trouble with the page as a whole: said at its top, scrolled into view */
export const PAGE = "page";

export interface SettleSpotTrouble {
  at: string;
  text: string;
}

/** Which form or card sent a step. */
export function spotOf(step: SettleStep): string {
  switch (step.step) {
    case "gathering.add":
      // the form for an open day stands in its work party's own card, and there may be several
      return step.after ? `add:${step.after}` : `add:${step.kind}`;
    case "gathering.remove":
    case "gathering.answer":
    case "gathering.link":
      return `gathering:${step.id}`;
    case "domain.remove":
      return `remove:${step.id}`;
    default:
      return step.step;
  }
}

/** What is left of the trouble once the form at `at` begins afresh: another spot's own line stays. */
export const clearedAt = (trouble: SettleSpotTrouble | null, at: string) => (trouble?.at === at ? null : trouble);

export const TroubleContext = createContext<{ trouble: SettleSpotTrouble | null; clear: (at: string) => void }>({ trouble: null, clear: () => undefined });

/** Takes back the line at one spot: for a form's or a question's opening, its Cancel, and typing in it. */
export function useClear(at: string): () => void {
  const { clear } = useContext(TroubleContext);
  return useMemo(() => () => clear(at), [clear, at]);
}

/** The line itself: nothing at all until there is trouble at this spot. */
export function TroubleLine({ at }: { at: string }) {
  const { trouble } = useContext(TroubleContext);
  return trouble?.at === at ? (
    <p role="alert" className="wr-error mt-2">
      {trouble.text}
    </p>
  ) : null;
}

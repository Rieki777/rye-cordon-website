/*
 * The welcome the second partner gets the first time they open their
 * invitation. It lives on the story stage, so that is where the first open
 * lands; every open after that lands on the design. The "seen it" mark is
 * kept in this browser only.
 */

import { homeStage } from "@shared/wedding/stages";
import type { View } from "@shared/wedding/types";

export const welcomeKey = (planId: string) => `wr-welcomed-${planId}`;

/** The stage a key opens on: the story's welcome for a second partner who has not had it yet, otherwise home. */
export function landingStage(view: Pick<View, "role" | "seat" | "plan">) {
  if (view.role === "partner" && view.seat === "b" && view.plan.kind !== "land") {
    try {
      if (!window.localStorage.getItem(welcomeKey(view.plan.id))) return "story" as const;
    } catch {
      /* storage can be blocked: home it is */
    }
  }
  return homeStage(view.role);
}

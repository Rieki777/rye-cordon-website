/*
 * Where a key opens. The second partner gets a welcome the first time they
 * open their invitation; it lives on the story stage, so that is where the
 * first open lands. After that a partner comes back to the stage they were
 * last on in this design, and the very first time ever to the story, where
 * the opening words are. The "seen it" mark and the last stage are kept in
 * this browser only. Everyone else lands on their own home stage.
 */

import { homeStage, stagesFor } from "@shared/wedding/stages";
import type { View } from "@shared/wedding/types";
import { lastStage } from "./linkMemory";

export const welcomeKey = (planId: string) => `wr-welcomed-${planId}`;

type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } | null;

const storage = (): Store => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** The stage a key opens on. */
export function landingStage(view: Pick<View, "role" | "seat" | "plan">, store: Store = storage()) {
  if (view.role !== "partner") return homeStage(view.role);
  const allowed = stagesFor(view.role, view.plan.kind, !!view.plan.plantingDay).map((s) => s.id);
  try {
    if (view.seat === "b" && view.plan.kind !== "land" && !store?.getItem(welcomeKey(view.plan.id))) return "story" as const;
  } catch {
    /* storage can be blocked: carry on */
  }
  const last = lastStage(view.plan.id, allowed, store);
  if (last) return last;
  return allowed.includes("story") ? ("story" as const) : homeStage(view.role);
}

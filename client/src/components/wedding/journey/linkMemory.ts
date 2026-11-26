/*
 * What this browser remembers about the links it has opened, so a closed
 * link can be answered in the right words, and a partner comes back to the
 * stage they were last on. Nothing here is the key itself: a link is
 * remembered by a short fingerprint that cannot be turned back into it.
 * Storage can be blocked or empty; then everything here simply forgets.
 */

import type { StageId } from "@shared/wedding/stages";
import type { Role } from "@shared/wedding/types";

/** The people asked into a design, who never began it and never gave an email. */
export type CircleRole = Exclude<Role, "partner">;

/** A short fingerprint of a key (FNV-1a), so the key itself is never stored. */
export function fingerprint(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const roleKey = (key: string) => `wr-link-${fingerprint(key)}`;
export const lastStageKey = (planId: string) => `wr-last-${planId}`;

interface Store {
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
}

const storage = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Remember that this key opened for someone in the circle (an elder, a household or a guest). */
export function rememberLink(key: string, role: Role, store: Store | null = storage()) {
  try {
    if (role !== "partner") store?.setItem(roleKey(key), role);
  } catch {
    /* storage can be blocked */
  }
}

/** Who this key opened for before, when it was someone in the circle. */
export function linkRole(key: string, store: Store | null = storage()): CircleRole | null {
  try {
    const r = store?.getItem(roleKey(key));
    return r === "elder" || r === "household" || r === "guest" ? r : null;
  } catch {
    return null;
  }
}

/** Remember the stage a partner is on, for the next time they open their link. */
export function rememberStage(planId: string, stage: StageId, store: Store | null = storage()) {
  try {
    store?.setItem(lastStageKey(planId), stage);
  } catch {
    /* storage can be blocked */
  }
}

/** The stage a partner was last on in this design, when it is still one of theirs. */
export function lastStage(planId: string, allowed: readonly StageId[], store: Store | null = storage()): StageId | null {
  try {
    const s = store?.getItem(lastStageKey(planId));
    return s && (allowed as readonly string[]).includes(s) ? (s as StageId) : null;
  } catch {
    return null;
  }
}


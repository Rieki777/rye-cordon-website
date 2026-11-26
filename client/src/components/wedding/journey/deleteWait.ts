/*
 * The words for a delete that is waiting, shown quietly above every stage
 * for both partners: who asked, when it will happen, and who can cancel it.
 * Pure, so it can be tested without a page.
 */

import type { Seat } from "@shared/wedding/types";

/** A delete asked for with a beloved joined waits this long. */
export const DELETE_WAIT_MS = 3 * 86_400_000;

const fmt = (d: Date) => d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

export interface DeleteWaitWords {
  /** the one line that says who asked and when it happens */
  line: string;
  /** true when the person reading is the one who asked, so they get the cancel button */
  mine: boolean;
  /** for the other partner: who may cancel it */
  note?: string;
  /** for the other partner: that a copy can still be downloaded, and where */
  copy?: string;
}

/**
 * What the banner says. `asker` is how the one who asked is named
 * (their name, or "Your beloved"); `isLand` says "design" in place of "wedding".
 */
export function deleteWaitWords(ask: { by: Seat; at: string }, me: Seat, asker: string, isLand: boolean, together = false): DeleteWaitWords {
  const at = new Date(ask.at);
  const when = new Date(at.getTime() + DELETE_WAIT_MS);
  // a couple already together have no wedding to delete: theirs is a Space of Love
  const what = isLand ? "design" : together ? "Space of Love" : "wedding";
  const mine = ask.by === me;
  const whoAsked = mine ? "You" : asker;
  return {
    line: `${whoAsked} asked to delete this ${what} on ${fmt(at)}. It will be deleted on ${fmt(when)}.`,
    mine,
    note: mine ? undefined : "Only the one who asked can cancel it.",
    copy: mine ? undefined : "Until then, you can download a copy of everything in Settings.",
  };
}

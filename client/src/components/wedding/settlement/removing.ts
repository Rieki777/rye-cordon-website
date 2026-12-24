/*
 * Taking a domain out, and, when the keeper asked for it, making a new
 * invitation too (space-50). They are two steps to the server, so the first
 * can go through and the second not: then the keeper is told that the old
 * invitation still works. Apart from the page, so each ending can be tested.
 */

import type { SettleStep } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import type { Links } from "./api";

export interface Removed {
  name: string;
  /** the two links as they are now, when a new invitation was made */
  links?: Links;
  /** a new invitation was asked for and not made */
  stuck?: boolean;
}

/** What came of it, or null when the domain itself was not taken out. `onGone` is called between the two steps. */
export async function takeOut(act: (s: SettleStep) => Promise<{ links?: Links } | null>, d: { id: string; goesBy: string }, renewToo: boolean, onGone: () => void = () => undefined): Promise<Removed | null> {
  if (!(await act({ step: "domain.remove", id: d.id }))) return null;
  onGone();
  if (!renewToo) return { name: d.goesBy };
  const r = await act({ step: "invite.renew" });
  return r?.links ? { name: d.goesBy, links: r.links } : { name: d.goesBy, stuck: true };
}

/** The line that says so. */
export const removedWords = (r: Removed): string => [SETTLE_COPY.removed(r.name), r.links ? SETTLE_COPY.removedRenewed : r.stuck ? SETTLE_COPY.removedNotRenewed : ""].filter(Boolean).join(" ");

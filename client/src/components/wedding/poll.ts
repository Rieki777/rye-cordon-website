/*
 * The rules of the store's polling, kept pure so they can be tested.
 *
 * A phone on a real network sometimes waits many seconds for one answer. The
 * poll used to wait for that answer before it asked again, so a household's
 * phone could sit on an old line of the speech for 9 or 20 seconds while the
 * reader moved on. Now a poll goes out on time even while an older one is
 * still on its way, an answer older than what the screen already shows is
 * dropped, and after a change the next look comes sooner, since the reader's
 * steps come in runs. A quiet design is asked no more often than before.
 */

import type { View } from "@shared/wedding/types";

export type Versions = View["v"];

/** How soon to look again after an answer that changed something: changes come in runs. */
export const FOLLOW_MS = 400;
/** The most polls on their way at once: one slow answer, and one more that does not wait for it. */
export const MAX_IN_FLIGHT = 2;
/** A poll still unanswered after this long is given up, so a dead connection is not held open. */
export const GIVE_UP_MS = 15000;

const parts = (v: Versions): number[] => [v.plan, v.circle, v.day, v.after, v.couple ?? -1];

/**
 * True when `got` is older than `have`: no part of it is newer, and at least
 * one part is behind. Such an answer left the server before the one already
 * on screen and must not replace it. An answer with any newer part is taken.
 */
export function isOlder(got: Versions, have: Versions | undefined): boolean {
  if (!have) return false;
  const g = parts(got);
  const h = parts(have);
  let behind = false;
  for (let i = 0; i < g.length; i++) {
    if (g[i] > h[i]) return false;
    if (g[i] < h[i]) behind = true;
  }
  return behind;
}

/** Whether a poll may go out now, given when the polls still on their way were sent. */
export function maySend(now: number, inFlightSince: readonly number[], tick: number): boolean {
  const live = inFlightSince.filter((t) => now - t < GIVE_UP_MS);
  if (!live.length) return true;
  if (live.length >= MAX_IN_FLIGHT) return false;
  // one is still out: send another only once it has been out a whole tick
  return now - Math.max(...live) >= tick;
}

/** How long to wait before the next poll: soon after a change, else the screen's own pace. */
export const nextDelay = (tick: number, changed: boolean): number => (changed ? Math.min(tick, FOLLOW_MS) : tick);

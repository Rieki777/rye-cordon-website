// The feed's gestures (M1 1.7), as pure math so they are tested apart from
// the page: swipe right is Approve, swipe left is Redo, a long press pins a
// note at the frame on screen. A vertical move is the feed scrolling.

/** A swipe goes this far sideways (px), or fast enough (px per ms) past half of it. */
export const SWIPE_PX = 80;
export const SWIPE_SPEED = 0.6;
/** A long press: held this long (ms) and moved no more than this (px). */
export const LONG_PRESS_MS = 500;
export const LONG_PRESS_SLOP = 10;

export type Gesture = "approve" | "redo" | "note" | null;

export type Trace = { dx: number; dy: number; ms: number };

export function gestureOf(t: Trace): Gesture {
  const ax = Math.abs(t.dx);
  const ay = Math.abs(t.dy);
  if (ax <= LONG_PRESS_SLOP && ay <= LONG_PRESS_SLOP) return t.ms >= LONG_PRESS_MS ? "note" : null;
  // Mostly sideways, or it is a scroll.
  if (ax < ay * 1.5) return null;
  const fast = t.ms > 0 && ax / t.ms >= SWIPE_SPEED && ax >= SWIPE_PX / 2;
  if (ax < SWIPE_PX && !fast) return null;
  return t.dx > 0 ? "approve" : "redo";
}

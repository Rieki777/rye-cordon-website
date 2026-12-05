/*
 * Where a tap on the map is read: where the finger (or the mouse) went down.
 *
 * A touch screen may move the click that ends a tap toward a nearby thing it
 * judges more clickable: Chrome's touch adjustment moved it up to 14 px on a
 * phone, from a garden onto a fence row beside it, about 7 m on a hectare map.
 * The map reads a click where its press went down, so a tap selects, places or
 * pins at the spot the finger touched. The click's own point is used only when
 * no press on the map came before it (the keyboard, or a script).
 *
 * The memory is plain (no React, no page), so the rule is tested on its own;
 * LandMap feeds it the map's pointer events and asks it at each click.
 */

import { holdsDrag, startsDrag } from "./MapFrame";

export interface ScreenPoint {
  x: number;
  y: number;
}
interface PressDown {
  clientX: number;
  clientY: number;
  pointerId: number;
  /** what the pointer went down on: a handle dragged by hand (`data-wr-drag`) takes the press for itself */
  target?: unknown;
}
interface PressMove {
  clientX: number;
  clientY: number;
  pointerId: number;
}

/** How long after the press ends its click may come, and how long a press with no end seen is kept (it may have ended off the map). */
export const CLICK_AFTER_UP_MS = 600;
export const PRESS_KEPT_MS = 1500;

export function pressMemory(now: () => number = () => Date.now()) {
  let press: { x: number; y: number; id: number; at: number; up: number | null; travel: number; last: ScreenPoint } | null = null;
  // the fingers down now, with when each went down: one that ended off the map is never seen to end here, so it is let
  // go once it is older than any press is kept (a pinch's two fingers are down together)
  const fingers = new Map<number, number>();
  return {
    down(e: PressDown) {
      const t = now();
      fingers.forEach((at, id) => {
        if (t - at > PRESS_KEPT_MS) fingers.delete(id);
      });
      fingers.set(e.pointerId, t);
      // a second finger is a pinch, never a tap; a press on a handle is that handle's drag, not a tap on the map
      press = fingers.size > 1 || holdsDrag(e.target) ? null : { x: e.clientX, y: e.clientY, id: e.pointerId, at: now(), up: null, travel: 0, last: { x: e.clientX, y: e.clientY } };
    },
    /** a press that moves far enough to move the map (MapFrame's own rule, at this zoom) is a drag, and its click is no tap */
    move(e: PressMove, zoom: number) {
      if (!press || press.id !== e.pointerId) return;
      press.travel += Math.hypot(e.clientX - press.last.x, e.clientY - press.last.y);
      press.last = { x: e.clientX, y: e.clientY };
      if (startsDrag(press.travel, zoom)) press = null;
    },
    up(e: { pointerId: number }) {
      fingers.delete(e.pointerId);
      if (press && press.id === e.pointerId) press.up = now();
    },
    cancel(e: { pointerId: number }) {
      fingers.delete(e.pointerId);
      if (press && press.id === e.pointerId) press = null;
    },
    /** The point a click means: its press's, when the press is fresh; the click's own otherwise. A press is read once. */
    click(e: { clientX: number; clientY: number }): ScreenPoint {
      const p = press;
      press = null;
      const t = now();
      const fresh = !!p && (p.up !== null ? t - p.up <= CLICK_AFTER_UP_MS : t - p.at <= PRESS_KEPT_MS);
      return fresh && p ? { x: p.x, y: p.y } : { x: e.clientX, y: e.clientY };
    },
  };
}
export type PressMemory = ReturnType<typeof pressMemory>;

/*
 * Where a tap on the map is read: where the finger (or the mouse) went down.
 *
 * A touch screen may move the click that ends a tap toward a nearby thing it
 * judges more clickable: Chrome's touch adjustment moved it up to 14 px on a
 * phone, from a garden onto a fence row beside it, about 7 m on a hectare map.
 * The map reads a click where its press went down, so a tap selects, places or
 * pins at the spot the finger touched. The click's own point is used when no
 * press on the map came before it (the keyboard, a screen reader, a script),
 * and when the press ended far from where the click came (a mouse dragged off).
 *
 * A finger that slides a little before it lifts is still a tap, and Chrome
 * puts that tap's click near where the finger went down or near where it
 * lifted, whichever it settles on, and then moves it by touch adjustment (up to
 * about 12 px each way, so 17 px on a slant). From the press that can be 26 px:
 * an 8 px slide and a slanted adjustment from the lift. So a click near the
 * lift of a press that slid no further than a tap may (TAP_SLOP) is that
 * press's too. A press that travelled further (a mouse dragged off) is not.
 *
 * The memory and the tap's resolution are plain (no React, no page), so the
 * rules are tested on their own; LandMap feeds the memory the map's pointer
 * events (its presses on the map, their ends wherever they go) and asks it at
 * each click.
 */

import { TAP_SLOP, holdsDrag } from "./MapFrame";

export interface ScreenPoint {
  x: number;
  y: number;
}
/** The point a click means, whether it is its press's, and what the press went down on (its land point, its tap target). */
export interface TapPoint<L = unknown> extends ScreenPoint {
  pressed: boolean;
  land?: L;
  /** the tap target the press went down on (a thing's or a pin's id), null for the ground or anything else */
  under?: string | null;
}
interface PressDown {
  clientX: number;
  clientY: number;
  pointerId: number;
  /** true for a mouse, and for a finger that goes down when no other finger is on the screen */
  isPrimary?: boolean;
  timeStamp: number;
  /** what the pointer went down on: a handle dragged by hand (`data-wr-drag`) takes the press for itself */
  target?: unknown;
}

/** How long after the press ends its click may come, and how long a press with no end heard is kept. */
export const CLICK_AFTER_UP_MS = 600;
export const PRESS_KEPT_MS = 1500;
/**
 * How far the click may come from its press (or from the lift of a press that only slid) and still be its press's: touch
 * adjustment moves one up to about 12 px each way, 17 px on a slant.
 */
export const CLICK_NEAR_PX = 24;

export function pressMemory<L = unknown>() {
  let press: { x: number; y: number; id: number; at: number; up: number | null; lift: ScreenPoint | null; land?: L; under: string | null } | null = null;
  // the fingers down now, with when each went down
  const fingers = new Map<number, number>();
  return {
    /** a press on the map; `under` is the tap target it went down on, read from its own target, not found again later */
    down(e: PressDown, land?: L, under: string | null = null) {
      // a primary pointer goes down only when no other is on the screen: any finger still counted ended unheard
      if (e.isPrimary) fingers.clear();
      fingers.forEach((at, id) => {
        if (e.timeStamp - at > PRESS_KEPT_MS) fingers.delete(id);
      });
      fingers.set(e.pointerId, e.timeStamp);
      // a second finger is a pinch, never a tap; a press on a handle is that handle's drag, not a tap on the map
      press = fingers.size > 1 || holdsDrag(e.target) ? null : { x: e.clientX, y: e.clientY, id: e.pointerId, at: e.timeStamp, up: null, lift: null, land, under };
    },
    /** a pointer lifted, wherever it was: with its point, where the press ended */
    up(e: { pointerId: number; timeStamp: number; clientX?: number; clientY?: number }) {
      fingers.delete(e.pointerId);
      if (press && press.id === e.pointerId) {
        press.up = e.timeStamp;
        press.lift = e.clientX !== undefined && e.clientY !== undefined ? { x: e.clientX, y: e.clientY } : null;
      }
    },
    cancel(e: { pointerId: number }) {
      fingers.delete(e.pointerId);
      if (press && press.id === e.pointerId) press = null;
    },
    /** a press something else answered (a name card's button): nothing is left for a later click */
    forget() {
      press = null;
    },
    /**
     * The point a click means: its press's, when the press is fresh, the click is a real one (`detail` 0 is the
     * keyboard's, a screen reader's or a script's) and it came near the press, or near the lift of a press that slid
     * no further than a tap; the click's own otherwise. Read once.
     */
    click(e: { clientX: number; clientY: number; timeStamp: number; detail: number }): TapPoint<L> {
      const p = press;
      press = null;
      const fresh = !!p && (p.up !== null ? e.timeStamp - p.up <= CLICK_AFTER_UP_MS : e.timeStamp - p.at <= PRESS_KEPT_MS);
      const near = (q: ScreenPoint) => Math.hypot(e.clientX - q.x, e.clientY - q.y) <= CLICK_NEAR_PX;
      const slid = !!p?.lift && Math.hypot(p.lift.x - p.x, p.lift.y - p.y) <= TAP_SLOP;
      if (p && fresh && e.detail > 0 && (near(p) || (slid && near(p.lift!)))) return { x: p.x, y: p.y, pressed: true, land: p.land, under: p.under };
      return { x: e.clientX, y: e.clientY, pressed: false };
    },
  };
}
export type PressMemory<L = unknown> = ReturnType<typeof pressMemory<L>>;

export type Tap = { kind: "thing"; id: string } | { kind: "pin"; id: string } | { kind: "land" };

/**
 * What a tap means. With a press, what the press went down on decides (`underPress`: a pin, or a thing, and then the pick,
 * the smallest it is truly on); on nothing it is a tap on the land, wherever the browser sent the click. With no press,
 * the element the click was sent to decides: through the pick at the click's point for a real click (`real`, detail
 * above 0), and as it is for the keyboard's, a screen reader's or a script's, whose point means nothing (0,0).
 */
export function resolveTap(pressed: boolean, underPress: string | null, clicked: string | null, real: boolean, pick: () => string | null): Tap {
  const hit = pressed ? underPress : clicked;
  if (hit && hit.startsWith("pin:")) return { kind: "pin", id: hit };
  if (hit) return { kind: "thing", id: pressed || real ? (pick() ?? hit) : hit };
  return { kind: "land" };
}

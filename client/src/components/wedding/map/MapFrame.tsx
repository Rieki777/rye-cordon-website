/** @jsxRuntime automatic @jsxImportSource react */
/*
 * MapFrame: zoom and pan for any map. Pinch and drag with pointer events,
 * wheel zoom on a desktop, and real buttons (zoom in, zoom out, see the whole
 * land, full screen) for keyboard and screen reader users. Dragging never
 * counts as a tap, and a plain tap on an item or on the land still goes
 * straight through to the map. It also shows a small north arrow, which
 * follows `land.upIs`, and a scale bar in meters.
 *
 * Full screen. A fixed layer that fills the visible screen. It is the same frame,
 * in place, so the map keeps its state, its selection and its tool, and a tap
 * still places or selects. It is the one kind of full screen on every device
 * (the browser's own Fullscreen API is not used: it puts only the frame in the
 * browser's top layer and would hide every sheet and panel that opens over
 * the map, and iPhone Safari does not offer it for an ordinary element). While
 * it is open the rest of the page is inert (nothing behind it takes a Tab or a
 * screen reader's reading), the page does not scroll, focus goes in and comes
 * back to the button, and the view (zoom and place) is put back exactly when it
 * closes, with the Close button or the Escape key.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { navigate } from "wouter/use-browser-location";
import { holdInert, releaseInert } from "@/components/wedding/inert";
import type { Compass, Point } from "@shared/wedding/types";
import { MapViewContext, zoomByButton, zoomFocus, zoomStep } from "./view";

const ANGLE: Record<Compass, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
const WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];

/** Is this touch on something that is dragged by hand (marked `data-wr-drag`)? Then the page must not scroll under it. */
export function holdsDrag(target: unknown): boolean {
  const el = target as { closest?: (sel: string) => unknown } | null;
  return !!el && typeof el.closest === "function" && !!el.closest("[data-wr-drag]");
}

export interface MapFrameProps {
  /** the land's width in meters and which compass direction is at the top (and its depth and property line, where the zoom buttons look) */
  land?: FrameLand;
  /** or pass the plan itself: only its `land` is read */
  plan?: { land: FrameLand };
  maxZoom?: number;
  /** wheel zoom on a desktop. Scrolling the page still works when the map is whole. */
  wheelZoom?: boolean;
  className?: string;
  /** a full screen button in the bar under the map. On wherever a person studies a map; off for a map that is only a picture. */
  fullscreen?: boolean;
  /**
   * Control or watch full screen from outside. Give `full` and the parent owns it (the button, Close and Escape ask by `onFullChange`);
   * give only `onFullChange` and the frame owns it and tells the parent; give neither and nothing is different. The map keeps its place,
   * view and selection however full screen was asked for.
   */
  full?: boolean;
  onFullChange?: (full: boolean) => void;
  /** what full screen holds, when it is more than the map (the design stage: "The design"): it names the layer and what a screen reader is told */
  fullWhat?: string;
  /**
   * Whatever the parent wants shown inside the full screen layer, beside the map (to its right from 900px wide, under it on a narrower
   * screen), in a box of its own that scrolls. Drawn only while full screen is open, and not at all when it is left out. It is part of the
   * layer, so it is never inert, Tab moves into it after the map, and Escape closes full screen from it. The frame does not know what it is.
   */
  fullSlot?: ReactNode;
  /** the name a screen reader hears for the slot's box (default "Map tools") */
  fullSlotLabel?: string;
  children: ReactNode;
}

type FrameLand = { widthM: number; upIs: Compass; depthM?: number; boundary?: Point[] };

interface View {
  s: number;
  x: number;
  y: number;
}
const WHOLE: View = { s: 1, x: 0, y: 0 };

/** the same view in a box of another size: the picture keeps the same part in sight */
function rescale(v: View, from: { w: number; h: number }, to: { w: number; h: number }): View {
  return { s: v.s, x: (v.x * to.w) / from.w, y: (v.y * to.h) / from.h };
}

/** What stays usable while the map is full screen: the page's own sheets and dialogs that open over the map, and its live announcements. `data-wr-over-map` is the way for a panel to say so itself. */
const OVER_MAP = 'section[role="region"].wr-noprint.fixed, [data-wr-over-map], dialog, [role="dialog"], [role="status"], [role="alert"], [aria-live]';

let framesOpen = 0;
/**
 * The page-wide mark that a map is full screen (the page's sheets read it to rise above the map). Two frames on one page share it,
 * so it stays until the last one has closed, whichever closes first. Returns the one release of this claim.
 */
export function claimMapFull(root: Pick<Element, "setAttribute" | "removeAttribute">): () => void {
  framesOpen++;
  root.setAttribute("data-wr-map-full", "");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    framesOpen = Math.max(0, framesOpen - 1);
    if (framesOpen === 0) root.removeAttribute("data-wr-map-full");
  };
}

/** How many times a map on this page went full screen: each opening marks its own step in the history (no dice in map code). */
let fullOpenings = 0;
/**
 * lane 4 (QA4-05): the step in the history left by a full screen whose frame went away while still open, for one moment.
 * The page draws the editor again in another layout when the window crosses the phone width, and the map's full screen
 * there is a new frame: it takes this step over instead of adding its own, and the old one does not take it back (it used
 * to, and its Back closed the new full screen). If no frame takes it in that moment, the old one takes it back as before.
 */
let leftStep: string | null = null;

/** How far a press may wander and still be a tap, in px. The width of a thumb's slip on glass, and of an unsteady click. */
export const TAP_SLOP = 10;
/**
 * Does a press that has travelled `travelPx` start to move the map? Only when the map is zoomed in: whole, there is nothing to move, so a
 * slide of any small size is a tap and goes through to the land or the thing under it. Zoomed in, a press that wanders less than the slop is
 * still a tap, and a longer one pans, and the click that ends it is not a tap.
 */
export function startsDrag(travelPx: number, zoom: number): boolean {
  return zoom > 1.01 && travelPx > TAP_SLOP;
}

export interface KeptView {
  v: View;
  w: number;
  h: number;
}
/**
 * The view and box size to put back when full screen closes. Asked for by the button it is kept at the click; but a parent
 * that refuses the click leaves no full screen to close, so that snapshot is forgotten, and a later open by the parent takes a fresh one.
 */
export function viewKeeper() {
  let kept: KeptView | null = null;
  return {
    /** the button was pressed: the view as it is now */
    keep(k: KeptView) {
      kept = k;
    },
    /** nothing opened after all (a parent said no): forget the snapshot */
    forgetUnlessFull(isFull: boolean) {
      if (!isFull) kept = null;
    },
    /** full screen is open: the snapshot of the click, or, when the parent opened it, the one given */
    opened(fallback: KeptView): KeptView {
      return (kept ??= fallback);
    },
    /** full screen has closed: hand the snapshot back once */
    closed(): KeptView | null {
      const k = kept;
      kept = null;
      return k;
    },
  };
}

export default function MapFrame({ land, plan, maxZoom = 6, wheelZoom = true, className, fullscreen = true, full: fullProp, onFullChange, fullSlot, fullSlotLabel = "Map tools", fullWhat, children }: MapFrameProps) {
  const lnd = land ?? plan?.land ?? { widthM: 100, upIs: "N" as Compass };
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(WHOLE);
  const viewRef = useRef<View>(WHOLE);
  const [frameW, setFrameW] = useState(390);

  /* ---------- full screen ---------- */
  const frame = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const [fullOwn, setFullOwn] = useState(false);
  const full = fullProp ?? fullOwn;
  const fullNow = useRef(full);
  fullNow.current = full;
  const onFullChangeRef = useRef(onFullChange);
  onFullChangeRef.current = onFullChange;
  const setFull = useCallback(
    (v: boolean) => {
      if (fullProp === undefined) setFullOwn(v);
      onFullChangeRef.current?.(v);
    },
    [fullProp],
  );
  const [said, setSaid] = useState("");
  // the view and the size of the box at the moment full screen opened, to put back
  const before = useRef(viewKeeper());
  const size = useRef({ w: 0, h: 0 });
  const wasFull = useRef(false);
  // the page's scroll when it opened: taking the map out of the page's flow can move it
  const scrollAt = useRef({ x: 0, y: 0 });
  // the room the frame took in the page: kept empty while it is full screen, so nothing behind it moves
  const room = useRef(0);

  const commit = useCallback((v: View) => {
    viewRef.current = v;
    setView(v);
  }, []);

  /** keep the picture covering the frame */
  const clamp = useCallback((v: View): View => {
    const el = box.current;
    const W = el?.clientWidth ?? 0;
    const H = el?.clientHeight ?? 0;
    const s = Math.min(maxZoom, Math.max(1, v.s));
    return { s, x: Math.min(0, Math.max(W - W * s, v.x)), y: Math.min(0, Math.max(H - H * s, v.y)) };
  }, [maxZoom]);

  const zoomAt = useCallback(
    (factor: number, fx: number, fy: number) => {
      const v = viewRef.current;
      const s = Math.min(maxZoom, Math.max(1, v.s * factor));
      if (s === v.s) return false;
      const k = s / v.s;
      commit(clamp({ s, x: fx - (fx - v.x) * k, y: fy - (fy - v.y) * k }));
      return true;
    },
    [clamp, commit, maxZoom],
  );

  // the buttons zoom toward the property line's middle, not the middle of the whole rectangle
  const button = (factor: number) => {
    const v = viewRef.current;
    const next = zoomByButton(v, factor, box.current?.clientWidth ?? 0, box.current?.clientHeight ?? 0, zoomFocus(lnd), maxZoom);
    if (next.s !== v.s) commit(clamp(next));
  };

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      setFrameW(el.clientWidth || 390);
      // a box that changes size (the window turns, full screen comes or goes) keeps the same part of the picture in sight
      const was = size.current;
      const now = { w: el.clientWidth, h: el.clientHeight };
      const moved = was.w > 0 && was.h > 0 && now.w > 0 && now.h > 0 && (Math.abs(was.w - now.w) > 0.5 || Math.abs(was.h - now.h) > 0.5);
      commit(clamp(moved ? rescale(viewRef.current, was, now) : viewRef.current));
      if (now.w > 0 && now.h > 0) size.current = now;
      if (!fullNow.current && frame.current) room.current = frame.current.offsetHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clamp, commit]);

  // A finger on a drag handle (a thing's grip, a corner of the property line) must move the thing, never scroll the page.
  // The handles are drawn inside the SVG, where browsers do not honor `touch-action`, so the frame's own `pan-y` wins
  // and the drag is cancelled after a few pixels. Saying no to the touch at its start keeps the pointer events coming.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onTouch = (e: TouchEvent) => {
      if (holdsDrag(e.target)) e.preventDefault();
    };
    el.addEventListener("touchstart", onTouch, { passive: false });
    return () => el.removeEventListener("touchstart", onTouch);
  }, []);

  // a wheel listener that can say no to the page scrolling
  useEffect(() => {
    const el = box.current;
    if (!el || !wheelZoom) return;
    const onWheel = (e: WheelEvent) => {
      const rect = el.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : 1;
      const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0016));
      if (zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top)) e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelZoom, zoomAt]);

  /* ---------- full screen: opening, closing, and what goes with them ---------- */

  const open = () => {
    const el = box.current;
    if (!el) return;
    before.current.keep({ v: viewRef.current, w: el.clientWidth, h: el.clientHeight });
    scrollAt.current = { x: window.scrollX, y: window.scrollY };
    room.current = frame.current?.offsetHeight ?? room.current;
    setFull(true);
    // a parent that said no leaves nothing open: do not keep the view of a click that did nothing
    window.setTimeout(() => before.current.forgetUnlessFull(fullNow.current), 0);
  };

  const close = useCallback(() => setFull(false), [setFull]);

  // what a screen reader is told, whoever asked (the button, Close, Escape or the parent)
  const wasFullSaid = useRef(false);
  useEffect(() => {
    if (wasFullSaid.current === full) return;
    wasFullSaid.current = full;
    const what = fullWhat ?? "The map";
    setSaid(full ? `${what} is full screen. Press Escape to close it.` : `${what} is back in the page.`);
  }, [full, fullWhat]);

  // the page's scroll while the map is in the page, for putting it back (a parent can open full screen without the button)
  useEffect(() => {
    if (full) return;
    const note = () => {
      scrollAt.current = { x: window.scrollX, y: window.scrollY };
    };
    note();
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [full]);

  // right after the box changes size for full screen: keep the part in sight when opening, put the old view back when closing
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const now = { w: el.clientWidth, h: el.clientHeight };
    if (!full) {
      const was = before.current.closed();
      if (!was) return;
      const same = Math.abs(was.w - now.w) < 1.5 && Math.abs(was.h - now.h) < 1.5;
      commit(clamp(same ? was.v : rescale(was.v, was, now)));
      size.current = now;
    } else if (size.current.w > 0 && size.current.h > 0 && now.w > 0 && now.h > 0) {
      // opened by the parent, not by the button: the view and size from just before are still the ones in hand
      before.current.opened({ v: viewRef.current, w: size.current.w, h: size.current.h });
      commit(clamp(rescale(viewRef.current, size.current, now)));
      size.current = now;
    }
  }, [full, clamp, commit]);

  // while it is full screen: the page behind is inert and does not scroll, Escape closes it, focus goes in and comes back
  useEffect(() => {
    if (!full) {
      if (wasFull.current) opener.current?.focus({ preventScroll: true });
      wasFull.current = false;
      return;
    }
    wasFull.current = true;
    const html = document.documentElement;
    const body = document.body;
    const kept = { html: html.style.overflow, body: body.style.overflow, over: html.style.overscrollBehavior };
    const at = scrollAt.current;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    // a pinned bar (it sticks) or a wrapper with a z-index of its own around the map is a layer of its own, and the
    // map's layer cannot rise out of it over the site's bar: lift those wrappers themselves while the map is open
    const lifted: Array<[HTMLElement, string]> = [];
    for (let a = frame.current?.parentElement ?? null; a && a !== body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.position === "sticky" || (cs.position !== "static" && cs.zIndex !== "auto")) {
        lifted.push([a, a.style.zIndex]);
        a.style.zIndex = "56";
      }
    }
    const release = claimMapFull(html);
    // nothing else on the page can be reached while the map fills the screen: each branch of the page that is not on the way to the map goes inert
    // (what is already inert stays so, and what the page's sheets and live announcements need is left alone)
    // held through the shared register: a thing's sheet may hold some of these too, and neither frees what the other holds
    const inertBy = {};
    const inerted: HTMLElement[] = [];
    for (let a: HTMLElement | null = frame.current; a && a !== body && a.parentElement; a = a.parentElement) {
      for (const sib of Array.from(a.parentElement.children)) {
        if (sib === a || !(sib instanceof HTMLElement) || /^(STYLE|SCRIPT|LINK|TEMPLATE)$/.test(sib.tagName)) continue;
        if (sib.matches(OVER_MAP)) continue;
        if (holdInert(sib, inertBy)) inerted.push(sib);
      }
    }
    closer.current?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      // an input method's Escape (ending a composition) is the input method's, never the map's (lane 4, the read of PR 101)
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      const t = e.target instanceof Element ? e.target : null;
      // a dialog that is open over the map takes its own Escape (a map that sits inside a dialog, a child's corner, is not under one)
      const over = (d: Element | null | undefined) => !!d && !d.contains(frame.current);
      if (over(t?.closest("dialog, [role=dialog]")) || Array.from(document.querySelectorAll("dialog[open]")).some(over)) return;
      // let a sheet or a name card that closes on Escape go first: it says so with preventDefault, so look after it has
      window.setTimeout(() => {
        if (!e.defaultPrevented) close();
      }, 0);
    };
    window.addEventListener("keydown", onKey);
    // Back closes full screen, the way out a phone offers first: opening adds one step to the history and Back takes it;
    // closing any other way (Close, Escape, the parent) takes that step back too, so none is left behind
    // (a step another frame left a moment ago, still the one the history stands on, is taken over, not added to)
    const handed = leftStep && (window.history.state as { wrMapFull?: string } | null)?.wrMapFull === leftStep ? leftStep : null;
    leftStep = null;
    const mark = handed ?? `full-${Date.now()}-${++fullOpenings}`;
    const ours = () => (window.history.state as { wrMapFull?: string } | null)?.wrMapFull === mark;
    if (!handed) window.history.pushState({ ...((window.history.state as object | null) ?? {}), wrMapFull: mark }, "");
    let popped = false;
    // lane 4: a link followed from inside the layer (Settings, in More) leaves full screen by its own step back first, then
    // goes where it points; followed at once, the step full screen added would stay behind the new page, and Back from
    // there would land on it and then do nothing a person can see
    let leaveTo: string | null = null;
    const onPop = () => {
      if (ours()) return;
      popped = true;
      close();
      if (leaveTo) {
        const to = leaveTo;
        leaveTo = null;
        navigate(to);
      }
    };
    const onLink = (e: globalThis.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      // in the layer, or in what is drawn over it (a thing's details sheet included)
      if (!(frame.current?.contains(a) || a.closest(OVER_MAP))) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || !ours()) return;
      e.preventDefault();
      e.stopPropagation();
      leaveTo = url.pathname + url.search + url.hash;
      window.history.back();
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onLink, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onLink, true);
      if (!popped && ours()) {
        // left for a moment for a frame that opens full screen in this same moment to take over; else taken back
        leftStep = mark;
        window.setTimeout(() => {
          if (leftStep !== mark) return;
          leftStep = null;
          if (ours()) window.history.back();
        }, 0);
      }
      html.style.overflow = kept.html;
      body.style.overflow = kept.body;
      html.style.overscrollBehavior = kept.over;
      release();
      for (const el of inerted) releaseInert(el, inertBy);
      for (const [el, z] of lifted) el.style.zIndex = z;
      window.scrollTo(at.x, at.y);
    };
  }, [full, close]);

  /* ---------- pointers: drag with one, pinch with two ---------- */

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mid: { x: number; y: number }; view: View } | null>(null);
  const travel = useRef(0);
  const dragging = useRef(false);
  const swallow = useRef(false);

  const local = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const startPinch = () => {
    const [a, b] = Array.from(pointers.current.values());
    pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: viewRef.current };
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) {
      travel.current = 0;
      dragging.current = false;
      swallow.current = false;
    }
    if (pointers.current.size === 2) startPinch();
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = local(e);
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = Array.from(pointers.current.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const p = pinch.current;
      const s = Math.min(maxZoom, Math.max(1, p.view.s * (dist / p.dist)));
      const k = s / p.view.s;
      commit(clamp({ s, x: mid.x - (p.mid.x - p.view.x) * k, y: mid.y - (p.mid.y - p.view.y) * k }));
      swallow.current = true;
      return;
    }
    travel.current += Math.hypot(now.x - prev.x, now.y - prev.y);
    if (!dragging.current && startsDrag(travel.current, viewRef.current.s)) {
      dragging.current = true;
      swallow.current = true;
      // only now does the frame take the pointer, so a plain tap reaches the item under it
      try {
        box.current?.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer that has already gone */
      }
    }
    if (dragging.current) {
      const v = viewRef.current;
      commit(clamp({ s: v.s, x: v.x + (now.x - prev.x), y: v.y + (now.y - prev.y) }));
    }
  };

  const up = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0 && swallow.current) {
      // the click that follows a drag is not a tap
      window.setTimeout(() => {
        swallow.current = false;
      }, 60);
    }
  };

  const clickCapture = (e: MouseEvent) => {
    if (swallow.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  /* ---------- the small furniture ---------- */

  const ppm = (frameW / Math.max(1, lnd.widthM)) * view.s;
  const bar = [...NICE].reverse().find((n) => n * ppm <= 120) ?? NICE[0];
  const barPx = Math.max(24, Math.round(bar * ppm));
  const northTurn = -ANGLE[lnd.upIs];
  const ctx = useMemo(() => ({ zoom: zoomStep(view.s) }), [view.s]);
  const moved = view.s > 1.01;

  return (
    <div className="wr-frame-slot" style={full && room.current > 0 ? { height: room.current } : undefined}>
      <div
        ref={frame}
        className={full ? "wr-frame wr-frame-full" : ["wr-frame", className].filter(Boolean).join(" ")}
        role={full ? "region" : undefined}
        aria-label={full ? `${fullWhat ?? "Map"}, full screen` : undefined}
      >
        <div className="wr-frame-body">
          <div
            ref={box}
            className="wr-frame-view"
            // full screen is the whole page's job: one finger moves the map, nothing scrolls under it
            style={{ touchAction: moved || full ? "none" : "pan-y", cursor: moved ? "grab" : undefined }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onClickCapture={clickCapture}
          >
            <div
              className="wr-frame-content"
              style={{ transform: view.s === 1 && view.x === 0 && view.y === 0 ? undefined : `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})` }}
            >
              <MapViewContext.Provider value={ctx}>{children}</MapViewContext.Provider>
            </div>
          </div>
          {full && fullSlot ? (
            <aside className="wr-frame-aside" data-wr-full-slot="" aria-label={fullSlotLabel}>
              {fullSlot}
            </aside>
          ) : null}
        </div>

        <div className="wr-frame-bar">
        <div className="wr-north" style={{ fontSize: 12.5 }} role="img" aria-label={lnd.upIs === "N" ? "North is at the top of the map" : `North arrow. The top of the map faces ${WORD[lnd.upIs]}`}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style={{ transform: `rotate(${northTurn}deg)` }}>
            <path d="M12 2 L18 20 L12 16 L6 20 Z" fill="#2B2419" />
          </svg>
          <span aria-hidden="true">N</span>
        </div>

        <div className="wr-scale" style={{ fontSize: 12.5 }} role="img" aria-label={`Scale bar: ${bar} meters`}>
          <span className="wr-scale-bar" style={{ width: barPx }} aria-hidden="true" />
          <span aria-hidden="true">{bar} m</span>
        </div>
        <div className="wr-frame-tools" role="group" aria-label="Map controls">
          <button type="button" className="wr-tool" aria-label="Zoom in" aria-disabled={view.s >= maxZoom} onClick={() => button(1.6)}>
            <ZoomIn aria-hidden size={20} />
          </button>
          <button type="button" className="wr-tool" aria-label="Zoom out" aria-disabled={view.s <= 1} onClick={() => button(1 / 1.6)}>
            <ZoomOut aria-hidden size={20} />
          </button>
          <button type="button" className="wr-tool" aria-label="See the whole land" title="See the whole land" aria-disabled={!moved} onClick={() => commit(WHOLE)}>
            <RotateCcw aria-hidden size={18} />
          </button>
          {fullscreen && !full ? (
            <button ref={opener} type="button" className="wr-tool wr-tool-full" aria-label="Full screen map" title="Full screen map" onClick={open}>
              <Maximize2 aria-hidden size={18} />
            </button>
          ) : null}
        </div>
        {full ? (
          <button ref={closer} type="button" className="wr-btn wr-btn-outline wr-frame-close" aria-label="Close full screen map" onClick={close}>
            <X aria-hidden size={18} />
            Close
          </button>
        ) : null}

        </div>

        <span className="sr-only" role="status" aria-live="polite">
          {said}
        </span>
      </div>
    </div>
  );
}

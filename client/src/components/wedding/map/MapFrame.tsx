/** @jsxRuntime automatic @jsxImportSource react */
/*
 * MapFrame: zoom and pan for any map. Pinch and drag with pointer events,
 * wheel zoom on a desktop, and three real buttons (zoom in, zoom out, see the
 * whole land) for keyboard and screen reader users. Dragging never counts as
 * a tap, and a plain tap on an item or on the land still goes straight
 * through to the map. It also shows a small north arrow, which follows
 * `land.upIs`, and a scale bar in meters.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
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
  children: ReactNode;
}

type FrameLand = { widthM: number; upIs: Compass; depthM?: number; boundary?: Point[] };

interface View {
  s: number;
  x: number;
  y: number;
}
const WHOLE: View = { s: 1, x: 0, y: 0 };

export default function MapFrame({ land, plan, maxZoom = 6, wheelZoom = true, className, children }: MapFrameProps) {
  const lnd = land ?? plan?.land ?? { widthM: 100, upIs: "N" as Compass };
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(WHOLE);
  const viewRef = useRef<View>(WHOLE);
  const [frameW, setFrameW] = useState(390);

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
      commit(clamp(viewRef.current));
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
    if (!dragging.current && travel.current > 6) {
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
    <div className={["wr-frame", className].filter(Boolean).join(" ")}>
      <div
        ref={box}
        className="wr-frame-view"
        style={{ touchAction: moved ? "none" : "pan-y", cursor: moved ? "grab" : undefined }}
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
      <div className="wr-frame-tools" role="group" aria-label="Map zoom">
        <button type="button" className="wr-tool" aria-label="Zoom in" aria-disabled={view.s >= maxZoom} onClick={() => button(1.6)}>
          <ZoomIn aria-hidden size={20} />
        </button>
        <button type="button" className="wr-tool" aria-label="Zoom out" aria-disabled={view.s <= 1} onClick={() => button(1 / 1.6)}>
          <ZoomOut aria-hidden size={20} />
        </button>
        <button type="button" className="wr-tool" aria-label="See the whole land" aria-disabled={!moved} onClick={() => commit(WHOLE)}>
          <Maximize2 aria-hidden size={18} />
        </button>
      </div>

      </div>
    </div>
  );
}

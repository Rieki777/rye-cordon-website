/** @jsxRuntime automatic @jsxImportSource react */
/*
 * What the land tools draw on top of the map, in meters: the two pins that
 * measure the picture, the line being drawn (a property line, a creek, a
 * path), and the property line's corners as handles a finger can drag. They
 * are passed to the map's children slot, so they sit inside the same zoom and
 * pan as everything else.
 *
 * Sizes are chosen in screen pixels and turned into meters from how wide the
 * map is on screen right now, so a handle stays 44 px across at any zoom.
 */

import { useContext, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointer, type RefObject } from "react";
import { MapViewContext, clientToLand, zoomStep } from "@/components/wedding/map/view";
import type { Land, Point } from "@shared/wedding/types";
import { softPath } from "@shared/wedding/geometry";
import { cornerMove, keyStep, onLand, r1, sideMiddle } from "./helpers";
import { ovalPath, smoothThrough } from "./nature";
import type { MapMarks } from "./SunPanel";

const INK = "#1F4A4A";
const GOLD = "#FFF4C9";
const REST_MS = 600;

/** Meters of land under one screen pixel, as the map is drawn right now. */
function useMetersPerPx(ref: RefObject<SVGGElement | null>, landW: number): number {
  const { zoom } = useContext(MapViewContext);
  const [px, setPx] = useState(390);
  useEffect(() => {
    const svg = ref.current?.ownerSVGElement;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const read = () => svg.clientWidth > 0 && setPx(Math.round(svg.clientWidth / 20) * 20 || 20);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(svg);
    return () => ro.disconnect();
  }, [ref]);
  return landW / (px * zoomStep(zoom));
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** A numbered dot. */
function Dot({ at, n, u, tone = "plain", k = 1 }: { at: Point; n: number; u: number; tone?: "plain" | "gold"; k?: number }) {
  return (
    <g pointerEvents="none">
      <circle cx={at.x} cy={at.y} r={11 * u * k} fill={tone === "gold" ? "#F2C94C" : GOLD} stroke={INK} strokeWidth={2 * u * k} />
      <text x={at.x} y={at.y} fontSize={13 * u * k} fontWeight={700} fill={INK} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: "system-ui, sans-serif" }}>
        {n}
      </text>
    </g>
  );
}

/* ---------------- the two pins that measure the picture ---------------- */

export function MeasurePins({ pins, landW }: { pins: Point[]; landW: number }) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  return (
    <g ref={ref} pointerEvents="none">
      {pins.length === 2 ? <line x1={pins[0].x} y1={pins[0].y} x2={pins[1].x} y2={pins[1].y} stroke={INK} strokeWidth={2.5 * u} strokeDasharray={`${7 * u} ${5 * u}`} /> : null}
      {pins.map((p, i) => (
        <Dot key={i} at={p} n={i + 1} u={u} />
      ))}
    </g>
  );
}

/* ---------------- a line being drawn ---------------- */

export interface DraftLineProps {
  points: Point[];
  landW: number;
  /** a property line is closed up in the picture: a dashed side goes back to the first corner */
  closing?: boolean;
  /** the first point becomes a button that closes the line (from three points) */
  onFirst?: () => void;
  /** names the first point's button */
  firstLabel?: string;
  /** draw the line as one smooth curve through the points, the way a creek, a swale or a path lies */
  smooth?: boolean;
}

export function DraftLine({ points, landW, closing, onFirst, firstLabel, smooth }: DraftLineProps) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  if (points.length === 0) return <g ref={ref} />;
  const d = smooth ? smoothThrough(points) : points.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ");
  const first = points[0];
  return (
    <g ref={ref}>
      <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={5 * u} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />
      <path d={d} fill="none" stroke={INK} strokeWidth={2.5 * u} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />
      {closing && points.length >= 3 ? (
        <line x1={points[points.length - 1].x} y1={points[points.length - 1].y} x2={first.x} y2={first.y} stroke={INK} strokeWidth={2 * u} strokeDasharray={`${6 * u} ${5 * u}`} pointerEvents="none" />
      ) : null}
      {points.slice(1).map((p, i) => (
        <Dot key={i + 1} at={p} n={i + 2} u={u} />
      ))}
      <Dot at={first} n={1} u={u} tone={onFirst && points.length >= 3 ? "gold" : "plain"} />
      {onFirst && points.length >= 3 ? (
        <g
          role="button"
          tabIndex={0}
          aria-label={firstLabel ?? "Close the line at the first corner"}
          style={{ cursor: "pointer", outline: "none" }}
          onPointerDown={stop}
          onClick={(e) => {
            e.stopPropagation();
            onFirst();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              onFirst();
            }
          }}
        >
          <circle cx={first.x} cy={first.y} r={24 * u} fill="transparent" />
        </g>
      ) : null}
    </g>
  );
}

/* ---------------- the property line's corners ---------------- */

export interface BoundaryEditorProps {
  corners: Point[];
  land: Pick<Land, "widthM" | "depthM" | "boundarySoft">;
  selected: number | null;
  onSelect: (i: number | null) => void;
  /** save the corners; resolves when the plan has them */
  onCommit: (corners: Point[]) => Promise<unknown>;
  /** add a corner in the middle of the side after corner i */
  onInsert: (i: number) => void;
  /** tell the screen reader what moved */
  onSaid: (words: string) => void;
  /** lane 2: the gate, as a handle that slides along the line */
  gate?: Point;
  /** save where the gate was dragged to; resolves when the plan has it */
  onGate?: (to: Point) => Promise<unknown>;
}

export function BoundaryEditor({ corners, land, selected, onSelect, onCommit, onInsert, onSaid, gate, onGate }: BoundaryEditorProps) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, land.widthM);
  const [preview, setPreview] = useState<Point[] | null>(null);
  const live = useRef<Point[] | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const drag = useRef<{ i: number; x0: number; y0: number; moved: boolean; frame: number | null } | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const show = (next: Point[] | null) => {
    live.current = next;
    setPreview(next);
  };
  const commit = async () => {
    window.clearTimeout(timer.current);
    const next = live.current;
    if (!next) return;
    await commitRef.current(next);
    if (live.current === next) show(null);
  };
  // a move still resting when the handles go away is sent, not lost
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (live.current) void commitRef.current(live.current);
    },
    [],
  );

  const shown = preview ?? corners;
  // a dreamed, flowing line stays a flowing curve while its corners move; a traced line keeps its true corners
  const d = land.boundarySoft && shown.length >= 3 ? softPath(shown) : shown.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ") + " Z";
  // on a large land seen whole, corners crowd together: their handles shrink so each can still be told apart and grabbed (zoom in for full size)
  const sides = shown.map((a, i) => Math.hypot(shown[(i + 1) % shown.length].x - a.x, shown[(i + 1) % shown.length].y - a.y) / u);
  const k = Math.max(0.55, Math.min(1, Math.min(...sides) / 52));

  const down = (e: ReactPointer<SVGGElement>, i: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that has already gone */
    }
    drag.current = { i, x0: e.clientX, y0: e.clientY, moved: false, frame: null };
    onSelect(i);
  };
  const move = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    const svg = e.currentTarget.ownerSVGElement;
    if (!dr || !svg) return;
    if (!dr.moved && Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) < 5) return;
    dr.moved = true;
    e.stopPropagation();
    const to = onLand(clientToLand(svg, e.clientX, e.clientY), land);
    const next = cornerMove(live.current ?? corners, dr.i, to);
    live.current = next;
    if (dr.frame === null) {
      dr.frame = requestAnimationFrame(() => {
        if (drag.current) drag.current.frame = null;
        setPreview(live.current);
      });
    }
  };
  const up = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    e.stopPropagation();
    if (dr.frame !== null) cancelAnimationFrame(dr.frame);
    if (dr.moved) {
      setPreview(live.current);
      void commit();
    }
  };

  const key = (e: KeyboardEvent<SVGGElement>, i: number) => {
    const step = keyStep(e.key, e.shiftKey);
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const base = live.current ?? corners;
    const to = onLand({ x: base[i].x + step.dx, y: base[i].y + step.dy }, land);
    show(cornerMove(base, i, to));
    onSaid(`Corner ${i + 1} moved to ${r1(to.x)} meters from the left and ${r1(to.y)} from the top.`);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void commit(), REST_MS);
  };

  return (
    <g ref={ref}>
      <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={5 * u} strokeLinejoin="round" pointerEvents="none" />
      <path d={d} fill="none" stroke={INK} strokeWidth={2.5 * u} strokeDasharray={`${8 * u} ${5 * u}`} strokeLinejoin="round" pointerEvents="none" />

      {/* a plus in the middle of each side, when the side is long enough on screen to leave room for it */}
      {shown.map((a, i) => {
        const b = shown[(i + 1) % shown.length];
        // a side too short on screen for a plus between its two corners keeps "Add a corner after this one" under the map
        if (Math.hypot(b.x - a.x, b.y - a.y) / u < 52 * k) return null;
        const m = sideMiddle(shown, i);
        const name = `plus-${i}`;
        return (
          <g
            key={name}
            role="button"
            tabIndex={0}
            aria-label={`Add a corner on side ${i + 1} of the property line`}
            style={{ cursor: "pointer", outline: "none", touchAction: "none" }}
            onPointerDown={stop}
            onFocus={() => setFocused(name)}
            onBlur={() => setFocused((f) => (f === name ? null : f))}
            onClick={(e) => {
              e.stopPropagation();
              onInsert(i);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onInsert(i);
              }
            }}
          >
            <circle cx={m.x} cy={m.y} r={Math.min(24, Math.max(12, (sides[i] / 2 - 12 * k))) * u} fill="transparent" />
            <circle cx={m.x} cy={m.y} r={9 * u * k} fill="#FFFDF6" stroke={INK} strokeWidth={1.5 * u * k} />
            <path d={`M ${m.x - 4.5 * u * k} ${m.y} H ${m.x + 4.5 * u * k} M ${m.x} ${m.y - 4.5 * u * k} V ${m.y + 4.5 * u * k}`} stroke={INK} strokeWidth={1.8 * u * k} strokeLinecap="round" />
            {focused === name ? <circle cx={m.x} cy={m.y} r={15 * u * k} fill="none" stroke={INK} strokeWidth={2 * u} /> : null}
          </g>
        );
      })}

      {shown.map((c, i) => {
        const name = `corner-${i}`;
        return (
          <g
            key={name}
            role="button"
            tabIndex={0}
            aria-label={`Corner ${i + 1} of ${shown.length} of the property line, ${r1(c.x)} meters from the left and ${r1(c.y)} from the top. Press the arrow keys to move it.`}
            aria-pressed={selected === i}
            data-wr-drag=""
            style={{ cursor: "grab", outline: "none", touchAction: "none" }}
            onPointerDown={(e) => down(e, i)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onClick={stop}
            onFocus={() => {
              setFocused(name);
              onSelect(i);
            }}
            onBlur={() => setFocused((f) => (f === name ? null : f))}
            onKeyDown={(e) => key(e, i)}
          >
            {/* the dot may shrink where corners crowd, but the place a finger can take hold of is never under 44 px across */}
            <circle cx={c.x} cy={c.y} r={Math.max(22, 24 * k) * u} fill="transparent" />
            <Dot at={c} n={i + 1} u={u} k={k} tone={selected === i ? "gold" : "plain"} />
            {focused === name || selected === i ? <circle cx={c.x} cy={c.y} r={16 * u * k} fill="none" stroke={INK} strokeWidth={2 * u} strokeDasharray={focused === name ? undefined : `${4 * u} ${3 * u}`} /> : null}
          </g>
        );
      })}

      {gate && onGate ? <GateHandle gate={gate} loop={shown} u={u} onGate={onGate} onSaid={onSaid} /> : null}
    </g>
  );
}

/* ---------------- lane 2: the gate, dragged along the line ---------------- */

/** The point of a closed line nearest to `p`, and how far round the line it lies from the first corner. */
export function onLoop(p: Point, loop: Point[]): { at: Point; along: number } {
  let best = { at: loop[0], along: 0, d: Infinity };
  let run = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.d) best = { at: q, along: run + t * Math.sqrt(l2), d };
    run += Math.sqrt(l2);
  }
  return { at: best.at, along: best.along };
}

/** The point `along` meters round a closed line from its first corner (either way round). */
export function atAlong(loop: Point[], along: number): Point {
  const total = loop.reduce((n, a, i) => n + Math.hypot(loop[(i + 1) % loop.length].x - a.x, loop[(i + 1) % loop.length].y - a.y), 0);
  if (!total) return loop[0];
  let left = ((along % total) + total) % total;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg && seg > 0) return { x: a.x + ((b.x - a.x) * left) / seg, y: a.y + ((b.y - a.y) * left) / seg };
    left -= seg;
  }
  return loop[0];
}

/**
 * The gate as a handle: a finger or a mouse drags it, and it slides along the
 * line, never off it. The arrow keys move it a meter along (shift: five). Its
 * place a finger can take hold of is 44 px across, and while it is held the
 * page does not scroll under it.
 */
function GateHandle({ gate, loop, u, onGate, onSaid }: { gate: Point; loop: Point[]; u: number; onGate: (to: Point) => Promise<unknown>; onSaid: (words: string) => void }) {
  const [preview, setPreview] = useState<Point | null>(null);
  const live = useRef<Point | null>(null);
  const drag = useRef<{ x0: number; y0: number; moved: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [focused, setFocused] = useState(false);
  const show = (p: Point | null) => {
    live.current = p;
    setPreview(p);
  };
  const commit = async () => {
    window.clearTimeout(timer.current);
    const to = live.current;
    if (!to) return;
    await onGate({ x: r1(to.x), y: r1(to.y) });
    if (live.current === to) show(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const at = preview ?? gate;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label="The gate. Drag it along the line, or press the arrow keys to move it along."
      data-wr-drag=""
      data-wr-gate=""
      style={{ cursor: "grab", outline: "none", touchAction: "none" }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* a pointer that has already gone */
        }
        drag.current = { x0: e.clientX, y0: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const dr = drag.current;
        const svg = e.currentTarget.ownerSVGElement;
        if (!dr || !svg) return;
        if (!dr.moved && Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) < 5) return;
        dr.moved = true;
        e.stopPropagation();
        show(onLoop(clientToLand(svg, e.clientX, e.clientY), loop).at);
      }}
      onPointerUp={(e) => {
        const dr = drag.current;
        drag.current = null;
        if (!dr) return;
        e.stopPropagation();
        if (dr.moved) void commit();
      }}
      onPointerCancel={() => {
        drag.current = null;
        if (live.current) void commit();
      }}
      onClick={stop}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(e) => {
        const step = keyStep(e.key, e.shiftKey);
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const k = Math.hypot(step.dx, step.dy);
        const ahead = step.dx > 0 || step.dy > 0 ? k : -k;
        const to = atAlong(loop, onLoop(live.current ?? gate, loop).along + ahead);
        show(to);
        onSaid(`The gate moved along the line, to ${r1(to.x)} meters from the left and ${r1(to.y)} from the top.`);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void commit(), REST_MS);
      }}
    >
      <circle cx={at.x} cy={at.y} r={24 * u} fill="transparent" />
      <circle cx={at.x} cy={at.y} r={12 * u} fill={GOLD} stroke={INK} strokeWidth={2 * u} />
      {/* a gate seen from the front: two posts and two bars */}
      <path
        d={`M ${at.x - 5 * u} ${at.y - 5 * u} V ${at.y + 5 * u} M ${at.x + 5 * u} ${at.y - 5 * u} V ${at.y + 5 * u} M ${at.x - 5 * u} ${at.y - 2 * u} H ${at.x + 5 * u} M ${at.x - 5 * u} ${at.y + 2 * u} H ${at.x + 5 * u}`}
        stroke={INK}
        strokeWidth={1.8 * u}
        strokeLinecap="round"
        fill="none"
      />
      {focused ? <circle cx={at.x} cy={at.y} r={17 * u} fill="none" stroke={INK} strokeWidth={2 * u} /> : null}
    </g>
  );
}

/* ---------------- the places a card suggests ---------------- */

/** The places an open card marks on the map: numbered gold dots, a plain dot for a window, and dashed lines. */
export function SuggestionMarks({ marks, landW }: { marks: MapMarks[]; landW: number }) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  return (
    <g ref={ref} pointerEvents="none">
      {marks.flatMap((m, k) =>
        m.lines.map((l, i) => (
          <g key={`l${k}-${i}`}>
            <path d={smoothThrough(l)} fill="none" stroke="#FFFFFF" strokeWidth={6 * u} strokeLinecap="round" strokeLinejoin="round" />
            <path d={smoothThrough(l)} fill="none" stroke={INK} strokeWidth={3 * u} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${8 * u} ${6 * u}`} />
          </g>
        )),
      )}
      {marks.flatMap((m, k) =>
        m.dots.map((d, i) =>
          d.n ? (
            <Dot key={`d${k}-${i}`} at={d.at} n={d.n} u={u} tone="gold" />
          ) : (
            <circle key={`d${k}-${i}`} cx={d.at.x} cy={d.at.y} r={d.tone === "ink" ? 6 * u : 10 * u} fill={d.tone === "ink" ? INK : "#F2C94C"} stroke="#FFFFFF" strokeWidth={2 * u} />
          ),
        ),
      )}
    </g>
  );
}

/* ---------------- the oval an area will be, before it is placed ---------------- */

/** A rounded, dashed oval where a new area would go, so what you see while placing is as soft as what you get. */
export function AreaGhost({ at, w, h, landW }: { at: Point; w: number; h: number; landW: number }) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  return (
    <g ref={ref} pointerEvents="none">
      <path d={ovalPath(at, w, h)} fill={GOLD} fillOpacity={0.35} stroke="#FFFFFF" strokeWidth={5 * u} />
      <path d={ovalPath(at, w, h)} fill="none" stroke={INK} strokeWidth={2.5 * u} strokeDasharray={`${8 * u} ${6 * u}`} />
      <circle cx={at.x} cy={at.y} r={4 * u} fill={INK} stroke="#FFFFFF" strokeWidth={1.5 * u} />
    </g>
  );
}

/* ---------------- a short welcome for something just placed ---------------- */

/** The welcome's keyframes, inside the map so nothing outside this file is needed. Under reduced motion the halo simply shows, still, until it goes. */
const WELCOME_CSS = `
@keyframes wr-welcome-grow { from { transform: scale(0.6); opacity: 0.2 } 45% { opacity: 1 } to { transform: scale(1); opacity: 1 } }
@keyframes wr-welcome-fade { 0% { opacity: 0.95 } 60% { opacity: 0.8 } 100% { opacity: 0 } }
.wr-welcome { transform-box: fill-box; transform-origin: center; animation: wr-welcome-grow 600ms ease-out both, wr-welcome-fade 1600ms ease-in 600ms both; }
@media (prefers-reduced-motion: reduce) { .wr-welcome { animation: wr-welcome-fade 1800ms steps(1, end) both; } }
`;

/**
 * A gold halo that grows in around something just placed, then fades. It is
 * only a greeting: it never takes a tap, and the thing stays ringed as the
 * selected one after it goes.
 */
export function Welcome({ at, r, landW, d }: { at: Point; r: number; landW: number; /** lane 4: a line or a shape of its own is greeted along itself, never by a circle the size of its reach */ d?: string }) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  const radius = Math.max(r * 1.25, 22 * u);
  if (d)
    return (
      <g ref={ref} pointerEvents="none" aria-hidden>
        <style>{WELCOME_CSS}</style>
        <g className="wr-welcome" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={d} stroke="#f3e2b3" strokeOpacity={0.8} strokeWidth={6 * u} />
          <path d={d} stroke="#c99a3b" strokeWidth={2 * u} />
        </g>
      </g>
    );
  return (
    <g ref={ref} pointerEvents="none" aria-hidden>
      <style>{WELCOME_CSS}</style>
      <g className="wr-welcome">
        {/* a ring only, so the new thing is seen whole while it is greeted */}
        <circle cx={at.x} cy={at.y} r={radius} fill="none" stroke="#f3e2b3" strokeOpacity={0.8} strokeWidth={6 * u} />
        <circle cx={at.x} cy={at.y} r={radius} fill="none" stroke="#c99a3b" strokeWidth={2 * u} />
        <circle cx={at.x} cy={at.y} r={radius + 5 * u} fill="none" stroke="#FFFDF6" strokeWidth={1.5 * u} strokeOpacity={0.8} />
      </g>
    </g>
  );
}

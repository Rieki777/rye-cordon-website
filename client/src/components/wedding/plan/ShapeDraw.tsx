/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Drawing a shape of its own on the map, by hand: a layer over the land, in
 * meters, drawn inside the LandMap while the tool is on.
 *
 * Press and drag (a mouse, or one finger) and the line follows; let go and a
 * closed shape is handed to `onDrawn` (an open one, for a swale, when `open`).
 * A short tap instead adds one point (`onTap`), for unsteady hands: point
 * after point, then a tap on the first point closes it. Two fingers stop the
 * drawing and pinch the map as always. Drawing needs a pointer: the List view
 * says so, and makes an area as an oval sized by numbers instead.
 *
 * The layer holds the drag the way a thing's grip does (`data-wr-drag`), so
 * the frame does not pan and the page does not scroll under the finger. It
 * never relies on the click that follows a tap: a touch held for drawing has
 * none, so a tap is told apart here, on the pointer's release.
 */

import { useRef, useState, type PointerEvent as ReactPointer } from "react";
import type { Point } from "@shared/wedding/types";
import { softPath } from "@shared/wedding/geometry";
import { clientToLand } from "@/components/wedding/map/view";
import { useMetersPerPx } from "./Halo";

const INK = "#1F4A4A";
/** how far a pointer moves, in screen pixels, before a press is a stroke and not a tap */
const STROKE_PX = 6;

export interface ShapeDrawProps {
  /** the land's size in meters: the layer covers all of it */
  landW: number;
  landD: number;
  /** points already tapped one by one, in meters */
  taps: Point[];
  /** a short tap: one more point */
  onTap: (p: Point) => void;
  /** a stroke drawn by hand, as the hand drew it (the caller cleans it and says whether it can be kept) */
  onDrawn: (points: Point[]) => void;
  /** a tap on the first point once there are three or more: close the shape */
  onClose?: () => void;
  /** an open line (a swale drawn along the contour), not a closed shape */
  open?: boolean;
  /** the words a screen reader hears for the drawing layer */
  label: string;
}

export default function ShapeDraw({ landW, landD, taps, onTap, onDrawn, onClose, open = false, label }: ShapeDrawProps) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  const [live, setLive] = useState<Point[]>([]);
  const press = useRef<{ id: number; x0: number; y0: number; stroke: boolean; pts: Point[]; frame: number | null } | null>(null);
  const fingers = useRef(new Set<number>());

  const landAt = (e: ReactPointer<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    return svg ? clientToLand(svg, e.clientX, e.clientY) : null;
  };

  const down = (e: ReactPointer<SVGRectElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    fingers.current.add(e.pointerId);
    // a second finger: this is a pinch, not a drawing. The frame has seen both pointers go down and takes it from here
    if (fingers.current.size > 1) {
      press.current = null;
      setLive([]);
      return;
    }
    const p = landAt(e);
    if (!p) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that has already gone */
    }
    press.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, stroke: false, pts: [p], frame: null };
  };

  const move = (e: ReactPointer<SVGRectElement>) => {
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId || fingers.current.size > 1) return;
    // one finger on the layer: the frame must not pan
    e.stopPropagation();
    if (!pr.stroke && Math.hypot(e.clientX - pr.x0, e.clientY - pr.y0) < STROKE_PX) return;
    pr.stroke = true;
    const p = landAt(e);
    if (!p) return;
    pr.pts.push(p);
    // one redraw per frame, however fast the pointer reports
    if (pr.frame === null) {
      pr.frame = requestAnimationFrame(() => {
        if (press.current) {
          press.current.frame = null;
          setLive(press.current.pts.slice());
        }
      });
    }
  };

  const up = (e: ReactPointer<SVGRectElement>) => {
    fingers.current.delete(e.pointerId);
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId) return;
    press.current = null;
    if (pr.frame !== null) cancelAnimationFrame(pr.frame);
    setLive([]);
    if (e.type === "pointercancel") return;
    if (pr.stroke) return onDrawn(pr.pts);
    const p = pr.pts[0];
    const first = taps[0];
    // a tap on the first point, once there are three: the shape is closed
    if (!open && onClose && first && taps.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) <= 16 * u) return onClose();
    onTap(p);
  };

  const r = (v: number) => Math.round(v * 100) / 100;
  const line = (pts: Point[]) => pts.map((p, i) => `${i ? "L" : "M"}${r(p.x)} ${r(p.y)}`).join("");
  const tapped = taps.length >= 3 && !open ? softPath(taps) : taps.length >= 2 ? line(taps) : "";

  return (
    <g ref={ref} data-wr-shape-draw="">
      {/* what has been tapped so far: a soft curve through the points, closed back to the first as it would be kept */}
      {tapped ? (
        <g pointerEvents="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
          <path d={tapped} stroke="#FFFFFF" strokeWidth={5 * u} />
          <path d={tapped} stroke={INK} strokeWidth={2.4 * u} strokeDasharray={`${7 * u} ${5 * u}`} />
        </g>
      ) : null}
      {taps.map((p, i) => (
        <g key={i} pointerEvents="none">
          <circle cx={p.x} cy={p.y} r={(i === 0 && taps.length >= 3 && !open ? 9 : 6) * u} fill={i === 0 && taps.length >= 3 && !open ? "#E9C46A" : "#FFFDF6"} stroke={INK} strokeWidth={1.6 * u} />
        </g>
      ))}
      {/* the line the hand is drawing now */}
      {live.length >= 2 ? (
        <g pointerEvents="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
          <path d={line(live)} stroke="#FFFFFF" strokeWidth={6 * u} />
          <path d={line(live)} stroke={INK} strokeWidth={3 * u} />
          {!open && live.length >= 3 ? <path d={`M${r(live[live.length - 1].x)} ${r(live[live.length - 1].y)}L${r(live[0].x)} ${r(live[0].y)}`} stroke={INK} strokeWidth={1.6 * u} strokeDasharray={`${5 * u} ${5 * u}`} /> : null}
        </g>
      ) : null}
      <rect
        x={0}
        y={0}
        width={landW}
        height={landD}
        fill="transparent"
        data-wr-drag=""
        role="img"
        aria-label={label}
        style={{ touchAction: "none", cursor: "crosshair" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        // the tap is handled on release: the click after it must not also reach the land
        onClick={(e) => e.stopPropagation()}
      />
    </g>
  );
}

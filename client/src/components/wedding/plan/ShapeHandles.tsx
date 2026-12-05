/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Changing a shape of its own by hand: a handle on every point of its ring,
 * drawn inside the LandMap while "Change its shape" is on. Drag a handle to
 * move that point; tap one to pick it (so it can be taken away); tap the
 * small round between two points to add one there. The new ring is handed
 * to `onCommit` when a drag ends or a point is added; the caller checks it
 * and saves it. Each handle is a button a keyboard can reach, and the arrow
 * keys move the one that has the focus.
 */

import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointer } from "react";
import type { Point } from "@shared/wedding/types";
import { softPath } from "@shared/wedding/geometry";
import { clientToLand } from "@/components/wedding/map/view";
import { useMetersPerPx } from "./Halo";

const INK = "#1F4A4A";

export interface ShapeHandlesProps {
  /** the ring in land meters */
  ring: Point[];
  landW: number;
  /** the point picked, for "Take away this point" */
  picked: number | null;
  onPick: (i: number | null) => void;
  /** the changed ring, after a drag or an added point */
  onCommit: (ring: Point[], said: string) => void;
}

export default function ShapeHandles({ ring, landW, picked, onPick, onCommit }: ShapeHandlesProps) {
  const ref = useRef<SVGGElement>(null);
  const u = useMetersPerPx(ref, landW);
  const [live, setLive] = useState<Point[] | null>(null);
  const drag = useRef<{ i: number; x0: number; y0: number; moved: boolean } | null>(null);
  const shown = live ?? ring;

  const down = (i: number) => (e: ReactPointer<SVGGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that has already gone */
    }
    // the finger means the point nearest it: on a small shape the handles' targets overlap, and the one drawn last, on
    // top, is not always the one meant (as a tap on the map means the smallest thing truly under the finger)
    let at = i;
    const svg = e.currentTarget.ownerSVGElement;
    if (svg) {
      const p = clientToLand(svg, e.clientX, e.clientY);
      let best = Infinity;
      shown.forEach((q, k) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best) {
          best = d;
          at = k;
        }
      });
    }
    drag.current = { i: at, x0: e.clientX, y0: e.clientY, moved: false };
  };
  const move = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    const svg = e.currentTarget.ownerSVGElement;
    if (!dr || !svg) return;
    e.stopPropagation();
    if (!dr.moved && Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) < 4) return;
    dr.moved = true;
    const p = clientToLand(svg, e.clientX, e.clientY);
    setLive(shown.map((q, k) => (k === dr.i ? p : q)));
  };
  const up = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    drag.current = null;
    e.stopPropagation();
    if (!dr) return;
    if (dr.moved && live) {
      onCommit(live, `Moved point ${dr.i + 1}.`);
      setLive(null);
    } else onPick(picked === dr.i ? null : dr.i);
  };
  const key = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    const step = (e.shiftKey ? 2 : 0.5) * 1;
    const d = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : e.key === "ArrowDown" ? [0, step] : null;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return onPick(picked === i ? null : i);
    }
    if (!d) return;
    e.preventDefault();
    onCommit(
      ring.map((q, k) => (k === i ? { x: q.x + d[0], y: q.y + d[1] } : q)),
      `Moved point ${i + 1}.`,
    );
  };
  const add = (i: number) => {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const next = [...ring.slice(0, i + 1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ...ring.slice(i + 1)];
    onCommit(next, `Added a point between ${i + 1} and ${((i + 1) % ring.length) + 1}.`);
    onPick(i + 1);
  };

  const r = 9 * u;
  return (
    <g ref={ref} data-wr-shape-handles="">
      <path d={softPath(shown)} fill="none" stroke="#FFFFFF" strokeWidth={4.5 * u} pointerEvents="none" />
      <path d={softPath(shown)} fill="none" stroke={INK} strokeWidth={2 * u} strokeDasharray={`${6 * u} ${4 * u}`} pointerEvents="none" />
      {/* between two points: a small round that adds one there */}
      {ring.length < 64
        ? ring.map((a, i) => {
            const b = ring[(i + 1) % ring.length];
            const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            return (
              <g
                key={`m${i}`}
                role="button"
                tabIndex={0}
                aria-label={`Add a point between ${i + 1} and ${((i + 1) % ring.length) + 1}`}
                data-wr-shape-add={i}
                style={{ cursor: "copy", outline: "none" }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  add(i);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    add(i);
                  }
                }}
              >
                <circle cx={m.x} cy={m.y} r={r * 1.2} fill="transparent" />
                <circle cx={m.x} cy={m.y} r={r * 0.42} fill="#FFFDF6" stroke={INK} strokeWidth={1.2 * u} pointerEvents="none" />
              </g>
            );
          })
        : null}
      {shown.map((p, i) => (
        <g
          key={i}
          role="button"
          tabIndex={0}
          aria-pressed={picked === i}
          aria-label={`Point ${i + 1} of ${ring.length}. Drag it, or use the arrow keys.`}
          data-wr-drag=""
          data-wr-shape-point={i}
          style={{ touchAction: "none", cursor: "grab", outline: "none" }}
          onPointerDown={down(i)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={key(i)}
        >
          <circle cx={p.x} cy={p.y} r={r * 1.6} fill="transparent" />
          <circle cx={p.x} cy={p.y} r={r * 0.7} fill={picked === i ? "#E9C46A" : "#FFFDF6"} stroke={INK} strokeWidth={1.8 * u} pointerEvents="none" />
        </g>
      ))}
    </g>
  );
}

/** @jsxRuntime automatic @jsxImportSource react */
/*
 * How the selected thing is marked on the editing map: a soft round gold halo
 * around it, never over it, so while a home's look or a garden's style is
 * being chosen the thing itself stays in plain sight. The halo is cut out
 * where the thing stands. A line gets a soft glow along both of its sides.
 *
 * The map's own highlight ring is put away on this map (it is drawn on top of
 * the thing), and a map item that has the keyboard's focus is ringed in a
 * deeper gold on a white casing, so the focus is always plain to see.
 */

import { useContext, useEffect, useId, useRef, useState } from "react";
import { FootShape } from "@/components/wedding/map/overlays";
import { footOf, offsetLine, smoothPath } from "@/components/wedding/map/model";
import { MapViewContext, zoomStep } from "@/components/wedding/map/view";
import type { Item, Plan, Years } from "@shared/wedding/types";

export const HALO_FILL = "#f3e2b3";
export const HALO_STROKE = "#c99a3b";
/** the focus ring's gold: deep enough to stand out on the painted greens and on its white casing */
export const FOCUS_GOLD = "#8a6416";

/**
 * Rules for this map only. The map's own selection ring hides the thing, so it
 * goes; the focus ring turns gold; the move grip shows only while it drags.
 */
export const EDITOR_MAP_CSS = `
.wr-editor-map .wr-highlight { display: none; }
.wr-editor-map .wr-hit:focus, .wr-editor-map .wr-hit:focus-visible { outline: none; }
.wr-editor-map .wr-ring [stroke="#1F4A4A"] { stroke: ${FOCUS_GOLD}; stroke-dasharray: none; stroke-width: 3px; vector-effect: non-scaling-stroke; }
.wr-editor-map .wr-ring [stroke="#ffffff"] { stroke-width: 7px; vector-effect: non-scaling-stroke; }
.wr-editor-map .wr-move-handle .wr-grip-look { opacity: 0; transition: opacity 120ms ease-out; }
.wr-editor-map .wr-move-handle[data-dragging] .wr-grip-look { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .wr-editor-map .wr-move-handle .wr-grip-look { transition: none; } }
`;

/** Meters per screen pixel on this map, at its zoom. */
export function useMetersPerPx(ref: { current: SVGGElement | null }, landW: number): number {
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

/** How far the halo reaches past the thing: about 6 screen pixels, a little more for a big crown. */
export function haloPad(u: number, crown: number): number {
  return Math.max(6 * u, crown * 0.12);
}

export function SelectionHalo({ item, plan, years }: { item: Item; plan: Plan; years: Years }) {
  const ref = useRef<SVGGElement>(null);
  const id = `wrhalo${useId().replace(/\W/g, "")}`;
  const { widthM: w, depthM: d } = plan.land;
  const u = useMetersPerPx(ref, w);
  const line = item.path && item.path.length >= 2 ? item.path : null;
  const foot = line ? null : footOf(item, years, w, d);

  if (line) {
    // a soft glow along each side of the line, so the line itself is never covered
    const off = 3.2 * u;
    return (
      <g ref={ref} pointerEvents="none" aria-hidden className="wr-sel-halo" data-halo="line" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[-1, 1].map((side) => {
          const p = smoothPath(offsetLine(line, side * off));
          return (
            <g key={side}>
              <path d={p} stroke={HALO_FILL} strokeOpacity={0.75} strokeWidth={4 * u} />
              <path d={p} stroke={HALO_STROKE} strokeOpacity={0.9} strokeWidth={1.6 * u} />
            </g>
          );
        })}
      </g>
    );
  }
  if (!foot) return <g ref={ref} />;
  const pad = haloPad(u, foot.crown);
  // a plant, a home or a small place gets a round halo; only a long row or a wide area follows its own shape
  // lane 4: a shape of its own is never round: its halo follows the line that was drawn, so it covers nothing beside it
  const round = !foot.ring && (foot.shape === "circle" || foot.shape === "ellipse" || (foot.kind === "place" && Math.max(foot.rx, foot.ry) <= 8));
  const r = Math.hypot(foot.rx, foot.ry) * (foot.shape === "circle" || foot.shape === "ellipse" ? 0.71 : 1) + pad;
  return (
    <g ref={ref} pointerEvents="none" aria-hidden className="wr-sel-halo" data-halo={round ? "round" : "shape"}>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x={-w} y={-d} width={w * 3} height={d * 3}>
          <rect x={-w} y={-d} width={w * 3} height={d * 3} fill="#fff" />
          {/* where the thing stands, the halo is cut away: it sits behind the thing, never over it */}
          <FootShape grown foot={foot} fill="#000" stroke="none" />
        </mask>
      </defs>
      {round ? (
        <circle cx={foot.cx} cy={foot.cy} r={r} fill={HALO_FILL} fillOpacity={0.5} stroke={HALO_STROKE} strokeWidth={2 * u} mask={`url(#${id})`} />
      ) : (
        <FootShape grown foot={foot} pad={pad} fill={HALO_FILL} fillOpacity={0.5} stroke={HALO_STROKE} strokeWidth={2 * u} strokeLinejoin="round" mask={`url(#${id})`} />
      )}
    </g>
  );
}

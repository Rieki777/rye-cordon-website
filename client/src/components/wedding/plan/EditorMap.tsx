/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The map the couple edits on: the shared LandMap in a MapFrame, plus the
 * moving of a selected item. The drag lives here, not in the stage, so a drag
 * redraws only the map. While a finger or a key is moving an item the map is
 * given a plan with that one item moved; one `item.update` goes out when the
 * move ends (when the pointer lifts, or when the arrow keys have rested).
 */

import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointer } from "react";
import { LandMap, MapFrame } from "@/components/wedding/map";
import { FootShape } from "@/components/wedding/map/overlays";
import { footOf } from "@/components/wedding/map/model";
import { MapViewContext, clientToLand, zoomStep } from "@/components/wedding/map/view";
import type { Item, Layer, Plan, Point, Season, Years } from "@shared/wedding/types";
import { organicBoundary, softPath } from "@shared/wedding/geometry";
import type { ReactNode } from "react";
import type { Pin } from "@/components/wedding/map";
import { cornerRect, cornersOf } from "./corner";
import { keyStep, movedBy, pathMiddle, r1, tapOnItemPlaces, withMoved } from "./helpers";
import { SelectionHalo, EDITOR_MAP_CSS } from "./Halo";

/** The land tools (scale, boundary, line, walk) and stamping, and the tap that places a child's corner, are started from the land panel, the palette and the item panel, not from the toolbar. */
/** lane 4: "shape" draws a thing in a shape of its own by hand; "reshape" moves the points of one already drawn. */
export type Tool = "select" | "place" | "row" | "area" | "child" | "talk" | "scale" | "boundary" | "line" | "stamp" | "walk" | "corner" | "shape" | "reshape";

export interface EditorMapProps {
  plan: Plan;
  season: Season;
  years: Years;
  selectedId: string | null;
  tool: Tool;
  pins: Pin[];
  rowStart: Point | null;
  draftAt: Point | null;
  /** a tap on a thing; `at` is where on the land the tap fell, when it came from a pointer */
  onItem: (id: string, at?: Point) => void;
  onLand: (p: Point) => void;
  /** save a move; resolves when the plan has the new place */
  onMove: (id: string, to: { at: Point; row?: Point; path?: Point[] }) => Promise<unknown>;
  label: string;
  /** the ground picture under the map (from useWedding().ground) */
  ground?: string | null;
  /** write each plant's short label beside it */
  showLabels?: boolean;
  /** layers turned off for looking: those plants are not drawn and cannot be tapped */
  hideLayers?: Layer[];
  /** what a land tool draws on top, in meters: pins, a line being drawn, the property line's handles */
  overlay?: ReactNode;
  /** lane 4: full screen is the whole editor. The stage owns whether the map is full screen, and what shows beside it there. */
  full?: boolean;
  onFullChange?: (full: boolean) => void;
  /** a stable host the stage renders its tools, palette, panels and status into while the map is full screen */
  fullSlot?: ReactNode;
}

interface Shift {
  id: string;
  dx: number;
  dy: number;
}

const REST_MS = 600;

function EditorMapBase(props: EditorMapProps) {
  const { plan, season, years, selectedId, tool, pins, rowStart, draftAt, onItem, onLand, onMove, label, ground, showLabels, hideLayers, overlay, full, onFullChange, fullSlot } = props;
  const [shift, setShift] = useState<Shift | null>(null);
  const [said, setSaid] = useState("");
  const shiftRef = useRef<Shift | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const timer = useRef<number | undefined>(undefined);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;

  const put = useCallback((s: Shift | null) => {
    shiftRef.current = s;
    setShift(s);
  }, []);

  /** send the move, then let the plan take over from the preview */
  const commit = useCallback(async () => {
    window.clearTimeout(timer.current);
    const s = shiftRef.current;
    if (!s) return;
    const item = planRef.current.items.find((i) => i.id === s.id);
    const m = item ? movedBy(item, s.dx, s.dy, planRef.current.land) : null;
    if (!item || !m || (item.at && m.at.x === item.at.x && m.at.y === item.at.y)) {
      put(null);
      return;
    }
    await moveRef.current(s.id, m);
    // the plan now carries the new place; drop the preview in the same breath
    if (shiftRef.current === s) put(null);
  }, [put]);

  // a move that is still resting when the map goes away is sent, not lost
  useEffect(
    () => () => {
      if (shiftRef.current) void commit();
    },
    [commit],
  );

  // choosing something else sends the move that was waiting
  useEffect(() => {
    if (shiftRef.current && shiftRef.current.id !== selectedId) void commit();
  }, [selectedId, commit]);

  const shown = useMemo(() => (shift ? withMoved(plan, shift.id, shift.dx, shift.dy) : plan), [plan, shift]);
  const selected = selectedId ? plan.items.find((i) => i.id === selectedId) : undefined;
  const shownSelected = selectedId ? shown.items.find((i) => i.id === selectedId) : undefined;
  const canMove = tool === "select" && !!selected?.at;

  /* ---------- keyboard ---------- */

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!canMove || !selected?.at) return;
    const step = keyStep(e.key, e.shiftKey);
    if (!step) return;
    e.preventDefault();
    const cur = shiftRef.current?.id === selected.id ? shiftRef.current : { id: selected.id, dx: 0, dy: 0 };
    const m = movedBy(selected, cur.dx + step.dx, cur.dy + step.dy, plan.land);
    if (!m) return;
    put({ id: selected.id, dx: m.at.x - selected.at.x, dy: m.at.y - selected.at.y });
    setSaid(`Moved to ${r1(m.at.x)} meters from the left and ${r1(m.at.y)} from the top.`);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void commit(), REST_MS);
  };

  /* ---------- the picture ---------- */

  const highlight = useMemo(() => (selectedId ? [selectedId] : []), [selectedId]);

  const wrap = useRef<HTMLDivElement>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  // `tapped` is the land point the finger went down on, from the map's one press memory (map/press.ts); none from the keyboard
  const itemTap = useCallback(
    (id: string, tapped?: Point) => {
      const t = toolRef.current;
      // A note tapped onto a thing is about the thing, and keeps the spot the finger chose: a phone moves a tap that
      // falls near a thing onto it, and "this spot on the land" must still mean the spot that was tapped.
      if (!tapOnItemPlaces(t)) return onItem(id, t === "talk" ? tapped : undefined);
      // With something chosen to place, or a line being drawn, a tap is always a tap on the land at that spot, even on
      // top of something already there: a shrub goes under a canopy tree. The tool stays on for the next one.
      if (tapped) return onLand(tapped);
      // from the keyboard (Enter on a focused thing): place at that thing's own spot
      const item = planRef.current.items.find((i) => i.id === id);
      const at = item?.at ?? item?.path?.[0];
      if (at) return onLand(at);
      onItem(id);
    },
    [onItem, onLand],
  );

  return (
    <div
      ref={wrap}
      onKeyDown={onKeyDown}
      tabIndex={-1}
      className="wr-editor-map outline-none"
    >
      <style>{EDITOR_MAP_CSS}</style>
      <MapFrame plan={shown} full={full} onFullChange={onFullChange} fullSlot={fullSlot} fullSlotLabel="The design's tools" fullWhat={fullSlot ? "The design" : undefined}>
        <LandMap
          plan={shown}
          season={season}
          years={years}
          highlight={highlight}
          pins={pins}
          onItem={itemTap}
          onLand={onLand}
          callout={tool === "select" ? "pins" : false}
          label={label}
          ground={ground}
          showLabels={showLabels}
          hideLayers={hideLayers}
        >
          {shownSelected ? <SelectionHalo item={shownSelected} plan={shown} years={years} /> : null}
          {canMove && shownSelected ? <MoveHandle item={shownSelected} plan={shown} years={years} onShift={put} onEnd={commit} shiftRef={shiftRef} onTap={onItem} /> : null}
          <CornerOutlines plan={shown} />
          {rowStart ? <Marker at={rowStart} /> : null}
          {draftAt ? <Marker at={draftAt} /> : null}
          {overlay}
        </LandMap>
      </MapFrame>
      <p className="sr-only" role="status" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

export default memo(EditorMapBase);

/* ---------------- a child's corner, drawn so it can be seen ---------------- */

function CornerOutlines({ plan }: { plan: Plan }) {
  const { zoom } = useContext(MapViewContext);
  const corners = cornersOf(plan);
  if (!corners.length) return null;
  const unit = (plan.land.widthM * 0.012) / zoomStep(zoom);
  return (
    <g pointerEvents="none">
      {corners.map((c) => {
        const r = cornerRect(c);
        if (r.w <= 0 || r.h <= 0) return null;
        // a soft, uneven oval inside the corner's room, the way a corner of a garden really looks: no ruled box
        const d = softPath(organicBoundary(r.w, r.h, c.id, 12).map((p) => ({ x: p.x + r.x0, y: p.y + r.y0 })));
        return (
          <g key={c.id}>
            <path d={d} fill="#f3e2b3" fillOpacity={0.22} stroke="#c99a3b" strokeOpacity={0.8} strokeWidth={unit * 0.45} strokeLinejoin="round" />
            {/* the name sits above the shape, clear of its edge */}
            <text x={r.x0 + r.w / 2} y={r.y0 - unit * 1.2} textAnchor="middle" fontSize={unit * 3} fontFamily="Caveat, cursive" fontWeight={700} fill="#7A4A0C" stroke="#FFFDF6" strokeWidth={unit * 0.6} paintOrder="stroke">
              {c.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/* ---------------- a marker for a pending tap ---------------- */

function Marker({ at }: { at: Point }) {
  return (
    <g pointerEvents="none">
      <circle cx={at.x} cy={at.y} r={1.6} fill="#FFF4C9" stroke="#1F4A4A" strokeWidth={0.5} />
      <circle cx={at.x} cy={at.y} r={0.5} fill="#1F4A4A" />
    </g>
  );
}

/* ---------------- the handle that moves the selected item ---------------- */

function MoveHandle({
  item,
  plan,
  years,
  onShift,
  onEnd,
  shiftRef,
  onTap,
}: {
  item: Item;
  plan: Plan;
  years: Years;
  onShift: (s: Shift | null) => void;
  onEnd: () => Promise<void>;
  shiftRef: { current: Shift | null };
  /** a tap that did not move it: the same as a tap on the thing, so a phone's sheet opens again */
  onTap?: (id: string) => void;
}) {
  const { zoom } = useContext(MapViewContext);
  const ref = useRef<SVGGElement>(null);
  const [px, setPx] = useState(390);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: string; start: Point; x0: number; y0: number; base: { dx: number; dy: number }; moved: boolean; frame: number | null } | null>(null);

  useEffect(() => {
    const svg = ref.current?.ownerSVGElement;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const read = () => svg.clientWidth > 0 && setPx(Math.round(svg.clientWidth / 20) * 20 || 20);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  const { widthM: w, depthM: d } = plan.land;
  // a line has no footprint of its own: its grip sits halfway along it
  const line = item.path && item.path.length >= 2 ? { cx: pathMiddle(item.path).x, cy: pathMiddle(item.path).y, d: item.path.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" ") } : null;
  const foot = line ? null : footOf(item, years, w, d);
  if (!foot && !line) return null;
  const perPx = w / (px * zoomStep(zoom));
  const grip = 24 * perPx;
  const place = foot ?? { cx: line!.cx, cy: line!.cy };
  // a lone plant is moved by grabbing the plant; everything else by a grip at its middle
  const single = !!foot && foot.kind === "plant" && foot.shape === "circle";
  const r = single ? Math.max(foot!.rx, grip) : grip;
  // the item as it is in the real plan, so a drag starts from where it truly stands
  const base = () => (shiftRef.current?.id === item.id ? { dx: shiftRef.current.dx, dy: shiftRef.current.dy } : { dx: 0, dy: 0 });

  const down = (e: ReactPointer<SVGGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer that has already gone */
    }
    // so the arrow keys keep working after a touch or a click on the handle
    (svg.closest(".wr-editor-map") as HTMLElement | null)?.focus({ preventScroll: true });
    drag.current = { id: item.id, start: clientToLand(svg, e.clientX, e.clientY), x0: e.clientX, y0: e.clientY, base: base(), moved: false, frame: null };
  };
  const move = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    const svg = e.currentTarget.ownerSVGElement;
    if (!dr || !svg) return;
    if (!dr.moved && Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) < 5) return;
    if (!dr.moved) setDragging(true);
    dr.moved = true;
    e.stopPropagation();
    const p = clientToLand(svg, e.clientX, e.clientY);
    const next = { id: dr.id, dx: dr.base.dx + (p.x - dr.start.x), dy: dr.base.dy + (p.y - dr.start.y) };
    // one redraw per frame, however fast the pointer reports
    if (dr.frame === null) {
      dr.frame = requestAnimationFrame(() => {
        if (drag.current) drag.current.frame = null;
        onShift(next);
      });
    }
    shiftRef.current = next;
  };
  const up = (e: ReactPointer<SVGGElement>) => {
    const dr = drag.current;
    drag.current = null;
    setDragging(false);
    if (!dr) return;
    e.stopPropagation();
    if (dr.frame !== null) cancelAnimationFrame(dr.frame);
    if (dr.moved) {
      onShift(shiftRef.current);
      void onEnd();
    } else onTap?.(dr.id);
  };

  // the grip is there to take hold of all the time, but it only shows itself while it is moving something
  return (
    <g
      ref={ref}
      className="wr-move-handle"
      data-wr-drag=""
      data-dragging={dragging ? "" : undefined}
      style={{ touchAction: "none", cursor: dragging ? "grabbing" : "grab" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => e.stopPropagation()}
    >
      <circle cx={place.cx} cy={place.cy} r={r} fill="transparent" />
      {single ? null : (
        <g className="wr-grip-look" pointerEvents="none">
          {line ? <path d={line.d} fill="none" stroke="#8a6416" strokeWidth={r * 0.1} strokeDasharray={`${r * 0.35} ${r * 0.25}`} strokeLinecap="round" strokeLinejoin="round" /> : null}
          <circle cx={place.cx} cy={place.cy} r={r * 0.55} fill="#fffdf6" fillOpacity={0.8} stroke="#8a6416" strokeWidth={r * 0.08} />
          {/* an area or a pond is a big shape: its outline shows what the grip moves */}
          {foot && foot.shape !== "capsule" ? <FootShape foot={foot} fill="none" stroke="#8a6416" strokeWidth={r * 0.06} strokeDasharray={`${r * 0.2} ${r * 0.2}`} /> : null}
        </g>
      )}
    </g>
  );
}

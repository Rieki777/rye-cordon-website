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
import type { ReactNode } from "react";
import type { Pin } from "@/components/wedding/map";
import { cornerRect, cornersOf } from "./corner";
import { keyStep, movedBy, pathMiddle, r1, withMoved } from "./helpers";

/** The land tools (scale, boundary, line, walk) and stamping, and the tap that places a child's corner, are started from the land panel, the palette and the item panel, not from the toolbar. */
export type Tool = "select" | "place" | "row" | "area" | "child" | "talk" | "scale" | "boundary" | "line" | "stamp" | "walk" | "corner";

export interface EditorMapProps {
  plan: Plan;
  season: Season;
  years: Years;
  selectedId: string | null;
  tool: Tool;
  pins: Pin[];
  rowStart: Point | null;
  draftAt: Point | null;
  onItem: (id: string) => void;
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
}

interface Shift {
  id: string;
  dx: number;
  dy: number;
}

const REST_MS = 600;

function EditorMapBase(props: EditorMapProps) {
  const { plan, season, years, selectedId, tool, pins, rowStart, draftAt, onItem, onLand, onMove, label, ground, showLabels, hideLayers, overlay } = props;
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

  // where the last tap went down, so a tap on a wide area while placing can still place at that spot
  const wrap = useRef<HTMLDivElement>(null);
  const lastDown = useRef<{ x: number; y: number } | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const itemTap = useCallback(
    (id: string) => {
      const t = toolRef.current;
      if (t === "select" || t === "talk") return onItem(id);
      const item = planRef.current.items.find((i) => i.id === id);
      // an area, a row or a line is ground to place on; a lone tree, a plant or a place is a thing, and a tap on it selects it
      // the land tools draw over everything: a tap on a tree while drawing a line is a point of the line
      const drawing = t === "scale" || t === "boundary" || t === "line" || t === "walk" || t === "corner";
      const ground = drawing || !!item && (!!item.area || !!item.row || !!item.path || item.role === "pond" || item.role === "garden" || item.role === "zone");
      const svg = wrap.current?.querySelector("svg.wr-map") as SVGSVGElement | null;
      if (ground && svg && lastDown.current) return onLand(clientToLand(svg, lastDown.current.x, lastDown.current.y));
      onItem(id);
    },
    [onItem, onLand],
  );

  return (
    <div
      ref={wrap}
      onKeyDown={onKeyDown}
      onPointerDownCapture={(e) => {
        lastDown.current = { x: e.clientX, y: e.clientY };
      }}
      tabIndex={-1}
      className="wr-editor-map outline-none"
    >
      <MapFrame plan={shown}>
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
          {canMove && shownSelected ? <MoveHandle item={shownSelected} plan={shown} years={years} onShift={put} onEnd={commit} shiftRef={shiftRef} /> : null}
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
        return (
          <g key={c.id}>
            <rect x={r.x0} y={r.y0} width={r.w} height={r.h} fill="#FFF4C9" fillOpacity={0.18} stroke="#B8741A" strokeWidth={unit * 0.5} strokeDasharray={`${unit * 2} ${unit * 1.2}`} />
            <text x={r.x0 + unit} y={r.y0 + unit * 3} fontSize={unit * 3} fontFamily="Caveat, cursive" fontWeight={700} fill="#7A4A0C" stroke="#FFFDF6" strokeWidth={unit * 0.6} paintOrder="stroke">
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
}: {
  item: Item;
  plan: Plan;
  years: Years;
  onShift: (s: Shift | null) => void;
  onEnd: () => Promise<void>;
  shiftRef: { current: Shift | null };
}) {
  const { zoom } = useContext(MapViewContext);
  const ref = useRef<SVGGElement>(null);
  const [px, setPx] = useState(390);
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
    if (!dr) return;
    e.stopPropagation();
    if (dr.frame !== null) cancelAnimationFrame(dr.frame);
    if (dr.moved) {
      onShift(shiftRef.current);
      void onEnd();
    }
  };

  return (
    <g
      ref={ref}
      className="wr-move-handle"
      style={{ touchAction: "none", cursor: "grab" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => e.stopPropagation()}
    >
      {line ? <path d={line.d} fill="none" stroke="#1F4A4A" strokeWidth={r * 0.1} strokeDasharray={`${r * 0.35} ${r * 0.25}`} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" /> : null}
      {single ? (
        <circle cx={place.cx} cy={place.cy} r={r} fill="transparent" />
      ) : (
        <>
          <circle cx={place.cx} cy={place.cy} r={r} fill="#FFFDF6" fillOpacity={0.55} stroke="#1F4A4A" strokeWidth={r * 0.1} strokeDasharray={`${r * 0.35} ${r * 0.25}`} />
          <path
            d={`M ${place.cx - r * 0.5} ${place.cy} H ${place.cx + r * 0.5} M ${place.cx} ${place.cy - r * 0.5} V ${place.cy + r * 0.5}`}
            stroke="#1F4A4A"
            strokeWidth={r * 0.12}
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}
      {/* an area or a pond is a big shape: its outline shows what the grip moves */}
      {!single && foot && foot.shape !== "capsule" && <FootShape foot={foot} fill="none" stroke="#1F4A4A" strokeWidth={r * 0.06} strokeDasharray={`${r * 0.2} ${r * 0.2}`} pointerEvents="none" />}
    </g>
  );
}

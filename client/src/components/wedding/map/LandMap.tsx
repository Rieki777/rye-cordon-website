/** @jsxRuntime automatic @jsxImportSource react */
/*
 * LandMap: the watercolor planting plan, seen from above. Everything is
 * positioned in meters (the viewBox is the land), so the same code draws a
 * backyard and a hectare. Marks are plain shapes with no filters, every item
 * is its own memoized layer, and the overlays (numbers, names, rings, pins)
 * are separate layers on top, so a tap or a drag redraws as little as it can.
 */

import { forwardRef, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { plantPoints } from "@shared/wedding/geometry";
import { ROLE_KIND, type Item, type Plan, type Point, type Season, type Years } from "@shared/wedding/types";
import { pinOnLeft, GlowLayer, HighlightLayer, NamesLayer, PinsLayer, PlantedLayer, RingLayer, SpotsLayer, FootShape, type Disc, type Name, type Pin } from "./overlays";
import { footOf, itemAria, larger, placeDiscs, placeLabels, type ClaimInfo, type Foot } from "./model";
import { Garden, Gate, Paths, PlaceSymbol, Pond } from "./places";
import { Ground, PlantMarks } from "./plants";
import { MapViewContext, clientToLand, zoomStep } from "./view";

export { itemAria, clientToLand };
export type { ClaimInfo, Pin };

export interface LandMapProps {
  plan: Plan;
  season: Season;
  years: Years;
  /** item id to its stake number */
  spots?: Record<string, number>;
  /** item id to who has claimed it */
  claimed?: Record<string, ClaimInfo>;
  /** item ids drawn as planted */
  planted?: string[];
  /** item ids to ring in gold */
  highlight?: string[];
  pins?: Pin[];
  /** print mode: ink line on white, no glows */
  ink?: boolean;
  onItem?: (id: string) => void;
  /** a tap on bare land, in meters */
  onLand?: (point: Point) => void;
  /** the accessible description of this map */
  label?: string;
  className?: string;
  /** the ground picture under the map (from useWedding().ground). Shown only when plan.land.image is set. */
  ground?: string | null;
  /** write each plant's short label beside it */
  showLabels?: boolean;
  /** drawn last, in meters (an editor's drag handles) */
  children?: ReactNode;
}

/* ---------------- keeping props steady between renders ---------------- */

function useStable<T>(value: T, same: (a: T, b: T) => boolean): T {
  const ref = useRef(value);
  if (ref.current !== value && !same(ref.current, value)) ref.current = value;
  return ref.current;
}
const sameClaims = (a: Record<string, ClaimInfo> | undefined, b: Record<string, ClaimInfo> | undefined) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => b[k] && a[k].label === b[k].label && a[k].full === b[k].full && !!a[k].mine === !!b[k].mine);
};
const sameSpots = (a: Record<string, number> | undefined, b: Record<string, number> | undefined) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};
const sameList = (a: string[] | undefined, b: string[] | undefined) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
const samePins = (a: Pin[] | undefined, b: Pin[] | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((p, i) => p.id === b[i].id && p.kind === b[i].kind && p.label === b[i].label && p.at.x === b[i].at.x && p.at.y === b[i].at.y));

/* ---------------- the model: where everything stands ---------------- */

interface Model {
  feet: Foot[];
  byId: Map<string, Foot>;
  itemById: Map<string, Item>;
  plantAreas: Item[];
  ground: Item[];
  rows: Item[];
  singles: Item[];
  symbols: Item[];
  /** every drawn item in paint order, for the tap targets */
  order: Item[];
  paths: { x: number; y: number; stop: number }[];
}

function buildModel(items: Item[], years: Years, w: number, d: number): Model {
  const L = larger(w, d);
  const u = L / 100;
  const feet: Foot[] = [];
  const byId = new Map<string, Foot>();
  const itemById = new Map<string, Item>();
  const plantAreas: Item[] = [];
  const ground: Item[] = [];
  const rows: Item[] = [];
  const singles: Item[] = [];
  const symbols: Item[] = [];
  for (const it of items) {
    const f = footOf(it, years, w, d);
    if (!f) continue;
    feet.push(f);
    byId.set(it.id, f);
    itemById.set(it.id, it);
    if (ROLE_KIND[it.role] === "plant") {
      if (it.row) rows.push(it);
      else if (it.area) plantAreas.push(it);
      else singles.push(it);
    } else if (it.role === "pond" || it.role === "garden") ground.push(it);
    else symbols.push(it);
  }
  // large crowns first, so small plants stay visible on top of them
  singles.sort((a, b) => (byId.get(b.id)?.crown ?? 0) - (byId.get(a.id)?.crown ?? 0));
  const order = [...plantAreas, ...ground, ...rows, ...singles, ...symbols];
  const paths: Model["paths"] = [];
  for (const role of ["mound", "house"] as const) {
    const it = items.find((i) => i.role === role);
    const f = it && byId.get(it.id);
    if (f) paths.push({ x: f.cx, y: f.cy, stop: Math.max(f.rx, f.ry) + 0.9 * u });
  }
  return { feet, byId, itemById, plantAreas, ground, rows, singles, symbols, order, paths };
}

/** A signature of everything that decides where things stand, so the model is rebuilt only when it must be. */
function signature(items: Item[], years: Years, w: number, d: number): string {
  let s = `${years}|${w}x${d}`;
  for (const i of items) {
    s += `|${i.id}:${i.role}:${i.plantId ?? ""}:${i.custom?.crownM ?? ""}:${i.qty}:${i.at?.x},${i.at?.y}:${i.row?.x},${i.row?.y}:${i.area?.w},${i.area?.h}`;
  }
  return s;
}

/* ---------------- the map ---------------- */

const LandMap = forwardRef<SVGSVGElement, LandMapProps>(function LandMap(props, ref) {
  const { plan, season, years, ink = false, onItem, onLand, label = "Map of the land, seen from above", className, children } = props;
  const spots = useStable(props.spots, sameSpots);
  const claimed = useStable(props.claimed, sameClaims);
  const planted = useStable(props.planted, sameList);
  const highlight = useStable(props.highlight, sameList);
  const pins = useStable(props.pins, samePins);

  const { widthM: w, depthM: d, gate } = plan.land;
  const L = larger(w, d);
  const u = L / 100;
  const { zoom } = useContext(MapViewContext);
  const zq = zoomStep(zoom);
  const zf = Math.sqrt(zq);

  // how big the map is on screen, so tap targets can be 44 px whatever the land size
  const inner = useRef<SVGSVGElement | null>(null);
  const [px, setPx] = useState(390);
  const setRef = useCallback(
    (el: SVGSVGElement | null) => {
      inner.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );
  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const width = el.clientWidth;
      if (width > 0) setPx(Math.round(width / 20) * 20 || 20);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sig = signature(plan.items, years, w, d);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => buildModel(plan.items, years, w, d), [sig]);

  /* overlays: stake numbers, names, planted dots */
  const R = (L * 0.021) / zf;
  const font = (L * 0.026) / zf;
  const nameSize = (L * 0.034) / zf;
  const overlay = useMemo(() => {
    const wanted = model.feet.filter((f) => spots && spots[f.id] !== undefined).map((f) => ({ id: f.id, x: f.first.x, y: f.first.y }));
    const placed = placeDiscs(wanted, R);
    const discs: Disc[] = wanted.map((s) => {
      const p = placed.get(s.id) ?? s;
      return { id: s.id, n: spots![s.id], x: p.x, y: p.y, dashed: claimed !== undefined && !claimed[s.id] };
    });
    const reqs = Object.entries(claimed ?? {})
      .filter(([id, c]) => c.label && model.byId.has(id))
      .map(([id, c]) => {
        const f = model.byId.get(id)!;
        const disc = placed.get(id);
        const x = disc?.x ?? f.first.x;
        const y = disc?.y ?? f.first.y;
        const single = f.shape === "circle" || f.shape === "ellipse";
        const around = single ? Math.max(f.rx, f.ry) : f.crown / 2;
        return { id, text: c.label as string, x: single ? f.cx : x, y: single ? f.cy : y, clear: Math.max(around, disc ? R : 0) };
      });
    // pin labels and stake discs are in the way of names, so names move aside
    const pinBoxes = (pins ?? []).flatMap((p) => {
      const s = u / zf;
      const wide = Math.min(p.label?.length ?? 0, 30) * nameSize * 0.4;
      const left = pinOnLeft(p, s, nameSize, w);
      const tip = { x0: p.at.x - 2 * s, y0: p.at.y - 6 * s, x1: p.at.x + 2 * s, y1: p.at.y };
      if (!p.label) return [tip];
      const x0 = left ? p.at.x - 2.2 * s - wide : p.at.x + 2.2 * s;
      return [tip, { x0, y0: p.at.y - 3.6 * s - nameSize * 0.8, x1: x0 + wide, y1: p.at.y - 3.6 * s + nameSize * 0.25 }];
    });
    const spotsAt = placeLabels(
      reqs,
      nameSize,
      [...discs.map((s) => ({ x0: s.x - R, y0: s.y - R, x1: s.x + R, y1: s.y + R })), ...pinBoxes],
      { w, d },
    );
    const names: Name[] = reqs.map((r) => ({ id: r.id, text: r.text, spot: spotsAt.get(r.id)!, mine: !!claimed?.[r.id]?.mine }));
    const discAt = new Map(discs.map((s) => [s.id, s]));
    const dots: Point[] = [];
    for (const id of planted ?? []) {
      const it = model.itemById.get(id);
      const f = model.byId.get(id);
      if (!it || !f) continue;
      const pts = ROLE_KIND[it.role] === "plant" && (it.row || it.area) ? plantPoints(it) : [{ x: f.cx, y: f.cy }];
      const disc = discAt.get(id);
      if (pts.length === 1) dots.push(disc ? { x: disc.x + R * 0.78, y: disc.y + R * 0.78 } : { x: pts[0].x + Math.min(f.rx, 1.2 * u) * 0.3, y: pts[0].y + Math.min(f.ry, 1.2 * u) * 0.3 });
      else dots.push(...pts);
    }
    return { discs, names, dots };
  }, [model, spots, claimed, planted, pins, zf, R, nameSize, w, d, u]);

  const interactive = !!onItem;
  const grouped = interactive || !!onLand;
  const hitM = 44 / ((px / w) * zq);

  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      e.stopPropagation();
      onItem?.(id);
    }
  };

  const env = { season, ink, w, d };
  const feetOf = (it: Item) => model.byId.get(it.id)!;

  return (
    <svg
      ref={setRef}
      className={["wr-map", className].filter(Boolean).join(" ")}
      viewBox={`0 0 ${w} ${d}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ aspectRatio: `${w} / ${d}` }}
      role={grouped ? "group" : "img"}
      aria-label={label}
      data-ink={ink ? "true" : undefined}
      data-season={season}
      onClick={onLand ? (e) => onLand(clientToLand(e.currentTarget, e.clientX, e.clientY)) : undefined}
    >
      <Ground {...env} />
      {model.paths.length > 0 && <Paths gate={gate} targets={model.paths} w={w} d={d} ink={ink} />}
      {!ink && claimed && <GlowLayer feet={model.feet} claimed={claimed} u={u} />}
      <g className="wr-layer-areas">
        {model.plantAreas.map((it) => (
          <PlantMarks key={it.id} item={it} years={years} {...env} />
        ))}
        {model.ground.map((it) =>
          it.role === "pond" ? <Pond key={it.id} item={it} foot={feetOf(it)} {...env} /> : <Garden key={it.id} item={it} foot={feetOf(it)} {...env} />,
        )}
      </g>
      <g className="wr-layer-rows">
        {model.rows.map((it) => (
          <PlantMarks key={it.id} item={it} years={years} {...env} />
        ))}
      </g>
      <g className="wr-layer-plants">
        {model.singles.map((it) => (
          <PlantMarks key={it.id} item={it} years={years} {...env} />
        ))}
      </g>
      <g className="wr-layer-places">
        {model.symbols.map((it) => (
          <PlaceSymbol key={it.id} item={it} foot={feetOf(it)} {...env} />
        ))}
      </g>
      <Gate gate={gate} w={w} d={d} ink={ink} />
      {claimed && <RingLayer feet={model.feet} claimed={claimed} u={u} ink={ink} />}
      {planted && planted.length > 0 && <PlantedLayer dots={overlay.dots} r={0.62 * u} u={u} />}
      {highlight && highlight.length > 0 && <HighlightLayer feet={model.feet} ids={highlight} u={u} ink={ink} />}
      {overlay.discs.length > 0 && <SpotsLayer discs={overlay.discs} r={R} font={font} u={u} ink={ink} />}
      {overlay.names.length > 0 && <NamesLayer names={overlay.names} size={nameSize} ink={ink} />}
      {pins && pins.length > 0 && <PinsLayer pins={pins} s={u / zf} size={nameSize} w={w} />}
      {interactive && (
        <g className="wr-layer-hits">
          {model.order.map((it) => {
            const f = model.byId.get(it.id)!;
            const need = Math.max(0, hitM / 2 - Math.min(f.rx, f.ry));
            return (
              <g
                key={it.id}
                className="wr-hit"
                role="button"
                tabIndex={0}
                aria-label={itemAria(it, {
                  spot: spots?.[it.id],
                  claim: claimed?.[it.id],
                  planted: planted?.includes(it.id),
                  unclaimed: claimed !== undefined && !claimed[it.id],
                })}
                onClick={(e) => {
                  e.stopPropagation();
                  onItem?.(it.id);
                }}
                onKeyDown={(e) => onKey(e, it.id)}
              >
                <FootShape foot={f} pad={need} fill="transparent" stroke="none" pointerEvents="all" />
                <g className="wr-ring" fill="none" strokeLinejoin="round">
                  <FootShape foot={f} pad={need + 0.6 * u} stroke="#ffffff" strokeWidth={n(1.5 * u)} />
                  <FootShape foot={f} pad={need + 0.6 * u} stroke="#1F4A4A" strokeWidth={n(0.7 * u)} strokeDasharray={`${n(1.4 * u)} ${n(0.8 * u)}`} />
                </g>
              </g>
            );
          })}
        </g>
      )}
      {children && <g className="wr-map-children">{children}</g>}
    </svg>
  );
});

const n = (v: number) => Math.round(v * 100) / 100;

export default LandMap;

/** @jsxRuntime automatic @jsxImportSource react */
/*
 * LandMap: the watercolor planting plan, seen from above. Everything is
 * positioned in meters (the viewBox is the land), so the same code draws a
 * backyard and a hectare. Marks are plain shapes with no filters, every item
 * is its own memoized layer, and the overlays (numbers, names, rings, pins)
 * are separate layers on top, so a tap or a drag redraws as little as it can.
 */

import { forwardRef, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { namingKind } from "@shared/wedding/terms";
import { itemName, landCorners, plantPoints } from "@shared/wedding/geometry";
import { layerOf } from "@shared/wedding/land";
import { ROLE_KIND, isLine, type Item, type Layer, type Plan, type Point, type Season, type Years } from "@shared/wedding/types";
import { Callout, DuskLayer, DuskShadows, fitNote, PrintFurniture, SkipLink, SkipShown, type SkipBox, wrapWords, type DuskSpots, pinOnLeft, GlowLayer, HighlightLayer, NamesLayer, PinsLayer, PlantedLayer, RingLayer, SpotsLayer, FootShape, type Disc, type Name, type Pin } from "./overlays";
import { arrowSteps, type Steps } from "./arrows";
import { clip, footOf, itemAria, larger, midOfLine, offsetLine, placeLabels, smoothPath, softPoints, bearing, footSize, grownPoint, hedgeRuns, pickAt, potLand, planSpots, scaleBar, footInWindow, type Box, type ClaimInfo, type Foot, type LabelRequest } from "./model";
import { Garden, Gate, Paths, PlaceSymbol, Pond, ZonePatch } from "./places";
import { HealingWhole, ShapeClip, ShapedPatch, ShapedPond } from "./shapes";
import { Boundary } from "./boundary";
import { GrovePatch } from "./grove";
import { inGrove } from "@shared/wedding/grove";
import { LineMarks } from "./lines";
import { Ground, HedgeBand, PlantMarks, type GroundPic } from "./plants";
import { GroundContext, MapViewContext, clientToLand, zoomStep } from "./view";
import { pressMemory, resolveTap, type PressMemory } from "./press";
import { useArt } from "./sprites";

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
  /** a thing tapped; `at` is the land point the finger went down on, when a finger or mouse did (not the keyboard) */
  onItem?: (id: string, at?: Point) => void;
  /** a tap on bare land, in meters */
  onLand?: (point: Point) => void;
  /** the accessible description of this map */
  label?: string;
  className?: string;
  /** the ground picture under the map (from useWedding().ground). Shown only when plan.land.image is set. */
  ground?: string | null;
  /** write each plant's short label beside it */
  showLabels?: boolean;
  /** plants of these layers are not drawn, cannot be tapped and get no label. A way of looking only: the plan is not changed. */
  hideLayers?: Layer[];
  /** drawn last, in meters (an editor's drag handles) */
  /** the light the land is seen in: plain day, or the dusk of the evening before (lanterns, fireflies). Day when left out. */
  mood?: "day" | "dusk";
  /** show only the land around one point (a tree's own page): the map is cut to a square of this radius, in meters */
  focus?: { at: Point; radiusM: number };
  /** draw the gate (true when left out). A small picture made from a design's outline alone does not know where the gate is. */
  showGate?: boolean;
  /**
   * A tap on a plant, a place, a spot or a pin shows a small card with its name. On by default on every map that is
   * not an editing tool (a map given `onLand` or `children`, its drag handles, is taken to be one). Pass true or false to say otherwise.
   */
  callout?: boolean | "pins";
  /**
   * A button inside the name card of an item, for a map where a tap used to go straight to another page (a gift, a tree's
   * page). The tap opens the card and it stays; the button goes. Return null for an item that has nowhere to go.
   */
  calloutAction?: (id: string) => { label: string; run: () => void } | null;
  /**
   * How stake numbers are shown. "auto": small quiet dots when the whole land is on a small screen (your own spots and
   * the highlighted one stay full discs), discs wherever they fit otherwise. "dots" and "discs" force one or the other.
   */
  spotStyle?: "auto" | "dots" | "discs" | "faint";
  /** painted on the ground, under everything that stands on the land (a clearing's meadow, say) */
  under?: ReactNode;
  /* lane LOC */
  /** show only this part of the land, in meters (a person's own spots and the gate): the map opens closed in on it */
  box?: { x: number; y: number; w: number; h: number };
  /** drawn over the numbers and names and under the tap targets, in meters (the gate's name, a person's own spots, their dot) */
  over?: ReactNode;
  /** on paper, what the numbers keep clear of, in meters: what `over` draws (the gate and its name), lane 4, CP-F12 */
  keepOff?: Box[];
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
  zones: Item[];
  lines: Item[];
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
  const zones: Item[] = [];
  const lines: Item[] = [];
  for (const it of items) {
    const f = footOf(it, years, w, d);
    if (!f) continue;
    feet.push(f);
    byId.set(it.id, f);
    itemById.set(it.id, it);
    if (isLine(it.role)) lines.push(it);
    else if (it.role === "zone") zones.push(it);
    else if (ROLE_KIND[it.role] === "plant") {
      if (it.row) rows.push(it);
      else if (it.area) plantAreas.push(it);
      else singles.push(it);
    } else if (it.role === "pond" || it.role === "garden" || it.role === "healing" || (it.role === "greywater" && it.outline)) ground.push(it);
    else symbols.push(it);
  }
  // large crowns first, so small plants stay visible on top of them
  singles.sort((a, b) => (byId.get(b.id)?.crown ?? 0) - (byId.get(a.id)?.crown ?? 0));
  // the trees of a living fence stand up out of its hedge, so the shrub rows are drawn first
  rows.sort((a, b) => Number(a.role === "fence-tree") - Number(b.role === "fence-tree"));
  // paths first, then swales, then creeks on top
  lines.sort((a, b) => LINE_ORDER.indexOf(a.role) - LINE_ORDER.indexOf(b.role));
  const order = [...zones, ...lines, ...plantAreas, ...ground, ...rows, ...singles, ...symbols];
  const paths: Model["paths"] = [];
  for (const role of ["mound", "house"] as const) {
    const it = items.find((i) => i.role === role);
    const f = it && byId.get(it.id);
    if (f) paths.push({ x: f.cx, y: f.cy, stop: Math.max(f.rx, f.ry) + 0.9 * u });
  }
  return { feet, byId, itemById, plantAreas, ground, rows, singles, symbols, zones, lines, order, paths };
}

/** An oval of soft points for a thing that should be drawn as a shape but has none of its own yet (a healing whole sent with only a size). */
function ovalRing(f: Foot): Point[] {
  return Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return { x: f.cx + Math.cos(a) * f.rx, y: f.cy + Math.sin(a) * f.ry };
  });
}

/** A pond is drawn with reeds and moss past its water: this much wider than its own size. */
const POND_EDGE = 1.18;
const LINE_ORDER: string[] = ["path", "swale", "creek"];
/** What a printed map writes on itself, so the way in and the grove can be found with the sheet in hand. */
export const PRINT_NAMES = { gate: "The gate", grove: "The family grove" } as const;

/** A signature of everything that decides where things stand, so the model is rebuilt only when it must be. */
function signature(items: Item[], years: Years, w: number, d: number): string {
  let s = `${years}|${w}x${d}`;
  for (const i of items) {
    s += `|${i.id}:${i.role}:${i.plantId ?? ""}:${i.custom?.crownM ?? ""}:${i.qty}:${i.at?.x},${i.at?.y}:${i.row?.x},${i.row?.y}:${i.area?.w},${i.area?.h}:${i.layer ?? ""}:${i.when}:${i.label}:${i.style ?? ""}:${i.look ?? ""}:${i.size ?? ""}`;
    if (i.path) for (const p of i.path) s += `;${p.x},${p.y}`;
    if (i.outline) for (const p of i.outline) s += `~${p.x},${p.y}`;
  }
  return s;
}

/* ---------------- the map ---------------- */

const LandMap = forwardRef<SVGSVGElement, LandMapProps>(function LandMap(props, ref) {
  const { plan, season, years, ink = false, onItem, onLand, label = "Map of the land, seen from above", className, children, showLabels = false, hideLayers, mood = "day", spotStyle = "auto" } = props;
  const shared = useContext(GroundContext);
  const ground = props.ground !== undefined ? props.ground : shared;
  const spots = useStable(props.spots, sameSpots);
  const claimed = useStable(props.claimed, sameClaims);
  const planted = useStable(props.planted, sameList);
  const highlight = useStable(props.highlight, sameList);
  const pins = useStable(props.pins, samePins);

  const { widthM: w, depthM: d, gate } = plan.land;
  const L = larger(w, d);
  const u = L / 100;
  const { zoom: frameZoom } = useContext(MapViewContext);
  // a map shown closed in on a box (lane LOC) sizes its numbers and tap targets as if zoomed that far
  const zoom = frameZoom * (props.box && props.box.w > 0 ? Math.max(1, w / props.box.w) : 1);
  const zq = zoomStep(zoom);
  const zf = Math.sqrt(zq);

  // how big the map is on screen, so tap targets can be 44 px whatever the land size
  const inner = useRef<SVGSVGElement | null>(null);
  // A tap is read where the finger (or the mouse) went down on the map, not where the browser puts its click: a touch
  // screen may move that click toward a nearby thing (press.ts). The memory takes the map's pointer events
  const press = useRef<PressMemory<Point> | null>(null);
  if (!press.current) press.current = pressMemory<Point>();
  // A press is heard going down on the map, and its end wherever it goes: the frame takes the pointer while it pans
  // (pointer capture), and then the end never passes through the map. Unheard, the finger would stay "down" and the next
  // tap be taken for a second finger
  useEffect(() => {
    const m = press.current!;
    const up = (e: PointerEvent) => m.up(e);
    const cancel = (e: PointerEvent) => m.cancel(e);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, []);
  const [px, setPx] = useState(390);
  // its drawn width over its height, once measured: a map held to a height (the day's map on a phone) shows more land
  // beside its box than the box itself (lane 4, the read of PR 101)
  const [aspect, setAspect] = useState<number | null>(null);
  // true once the map has really been measured on a screen (never on a page rendered to a string)
  const [seen, setSeen] = useState(false);
  // the thing whose name card is open, and the one thing that holds the map's place in the tab order
  const [open, setOpen] = useState<{ kind: "item" | "pin"; id: string } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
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
      if (width > 0) {
        setPx(Math.round(width / 20) * 20 || 20);
        setSeen(true);
        if (el.clientHeight > 0) setAspect(Math.round((width / el.clientHeight) * 100) / 100);
      }
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hideKey = hideLayers && hideLayers.length ? [...hideLayers].sort().join(",") : "";
  const shownItems = useMemo(() => {
    if (!hideKey) return plan.items;
    const hidden = new Set(hideKey.split(",").map(Number));
    return plan.items.filter((i) => {
      if (ROLE_KIND[i.role] !== "plant") return true;
      const l = layerOf(i);
      return !(l && hidden.has(l));
    });
  }, [plan.items, hideKey]);
  const sig = signature(shownItems, years, w, d);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => buildModel(shownItems, years, w, d), [sig]);

  // (by what it holds, so a list made anew on each draw does not place the numbers again)
  const keepOffKey = JSON.stringify(props.keepOff ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keepOff = useMemo(() => props.keepOff ?? [], [keepOffKey]);

  /* overlays: stake numbers, names, planted dots */
  // (a pond's reeds and moss reach a little past its water: names keep clear of them too)
  // on paper a number can be a little smaller than on a screen, and the drawing under it shows more
  const R = (L * (ink ? 0.018 : 0.021)) / zf;
  const font = (L * (ink ? 0.0225 : 0.026)) / zf;
  const nameSize = (L * 0.034) / zf;
  // the names a printed map carries of its own (the gate, the family grove): a little smaller than a person's name
  const printSize = nameSize * 0.86;
  const overlay = useMemo(() => {
    // your own spots and the one being pointed at come first: they are always full numbered discs
    const firsts = new Set<string>(highlight ?? []);
    for (const [id, c] of Object.entries(claimed ?? {})) if (c.mine) firsts.add(id);
    const wanted = model.feet.filter((f) => spots && spots[f.id] !== undefined).map((f) => ({ id: f.id, x: f.first.x, y: f.first.y, first: firsts.has(f.id) }));
    // a whole land on a phone is quiet: dots, and a tap for the name. Zoomed in or on a wide screen, discs wherever they fit. Print moves a number aside on a leader line.
    // ("faint": the same dots, drawn as small plain points, for a map where only some other mark should be read)
    const quiet = !ink && (spotStyle === "dots" || spotStyle === "faint" || (spotStyle === "auto" && seen && px * zq < 560));
    const placed = planSpots(wanted, R, ink ? "print" : quiet ? "quiet" : "fit", { w, d }, keepOff);
    // zoomed in, a disc is never larger than the thing it marks, though never too small to read (about 11 px across its radius)
    const capOf = (id: string) => {
      const f = model.byId.get(id);
      return zq > 1 && f ? Math.max(Math.min(f.rx, f.ry), 11 / ((px / w) * zq)) : undefined;
    };
    const discs: Disc[] = wanted.map((sp) => {
      const at = placed.get(sp.id)!;
      return { id: sp.id, n: spots![sp.id], x: at.x, y: at.y, dashed: claimed !== undefined && !claimed[sp.id], dot: at.as === "dot", from: at.from, first: sp.first, cap: capOf(sp.id) };
    });
    const full = discs.filter((sp) => !sp.dot);
    const reqs = Object.entries(claimed ?? {})
      .filter(([id, c]) => c.label && model.byId.has(id) && (!quiet || firsts.has(id)))
      .map(([id, c]) => {
        const f = model.byId.get(id)!;
        const at = placed.get(id);
        const disc = at && at.as === "disc" ? at : undefined;
        const x = disc?.x ?? f.first.x;
        const y = disc?.y ?? f.first.y;
        const single = f.shape === "circle" || f.shape === "ellipse";
        const around = single ? Math.max(f.rx, f.ry) : f.crown / 2;
        return { id, text: c.label as string, x: single ? f.cx : x, y: single ? f.cy : y, clear: Math.max(around, disc ? R : 0) };
      });
    // pin labels and stake discs are in the way of names, so names move aside
    const pinBoxes = (pins ?? []).flatMap((p) => {
      const s = u / zf;
      const wide = Math.min(p.label?.length ?? 0, 20) * nameSize * 0.4;
      const left = pinOnLeft(p, s, nameSize, w);
      const tip = { x0: p.at.x - 2 * s, y0: p.at.y - 6 * s, x1: p.at.x + 2 * s, y1: p.at.y };
      if (!p.label) return [tip];
      const x0 = left ? p.at.x - 2.2 * s - wide : p.at.x + 2.2 * s;
      return [tip, { x0, y0: p.at.y - 3.6 * s - nameSize * 0.8, x1: x0 + wide, y1: p.at.y - 3.6 * s + nameSize * 0.25 }];
    });
    // a name is written only where it covers no disc, no pin and no other name; the rest wait for a tap or a closer look
    const spotsAt = placeLabels(
      [...reqs].sort((x, y) => Number(firsts.has(y.id)) - Number(firsts.has(x.id))),
      nameSize,
      [...full.map((sp) => ({ x0: sp.x - R, y0: sp.y - R, x1: sp.x + R, y1: sp.y + R })), ...pinBoxes],
      { w, d },
      { drop: true },
    );
    const names: Name[] = reqs.filter((r) => spotsAt.has(r.id)).map((r) => ({ id: r.id, text: r.text, spot: spotsAt.get(r.id)!, mine: !!claimed?.[r.id]?.mine }));
    // everything already written on the map, so plant and place labels keep clear of it
    const blocks: Box[] = [
      ...full.map((sp) => ({ x0: sp.x - R, y0: sp.y - R, x1: sp.x + R, y1: sp.y + R })),
      ...pinBoxes,
      ...names.map((nm) => {
        const wide = Math.min(nm.text.length, 24) * nameSize * 0.4;
        const x0 = nm.spot.anchor === "middle" ? nm.spot.x - wide / 2 : nm.spot.anchor === "start" ? nm.spot.x : nm.spot.x - wide;
        return { x0, y0: nm.spot.y - nameSize * 0.85, x1: x0 + wide, y1: nm.spot.y + nameSize * 0.3 };
      }),
    ];
    const discAt = new Map(full.map((sp) => [sp.id, sp]));
    const dots: Point[] = [];
    for (const id of planted ?? []) {
      const it = model.itemById.get(id);
      const f = model.byId.get(id);
      if (!it || !f) continue;
      const pts = ROLE_KIND[it.role] === "plant" && (it.row || it.area) ? plantPoints(it).map((q) => grownPoint(it, q)) : [{ x: f.cx, y: f.cy }];
      const disc = discAt.get(id);
      if (pts.length === 1) dots.push(disc ? { x: disc.x + R * 0.78, y: disc.y + R * 0.78 } : { x: pts[0].x + Math.min(f.rx, 1.2 * u) * 0.3, y: pts[0].y + Math.min(f.ry, 1.2 * u) * 0.3 });
      else dots.push(...pts);
    }
    return { discs, names, dots, blocks };
  }, [model, spots, claimed, planted, pins, zf, R, nameSize, w, d, u, highlight, ink, spotStyle, seen, px, zq, keepOffKey]);

  /* the short name of each plant and place, set beside it where there is room */
  // never smaller than about 9.5 px on the glass, however small the map is on the screen
  const labelSize = Math.max(nameSize * 0.56, 12.5 / ((px / w) * zq));
  // a whole land on a phone names only its places; its plants are named from the first step closer
  const small = seen && px < 560;
  const labels = useMemo(() => {
    if (!showLabels) return null;
    const reqs: (LabelRequest & { lines: string[] })[] = [];
    const seen = new Set<string>();
    const add = (it: Item) => {
      const f = model.byId.get(it.id);
      if (!f || seen.has(it.id)) return;
      seen.add(it.id);
      const say = it.label.trim();
      // what the person called it always wins; a long name wraps to a second line before it is ever cut
      const raw = say || itemName(it, namingKind(plan));
      const full = raw.charAt(0).toUpperCase() + raw.slice(1);
      const lines = full.length > 20 ? wrapWords(full, Math.max(13, Math.min(22, Math.ceil(full.length / 2) + 2)), 2) : [full];
      const text = lines.reduce((x, y) => (y.length > x.length ? y : x), "");
      if (isLine(it.role) && it.path && it.path.length >= 2) {
        const m = midOfLine(it.path);
        reqs.push({ id: it.id, text, lines, rows: lines.length, x: m.x, y: m.y, clear: 1.2 * u });
      } else {
        const single = f.shape === "circle" || f.shape === "ellipse";
        reqs.push({ id: it.id, text, lines, rows: lines.length, x: f.cx, y: f.cy, clear: (single ? Math.max(f.rx, f.ry) : f.ry) * (it.role === "pond" ? POND_EDGE : 1) });
      }
    };
    // who is named first, and so wins the room: places and water, the family tree and the great trees, areas and lines.
    // The rest of the plants are named as the person zooms in: the larger crowns first, the rows and patches last.
    const great = (it: Item) => it.role === "family-tree" || it.role === "great-tree" || it.role === "child-tree" || (model.byId.get(it.id)?.crown ?? 0) >= 7 * u;
    const places = [...model.symbols, ...model.ground, ...model.zones];
    const first = small && zq < 1.5 ? [...places, ...model.lines] : [...places, ...model.singles.filter(great), ...model.lines];
    const second = [...model.singles.filter((it) => !great(it) && (model.byId.get(it.id)?.crown ?? 0) >= 2.4 * u), ...model.plantAreas];
    const third = [...model.singles, ...model.rows];
    first.forEach(add);
    if (zq >= 1.5 || (!small && model.order.length <= 40)) second.forEach(add);
    if (zq >= 3 || (!small && model.order.length <= 24)) third.forEach(add);
    // no name lies over another place: the pond with its reedy edge, a home, a garden
    const taken: Box[] = places.flatMap((it) => {
      const f = model.byId.get(it.id);
      if (!f) return [];
      const k = it.role === "pond" ? POND_EDGE : 1;
      return [{ id: it.id, x0: f.cx - f.rx * k, y0: f.cy - f.ry * k, x1: f.cx + f.rx * k, y1: f.cy + f.ry * k }];
    });
    // a name is written only where it covers nothing already written: one that would lie over a name that came before it is left out
    const at = placeLabels(reqs, labelSize, [...overlay.blocks, ...taken], { w, d }, { drop: true });
    return reqs.filter((r) => at.has(r.id)).map((r): Name => ({ id: r.id, text: r.lines[0], lines: r.lines, spot: at.get(r.id)!, mine: false }));
  }, [showLabels, model, overlay.blocks, labelSize, w, d, u, plan.kind, zq, small]);

  // the picture under the map, only when there is both an address and a picture on the plan
  const img = plan.land.image;
  const pic = useMemo<GroundPic | undefined>(
    () => (ground && img ? { src: ground, x: img.at.x, y: img.at.y, w: img.pxW * img.mPerPx, h: img.pxH * img.mPerPx, opacity: img.fade } : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ground, img?.at.x, img?.at.y, img?.pxW, img?.pxH, img?.mPerPx, img?.fade],
  );
  const corners = plan.land.boundary && plan.land.boundary.length >= 3 ? landCorners(plan.land) : null;

  // the evening before: where the lanterns hang, where the water and the groves are
  const dusk = mood === "dusk" && !ink;
  const duskSpots = useMemo<DuskSpots | null>(() => {
    if (!dusk) return null;
    const lit = new Set(["house", "mound", "gazebo", "bath", "sleep-shelter", "building"]);
    const out: DuskSpots = { lanterns: [{ x: gate.x, y: gate.y, r: 4 * u }], ponds: [], groves: [], hedges: [], greats: [] };
    for (const f of model.feet) {
      const it = model.itemById.get(f.id);
      if (!it) continue;
      if (lit.has(it.role)) out.lanterns.push({ x: f.cx, y: f.cy, r: Math.max(f.rx, f.ry) + (it.role === "house" || it.role === "mound" ? 6 : 3.5) * u });
      else if (it.role === "pond") out.ponds.push(f);
      else if (f.kind === "plant" && f.shape === "box") out.groves.push(f);
      else if (f.kind === "plant" && f.shape === "capsule") out.hedges!.push(f);
      else if (f.kind === "plant" && (it.role === "family-tree" || it.role === "great-tree" || f.rx >= 3.5 * u)) out.greats!.push(f);
    }
    return out;
  }, [dusk, model, gate.x, gate.y, u]);
  // a tap shows a name card on every map that is not an editing tool, and still reaches onItem when there is one
  // (a map that takes taps on bare land, or carries an editor's handles, is a tool: there a tap must keep meaning what the tool says)
  const calloutOn = !ink && !!(props.callout ?? (!children && !onLand));
  // "pins": only the pins open a card (an editing map, where a tap on an item keeps meaning what the tool says)
  const itemCards = calloutOn && props.callout !== "pins";
  const interactive = !!onItem || calloutOn;
  const grouped = interactive || !!onLand;
  const hitM = 44 / ((px / w) * zq);
  // the largest tap targets are laid down first, so the smallest end up on top
  const hitOrder = useMemo(() => [...model.order].sort((x, y) => footSize(model.byId.get(y.id)!) - footSize(model.byId.get(x.id)!)), [model]);
  // pins take part in the arrow keys too, as small things at their own place
  // a map drawn as a window on the land (zoomed to the walk, or around one spot) keeps the keyboard to what it shows: a thing
  // with no part inside the window takes no Tab and no arrow key, so focus never lands on nothing visible (lane 4, CP-F2)
  // (what the map shows: its view box, widened to the map's own shape as the drawing is centered in it)
  const vbX = props.focus ? props.focus.at.x - props.focus.radiusM : props.box?.x;
  const vbY = props.focus ? props.focus.at.y - props.focus.radiusM : props.box?.y;
  const vbW = props.focus ? props.focus.radiusM * 2 : props.box?.w;
  const vbH = props.focus ? props.focus.radiusM * 2 : props.box?.h;
  const wider = aspect && vbW && vbH ? Math.max(0, vbH * aspect - vbW) : 0;
  const taller = aspect && vbW && vbH ? Math.max(0, vbW / aspect - vbH) : 0;
  const winX = vbX === undefined ? undefined : vbX - wider / 2;
  const winY = vbY === undefined ? undefined : vbY - taller / 2;
  const winW = vbW === undefined ? undefined : vbW + wider;
  const winH = vbH === undefined ? undefined : vbH + taller;
  const navFeet = useMemo(() => {
    const all = [...model.feet, ...(calloutOn ? (pins ?? []) : []).map((pn): Foot => ({ id: `pin:${pn.id}`, shape: "circle", cx: pn.at.x, cy: pn.at.y, rx: u, ry: u, angle: 0, first: pn.at, crown: 0, kind: "place" }))];
    if (winX === undefined || winY === undefined || !winW || !winH) return all;
    const win = { x: winX, y: winY, w: winW, h: winH };
    return all.filter((f) => footInWindow(f, win));
  }, [model, pins, calloutOn, u, winX, winY, winW, winH]);
  // the things in the keyboard's order, as the map lists them
  const navOrder = useMemo(() => {
    const on = new Set(navFeet.map((f) => f.id));
    return model.order.filter((o) => on.has(o.id));
  }, [model, navFeet]);
  // where the page starts the keyboard, and where Home and End go: the first and last things whose middle is in sight
  // (a long thing at a slant can reach into the window with its middle far outside it: the read of PR 101's 30 m swale)
  const navEnds = useMemo(() => {
    if (winX === undefined || winY === undefined || !winW || !winH) return navOrder;
    const mid = navOrder.filter((o) => {
      const f = model.byId.get(o.id);
      return !!f && f.cx >= winX && f.cx <= winX + winW && f.cy >= winY && f.cy <= winY + winH;
    });
    return mid.length ? mid : navOrder;
  }, [navOrder, model, winX, winY, winW, winH]);
  // one thing on the map holds its place in the tab order; the arrow keys move from there
  const tabId = focusId && navFeet.some((f) => f.id === focusId) ? focusId : (navEnds[0]?.id ?? null);

  const choose = (id: string, at?: Point) => {
    if (id.startsWith("pin:")) {
      setOpen({ kind: "pin", id: id.slice(4) });
      return;
    }
    if (itemCards) setOpen({ kind: "item", id });
    onItem?.(id, at);
  };
  /**
   * A tap, read where the finger went down (press.ts). What lies under that point decides it: a pin, or a thing (the
   * smallest it is truly on, pickAt), and with no tap target there it is a tap on the land. The element the browser sent
   * the click to does not decide, since a touch screen may have moved the click onto a thing or off one. A click with no
   * press on the map (the keyboard, a screen reader, a script) keeps the element it was sent to, as ever.
   */
  const tap = (e: { clientX: number; clientY: number; timeStamp: number; detail: number }, clicked: string | null) => {
    const svg = inner.current;
    const pt = press.current!.click(e);
    setKeyOpened(false);
    // the land point is the one taken when the finger went down, and what it went down on decides (press.ts)
    const at = pt.land ?? (svg ? clientToLand(svg, pt.x, pt.y) : null);
    const real = e.detail > 0;
    const t = resolveTap(pt.pressed, pt.under ?? null, clicked, real, () => (at ? pickAt(at, model.feet, model.itemById, hitM / 2, u) : null));
    if (t.kind === "pin") return choose(t.id);
    // a finger's or a mouse's tap tells where on the thing it was (a placing tool puts the new thing there); the keyboard's does not
    if (t.kind === "thing") return choose(t.id, real ? (at ?? undefined) : undefined);
    if (open) setOpen(null);
    if (at) onLand?.(at);
  };
  // the card's button, when the map was given one, and whether a key opened the card (then the focus goes to the button)
  const actionBtn = useRef<SVGGElement | null>(null);
  const [keyOpened, setKeyOpened] = useState(false);
  const cardAction = open && open.kind === "item" && itemCards && props.calloutAction ? props.calloutAction(open.id) : null;
  const hasAction = !!cardAction;
  useEffect(() => {
    if (keyOpened && open && hasAction) actionBtn.current?.focus();
  }, [keyOpened, open, hasAction]);
  const focusOn = (id: string | null) => {
    if (!id) return;
    setFocusId(id);
    inner.current?.querySelector<SVGGElement>(`[data-hit="${id.replace(/["\\]/g, "\\$&")}"]`)?.focus();
  };
  // where each arrow goes from each thing, worked out when one is first pressed on what the map holds now (arrows.ts)
  const steps = useRef<{ of: typeof navFeet; steps: Steps } | null>(null);
  const stepTo = (id: string, way: number) => {
    if (steps.current?.of !== navFeet) steps.current = { of: navFeet, steps: arrowSteps(navFeet) };
    const from = steps.current.steps.get(id);
    return from ? from[way] : (navFeet[0]?.id ?? null);
  };
  const ARROWS = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]; // in the order of WAYS
  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      e.stopPropagation();
      setKeyOpened(true);
      choose(id);
    } else if (ARROWS.includes(e.key)) {
      e.preventDefault();
      focusOn(stepTo(id, ARROWS.indexOf(e.key)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      focusOn(e.key === "Home" ? (navEnds[0]?.id ?? null) : (navEnds[navEnds.length - 1]?.id ?? null));
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(null);
    }
  };
  /** Leave the map for whatever comes after it on the page. */
  const [skipShown, setSkipShown] = useState<SkipBox | null>(null);
  const skip = () => {
    const svg = inner.current;
    if (!svg) return;
    const next = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')).find(
      (el) => !svg.contains(el) && !!(svg.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && el.offsetParent !== null,
    );
    next?.focus();
  };

  // the name card: what the thing is called, what it is, its spot and who is bringing it
  const card = useMemo(() => {
    if (!open || !calloutOn) return null;
    // its smaller lines are never under 12 px on the glass, however small the map is on the screen
    const size = Math.max(nameSize * 0.95, 14.8 / ((px / w) * zq));
    if (open.kind === "pin") {
      const pn = (pins ?? []).find((q) => q.id === open.id);
      if (!pn || !pn.label) return null;
      // a pin is a note: its whole text, not only its first words
      return { x: pn.at.x, y: pn.at.y - 3.4 * (u / zf), clear: 3.2 * (u / zf), ...fitNote(pn.label, w, d, size) };
    }
    const it = model.itemById.get(open.id);
    const f = model.byId.get(open.id);
    if (!it || !f) return null;
    const kind = itemName(it, namingKind(plan));
    const say = it.label.trim();
    const title = (say || kind).charAt(0).toUpperCase() + (say || kind).slice(1);
    const more: string[] = [];
    if (spots?.[it.id] !== undefined) more.push(`Spot ${spots[it.id]}`);
    const c = claimed?.[it.id];
    if (c) more.push(c.mine ? "you are bringing it" : c.label ? `brought by ${c.label}` : "chosen");
    // a thing that is part of the land and not open to the circle (the mound, a house) is never "not chosen yet"
    else if (claimed && it.gift?.open !== false) more.push("not chosen yet");
    if (planted?.includes(it.id)) more.push("planted");
    const lines = [...wrapWords(title, 26, 2)];
    const heads = lines.length;
    if (say && say.toLowerCase() !== kind.toLowerCase()) lines.push(...wrapWords(kind, 34, 1));
    if (more.length) lines.push(...wrapWords(more.join(", "), 34, 2));
    const at = isLine(it.role) && it.path && it.path.length >= 2 ? midOfLine(it.path) : { x: f.cx, y: f.cy };
    const single = f.shape === "circle" || f.shape === "ellipse";
    return { x: at.x, y: at.y, clear: isLine(it.role) ? 1.5 * u : single ? Math.max(f.rx, f.ry) : Math.min(f.ry, 4 * u), lines, heads, size };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, calloutOn, model, pins, spots, claimed, planted, nameSize, u, zf, px, w, d, zq, plan.kind]);

  // the painted art, asked for once the map is on a screen; until it arrives the map is drawn in plain shapes
  // dry country grows golden grass and scattered crowns: a savanna more than a meadow
  const dry = plan.land.climate === "arid" || plan.land.climate === "mediterranean";
  const art = useArt(season, ink, px * zq * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1), dry);
  // a row planted along a soft boundary follows its curve
  const softEdge = plan.land.boundarySoft ? plan.land.boundary : undefined;
  const edge = useMemo(() => (softEdge && softEdge.length >= 3 ? softPoints(softEdge) : null), [softEdge]);
  // which way the pole lies and which way the land falls, as turns from the top of the map: an earthship banks its earth to the pole, a swale's mound sits downhill
  const pole = bearing(plan.land.hemisphere === "S" ? "S" : "N", plan.land.upIs);
  const fall = plan.land.slopeFaces ? bearing(plan.land.slopeFaces, plan.land.upIs) : null;
  // the living fence is painted once, as one hedge along the land's edge, whatever the size of the land
  const hedge = useMemo(() => {
    // (a land with no line drawn round it is its own rectangle: the hedge follows that)
    const frame = corners ?? [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
    const fence = model.rows.filter((it) => (it.role === "fence-shrub" || it.role === "fence-tree") && it.at && it.row);
    if (!fence.length) return null;
    const line = corners && plan.land.boundarySoft ? softPoints(corners, 6) : frame.flatMap((q, i) => { const z = frame[(i + 1) % frame.length]; const k = Math.max(4, Math.ceil(Math.hypot(z.x - q.x, z.y - q.y) / (2 * u))); return Array.from({ length: k }, (_, j) => ({ x: q.x + ((z.x - q.x) * j) / k, y: q.y + ((z.y - q.y) * j) / k })); });
    const shrubs = fence.filter((it) => it.role === "fence-shrub").map((it) => model.byId.get(it.id)?.crown ?? 0).sort((x, y) => x - y);
    const trees = fence.map((it) => model.byId.get(it.id)?.crown ?? 0).sort((x, y) => x - y);
    const wide = shrubs.length ? Math.max(shrubs[Math.floor(shrubs.length / 2)] * 0.86, 1.5 * u) : Math.max(trees[Math.floor(trees.length / 2)] * 0.42, 1.5 * u);
    const runs = hedgeRuns(line, fence.map((it) => ({ a: it.at!, b: it.row! })), gate, u, wide * 4, wide * 4.5);
    if (!runs) return null;
    // a fence row the hedge does not reach (one set well inside the land) keeps its own band
    const ring = runs.flat();
    const held = new Set(
      fence
        .filter((it) => {
          let on = 0;
          for (let k = 0; k <= 6; k++) {
            const q = { x: it.at!.x + ((it.row!.x - it.at!.x) * k) / 6, y: it.at!.y + ((it.row!.y - it.at!.y) * k) / 6 };
            if (ring.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < wide + 3.5 * u)) on++;
          }
          return on >= 5;
        })
        .map((it) => it.id),
    );
    return { runs, wide, held };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, corners, plan.land.boundarySoft, gate.x, gate.y, u, w, d]);
  // lane 2: the fence rows that keep their own band, because the hedge along the line does not reach them
  const fenceRows = model.rows.filter((it) => (it.role === "fence-shrub" || it.role === "fence-tree") && it.at && it.row).length;
  const ownBands = model.rows.filter((it) => (it.role === "fence-shrub" || it.role === "fence-tree") && it.at && it.row && !(hedge && hedge.held.has(it.id))).length;
  const env = { season, ink, w, d, art, dry, edge, pole, fall };
  const feetOf = (it: Item) => model.byId.get(it.id)!;
  // a family tree that stands in a family grove is marked by the trodden ground under it
  const inGroves = useMemo(() => {
    const groves = model.zones.filter((z) => z.grove);
    return new Set(groves.length ? model.singles.filter((it) => it.role === "family-tree" && groves.some((g) => inGrove(g, it.at))).map((it) => it.id) : []);
  }, [model]);
  // on paper the gate and the family grove are named on the map itself, in the hand the names are written in:
  // a person walking the land with the sheet must find the way in
  const printNames = useMemo((): Name[] => {
    if (!ink || props.focus || potLand(plan)) return [];
    // (never over a numbered disc, a person's name, or the scale and the north arrow in the corner)
    const taken: Box[] = [...overlay.blocks, { x0: 0, y0: d - 7.2 * u, x1: scaleBar(w) + 11 * u, y1: d }];
    const out: Name[] = [];
    const high = printSize * 1.05;
    const say = (id: string, text: string, x: number, y: number, clear: number) => {
      const wide = text.length * printSize * 0.46 + printSize * 0.3;
      let best: { spot: Name["spot"]; box: Box; cost: number } | null = null;
      // nearest first: under it, over it, to each side, then the corners, then the same a little further out
      for (let k = 0; k < 4 && !(best && best.cost === 0); k++) {
        const far = clear + printSize * 0.25 + k * high * 1.1;
        for (const [ax, ay] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.8, -0.8], [-0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]] as const) {
          const mx = x + ax * (far + (ax ? wide / 2 : 0));
          const base = y + ay * far + (ay > 0 ? high * 0.8 : ay < 0 ? -high * 0.25 : high * 0.3);
          const x0 = Math.max(0.4, Math.min(w - wide - 0.4, mx - wide / 2));
          const box: Box = { x0, y0: base - high * 0.8, x1: x0 + wide, y1: base + high * 0.25 };
          if (box.y0 < 0.3 || box.y1 > d - 0.3) continue;
          const cost = taken.reduce((sum, t) => sum + Math.max(0, Math.min(box.x1, t.x1) - Math.max(box.x0, t.x0)) * Math.max(0, Math.min(box.y1, t.y1) - Math.max(box.y0, t.y0)), 0);
          if (!best || cost < best.cost) best = { spot: { x: x0 + wide / 2, y: base, anchor: "middle" }, box, cost };
          if (cost === 0) break;
        }
      }
      if (!best) return;
      taken.push(best.box);
      out.push({ id, text, lines: [text], spot: best.spot, mine: false });
    };
    // (a map that is handed an overlay of its own, as the pack's is, has its gate named by that overlay)
    if (props.showGate !== false && !props.over) say("print:gate", PRINT_NAMES.gate, gate.x, gate.y, 2.4 * u);
    for (const g of model.zones.filter((z) => z.grove && z.at)) {
      const f = model.byId.get(g.id);
      const own = g.label.trim();
      if (f) say(`print:${g.id}`, own ? own.charAt(0).toUpperCase() + own.slice(1) : PRINT_NAMES.grove, f.cx, f.cy, f.ry * 0.5);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, model, overlay.blocks, gate.x, gate.y, w, d, u, sig, props.showGate, props.focus]);
  // the pot's small land is a paved round: no meadow, no gate, no paths to walk
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const paved = useMemo(() => potLand(plan), [sig, w, d, corners]);
  // nothing is planted along the line yet: the boundary shows the faint shape of the hedge that could be
  const bareEdge = !model.rows.some((it) => it.role === "fence-tree" || it.role === "fence-shrub");

  /** lane 4: a thing with a shape of its own: its ground along the drawn curve, and its usual painting kept inside it */
  const shaped = (it: Item, color: string, node: ReactNode): ReactNode => {
    const ring = feetOf(it).ring;
    if (!ring) return node;
    return (
      <g key={it.id}>
        <ShapedPatch id={it.id} ring={ring} u={u} season={season} ink={ink} later={it.when === "later"} color={color} />
        <ShapeClip id={it.id} ring={ring}>
          {node}
        </ShapeClip>
      </g>
    );
  };

  return (
    <svg
      ref={setRef}
      className={["wr-map", className].filter(Boolean).join(" ")}
      viewBox={props.focus ? `${n(props.focus.at.x - props.focus.radiusM)} ${n(props.focus.at.y - props.focus.radiusM)} ${n(props.focus.radiusM * 2)} ${n(props.focus.radiusM * 2)}` : props.box ? `${n(props.box.x)} ${n(props.box.y)} ${n(props.box.w)} ${n(props.box.h)}` : `0 0 ${w} ${d}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ aspectRatio: props.focus ? "1 / 1" : props.box ? `${n(props.box.w)} / ${n(props.box.h)}` : `${w} / ${d}` }}
      // a picture with no words of its own (a small one inside a card or a button that is itself named) is kept from a screen reader: never an unnamed image
      role={grouped ? "group" : label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={!grouped && !label ? true : undefined}
      data-ink={ink ? "true" : undefined}
      data-season={season}
      data-mood={dusk ? "dusk" : undefined}
      onPointerDownCapture={(e) => {
        const g = e.target instanceof Element ? e.target.closest("[data-hit]") : null;
        press.current!.down(e, clientToLand(e.currentTarget, e.clientX, e.clientY), g ? g.getAttribute("data-hit") : null);
      }}
      onClick={
        onLand || calloutOn
          ? (e) => tap(e, null)
          : undefined
      }
    >
      {interactive && <SkipLink size={nameSize} onSkip={skip} onShown={setSkipShown} origin={props.focus ? { x: props.focus.at.x - props.focus.radiusM, y: props.focus.at.y - props.focus.radiusM } : props.box ? { x: props.box.x, y: props.box.y } : undefined} />}
      <Ground {...env} pic={pic} fade={!corners} paved={paved} />
      {props.under ? <g className="wr-map-under">{props.under}</g> : null}
      {dusk && <DuskShadows feet={model.feet} u={u} />}
      {corners && <Boundary corners={corners} w={w} d={d} ink={ink} soft={!!plan.land.boundarySoft} suggest={bareEdge} />}
      {model.zones.length > 0 && (
        <g className="wr-layer-zones">
          {model.zones.map((it) => shaped(it, "#A8C18A", it.grove ? <GrovePatch key={it.id} item={it} foot={feetOf(it)} {...env} /> : <ZonePatch key={it.id} item={it} foot={feetOf(it)} {...env} />))}
        </g>
      )}
      {model.lines.length > 0 && (
        <g className="wr-layer-lines">
          {model.lines.map((it) => (
            <LineMarks key={it.id} item={it} {...env} />
          ))}
        </g>
      )}
      {model.paths.length > 0 && !paved && <Paths gate={gate} targets={model.paths} w={w} d={d} ink={ink} />}
      {!ink && claimed && <GlowLayer feet={model.feet} claimed={claimed} u={u} />}
      <g className="wr-layer-areas">
        {model.plantAreas.map((it) => shaped(it, "#8DB36B", <PlantMarks key={it.id} item={it} years={years} {...env} ringed={!!hedge && hedge.held.has(it.id)} />))}
        {model.ground.map((it) => {
          const f = feetOf(it);
          // lane 4: water drawn in a shape of its own keeps its living edge along the drawn line; a healing whole is always one
          if ((it.role === "pond" || it.role === "greywater") && f.ring) return <ShapedPond key={it.id} id={it.id} ring={f.ring} u={u} season={season} ink={ink} later={it.when === "later"} art={art} />;
          if (it.role === "healing") return <HealingWhole key={it.id} id={it.id} ring={f.ring ?? ovalRing(f)} u={u} season={season} ink={ink} later={it.when === "later"} />;
          return it.role === "pond" ? <Pond key={it.id} item={it} foot={f} {...env} /> : shaped(it, "#8DB36B", <Garden key={it.id} item={it} foot={f} years={years} {...env} />);
        })}
      </g>
      {hedge && <HedgeBand runs={hedge.runs} wide={hedge.wide} season={season} ink={ink} u={u} />}
      {/* lane 2: how many fence rows the one hedge does not reach and so keep a band of their own (a stray hedge when it is not 0), for the checks */}
      <g className="wr-layer-rows" data-wr-fence-rows={fenceRows} data-wr-own-bands={ownBands}>
        {model.rows.map((it) => (
          <PlantMarks key={it.id} item={it} years={years} {...env} ringed={!!hedge && hedge.held.has(it.id)} />
        ))}
      </g>
      <g className="wr-layer-plants">
        {model.singles.map((it) => (
          <PlantMarks key={it.id} item={it} years={years} {...env} ringed={!!hedge && hedge.held.has(it.id)} trodden={inGroves.has(it.id)} />
        ))}
      </g>
      <g className="wr-layer-places">
        {model.symbols.map((it) => (
          <PlaceSymbol key={it.id} item={it} foot={feetOf(it)} {...env} />
        ))}
      </g>
      {props.showGate !== false && !paved && <Gate gate={gate} w={w} d={d} ink={ink} art={art} />}
      {dusk && duskSpots && <DuskLayer w={w} d={d} u={u} spots={duskSpots} />}
      {claimed && <RingLayer feet={model.feet} claimed={claimed} u={u} ink={ink} />}
      {planted && planted.length > 0 && <PlantedLayer dots={overlay.dots} r={0.62 * u} u={u} />}
      {highlight && highlight.length > 0 && <HighlightLayer feet={model.feet} ids={highlight} u={u} ink={ink} ringed={model.singles.filter((it) => it.role === "family-tree").map((it) => it.id)} />}
      {labels && labels.length > 0 && <NamesLayer names={labels} size={labelSize} ink={ink} />}
      {overlay.discs.length > 0 && <SpotsLayer discs={overlay.discs} r={R} font={font} u={u} ink={ink} dotR={Math.max(R * 0.3, 3 / ((px / w) * zq))} faint={spotStyle === "faint" && !ink ? 3 / ((px / w) * zq) : undefined} />}
      {overlay.names.length > 0 && <NamesLayer names={overlay.names} size={nameSize} ink={ink} />}
      {pins && pins.length > 0 && <PinsLayer pins={pins} s={u / zf} size={nameSize} w={w} />}
      {props.over ? (
        <g className="wr-layer-over" pointerEvents="none">
          {props.over}
        </g>
      ) : null}
      {printNames.length > 0 && <NamesLayer names={printNames} size={printSize} ink />}
      {ink && <PrintFurniture w={w} d={d} u={u} bar={scaleBar(w)} north={bearing("N", plan.land.upIs)} />}
      {interactive && (
        <g className="wr-layer-hits">
          {hitOrder.map((it) => {
            const f = model.byId.get(it.id)!;
            const need = Math.max(0, hitM / 2 - Math.min(f.rx, f.ry));
            return (
              <g
                key={it.id}
                className="wr-hit"
                role="button"
                data-hit={it.id}
                tabIndex={it.id === tabId ? 0 : -1}
                onFocus={() => setFocusId(it.id)}
                aria-label={itemAria(it, {
                  spot: spots?.[it.id],
                  claim: claimed?.[it.id],
                  planted: planted?.includes(it.id),
                  unclaimed: claimed !== undefined && !claimed[it.id],
                  kind: namingKind(plan),
                })}
                onClick={(e) => {
                  e.stopPropagation();
                  // the finger means the smallest thing it is truly on, not whichever target happens to lie on top, nor the
                  // one the browser moved the click to: it is read where the finger went down
                  tap(e, it.id);
                }}
                onKeyDown={(e) => onKey(e, it.id)}
              >
                {isLine(it.role) && it.path && it.path.length >= 2 ? (
                  <>
                    {/* a wide see-through line so a finger can find it, and a ring on each side of it */}
                    <path className="wr-hit-line" d={smoothPath(it.path)} fill="none" stroke="transparent" strokeWidth={n(Math.max(hitM, 3 * u))} strokeLinecap="round" strokeLinejoin="round" pointerEvents="stroke" />
                    <g className="wr-ring" fill="none" strokeLinejoin="round" strokeLinecap="round">
                      {[-1, 1].map((side) => (
                        <g key={side}>
                          <path d={smoothPath(offsetLine(it.path!, side * 2 * u))} stroke="#ffffff" strokeWidth={n(1.5 * u)} />
                          <path d={smoothPath(offsetLine(it.path!, side * 2 * u))} stroke="#1F4A4A" strokeWidth={n(0.7 * u)} strokeDasharray={`${n(1.4 * u)} ${n(0.8 * u)}`} />
                        </g>
                      ))}
                    </g>
                  </>
                ) : (
                  <>
                    <FootShape foot={f} pad={need} fill="transparent" stroke="none" pointerEvents="all" />
                    <g className="wr-ring" fill="none" strokeLinejoin="round">
                      <FootShape foot={f} pad={need + 0.6 * u} stroke="#ffffff" strokeWidth={n(1.5 * u)} />
                      <FootShape foot={f} pad={need + 0.6 * u} stroke="#1F4A4A" strokeWidth={n(0.7 * u)} strokeDasharray={`${n(1.4 * u)} ${n(0.8 * u)}`} />
                    </g>
                  </>
                )}
              </g>
            );
          })}
          {calloutOn &&
            (pins ?? []).map((pn) => (
              <g
                key={`pin:${pn.id}`}
                className="wr-hit"
                role="button"
                data-hit={`pin:${pn.id}`}
                tabIndex={`pin:${pn.id}` === tabId ? 0 : -1}
                onFocus={() => setFocusId(`pin:${pn.id}`)}
                aria-label={`${pn.kind === "note" ? "A note" : "A thought from an elder"}${pn.label ? `: ${pn.label}` : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  tap(e, `pin:${pn.id}`);
                }}
                onKeyDown={(e) => onKey(e, `pin:${pn.id}`)}
              >
                <circle cx={n(pn.at.x)} cy={n(pn.at.y - (3.4 * u) / zf)} r={n(Math.max(hitM / 2, (2.6 * u) / zf))} fill="transparent" pointerEvents="all" />
                <circle className="wr-ring" cx={n(pn.at.x)} cy={n(pn.at.y - (3.4 * u) / zf)} r={n((3.4 * u) / zf)} fill="none" stroke="#1F4A4A" strokeWidth={n(0.7 * u)} strokeDasharray={`${n(1.4 * u)} ${n(0.8 * u)}`} />
              </g>
            ))}
        </g>
      )}
      {card && (
        <Callout
          {...card}
          w={w}
          d={d}
          action={
            cardAction
              ? {
                  label: cardAction.label,
                  run: () => {
                    press.current!.forget();
                    cardAction.run();
                  },
                  minH: hitM,
                  btnRef: actionBtn,
                  onEscape: () => {
                    const id = open?.id ?? null;
                    setOpen(null);
                    focusOn(id);
                  },
                }
              : undefined
          }
        />
      )}
      {children && <g className="wr-map-children">{children}</g>}
      {/* the focused skip link's picture, drawn last so nothing on the map lies over it */}
      {interactive && <SkipShown box={skipShown} onSkip={skip} />}
    </svg>
  );
});

const n = (v: number) => Math.round(v * 100) / 100;

export default LandMap;

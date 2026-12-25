/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A settlement's map (lane SETTLE): one painted picture with the common
 * clearing in the middle (its house, its school and its grove, painted with
 * the map's own sprites) and each joined domain's land around it, drawn small
 * by the map itself with its own outline and plants. Where each land sits
 * comes from layoutSettlement (pure, tested); which names fit comes from
 * placeNames, so names never collide, whatever the zoom. It pans and zooms
 * in the map's own frame. A tap on a land opens it.
 */

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import LandMap from "@/components/wedding/map/LandMap";
import MapFrame from "@/components/wedding/map/MapFrame";
import { MapThumb } from "@/components/wedding/map/icons";
import { MapViewContext } from "@/components/wedding/map/view";
import type { Thumb } from "@shared/wedding/commons";
import type { CommonPlaces } from "@shared/wedding/settlement";
import { SETTLE_COPY } from "@shared/wedding/settlementCopy";
import { blobPath } from "@/components/wedding/map/palette";
import { frameLayout, layoutSettlement, seatNames, type LayoutInput, type NameAsk, type SettlementLayout } from "@shared/wedding/settlementLayout";
import type { Climate, Plan } from "@shared/wedding/types";

export interface MapDomain {
  id: string;
  /** the name it goes by: absent on a public map */
  name?: string;
  thumb: Thumb;
  areaM2: number;
  /** this reader's own land */
  mine?: boolean;
}

/** A listed settlement's lands, with no names: each is known only by its place in the list. */
export function publicMapDomains(s: { domains: { thumb: Thumb; areaM2: number }[] }): MapDomain[] {
  return s.domains.map((d, i) => ({ id: `p${String(i).padStart(9, "0")}`, thumb: d.thumb, areaM2: d.areaM2 }));
}

/** The commons as a plan of its own, so the map paints the clearing, the house, the school and the grove in its own hand. */
export function commonPlan(L: SettlementLayout, common: CommonPlaces, climate: Climate): Plan {
  const { cx, cy, r } = L.clearing;
  const item = (id: string, role: string, x: number, y: number, over: Record<string, unknown> = {}) => ({ id, role, label: "", qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "", at: { x, y }, ...over });
  const mid = (s: { x: number; y: number; w: number; h: number }) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
  // the clearing itself is painted over the meadow by ClearingWash: a soft round, never a box
  const items: Record<string, unknown>[] = [];
  if (common.grove) {
    const g = mid(L.common.grove);
    // (never so small against the whole picture that the map would draw a sprout in place of a crown)
    const crown = Math.max(Math.min(L.common.grove.w, L.common.grove.h) * 0.56, (Math.max(L.width, L.height) / 100) * 2);
    items.push(item("grove", "great-tree", g.x, g.y, { qty: 7, area: { w: L.common.grove.w, h: L.common.grove.h }, custom: { name: "linden", crownM: crown, heightM: crown * 1.6 } }));
  }
  if (common.house) {
    const h = mid(L.common.house);
    items.push(item("house", "house", h.x, h.y, { look: "dome-cluster", area: { w: L.common.house.w, h: L.common.house.h } }));
  }
  if (common.school) {
    const s = mid(L.common.school);
    items.push(item("school", "building", s.x, s.y, { look: "timber", area: { w: L.common.school.w, h: L.common.school.h } }));
  }
  // a path from the clearing out toward each land
  L.cells.forEach((c, i) => {
    const dx = c.cx - cx;
    const dy = c.cy - cy;
    const len = Math.hypot(dx, dy) || 1;
    const from = { x: cx + (dx / len) * r * 0.92, y: cy + (dy / len) * r * 0.92 };
    const to = { x: c.cx - (dx / len) * Math.min(c.w, c.h) * 0.45, y: c.cy - (dy / len) * Math.min(c.w, c.h) * 0.45 };
    const bend = { x: (from.x + to.x) / 2 + (-dy / len) * 6, y: (from.y + to.y) / 2 + (dx / len) * 6 };
    items.push(item(`path${i}`, "path", from.x, from.y, { path: [from, bend, to] }));
  });
  return {
    v: 1,
    id: "settlement",
    kind: "land",
    createdAt: "",
    updatedAt: "",
    couple: { seats: { a: { word: "", joined: true }, b: { word: "", joined: false } } },
    land: { mode: "have", widthM: L.width, depthM: L.height, hemisphere: "N", climate, upIs: "N", gate: { x: cx, y: cy }, places: [] },
    items,
    notes: [],
    elders: { suggestions: [] },
    settings: { showNames: false, speakers: ["a"], crowning: "each", familyDay: "", holidays: false },
  } as unknown as Plan;
}

/**
 * The common clearing, painted as the family grove is: paler meadow whose edge
 * wanders and fades into the land, a lighter middle, and trodden ochre ground
 * where people gather. No line round it and no ring.
 */
function ClearingWash({ L }: { L: SettlementLayout }) {
  const { cx, cy, r } = L.clearing;
  return (
    <g pointerEvents="none">
      <path d={blobPath(cx, cy, r * 1.1, r * 1.06, "clearing:feather", 0.2, 24)} fill="#d3e6a6" fillOpacity={0.34} />
      <path d={blobPath(cx, cy, r * 0.98, r * 0.94, "clearing", 0.2, 26)} fill="#dbe8ac" fillOpacity={0.72} />
      <path d={blobPath(cx - r * 0.04, cy + r * 0.02, r * 0.7, r * 0.64, "clearing:middle", 0.24, 20)} fill="#ece8bf" fillOpacity={0.62} />
      <path d={blobPath(cx, cy - r * 0.04, r * 0.3, r * 0.24, "clearing:worn", 0.2, 14)} fill="#e6d6a8" fillOpacity={0.6} />
    </g>
  );
}

/** A land drawn only within its own line, a little wider so its hedge is never cut: no square of meadow around it. */
function clipFor(t: Thumb): string {
  const b = t.boundary;
  if (!b || b.length < 3) return "inset(2% round 18%)";
  const mx = b.reduce((s, p) => s + p[0], 0) / b.length;
  const my = b.reduce((s, p) => s + p[1], 0) / b.length;
  const k = 1.1;
  const pc = (v: number, of: number) => `${Math.max(-2, Math.min(102, (v / Math.max(1, of)) * 100)).toFixed(1)}%`;
  return `polygon(${b.map(([x, y]) => `${pc(mx + (x - mx) * k, t.w)} ${pc(my + (y - my) * k, t.d)}`).join(", ")})`;
}

/** the climate most lands share, so the meadow between them is painted in the right season's colors */
function commonClimate(domains: MapDomain[]): Climate {
  const n = new Map<Climate, number>();
  for (const d of domains) {
    const c = d.thumb.climate ?? "temperate";
    n.set(c, (n.get(c) ?? 0) + 1);
  }
  let best: Climate = "temperate";
  let most = 0;
  n.forEach((v, k) => {
    if (v > most) {
      most = v;
      best = k;
    }
  });
  return best;
}

/** What the picture shows, in words, for someone who cannot see it: the clearing with what stands in it, and how many lands. */
export function describeMap(lands: number, common: CommonPlaces): string {
  const names = [common.house ? SETTLE_COPY.house : "", common.school ? SETTLE_COPY.school : "", common.grove ? SETTLE_COPY.grove : ""].filter(Boolean).map((n) => n.charAt(0).toLowerCase() + n.slice(1));
  const withIts = names.length ? ` with its ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}` : "";
  const around = lands === 0 ? "no land drawn around it yet" : lands === 1 ? "one land beside it" : `${lands} lands around it`;
  return `A painted map: the common clearing${withIts}, and ${around}.`;
}

const FONT = 13;

/**
 * The names, inside the frame: kept the same size on screen at every zoom.
 * A common place's name is written beside what it names (under it, or to its
 * outer side, or over it), never on it and always shown; a land's name goes
 * under its land, or over it, and is left to a tap when there is no room.
 * No name is cut by the frame.
 */
function Names({ L, domains, common, boxW }: { L: SettlementLayout; domains: MapDomain[]; common: CommonPlaces; boxW: number }) {
  const { zoom } = useContext(MapViewContext);
  const pxPerUnit = boxW / L.width;
  const font = FONT / zoom;
  const placed = useMemo(() => {
    if (!pxPerUnit) return [];
    const k = pxPerUnit * zoom;
    // in map units: a name's width and height on screen, divided by how many pixels a unit is at this zoom
    const wide = (text: string) => (text.length * FONT * 0.54 + 16) / k;
    const h = (FONT * 1.45) / k;
    const gap = 3 / k;
    const asks: (NameAsk & { text: string; place?: boolean })[] = [];
    const { cx, cy, r } = L.clearing;
    const things: { x: number; y: number; w: number; h: number }[] = [];
    const place = (id: string, text: string, s: { x: number; y: number; w: number; h: number }, side: -1 | 0 | 1) => {
      things.push(s);
      const w = wide(text);
      const mx = s.x + s.w / 2;
      const under = { x: mx, y: s.y + s.h + gap };
      const over = { x: mx, y: s.y - h - gap };
      const beside = (dir: -1 | 1) => ({ x: mx + dir * (s.w / 2 + gap + w / 2), y: s.y + s.h / 2 - h / 2 });
      // the house stands to the left and the school to the right: each name goes to its own outer side before it crosses the clearing
      const spots = side === 0 ? [under, over, beside(1), beside(-1)] : [under, beside(side), over, { x: mx + side * w * 0.3, y: s.y + s.h + gap }, { x: mx + side * w * 0.3, y: s.y - h - gap }, beside(-side as -1 | 1)];
      asks.push({ id, text, w, h, rank: 0, spots, must: true, place: true });
    };
    if (common.house) place("c:house", SETTLE_COPY.house, L.common.house, -1);
    if (common.school) place("c:school", SETTLE_COPY.school, L.common.school, 1);
    if (common.grove) place("c:grove", SETTLE_COPY.grove, L.common.grove, 0);
    const byId = new Map(L.cells.map((c) => [c.id, c]));
    // no name lies on a land, its own or a neighbor's: a land's name is under it or over it, or is left to a tap
    for (const c of L.cells) things.push({ x: c.x, y: c.y, w: c.w, h: c.h });
    for (const d of domains) {
      const c = byId.get(d.id);
      if (!c || !d.name) continue;
      asks.push({ id: d.id, text: d.name, w: wide(d.name), h, rank: d.mine ? 1 : 2, spots: [{ x: c.labelX, y: c.labelY }, { x: c.labelX, y: c.y - h - gap }, { x: c.labelX, y: c.labelY + h * 0.6 }] });
    }
    // the clearing's own name is written only where there is room for it over the clearing: on a small screen the three places say enough
    const clearing = SETTLE_COPY.clearing;
    if (r * 2 * k > wide(clearing) * k * 1.5) asks.push({ id: "c:clearing", text: clearing, w: wide(clearing), h, rank: 3, spots: [{ x: cx, y: cy - r * 0.94 }, { x: cx, y: cy - r - h - gap }, { x: cx, y: cy + r + gap }], place: true });
    const at = seatNames(asks, { w: L.width, h: L.height }, things, 2 / k);
    return asks.filter((q) => at.has(q.id)).map((q) => ({ ...q, at: at.get(q.id)! }));
  }, [L, domains, common, pxPerUnit, zoom]);
  if (!boxW) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {placed.map((q) => (
        <span
          key={q.id}
          data-name={q.id}
          className="absolute whitespace-nowrap rounded-full px-2 leading-[1.45]"
          style={{
            left: `${(q.at.x / L.width) * 100}%`,
            top: `${(q.at.y / L.height) * 100}%`,
            transform: "translateX(-50%)",
            fontSize: font,
            background: q.place ? "rgba(251,246,234,0.8)" : "rgba(251,246,234,0.92)",
            color: "var(--wr-ink)",
            fontStyle: q.place ? "italic" : undefined,
            fontWeight: q.place ? undefined : 600,
            boxShadow: q.place ? undefined : "0 0 0 1px rgba(47,82,54,0.25)",
          }}
        >
          {q.text}
        </span>
      ))}
    </div>
  );
}

/** On a wide screen the frame keeps one shape, so the map is as wide with twelve lands as with three. */
const WIDE_FRAME = 3 / 2;
const WIDE = "(min-width: 768px)";
/**
 * On a phone two lands side by side leave a strip with the common house under a name: there one stands above the
 * clearing and one below it, in a frame a little taller than wide, and each is half as large again.
 */
const PHONE = "(max-width: 639px)";
export const twoOnPhone = (items: LayoutInput[]): SettlementLayout => frameLayout(layoutSettlement(items, -Math.PI / 2), { min: 0.8, grow: 1.7 });
function useScreen(query: string): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const read = () => setWide(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, [query]);
  return wide;
}

export interface SettlementMapProps {
  domains: MapDomain[];
  common: CommonPlaces;
  /** a tap on a land */
  onOpen?: (id: string) => void;
  /** a still picture for a card: no frame, no names, no taps */
  still?: boolean;
  /** the words a screen reader hears for the whole picture */
  label: string;
}

export function SettlementMap({ domains, common, onOpen, still, label }: SettlementMapProps) {
  const wideScreen = useScreen(WIDE);
  const phone = useScreen(PHONE);
  const L = useMemo(() => {
    const items = domains.map((d) => ({ id: d.id, w: d.thumb.w, d: d.thumb.d, areaM2: d.areaM2 }));
    if (phone && !still && items.length === 2) return twoOnPhone(items);
    const base = layoutSettlement(items);
    // a card's picture fills its card; a page's frame keeps one width on a wide screen
    // a few lands grow to fill the picture: the meadow between them is never most of it
    const grow = domains.length <= 5 ? 1.7 : 1.2;
    return frameLayout(base, still ? { exact: 4 / 3, grow } : wideScreen ? { min: WIDE_FRAME, grow } : { grow });
  }, [domains, still, wideScreen, phone]);
  const plan = useMemo(() => commonPlan(L, common, commonClimate(domains)), [L, common, domains]);
  const inner = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const byId = new Map(domains.map((d) => [d.id, d]));
  // every picture has words: the ones it was given, or what is drawn
  const described = describeMap(domains.length, common);
  const named = label.trim() || described;

  const picture = (
    <div ref={inner} className="relative w-full" style={{ aspectRatio: `${L.width} / ${L.height}` }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <LandMap plan={plan} season="summer" years={150} callout={false} showGate={false} ground={null} label={described} under={<ClearingWash L={L} />} />
      </div>
      {L.cells.map((c) => {
        const d = byId.get(c.id);
        if (!d) return null;
        const style = { left: `${(c.x / L.width) * 100}%`, top: `${(c.y / L.height) * 100}%`, width: `${(c.w / L.width) * 100}%`, height: `${(c.h / L.height) * 100}%` };
        const art = (
          <span className="pointer-events-none block h-full w-full [&>svg]:h-full [&>svg]:w-full" style={{ clipPath: clipFor(d.thumb) }}>
            <MapThumb thumb={d.thumb} />
          </span>
        );
        if (still || !onOpen) {
          return (
            <span key={c.id} aria-hidden="true" className="absolute block" style={style}>
              {art}
            </span>
          );
        }
        return (
          <button
            key={c.id}
            type="button"
            className="absolute block rounded-[18px] border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#2F5236]"
            style={{ ...style, minWidth: 0, minHeight: 0, filter: d.mine ? "drop-shadow(0 0 2px #C9A14A) drop-shadow(0 0 1px #C9A14A)" : undefined }}
            aria-label={`${d.name ?? "A domain"}${d.mine ? " (yours)" : ""}: open its land`}
            onClick={() => onOpen(c.id)}
          >
            {art}
          </button>
        );
      })}
      {!still ? <Names L={L} domains={domains} common={common} boxW={boxW} /> : null}
    </div>
  );

  if (still) {
    // a card is always 4 by 3, and its picture is laid out to that shape: meadow to every edge, no pale bands
    return (
      <div role="img" aria-label={named} className="aspect-[4/3] overflow-hidden">
        {picture}
      </div>
    );
  }
  return (
    // on a wide screen a tall picture is kept within the window's height, in the middle
    <div role="group" aria-label={named} className="mx-auto [&_.wr-north]:hidden [&_.wr-scale]:hidden" style={{ maxWidth: `min(100%, calc(74vh * ${(L.width / L.height).toFixed(3)}))` }}>
      <MapFrame land={{ widthM: L.width, depthM: L.height, upIs: "N" }} maxZoom={8}>
        {picture}
      </MapFrame>
    </div>
  );
}

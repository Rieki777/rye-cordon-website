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
import { layoutSettlement, placeNames, type NameBox, type SettlementLayout } from "@shared/wedding/settlementLayout";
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
    items.push(item("grove", "great-tree", g.x, g.y, { qty: 7, area: { w: L.common.grove.w, h: L.common.grove.h } }));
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

/** A closed, wandering round through `n` points, drawn as one soft curve through the midpoints of its sides. */
function softRound(cx: number, cy: number, rx: number, ry: number, n: number, seed: number): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob = 1 + 0.055 * Math.sin(i * 2.3 + seed) + 0.035 * Math.cos(i * 3.7 + seed * 1.7);
    pts.push([cx + Math.cos(a) * rx * wob, cy + Math.sin(a) * ry * wob]);
  }
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const f = (v: number) => Math.round(v * 10) / 10;
  const s = mid(pts[n - 1], pts[0]);
  let d = `M${f(s[0])},${f(s[1])}`;
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    d += `Q${f(pts[i][0])},${f(pts[i][1])} ${f(m[0])},${f(m[1])}`;
  }
  return `${d}Z`;
}

/** The common clearing: a warm, trodden round over the meadow, washed in so the house and school still show through. */
function ClearingWash({ L }: { L: SettlementLayout }) {
  const { cx, cy, r } = L.clearing;
  return (
    <g pointerEvents="none" style={{ mixBlendMode: "multiply" }}>
      <path d={softRound(cx, cy, r * 0.98, r * 0.94, 11, 1.3)} fill="#d8c48f" fillOpacity={0.3} />
      <path d={softRound(cx - r * 0.06, cy + r * 0.04, r * 0.72, r * 0.66, 9, 4.1)} fill="#cdb57a" fillOpacity={0.16} />
      <path d={softRound(cx, cy, r * 0.98, r * 0.94, 11, 1.3)} fill="none" stroke="#9c8656" strokeOpacity={0.45} strokeWidth={r * 0.012} strokeDasharray={`${r * 0.05} ${r * 0.035}`} strokeLinecap="round" />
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

const FONT = 13;

/** The names, inside the frame: kept the same size on screen at every zoom, and only where they fit. */
function Names({ L, domains, common, boxW }: { L: SettlementLayout; domains: MapDomain[]; common: CommonPlaces; boxW: number }) {
  const { zoom } = useContext(MapViewContext);
  const pxPerUnit = boxW / L.width;
  const font = FONT / zoom;
  const placed = useMemo(() => {
    const k = pxPerUnit * zoom;
    const reqs: (NameBox & { text: string; at: { x: number; y: number }; place?: boolean })[] = [];
    const box = (id: string, text: string, x: number, y: number, rank: number, place = false) => {
      // in map units: the name's width and height on screen, divided by how many pixels a unit is at this zoom
      const w = (text.length * FONT * 0.56 + 10) / k;
      const h = (FONT * 1.45) / k;
      reqs.push({ id, x, y, w, h, rank, text, at: { x, y }, place });
    };
    const { cx, cy, r } = L.clearing;
    if (common.house) box("c:house", SETTLE_COPY.house, L.common.house.x + L.common.house.w / 2, L.common.house.y + L.common.house.h + 1, 0, true);
    if (common.school) box("c:school", SETTLE_COPY.school, L.common.school.x + L.common.school.w / 2, L.common.school.y + L.common.school.h + 1, 0, true);
    if (common.grove) box("c:grove", SETTLE_COPY.grove, L.common.grove.x + L.common.grove.w / 2, L.common.grove.y + L.common.grove.h + 1, 0, true);
    box("c:clearing", SETTLE_COPY.clearing, cx, cy - r * 0.86, 1, true);
    const byId = new Map(L.cells.map((c) => [c.id, c]));
    for (const d of domains) {
      const c = byId.get(d.id);
      if (c && d.name) box(d.id, d.name, c.labelX, c.labelY, d.mine ? 0 : 2);
    }
    const shown = placeNames(reqs, 1 / k);
    return reqs.filter((q) => shown.has(q.id));
  }, [L, domains, common, pxPerUnit, zoom]);
  if (!boxW) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {placed.map((q) => (
        <span
          key={q.id}
          className="absolute whitespace-nowrap rounded-full px-2 leading-[1.45]"
          style={{
            left: `${(q.at.x / L.width) * 100}%`,
            top: `${(q.at.y / L.height) * 100}%`,
            transform: "translateX(-50%)",
            fontSize: font,
            background: q.place ? "rgba(251,246,234,0.78)" : "rgba(251,246,234,0.92)",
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
  const L = useMemo(() => layoutSettlement(domains.map((d) => ({ id: d.id, w: d.thumb.w, d: d.thumb.d, areaM2: d.areaM2 }))), [domains]);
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

  const picture = (
    <div ref={inner} className="relative w-full" style={{ aspectRatio: `${L.width} / ${L.height}` }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <LandMap plan={plan} season="summer" years={20} callout={false} showGate={false} ground={null} label="">
          <ClearingWash L={L} />
        </LandMap>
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
    // a card is always 4 by 3: a tall picture stands in its middle, never stretching the card
    const tall = L.width / L.height < 4 / 3;
    return (
      <div role="img" aria-label={label} className="flex aspect-[4/3] items-center justify-center overflow-hidden" style={{ background: "#dfe8c0" }}>
        <div style={{ width: tall ? `${((L.width / L.height) / (4 / 3)) * 100}%` : "100%" }}>{picture}</div>
      </div>
    );
  }
  return (
    // on a wide screen a tall picture is kept within the window's height, in the middle
    <div role="group" aria-label={label} className="mx-auto [&_.wr-north]:hidden [&_.wr-scale]:hidden" style={{ maxWidth: `min(100%, calc(74vh * ${(L.width / L.height).toFixed(3)}))` }}>
      <MapFrame land={{ widthM: L.width, depthM: L.height, upIs: "N" }} maxZoom={8}>
        {picture}
      </MapFrame>
    </div>
  );
}

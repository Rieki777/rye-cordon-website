/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The places on the land (pond, garden, house, mound, gazebo and the rest),
 * the gate and the dotted paths. Each is painted from the atlas when the art
 * has arrived, and until then (and always in ink) it is a small pen and wash
 * drawing in plain shapes: water with a wobbly bank and a lighter heart, a
 * roof you can read from above, a garden speckled with flowers. Everything is
 * sized in meters, so the same code draws a backyard and a hectare.
 */

import { memo, type ReactNode } from "react";
import type { Item, Point, Season } from "@shared/wedding/types";
import { larger, type Foot } from "./model";
import { sameItem, type Env } from "./plants";
import { GOLD, INK, SEPIA, WATER, blobPath, mix, n2, rng, shade } from "./palette";
import { dab, dotsPath, leafyPath, scatter, shakyLine, tuft, waterHatch, wobblyBox } from "./paint";
import { aspectOf, has, painted } from "./sprites";

interface PlaceProps extends Env {
  item: Item;
  foot: Foot;
}

const samePlace = (a: PlaceProps, b: PlaceProps) =>
  sameItem(a.item, b.item) && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d && a.foot.rx === b.foot.rx && a.foot.ry === b.foot.ry && a.art === b.art;

/** The pen line of a place: sepia over paint, plain ink for print. */
const pen = (ink: boolean) => (ink ? INK : SEPIA);

/* ---------------- pond ---------------- */

export const Pond = memo(function Pond({ item, foot, season, ink, w, d, art }: PlaceProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const rnd = rng(`pond:${item.id}`);
  const later = item.when === "later";
  const winter = season === "winter";
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  const pick = `pond.${Math.floor(rnd() * 3)}`;

  if (!ink && has(art, pick)) {
    // in winter the same pond, frozen, when that painting has arrived
    const frozen = pick.replace("pond", "pondice");
    const icy = winter && has(art, frozen);
    return (
      <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : undefined}>
        {painted(art, icy ? frozen : pick, cx, cy, { w: rx * 2.1, h: ry * 2.1 })}
        {winter && !icy && <path d={blobPath(cx, cy, rx * 0.5, ry * 0.48, `ice:${item.id}`, 0.12)} fill="#f4f8f8" fillOpacity={0.6} />}
        {later && <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx)} ry={n2(ry)} fill="none" stroke={SEPIA} strokeWidth={n2(0.25 * u)} strokeDasharray={dash} />}
      </g>
    );
  }

  const bank = blobPath(cx, cy, rx, ry, `pond:${item.id}`, 0.1, 16);
  if (ink) {
    return (
      <g pointerEvents="none" data-item={item.id}>
        <path d={bank} fill={WATER.ink} stroke={INK} strokeWidth={n2(0.28 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        <path d={blobPath(cx, cy, rx * 0.9, ry * 0.88, `rim:${item.id}`, 0.1, 14)} fill="none" stroke={INK} strokeWidth={n2(0.1 * u)} strokeOpacity={0.5} />
        <path d={waterHatch(cx, cy, rx * 0.86, ry * 0.84, rnd, Math.max(3, Math.min(7, Math.round(ry / (1.4 * u)))))} fill="none" stroke={INK} strokeWidth={n2(0.12 * u)} strokeLinecap="round" strokeOpacity={0.65} />
      </g>
    );
  }
  const lilies: ReactNode[] = [];
  if (!winter) {
    const count = Math.max(3, Math.min(9, Math.round((rx * ry) / (14 * u * u))));
    scatter(cx, cy, 1, rnd, count, 0.66).forEach((p, i) => {
      const x = cx + (p.x - cx) * rx;
      const y = cy + (p.y - cy) * ry;
      const a = rnd() * 6.28;
      const pr = (0.55 + rnd() * 0.3) * u;
      lilies.push(
        <g key={i}>
          <path d={`M${n2(x)} ${n2(y)}L${n2(x + Math.cos(a) * pr)} ${n2(y + Math.sin(a) * pr)}A${n2(pr)} ${n2(pr)} 0 1 1 ${n2(x + Math.cos(a - 0.7) * pr)} ${n2(y + Math.sin(a - 0.7) * pr)}Z`} fill="#86ad6e" stroke="#5f8a4c" strokeWidth={n2(0.08 * u)} />
          {i % 3 !== 2 && <circle cx={n2(x + 0.12 * u)} cy={n2(y - 0.1 * u)} r={n2(0.3 * u)} fill="#fdf6ea" stroke="#d8a8b5" strokeWidth={n2(0.09 * u)} />}
        </g>,
      );
    });
  }
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : undefined}>
      <path d={blobPath(cx, cy, rx * 1.06, ry * 1.07, `sand:${item.id}`, 0.1, 16)} fill="#d9c9a0" fillOpacity={0.55} />
      <path d={bank} fill={winter ? "#b4cdd3" : WATER.deep} stroke={mix(WATER.edge, SEPIA, 0.3)} strokeWidth={n2(0.3 * u)} strokeLinejoin="round" strokeDasharray={dash} />
      <path d={blobPath(cx - rx * 0.02, cy - ry * 0.03, rx * 0.84, ry * 0.82, `mid:${item.id}`, 0.12, 14)} fill={winter ? WATER.ice : WATER.shallow} fillOpacity={0.9} />
      <path d={blobPath(cx - rx * 0.06, cy - ry * 0.08, rx * 0.5, ry * 0.46, `heart:${item.id}`, 0.16, 12)} fill={winter ? "#eef5f6" : "#b9e0e2"} fillOpacity={0.75} />
      <path d={shakyLine(cx - rx * 0.4, cy - ry * 0.3, cx - rx * 0.05, cy - ry * 0.42, rnd, ry * 0.05) + shakyLine(cx + rx * 0.1, cy + ry * 0.3, cx + rx * 0.45, cy + ry * 0.2, rnd, ry * 0.05)} fill="none" stroke="#ffffff" strokeOpacity={0.6} strokeWidth={n2(0.22 * u)} strokeLinecap="round" />
      {!winter && <path d={[0.2, 0.34, 0.5].map((k) => tuft(cx - rx * (0.98 - k * 0.3), cy + ry * k * 0.9, 1.5 * u, rnd, 3, 0.4)).join("")} fill="none" stroke="#6b8a3a" strokeWidth={n2(0.16 * u)} strokeLinecap="round" />}
      {lilies}
    </g>
  );
}, samePlace);

/* ---------------- garden ---------------- */

const FLOWERS: Record<Season, string[]> = {
  spring: ["#f6d9e4", "#fffaf0", "#b49ac9", "#e9c46a"],
  summer: ["#d0663f", "#e9b54e", "#b49ac9", "#fffaf0"],
  autumn: ["#c9893a", "#b8562f", "#d9a23a", "#8e3b5a"],
  winter: [],
};

export const Garden = memo(function Garden({ item, foot, season, ink, w, d, art }: PlaceProps) {
  const u = larger(w, d) / 100;
  const x0 = foot.cx - foot.rx;
  const y0 = foot.cy - foot.ry;
  const gw = foot.rx * 2;
  const gh = foot.ry * 2;
  const rnd = rng(`garden:${item.id}`);
  const later = item.when === "later";
  const winter = season === "winter";
  const dash = later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined;
  const pick = `garden.${Math.floor(rnd() * 2)}`;
  const edge = wobblyBox(x0, y0, gw, gh, rnd, 0.22 * u, Math.min(1.3 * u, gh / 4));

  if (!ink && has(art, pick)) {
    return (
      <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : undefined}>
        {painted(art, pick, foot.cx, foot.cy, { w: gw * 1.05, h: gh * 1.06 })}
        {winter && <path d={edge} fill="#efe9d6" fillOpacity={0.66} />}
        {season === "autumn" && <path d={edge} fill="#c9a04a" fillOpacity={0.2} />}
        {later && <path d={edge} fill="none" stroke={SEPIA} strokeWidth={n2(0.25 * u)} strokeDasharray={dash} />}
      </g>
    );
  }

  // beds: rows that waver a little, as a spade leaves them
  let beds = "";
  const gap = Math.max(1.1 * u, gh / 7);
  for (let y = y0 + gap; y < y0 + gh - gap * 0.4; y += gap) beds += shakyLine(x0 + 0.7 * u, y, x0 + gw - 0.7 * u, y + (rnd() - 0.5) * 0.3 * u, rnd, 0.25 * u);
  if (ink) {
    const n = Math.max(6, Math.min(40, Math.round((gw * gh) / (9 * u * u))));
    return (
      <g pointerEvents="none" data-item={item.id}>
        <path d={edge} fill="#ffffff" stroke={INK} strokeWidth={n2(0.26 * u)} strokeLinejoin="round" strokeDasharray={dash} />
        <path d={beds} fill="none" stroke={INK} strokeWidth={n2(0.12 * u)} strokeOpacity={0.6} strokeLinecap="round" />
        <path d={dotsPath(Array.from({ length: n }, () => ({ x: x0 + 0.9 * u + rnd() * (gw - 1.8 * u), y: y0 + 0.9 * u + rnd() * (gh - 1.8 * u) })))} stroke={INK} strokeWidth={n2(0.3 * u)} strokeLinecap="round" fill="none" />
      </g>
    );
  }
  const dots: ReactNode[] = [];
  const many = Math.max(5, Math.min(20, Math.round((gw * gh) / (16 * u * u))));
  FLOWERS[season].forEach((c, ci) => {
    const pts = Array.from({ length: many }, () => ({ x: x0 + 0.8 * u + rnd() * (gw - 1.6 * u), y: y0 + 0.8 * u + rnd() * (gh - 1.6 * u) }));
    dots.push(<path key={ci} d={dotsPath(pts)} stroke={c} strokeWidth={n2((0.5 + (ci % 2) * 0.2) * u)} strokeLinecap="round" fill="none" />);
  });
  const green = winter ? "#d9d0b4" : season === "autumn" ? "#b4b866" : "#a5c36a";
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : undefined}>
      <path d={edge} fill={green} fillOpacity={0.94} stroke={mix(shade(green, -0.4), SEPIA, 0.4)} strokeWidth={n2(0.22 * u)} strokeLinejoin="round" strokeDasharray={dash} />
      <path d={dab(foot.cx - gw * 0.12, foot.cy - gh * 0.1, gw * 0.3, gh * 0.3, rnd, 8, 0.25)} fill={shade(green, 0.2)} fillOpacity={0.5} />
      <path d={dab(foot.cx + gw * 0.2, foot.cy + gh * 0.16, gw * 0.22, gh * 0.24, rnd, 8, 0.25)} fill={shade(green, -0.16)} fillOpacity={0.4} />
      <path d={beds} fill="none" stroke={winter ? "#a8946a" : "#6f8f3f"} strokeWidth={n2(0.22 * u)} strokeLinecap="round" strokeOpacity={0.6} />
      {dots}
    </g>
  );
}, samePlace);

/* ---------------- the other places ---------------- */

const ROOF_A = "#b9744a";
const ROOF_B = "#a8643d";

/** Which painting a place uses, and how large it is against the place's footprint. */
function paintingFor(item: Item, rnd: () => number): { name: string; grow: number; fit?: "box" } | null {
  const label = item.label.toLowerCase();
  switch (item.role) {
    case "house":
      // the key always shows the tiled roof; on the land a house is one of three, the same one every time
      return { name: item.id.startsWith("key-") ? "house.0" : `house.${Math.floor(rnd() * 3)}`, grow: 1.22 };
    case "building":
      return { name: /green ?house|glass|nursery/.test(label) ? "greenhouse.0" : /barn|stable|hay/.test(label) ? "barn.0" : "shed.0", grow: 1.16 };
    case "sleep-shelter":
      return { name: "sleep.0", grow: 1.12 };
    case "bath":
      return { name: "bath.0", grow: 1.12 };
    case "gazebo":
      return { name: "gazebo.0", grow: 1.14 };
    case "mound":
      return { name: "mound.0", grow: 1.1 };
    case "well":
      return { name: "well.0", grow: 1.5 };
    case "tank":
      return { name: "tank.0", grow: 1.34 };
    case "greywater":
      return { name: "reedbed.0", grow: 1.06, fit: "box" };
    case "blackwater":
      return { name: "outhouse.0", grow: 1.02 };
    case "compost":
      return { name: /heap|pile|mound/.test(label) ? "compostheap.0" : "compostbays.0", grow: 1.3 };
    case "habitat":
      return { name: /\b(bundle|bundles|sticks?|insect|bug|bee|bees|hotel)\b/.test(label) ? "sticks.0" : /brush|pile|logs?\b/.test(label) ? "brush.0" : /stone|rock|boulder/.test(label) ? "boulders.0" : /stump|snag/.test(label) ? "stump.0" : "nestbox.0", grow: 1.5 };
    default:
      return null;
  }
}

export const PlaceSymbol = memo(function PlaceSymbol({ item, foot, season, ink, w, d, art }: PlaceProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const sw = n2((ink ? 0.25 : 0.2) * u);
  const later = item.when === "later";
  const dash = later ? `${n2(0.9 * u)} ${n2(0.6 * u)}` : undefined;
  const ln = pen(ink);
  const rnd = rng(`place:${item.id}`);
  const x0 = cx - rx;
  const y0 = cy - ry;
  let body: ReactNode = null;

  /* ---- painted from the atlas ---- */
  if (!ink && art) {
    const p = paintingFor(item, rng(`paint:${item.id}`));
    let out: ReactNode = null;
    if (p && has(art, p.name)) {
      if (p.fit === "box") out = painted(art, p.name, cx, cy, { w: rx * 2 * p.grow, h: ry * 2 * p.grow });
      else {
        // keep the painting's own shape, as large as the footprint allows
        const a = aspectOf(p.name);
        const wide = Math.min(rx * 2, ry * 2 * a) * p.grow;
        out = (
          <>
            <ellipse cx={n2(cx + rx * 0.08)} cy={n2(cy + ry * 0.12)} rx={n2((wide / 2) * 0.96)} ry={n2((wide / a / 2) * 0.96)} fill="#3a3a22" fillOpacity={0.14} />
            {painted(art, p.name, cx, cy, { w: wide, h: wide / a })}
          </>
        );
      }
    } else if (item.role === "hives" && has(art, "loghive.0")) {
      const hives = Math.max(2, Math.min(6, item.qty));
      out = (
        <>
          <path d={dab(cx, cy, rx, rx * 0.96, rnd, 10, 0.08)} fill="#eef2cf" fillOpacity={0.5} stroke={SEPIA} strokeOpacity={0.55} strokeWidth={n2(sw * 0.7)} strokeDasharray={`${n2(Math.min(0.8 * u, rx * 0.16))} ${n2(Math.min(0.7 * u, rx * 0.14))}`} />
          {Array.from({ length: hives }, (_, i) => {
            const a = (i / hives) * Math.PI * 2 + 0.5;
            return painted(art, "loghive.0", cx + Math.cos(a) * rx * 0.5, cy + Math.sin(a) * rx * 0.5, { size: Math.max(rx * 0.62, 1.2 * u) }, i);
          })}
        </>
      );
    } else if ((item.role === "hens" || item.role === "goats") && has(art, "pen.0")) {
      const house = item.role === "hens" ? "henhouse.0" : "goatshed.0";
      out = (
        <>
          {painted(art, "pen.0", cx, cy, { size: rx * 2.16 })}
          {has(art, house) && painted(art, house, cx - rx * 0.12, cy - rx * 0.14, { size: rx * 0.86 })}
          <path d={dotsPath(scatter(cx + rx * 0.2, cy + rx * 0.3, rx * 0.5, rnd, item.role === "hens" ? 4 : 2, 0.8))} stroke={item.role === "hens" ? "#b8562f" : "#f3ede0"} strokeWidth={n2(rx * (item.role === "hens" ? 0.13 : 0.2))} strokeLinecap="round" fill="none" />
        </>
      );
    }
    if (out) {
      return (
        <g pointerEvents="none" data-item={item.id} opacity={later ? 0.65 : undefined}>
          {out}
          {later && <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx * 1.05)} ry={n2(ry * 1.05)} fill="none" stroke={SEPIA} strokeWidth={sw} strokeDasharray={dash} />}
        </g>
      );
    }
  }

  /* ---- pen and wash in plain shapes, and ink ---- */
  const shadow = (dd: string) => (ink ? null : <path d={dd} fill="#3a3a22" fillOpacity={0.14} transform={`translate(${n2(0.35 * u)} ${n2(0.45 * u)})`} />);
  switch (item.role) {
    case "house": {
      const box = wobblyBox(x0, y0, rx * 2, ry * 2, rnd, 0.08 * u, 0.3 * u);
      // shingle courses on each side of the ridge
      let courses = "";
      for (const k of [0.25, 0.5, 0.75]) courses += `M${n2(x0 + 0.2 * u)} ${n2(y0 + ry * k)}H${n2(x0 + rx * 2 - 0.2 * u)}M${n2(x0 + 0.2 * u)} ${n2(cy + ry * k)}H${n2(x0 + rx * 2 - 0.2 * u)}`;
      body = (
        <>
          {shadow(box)}
          <path d={box} fill={ink ? "#ffffff" : ROOF_A} stroke={ln} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          {!ink && <path d={`M${n2(x0)} ${n2(cy)}h${n2(rx * 2)}v${n2(ry - 0.1 * u)}h${n2(-rx * 2)}z`} fill={ROOF_B} fillOpacity={0.95} />}
          <path d={courses} fill="none" stroke={ink ? INK : "#7a4526"} strokeWidth={n2(sw * 0.45)} strokeOpacity={ink ? 0.5 : 0.45} />
          <line x1={n2(x0)} x2={n2(x0 + rx * 2)} y1={n2(cy)} y2={n2(cy)} stroke={ln} strokeWidth={n2(sw * 1.1)} />
          <rect x={n2(cx + rx * 0.45)} y={n2(y0 + ry * 0.22)} width={n2(rx * 0.24)} height={n2(ry * 0.32)} fill={ink ? "#ffffff" : "#8a6d3b"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
        </>
      );
      break;
    }
    case "mound":
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#c9b68a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <path d={dab(cx - rx * 0.14, cy - rx * 0.14, rx * 0.66, rx * 0.62, rnd, 8, 0.12)} fill="#b9c98a" fillOpacity={0.75} />}
          {/* the path that winds to the top */}
          <path d={`M${n2(cx + rx * 0.78)} ${n2(cy + rx * 0.1)}A${n2(rx * 0.72)} ${n2(rx * 0.72)} 0 1 0 ${n2(cx - rx * 0.1)} ${n2(cy + rx * 0.62)}A${n2(rx * 0.5)} ${n2(rx * 0.5)} 0 0 0 ${n2(cx + rx * 0.3)} ${n2(cy - rx * 0.26)}A${n2(rx * 0.26)} ${n2(rx * 0.26)} 0 0 0 ${n2(cx - rx * 0.1)} ${n2(cy + rx * 0.08)}`} fill="none" stroke={ln} strokeWidth={n2(sw * 0.8)} strokeLinecap="round" strokeOpacity={ink ? 1 : 0.8} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.09)} fill={ln} />
        </>
      );
      break;
    case "gazebo": {
      const n = 9;
      const leaf = season === "autumn" ? "#b8863a" : season === "winter" ? "#8b9a7a" : "#3f6b3c";
      let ring = "";
      for (let i = 0; i < n; i++) {
        if (i === 2) continue; // the doorway
        const a = (i / n) * Math.PI * 2;
        ring += leafyPath(cx + Math.cos(a) * rx * 0.8, cy + Math.sin(a) * rx * 0.8, rx * 0.26, rnd, 6);
      }
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.8)} fill={ink ? "#ffffff" : "#f1e6c8"} stroke={ln} strokeWidth={n2(sw * 0.7)} strokeDasharray={dash} />
          <path d={ring} fill={ink ? "#ffffff" : leaf} stroke={ink ? INK : mix(shade(leaf, -0.35), SEPIA, 0.3)} strokeWidth={n2(sw * 0.6)} strokeLinejoin="round" />
        </>
      );
      break;
    }
    case "sleep-shelter": {
      const box = wobblyBox(x0, y0, rx * 2, ry * 2, rnd, 0.08 * u, Math.min(ry * 0.9, 1.6 * u));
      // thatch: short strokes falling from the ridge
      let thatch = "";
      for (let i = 0; i < 9; i++) {
        const x = x0 + rx * 0.3 + (i / 8) * rx * 1.4;
        thatch += `M${n2(x)} ${n2(cy)}l${n2((rnd() - 0.5) * 0.3 * u)} ${n2(-ry * 0.62)}M${n2(x)} ${n2(cy)}l${n2((rnd() - 0.5) * 0.3 * u)} ${n2(ry * 0.62)}`;
      }
      body = (
        <>
          {shadow(box)}
          <path d={box} fill={ink ? "#ffffff" : "#e3cf9a"} stroke={ln} strokeWidth={n2(sw * 1.1)} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={thatch} fill="none" stroke={ink ? INK : "#a88b4a"} strokeWidth={n2(sw * 0.5)} strokeLinecap="round" strokeOpacity={0.7} />
          <line x1={n2(x0 + rx * 0.3)} x2={n2(x0 + rx * 1.7)} y1={n2(cy)} y2={n2(cy)} stroke={ln} strokeWidth={n2(sw * 0.9)} strokeLinecap="round" />
        </>
      );
      break;
    }
    case "bath":
      body = (
        <>
          {shadow(dab(cx, cy, rx, rx, rnd, 8, 0.03))}
          <path d={dab(cx, cy, rx, rx * 0.98, rnd, 10, 0.04)} fill={ink ? "#ffffff" : "#c99a6b"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <path d={dab(cx - rx * 0.2, cy - rx * 0.2, rx * 0.52, rx * 0.5, rnd, 8, 0.12)} fill="#dcb386" fillOpacity={0.85} />}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.16)} fill={ink ? INK : "#5e4329"} />
          <path d={`M${n2(cx - rx * 0.28)} ${n2(cy + rx)}a${n2(rx * 0.28)} ${n2(rx * 0.3)} 0 0 1 ${n2(rx * 0.56)} 0`} fill={ink ? "#ffffff" : "#6b4a2b"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
        </>
      );
      break;
    case "hives": {
      const hives = Math.max(2, Math.min(6, item.qty));
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#eef2cf"} fillOpacity={0.5} stroke={ln} strokeWidth={n2(sw * 0.7)} strokeDasharray={`${n2(Math.min(0.8 * u, rx * 0.16))} ${n2(Math.min(0.7 * u, rx * 0.14))}`} strokeOpacity={0.85} />
          {Array.from({ length: hives }, (_, i) => {
            const a = (i / hives) * Math.PI * 2 + 0.5;
            const hx = cx + Math.cos(a) * rx * 0.5;
            const hy = cy + Math.sin(a) * rx * 0.5;
            return (
              <g key={i}>
                <rect x={n2(hx - rx * 0.17)} y={n2(hy - rx * 0.13)} width={n2(rx * 0.34)} height={n2(rx * 0.26)} rx={n2(rx * 0.08)} fill={ink ? "#ffffff" : "#e9b54e"} stroke={ln} strokeWidth={n2(sw * 0.8)} />
                <line x1={n2(hx - rx * 0.17)} x2={n2(hx + rx * 0.17)} y1={n2(hy)} y2={n2(hy)} stroke={ln} strokeWidth={n2(sw * 0.5)} strokeOpacity={0.7} />
              </g>
            );
          })}
        </>
      );
      break;
    }
    case "hens":
    case "goats": {
      const goats = item.role === "goats";
      const n = goats ? 2 : 3;
      // a fence of living saplings: a ring of small leafy tufts
      let wattle = "";
      const posts = Math.max(10, Math.min(22, Math.round((rx / u) * 5)));
      for (let i = 0; i < posts; i++) {
        const a = (i / posts) * Math.PI * 2;
        wattle += dab(cx + Math.cos(a) * rx, cy + Math.sin(a) * rx, rx * 0.11, rx * 0.11, rnd, 5, 0.25);
      }
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#e6efc8"} fillOpacity={0.55} stroke={ln} strokeOpacity={0.5} strokeWidth={n2(sw * 0.6)} />
          <path d={wattle} fill={ink ? "#ffffff" : "#5f8a45"} stroke={ink ? INK : "#3f6b3c"} strokeWidth={n2(sw * 0.6)} />
          <rect x={n2(cx - rx * 0.32)} y={n2(cy - rx * 0.2)} width={n2(rx * 0.64)} height={n2(rx * 0.42)} rx={n2(rx * 0.05)} fill={ink ? "#ffffff" : "#d8b47c"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
          <line x1={n2(cx - rx * 0.32)} x2={n2(cx + rx * 0.32)} y1={n2(cy + rx * 0.01)} y2={n2(cy + rx * 0.01)} stroke={ln} strokeWidth={n2(sw * 0.5)} />
          {Array.from({ length: n }, (_, i) => {
            const a = 2.2 + i * 1.5 + rnd();
            const hx = cx + Math.cos(a) * rx * 0.55;
            const hy = cy + Math.sin(a) * rx * 0.55 + rx * 0.05;
            return goats ? (
              <ellipse key={i} cx={n2(hx)} cy={n2(hy)} rx={n2(rx * 0.1)} ry={n2(rx * 0.06)} fill={ink ? "#ffffff" : "#f1ece0"} stroke={ln} strokeWidth={n2(sw * 0.6)} />
            ) : (
              <g key={i}>
                <ellipse cx={n2(hx)} cy={n2(hy)} rx={n2(rx * 0.07)} ry={n2(rx * 0.05)} fill={ink ? "#ffffff" : "#c4572f"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
                <circle cx={n2(hx + rx * 0.06)} cy={n2(hy - rx * 0.03)} r={n2(rx * 0.03)} fill={ink ? "#ffffff" : "#c4572f"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
              </g>
            );
          })}
        </>
      );
      break;
    }
    case "well":
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#b8b09c"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.8)} fill="none" stroke={ink ? ln : "#8f8774"} strokeWidth={n2(rx * 0.2)} strokeDasharray={`${n2(rx * 0.3)} ${n2(rx * 0.12)}`} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.52)} fill={ink ? WATER.ink : WATER.deep} stroke={ln} strokeWidth={n2(sw * 0.7)} />
          {!ink && <ellipse cx={n2(cx - rx * 0.16)} cy={n2(cy - rx * 0.18)} rx={n2(rx * 0.18)} ry={n2(rx * 0.08)} fill="#ffffff" fillOpacity={0.5} />}
        </>
      );
      break;
    case "tank":
      body = (
        <>
          <line x1={n2(cx + rx * 0.9)} x2={n2(cx + rx * 1.35)} y1={n2(cy)} y2={n2(cy)} stroke={ln} strokeWidth={n2(sw * 1.6)} strokeLinecap="round" />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#a9bcc2"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.78)} fill="none" stroke={ln} strokeWidth={n2(sw * 0.6)} strokeOpacity={0.7} />
          {[0, 1, 2, 3].map((i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            return <line key={i} x1={n2(cx + Math.cos(a) * rx * 0.3)} y1={n2(cy + Math.sin(a) * rx * 0.3)} x2={n2(cx + Math.cos(a) * rx * 0.78)} y2={n2(cy + Math.sin(a) * rx * 0.78)} stroke={ln} strokeWidth={n2(sw * 0.5)} strokeOpacity={0.5} />;
          })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.26)} fill={ink ? "#ffffff" : "#dce6e8"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
        </>
      );
      break;
    case "greywater": {
      const tufts = Math.max(3, Math.min(9, Math.round((rx * 2) / (1.1 * u))));
      let reeds = "";
      const heads: ReactNode[] = [];
      for (let i = 0; i < tufts; i++) {
        const x = x0 + ((i + 0.5) / tufts) * rx * 2;
        const by = cy + ry * 0.55;
        const hgt = ry * (0.9 + rnd() * 0.5);
        reeds += tuft(x, by, hgt, rnd, 3, 0.2);
        heads.push(<ellipse key={i} cx={n2(x)} cy={n2(by - hgt)} rx={n2(Math.max(0.12 * u, ry * 0.08))} ry={n2(Math.max(0.3 * u, ry * 0.2))} fill={ink ? "#ffffff" : "#8a6d3b"} stroke={ink ? ln : "none"} strokeWidth={n2(sw * 0.5)} />);
      }
      body = (
        <>
          <path d={wobblyBox(x0, y0, rx * 2, ry * 2, rnd, 0.1 * u, Math.min(ry * 0.4, 0.8 * u))} fill={ink ? "#ffffff" : "#d5e3b0"} stroke={ln} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={`M${n2(x0 + rx * 0.1)} ${n2(cy + ry * 0.6)}q${n2(rx * 0.16)} ${n2(-ry * 0.2)} ${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0`} fill="none" stroke={ink ? ln : WATER.edge} strokeWidth={n2(sw * 0.8)} strokeLinecap="round" strokeOpacity={0.8} />
          <path d={reeds} fill="none" stroke={ink ? ln : "#6b8a3a"} strokeWidth={n2(sw * 0.7)} strokeLinecap="round" />
          {heads}
        </>
      );
      break;
    }
    case "blackwater": {
      const s = Math.min(rx, ry) * 0.85;
      body = (
        <>
          <rect x={n2(cx - s)} y={n2(cy - s)} width={n2(s * 2)} height={n2(s * 2)} rx={n2(s * 0.12)} fill={ink ? "#ffffff" : "#9a7b4f"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <path d={`M${n2(cx - s)} ${n2(cy - s)}L${n2(cx)} ${n2(cy)}L${n2(cx + s)} ${n2(cy - s)}Z`} fill="#b8975f" fillOpacity={0.85} />}
          <path d={`M${n2(cx - s)} ${n2(cy - s)}L${n2(cx + s)} ${n2(cy + s)}M${n2(cx + s)} ${n2(cy - s)}L${n2(cx - s)} ${n2(cy + s)}`} stroke={ln} strokeWidth={n2(sw * 0.7)} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(s * 0.2)} fill={ink ? ln : "#5e4329"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
        </>
      );
      break;
    }
    case "compost":
      body = (
        <>
          <path d={dab(cx, cy, rx, rx * 0.96, rnd, 9, 0.1)} fill={ink ? "#ffffff" : "#7a5a3a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.62)} fill="none" stroke={ink ? ln : "#5e4329"} strokeWidth={n2(sw * 0.8)} strokeDasharray={ink ? `${n2(rx * 0.2)} ${n2(rx * 0.14)}` : undefined} />
          {scatter(cx, cy, rx, rnd, 9, 0.78).map((p, i) => (
            <circle key={i} cx={n2(p.x)} cy={n2(p.y)} r={n2(rx * 0.06)} fill={ink ? ln : i % 3 === 0 ? "#6f9440" : "#e9c46a"} />
          ))}
        </>
      );
      break;
    case "habitat": {
      const bundle = /\b(bundle|bundles|brush|sticks?|insect|bug|bee|bees|pile|log|logs|hotel)\b/i.test(item.label);
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#eef2cf"} fillOpacity={0.5} stroke={ln} strokeWidth={n2(sw * 0.6)} strokeDasharray={`${n2(rx * 0.16)} ${n2(rx * 0.12)}`} strokeOpacity={0.8} />
          {bundle ? (
            <>
              {[-0.42, -0.21, 0, 0.21, 0.42].map((k, i) => (
                <line key={k} x1={n2(cx + k * rx - rx * 0.2)} y1={n2(cy + rx * 0.55)} x2={n2(cx + k * rx + rx * 0.2)} y2={n2(cy - rx * 0.55)} stroke={ink ? ln : i % 2 ? "#a3774a" : "#8a6d3b"} strokeWidth={n2(rx * 0.17)} strokeLinecap="round" />
              ))}
              <line x1={n2(cx - rx * 0.5)} y1={n2(cy + rx * 0.02)} x2={n2(cx + rx * 0.5)} y2={n2(cy - rx * 0.02)} stroke={ink ? "#ffffff" : "#d0663f"} strokeWidth={n2(rx * 0.1)} strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d={`M${n2(cx - rx * 0.5)} ${n2(cy + rx * 0.55)}V${n2(cy - rx * 0.1)}L${n2(cx)} ${n2(cy - rx * 0.6)}L${n2(cx + rx * 0.5)} ${n2(cy - rx * 0.1)}V${n2(cy + rx * 0.55)}Z`} fill={ink ? "#ffffff" : "#c9a06b"} stroke={ln} strokeWidth={n2(sw * 0.9)} strokeLinejoin="round" />
              <circle cx={n2(cx)} cy={n2(cy + rx * 0.08)} r={n2(rx * 0.17)} fill={ink ? INK : "#3a2f22"} />
            </>
          )}
        </>
      );
      break;
    }
    case "building": {
      const box = wobblyBox(x0, y0, rx * 2, ry * 2, rnd, 0.08 * u, 0.3 * u);
      // plank lines across the roof
      let planks = "";
      for (let i = 1; i < 7; i++) planks += `M${n2(x0 + (i / 7) * rx * 2)} ${n2(y0 + 0.15 * u)}V${n2(y0 + ry * 2 - 0.15 * u)}`;
      body = (
        <>
          {shadow(box)}
          <path d={box} fill={ink ? "#ffffff" : "#9a8a72"} stroke={ln} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          {!ink && <path d={`M${n2(x0)} ${n2(cy)}h${n2(rx * 2)}v${n2(ry - 0.1 * u)}h${n2(-rx * 2)}z`} fill="#857560" fillOpacity={0.9} />}
          <path d={planks} fill="none" stroke={ink ? INK : "#5e4b36"} strokeWidth={n2(sw * 0.4)} strokeOpacity={0.5} />
          <line x1={n2(x0)} x2={n2(x0 + rx * 2)} y1={n2(cy)} y2={n2(cy)} stroke={ink ? ln : "#d8cbb2"} strokeWidth={n2(sw * 0.9)} />
          <rect x={n2(cx - rx * 0.12)} y={n2(cy + ry * 0.62)} width={n2(rx * 0.24)} height={n2(ry * 0.38)} fill={ink ? "#ffffff" : "#5e4b36"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
        </>
      );
      break;
    }
    default:
      // a gift that also has a spot on the land: a small pale diamond
      body = <rect x={n2(cx - rx * 0.72)} y={n2(cy - rx * 0.72)} width={n2(rx * 1.44)} height={n2(rx * 1.44)} rx={n2(0.3 * u)} transform={`rotate(45 ${n2(cx)} ${n2(cy)})`} fill={ink ? "#ffffff" : "#fff4c9"} stroke={ink ? ln : GOLD} strokeWidth={sw} strokeDasharray={dash} />;
  }
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.7 : undefined}>
      {body}
    </g>
  );
}, samePlace);

/* ---------------- a named area ---------------- */

const ZONE_TINTS = ["#e0b36a", "#8fc09a", "#c0a6d4", "#e49a8f", "#8fb9d0"];

/** A soft tinted patch with a thin hand-drawn outline, under the plants. */
export const ZonePatch = memo(function ZonePatch({ item, foot, ink, w, d }: PlaceProps) {
  const u = larger(w, d) / 100;
  const rnd = rng(`zone:${item.id}`);
  const tint = ZONE_TINTS[Math.floor(rnd() * ZONE_TINTS.length)];
  const later = item.when === "later";
  const box = wobblyBox(foot.cx - foot.rx, foot.cy - foot.ry, foot.rx * 2, foot.ry * 2, rnd, 0.3 * u, Math.min(foot.ry * 0.3, 2 * u));
  return (
    <g pointerEvents="none" data-item={item.id} data-zone="true">
      <path
        d={box}
        fill={ink ? "#ffffff" : tint}
        fillOpacity={ink ? 0 : later ? 0.18 : 0.3}
        stroke={ink ? INK : shade(tint, -0.35)}
        strokeOpacity={ink ? 1 : 0.75}
        strokeWidth={n2((ink ? 0.2 : 0.22) * u)}
        strokeLinejoin="round"
        strokeDasharray={ink || later ? `${n2(0.9 * u)} ${n2(0.7 * u)}` : undefined}
      />
      {!ink && !later && <path d={dab(foot.cx - foot.rx * 0.1, foot.cy - foot.ry * 0.1, foot.rx * 0.6, foot.ry * 0.55, rnd, 9, 0.2)} fill={shade(tint, 0.25)} fillOpacity={0.22} />}
    </g>
  );
}, samePlace);

/* ---------------- gate and paths ---------------- */

export const Gate = memo(function Gate({ gate, w, d, ink, art }: { gate: Point; w: number; d: number; ink: boolean; art?: Env["art"] }) {
  const u = larger(w, d) / 100;
  const nearSide = Math.min(gate.x, w - gate.x) < Math.min(gate.y, d - gate.y);
  const gw = nearSide ? 1.5 * u : 4.4 * u;
  const gh = nearSide ? 4.4 * u : 1.5 * u;
  if (!ink && !nearSide && has(art, "gate.0")) {
    // the painted gate stands a little inside the edge, so all of it is on the land
    const y = Math.max(2.4 * u, Math.min(d - 2.4 * u, gate.y));
    return <g pointerEvents="none">{painted(art, "gate.0", gate.x, y, { size: 6 * u })}</g>;
  }
  const a = { x: gate.x + (nearSide ? 0 : -gw / 2), y: gate.y + (nearSide ? -gh / 2 : 0) };
  const b = { x: gate.x + (nearSide ? 0 : gw / 2), y: gate.y + (nearSide ? gh / 2 : 0) };
  return (
    <g pointerEvents="none">
      <rect x={n2(gate.x - gw / 2)} y={n2(gate.y - gh / 2)} width={n2(gw)} height={n2(gh)} rx={n2(0.3 * u)} fill={ink ? "#ffffff" : "#e9b54e"} stroke={pen(ink)} strokeWidth={n2(0.25 * u)} />
      {/* the bars of the gate */}
      <path d={nearSide ? `M${n2(gate.x)} ${n2(a.y)}V${n2(b.y)}` : `M${n2(a.x)} ${n2(gate.y)}H${n2(b.x)}`} stroke={pen(ink)} strokeWidth={n2(0.16 * u)} strokeOpacity={0.7} />
      <circle cx={n2(a.x)} cy={n2(a.y)} r={n2(0.6 * u)} fill={ink ? INK : "#6b4a2b"} />
      <circle cx={n2(b.x)} cy={n2(b.y)} r={n2(0.6 * u)} fill={ink ? INK : "#6b4a2b"} />
    </g>
  );
});

/** Dotted earth paths from the gate to the mound and to the house, a little uneven underfoot. */
export const Paths = memo(function Paths({ gate, targets, w, d, ink }: { gate: Point; targets: { x: number; y: number; stop: number }[]; w: number; d: number; ink: boolean }) {
  const u = larger(w, d) / 100;
  const paths = targets.map((t, i) => {
    const dx = t.x - gate.x;
    const dy = t.y - gate.y;
    const len = Math.hypot(dx, dy) || 1;
    const ex = t.x - (dx / len) * t.stop;
    const ey = t.y - (dy / len) * t.stop;
    const bend = (i % 2 ? -1 : 1) * len * 0.09;
    const qx = (gate.x + ex) / 2 - (dy / len) * bend;
    const qy = (gate.y + ey) / 2 + (dx / len) * bend;
    return `M${n2(gate.x)} ${n2(gate.y)}Q${n2(qx)} ${n2(qy)} ${n2(ex)} ${n2(ey)}`;
  });
  const dd = paths.join("");
  return (
    <g pointerEvents="none" fill="none" strokeLinecap="round">
      {!ink && <path d={dd} stroke="#e9dcb4" strokeWidth={n2(1.5 * u)} strokeOpacity={0.5} />}
      <path d={dd} stroke={ink ? INK : "#a3855a"} strokeWidth={n2((ink ? 0.5 : 0.72) * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.5 * u)}`} strokeOpacity={ink ? 0.85 : 0.95} />
      {!ink && <path d={dd} stroke="#8a6d3b" strokeWidth={n2(0.36 * u)} strokeDasharray={`${n2(0.1 * u)} ${n2(1.5 * u)}`} strokeDashoffset={n2(0.75 * u)} strokeOpacity={0.6} />}
    </g>
  );
});

export { mix };

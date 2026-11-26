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
import type { BuildingLook, Item, Point, Season } from "@shared/wedding/types";
import { larger, lookOf, type Foot } from "./model";

export { lookOf };
import { sameItem, type Env } from "./plants";
import { GOLD, INK, SEPIA, WATER, blobPath, mix, n2, rng, shade } from "./palette";
import { dab, dabs, dotsPath, grownEdge, leafyPath, scatter, shakyLine, tuft, waterHatch, wobblyBox } from "./paint";
import { anyOf, aspectOf, has, painted, type Art } from "./sprites";

interface PlaceProps extends Env {
  item: Item;
  foot: Foot;
}

const samePlace = (a: PlaceProps, b: PlaceProps) =>
  sameItem(a.item, b.item) && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d && a.foot.rx === b.foot.rx && a.foot.ry === b.foot.ry && a.art === b.art && a.pole === b.pole;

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
        {waterEdge(cx, cy, rx, ry, u, item.id, art, season, false)}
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
        {waterEdge(cx, cy, rx, ry, u, item.id, null, season, true)}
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
      {waterEdge(cx, cy, rx, ry, u, item.id, art, season, false)}
    </g>
  );
}, samePlace);

/* ---------------- garden ---------------- */

// the garden is grown three ways and has its own file
export { Garden } from "./gardens";

/* ---------------- the other places ---------------- */

const ROOF_A = "#b9744a";
const ROOF_B = "#a8643d";

/** How many paintings there are of each look, so two homes of one look can differ. */
const HOMES: Record<BuildingLook, number> = { "ceramic-dome": 4, "dome-cluster": 4, earthship: 3, "cob-round": 4, bamboo: 2, timber: 2, pitched: 2 };

/**
 * The plants of a water's edge: moss, reeds, rushes, ferns, marsh flowers and
 * stones, growing out into the meadow unevenly all the way round, thicker on
 * one side than the other. Frost-rimed in winter, small tufts in ink.
 */
export function waterEdge(cx: number, cy: number, rx: number, ry: number, u: number, seed: string, art: Art | null | undefined, season: Season, ink: boolean, amount = 1.3): ReactNode {
  const rnd = rng(`edge:${seed}`);
  const n = Math.max(8, Math.min(54, Math.round(((rx + ry) * Math.PI * amount) / (1.45 * u))));
  const lean = rnd() * 6.28;
  const kind = season === "winter" ? "edge-winter" : "edge";
  const painting = !ink && !!art && !!anyOf(art, kind, rng("probe"));
  const out: ReactNode[] = [];
  let greens = "";
  let blades = "";
  const stones: Point[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.28 + (rnd() - 0.5) * 0.3;
    if (rnd() < 0.14) continue;
    // further out into the meadow on the side the edge leans to
    // most of it hugs the bank; some of it has wandered out into the meadow, further on the side the edge leans to
    const far = (k % 3 === 2 ? 1.14 + rnd() * 0.3 : 0.96 + rnd() * 0.2) + 0.22 * Math.max(0, Math.cos(a - lean)) * rnd();
    const x = cx + Math.cos(a) * rx * far;
    const y = cy + Math.sin(a) * ry * far;
    const size = (1.5 + rnd() * 1.6) * u;
    if (painting) out.push(painted(art!, anyOf(art, kind, rnd) as string, x, y, { size }, k));
    else if (ink) blades += tuft(x, y, 0.8 * u, rnd, 3, 0.8, a);
    else {
      if (k % 5 === 4) stones.push({ x, y });
      greens += dab(x, y, size * 0.42, size * 0.36, rnd, 6, 0.3);
      blades += tuft(x, y, size * 0.6, rnd, 3, 0.9, a);
    }
  }
  if (painting) return out;
  if (ink) return <path d={blades} fill="none" stroke={INK} strokeWidth={n2(0.12 * u)} strokeLinecap="round" />;
  return (
    <>
      <path d={greens} fill={season === "winter" ? "#c9d2c0" : season === "autumn" ? "#9aa552" : "#6f9a4a"} fillOpacity={0.85} />
      <path d={blades} fill="none" stroke={season === "winter" ? "#aab5a2" : "#4f7a3a"} strokeWidth={n2(0.14 * u)} strokeLinecap="round" />
      <path d={dotsPath(stones)} fill="none" stroke="#9a9484" strokeWidth={n2(0.6 * u)} strokeLinecap="round" />
    </>
  );
}

/** Which painting a place uses, and how large it is against the place's footprint. */
function paintingFor(item: Item, rnd: () => number): { name: string; grow: number; fit?: "box" } | null {
  const label = item.label.toLowerCase();
  switch (item.role) {
    case "house":
    case "building": {
      if (item.role === "building" && /green ?house|glass|nursery/.test(label)) return { name: "greenhouse.0", grow: 1.16 };
      const look = lookOf(item) as BuildingLook;
      // the key always shows the first painting of a look; on the land a home is one of several, the same one every time
      const pick = item.id.startsWith("key-") ? 0 : Math.floor(rnd() * HOMES[look]);
      // (a pitched roof is tile or shake: the sod-roofed painting read as a block of hedge, and a living roof is the cob house's)
      if (look === "pitched") return item.role === "house" ? { name: `house.${pick}`, grow: 1.22 } : { name: /workshop|studio|kitchen/.test(label) ? "workshop.0" : "barn.0", grow: 1.16 };
      return { name: `home.${look}.${pick}`, grow: look === "ceramic-dome" ? 1.34 : look === "dome-cluster" ? 1.28 : 1.2 };
    }
    case "sleep-shelter":
      return { name: "sleep.0", grow: 1.12 };
    case "bath":
      return { name: "bath.0", grow: 1.12 };
    case "gazebo":
      return { name: "gazebo.0", grow: 1.14 };
    case "mound":
      return { name: `mound.${Math.floor(rnd() * 2)}`, grow: 1.16 };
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

export const PlaceSymbol = memo(function PlaceSymbol({ item, foot, season, ink, w, d, art, pole = 0 }: PlaceProps) {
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
  // an earthship banks its earth toward the pole and opens its glass to the sun: along its long side, whichever way that lies
  const shipLook = lookOf(item);
  const upright = ry > rx * 1.05;
  const poleX = Math.sin((pole * Math.PI) / 180);
  const poleY = -Math.cos((pole * Math.PI) / 180);
  const shipTurn = shipLook !== "earthship" ? 0 : upright ? (poleX < 0 ? 270 : 90) : poleY > 0.01 ? 180 : 0;
  const turned = (node: ReactNode) => (shipTurn ? <g transform={`rotate(${shipTurn} ${n2(cx)} ${n2(cy)})`}>{node}</g> : node);
  // a living roof is green in summer, fresh in spring, golden in autumn
  const roofTint = !ink && (shipLook === "cob-round" || shipLook === "earthship") ? (season === "autumn" ? "#c9a04a" : season === "spring" ? "#d6e88a" : null) : null;

  /* ---- painted from the atlas ---- */
  if (!ink && art) {
    const p = paintingFor(item, rng(`paint:${item.id}`));
    let out: ReactNode = null;
    if (p && has(art, p.name)) {
      if (p.fit === "box") out = painted(art, p.name, cx, cy, { w: rx * 2 * p.grow, h: ry * 2 * p.grow });
      else {
        // keep the painting's own shape, as large as the footprint allows
        const a = aspectOf(p.name);
        // a painting that will be turned on its side is fitted to the plot the other way round
        const [bx, by] = shipTurn === 90 || shipTurn === 270 ? [ry, rx] : [rx, ry];
        const wide = Math.min(bx * 2, by * 2 * a) * p.grow;
        out = (
          <>
            {turned(
              <>
                <ellipse cx={n2(cx + rx * 0.08)} cy={n2(cy + ry * 0.12)} rx={n2((wide / 2) * 0.96)} ry={n2((wide / a / 2) * 0.96)} fill="#3a3a22" fillOpacity={0.14} />
                {painted(art, p.name, cx, cy, { w: wide, h: wide / a })}
              </>,
            )}
            {roofTint && <path d={dab(cx, cy, Math.min(rx, ry) * 0.62, Math.min(rx, ry) * 0.56, rnd, 9, 0.14)} fill={roofTint} fillOpacity={season === "autumn" ? 0.34 : 0.2} />}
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
            return painted(art, "loghive.0", cx + Math.cos(a) * rx * 0.5, cy + Math.sin(a) * rx * 0.5, { size: Math.max(rx * 0.56, 1.1 * u), turn: i % 2 }, i);
          })}
        </>
      );
    } else if ((item.role === "hens" || item.role === "goats") && has(art, "pen.0")) {
      const house = item.role === "hens" ? (has(art, "henhouse.1") ? "henhouse.1" : "henhouse.0") : has(art, "goatshed.1") ? "goatshed.1" : "goatshed.0";
      out = (
        <>
          {painted(art, "pen.0", cx, cy, { size: rx * 2.16 })}
          {has(art, house) && painted(art, house, cx - rx * 0.12, cy - rx * 0.14, { size: rx * 0.86 })}
          <path d={dotsPath(scatter(cx + rx * 0.2, cy + rx * 0.3, rx * 0.5, rnd, item.role === "hens" ? 4 : 2, 0.8))} stroke={item.role === "hens" ? "#7a5230" : "#f3ede0"} strokeWidth={n2(rx * (item.role === "hens" ? 0.13 : 0.2))} strokeLinecap="round" fill="none" />
        </>
      );
    }
    if (out) {
      return (
        <g pointerEvents="none" data-item={item.id} data-look={lookOf(item)} opacity={later ? 0.65 : undefined}>
          {out}
          {season === "winter" && lookOf(item) && <path d={dab(cx - rx * 0.12, cy - ry * 0.16, Math.min(rx, ry) * 0.6, Math.min(rx, ry) * 0.48, rnd, 8, 0.2)} fill="#f8fafa" fillOpacity={0.55} />}
          {later && <ellipse cx={n2(cx)} cy={n2(cy)} rx={n2(rx * 1.05)} ry={n2(ry * 1.05)} fill="none" stroke={SEPIA} strokeWidth={sw} strokeDasharray={dash} />}
        </g>
      );
    }
  }

  /* ---- pen and wash in plain shapes, and ink ---- */
  const shadow = (dd: string) => (ink ? null : <path d={dd} fill="#3a3a22" fillOpacity={0.14} transform={`translate(${n2(0.35 * u)} ${n2(0.45 * u)})`} />);
  const look = lookOf(item);
  if (look && look !== "pitched") {
    const R = Math.min(rx, ry) * 1.08;
    const white = "#ffffff";
    const line = { fill: "none", stroke: ln, strokeWidth: n2(sw * 0.5), strokeOpacity: ink ? 0.8 : 0.5 };
    const glass = ink ? white : "#cfe6ea";
    const skylight = (x: number, y: number, r: number, k?: number) => <circle key={k} cx={n2(x)} cy={n2(y)} r={n2(r)} fill={glass} stroke={ln} strokeWidth={n2(sw * 0.6)} />;
    const spiral = (x: number, y: number, r: number, arms: number) => {
      let dd = "";
      const a0 = rnd() * 6.28;
      for (let i = 0; i < arms; i++) {
        const a = a0 + (i / arms) * 6.28;
        dd += `M${n2(x + Math.cos(a) * r * 0.2)} ${n2(y + Math.sin(a) * r * 0.2)}Q${n2(x + Math.cos(a + 0.7) * r * 0.62)} ${n2(y + Math.sin(a + 0.7) * r * 0.62)} ${n2(x + Math.cos(a + 1.1) * r * 0.95)} ${n2(y + Math.sin(a + 1.1) * r * 0.95)}`;
      }
      return dd;
    };
    const living = (x: number, y: number, r: number) => (ink ? null : <path d={dabs(x, y, r, rnd, 6, 0.3, 0.6)} fill={season === "winter" ? "#d9dccb" : season === "autumn" ? "#a9a552" : "#7fae56"} fillOpacity={0.75} />);
    if (look === "ceramic-dome" || look === "dome-cluster") {
      // glazed ceramic: a dome with a pattern flowing out from a round skylight; a cluster is two or three, joined
      const glaze = ink ? white : ["#bfd9c9", "#f0e6c8", "#a9d6d2", "#e3a37c"][Math.floor(rnd() * 4)];
      const domes = look === "dome-cluster" ? [[cx - R * 0.22, cy - R * 0.1, R * 0.72], [cx + R * 0.52, cy + R * 0.34, R * 0.46], [cx - R * 0.5, cy + R * 0.52, R * 0.36]] : [[cx, cy, R]];
      body = (
        <>
          {domes.map(([x, y, r], i) => (
            <g key={i}>
              {shadow(dab(x, y, r, r, rnd, 10, 0.02))}
              <path d={dab(x, y, r, r * 0.98, rnd, 12, 0.02)} fill={glaze} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
              {!ink && <path d={dab(x - r * 0.2, y - r * 0.22, r * 0.5, r * 0.46, rnd, 8, 0.1)} fill="#ffffff" fillOpacity={0.4} />}
              <path d={spiral(x, y, r, look === "dome-cluster" ? 5 : 8)} {...line} strokeLinecap="round" />
              {skylight(x, y, r * 0.2)}
            </g>
          ))}
          {look === "ceramic-dome" && <circle cx={n2(cx + R * 1.12)} cy={n2(cy + R * 0.5)} r={n2(R * 0.14)} fill={ink ? white : "#8cc0cd"} stroke={ln} strokeWidth={n2(sw * 0.6)} />}
        </>
      );
    } else if (look === "earthship") {
      // earth banked up on one long side, a band of glass on the other, a planted roof between
      const berm = dab(cx, cy - ry * 0.12, rx * 1.08, ry * 1.0, rnd, 12, 0.05);
      let panes = "";
      for (let i = 1; i < 9; i++) panes += `M${n2(x0 + (i / 9) * rx * 2)} ${n2(cy + ry * 0.52)}V${n2(cy + ry * 0.92)}`;
      body = (
        <>
          {shadow(berm)}
          <path d={berm} fill={ink ? white : "#c2b48a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <path d={wobblyBox(x0 + rx * 0.14, y0 + ry * 0.2, rx * 1.72, ry * 1.3, rnd, 0.06 * u, 0.5 * u)} fill={ink ? white : season === "winter" ? "#d9dccb" : "#8fb062"} stroke={ln} strokeWidth={n2(sw * 0.6)} />
          {living(cx, cy - ry * 0.1, Math.min(rx, ry) * 0.9)}
          <path d={`M${n2(x0 + rx * 0.06)} ${n2(cy + ry * 0.52)}H${n2(x0 + rx * 1.94)}V${n2(cy + ry * 0.92)}H${n2(x0 + rx * 0.06)}Z`} fill={glass} stroke={ln} strokeWidth={n2(sw * 0.7)} />
          <path d={panes} {...line} />
          {skylight(cx - rx * 0.4, cy - ry * 0.2, ry * 0.14, 1)}
          {skylight(cx + rx * 0.4, cy - ry * 0.2, ry * 0.14, 2)}
        </>
      );
    } else if (look === "cob-round") {
      const disc = dab(cx, cy, R, R * 0.97, rnd, 11, 0.05);
      body = (
        <>
          {shadow(disc)}
          <path d={disc} fill={ink ? white : "#c9a77a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <path d={dab(cx, cy, R * 0.84, R * 0.82, rnd, 10, 0.06)} fill={ink ? white : season === "winter" ? "#d9dccb" : season === "autumn" ? "#a9a552" : "#8fb062"} stroke={ln} strokeWidth={n2(sw * 0.5)} strokeOpacity={0.6} />
          {living(cx, cy, R * 0.8)}
          {ink && <path d={dotsPath(scatter(cx, cy, R, rnd, 7, 0.7))} stroke={INK} strokeWidth={n2(sw * 1.2)} strokeLinecap="round" fill="none" />}
          {skylight(cx, cy, R * 0.16)}
        </>
      );
    } else if (look === "bamboo") {
      // a roof woven of split bamboo: eight sides, a spiral of ribs
      let oct = "";
      const a0 = rnd() * 0.8;
      for (let i = 0; i < 8; i++) oct += `${i ? "L" : "M"}${n2(cx + Math.cos(a0 + (i / 8) * 6.28) * R)} ${n2(cy + Math.sin(a0 + (i / 8) * 6.28) * R)}`;
      oct += "Z";
      body = (
        <>
          {shadow(oct)}
          <path d={oct} fill={ink ? white : "#dcbc7c"} stroke={ln} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />
          <path d={spiral(cx, cy, R, 8)} fill="none" stroke={ink ? INK : "#6f8f3f"} strokeWidth={n2(sw * 0.8)} strokeLinecap="round" />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(R * 0.62)} {...line} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(R * 0.12)} fill={ink ? INK : "#5e4329"} />
        </>
      );
    } else {
      // a timber roundhouse: rings of shakes falling away from a small cap
      const disc = dab(cx, cy, R, R * 0.98, rnd, 12, 0.025);
      let spokes = "";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + rnd() * 0.2;
        spokes += `M${n2(cx + Math.cos(a) * R * 0.16)} ${n2(cy + Math.sin(a) * R * 0.16)}L${n2(cx + Math.cos(a) * R * 0.94)} ${n2(cy + Math.sin(a) * R * 0.94)}`;
      }
      body = (
        <>
          {shadow(disc)}
          <path d={disc} fill={ink ? white : "#b08355"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(R * 0.64)} {...line} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(R * 0.36)} {...line} />
          <path d={spokes} {...line} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(R * 0.13)} fill={ink ? INK : "#5e4329"} />
        </>
      );
    }
    if (shipLook === "earthship" && shipTurn === 180) body = turned(body);
    if (!ink && season === "winter") body = <>{body}<path d={dab(cx - rx * 0.12, cy - ry * 0.16, Math.min(rx, ry) * 0.62, Math.min(rx, ry) * 0.5, rnd, 8, 0.2)} fill="#f8fafa" fillOpacity={0.6} /></>;
  } else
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
                <ellipse cx={n2(hx)} cy={n2(hy)} rx={n2(rx * 0.07)} ry={n2(rx * 0.05)} fill={ink ? "#ffffff" : "#7a5230"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
                <circle cx={n2(hx + rx * 0.06)} cy={n2(hy - rx * 0.03)} r={n2(rx * 0.03)} fill={ink ? "#ffffff" : "#7a5230"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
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
    <g pointerEvents="none" data-item={item.id} data-look={look} opacity={later ? 0.7 : undefined}>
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
  // a named area is a grown shape that still fills its width and height, never a ruled box
  const box = grownEdge(foot.cx, foot.cy, foot.rx * 1.01, foot.ry * 1.02, rnd, 14, 0.05, 0.42);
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
  if (!ink && nearSide && has(art, "gate.0")) return <g pointerEvents="none">{painted(art, "gate.0", gate.x, gate.y, { size: 6.4 * u, turn: 1 })}</g>;
  if (!ink && !nearSide && has(art, "gate.0")) {
    // the gate is a bar between two posts, seen from above, lying along the edge it closes
    return (
      <g pointerEvents="none">
        {/* the trodden threshold, so the way in can be found at a glance */}
        <ellipse cx={n2(gate.x)} cy={n2(gate.y)} rx={n2(3.6 * u)} ry={n2(1.7 * u)} fill="#ead9b0" fillOpacity={0.85} />
        {/* two posts with a living arch between them */}
        {painted(art, "gate.0", gate.x, gate.y, { size: 7.4 * u })}
      </g>
    );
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

/**
 * Earth paths from the gate to the mound and to the house: each bends one way
 * and then the other, as a path worn by walking does, and is laid with
 * stepping stones of uneven size, never a ruled chain of dots.
 */
export const Paths = memo(function Paths({ gate, targets, w, d, ink }: { gate: Point; targets: { x: number; y: number; stop: number }[]; w: number; d: number; ink: boolean }) {
  const u = larger(w, d) / 100;
  const rnd = rng(`paths:${n2(gate.x)},${n2(gate.y)}`);
  let dd = "";
  let stones = "";
  targets.forEach((t, i) => {
    const dx = t.x - gate.x;
    const dy = t.y - gate.y;
    const len = Math.hypot(dx, dy) || 1;
    const ex = t.x - (dx / len) * t.stop;
    const ey = t.y - (dy / len) * t.stop;
    const sway = (i % 2 ? -1 : 1) * Math.min(len * 0.13, 7 * u);
    const nx = -dy / len;
    const ny = dx / len;
    // a slight S: out to one side, back across to the other
    const c1 = { x: gate.x + (ex - gate.x) * 0.3 + nx * sway, y: gate.y + (ey - gate.y) * 0.3 + ny * sway };
    const c2 = { x: gate.x + (ex - gate.x) * 0.7 - nx * sway * 0.8, y: gate.y + (ey - gate.y) * 0.7 - ny * sway * 0.8 };
    dd += `M${n2(gate.x)} ${n2(gate.y)}C${n2(c1.x)} ${n2(c1.y)} ${n2(c2.x)} ${n2(c2.y)} ${n2(ex)} ${n2(ey)}`;
    const steps = Math.max(3, Math.round(len / (1.7 * u)));
    for (let k = 1; k < steps; k++) {
      const q = (k + (rnd() - 0.5) * 0.36) / steps;
      const m = 1 - q;
      const x = m * m * m * gate.x + 3 * m * m * q * c1.x + 3 * m * q * q * c2.x + q * q * q * ex + (rnd() - 0.5) * 0.36 * u;
      const y = m * m * m * gate.y + 3 * m * m * q * c1.y + 3 * m * q * q * c2.y + q * q * q * ey + (rnd() - 0.5) * 0.36 * u;
      const size = (0.34 + rnd() * 0.3) * u;
      stones += dab(x, y, size, size * (0.7 + rnd() * 0.3), rnd, 6, 0.2);
    }
  });
  return (
    <g pointerEvents="none" className="wr-paths" strokeLinecap="round">
      {!ink && <path d={dd} fill="none" stroke="#e9dcb4" strokeWidth={n2(1.7 * u)} strokeOpacity={0.5} />}
      <path d={stones} fill={ink ? "#ffffff" : "#cbbd9c"} stroke={ink ? INK : "#7a6540"} strokeOpacity={ink ? 0.9 : 0.7} strokeWidth={n2((ink ? 0.12 : 0.09) * u)} strokeLinejoin="round" />
    </g>
  );
});

export { mix };

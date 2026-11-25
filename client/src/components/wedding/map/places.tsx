/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The places on the land (pond, garden, house, mound, gazebo and the rest),
 * the gate and the dotted paths. Each is a small ink and wash drawing in
 * plain shapes, sized in meters, so the same code draws a backyard and a
 * hectare. Nothing here uses a filter.
 */

import { memo, type ReactNode } from "react";
import type { Item, Point, Season } from "@shared/wedding/types";
import { larger, type Foot } from "./model";
import { sameItem, type Env } from "./plants";
import { GOLD, INK, WATER, blobPath, mix, n2, rng, shade } from "./palette";

interface PlaceProps extends Env {
  item: Item;
  foot: Foot;
}

const samePlace = (a: PlaceProps, b: PlaceProps) =>
  sameItem(a.item, b.item) && a.season === b.season && a.ink === b.ink && a.w === b.w && a.d === b.d && a.foot.rx === b.foot.rx && a.foot.ry === b.foot.ry;

/* ---------------- pond ---------------- */

export const Pond = memo(function Pond({ item, foot, season, ink, w, d }: PlaceProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const rnd = rng(`pond:${item.id}`);
  const later = item.when === "later";
  const lilies: ReactNode[] = [];
  if (!ink && season !== "winter") {
    const count = Math.max(3, Math.min(9, Math.round((rx * ry) / 14)));
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const k = Math.sqrt(rnd()) * 0.68;
      const x = cx + Math.cos(a) * rx * k;
      const y = cy + Math.sin(a) * ry * k;
      lilies.push(
        <g key={i}>
          <circle cx={n2(x)} cy={n2(y)} r={n2(0.7 * u)} fill="#8fb37a" opacity={0.85} />
          {rnd() < 0.7 && <circle cx={n2(x + 0.15 * u)} cy={n2(y - 0.15 * u)} r={n2(0.32 * u)} fill="#f7f1e3" stroke="#d8a8b5" strokeWidth={n2(0.1 * u)} />}
        </g>,
      );
    }
  }
  const waves = ink
    ? [-0.35, 0, 0.35].map((k, i) => (
        <path key={i} d={`M${n2(cx - rx * 0.35)} ${n2(cy + ry * k)}q${n2(rx * 0.17)} ${n2(-ry * 0.12)} ${n2(rx * 0.35)} 0t${n2(rx * 0.35)} 0`} fill="none" stroke={INK} strokeWidth={n2(0.15 * u)} opacity={0.6} />
      ))
    : null;
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : 1}>
      <path
        d={blobPath(cx, cy, rx, ry, `pond:${item.id}`)}
        fill={ink ? WATER.ink : season === "winter" ? WATER.ice : WATER.shallow}
        stroke={ink ? INK : WATER.edge}
        strokeWidth={n2((ink ? 0.25 : 0.4) * u)}
        strokeDasharray={later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined}
      />
      {!ink && <path d={blobPath(cx + rx * 0.04, cy + ry * 0.05, rx * 0.62, ry * 0.6, `deep:${item.id}`, 0.1)} fill={season === "winter" ? "#a9c8cf" : WATER.deep} opacity={0.5} />}
      {!ink && <ellipse cx={n2(cx - rx * 0.28)} cy={n2(cy - ry * 0.34)} rx={n2(rx * 0.3)} ry={n2(ry * 0.1)} fill="#ffffff" opacity={0.28} transform={`rotate(-12 ${n2(cx - rx * 0.28)} ${n2(cy - ry * 0.34)})`} />}
      {lilies}
      {waves}
    </g>
  );
}, samePlace);

/* ---------------- garden ---------------- */

export const Garden = memo(function Garden({ item, foot, season, ink, w, d }: PlaceProps) {
  const u = larger(w, d) / 100;
  const x0 = foot.cx - foot.rx;
  const y0 = foot.cy - foot.ry;
  const gw = foot.rx * 2;
  const gh = foot.ry * 2;
  const rnd = rng(`garden:${item.id}`);
  const later = item.when === "later";
  const beds: ReactNode[] = [];
  const gap = Math.max(1.1 * u, gh / 7);
  for (let y = y0 + gap; y < y0 + gh - gap * 0.4; y += gap) {
    beds.push(<line key={y} x1={n2(x0 + 0.7 * u)} x2={n2(x0 + gw - 0.7 * u)} y1={n2(y)} y2={n2(y)} stroke={ink ? INK : season === "winter" ? "#a8946a" : "#7b9a45"} strokeWidth={n2(0.2 * u)} strokeLinecap="round" opacity={ink ? 0.55 : 0.6} strokeDasharray={ink ? `${n2(0.8 * u)} ${n2(0.6 * u)}` : undefined} />);
  }
  const palette: Record<Season, string[]> = {
    spring: ["#f6d9e4", "#fffaf0", "#b49ac9", "#e9c46a"],
    summer: ["#d0663f", "#e9b54e", "#b49ac9", "#fffaf0"],
    autumn: ["#c9893a", "#b8562f", "#d9a23a", "#8e3b5a"],
    winter: [],
  };
  const dots: ReactNode[] = [];
  if (!ink) {
    palette[season].forEach((c, ci) => {
      const n = Math.max(4, Math.min(14, Math.round((gw * gh) / 22)));
      let dd = "";
      for (let i = 0; i < n; i++) dd += `M${n2(x0 + 0.8 * u + rnd() * (gw - 1.6 * u))} ${n2(y0 + 0.8 * u + rnd() * (gh - 1.6 * u))}h0`;
      dots.push(<path key={ci} d={dd} stroke={c} strokeWidth={n2(0.62 * u)} strokeLinecap="round" fill="none" />);
    });
  }
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.6 : 1}>
      <rect
        x={n2(x0)}
        y={n2(y0)}
        width={n2(gw)}
        height={n2(gh)}
        rx={n2(Math.min(1.4 * u, gh / 4))}
        fill={ink ? "#ffffff" : season === "winter" ? "#d6cdb0" : "#a9c56e"}
        fillOpacity={0.92}
        stroke={ink ? INK : "#6c8a3d"}
        strokeWidth={n2((ink ? 0.25 : 0.2) * u)}
        strokeDasharray={later ? `${n2(1.2 * u)} ${n2(0.8 * u)}` : undefined}
      />
      {beds}
      {dots}
    </g>
  );
}, samePlace);

/* ---------------- the other places ---------------- */

const ROOF_A = "#b9744a";
const ROOF_B = "#a8643d";

export const PlaceSymbol = memo(function PlaceSymbol({ item, foot, season, ink, w, d }: PlaceProps) {
  const u = larger(w, d) / 100;
  const { cx, cy, rx, ry } = foot;
  const sw = n2((ink ? 0.25 : 0.2) * u);
  const later = item.when === "later";
  const dash = later ? `${n2(0.9 * u)} ${n2(0.6 * u)}` : undefined;
  const ln = INK;
  const rnd = rng(`place:${item.id}`);
  const x0 = cx - rx;
  const y0 = cy - ry;
  let body: ReactNode = null;

  switch (item.role) {
    case "house":
      body = (
        <>
          <rect x={n2(x0)} y={n2(y0)} width={n2(rx * 2)} height={n2(ry * 2)} rx={n2(0.5 * u)} fill={ink ? "#ffffff" : "#d9b27c"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <path d={`M${n2(x0)} ${n2(y0)}h${n2(rx * 2)}v${n2(ry)}h${n2(-rx * 2)}z`} fill={ROOF_A} opacity={0.92} />}
          {!ink && <path d={`M${n2(x0)} ${n2(cy)}h${n2(rx * 2)}v${n2(ry)}h${n2(-rx * 2)}z`} fill={ROOF_B} opacity={0.92} />}
          <line x1={n2(x0)} x2={n2(x0 + rx * 2)} y1={n2(cy)} y2={n2(cy)} stroke={ln} strokeWidth={n2(sw * 0.8)} />
          <rect x={n2(cx + rx * 0.45)} y={n2(y0 + ry * 0.2)} width={n2(rx * 0.22)} height={n2(ry * 0.3)} fill={ink ? "#ffffff" : "#8a6d3b"} stroke={ln} strokeWidth={n2(sw * 0.6)} />
        </>
      );
      break;
    case "mound":
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#c9b68a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <circle cx={n2(cx - rx * 0.12)} cy={n2(cy - rx * 0.12)} r={n2(rx * 0.7)} fill="#dccaa0" opacity={0.7} />}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.46)} fill="none" stroke={ln} strokeWidth={n2(sw * 0.8)} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.1)} fill={ln} />
        </>
      );
      break;
    case "gazebo": {
      const n = 10;
      const leaf = season === "autumn" ? "#b8863a" : season === "winter" ? "#8b9a7a" : "#3f6b3c";
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.82)} fill={ink ? "#ffffff" : "#f1e6c8"} stroke={ln} strokeWidth={n2(sw * 0.7)} strokeDasharray={dash} />
          {Array.from({ length: n }, (_, i) => {
            if (i === 2) return null; // the doorway
            const a = (i / n) * Math.PI * 2;
            return <circle key={i} cx={n2(cx + Math.cos(a) * rx * 0.82)} cy={n2(cy + Math.sin(a) * rx * 0.82)} r={n2(rx * 0.2)} fill={ink ? "#ffffff" : leaf} stroke={ink ? ln : shade(leaf, -0.3)} strokeWidth={n2(sw * 0.6)} opacity={0.95} />;
          })}
        </>
      );
      break;
    }
    case "sleep-shelter":
      body = (
        <>
          <rect x={n2(x0)} y={n2(y0)} width={n2(rx * 2)} height={n2(ry * 2)} rx={n2(Math.min(ry * 0.5, 1.4 * u))} fill={ink ? "#ffffff" : "#e3cf9a"} stroke={ink ? ln : "#2f5236"} strokeWidth={n2(sw * 1.4)} strokeDasharray={dash} />
          {[-0.5, 0, 0.5].map((k) => (
            <line key={k} x1={n2(cx + k * rx * 1.2 - ry * 0.4)} y1={n2(cy + ry * 0.55)} x2={n2(cx + k * rx * 1.2 + ry * 0.4)} y2={n2(cy - ry * 0.55)} stroke={ln} strokeWidth={n2(sw * 0.6)} opacity={0.6} />
          ))}
        </>
      );
      break;
    case "bath":
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#c99a6b"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <circle cx={n2(cx - rx * 0.2)} cy={n2(cy - rx * 0.2)} r={n2(rx * 0.55)} fill="#dcb386" opacity={0.8} />}
          <path d={`M${n2(cx - rx * 0.28)} ${n2(cy + rx)}a${n2(rx * 0.28)} ${n2(rx * 0.3)} 0 0 1 ${n2(rx * 0.56)} 0`} fill={ink ? "#ffffff" : "#6b4a2b"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
        </>
      );
      break;
    case "hives": {
      const hives = Math.max(2, Math.min(6, item.qty));
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#dfeab8"} fillOpacity={0.55} stroke={ln} strokeWidth={n2(sw * 0.7)} strokeDasharray={`${n2(Math.min(0.8 * u, rx * 0.16))} ${n2(Math.min(0.7 * u, rx * 0.14))}`} opacity={0.85} />
          {Array.from({ length: hives }, (_, i) => {
            const a = (i / hives) * Math.PI * 2 + 0.5;
            const hx = cx + Math.cos(a) * rx * 0.5;
            const hy = cy + Math.sin(a) * rx * 0.5;
            return <rect key={i} x={n2(hx - rx * 0.17)} y={n2(hy - rx * 0.13)} width={n2(rx * 0.34)} height={n2(rx * 0.26)} rx={n2(rx * 0.08)} fill={ink ? "#ffffff" : "#e9b54e"} stroke={ln} strokeWidth={n2(sw * 0.8)} />;
          })}
        </>
      );
      break;
    }
    case "hens":
    case "goats": {
      const goats = item.role === "goats";
      const ring = ink ? ln : "#557f45";
      const n = goats ? 2 : 3;
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#e4efc6"} fillOpacity={0.55} stroke={ring} strokeWidth={n2(sw * 3.4)} strokeDasharray={`${n2(Math.min(0.5 * u, rx * 0.1))} ${n2(Math.min(0.5 * u, rx * 0.1))}`} />
          <rect x={n2(cx - rx * 0.32)} y={n2(cy - rx * 0.18)} width={n2(rx * 0.64)} height={n2(rx * 0.4)} rx={n2(rx * 0.05)} fill={ink ? "#ffffff" : "#e3cf9a"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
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
          {!ink && <ellipse cx={n2(cx - rx * 0.16)} cy={n2(cy - rx * 0.18)} rx={n2(rx * 0.18)} ry={n2(rx * 0.08)} fill="#ffffff" opacity={0.45} />}
        </>
      );
      break;
    case "tank":
      body = (
        <>
          <line x1={n2(cx + rx * 0.9)} x2={n2(cx + rx * 1.35)} y1={n2(cy)} y2={n2(cy)} stroke={ln} strokeWidth={n2(sw * 1.6)} strokeLinecap="round" />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#a9bcc2"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.78)} fill="none" stroke={ln} strokeWidth={n2(sw * 0.6)} opacity={0.7} />
          {[0, 1, 2, 3].map((i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            return <line key={i} x1={n2(cx + Math.cos(a) * rx * 0.3)} y1={n2(cy + Math.sin(a) * rx * 0.3)} x2={n2(cx + Math.cos(a) * rx * 0.78)} y2={n2(cy + Math.sin(a) * rx * 0.78)} stroke={ln} strokeWidth={n2(sw * 0.5)} opacity={0.5} />;
          })}
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.26)} fill={ink ? "#ffffff" : "#dce6e8"} stroke={ln} strokeWidth={n2(sw * 0.7)} />
        </>
      );
      break;
    case "greywater": {
      const tufts = Math.max(3, Math.min(9, Math.round((rx * 2) / (1.1 * u))));
      const reeds: ReactNode[] = [];
      for (let i = 0; i < tufts; i++) {
        const x = x0 + ((i + 0.5) / tufts) * rx * 2;
        const by = cy + ry * 0.55;
        const hgt = ry * (0.9 + rnd() * 0.5);
        for (const lean of [-0.18, 0, 0.18]) reeds.push(<line key={`${i}${lean}`} x1={n2(x)} y1={n2(by)} x2={n2(x + lean * hgt)} y2={n2(by - hgt)} stroke={ink ? ln : "#6b8a3a"} strokeWidth={n2(sw * 0.7)} strokeLinecap="round" />);
        reeds.push(<ellipse key={`h${i}`} cx={n2(x)} cy={n2(by - hgt)} rx={n2(Math.max(0.12 * u, ry * 0.08))} ry={n2(Math.max(0.3 * u, ry * 0.2))} fill={ink ? "#ffffff" : "#8a6d3b"} stroke={ink ? ln : "none"} strokeWidth={n2(sw * 0.5)} />);
      }
      body = (
        <>
          <rect x={n2(x0)} y={n2(y0)} width={n2(rx * 2)} height={n2(ry * 2)} rx={n2(Math.min(ry * 0.4, 0.8 * u))} fill={ink ? "#ffffff" : "#d5e3b0"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <path d={`M${n2(x0 + rx * 0.1)} ${n2(cy + ry * 0.6)}q${n2(rx * 0.16)} ${n2(-ry * 0.2)} ${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0t${n2(rx * 0.32)} 0`} fill="none" stroke={ink ? ln : WATER.edge} strokeWidth={n2(sw * 0.8)} strokeLinecap="round" opacity={0.8} />
          {reeds}
        </>
      );
      break;
    }
    case "blackwater": {
      const s = Math.min(rx, ry) * 0.85;
      body = (
        <>
          <rect x={n2(cx - s)} y={n2(cy - s)} width={n2(s * 2)} height={n2(s * 2)} rx={n2(s * 0.12)} fill={ink ? "#ffffff" : "#9a7b4f"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <path d={`M${n2(cx - s)} ${n2(cy - s)}L${n2(cx)} ${n2(cy)}L${n2(cx + s)} ${n2(cy - s)}Z`} fill="#b8975f" opacity={0.85} />}
          <path d={`M${n2(cx - s)} ${n2(cy - s)}L${n2(cx + s)} ${n2(cy + s)}M${n2(cx + s)} ${n2(cy - s)}L${n2(cx - s)} ${n2(cy + s)}`} stroke={ln} strokeWidth={n2(sw * 0.7)} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(s * 0.2)} fill={ink ? ln : "#5e4329"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
        </>
      );
      break;
    }
    case "compost":
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "#ffffff" : "#7a5a3a"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx * 0.62)} fill="none" stroke={ink ? ln : "#5e4329"} strokeWidth={n2(sw * 0.8)} strokeDasharray={ink ? `${n2(rx * 0.2)} ${n2(rx * 0.14)}` : undefined} />
          {Array.from({ length: 9 }, (_, i) => {
            const a = rnd() * Math.PI * 2;
            const k = Math.sqrt(rnd()) * 0.78;
            return <circle key={i} cx={n2(cx + Math.cos(a) * rx * k)} cy={n2(cy + Math.sin(a) * rx * k)} r={n2(rx * 0.06)} fill={ink ? ln : i % 3 === 0 ? "#6f9440" : "#e9c46a"} />;
          })}
        </>
      );
      break;
    case "habitat": {
      const bundle = /\b(bundle|bundles|brush|sticks?|insect|bug|bee|bees|pile|log|logs|hotel)\b/i.test(item.label);
      body = (
        <>
          <circle cx={n2(cx)} cy={n2(cy)} r={n2(rx)} fill={ink ? "none" : "#dfeab8"} fillOpacity={0.55} stroke={ln} strokeWidth={n2(sw * 0.6)} strokeDasharray={`${n2(rx * 0.16)} ${n2(rx * 0.12)}`} opacity={0.8} />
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
              <circle cx={n2(cx)} cy={n2(cy + rx * 0.08)} r={n2(rx * 0.17)} fill={ln} />
            </>
          )}
        </>
      );
      break;
    }
    case "building":
      body = (
        <>
          <rect x={n2(x0)} y={n2(y0)} width={n2(rx * 2)} height={n2(ry * 2)} rx={n2(0.4 * u)} fill={ink ? "#ffffff" : "#cfc3ab"} stroke={ln} strokeWidth={sw} strokeDasharray={dash} />
          {!ink && <rect x={n2(x0 + rx * 0.12)} y={n2(y0 + ry * 0.12)} width={n2(rx * 1.76)} height={n2(ry * 1.76)} rx={n2(0.3 * u)} fill="#8f7a62" opacity={0.92} />}
          <line x1={n2(x0 + rx * 0.12)} x2={n2(x0 + rx * 1.88)} y1={n2(cy)} y2={n2(cy)} stroke={ink ? ln : "#d8cbb2"} strokeWidth={n2(sw * 0.9)} />
          <rect x={n2(cx - rx * 0.12)} y={n2(cy + ry * 0.62)} width={n2(rx * 0.24)} height={n2(ry * 0.38)} fill={ink ? "#ffffff" : "#5e4b36"} stroke={ln} strokeWidth={n2(sw * 0.5)} />
        </>
      );
      break;
    default:
      // a gift that also has a spot on the land: a small pale diamond
      body = <rect x={n2(cx - rx * 0.72)} y={n2(cy - rx * 0.72)} width={n2(rx * 1.44)} height={n2(rx * 1.44)} rx={n2(0.3 * u)} transform={`rotate(45 ${n2(cx)} ${n2(cy)})`} fill={ink ? "#ffffff" : "#fff4c9"} stroke={ink ? ln : GOLD} strokeWidth={sw} strokeDasharray={dash} />;
  }
  return (
    <g pointerEvents="none" data-item={item.id} opacity={later ? 0.7 : 1}>
      {body}
    </g>
  );
}, samePlace);

/* ---------------- a named area ---------------- */

const ZONE_TINTS = ["#e0b36a", "#8fc09a", "#c0a6d4", "#e49a8f", "#8fb9d0"];

/** A soft tinted patch with a thin outline, drawn under the plants. */
export const ZonePatch = memo(function ZonePatch({ item, foot, ink, w, d }: PlaceProps) {
  const u = larger(w, d) / 100;
  const tint = ZONE_TINTS[Math.floor(rng(`zone:${item.id}`)() * ZONE_TINTS.length)];
  const later = item.when === "later";
  return (
    <g pointerEvents="none" data-item={item.id} data-zone="true">
      <rect
        x={n2(foot.cx - foot.rx)}
        y={n2(foot.cy - foot.ry)}
        width={n2(foot.rx * 2)}
        height={n2(foot.ry * 2)}
        rx={n2(Math.min(foot.ry * 0.3, 2 * u))}
        fill={ink ? "#ffffff" : tint}
        fillOpacity={ink ? 0 : later ? 0.18 : 0.3}
        stroke={ink ? INK : shade(tint, -0.35)}
        strokeOpacity={ink ? 1 : 0.75}
        strokeWidth={n2((ink ? 0.2 : 0.22) * u)}
        strokeDasharray={ink || later ? `${n2(0.9 * u)} ${n2(0.7 * u)}` : undefined}
      />
    </g>
  );
}, samePlace);

/* ---------------- gate and paths ---------------- */

export const Gate = memo(function Gate({ gate, w, d, ink }: { gate: Point; w: number; d: number; ink: boolean }) {
  const u = larger(w, d) / 100;
  const nearSide = Math.min(gate.x, w - gate.x) < Math.min(gate.y, d - gate.y);
  const gw = nearSide ? 1.7 * u : 4.2 * u;
  const gh = nearSide ? 4.2 * u : 1.7 * u;
  return (
    <g pointerEvents="none">
      <rect x={n2(gate.x - gw / 2)} y={n2(gate.y - gh / 2)} width={n2(gw)} height={n2(gh)} rx={n2(0.3 * u)} fill={ink ? "#ffffff" : "#e9b54e"} stroke={INK} strokeWidth={n2(0.25 * u)} />
      <circle cx={n2(gate.x + (nearSide ? 0 : -gw / 2))} cy={n2(gate.y + (nearSide ? -gh / 2 : 0))} r={n2(0.55 * u)} fill={INK} />
      <circle cx={n2(gate.x + (nearSide ? 0 : gw / 2))} cy={n2(gate.y + (nearSide ? gh / 2 : 0))} r={n2(0.55 * u)} fill={INK} />
    </g>
  );
});

/** Dotted paths from the gate to the mound and to the house. */
export const Paths = memo(function Paths({ gate, targets, w, d, ink }: { gate: Point; targets: { x: number; y: number; stop: number }[]; w: number; d: number; ink: boolean }) {
  const u = larger(w, d) / 100;
  return (
    <g pointerEvents="none" fill="none" stroke={ink ? INK : "#a88b5c"} strokeWidth={n2(0.7 * u)} strokeLinecap="round" strokeDasharray={`${n2(0.1 * u)} ${n2(1.5 * u)}`} opacity={ink ? 0.8 : 0.9}>
      {targets.map((t, i) => {
        const dx = t.x - gate.x;
        const dy = t.y - gate.y;
        const len = Math.hypot(dx, dy) || 1;
        const ex = t.x - (dx / len) * t.stop;
        const ey = t.y - (dy / len) * t.stop;
        const bend = (i % 2 ? -1 : 1) * len * 0.09;
        const qx = (gate.x + ex) / 2 - (dy / len) * bend;
        const qy = (gate.y + ey) / 2 + (dx / len) * bend;
        return <path key={i} d={`M${n2(gate.x)} ${n2(gate.y)}Q${n2(qx)} ${n2(qy)} ${n2(ex)} ${n2(ey)}`} />;
      })}
    </g>
  );
});

export { mix };

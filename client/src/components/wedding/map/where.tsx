/** @jsxRuntime automatic @jsxImportSource react */
/*
 * lane LOC. What a person's own map draws over the painting: the gate named,
 * a faint line from the gate to each of their spots, their spots large and
 * gold with their numbers, their own stretch of a row with the end to count
 * from, one spot ringed when its row in the list is tapped, and their dot
 * with a soft ring for how sure the phone is and a small pointer for the
 * way it faces. Everything is in meters on the land; `unit` is a hundredth of
 * the part of the map on screen, so the marks keep their size on a phone
 * whether the map shows the whole land or a few spots.
 */

import type { Point } from "@shared/wedding/types";

export interface MySpot {
  id: string;
  /** the stake number, or undefined for a thing that goes to the gate */
  n?: number;
  at: Point;
}

export interface WhereOverlayProps {
  unit: number;
  gate: Point;
  /** the gate's name on the map */
  gateName?: string;
  spots: MySpot[];
  /** a person's own stretch of a row: the points of their plants, and where the row starts */
  stretches?: { id: string; pts: Point[]; start?: Point; end?: Point }[];
  /** the spot whose row in the list was tapped */
  ringed?: string | null;
  /** where the phone is, on the map, with how sure it is (meters on the map) and the way it faces (degrees clockwise from the top of the map) */
  dot?: { at: Point; ring: number; facing: number | null } | null;
  /** print: ink only */
  ink?: boolean;
}

const GOLD = "#B8741A";
const GOLD_LIGHT = "#FFF4C9";
const INK = "#2B2419";
const RIVER = "#2C6464";
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The gate's name, written beside it with a pale edge so it reads over the painting. */
export function GateName({ gate, unit, name = "The gate", ink = false }: { gate: Point; unit: number; name?: string; ink?: boolean }) {
  const size = unit * 3.4;
  return (
    <g data-gate-name>
      <circle cx={r2(gate.x)} cy={r2(gate.y)} r={r2(unit * 1.3)} fill={ink ? "#ffffff" : GOLD_LIGHT} stroke={INK} strokeWidth={r2(unit * 0.35)} />
      <text
        x={r2(gate.x)}
        y={r2(gate.y - unit * 2.4)}
        textAnchor="middle"
        fontSize={r2(size)}
        fontWeight={700}
        fill={INK}
        stroke="#FFFDF6"
        strokeWidth={r2(size * 0.28)}
        paintOrder="stroke"
        style={{ fontFamily: "var(--wr-hand, inherit)" }}
      >
        {name}
      </text>
    </g>
  );
}

/**
 * Where the gate's marker and its name lie, in meters, as GateName draws them: on paper the numbers keep clear of
 * both (lane 4, CP-F12: spot 1 lay under the marker and 44 under the name). The name's width is read generously, a
 * written hand's letters at about half their size each, and its pale edge on top.
 */
export function gateNameBoxes(gate: Point, unit: number, name = "The gate"): { x0: number; y0: number; x1: number; y1: number }[] {
  const size = unit * 3.4;
  const edge = size * 0.14;
  const half = (name.length * size * 0.5) / 2 + edge;
  const base = gate.y - unit * 2.4;
  const ring = unit * 1.3 + unit * 0.35;
  return [
    { x0: gate.x - ring, y0: gate.y - ring, x1: gate.x + ring, y1: gate.y + ring },
    { x0: gate.x - half, y0: base - size * 0.8 - edge, x1: gate.x + half, y1: base + size * 0.25 + edge },
  ];
}

/** The walk from the gate: a dark bark (more than 3 to 1 against the map's greens) on warm paper. */
export const WALK_BARK = "#4a2c12";
export const WALK_CASING = "#fffaf0";

export function WhereOverlay({ unit, gate, gateName = "The gate", spots, stretches = [], ringed, dot, ink = false }: WhereOverlayProps) {
  const R = unit * 3.1;
  const placed = spots.filter((s) => s.n !== undefined);
  return (
    <g data-where-overlay>
      {/* a quiet dashed line from the gate to each of my spots: dark bark on a thin casing of paper, so it can be followed over meadow and hedge alike */}
      <g fill="none" strokeDasharray={`${r2(unit * 1.4)} ${r2(unit * 1.1)}`} strokeLinecap="round" data-gate-lines>
        {!ink ? (
          <g stroke={WALK_CASING} strokeOpacity={0.9} strokeWidth={r2(unit * 1.05)}>
            {placed.map((s) => (
              <line key={`c-${s.id}`} x1={r2(gate.x)} y1={r2(gate.y)} x2={r2(s.at.x)} y2={r2(s.at.y)} />
            ))}
          </g>
        ) : null}
        <g stroke={ink ? INK : WALK_BARK} strokeOpacity={ink ? 0.6 : 1} strokeWidth={r2(unit * 0.5)}>
          {placed.map((s) => (
            <line key={`l-${s.id}`} x1={r2(gate.x)} y1={r2(gate.y)} x2={r2(s.at.x)} y2={r2(s.at.y)} />
          ))}
        </g>
      </g>
      {/* my own stretch of a row, and the end to count from */}
      {stretches.map((st) =>
        st.pts.length ? (
          <g key={`s-${st.id}`} data-stretch={st.id}>
            {st.pts.length > 1 ? (
              <polyline points={st.pts.map((p) => `${r2(p.x)},${r2(p.y)}`).join(" ")} fill="none" stroke={ink ? INK : GOLD} strokeOpacity={0.85} strokeWidth={r2(unit * 1.8)} strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
            {st.pts.map((p, i) => (
              <circle key={i} cx={r2(p.x)} cy={r2(p.y)} r={r2(unit * 0.9)} fill={ink ? "#ffffff" : GOLD_LIGHT} stroke={ink ? INK : GOLD} strokeWidth={r2(unit * 0.4)} />
            ))}
            {st.start ? (
              <g data-row-start>
                <circle cx={r2(st.start.x)} cy={r2(st.start.y)} r={r2(unit * 1.1)} fill={INK} />
                {(() => {
                  // the word sits past the start, on the side away from the row, clear of the spot's own disc
                  const s = st.start!;
                  const end = st.end ?? st.pts[st.pts.length - 1] ?? s;
                  const len = Math.hypot(end.x - s.x, end.y - s.y) || 1;
                  const k = unit * 6;
                  const x = s.x - ((end.x - s.x) / len) * k;
                  const y = s.y - ((end.y - s.y) / len) * k + unit * 0.9;
                  return (
                    <text x={r2(x)} y={r2(y)} textAnchor="middle" fontSize={r2(unit * 2.8)} fontWeight={700} fill={INK} stroke="#FFFDF6" strokeWidth={r2(unit * 0.8)} paintOrder="stroke">
                      start
                    </text>
                  );
                })()}
              </g>
            ) : null}
          </g>
        ) : null,
      )}
      <GateName gate={gate} unit={unit} name={gateName} ink={ink} />
      {/* the ring round the spot whose row was tapped */}
      {placed
        .filter((s) => s.id === ringed)
        .map((s) => (
          <g key={`r-${s.id}`} fill="none">
            {/* (paper under the ring, so it reads over a dark hedge as well as over meadow) */}
            {!ink ? <circle cx={r2(s.at.x)} cy={r2(s.at.y)} r={r2(R * 1.75)} stroke={WALK_CASING} strokeOpacity={0.92} strokeWidth={r2(unit * 1.7)} /> : null}
            <circle data-ringed={s.id} className="wr-where-ring" cx={r2(s.at.x)} cy={r2(s.at.y)} r={r2(R * 1.75)} stroke={ink ? INK : "#1F4A4A"} strokeWidth={r2(unit * 0.8)} />
          </g>
        ))}
      {/* my spots, large and gold, with their numbers */}
      {placed.map((s) => (
        <g key={`d-${s.id}`} data-my-spot={s.n}>
          {!ink ? <circle cx={r2(s.at.x)} cy={r2(s.at.y)} r={r2(R + unit * 0.5)} fill="none" stroke={WALK_CASING} strokeOpacity={0.9} strokeWidth={r2(unit * 0.5)} /> : null}
          <circle cx={r2(s.at.x)} cy={r2(s.at.y)} r={r2(R)} fill={ink ? "#ffffff" : "#F2C14E"} stroke={ink ? INK : "#7A4A0E"} strokeWidth={r2(unit * 0.55)} />
          <text x={r2(s.at.x)} y={r2(s.at.y + R * 0.38)} textAnchor="middle" fontSize={r2(R * (String(s.n).length > 2 ? 0.9 : 1.1))} fontWeight={700} fill={INK}>
            {s.n}
          </text>
        </g>
      ))}
      {dot ? <Dot at={dot.at} ring={dot.ring} facing={dot.facing} unit={unit} /> : null}
    </g>
  );
}

/** Where the phone is: a dot, a soft ring as wide as the phone is unsure, and a small pointer the way it faces. */
export function Dot({ at, ring, facing, unit }: { at: Point; ring: number; facing: number | null; unit: number }) {
  return (
    <g data-my-dot>
      {ring > unit ? <circle data-accuracy cx={r2(at.x)} cy={r2(at.y)} r={r2(ring)} fill={RIVER} fillOpacity={0.14} stroke={RIVER} strokeWidth={r2(unit * 0.25)} strokeDasharray={`${r2(unit)} ${r2(unit * 0.7)}`} /> : null}
      {facing !== null ? (
        <path data-heading d={`M 0 ${r2(-unit * 4.2)} L ${r2(unit * 1.7)} ${r2(-unit * 1.2)} L ${r2(-unit * 1.7)} ${r2(-unit * 1.2)} Z`} transform={`translate(${r2(at.x)} ${r2(at.y)}) rotate(${r2(facing)})`} fill={RIVER} stroke="#FFFDF6" strokeWidth={r2(unit * 0.3)} />
      ) : null}
      <circle cx={r2(at.x)} cy={r2(at.y)} r={r2(unit * 1.6)} fill={RIVER} stroke="#FFFDF6" strokeWidth={r2(unit * 0.55)} />
    </g>
  );
}

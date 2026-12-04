/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The Human Design bodygraph, painted (lane 6a). Nine centers, the 36 channels
 * between them, and the gates a person holds, drawn from
 * shared/wedding/love/bodygraph.ts. For one person the two sides are told
 * apart (the side you know in yourself in dark ink, the side others see first
 * in red earth); for two people, each person has a colour and the channels you
 * complete together glow.
 *
 * Every center, every held gate and every active channel is a button: tap it,
 * or reach it with Tab and press Enter, and the panel under the drawing says
 * what it is and what it means here. The words come from the facts
 * (shared/wedding/love/facts.ts), never from this file.
 */

import { useId, type KeyboardEvent } from "react";
import { CHANNELS, CENTERS, CENTER_NAMES, type Center } from "@shared/wedding/love/geneKeys";
import { BODYGRAPH_VIEW, CENTER_SHAPES, CHANNEL_BOW, GATE_POINTS, centerMiddle, channelMid, channelPath, type Pt } from "@shared/wedding/love/bodygraph";

export type Pick = { kind: "center"; center: Center } | { kind: "gate"; gate: number } | { kind: "channel"; id: string };

/** a: personality (one person) or you (two people); b: design, or your partner */
export type Mark = { a: boolean; b: boolean };
export type CenterState = "defined" | "open" | "you" | "them" | "both" | "together";

export interface BodygraphProps {
  mode: "one" | "pair";
  marks: Record<number, Mark>;
  centers: Record<Center, CenterState>;
  /** active channels, with whether they are made only together */
  channels: { id: string; together?: boolean }[];
  picked: Pick | null;
  onPick: (p: Pick) => void;
  /** names for the two marks: ["Known in yourself", "Seen first by others"] or ["You", "Sarah"] */
  names: [string, string];
  title: string;
}

export const samePick = (p: Pick | null, q: Pick) =>
  !!p && p.kind === q.kind && (p.kind === "center" ? p.center === (q as typeof p).center : p.kind === "gate" ? p.gate === (q as typeof p).gate : p.id === (q as typeof p).id);

/** Choose a part of the drawing; on a narrow screen, where the words sit below the drawing, bring them into view. */
export function pickAndShow(p: Pick, set: (p: Pick) => void) {
  set(p);
  if (typeof window === "undefined" || window.innerWidth >= 720) return;
  window.requestAnimationFrame(() => {
    // the one drawing on screen is in the panel that is not hidden (the solo chart has the same panels)
    const el = document.querySelector(".lv-panel:not([hidden]) [data-explain]");
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
}

const FILL: Record<Center, string> = {
  Head: "#f2d27a", Ajna: "#a9c48f", Throat: "#d9b98c", G: "#f2d27a", Heart: "#e3a08a", Spleen: "#d9b98c", SolarPlexus: "#d9b98c", Sacral: "#e3a08a", Root: "#d9b98c",
};

const pts = (s: readonly Pt[]) => s.map((p) => p.join(",")).join(" ");

function keyed(go: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      go();
    }
  };
}

export function Bodygraph({ mode, marks, centers, channels, picked, onPick, names, title }: BodygraphProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rough = `lv-rough-${uid}`, stripes = `lv-stripes-${uid}`;
  const colA = mode === "one" ? "var(--lv-personality)" : "var(--lv-you)";
  const colB = mode === "one" ? "var(--lv-design)" : "var(--lv-them)";
  const active = new Map(channels.map((c) => [c.id, c]));

  const centerFill = (c: Center): string => {
    const s = centers[c];
    if (s === "open") return "var(--wr-card)";
    if (mode === "one" || s === "both" || s === "defined") return FILL[c];
    if (s === "together") return `url(#${stripes})`;
    return s === "you" ? "var(--lv-you-wash)" : "var(--lv-them-wash)";
  };

  const half = (from: Pt, mid: Pt, m: Mark | undefined, key: string, glow: boolean) => {
    const d = `M${from[0]} ${from[1]} L${mid[0].toFixed(1)} ${mid[1].toFixed(1)}`;
    if (!m || (!m.a && !m.b)) return <path key={key} d={d} className="lv-ch-empty" />;
    return (
      <g key={key}>
        {glow ? <path d={d} className="lv-ch-glow" /> : null}
        <path d={d} className="lv-ch-on" style={{ stroke: m.a ? colA : colB }} />
        {m.a && m.b ? <path d={d} className="lv-ch-on lv-ch-dash" style={{ stroke: colB }} /> : null}
      </g>
    );
  };

  return (
    <div className="lv-graph">
      <svg viewBox={`0 0 ${BODYGRAPH_VIEW.w} ${BODYGRAPH_VIEW.h}`} role="group" aria-label={title} className="lv-graph-svg">
        <defs>
          <filter id={rough} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
            <feDisplacementMap in="SourceGraphic" scale="3" />
          </filter>
          <pattern id={stripes} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <rect width="8" height="8" fill="var(--lv-you-wash)" />
            <rect width="4" height="8" fill="var(--lv-them-wash)" />
          </pattern>
        </defs>

        {/* channels: every one faintly, the active ones in colour, each half by who holds its gate */}
        <g aria-hidden="true">
          {CHANNELS.map(([x, y]) => {
            const id = `${x}-${y}`;
            const a = GATE_POINTS[x], b = GATE_POINTS[y], bow = CHANNEL_BOW[id] ?? 3;
            const ch = active.get(id);
            if (!ch) return <path key={id} d={channelPath(a, b, bow)} className="lv-ch-empty" />;
            const m = channelMid(a, b, bow);
            // a curve drawn as two straight halves reads better at this size; the bowed ones keep their bow by passing through the curve's middle
            return (
              <g key={id}>
                {half(a, m, marks[x], `${id}a`, !!ch.together)}
                {half(b, m, marks[y], `${id}b`, !!ch.together)}
              </g>
            );
          })}
          {/* the half channels of gates held without their partner */}
          {CHANNELS.map(([x, y]) => {
            const id = `${x}-${y}`;
            if (active.has(id)) return null;
            const a = GATE_POINTS[x], b = GATE_POINTS[y], bow = CHANNEL_BOW[id] ?? 3;
            const m = channelMid(a, b, bow);
            return (
              <g key={`h${id}`}>
                {marks[x] ? half(a, m, marks[x], `${id}ha`, false) : null}
                {marks[y] ? half(b, m, marks[y], `${id}hb`, false) : null}
              </g>
            );
          })}
        </g>

        {/* the centers */}
        {(Object.keys(CENTERS) as Center[]).map((c) => {
          const pick: Pick = { kind: "center", center: c };
          const on = samePick(picked, pick);
          const [mx, my] = centerMiddle(c);
          const state = centers[c];
          return (
            <g
              key={c}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`${CENTER_NAMES[c]} center, ${state === "open" ? "open" : state === "together" ? "defined only together" : "defined"}`}
              className="lv-hit"
              onClick={() => onPick(pick)}
              onKeyDown={keyed(() => onPick(pick))}
              data-center={c}
            >
              <polygon points={pts(CENTER_SHAPES[c])} className={`lv-center ${state === "open" ? "lv-center-open" : ""}`} style={{ fill: centerFill(c) }} filter={`url(#${rough})`} />
              <polygon points={pts(CENTER_SHAPES[c])} className={`lv-ring ${on ? "lv-ring-on" : ""}`} />
              <text x={mx} y={c === "Head" ? my + 12 : c === "Ajna" ? my - 12 : my + (c === "Heart" ? 8 : 4)} className="lv-center-label" aria-hidden="true">
                {c === "SolarPlexus" ? "Solar" : c === "Heart" ? "Heart" : CENTER_NAMES[c]}
              </text>
            </g>
          );
        })}

        {/* active channels as buttons, laid over the centers so their middles can be tapped */}
        {channels.map((ch) => {
          const [x, y] = ch.id.split("-").map(Number);
          const a = GATE_POINTS[x], b = GATE_POINTS[y], bow = CHANNEL_BOW[ch.id] ?? 3;
          const m = channelMid(a, b, bow);
          const pick: Pick = { kind: "channel", id: ch.id };
          const on = samePick(picked, pick);
          return (
            <g
              key={`c${ch.id}`}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`Channel ${x} to ${y}${ch.together ? ", made together" : ""}`}
              className="lv-hit"
              onClick={() => onPick(pick)}
              onKeyDown={keyed(() => onPick(pick))}
              data-channel={ch.id}
            >
              <path d={`M${a[0]} ${a[1]} L${m[0].toFixed(1)} ${m[1].toFixed(1)} L${b[0]} ${b[1]}`} className="lv-ch-hit" />
              <circle cx={m[0]} cy={m[1]} r={on ? 6 : 4} className={`lv-ch-knot ${on ? "lv-ring-on" : ""} lv-ring`} />
            </g>
          );
        })}

        {/* the gates: numbers everywhere, a coloured stone where a gate is held */}
        {Object.entries(GATE_POINTS).map(([gs, p]) => {
          const g = Number(gs);
          const m = marks[g];
          const held = !!m && (m.a || m.b);
          if (!held)
            return (
              <text key={g} x={p[0]} y={p[1] + 2.4} className="lv-gate-num lv-gate-off" aria-hidden="true">
                {g}
              </text>
            );
          const pick: Pick = { kind: "gate", gate: g };
          const on = samePick(picked, pick);
          const who = m.a && m.b ? `${names[0]} and ${names[1]}` : m.a ? names[0] : names[1];
          return (
            <g
              key={g}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`Gate ${g}, ${who}`}
              className="lv-hit"
              onClick={() => onPick(pick)}
              onKeyDown={keyed(() => onPick(pick))}
              data-gate={g}
            >
              <circle cx={p[0]} cy={p[1]} r={11} className="lv-gate-hit" />
              {m.a && m.b ? (
                <>
                  <path d={`M${p[0]} ${p[1] - 7} A7 7 0 0 0 ${p[0]} ${p[1] + 7} Z`} style={{ fill: colA }} />
                  <path d={`M${p[0]} ${p[1] - 7} A7 7 0 0 1 ${p[0]} ${p[1] + 7} Z`} style={{ fill: colB }} />
                </>
              ) : (
                <circle cx={p[0]} cy={p[1]} r={7} style={{ fill: m.a ? colA : colB }} />
              )}
              <circle cx={p[0]} cy={p[1]} r={on ? 9.5 : 7} className={`lv-ring lv-gate-ring ${on ? "lv-ring-on" : ""}`} />
              <text x={p[0]} y={p[1] + 2.5} className="lv-gate-num lv-gate-on" aria-hidden="true">
                {g}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="lv-legend" aria-hidden="true">
        <span>
          <i style={{ background: colA }} /> {names[0]}
        </span>
        <span>
          <i style={{ background: colB }} /> {names[1]}
        </span>
        {mode === "pair" ? (
          <span>
            <i className="lv-legend-glow" /> made together
          </span>
        ) : null}
      </p>
    </div>
  );
}

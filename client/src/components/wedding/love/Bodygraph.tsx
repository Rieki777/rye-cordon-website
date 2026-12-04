/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The Human Design bodygraph, painted (lane 6a). Nine centers, the 36 channels
 * between them, and the gates a person holds, drawn from
 * shared/wedding/love/bodygraph.ts. For one person the two sides are told
 * apart (the side you know in yourself in dark ink, the side others see first
 * in red earth); for two people, each person has a colour and the channels you
 * complete together glow.
 *
 * The nine centers are the drawing's buttons: tap one, or reach it with Tab
 * and press Enter, and the panel beside the drawing (under it, on a phone)
 * says what it is and lists the gates and channels in it as buttons of their
 * own. Gates sit as little as 14 units apart, too close for a finger, so they
 * are never tapped on the drawing itself; every button here is at least 44
 * pixels and none overlaps another (scripts/love-e2e.mjs measures it on a
 * phone). The words come from the facts (shared/wedding/love/facts.ts), never
 * from this file.
 */

import { useId, useState, type KeyboardEvent } from "react";
import { CHANNELS, CENTERS, CENTER_NAMES, centerOf, type Center } from "@shared/wedding/love/geneKeys";
import { CHARTS } from "@shared/wedding/love/copy";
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
  /** the center whose gates and channels the panel lists */
  home: Center | null;
  onPick: (p: Pick) => void;
  /** names for the two marks: ["Known within", "Seen first by others"] or ["You", "Sarah"] */
  names: [string, string];
  /** what a screen reader hears for each center: its name and whose it is */
  centerLabel: (c: Center) => string;
  title: string;
}

export const samePick = (p: Pick | null, q: Pick) =>
  !!p && p.kind === q.kind && (p.kind === "center" ? p.center === (q as typeof p).center : p.kind === "gate" ? p.gate === (q as typeof p).gate : p.id === (q as typeof p).id);

/** The center a pick belongs to: a gate's own, a channel's first unless the last one chosen is its other end. */
function homeFor(p: Pick, was: Center | null): Center {
  if (p.kind === "center") return p.center;
  if (p.kind === "gate") return centerOf(p.gate)!;
  const ends = p.id.split("-").map((g) => centerOf(Number(g))!);
  return was && ends.includes(was) ? was : ends[0];
}

/** What is chosen on a drawing, and the center its panel lists. */
export function useGraphPick() {
  const [st, set] = useState<{ picked: Pick | null; home: Center | null }>({ picked: null, home: null });
  const pick = (p: Pick) => set((s) => ({ picked: p, home: homeFor(p, s.home) }));
  return { picked: st.picked, home: st.home, pick };
}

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

/** Where a center's name sits when its middle is taken by gate numbers: Head above its row, Ajna between its rows, Heart between 26 and 40. */
const LABEL_Y: Partial<Record<Center, number>> = { Head: 50, Ajna: 120, Heart: 337 };

const pts = (s: readonly Pt[]) => s.map((p) => p.join(",")).join(" ");

function keyed(go: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      go();
    }
  };
}

export function Bodygraph({ mode, marks, centers, channels, picked, home, onPick, names, centerLabel, title }: BodygraphProps) {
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
              aria-label={centerLabel(c)}
              className="lv-hit"
              onClick={() => onPick(pick)}
              onKeyDown={keyed(() => onPick(pick))}
              data-center={c}
            >
              <polygon points={pts(CENTER_SHAPES[c])} className={`lv-center ${state === "open" ? "lv-center-open" : ""}`} style={{ fill: centerFill(c) }} filter={`url(#${rough})`} />
              <polygon points={pts(CENTER_SHAPES[c])} className={`lv-ring ${on ? "lv-ring-on" : home === c ? "lv-ring-home" : ""}`} />
              <text x={mx} y={LABEL_Y[c] ?? my + 4} className="lv-center-label" aria-hidden="true">
                {c === "SolarPlexus" ? "Solar" : c === "Heart" ? "Heart" : CENTER_NAMES[c]}
              </text>
            </g>
          );
        })}

        {/* the knot in the middle of each active channel; the chosen one is ringed (channels are chosen beside the drawing) */}
        <g aria-hidden="true" className="lv-still">
          {channels.map((ch) => {
            const [x, y] = ch.id.split("-").map(Number);
            const m = channelMid(GATE_POINTS[x], GATE_POINTS[y], CHANNEL_BOW[ch.id] ?? 3);
            const on = samePick(picked, { kind: "channel", id: ch.id });
            return <circle key={`c${ch.id}`} cx={m[0]} cy={m[1]} r={on ? 6 : 4} className={`lv-ch-knot lv-ring ${on ? "lv-ring-on" : ""}`} data-channel={ch.id} />;
          })}
        </g>

        {/* the gates: numbers everywhere, a coloured stone where a gate is held; a tap here falls through to the center */}
        <g aria-hidden="true" className="lv-still">
          {Object.entries(GATE_POINTS).map(([gs, p]) => {
            const g = Number(gs);
            const m = marks[g];
            const held = !!m && (m.a || m.b);
            if (!held)
              return (
                <text key={g} x={p[0]} y={p[1] + 3.6} className="lv-gate-num lv-gate-off">
                  {g}
                </text>
              );
            const on = samePick(picked, { kind: "gate", gate: g });
            return (
              <g key={g} data-gate={g}>
                {m.a && m.b ? (
                  <>
                    <path d={`M${p[0]} ${p[1] - 7} A7 7 0 0 0 ${p[0]} ${p[1] + 7} Z`} style={{ fill: colA }} />
                    <path d={`M${p[0]} ${p[1] - 7} A7 7 0 0 1 ${p[0]} ${p[1] + 7} Z`} style={{ fill: colB }} />
                  </>
                ) : (
                  <circle cx={p[0]} cy={p[1]} r={7} style={{ fill: m.a ? colA : colB }} />
                )}
                <circle cx={p[0]} cy={p[1]} r={on ? 9.5 : 7} className={`lv-ring lv-gate-ring ${on ? "lv-ring-on" : ""}`} />
                <text x={p[0]} y={p[1] + 3.6} className="lv-gate-num lv-gate-on">
                  {g}
                </text>
              </g>
            );
          })}
        </g>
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

/* ---------------- the words beside the drawing ---------------- */

export interface Chip {
  pick: Pick;
  /** what the button shows */
  label: string;
  /** what a screen reader hears */
  aria: string;
  /** whose: the first mark, the second, both, or neither (a center or a channel) */
  tone: "a" | "b" | "ab" | "none";
}

export interface ChipGroup {
  label: string;
  chips: Chip[];
  /** said when the group is empty */
  none?: string;
  /** shown without its label above it */
  bare?: boolean;
}

/**
 * What the chosen part means, and under it the buttons for the chosen
 * center's gates and channels: each one a full sized target, so on a phone a
 * finger never has to find a 14 unit stone.
 */
export function ExplainPanel({ title, text, groups, picked, onPick, colours }: { title: string; text: string[]; groups: ChipGroup[]; picked: Pick | null; onPick: (p: Pick) => void; colours: [string, string] }) {
  return (
    <div className="lv-explain" data-explain>
      <div aria-live="polite">
        <p className="lv-explain-title">{title}</p>
        {text.map((t, i) => (
          <p key={i} className="m-0">
            {t}
          </p>
        ))}
      </div>
      {groups.map((g) =>
        g.chips.length || g.none ? (
          <div key={g.label} className="lv-chips-group">
            {g.bare ? null : <p className="lv-eyebrow">{g.label}</p>}
            {g.chips.length ? (
              <ul className="lv-chips" aria-label={g.label}>
                {g.chips.map((c) => {
                  const on = samePick(picked, c.pick);
                  return (
                    <li key={c.label}>
                      <button
                        type="button"
                        className={`lv-chip-btn ${on ? "lv-chip-on" : ""}`}
                        aria-pressed={on}
                        aria-label={c.aria}
                        onClick={() => onPick(c.pick)}
                        data-chip={c.pick.kind}
                        data-chip-of={c.pick.kind === "gate" ? c.pick.gate : c.pick.kind === "channel" ? c.pick.id : c.pick.center}
                      >
                        {c.tone !== "none" ? (
                          <i
                            aria-hidden="true"
                            className="lv-chip-dot"
                            style={{ background: c.tone === "ab" ? `linear-gradient(90deg, ${colours[0]} 50%, ${colours[1]} 50%)` : c.tone === "a" ? colours[0] : colours[1] }}
                          />
                        ) : null}
                        {c.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="lv-hint m-0">{g.none}</p>
            )}
          </div>
        ) : null,
      )}
    </div>
  );
}

/** The buttons for one center: back to the center itself, its held gates, and the active channels through it. */
export function centerChips(opts: {
  home: Center;
  picked: Pick | null;
  gates: { gate: number; theme: string; tone: "a" | "b" | "ab"; who: string }[];
  channels: { id: string; title: string; note?: string }[];
}): ChipGroup[] {
  const name = CENTER_NAMES[opts.home];
  const out: ChipGroup[] = [];
  if (!samePick(opts.picked, { kind: "center", center: opts.home }))
    out.push({ label: CHARTS.backToCenter(name), bare: true, chips: [{ pick: { kind: "center", center: opts.home }, label: CHARTS.backToCenter(name), aria: CHARTS.backToCenter(name), tone: "none" }] });
  out.push({
    label: CHARTS.gatesHere(name),
    none: CHARTS.noGatesHere,
    chips: opts.gates.map((g) => ({ pick: { kind: "gate", gate: g.gate }, label: CHARTS.gateChip(g.gate, g.theme), aria: `${CHARTS.gateTitle(g.gate, g.theme)}, ${g.who}`, tone: g.tone })),
  });
  if (opts.channels.length)
    out.push({
      label: CHARTS.channelsHere(name),
      chips: opts.channels.map((c) => {
        const [a, b] = c.id.split("-").map(Number);
        return { pick: { kind: "channel", id: c.id }, label: CHARTS.channelChip(a, b, c.title), aria: `${CHARTS.channelTitle(a, b, c.title)}${c.note ? `, ${c.note}` : ""}`, tone: "none" };
      }),
    });
  return out;
}

export const COLOURS = { one: ["var(--lv-personality)", "var(--lv-design)"] as [string, string], pair: ["var(--lv-you)", "var(--lv-them)"] as [string, string] };

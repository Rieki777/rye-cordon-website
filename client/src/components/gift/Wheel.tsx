/*
 * The wheel: stained glass in the painting's dawn colors, leaded in ink, with a
 * gold peg on every seam and a crystal at the top. The crystal hangs from its
 * own point: each peg that passes tilts it, and it springs back. Everything
 * that turns is one element, so a spin only moves a transform.
 */

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { INK } from "./flightArt";

/** the painting's dawn: lavender, peach, sky, mint, butter, rose, sage, opal */
export const COLORS = ["#b9a4ff", "#ffb48a", "#8cc8ff", "#86e8c4", "#ffe07a", "#ff9ec0", "#c3e67f", "#9be9f2", "#dba6ff", "#ffc994", "#a6c8ff", "#a8eda0"];
const LABEL_FONT = "Cinzel, Newsreader, Georgia, serif";

const C = 120; // the middle of the drawing
const R = 96; // the glass
const PEG = 104; // the ring the pegs ride on
const RIM = 111; // the paper edge

const at = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** the width of a label at font size 1, in the wheel's face */
function textWidth(text: string): number {
  if (measureCtx === undefined) measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 0.7;
  measureCtx.font = `600 100px ${LABEL_FONT}`;
  // the label's own letter spacing
  return measureCtx.measureText(text).width / 100 + text.length * 0.01;
}

/** every way to break the words into `n` lines; the one whose longest line is shortest */
function breakInto(words: string[], n: number): string[] | null {
  if (words.length < n) return null;
  if (n === 1) return [words.join(" ")];
  let best: string[] | null = null;
  let least = Infinity;
  for (let i = 1; i <= words.length - n + 1; i++) {
    const rest = breakInto(words.slice(i), n - 1);
    if (!rest) continue;
    const lines = [words.slice(0, i).join(" "), ...rest];
    const w = Math.max(...lines.map(textWidth));
    if (w < least) {
      least = w;
      best = lines;
    }
  }
  return best;
}

/** the biggest a label can be set in its slice, over one, two or three lines */
function fit(label: string, slice: number): { lines: string[]; size: number } {
  const words = label.trim().split(/\s+/);
  const lean = Math.tan((Math.min(slice, 88) * Math.PI) / 360);
  let best = { lines: [label], size: 0 };
  for (let n = 1; n <= 3; n++) {
    const lines = breakInto(words, n);
    if (!lines) continue;
    const widest = Math.max(...lines.map(textWidth));
    // it runs in from the rim and stops short of the gem; its inner end is the narrow part of the slice, and keeps clear of both seams
    let size = Math.min(10, 64 / widest);
    while (size > 3 && n * 1.12 * size > 2 * (R - 6 - widest * size) * lean - 2.5) size -= 0.1;
    if (size > best.size + 0.2) best = { lines, size };
  }
  return best;
}

export type WheelHandle = {
  /** turn to an angle and call `then` when it has come to rest */
  spin: (from: number, to: number, then: () => void) => void;
};

const SPIN_MS = 6400;
/** a hard push that friction slowly takes back: the last second passes one or two pegs */
const FRICTION = "cubic-bezier(0.16, 0.62, 0.26, 1)";

export default function Wheel({
  options,
  rotation,
  won = null,
  calm = false,
  blank = false,
  ref,
}: {
  options: string[];
  rotation: number;
  /** the slice it came to rest on, lit while the others dim */
  won?: number | null;
  /** reduced motion: no turning, a slow fade to where it lands */
  calm?: boolean;
  /** the wheel before the games: its colors, and none of its prizes */
  blank?: boolean;
  ref?: Ref<WheelHandle>;
}) {
  const n = options.length;
  const slice = 360 / n;
  const wheel = useRef<SVGSVGElement>(null);
  const crystal = useRef<HTMLSpanElement>(null);
  const stop = useRef<(() => void) | null>(null);

  // the labels are sized by measuring them, so measure again once their face has arrived
  const [face, setFace] = useState(false);
  useEffect(() => {
    if (blank) return;
    let alive = true;
    void document.fonts?.load(`600 20px Cinzel`, options.join("")).then(
      () => alive && setFace(true),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [options, blank]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `face` changes what measuring returns
  const labels = useMemo(() => (blank ? [] : options.map((o) => fit(o, slice))), [options, slice, blank, face]);

  useEffect(() => () => stop.current?.(), []);

  const spin = useCallback<WheelHandle["spin"]>(
    (from, to, then) => {
      stop.current?.();
      const el = wheel.current;
      if (!el?.animate) return then();
      let raf = 0;
      let live = true;
      let anim: Animation;
      stop.current = () => {
        live = false;
        cancelAnimationFrame(raf);
        anim.cancel();
      };
      const rest = () => {
        if (!live) return;
        live = false;
        cancelAnimationFrame(raf);
        then();
      };
      if (calm) {
        anim = el.animate([{ opacity: 1, transform: `rotate(${from}deg)` }, { opacity: 0, transform: `rotate(${from}deg)`, offset: 0.45 }, { opacity: 0, transform: `rotate(${to}deg)`, offset: 0.4501 }, { opacity: 1, transform: `rotate(${to}deg)` }], { duration: 1300, easing: "linear" });
        anim.onfinish = rest;
        return;
      }
      // a breath back first, the way a hand pulls before it pushes
      const back = from - 7;
      anim = el.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${back}deg)` }], { duration: 280, easing: "ease-out", fill: "forwards" });
      anim.onfinish = () => {
        if (!live) return;
        const pull = anim;
        anim = el.animate([{ transform: `rotate(${back}deg)` }, { transform: `rotate(${to}deg)` }], { duration: SPIN_MS, easing: FRICTION });
        pull.cancel();
        anim.onfinish = rest;
        let peg = Math.floor(back / slice);
        let felt = 0;
        const look = (now: number) => {
          if (!live) return;
          const p = anim.effect?.getComputedTiming().progress;
          if (typeof p === "number") {
            const here = Math.floor((back + (to - back) * p) / slice);
            if (here !== peg) {
              peg = here;
              // at full speed the pegs blur together: the crystal shivers, and the hand feels at most one every 60 ms
              if (now - felt > 60) {
                felt = now;
                crystal.current?.animate([{ transform: "rotate(-15deg)" }, { transform: "rotate(5deg)", offset: 0.5 }, { transform: "rotate(-1.5deg)", offset: 0.78 }, { transform: "rotate(0)" }], { duration: 240, easing: "ease-out" });
                navigator.vibrate?.(4);
              }
            }
          }
          raf = requestAnimationFrame(look);
        };
        raf = requestAnimationFrame(look);
      };
    },
    [calm, slice],
  );
  useImperativeHandle(ref, () => ({ spin }), [spin]);

  const id = blank ? "gf-b" : "gf-w";
  return (
    <div className={`gf-wheel${won === null ? "" : " has-won"}`}>
      <span className="gf-wheel-shadow" aria-hidden="true" />
      <svg
        ref={wheel}
        viewBox="0 0 240 240"
        className="gf-wheel-face"
        role={blank ? undefined : "img"}
        aria-hidden={blank || undefined}
        aria-label={blank ? undefined : `A wheel with ${n} gifts: ${options.join(", ")}`}
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        <defs>
          {options.map((_, i) => (
            <radialGradient key={i} id={`${id}${i}`} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.14" stopColor="#fffdf6" />
              <stop offset="0.62" stopColor={COLORS[i % COLORS.length]} stopOpacity="0.62" />
              <stop offset="1" stopColor={COLORS[i % COLORS.length]} />
            </radialGradient>
          ))}
          <radialGradient id={`${id}-gem`} cx="114" cy="112" r="21" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#e4ecff" />
            <stop offset="1" stopColor="#b9a4ff" />
          </radialGradient>
        </defs>
        <circle cx={C} cy={C} r={RIM} fill="#f8f2e3" stroke={INK} strokeWidth="1.5" />
        <circle cx={C} cy={C} r={R} fill="#fffdf6" />
        {options.map((_, i) => {
          const [x1, y1] = at(R, i * slice);
          const [x2, y2] = at(R, (i + 1) * slice);
          const lines = labels[i];
          return (
            <g key={i} className={`gf-slice${won === i ? " is-won" : ""}`}>
              <path d={`M${C} ${C} L${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2} Z`} fill={`url(#${id}${i})`} />
              {lines && (
                <text
                  x={C}
                  y={C - R + 6}
                  transform={`rotate(${(i + 0.5) * slice} ${C} ${C}) rotate(-90 ${C} ${C - R + 6})`}
                  textAnchor="end"
                  fontSize={lines.size}
                  className="gf-slice-name"
                >
                  {/* centered by hand, on half the height of a capital: browsers disagree on dominant-baseline */}
                  {lines.lines.map((l, k) => (
                    <tspan key={k} x={C} dy={`${k === 0 ? 0.35 - (lines.lines.length - 1) * 0.55 : 1.1}em`}>
                      {l}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        })}
        <g stroke={INK} strokeWidth="1.1" strokeLinecap="round">
          {options.map((_, i) => {
            const [x, y] = at(R, i * slice);
            return <line key={i} x1={C} y1={C} x2={x} y2={y} />;
          })}
          <circle cx={C} cy={C} r={R} fill="none" strokeWidth="1.4" />
        </g>
        {/* the winning pane gets its own gold leading, over its neighbors' */}
        {won !== null &&
          (() => {
            const [x1, y1] = at(R, won * slice);
            const [x2, y2] = at(R, (won + 1) * slice);
            return <path className="gf-won" d={`M${C} ${C} L${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2} Z`} />;
          })()}
        {/* a gold peg on every seam: what the crystal ticks against */}
        {options.map((_, i) => {
          const [x, y] = at(PEG, i * slice);
          return <circle key={i} cx={x} cy={y} r="3" fill="#e8b04a" stroke={INK} strokeWidth="1.1" />;
        })}
        {options.map((_, i) => {
          const [x, y] = at(PEG, (i + 0.5) * slice);
          return <circle key={i} cx={x} cy={y} r="1.1" fill="#7a5230" />;
        })}
        {/* the heart: a gem with a flower of life cut into it */}
        <circle cx={C} cy={C} r="18" fill="#f8f2e3" stroke={INK} strokeWidth="1.4" />
        <circle cx={C} cy={C} r="14.5" fill={`url(#${id}-gem)`} stroke={INK} strokeWidth="1" />
        <g fill="none" stroke="#5a4aa8" strokeWidth="0.55">
          <circle cx={C} cy={C} r="4.6" />
          {Array.from({ length: 6 }, (_, k) => {
            const [x, y] = at(4.6, k * 60);
            return <circle key={k} cx={x} cy={y} r="4.6" />;
          })}
          <circle cx={C} cy={C} r="9.4" />
        </g>
      </svg>
      {!blank && (
        <span ref={crystal} className="gf-crystal" aria-hidden="true">
          <svg viewBox="0 0 40 64">
            <path d="M20 2 L33 17 L20 62 L7 17 Z" fill="#e9e2ff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <path d="M20 2 L7 17 L20 62 Z" fill="#ffffff" />
            <path d="M20 17 L33 17 L20 62 Z" fill="#c3b2f5" />
            <path d="M7 17 L20 21 L33 17 M20 21 L20 60" fill="none" stroke="#6d5bd0" strokeWidth="1" strokeLinejoin="round" />
            <path d="M20 2 L33 17 L20 62 L7 17 Z" fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="20" cy="9.5" r="3" fill="#e8b04a" stroke={INK} strokeWidth="1.4" />
          </svg>
        </span>
      )}
    </div>
  );
}

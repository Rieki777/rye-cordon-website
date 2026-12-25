/* The gift's own drawings: the ribbon's bow, the two scenes on the game cards. Ink lines and flat paint, like the rest of the journal. */

import { BEE, BEE_LINES, BLOOMS, INK } from "./flightArt";

/** the bow on a present: two loops, two tails and a knot */
export function Bow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 74" className={`gf-bow ${className}`} aria-hidden="true">
      <g stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
        <path className="gf-bow-tail is-l" d="M55 36 C48 46 38 56 26 70 L38 66 L43 73 C52 60 58 50 61 40 Z" fill="#d99b35" />
        <path className="gf-bow-tail is-r" d="M65 36 C72 46 82 56 94 70 L82 66 L77 73 C68 60 62 50 59 40 Z" fill="#d99b35" />
        <g className="gf-bow-loop is-l">
          <path d="M57 32 C42 6 14 -2 6 12 C-2 28 30 44 57 37 Z" fill="#efbf5c" />
          <path d="M55 33 C42 18 25 11 20 18 C16 26 36 36 55 35 Z" fill="#c98a2b" />
        </g>
        <g className="gf-bow-loop is-r">
          <path d="M63 32 C78 6 106 -2 114 12 C122 28 90 44 63 37 Z" fill="#efbf5c" />
          <path d="M65 33 C78 18 95 11 100 18 C104 26 84 36 65 35 Z" fill="#c98a2b" />
        </g>
        <path className="gf-bow-knot" d="M52 28 C56 25 64 25 68 28 C70.5 33 70 39 67 43 C63 45.5 57 45.5 53 43 C50 39 49.5 33 52 28 Z" fill="#e8b04a" />
      </g>
    </svg>
  );
}

export function BeeMark({ x = 0, y = 0, k = 1, face = 1 }: { x?: number; y?: number; k?: number; face?: 1 | -1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k * face} ${k}) translate(-24 -22)`} strokeLinejoin="round" strokeLinecap="round">
      {BEE.map((b) => (
        <path key={b.d} d={b.d} fill={b.fill} stroke={b.line ? INK : undefined} strokeWidth={b.line} />
      ))}
      {BEE_LINES.map((d) => (
        <path key={d} d={d} fill="none" stroke={INK} strokeWidth="1.3" />
      ))}
    </g>
  );
}

function Bloom({ x, y, r, kind }: { x: number; y: number; r: number; kind: number }) {
  const b = BLOOMS[kind];
  return (
    <g transform={`translate(${x} ${y}) rotate(${kind * 40})`} stroke="rgba(36,38,29,.62)" strokeWidth={r * 0.06}>
      {Array.from({ length: b.n }, (_, i) => (
        <ellipse key={i} cy={-r * 0.58} rx={r * b.w} ry={r * 0.46} transform={`rotate(${(i / b.n) * 360})`} fill={i % 2 ? b.petal : b.tip} />
      ))}
      <circle r={r * 0.27} fill={b.heart} />
    </g>
  );
}

function Bud({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} stroke="rgba(36,38,29,.8)" strokeWidth="1.3" strokeLinejoin="round">
      <path d="M0 6 Q2 13 -1 20" stroke="#4f7a3a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M0 -11 C9 -5 9 6 0 8 C-9 6 -9 -5 0 -11 Z" fill="#ee86ab" />
      <path d="M-8 1.5 Q-3.6 4 0 0 Q3.6 4 8 1.5 Q6 10 0 10 Q-6 10 -8 1.5 Z" fill="#7fa552" />
    </g>
  );
}

/** the flight's card: the bee over an opened flower, two buds still to go */
export function MeadowScene() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <Bloom x={30} y={86} r={21} kind={0} />
      <Bloom x={101} y={102} r={14} kind={2} />
      <Bud x={86} y={34} k={1.15} />
      <Bud x={22} y={32} k={0.9} />
      <path d="M34 72 C38 58 46 54 52 58" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="1.5 4.5" strokeLinecap="round" />
      <BeeMark x={68} y={64} k={1.02} />
    </svg>
  );
}

/** the guild's card: a fruit tree from above, with its four helpers around its foot */
export function GuildScene() {
  const crown = "M60 30 C67 23 78 27 80 35 C89 36 95 45 91 53 C98 60 94 71 86 74 C85 84 74 90 66 85 C60 93 48 91 44 84 C34 85 27 76 30 67 C22 61 24 49 32 46 C32 36 43 29 51 33 C53 30 57 29 60 30 Z";
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="59" r="47" fill="none" stroke="#7a5230" strokeWidth="1.4" strokeDasharray="1.5 5" strokeLinecap="round" />
      <path d={crown} fill="#5f8a41" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M50 42 C56 37 66 38 70 44 M41 58 C44 50 52 49 56 53 M64 60 C70 55 79 58 80 64 M48 73 C54 68 62 70 64 76" fill="none" stroke="#8fbf5a" strokeWidth="4.5" strokeLinecap="round" />
      {[
        [47, 48],
        [73, 50],
        [59, 64],
        [41, 66],
        [75, 74],
        [57, 80],
      ].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="4.2" fill="#d9593f" stroke={INK} strokeWidth="1.2" />
      ))}
      <Bloom x={60} y={11} r={10} kind={5} />
      <Bloom x={108} y={59} r={10} kind={1} />
      <Bloom x={60} y={108} r={10} kind={4} />
      <Bloom x={12} y={59} r={10} kind={3} />
    </svg>
  );
}

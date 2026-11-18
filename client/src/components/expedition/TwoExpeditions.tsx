/*
 * The 60 second expedition. Two expeditions set out for the same village at
 * the same gentle pace. In A the founder carries everything in one pack, so
 * every question waits for them and their fuel runs out. In B it all lives in
 * a Game the whole village plays (history, agreements, decisions, quests,
 * the ledger), so anyone can join, anyone can rest in the rest car the
 * village pulls along, and the walk goes on.
 * The whole run is a pure function of (day, events), so scrubbing the day
 * slider and replaying always agree. Rye's voice in the copy, and the
 * founder is anyone's founder. No em-dashes.
 */

import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pause, Play, RotateCcw, UserPlus, Moon, Sun, Volume2, VolumeX } from "lucide-react";

/* ---------- palette ---------- */
const INK = "#24261d";
const RUST = "#9a4a26";
const SAP = "#4b6b3a";
const SEA = "#2b5672";
const PAPER = "#f8f2e3";
const FAINT = "#6b6a58";

/* ---------- the trail ---------- */
const W = 1100;
const H = 250;
const VB_TOP = 40;
type P = [number, number];
const SEGS: Array<[P, P, P, P]> = [
  [[30, 178], [150, 146], [250, 206], [370, 172]],
  [[370, 172], [490, 138], [600, 150], [720, 176]],
  [[720, 176], [840, 202], [950, 196], [1070, 164]],
];
const TRAIL_D =
  `M 30 178 ` + SEGS.map(([, a, b, c]) => `C ${a[0]} ${a[1]}, ${b[0]} ${b[1]}, ${c[0]} ${c[1]}`).join(" ");

function bez(s: [P, P, P, P], t: number): P {
  const u = 1 - t;
  const [p0, p1, p2, p3] = s;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}
const SAMPLES: P[] = [];
for (const s of SEGS) for (let i = 0; i < 160; i++) SAMPLES.push(bez(s, i / 160));
SAMPLES.push(SEGS[SEGS.length - 1][3]);

function yAt(x: number) {
  if (x <= SAMPLES[0][0]) return SAMPLES[0][1];
  let lo = 0;
  let hi = SAMPLES.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (SAMPLES[mid][0] < x) lo = mid;
    else hi = mid;
  }
  const a = SAMPLES[lo];
  const b = SAMPLES[hi];
  const t = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
  return a[1] + t * (b[1] - a[1]);
}

export const MILES = 64;
export const DAYS = 90;
const xOf = (mile: number) => 30 + Math.max(0, Math.min(MILES, mile)) * (1040 / MILES);

const MILESTONES: Array<{ m: number; label: string }> = [
  { m: 0, label: "set out" },
  { m: 8, label: "first circle" },
  { m: 18, label: "first garden" },
  { m: 30, label: "first homes" },
  { m: 44, label: "the ledger opens" },
  { m: 56, label: "the village" },
  { m: 64, label: "the next village" },
];

/* ---------- the simulation ---------- */
export type EvType = "rest" | "back" | "join";
export interface Ev {
  d: number;
  t: EvType;
}
export interface Beat {
  d: number;
  key: string;
  text: string;
  lane: "a" | "b" | "both";
}
export interface Sim {
  day: number;
  a: { mile: number; fuel: number; pack: number; camp: number | null; asked: number; answered: number };
  b: { mile: number; fuel: number; held: number; travelers: number; restMile: number | null; arrived: number | null; asked: number };
  resting: boolean;
  joinedAt: number | null;
  joiners: string[];
  beats: Beat[];
}

const BASE = 0.66;
const DT = 0.25;
const AUTO_REST_DAY = 58;
const JOIN_MILES = [5, 12, 20, 30, 40, 50];
const JOINERS = ["Kai", "Mira", "Leo", "Nia", "Tomás", "Bea"];
const JOIN_QUESTS = [
  "the water and soil quest",
  "the welcome circle",
  "the treasury",
  "the build crew",
  "the quest board",
  "the kitchen garden",
];

const A_MILESTONE: Record<number, string> = {
  8: "A holds its first circle. The agreements live in the founder's head.",
  18: "A plants a garden. Only the founder knows the plan.",
  30: "A raises its first homes. The founder signed every agreement alone.",
  44: "A opens a ledger. Only the founder knows where the money went.",
  56: "A reaches the village.",
  64: "A reaches the next village.",
};
const B_MILESTONE: Record<number, string> = {
  8: "B holds its first circle. The agreements go into the Game the same day.",
  18: "B plants the first garden. The planting plan is a quest in the Game, so anyone can take it.",
  30: "B raises the first homes. Two newcomers learned the build by playing, not by asking the founder.",
  44: "B opens the ledger. Every coin moves inside the Game, where anyone can see it.",
  56: "B reaches the village and keeps walking toward the next one.",
  64: "B reaches the next village. The Game already holds everything it needs to begin.",
};

/* Six kinds of knowledge every village makes. In A they pile into one pack;
   in B they're set into the Game, where anyone can pick them up. */
export const KINDS = [
  { key: "agree", label: "Agreements", share: 0.24, color: "#4b6b3a" },
  { key: "decide", label: "Decisions", share: 0.2, color: "#2b5672" },
  { key: "quest", label: "Quests and roles", share: 0.2, color: "#9a4a26" },
  { key: "ledger", label: "Ledger entries", share: 0.14, color: "#b8862f" },
  { key: "land", label: "The land plan", share: 0.12, color: "#6f8f4a" },
  { key: "story", label: "Our story", share: 0.1, color: "#7a5a8a" },
] as const;
export type KindKey = (typeof KINDS)[number]["key"];
export function splitKinds(total: number) {
  return KINDS.map((k) => ({ ...k, n: Math.floor(total * k.share + 0.5) }));
}

/* The questions a village asks along the way, and what in the Game answers them. */
const QUESTIONS: Array<{ d: number; who: string; q: string; game: string; kind: KindKey }> = [
  { d: 6, who: "Mara", q: "Where does the well go?", game: "the water agreement", kind: "agree" },
  { d: 15, who: "Teo", q: "Who holds the keys to the tool shed?", game: "the roles in the Game", kind: "quest" },
  { d: 26, who: "Ana", q: "Can my sister's family join us?", game: "the welcome quest", kind: "quest" },
  { d: 37, who: "Juno", q: "How do we decide on a second greenhouse?", game: "the decision circle", kind: "decide" },
  { d: 49, who: "Sol", q: "Where did last moon's money go?", game: "the ledger", kind: "ledger" },
  { d: 63, who: "Rafa", q: "What did we plant on the east terrace?", game: "the land plan", kind: "land" },
  { d: 78, who: "Ines", q: "Why did we choose this valley?", game: "the village story", kind: "story" },
];
const Q_RATE_A = 0.46; // questions per day that only the founder can answer
const Q_RATE_B = 0.1; // per traveler per day, all answered by the Game

export function simulate(dayTarget: number, events: Ev[]): Sim {
  const day = Math.max(0, Math.min(DAYS, dayTarget));
  const evs = [...events].sort((x, y) => x.d - y.d);
  const userTouchedRest = evs.some((e) => (e.t === "rest" || e.t === "back") && e.d < AUTO_REST_DAY);
  const a = { mile: 0, fuel: 100, pack: 4, camp: null as number | null, asked: 0, answered: 0 };
  const b = { mile: 0, fuel: 100, held: 6, travelers: 3, restMile: null as number | null, arrived: null as number | null, asked: 0 };
  let qi = 0;
  let resting = false;
  let joinedAt: number | null = null;
  let autoRested = false;
  let ei = 0;
  const joiners: string[] = [];
  const beats: Beat[] = [];
  const beat = (d: number, key: string, text: string, lane: Beat["lane"]) => beats.push({ d, key, text, lane });
  let packWarned = false;
  let fumesWarned = false;
  let aheadNoted = false;

  // events land at the start of their step
  const applyEvents = (upTo: number) => {
    while (ei < evs.length && evs[ei].d <= upTo + 1e-9) {
      const e = evs[ei++];
      if (e.t === "rest" && !resting) {
        resting = true;
        b.restMile = b.mile;
        beat(
          e.d,
          `rest-${e.d}`,
          a.camp !== null
            ? "The founder rests. A was already camped. In B they climb into the rest car, and the village carries them along."
            : "The founder rests. A stops where it stands, because every answer lives in one head. In B they climb into the rest car, and the village carries them along.",
          "both",
        );
      } else if (e.t === "back" && resting) {
        resting = false;
        b.restMile = null;
        beat(
          e.d,
          `back-${e.d}`,
          a.camp !== null
            ? "The founder is back. In B they step down from the rest car right where the group is."
            : "The founder is back. A can move again, but the pack is just as heavy. In B they step down from the rest car, miles further on.",
          "both",
        );
      } else if (e.t === "join" && joinedAt === null) {
        joinedAt = e.d;
        beat(
          e.d,
          `join-${e.d}`,
          `You join B at mile ${Math.floor(b.mile)}. You open the Game and take a quest. Nobody needed to ask the founder.`,
          "b",
        );
      }
    }
  };

  for (let d = 0; d < day - 1e-9; d += DT) {
    const step = Math.min(DT, day - d);
    applyEvents(d);
    if (!autoRested && !userTouchedRest && !resting && d >= AUTO_REST_DAY) {
      autoRested = true;
      resting = true;
      b.restMile = b.mile;
      beat(d, "auto-rest", "In B the founder takes a whole moon off in the rest car. The village carries them, and nobody stops walking.", "b");
    }

    // questions: in A they queue for the founder, in B the Game answers them
    a.asked += Q_RATE_A * step;
    if (a.camp === null && !resting) {
      const cap = 0.62 * (a.fuel / 100) * step;
      a.answered = Math.min(a.asked, a.answered + cap);
    }
    while (qi < QUESTIONS.length && QUESTIONS[qi].d <= d + step) {
      const q = QUESTIONS[qi++];
      const why = a.camp !== null ? "The founder's fire is out, so in A it waits." : resting ? "The founder is resting, so in A it waits." : "In A it joins the line for the founder.";
      beat(q.d, `q-${q.d}`, `${q.who} asks: "${q.q}" ${why} In B, ${q.game} in the Game already answers it.`, "both");
    }

    // A: one founder's pack
    if (a.camp === null) {
      if (resting) {
        a.fuel = Math.min(100, a.fuel + 1.5 * step);
      } else {
        const before = a.mile;
        const sp = BASE * 1.2 * (0.2 + 0.8 * (a.fuel / 100));
        a.mile = Math.min(MILES, a.mile + sp * step);
        a.pack += sp * step * 2.6;
        a.fuel -= step * (0.55 + a.pack * 0.05);
        for (const m of MILESTONES) if (m.m > 0 && before < m.m && a.mile >= m.m) beat(d, `a-${m.m}`, A_MILESTONE[m.m], "a");
        if (!aheadNoted && a.mile > b.mile + 0.6) {
          aheadNoted = true;
          beat(d, "a-ahead", "A pulls ahead. One person deciding everything is quick, for now.", "a");
        }
        if (!packWarned && a.pack >= 26) {
          packWarned = true;
          beat(d, "a-pack", "The pack fills up. Every role, promise and password lives with the founder, so every choice waits for them. A slows down.", "a");
        }
        if (!fumesWarned && a.fuel <= 30) {
          fumesWarned = true;
          beat(d, "a-fumes", "The founder is running on fumes. A walks at half pace now.", "a");
        }
        if (a.fuel <= 0) {
          a.fuel = 0;
          a.camp = d + step;
          beat(
            d + step,
            "a-camp",
            `Day ${Math.round(d + step)}. A makes camp at mile ${Math.floor(a.mile)}. Not a bad idea, an empty founder. The fire goes out.`,
            "a",
          );
        }
      }
    }

    // B: a Game the whole village plays
    const before = b.mile;
    const auto = JOIN_MILES.filter((m) => b.mile >= m).length;
    while (joiners.length < auto) {
      const i = joiners.length;
      joiners.push(JOINERS[i]);
      beat(d, `b-join-${i}`, `${JOINERS[i]} joins B, plays the Game, and takes ${JOIN_QUESTS[i]}.`, "b");
    }
    b.travelers = 3 + joiners.length + (joinedAt !== null ? 1 : 0);
    const sb = BASE * (0.92 + 0.02 * b.travelers);
    b.mile = Math.min(MILES, b.mile + sb * step);
    // everyone adds to the Game as they play: more players, more held
    b.held += (b.mile - before) * 1.5 + 0.12 * b.travelers * step;
    b.asked += Q_RATE_B * b.travelers * step;
    b.fuel = resting ? Math.min(100, b.fuel + 1.5 * step) : Math.max(0, b.fuel - 0.12 * step);
    for (const m of MILESTONES) if (m.m > 0 && before < m.m && b.mile >= m.m) beat(d, `b-${m.m}`, B_MILESTONE[m.m], "b");
    if (b.arrived === null && b.mile >= MILES) b.arrived = d + step;
  }

  // anything you just did at this exact day shows right away
  applyEvents(day);
  b.travelers = 3 + joiners.length + (joinedAt !== null ? 1 : 0);

  if (day >= DAYS) {
    beat(
      DAYS,
      "end",
      `Day 90. A is camped at mile ${Math.floor(a.mile)}, with ${Math.round(a.asked - a.answered)} questions still waiting on the founder. B is at mile ${Math.floor(b.mile)} and still walking. Same people, same pace, a different game.`,
      "both",
    );
  }
  return { day, a, b, resting, joinedAt, joiners, beats };
}

/* ---------- drawing: a solarpunk field kit ---------- */
const PANEL = "#3f6f8f";

/* a food forest tree: a canopy with fruit */
function Tree({ x, y, s = 1, c = "#7f9566" }: { x: number; y: number; s?: number; c?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 v-14 M0 -8 l-5 -5" stroke={INK} strokeWidth={1.3} fill="none" />
      <path d="M-12 -20 c-2 -10 8 -16 13 -12 c5 -6 15 0 11 9 c5 6 -3 13 -10 10 c-5 5 -15 1 -14 -7z" fill={c} opacity={0.88} stroke={INK} strokeWidth={1} />
      <circle cx={-5} cy={-22} r={1.8} fill="#d9822b" />
      <circle cx={5} cy={-17} r={1.8} fill="#d9822b" />
      <circle cx={3} cy={-28} r={1.6} fill="#c25a3a" />
    </g>
  );
}

/* a small solar panel on a stake */
function Panel({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 v-9" stroke={INK} strokeWidth={1} />
      <path d="M-8 -9 l14 -5 l3 5 l-14 5z" fill={PANEL} stroke={INK} strokeWidth={0.9} />
      <path d="M-4 -10.5 l4 6 M1 -12.3 l4 6" stroke="#9cc3dc" strokeWidth={0.6} />
    </g>
  );
}

/* a living-roof dome home with a round door and a panel on the roof */
function House({ x, y, c = "#e9b48a", ghost = false }: { x: number; y: number; c?: string; ghost?: boolean }) {
  const da = ghost ? "3 3" : undefined;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-13 0 a13 13 0 0 1 26 0z" fill={ghost ? "none" : c} stroke={INK} strokeWidth={1} strokeDasharray={da} />
      {!ghost && <path d="M-12 -5 a12.5 12.5 0 0 1 24 0 q-4 -3 -6 0 q-3 -4 -6 0 q-3 -4 -6 0 q-3 -3 -6 0z" fill="#8fa86a" stroke={INK} strokeWidth={0.8} />}
      <path d="M-3 0 v-5 a3 3 0 0 1 6 0 v5" fill={ghost ? "none" : "#7a5a32"} stroke={INK} strokeWidth={0.8} strokeDasharray={da} />
      {!ghost && <path d="M3 -12 l8 -2 l1.5 4 l-8 2z" fill={PANEL} stroke={INK} strokeWidth={0.7} />}
    </g>
  );
}

/* a small wind turbine */
function Turbine({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 L-1 -30 L1 -30 Z" fill="#efe6cf" stroke={INK} strokeWidth={0.9} />
      <g transform="translate(0 -31)" className="xp-spin">
        <path d="M0 0 l1 -12 l-2 0z M0 0 l10 6 l-1 2z M0 0 l-10 6 l1 2z" fill="#efe6cf" stroke={INK} strokeWidth={0.8} />
      </g>
      <circle cy={-31} r={1.6} fill={INK} />
    </g>
  );
}

/* the six kinds of knowledge, as little badges */
function Token({ x, y, kind, r = 6 }: { x: number; y: number; kind: number; r?: number }) {
  const k = KINDS[kind % KINDS.length];
  const g = r * 0.55;
  const glyph =
    k.key === "agree"
      ? <path d={`M${-g} 0 a${g * 0.7} ${g * 0.7} 0 1 1 ${g * 1.1} 0 a${g * 0.7} ${g * 0.7} 0 1 1 ${-g * 0.2} 0`} fill="none" />
      : k.key === "decide"
        ? <path d={`M0 ${-g} v${g * 2} M${-g} ${-g * 0.4} h${g * 2} M${-g} ${-g * 0.4} l-1 ${g} h2z M${g} ${-g * 0.4} l-1 ${g} h2z`} fill="none" />
        : k.key === "quest"
          ? <path d={`M0 ${-g} l${g * 0.3} ${g * 0.7} l${g * 0.7} ${g * 0.3} l${-g * 0.7} ${g * 0.3} l${-g * 0.3} ${g * 0.7} l${-g * 0.3} ${-g * 0.7} l${-g * 0.7} ${-g * 0.3} l${g * 0.7} ${-g * 0.3}z`} />
          : k.key === "ledger"
            ? <><circle r={g * 0.85} fill="none" /><path d={`M0 ${-g * 0.4} v${g * 0.8}`} /></>
            : k.key === "land"
              ? <path d={`M${-g} ${g * 0.6} c0 ${-g * 1.4} ${g * 1.6} ${-g * 1.8} ${g * 1.8} ${-g * 1.8} c0 ${g * 1.2} ${-g * 0.6} ${g * 1.8} ${-g * 1.8} ${g * 1.8}z`} fill="none" />
              : <path d={`M0 0 a${g * 0.3} ${g * 0.3} 0 1 1 ${g * 0.4} 0 a${g * 0.6} ${g * 0.6} 0 1 1 ${-g * 1.1} 0 a${g * 0.9} ${g * 0.9} 0 1 1 ${g * 1.7} 0`} fill="none" />;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <circle r={r} fill={k.color} stroke={INK} strokeWidth={0.8} />
      <g stroke={PAPER} fill={PAPER} strokeWidth={1} strokeLinecap="round">{glyph}</g>
    </g>
  );
}

/* a question bubble waiting for an answer */
function Ask({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})`}>
      <path d="M-7 -8 h14 a3 3 0 0 1 3 3 v6 a3 3 0 0 1 -3 3 h-8 l-4 4 v-4 h-2 a3 3 0 0 1 -3 -3 v-6 a3 3 0 0 1 3 -3z" fill={PAPER} stroke={RUST} strokeWidth={1.1} />
      <text x={0} y={2.6} textAnchor="middle" fontFamily="Newsreader, serif" fontWeight={600} fontSize={10} fill={RUST}>?</text>
    </g>
  );
}

function Walker({
  x,
  y,
  pack = 0,
  color = INK,
  dashed = false,
  walking = true,
  delay = 0,
}: {
  x: number;
  y: number;
  pack?: number;
  color?: string;
  dashed?: boolean;
  walking?: boolean;
  delay?: number;
}) {
  const w = 10 + pack * 1.6;
  const h = 12 + pack * 2.2;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1.5)`}>
      <g
        className={walking ? "xp-bob" : undefined}
        style={{ animationDelay: `${delay}ms` }}
        stroke={color}
        strokeWidth={1.6}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={dashed ? "2 2" : undefined}
      >
        {pack > 0 && <rect x={-w - 1} y={-16 - h + 8} width={w} height={h} rx={4} fill="#c9a36a" stroke={INK} strokeWidth={1.1} />}
        <circle cy={-22} r={4} fill={PAPER} />
        <path d="M0 -18 v11 M0 -7 l-4 7 M0 -7 l4 7 M0 -15 l5 4" />
      </g>
    </g>
  );
}

function Sitter({ x, y, color = RUST }: { x: number; y: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round">
      <circle cx={0} cy={-12} r={4} fill={PAPER} />
      <path d="M0 -8 q-2 6 6 8 M-6 0 h14" />
    </g>
  );
}

type Win = { from: number; to: number };
const WinCtx = createContext<Win>({ from: 0, to: W });

function Note({ x: want, y, lines, size = 26, color = SEA, anchor = "start" }: { x: number; y: number; lines: string[]; size?: number; color?: string; anchor?: "start" | "middle" | "end" }) {
  const WIN = useContext(WinCtx);
  const lh = size * 0.95;
  // keep handwriting inside whatever part of the lane is on screen
  const wide = Math.max(...lines.map((l) => l.length)) * size * 0.4;
  const x = anchor === "start" ? Math.max(WIN.from + 10, Math.min(want, WIN.to - wide - 10)) : want;
  return (
    <text x={x} y={Math.max(VB_TOP + size * 0.85, y - (lines.length - 1) * lh)} fontFamily="Caveat, cursive" fontSize={size} fill={color} textAnchor={anchor} className="xp-rise">
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? lh : 0}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

/* What an expedition has built so far: each appears when it reaches that mile. */
function Builds({ reached }: { reached: number }) {
  const out: ReactNode[] = [];
  const at = (m: number) => {
    const x = xOf(m);
    return { x, y: yAt(x) };
  };
  if (reached >= 8) {
    const { x, y } = at(8);
    out.push(
      <g key="circle" className="xp-rise"><g transform={`translate(${x - 26} ${y - 46})`}>
        {Array.from({ length: 7 }, (_, i) => {
          const t = (i / 7) * Math.PI * 2;
          return <circle key={i} cx={Math.cos(t) * 13} cy={Math.sin(t) * 5} r={2.4} fill="#a59f86" stroke={INK} strokeWidth={0.8} />;
        })}
        <path d="M0 -2 c-4 -6 2 -9 0 -15 c5 4 6 10 0 15z" fill="#e3954f" stroke={INK} strokeWidth={0.8} />
      </g></g>,
    );
  }
  if (reached >= 18) {
    const { x, y } = at(18);
    out.push(
      <g key="garden" className="xp-rise">
        <rect x={x - 34} y={y - 44} width={60} height={7} rx={2} fill="#a9825a" stroke={INK} strokeWidth={0.9} />
        {Array.from({ length: 6 }, (_, i) => (
          <path key={i} d={`M${x - 30 + i * 10} ${y - 44} v-5 m0 0 q-4 -4 -5 0 m5 0 q4 -5 5 -1`} stroke={SAP} strokeWidth={1.4} fill="none" />
        ))}
        <Panel x={x + 34} y={y - 37} s={0.9} />
      </g>,
    );
  }
  if (reached >= 30) {
    const { x, y } = at(30);
    out.push(
      <g key="homes" className="xp-rise">
        <House x={x - 30} y={y - 40} />
        <House x={x + 30} y={y - 44} c="#f0c79c" />
      </g>,
    );
  }
  if (reached >= 44) {
    const { x, y } = at(44);
    out.push(
      <g key="ledger" className="xp-rise"><g transform={`translate(${x - 30} ${y - 40})`}>
        {/* the commons hall: a pavilion under a solar roof, the treasury inside */}
        <path d="M-16 0 v-16 M16 0 v-16" stroke={INK} strokeWidth={1.3} />
        <path d="M-21 -15 l21 -9 l21 9z" fill={PANEL} stroke={INK} strokeWidth={1} />
        <path d="M-11 -19 l4 4 M-2 -23 l4 8 M8 -19 l4 4" stroke="#9cc3dc" strokeWidth={0.6} />
        <circle cx={0} cy={-6} r={4.5} fill="#e8b04a" stroke={INK} strokeWidth={0.9} />
        <path d="M0 -8 v4" stroke={INK} strokeWidth={0.9} />
      </g></g>,
    );
  }
  if (reached >= 56) {
    const { x, y } = at(56);
    out.push(
      <g key="village" className="xp-rise">
        {[
          [-62, -40, "#e9b48a"],
          [-38, -50, "#f0c79c"],
          [-14, -44, "#e0a77a"],
          [-80, -50, "#f0c79c"],
          [12, -52, "#e9b48a"],
        ].map(([dx, dy, c]) => (
          <House key={`${dx}`} x={x + (dx as number)} y={y + (dy as number)} c={c as string} />
        ))}
        <Turbine x={x + 34} y={y - 44} />
        <Panel x={x - 98} y={y - 38} />
      </g>,
    );
  }
  if (reached >= 63.5) {
    const { x, y } = at(64);
    out.push(
      <g key="next" className="xp-rise">
        <House x={x - 40} y={y - 40} ghost />
      </g>,
    );
  }
  return <>{out}</>;
}

/* The landscape is static: one memoized svg under the moving parts. */
const Land = memo(function Land({ uid }: { uid: string }) {
  const trees: Array<[number, number, number]> = [
    [110, 150, 0.9],
    [180, 140, 0.7],
    [300, 150, 0.8],
    [470, 128, 0.8],
    [520, 136, 1],
    [640, 132, 0.75],
    [860, 140, 0.9],
    [795, 128, 0.7],
  ];
  return (
    <svg viewBox={`0 ${VB_TOP} ${W} ${H - VB_TOP}`} className="xp-svg" aria-hidden="true">
      <defs>
        <filter id={`xp-wc-${uid}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={3} seed={uid === "a" ? 1 : 2} />
          <feDisplacementMap in="SourceGraphic" scale={9} />
          <feGaussianBlur stdDeviation={0.6} />
        </filter>
      </defs>
      <rect y={VB_TOP} width={W} height={H} fill={uid === "a" ? "#f6eedb" : "#f3f1dc"} />
      <circle cx={uid === "a" ? 980 : 160} cy={72} r={16} fill="#f3cf7a" opacity={0.55} />
      <path filter={`url(#xp-wc-${uid})`} d="M0 120 C 120 70, 220 96, 330 82 S 560 40, 700 78 S 930 60, 1100 92 L1100 250 L0 250Z" fill="#cfd7b4" opacity={0.75} />
      <path filter={`url(#xp-wc-${uid})`} d="M0 150 C 140 120, 260 150, 400 132 S 640 112, 780 140 S 980 128, 1100 138 L1100 250 L0 250Z" fill="#aebd8c" opacity={0.8} />
      <path filter={`url(#xp-wc-${uid})`} d="M0 196 C 200 180, 420 210, 640 196 S 940 186, 1100 200 L1100 250 L0 250Z" fill="#e7d8b2" opacity={0.9} />
      {trees.map(([x, y, s]) => (
        <Tree key={x} x={x} y={y} s={s} />
      ))}
      <path d={TRAIL_D} fill="none" stroke={PAPER} strokeOpacity={0.8} strokeWidth={9} strokeDasharray="2 14" strokeLinecap="round" />
      <path d={TRAIL_D} fill="none" stroke={RUST} strokeOpacity={0.35} strokeWidth={4.5} strokeDasharray="2 14" strokeLinecap="round" />
    </svg>
  );
});

function Milestones({ reached, fs }: { reached: number; fs: number }) {
  return (
    <>
      {MILESTONES.map(({ m, label }) => {
        const x = xOf(m);
        const y = yAt(x);
        const on = m <= reached + 1e-6;
        const last = m === MILES;
        const anchor = last ? "end" : m === 0 ? "start" : "middle";
        const lx = m === 0 ? x - 8 : x;
        return (
          <g key={m} opacity={on ? 1 : 0.55} style={{ transition: "opacity .6s" }}>
            <path d={`M${x} ${y} v-30`} stroke={INK} strokeWidth={1.3} />
            <path d={`M${x} ${y - 30} c6 -4 14 -2 16 3 c-5 4 -12 4 -16 1z`} fill={on ? SAP : "#8a8670"} stroke={INK} strokeWidth={0.7} style={{ transition: "fill .6s" }} />
            <circle cx={x} cy={y - 32} r={2.6} fill={on ? "#e8b04a" : "#cfc6a8"} stroke={INK} strokeWidth={0.7} />
            <text x={lx} y={last ? y - 46 - 8 * (fs - 1) : y + 24 + 6 * (fs - 1)} textAnchor={anchor} fontFamily="IBM Plex Mono, monospace" fontSize={12 * fs} letterSpacing={1} fill={INK}>
              {label.toUpperCase()}
            </text>
            <text x={lx} y={last ? y - 33 - 4 * (fs - 1) : y + 37 + 14 * (fs - 1)} textAnchor={anchor} fontFamily="IBM Plex Mono, monospace" fontSize={11 * fs} fill={FAINT}>
              mile {m}
            </text>
          </g>
        );
      })}
    </>
  );
}

function Walked({ uid, mile }: { uid: string; mile: number }) {
  const x = xOf(mile);
  return (
    <>
      <clipPath id={`xp-done-${uid}`}>
        <rect x={0} y={0} width={x} height={H} />
      </clipPath>
      <path d={TRAIL_D} clipPath={`url(#xp-done-${uid})`} fill="none" stroke={RUST} strokeWidth={5} strokeDasharray="2 14" strokeLinecap="round" />
    </>
  );
}

/* questions waiting on the founder, stacked above them */
function Queue({ x, y, n }: { x: number; y: number; n: number }) {
  // one short row of bubbles, then a count: it reads at a glance
  const shown = Math.min(3, n);
  return (
    <g>
      {Array.from({ length: shown }, (_, i) => (
        <Ask key={i} x={x - 18 + i * 19} y={y - (i % 2) * 4} s={1.1} />
      ))}
      {n > shown && (
        <text x={x + 42} y={y + 3} fontFamily="IBM Plex Mono, monospace" fontSize={13} fontWeight={600} fill={RUST}>
          +{n - shown}
        </text>
      )}
    </g>
  );
}

/* knowledge tokens tucked into (and spilling out of) the founder's pack */
function PackTokens({ x, y, n }: { x: number; y: number; n: number }) {
  const shown = Math.min(10, Math.floor(n / 4));
  return (
    <g>
      {Array.from({ length: shown }, (_, i) => (
        <Token key={i} x={x + (i % 4) * 9 - 13} y={y - Math.floor(i / 4) * 9} kind={i} r={4.2} />
      ))}
    </g>
  );
}

function LaneA({ sim, fs }: { sim: Sim; fs: number }) {
  const { a, resting } = sim;
  const x = xOf(a.mile);
  const y = yAt(x);
  const pack = Math.min(9, a.pack / 6);
  const waiting = Math.round(a.asked - a.answered);
  let scene: ReactNode;
  if (a.camp !== null) {
    scene = (
      <g key="camp" className="xp-rise">
        <g transform={`translate(${x + 6} ${y - 2}) scale(1.45)`}>
          <path d="M-22 0 L0 -26 L22 0Z" fill="#d9c49a" stroke={INK} strokeWidth={1.3} />
          <path d="M0 -26 V0" stroke={INK} />
          <g transform="translate(34 0)">
            <path d="M-7 0 l7 -5 l7 5" stroke={INK} strokeWidth={1.2} fill="none" />
            <path d="M0 -8 c-6 -8 6 -12 0 -22 c-5 -6 3 -10 1 -16" stroke="#8a8670" strokeWidth={1.2} fill="none" className="xp-smoke" />
          </g>
          <g transform="translate(-40 2)">
            <rect x={-16} y={-34} width={30} height={34} rx={6} fill="#c9a36a" stroke={INK} strokeWidth={1.2} />
            <path d="M-12 -24 h22 M-12 -16 h22 M-12 -8 h22" stroke={INK} strokeOpacity={0.4} />
          </g>
          <Sitter x={50} y={4} color={INK} />
        </g>
        <Note
          x={fs > 1 ? Math.max(20, x - 110) : Math.max(20, x - 150)}
          y={y - 80}
          size={fs > 1 ? 24 : 26}
          lines={fs > 1 ? ["made camp.", "couldn't carry it", "any further."] : ["made camp. couldn't carry it any further."]}
        />
        <Queue x={x + 132} y={y - 30} n={waiting} />
      </g>
    );
  } else if (resting) {
    scene = (
      <g key="wait">
        <g transform={`translate(${x - 30} ${y + 2})`}>
          <rect x={-14} y={-30} width={22} height={28} rx={5} fill="#c9a36a" stroke={INK} strokeWidth={1.1} />
        </g>
        <Sitter x={x} y={y + 2} color={RUST} />
        <Note x={Math.max(20, x - 90)} y={y - 54} size={26 * Math.min(fs, 1.15)} lines={["everyone waits for the founder."]} />
        <Queue x={x + 60} y={y - 26} n={waiting} />
      </g>
    );
  } else {
    scene = (
      <g key="walk">
        <Walker x={x} y={y + 2} pack={pack} color={RUST} walking={sim.day > 0 && sim.day < DAYS} />
        {pack > 0.4 && <PackTokens x={x - 14 - pack * 1.2} y={y - 14 - pack * 1.2} n={a.pack} />}
        {sim.day > 0 && (
          <text x={x} y={y - 50 - pack * 3.4} textAnchor="middle" fontFamily="Caveat, cursive" fontSize={20 * Math.min(fs, 1.15)} fill={RUST}>
            founder
          </text>
        )}
        {waiting > 0 && <Queue x={x + 44} y={y - 34} n={waiting} />}
      </g>
    );
  }
  return (
    <>
      <Walked uid="a" mile={a.mile} />
      <Builds reached={a.mile} />
      <Milestones reached={a.mile} fs={fs} />
      {scene}
    </>
  );
}

const B_COLORS = [INK, SAP, SEA, INK, SAP, SEA, INK, SAP, SEA, INK];

/* The village Game: a solar wagon carrying a glowing board where everything
   the village knows is set in place, so anyone can play it. */
function GameCart({ x, y, held }: { x: number; y: number; held: number }) {
  const slots = Math.min(12, Math.round(held / 6));
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1.45)`}>
      <ellipse cx={0} cy={-24} rx={30} ry={11} fill="#f3cf7a" opacity={0.35} className="xp-glow" />
      {/* solar canopy */}
      <path d="M-24 -14 v-30 M24 -14 v-30" stroke={INK} strokeWidth={1.2} />
      <path d="M-30 -42 l30 -10 l30 10 z" fill={PANEL} stroke={INK} strokeWidth={1} />
      <path d="M-16 -46 l4 4 M-4 -50 l4 8 M10 -48 l4 6" stroke="#9cc3dc" strokeWidth={0.6} />
      {/* the board: a hex of slots that fill as the village learns */}
      <path d="M-26 -14 l6 -12 h40 l6 12 z" fill="#efe1bd" stroke={INK} strokeWidth={1.1} />
      {Array.from({ length: 12 }, (_, i) => {
        const cx = -18 + (i % 6) * 7.2;
        const cy = i < 6 ? -22 : -17;
        return i < slots ? <Token key={i} x={cx} y={cy} kind={i} r={3.1} /> : <circle key={i} cx={cx} cy={cy} r={2.6} fill="none" stroke={INK} strokeOpacity={0.35} strokeWidth={0.7} />;
      })}
      {/* sunflower wheels */}
      {[-16, 16].map((wx) => (
        <g key={wx} transform={`translate(${wx} -4)`}>
          <circle r={7} fill="#f2c45a" stroke={INK} strokeWidth={1} />
          <circle r={3} fill="#7a5a32" />
        </g>
      ))}
      <path d="M27 -10 l14 -3" stroke={INK} strokeWidth={1.2} />
    </g>
  );
}

/* the rest car: a hammock under a leaf awning, hitched behind the Game */
function RestCar({ x, y, riders }: { x: number; y: number; riders: Array<{ key: string; color: string }> }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(1.35)`}>
      <path d="M-24 -10 h48 l-4 8 h-40 z" fill="#d9c49a" stroke={INK} strokeWidth={1.1} />
      <path d="M-20 -10 v-22 M20 -10 v-22" stroke={INK} strokeWidth={1.1} />
      <path d="M-26 -30 q26 -14 52 0 q-26 -6 -52 0z" fill="#8fa86a" stroke={INK} strokeWidth={1} />
      <path d="M-20 -22 q20 12 40 0" fill="none" stroke="#b5653b" strokeWidth={1.4} />
      {riders.slice(0, 2).map((r, i) => (
        <g key={r.key} transform={`translate(${-8 + i * 14} -18)`} stroke={r.color} strokeWidth={1.4} fill="none" strokeLinecap="round">
          <circle r={3.2} fill={PAPER} />
          <path d="M3 1 h9" />
        </g>
      ))}
      {riders.length > 0 && (
        <text x={14} y={-36} fontFamily="Caveat, cursive" fontSize={14} fill={SEA}>
          z z
        </text>
      )}
      {[-14, 14].map((wx) => (
        <circle key={wx} cx={wx} cy={0} r={5} fill={PAPER} stroke={INK} strokeWidth={1} />
      ))}
      <path d="M24 -6 l12 -2" stroke={INK} strokeWidth={1.1} />
    </g>
  );
}

function LaneB({ sim, fs, onJoin }: { sim: Sim; fs: number; onJoin: () => void }) {
  const { b, resting, joinedAt } = sim;
  const lead = xOf(b.mile);
  const moving = sim.day > 0 && sim.day < DAYS && b.mile < MILES;
  // the group: everyone walking (the founder among them unless resting), you at the back
  const people: Array<{ key: string; color: string; dashed?: boolean; label?: string }> = [];
  const riders: Array<{ key: string; color: string }> = [];
  const crew = b.travelers - (joinedAt !== null ? 1 : 0);
  // once the crew is big enough, someone is always taking a turn in the rest car
  const napper = crew >= 6 ? 4 : -1;
  for (let i = 0; i < crew; i++) {
    if (i === 1) {
      if (!resting) people.push({ key: "founder", color: RUST, label: "founder" });
      else riders.push({ key: "founder", color: RUST });
      continue;
    }
    if (i === napper) {
      riders.push({ key: `t${i}`, color: B_COLORS[i] });
      continue;
    }
    people.push({ key: `t${i}`, color: B_COLORS[i] });
  }
  if (joinedAt !== null) people.splice(Math.min(people.length, 3), 0, { key: "you", color: SEA, dashed: true, label: "you" });
  // past eight walkers the group just reads as a crowd, so draw the front of it
  people.splice(8);
  const gap = 31;
  const cartX = lead - people.length * gap - 42;
  const carX = cartX - 102;
  return (
    <>
      <Walked uid="b" mile={b.mile} />
      <Builds reached={b.mile} />
      <Milestones reached={b.mile} fs={fs} />
      {/* the Game, and the rest car it pulls */}
      {cartX > 30 && <GameCart x={cartX} y={yAt(cartX)} held={b.held} />}
      {carX > 30 && <RestCar x={carX} y={yAt(carX)} riders={riders} />}
      {resting && carX > 30 && (
        <Note
          x={Math.max(16, carX - (fs > 1 ? 90 : 230))}
          y={yAt(carX) - 84}
          size={24 * Math.min(fs, 1.15)}
          lines={fs > 1 ? ["the founder rests.", "the village carries them."] : ["the founder rests in the rest car. the village carries them."]}
        />
      )}
      {people.map((p, i) => {
        // the rest of the line is still coming onto the map from the left
        const x = lead - i * gap;
        if (x < 22) return null;
        return (
          <g key={p.key}>
            <Walker x={x} y={yAt(x) + 2} pack={0} color={p.color} dashed={p.dashed} walking={moving} delay={i * 130} />
            {p.label && (
              <text x={x} y={yAt(x) - 44} textAnchor="middle" fontFamily="Caveat, cursive" fontSize={20 * Math.min(fs, 1.15)} fill={p.color}>
                {p.label}
              </text>
            )}
          </g>
        );
      })}
      {joinedAt === null && sim.day > 0 && sim.day < DAYS && (
        <g className="xp-you" onClick={onJoin} aria-hidden="true">
          {(() => {
            let jx = Math.max(60, carX - 60);
            // stay clear of the rest car note
            if (resting && jx > carX - 160) jx = Math.max(60, carX - 170);
            const jy = yAt(jx) - 30;
            return (
              <>
                <Walker x={jx} y={jy} dashed color={SEA} walking={false} />
                <path d={`M${jx + 10} ${jy - 30} q16 -10 34 -2`} stroke={SEA} strokeDasharray="3 4" fill="none" strokeWidth={1.2} />
                <text x={jx} y={jy - 46} textAnchor="middle" fontFamily="Caveat, cursive" fontSize={26 * Math.min(fs, 1.15)} fill={SEA}>
                  you?
                </text>
              </>
            );
          })()}
        </g>
      )}
    </>
  );
}

/* A lane: static land underneath, moving parts on top. On phones the lane is a
   wide strip that pans to follow the walkers. */
function Lane({ uid, focusMile, label, dusk = false, children }: { uid: "a" | "b"; focusMile: number; label: string; dusk?: boolean; children: (fs: number) => ReactNode }) {
  const view = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(0);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVw(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = vw > 0 && vw < 640;
  const track = narrow ? Math.max(vw * 2.4, 820) : vw;
  const fs = narrow ? 1.25 : 1;
  const focus = (xOf(focusMile) / W) * track;
  const offset = narrow ? Math.max(0, Math.min(track - vw, focus - vw * 0.58)) : 0;
  const win: Win = narrow ? { from: (offset / track) * W, to: ((offset + vw) / track) * W } : { from: 0, to: W };
  return (
    <div ref={view} className="xp-view" role="img" aria-label={label}>
      <div className="xp-track" style={{ width: narrow ? `${track}px` : "100%", transform: `translateX(${-offset.toFixed(1)}px)` }}>
        <Land uid={uid} />
        <svg viewBox={`0 ${VB_TOP} ${W} ${H - VB_TOP}`} className="xp-svg xp-top" aria-hidden="true">
          <WinCtx.Provider value={win}>{children(fs)}</WinCtx.Provider>
        </svg>
      </div>
      <div className={`xp-dusk${dusk ? " is-on" : ""}`} aria-hidden="true" />
    </div>
  );
}

function Fuel({ level, color, who }: { level: number; color: string; who: string }) {
  const pct = Math.round(Math.max(0, Math.min(100, level)));
  return (
    <span className="inline-flex items-center gap-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${who} fuel`}>
      <span className="mpe-mono text-[0.68rem] uppercase">fuel</span>
      <span className={`xp-fuel${pct > 0 && pct < 25 ? " xp-fuel-low" : ""}`}>
        <span style={{ width: `${pct}%`, background: pct < 25 ? RUST : color }} />
      </span>
    </span>
  );
}

function fuelWord(f: number) {
  if (f <= 0.5) return "out";
  if (f < 25) return "nearly out";
  if (f < 60) return "low";
  if (f < 85) return "good";
  return "full";
}

/* The moon over the trail: new on day 0, full around day 15, every 30 days. */
function MoonPhase({ day }: { day: number }) {
  const t = (day % 30) / 30; // 0 new, .5 full
  const lit = 1 - Math.abs(1 - 2 * t); // 0..1..0
  // a terminator ellipse slides across the disc
  const rx = Math.abs(1 - 2 * lit) * 8;
  const waxing = t < 0.5;
  const sweepLit = lit > 0.5 ? 1 : 0;
  const d = `M9 1 A8 8 0 0 ${waxing ? 1 : 0} 9 17 A${rx.toFixed(2)} 8 0 0 ${waxing ? (sweepLit ? 1 : 0) : sweepLit ? 0 : 1} 9 1Z`;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <circle cx="9" cy="9" r="8" fill="#e6dbc0" stroke={INK} strokeWidth="1.2" />
      {lit > 0.02 && <path d={d} fill="#fbf3dc" />}
      <circle cx="9" cy="9" r="8" fill="none" stroke={INK} strokeWidth="1.2" />
    </svg>
  );
}

/* A soft chime, synthesized, so there is nothing to download. Off until asked. */
let audio: AudioContext | null = null;
function chime(freq: number, gain = 0.07) {
  try {
    audio = audio ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const t = audio.currentTime;
    for (const [mult, g] of [[1, gain], [2.01, gain * 0.35], [3.02, gain * 0.12]] as const) {
      const o = audio.createOscillator();
      const v = audio.createGain();
      o.type = "sine";
      o.frequency.value = freq * mult;
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(g, t + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(v).connect(audio.destination);
      o.start(t);
      o.stop(t + 1.7);
    }
  } catch {
    /* no sound is fine */
  }
}
const BEAT_TONE: Record<string, number> = { "a-camp": 196, "auto-rest": 392, end: 523.25 };
function toneFor(key: string) {
  if (BEAT_TONE[key]) return BEAT_TONE[key];
  if (key.startsWith("b-join") || key.startsWith("join")) return 659.25;
  if (key.startsWith("b-")) return 587.33;
  if (key.startsWith("a-")) return 293.66;
  return 440;
}

/* ---------- the experiment ---------- */
export default function TwoExpeditions() {
  const [day, setDay] = useState(0);
  const [events, setEvents] = useState<Ev[]>([]);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const visible = useRef(true);

  const lanes = useRef<HTMLDivElement>(null);
  const [sound, setSound] = useState(false);
  const heard = useRef(0);
  const started = useRef(false);
  const sim = useMemo(() => simulate(day, events), [day, events]);
  const done = day >= DAYS;

  // walk: 90 days in about 60 seconds, paused while the experiment is off screen
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (visible.current) {
        setDay((d) => {
          const n = Math.min(DAYS, d + dt * (DAYS / 60));
          if (n >= DAYS) setPlaying(false);
          return n;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // set out on its own the first time most of both trails are on screen
  useEffect(() => {
    const el = lanes.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !started.current) {
          started.current = true;
          setPlaying(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // chime once for each new entry in the trail log while walking
  useEffect(() => {
    const n = sim.beats.length;
    if (sound && playing && n > heard.current) chime(toneFor(sim.beats[n - 1].key));
    heard.current = n;
  }, [sim.beats, sound, playing]);

  const play = () => {
    started.current = true;
    if (done) {
      setDay(0);
      setEvents([]);
    }
    setPlaying((p) => (done ? true : !p));
  };
  const reset = () => {
    started.current = true;
    setPlaying(false);
    setDay(0);
    setEvents([]);
  };
  const toggleRest = () => {
    if (done) return;
    setEvents((es) => [...es, { d: day, t: sim.resting ? "back" : "rest" }]);
    if (!playing && day === 0) setPlaying(true);
  };
  const join = useCallback(() => {
    if (sim.joinedAt !== null || done) return;
    setEvents((es) => [...es, { d: day, t: "join" }]);
    if (!playing) setPlaying(true);
  }, [sim.joinedAt, done, day, playing]);
  const scrub = (v: number) => {
    started.current = true;
    setPlaying(false);
    setDay(v);
    setEvents((es) => es.filter((e) => e.d <= v));
  };

  const log = sim.beats.slice(-3).reverse();
  const latest = log[0];
  const intro =
    "Two expeditions stand at the trailhead, headed for the same village. Press Set out, then send the founder to rest whenever you like.";
  const farther = sim.a.mile > 1 ? sim.b.mile / sim.a.mile : 0;
  const aStatus = sim.a.camp !== null ? `camped day ${Math.round(sim.a.camp)}` : sim.resting && day > 0 ? "waiting for the founder" : day > 0 ? "walking" : "at the trailhead";
  const aWaiting = Math.round(sim.a.asked - sim.a.answered);
  const aKinds = splitKinds(sim.a.pack);
  const bKinds = splitKinds(sim.b.held);
  const bStatus = day === 0 ? "at the trailhead" : sim.b.arrived !== null ? "at the next village" : "still walking";
  const bResting = (sim.resting ? 1 : 0) + (sim.b.travelers >= 6 ? 1 : 0);

  return (
    <div ref={root} className="xp">
      <div ref={lanes}>
      {/* Lane A */}
      <section className="xp-lane" aria-label="Expedition A, the founder company">
        <header className="xp-lane-h">
          <div>
            <p className="mpe-mono text-[0.68rem] uppercase m-0 mb-1" style={{ color: FAINT }}>Expedition A · the founder company</p>
            <p className="mpe-display text-[1.35rem] sm:text-[1.6rem] m-0">One founder&apos;s pack</p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
            <span className="mpe-chip mpe-mono text-[0.68rem] uppercase px-2 py-1" style={{ color: RUST }}>
              {Math.round(sim.a.pack)} things only the founder knows
            </span>
            {aWaiting > 0 && (
              <span className="mpe-chip mpe-mono text-[0.68rem] uppercase px-2 py-1" style={{ color: RUST, borderStyle: "dashed" }}>
                {aWaiting} {aWaiting === 1 ? "question" : "questions"} waiting on them
              </span>
            )}
            <Fuel level={sim.a.fuel} color="#c9a36a" who="Expedition A, the founder's" />
            <span className="mpe-mono text-[0.72rem] uppercase">
              mile <b className="xp-mile">{Math.floor(sim.a.mile)}</b> · {aStatus}
            </span>
          </div>
        </header>
        <Lane uid="a" focusMile={sim.a.mile} dusk={sim.a.camp !== null} label={`Expedition A: mile ${Math.floor(sim.a.mile)}, ${aStatus}.`}>
          {(fs) => <LaneA sim={sim} fs={fs} />}
        </Lane>
      </section>

      {/* Lane B */}
      <section className="xp-lane mt-4" aria-label="Expedition B, the village game">
        <header className="xp-lane-h">
          <div>
            <p className="mpe-mono text-[0.68rem] uppercase m-0 mb-1" style={{ color: FAINT }}>Expedition B · the village game</p>
            <p className="mpe-display text-[1.35rem] sm:text-[1.6rem] m-0">A Game the whole village plays</p>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
            <span className="mpe-chip mpe-mono text-[0.68rem] uppercase px-2 py-1" style={{ color: SAP }}>
              {Math.round(sim.b.held)} things the Game holds<span className="hidden sm:inline"> · anyone can play</span>
            </span>
            <span className="mpe-chip mpe-mono text-[0.68rem] uppercase px-2 py-1" style={{ color: SEA }}>
              {sim.b.travelers} travelers{bResting ? ` · ${bResting} in the rest car` : ""}
            </span>
            {sim.a.camp !== null && farther >= 1.5 && (
              <span className="xp-stamp mpe-mono text-[0.68rem] uppercase" key={Math.floor(farther * 2)}>
                {farther.toFixed(1)}× farther
              </span>
            )}
            <Fuel level={sim.b.fuel} color={SAP} who="Expedition B, the founder's" />
            <span className="mpe-mono text-[0.72rem] uppercase">
              mile <b className="xp-mile">{Math.floor(sim.b.mile)}</b> · {bStatus}
            </span>
          </div>
        </header>
        <Lane uid="b" focusMile={Math.max(0, sim.b.mile - 2)} label={`Expedition B: mile ${Math.floor(sim.b.mile)}, ${bStatus}, ${sim.b.travelers} travelers.`}>
          {(fs) => <LaneB sim={sim} fs={fs} onJoin={join} />}
        </Lane>
      </section>

      </div>

      <div className="grid lg:grid-cols-[1.35fr_1fr] gap-7 mt-7 items-start [&>*]:min-w-0">
        <div>
          <div className="flex items-center gap-3 mb-4">
            <MoonPhase day={day} />
            <label htmlFor="xp-day" className="mpe-mono text-[0.72rem] uppercase whitespace-nowrap">
              Day {Math.floor(day)} <span style={{ color: FAINT }}>of {DAYS}</span>
            </label>
            <input
              id="xp-day"
              type="range"
              min={0}
              max={DAYS}
              step={0.25}
              value={day}
              onChange={(e) => scrub(Number(e.target.value))}
              onKeyDown={(e) => {
                const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
                if (k) {
                  e.preventDefault();
                  scrub(Math.max(0, Math.min(DAYS, k > 0 ? Math.floor(day) + 1 : Math.ceil(day) - 1)));
                }
              }}
              aria-valuetext={`Day ${Math.floor(day)} of ${DAYS}`}
              className="xp-range"
              style={{ ["--p" as string]: `${(day / DAYS) * 100}%` }}
            />
            <span className="hidden sm:inline mpe-mono text-[0.72rem] uppercase whitespace-nowrap" style={{ color: FAINT }}>3 moons</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={play} className="mpe-btn mpe-btn-gold">
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {playing ? "Pause" : done ? "Walk it again" : day > 0 ? "Keep walking" : "Set out"}
            </button>
            <button type="button" onClick={toggleRest} aria-disabled={done} className="mpe-btn mpe-btn-ghost aria-disabled:opacity-40">
              {sim.resting ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              {sim.resting ? "Bring the founder back" : "Send the founder to rest"}
            </button>
            <button
              type="button"
              onClick={join}
              aria-disabled={sim.joinedAt !== null || done}
              className="mpe-btn mpe-btn-ghost aria-disabled:opacity-50"
              style={{ borderColor: SEA, color: SEA }}
            >
              <UserPlus className="w-4 h-4" />
              {sim.joinedAt !== null ? "You're walking with B" : "Join as a traveler"}
            </button>
            <button type="button" onClick={reset} className="mpe-btn mpe-btn-ghost" aria-label="Back to the trailhead" title="Back to the trailhead">
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const on = !sound;
                setSound(on);
                if (on) chime(587.33, 0.05);
              }}
              aria-pressed={sound}
              aria-label="Milestone chimes"
              title={sound ? "Chimes on" : "Chimes off"}
              className="mpe-btn mpe-btn-ghost"
            >
              {sound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
          {done ? (
            <div className="xp-end mt-5" aria-live="polite">
              <p className="mpe-mono text-[0.68rem] uppercase m-0 mb-3" style={{ color: RUST }}>Day 90 · three moons on the trail</p>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <p className="mpe-mono text-[0.62rem] uppercase m-0" style={{ color: FAINT }}>A · one pack</p>
                  <p className="mpe-display text-5xl m-0 mt-1">{Math.floor(sim.a.mile)}<span className="text-xl"> mi</span></p>
                  <p className="m-0 text-[0.9rem]" style={{ color: FAINT }}>{sim.a.camp !== null ? `camped on day ${Math.round(sim.a.camp)}` : "still walking"}</p>
                </div>
                <div>
                  <p className="mpe-mono text-[0.62rem] uppercase m-0" style={{ color: SAP }}>B · village game</p>
                  <p className="mpe-display text-5xl m-0 mt-1" style={{ color: SAP }}>{Math.floor(sim.b.mile)}<span className="text-xl"> mi</span></p>
                  <p className="m-0 text-[0.9rem]" style={{ color: FAINT }}>{sim.b.travelers} travelers, still walking</p>
                </div>
              </div>
              <p className="m-0 text-[1.05rem] leading-relaxed">
                Same people, same pace. B went {farther >= 1 ? `${farther.toFixed(1)} times` : "just"} as far
                {sim.resting ? ", and its founder rode a whole moon in the rest car" : ""}. In A, {aWaiting} questions are
                still waiting on one tired founder. In B the Game answered every one, because the whole village holds what
                it knows.
                {sim.joinedAt !== null ? ` You walked ${Math.max(1, Math.floor(sim.b.mile - (simulate(sim.joinedAt, []).b.mile)))} of those miles with us.` : ""} That&apos;s the game I&apos;m building.
              </p>
              <div className="flex flex-wrap gap-2.5 mt-4">
                <a href="#your-path" className="mpe-btn mpe-btn-gold !bg-[#4b6b3a] hover:!bg-[#3c5730]">Walk with us</a>
                <button type="button" onClick={play} className="mpe-btn mpe-btn-ghost">
                  <RotateCcw className="w-4 h-4" />
                  Walk it again
                </button>
              </div>
            </div>
          ) : (
          <div className="xp-log mt-5">
            <p className="mpe-mono text-[0.68rem] uppercase m-0 mb-2" style={{ color: RUST }}>
              From the trail log{latest ? ` · day ${Math.max(1, Math.round(latest.d))}` : ""}
            </p>
            <p className="m-0 text-[1.02rem] leading-relaxed" aria-live="polite">
              {latest ? latest.text : intro}
            </p>
            {log.slice(1).map((b) => (
              <p key={b.key} className="m-0 mt-2 text-[0.9rem] leading-relaxed" style={{ color: FAINT }}>
                <span className="mpe-mono text-[0.62rem] uppercase mr-2">day {Math.max(1, Math.round(b.d))}</span>
                {b.text}
              </p>
            ))}
          </div>
          )}
        </div>
        <div className="xp-table">
          <p className="mpe-mono text-[0.68rem] uppercase m-0 mb-2 px-2.5">Expedition log</p>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Measure</span></th>
                <th scope="col" className="mpe-mono text-[0.62rem] uppercase">A · one pack</th>
                <th scope="col" className="mpe-mono text-[0.62rem] uppercase" style={{ color: SAP }}>B · village game</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Distance</th>
                <td>{Math.floor(sim.a.mile)} miles</td>
                <td><b>{Math.floor(sim.b.mile)} miles</b></td>
              </tr>
              <tr>
                <th scope="row">Where the knowledge lives</th>
                <td>one head</td>
                <td><b>the Game</b></td>
              </tr>
              {[[0, 1], [2, 3], [4, 5]].map(([i, j]) => (
                <tr key={i}>
                  <th scope="row" className="!text-[0.82rem]">
                    <span className="inline-flex gap-1 align-middle mr-1.5" aria-hidden="true">
                      <svg width="12" height="12" viewBox="-6 -6 12 12"><circle r="5.5" fill={KINDS[i].color} /></svg>
                      <svg width="12" height="12" viewBox="-6 -6 12 12"><circle r="5.5" fill={KINDS[j].color} /></svg>
                    </span>
                    {KINDS[i].label} and {KINDS[j].label.toLowerCase()}
                  </th>
                  <td>{aKinds[i].n + aKinds[j].n} in one head</td>
                  <td><b>{bKinds[i].n + bKinds[j].n} in the Game</b></td>
                </tr>
              ))}
              <tr>
                <th scope="row">Questions waiting</th>
                <td>{aWaiting} on the founder</td>
                <td><b>none</b></td>
              </tr>
              <tr>
                <th scope="row">Travelers on the trail</th>
                <td>1</td>
                <td><b>{sim.b.travelers}</b></td>
              </tr>
              <tr>
                <th scope="row">When the founder rests</th>
                <td>everyone waits</td>
                <td><b>they ride in the rest car</b></td>
              </tr>
              <tr>
                <th scope="row">Founder&apos;s fuel</th>
                <td>{fuelWord(sim.a.fuel)}</td>
                <td><b>{fuelWord(sim.b.fuel)}</b></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

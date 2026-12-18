/*
 * The gift wheel. Someone is sent a link, spins once, and wins a gift.
 * The wheel can be rigged: it still spins the full show, then lands somewhere
 * inside the chosen slice (never dead center, so it reads as luck).
 *
 * No login on this site, so the settings travel in the link itself, in the
 * hash (#g=...), which never reaches the server. /gift with no hash uses the
 * defaults below. /gift?admin=1 opens the panel that edits them and makes a link.
 *
 * One spin per browser: the result is kept in localStorage under the gift's id.
 * Clearing site data spins again; it is a toy lock, not a vault.
 * Rye's voice. No em-dashes, no exclamation marks.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import ScrollPainting from "@/components/ScrollPainting";
import { GameChooser, GuildBuilder, MAX_SEEDS, MINI_GAME_CSS, PollinatorFlight, SeedPouch, type GameId } from "@/components/gift/MiniGames";

type GiftConfig = {
  /** names the one-spin lock, so each gift link gets its own spin */
  id: string;
  title: string;
  options: string[];
  /** the slice the wheel always lands on, or null for a fair spin */
  rig: number | null;
  /** who the gift is for: added to the heading */
  name?: string;
  /** a few words under each prize when it is won, matched to options by position ("" for none) */
  notes?: string[];
  /** the last line of the result card */
  closing?: string;
  /** start with a mini game that earns one to three spins (on unless turned off) */
  play?: boolean;
  /** how many people play the mini game, for a gift to more than one person: their seeds add up */
  plays?: number;
  /** each person plays both mini games, one after the other */
  both?: boolean;
  /** a fair spin's odds, one weight per option: a higher weight comes up more often (the slices stay the same size) */
  weights?: number[];
};

const DEFAULT_CLOSING = "Take a screenshot of your winnings and send it to me.";
const MAX_NOTE = 280;

type SpinRecord = { index: number; label: string; at: number };

const MIN_OPTIONS = 4;
const MAX_OPTIONS = 12;

const DEFAULT_GIFT: GiftConfig = {
  id: "glow-up-2026",
  title: "Spin for your gift",
  options: [
    "A friendly high five",
    "All expenses paid trip to Europe",
    "3 do this muggle thing tickets",
    "72 bananas",
    "Hair glow up",
    "One slightly used rubber duck",
    "A dramatic reading of your horoscope",
    "A lifetime supply of compliments",
  ],
  rig: 4,
};

/* the board game wheel at /gift1: a spin over games at about $20 to $30, with Daybreak as the jackpot. Prices are rough US street prices in dollars. */
const GAMES: Array<[string, string, number]> = [
  ["Daybreak", "The jackpot. Work together to draw down carbon and build a fairer world before the planet tips.", 45],
  ["Forbidden Island", "Work together to rescue four treasures before the island sinks beneath you.", 20],
  ["Forest Shuffle", "Grow a forest and fill it with the creatures that call it home.", 28],
  ["Sky Team", "Two pilots, no talking. Land the plane together.", 30],
  ["Herbaceous", "Plant and pot a gorgeous herb garden, one card at a time.", 20],
  ["Forbidden Desert", "Crash-landed in a sandstorm. Dig out the flying machine together before the water runs out.", 27],
  ["Arboretum", "Plant paths of trees through a garden you are all quietly competing for.", 22],
  ["The Crew: Deep Sea", "A co-op card game of silent signals and shared missions under the sea.", 18],
  ["Cascadia: Rolling Hills", "Roll and write your way to thriving wildlife habitats.", 20],
  ["Pandemic: Hot Zone", "The rush of Pandemic in half the time: cure three diseases as a team.", 22],
  ["Magic Maze", "Real-time silent teamwork: grab your gear and escape the mall before time runs out.", 25],
];
/** a gentle tilt toward the cheaper games: weight falls with the square root of price, so a $45 game comes up about two thirds as often as an $18 one */
export const priceWeight = (price: number, cheapest: number) => Math.round(Math.sqrt(cheapest / price) * 1000) / 1000;
const CHEAPEST = Math.min(...GAMES.map(([, , p]) => p));

const GAMES_GIFT: GiftConfig = {
  id: "board-games-2026",
  title: "Spin for your next game",
  options: GAMES.map(([g]) => g),
  notes: GAMES.map(([, n]) => n),
  rig: null,
  weights: GAMES.map(([, , p]) => priceWeight(p, CHEAPEST)),
  // a gift for two: each person plays both games, and all their seeds add up
  plays: 2,
  both: true,
};

/**
 * Each gift page and the wheel it starts with. A new one is a line here, plus its
 * path in shared/pageMeta.ts (KNOWN_ROUTES, ROUTES) and server/_core/http.ts (FIXED_FIRST).
 */
export const GIFT_PRESETS: Record<string, GiftConfig> = {
  "/gift": DEFAULT_GIFT,
  "/gift1": GAMES_GIFT,
};

const presetHere = () => GIFT_PRESETS[window.location.pathname.replace(/\/+$/, "").toLowerCase()] ?? DEFAULT_GIFT;

// the painting's dawn: lavender, peach, sky, mint, butter, rose, sage, opal
const COLORS = ["#b9a4ff", "#ffb48a", "#8cc8ff", "#86e8c4", "#ffe07a", "#ff9ec0", "#c3e67f", "#9be9f2", "#dba6ff", "#ffc994", "#a6c8ff", "#a8eda0"];
const INK = "#24261d";
const GLASS_INK = "#1c1f3a"; // deep night-blue: reads on every pastel through the glass
const ELVEN = "Cinzel, 'Cinzel Decorative', Newsreader, serif";
const BARK = "#7a5230";

/* ---------- the link ---------- */

function toBase64Url(bytes: Uint8Array) {
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/*
 * The link is scrambled so the recipient cannot read their gift (or the rig) out of it.
 * A random 4-byte salt seeds a keystream that is XORed over the settings, so the same
 * wheel gives a different-looking link every time, and a base64 decoder shows only noise.
 * It is a costume, not a lock: the key ships with the page. Plenty for a surprise.
 */
const SCRAMBLE_KEY = 0x9e3779b9;

function keystream(seed: number) {
  let a = seed >>> 0;
  return () => {
    // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
}

function scramble(data: Uint8Array, salt: Uint8Array) {
  const seed = (((salt[0] << 24) | (salt[1] << 16) | (salt[2] << 8) | salt[3]) ^ SCRAMBLE_KEY) >>> 0;
  const next = keystream(seed);
  return data.map((b) => b ^ next());
}

export function encodeGift(c: GiftConfig): string {
  const plain = new TextEncoder().encode(JSON.stringify({ i: c.id, t: c.title, o: c.options, r: c.rig, p: c.play === false ? 0 : undefined, k: c.plays ? c.plays : undefined, b: c.both === undefined ? undefined : c.both ? 1 : 0, w: c.weights && new Set(c.weights).size > 1 ? c.weights : undefined, n: c.name || undefined, d: c.notes?.some((x) => x) ? c.notes : undefined, c: c.closing || undefined }));
  const salt = crypto.getRandomValues(new Uint8Array(4));
  const out = new Uint8Array(4 + plain.length);
  out.set(salt);
  out.set(scramble(plain, salt), 4);
  return toBase64Url(out);
}

function unscramble(s: string): string {
  const bytes = fromBase64Url(s);
  return new TextDecoder().decode(scramble(bytes.slice(4), bytes.slice(0, 4)));
}

export function decodeGift(s: string): GiftConfig | null {
  try {
    const raw = JSON.parse(unscramble(s));
    const options = Array.isArray(raw.o) ? raw.o.filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, MAX_OPTIONS) : [];
    if (options.length < MIN_OPTIONS) return null;
    const rig = Number.isInteger(raw.r) && raw.r >= 0 && raw.r < options.length ? raw.r : null;
    return {
      id: typeof raw.i === "string" && raw.i ? raw.i.slice(0, 40) : "gift",
      title: typeof raw.t === "string" && raw.t.trim() ? raw.t.slice(0, 80) : DEFAULT_GIFT.title,
      options: options.map((o: string) => o.slice(0, 60)),
      rig,
      name: typeof raw.n === "string" && raw.n.trim() ? raw.n.trim().slice(0, 40) : undefined,
      notes: Array.isArray(raw.d) ? options.map((_: string, k: number) => (typeof raw.d[k] === "string" ? raw.d[k].slice(0, MAX_NOTE) : "")) : undefined,
      closing: typeof raw.c === "string" && raw.c.trim() ? raw.c.trim().slice(0, 160) : undefined,
      play: raw.p === 0 ? false : undefined,
      plays: raw.k === 1 || raw.k === 2 ? raw.k : undefined,
      both: raw.b === 1 ? true : raw.b === 0 ? false : undefined,
      weights: Array.isArray(raw.w) && raw.w.length === options.length && raw.w.every((x: unknown) => typeof x === "number" && x > 0 && x <= 100) ? raw.w : undefined,
    };
  } catch {
    return null;
  }
}

function giftFromLocation(): GiftConfig {
  const m = window.location.hash.match(/[#&]g=([A-Za-z0-9_-]+)/);
  return (m && decodeGift(m[1])) || presetHere();
}

const lockKey = (id: string) => `gift-spin:${id}`;
/** the seeds a mini game earned, and the spins taken so far (before one is kept) */
const seedsKey = (id: string) => `gift-seeds:${id}`;
const progressKey = (id: string) => `gift-progress:${id}`;
/** seeds: the total across every turn played; played: how many turns are done (a record from before turns counts as one) */
type SeedRecord = { seeds: number; line: string; played?: number; rounds?: number[]; games?: GameId[] };

/** people who play: the link's, else its page's own wheel's, else one */
const playsOf = (g: GiftConfig) => Math.max(1, Math.min(2, g.plays ?? presetHere().plays ?? 1));
/** games each person plays: both, or one of their choice */
const gamesEach = (g: GiftConfig) => ((g.both ?? presetHere().both) ? 2 : 1);
/** every turn of the mini game, across every person */
export const turnsOf = (g: GiftConfig) => playsOf(g) * gamesEach(g);
/** who plays each turn: "Ana & Ben" splits into two names when there are two turns */
function playersOf(g: GiftConfig): string[] | null {
  const n = playsOf(g);
  if (n < 2) return null;
  const parts = (g.name ?? "").split(/\s*(?:&|\band\b|,)\s*/i).map((x) => x.trim()).filter(Boolean);
  return parts.length === n ? parts : Array.from({ length: n }, (_, i) => `Player ${i + 1}`);
}

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function readSpin(id: string): SpinRecord | null {
  try {
    const v = JSON.parse(localStorage.getItem(lockKey(id)) ?? "null");
    return v && typeof v.label === "string" ? v : null;
  } catch {
    return null;
  }
}

/* ---------- the wheel ---------- */

/** split a label into at most two lines of about even length */
function twoLines(label: string): string[] {
  const words = label.split(/\s+/);
  if (label.length <= 14 || words.length === 1) return [label];
  let best = [label];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = [a, b];
    }
  }
  return best;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** the width of a label at font size 1, in the wheel's serif */
function textWidth(text: string): number {
  if (typeof document !== "undefined") {
    measureCtx ??= document.createElement("canvas").getContext("2d");
    if (measureCtx) {
      measureCtx.font = `600 100px ${ELVEN}`;
      return measureCtx.measureText(text).width / 100;
    }
  }
  return text.length * 0.55;
}

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
}

function Wheel({ options, rotation, spinning, duration, landed = 0 }: { options: string[]; rotation: number; spinning: boolean; duration: number; landed?: number }) {
  const n = options.length;
  const slice = 360 / n;
  const R = 92; // the face
  // the labels are sized by measuring them, so measure again once the elven face has arrived
  const [, setFontsReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className={`gift-wheel-wrap${spinning ? " is-spinning" : ""}`}>
      <div className="gift-halo" aria-hidden="true" />
      {landed > 0 && (
        <div key={landed} className="gift-bloom" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}
      {/* the glass itself: it frosts the painting behind it */}
      <div className="gift-glass" aria-hidden="true" />
      <svg
        viewBox="0 0 200 200"
        className="gift-wheel"
        role="img"
        aria-label={`A wheel with ${n} gifts: ${options.join(", ")}`}
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? `transform ${duration}ms cubic-bezier(0.12, 0.7, 0.08, 1)` : "none",
        }}
      >
        <defs>
          {options.map((_, i) => (
            <radialGradient key={i} id={`gift-s${i}`} cx="100" cy="100" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.12" stopColor="#ffffff" stopOpacity="0.05" />
              <stop offset="0.7" stopColor={COLORS[i % COLORS.length]} stopOpacity="0.42" />
              <stop offset="1" stopColor={COLORS[i % COLORS.length]} stopOpacity="0.75" />
            </radialGradient>
          ))}
          <filter id="gift-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.1" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="gift-gem" cx="95" cy="94" r="16" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#e6f4ff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#b9a4ff" stopOpacity="0.75" />
          </radialGradient>
        </defs>
        {options.map((label, i) => {
          const start = i * slice;
          const end = start + slice;
          const [x1, y1] = polar(R, start);
          const [x2, y2] = polar(R, end);
          const large = slice > 180 ? 1 : 0;
          const mid = start + slice / 2;
          const lines = twoLines(label);
          const widest = Math.max(...lines.map(textWidth));
          // the text runs in from the rim (radius 84) and stops short of the gem (radius 22)
          const size = Math.min(8.5, 56 / widest, ((slice / 360) * 2 * Math.PI * 66) / (lines.length * 1.35));
          return (
            <g key={i}>
              <path d={`M100 100 L${x1} ${y1} A${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`} fill={`url(#gift-s${i})`} />
              <g transform={`rotate(${mid} 100 100)`}>
                <text
                  x="100"
                  y="16"
                  transform="rotate(-90 100 16)"
                  textAnchor="end"
                  dominantBaseline="middle"
                  fontSize={size}
                  fontWeight={600}
                  fill={GLASS_INK}
                  stroke="rgba(255,255,255,0.75)"
                  strokeWidth={size * 0.22}
                  paintOrder="stroke"
                  strokeLinejoin="round"
                  style={{ fontFamily: ELVEN, letterSpacing: "0.02em" }}
                >
                  {lines.map((l, k) => (
                    <tspan key={k} x="100" dy={k === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.15em"}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            </g>
          );
        })}
        {/* light seams between the panes */}
        <g filter="url(#gift-glow)" stroke="#ffffff" strokeWidth="0.7" strokeLinecap="round" opacity="0.95">
          {options.map((_, i) => {
            const [x, y] = polar(R - 1, i * slice);
            const [ix, iy] = polar(17, i * slice);
            return <line key={i} x1={ix} y1={iy} x2={x} y2={y} />;
          })}
        </g>
        {/* tiny lights riding the edge, one per pane */}
        {options.map((_, i) => {
          const [x, y] = polar(R - 4, i * slice + slice / 2);
          return <circle key={i} cx={x} cy={y} r="0.9" fill="#ffffff" filter="url(#gift-glow)" />;
        })}
        <circle cx="100" cy="100" r={R - 7} fill="none" stroke="#ffffff" strokeWidth="0.35" strokeDasharray="0.5 2.2" opacity="0.9" />
        {/* the heart: a crystal gem with a flower of life cut into it */}
        <circle cx="100" cy="100" r="16" fill="url(#gift-gem)" stroke="#ffffff" strokeWidth="1" filter="url(#gift-glow)" />
        <g fill="none" stroke="#6d5bd0" strokeWidth="0.45" opacity="0.85">
          <circle cx="100" cy="100" r="4.6" />
          {Array.from({ length: 6 }, (_, k) => {
            const ang = (k * 60 * Math.PI) / 180;
            return <circle key={k} cx={100 + 4.6 * Math.cos(ang)} cy={100 + 4.6 * Math.sin(ang)} r="4.6" />;
          })}
          <circle cx="100" cy="100" r="9.4" />
        </g>
        <circle cx="100" cy="100" r="1.5" fill="#ffffff" />
      </svg>
      {/* the still parts: a rainbow rim, a reflection that stays put while the glass turns, the ring and the spire */}
      <div className="gift-rim" aria-hidden="true" />
      <svg viewBox="0 0 200 200" className="gift-shine" aria-hidden="true">
        <defs>
          <linearGradient id="gift-spec" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.6" />
            <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M30 78 A74 74 0 0 1 118 22 A86 86 0 0 0 42 92 Z" fill="url(#gift-spec)" />
        <ellipse cx="148" cy="160" rx="14" ry="5" transform="rotate(-40 148 160)" fill="#ffffff" opacity="0.18" />
      </svg>
      <svg viewBox="0 0 240 240" className="gift-ring" aria-hidden="true">
        <defs>
          <linearGradient id="gift-spire" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.4" stopColor="#d9ecff" />
            <stop offset="0.7" stopColor="#c7b6ff" />
            <stop offset="1" stopColor="#ffd2ec" />
          </linearGradient>
          <filter id="gift-ring-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g filter="url(#gift-ring-glow)">
          <circle cx="120" cy="120" r="114" fill="none" stroke="#ffffff" strokeWidth="0.6" opacity="0.85" />
          <circle cx="120" cy="120" r="108.5" fill="none" stroke="#ffffff" strokeWidth="0.35" opacity="0.6" />
          {Array.from({ length: 72 }, (_, i) => {
            const long = i % 6 === 0;
            const ang = ((i * 5 - 90) * Math.PI) / 180;
            const r1 = 108.5;
            const r2 = long ? 114 : 111;
            return (
              <line
                key={i}
                x1={120 + r1 * Math.cos(ang)}
                y1={120 + r1 * Math.sin(ang)}
                x2={120 + r2 * Math.cos(ang)}
                y2={120 + r2 * Math.sin(ang)}
                stroke="#ffffff"
                strokeWidth={long ? 0.7 : 0.35}
                opacity="0.85"
              />
            );
          })}
          {[30, 60, 120, 150, 210, 240, 300, 330].map((d, k) => {
            const ang = ((d - 90) * Math.PI) / 180;
            return <circle key={d} className="gift-orb" style={{ animationDelay: `${k * 0.4}s` }} cx={120 + 114 * Math.cos(ang)} cy={120 + 114 * Math.sin(ang)} r="2.1" fill={COLORS[k % COLORS.length]} stroke="#ffffff" strokeWidth="0.6" />;
          })}
        </g>
        {/* the spire: a crystal shard over the wheel's crown */}
        <g filter="url(#gift-ring-glow)">
          <line x1="120" y1="0" x2="120" y2="12" stroke="#ffffff" strokeWidth="0.7" />
          <path d="M120 1 L127 13 L120 33 L113 13 Z" fill="url(#gift-spire)" stroke="#ffffff" strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M120 1 L120 33 L113 13 Z" fill="#ffffff" opacity="0.45" />
          <circle cx="120" cy="13" r="1.8" fill="#ffffff" />
        </g>
      </svg>
    </div>
  );
}

/** a fair pick from 0 to n-1: crypto randomness, rejecting the top sliver so every slice has the same odds */
export function fairPick(n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

/** the odds of a fair spin: the link's weights, else its page's own wheel's for the same options, else even */
export function weightsOf(g: GiftConfig): number[] {
  if (g.weights?.length === g.options.length) return g.weights;
  const preset = presetHere();
  return g.options.map((o) => {
    const k = preset.options.indexOf(o);
    return k >= 0 && preset.weights ? preset.weights[k] : 1;
  });
}

/** a weighted pick from crypto randomness: each option comes up in proportion to its weight */
export function weightedPick(weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  // 53 bits of randomness, as even as a float allows
  let x = ((buf[0] * 2 ** 21 + (buf[1] >>> 11)) / 2 ** 53) * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

/** the rotation that lands the pointer inside slice `index`, after a few full turns */
function landingRotation(current: number, index: number, n: number): number {
  const slice = 360 / n;
  // somewhere between 15% and 85% of the slice: close calls, never the exact middle
  const theta = index * slice + slice * (0.15 + Math.random() * 0.7);
  const want = (360 - theta) % 360;
  const now = ((current % 360) + 360) % 360;
  const extra = (want - now + 360) % 360;
  return current + 360 * (5 + Math.floor(Math.random() * 3)) + extra;
}

/* ---------- the celebration: petals on the wind, fireflies rising ---------- */

const PETALS = ["#ffd6e4", "#ffc2d6", "#fff1f5", "#ffe2cf", "#f7c6e8", "#ffffff"];
const LEAVES = ["#a8d08a", "#8cc47a", "#c5dd8f"];

function Petal({ color, leaf }: { color: string; leaf: boolean }) {
  return leaf ? (
    <svg viewBox="0 0 20 32" width="100%" height="100%">
      <path d="M10 1 C18 9 18 22 10 31 C2 22 2 9 10 1 Z" fill={color} opacity="0.95" />
      <path d="M10 4 L10 29 M10 12 L14 9 M10 18 L6 15 M10 23 L14 20" stroke="#5f8f4a" strokeWidth="0.8" fill="none" opacity="0.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="100%" height="100%">
      <path d="M12 23 C3 17 2 7 7 2 C9 5 11 5 12 3 C13 5 15 5 17 2 C22 7 21 17 12 23 Z" fill={color} />
      <path d="M12 21 C11 15 11 9 12 5" stroke="#e79ab6" strokeWidth="0.6" fill="none" opacity="0.5" />
    </svg>
  );
}

function Celebration() {
  const petals = useMemo(
    () =>
      Array.from({ length: 56 }, (_, i) => {
        const leaf = i % 6 === 0;
        return {
          leaf,
          color: leaf ? LEAVES[i % LEAVES.length] : PETALS[i % PETALS.length],
          left: Math.random() * 100,
          size: leaf ? 16 + Math.random() * 10 : 15 + Math.random() * 13,
          delay: Math.random() * 3.2,
          fall: 7 + Math.random() * 5,
          sway: 2.2 + Math.random() * 1.8,
          swayBy: 30 + Math.random() * 60,
          tumble: 2.5 + Math.random() * 3,
          wind: (Math.random() - 0.3) * 160,
        };
      }),
    [],
  );
  const flies = useMemo(
    () =>
      Array.from({ length: 44 }, () => ({
        left: 8 + Math.random() * 84,
        bottom: Math.random() * 45,
        size: 7 + Math.random() * 6,
        delay: Math.random() * 3,
        dur: 4.5 + Math.random() * 3.5,
        rise: 25 + Math.random() * 40,
        drift: (Math.random() - 0.5) * 120,
        blink: 0.9 + Math.random() * 1.4,
      })),
    [],
  );
  return (
    <div className="gift-celebrate" aria-hidden="true">
      {petals.map((p, i) => (
        <span
          key={`p${i}`}
          className="gift-petal-fall"
          style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.fall}s`, "--wind": `${p.wind}px` } as React.CSSProperties}
        >
          <span className="gift-petal-sway" style={{ animationDuration: `${p.sway}s`, "--sway": `${p.swayBy}px` } as React.CSSProperties}>
            <span className="gift-petal-tumble" style={{ width: p.size, height: p.leaf ? p.size * 1.5 : p.size, animationDuration: `${p.tumble}s` }}>
              <Petal color={p.color} leaf={p.leaf} />
            </span>
          </span>
        </span>
      ))}
      {flies.map((f, i) => (
        <span
          key={`f${i}`}
          className="gift-firefly"
          style={
            {
              left: `${f.left}%`,
              bottom: `${f.bottom}%`,
              width: f.size,
              height: f.size,
              animationDelay: `${f.delay}s`,
              animationDuration: `${f.dur}s`,
              "--blink": `${f.blink}s`,
              "--rise": `-${f.rise}vh`,
              "--drift": `${f.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/* ---------- the page ---------- */

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
  }, []);
  return r;
}

/** what the card says over each spin: plain the first time, and more certain each time a rigged wheel lands the same */
function spokenLine(results: SpinRecord[], k: number, spins: number): string {
  const same = results.slice(0, k + 1).filter((r) => r.index === results[k].index).length;
  if (same === 2) return "The wheel insists";
  if (same >= 3) return "The wheel will not be argued with";
  return spins > 1 ? `Spin ${k + 1} of ${spins}` : "The wheel has spoken";
}

function Spinner({ gift, test = false, spins = 1 }: { gift: GiftConfig; test?: boolean; spins?: number }) {
  const reduced = useReducedMotion();
  const duration = reduced ? 1200 : 6200;
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [results, setResults] = useState<SpinRecord[]>([]);
  const [kept, setKept] = useState<SpinRecord | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const revealRef = useRef<HTMLDivElement>(null);
  const n = gift.options.length;

  // a gift already spun in this browser picks up where it was: the kept prize, or the spins taken so far
  useEffect(() => {
    setResults([]);
    setKept(null);
    setRotation(0);
    if (test) return;
    const done = readSpin(gift.id);
    if (done && done.index < n) {
      setKept(done);
      setResults([done]);
      setRotation(landingRotation(0, done.index, n) % 360);
      return;
    }
    const so = readJson<{ results: SpinRecord[] }>(progressKey(gift.id))?.results?.filter((r) => r.index < n) ?? [];
    if (so.length) {
      setResults(so);
      setRotation(landingRotation(0, so[so.length - 1].index, n) % 360);
    }
  }, [gift, test, n]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const keep = (r: SpinRecord) => {
    if (!test) localStorage.setItem(lockKey(gift.id), JSON.stringify(r));
    setKept(r);
    requestAnimationFrame(() => revealRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" }));
  };

  const spin = () => {
    if (spinning || (kept && !test) || (!test && results.length >= spins)) return;
    const w = weightsOf(gift);
    const index = gift.rig ?? (new Set(w).size > 1 ? weightedPick(w) : fairPick(n));
    const record: SpinRecord = { index, label: gift.options[index], at: Date.now() };
    const next = test ? [record] : [...results, record];
    // keep it or spin again: spinning again gives up what is showing, and the last spin is final
    const settled = next.length >= spins;
    // write before the wheel turns, so a reload mid-spin cannot buy another try
    if (!test) {
      localStorage.setItem(progressKey(gift.id), JSON.stringify({ results: next }));
      if (settled) localStorage.setItem(lockKey(gift.id), JSON.stringify(record));
    }
    setKept(null);
    setSpinning(true);
    setRotation((r) => landingRotation(r, index, n));
    timer.current = window.setTimeout(() => {
      setSpinning(false);
      setResults(next);
      if (settled && !test) setKept(record);
      // the reveal sits under the button: bring it into view, gently
      requestAnimationFrame(() => revealRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" }));
    }, duration + 150);
  };

  const latest = results[results.length - 1];
  const shown = kept ?? latest;
  const left = spins - results.length;
  // a prize is on the table, with spins still in hand: keep it, or give it up for the next spin
  const deciding = !test && !kept && !spinning && !!latest && left > 0;
  const used = !test && (!!kept || left <= 0);

  return (
    <div className="flex flex-col items-center">
      {!test && !kept && spins > 1 && (
        <div className="flex gap-2 mb-6" aria-label={`${left > 0 ? left : 0} of ${spins} spins left`}>
          {Array.from({ length: spins }, (_, i) => (
            <span key={i} className={`gift-seed${i >= results.length ? " is-won" : " is-spent"}`} />
          ))}
        </div>
      )}
      <Wheel options={gift.options} rotation={rotation} spinning={spinning} duration={duration} landed={shown && !spinning && !reduced ? shown.at : 0} />
      <button type="button" className="mpe-btn mpe-btn-gold mt-14 !text-base px-10 py-4" onClick={spin} disabled={spinning || used}>
        {spinning ? "Spinning..." : test ? "Test spin" : used ? "Spin used" : results.length === 0 ? "Spin the wheel" : left === 1 ? "Final spin · give this up" : "Spin again · give this up"}
      </button>
      <div aria-live="polite" ref={revealRef} className="mt-10 min-h-[9rem] text-center scroll-mb-8">
        {shown && !spinning && (
          <div key={kept ? `k${kept.at}` : shown.at} className="gift-reveal ex-card !w-auto inline-block !px-8 !py-6 max-w-[40rem]">
            <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
              {test ? "Test result" : kept && results.length < spins ? "Yours to keep" : spokenLine(results, results.length - 1, spins)}
            </p>
            <p className="gift-elven text-3xl sm:text-5xl mt-3">
              <span className="gift-iris">{shown.label}</span>
            </p>
            {gift.notes?.[shown.index] && <p className="mpe-serif-italic text-xl sm:text-2xl leading-snug mt-4 max-w-[34rem] mx-auto" style={{ color: "var(--sea)" }}>{gift.notes[shown.index]}</p>}
            {(kept || test) && <p className="mpe-soft mt-4">{gift.closing || DEFAULT_CLOSING}</p>}
            {deciding && (
              <div className="mt-6">
                <button type="button" className="mpe-btn mpe-btn-gold px-7 py-3.5 !text-base" onClick={() => keep(latest)}>
                  Keep {latest.label}
                </button>
                <p className="mpe-soft text-sm mt-4 max-w-[28rem] mx-auto">
                  {left === 1
                    ? "Or take your final spin: you give this up, and whatever the last spin lands on is yours."
                    : `Or spin again: you give this up for the next spin. ${left} spins left, and the last one is final.`}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
      {kept && !spinning && !reduced && <Celebration key={`k${kept.at}`} />}
      {test && shown && !spinning && !reduced && <Celebration key={shown.at} />}
    </div>
  );
}

/** the warm-up: each person plays one game or both, and every seed goes to the wheel */
function Gate({ gift, onSeeds }: { gift: GiftConfig; onSeeds: (s: number) => void }) {
  const turns = turnsOf(gift);
  const each = gamesEach(gift);
  const players = playersOf(gift);
  const [rec, setRec] = useState<SeedRecord | null>(() => readJson<SeedRecord>(seedsKey(gift.id)));
  const played = rec ? (rec.played ?? 1) : 0;
  const [game, setGame] = useState<GameId | null>(null);
  // the harvest card shows after each turn; a reload mid-way picks up at the next turn's chooser
  const [showPouch, setShowPouch] = useState(false);
  const personOf = (turn: number) => Math.floor(turn / each);
  const whoAt = (turn: number) => players?.[personOf(turn)];
  const done = (seeds: number, line: string) => {
    const got = Math.max(0, Math.min(MAX_SEEDS, seeds));
    const rounds = [...(rec?.rounds ?? (rec ? [rec.seeds] : [])), got];
    const games = [...(rec?.games ?? []), game ?? "guild"];
    const next: SeedRecord = { seeds: rounds.reduce((a, b) => a + b, 0), line, played: rounds.length, rounds, games };
    // saved before anything shows, so a reload never buys the turn again
    localStorage.setItem(seedsKey(gift.id), JSON.stringify(next));
    setRec(next);
    setGame(null);
    setShowPouch(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // stop playing at any point: the games end for good, and the seeds so far go to the wheel (always at least one spin)
  const stop = () => {
    const base: SeedRecord = rec ?? { seeds: 0, line: "", rounds: [], games: [] };
    const next: SeedRecord = { ...base, played: turns };
    localStorage.setItem(seedsKey(gift.id), JSON.stringify(next));
    window.scrollTo({ top: 0, behavior: "smooth" });
    onSeeds(Math.max(1, base.seeds));
  };
  const stopLabel = `Go to the wheel now (${Math.max(1, rec?.seeds ?? 0)} spin${Math.max(1, rec?.seeds ?? 0) === 1 ? "" : "s"})`;
  if (showPouch && rec) {
    const more = played < turns;
    const now = whoAt(played - 1);
    const then = whoAt(played);
    const samePerson = more && personOf(played) === personOf(played - 1);
    return (
      <SeedPouch
        seeds={rec.rounds?.[rec.rounds.length - 1] ?? rec.seeds}
        total={rec.seeds}
        slots={turns * MAX_SEEDS}
        who={now}
        line={rec.line}
        next={
          more
            ? samePerson
              ? { line: `${now ? `${now}, now` : "Now"} play the other game.`, button: "The other game" }
              : { line: `Now it is ${then ?? "the next player"}'s turn to play.`, button: `${then ?? "Next player"}'s turn` }
            : undefined
        }
        // every gift comes with at least one spin, even after a harvest of none
        onGo={() => (more ? setShowPouch(false) : onSeeds(Math.max(1, rec.seeds)))}
        onStop={more ? stop : undefined}
        stopLabel={stopLabel}
      />
    );
  }
  if (game === "guild") return <GuildBuilder key={played} onDone={done} />;
  if (game === "bees") return <PollinatorFlight key={played} onDone={done} />;
  // a person who plays both games is offered only the one they have not played yet
  const start = personOf(played) * each;
  const theirs = (rec?.games ?? []).slice(start, played);
  const who = whoAt(played);
  const label = turns > 1 ? `${who ? `${who}'s turn` : `Game ${played + 1}`}${each > 1 ? ` · game ${(played % each) + 1} of ${each}` : ""} · play ${played + 1} of ${turns}` : undefined;
  return <GameChooser onPick={setGame} people={playsOf(gift)} each={each} played={each > 1 ? theirs : []} turn={label} onStop={stop} stopLabel={stopLabel} />;
}

function Admin() {
  const [draft, setDraft] = useState<GiftConfig>(() => {
    const g = giftFromLocation();
    return { ...g, options: [...g.options], notes: g.options.map((_, k) => g.notes?.[k] ?? "") };
  });
  const [copied, setCopied] = useState("");
  const [preview, setPreview] = useState<GiftConfig>(draft);

  const valid = draft.options.filter((o) => o.trim()).length === draft.options.length && draft.options.length >= MIN_OPTIONS;
  const clean = (): GiftConfig => ({
    ...draft,
    title: draft.title.trim() || presetHere().title,
    options: draft.options.map((o) => o.trim()),
    notes: draft.notes?.map((n) => n.trim()),
    name: draft.name?.trim() || undefined,
    closing: draft.closing?.trim() || undefined,
  });
  // one scrambled link per version of the settings, so the box and the copy button agree
  const link = useMemo(() => `${window.location.origin}${window.location.pathname}#g=${encodeGift(clean())}`, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOption = (i: number, v: string) => setDraft((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? v : o)) }));
  const setNote = (i: number, v: string) => setDraft((d) => ({ ...d, notes: d.options.map((_, k) => (k === i ? v : d.notes?.[k] ?? "")) }));
  const removeOption = (i: number) =>
    setDraft((d) => ({
      ...d,
      options: d.options.filter((_, k) => k !== i),
      notes: d.notes?.filter((_, k) => k !== i),
      weights: weightsOf(d).filter((_, k) => k !== i),
      rig: d.rig === null ? null : d.rig === i ? null : d.rig > i ? d.rig - 1 : d.rig,
    }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Link copied.");
    } catch {
      setCopied("Copy blocked by the browser. Select the link below and copy it.");
    }
  };

  const resetHere = () => {
    [lockKey, seedsKey, progressKey].forEach((k) => localStorage.removeItem(k(draft.id)));
    setCopied(`Spins, seeds and game cleared on this browser for "${draft.id}".`);
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-10 items-start">
      <section className="ex-card !p-6 sm:!p-8" aria-labelledby="admin-title">
        <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
          Admin
        </p>
        <h1 id="admin-title" className="gift-elven text-3xl mt-2">
          Build a gift wheel
        </h1>
        <p className="mpe-soft mt-3">
          Settings live in the link you send. Change anything, then copy the link. Plain <code>{window.location.pathname}</code> always uses this page's built-in wheel.
        </p>

        <label className="block mt-6">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Heading</span>
          <input className="gift-input mt-1" value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>

        <label className="block mt-4">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Their name (added to the heading, optional)</span>
          <input className="gift-input mt-1" value={draft.name ?? ""} maxLength={40} placeholder="Sam" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>

        <label className="block mt-4">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Last line of the result card</span>
          <input className="gift-input mt-1" value={draft.closing ?? ""} maxLength={160} placeholder={DEFAULT_CLOSING} onChange={(e) => setDraft({ ...draft, closing: e.target.value })} />
        </label>

        <label className="block mt-4">
          <span className="mpe-mono text-[0.7rem] mpe-faint">Gift id (one spin per browser, per id)</span>
          <div className="flex gap-2 mt-1">
            <input
              className="gift-input"
              value={draft.id}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, id: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") || "gift" })}
            />
            <button type="button" className="mpe-btn mpe-btn-ghost px-4 py-2 text-sm whitespace-nowrap" onClick={() => setDraft({ ...draft, id: `gift-${Math.random().toString(36).slice(2, 8)}` })}>
              New id
            </button>
          </div>
        </label>

        <label className="flex items-center gap-2 mt-5 text-sm">
          <input type="checkbox" className="gift-radio" checked={draft.play !== false} onChange={(e) => setDraft({ ...draft, play: e.target.checked ? undefined : false })} />
          Start with a mini game that earns 1 to 3 spins (keep each prize, or give it up to spin again)
        </label>
        <label className="flex items-center gap-2 mt-2 text-sm">
          <input type="checkbox" className="gift-radio" checked={playsOf(draft) > 1} onChange={(e) => setDraft({ ...draft, plays: e.target.checked ? 2 : 1 })} />
          For two people: their seeds add up (name them "Ana &amp; Ben" above)
        </label>
        <label className="flex items-center gap-2 mt-2 text-sm">
          <input type="checkbox" className="gift-radio" checked={gamesEach(draft) > 1} onChange={(e) => setDraft({ ...draft, both: e.target.checked })} />
          Each person plays both games ({turnsOf(draft)} plays in all, up to {turnsOf(draft) * MAX_SEEDS} spins)
        </label>

        <fieldset className="mt-6">
          <legend className="mpe-mono text-[0.7rem] mpe-faint">
            Options ({draft.options.length} of {MIN_OPTIONS} to {MAX_OPTIONS}). The filled dot is the rigged winner.
          </legend>
          <ol className="mt-2 space-y-3">
            {draft.options.map((o, i) => (
              <li key={i} className="space-y-1.5">
                <div className="flex items-center gap-2">
                <input
                  type="radio"
                  name="rig"
                  className="gift-radio"
                  aria-label={`Rig the wheel to land on option ${i + 1}`}
                  checked={draft.rig === i}
                  onChange={() => setDraft({ ...draft, rig: i })}
                />
                <span className="w-4 h-4 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true" />
                <input className="gift-input" value={o} maxLength={60} aria-label={`Option ${i + 1}`} onChange={(e) => setOption(i, e.target.value)} />
                <button
                  type="button"
                  className="mpe-btn mpe-btn-ghost px-3 py-2 text-sm"
                  onClick={() => removeOption(i)}
                  disabled={draft.options.length <= MIN_OPTIONS}
                  aria-label={`Remove option ${i + 1}`}
                >
                  ✕
                </button>
                </div>
                <textarea
                  className="gift-input text-sm !py-1.5 ml-[2.6rem] !w-[calc(100%-2.6rem)] resize-y"
                  rows={1}
                  maxLength={MAX_NOTE}
                  value={draft.notes?.[i] ?? ""}
                  placeholder="Message if this one wins (optional)"
                  aria-label={`Message if option ${i + 1} wins`}
                  onChange={(e) => setNote(i, e.target.value)}
                />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-3 mt-3">
            <button
              type="button"
              className="mpe-btn mpe-btn-ghost px-4 py-2 text-sm"
              disabled={draft.options.length >= MAX_OPTIONS}
              onClick={() => setDraft({ ...draft, options: [...draft.options, ""], notes: [...(draft.notes ?? draft.options.map(() => "")), ""] })}
            >
              Add option
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="rig" className="gift-radio" checked={draft.rig === null} onChange={() => setDraft({ ...draft, rig: null })} />
              Fair spin (not rigged)
            </label>
          </div>
        </fieldset>

        <div className="mt-6 p-3 rounded-lg text-sm" style={{ background: "rgba(232,194,122,0.08)", border: "1px solid var(--line)" }}>
          {draft.rig === null ? (
            new Set(weightsOf(draft)).size > 1 ? (
              <>
                Weighted toward the cheaper prizes (the slices look the same):{" "}
                {draft.options
                  .map((o, k) => `${o || `option ${k + 1}`} ${((weightsOf(draft)[k] / weightsOf(draft).reduce((a, b) => a + b, 0)) * 100).toFixed(1)}%`)
                  .join(" · ")}
              </>
            ) : (
              "Fair: every option has the same chance."
            )
          ) : <>Rigged: always lands on <b className="mpe-gold">{draft.options[draft.rig] || `option ${draft.rig + 1}`}</b>.</>}
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button type="button" className="mpe-btn mpe-btn-gold px-6 py-3" onClick={copy} disabled={!valid}>
            Copy share link
          </button>
          <button type="button" className="mpe-btn mpe-btn-ghost px-6 py-3" onClick={() => setPreview(clean())} disabled={!valid}>
            Update preview
          </button>
          <button type="button" className="mpe-btn mpe-btn-ghost px-6 py-3" onClick={resetHere}>
            Reset my spin here
          </button>
        </div>
        {!valid && <p className="text-sm mt-3" style={{ color: "var(--coral)" }}>Fill in every option (at least {MIN_OPTIONS}).</p>}
        <p aria-live="polite" className="text-sm mt-3 mpe-soft">{copied}</p>
        <input className="gift-input mt-2 text-xs" readOnly value={valid ? link : ""} aria-label="Share link" onFocus={(e) => e.target.select()} />
      </section>

      <section aria-label="Preview">
        <p className="mpe-mono text-[0.75rem] text-center mb-4 mpe-faint">Preview (test spins are not saved)</p>
        <Spinner gift={preview} test />
      </section>
    </div>
  );
}

export default function Gift() {
  const admin = useMemo(() => new URLSearchParams(window.location.search).has("admin"), []);
  const [gift, setGift] = useState<GiftConfig>(() => giftFromLocation());
  // how many spins this browser has: from the game already played, or one when there is no game; null while the game is still to play
  const [spins, setSpins] = useState<number | null>(null);
  useEffect(() => {
    const cap = turnsOf(gift) * MAX_SEEDS;
    if (gift.play === false || readSpin(gift.id)) return setSpins(gift.play === false ? 1 : Math.max(1, Math.min(cap, readJson<SeedRecord>(seedsKey(gift.id))?.seeds ?? 1)));
    const s = readJson<SeedRecord>(seedsKey(gift.id));
    // every turn played: on to the wheel; otherwise the game gate picks up at the next turn
    setSpins(s && (s.played ?? 1) >= turnsOf(gift) ? Math.max(1, Math.min(cap, s.seeds)) : null);
  }, [gift]);

  useEffect(() => {
    document.title = "A gift for you | multiplayer.earth";
    const onHash = () => setGift(giftFromLocation());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <>
      <ScrollPainting painting="golden" garden={false} />
      <div className="mpe">
        <style>{GIFT_CSS + MINI_GAME_CSS}</style>
        <div className="ex-wrap pt-28 md:pt-32 pb-24">
          {admin ? (
            <Admin />
          ) : (
            <div className="flex flex-col items-center text-center">
              <header className="ex-card fj-ruled md:max-w-[780px] !pt-8">
                <span className="fj-tape -top-3 left-8 -rotate-3" aria-hidden="true" />
                <p className="mpe-mono text-[0.75rem]" style={{ color: "var(--teal)" }}>
                  A gift for you
                </p>
                <h1
                  className={`gift-elven leading-[1.1] mt-3 ${
                    (gift.title + (gift.name ?? "")).length > 30 ? "text-[1.8rem] sm:text-[2.7rem]" : "text-[2.1rem] sm:text-[3.4rem]"
                  }`}
                >
                  {gift.name ? (
                    <>
                      {gift.title}, <span className="gift-iris">{gift.name}</span>
                    </>
                  ) : (
                    <>
                      {gift.title.replace(/\s*\S+$/, "")} <span className="gift-iris">{gift.title.match(/\S+$/)?.[0]}</span>
                    </>
                  )}
                </h1>
                <p className="mpe-serif-italic text-xl sm:text-2xl mt-4" style={{ color: "var(--sea)" }}>
                  The wheel knows. Whatever it lands on is yours.
                </p>
              </header>
              <div className="mt-12 w-full">
                {spins === null ? <Gate gift={gift} onSeeds={setSpins} /> : <Spinner gift={gift} spins={spins} />}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const GIFT_CSS = `
.gift-wheel-wrap { position: relative; width: min(84vw, 480px); aspect-ratio: 1; margin-top: 8%; }
.gift-halo { position: absolute; inset: -12%; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, rgba(255,250,220,0.9) 0%, rgba(214,200,255,0.55) 40%, rgba(160,230,255,0.3) 58%, rgba(255,255,255,0) 72%);
  filter: blur(8px); animation: gift-breathe 6s ease-in-out infinite; }
@keyframes gift-breathe { 50% { transform: scale(1.05); opacity: 0.8; } }
.gift-glass { position: absolute; inset: 4%; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55), rgba(255,255,255,0.18) 45%, rgba(190,210,255,0.22) 100%);
  -webkit-backdrop-filter: blur(14px) saturate(170%); backdrop-filter: blur(14px) saturate(170%);
  box-shadow: 0 30px 60px -20px rgba(60,40,120,0.45), 0 0 0 1px rgba(255,255,255,0.7), inset 0 0 40px rgba(255,255,255,0.45), inset 0 -18px 40px rgba(150,120,255,0.18); }
.gift-wheel { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1; pointer-events: none; }
.gift-rim { position: absolute; inset: 3%; border-radius: 50%; z-index: 2; pointer-events: none;
  background: conic-gradient(from 200deg, #ffffff, #c8b6ff, #8fd8ff, #a8f0d0, #fff0a8, #ffc2dc, #ffffff, #c8b6ff, #ffffff);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px));
  filter: drop-shadow(0 0 6px rgba(255,255,255,0.9)); animation: gift-rim 12s linear infinite; }
.is-spinning .gift-rim { animation-duration: 1.6s; }
@keyframes gift-rim { to { filter: drop-shadow(0 0 6px rgba(255,255,255,0.9)) hue-rotate(360deg); } }
.gift-shine { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 3; pointer-events: none; mix-blend-mode: screen; }
.gift-ring { position: absolute; inset: -10%; width: 120%; height: 120%; z-index: 4; pointer-events: none; overflow: visible; }
.gift-orb { animation: gift-twinkle 3.2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
@keyframes gift-twinkle { 50% { opacity: 0.55; transform: scale(0.8); } }
.is-spinning .gift-halo { animation-duration: 1.2s; }
.gift-elven { font-family: 'Cinzel Decorative', Cinzel, 'Newsreader', serif; font-weight: 700; letter-spacing: 0.01em; }
.gift-iris { background: linear-gradient(100deg, #5b47c9 0%, #2f7fb5 45%, #2c8f86 70%, #9a4fa8 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
@media (forced-colors: active) { .gift-iris { color: CanvasText; background: none; } }
.gift-input { width: 100%; background: rgba(251,247,236,0.95); border: 1.5px solid var(--line); border-radius: 6px; padding: 0.55rem 0.75rem; color: var(--ink); }
.gift-input:focus { outline: 2px solid var(--sea); outline-offset: 1px; border-color: var(--ink); }
.gift-radio { accent-color: #2f5236; width: 1.1rem; height: 1.1rem; flex-shrink: 0; }
.mpe-btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
.gift-reveal { animation: gift-pop 0.7s cubic-bezier(0.2, 1.4, 0.4, 1) both; }
@keyframes gift-pop { from { opacity: 0; transform: translateY(10px) scale(0.85); } to { opacity: 1; transform: none; } }
.gift-celebrate { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 50; }
.gift-petal-fall { position: absolute; top: -40px; opacity: 0; animation: gift-petal-fall linear forwards; }
@keyframes gift-petal-fall {
  0% { transform: translate(0, 0); opacity: 0; }
  6% { opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translate(var(--wind), 112vh); opacity: 0; }
}
.gift-petal-sway { display: block; animation: gift-petal-sway ease-in-out infinite alternate; }
@keyframes gift-petal-sway { from { transform: translateX(calc(var(--sway) * -1)) rotate(-18deg); } to { transform: translateX(var(--sway)) rotate(18deg); } }
.gift-petal-tumble { display: block; animation: gift-petal-tumble linear infinite; filter: drop-shadow(0 2px 2px rgba(120, 60, 90, 0.18)); }
@keyframes gift-petal-tumble { from { transform: rotate3d(1, 0.6, 0.2, 0deg); } to { transform: rotate3d(1, 0.6, 0.2, 360deg); } }
.gift-firefly { position: absolute; opacity: 0; animation: gift-firefly-rise ease-out forwards; }
.gift-firefly::after { content: ""; position: absolute; inset: 0; border-radius: 50%;
  background: radial-gradient(circle, #ffffff 0%, #fffbd0 30%, #ffe45c 55%, rgba(255, 214, 60, 0) 75%);
  box-shadow: 0 0 10px 4px rgba(255, 250, 200, 0.95), 0 0 26px 10px rgba(255, 226, 90, 0.8), 0 0 60px 22px rgba(255, 200, 60, 0.4);
  animation: gift-firefly-blink var(--blink) ease-in-out infinite; }
@keyframes gift-firefly-rise {
  0% { transform: translate(0, 0); opacity: 0; }
  15% { opacity: 1; }
  50% { transform: translate(calc(var(--drift) * 0.6), calc(var(--rise) * 0.5)); }
  80% { opacity: 0.9; }
  100% { transform: translate(var(--drift), var(--rise)); opacity: 0; }
}
@keyframes gift-firefly-blink { 50% { opacity: 0.55; transform: scale(0.8); } }
.gift-bloom { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
.gift-bloom span { position: absolute; inset: 4%; border-radius: 50%; border: 3px solid rgba(255, 244, 196, 0.95);
  box-shadow: 0 0 36px 10px rgba(255, 226, 140, 0.7), inset 0 0 36px 8px rgba(214, 196, 255, 0.65);
  opacity: 0; animation: gift-bloom 2.4s cubic-bezier(0.2, 0.7, 0.3, 1) forwards; }
.gift-bloom span:nth-child(2) { animation-delay: 0.45s; }
.gift-bloom span:nth-child(3) { animation-delay: 0.9s; }
@keyframes gift-bloom { 0% { transform: scale(0.85); opacity: 0.9; } 100% { transform: scale(1.7); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .gift-halo, .gift-rim, .gift-orb { animation: none; } }
`;

/*
 * A gift, as plain data: the wheels each page starts with, the link that
 * carries one, the odds, and what this browser remembers of it. No React here,
 * so the pages and the tests share it.
 *
 * No login on this site, so the settings travel in the link itself, in the
 * hash (#g=...), which never reaches the server.
 */

import type { GameId } from "./rules";

export type GiftConfig = {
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
  /** start with a small game that earns the spins (on unless turned off) */
  play?: boolean;
  /** how many people play, for a gift to more than one person: their seeds add up */
  plays?: number;
  /** each person plays both games, one after the other */
  both?: boolean;
  /** a fair spin's odds, one weight per option: a higher weight comes up more often (the slices stay the same size) */
  weights?: number[];
};

export const DEFAULT_CLOSING = "Take a screenshot of your winnings and send it to me.";
export const MAX_NOTE = 280;
export const MIN_OPTIONS = 4;
export const MAX_OPTIONS = 12;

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

export const presetHere = () => GIFT_PRESETS[window.location.pathname.replace(/\/+$/, "").toLowerCase()] ?? DEFAULT_GIFT;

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

/** the gift in an address: some chat and mail apps rewrite its = as %3D, and some cut a link right after the g */
const GIFT_HASH = /[#&]g(?:(?:=|%3D)([A-Za-z0-9_-]*))?(?=$|[^A-Za-z0-9_-])/i;
export const carriesGift = (hash: string) => GIFT_HASH.test(hash);

/**
 * The gift an address carries. A plain address is the page's own wheel. A link
 * that has a gift in it but can't be read (a chat app cut its end off) is
 * "broken": never the page's own wheel, which holds somebody else's prizes.
 */
export function giftIn(hash: string): GiftConfig | "broken" | null {
  const m = hash.match(GIFT_HASH);
  return m ? (decodeGift(m[1] ?? "") ?? "broken") : null;
}
export const giftFromLocation = (): GiftConfig | "broken" => giftIn(window.location.hash) ?? presetHere();

/* ---------- the odds ---------- */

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
export function landingRotation(current: number, index: number, n: number): number {
  const slice = 360 / n;
  // somewhere between 15% and 85% of the slice: close calls, never the exact middle
  const theta = index * slice + slice * (0.15 + Math.random() * 0.7);
  const want = (360 - theta) % 360;
  const now = ((current % 360) + 360) % 360;
  const extra = (want - now + 360) % 360;
  return current + 360 * (5 + Math.floor(Math.random() * 3)) + extra;
}

/* ---------- who plays ---------- */

/** people who play: the link's, else its page's own wheel's, else one */
export const playsOf = (g: GiftConfig) => Math.max(1, Math.min(2, g.plays ?? presetHere().plays ?? 1));
/** games each person plays: both, or one of their choice */
export const gamesEach = (g: GiftConfig) => ((g.both ?? presetHere().both) ? 2 : 1);
/** every turn of the games, across every person */
export const turnsOf = (g: GiftConfig) => playsOf(g) * gamesEach(g);
/** who plays each turn: "Ana & Ben" splits into two names when there are two turns */
export function playersOf(g: GiftConfig): string[] | null {
  const n = playsOf(g);
  if (n < 2) return null;
  const parts = (g.name ?? "").split(/\s*(?:&|\band\b|,)\s*/i).map((x) => x.trim()).filter(Boolean);
  return parts.length === n ? parts : Array.from({ length: n }, (_, i) => `Player ${i + 1}`);
}

/* ---------- what this browser remembers ---------- */

export type SpinRecord = { index: number; label: string; at: number };
/**
 * seeds: the total across every turn played; played: how many turns are done (a
 * record from before turns counts as one); open: the last harvest is saved but
 * its card hasn't been put away yet, so a reload opens on it.
 */
export type SeedRecord = { seeds: number; line: string; played?: number; rounds?: number[]; games?: GameId[]; open?: boolean };

/** the prize that was kept, which is also the one-gift lock */
export const lockKey = (id: string) => `gift-spin:${id}`;
/** the seeds the games earned, and the spins taken so far (before one is kept) */
export const seedsKey = (id: string) => `gift-seeds:${id}`;
export const progressKey = (id: string) => `gift-progress:${id}`;

// where storage is blocked or full, the visit itself remembers: every button still works
const visit = new Map<string, string>();
export const vault = {
  get(key: string): unknown {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      /* storage blocked */
    }
    try {
      return JSON.parse(raw ?? visit.get(key) ?? "null");
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    const raw = JSON.stringify(value);
    try {
      localStorage.setItem(key, raw);
      visit.delete(key);
    } catch {
      visit.set(key, raw);
    }
  },
  drop(key: string) {
    visit.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage blocked: there was nothing in it */
    }
  },
};

const isSpin = (v: unknown): v is SpinRecord => !!v && typeof (v as SpinRecord).label === "string" && Number.isInteger((v as SpinRecord).index);

export function readSpin(id: string): SpinRecord | null {
  const v = vault.get(lockKey(id));
  return isSpin(v) ? v : null;
}

export function readProgress(id: string): SpinRecord[] {
  const v = vault.get(progressKey(id)) as { results?: unknown } | null;
  return Array.isArray(v?.results) ? v.results.filter(isSpin) : [];
}

export function readSeeds(id: string): SeedRecord | null {
  const v = vault.get(seedsKey(id)) as SeedRecord | null;
  return v && typeof v.seeds === "number" ? { ...v, line: typeof v.line === "string" ? v.line : "" } : null;
}

/** forget this gift on this browser (the admin's reset) */
export const forget = (id: string) => [lockKey, seedsKey, progressKey].forEach((k) => vault.drop(k(id)));

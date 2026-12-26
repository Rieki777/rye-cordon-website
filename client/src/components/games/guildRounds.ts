/*
 * The rounds of Guild Builder on /games: which tree comes next, and how a
 * round is kept. A round is small enough to be written into the page's own step
 * in the history (GuildChapter.tsx): the tree, the number its hand was shuffled
 * with, and what has been chosen. So whoever comes back from another page, or
 * reloads, finds it as it was left.
 * Pure functions, no React, so the game and the tests share them.
 */

import { dealGuild, GUILD_SPOTS, LANDS, type Deal } from "@/components/gift/guildPuzzle";

export interface Round {
  /** the tree and the land it stands on: a place in LANDS */
  land: number;
  /** the number the hand was shuffled with. The same number deals the same hand */
  seed: number;
  /** the plants chosen so far, by id */
  picked: string[];
  planted: boolean;
  /** the trees dealt since the last time around, this one last */
  seen: number[];
  /** how many rounds this visitor has been dealt, this one included */
  turn: number;
}

/** a random source that can be started again (mulberry32) */
function repeatable(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

let dealt: { land: number; seed: number; deal: Deal } | null = null;
/** The tree, the hand and a perfect answer of a round. The last one is kept: a round is asked for a few times over, and finding the answer in an unlucky shuffle takes a slow phone half a second */
export function dealRound({ land, seed }: Pick<Round, "land" | "seed">): Deal {
  if (dealt?.land !== land || dealt.seed !== seed) dealt = { land, seed, deal: dealGuild(repeatable(seed), land) };
  return dealt.deal;
}

/** A new round. The first is the apple in the chapter's painting; then each of the other trees comes once before any comes again. */
export function nextRound(last?: Round | null, rnd: () => number = Math.random): Round {
  const all = LANDS.map((_, i) => i);
  const seen = last?.seen ?? [];
  const fresh = all.filter((i) => !seen.includes(i));
  // once around: begin again, with any tree but the one that was just on the board
  const from = fresh.length ? fresh : all.filter((i) => i !== last?.land);
  const land = last ? from[Math.floor(rnd() * from.length)] : 0;
  return { land, seed: Math.floor(rnd() * 2 ** 32), picked: [], planted: false, seen: [...(fresh.length ? seen : []), land], turn: (last?.turn ?? 0) + 1 };
}

/** A round read back from the history, or null when it can't be one. What it names and the plant library no longer deals was never chosen. */
export function readRound(kept: unknown): Round | null {
  const r = kept as Partial<Round> | null | undefined;
  if (!r || typeof r !== "object" || !LANDS[r.land ?? -1] || !Number.isInteger(r.seed) || !Array.isArray(r.picked)) return null;
  const round = { land: r.land!, seed: r.seed! };
  const { hand } = dealRound(round);
  const picked = [...new Set(r.picked)].filter((id) => hand.some((c) => c.id === id)).slice(0, GUILD_SPOTS);
  const seen = Array.isArray(r.seen) ? r.seen.filter((i) => LANDS[i] && i !== r.land) : [];
  return { ...round, picked, planted: r.planted === true && picked.length === GUILD_SPOTS, seen: [...seen, r.land!], turn: Number(r.turn) || 1 };
}

/** What a press of the chapter's button puts on the board: the round it still keeps, as it was left, or another tree. A guild that is in the ground is over. */
export function takeUp(kept: unknown, last?: Round | null, rnd: () => number = Math.random): Round {
  const round = readRound(kept);
  return round && !round.planted ? round : nextRound(round ?? last, rnd);
}

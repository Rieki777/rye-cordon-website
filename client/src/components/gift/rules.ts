/* What the two small games pay: seeds, and every seed is a spin of the wheel. Shared by the games, the wheel and the tests. */

export type GameId = "guild" | "bees";
/** seeds one game can earn: none, one or two */
export const MAX_SEEDS = 2;

/** flowers to open for one seed and for two: fewer earns none */
export const BEE_ONE = 10;
export const BEE_TWO = 25;
export const beeSeeds = (opened: number) => (opened >= BEE_TWO ? 2 : opened >= BEE_ONE ? 1 : 0);

const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const numWord = (n: number) => NUM[n] ?? String(n);
export const seedWord = (n: number) => `${numWord(n)} seed${n === 1 ? "" : "s"}`;
export const spinWord = (n: number) => `${numWord(n)} spin${n === 1 ? "" : "s"}`;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

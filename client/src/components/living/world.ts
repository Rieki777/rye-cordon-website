/*
 * Which painting stands behind which page, and the shape of each one. One
 * painting stays mounted behind the whole site (components/PaintedWorld.tsx),
 * so moving between pages glides through the same world. Every page opens in a
 * place of its own, and neighbours in the site bar never share a painting.
 *
 * Three tall scrolls, from their sky down to their roots:
 * coastal: the bay and the waterfall. golden: the hills and the orchard.
 * cascadia: the mountain, the lake and the pines.
 * Four shorter ones, each a place with its own light:
 * redwoods: a writing desk on a stump, then a river valley at sunset.
 * valley: the winding river of the book, and children at the lake.
 * village: bamboo houses around a garden, a food forest, and living soil.
 * library: bookshelves grown into trees, garden beds, pages on a stream.
 */

export type PaintingId = "golden" | "coastal" | "cascadia" | "redwoods" | "valley" | "village" | "library";
export interface World {
  painting: PaintingId;
  /** open land to plant, build and grow mycelium on */
  ground: boolean;
}

const PAINTINGS: Record<string, PaintingId> = {
  "": "coastal",
  games: "golden",
  speaking: "redwoods",
  journey: "village",
  reel: "golden",
  blog: "redwoods",
  book: "valley",
  resources: "library",
  couples: "valley",
  "work-with-me": "golden",
  roles: "coastal",
  contact: "cascadia",
  sources: "library",
  anastasia: "redwoods",
};

/** what the code has to know about a painting. Its color ground, and how wide it hangs, are in styles/frame.css; its land is its mask (zones.ts). */
export interface Shape {
  w: number;
  h: number;
  /** how far down it the first screen begins, on a wide screen and on a phone: on its own land, and not in a sky it shares */
  start: [wide: number, phone: number];
  /** the middle of its first open land: even a short page comes this far */
  meadow: number;
  /** below this there is no more sky for an airship */
  sky: number;
  /** living soil at its foot, for the mycelium */
  soil: boolean;
  /** how near the land is at a depth: what grows far off stays small (from the first to the last, straight lines between them) */
  near?: Array<[v: number, size: number]>;
}

const TALL = { w: 1440, h: 5494, meadow: 0.36, sky: 0.235, soil: true };
const SHORT = { w: 1536, h: 2752, start: [0, 0] as [number, number] };
export const SHAPES: Record<PaintingId, Shape> = {
  golden: { ...TALL, start: [0.115, 0.12] },
  coastal: { ...TALL, start: [0.04, 0.055] },
  cascadia: { ...TALL, start: [0.06, 0.06] },
  redwoods: { ...SHORT, meadow: 0.5, sky: 0.73, soil: false, near: [[0.4, 0.5], [0.5, 0.75], [0.62, 1], [0.685, 1], [0.7, 0.45], [0.82, 0.45], [0.95, 0.7]] },
  valley: { ...SHORT, start: [0, 0.025], meadow: 0.45, sky: 0.075, soil: false, near: [[0.1, 0.45], [0.3, 0.5], [0.5, 0.65], [0.8, 0.9]] },
  village: { ...SHORT, meadow: 0.3, sky: 0.6, soil: true, near: [[0.15, 0.45], [0.33, 0.7], [0.6, 0.8], [0.72, 0.8]] },
  library: { ...SHORT, start: [0, 0.045], meadow: 0.56, sky: 0.72, soil: false, near: [[0.28, 0.45], [0.48, 0.5], [0.6, 0.85], [0.66, 0.85], [0.74, 0.5], [0.95, 1]] },
};

/** the size of what grows at a depth of a painting, next to what grows right in front of you */
export function nearness(painting: PaintingId, v: number): number {
  const line = SHAPES[painting].near;
  if (!line) return 1;
  const i = line.findIndex(([at]) => at >= v);
  if (i === 0) return line[0][1];
  if (i < 0) return line[line.length - 1][1];
  const [[v0, s0], [v1, s1]] = [line[i - 1], line[i]];
  return s0 + ((s1 - s0) * (v - v0)) / (v1 - v0);
}

/** a painting on the wall; `n` tells two hangings of the same one apart */
export interface Hanging {
  id: PaintingId;
  n: number;
}

/**
 * Another page's painting goes up over what hangs there. What could be seen (`seen`) stays under it until it covers
 * everything: on a quick walk past several pages that can be more than one, and going back hangs the same painting anew,
 * so nothing ever cuts. One whose picture never came leaves without a trace.
 */
export function hangOver(wall: Hanging[], id: PaintingId, seen: ReadonlySet<number>): Hanging[] {
  const top = wall[wall.length - 1];
  return top.id === id ? wall : [...wall.filter((h) => seen.has(h.n)), { id, n: top.n + 1 }];
}

/** the world behind an address, or null for a page with a ground of its own (the Space of Love app, the printed sheet) */
export function worldFor(pathname: string): World | null {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (/^\/(?:w|space|games\/wedding)(?:\/|$)/.test(path) || path === "/speaking/one-sheet") return null;
  const first = path.split("/")[1] ?? "";
  // the gift wheels want your whole attention: the painting is there, the garden rests
  if (first === "gift" || first === "gift1") return { painting: "golden", ground: false };
  return { painting: PAINTINGS[first] ?? "golden", ground: true };
}

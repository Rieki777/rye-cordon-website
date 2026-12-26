/*
 * What stands on each page of the book: its painting, what the painting shows
 * for people who hear it, its lines and links, and its hour. The reader
 * (pages/BookReader.tsx) and the PDFs (scripts/make-pdfs.mjs) both read it from
 * here, so a page and its PDF can't drift apart.
 */

import { TERMS, type BookEdition, type BookSpread } from "@/data/books";
import { chapterOf, PAUSE } from "@/lib/bookImage";

/* ---------- the pictures ---------- */

export interface Painting {
  src: string;
  alt: string;
  /** a detail of the painting: where it is (percent across and down) and how close */
  detail?: { x: number; y: number; zoom: number };
}

export const at = (name: string) => `/images/book/${name}.webp`;

/** what each painting shows, for people who hear it */
const ALT: Record<string, string> = {
  "v1-cover-neighborgood": "A village at sunrise: homes with living roofs, children swimming in a pond, a stone tower, and neighbors cooking under one big roof",
  "v1-01-prelude": "A writing desk by two round windows, with an open notebook, a steaming cup and a cat asleep on the sill",
  "v1-02-wake-up": "A family waking up in bed, with a moss floor and a greenhouse full of plants beyond the arch",
  "v1-03-garden-greenhouse": "A father and his laughing toddler picking berries in a greenhouse, with neighbors gardening behind them",
  "v1-04-food-forest": "A family walking under an arch of apples, grapes and beans, with squirrels, a fox and a crow looking on",
  "v1-05-sunrise-tower": "Two people on top of a stone tower, hand in hand, watching the sun come up over the valley",
  "v1-06-morning-swim": "A morning swim in a clear pond, among geese, ducks and water lilies",
  "v1-07-play-bear": "A bear splashing out of the pond toward a delighted toddler and his father, with a beaver swimming by",
  "v1-08-massage-pergola": "A massage table under a flowering pergola beside the pond, while geese land on the water",
  "v1-09-journey-center": "A traveler hugging a llama on the path, a child riding an alpaca, and otters playing in the grass",
  "v1-10-community-center": "The round community center among gardens, with a home made of old tires going up beside it",
  "v1-11-food-circle": "Neighbors giving thanks around a long table full of food",
  "v1-12-play-with-son": "A father and son lying nose to nose on the moss, while a crow helps itself to their berries",
  "v1-13-sunset-climb": "A family climbing a berry covered hill at sunset, watched by mountain goats",
  "v1-14-fire-ceremony": "Neighbors dancing around a fire under a full moon",
  "v1-15-wolf-howl-night": "The village under a full moon and the Milky Way, with wolves howling on the far ridge",
  "ch1-dawn-waking": "The family's room in the violet dark: a father on the edge of the bed, mother and child asleep among the plants",
  "cover-long-table": "Neighbors of every age sharing supper at one long table under hanging lanterns, with two dogs, a fawn and an otter around the fire beside them",
  "ch2-garden-trellis": "A father with a crow on his shoulder and a full basket under a trellis of apples, grapes and beans, his laughing son eating grapes, and three squirrels at a hill of acorns under an oak",
  "ch3-game-board": "Neighbors old and young in front of the Game Board, a glowing wall of colored shapes, in a hall with a vaulted wooden roof and doors open to the garden",
  "ch4-earthship-build": "Neighbors pounding earth into old tires in front of a home they're building, with goats, a hen and a dog around them",
  "ch5-sweat-lodge": "A sweat lodge at sunset, a low dome of bent saplings under a blanket beside the water. A woman with white braids tends the fire while three others sit by it, wrapped in shawls",
  "ch6-assembly-decision": "Neighbors all around one long table at dusk, children among them. A woman stands with open hands, and beside her an elder points to a map of the watershed",
  "ch7-fire-wolf-howl": "The whole village around a tall fire under a full moon, faces lifted, while wolves howl on the ridge",
  "ch8-walking-home": "A family walking home through the trees under a shooting star, the little one asleep on his father's shoulder",
};

/** A painting that a page looks at in a way of its own. */
const OWN_LOOK: Record<string, Omit<Painting, "src">> = {
  // closer, where the whole of it would give the next chapter away: the llama's hug comes two hours later
  "spread-9": { alt: "Neighbors of every age out walking together, a boy riding an alpaca, and otters looking up from the ferns", detail: { x: 100, y: 88, zoom: 1.62 } },
  // the same room as in the first book's night, and here the day begins
  "table-3": { alt: "First light in the greenhouse bedroom: a father sits on the edge of the bed, his feet on the moss, while his wife sleeps with one hand open and their child curls up beside her" },
};

/*
 * Pages whose manuscript names no painting, and a painting from the book's own
 * box that shows them: a whole one, or a closer look at a corner of one.
 */
const EXTRA: Record<string, Painting> = {
  "spread-11": { src: at("v1-09-journey-center"), alt: "A traveler hugging a llama on the garden path", detail: { x: 17, y: 62, zoom: 1.9 } },
  "kids-2": { src: at("v1-01-prelude"), alt: ALT["v1-01-prelude"] },
  "kids-6": { src: at("ch2-garden-trellis"), alt: "A crow riding on a man's shoulder in the food forest", detail: { x: 84, y: 34, zoom: 2 } },
  "kids-7": { src: at("ch2-garden-trellis"), alt: "Three squirrels under an oak with their pile of acorns", detail: { x: 7, y: 84, zoom: 2.1 } },
  "kids-8": { src: at("v1-04-food-forest"), alt: "A fox peeking out from behind a tree, with a deer beside her", detail: { x: 88, y: 76, zoom: 2.3 } },
  "kids-13": { src: at("v1-09-journey-center"), alt: "Otters playing in the grass while a child rides by on an alpaca", detail: { x: 86, y: 80, zoom: 1.95 } },
  "kids-21": { src: at("ch8-walking-home"), alt: ALT["ch8-walking-home"] },
  "kids-22": { src: at("ch1-dawn-waking"), alt: ALT["ch1-dawn-waking"] },
};

export function paintingFor(s: BookSpread): Painting | null {
  if (!s.image) return EXTRA[s.id] ?? null;
  const name = s.image.match(/([^/]+)\.webp$/)?.[1] ?? "";
  return { src: s.image, ...(OWN_LOOK[s.id] ?? { alt: ALT[name] ?? chapterOf(s.title).name }) };
}

/**
 * Paintings inside a chapter, each before the paragraph that starts with these words. Only the PDFs have them. In the
 * complete edition they break up page after page of nothing but words, and in the illustrated one his closing words get
 * a page of their own.
 */
export const INSIDE: Record<string, Array<Painting & { before: string }>> = {
  "spread-5": [
    { before: "Just then, I felt a slight ping on my shoulder.", src: at("ch2-garden-trellis"), alt: "A man with a crow on his shoulder and a full basket, his son beside him eating grapes, and three squirrels under an oak with their pile of acorns" },
  ],
  "spread-12": [
    { before: "I looked to the left and saw the vaulted circular room", src: at("ch3-game-board"), alt: "Neighbors gathered at the Game Board, a wall of colored circles, in a hall with a vaulted wooden roof" },
    { before: "I head to the build site", src: at("ch4-earthship-build"), alt: ALT["ch4-earthship-build"] },
  ],
  "spread-16": [
    { before: "Then suddenly...", src: at("ch7-fire-wolf-howl"), alt: "The whole village standing still around the fire under a full moon, while wolves howl on the ridge" },
    { before: "On our walk back home, we enjoyed at least five shooting stars.", src: at("ch8-walking-home"), alt: ALT["ch8-walking-home"] },
  ],
  "kids-22": [{ before: "I go to sleep knowing that I am living in the real world", src: at("ch4-earthship-build"), alt: "Neighbors pounding earth into old tires in front of a home they're building, with a goat, a hen and a dog around them" }],
};

/** All that stands in an edition, its words, its pictures and what people may do with it: a PDF carries a mark of what it was made from. */
export const everythingIn = (edition: BookEdition) => [edition, TERMS, edition.spreads.map((s) => [paintingFor(s), INSIDE[s.id] ?? []])];

/* ---------- the words ---------- */

/** a line in "Closing thoughts" is a heading, printed bold in his PDF */
export const HEADINGS = new Set(["What about Taxes?"]);

/** a saying set apart at the front of a book, without the mark it is written with. Null for any other paragraph. */
export const sayingIn = (paragraph: string) => (paragraph.startsWith("> ") ? paragraph.slice(2) : null);

/**
 * The paragraphs in the runs they are set in. Most stand alone. A speech that goes on for several is one
 * run: its quote mark opens in the first and closes in the last, and between them nothing else says who
 * is talking. His own PDF set it apart, and so do we.
 */
export function runsOf(paragraphs: string[]): string[][] {
  // a paragraph with a quote mark that has no partner in it
  const half = paragraphs.map((p) => (p.match(/["“”]/g) ?? []).length % 2 === 1);
  const runs: string[][] = [];
  for (let i = 0; i < paragraphs.length; ) {
    const end = half[i] ? half.indexOf(true, i + 1) : -1;
    const next = end < 0 ? i + 1 : end + 1;
    runs.push(paragraphs.slice(i, next));
    i = next;
  }
  return runs;
}

/** a run of words, or words that are a link */
export type Words = string | { text: string; href: string };
export interface Line {
  /** the number or bullet this line starts with, when it is an item of a list */
  mark: string | null;
  words: Words[];
}

/**
 * A paragraph, line by line. It breaks "1. … 2. …" and "• …" onto their own
 * lines, and [text](url) becomes a link. A number starts an item only when it is
 * the next one, or "into the top 10. He did it." becomes a list.
 */
export function linesOf(text: string): Line[] {
  const lines: string[] = [];
  let count = 0;
  for (const piece of text.split(/\s(?=(?:\d{1,2}\. [A-Z])|(?:• ))/)) {
    const n = Number(piece.match(/^(\d{1,2})\. [A-Z]/)?.[1]);
    if (n === count + 1) count = n;
    else if (n && lines.length) {
      lines[lines.length - 1] += ` ${piece}`;
      continue;
    }
    if (piece.trim()) lines.push(piece.trim());
  }
  return lines.map((full) => {
    const mark = full.match(/^(?:\d{1,2}\.|•)(?= )/)?.[0] ?? null;
    return { mark, words: wordsOf(mark ? full.slice(mark.length + 1) : full) };
  });
}

function wordsOf(line: string): Words[] {
  // the manuscript writes a plain ~ as \~
  const plain = (s: string) => s.replace(/\\([~*_])/g, "$1");
  const words: Words[] = [];
  let last = 0;
  for (const m of line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
    words.push(plain(line.slice(last, m.index)), { text: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  words.push(plain(line.slice(last)));
  return words.filter((w) => w !== "");
}

/** a paragraph as it reads: its words, its numbers and bullets, and none of the manuscript's marks */
export const plainWords = (text: string) =>
  text === PAUSE ? "" : linesOf(sayingIn(text) ?? text).map((l) => [l.mark ?? "", ...l.words.map((w) => (typeof w === "string" ? w : w.text))].join("")).join(" ");

/* ---------- the light of the hour ---------- */

/**
 * Every chapter's time of day, in hours: the one in its title, or else the one it is given in the data. One without
 * either falls between the two around it.
 */
export function hoursOf(edition: BookEdition): number[] {
  const clocks = edition.spreads.map((s) => chapterOf(s.title).hour ?? (s.hour ? Number(s.hour.slice(0, 2)) + Number(s.hour.slice(2)) / 60 : null));
  return clocks.map((own, i) => {
    if (own !== null) return own;
    let a = i;
    let b = i;
    while (a >= 0 && clocks[a] === null) a--;
    while (b < clocks.length && clocks[b] === null) b++;
    const before = a < 0 ? null : clocks[a];
    const after = b === clocks.length ? null : clocks[b];
    // the pages before the first clock wake with it, the ones after the last go to bed with it
    if (before === null || after === null) return before ?? after ?? 6;
    return before + ((after - before) * (i - a)) / (b - a);
  });
}

/*
 * Turn docs/BOOK-MANUSCRIPT.md into typed content for the on-site reader.
 * The markdown stays the single source of truth; re-run this after editing it.
 *   node scripts/build-book-data.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

const IMG = "/images/book";

// Spread order in the manuscript mapped to its illustration.
const SPREAD_IMAGES = [
  `${IMG}/v1-cover-neighborgood.webp`,
  `${IMG}/v1-01-prelude.webp`,
  `${IMG}/v1-02-wake-up.webp`,
  `${IMG}/v1-03-garden-greenhouse.webp`,
  `${IMG}/v1-04-food-forest.webp`,
  `${IMG}/v1-05-sunrise-tower.webp`,
  `${IMG}/v1-06-morning-swim.webp`,
  `${IMG}/v1-07-play-bear.webp`,
  `${IMG}/v1-09-journey-center.webp`,
  `${IMG}/v1-11-food-circle.webp`,
  `${IMG}/v1-12-play-with-son.webp`,
  `${IMG}/v1-13-sunset-climb.webp`,
  `${IMG}/v1-14-fire-ceremony.webp`,
  `${IMG}/v1-15-wolf-howl-night.webp`,
];

// Children's edition blocks, paired to the hour they belong to.
const KIDS_IMAGES = {
  1: `${IMG}/v1-cover-neighborgood.webp`,
  3: `${IMG}/v1-03-garden-greenhouse.webp`,
  5: `${IMG}/v1-04-food-forest.webp`,
  9: `${IMG}/v1-05-sunrise-tower.webp`,
  10: `${IMG}/v1-06-morning-swim.webp`,
  11: `${IMG}/v1-07-play-bear.webp`,
  12: `${IMG}/v1-08-massage-pergola.webp`,
  14: `${IMG}/v1-09-journey-center.webp`,
  15: `${IMG}/v1-10-community-center.webp`,
  16: `${IMG}/v1-11-food-circle.webp`,
  17: `${IMG}/v1-12-play-with-son.webp`,
  18: `${IMG}/v1-13-sunset-climb.webp`,
  19: `${IMG}/v1-14-fire-ceremony.webp`,
  20: `${IMG}/v1-15-wolf-howl-night.webp`,
};

const raw = readFileSync("docs/BOOK-MANUSCRIPT.md", "utf8");

// Split the complete edition from the children's appendix.
const appendixAt = raw.indexOf("# Appendix: Children's Edition");
const completeRaw = raw.slice(0, appendixAt === -1 ? undefined : appendixAt);
const kidsRaw = appendixAt === -1 ? "" : raw.slice(appendixAt);

function cleanParagraphs(body) {
  return body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\*\*Complete edition\*\*/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p && !p.startsWith("#") && !p.startsWith(">") && p !== "---");
}

/* The manuscript repeats each spread's heading at the head of its first
 * paragraph. The reader already shows the title, so strip the echo. */
const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function stripEchoedTitle(paragraphs, title) {
  if (!paragraphs.length) return paragraphs;
  const wanted = normalize(title);
  if (!wanted) return paragraphs;
  const first = paragraphs[0];
  // Walk forward until the normalized prefix matches the normalized title.
  let seen = "";
  for (let i = 0; i < first.length; i++) {
    seen += normalize(first[i]);
    if (seen === wanted) {
      const rest = first.slice(i + 1).replace(/^[\s:.,-]+/, "");
      return rest ? [rest, ...paragraphs.slice(1)] : paragraphs.slice(1);
    }
    if (seen.length > wanted.length) break;
  }
  return paragraphs;
}

// Complete edition spreads.
const spreadChunks = completeRaw.split(/^## Spread \d+:\s*/m).slice(1);
const spreads = spreadChunks.map((chunk, i) => {
  const nl = chunk.indexOf("\n");
  const rawTitle = chunk.slice(0, nl).trim();
  // Spread 1 is the manuscript's title page; give it the book's real name.
  const title = i === 0 ? "A Day in the Life of a ReGen NeighborGood" : rawTitle;
  const hourMatch = chunk.match(/hour:\s*(\d{4})/);
  return {
    id: `spread-${i + 1}`,
    title,
    hour: hourMatch ? hourMatch[1] : null,
    image: SPREAD_IMAGES[i] ?? null,
    paragraphs: stripEchoedTitle(cleanParagraphs(chunk.slice(nl)), rawTitle),
  };
});

// Children's edition blocks.
// The children's blocks open with their own headings inline; name them here
// rather than guessing with a regex.
const KIDS_TITLES = [
  "A Day in the Life of a ReGen NeighborGood",
  "Before We Begin",
  "6:30 AM - Waking Up in the Greenhouse",
  "Planting the Berry Tunnel",
  "Stepping Into the Food Forest",
  "Meeting Our Animal Friends",
  "The Squirrels and the Acorns",
  "Fox and Friends",
  "7:17 AM - Sunrise",
  "9:00 AM - Morning Swim",
  "9:30 AM - Playtime",
  "12:00 PM - Healing Time",
  "Otter Surprise",
  "2:00 PM - Llama Hugs",
  "2:30 PM - Building Together",
  "4:30 PM - Community Feast",
  "5:00 PM - Family Time",
  "7:26 PM - Sunset Walk",
  "8:00 PM - Full Moon Fire",
  "The Wolves Are Calling",
  "9:30 PM - Walking Home Under the Stars",
  "Goodnight, NeighborGood",
];

const kidsChunks = kidsRaw.split(/^### Kids block \d+\s*/m).slice(1);
const kidsSpreads = kidsChunks.map((chunk, i) => ({
  id: `kids-${i + 1}`,
  title: KIDS_TITLES[i] ?? `Page ${i + 1}`,
  hour: null,
  image: KIDS_IMAGES[i + 1] ?? null,
  paragraphs: stripEchoedTitle(cleanParagraphs(chunk), KIDS_TITLES[i] ?? ""),
}));

const countWords = (s) =>
  s.reduce((n, sp) => n + sp.paragraphs.join(" ").split(/\s+/).filter(Boolean).length, 0);

const editions = [
  {
    slug: "neighborgood",
    volume: "Volume I",
    title: "A Day in the Life of a ReGen NeighborGood",
    subtitle: "The complete edition",
    description:
      "One full day inside a village designed for life, from the first birdsong to the wolves answering the fire. The whole world in Rye's own words.",
    cover: `${IMG}/v1-cover-neighborgood.webp`,
    status: "published",
    spreads,
    wordCount: countWords(spreads),
  },
  {
    slug: "neighborgood-illustrated",
    volume: "Volume I",
    title: "A Day in the Life of a ReGen NeighborGood",
    subtitle: "The illustrated edition, for reading aloud",
    description:
      "The same day told simply, made for children and for anyone who wants the picture before the philosophy. Watercolor on every page.",
    cover: `${IMG}/v1-03-garden-greenhouse.webp`,
    status: "published",
    spreads: kidsSpreads,
    wordCount: countWords(kidsSpreads),
  },
  {
    slug: "long-table",
    volume: "Volume II",
    title: "The Long Table at Ember Glen",
    subtitle: "The governance story",
    description:
      "How a free people decide together: a petition from thirty families whose coast has drowned, a watershed at its honest limit, and a village that has just grown its first true surplus.",
    cover: `${IMG}/cover-long-table.webp`,
    status: "withheld",
    withheldNote:
      "Submitted to the Protopian Fiction Prize. If it does not win, it will be published here. If it does, the anthology holds first rights.",
    spreads: [],
    wordCount: 0,
  },
];

const out = `// GENERATED by scripts/build-book-data.mjs from docs/BOOK-MANUSCRIPT.md.
// Edit the manuscript, then re-run the script. Do not hand-edit this file.

export interface BookSpread {
  id: string;
  title: string;
  hour: string | null;
  image: string | null;
  paragraphs: string[];
}

export interface BookEdition {
  slug: string;
  volume: string;
  title: string;
  subtitle: string;
  description: string;
  cover: string;
  status: "published" | "withheld";
  withheldNote?: string;
  spreads: BookSpread[];
  wordCount: number;
}

export const editions: BookEdition[] = ${JSON.stringify(editions, null, 2)};

export function getEdition(slug: string): BookEdition | undefined {
  return editions.find((e) => e.slug === slug);
}

/** Reading time in minutes at a gentle 200 wpm. */
export function readingMinutes(edition: BookEdition): number {
  return Math.max(1, Math.ceil(edition.wordCount / 200));
}
`;

writeFileSync("client/src/data/books.ts", out);
console.log(
  `complete: ${spreads.length} spreads / ${countWords(spreads)} words\n` +
    `illustrated: ${kidsSpreads.length} spreads / ${countWords(kidsSpreads)} words`
);

/*
 * Turn docs/BOOK-MANUSCRIPT.md into typed content for the on-site reader.
 *   node scripts/build-book-data.mjs --force
 *
 * Since 2026-11-22 client/src/data/books.ts is the source of truth: the text was
 * line-edited there (Rye's tightening pass, "the event" in the prelude, no dashes).
 * Re-running this would overwrite those edits, so it refuses without --force.
 * Port any edits back into the manuscript before forcing it.
 */
if (!process.argv.includes("--force")) {
  console.error("books.ts was hand-edited on 2026-11-22 and is now the source of truth. Re-run with --force only after porting those edits into docs/BOOK-MANUSCRIPT.md.");
  process.exit(1);
}
import { readFileSync, writeFileSync } from "node:fs";

const IMG = "/images/book";

// Spread order in the manuscript mapped to its illustration.
const SPREAD_IMAGES = [
  `${IMG}/v1-cover-neighborgood.webp`, // title page
  `${IMG}/v1-01-prelude.webp`, // Prelude
  `${IMG}/v1-02-wake-up.webp`, // 0600
  `${IMG}/v1-03-garden-greenhouse.webp`, // 0615
  `${IMG}/v1-04-food-forest.webp`, // 0630 food forest
  `${IMG}/v1-05-sunrise-tower.webp`, // 0717
  `${IMG}/v1-06-morning-swim.webp`, // 0900
  `${IMG}/v1-07-play-bear.webp`, // 0930
  `${IMG}/v1-09-journey-center.webp`, // 1100 journey
  `${IMG}/v1-08-massage-pergola.webp`, // 1200 massage
  null, // 1400 walk to community center
  `${IMG}/v1-10-community-center.webp`, // 1430 workout and build
  `${IMG}/v1-11-food-circle.webp`, // 1630 food circle
  `${IMG}/v1-12-play-with-son.webp`, // 1700 play with my son
  `${IMG}/v1-13-sunset-climb.webp`, // 1926 sunset climb
  `${IMG}/v1-14-fire-ceremony.webp`, // 2000 fire ceremony
  `${IMG}/v1-15-wolf-howl-night.webp`, // 2130 our son sleeps
  null, // Closing thoughts
  null, // What about The State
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
    .map((p) =>
      p
        .replace(/\s+/g, " ")
        // The PDF extraction turned Rye's em-dashes into double hyphens.
        // Restore them so the book reads as written instead of showing "--".
        .replace(/\s--\s/g, "—")
        .trim()
    )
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
/* Some spreads carry their clock time in the heading ("0600 - Wake Up!"),
 * others only in the opening words of the body ("1100 Journey to the
 * Center...", "1630-1700 Food Circle Meal..."). Pull the time from wherever
 * it lives so every chapter is stamped with its hour. Two scenes have no
 * time anywhere in the manuscript; place them by where they sit in the day. */
const IMPLIED_HOURS = {
  "Stepping into the Food Forest": "0630",
  "The Wolf Howl": "2100",
};

function extractTime(rawTitle, paragraphs, frontMatterHour) {
  // Range ("1630-1700") or single ("1100"), from the title or the body head.
  const pattern = /^(\d{4})\s*(?:[-–—]\s*(\d{4}))?\s*/;

  // Handles "0600 - Wake Up!" and ranges like "1430-1630 Workout and Build".
  const fromTitle = rawTitle.match(/^(\d{4})(?:\s*[-–—]\s*\d{4})?\s*[-–—]?\s*/);
  if (fromTitle) {
    return { hour: fromTitle[1], title: rawTitle.slice(fromTitle[0].length).trim(), paragraphs };
  }

  const first = paragraphs[0] ?? "";
  const fromBody = first.match(pattern);
  if (fromBody) {
    const rest = first.slice(fromBody[0].length).trimStart();
    return {
      hour: fromBody[1],
      title: rawTitle,
      paragraphs: rest ? [rest, ...paragraphs.slice(1)] : paragraphs.slice(1),
    };
  }

  return {
    hour: frontMatterHour ?? IMPLIED_HOURS[rawTitle] ?? null,
    title: rawTitle,
    paragraphs,
  };
}

const spreads = spreadChunks.map((chunk, i) => {
  const nl = chunk.indexOf("\n");
  const rawTitle = chunk.slice(0, nl).trim();

  // Spread 1 is the manuscript's title page: real name, clean byline, no clock.
  if (i === 0) {
    return {
      id: "spread-1",
      title: "A Day in the Life of a ReGen NeighborGood",
      hour: null,
      image: SPREAD_IMAGES[0] ?? null,
      paragraphs: [
        "Written by Rieki Cordon.",
        "One full day, sunrise to fire, in a world that works.",
      ],
    };
  }

  const fmHour = (chunk.match(/hour:\s*(\d{4})/) ?? [])[1] ?? null;
  const body = stripEchoedTitle(cleanParagraphs(chunk.slice(nl)), rawTitle);
  const t = extractTime(rawTitle, body, fmHour);
  // Strip the heading again: on body-time spreads the title trailed the clock.
  const paragraphs = stripEchoedTitle(t.paragraphs, t.title);

  return {
    id: `spread-${i + 1}`,
    title: t.hour ? `${t.hour} - ${t.title}` : t.title,
    hour: t.hour,
    image: SPREAD_IMAGES[i] ?? null,
    paragraphs,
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

/* The last spread of the manuscript holds three things at once: the wolf
 * howl, the 2130 bedtime reflection, and the book's back matter. Split them
 * into their own chapters so the reader ends the way the book does. */
const SPLIT_RULES = [
  {
    at: /^2130 Our Son Sleeps and My Wife and I Talk About Our Day\s*/,
    title: "Our Son Sleeps",
    hour: "2130",
  },
  { at: /^Closing Thoughts\s*/, title: "Closing Thoughts", hour: null },
];

function splitSections(spreads) {
  const out = [];
  for (const sp of spreads) {
    let current = { ...sp, paragraphs: [] };
    for (const para of sp.paragraphs) {
      const rule = SPLIT_RULES.find((r) => r.at.test(para));
      if (rule && current.paragraphs.length) {
        out.push(current);
        const rest = para.replace(rule.at, "").trim();
        current = {
          id: `${sp.id}-${out.length}`,
          title: rule.hour ? `${rule.hour} - ${rule.title}` : rule.title,
          hour: rule.hour,
          image: null,
          paragraphs: rest ? [rest] : [],
        };
      } else {
        current.paragraphs.push(para);
      }
    }
    if (current.paragraphs.length) out.push(current);
  }
  return out;
}

const countWords = (s) =>
  s.reduce((n, sp) => n + sp.paragraphs.join(" ").split(/\s+/).filter(Boolean).length, 0);

const completeSpreads = splitSections(spreads);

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
    spreads: completeSpreads,
    wordCount: countWords(completeSpreads),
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

/*
 * Rye's story, chapter by chapter, as plain data: the page draws it as a trail
 * (pages/Journey.tsx) and the server can print the same words for readers
 * without JavaScript. So nothing here may import React or anything with a "@/" path.
 * Rye's calls: Hypha began in 2019; SEEDS experimented with basic income, it
 * did not prove it; Amora's first lots are open and its homes are not yet; ReGen
 * Civics had its first season in 2023, its second in 2026. Rye's voice. No em-dashes.
 */

import { FACTS } from "./facts";

/** a run of words, with a link where one is */
export type Words = string | { text: string; href: string };
/** a paragraph is one string, or a few runs when it carries a link */
export type Paragraph = string | Words[];

export type StoryLink = { label: string; href: string };
/** something Rye wrote, with the year the post itself carries (data/blogPosts.ts): `later` marks a piece written after the chapter, looking back */
export type StoryPost = { year: string; title: string; href: string; later?: boolean };

export type Chapter = {
  /** also the anchor: /journey#seeds */
  id: string;
  /** on the pin and in the side index */
  pin: string;
  /** the large year standing in the open land */
  year: string;
  /** a small word in front of a year that shows twice */
  yearNote?: string;
  period: string;
  era: string;
  title: string;
  paragraphs: Paragraph[];
  links: StoryLink[];
  posts: StoryPost[];
};

/** the plain words of a paragraph, for places that only print text */
export const plainWords = (p: Paragraph): string => (typeof p === "string" ? p : p.map((w) => (typeof w === "string" ? w : w.text)).join(""));

export const STORY = {
  span: ["The full story", "2014 to now"],
  /** the second half is the green italic */
  title: ["How the Game", "found me."],
  lede: "I'm Rye Cordon. Some people know me as Rieki Cordon.",
  intro: `From the Marine Corps to permaculture villages in Guatemala and Bali. From a small holistic cooperative to an economy played by ${FACTS.seedsPeople} people. Here's the whole run, level by level.`,
} as const;

export const CHAPTERS: Chapter[] = [
  {
    id: "awakening",
    pin: "'14",
    year: "2014",
    period: "2014",
    era: "The search",
    title: "The Awakening",
    paragraphs: [
      "I came home from the Marine Corps in 2014. The way back to my heart led through Guatemala, Bali and more than thirty other places and intentional communities. I studied permaculture, natural building and indigenous wisdom traditions, and tasted what I'd been missing: people organized around love.",
      "Somewhere in those years I saw it clearly: human systems can be designed to work with nature. Once I saw that, I couldn't unsee it. Everything since has been building toward it.",
    ],
    links: [],
    posts: [],
  },
  {
    id: "heart",
    // a word, as the last pin has: '14 twice in a row reads as a mistake
    pin: "still",
    year: "2014",
    yearNote: "still",
    period: "2014 to 2017",
    era: "The first circle",
    title: "The Heart Collaborative",
    paragraphs: [
      "I founded The Heart Collaborative as a holistic cooperative built on HEART-centric ethics: Holism, Ecocentrism, Altruism, Regenerative, and Transformative.",
      `It was my first playtest. We tried out how a group organizes itself around care for the land and for each other, and the NeighborGood grew out of it: a blueprint for a village of ${FACTS.neighborgoodFamilies} families living well with their land.`,
    ],
    links: [],
    posts: [
      { year: "2017", title: "Our NeighbourGood, the blueprint", href: "/blog/neighbourgood-blueprint" },
      { year: "2017", title: "Lead with Heart, Manage with Mind", href: "/blog/lead-with-heart" },
    ],
  },
  {
    id: "seeds",
    pin: "'17",
    year: "2017",
    period: "2017 to 2021",
    era: "The living economy",
    title: "SEEDS: Sowing the ReGenerative Renaissance",
    paragraphs: [
      "I co-founded SEEDS, a cryptocurrency for regenerative economies. I named it and wrote its white paper, and it became my most ambitious Game.",
      [
        `As lead architect I designed the economic model, the governance and the community frameworks, and ${FACTS.seedsPeople} people around the world came to play. We built it so a currency could reward regeneration: `,
        { text: "funding for regenerative projects", href: "/blog/financing-regenerative-renaissance" },
        ", and real rewards for people healing their communities and ecosystems. We experimented with universal basic income along the way and learned a lot.",
      ],
      "It left behind a library of films and guides, tools for communities, and a network of people doing this work all over our Earth. There's so much more to this story.",
    ],
    links: [
      { label: "Read the SEEDS Guide", href: "https://explore.joinseeds.earth/1.-seeds-foundations-start-here/2.-the-seeds-guide/" },
      { label: "Visit SEEDS", href: "https://joinseeds.earth" },
    ],
    posts: [
      { year: "2017", title: "ONC: A New Coin for a New Society", href: "/blog/onc-new-coin" },
      { year: "2021", title: "Rainbow Seeds V1.0", href: "/blog/rainbow-seeds" },
    ],
  },
  {
    id: "hypha",
    pin: "'19",
    year: FACTS.hyphaStart,
    period: `${FACTS.hyphaStart} to 2021`,
    era: "The network",
    title: "Hypha: Going Long on Civilization",
    paragraphs: [
      "While building SEEDS we hit a wall every movement hits: you can't run a regenerative economy with extractive governance. So we built Hypha. I named it and helped form it.",
      "Hypha is a decentralized organization that works like a healthy ecosystem, with distributed intelligence, transparent governance, and pay set by the community.",
      [
        "It coordinated hundreds of contributors across dozens of countries with consent-based decisions and role-based pay, and it taught me how far people can go without traditional management, and ",
        { text: "where it gets hard", href: "/blog/governance-without-hierarchy" },
        ".",
      ],
    ],
    links: [
      { label: "Read the Hypha Handbook", href: "https://docs.google.com/document/d/1hFJPe1N0yyntJ9g-iQFvhtf9j2pDsxmmG-ufxqnAt5g/edit?usp=sharing" },
      { label: "Visit Hypha", href: "https://hypha.earth" },
    ],
    posts: [
      { year: "2021", title: "Join Hypha: Going Long on Civilization", href: "/blog/join-hypha-going-long-on-civilization" },
      { year: "2026", title: "Governance Without Hierarchy", href: "/blog/governance-without-hierarchy", later: true },
    ],
  },
  {
    id: "fatherhood",
    pin: "'22",
    year: "2022",
    period: "2022 to 2025",
    era: "The quiet years",
    title: "The Fatherhood Sabbatical",
    paragraphs: [
      "Becoming a father changed the scale of the question. I stepped back from building to raise my children with presence, intention, and love.",
      "Whatever world we build has to work for families and children first.",
      "I count these as the most regenerative years of my life.",
    ],
    links: [],
    posts: [{ year: "2024", title: "Can We Talk About Parenthood in Today's Society?", href: "/blog/parenthood-modern-society" }],
  },
  {
    id: "return",
    pin: "'26",
    year: "2026",
    period: "2026 to now",
    era: "The synthesis",
    title: "ReGen Civics: The Return",
    paragraphs: [
      "After four years with my children, I came back to play. ReGen Civics is where it all meets: the economics from SEEDS, the governance from Hypha, the village design from the NeighborGood blueprint, and what fatherhood taught me about who this is for.",
      "Land projects use it to design their village economies and play them for real. The first season was in 2023, and in 2026 the second began. We build with Hypha and SEEDS, on the tools we made together.",
    ],
    links: [{ label: "Visit ReGen Civics", href: "https://regencivics.earth" }],
    posts: [{ year: "2026", title: "Designing Crypto Systems with a Regenerative Lens", href: "/blog/designing-crypto-regenerative-lens" }],
  },
  {
    id: "now",
    pin: "now",
    year: "now",
    period: "Now",
    era: "The games I live in",
    title: "Amora and the ReGen Ship",
    paragraphs: [
      "Most of my days go to Amora now, a village we're building in Dominicalito, Costa Rica, and organizing as one infinite Game. The land is held, the trees are going in, the first lots are open, and the homes are still to come. I hold three roles there, and I build the Amora Game itself: the roles, the map, the quests and the seasons.",
      "And there's a pirate ship. The ReGen Ship is a 40-foot solar land yacht that rolls through Cascadia with seeds, spring water and compost, planting as it goes.",
      "The next level is still being written, and there's room in it for you.",
    ],
    links: [
      { label: "See the games in play", href: "/games" },
      { label: "Amora's open roles", href: "https://amora.regencivics.earth/roles" },
      { label: "Board the ship", href: "https://regencivics.earth/ship" },
    ],
    posts: [],
  },
];

/** SEEDS concept art: a small square for the row, the whole picture for the full-screen view (the two largest are kept here at 1280 wide) */
export type ArtPiece = { src: string; thumb: string; width: number; height: number; caption: string; alt: string };

export const SEEDS_ART: ArtPiece[] = [
  {
    src: "/images/legacy/LaGaarzvjhAPrdwr-1280.webp",
    thumb: "/images/legacy/LaGaarzvjhAPrdwr-480.webp",
    width: 1280,
    height: 659,
    // his signature is in its corner
    caption: "Over the mountains. Painting by Jeremy Fenske",
    alt: "The SEEDS emblem, four green leaves around a seed, hangs in a beam of light over two mountain peaks and wide green meadows",
  },
  {
    src: "/images/legacy/RDkAhLQDZBrUQpuk-512.webp",
    thumb: "/images/legacy/RDkAhLQDZBrUQpuk-480.webp",
    width: 512,
    height: 288,
    caption: "In the old forest",
    alt: "The SEEDS emblem in mossy stone at the foot of a huge old tree, with misty light falling through the forest",
  },
  {
    src: "/images/legacy/VehvzGPGLJKWyUxX-1280.webp",
    thumb: "/images/legacy/VehvzGPGLJKWyUxX-480.webp",
    width: 1280,
    height: 715,
    // the monogram and the year stand in its corner
    caption: "Above the river village. Signed JF, 2016",
    alt: "The SEEDS emblem floats over a painted valley of wooden houses with moss on their roofs, footbridges and waterfalls",
  },
  {
    src: "/images/legacy/bQqjjojzxCSPyKos-1280.webp",
    thumb: "/images/legacy/bQqjjojzxCSPyKos-480.webp",
    width: 1280,
    height: 719,
    caption: "Among the bamboo",
    alt: "The SEEDS emblem, its leaves veined with gold, stands in a grove of tall green bamboo",
  },
  {
    src: "/images/legacy/prwSTqZyuBaIUqyc-1280.webp",
    thumb: "/images/legacy/prwSTqZyuBaIUqyc-480.webp",
    width: 1280,
    height: 768,
    caption: "On the lake at dusk",
    alt: "The SEEDS emblem in green and blue glass, inside a ring of white light, mirrored in a dark mountain lake",
  },
];

/**
 * The SEEDS films, under the names the Media page gives them
 * (components/reel/films.ts). Seven are from 2020 and 2021, the history is
 * from 2025: the line over them says so. `still` is the largest picture
 * YouTube keeps for each: asking for one it lacks is a 404 in every visitor's console.
 */
export type StoryFilm = { id: string; title: string; note?: string; minutes: number; still: "hq" | "sd" | "max" };

export const SEEDS_FILMS_INTRO = "Seven films from those years, and one looking back: the vision, the technology, and the people who made it happen.";

export const SEEDS_FILMS: StoryFilm[] = [
  { id: "WXWBSffxT88", title: "What is SEEDS?", minutes: 2, still: "max" },
  { id: "h2K_f-E4hJM", title: "A brief history of SEEDS and the ReGenerative Renaissance", note: "Documentary teaser from the dStudio DAO, 2025", minutes: 13, still: "sd" },
  { id: "A4wkSnXnNdU", title: "How to do a DHO or DAO: a guide for new paradigm organizations", minutes: 79, still: "sd" },
  { id: "rJolxcG7lj4", title: "Regenerative villages", note: "Journey to Regenerative Civilizations, episode 11", minutes: 39, still: "sd" },
  { id: "QoPxiz0iq50", title: "What if we owned our financial system directly?", minutes: 4, still: "max" },
  { id: "2I5GCXk5igY", title: "SEEDS: a new currency rewarding good deeds", minutes: 3, still: "hq" },
  { id: "ybuzVmtQ4Rw", title: "Enter the Regenerative Renaissance", minutes: 71, still: "sd" },
  { id: "3MounsvZFPk", title: "Global Green New Deal", minutes: 25, still: "max" },
];

export const STORY_END = {
  title: ["Which level do you want", "to play?"],
  line: "If any level of this story sounds like the Game you want to play, for your land, your community or your own health, write to me.",
} as const;

export const KEEP_READING = [
  {
    href: "/book",
    title: "The book",
    line: "A day in a village that works. Free to read and to share.",
    image: "/images/book/v1-cover-neighborgood-w640.webp",
    width: 640,
    height: 349,
  },
  {
    href: "/anastasia",
    title: "Anastasia",
    line: "The story that changed what I thought was possible.",
    image: "/images/covers/JvbCKVMFTNzsMqmV-480.webp",
    width: 480,
    height: 268,
  },
  {
    href: "/blog",
    title: "Writings",
    line: "My essays and posts, from 2017 to now.",
    image: "/images/covers/izBZwNmUtEdwSoEB-480.webp",
    width: 480,
    height: 268,
  },
] as const;

/*
 * Per-route title, description and canonical URL. The server writes these
 * into index.html (link-preview scrapers and crawlers never run JS) and the
 * client keeps document.title in step on in-app navigation.
 * Rye's voice. No em-dashes.
 */

import { worldFor } from "../client/src/components/living/world";

export const SITE = "https://multiplayer.earth";

/** Paths the app actually serves. Anything else is a 404. */
export const KNOWN_ROUTES =
  /^\/(?:space(?:\/library|\/d\/[A-Za-z0-9_-]{12}|\/settlement\/new|\/s(?:\/[A-Za-z0-9_-]{12})?)?|games(?:\/wedding(?:\/sample(?:\/[a-z]+(?:\/[A-Za-z0-9_-]+)?)?)?)?|w(?:\/[A-Za-z0-9_-]+(?:\/[a-z]+(?:\/[A-Za-z0-9_-]+)?)?)?|journey|blog(?:\/[^/]+)?|book(?:\/[^/]+)?|resources|work-with-me|couples|contact|speaking(?:\/one-sheet)?|inbox|letters|reel|roles|sources|anastasia|gift1?)?\/?$/;

/** A private wedding page: /w and everything under it. Never indexed. */
/** A private settlement (lane SETTLE): one opened by its link, and the page that begins one. Never indexed, like a wedding. */
export const isPrivateSettlementPage = (pathname: string) => /^\/space\/(?:s|settlement\/new)\/?$/.test(pathname);
export const isWeddingPage = (pathname: string) => pathname === "/w" || pathname.startsWith("/w/") || isPrivateSettlementPage(pathname);
/** A settlement its keepers chose to list in the shared library (lane SETTLE). Public. */
export const LISTED_SETTLEMENT = /^\/space\/s\/([A-Za-z0-9_-]{12})\/?$/;

/** Space of Love, the app's public home. */
export const isSpaceHome = (pathname: string) => pathname === "/space";

/** The shared library, and one design someone chose to share. Both are public and indexed. */
export const isLibraryPage = (pathname: string) => pathname.replace(/\/+$/, "") === "/space/library";
export const SHARED_DESIGN = /^\/space\/d\/([A-Za-z0-9_-]{12})\/?$/;
export const isSharedDesignPage = (pathname: string) => SHARED_DESIGN.test(pathname);

/** The wedding rite's public door and its sample wedding. */
export const isWeddingDoor = (pathname: string) => pathname === "/games/wedding" || pathname.startsWith("/games/wedding/");

/**
 * The Space of Love app's pages: a wedding or design (/w/...), the app's home
 * and library (/space...), and the wedding door and its sample. They carry
 * their own bars at the bottom of a phone, so the site's round "Back to top"
 * button is not shown on them.
 */
export const isAppRoute = (pathname: string) =>
  pathname.startsWith("/w/") || pathname === "/space" || pathname.startsWith("/space/") || isWeddingDoor(pathname);

/** a page without a card of its own shows the home page's */
export const OG_IMAGE = `${SITE}/images/og/page-home.jpg?v=1`;

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  image?: string; // a page's own link-preview image (1200x630), else the site cover
  imageAlt?: string;
  /** what a link preview calls it (og:type): a website unless it is a piece of writing or a book */
  type?: "article" | "book";
  /** the day a piece of writing was published, as YYYY-MM-DD */
  published?: string;
  /** who wrote it with Rye */
  with?: string;
  /** an address with no page behind it */
  notFound?: true;
}

const HOME_DESC =
  "Better & Infinite Games for village economies and the people who co-create them.";

/** a page's own link-preview card (scripts/og-cards.mjs draws them; raise its number when one is redrawn, because chat apps keep a picture for as long as its address stays the same) */
const card = (name: string, words: string, drawn = 1) => ({ image: `${SITE}/images/og/page-${name}.jpg?v=${drawn}`, imageAlt: `A paper card over a watercolor: "${words}"` });

const ROUTES: Record<string, { title: string; description: string; image?: string; imageAlt?: string }> = {
  "/": { title: "Rye (Rieki) Cordon | Game designer for ReGenerative Villages", description: HOME_DESC, ...card("home", "Earth is a multiplayer game.") },
  "/roles": {
    title: "Open roles across the games | multiplayer.earth",
    description: "Open roles in the games Rye Cordon is building: Amora, ReGen Civics and Village OS, and a voyage to sail on the ReGen Ship. Find the role that's yours.",
    ...card("roles", "Find the role that's yours."),
  },
  "/gift": {
    title: "A gift for you | multiplayer.earth",
    description: "Someone made you a gift. Play a little game, earn your spins, and see what the wheel has for you.",
    ...card("gift", "Someone made you a gift."),
  },
  "/gift1": {
    title: "A gift for you | multiplayer.earth",
    description: "Someone made you a gift. Play a little game, earn your spins, and see what the wheel has for you.",
    ...card("gift", "Someone made you a gift."),
  },
  "/anastasia": {
    title: "Anastasia and the story behind the games | multiplayer.earth",
    description: "How Anastasia's story, from Vladimir Megré's Ringing Cedars books, changed Rye Cordon's life purpose: a civilization organized around love and living land.",
    ...card("anastasia", "The story that changed what I thought was possible.", 2),
  },
  "/sources": {
    title: "Sources for the numbers | Rye Cordon",
    description: "Where the numbers on Rye Cordon's site come from: SEEDS, Hypha, Amora, ReGen Civics and the NeighborGood Blueprint.",
    ...card("sources", "The numbers, and where they live.", 2),
  },
  "/reel": {
    title: "Media: talks, courses and writings by Rye Cordon",
    description: "Rye Cordon's talks, courses and latest videos, and everything he has written, in one scroll.",
    ...card("media", "Talks, courses, latest videos."),
  },
  "/games": {
    title: "Games for regenerative villages, by Rye Cordon",
    description:
      "Amora, the ReGen Ship, ReGen Civics and Village OS: the regenerative village games Rye Cordon is playing right now, and two small ones you can play.",
    ...card("games", "Games that grow real villages."),
  },
  "/space": {
    title: "Space of Love: wedding and land designer · multiplayer.earth",
    description: "Design the land you will love for life, and marry it. Plan a wedding, or design a piece of land together or on your own. Private by default.",
    ...card("space", "Design the land you'll love for life."),
  },
  "/space/library": {
    title: "The shared library · Space of Love",
    description: "Designs people chose to share, plants for every climate, plant guilds and the wild neighbors who might live beside you. One library to learn from.",
    ...card("library", "The shared library."),
  },
  "/games/wedding": {
    title: "The wedding rite · Space of Love",
    description: "Design your land together, tree by tree. Everyone you love comes at dawn with a piece of it and plants it with you. Drawn from The Ringing Cedars of Russia.",
    ...card("wedding", "The wedding rite.", 2),
  },
  "/journey": {
    title: "Rye (Rieki) Cordon's story: SEEDS, Hypha, Amora",
    description:
      "How the Game found Rye Cordon: from the Marine Corps to SEEDS and Hypha, four years with his children, and back to ReGen Civics, Amora and the ReGen Ship.",
    ...card("story", "How the Game found me.", 2),
  },
  "/blog": {
    title: "Writings by Rye Cordon on village economies",
    description: "Writings from Rye Cordon on village economies, governance that works, regenerative money and health.",
    ...card("writings", "A decade of thinking in public.", 2),
  },
  "/book": {
    title: "A free book: a day in a village that works | Rye Cordon",
    description: "Two illustrated stories from a village designed for life: A Day in the Life of a ReGen NeighborGood, and The Long Table. Free to read and to share.",
    ...card("book", "A day in a village that works.", 2),
  },
  "/resources": {
    title: "Toolkit for regenerative villages | Rye Cordon",
    description: "Open tools, guides, blueprints and handbooks from a decade of building regenerative economies and communities. Free to take.",
    ...card("toolkit", "Game manuals and blueprints.", 2),
  },
  "/speaking": {
    title: "Book Rye Cordon to speak | multiplayer.earth",
    description: "Book Rye Cordon to speak on infinite games, regenerative economies and governance without hierarchy.",
    ...card("speaking", "Bring me to your stage.", 2),
  },
  "/speaking/one-sheet": {
    title: "Rye Cordon speaker one-sheet | multiplayer.earth",
    description:
      "A printable one-page sheet for organizers: Rye Cordon's photo, short bio, three signature talks and how to book him.",
    ...card("speaking", "Bring me to your stage.", 2),
  },
  "/couples": {
    title: "Design your land and your wedding with us | multiplayer.earth",
    description:
      "Rye Cordon and Maggie Rose Alchemy walk one or two couples a year through designing their home land, planting it at their wedding, and tending it for a year.",
    ...card("couples", "Marry each other, and the land."),
  },
  "/work-with-me": {
    title: "Work with Rye Cordon: village economy and game design",
    description: "Ways to work with Rye Cordon: a talk on your stage, your village's game designed in three months, a year of coaching, or a role in one of his games.",
    ...card("work", "Six ways to work and play with me.", 2),
  },
  "/contact": {
    title: "Write to me, or talk | multiplayer.earth",
    description: "Write to Rye or record a voice note: bring him to your stage, design your village's game, start a life reset, join his crew, or bring a wild idea.",
    ...card("contact", "Write to me, or talk."),
  },
  "/inbox": {
    title: "Voice inbox | multiplayer.earth",
    description: "Rye's private voice inbox.",
  },
  "/letters": {
    title: "My letters, by email | multiplayer.earth",
    description: "Where the link in Rye's email leads: one press and his letters come to you.",
  },
};

/** the pages a search engine may list, by address (writings and books are listed from their own data) */
export const publicPages = () => Object.keys(ROUTES).filter((p) => !["/inbox", "/letters", "/gift", "/gift1"].includes(p));

const TITLE_SUFFIX = " | multiplayer.earth";

/** Cut a line at a word, with an ellipsis, so a preview never ends mid-word. */
export function atWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,:;.]+$/, "")}…`;
}

/** A post's or book's tab and card title: with the site's name when all of it fits in 70 characters, else the title alone, cut at a word. */
export function longTitle(title: string): string {
  const full = `${title}${TITLE_SUFFIX}`;
  return full.length <= 70 ? full : atWord(title, 70);
}

/** A card's description: about a line and a half, which is what a preview shows. */
export const cardDescription = (text: string) => atWord(text, 160);

export interface MetaLookups {
  blogPost?: (slug: string) => { title: string; excerpt?: string; image?: string; imageAlt?: string; date?: string; with?: string } | undefined;
  bookEdition?: (slug: string) => { title: string; subtitle?: string; description?: string } | undefined;
  /** a shared design's public title and words, by its public id */
  sharedDesign?: (id: string) => { title: string; about?: string } | undefined;
}

export function metaFor(pathname: string, lookups: MetaLookups = {}): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const canonical = `${SITE}${path === "/" ? "/" : path}`;

  const exact = ROUTES[path];
  if (exact) return { ...exact, canonical };

  // The sample wedding shares the door's words. A private wedding says nothing about the couple.
  if (isWeddingDoor(path)) return { ...ROUTES["/games/wedding"], canonical: `${SITE}/games/wedding` };
  if (isWeddingPage(path)) {
    return {
      title: "A private Space of Love · multiplayer.earth",
      description: "A private Space of Love on multiplayer.earth. Only people who were sent the link can see it.",
      canonical: `${SITE}/space`,
      ...card("space", "Design the land you'll love for life."),
    };
  }

  // lane SETTLE: a listed settlement, by its public id. Its name is its keepers' own, so the head says only what it is.
  if (LISTED_SETTLEMENT.test(path)) {
    return {
      title: "A settlement · Space of Love",
      description: "A settlement of family domains around a common clearing, listed by its keepers in the shared library of Space of Love on multiplayer.earth.",
      canonical,
      ...card("library", "The shared library."),
    };
  }

  const sharedDesign = path.match(SHARED_DESIGN);
  if (sharedDesign) {
    const d = lookups.sharedDesign?.(sharedDesign[1]);
    // their own words often have no full stop, and the next sentence follows straight on
    const said = d?.about ? atWord(d.about.trim(), 150) : "";
    const stop = /[.?\u2026!]$/.test(said) ? "" : ".";
    return {
      title: `${d?.title ?? "A shared design"} · Space of Love`,
      description: said
        ? `${said}${stop} A land design shared in Space of Love on multiplayer.earth.`
        : "A land design someone chose to share in Space of Love on multiplayer.earth. Look at the map, the plants and the climate, and start your own from it.",
      canonical,
      ...card("library", "The shared library."),
    };
  }

  const blog = path.match(/^\/blog\/([^/]+)$/);
  if (blog) {
    const post = lookups.blogPost?.(blog[1]);
    if (post) {
      return {
        title: longTitle(post.title),
        description: cardDescription(post.excerpt ?? ROUTES["/blog"].description),
        canonical,
        type: "article",
        ...(post.date ? { published: post.date } : {}),
        ...(post.with ? { with: post.with } : {}),
        // its own link-preview picture (1200x630, made from its cover), else the site's
        // (?v=2: two were painted over in December 2026, and chat apps keep an old one for as long as its address stays)
        ...(post.image ? { image: `${SITE}/images/og/blog-${blog[1]}.jpg?v=2`, imageAlt: post.imageAlt ?? post.title } : {}),
      };
    }
    return { ...ROUTES["/blog"], canonical };
  }

  const book = path.match(/^\/book\/([^/]+)$/);
  if (book) {
    const ed = lookups.bookEdition?.(book[1]);
    if (ed) {
      return {
        title: longTitle(`${ed.title}${ed.subtitle ? `, ${ed.subtitle.toLowerCase()}` : ""}`),
        description: cardDescription(ed.description ?? ed.subtitle ?? ROUTES["/book"].description),
        canonical,
        type: "book",
        image: `${SITE}/images/og/book-${book[1]}.jpg`,
        imageAlt: `The cover of ${ed.title}`,
      };
    }
    return { ...ROUTES["/book"], canonical };
  }

  return { title: "Page not found | multiplayer.earth", description: "That page isn't here. The trail is back the other way.", canonical: `${SITE}/`, notFound: true };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Write one page into the built index.html: its head, and (when the server
 * gives them) its words, what it is in schema.org's terms, and its own code. The words go
 * where client/index.html leaves room for them, under the painted first frame.
 */
/** the painting whose colors the first frame shows (client/index.html, ".boot"); the home page and the app's own pages keep the sky */
function firstColors(address: string): string {
  const path = new URL(address).pathname;
  const world = path === "/" ? null : worldFor(path);
  return world ? ` is-${world.painting}` : "";
}

export function injectMeta(html: string, meta: PageMeta, page: { words?: string; jsonLd?: string | null; code?: string[] } = {}): string {
  const t = esc(meta.title);
  const d = esc(meta.description);
  const img = meta.image ?? OG_IMAGE;
  const alt = esc(meta.imageAlt ?? ROUTES["/"].imageAlt ?? "multiplayer.earth");
  const head = [
    `<title>${t}</title>`,
    `<link rel="canonical" href="${meta.canonical}" />`,
    ...(meta.type === "article" && meta.published
      ? [`<meta property="article:published_time" content="${esc(meta.published)}" />`, `<meta property="article:author" content="${SITE}/journey" />`]
      : []),
    ...(page.code ?? []),
    ...(page.jsonLd ? [`<script type="application/ld+json">${page.jsonLd}</script>`] : []),
  ].join("\n    ");
  // every replacement is a function: a "$" in a title or a post is only a dollar sign
  return html
    // whoever wrote the piece: one of the writings is a friend's too
    .replace(/(<meta name="author" content=")[^"]*(")/, (_m, a: string, b: string) => `${a}${esc(meta.with ? `Rye Cordon and ${meta.with}` : "Rye Cordon")}${b}`)
    .replace(/<!--words-->/, () => page.words ?? "")
    // the first frame stands in the colors of the page's own painting, before any of its code is there
    .replace(/<div class="boot"/, () => `<div class="boot${firstColors(meta.canonical)}"`)
    .replace(/(<meta property="og:type" content=")[^"]*(")/, (_m, a, b) => `${a}${meta.type ?? "website"}${b}`)
    .replace(/(<meta property="og:image" content=")[^"]*(")/, (_m, a, b) => `${a}${img}${b}`)
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/, (_m, a, b) => `${a}${img}${b}`)
    .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, (_m, a, b) => `${a}${alt}${b}`)
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace(/(<meta name="description" content=")[^"]*(")/, (_m, a, b) => `${a}${d}${b}`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, (_m, a, b) => `${a}${meta.canonical}${b}`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_m, a, b) => `${a}${t}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (_m, a, b) => `${a}${d}${b}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, (_m, a, b) => `${a}${t}${b}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, (_m, a, b) => `${a}${d}${b}`);
}

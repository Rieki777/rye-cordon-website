/*
 * Per-route title, description and canonical URL. The server writes these
 * into index.html (link-preview scrapers and crawlers never run JS) and the
 * client keeps document.title in step on in-app navigation.
 * Rye's voice. No em-dashes.
 */

export const SITE = "https://multiplayer.earth";

/** Paths the app actually serves. Anything else is a 404 (served in the night style). */
export const KNOWN_ROUTES =
  /^\/(?:space(?:\/library|\/d\/[A-Za-z0-9_-]{12}|\/settlement\/new|\/s(?:\/[A-Za-z0-9_-]{12})?)?|games(?:\/wedding(?:\/sample(?:\/[a-z]+(?:\/[A-Za-z0-9_-]+)?)?)?)?|w(?:\/[A-Za-z0-9_-]+(?:\/[a-z]+(?:\/[A-Za-z0-9_-]+)?)?)?|journey|blog(?:\/[^/]+)?|book(?:\/[^/]+)?|resources|work-with-me|contact|speaking(?:\/one-sheet)?|inbox|reel|roles|sources|anastasia|gift1?)?\/?$/;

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

/** Pages drawn in the night world: home, /games, and the 404. */
export const isNightRoute = (pathname: string) =>
  pathname === "/" ||
  pathname === "/games" ||
  isSpaceHome(pathname) ||
  isLibraryPage(pathname) ||
  isSharedDesignPage(pathname) ||
  LISTED_SETTLEMENT.test(pathname) ||
  isWeddingDoor(pathname) ||
  isWeddingPage(pathname) ||
  pathname === "/contact" ||
  pathname === "/inbox" ||
  pathname === "/reel" ||
  pathname === "/roles" ||
  pathname === "/sources" ||
  pathname === "/anastasia" ||
  pathname === "/gift" ||
  pathname === "/gift1" ||
  pathname === "/work-with-me" ||
  !KNOWN_ROUTES.test(pathname);
export const OG_IMAGE = `${SITE}/images/og-village.jpg?v=2`;

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  image?: string; // a page's own link-preview image (1200x630), else the site cover
  imageAlt?: string;
}

const HOME_DESC =
  "Better & Infinite Games for village economies and the people who co-create them.";

const ROUTES: Record<string, { title: string; description: string; image?: string; imageAlt?: string }> = {
  "/": { title: "Rieki (Rye) Cordon | Game designer for ReGenerative Villages", description: HOME_DESC },
  "/roles": {
    title: "Explore open roles across the games | multiplayer.earth",
    description: "Open roles across every game Rye is building: Amora, the ReGen Ship, ReGen Civics and Village OS. Characters fill roles. Find yours.",
  },
  "/gift": {
    title: "A gift for you | multiplayer.earth",
    description: "Someone made you a gift wheel. One spin. Make it count.",
  },
  "/gift1": {
    title: "A gift for you | multiplayer.earth",
    description: "Someone made you a gift wheel. One spin. Make it count.",
  },
  "/anastasia": {
    title: "Anastasia and the story behind the games | multiplayer.earth",
    description: "How Anastasia's story, from Vladimir Megré's Ringing Cedars books, changed Rye Cordon's life purpose: a civilization organized around love, family and living land.",
  },
  "/sources": {
    title: "Sources | multiplayer.earth",
    description: "Where the numbers on Rye Cordon's site come from: SEEDS, Hypha, Amora, ReGen Civics and the NeighborGood Blueprint.",
  },
  "/reel": {
    title: "Media | multiplayer.earth",
    description: "Every video Rye Cordon publishes and everything he has written, in one scroll.",
  },
  "/games": {
    title: "The games in play | multiplayer.earth",
    description:
      "Amora, the ReGen Ship, ReGen Civics and Village OS: the regenerative village games Rye Cordon is playing right now, how he builds them, and a demo you can play.",
  },
  "/space": {
    title: "Space of Love · multiplayer.earth",
    description:
      "Design the land you will love for life, and marry it. Plan a wedding, marry a land with the person you already love, or design a piece of land on your own. Private by default.",
  },
  "/space/library": {
    title: "The shared library · Space of Love",
    description:
      "Designs people chose to share, plants for every climate, plant guilds, and the wild neighbors who might live beside you. One library, so we can all learn from each other.",
  },
  "/games/wedding": {
    title: "The wedding rite · Space of Love",
    description:
      "Design your land together, tree by tree. Everyone you love brings a piece of it, and at dawn you all plant at once. The wedding rite in Space of Love, drawn from The Ringing Cedars of Russia.",
  },
  "/journey": {
    title: "Rye's story | multiplayer.earth",
    description:
      "From The Heart Collaborative to SEEDS, Hypha, a fatherhood sabbatical, and back to ReGen Civics, Amora and the ReGen Ship. Twelve years of games for Earth.",
  },
  "/blog": {
    title: "Writings | multiplayer.earth",
    description: "Writings from Rye Cordon on village economies, governance that works, regenerative money and health.",
  },
  "/book": {
    title: "The free book | multiplayer.earth",
    description:
      "A Day in the Life of a ReGen NeighborGood: an illustrated day inside a neighborhood designed for life. Free to read.",
  },
  "/resources": {
    title: "Toolkit | multiplayer.earth",
    description: "Tools, playbooks and resources from a decade of building regenerative economies and communities.",
  },
  "/speaking": {
    title: "Book Rye Cordon to speak | multiplayer.earth",
    description: "Book Rye Cordon to speak on infinite games, regenerative economies and governance without hierarchy.",
    image: `${SITE}/images/og-speaking.jpg`,
    imageAlt: "Rye Cordon on stage with a microphone, a slide about meeting human needs behind him",
  },
  "/speaking/one-sheet": {
    title: "Rye Cordon speaker one-sheet | multiplayer.earth",
    description:
      "A printable one-page sheet for organizers: Rye Cordon's photo, short bio, three signature talks and how to book him.",
    image: `${SITE}/images/og-speaking.jpg`,
    imageAlt: "Rye Cordon on stage with a microphone, a slide about meeting human needs behind him",
  },
  "/work-with-me": {
    title: "Play with me | multiplayer.earth",
    description: "Ways to work with Rye Cordon: designing your village's infinite game, its economy and its governance.",
  },
  "/contact": {
    title: "Choose the character you want Rye to be | multiplayer.earth",
    description:
      "Pick the version of Rye you want to co-create with: a storyteller for your stage, your village's game designer, a guide, a crewmate, or someone new.",
  },
  "/inbox": {
    title: "Voice inbox | multiplayer.earth",
    description: "Rye's private voice inbox.",
  },
};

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
  blogPost?: (slug: string) => { title: string; excerpt?: string; image?: string } | undefined;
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
    };
  }

  // lane SETTLE: a listed settlement, by its public id. Its name is its keepers' own, so the head says only what it is.
  if (LISTED_SETTLEMENT.test(path)) {
    return {
      title: "A settlement · Space of Love",
      description: "A settlement of family domains around a common clearing, listed by its keepers in the shared library of Space of Love on multiplayer.earth.",
      canonical,
    };
  }

  const sharedDesign = path.match(SHARED_DESIGN);
  if (sharedDesign) {
    const d = lookups.sharedDesign?.(sharedDesign[1]);
    return {
      title: `${d?.title ?? "A shared design"} · Space of Love`,
      description: d?.about
        ? `${atWord(d.about, 150)} A land design shared in Space of Love on multiplayer.earth.`
        : "A land design someone chose to share in Space of Love on multiplayer.earth. Look at the map, the plants and the climate, and start your own from it.",
      canonical,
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
        // its own link-preview picture (1200x630, made from its cover), else the site's
        ...(post.image ? { image: `${SITE}/images/og/blog-${blog[1]}.jpg`, imageAlt: post.title } : {}),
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
        image: `${SITE}/images/og/book-${book[1]}.jpg`,
        imageAlt: `The cover of ${ed.title}`,
      };
    }
    return { ...ROUTES["/book"], canonical };
  }

  return { title: "Page not found | multiplayer.earth", description: HOME_DESC, canonical: `${SITE}/` };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Rewrite the head of the built index.html for one route. */
export function injectMeta(html: string, meta: PageMeta): string {
  const t = esc(meta.title);
  const d = esc(meta.description);
  // without JavaScript (and for link previews that read the page), every page
  // says what it is, not the home page's introduction
  if (meta.canonical !== `${SITE}/`) {
    const name = esc(meta.title.replace(/\s*[|·]\s*(multiplayer\.earth|Space of Love)\s*$/, ""));
    html = html.replace(
      /(<noscript>\s*<main[^>]*>\s*)<h1>[^<]*<\/h1>\s*<p>[\s\S]*?<\/p>/,
      `$1<h1>${name}</h1>
        <p>${d}</p>
        <p>From <a href="/">multiplayer.earth</a>, Rye Cordon's field journal: Earth is a multiplayer game.</p>`,
    );
  }
  const img = meta.image ?? OG_IMAGE;
  const alt = esc(meta.imageAlt ?? "ReGenerating Earth is a multiplayer game: a village of families picking fruit together, by Rye Cordon");
  return html
    .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${img}$2`)
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${img}$2`)
    .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, `$1${alt}$2`)
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>\n    <link rel="canonical" href="${meta.canonical}" />`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${meta.canonical}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`);
}

/*
 * Per-route title, description and canonical URL. The server writes these
 * into index.html (link-preview scrapers and crawlers never run JS) and the
 * client keeps document.title in step on in-app navigation.
 * Rye's voice. No em-dashes.
 */

export const SITE = "https://multiplayer.earth";

/** Paths the app actually serves. Anything else is a 404 (served in the night style). */
export const KNOWN_ROUTES =
  /^\/(?:games|journey|blog(?:\/[^/]+)?|book(?:\/[^/]+)?|resources|work-with-me|contact|speaking|inbox|reel|roles)?\/?$/;

/** Pages drawn in the night world: home, /games, and the 404. */
export const isNightRoute = (pathname: string) =>
  pathname === "/" ||
  pathname === "/games" ||
  pathname === "/contact" ||
  pathname === "/inbox" ||
  pathname === "/reel" ||
  pathname === "/roles" ||
  pathname === "/work-with-me" ||
  !KNOWN_ROUTES.test(pathname);
export const OG_IMAGE = `${SITE}/images/og-cover.jpg`;

export interface PageMeta {
  title: string;
  description: string;
  canonical: string;
}

const HOME_DESC =
  "The home of Rye (Rieki) Cordon. Infinite games and serious games: economic, governance and financial games for regenerative villages like Amora and the ReGen Ship, woven on living knowledge bases.";

const ROUTES: Record<string, { title: string; description: string }> = {
  "/": { title: "multiplayer.earth | Earth is a multiplayer game", description: HOME_DESC },
  "/roles": {
    title: "Explore open roles across the games | multiplayer.earth",
    description: "Open roles across every game Rye is building: Amora, the ReGen Ship, ReGen Civics and Village OS. Characters fill roles. Find yours.",
  },
  "/reel": {
    title: "Videos and writings | multiplayer.earth",
    description: "Every video Rye Cordon publishes and everything he has written, in one scroll.",
  },
  "/games": {
    title: "The games in play | multiplayer.earth",
    description:
      "Amora, the ReGen Ship, ReGen Civics and Village OS: the regenerative village games Rye Cordon is playing right now, how he builds them, and a demo you can play.",
  },
  "/journey": {
    title: "Rye's story | multiplayer.earth",
    description:
      "From The Heart Collaborative to SEEDS, Hypha, a fatherhood sabbatical, and back to ReGen Civics, Amora and the ReGen Ship. Twelve years of games for Earth.",
  },
  "/blog": {
    title: "Writings | multiplayer.earth",
    description: "Field notes from Rye Cordon on village economies, governance that works, regenerative money and health.",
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
    title: "Speaking | multiplayer.earth",
    description: "Book Rye Cordon to speak on infinite games, regenerative economies and governance without hierarchy.",
  },
  "/work-with-me": {
    title: "Play with me | multiplayer.earth",
    description: "Ways to work with Rye Cordon: designing your village's infinite game, its economy and its governance.",
  },
  "/contact": {
    title: "Choose the character you want Rye to be | multiplayer.earth",
    description:
      "Pick the version of Rye you want to co-create with: a storyteller on your stage, your village's game designer, a guide for a full life reset, a crewmate at Amora or on the ReGen Ship, or something new.",
  },
  "/inbox": {
    title: "Voice inbox | multiplayer.earth",
    description: "Rye's private voice inbox.",
  },
};

export interface MetaLookups {
  blogPost?: (slug: string) => { title: string; excerpt?: string } | undefined;
  bookEdition?: (slug: string) => { title: string; subtitle?: string } | undefined;
}

export function metaFor(pathname: string, lookups: MetaLookups = {}): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const canonical = `${SITE}${path === "/" ? "/" : path}`;

  const exact = ROUTES[path];
  if (exact) return { ...exact, canonical };

  const blog = path.match(/^\/blog\/([^/]+)$/);
  if (blog) {
    const post = lookups.blogPost?.(blog[1]);
    if (post) {
      return {
        title: `${post.title} | multiplayer.earth`,
        description: post.excerpt ?? ROUTES["/blog"].description,
        canonical,
      };
    }
    return { ...ROUTES["/blog"], canonical };
  }

  const book = path.match(/^\/book\/([^/]+)$/);
  if (book) {
    const ed = lookups.bookEdition?.(book[1]);
    if (ed) {
      return {
        title: `${ed.title} | multiplayer.earth`,
        description: ed.subtitle ?? ROUTES["/book"].description,
        canonical,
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
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>\n    <link rel="canonical" href="${meta.canonical}" />`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${meta.canonical}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`);
}

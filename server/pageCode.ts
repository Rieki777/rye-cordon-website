/*
 * Which built files a page needs, so its HTML can name them. Without this the
 * browser learns of a page's code only after the main script has run, one
 * round trip later, and of its styles later still. The build writes the list
 * (dist/public/.vite/manifest.json); this reads it for one address.
 */

/** one entry of Vite's manifest */
export interface BuiltFile {
  file: string;
  isEntry?: boolean;
  imports?: string[];
  css?: string[];
}
export type Manifest = Record<string, BuiltFile>;

/** the page file behind each address, as client/src/routes.tsx has it (server/pageCode.test.ts keeps the two in step) */
export const PAGE_FILES: Array<[string, string]> = [
  ["/", "Home"],
  ["/games", "Games"],
  ["/space", "wedding/Space"],
  ["/space/library", "wedding/Library"],
  ["/space/d/:id", "wedding/SharedDesign"],
  ["/space/settlement/new", "wedding/SettlementNew"],
  ["/space/s", "wedding/Settlement"],
  ["/space/s/:id", "wedding/SettlementPublic"],
  ["/games/wedding", "wedding/Door"],
  ["/games/wedding/sample/:stage?/:id?", "wedding/Sample"],
  ["/w", "wedding/Enter"],
  ["/w/new", "wedding/New"],
  ["/w/:sid/:stage?/:id?", "wedding/Wedding"],
  ["/journey", "Journey"],
  ["/blog", "Blog"],
  ["/blog/:slug", "BlogPost"],
  ["/book", "Book"],
  ["/book/:slug", "BookReader"],
  ["/resources", "Resources"],
  ["/couples", "Couples"],
  ["/work-with-me", "WorkWithMe"],
  ["/contact", "Quest"],
  ["/inbox", "Inbox"],
  ["/letters", "Letters"],
  ["/speaking", "Speaking"],
  ["/speaking/one-sheet", "OneSheet"],
  ["/reel", "Reel"],
  ["/roles", "Roles"],
  ["/sources", "Sources"],
  ["/anastasia", "Anastasia"],
  ["/gift", "Gift"],
  ["/gift1", "Gift"],
];

/**
 * The picture that fills a page's first screen, asked for together with its
 * code: a browser would otherwise learn of it only once the page is drawn.
 * Each is the page's own srcSet and sizes (server/pageCode.test.ts compares).
 */
export const LEADS: Record<string, { srcset: string; sizes: string }> = {
  "/speaking": {
    srcset: "/images/rye-speaking-sm.webp 720w, /images/rye-speaking-1080.webp 1080w, /images/rye-speaking.webp 1440w",
    sizes: "(min-width: 960px) 480px, 92vw",
  },
  "/roles": {
    srcset: "/images/games/amora-ridge-sm.webp 480w, /images/games/amora-ridge.webp 800w",
    sizes: "(min-width: 960px) 660px, 94vw",
  },
};

const pattern = (path: string) => new RegExp(`^${path.replace(/\/:\w+\?/g, "(?:/[^/]+)?").replace(/:\w+/g, "[^/]+")}/?$`);
const TABLE = PAGE_FILES.map(([path, file]) => ({ re: pattern(path), file: `src/pages/${file}.tsx` }));

/**
 * The head links for one address: its script and what that script imports
 * (fetched, not run), and its styles. Nothing the main bundle already brings.
 */
export function pageCodeLinks(pathname: string, manifest: Manifest | null): string[] {
  if (!manifest) return [];
  const key = TABLE.find((p) => p.re.test(pathname))?.file ?? "src/pages/NotFound.tsx";
  const reach = (from: string, seen = new Set<string>()): Set<string> => {
    const at = manifest[from];
    if (!at || seen.has(from)) return seen;
    seen.add(from);
    at.imports?.forEach((i) => reach(i, seen));
    return seen;
  };
  if (!manifest[key]) return [];
  const main = Object.keys(manifest).filter((k) => manifest[k].isEntry);
  const have = new Set(main.flatMap((k) => Array.from(reach(k))));
  const files = Array.from(reach(key)).filter((k) => !have.has(k));
  const css = Array.from(new Set(files.flatMap((k) => manifest[k].css ?? [])));
  const lead = LEADS[pathname.replace(/\/+$/, "")];
  return [
    ...(lead ? [`<link rel="preload" as="image" fetchpriority="high" imagesrcset="${lead.srcset}" imagesizes="${lead.sizes}" />`] : []),
    ...css.map((f) => `<link rel="preload" as="style" crossorigin href="/${f}" />`),
    ...files.map((k) => `<link rel="modulepreload" crossorigin href="/${manifest[k].file}" />`),
  ];
}

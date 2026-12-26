/*
 * Every page's code, by address. One table, read three times: by the router
 * (App), by the page you arrive on (its code starts downloading alongside the
 * app, so the painted first frame hands straight over to it), and by the links
 * you're about to press (their page starts downloading when a finger or a
 * pointer reaches them, so the turn feels instant).
 * The order matters: the router takes the first address that fits.
 */

import { lazy, type ComponentType } from "react";
import { askOnce } from "./lib/chunkReload";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Load = () => Promise<{ default: ComponentType<any> }>;
type Entry = { path: string; load: Load; Page: ComponentType<any>; ready?: ComponentType<any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
const page = (path: string, bring: Load): Entry => {
  const load = askOnce(bring);
  return { path, load, Page: lazy(load) };
};

const gift: Load = () => import("./pages/Gift");
const lost: Load = () => import("./pages/NotFound");

export const PAGES = [
  page("/", () => import("./pages/Home")),
  page("/games", () => import("./pages/Games")),
  // Space of Love, the app: its home, the shared library, settlements of many
  // domains, the wedding rite's public door, a sample wedding, and private ones under /w
  page("/space", () => import("./pages/wedding/Space")),
  page("/space/library", () => import("./pages/wedding/Library")),
  page("/space/d/:id", () => import("./pages/wedding/SharedDesign")),
  page("/space/settlement/new", () => import("./pages/wedding/SettlementNew")),
  page("/space/s", () => import("./pages/wedding/Settlement")),
  page("/space/s/:id", () => import("./pages/wedding/SettlementPublic")),
  page("/games/wedding", () => import("./pages/wedding/Door")),
  page("/games/wedding/sample/:stage?/:id?", () => import("./pages/wedding/Sample")),
  page("/w", () => import("./pages/wedding/Enter")),
  page("/w/new", () => import("./pages/wedding/New")),
  page("/w/:sid/:stage?/:id?", () => import("./pages/wedding/Wedding")),
  page("/journey", () => import("./pages/Journey")),
  page("/blog", () => import("./pages/Blog")),
  page("/blog/:slug", () => import("./pages/BlogPost")),
  page("/book", () => import("./pages/Book")),
  page("/book/:slug", () => import("./pages/BookReader")),
  page("/resources", () => import("./pages/Resources")),
  page("/couples", () => import("./pages/Couples")),
  page("/work-with-me", () => import("./pages/WorkWithMe")),
  page("/contact", () => import("./pages/Quest")),
  page("/inbox", () => import("./pages/Inbox")),
  page("/letters", () => import("./pages/Letters")),
  page("/speaking", () => import("./pages/Speaking")),
  page("/speaking/one-sheet", () => import("./pages/OneSheet")),
  page("/reel", () => import("./pages/Reel")),
  page("/roles", () => import("./pages/Roles")),
  page("/sources", () => import("./pages/Sources")),
  page("/anastasia", () => import("./pages/Anastasia")),
  page("/gift", gift),
  page("/gift1", gift),
];

export const NOT_FOUND = page("", lost);

/** "/w/:sid/:stage?" as a pattern that matches a whole address */
const pattern = (path: string) =>
  new RegExp(`^${path.replace(/\/:\w+\?/g, "(?:/[^/]+)?").replace(/:\w+/g, "[^/]+")}/?$`);
const TABLE = PAGES.map((p) => ({ re: pattern(p.path), entry: p }));

/** Get a page's code, and keep the page itself at hand so it can be drawn in one go. True once it is here. Safe to call as often as you like: it is asked for once. */
export async function openPage(pathname: string): Promise<boolean> {
  const entry = TABLE.find((p) => p.re.test(pathname))?.entry ?? NOT_FOUND;
  try {
    entry.ready ??= (await entry.load()).default;
    return true;
  } catch {
    return false; // the router asks again when it gets there, and says so if it still can't
  }
}
export const warmPage = (pathname: string) => void openPage(pathname);

/*
 * Every page with a scroll painting is its own garden: what you plant and
 * build on Roles stays on Roles. The field guide adds them all up as one
 * forest, so the 27 plants and the 7 airships are found once, anywhere.
 * The server keeps a sample of other travelers' plantings per garden, so it
 * only accepts these names.
 */

export const GARDENS = [
  "home", "games", "work-with-me", "contact", "roles", "sources", "anastasia", "reel", "inbox", "lost",
  "journey", "speaking", "blog", "book", "resources", "couples",
] as const;
export type GardenId = (typeof GARDENS)[number];

/** the garden for a path: its first segment, or "lost" for a page off the map */
export function gardenFor(path: string): GardenId {
  const seg = (path.split(/[?#]/)[0].split("/")[1] || "home").toLowerCase();
  return (GARDENS as readonly string[]).includes(seg) ? (seg as GardenId) : "lost";
}

/*
 * Which painting stands behind which page. One painting stays mounted behind
 * the whole site (components/PaintedWorld.tsx), so moving between pages glides
 * through the same world. Neighbours in the site bar never share a painting.
 * coastal: the bay and the waterfall. golden: the hills and the orchard.
 * cascadia: the mountain, the lake and the pines.
 */

export type PaintingId = "golden" | "coastal" | "cascadia";
export interface World {
  painting: PaintingId;
  /** open land to plant, build and grow mycelium on */
  ground: boolean;
}

const PAINTINGS: Record<string, PaintingId> = {
  "": "coastal",
  games: "golden",
  journey: "cascadia",
  reel: "golden",
  blog: "coastal",
  book: "coastal",
  speaking: "cascadia",
  "work-with-me": "golden",
  roles: "coastal",
  contact: "cascadia",
  resources: "cascadia",
  sources: "golden",
  anastasia: "cascadia",
};

/** the world behind an address, or null for a page with a ground of its own (the Space of Love app, the printed sheet) */
export function worldFor(pathname: string): World | null {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (/^\/(?:w|space|games\/wedding)(?:\/|$)/.test(path) || path === "/speaking/one-sheet") return null;
  const first = path.split("/")[1] ?? "";
  // the gift wheels want your whole attention: the painting is there, the garden rests
  if (first === "gift" || first === "gift1") return { painting: "golden", ground: false };
  return { painting: PAINTINGS[first] ?? "golden", ground: true };
}

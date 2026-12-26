/*
 * One list for the Media page (and for home's shelf): his films, the course,
 * and the writings on this site, newest first. The films known today are
 * written down (films.ts), so they are on the page at once and stay there when
 * YouTube can't be reached. /api/reel then slips in anything newer, and
 * whatever the Studio publishes.
 */

import { useEffect, useState } from "react";
import { blogIndex, sourceName } from "@/data/blogIndex";
import { films, newestFirst, takenDown, tidy, type ReelEntry } from "./films";

export { bigStill, PINNED, type ReelEntry } from "./films";

/* ---------- the writings ---------- */

const writings: ReelEntry[] = blogIndex.map((p) => ({
  id: `w:${p.slug}`,
  kind: "writing",
  title: p.title,
  caption: p.with ? `Written with ${p.with}. ${p.excerpt}` : p.excerpt,
  url: `/blog/${p.slug}`,
  thumbnail: p.image,
  lane: p.source === "here" ? undefined : `First on ${sourceName[p.source]}`,
  platform: p.source,
  publishedAt: new Date(p.date).toISOString(),
  minutes: p.minutes,
}));

/** everything the site itself knows, before the server has said a word */
const local = [...films, ...writings].sort(newestFirst);

/** the server's list over the site's own: a film in both is one piece, with the server's counts */
function together(fromServer: ReelEntry[]): ReelEntry[] {
  const good = fromServer.filter((i) => i && [i.id, i.title, i.url, i.publishedAt].every((v) => typeof v === "string")).map(tidy);
  const seen = new Set(good.map((i) => i.youtubeId).filter(Boolean));
  const down = takenDown(good);
  return [...good, ...local.filter((l) => !down.has(l.id) && (!l.youtubeId || !seen.has(l.youtubeId)))].sort(newestFirst);
}

/* ---------- the list ---------- */

let cache: ReelEntry[] | null = null;
let asking: Promise<ReelEntry[]> | null = null;

/** how long the page waits for news before it settles for what it has */
const PATIENCE = 8000;

/** Asks once for everyone. An answer that failed or came back empty (YouTube on a bad day) is not kept, so the next page that wants the list asks again. */
function ask(): Promise<ReelEntry[]> {
  if (asking) return asking;
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), PATIENCE);
  asking = fetch("/api/reel", { signal: stop.signal })
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const said = ((await r.json()) as { items?: ReelEntry[] } | null)?.items;
      const items = Array.isArray(said) ? said : [];
      const all = together(items);
      if (items.length) cache = all;
      else asking = null;
      return all;
    })
    .catch((e) => {
      asking = null;
      throw e;
    })
    .finally(() => window.clearTimeout(timer));
  return asking;
}

/** `loading` until the server has answered (or can't): `items` is worth showing from the first moment. */
export function useReel() {
  const [items, setItems] = useState<ReelEntry[]>(cache ?? local);
  const [loading, setLoading] = useState(!cache);
  useEffect(() => {
    if (!loading) return;
    let alive = true;
    ask().then(
      (all) => {
        if (!alive) return;
        setItems(all);
        setLoading(false);
      },
      () => alive && setLoading(false),
    );
    return () => {
      alive = false;
    };
  }, [loading]);
  return { items, loading };
}

/* ---------- small helpers ---------- */

/** a small thumbnail for strips and lists */
export const smallThumb = (t?: string) =>
  t &&
  t
    .replace("hqdefault", "mqdefault")
    .replace(/-960\.webp$/, "-480.webp")
    .replace(/^(\/images\/book\/.+?)(-w\d+)?\.webp$/, "$1-w640.webp");

export const isVideo = (e: ReelEntry) => e.kind === "video" || e.kind === "short" || !!e.videoUrl || !!e.youtubeId;

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return DATE.format(d);
}

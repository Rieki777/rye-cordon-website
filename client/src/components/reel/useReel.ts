/*
 * One list for the reel: videos from /api/reel (YouTube feeds plus whatever
 * the Studio publishes) and the writings already on this site, newest first.
 */

import { useEffect, useState } from "react";
import { blogPosts, getReadingTime } from "@/data/blogPosts";
import { COURSE, ytThumb } from "@/data/course";

export type ReelEntry = {
  id: string;
  kind: "video" | "short" | "post" | "writing";
  title: string;
  caption?: string;
  url: string;
  youtubeId?: string;
  videoUrl?: string;
  thumbnail?: string;
  lane?: string;
  platform?: string;
  publishedAt: string;
  minutes?: number;
  views?: number;
  likes?: number;
};

const writings: ReelEntry[] = blogPosts.map((p) => ({
  id: `w:${p.slug}`,
  kind: "writing",
  title: p.title,
  caption: p.excerpt,
  url: `/blog/${p.slug}`,
  thumbnail: p.image,
  lane: p.source === "linkedin" ? "LinkedIn" : "Writings",
  platform: p.source,
  publishedAt: new Date(p.date).toISOString(),
  minutes: getReadingTime(p.content),
}));

/* the DAO course lives on DAO Universe's channel, so the YouTube feed never brings it */
const course: ReelEntry[] = COURSE.map((c) => ({
  id: `yt:${c.youtubeId}`,
  kind: "video",
  title: c.title,
  caption: `${c.part}, from my intro course on DAO design and tokenomics with DAO Universe.`,
  url: `https://www.youtube.com/watch?v=${c.youtubeId}`,
  youtubeId: c.youtubeId,
  thumbnail: ytThumb(c.youtubeId),
  lane: "DAO course",
  platform: "youtube",
  publishedAt: c.publishedAt,
  minutes: c.minutes,
}));

/** everything the site itself adds to the reel: the course and the writings, newest first */
const local = [...course, ...writings].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

/* The reel opens on a stage talk. Swap this when there's a newer stage film. */
export const PINNED: ReelEntry = {
  id: "yt:XkWgO7bLJxA",
  kind: "video",
  title: "Co-Creating a Global Renaissance",
  caption: "A talk from the stage.",
  url: "https://www.youtube.com/watch?v=XkWgO7bLJxA",
  youtubeId: "XkWgO7bLJxA",
  thumbnail: "https://i.ytimg.com/vi/XkWgO7bLJxA/hqdefault.jpg",
  lane: "On stage",
  platform: "youtube",
  publishedAt: "2020-01-26T12:40:48.000Z",
};

let cache: ReelEntry[] | null = null;

export function useReel() {
  const [items, setItems] = useState<ReelEntry[]>(cache ?? local);
  const [loading, setLoading] = useState(!cache);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    fetch("/api/reel")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .catch(() => ({ items: [] }))
      .then((d: { items: ReelEntry[] }) => {
        if (!alive) return;
        const fromServer = d.items ?? [];
        const seen = new Set(fromServer.map((i) => i.youtubeId).filter(Boolean));
        const all = [...fromServer, ...local.filter((l) => !l.youtubeId || !seen.has(l.youtubeId))].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
        cache = all;
        setItems(all);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  return { items, loading };
}

/** full-size local images that have a small copy beside them (1100w instead of 2816w) */
const SMALL: Record<string, string> = {
  "/images/book/ch6-assembly-decision.webp": "/images/book/ch6-assembly-decision-sm.webp",
};

/** a small thumbnail for strips and lists */
export const smallThumb = (t?: string) =>
  t && (SMALL[t] ?? t.replace("hqdefault", "mqdefault").replace(/-960\.webp$/, "-480.webp"));

export const isVideo = (e: ReelEntry) => e.kind === "video" || e.kind === "short" || !!e.videoUrl || !!e.youtubeId;

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return DATE.format(d);
}

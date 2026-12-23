/*
 * One list for the Media page (and for home's shelf): his films, the course,
 * and the writings on this site, newest first. The films known today are
 * written down here, so they are on the page at once and stay there when
 * YouTube's own feed (its 15 newest) has moved on, or can't be reached.
 * /api/reel then slips in anything newer, and whatever the Studio publishes.
 */

import { useEffect, useState } from "react";
import { blogIndex, sourceName } from "@/data/blogIndex";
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

/* ---------- the films ---------- */

/** the largest still YouTube keeps of a film, when it isn't the full-size one */
type Still = "sd" | "hq";
type Film = [id: string, title: string, publishedAt: string, minutes: number, lane: string, caption?: string, still?: Still];

const OPEN_CALL = "An open call for anyone working on regenerative land, or curious about it.";

/*
 * YouTube keeps his titles as they were posted, some of them shouting and some
 * wearing codes. These are the same films under quieter names, with a line
 * from each one's own description. A new film needs no row here: see tidy().
 */
const FILMS: Film[] = [
  ["O3JGsglDcUg", "Open session, November 5", "2026-11-05T07:10:55.000Z", 41, "ReGen Civics", OPEN_CALL],
  ["IiGZBOB8QlM", "ReGen Civics, episode 5: Launching your village", "2026-10-29T05:49:13.000Z", 32, "ReGen Civics"],
  ["hfvJ3bQrrjY", "Open session, October 22", "2026-10-22T06:49:15.000Z", 93, "ReGen Civics", OPEN_CALL],
  ["a8Fl41t8w1c", "New here? Start with this one", "2026-10-12T07:21:32.000Z", 21, "SEEDS", "A quick overview of what's happening here, and where and how to get involved."],
  ["-y4dZd8nPAo", "Helping humans birth healthy organizations", "2026-10-12T06:53:26.000Z", 35, "ReGen Civics", "A podcast from one of our open sessions."],
  ["23cRivDtorQ", "Journey to ReGenerative Civilization: the incubator, live", "2026-10-08T07:04:20.000Z", 99, "SEEDS", "The whole live session, with more of the background explained."],
  ["JS8YoJE1PUI", "Journey to ReGenerative Civilization: the incubator, edited", "2026-10-07T20:29:28.000Z", 72, "SEEDS", "Helping land projects create free and open-source Games for coordinating their village, economy, project and more."],
  ["0BglGyCaR0E", "SEEDS Equinox Gathering: bioregional tools for a regenerative world", "2026-09-25T17:06:57.000Z", 95, "SEEDS", "Seasonal Sessions for the ReGenerative Renaissance."],
  ["kZ31qI633qQ", "Open session, September 11", "2026-09-11T07:15:28.000Z", 64, "ReGen Civics", OPEN_CALL],
  ["zfzXz1Gokvc", "SEEDS Solstice Celebration 2025", "2025-12-29T13:00:30.000Z", 148, "SEEDS", "SEEDS is an Infinite Game to co-create a growing diversity of ReGenerative Realities."],
  ["U5ZTTy0SCaA", "Intro: ReGen Civics quests and games", "2025-03-29T13:24:11.000Z", 6, "ReGen Civics", "How can we go about playfully healing ourselves, our communities, our bioregions and our Earth?", "sd"],
  ["FMcxxaX61xA", "Many ways to play the Infinite Game", "2025-03-23T05:49:57.000Z", 155, "SEEDS", "From joining a regenerative village to supporting global coordination, there are many ways to get involved."],
  ["A4wkSnXnNdU", "How to do a DHO or DAO: a guide for new paradigm organizations", "2021-12-14T18:54:42.000Z", 79, "SEEDS", "Thinking of starting a DAO? Organizing in a different way?", "sd"],
  ["WXWBSffxT88", "What is SEEDS?", "2021-06-07T11:51:34.000Z", 2, "SEEDS", "A movement for movements, in two minutes."],
  ["rJolxcG7lj4", "Regenerative villages: Journey to Regenerative Civilizations, episode 11", "2021-01-05T15:17:54.000Z", 39, "SEEDS", "For any group of people wanting to create an ecovillage or an intentional community.", "sd"],
  ["3MounsvZFPk", "Global Green New Deal", "2020-04-27T17:03:46.000Z", 25, "SEEDS", "It's time to do what our governments have failed to do. Heal our planet."],
  ["QoPxiz0iq50", "What if we owned our financial system directly?", "2020-04-18T14:59:32.000Z", 4, "SEEDS", "Growing a cooperative, regenerative and global financial system."],
  ["ybuzVmtQ4Rw", "Enter the Regenerative Renaissance", "2020-03-30T13:27:05.000Z", 71, "SEEDS", "Humanity is presented with an incredible opportunity to transform the foundations of our civilizations.", "sd"],
  ["2I5GCXk5igY", "SEEDS: a new currency rewarding good deeds", "2020-02-20T13:43:56.000Z", 3, "SEEDS", undefined, "hq"],
];

const films: ReelEntry[] = FILMS.map(([youtubeId, title, publishedAt, minutes, lane, caption]) => ({
  id: `yt:${youtubeId}`,
  kind: "video",
  title,
  caption,
  url: `https://www.youtube.com/watch?v=${youtubeId}`,
  youtubeId,
  thumbnail: ytThumb(youtubeId),
  lane,
  platform: "YouTube",
  publishedAt,
  minutes,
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
  platform: "YouTube",
  publishedAt: c.publishedAt,
  minutes: c.minutes,
}));

/* Media opens on a stage talk. Swap this when there's a newer stage film. */
export const PINNED: ReelEntry = {
  id: "yt:XkWgO7bLJxA",
  kind: "video",
  title: "Co-Creating a Global Renaissance",
  caption: "My talk at The Conscious Society in Ubud, Bali. A good place to start.",
  url: "https://www.youtube.com/watch?v=XkWgO7bLJxA",
  youtubeId: "XkWgO7bLJxA",
  thumbnail: ytThumb("XkWgO7bLJxA"),
  lane: "On stage",
  platform: "YouTube",
  publishedAt: "2020-01-26T12:40:48.000Z",
  minutes: 15,
};

/* ---------- the writings ---------- */

const writings: ReelEntry[] = blogIndex.map((p) => ({
  id: `w:${p.slug}`,
  kind: "writing",
  title: p.title,
  caption: p.excerpt,
  url: `/blog/${p.slug}`,
  thumbnail: p.image,
  lane: p.source === "here" ? undefined : `First on ${sourceName[p.source]}`,
  platform: p.source,
  publishedAt: new Date(p.date).toISOString(),
  minutes: p.minutes,
}));

const newestFirst = (a: ReelEntry, b: ReelEntry) => b.publishedAt.localeCompare(a.publishedAt);

/** everything the site itself knows, before the server has said a word */
const local = [...films, ...course, ...writings].sort(newestFirst);

/* ---------- a new film, straight from YouTube ---------- */

const NAMES = ["SEEDS", "DAO", "DAOs", "DHO", "ReGen", "Infinite Game", "Hypha", "Amora", "Earth", "Village OS", "NeighborGood"];

/** mostly capitals: a title or a line that shouts */
function shouts(s: string) {
  const letters = s.replace(/[^\p{L}]/gu, "");
  return letters.length > 10 && letters.replace(/[^\p{Lu}]/gu, "").length / letters.length > 0.7;
}

function quiet(s: string) {
  let out = s.toLowerCase().replace(/\bi\b/g, "I").replace(/(^|[.?!:]\s+)(\p{Ll})/gu, (_, gap: string, c: string) => gap + c.toUpperCase());
  for (const n of NAMES) out = out.replace(new RegExp(`\\b${n}\\b`, "gi"), n);
  return out;
}

const LONG_DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** A title as you'd say it: no episode code, no timestamp, no shouting. */
function plainTitle(raw: string, publishedAt: string): string {
  const day = new Date(publishedAt);
  if (/^\s*ReGen Civics:?\s*Open Session\s*$/i.test(raw) && !Number.isNaN(day.getTime())) return `Open session, ${LONG_DAY.format(day)}`;
  const t = raw
    .replace(/^\s*S\d+\s?E\d+(\s+(LIVE|EDIT))?\s*[-:|]\s*/i, "")
    .replace(/^\s*(PODCAST|LIVE|NEW)\s*[-:|]\s*/i, "")
    .replace(/^\s*[([]?\d{1,2}:\d{2}(:\d{2})?[)\]]?\s+/, "")
    .replace(/^ReGen Civics: Episode (\d+)/i, "ReGen Civics, episode $1")
    .replace(/\s+-\s+/g, ": ")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s:|]+$/, "")
    .trim();
  if (!t) return raw;
  return shouts(t) ? quiet(t) : t;
}

/** A description's first line, if it reads like one: never a timestamp, a label or a shout. */
function plainCaption(raw?: string): string | undefined {
  const t = raw?.trim();
  if (!t || /^[([]?\d{1,2}:\d{2}/.test(t) || shouts(t)) return undefined;
  return t.replace(/!+$/, ".").replace(/!+(?=\s)/g, ".");
}

const known = new Map([...films, ...course].map((f) => [f.youtubeId, f]));

/** What the feed says about a film, in this site's words. The Studio's own pieces arrive already written for here. */
function tidy(it: ReelEntry): ReelEntry {
  if (!it.id.startsWith("yt:")) return it;
  const k = known.get(it.youtubeId);
  if (k) return { ...it, title: k.title, caption: k.caption, lane: k.lane, minutes: k.minutes };
  return { ...it, title: plainTitle(it.title, it.publishedAt), caption: plainCaption(it.caption), lane: /^SEEDS\b/.test(it.lane ?? "") ? "SEEDS" : it.lane };
}

/** the server's list over the site's own: a film in both is one piece, with the server's counts */
function together(fromServer: ReelEntry[]): ReelEntry[] {
  const good = fromServer.filter((i) => i && typeof i.id === "string" && typeof i.title === "string" && typeof i.publishedAt === "string").map(tidy);
  const seen = new Set(good.map((i) => i.youtubeId).filter(Boolean));
  return [...good, ...local.filter((l) => !l.youtubeId || !seen.has(l.youtubeId))].sort(newestFirst);
}

/* ---------- the list ---------- */

let cache: ReelEntry[] | null = null;
let asking: Promise<ReelEntry[]> | null = null;

/** Asks once for everyone. A failed answer is forgotten, so the next page that wants the list tries again. */
function ask(): Promise<ReelEntry[]> {
  asking ??= fetch("/api/reel", { signal: AbortSignal.timeout?.(8000) })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<{ items?: ReelEntry[] }>;
    })
    .then((d) => (cache = together(Array.isArray(d.items) ? d.items : [])))
    .catch((e) => {
      asking = null;
      throw e;
    });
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

const STILL = new Map(FILMS.flatMap(([id, , , , , , still]) => (still ? [[id, still] as const] : [])));

/** the still to put on a film's screen: the full 16:9 picture on a wide one, if YouTube has it */
export function bigStill(e: ReelEntry, wide: boolean): string | undefined {
  if (!e.youtubeId) return e.thumbnail;
  const most = STILL.get(e.youtubeId);
  if (most === "hq") return ytThumb(e.youtubeId);
  return wide && !most ? ytThumb(e.youtubeId, "maxresdefault") : `https://i.ytimg.com/vi/${e.youtubeId}/sddefault.jpg`;
}

export const isVideo = (e: ReelEntry) => e.kind === "video" || e.kind === "short" || !!e.videoUrl || !!e.youtubeId;

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return DATE.format(d);
}

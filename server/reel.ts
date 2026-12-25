/**
 * The reel: every video and piece Rye publishes, newest first, for the
 * Media page and the home page's shelf.
 *
 * Sources
 * - YouTube: public channel RSS feeds (no key, no login). Channels come from
 *   REEL_YOUTUBE_CHANNELS (comma-separated channel ids), defaulting to the
 *   SEEDS channel, which also carries the ReGen Civics sessions. A feed names
 *   only the 15 newest films, so each channel's list is kept in R2 at
 *   reel/youtube/<channel>.json: an older film stays, and a server that has
 *   just started has a list to show whatever YouTube does. A film taken down or
 *   hidden on YouTube leaves the page by itself while it is among those 15. To
 *   take an older one off, take it out of that file, and its row (if it has one)
 *   out of client/src/components/reel/films.ts.
 * - The Studio: when it publishes anything, it POSTs the item to
 *   /api/reel/publish with `Authorization: Bearer $REEL_PUBLISH_TOKEN`.
 *   Items are kept privately in R2 at reel/items.json (newest 500).
 *   See docs/REEL-PUBLISH.md for the contract.
 * His writings (the ones first posted on LinkedIn too) are the site's own, and
 * so are the films known when the site was built: the page has those without
 * asking here, so an answer that is late or short takes nothing off it.
 */

import type { Express, Request, Response } from "express";
import { timingSafeEqual } from "crypto";
import { TOP } from "../client/src/data/highlights";
import { remember, within, type Remembered } from "./reelRemember";
import { readSaved } from "./savedState";
import { bucket, getText, put } from "./voiceQuest";

export type ReelItem = {
  id: string;
  kind: "video" | "short" | "post";
  title: string;
  caption?: string;
  url: string; // where the piece lives (YouTube, Instagram, LinkedIn...)
  youtubeId?: string;
  videoUrl?: string; // a direct mp4/webm the feed can play inline
  thumbnail?: string;
  lane?: string; // e.g. "ReGen Civics", "SEEDS", "Divine Union"
  platform?: string;
  publishedAt: string; // ISO
  views?: number;
  likes?: number;
};

const DEFAULT_CHANNELS = ["UCzuomEZ3aNbr2LEreGlvWGQ"]; // SEEDS: Regenerative Economies
const STUDIO = "reel/items.json";
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&(?:#39|apos);/g, "'")
    .replace(/&amp;/g, "&");

/** A line all in capitals is a label or a shout, never a sentence. */
const shouted = (l: string) => /\p{Lu}/u.test(l) && !/\p{Ll}/u.test(l);

/** The first description line that reads like a sentence: not a label, a shout, a link or a timestamp. Exported for tests. */
export function pickCaption(desc: string) {
  const lines = desc
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const good = lines.find(
    // a timestamp can come in brackets, in bold or behind a bullet: "(00:00) ...", "- **00:00 - ..."
    (l) => l.length >= 20 && !/:\s*$/.test(l) && !/^https?:\/\//i.test(l) && !/^[^\p{L}\p{N}]*\d{1,2}:\d{2}/u.test(l) && !l.startsWith("#") && !shouted(l),
  );
  if (!good || good.length <= 220) return good;
  const cut = good.slice(0, 220);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 160)).replace(/[\s,;:.]+$/, "")}...`;
}

/** Parse a YouTube channel Atom feed. Exported for tests. */
export function parseYouTubeFeed(xml: string, lane?: string): ReelItem[] {
  const author = decode(/<author>\s*<name>([^<]*)<\/name>/.exec(xml)?.[1] ?? "");
  const out: ReelItem[] = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const e = m[1];
    const id = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(e)?.[1];
    if (!id) continue;
    const title = decode(/<title>([^<]*)<\/title>/.exec(e)?.[1] ?? "");
    const link = /<link rel="alternate" href="([^"]+)"/.exec(e)?.[1] ?? `https://www.youtube.com/watch?v=${id}`;
    const published = Date.parse(/<published>([^<]+)<\/published>/.exec(e)?.[1] ?? "");
    // a film without a day can't be put in order: leave out that one, never the whole feed
    if (Number.isNaN(published)) continue;
    const desc = decode(/<media:description>([\s\S]*?)<\/media:description>/.exec(e)?.[1] ?? "").trim();
    const views = Number(/<media:statistics views="(\d+)"/.exec(e)?.[1] ?? NaN);
    const likes = Number(/<media:starRating count="(\d+)"/.exec(e)?.[1] ?? NaN);
    out.push({
      id: `yt:${id}`,
      kind: link.includes("/shorts/") ? "short" : "video",
      title,
      caption: pickCaption(desc),
      url: link,
      youtubeId: id,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      lane: lane ?? (/regen civics/i.test(title) ? "ReGen Civics" : author || undefined),
      platform: "YouTube",
      publishedAt: new Date(published).toISOString(),
      views: Number.isFinite(views) ? views : undefined,
      likes: Number.isFinite(likes) ? likes : undefined,
    });
  }
  return out;
}

/**
 * A live stream that was announced and never happened stays in the channel's
 * feed for good, with no views: press play and it says "offline". A day after
 * it was due, it is left out. Exported for tests.
 */
export function neverAired(it: ReelItem, now = Date.now()): boolean {
  return it.platform === "YouTube" && it.views === 0 && now - Date.parse(it.publishedAt) > 24 * 3600 * 1000;
}

const newestFirst = (a: ReelItem, b: ReelItem) => b.publishedAt.localeCompare(a.publishedAt);

/**
 * A channel's films once its feed has answered. What the feed has stopped
 * naming is kept. A film missing from the middle of it is one he has taken
 * down, so it goes from here too, and so does a stream that never happened.
 * Exported for tests.
 */
export function keepFilms(kept: ReelItem[], feed: ReelItem[], now = Date.now()): ReelItem[] {
  const named = new Set(feed.map((f) => f.id));
  const oldest = feed.map((f) => f.publishedAt).sort()[0] ?? "";
  const older = kept.filter((f) => !named.has(f.id) && f.publishedAt < oldest);
  return [...feed, ...older]
    .filter((f) => !neverAired(f, now))
    .sort(newestFirst)
    .slice(0, 500);
}

/** Only what has the shape of a piece: one bad row in a saved file must not take the others with it. */
function pieces(raw: unknown): ReelItem[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Array<ReelItem | null>).filter(
    (i): i is ReelItem => !!i && [i.id, i.title, i.url, i.publishedAt].every((v) => typeof v === "string") && !Number.isNaN(Date.parse(i.publishedAt)),
  );
}

async function askFeed(id: string): Promise<ReelItem[]> {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(6 * SECOND) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  const films = parseYouTubeFeed(await r.text());
  // a channel never empties overnight: an empty list, or a page in its place, is YouTube having a bad day
  if (!films.length) throw new Error("answered without a single film");
  return films;
}

/** what makes a list worth saving again: a film more or less, or new words. Not a view count, which changes by the hour. */
const words = (films: ReelItem[]) => JSON.stringify(films.map(({ views: _views, likes: _likes, ...f }) => f));

/** One channel's films: what its feed names today, and what it has named since we began to keep them. */
function channel(id: string) {
  const file = `reel/youtube/${id}.json`;
  const readKept = () => within(4 * SECOND, readSaved(() => getText(file), pieces, []));
  const kept = remember(`the films kept from ${id}`, async () => (bucket() ? readKept() : []), { good: Infinity, retry: 2 * MINUTE });
  const films: Remembered<ReelItem[]> = remember(
    `YouTube's feed of ${id}`,
    async () => {
      const [saved, feed] = await Promise.all([bucket() ? readKept().catch(() => null) : null, askFeed(id)]);
      const now = keepFilms(saved ?? films.last ?? [], feed);
      // never saved over a list that couldn't be read
      if (saved && words(now) !== words(saved)) {
        put(file, JSON.stringify(now), "application/json").catch((e) => console.warn(`[Reel] couldn't keep the films of ${id}:`, e));
      }
      return now;
    },
    { good: 15 * MINUTE, retry: 2 * MINUTE, wait: 5 * SECOND },
  );
  return {
    /** `sure` once the feed itself has answered since the server started */
    async get(): Promise<{ films: ReelItem[]; sure: boolean }> {
      const asked = films.get();
      if (!films.last) {
        // The server has just started. The list it kept is here sooner than YouTube, and here even when YouTube isn't.
        const before = await kept.get();
        if (!films.last && before?.length) return { films: before, sure: false };
      }
      const now = await asked;
      return { films: now ?? [], sure: !!now };
    },
  };
}

let channels: Array<ReturnType<typeof channel>> | null = null;
function allChannels() {
  const ids = (process.env.REEL_YOUTUBE_CHANNELS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  channels ??= (ids.length ? ids : DEFAULT_CHANNELS).map(channel);
  return channels;
}

/** What the Studio published. Throws when it can't be read, so a publish never writes over a list nobody has seen. */
async function readStudio(): Promise<ReelItem[]> {
  return bucket() ? within(4 * SECOND, readSaved(() => getText(STUDIO), pieces, [])) : [];
}
const studioList = remember("the Studio's list", readStudio, { good: MINUTE, retry: MINUTE });

async function saveStudio(items: ReelItem[]) {
  await within(15 * SECOND, put(STUDIO, JSON.stringify(items), "application/json"));
  studioList.put(items);
}

/** Validate and normalise a Studio item. Exported for tests. */
export function cleanItem(raw: unknown): ReelItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const httpsUrl = (v: unknown) => {
    const s = str(v, 1000);
    if (!s) return undefined;
    try {
      const u = new URL(s);
      return u.protocol === "https:" ? u.toString() : undefined;
    } catch {
      return undefined;
    }
  };
  const id = str(r.id, 120);
  const title = str(r.title, 200);
  const url = httpsUrl(r.url);
  if (!id || !title || !url) return null;
  const kind = r.kind === "short" || r.kind === "post" ? r.kind : "video";
  const when = str(r.publishedAt, 40);
  const date = when && !Number.isNaN(Date.parse(when)) ? new Date(when).toISOString() : new Date().toISOString();
  const yt = str(r.youtubeId, 20);
  return {
    id: `studio:${id}`,
    kind,
    title,
    caption: str(r.caption, 400),
    url,
    youtubeId: yt && /^[A-Za-z0-9_-]{6,20}$/.test(yt) ? yt : undefined,
    videoUrl: httpsUrl(r.videoUrl),
    thumbnail: httpsUrl(r.thumbnail),
    lane: str(r.lane, 40),
    platform: str(r.platform, 40),
    publishedAt: date,
  };
}

/** Merge sources: Studio items win over the same YouTube video. Exported for tests. */
export function mergeReel(studio: ReelItem[], youtube: ReelItem[]): ReelItem[] {
  const seenYt = new Set(studio.map((s) => s.youtubeId).filter(Boolean));
  return [...studio, ...youtube.filter((y) => !seenYt.has(y.youtubeId))].sort(newestFirst);
}

function authorized(req: Request) {
  const token = process.env.REEL_PUBLISH_TOKEN;
  if (!token) return false;
  const got = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// only the films in "Most watched" are ever counted, so nobody can spend the quota on other ids
const COUNTED = TOP.flatMap((t) => (t.youtubeId ? [t.youtubeId] : []));

/** Their view counts today, from the YouTube Data API. */
async function askCounts(): Promise<Record<string, number>> {
  const r = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${COUNTED.join(",")}&key=${encodeURIComponent(process.env.YOUTUBE_API_KEY ?? "")}`,
    { signal: AbortSignal.timeout(6 * SECOND) },
  );
  if (!r.ok) throw new Error(`answered ${r.status}`);
  const d = (await r.json()) as { items?: Array<{ id: string; statistics?: { viewCount?: string } }> };
  const views: Record<string, number> = {};
  for (const it of d.items ?? []) if (it.statistics?.viewCount) views[it.id] = Number(it.statistics.viewCount);
  if (!Object.keys(views).length) throw new Error("answered without a single count");
  return views;
}
const counts = remember("YouTube's view counts", askCounts, { good: 6 * HOUR, retry: 10 * MINUTE });

/**
 * Express never hears of an answer that fails after an await: the request would
 * hang until the other side gives up. This one always gets a plain "try again".
 */
const always = (handle: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
  try {
    await handle(req, res);
  } catch (e) {
    console.error("[Reel] couldn't answer:", e);
    if (!res.headersSent) res.status(503).set("Cache-Control", "no-store").json({ error: "that didn't work, try again in a minute" });
  }
};

export function registerReelRoutes(app: Express) {
  app.get(
    "/api/reel/views",
    always(async (req, res) => {
      const asked = new Set(String(req.query.ids ?? "").split(",").map((x) => x.trim()));
      // without a key there is nothing to ask, and the page has counts of its own
      const all: Record<string, number> | undefined = process.env.YOUTUBE_API_KEY ? await counts.get() : {};
      res.set({ "Cache-Control": all ? "public, max-age=3600" : "no-store", "X-Robots-Tag": "noindex" });
      res.json({ views: Object.fromEntries(Object.entries(all ?? {}).filter(([id]) => asked.has(id))) });
    }),
  );

  app.get(
    "/api/reel",
    always(async (_req, res) => {
      const [published, films] = await Promise.all([studioList.get(), Promise.all(allChannels().map((c) => c.get()))]);
      // an answer with something missing is not one to keep: the next page asks again
      const whole = !!published && films.every((f) => f.sure);
      res.set({ "Cache-Control": whole ? "public, max-age=300" : "no-store", "X-Robots-Tag": "noindex" });
      res.json({ items: mergeReel(published ?? [], films.flatMap((f) => f.films).filter((f) => !neverAired(f))).slice(0, 120) });
    }),
  );

  app.post(
    "/api/reel/publish",
    always(async (req, res) => {
      if (!authorized(req)) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      if (!bucket()) {
        res.status(503).json({ error: "storage not configured" });
        return;
      }
      const incoming = (Array.isArray(req.body) ? req.body : [req.body]).map(cleanItem).filter(Boolean) as ReelItem[];
      if (!incoming.length) {
        res.status(400).json({ error: "need id, title and an https url" });
        return;
      }
      const current = await readStudio().catch(() => null);
      if (!current) {
        res.status(503).json({ error: "couldn't read what's published, try again in a minute" });
        return;
      }
      const byId = new Map(current.map((i) => [i.id, i]));
      for (const it of incoming) byId.set(it.id, it);
      const items = Array.from(byId.values()).sort(newestFirst).slice(0, 500);
      await saveStudio(items);
      res.json({ ok: true, stored: incoming.map((i) => i.id), total: items.length });
    }),
  );

  app.delete(
    "/api/reel/publish/:id",
    always(async (req, res) => {
      if (!authorized(req)) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      if (!bucket()) {
        res.status(503).json({ error: "storage not configured" });
        return;
      }
      const id = `studio:${req.params.id}`;
      const current = await readStudio().catch(() => null);
      if (!current) {
        res.status(503).json({ error: "couldn't read what's published, try again in a minute" });
        return;
      }
      const items = current.filter((i) => i.id !== id);
      await saveStudio(items);
      res.json({ ok: true, total: items.length });
    }),
  );
}

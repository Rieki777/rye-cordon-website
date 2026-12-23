/**
 * The reel: every video and piece Rye publishes, newest first, for the
 * Media feed and the home page strip.
 *
 * Sources
 * - YouTube: public channel RSS feeds (no key, no login). Channels come from
 *   REEL_YOUTUBE_CHANNELS (comma-separated channel ids), defaulting to the
 *   SEEDS channel, which also carries the ReGen Civics sessions.
 * - The Studio: when it publishes anything, it POSTs the item to
 *   /api/reel/publish with `Authorization: Bearer $REEL_PUBLISH_TOKEN`.
 *   Items are kept privately in R2 at reel/items.json (newest 500).
 *   See docs/REEL-PUBLISH.md for the contract.
 * Writings are added on the client from the site's own blog data.
 */

import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Express, Request, Response } from "express";
import { timingSafeEqual } from "crypto";
import { readSaved } from "./savedState";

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
const KEY = "reel/items.json";
const YT_TTL = 15 * 60 * 1000;

let ytCache: { at: number; items: ReelItem[] } = { at: 0, items: [] };
let studioCache: { at: number; items: ReelItem[] } | null = null;

let _s3: S3Client | null = null;
function s3() {
  if (!_s3) {
    _s3 = new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _s3;
}
const bucket = () => process.env.AWS_BUCKET_NAME;

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

/** The first description line that reads like a sentence: not a label, a link or a timestamp. Exported for tests. */
export function pickCaption(desc: string) {
  const lines = desc
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const good = lines.find((l) => l.length >= 20 && !/:\s*$/.test(l) && !/^https?:\/\//i.test(l) && !/^\d{1,2}:\d{2}/.test(l) && !l.startsWith("#"));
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
    const published = /<published>([^<]+)<\/published>/.exec(e)?.[1] ?? new Date(0).toISOString();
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

let ytAsking: Promise<void> | null = null;
function askYoutube(): Promise<void> {
  const channels = (process.env.REEL_YOUTUBE_CHANNELS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ids = channels.length ? channels : DEFAULT_CHANNELS;
  ytAsking ??= Promise.all(
    ids.map(async (id) => {
      try {
        const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`, {
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok) return [];
        return parseYouTubeFeed(await r.text());
      } catch {
        return [];
      }
    }),
  )
    .then((all) => {
      const items = all.flat().filter((it) => !neverAired(it));
      // a feed that failed this time keeps the last good list, and is asked again in two minutes
      ytCache = items.length ? { at: Date.now(), items } : { at: Date.now() - YT_TTL + 120_000, items: ytCache.items };
    })
    .finally(() => {
      ytAsking = null;
    });
  return ytAsking;
}

/** The channel's newest films. Once there is a list, nobody waits for YouTube: the list answers, and is refreshed behind it. */
async function youtubeItems(): Promise<ReelItem[]> {
  if (Date.now() - ytCache.at >= YT_TTL) {
    const asking = askYoutube();
    if (!ytCache.items.length) await asking;
  }
  return ytCache.items;
}

/** What the Studio published. Throws when it can't be read, so a publish never writes over a list nobody has seen. */
async function readStudio(): Promise<ReelItem[]> {
  if (studioCache && Date.now() - studioCache.at < 60_000) return studioCache.items;
  const b = bucket();
  if (!b) return [];
  const read = async () => {
    const out = await s3().send(new GetObjectCommand({ Bucket: b, Key: KEY }));
    return out.Body!.transformToString();
  };
  const items = await readSaved(read, (raw) => (Array.isArray(raw) ? (raw as ReelItem[]) : []), []);
  studioCache = { at: Date.now(), items };
  return items;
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
  const merged = [...studio, ...youtube.filter((y) => !seenYt.has(y.youtubeId))];
  return merged.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

function authorized(req: Request) {
  const token = process.env.REEL_PUBLISH_TOKEN;
  if (!token) return false;
  const got = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// only these videos' counts can be fetched, so nobody can spend the quota on other ids
const ALLOWED_VIEW_IDS = new Set(["WXWBSffxT88", "A4wkSnXnNdU", "rJolxcG7lj4", "QoPxiz0iq50", "2I5GCXk5igY", "ybuzVmtQ4Rw", "3MounsvZFPk"]);
let viewCache: { at: number; key: string; views: Record<string, number> } = { at: 0, key: "", views: {} };

/** Fresh view counts for up to 20 videos via the YouTube Data API, when a key is set. */
async function freshViews(ids: string[]): Promise<Record<string, number>> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key || !ids.length) return {};
  const cacheKey = ids.join(",");
  if (viewCache.key === cacheKey && Date.now() - viewCache.at < 6 * 3600 * 1000) return viewCache.views;
  try {
    const r = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(cacheKey)}&key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) return viewCache.views;
    const d = (await r.json()) as { items?: Array<{ id: string; statistics?: { viewCount?: string } }> };
    const views: Record<string, number> = {};
    for (const it of d.items ?? []) if (it.statistics?.viewCount) views[it.id] = Number(it.statistics.viewCount);
    viewCache = { at: Date.now(), key: cacheKey, views };
    return views;
  } catch {
    return viewCache.views;
  }
}

export function registerReelRoutes(app: Express) {
  app.get("/api/reel/views", async (req: Request, res: Response) => {
    const ids = String(req.query.ids ?? "")
      .split(",")
      .map((x) => x.trim())
      .filter((x) => ALLOWED_VIEW_IDS.has(x))
      .sort()
      .slice(0, 20);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json({ views: await freshViews(ids) });
  });

  app.get("/api/reel", async (_req: Request, res: Response) => {
    const [studio, yt] = await Promise.all([
      readStudio().catch((e) => {
        console.warn("[Reel] couldn't read the Studio's list:", e);
        return studioCache?.items ?? [];
      }),
      youtubeItems(),
    ]);
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ items: mergeReel(studio, yt).slice(0, 120) });
  });

  app.post("/api/reel/publish", async (req: Request, res: Response) => {
    if (!authorized(req)) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const b = bucket();
    if (!b) {
      res.status(503).json({ error: "storage not configured" });
      return;
    }
    const incoming = (Array.isArray(req.body) ? req.body : [req.body]).map(cleanItem).filter(Boolean) as ReelItem[];
    if (!incoming.length) {
      res.status(400).json({ error: "need id, title and an https url" });
      return;
    }
    studioCache = null;
    const current = await readStudio().catch(() => null);
    if (!current) {
      res.status(503).json({ error: "couldn't read what's published, try again in a minute" });
      return;
    }
    const byId = new Map(current.map((i) => [i.id, i]));
    for (const it of incoming) byId.set(it.id, it);
    const items = Array.from(byId.values())
      .sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))
      .slice(0, 500);
    await s3().send(
      new PutObjectCommand({ Bucket: b, Key: KEY, Body: JSON.stringify(items), ContentType: "application/json" }),
    );
    studioCache = { at: Date.now(), items };
    res.json({ ok: true, stored: incoming.map((i) => i.id), total: items.length });
  });

  app.delete("/api/reel/publish/:id", async (req: Request, res: Response) => {
    if (!authorized(req)) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const b = bucket();
    if (!b) {
      res.status(503).json({ error: "storage not configured" });
      return;
    }
    studioCache = null;
    const id = `studio:${req.params.id}`;
    const current = await readStudio().catch(() => null);
    if (!current) {
      res.status(503).json({ error: "couldn't read what's published, try again in a minute" });
      return;
    }
    const items = current.filter((i) => i.id !== id);
    await s3().send(
      new PutObjectCommand({ Bucket: b, Key: KEY, Body: JSON.stringify(items), ContentType: "application/json" }),
    );
    studioCache = { at: Date.now(), items };
    res.json({ ok: true, total: items.length });
  });
}

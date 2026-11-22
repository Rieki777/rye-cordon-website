// The post history (upgrades v2 item 5): the posts table, one row per package
// Rye posted by hand (schema.ts has the column notes). Everything that reads
// or writes it goes through here: Mark posted and /posted
// (stations/17-handpost/), packaging's spacing (takenSlots), Check C21's
// 90-day look back (stations/12-direct/posted.ts), and the weekly digest.
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import type { Conn } from "./db/client.ts";
import { posts, type SURFACES } from "./db/schema.ts";
import { PROFILES, type PlatformId, type PlatformProfile } from "./platforms.ts";

export type PostRow = typeof posts.$inferSelect;
type Account = PlatformProfile["account"];

/** How far back the distinctness check compares (the social plan: never the same thing to one account inside 90 days). */
export const DISTINCT_DAYS = 90;

/** The hosts each account's posts live on; a subdomain of one counts (m.youtube.com, vm.tiktok.com). */
export const ACCOUNT_HOSTS: Record<Account, readonly string[]> = {
  youtube: ["youtube.com", "youtu.be"],
  tiktok: ["tiktok.com"],
  instagram: ["instagram.com", "instagr.am"],
  facebook: ["facebook.com", "fb.watch", "fb.com"],
  linkedin: ["linkedin.com", "lnkd.in"],
  x: ["x.com", "twitter.com"],
  threads: ["threads.net", "threads.com"],
  pinterest: ["pinterest.com", "pin.it"],
  bluesky: ["bsky.app"],
};

/** A pasted link as a URL: the scheme added when Rye left it off. Null when it isn't a web link. */
export function parsePostUrl(text: string): URL | null {
  const raw = text.trim();
  if (raw === "" || /\s/.test(raw)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url;
  } catch {
    return null;
  }
}

const hostIs = (host: string, domain: string): boolean => host === domain || host.endsWith(`.${domain}`);

/** The account a link's host belongs to, or null. */
export function accountOfUrl(url: URL): Account | null {
  const host = url.hostname.toLowerCase();
  for (const [account, hosts] of Object.entries(ACCOUNT_HOSTS) as [Account, readonly string[]][]) {
    if (hosts.some((h) => hostIs(host, h))) return account;
  }
  return null;
}

export type UrlCheck = { ok: true; url: string } | { ok: false; why: string };

/** Whether a pasted link is a post on this platform's account (its host). The link comes back cleaned up. */
export function checkPostUrl(platform: string, text: string): UrlCheck {
  const profile = PROFILES[platform as PlatformId];
  if (!profile) return { ok: false, why: `${platform} is not a platform the Studio knows` };
  const url = parsePostUrl(text);
  if (!url) return { ok: false, why: "that isn't a link" };
  if (url.toString().length > 512) return { ok: false, why: "that link is too long to keep" };
  if (accountOfUrl(url) !== profile.account) return { ok: false, why: `${url.hostname} is not a ${profile.label} link` };
  return { ok: true, url: url.toString() };
}

/**
 * Which of a piece's platforms a link is for: those on the link's account,
 * narrowed by its path where the account has more than one surface
 * (/shorts/ is a Short, /reel/ a Reel, /stories/ a Story). Empty when none.
 */
export function platformsForUrl(url: URL, among: readonly string[]): PlatformId[] {
  const account = accountOfUrl(url);
  const same = among.filter((p): p is PlatformId => p in PROFILES && PROFILES[p as PlatformId].account === account);
  if (same.length < 2) return same;
  const path = url.pathname.toLowerCase();
  const hint: PlatformId | null =
    account === "youtube"
      ? /^\/shorts\//.test(path)
        ? "youtube_short"
        : /^\/watch|^\/live\//.test(path) || url.hostname.endsWith("youtu.be")
          ? "youtube_long"
          : null
      : account === "instagram"
        ? /^\/(?:reel|reels)\//.test(path)
          ? "instagram_reel"
          : /^\/stories\//.test(path)
            ? "instagram_story"
            : /^\/p\//.test(path)
              ? "instagram_feed"
              : null
        : account === "facebook"
          ? /^\/reel\//.test(path)
            ? "facebook_reel"
            : /\/videos?\/|^\/watch/.test(path) || url.hostname.endsWith("fb.watch")
              ? "facebook_video"
              : null
          : null;
  return hint && same.includes(hint) ? [hint] : same;
}

export type MarkPosted = {
  pieceId: string;
  packageId: string;
  orderId: string;
  lane: string;
  platform: string;
  url: string | null;
  postedAt: Date;
  by: string;
  via: (typeof SURFACES)[number];
};

/**
 * Records that a package went up. A package already marked keeps its row
 * and its time; a URL given now fills one it didn't have. created is false
 * for a package marked before.
 */
export async function markPosted(conn: Conn, input: MarkPosted): Promise<{ row: PostRow; created: boolean }> {
  const account = PROFILES[input.platform as PlatformId]?.account ?? input.platform;
  const before = await postOfPackage(conn, input.packageId);
  if (!before) {
    try {
      await conn.insert(posts).values({
        pieceId: input.pieceId,
        packageId: input.packageId,
        orderId: input.orderId,
        lane: input.lane,
        platform: input.platform,
        account,
        url: input.url,
        postedAt: input.postedAt,
        markedBy: input.by,
        markedVia: input.via,
      });
      return { row: (await postOfPackage(conn, input.packageId))!, created: true };
    } catch (err) {
      // A double tap at the same moment: the other one made the row.
      if (!(await postOfPackage(conn, input.packageId))) throw err;
    }
  }
  if (input.url !== null) await setPostUrl(conn, input.packageId, input.url);
  return { row: (await postOfPackage(conn, input.packageId))!, created: false };
}

/** Fills in (or corrects) a post's link. False when the package has no post. */
export async function setPostUrl(conn: Conn, packageId: string, url: string): Promise<boolean> {
  const res = await conn.update(posts).set({ url }).where(eq(posts.packageId, packageId));
  return (res as unknown as [{ affectedRows: number }])[0].affectedRows === 1;
}

export async function postOfPackage(conn: Conn, packageId: string): Promise<PostRow | null> {
  const [row] = await conn.select().from(posts).where(eq(posts.packageId, packageId));
  return row ?? null;
}

/** The posts of these packages, by package id. */
export async function postsOfPackages(conn: Conn, packageIds: readonly string[]): Promise<Map<string, PostRow>> {
  if (packageIds.length === 0) return new Map();
  const rows = await conn.select().from(posts).where(inArray(posts.packageId, [...packageIds]));
  return new Map(rows.map((r) => [r.packageId, r]));
}

/** A lane's posts since a time, oldest first; one account's when given. */
export async function postsSince(conn: Conn, lane: string, since: Date, account?: string): Promise<PostRow[]> {
  return conn
    .select()
    .from(posts)
    .where(and(eq(posts.lane, lane), gte(posts.postedAt, since), ...(account ? [eq(posts.account, account)] : [])))
    .orderBy(asc(posts.postedAt), asc(posts.id));
}

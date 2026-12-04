/*
 * Light limits, kept only in memory. Each bucket allows so many hits in its
 * window (an hour unless WINDOWS says otherwise). The numbers come from the
 * contract, with gifts and rhymes later counted per person: 5 new
 * weddings and 5 sign-in emails per address, 60 claims plus offers plus
 * rhymes per person; 20 ground pictures, 120 open plant library lookups,
 * 20 place lookups and 30 wild neighbor lookups per design.
 *
 * Steps are counted three ways, so one person can never lock a design for
 * everyone: per session first (a guest, a household or an elder gets far
 * fewer than a partner), then per address, both before the step is even
 * read; and per design only for the steps of the circle that really applied.
 * Partners are never held back by what the circle does.
 *
 * A real gathering shares one Wi-Fi: 150 guests may come from one address
 * within the hour. So gifts, rhymes and opening a link are counted for each
 * person (their session, or the guest id their browser holds), and the
 * address has only a ceiling far above that, as a backstop. Keys that open
 * nothing (guessing) have a budget of their own per address. A partner's
 * steps are never counted by address.
 *
 * The address is req.ip and nothing else. Express works it out from
 * X-Forwarded-For only as far as `trust proxy` allows (one hop, the proxy in
 * front of the site, set in server/_core/index.ts), so a made-up header
 * changes nothing.
 */

import type { Request } from "express";

export type Bucket =
  | "create"
  // lane TRUST: the zip of a whole design
  | "download"
  | "give"
  | "giveAddr"
  | "image"
  | "library"
  | "mail"
  | "mailTo"
  | "neighbors"
  | "open"
  | "openAddr"
  | "openMiss"
  | "photo"
  | "place"
  // lane 6b: written readings asked for, per design, in a day
  | "reading"
  | "report"
  | "share"
  | "shareAddr"
  | "spaceRead"
  | "spaceReport"
  | "steps"
  | "stepsAddr"
  | "stepsGuest"
  | "stepsPartner";

export const DEFAULT_LIMITS: Record<Bucket, number> = {
  create: 5,
  /** lane TRUST: zips of a whole design, per design: each reads every picture it holds */
  download: 12,
  /** claims, offers and rhymes from one person (a session) */
  give: 60,
  /** claims, offers and rhymes from one address: a gathering of 150 on one Wi-Fi, each giving a few, fits */
  giveAddr: 1500,
  image: 20,
  library: 120,
  mail: 5,
  /** sign-in mails to one email address, whatever the number of designs it holds */
  mailTo: 1,
  neighbors: 30,
  /** links opened again by a browser that already holds that link (one guest id) */
  open: 60,
  /** links opened from one address, whoever opens them: a backstop, high enough for a gathering on one Wi-Fi */
  openAddr: 3000,
  /** keys from one address that opened nothing */
  openMiss: 240,
  photo: 30,
  place: 20,
  /** lane 6b: written readings per design per day (each one costs Rye money: server/wedding/reading.ts) */
  reading: 3,
  report: 5,
  share: 10,
  /** shares from one address in a day */
  shareAddr: 10,
  spaceRead: 300,
  spaceReport: 5,
  /** steps of the circle (guests, households, elders) that applied, per design: 150 guests each arriving, planting, writing a rhyme and more within the hour fit */
  steps: 3000,
  /** every circle step from one address, read or not (a wedding's guests may share one network); partners are not counted here */
  stepsAddr: 6000,
  /** every step one guest, household or elder session sends */
  stepsGuest: 120,
  /** every step one partner session sends */
  stepsPartner: 1200,
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** buckets that count over something other than an hour */
export const WINDOWS: Partial<Record<Bucket, number>> = {
  mailTo: 15 * MINUTE,
  reading: DAY,
  shareAddr: DAY,
};

export interface Limiter {
  /** count one hit; true when this hit is over the limit */
  over(bucket: Bucket, who: string): boolean;
  /** would one more hit be over the limit? Counts nothing. */
  full(bucket: Bucket, who: string): boolean;
  /** count one hit without asking */
  count(bucket: Bucket, who: string): void;
}

export function createLimiter(max: Partial<Record<Bucket, number>> = {}, now: () => number = Date.now): Limiter {
  const caps = { ...DEFAULT_LIMITS, ...max };
  const hits = new Map<string, number[]>();
  let lastClean = now();
  const windowOf = (b: Bucket) => WINDOWS[b] ?? HOUR;
  const recent = (bucket: Bucket, who: string): { k: string; list: number[] } => {
    const t = now();
    if (t - lastClean > HOUR) {
      // forget quiet keys
      for (const [k, v] of Array.from(hits)) if (!v.length || t - v[v.length - 1] > DAY) hits.delete(k);
      lastClean = t;
    }
    const k = `${bucket}|${who}`;
    const w = windowOf(bucket);
    return { k, list: (hits.get(k) ?? []).filter((x) => t - x < w) };
  };
  return {
    over(bucket, who) {
      const { k, list } = recent(bucket, who);
      list.push(now());
      hits.set(k, list);
      return list.length > caps[bucket];
    },
    full(bucket, who) {
      const { k, list } = recent(bucket, who);
      hits.set(k, list);
      return list.length >= caps[bucket];
    },
    count(bucket, who) {
      const { k, list } = recent(bucket, who);
      list.push(now());
      hits.set(k, list);
    },
  };
}

/** The address of the caller: req.ip, as `trust proxy` allows Express to read it. Never a header of its own. */
export function addressOf(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "?";
}

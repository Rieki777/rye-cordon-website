/*
 * Who is recorded near you: a small, polite client for GBIF (the Global
 * Biodiversity Information Facility, no key) that counts the occurrence
 * records within 25 kilometers of a pin for each of our wild neighbors, and the
 * route that hands the counts to the designer.
 *
 * How it asks: GBIF can count records by taxon without sending the records. For
 * each rank our neighbors' taxa sit at (family, genus, order, class), one
 * request filters to exactly those taxa near the pin, asks for a facet on that
 * rank, and reads the counts. The list of taxa in the request is ours; the
 * only thing about the person in it is the pin.
 *
 * Privacy: the pin is rounded to one decimal of a degree (about eleven
 * kilometers) before anything else happens. Only the rounded numbers are sent
 * to GBIF, cached, or written to a log. The design's own pin is already
 * rounded, and it is rounded again here to be safe.
 *
 * Manners: at most 2 requests in flight, one retry, a 12 second timeout, and an
 * answer kept for 30 days per rounded pin. When GBIF cannot be reached the
 * answer is an empty list marked offline, never an error.
 */

import type { Request, Response, Router } from "express";
import { roundPin, validPin } from "../../shared/wedding/place";
import { GBIF_FACET, NEIGHBORS, type GbifFacet } from "../../shared/wedding/neighbors";
import { hostOf, outbound, type Outbound } from "./outbound";

const BASE = "https://api.gbif.org/v1/occurrence/search";
export const NEIGHBORS_CREDIT = "Records from GBIF.org";
const RADIUS = "25km";
const MAX_IN_FLIGHT = 2;
const TIMEOUT_MS = 12_000;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHE = 2000;
const MAX_BODY = 2_000_000;

export interface SeenResult {
  /** record counts by neighbor id, only for the neighbors with at least one record */
  seen: Record<string, number>;
  offline?: true;
}

export interface NeighborsClient {
  /** the counts near a pin (rounded here again, to be safe). Never throws. */
  near(lat: number, lon: number): Promise<SeenResult>;
}

export interface NeighborsOptions {
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  retryDelayMs?: number;
  /** the server's budget for outside hosts. Default: the shared one, unless a test gives its own fetch. */
  outbound?: Outbound | null;
}

/** our taxa grouped by the facet they are counted under */
function byFacet(): Map<GbifFacet, number[]> {
  const out = new Map<GbifFacet, number[]>();
  for (const key of Array.from(new Set(NEIGHBORS.flatMap((n) => n.gbifTaxa)))) {
    const facet = GBIF_FACET[key];
    if (!facet) continue;
    out.set(facet, [...(out.get(facet) ?? []), key]);
  }
  return out;
}

/** the address of one counting request, for a rounded pin */
export function countUrl(lat: number, lon: number, facet: GbifFacet, keys: number[]): string {
  const q = [
    `geoDistance=${lat},${lon},${RADIUS}`,
    "limit=0",
    "occurrenceStatus=PRESENT",
    "hasGeospatialIssue=false",
    `facet=${facet}`,
    `facetLimit=${keys.length + 20}`,
    ...keys.map((k) => `taxonKey=${k}`),
  ];
  return `${BASE}?${q.join("&")}`;
}

export function createNeighbors(opts: NeighborsOptions = {}): NeighborsClient {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const retryDelayMs = opts.retryDelayMs ?? 400;
  const groups = byFacet();
  const budget = opts.outbound !== undefined ? opts.outbound : opts.fetch ? null : outbound;

  const cache = new Map<string, { at: number; seen: Record<string, number> }>();
  const running = new Map<string, Promise<SeenResult>>();

  // a plain counting gate: at most MAX_IN_FLIGHT requests out at once
  let active = 0;
  const waiting: Array<() => void> = [];
  const enter = (): Promise<void> =>
    active < MAX_IN_FLIGHT ? (active++, Promise.resolve()) : new Promise<void>((go) => waiting.push(() => (active++, go())));
  const leave = () => {
    active--;
    waiting.shift()?.();
  };

  /** one request; the parsed counts, or whether it is worth trying again (never throws) */
  async function once(url: string): Promise<{ counts: Map<number, number> } | { retry: boolean }> {
    // the whole server's share of GBIF is spent: answer as if it were down
    if (budget && !budget.take(hostOf(url))) return { retry: false };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await doFetch(url, { method: "GET", headers: { accept: "application/json" }, signal: ctl.signal });
      if (res.status === 429 || res.status >= 500) return { retry: true };
      if (!res.ok) return { retry: false };
      const raw = await res.text();
      if (raw.length > MAX_BODY) return { retry: false };
      const body = JSON.parse(raw) as { facets?: Array<{ counts?: Array<{ name?: unknown; count?: unknown }> }> };
      const counts = new Map<number, number>();
      for (const row of body.facets?.[0]?.counts ?? []) {
        const key = Number(row.name);
        const count = Number(row.count);
        if (Number.isInteger(key) && Number.isFinite(count) && count > 0) counts.set(key, count);
      }
      return { counts };
    } catch {
      // a timeout is not retried: waiting twice as long helps no one
      return { retry: !ctl.signal.aborted };
    } finally {
      clearTimeout(timer);
    }
  }

  async function get(url: string): Promise<Map<number, number> | null> {
    await enter();
    try {
      let r = await once(url);
      if (!("counts" in r) && r.retry) {
        await new Promise((go) => setTimeout(go, retryDelayMs));
        r = await once(url);
      }
      if ("counts" in r) return r.counts;
      console.warn("[Neighbors] GBIF did not answer");
      return null;
    } finally {
      leave();
    }
  }

  function remember(key: string, seen: Record<string, number>) {
    cache.delete(key);
    cache.set(key, { at: now(), seen });
    while (cache.size > MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  async function ask(lat: number, lon: number): Promise<Record<string, number> | null> {
    const asked = await Promise.all(Array.from(groups).map(([facet, keys]) => get(countUrl(lat, lon, facet, keys))));
    if (asked.some((a) => a === null)) return null;
    const total = new Map<number, number>();
    for (const m of asked as Array<Map<number, number>>) m.forEach((c, k) => total.set(k, c));
    const seen: Record<string, number> = {};
    for (const n of NEIGHBORS) {
      const sum = n.gbifTaxa.reduce((s, k) => s + (total.get(k) ?? 0), 0);
      if (sum > 0) seen[n.id] = sum;
    }
    return seen;
  }

  return {
    near(rawLat, rawLon) {
      if (!validPin(rawLat, rawLon)) return Promise.resolve({ seen: {} });
      const lat = roundPin(rawLat);
      const lon = roundPin(rawLon);
      const key = `${lat},${lon}`;
      const hit = cache.get(key);
      if (hit && now() - hit.at < KEEP_MS) return Promise.resolve({ seen: { ...hit.seen } });
      if (hit) cache.delete(key);
      const mine = running.get(key);
      if (mine) return mine;
      const p = (async (): Promise<SeenResult> => {
        try {
          const seen = await ask(lat, lon);
          if (!seen) return { seen: {}, offline: true };
          remember(key, seen);
          return { seen: { ...seen } };
        } catch {
          return { seen: {}, offline: true };
        } finally {
          running.delete(key);
        }
      })();
      running.set(key, p);
      return p;
    },
  };
}

export interface NeighborRouteDeps {
  neighbors: NeighborsClient;
  /** throws when the caller has no open design; answers the design's id and its rounded pin, when it has one */
  designOf: (req: Request) => Promise<{ wid: string; pin?: { lat: number; lon: number } }>;
  route: (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: () => void) => void;
  fail: (res: Response, code: "slow-down") => void;
  /** count one hit for this design and the caller's address (Fix-S, QA2-06); true when over a limit */
  over: (designId: string, req: Request) => boolean;
}

/** GET /neighbors, any role of a design; mount it on the wedding router before its catch-all */
export function addNeighborRoutes(router: Router, d: NeighborRouteDeps): void {
  router.get(
    "/neighbors",
    d.route(async (req, res) => {
      const { wid, pin } = await d.designOf(req);
      // no place, nothing to ask, and nobody is called
      if (!pin) {
        res.json({ seen: {}, credit: NEIGHBORS_CREDIT });
        return;
      }
      if (d.over(wid, req)) return d.fail(res, "slow-down");
      const r = await d.neighbors.near(pin.lat, pin.lon);
      res.json({ seen: r.seen, ...(r.offline ? { offline: true as const } : {}), credit: NEIGHBORS_CREDIT });
    }),
  );
}

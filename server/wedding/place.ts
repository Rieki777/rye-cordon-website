/*
 * The place lookup: a small, polite client for Open-Meteo (weather from ERA5
 * and a terrain model, CC BY 4.0, free for non-commercial use, no key), the
 * ecoregion grid built from RESOLVE Ecoregions 2017 (CC BY 4.0, read from
 * server/wedding/data), and the route that turns a pin into PlaceFacts.
 *
 * Privacy: the pin is rounded to one decimal of a degree (about eleven
 * kilometers) before anything else happens. Only the rounded numbers are sent
 * to Open-Meteo, cached, stored in the design, answered, or written to a log.
 * The numbers a person typed never get further than the first line of the route.
 *
 * The lie of the land: one extra point list on the elevation request, a 5 by 5
 * grid 90 meters apart around the rounded pin, which gives the height at the
 * pin and, with a plane fitted to the grid, how steep the ground is and which
 * way it falls. Still two requests in all.
 *
 * Manners: at most 2 requests in flight to any one host, one retry, a 12
 * second timeout, ten full years of daily values in a single request, and an
 * answer kept for 30 days per rounded pin. When Open-Meteo cannot be reached
 * the answer is `offline` and nothing in the design changes.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Request, Response, Router } from "express";
import type { ApplyCtx } from "../../shared/wedding/apply";
import { withPlaceFacts } from "../../shared/wedding/apply";
import {
  climateFacts,
  decodeEcoGrid,
  ecoAt,
  ecoNames,
  elevationPoints,
  fitSlope,
  GRID_N,
  heightsFrom,
  ourClimate,
  placeCredit,
  roundPin,
  validPin,
  type Daily,
  type EcoGrid,
  type EcoTable,
} from "../../shared/wedding/place";
import type { Climate, Docs, PlaceFacts, View } from "../../shared/wedding/types";

const ARCHIVE = "https://archive-api.open-meteo.com/v1/archive";
const ELEVATION = "https://api.open-meteo.com/v1/elevation";
const MAX_IN_FLIGHT = 2;
const TIMEOUT_MS = 12_000;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHE = 2000;
const MAX_BODY = 4_000_000;
const YEARS = 10;
/** fewer days than this and the years are not really there */
const MIN_DAYS = 3000;

export interface EcoData {
  grid: EcoGrid;
  table: EcoTable;
}

export interface PlaceClient {
  /** the figures for a pin (rounded here again, to be safe), or null when the open data could not be reached */
  lookup(lat: number, lon: number): Promise<PlaceFacts | null>;
}

export interface PlaceOptions {
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  retryDelayMs?: number;
  /** the ecoregion grid: data, null for none, or a loader. Default: the files beside this one. */
  eco?: EcoData | null | (() => Promise<EcoData | null>);
}

/* ---------------- the ecoregion files ---------------- */

const here = (): string[] => [
  path.resolve(import.meta.dirname, "data"),
  path.resolve(process.cwd(), "server/wedding/data"),
  path.resolve(import.meta.dirname, "../server/wedding/data"),
];

/** read the grid and its names from disk; null when they are not there or do not make sense */
export async function loadEcoData(dirs: string[] = here()): Promise<EcoData | null> {
  for (const dir of dirs) {
    try {
      const [bin, json] = await Promise.all([readFile(path.join(dir, "ecoregions.bin")), readFile(path.join(dir, "ecoregions.json"), "utf8")]);
      const grid = decodeEcoGrid(new Uint8Array(bin.buffer, bin.byteOffset, bin.length));
      const raw = JSON.parse(json) as Partial<EcoTable>;
      if (!grid || !Array.isArray(raw.regions) || !Array.isArray(raw.biomes)) continue;
      return { grid, table: { biomes: raw.biomes, regions: raw.regions } };
    } catch {
      /* try the next folder */
    }
  }
  return null;
}

/* ---------------- Open-Meteo ---------------- */

const asList = (v: unknown): (number | null)[] | null =>
  Array.isArray(v) && v.every((x) => x === null || typeof x === "number") ? (v as (number | null)[]) : null;

/** the daily series out of an archive answer, or null when it is not what we asked for */
export function dailyFrom(body: unknown): Daily | null {
  const d = (body as { daily?: Record<string, unknown> } | null)?.daily;
  if (!d || !Array.isArray(d.time) || !d.time.every((t) => typeof t === "string")) return null;
  const tmean = asList(d.temperature_2m_mean);
  const tmin = asList(d.temperature_2m_min);
  const rain = asList(d.precipitation_sum);
  const windDir = asList(d.wind_direction_10m_dominant);
  const windMax = asList(d.wind_speed_10m_max);
  const n = d.time.length;
  if (!tmean || !tmin || !rain || !windDir || !windMax || n < MIN_DAYS) return null;
  if ([tmean, tmin, rain, windDir, windMax].some((x) => x.length !== n)) return null;
  return { time: d.time as string[], tmean, tmin, rain, windDir, windMax };
}

export function createPlace(opts: PlaceOptions = {}): PlaceClient {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const retryDelayMs = opts.retryDelayMs ?? 500;

  const cache = new Map<string, { at: number; facts: PlaceFacts }>();
  const running = new Map<string, Promise<PlaceFacts | null>>();

  // a counting gate for each host: at most MAX_IN_FLIGHT requests out at once
  const gates = new Map<string, { active: number; waiting: Array<() => void> }>();
  const gateOf = (host: string) => {
    let g = gates.get(host);
    if (!g) gates.set(host, (g = { active: 0, waiting: [] }));
    return g;
  };
  const enter = (host: string): Promise<void> => {
    const g = gateOf(host);
    if (g.active < MAX_IN_FLIGHT) {
      g.active++;
      return Promise.resolve();
    }
    return new Promise<void>((go) =>
      g.waiting.push(() => {
        g.active++;
        go();
      }),
    );
  };
  const leave = (host: string) => {
    const g = gateOf(host);
    g.active--;
    g.waiting.shift()?.();
  };

  /** one request; the parsed body, or whether it is worth trying again (never throws) */
  async function once(url: string): Promise<{ body: unknown } | { retry: boolean }> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await doFetch(url, { method: "GET", headers: { accept: "application/json" }, signal: ctl.signal });
      if (res.status === 429 || res.status >= 500) return { retry: true };
      if (!res.ok) return { retry: false };
      const raw = await res.text();
      if (raw.length > MAX_BODY) return { retry: false };
      return { body: JSON.parse(raw) as unknown };
    } catch {
      // a timeout is not tried again: waiting twice as long helps no one
      return { retry: !ctl.signal.aborted };
    } finally {
      clearTimeout(timer);
    }
  }

  async function get(url: string): Promise<unknown | null> {
    const host = new URL(url).host;
    await enter(host);
    try {
      let r = await once(url);
      if (!("body" in r) && r.retry) {
        await new Promise((go) => setTimeout(go, retryDelayMs));
        r = await once(url);
      }
      if ("body" in r) return r.body;
      // no numbers in the message: the pin stays out of the logs
      console.warn("[Place] Open-Meteo did not answer");
      return null;
    } finally {
      leave(host);
    }
  }

  let ecoLoaded: Promise<EcoData | null> | undefined;
  const ecoData = (): Promise<EcoData | null> => {
    const e = opts.eco;
    if (e === null) return Promise.resolve(null);
    if (typeof e === "function") return (ecoLoaded ??= e());
    if (e) return Promise.resolve(e);
    return (ecoLoaded ??= loadEcoData());
  };

  async function work(lat: number, lon: number): Promise<PlaceFacts | null> {
    const year = new Date(now()).getUTCFullYear();
    const q = `latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}`;
    const archive =
      `${ARCHIVE}?${q}&start_date=${year - YEARS}-01-01&end_date=${year - 1}-12-31` +
      "&daily=temperature_2m_mean,temperature_2m_min,precipitation_sum,wind_direction_10m_dominant,wind_speed_10m_max&timezone=auto";
    const pts = elevationPoints(lat, lon);
    const heightUrl = `${ELEVATION}?latitude=${pts.map((p) => p.lat).join(",")}&longitude=${pts.map((p) => p.lon).join(",")}`;
    const [weather, height] = await Promise.all([get(archive), get(heightUrl)]);
    const daily = dailyFrom(weather);
    const facts = daily ? climateFacts(daily, lat) : null;
    if (!facts) return null;

    // the middle of the grid is the pin itself; the whole grid gives the lie of the land.
    // A failed or odd answer leaves both out, and the weather facts still stand.
    const heights = heightsFrom(height);
    const mid = heights?.[(GRID_N * GRID_N - 1) / 2];
    const elevationM = typeof mid === "number" ? Math.round(mid) : undefined;
    const slope = heights ? fitSlope(heights) : null;

    let names: { ecoregion: string; biome?: string } | null = null;
    try {
      const eco = await ecoData();
      const id = eco ? ecoAt(eco.grid, lat, lon) : 0;
      names = eco && id ? ecoNames(eco.table, id) : null;
    } catch {
      names = null;
    }

    return {
      lat,
      lon,
      ...(names ? { ecoregion: names.ecoregion, ...(names.biome ? { biome: names.biome } : {}) } : {}),
      koppen: facts.koppen,
      zone: facts.zone,
      rainMm: facts.rainMm,
      tempC: facts.tempC,
      ...(facts.lastFrost ? { lastFrost: facts.lastFrost } : {}),
      ...(facts.firstFrost ? { firstFrost: facts.firstFrost } : {}),
      ...(facts.windFrom ? { windFrom: facts.windFrom } : {}),
      ...(facts.winterWindFrom ? { winterWindFrom: facts.winterWindFrom } : {}),
      ...(elevationM !== undefined ? { elevationM } : {}),
      ...(slope ? { slopePct: slope.slopePct, ...(slope.slopeFaces ? { slopeFaces: slope.slopeFaces } : {}) } : {}),
      credit: placeCredit({ weather: true, ecoregion: !!names }),
      at: new Date(now()).toISOString(),
    };
  }

  function remember(key: string, facts: PlaceFacts) {
    cache.delete(key);
    cache.set(key, { at: now(), facts });
    while (cache.size > MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  return {
    lookup(rawLat, rawLon) {
      const lat = roundPin(rawLat);
      const lon = roundPin(rawLon);
      if (!validPin(lat, lon)) return Promise.resolve(null);
      const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
      const hit = cache.get(key);
      if (hit && now() - hit.at < KEEP_MS) return Promise.resolve(structuredClone(hit.facts));
      if (hit) cache.delete(key);
      const mine = running.get(key);
      if (mine) return mine.then((f) => (f ? structuredClone(f) : null));
      const p = (async (): Promise<PlaceFacts | null> => {
        try {
          const facts = await work(lat, lon);
          if (facts) remember(key, facts);
          return facts;
        } catch {
          return null;
        } finally {
          running.delete(key);
        }
      })();
      running.set(key, p);
      return p.then((f) => (f ? structuredClone(f) : null));
    },
  };
}

/* ---------------- the route ---------------- */

/** what the route needs from the wedding server: who is asking, and a way to change the design */
export interface PlaceRouteDeps {
  place: PlaceClient;
  /** throws unless the caller is a partner of an open design */
  partner: (req: Request) => Promise<{
    wid: string;
    /** change the design's documents under the repository's lock; answers the view for this partner */
    change: (fn: (docs: Docs, ctx: ApplyCtx) => Docs) => Promise<View>;
  }>;
  route: (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: () => void) => void;
  fail: (res: Response, code: "bad" | "slow-down") => void;
  /** count one hit for this design; true when over the limit */
  over: (designId: string) => boolean;
}

/**
 * POST /place. `{ lat, lon }` looks the place up and stores its facts; `{ forget: true }`
 * removes them. The pin is rounded first, so nothing downstream ever holds the exact numbers.
 */
export function addPlaceRoutes(router: Router, d: PlaceRouteDeps): void {
  router.post(
    "/place",
    d.route(async (req, res) => {
      const { wid, change } = await d.partner(req);
      const body = (req.body ?? {}) as { lat?: unknown; lon?: unknown; forget?: unknown };
      if (body.forget === true) {
        res.json({ view: await change((docs, ctx) => withPlaceFacts(docs, null, {}, ctx)) });
        return;
      }
      if (!validPin(body.lat, body.lon)) return d.fail(res, "bad");
      const lat = roundPin(body.lat);
      const lon = roundPin(body.lon as number);
      if (d.over(wid)) return d.fail(res, "slow-down");
      const facts = await d.place.lookup(lat, lon);
      if (!facts) {
        res.status(503).json({ error: "offline" });
        return;
      }
      // a different place replaces what the open data filled in; the same place again leaves hand changes alone
      const climate = climateOf(facts);
      res.json({
        view: await change((docs, ctx) => {
          const before = docs.plan.land.facts;
          const replace = !before || before.lat !== facts.lat || before.lon !== facts.lon;
          return withPlaceFacts(docs, facts, { climate, replace }, ctx);
        }),
      });
    }),
  );
}


function climateOf(f: PlaceFacts): Climate | undefined {
  return f.koppen ? ourClimate(f.koppen, f.zone) : undefined;
}

/*
 * The open plant library: a small, polite client for Permapeople.org
 * (CC BY-SA 4.0), and the two routes that hand its plants to the designer.
 *
 * Manners: at most 4 requests in flight, one retry, a 12 second timeout, and
 * answers kept for a day. When the keys are missing or Permapeople is down or
 * slow, the answer is an empty list marked offline, never an error, so the
 * screen can fall back to our own library. The keys come from the environment
 * (PERMAPEOPLE_KEY_ID, PERMAPEOPLE_KEY_SECRET), go out in two request headers
 * and nowhere else: never into an answer, a log line or an error message.
 */

import type { Request, Response, Router } from "express";
import {
  fromPermapeople,
  isVariety,
  LIBRARY_CREDIT,
  LIBRARY_ID,
  permapeopleLayer,
  type LibraryAnswer,
  type LibraryPlant,
} from "../../shared/wedding/library";
import type { Layer } from "../../shared/wedding/types";
import { hostOf, outbound, type Outbound } from "./outbound";

const BASE = "https://permapeople.org/api";
const MAX_IN_FLIGHT = 4;
const TIMEOUT_MS = 12_000;
const KEEP_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 500;
const MAX_BODY = 4_000_000;
export const SEARCH_MAX = 12;
export const COMPANIONS_MAX = 20;

export interface LibraryResult {
  plants: LibraryPlant[];
  offline?: true;
}

export interface LibraryClient {
  search(q: string, layer?: Layer): Promise<LibraryResult>;
  companions(id: string): Promise<LibraryResult>;
  /** Fix-S: true when this search would be answered without asking Permapeople (kept, or already being asked) */
  knowsSearch?(q: string, layer?: Layer): boolean;
  /** Fix-S: the same, for a plant's companions */
  knowsCompanions?(id: string): boolean;
}

export interface LibraryOptions {
  fetch?: typeof fetch;
  /** where the keys are read from (default process.env) */
  env?: Record<string, string | undefined>;
  now?: () => number;
  timeoutMs?: number;
  retryDelayMs?: number;
  /** the server's budget for outside hosts. Default: the shared one, unless a test gives its own fetch. */
  outbound?: Outbound | null;
}

/** lower case, one space between words */
export function normalizeQuery(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}

/** how well a plant answers a query: lower is better */
function rank(p: LibraryPlant, q: string): number {
  const names = [p.name.toLowerCase(), (p.latin ?? "").toLowerCase()];
  if (names.some((n) => n === q)) return 0;
  if (names.some((n) => n.startsWith(q))) return 1;
  if (names.some((n) => n.split(/[^a-z0-9]+/).includes(q))) return 2;
  if (names.some((n) => n.includes(q))) return 3;
  return 4;
}

export function createLibrary(opts: LibraryOptions = {}): LibraryClient {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const env = () => opts.env ?? process.env;
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const retryDelayMs = opts.retryDelayMs ?? 400;
  const budget = opts.outbound !== undefined ? opts.outbound : opts.fetch ? null : outbound;

  const cache = new Map<string, { at: number; plants: LibraryPlant[] }>();
  const running = new Map<string, Promise<LibraryResult>>();

  // a plain counting gate: at most MAX_IN_FLIGHT requests out at once
  let active = 0;
  const waiting: Array<() => void> = [];
  const enter = (): Promise<void> =>
    active < MAX_IN_FLIGHT
      ? (active++, Promise.resolve())
      : new Promise<void>((go) => waiting.push(() => (active++, go())));
  const leave = () => {
    active--;
    waiting.shift()?.();
  };

  /** one request; the parsed body, or null when it did not work (never throws) */
  async function once(path: string): Promise<{ body: unknown } | { retry: boolean }> {
    const e = env();
    const keyId = e.PERMAPEOPLE_KEY_ID;
    const secret = e.PERMAPEOPLE_KEY_SECRET;
    if (!keyId || !secret) return { retry: false };
    // the whole server's share of Permapeople is spent: answer as if it were down
    if (budget && !budget.take(hostOf(BASE + path))) return { retry: false };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await doFetch(BASE + path, {
        method: "GET",
        headers: { accept: "application/json", "x-permapeople-key-id": keyId, "x-permapeople-key-secret": secret },
        signal: ctl.signal,
      });
      if (res.status === 429 || res.status >= 500) return { retry: true };
      if (!res.ok) return { retry: false };
      const raw = await res.text();
      if (raw.length > MAX_BODY) return { retry: false };
      return { body: JSON.parse(raw) as unknown };
    } catch {
      // a timeout is not retried: waiting twice as long helps no one
      return { retry: !ctl.signal.aborted };
    } finally {
      clearTimeout(timer);
    }
  }

  async function get(path: string): Promise<unknown | null> {
    await enter();
    try {
      let r = await once(path);
      if (!("body" in r) && r.retry) {
        await new Promise((go) => setTimeout(go, retryDelayMs));
        r = await once(path);
      }
      if ("body" in r) return r.body;
      console.warn("[Library] Permapeople did not answer");
      return null;
    } finally {
      leave();
    }
  }

  const listOf = (body: unknown): unknown[] | null => {
    const plants = (body as { plants?: unknown } | null)?.plants;
    return Array.isArray(plants) ? plants : null;
  };

  function remember(key: string, plants: LibraryPlant[]) {
    cache.delete(key);
    cache.set(key, { at: now(), plants });
    while (cache.size > MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  /** this key's answer is kept and fresh, or being fetched for another caller: asking costs no outside call */
  const knows = (key: string) => {
    const hit = cache.get(key);
    return (hit !== undefined && now() - hit.at < KEEP_MS) || running.has(key);
  };
  const searchKey = (q: string, layer?: Layer) => `s|${normalizeQuery(q)}|${layer ?? ""}`;
  const companionsId = (id: string) => /^pp-([1-9][0-9]{0,11})$/.exec(id)?.[1];

  /** cached, shared between identical callers at the same moment, never throws */
  function cached(key: string, work: () => Promise<LibraryPlant[] | null>): Promise<LibraryResult> {
    const hit = cache.get(key);
    if (hit && now() - hit.at < KEEP_MS) return Promise.resolve({ plants: hit.plants.map((p) => ({ ...p })) });
    if (hit) cache.delete(key);
    const mine = running.get(key);
    if (mine) return mine;
    const p = (async (): Promise<LibraryResult> => {
      try {
        const plants = await work();
        if (!plants) return { plants: [], offline: true };
        remember(key, plants);
        return { plants: plants.map((x) => ({ ...x })) };
      } catch {
        return { plants: [], offline: true };
      } finally {
        running.delete(key);
      }
    })();
    running.set(key, p);
    return p;
  }

  return {
    search(q, layer) {
      const nq = normalizeQuery(q);
      const e = env();
      if (!e.PERMAPEOPLE_KEY_ID || !e.PERMAPEOPLE_KEY_SECRET) return Promise.resolve({ plants: [], offline: true });
      return cached(searchKey(q, layer), async () => {
        const facet = layer ? permapeopleLayer(layer) : undefined;
        const path = `/search?q=${encodeURIComponent(nq)}&per_page=40${facet ? `&Layer=${encodeURIComponent(facet)}` : ""}`;
        const list = listOf(await get(path));
        if (!list) return null;
        const seen = new Set<string>();
        const main: LibraryPlant[] = [];
        const varieties: LibraryPlant[] = [];
        for (const raw of list) {
          const p = fromPermapeople(raw);
          if (!p || seen.has(p.id)) continue;
          seen.add(p.id);
          (isVariety(raw) ? varieties : main).push(p);
        }
        const order = (a: LibraryPlant, b: LibraryPlant) => {
          const by = rank(a, nq) - rank(b, nq);
          if (by) return by;
          // with no facet word for the layer (mushrooms, water), the ones that say so come first
          return layer ? Number(b.layer === layer) - Number(a.layer === layer) : 0;
        };
        const pool = main.length ? main : varieties;
        return pool.sort(order).slice(0, SEARCH_MAX);
      });
    },
    companions(id) {
      const m = /^pp-([1-9][0-9]{0,11})$/.exec(id);
      if (!m) return Promise.resolve({ plants: [] });
      const e = env();
      if (!e.PERMAPEOPLE_KEY_ID || !e.PERMAPEOPLE_KEY_SECRET) return Promise.resolve({ plants: [], offline: true });
      return cached(`c|${m[1]}`, async () => {
        const list = listOf(await get(`/plants/${m[1]}/companions`));
        if (!list) return null;
        const seen = new Set<string>();
        const out: LibraryPlant[] = [];
        for (const raw of list) {
          const p = fromPermapeople(raw);
          if (!p || seen.has(p.id) || p.id === id) continue;
          seen.add(p.id);
          out.push(p);
          if (out.length >= COMPANIONS_MAX) break;
        }
        return out;
      });
    },
    knowsSearch: (q, layer) => knows(searchKey(q, layer)),
    knowsCompanions: (id) => {
      const n = companionsId(id);
      return n !== undefined && knows(`c|${n}`);
    },
  };
}

export interface LibraryRouteDeps {
  library: LibraryClient;
  /** throws when the caller has no open design; answers the design's id */
  designOf: (req: Request) => Promise<string>;
  route: (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: () => void) => void;
  fail: (res: Response, code: "bad" | "slow-down") => void;
  /**
   * count one hit for this design and the caller's address (Fix-S, QA2-06); true when over a limit. `kept`: the
   * answer is already here and costs no outside call, so the address's budget is not spent on it.
   */
  over: (designId: string, req: Request, kept?: boolean) => boolean;
}

const one = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** the two routes; mount them on the wedding router before its catch-all */
export function addLibraryRoutes(router: Router, d: LibraryRouteDeps): void {
  const answer = (res: Response, r: LibraryResult) => {
    const body: LibraryAnswer = { plants: r.plants, ...(r.offline ? { offline: true as const } : {}), credit: LIBRARY_CREDIT };
    res.json(body);
  };

  router.get(
    "/library/plants",
    d.route(async (req, res) => {
      const design = await d.designOf(req);
      const q = one(req.query.q)?.trim();
      // eslint-disable-next-line no-control-regex
      if (!q || q.length < 2 || q.length > 60 || /[\u0000-\u001f\u007f]/.test(q)) return d.fail(res, "bad");
      let layer: Layer | undefined;
      if (req.query.layer !== undefined) {
        const l = one(req.query.layer);
        if (!l || !/^[1-9]$/.test(l)) return d.fail(res, "bad");
        layer = Number(l) as Layer;
      }
      if (d.over(design, req, d.library.knowsSearch?.(q, layer) ?? false)) return d.fail(res, "slow-down");
      answer(res, await d.library.search(q, layer));
    }),
  );

  router.get(
    "/library/plants/:id/companions",
    d.route(async (req, res) => {
      const design = await d.designOf(req);
      const id = req.params.id;
      if (typeof id !== "string" || !LIBRARY_ID.test(id)) return d.fail(res, "bad");
      if (d.over(design, req, d.library.knowsCompanions?.(id) ?? false)) return d.fail(res, "slow-down");
      answer(res, await d.library.companions(id));
    }),
  );
}

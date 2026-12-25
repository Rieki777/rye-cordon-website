/*
 * The shared trail: anonymous plantings from every visitor, so the forest on
 * the home page is a little bit multiplayer.
 *
 * POST /api/trail  { plants: [{ id, u, v }], first?: true, p?: garden }
 *                  A visitor's new plantings (up to 10 per call). No names, no
 *                  cookies, no IPs stored: only which plant and where on the
 *                  painting. `first` marks a visitor's first ever planting, so
 *                  we can count travelers without tracking anyone.
 * GET  /api/trail?p=roles  { plants, travelers, recent: [{ id, u, v }] }
 *                  Totals plus a sample of recent plantings in that page's
 *                  garden to draw faintly (no p = the home page).
 *
 * State lives in memory and is saved to storage (trail/state.json, outside the
 * public /storage prefix) at most every 30 seconds.
 */

import type { Express, Request, Response } from "express";
import { z } from "zod";
import { GARDENS } from "@shared/gardens";
import { readSaved } from "./savedState";
import { getText, put } from "./voiceQuest";

const KEY = "trail/state.json";
const RECENT = 160;

export type TrailPlant = { id: string; u: number; v: number };
/** recent = the home page's garden; lands = every other page's garden */
export type TrailState = { plants: number; travelers: number; recent: TrailPlant[]; lands: Record<string, TrailPlant[]> };
const landSchema = z.enum(GARDENS);

const plantSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
  u: z.number().min(0).max(1),
  v: z.number().min(0).max(1),
});
const postSchema = z.object({ plants: z.array(plantSchema).min(1).max(10), first: z.boolean().optional(), p: landSchema.optional() });

/** fold new plantings into the state (pure, for tests) */
export function addPlantings(state: TrailState, plants: TrailPlant[], first: boolean, land = "home"): TrailState {
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  const more = (list: TrailPlant[]) => [...list, ...plants.map((p) => ({ id: p.id, u: round(p.u), v: round(p.v) }))].slice(-RECENT);
  const totals = { plants: state.plants + plants.length, travelers: state.travelers + (first ? 1 : 0) };
  if (land === "home") return { ...state, ...totals, recent: more(state.recent) };
  return { ...state, ...totals, lands: { ...state.lands, [land]: more(state.lands[land] ?? []) } };
}

/** the sample of recent plantings in one garden */
export function recentOn(state: TrailState, land = "home"): TrailPlant[] {
  return land === "home" ? state.recent : (state.lands[land] ?? []);
}

/** keep only well formed state (storage is untrusted) */
export function cleanTrail(raw: unknown): TrailState {
  const empty: TrailState = { plants: 0, travelers: 0, recent: [], lands: {} };
  if (!raw || typeof raw !== "object") return empty;
  const r = raw as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const list = (x: unknown) =>
    Array.isArray(x) ? x.map((p) => plantSchema.safeParse(p)).filter((p) => p.success).map((p) => p.data!).slice(-RECENT) : [];
  const lands: Record<string, TrailPlant[]> = {};
  const rl = r.lands && typeof r.lands === "object" ? (r.lands as Record<string, unknown>) : {};
  for (const land of GARDENS) {
    if (land === "home") continue;
    const l = list(rl[land]);
    if (l.length) lands[land] = l;
  }
  return { plants: n(r.plants), travelers: n(r.travelers), recent: list(r.recent), lands };
}

const EMPTY: TrailState = { plants: 0, travelers: 0, recent: [], lands: {} };
let state: TrailState = EMPTY;
let loaded = false;
let loading: Promise<void> | null = null;
// plantings that arrived while the saved forest couldn't be read: they join it as soon as it can
let waiting: Array<[TrailPlant[], boolean, string]> = [];
let dirty = false;
let saveT: NodeJS.Timeout | null = null;

/** Read the saved forest, once, however many visitors ask at the same time. If it can't be read, the next visit tries again. */
function load(): Promise<void> {
  if (loaded || !process.env.AWS_BUCKET_NAME) return Promise.resolve();
  loading ??= readSaved(() => getText(KEY), cleanTrail, EMPTY)
    .then((saved) => {
      state = waiting.reduce((s, [plants, first, land]) => addPlantings(s, plants, first, land), saved);
      waiting = [];
      loaded = true;
      // what was planted while it couldn't be read is saved now, whether or not anyone plants again
      if (dirty) scheduleSave();
    })
    .catch((e) => console.warn("[Trail] couldn't read the saved forest, trying again on the next visit:", e))
    .finally(() => {
      loading = null;
    });
  return loading;
}

function scheduleSave() {
  dirty = true;
  // never save over a forest that hasn't been read
  if (saveT || !loaded || !process.env.AWS_BUCKET_NAME) return;
  saveT = setTimeout(async () => {
    saveT = null;
    if (!dirty) return;
    dirty = false;
    try {
      await put(KEY, JSON.stringify(state), "application/json");
    } catch (e) {
      console.warn("[Trail] save failed:", e);
      dirty = true;
    }
  }, 30_000);
}

// a light limit per address, kept only in memory
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string, n: number) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 3_600_000) {
    hits.set(ip, { n, t: now });
    return false;
  }
  h.n += n;
  return h.n > 150;
}

export function registerTrailRoutes(app: Express) {
  app.get("/api/trail", async (req: Request, res: Response) => {
    await load();
    const land = landSchema.safeParse(req.query.p);
    res.set("Cache-Control", "public, max-age=60");
    // a sample to draw: the newest 60 in this garden
    res.json({ plants: state.plants, travelers: state.travelers, recent: recentOn(state, land.success ? land.data : "home").slice(-60) });
  });

  app.post("/api/trail", async (req: Request, res: Response) => {
    const parsed = postSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad planting" });
      return;
    }
    // the address the one trusted proxy saw: a header a visitor sends is never believed
    const ip = req.ip || "?";
    if (limited(ip, parsed.data.plants.length)) {
      res.status(429).json({ error: "slow down" });
      return;
    }
    await load();
    const planting: [TrailPlant[], boolean, string] = [parsed.data.plants, !!parsed.data.first, parsed.data.p ?? "home"];
    if (!loaded && process.env.AWS_BUCKET_NAME) waiting = [...waiting, planting].slice(-500);
    state = addPlantings(state, ...planting);
    scheduleSave();
    res.json({ ok: true, plants: state.plants, travelers: state.travelers });
  });
}

/*
 * The shared trail: anonymous plantings from every visitor, so the forest on
 * the home page is a little bit multiplayer.
 *
 * POST /api/trail  { plants: [{ id, u, v }], first?: true, p?: painting }
 *                  A visitor's new plantings (up to 10 per call). No names, no
 *                  cookies, no IPs stored: only which plant and where on the
 *                  painting. `first` marks a visitor's first ever planting, so
 *                  we can count travelers without tracking anyone.
 * GET  /api/trail?p=golden  { plants, travelers, recent: [{ id, u, v }] }
 *                  Totals plus a sample of recent plantings on that painting
 *                  to draw faintly (no p = the home page's coastal land).
 *
 * State lives in memory and is saved to storage (trail/state.json, outside the
 * public /storage prefix) at most every 30 seconds.
 */

import type { Express, Request, Response } from "express";
import { z } from "zod";
import { getText, put } from "./voiceQuest";

const KEY = "trail/state.json";
const RECENT = 160;

export type TrailPlant = { id: string; u: number; v: number };
/** recent = the coastal land (the home page); lands = every other painting */
export type TrailState = { plants: number; travelers: number; recent: TrailPlant[]; lands: Record<string, TrailPlant[]> };
export const TRAIL_LANDS = ["coastal", "golden", "cascadia"] as const;
const landSchema = z.enum(TRAIL_LANDS);

const plantSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
  u: z.number().min(0).max(1),
  v: z.number().min(0).max(1),
});
const postSchema = z.object({ plants: z.array(plantSchema).min(1).max(10), first: z.boolean().optional(), p: landSchema.optional() });

/** fold new plantings into the state (pure, for tests) */
export function addPlantings(state: TrailState, plants: TrailPlant[], first: boolean, land = "coastal"): TrailState {
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  const more = (list: TrailPlant[]) => [...list, ...plants.map((p) => ({ id: p.id, u: round(p.u), v: round(p.v) }))].slice(-RECENT);
  const totals = { plants: state.plants + plants.length, travelers: state.travelers + (first ? 1 : 0) };
  if (land === "coastal") return { ...state, ...totals, recent: more(state.recent) };
  return { ...state, ...totals, lands: { ...state.lands, [land]: more(state.lands[land] ?? []) } };
}

/** the sample of recent plantings on one painting */
export function recentOn(state: TrailState, land = "coastal"): TrailPlant[] {
  return land === "coastal" ? state.recent : (state.lands[land] ?? []);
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
  for (const land of TRAIL_LANDS) {
    if (land === "coastal") continue;
    const l = list(rl[land]);
    if (l.length) lands[land] = l;
  }
  return { plants: n(r.plants), travelers: n(r.travelers), recent: list(r.recent), lands };
}

let state: TrailState = { plants: 0, travelers: 0, recent: [], lands: {} };
let loaded = false;
let dirty = false;
let saveT: NodeJS.Timeout | null = null;

async function load() {
  if (loaded) return;
  loaded = true;
  if (!process.env.AWS_BUCKET_NAME) return;
  try {
    state = cleanTrail(JSON.parse(await getText(KEY)));
  } catch {
    /* nothing saved yet */
  }
}

function scheduleSave() {
  dirty = true;
  if (saveT || !process.env.AWS_BUCKET_NAME) return;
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
    // a sample to draw: the newest 60 on this painting
    res.json({ plants: state.plants, travelers: state.travelers, recent: recentOn(state, land.success ? land.data : "coastal").slice(-60) });
  });

  app.post("/api/trail", async (req: Request, res: Response) => {
    const parsed = postSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "bad planting" });
      return;
    }
    const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.ip || "?";
    if (limited(ip, parsed.data.plants.length)) {
      res.status(429).json({ error: "slow down" });
      return;
    }
    await load();
    state = addPlantings(state, parsed.data.plants, !!parsed.data.first, parsed.data.p ?? "coastal");
    scheduleSave();
    res.json({ ok: true, plants: state.plants, travelers: state.travelers });
  });
}

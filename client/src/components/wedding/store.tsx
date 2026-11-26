/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The wedding store: the one place screens get a wedding from and send
 * changes to. A screen reads `view` (already cut down to what this role may
 * see) and calls `act` with one small step. It never calls fetch itself.
 *
 * Two providers give the same hook:
 *   WeddingProvider  a real wedding, over /api/w, kept fresh by polling
 *   SampleProvider   the sample wedding, changed in memory and never saved
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { applyStep, withLandImage } from "@shared/wedding/apply";
import { demoDocs } from "@shared/wedding/demo";
import { StepError, stepSchema, type Step, type StepErrorCode } from "@shared/wedding/steps";
import type { LibraryAnswer } from "@shared/wedding/library";
import type { Actor, Docs, Links, PlanKind, View, Word } from "@shared/wedding/types";
import { viewFor } from "@shared/wedding/view";
import { GroundContext } from "./map/view";

export type Trouble = StepErrorCode | "closed" | "offline" | "slow-down";
export type Status = "loading" | "ready" | "closed" | "resting" | "gone" | "offline";

/** Kind words for each refusal. Screens show `TROUBLE[error]`. */
export const TROUBLE: Record<Trouble, string> = {
  "not-allowed": "That one is for the couple to do.",
  "not-found": "That is no longer here. Someone may have changed it a moment ago.",
  "not-yours": "That gift is in someone else's hands.",
  taken: "Someone has just taken that one. Have a look at what is still open.",
  full: "This design has as many of those as it can hold.",
  "has-claims": "Someone is already bringing this, so it has to stay for now.",
  bad: "Something in that did not fit. Have another look and try again.",
  resting: "This design is resting for now.",
  closed: "This page has closed. Open your link again to come back in.",
  offline: "No signal just now. Your printed pages have everything you need.",
  "slow-down": "That was a lot at once. Give it a minute and try again.",
};

export interface WeddingCtx {
  view: View;
  /** Take one step. Resolves with what it made, or null when it was refused (`error` then says why). */
  act: (step: Step) => Promise<{ id?: string; deleted?: boolean } | null>;
  /** true while a step is on its way */
  busy: boolean;
  error: Trouble | null;
  clearError: () => void;
  /** The links a partner can copy, as full addresses. */
  links: () => Promise<Links | null>;
  /** Fetch the newest version now. */
  refresh: () => Promise<void>;
  /** Ask for faster or slower refreshing while a screen is open. Returns a function that undoes it. */
  pace: (ms: number) => () => void;
  /**
   * The ground picture under the map, as an address an <image> can show, or
   * null when there is none (or it is still on its way). Pass it to LandMap.
   */
  ground: string | null;
  /**
   * Lay a new ground picture under the map (partners only). Give it a picture
   * already made small by `shrinkPicture`. Resolves false when it was refused.
   * To remove the picture: act({ step: "land.set", image: null }).
   */
  setGround: (picture: { blob: Blob; w: number; h: number }) => Promise<boolean>;
  /**
   * Send a photo to keep with a journal note (give it a picture already made
   * small by `shrinkPicture(file, 1600)`). Resolves with what `journal.add`
   * needs as `photo`, or null when it was refused.
   */
  addPhoto: (picture: { blob: Blob; w: number; h: number }) => Promise<{ id: string; w: number; h: number } | null>;
  /** Fetch one journal photo as an address an <img> can show. The caller revokes it. Null when it cannot be had. */
  photoUrl: (id: string) => Promise<string | null>;
  /**
   * Share this design with everyone (partners only), renew its public copy, or
   * make it private again with null. What becomes public is listed in the
   * commons contract: the map and a few words, never the people.
   */
  share: (input: { title: string; about?: string; by?: string; picture?: boolean } | null) => Promise<boolean>;
  /**
   * Which wild neighbors have been recorded near this land (from GBIF, by the
   * rounded place). `offline` means it could not be asked. The sample is always offline.
   */
  neighbors: () => Promise<{ seen: Record<string, number>; credit: string; offline?: true }>;
  /**
   * Ask the open data about a place (partners only): its ecoregion, climate,
   * rain, frost, wind and hardiness zone. The pin is rounded to about ten
   * kilometers before it is kept. Resolves false when it could not be done.
   * To forget the place: findPlace(null).
   */
  findPlace: (pin: { lat: number; lon: number } | null, opts?: { exact?: { lat: number; lon: number } }) => Promise<boolean>;
  /**
   * Look a plant up by name in the open plant library (Permapeople.org,
   * CC BY-SA 4.0). `offline` in the answer means the library could not be
   * reached: fall back to our own plants. The sample is always offline.
   */
  library: (q: string, layer?: number) => Promise<LibraryAnswer>;
  /** true in the sample wedding: everything works, nothing is saved */
  sample: boolean;
  /** the start of every address in this wedding: "/w/abc123" or "/games/wedding/sample" */
  base: string;
}

const Ctx = createContext<WeddingCtx | null>(null);

export function useWedding(): WeddingCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useWedding needs a WeddingProvider or SampleProvider above it");
  return c;
}

/** While mounted, refresh every `ms` (the design uses 4000, the wedding day 2500). */
export function usePace(ms: number) {
  const { pace } = useWedding();
  useEffect(() => pace(ms), [pace, ms]);
}

/* ---------------- talking to the server ---------------- */

type Reply<T> = { ok: true; data: T; status: number } | { ok: false; error: Trouble; status: number };

/** Browsers send a keepalive request only when its body is under 64 KB, so only small steps ask for it. */
export function keepsAlive(path: string, json: string | undefined): boolean {
  // a letter can take up to three bytes, so 20,000 letters stay under the limit
  return path === "/do" && json !== undefined && json.length < 20_000;
}

async function call<T>(method: "GET" | "POST", path: string, sid: string | null, body?: unknown): Promise<Reply<T>> {
  try {
    const json = body !== undefined ? JSON.stringify(body) : undefined;
    const res = await fetch(`/api/w${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        "X-Wedding": sid ?? "new",
      },
      body: json,
      // a small step outlives the page, so words kept as a tab closes still arrive
      keepalive: keepsAlive(path, json),
    });
    if (res.status === 204) return { ok: true, data: undefined as T, status: 204 };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      const code = (data.error ?? (res.status === 401 ? "closed" : res.status === 429 ? "slow-down" : "bad")) as Trouble;
      return { ok: false, error: code in TROUBLE ? code : "bad", status: res.status };
    }
    return { ok: true, data: data as T, status: res.status };
  } catch {
    return { ok: false, error: "offline", status: 0 };
  }
}

export interface NewWeddingInput {
  /** "land" begins a land design with no wedding around it. Absent means a wedding. */
  kind?: PlanKind;
  /** a land design's name */
  name?: string;
  /** already a couple, now marrying a land */
  together?: boolean;
  a: { word: Word; name?: string };
  b: { word: Word; name?: string };
  ownWords?: string;
  email?: string;
  /** honeypot: stays empty */
  company?: string;
  startedAt?: number;
}

/** The calls that happen before there is a wedding to provide. */
export const weddingApi = {
  create: (input: NewWeddingInput) => call<{ sid: string; view: View; links: Links }>("POST", "", null, input),
  open: (how: { key: string } | { magic: string }) => call<{ sid: string; view: View }>("POST", "/open", null, how),
  magic: (email: string) => call<{ ok: true }>("POST", "/magic", null, { email }),
  report: (sid: string, reason: string) => call<{ ok: true }>("POST", "/report", sid, { reason }),
};

/** A full address for a key: what a person copies and sends. */
export const linkFor = (key: string) => `${window.location.origin}/w#${key}`;

/**
 * Read the key out of a wedding link's address ("/w#<key>" or "/w#m.<token>").
 * The part after # never reaches the server on its own.
 */
export function keyFromHash(hash: string): { key: string } | { magic: string } | null {
  const h = hash.replace(/^#/, "").trim();
  if (!h) return null;
  if (h.startsWith("m.")) return { magic: h.slice(2) };
  return /^[A-Za-z0-9_-]{16,64}$/.test(h) ? { key: h } : null;
}

const versions = (v: View["v"]) => [v.plan, v.circle, v.day, v.after, ...(v.couple !== undefined ? [v.couple] : [])].join(".");

/**
 * The newest view of each wedding this tab has seen, by sid. The page that
 * creates or opens a wedding puts the first one here, so the first screen
 * draws without a second fetch, and the provider keeps it current after that.
 */
export const firstViews = new Map<string, View>();

/* ---------------- a real wedding ---------------- */

export function WeddingProvider({
  sid,
  first,
  children,
  fallback,
  onMoved,
}: {
  sid: string;
  /** called with the new sid when a partner replaces their own link */
  onMoved?: (sid: string) => void;
  /** the view that came back from create or open, to skip the first fetch */
  first?: View;
  children: ReactNode;
  /** what to show while loading, or when the wedding is closed, resting, gone or out of reach */
  fallback: (status: Exclude<Status, "ready">) => ReactNode;
}) {
  const [view, setView] = useState<View | null>(first ?? null);
  const [status, setStatus] = useState<Status>(first ? "ready" : "loading");
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<Trouble | null>(null);
  const viewRef = useRef<View | null>(first ?? null);
  const paces = useRef<number[]>([]);
  const [tick, setTick] = useState(8000);

  const take = useCallback(
    (v: View) => {
      viewRef.current = v;
      // keep the newest view at hand, so a remount never starts from an old one
      firstViews.set(sid, v);
      setView(v);
      setStatus("ready");
    },
    [sid],
  );

  // once a design is deleted it stays deleted on this screen: no later poll may call it "closed"
  const goneRef = useRef(false);

  const refresh = useCallback(async () => {
    if (goneRef.current) return;
    const have = viewRef.current;
    const r = await call<View>("GET", have ? `/me?v=${versions(have.v)}` : "/me", sid);
    // an answer that was already on its way when the design was deleted changes nothing
    if (goneRef.current) return;
    if (r.ok) {
      if (r.status !== 204) take(r.data);
      else setStatus("ready");
      return;
    }
    if (r.error === "offline") {
      // keep showing what we have; a guest at dawn may be out of signal
      if (!have) setStatus("offline");
      return;
    }
    setStatus(r.error === "closed" ? "closed" : r.error === "resting" ? "resting" : r.status === 404 ? "gone" : have ? "ready" : "closed");
  }, [sid, take]);

  // the first load, then steady polling that rests while the tab is hidden
  useEffect(() => {
    void refresh();
    let t: number | undefined;
    const loop = () => {
      t = window.setTimeout(async () => {
        if (!document.hidden) await refresh();
        loop();
      }, tick);
    };
    loop();
    const onShow = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh, tick]);

  const pace = useCallback((ms: number) => {
    paces.current.push(ms);
    setTick(Math.min(...paces.current));
    return () => {
      const i = paces.current.indexOf(ms);
      if (i >= 0) paces.current.splice(i, 1);
      setTick(paces.current.length ? Math.min(...paces.current) : 8000);
    };
  }, []);

  const act = useCallback<WeddingCtx["act"]>(
    async (step) => {
      setBusy((n) => n + 1);
      setError(null);
      const r = await call<{ view?: View; id?: string; deleted?: boolean; sid?: string }>("POST", "/do", sid, step);
      setBusy((n) => n - 1);
      if (!r.ok) {
        setError(r.error);
        if (r.error === "closed") setStatus("closed");
        if (r.error === "resting") setStatus("resting");
        return null;
      }
      if (r.data.deleted) {
        goneRef.current = true;
        setStatus("gone");
        return { deleted: true };
      }
      if (r.data.view) take(r.data.view);
      // a partner who replaced their own link now lives at a new address
      if (r.data.sid && r.data.sid !== sid) {
        if (r.data.view) firstViews.set(r.data.sid, r.data.view);
        onMoved?.(r.data.sid);
      }
      return { id: r.data.id };
    },
    [sid, take, onMoved],
  );

  const links = useCallback(async () => {
    const r = await call<Links>("GET", "/links", sid);
    return r.ok ? r.data : null;
  }, [sid]);

  const findPlace = useCallback<WeddingCtx["findPlace"]>(
    async (pin, opts) => {
      setError(null);
      setBusy((n) => n + 1);
      // the exact spot goes along only when the person ticked the box: it is used once for the slope and never kept
      const r = await call<{ view: View }>("POST", "/place", sid, pin ? { lat: pin.lat, lon: pin.lon, ...(opts?.exact ? { exact: opts.exact } : {}) } : { forget: true });
      setBusy((n) => n - 1);
      if (!r.ok) {
        setError(r.error);
        return false;
      }
      take(r.data.view);
      return true;
    },
    [sid, take],
  );

  const addPhoto = useCallback<WeddingCtx["addPhoto"]>(
    async ({ blob, w, h }) => {
      setError(null);
      setBusy((n) => n + 1);
      try {
        const res = await fetch(`/api/w/photo?w=${Math.round(w)}&h=${Math.round(h)}`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": blob.type || "image/jpeg", "X-Wedding": sid },
          body: blob,
        });
        const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
        if (!res.ok || !data.id) {
          const code = (data.error ?? (res.status === 401 ? "closed" : res.status === 429 ? "slow-down" : "bad")) as Trouble;
          setError(code in TROUBLE ? code : "bad");
          return null;
        }
        return { id: data.id, w: Math.round(w), h: Math.round(h) };
      } catch {
        setError("offline");
        return null;
      } finally {
        setBusy((n) => n - 1);
      }
    },
    [sid],
  );

  const photoUrl = useCallback<WeddingCtx["photoUrl"]>(
    async (id) => {
      try {
        const res = await fetch(`/api/w/photo/${encodeURIComponent(id)}`, { credentials: "same-origin", headers: { "X-Wedding": sid } });
        return res.ok ? URL.createObjectURL(await res.blob()) : null;
      } catch {
        return null;
      }
    },
    [sid],
  );

  const share = useCallback<WeddingCtx["share"]>(
    async (input) => {
      setError(null);
      setBusy((n) => n + 1);
      const r = await call<{ view: View }>("POST", "/share", sid, input ?? { off: true });
      setBusy((n) => n - 1);
      if (!r.ok) {
        setError(r.error);
        return false;
      }
      take(r.data.view);
      return true;
    },
    [sid, take],
  );

  const neighbors = useCallback<WeddingCtx["neighbors"]>(async () => {
    const r = await call<{ seen: Record<string, number>; credit: string; offline?: true }>("GET", "/neighbors", sid);
    return r.ok && r.data ? r.data : { seen: {}, credit: "", offline: true as const };
  }, [sid]);

  const library = useCallback<WeddingCtx["library"]>(
    async (q, layer) => {
      const r = await call<LibraryAnswer>("GET", `/library/plants?q=${encodeURIComponent(q)}${layer ? `&layer=${layer}` : ""}`, sid);
      return r.ok && r.data ? r.data : OFFLINE;
    },
    [sid],
  );

  // the ground picture: fetched with the wedding's own header, then shown from memory
  const imageId = view?.plan.land.image?.id ?? null;
  const [ground, setGroundUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!imageId) {
      setGroundUrl(null);
      return;
    }
    let live = true;
    let made: string | null = null;
    void (async () => {
      try {
        const res = await fetch(`/api/w/image/${imageId}`, { credentials: "same-origin", headers: { "X-Wedding": sid } });
        if (!res.ok || !live) return;
        made = URL.createObjectURL(await res.blob());
        if (live) setGroundUrl(made);
        else URL.revokeObjectURL(made);
      } catch {
        /* out of signal: the map simply shows no picture */
      }
    })();
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [imageId, sid]);

  const setGround = useCallback<WeddingCtx["setGround"]>(
    async ({ blob, w, h }) => {
      setError(null);
      setBusy((n) => n + 1);
      try {
        const res = await fetch(`/api/w/image?w=${Math.round(w)}&h=${Math.round(h)}`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": blob.type || "image/jpeg", "X-Wedding": sid },
          body: blob,
        });
        const data = (await res.json().catch(() => ({}))) as { view?: View; error?: string };
        if (!res.ok || !data.view) {
          const code = (data.error ?? (res.status === 401 ? "closed" : res.status === 429 ? "slow-down" : "bad")) as Trouble;
          setError(code in TROUBLE ? code : "bad");
          return false;
        }
        take(data.view);
        return true;
      } catch {
        setError("offline");
        return false;
      } finally {
        setBusy((n) => n - 1);
      }
    },
    [sid, take],
  );

  const value = useMemo<WeddingCtx | null>(
    () =>
      view
        ? { view, act, busy: busy > 0, error, clearError: () => setError(null), links, refresh, pace, ground, setGround, library, findPlace, share, neighbors, addPhoto, photoUrl, sample: false, base: `/w/${sid}` }
        : null,
    [view, act, busy, error, links, refresh, pace, ground, setGround, library, findPlace, share, neighbors, addPhoto, photoUrl, sid],
  );

  if (status === "closed" || status === "resting" || status === "gone") return <>{fallback(status)}</>;
  // out of signal with a wedding already loaded: keep showing it
  if (!value) return <>{fallback(status === "offline" ? "offline" : "loading")}</>;
  return (
    <Ctx.Provider value={value}>
      <GroundContext.Provider value={ground}>{children}</GroundContext.Provider>
    </Ctx.Provider>
  );
}

/* ---------------- the sample wedding ---------------- */

export type SampleAs = "partner" | "household" | "elder";

/** The sample wedding as this tab has changed it. Gone on reload. */
let sampleDocs: Docs | null = null;
let sampleGround: string | null = null;
const OFFLINE: LibraryAnswer = { plants: [], offline: true, credit: "" };
const samplePhotos = new Map<string, Blob>();
let sampleIds = 0;

function sampleActor(docs: Docs, as: SampleAs): Actor {
  if (as === "elder") return { role: "elder", guestId: "sample-elder" };
  if (as === "household") {
    const h = docs.circle.households[0];
    return h ? { role: "household", householdId: h.id, guestId: "sample-guest" } : { role: "guest", guestId: "sample-guest" };
  }
  return { role: "partner", seat: "a", guestId: "sample-couple" };
}

/** The sample wedding. `as` lets a visitor see it as the couple, as an invited household or as an elder. */
export function SampleProvider({ as = "partner", children, base = "/games/wedding/sample" }: { as?: SampleAs; children: ReactNode; base?: string }) {
  // one sample for the whole tab: what you do as a household is there when you look again as the couple
  const docs = useRef<Docs>((sampleDocs ??= demoDocs()));
  const actor = useMemo(() => sampleActor(docs.current, as), [as]);
  const [view, setView] = useState<View>(() => viewFor(docs.current, actor));
  const [error, setError] = useState<Trouble | null>(null);

  useEffect(() => setView(viewFor(docs.current, actor)), [actor]);

  const act = useCallback<WeddingCtx["act"]>(
    async (raw) => {
      setError(null);
      const parsed = stepSchema.safeParse(raw);
      if (!parsed.success) {
        setError("bad");
        return null;
      }
      try {
        const done = applyStep(docs.current, parsed.data, actor, {
          now: new Date().toISOString(),
          id: () => `s${(++sampleIds).toString(36).padStart(5, "0")}`,
        });
        if (done.deleteNow) return { deleted: true };
        docs.current = sampleDocs = done.docs;
        setView(viewFor(done.docs, actor));
        return { id: done.id };
      } catch (e) {
        setError(e instanceof StepError ? e.code : "bad");
        return null;
      }
    },
    [actor],
  );

  // the sample's ground picture never leaves this tab
  const [ground, setGroundUrl] = useState<string | null>(() => (docs.current.plan.land.image ? sampleGround : null));
  useEffect(() => {
    if (!view.plan.land.image && ground) setGroundUrl(null);
  }, [view.plan.land.image, ground]);
  const setGround = useCallback<WeddingCtx["setGround"]>(
    async ({ blob, w, h }) => {
      if (actor.role !== "partner") return false;
      if (sampleGround) URL.revokeObjectURL(sampleGround);
      sampleGround = URL.createObjectURL(blob);
      docs.current = sampleDocs = withLandImage(docs.current, { id: `s${(++sampleIds).toString(36).padStart(5, "0")}`, pxW: Math.round(w), pxH: Math.round(h) }, { now: new Date().toISOString(), id: () => "" });
      setView(viewFor(docs.current, actor));
      setGroundUrl(sampleGround);
      return true;
    },
    [actor],
  );

  const value = useMemo<WeddingCtx>(
    () => ({
      view,
      act,
      ground,
      setGround,
      library: async () => OFFLINE,
      // the sample has no server to ask, so it cannot look a place up
      findPlace: async () => false,
      share: async () => false,
      neighbors: async () => ({ seen: {}, credit: "", offline: true as const }),
      // the sample keeps a photo in this tab only
      addPhoto: async ({ blob, w, h }) => {
        const id = `s${(++sampleIds).toString(36).padStart(5, "0")}`;
        samplePhotos.set(id, blob);
        return { id, w: Math.round(w), h: Math.round(h) };
      },
      photoUrl: async (id) => {
        const b = samplePhotos.get(id);
        return b ? URL.createObjectURL(b) : null;
      },
      busy: false,
      error,
      clearError: () => setError(null),
      links: async () => ({ me: "sample-link", elder: "sample-elder-link", guest: "sample-guest-link", households: {} }),
      refresh: async () => {},
      pace: () => () => {},
      sample: true,
      base,
    }),
    [view, act, error, base, ground, setGround],
  );

  return (
    <Ctx.Provider value={value}>
      <GroundContext.Provider value={ground}>{children}</GroundContext.Provider>
    </Ctx.Provider>
  );
}

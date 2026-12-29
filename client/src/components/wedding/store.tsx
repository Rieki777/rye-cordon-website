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
import { applyStep, HasGrove, withLandImage } from "@shared/wedding/apply";
import { sampleDocs } from "@shared/wedding/demo";
import { StepError, stepSchema, type Step } from "@shared/wedding/steps";
import type { LibraryAnswer } from "@shared/wedding/library";
import type { Actor, Docs, Links, View } from "@shared/wedding/types";
import { viewFor } from "@shared/wedding/view";
import { GroundContext } from "./map/view";

export type Status = "loading" | "ready" | "closed" | "resting" | "gone" | "offline";

/** Kind words for each refusal. Screens show `TROUBLE[error]`. */
export const TROUBLE: Record<Trouble, string> = {
  "not-allowed": "Only the people designing this land can do that one.",
  "not-found": "That is no longer here. Someone may have changed it a moment ago.",
  "not-yours": "That gift is in someone else's hands.",
  taken: "Someone has just taken that one. Have a look at what is still open.",
  full: "This design has as many of those as it can hold.",
  "has-claims": "Someone is already bringing this, so it has to stay for now.",
  bad: "Something in that did not fit. Have another look and try again.",
  resting: "This design is resting for now. Come back to the same link later.",
  closed: "This page has closed. Open your link again to come back in.",
  offline: "That did not reach me. Check your connection and try again in a moment.",
  "slow-down": "That was a lot at once. Give it a minute and try again.",
  "your-share": "You have added as many of those as one person can here. Thank you for every one.",
  "day-full": "That is as many photos as can be sent from this connection today. Try again tomorrow.",
  "hidden-full": "As many rhymes are hidden as I can keep, so this one stays on the wall. To hide it, first remove a hidden one for good, or show one again.",
  "has-grove": "This design already has a family grove, and it can have only one. You can move the one that is there, or change its size in its details.",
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
  /** lane 6b: the written reading (partners only): whether it is set up here, and asking for one. The sample has none. */
  reading: ReadingApi;
  /** true in the sample wedding: everything works, nothing is saved */
  sample: boolean;
  /** the start of every address in this wedding: "/w/abc123" or "/games/wedding/sample" */
  base: string;
  /** the end of every address, set only in the sample seen as a household or an elder: "?as=household" keeps that view from tap to tap */
  suffix?: string;
}

/** lane 6b: the written reading's route (server/wedding/reading.ts). */
export interface ReadingApi {
  /** null when it could not be asked */
  status: () => Promise<{ setUp: boolean; asked: number; today: number; ever: number; perDay: number } | null>;
  /** ask for a reading from these charts; on success the view it returns is taken. `refused` is a READING.refused key. */
  write: (charts: { a: unknown; b?: unknown }) => Promise<{ ok: true } | { ok: false; refused: string }>;
}

const NO_READING: ReadingApi = {
  status: async () => ({ setUp: false, asked: 0, today: 0, ever: 0, perDay: 0 }),
  write: async () => ({ ok: false, refused: "not-set-up" }),
};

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

// the request helper and the calls before a wedding live in api.ts, light enough for the page that opens a link
import { call, firstViews, type Trouble } from "./api";
import { GIVE_UP_MS, isOlder, maySend, nextDelay } from "./poll";
export { call, firstViews, keepsAlive, keyFromHash, linkFor, weddingApi, type NewWeddingInput, type Trouble } from "./api";

const versions = (v: View["v"]) => [v.plan, v.circle, v.day, v.after, ...(v.couple !== undefined ? [v.couple] : [])].join(".");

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

  // the polls still on their way, by when each was sent
  const inFlight = useRef<number[]>([]);

  /** Ask for anything newer. True when the answer changed what this screen holds. */
  const refresh = useCallback(async (): Promise<boolean> => {
    if (goneRef.current) return false;
    const have = viewRef.current;
    const sent = Date.now();
    inFlight.current.push(sent);
    let r: Awaited<ReturnType<typeof call<View>>>;
    try {
      r = await call<View>("GET", have ? `/me?v=${versions(have.v)}` : "/me", sid, undefined, { timeoutMs: GIVE_UP_MS });
    } finally {
      const i = inFlight.current.indexOf(sent);
      if (i >= 0) inFlight.current.splice(i, 1);
    }
    // an answer that was already on its way when the design was deleted changes nothing
    if (goneRef.current) return false;
    if (r.ok) {
      if (r.status === 204 || !r.data?.v) {
        setStatus("ready");
        return false;
      }
      // a slow answer that left the server before the one on screen is dropped, so the screen never steps back
      if (isOlder(r.data.v, viewRef.current?.v)) return false;
      const changed = !viewRef.current || versions(r.data.v) !== versions(viewRef.current.v);
      take(r.data);
      return changed;
    }
    if (r.error === "offline") {
      // keep showing what we have; a guest at dawn may be out of signal
      if (!have) setStatus("offline");
      return false;
    }
    setStatus(r.error === "closed" ? "closed" : r.error === "resting" ? "resting" : r.status === 404 ? "gone" : have ? "ready" : "closed");
    return false;
  }, [sid, take]);

  // the first load, then steady polling that rests while the tab is hidden. A poll goes out on time even while
  // a slow one is still on its way (see poll.ts), and the next look comes sooner after a change.
  useEffect(() => {
    let stopped = false;
    let t: number | undefined;
    const schedule = (ms: number) => {
      window.clearTimeout(t);
      t = window.setTimeout(beat, ms);
    };
    const beat = () => {
      if (stopped) return;
      if (document.hidden || !maySend(Date.now(), inFlight.current, tick)) return schedule(tick);
      schedule(tick);
      void refresh().then(
        (changed) => {
          if (!stopped && changed) schedule(nextDelay(tick, true));
        },
        () => {},
      );
    };
    beat();
    const onShow = () => {
      if (!document.hidden) beat();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      stopped = true;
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

  const reading = useMemo<ReadingApi>(
    () => ({
      status: async () => {
        const r = await call<{ setUp: boolean; asked: number; today: number; ever: number; perDay: number }>("GET", "/reading", sid);
        return r.ok ? r.data : null;
      },
      write: async (charts) => {
        try {
          // a reading takes about a minute: no keepalive, and the server's own time limit ends it
          const res = await fetch("/api/w/reading", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-Wedding": sid },
            body: JSON.stringify({ charts }),
          });
          const data = (await res.json().catch(() => ({}))) as { view?: View; refused?: string };
          if (res.ok && data.view) {
            take(data.view);
            return { ok: true as const };
          }
          return { ok: false as const, refused: data.refused ?? (res.status === 429 ? "day-limit" : "unavailable") };
        } catch {
          return { ok: false as const, refused: "offline" };
        }
      },
    }),
    [sid, take],
  );

  const value = useMemo<WeddingCtx | null>(
    () =>
      view
        ? { view, act, busy: busy > 0, error, clearError: () => setError(null), links, refresh: async () => void (await refresh()), pace, ground, setGround, library, findPlace, share, neighbors, addPhoto, photoUrl, reading, sample: false, base: `/w/${sid}` }
        : null,
    [view, act, busy, error, links, refresh, pace, ground, setGround, library, findPlace, share, neighbors, addPhoto, photoUrl, reading, sid],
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
let keptSample: Docs | null = null;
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

/** The sample's clock stops on the eve of its day: whenever a visitor walks through it, its wedding is still to come and can be answered. */
export function sampleNow(day: string | undefined): string {
  const now = new Date().toISOString();
  return day && now.slice(0, 10) >= day ? new Date(Date.parse(`${day}T12:00:00.000Z`) - 86_400_000).toISOString() : now;
}

/** The sample wedding. `as` lets a visitor see it as the couple, as an invited household or as an elder. */
export function SampleProvider({ as = "partner", children, base = "/games/wedding/sample" }: { as?: SampleAs; children: ReactNode; base?: string }) {
  // one sample for the whole tab: what you do as a household is there when you look again as the couple
  const docs = useRef<Docs>((keptSample ??= sampleDocs()));
  const actor = useMemo(() => sampleActor(docs.current, as), [as]);
  const [view, setView] = useState<View>(() => viewFor(docs.current, actor));
  const [error, setError] = useState<Trouble | null>(null);

  // what was pressed or typed a moment before the visitor changed sides is kept as the last view goes, so it is read here
  useEffect(() => {
    docs.current = keptSample ?? docs.current;
    setView(viewFor(docs.current, actor));
  }, [actor]);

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
          now: sampleNow(docs.current.day.date),
          id: () => `s${(++sampleIds).toString(36).padStart(5, "0")}`,
        });
        if (done.deleteNow) return { deleted: true };
        docs.current = keptSample = done.docs;
        setView(viewFor(done.docs, actor));
        return { id: done.id };
      } catch (e) {
        setError(e instanceof HasGrove ? e.key : e instanceof StepError ? e.code : "bad");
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
      docs.current = keptSample = withLandImage(docs.current, { id: `s${(++sampleIds).toString(36).padStart(5, "0")}`, pxW: Math.round(w), pxH: Math.round(h) }, { now: new Date().toISOString(), id: () => "" });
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
      // the sample has no server, so it cannot ask for a reading
      reading: NO_READING,
      sample: true,
      base,
      suffix: as === "partner" ? "" : `?as=${as}`,
    }),
    [view, act, error, base, as, ground, setGround],
  );

  return (
    <Ctx.Provider value={value}>
      <GroundContext.Provider value={ground}>{children}</GroundContext.Provider>
    </Ctx.Provider>
  );
}

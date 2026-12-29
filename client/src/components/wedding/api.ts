/*
 * The few calls that happen before there is a wedding to provide (create,
 * open a link, a sign-in email, a report), and the one request helper the
 * store uses for everything. Kept apart from store.tsx and as light as it
 * can be, so a page that only opens a link can send its request at once,
 * without first loading the reducer, the plants and the map. store.tsx
 * re-exports all of it, so screens keep importing from the store.
 */

import type { StepErrorCode } from "@shared/wedding/steps";
import type { Links, PlanKind, View, Word } from "@shared/wedding/types";

/**
 * `your-share`: a guest or household has added as many of a thing as one person may; `day-full`: one connection has sent as many photos as it may today;
 * `hidden-full`: as many rhymes are hidden as are kept, so another cannot be hidden; `has-grove`: the design already has its family grove.
 */
export type Trouble = StepErrorCode | "closed" | "offline" | "slow-down" | "your-share" | "day-full" | "hidden-full" | "has-grove";

/** Every refusal the screens have words for (the words are TROUBLE in store.tsx). */
const KNOWN = new Set<string>(["not-allowed", "not-found", "not-yours", "taken", "full", "has-claims", "bad", "resting", "closed", "offline", "slow-down", "your-share", "day-full", "hidden-full", "has-grove"]);

export type Reply<T> = { ok: true; data: T; status: number } | { ok: false; error: Trouble; status: number };

/** Browsers send a keepalive request only when its body is under 64 KB, so only small steps ask for it. */
export function keepsAlive(path: string, json: string | undefined): boolean {
  // a letter can take up to three bytes, so 20,000 letters stay under the limit
  return path === "/do" && json !== undefined && json.length < 20_000;
}

/** `timeoutMs` gives a request up after that long, as if the network were gone. */
export async function call<T>(method: "GET" | "POST", path: string, sid: string | null, body?: unknown, opts: { timeoutMs?: number } = {}): Promise<Reply<T>> {
  const stop = opts.timeoutMs && typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = stop ? setTimeout(() => stop.abort(), opts.timeoutMs) : undefined;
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
      ...(stop ? { signal: stop.signal } : {}),
    });
    if (res.status === 204) return { ok: true, data: undefined as T, status: 204 };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      const code = data.error ?? (res.status === 401 ? "closed" : res.status === 429 ? "slow-down" : "bad");
      return { ok: false, error: (KNOWN.has(code) ? code : "bad") as Trouble, status: res.status };
    }
    return { ok: true, data: data as T, status: res.status };
  } catch {
    return { ok: false, error: "offline", status: 0 };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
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

/**
 * The newest view of each wedding this tab has seen, by sid. The page that
 * creates or opens a wedding puts the first one here, so the first screen
 * draws without a second fetch, and the provider keeps it current after that.
 */
export const firstViews = new Map<string, View>();

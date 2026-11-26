/*
 * The settlement's calls, as the browser makes them (lane SETTLE). Private
 * calls go to /api/w/settle with the settlement's own cookie named by
 * X-Settlement and, when a design is acting, that design's cookie named by
 * X-Wedding: the same way a design's page talks to its server. The public
 * calls (a listed settlement) send no cookie at all.
 */

import type { PublicDesign } from "@shared/wedding/commons";
import type { PublicSettlement, SettleStep, SettleView } from "@shared/wedding/settlement";

export type SettleTrouble = "bad" | "closed" | "not-allowed" | "not-found" | "full" | "taken" | "resting" | "slow-down" | "private" | "offline" | "server";

export type SettleReply<T> = { ok: true; data: T } | { ok: false; error: SettleTrouble; status: number; found?: string[] };

/** who is asking: the settlement link's session, a design's session, or both */
export interface Asker {
  ssid?: string | null;
  sid?: string | null;
}

const KNOWN = new Set(["bad", "closed", "not-allowed", "not-found", "full", "taken", "resting", "slow-down", "private"]);

async function call<T>(method: "GET" | "POST", path: string, who: Asker, body?: unknown): Promise<SettleReply<T>> {
  try {
    const res = await fetch(`/api/w/settle${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(who.ssid ? { "X-Settlement": who.ssid } : {}),
        ...(who.sid ? { "X-Wedding": who.sid } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; found?: string[] };
    if (!res.ok) {
      const code = data.error && KNOWN.has(data.error) ? data.error : res.status === 429 ? "slow-down" : res.status === 404 ? "not-found" : "server";
      return { ok: false, error: code as SettleTrouble, status: res.status, ...(data.found ? { found: data.found } : {}) };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "offline", status: 0 };
  }
}

export interface Links {
  keeper: string;
  invite: string;
}

export const settleApi = {
  begin: (sid: string, input: { name: string; words?: string; company?: string; startedAt?: number }) => call<{ ssid: string; view: SettleView; links: Links }>("POST", "/new", { sid }, input),
  open: (key: string) => call<{ ssid: string; id: string; view: SettleView }>("POST", "/open", {}, { key }),
  mine: (sid: string) => call<{ settlements: { id: string; name: string; count: number }[] }>("GET", "/mine", { sid }),
  get: (id: string, who: Asker) => call<SettleView>("GET", `/${encodeURIComponent(id)}`, who),
  links: (id: string, who: Asker) => call<Links>("GET", `/${encodeURIComponent(id)}/links`, who),
  act: (id: string, who: Asker, step: SettleStep) => call<{ view: SettleView; id?: string; links?: Links; ssid?: string }>("POST", `/${encodeURIComponent(id)}/do`, who, step),
  join: (id: string, who: Asker, input: { goesBy: string; picture?: boolean; publicMap?: boolean }) => call<{ view: SettleView; domainId: string }>("POST", `/${encodeURIComponent(id)}/join`, who, input),
  send: (id: string, who: Asker, input: { picture?: boolean }) => call<{ view: SettleView }>("POST", `/${encodeURIComponent(id)}/send`, who, input),
  close: (id: string, who: Asker) => call<{ closed: true }>("POST", `/${encodeURIComponent(id)}/close`, who, { confirm: "close" }),
  copy: (id: string, did: string, who: Asker) => call<PublicDesign>("GET", `/${encodeURIComponent(id)}/domains/${encodeURIComponent(did)}`, who),
};

/** A domain's picture, fetched with the asker's headers and handed back as a local address. */
export async function pictureOf(id: string, did: string, who: Asker): Promise<string | null> {
  try {
    const res = await fetch(`/api/w/settle/${encodeURIComponent(id)}/domains/${encodeURIComponent(did)}/picture`, {
      credentials: "same-origin",
      headers: { ...(who.ssid ? { "X-Settlement": who.ssid } : {}), ...(who.sid ? { "X-Wedding": who.sid } : {}) },
    });
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  } catch {
    return null;
  }
}

/* ---------------- the public side ---------------- */

export type PublicAsk<T> = { ok: true; data: T } | { ok: false; status: number };

async function ask<T>(method: "GET" | "POST", path: string, json?: unknown): Promise<PublicAsk<T>> {
  try {
    const res = await fetch(path, { method, credentials: "omit", headers: json !== undefined ? { "Content-Type": "application/json" } : undefined, body: json !== undefined ? JSON.stringify(json) : undefined });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0 };
  }
}

export interface SettlementList {
  settlements: PublicSettlement[];
  total: number;
  page: number;
  pages: number;
}

export const publicSettlements = {
  list: (page = 1) => ask<SettlementList>("GET", `/api/space/settlements${page > 1 ? `?page=${page}` : ""}`),
  one: (pid: string) => ask<PublicSettlement>("GET", `/api/space/settlements/${encodeURIComponent(pid)}`),
  report: (pid: string, reason: string) => ask<{ ok: true }>("POST", `/api/space/settlements/${encodeURIComponent(pid)}/report`, { reason }),
};

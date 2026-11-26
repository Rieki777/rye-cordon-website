/*
 * The public side of the commons, as the browser asks for it: the list of
 * shared designs, one design, and a report. These two public pages have no
 * wedding store and no session, so this one small helper stands in for it.
 * It never sends cookies and never sends a wedding header.
 */

import type { Climate } from "@shared/wedding/types";
import type { IndexEntry, PublicDesign, Thumb } from "@shared/wedding/commons";

export interface DesignLine extends IndexEntry {
  thumb: Thumb | null;
}

export interface DesignList {
  designs: DesignLine[];
  total: number;
  page: number;
  pages: number;
}

export type Asked<T> = { ok: true; data: T } | { ok: false; status: number };

async function ask<T>(method: "GET" | "POST", path: string, json?: unknown): Promise<Asked<T>> {
  try {
    const res = await fetch(path, {
      method,
      credentials: "omit",
      headers: json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: json !== undefined ? JSON.stringify(json) : undefined,
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0 };
  }
}

export interface DesignQuery {
  climate?: Climate | "";
  kind?: "wedding" | "land" | "";
  q?: string;
  page?: number;
}

export function listDesigns(query: DesignQuery): Promise<Asked<DesignList>> {
  const p = new URLSearchParams();
  if (query.climate) p.set("climate", query.climate);
  if (query.kind) p.set("kind", query.kind);
  if (query.q?.trim()) p.set("q", query.q.trim());
  if (query.page && query.page > 1) p.set("page", String(query.page));
  const s = p.toString();
  return ask<DesignList>("GET", `/api/space/designs${s ? `?${s}` : ""}`);
}

export const getDesign = (id: string) => ask<PublicDesign>("GET", `/api/space/designs/${encodeURIComponent(id)}`);

export const reportDesign = (id: string, reason: string) => ask<{ ok: true }>("POST", `/api/space/designs/${encodeURIComponent(id)}/report`, { reason });

/** where a design's public ground picture is, when it was shared with one */
export const pictureUrl = (id: string) => `/api/space/designs/${encodeURIComponent(id)}/picture`;

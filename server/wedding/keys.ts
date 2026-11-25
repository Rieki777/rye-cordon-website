/*
 * Link keys and what they open. A key is derived (HMAC) from the wedding id,
 * the kind of link, an id and a generation number, so the server can always
 * show a partner their links again without storing any key. What is stored is
 * only a lookup under the key's hash: which wedding, which kind. Replacing a
 * link bumps its generation, which makes a new key and retires the old one.
 */

import { createHash, createHmac } from "crypto";
import { ENV } from "../_core/env";
import type { Docs } from "../../shared/wedding/types";

export type KeyKind = "a" | "b" | "invite" | "elder" | "guest" | "hh";

export interface KeyRecord {
  wid: string;
  kind: KeyKind;
  id?: string;
  gen: number;
}

export interface EmailRecord {
  wid: string;
  seat: "a" | "b";
}

const secret = () => ENV.cookieSecret || "dev-only-not-secret";

export const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

export function deriveKey(wid: string, kind: KeyKind, id: string, gen: number): string {
  return createHmac("sha256", secret()).update(`${wid}|${kind}|${id}|${gen}`).digest("base64url").slice(0, 24);
}

/** the first 10 characters of base64url(sha256(key)): names the cookie, sent as X-Wedding */
export const sidOf = (key: string) => createHash("sha256").update(key).digest("base64url").slice(0, 10);

export const isKeyShape = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{24}$/.test(s);
export const isSid = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{10}$/.test(s);

export const keyPath = (key: string) => `weddings/keys/${sha256hex(key)}.json`;
export const emailPath = (email: string) => `weddings/emails/${sha256hex(email.trim().toLowerCase())}.json`;
export const docPath = (wid: string, name: string) => `weddings/${wid}/${name === "priv" ? "private" : name}.json`;
export const indexPath = (wid: string) => `weddings/index/${wid}.json`;

/** Every key that should open this wedding right now, with its lookup record. */
export function liveKeys(docs: Docs): Map<string, KeyRecord> {
  const wid = docs.plan.id;
  const g = docs.priv.gens;
  const out = new Map<string, KeyRecord>();
  const add = (kind: KeyKind, gen: number, id?: string) => {
    out.set(deriveKey(wid, kind, id ?? "", gen), { wid, kind, ...(id ? { id } : {}), gen });
  };
  add("a", g.a);
  add("b", g.b);
  if (!docs.plan.couple.seats.b.joined) add("invite", g.invite);
  add("elder", g.elder);
  if (g.guest > 0) add("guest", g.guest);
  for (const [hid, gen] of Object.entries(g.households)) add("hh", gen, hid);
  return out;
}

/*
 * The wedding cookie and the other signed things: sessions, sign-in links
 * and Rye's switch link. All are HS256 tokens signed with the site secret
 * (secret.ts: JWT_SECRET, never a fallback; Rye's switch uses RYE_LINKS_SECRET when it is set). Each kind carries its own `purpose`
 * or none, so one can never be passed off as another.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import type { Request, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { ENV } from "../_core/env";
import type { Role, Seat } from "../../shared/wedding/types";
import { isSid } from "./keys";
import { ryeSecretBytes, secretBytes, signingSecret, verifyRyeToken } from "./secret";

export const COOKIE_DAYS = 180;
export const MAGIC_MINUTES = 30;

export type SessionKind = "a" | "b" | "elder" | "guest" | "hh";

export interface Session {
  wid: string;
  kind: SessionKind;
  role: Role;
  seat?: Seat;
  hid?: string;
  gid: string;
  gen: number;
  sid: string;
}

const secret = secretBytes;

export const cookieName = (sid: string) => `mpe_w_${sid}`;

export function roleOf(kind: SessionKind): Role {
  return kind === "a" || kind === "b" ? "partner" : kind === "hh" ? "household" : kind;
}

/** A signed token can be read by whoever holds it, so what only the server needs is sealed inside it (AES-256-GCM). */
const sealKey = () => createHash("sha256").update(`cookie|${signingSecret()}`).digest();
const SEALED = "s1.";
function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealKey(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return SEALED + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
/** what was sealed; a cookie from before is read as it is. Throws on anything else, which readSession answers with "no session". */
function unseal(text: string): string {
  if (!text.startsWith(SEALED)) return text;
  const b = Buffer.from(text.slice(SEALED.length), "base64url");
  const d = createDecipheriv("aes-256-gcm", sealKey(), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ ...s, wid: seal(s.wid) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${COOKIE_DAYS}d`)
    .sign(secret());
}

export async function readSession(token: string | undefined, sid: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.purpose !== undefined) return null;
    const p = payload as unknown as Partial<Session>;
    if (p.sid !== sid) return null;
    const kinds: SessionKind[] = ["a", "b", "elder", "guest", "hh"];
    if (typeof p.wid !== "string" || !p.kind || !kinds.includes(p.kind) || typeof p.gid !== "string" || typeof p.gen !== "number") return null;
    if (p.role !== roleOf(p.kind)) return null;
    const s: Session = { wid: unseal(p.wid), kind: p.kind, role: p.role, gid: p.gid, gen: p.gen, sid };
    if (p.kind === "a" || p.kind === "b") s.seat = p.kind;
    if (p.kind === "hh") {
      if (typeof p.hid !== "string") return null;
      s.hid = p.hid;
    }
    return s;
  } catch {
    return null;
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k !== name) continue;
    // a broken percent sequence is no session, never a crash
    try {
      return decodeURIComponent(v.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function setSessionCookie(req: Request, res: Response, sid: string, token: string) {
  const https = req.protocol === "https" || String(req.headers["x-forwarded-proto"] ?? "").includes("https");
  res.cookie(cookieName(sid), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: ENV.isProduction || https,
    path: "/api/w",
    maxAge: COOKIE_DAYS * 24 * 60 * 60 * 1000,
  });
}

/** lane SEC3: this browser's cookie for one page, gone ("Forget on this device"). The same attributes it was set with. */
export function clearSessionCookie(req: Request, res: Response, sid: string) {
  const https = req.protocol === "https" || String(req.headers["x-forwarded-proto"] ?? "").includes("https");
  res.clearCookie(cookieName(sid), { httpOnly: true, sameSite: "lax", secure: ENV.isProduction || https, path: "/api/w" });
}

/** The session this browser holds for a link, if its cookie is valid. Used to keep a guest's id steady. */
export async function heldSession(req: Request, sid: string): Promise<Session | null> {
  if (!isSid(sid)) return null;
  return readSession(readCookie(req, cookieName(sid)), sid);
}

/* ---- sign-in links ---- */

export async function signMagic(wid: string, seat: Seat, jti: string): Promise<string> {
  return new SignJWT({ wid, seat, purpose: "magic", jti })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAGIC_MINUTES}m`)
    .sign(secret());
}

export async function readMagic(token: string): Promise<{ wid: string; seat: Seat; jti: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.purpose !== "magic") return null;
    const { wid, seat, jti } = payload as { wid?: unknown; seat?: unknown; jti?: unknown };
    if (typeof wid !== "string" || (seat !== "a" && seat !== "b") || typeof jti !== "string") return null;
    return { wid, seat, jti };
  } catch {
    return null;
  }
}

/* ---- Rye's switch ---- */

export async function signSwitch(wid: string): Promise<string> {
  return new SignJWT({ wid, purpose: "switch" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(ryeSecretBytes());
}

export async function readSwitch(token: string): Promise<{ wid: string } | null> {
  try {
    // Fix-S (QA2-08): Rye's own secret when it is set, JWT_SECRET until then
    const payload = await verifyRyeToken(token);
    if (payload.purpose !== "switch" || typeof payload.wid !== "string") return null;
    return { wid: payload.wid };
  } catch {
    return null;
  }
}

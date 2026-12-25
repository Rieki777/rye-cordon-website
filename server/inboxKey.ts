/*
 * The keys to Rye's private voice inbox.
 *
 * A cookie opens the inbox on one device for 60 days, and only a sign-in link
 * sets it. A sign-in link is asked for on the locked page, goes to Rye's own
 * address and nowhere else, works once, and lasts a day. Its key sits after the
 * "#" and the page hands it in, so it is in no server log and a mail scanner
 * that opens every link can't use it up.
 *
 * Raise VERSION to sign every device out and end every link sent before.
 */

import { SignJWT } from "jose";
import { nanoid } from "nanoid";
import { ryeSecretBytes, verifyRyeToken } from "./wedding/secret";

export const INBOX_DAYS = 60;
/** a day, so whoever presses the button, the last emails it sent always hold a link that works */
export const LINK_HOURS = 24;
const VERSION = 2;
const COOKIE_SCOPE = `inbox-device.v${VERSION}`;
const LINK_SCOPE = `inbox-sign-in.v${VERSION}`;

const sign = (claims: Record<string, unknown>, lasts: string) =>
  new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(lasts).sign(ryeSecretBytes());

/** What the cookie holds: this device may read the inbox. */
export const makeInboxToken = (days = INBOX_DAYS) => sign({ scope: COOKIE_SCOPE }, `${days}d`);

/** Whether a cookie's value opens the inbox. */
export async function isInboxToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    return (await verifyRyeToken(token)).scope === COOKIE_SCOPE;
  } catch {
    return false;
  }
}

/** A sign-in link's key. */
export const makeSignInKey = (hours = LINK_HOURS) => sign({ scope: LINK_SCOPE, jti: nanoid() }, `${hours}h`);

/** links already used, until they would have run out anyway */
const used = new Map<string, number>();
/** the list above starts empty with the server, so a link older than the server is refused: it may have been used */
const started = Math.floor(Date.now() / 1000) - 1;

/** Trade a sign-in link's key for the cookie's value. Once: the second time, and for anything else, null. */
export async function useSignInKey(key: unknown, now = Date.now()): Promise<string | null> {
  if (typeof key !== "string" || !key) return null;
  for (const [id, until] of Array.from(used)) if (until < now) used.delete(id);
  try {
    const p = await verifyRyeToken(key);
    if (p.scope !== LINK_SCOPE || typeof p.jti !== "string" || used.has(p.jti) || (p.iat ?? 0) < started) return null;
    used.set(p.jti, (p.exp ?? 0) * 1000);
    return await makeInboxToken();
  } catch {
    return null;
  }
}

const HOUR = 60 * 60_000;
/**
 * May this press of the button send an email? Three an hour from one address and a dozen a day in all: the button is on a
 * page anyone can open, and every press writes to Rye. A device that is signed in never needs it.
 */
export function signInLimit(perHour = 3, perDay = 12) {
  let sent: Array<{ from: string; at: number }> = [];
  const may = (from: string, now = Date.now()) => {
    sent = sent.filter((s) => now - s.at < 24 * HOUR);
    if (sent.length >= perDay || sent.filter((s) => s.from === from && now - s.at < HOUR).length >= perHour) return false;
    sent.push({ from, at: now });
    return true;
  };
  /** the last one this address asked for never went out: it doesn't count */
  const giveBack = (from: string) => {
    const i = sent.map((s) => s.from).lastIndexOf(from);
    if (i >= 0) sent.splice(i, 1);
  };
  return Object.assign(may, { giveBack });
}

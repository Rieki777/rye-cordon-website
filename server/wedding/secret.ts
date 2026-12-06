/*
 * The one secret every signed thing of the wedding rite uses: link keys,
 * session cookies, sign-in links, Rye's switch link and the take-down link.
 * It is JWT_SECRET. In a real server it must be set and at least 32
 * characters long, or the server refuses to start: a known or empty secret
 * would let anyone mint links, sessions and take-down tokens.
 *
 * Only tests and local development (NODE_ENV=development) may run without
 * one. They then get a random secret made for this process alone, never a
 * fixed string anyone could look up.
 *
 * Rye's own links (the switch, the take-down links and the voice inbox) use
 * RYE_LINKS_SECRET instead when it is set: ryeSecret below.
 */

import { randomBytes } from "crypto";
import { jwtVerify, type JWTPayload } from "jose";

export const SECRET_MIN = 32;

type Env = Record<string, string | undefined>;

/** May this process run without a real secret? Tests and local development only. */
export const mayRunWithoutSecret = (env: Env = process.env): boolean =>
  !!env.VITEST || env.NODE_ENV === "test" || env.NODE_ENV === "development";

let throwaway: string | undefined;

/** The secret, or a plain error saying what to set. */
export function signingSecret(env: Env = process.env): string {
  const s = env.JWT_SECRET ?? "";
  if (s.length >= SECRET_MIN) return s;
  if (mayRunWithoutSecret(env)) return (throwaway ??= randomBytes(32).toString("base64url"));
  throw new Error(
    s
      ? `JWT_SECRET is too short (${s.length} characters). Set it to a random value of at least ${SECRET_MIN} characters.`
      : `JWT_SECRET is not set. Set it to a random value of at least ${SECRET_MIN} characters before starting the server.`,
  );
}

/** The same secret as bytes, for jose. */
export const secretBytes = (): Uint8Array => new TextEncoder().encode(signingSecret());

/**
 * Fix-S (QA2-08): Rye's own links (the voice inbox link and its cookie, the
 * switch in a report mail, and the two take-down links) may have a secret of
 * their own, RYE_LINKS_SECRET. Changing it voids those links alone, so a
 * forwarded inbox link can be stopped without voiding every couple's links.
 * While it is unset they use JWT_SECRET, as before, so no live link breaks.
 * Set but shorter than SECRET_MIN, the server refuses to start.
 *
 * New links are signed with it at once. Links signed before (with JWT_SECRET)
 * keep opening until they run out (the inbox 60 days, the switch and the
 * take-downs 30), so setting it breaks nothing already sent. To stop those
 * old links at once too, also set RYE_LINKS_OLD=off.
 */
export function ryeSecret(env: Env = process.env): string {
  const s = env.RYE_LINKS_SECRET ?? "";
  if (!s) return signingSecret(env);
  if (s.length >= SECRET_MIN) return s;
  throw new Error(`RYE_LINKS_SECRET is too short (${s.length} characters). Set it to a random value of at least ${SECRET_MIN} characters, or remove it.`);
}

/** Rye's links' secret as bytes, for jose. */
export const ryeSecretBytes = (): Uint8Array => new TextEncoder().encode(ryeSecret());

/** Fix-S (S8): the secrets Rye's links are read with: his own, then JWT_SECRET for links sent before it was set */
export function ryeSecretsToRead(env: Env = process.env): Uint8Array[] {
  const own = ryeSecret(env);
  const old = signingSecret(env);
  const enc = (x: string) => new TextEncoder().encode(x);
  return own === old || env.RYE_LINKS_OLD === "off" ? [enc(own)] : [enc(own), enc(old)];
}

/** the longest any of Rye's links is made to last (the inbox link, 60 days) */
export const RYE_LINK_MAX_DAYS = 60;
/** A link's made and runs-out times are whole seconds read at two moments, so an honest 60 day link can read a second long. */
export const RYE_LINK_SLACK_SECONDS = 60;

/**
 * Fix-S (S8): a token of Rye's links, read with his secret or (for links sent before it was set) JWT_SECRET; throws
 * when neither opens it. A token read with the old secret must also say when it was made and when it runs out, at
 * most 60 days apart, as every honest link does, so a token made to last for ever cannot open through the fallback.
 */
export async function verifyRyeToken(token: string): Promise<JWTPayload> {
  let last: unknown = new Error("no secret");
  const keys = ryeSecretsToRead();
  for (let i = 0; i < keys.length; i++) {
    try {
      const { payload } = await jwtVerify(token, keys[i], { algorithms: ["HS256"] });
      if (i > 0 && !(typeof payload.iat === "number" && typeof payload.exp === "number" && payload.exp - payload.iat <= RYE_LINK_MAX_DAYS * 24 * 60 * 60 + RYE_LINK_SLACK_SECONDS)) {
        throw new Error("an old link that lasts too long");
      }
      return payload;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

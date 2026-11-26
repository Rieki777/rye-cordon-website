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
 */

import { randomBytes } from "crypto";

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

/*
 * Fix-S (QA2-08): Rye's own links (the voice inbox, the switch, the two
 * take-down links) may have a secret of their own. Changing it voids those
 * links alone; while it is unset they use JWT_SECRET, so no live link breaks.
 * Every value here is made up in the test: no real secret is read.
 */

import { randomBytes } from "crypto";
import { SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { requireInbox, makeInboxToken } from "../voiceQuest";
import { readTakedown, signTakedown } from "./commons";
import { readSession, readSwitch, signSession, signSwitch, type Session } from "./session";
import { readSettleTakedown, signSettleTakedown } from "./settlement";
import { ryeSecret, signingSecret } from "./secret";

const was = process.env.RYE_LINKS_SECRET;
const wasOld = process.env.RYE_LINKS_OLD;
afterEach(() => {
  if (was === undefined) delete process.env.RYE_LINKS_SECRET;
  else process.env.RYE_LINKS_SECRET = was;
  if (wasOld === undefined) delete process.env.RYE_LINKS_OLD;
  else process.env.RYE_LINKS_OLD = wasOld;
});
const fresh = () => randomBytes(32).toString("base64url");

const inboxOpens = async (token: string) => {
  let status = 200;
  const res = { status: (n: number) => ((status = n), { json: () => undefined }) } as never;
  const ok = await requireInbox({ headers: { cookie: `mpe_inbox=${encodeURIComponent(token)}` } } as never, res);
  return ok && status === 200;
};

describe("Rye's own links' secret", () => {
  it("unset: Rye's links are signed and read with JWT_SECRET, as before, so a link sent before still opens", async () => {
    delete process.env.RYE_LINKS_SECRET;
    expect(ryeSecret()).toBe(signingSecret());
    const before = await signSwitch("wid-test-0001");
    expect(await readSwitch(before)).toEqual({ wid: "wid-test-0001" });
    expect(await readTakedown(await signTakedown("abcdefghijkl"))).toEqual({ id: "abcdefghijkl" });
  });

  it("S8, set: links sent before keep opening until they run out, new ones are signed with Rye's own, and a link signed with another secret never opens", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const oldSwitch = await signSwitch("wid-test-0001");
    const oldInbox = await makeInboxToken();
    const oldTake = await signTakedown("abcdefghijkl");
    const oldSettle = await signSettleTakedown("abcdefghijkl");
    process.env.RYE_LINKS_SECRET = fresh();
    expect(await readSwitch(oldSwitch)).toEqual({ wid: "wid-test-0001" });
    expect(await inboxOpens(oldInbox)).toBe(true);
    expect(await readTakedown(oldTake)).toEqual({ id: "abcdefghijkl" });
    expect(await readSettleTakedown(oldSettle)).toEqual({ pid: "abcdefghijkl" });
    // a new link is Rye's own: it does not open once his secret changes again
    const mine = await signSwitch("wid-test-0001");
    expect(await readSwitch(mine)).toEqual({ wid: "wid-test-0001" });
    process.env.RYE_LINKS_SECRET = fresh();
    expect(await readSwitch(mine)).toBeNull();
    // and a link sent before still runs out on its own day
    const shortOld = await (async () => {
      const own = process.env.RYE_LINKS_SECRET;
      delete process.env.RYE_LINKS_SECRET;
      const t = await signTakedown("abcdefghijkl", Math.floor(Date.now() / 1000) - 10);
      process.env.RYE_LINKS_SECRET = own;
      return t;
    })();
    expect(await readTakedown(shortOld)).toBeNull();
  });

  it("S8: through the old secret, only a link made to last 60 days or less opens; one made to last longer never does", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const now = Math.floor(Date.now() / 1000);
    const honest = await signTakedown("abcdefghijkl");
    const inbox = await makeInboxToken();
    const forever = await signTakedown("abcdefghijkl", now + 365 * 24 * 60 * 60);
    const noExp = await new SignJWT({ id: "abcdefghijkl", purpose: "takedown" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().sign(new TextEncoder().encode(signingSecret()));
    // before Rye's own secret is set, JWT_SECRET is his own: nothing changes for links already sent
    expect(await readTakedown(forever)).toEqual({ id: "abcdefghijkl" });
    process.env.RYE_LINKS_SECRET = fresh();
    expect(await readTakedown(honest)).toEqual({ id: "abcdefghijkl" });
    expect(await inboxOpens(inbox)).toBe(true);
    expect(await readTakedown(forever)).toBeNull();
    expect(await readTakedown(noExp)).toBeNull();
    // a link of Rye's own secret is read as it was made
    expect(await readTakedown(await signTakedown("abcdefghijkl", now + 365 * 24 * 60 * 60))).toEqual({ id: "abcdefghijkl" });
  });

  it("S8 edge: a 60 day link whose two times were read across a second's tick still opens; a minute past that, it does not", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const key = new TextEncoder().encode(signingSecret());
    const iat = Math.floor(Date.now() / 1000);
    const lasting = (seconds: number) =>
      new SignJWT({ id: "abcdefghijkl", purpose: "takedown" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt(iat).setExpirationTime(iat + seconds).sign(key);
    const day60 = 60 * 24 * 60 * 60;
    const tick = await lasting(day60 + 1);
    const edge = await lasting(day60 + 60);
    const past = await lasting(day60 + 61);
    process.env.RYE_LINKS_SECRET = fresh();
    expect(await readTakedown(tick)).toEqual({ id: "abcdefghijkl" });
    expect(await readTakedown(edge)).toEqual({ id: "abcdefghijkl" });
    expect(await readTakedown(past)).toBeNull();
  });

  it("set with RYE_LINKS_OLD=off: Rye's old links stop, new ones open, and every couple's session still opens", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const oldSwitch = await signSwitch("wid-test-0001");
    const oldInbox = await makeInboxToken();
    const sess: Session = { wid: "wid-test-0001", kind: "a", role: "partner", seat: "a", gid: "g1", gen: 1, sid: "sid0000001" };
    const cookie = await signSession(sess);
    expect(await inboxOpens(oldInbox)).toBe(true);

    process.env.RYE_LINKS_SECRET = fresh();
    process.env.RYE_LINKS_OLD = "off";
    expect(await readSwitch(oldSwitch)).toBeNull();
    expect(await inboxOpens(oldInbox)).toBe(false);
    expect(await readSwitch(await signSwitch("wid-test-0001"))).toEqual({ wid: "wid-test-0001" });
    expect(await inboxOpens(await makeInboxToken())).toBe(true);
    expect(await readTakedown(await signTakedown("abcdefghijkl"))).toEqual({ id: "abcdefghijkl" });
    // the couples' own sessions are signed with JWT_SECRET and do not notice
    expect(await readSession(cookie, sess.sid)).toMatchObject({ wid: sess.wid, seat: "a" });
  });

  it("a settlement's take-down link follows the same secret", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const old = await signSettleTakedown("abcdefghijkl");
    process.env.RYE_LINKS_SECRET = fresh();
    process.env.RYE_LINKS_OLD = "off";
    expect(await readSettleTakedown(old)).toBeNull();
    const now = await signSettleTakedown("abcdefghijkl");
    expect(await readSettleTakedown(now)).toEqual({ pid: "abcdefghijkl" });
  });

  it("refuses to start with one that is too short", () => {
    expect(() => ryeSecret({ NODE_ENV: "production", JWT_SECRET: "x".repeat(40), RYE_LINKS_SECRET: "short" })).toThrow(/RYE_LINKS_SECRET is too short/);
    expect(ryeSecret({ NODE_ENV: "production", JWT_SECRET: "x".repeat(40) })).toBe("x".repeat(40));
  });
});

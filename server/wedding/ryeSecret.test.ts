/*
 * Fix-S (QA2-08): Rye's own links (the voice inbox, the switch, the two
 * take-down links) may have a secret of their own. Changing it voids those
 * links alone; while it is unset they use JWT_SECRET, so no live link breaks.
 * Every value here is made up in the test: no real secret is read.
 */

import { randomBytes } from "crypto";
import { afterEach, describe, expect, it } from "vitest";
import { requireInbox, makeInboxToken } from "../voiceQuest";
import { readTakedown, signTakedown } from "./commons";
import { readSession, readSwitch, signSession, signSwitch, type Session } from "./session";
import { readSettleTakedown, signSettleTakedown } from "./settlement";
import { ryeSecret, signingSecret } from "./secret";

const was = process.env.RYE_LINKS_SECRET;
afterEach(() => {
  if (was === undefined) delete process.env.RYE_LINKS_SECRET;
  else process.env.RYE_LINKS_SECRET = was;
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

  it("set: Rye's old links stop, new ones open, and every couple's session still opens", async () => {
    delete process.env.RYE_LINKS_SECRET;
    const oldSwitch = await signSwitch("wid-test-0001");
    const oldInbox = await makeInboxToken();
    const sess: Session = { wid: "wid-test-0001", kind: "a", role: "partner", seat: "a", gid: "g1", gen: 1, sid: "sid0000001" };
    const cookie = await signSession(sess);
    expect(await inboxOpens(oldInbox)).toBe(true);

    process.env.RYE_LINKS_SECRET = fresh();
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
    expect(await readSettleTakedown(old)).toBeNull();
    const now = await signSettleTakedown("abcdefghijkl");
    expect(await readSettleTakedown(now)).toEqual({ pid: "abcdefghijkl" });
  });

  it("refuses to start with one that is too short", () => {
    expect(() => ryeSecret({ NODE_ENV: "production", JWT_SECRET: "x".repeat(40), RYE_LINKS_SECRET: "short" })).toThrow(/RYE_LINKS_SECRET is too short/);
    expect(ryeSecret({ NODE_ENV: "production", JWT_SECRET: "x".repeat(40) })).toBe("x".repeat(40));
  });
});

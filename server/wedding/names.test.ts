/*
 * The names things go by: the lists of designs an email opens, the design's
 * id on the pages of everyone but the couple, and the id inside the cookie.
 */

import { decodeJwt, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { designName } from "../../shared/wedding/claimants";
import { viewFor } from "../../shared/wedding/view";
import { earlierEmailPath, emailPath, EARLIER_EMAILS, newNameOf, sha256hex } from "./keys";
import { WeddingRepo } from "./repo";
import { secretBytes } from "./secret";
import { readSession, signSession, type Session } from "./session";
import { memoryStore, type WeddingStore } from "./store";
import { ELDER, GUEST, hh, PA, PB, seededWedding } from "./testkit";

const EMAIL = "ada@example.com";
const T0 = Date.parse("2026-12-23T12:00:00Z");

describe("the list of designs an email opens", () => {
  it("has a name that needs the server's secret, whatever the letters' case", () => {
    expect(emailPath(" Ada@Example.com ")).toBe(emailPath(EMAIL));
    expect(emailPath(EMAIL)).not.toContain(sha256hex(EMAIL));
    expect(emailPath(EMAIL)).toMatch(/^weddings\/lookup\/[0-9a-f]{64}\.json$/);
    expect(newNameOf(earlierEmailPath(EMAIL))).toBe(emailPath(EMAIL));
    const names = ["one secret of thirty-two letters and more", "another secret of thirty-two letters and more"].map((s) => {
      vi.stubEnv("JWT_SECRET", s);
      return emailPath(EMAIL);
    });
    vi.unstubAllEnvs();
    expect(new Set(names).size).toBe(2);
    for (const other of ["weddings/emails/readme.txt", "weddings/emails/x/y.json", "weddings/keys/" + "a".repeat(64) + ".json"]) expect(newNameOf(other)).toBeNull();
  });

  it("is found under its earlier name, moves whole, and the earlier one goes", async () => {
    const store = memoryStore();
    const repo = new WeddingRepo(store, () => T0);
    await store.put(earlierEmailPath(EMAIL), JSON.stringify([{ wid: "w1", seat: "a" }, { wid: "w2", seat: "b" }]));
    await store.put(emailPath(EMAIL), JSON.stringify([{ wid: "w2", seat: "b" }, { wid: "w3", seat: "a" }]));
    const all = await repo.emailList(EMAIL);
    expect(all.map((r) => r.wid).sort()).toEqual(["w1", "w2", "w3"]);
    expect(await repo.moveEmailLists()).toBe(1);
    expect(await repo.emailList(EMAIL)).toEqual(all);
    expect(await store.list(EARLIER_EMAILS)).toEqual([]);
    expect(await repo.moveEmailLists()).toBe(0);
  });

  it("is found by a sign-in that reads it while it moves", async () => {
    const inner = memoryStore();
    await inner.put(earlierEmailPath(EMAIL), JSON.stringify([{ wid: "w1", seat: "a" }]));
    let moved: Promise<number> | undefined;
    const mover = new WeddingRepo(inner, () => T0);
    // the whole move happens between the sign-in's two reads
    const store: WeddingStore = {
      ...inner,
      get: async (key: string) => {
        const found = await inner.get(key);
        await (moved ??= mover.moveEmailLists());
        return found;
      },
    };
    expect((await new WeddingRepo(store, () => T0).emailList(EMAIL)).map((r) => r.wid)).toEqual(["w1"]);
    expect(await inner.list(EARLIER_EMAILS)).toEqual([]);
  });

  it("stays where it was when the new one can't be written or read back whole", async () => {
    for (const broken of ["put", "get"] as const) {
      const inner = memoryStore();
      const old = JSON.stringify([{ wid: "w1", seat: "a" }]);
      await inner.put(earlierEmailPath(EMAIL), old);
      const store: WeddingStore = {
        ...inner,
        put: async (k, b) => {
          if (broken === "put") throw new Error("no room");
          await inner.put(k, b);
        },
        get: async (k) => (broken === "get" && k === emailPath(EMAIL) ? null : inner.get(k)),
      };
      const repo = new WeddingRepo(store, () => T0);
      await expect(repo.moveEmailLists()).rejects.toThrow();
      expect(await inner.get(earlierEmailPath(EMAIL))).toBe(old);
      expect((await repo.emailList(EMAIL)).map((r) => r.wid)).toEqual(["w1"]);
    }
  });

  it("the housekeeping moves it, and writes one again that has gone missing", async () => {
    const store = memoryStore();
    const repo = new WeddingRepo(store, () => T0);
    const { docs } = seededWedding();
    const d = structuredClone(docs);
    d.plan.createdAt = new Date(T0).toISOString();
    await repo.create(d.plan.id, d);
    const john = d.priv.emails.a!;
    expect((await repo.emailList(john)).map((r) => r.wid)).toEqual([d.plan.id]);
    // under its earlier name, as every list was
    await store.put(earlierEmailPath(john), (await store.get(emailPath(john)))!);
    await store.del(emailPath(john));
    await repo.sweep();
    expect(await store.list(EARLIER_EMAILS)).toEqual([]);
    expect((await repo.emailList(john)).map((r) => r.wid)).toEqual([d.plan.id]);
    await store.del(emailPath(john));
    await repo.sweep();
    expect((await repo.emailList(john)).map((r) => r.wid)).toEqual([d.plan.id]);
  });

  it("goes when its last design does, under either name", async () => {
    const store = memoryStore();
    const repo = new WeddingRepo(store, () => T0);
    const d = structuredClone(seededWedding().docs);
    await repo.create(d.plan.id, d);
    const john = d.priv.emails.a!;
    await store.put(earlierEmailPath(john), JSON.stringify([{ wid: d.plan.id, seat: "a" }]));
    await repo.remove(d.plan.id);
    expect(await store.get(emailPath(john))).toBeNull();
    expect(await store.get(earlierEmailPath(john))).toBeNull();
  });
});

describe("the design's own id", () => {
  const { docs, ids } = seededWedding();
  it("is on the couple's pages, and nowhere on anyone else's", () => {
    for (const p of [PA, PB]) expect(viewFor(docs, p).plan.id).toBe(docs.plan.id);
    for (const who of [ELDER, GUEST, hh(ids.hhA)]) {
      const v = viewFor(docs, who);
      expect(JSON.stringify(v)).not.toContain(docs.plan.id);
      expect(v.plan.id).toBe(designName(docs.plan.id));
    }
    expect(designName("one")).not.toBe(designName("two"));
  });

  const sess: Session = { wid: "a-design-of-16ch", kind: "hh", role: "household", hid: "h1", gid: "g1", gen: 1, sid: "sid0000001" };
  it("is sealed inside the cookie, and the server still reads it", async () => {
    const token = await signSession(sess);
    expect(JSON.stringify(decodeJwt(token))).not.toContain(sess.wid);
    expect(await readSession(token, sess.sid)).toEqual(sess);
  });
  it("a cookie from before opens as it did, and one with a broken seal opens nothing", async () => {
    const sign = (p: object) => new SignJWT({ ...p }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1d").sign(secretBytes());
    expect(await readSession(await sign(sess), sess.sid)).toEqual(sess);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const wid of ["s1.", "s1.AAAA", `s1.${Buffer.alloc(40).toString("base64url")}`]) expect(await readSession(await sign({ ...sess, wid }), sess.sid)).toBeNull();
  });
});

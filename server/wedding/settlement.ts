/*
 * Settlements on the server (lane SETTLE). The model is pure, in
 * shared/wedding/settlement.ts; this file keeps it, under /api/w/settle for
 * its people and /api/space/settlements for a listed one.
 *
 * Links and sessions are the designs' own kind, reused rather than invented
 * again: a link is an HMAC of the site secret (secret.ts), 24 characters of
 * the same shape as a design's link, and only its hash is stored, as a lookup
 * (settlements/keys/<sha256>.json). Opening one gives the browser the same
 * kind of cookie a design's link gives (session.ts: HttpOnly, SameSite=Lax,
 * path /api/w, named from the link's sid), signed with the same secret but
 * carrying purpose "settlement", so it can never be read as a design's
 * session and a design's session can never be read as one of these. The page
 * names its cookie with the X-Settlement header, as a design's page does with
 * X-Wedding.
 *
 * Who is asking, for one settlement:
 * - a keeper: holds the keepers' link (its current generation);
 * - a joined domain: the request carries a design's own partner session
 *   (X-Wedding, checked by the designs' own `auth`), and that design is one
 *   of the settlement's domains;
 * - invited: holds the current invitation link, and may look at the name and
 *   join with a design.
 * Anyone else gets "not-found", whether the settlement exists or not.
 *
 * A domain's copy is built by publicCopy (shared/wedding/commons.ts), the
 * very allow-list the shared library uses, checked by `leaks` before it is
 * written, and kept at settlements/<id>/domains/<did>.json. The settlement
 * never reads a design otherwise: only "join" and "Send my latest design"
 * build a copy, at the request of that design's own partners.
 */

import { AsyncLocalStorage } from "async_hooks";
import { createHmac } from "crypto";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { ApplyCtx } from "../../shared/wedding/apply";
import { cleanForMembers, leaks, privateInWords, publicCopy, thumbOf, type PublicDesign, type Thumb } from "../../shared/wedding/commons";
import { landArea } from "../../shared/wedding/geometry";
import {
  applySettleStep,
  clean,
  cleanWhere,
  cleanLong,
  domainSent,
  joinDomain,
  nameOk,
  newSettlement,
  publicSettlement,
  settlementView,
  settleStepSchema,
  SETTLE_ID,
  SETTLE_LIMITS,
  SETTLE_PUBLIC_ID,
  DOMAIN_ID,
  SettleError,
  type DomainRec,
  type SettleIndexEntry,
  type Settlement,
  type SettleWho,
} from "../../shared/wedding/settlement";
import { designingAlone } from "../../shared/wedding/terms";
import { stripHidden } from "../../shared/wedding/text";
import type { Actor, Docs } from "../../shared/wedding/types";
import { ENV } from "../_core/env";
import { cleanImage } from "./imagefile";
import { isKeyShape, isSid, liveKeys, sha256hex, sidOf } from "./keys";
import { addressOf, createLimiter, type Bucket } from "./limits";
import { originOf, quoted, type Mail, type Mailer } from "./mail";
import type { WeddingRepo } from "./repo";
import { cookieName, COOKIE_DAYS, readCookie, setSessionCookie, type Session } from "./session";
import { ryeSecretBytes, secretBytes, signingSecret, verifyRyeToken } from "./secret";
import type { WeddingStore } from "./store";

/* ---------------- where things are kept ---------------- */

export const settleDocKey = (id: string) => `weddings/settlements/${id}/settlement.json`;
export const copyKey = (id: string, did: string) => `weddings/settlements/${id}/domains/${did}.json`;
export const thumbKey = (id: string, did: string) => `weddings/settlements/${id}/domains/${did}.thumb.json`;
export const copyPictureKey = (id: string, did: string) => `weddings/settlements/${id}/domains/${did}.img`;
export const settleKeyPath = (key: string) => `weddings/settlements/keys/${sha256hex(key)}.json`;
/** which settlements one design has joined, under the hash of its id */
export const byDesignKey = (wid: string) => `weddings/settlements/by-design/${sha256hex(wid)}.json`;
export const SETTLE_INDEX_KEY = "weddings/settlements/public/index.json";

/* ---------------- limits ---------------- */

export type SettleBucket = "new" | "open" | "openMiss" | "read" | "do" | "doAddr" | "join" | "send" | "publicRead" | "report";

export const SETTLE_DEFAULT_LIMITS: Record<SettleBucket, number> = {
  /** settlements begun from one address in an hour */
  new: 3,
  /** links opened from one address */
  open: 600,
  /** keys from one address that opened nothing */
  openMiss: 120,
  /** reads from one address */
  read: 1200,
  /** changes from one person in one settlement */
  do: 300,
  /** changes from one address, whoever sends them */
  doAddr: 1500,
  /** joins from one design */
  join: 10,
  /** "Send my latest design" from one design */
  send: 30,
  /** the public list and a listed settlement, from one address */
  publicRead: 300,
  /** reports from one address */
  report: 5,
};

export interface SettleOptions {
  limits?: Partial<Record<SettleBucket, number>>;
  /** how many settlements the library's index keeps (tests set a small one) */
  indexMax?: number;
}

export interface SettleDeps extends SettleOptions {
  app: Express;
  repo: WeddingRepo;
  store: WeddingStore;
  mailer: Mailer;
  now: () => number;
  ctx: () => ApplyCtx;
  /** the designs' own session check: throws (with a `code`) when the X-Wedding session is not good */
  auth: (req: Request) => Promise<{ sess: Session; docs: Docs; actor: Actor }>;
  /** background work (report mails), so tests can wait for it */
  pending: Set<Promise<unknown>>;
}

/* ---------------- links and sessions, the designs' own kind ---------------- */

export type SettleKeyKind = "keeper" | "invite";

export function settleKey(id: string, kind: SettleKeyKind, gen: number): string {
  return createHmac("sha256", signingSecret()).update(`settle|${id}|${kind}|${gen}`).digest("base64url").slice(0, 24);
}

interface SettleSession {
  s: string;
  kind: SettleKeyKind;
  gen: number;
  sid: string;
}

export async function signSettleSession(s: SettleSession): Promise<string> {
  return new SignJWT({ ...s, purpose: "settlement" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${COOKIE_DAYS}d`).sign(secretBytes());
}

export async function readSettleSession(token: string | undefined, sid: string): Promise<SettleSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretBytes(), { algorithms: ["HS256"] });
    if (payload.purpose !== "settlement") return null;
    const p = payload as unknown as Partial<SettleSession>;
    if (p.sid !== sid || typeof p.s !== "string" || !SETTLE_ID.test(p.s) || (p.kind !== "keeper" && p.kind !== "invite") || typeof p.gen !== "number") return null;
    return { s: p.s, kind: p.kind, gen: p.gen, sid };
  } catch {
    return null;
  }
}

/* ---------------- the take-down link for a listed settlement ---------------- */

export const SETTLE_TAKEDOWN_DAYS = 30;

export async function signSettleTakedown(pid: string, expires: string | number = `${SETTLE_TAKEDOWN_DAYS}d`): Promise<string> {
  return new SignJWT({ pid, purpose: "settle-takedown" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(expires).sign(ryeSecretBytes());
}

export async function readSettleTakedown(token: string): Promise<{ pid: string } | null> {
  try {
    const payload = await verifyRyeToken(token);
    if (payload.purpose !== "settle-takedown" || typeof payload.pid !== "string" || !SETTLE_PUBLIC_ID.test(payload.pid)) return null;
    return { pid: payload.pid };
  } catch {
    return null;
  }
}

/* ---------------- the inputs ---------------- */

const text = (max: number) => z.string().max(max * 4).overwrite(stripHidden);
const newSchema = z.object({ name: text(SETTLE_LIMITS.name), words: text(SETTLE_LIMITS.words).optional(), company: z.string().max(200).optional(), startedAt: z.number().optional() });
const openSchema = z.object({ key: z.string().max(200) });
const joinSchema = z.object({ goesBy: text(SETTLE_LIMITS.goesBy), picture: z.boolean().optional(), publicMap: z.boolean().optional() });
const sendSchema = z.object({ picture: z.boolean().optional() });
const closeSchema = z.object({ confirm: z.literal("close") });
const reportSchema = z.object({ reason: text(SETTLE_LIMITS.report) });

type Code = "bad" | "closed" | "not-allowed" | "not-found" | "full" | "resting" | "slow-down" | "taken";
const STATUS: Record<Code, number> = { bad: 400, closed: 401, "not-allowed": 403, "not-found": 404, full: 409, taken: 409, resting: 423, "slow-down": 429 };

class Refused extends Error {
  constructor(public code: Code) {
    super(code);
  }
}

/** a short time and id source, as the designs use */
const PLACEHOLDER_TITLE = "A domain";

export interface SettleHandle {
  /** everything kept for one settlement, for tests */
  load(id: string): Promise<Settlement | null>;
  /**
   * lane SEC3: a design that is gone (deleted, its three days up, or switched
   * off by Rye) leaves every settlement it joined, at once: its domain, its
   * copy, its picture and the gatherings that were its own.
   */
  forgetDesign(wid: string): Promise<void>;
  /** is a settlement listed in the library under this public id? (the page's head asks it; reads the store directly) */
  listed(pid: string): Promise<boolean>;
}

export function mountSettlements(d: SettleDeps): SettleHandle {
  const { store, repo } = d;
  const caps = { ...SETTLE_DEFAULT_LIMITS, ...(d.limits ?? {}) };
  // the designs' own limiter, with its own buckets
  const lim = createLimiter(caps as unknown as Partial<Record<Bucket, number>>, d.now);
  const over = (b: SettleBucket, who: string) => lim.over(b as unknown as Bucket, who);
  const full = (b: SettleBucket, who: string) => lim.full(b as unknown as Bucket, who);
  const count = (b: SettleBucket, who: string) => lim.count(b as unknown as Bucket, who);
  const indexMax = d.indexMax ?? SETTLE_LIMITS.indexMax;
  const ctx = () => {
    const c = d.ctx();
    return { now: c.now, id: () => nanoid(10) };
  };

  /* ---- one writer at a time, by name ---- */
  const lanes = new Map<string, Promise<unknown>>();
  // lane SEC3: which lanes the running work already holds, so a design found gone while one is held never waits on itself
  const held = new AsyncLocalStorage<ReadonlySet<string>>();
  function serial<T>(lane: string, fn: () => Promise<T>): Promise<T> {
    const prev = lanes.get(lane) ?? Promise.resolve();
    const inner = new Set([...Array.from(held.getStore() ?? []), lane]);
    const run = () => held.run(inner, fn);
    const next = prev.then(run, run);
    const tail = next.catch(() => undefined);
    lanes.set(lane, tail);
    void tail.then(() => {
      if (lanes.get(lane) === tail) lanes.delete(lane);
    });
    return next;
  }

  async function readJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await store.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  const load = (id: string) => (SETTLE_ID.test(id) ? readJson<Settlement>(settleDocKey(id)) : Promise.resolve(null));
  const save = (doc: Settlement) => store.put(settleDocKey(doc.id), JSON.stringify(doc));

  /** change a settlement under its own lane: read, change, write */
  async function change<T>(id: string, fn: (doc: Settlement) => Promise<{ doc: Settlement | null; result: T }> | { doc: Settlement | null; result: T }): Promise<T> {
    return serial(`s:${id}`, async () => {
      const doc = await load(id);
      if (!doc) throw new Refused("not-found");
      const out = await fn(doc);
      if (out.doc && out.doc !== doc) await save(out.doc);
      return out.result;
    });
  }

  /* ---- the reverse list: which settlements a design has joined ---- */
  async function markDesign(wid: string, id: string, on: boolean) {
    await serial(`d:${wid}`, async () => {
      const cur = (await readJson<{ ids: string[] }>(byDesignKey(wid)))?.ids ?? [];
      const ids = on ? Array.from(new Set([...cur, id])) : cur.filter((x) => x !== id);
      if (ids.length) await store.put(byDesignKey(wid), JSON.stringify({ ids }));
      else await store.del(byDesignKey(wid));
    });
  }

  /* ---- the library's index of listed settlements ---- */
  async function readIndex(): Promise<SettleIndexEntry[]> {
    const v = await readJson<{ list?: SettleIndexEntry[] }>(SETTLE_INDEX_KEY);
    return Array.isArray(v?.list) ? v.list : [];
  }
  function changeIndex(fn: (list: SettleIndexEntry[]) => SettleIndexEntry[]) {
    return serial("index", async () => {
      for (let tries = 0; tries < 4; tries++) {
        const body = JSON.stringify({ v: 1, list: fn(await readIndex()).slice(0, indexMax) });
        await store.put(SETTLE_INDEX_KEY, body);
        if (JSON.stringify({ v: 1, list: await readIndex() }) === body) return;
      }
      throw new Error("the settlements index could not be written");
    });
  }
  const indexOn = (doc: Settlement) =>
    doc.listed ? changeIndex((list) => [{ pid: doc.listed!.pid, sid: doc.id, name: doc.name, listedAt: doc.listed!.at }, ...list.filter((e) => e.sid !== doc.id)]) : Promise.resolve();
  const indexOff = (id: string) => changeIndex((list) => list.filter((e) => e.sid !== id));

  /* ---- small drawings, remembered by when they were sent ---- */
  const thumbCache = new Map<string, Thumb | null>();
  async function thumbsOf(doc: Settlement): Promise<Record<string, Thumb>> {
    const out: Record<string, Thumb> = {};
    await Promise.all(
      doc.domains.map(async (dm) => {
        const k = `${doc.id}/${dm.id}@${dm.sentAt}`;
        let t = thumbCache.get(k);
        if (t === undefined) {
          t = await readJson<Thumb>(thumbKey(doc.id, dm.id));
          thumbCache.set(k, t);
          while (thumbCache.size > 3000) thumbCache.delete(thumbCache.keys().next().value as string);
        }
        if (t) out[dm.id] = t;
      }),
    );
    return out;
  }

  async function dropCopy(id: string, did: string) {
    await store.del(copyKey(id, did));
    await store.del(thumbKey(id, did));
    await store.del(copyPictureKey(id, did));
  }

  /** a domain that left or was removed: its copy goes at once, and its design no longer lists the settlement */
  async function domainGone(id: string, dm: DomainRec) {
    await dropCopy(id, dm.id);
    await markDesign(dm.wid, id, false);
  }

  /* ---- lane SEC3: a design that is gone leaves every settlement at once ---- */
  async function leaveOne(id: string, wid: string) {
    let gone: DomainRec | undefined;
    try {
      await change(id, (cur) => {
        const dm = cur.domains.find((x) => x.wid === wid);
        if (!dm) return { doc: null, result: null };
        gone = dm;
        return { doc: applySettleStep(cur, { step: "domain.remove", id: dm.id }, { keeper: true, invited: false }, ctx()).doc, result: null };
      });
    } catch (e) {
      // a settlement that closed meanwhile has nothing left to take out
      if (!(e instanceof Refused && e.code === "not-found")) throw e;
    }
    if (gone) await dropCopy(id, gone.id);
  }
  async function forgetDesign(wid: string) {
    const ids = (await readJson<{ ids: string[] }>(byDesignKey(wid)))?.ids ?? [];
    const now: string[] = [];
    const later: string[] = [];
    // a settlement whose lane this very work holds (a design found due while one of its steps was asked) is done right after
    for (const id of ids) (held.getStore()?.has(`s:${id}`) ? later : now).push(id);
    for (const id of now) await leaveOne(id, wid);
    if (later.length) {
      const job = (async () => {
        for (const id of later) await leaveOne(id, wid);
      })().catch((e: unknown) => console.warn("[Settlement] could not take a gone design out:", e instanceof Error ? e.message : "unknown"));
      d.pending.add(job);
      void job.finally(() => d.pending.delete(job));
    }
    await serial(`d:${wid}`, () => store.del(byDesignKey(wid)));
  }
  repo.onRemoved = forgetDesign;

  /* ---- who is asking ---- */
  async function settleSession(req: Request): Promise<SettleSession | null> {
    const sid = req.get("x-settlement");
    if (!sid || !isSid(sid)) return null;
    return readSettleSession(readCookie(req, cookieName(sid)), sid);
  }

  /** the design behind X-Wedding, when it is a partner's good session; null otherwise */
  async function designOf(req: Request): Promise<{ wid: string; docs: Docs } | null> {
    if (!req.get("x-wedding")) return null;
    try {
      const { sess, docs, actor } = await d.auth(req);
      return actor.role === "partner" ? { wid: sess.wid, docs } : null;
    } catch {
      return null;
    }
  }

  async function whoFor(req: Request, doc: Settlement): Promise<{ who: SettleWho; design: { wid: string; docs: Docs } | null }> {
    const s = await settleSession(req);
    const mine = s && s.s === doc.id ? s : null;
    const keeper = !!mine && mine.kind === "keeper" && mine.gen === doc.gens.keeper;
    const invited = !!mine && mine.kind === "invite" && mine.gen === doc.gens.invite;
    const design = await designOf(req);
    const domainId = design ? doc.domains.find((x) => x.wid === design.wid)?.id : undefined;
    return { who: { keeper, invited, ...(domainId ? { domainId } : {}) }, design };
  }
  const anyone = (w: SettleWho) => w.keeper || w.invited || !!w.domainId;

  /** a design that is gone is taken out of its settlements, checked at most once an hour per settlement */
  const prunedAt = new Map<string, number>();
  async function prune(doc: Settlement): Promise<Settlement> {
    const last = prunedAt.get(doc.id) ?? 0;
    if (d.now() - last < 60 * 60 * 1000 || !doc.domains.length) return doc;
    prunedAt.set(doc.id, d.now());
    const gone: DomainRec[] = [];
    for (const dm of doc.domains) if (!(await repo.load(dm.wid))) gone.push(dm);
    if (!gone.length) return doc;
    return change(doc.id, (cur) => {
      let next = cur;
      for (const dm of gone) {
        try {
          next = applySettleStep(next, { step: "domain.remove", id: dm.id }, { keeper: true, invited: false }, ctx()).doc;
        } catch {
          /* already gone */
        }
      }
      return { doc: next, result: next };
    }).then(async (next) => {
      for (const dm of gone) await domainGone(doc.id, dm);
      return next;
    });
  }

  /**
   * A design as "Where to meet" is checked against it: without the places its people visited and the notes on their
   * map, since a host has often written the lane or the gate there, and must be able to say where to come. The words
   * themselves are left out, not a kind of finding, so a name that also stands in a note is still found as a name.
   */
  const withoutPlaceWords = (docs: Docs): Docs => ({ ...docs, plan: { ...docs.plan, notes: [], land: { ...docs.plan.land, places: [] } } });

  /* ---- a domain's copy: the shared library's own allow-list ---- */
  async function buildCopy(id: string, did: string, wid: string, docs: Docs, picture: boolean) {
    const now = ctx().now;
    const image = docs.plan.land.image;
    const stored = picture && image ? await repo.getGround(wid, image.id) : null;
    const cleaned = stored ? cleanImage(stored.body) : null;
    const copy: PublicDesign = publicCopy(docs, { id: did, title: PLACEHOLDER_TITLE, picture: !!cleaned, at: now, renewedAt: now });
    // nothing private may stand in the copy: the same last check the library makes
    const found = leaks(copy, docs, Array.from(liveKeys(docs).keys()));
    if (found.length) return { refused: found };
    if (cleaned) await store.putBytes(copyPictureKey(id, did), cleaned.body, cleaned.type);
    else await store.del(copyPictureKey(id, did));
    await store.put(copyKey(id, did), JSON.stringify(copy));
    await store.put(thumbKey(id, did), JSON.stringify(thumbOf(copy)));
    return { copy, info: { picture: !!cleaned, alone: designingAlone(docs.plan), areaM2: Math.round(landArea(docs.plan.land)) } };
  }

  /* ---------------- the private routes ---------------- */
  const r = express.Router();
  r.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.set("Referrer-Policy", "no-referrer");
    res.set("Cache-Control", "no-store");
    next();
  });
  r.use(express.json({ limit: "16kb" }));
  // changing calls must be JSON, which a cross-site form cannot send
  r.use((req, res, next) => {
    if (req.method === "POST" && !req.is("application/json")) {
      res.status(400).json({ error: "bad" });
      return;
    }
    next();
  });
  const fail = (res: Response, code: Code) => {
    res.status(STATUS[code]).json({ error: code });
  };
  const route = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, _next: NextFunction) => {
    fn(req, res).catch((e: unknown) => {
      const code = (e as { code?: unknown })?.code;
      if ((e instanceof Refused || e instanceof SettleError || typeof code === "string") && typeof code === "string" && code in STATUS) {
        if (!res.headersSent) fail(res, code as Code);
        return;
      }
      console.error("[Settlement] request failed:", e instanceof Error ? e.message : "unknown");
      if (!res.headersSent) res.status(500).json({ error: "server" });
    });
  };
  const idOf = (req: Request) => {
    if (!SETTLE_ID.test(req.params.id)) throw new Refused("not-found");
    return req.params.id;
  };
  async function startSession(req: Request, res: Response, id: string, kind: SettleKeyKind, gen: number) {
    const key = settleKey(id, kind, gen);
    const sid = sidOf(key);
    setSessionCookie(req, res, sid, await signSettleSession({ s: id, kind, gen, sid }));
    return sid;
  }
  const links = (doc: Settlement) => ({ keeper: settleKey(doc.id, "keeper", doc.gens.keeper), invite: settleKey(doc.id, "invite", doc.gens.invite) });
  const viewOf = async (doc: Settlement, who: SettleWho) => settlementView(doc, who, who.keeper || who.domainId ? await thumbsOf(doc) : {});

  /* begin: from one of your designs */
  r.post(
    "/new",
    route(async (req, res) => {
      const p = newSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const design = await designOf(req);
      if (!design) return fail(res, "not-allowed");
      const name = clean(p.data.name, SETTLE_LIMITS.name);
      if (!nameOk(name, SETTLE_LIMITS.nameMin)) return fail(res, "bad");
      // a form sent faster than a person can type is told so honestly: a real person who was quick gets a way to try again,
      // never two links that open nothing. Only the hidden field, which no person fills, is answered with a quiet pretend.
      if (!p.data.company?.trim() && typeof p.data.startedAt === "number" && d.now() - p.data.startedAt < 2500) return fail(res, "slow-down");
      const bot = !!p.data.company?.trim();
      if (!bot && over("new", addressOf(req))) return fail(res, "slow-down");
      const id = nanoid(14);
      const doc = newSettlement(id, { name, words: p.data.words }, ctx());
      if (!bot) {
        await save(doc);
        await store.put(settleKeyPath(settleKey(id, "keeper", 1)), JSON.stringify({ s: id, kind: "keeper", gen: 1 }));
        await store.put(settleKeyPath(settleKey(id, "invite", 1)), JSON.stringify({ s: id, kind: "invite", gen: 1 }));
      }
      const ssid = await startSession(req, res, id, "keeper", 1);
      res.json({ ssid, view: await viewOf(doc, { keeper: true, invited: false }), links: links(doc) });
    }),
  );

  /* open a link: the keepers' or the invitation */
  r.post(
    "/open",
    route(async (req, res) => {
      const p = openSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const ip = addressOf(req);
      if (over("open", ip)) return fail(res, "slow-down");
      const miss = () => {
        const tooMany = full("openMiss", ip);
        count("openMiss", ip);
        fail(res, tooMany ? "slow-down" : "not-found");
      };
      const key = p.data.key;
      if (!isKeyShape(key)) return miss();
      const rec = await readJson<{ s: string; kind: SettleKeyKind; gen: number }>(settleKeyPath(key));
      if (!rec) return miss();
      const doc = await load(rec.s);
      // the lookup must still be this settlement's live link of that kind
      if (!doc || doc.gens[rec.kind] !== rec.gen || settleKey(doc.id, rec.kind, rec.gen) !== key) return miss();
      const ssid = await startSession(req, res, doc.id, rec.kind, rec.gen);
      const { who } = await whoFor(req, doc);
      const me: SettleWho = { ...who, keeper: rec.kind === "keeper" || who.keeper, invited: rec.kind === "invite" };
      res.json({ ssid, id: doc.id, view: await viewOf(doc, me) });
    }),
  );

  /* which settlements this design is in */
  r.get(
    "/mine",
    route(async (req, res) => {
      const design = await designOf(req);
      if (!design) return fail(res, "not-allowed");
      if (over("read", addressOf(req))) return fail(res, "slow-down");
      const ids = (await readJson<{ ids: string[] }>(byDesignKey(design.wid)))?.ids ?? [];
      const out: { id: string; name: string; count: number }[] = [];
      for (const id of ids.slice(0, 50)) {
        const doc = await load(id);
        if (doc && doc.domains.some((x) => x.wid === design.wid)) out.push({ id, name: doc.name, count: doc.domains.length });
      }
      res.json({ settlements: out });
    }),
  );

  r.get(
    "/:id",
    route(async (req, res) => {
      const id = idOf(req);
      if (over("read", addressOf(req))) return fail(res, "slow-down");
      let doc = await load(id);
      if (!doc) return fail(res, "not-found");
      const first = await whoFor(req, doc);
      if (!anyone(first.who)) return fail(res, "not-found");
      doc = await prune(doc);
      const { who } = await whoFor(req, doc);
      if (!anyone(who)) return fail(res, "not-found");
      res.json(await viewOf(doc, who));
    }),
  );

  r.get(
    "/:id/links",
    route(async (req, res) => {
      const doc = await load(idOf(req));
      if (!doc) return fail(res, "not-found");
      const { who } = await whoFor(req, doc);
      if (!who.keeper) return fail(res, anyone(who) ? "not-allowed" : "not-found");
      res.json(links(doc));
    }),
  );

  r.post(
    "/:id/do",
    route(async (req, res) => {
      const id = idOf(req);
      const ip = addressOf(req);
      if (over("doAddr", ip)) return fail(res, "slow-down");
      const p = settleStepSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const step = p.data;
      const before = await load(id);
      if (!before) return fail(res, "not-found");
      const first = await whoFor(req, before);
      if (!first.who.keeper && !first.who.domainId) return fail(res, anyone(first.who) ? "not-allowed" : "not-found");
      if (over("do", `${id}|${req.get("x-settlement") ?? ""}|${first.design?.wid ?? ""}`)) return fail(res, "slow-down");
      // lane SEC3: a gathering's words reach every domain: nothing private from the caller's own design may stand in them
      // (as they would be kept: the form says that emails and links are taken out, so those are no reason to refuse it)
      if (step.step === "gathering.add" && first.design) {
        const found = Array.from(new Set([
          ...privateInWords([clean(step.title, SETTLE_LIMITS.title), cleanForMembers(step.note, SETTLE_LIMITS.note), cleanForMembers(step.bring, SETTLE_LIMITS.bring)], first.design.docs),
          ...privateInWords([cleanWhere(step.where, SETTLE_LIMITS.where)], withoutPlaceWords(first.design.docs)),
        ]));
        if (found.length) {
          res.status(422).json({ error: "private", found });
          return;
        }
      }
      // a new name reaches every domain too: the same check as joining makes, so a change of name is no way round it
      if (step.step === "goesBy.set" && first.design) {
        const found = privateInWords([clean(step.goesBy, SETTLE_LIMITS.goesBy)], first.design.docs);
        if (found.length) {
          res.status(422).json({ error: "private", found });
          return;
        }
      }
      const out = await change(id, async (doc) => {
        // asked again inside the lane: a keeper's link may have been replaced, a domain removed
        const { who } = await whoFor(req, doc);
        // a listing gets its own public id, twelve characters, apart from every other id
        const a = applySettleStep(doc, step, who, step.step === "listed.set" ? { now: ctx().now, id: () => nanoid(12) } : ctx());
        return { doc: a.doc, result: { a, who } };
      });
      const { a } = out;
      if (a.gone) await domainGone(id, a.gone);
      if (step.step === "invite.renew") {
        await store.del(settleKeyPath(settleKey(id, "invite", a.doc.gens.invite - 1)));
        await store.put(settleKeyPath(settleKey(id, "invite", a.doc.gens.invite)), JSON.stringify({ s: id, kind: "invite", gen: a.doc.gens.invite }));
      }
      // lane SEC3: a new keepers' link: the old one and every session it opened stop at once; this browser moves to the new one
      let newSsid: string | undefined;
      if (step.step === "keeper.renew") {
        await store.del(settleKeyPath(settleKey(id, "keeper", a.doc.gens.keeper - 1)));
        await store.put(settleKeyPath(settleKey(id, "keeper", a.doc.gens.keeper)), JSON.stringify({ s: id, kind: "keeper", gen: a.doc.gens.keeper }));
        newSsid = await startSession(req, res, id, "keeper", a.doc.gens.keeper);
      }
      if (a.listing === "on" || (a.doc.listed && step.step === "rename")) await indexOn(a.doc);
      if (a.listing === "off") await indexOff(id);
      // the new keepers' cookie is set on this answer, not yet on this request: it is this keeper's all the same
      const after = await whoFor(req, a.doc);
      if (newSsid) after.who = { ...after.who, keeper: true };
      const body: Record<string, unknown> = { view: await viewOf(a.doc, after.who) };
      if (a.id) body.id = a.id;
      if (step.step === "invite.renew" || step.step === "keeper.renew") body.links = links(a.doc);
      if (newSsid) body.ssid = newSsid;
      res.json(body);
    }),
  );

  /* join with a design: the invitation (or the keepers' link) and the design's own partner session */
  r.post(
    "/:id/join",
    route(async (req, res) => {
      const id = idOf(req);
      const p = joinSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const doc0 = await load(id);
      if (!doc0) return fail(res, "not-found");
      const first = await whoFor(req, doc0);
      if (!first.who.keeper && !first.who.invited) return fail(res, first.who.domainId ? "taken" : "not-found");
      const design = first.design;
      if (!design) return fail(res, "not-allowed");
      if (first.who.domainId) return fail(res, "taken");
      const goesBy = clean(p.data.goesBy, SETTLE_LIMITS.goesBy);
      if (!nameOk(goesBy, SETTLE_LIMITS.goesByMin)) return fail(res, "bad");
      // lane SEC3: the name a domain goes by reaches every domain: nothing private from its own design may stand in it
      const privateName = privateInWords([goesBy], design.docs);
      if (privateName.length) {
        res.status(422).json({ error: "private", found: privateName });
        return;
      }
      if (over("join", design.wid)) return fail(res, "slow-down");
      if (doc0.domains.length >= SETTLE_LIMITS.domains) return fail(res, "full");
      const did = nanoid(10);
      const built = await buildCopy(id, did, design.wid, design.docs, p.data.picture === true);
      if ("refused" in built) {
        res.status(422).json({ error: "private", found: built.refused });
        return;
      }
      let joined: Settlement;
      try {
        joined = await change(id, async (doc) => {
          const { who } = await whoFor(req, doc);
          if (!who.keeper && !who.invited) throw new Refused("not-found");
          if (doc.domains.some((x) => x.wid === design.wid)) throw new Refused("taken");
          const c = ctx();
          const j = joinDomain(doc, { goesBy, wid: design.wid, onPublicMap: p.data.publicMap === true, ...built.info }, { now: c.now, id: () => did });
          return { doc: j.doc, result: j.doc };
        });
      } catch (e) {
        await dropCopy(id, did);
        throw e;
      }
      await markDesign(design.wid, id, true);
      const { who } = await whoFor(req, joined);
      res.json({ view: await viewOf(joined, who), domainId: did });
    }),
  );

  /* "Send my latest design" */
  r.post(
    "/:id/send",
    route(async (req, res) => {
      const id = idOf(req);
      const p = sendSchema.safeParse(req.body ?? {});
      if (!p.success) return fail(res, "bad");
      const doc0 = await load(id);
      if (!doc0) return fail(res, "not-found");
      const first = await whoFor(req, doc0);
      if (!first.who.domainId || !first.design) return fail(res, anyone(first.who) ? "not-allowed" : "not-found");
      if (over("send", first.design.wid)) return fail(res, "slow-down");
      const did = first.who.domainId;
      const built = await buildCopy(id, did, first.design.wid, first.design.docs, p.data.picture === true);
      if ("refused" in built) {
        res.status(422).json({ error: "private", found: built.refused });
        return;
      }
      const next = await change(id, (doc) => {
        if (!doc.domains.some((x) => x.id === did)) throw new Refused("not-found");
        const n = domainSent(doc, did, built.info, ctx());
        return { doc: n, result: n };
      });
      const { who } = await whoFor(req, next);
      res.json({ view: await viewOf(next, who) });
    }),
  );

  /* close it: everything in it goes, at once. No design is touched. */
  r.post(
    "/:id/close",
    route(async (req, res) => {
      const id = idOf(req);
      if (!closeSchema.safeParse(req.body).success) return fail(res, "bad");
      const doc0 = await load(id);
      if (!doc0) return fail(res, "not-found");
      const { who } = await whoFor(req, doc0);
      if (!who.keeper) return fail(res, anyone(who) ? "not-allowed" : "not-found");
      const doc = await serial(`s:${id}`, async () => {
        const cur = await load(id);
        if (!cur) throw new Refused("not-found");
        await store.del(settleDocKey(id));
        return cur;
      });
      for (const dm of doc.domains) await domainGone(id, dm);
      for (let g = 1; g <= doc.gens.invite; g++) await store.del(settleKeyPath(settleKey(id, "invite", g)));
      for (let g = 1; g <= doc.gens.keeper; g++) await store.del(settleKeyPath(settleKey(id, "keeper", g)));
      await indexOff(id);
      for (const k of await store.list(`weddings/settlements/${id}/`)) await store.del(k);
      res.json({ closed: true });
    }),
  );

  /* one domain's copy, for the people of the settlement */
  r.get(
    "/:id/domains/:did",
    route(async (req, res) => {
      const id = idOf(req);
      if (!DOMAIN_ID.test(req.params.did)) return fail(res, "not-found");
      if (over("read", addressOf(req))) return fail(res, "slow-down");
      const doc = await load(id);
      if (!doc) return fail(res, "not-found");
      const { who } = await whoFor(req, doc);
      if (!who.keeper && !who.domainId) return fail(res, "not-found");
      if (!doc.domains.some((x) => x.id === req.params.did)) return fail(res, "not-found");
      const raw = await store.get(copyKey(id, req.params.did));
      if (!raw) return fail(res, "not-found");
      res.type("json").send(raw);
    }),
  );

  r.get(
    "/:id/domains/:did/picture",
    route(async (req, res) => {
      const id = idOf(req);
      if (!DOMAIN_ID.test(req.params.did)) return fail(res, "not-found");
      const doc = await load(id);
      if (!doc) return fail(res, "not-found");
      const { who } = await whoFor(req, doc);
      const dm = doc.domains.find((x) => x.id === req.params.did);
      if ((!who.keeper && !who.domainId) || !dm || !dm.picture) return fail(res, "not-found");
      const got = await store.getBytes(copyPictureKey(id, dm.id));
      if (!got) return fail(res, "not-found");
      res.set("Cache-Control", "private, no-cache");
      res.set("X-Content-Type-Options", "nosniff");
      res.set("Content-Security-Policy", "default-src 'none'");
      res.type(got.contentType).send(Buffer.from(got.body));
    }),
  );

  r.use((_req, res) => fail(res, "not-found"));
  r.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (!res.headersSent) fail(res, "bad");
  });
  d.app.use("/api/w/settle", r);

  /* ---------------- the public side: a listed settlement's name and map ---------------- */
  const pub = express.Router();
  pub.use((_req, res, next) => {
    res.set("Cache-Control", "no-cache");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  pub.use(express.json({ limit: "8kb" }));
  const send = (res: Response, status: number, error: string) => {
    res.set("Cache-Control", "no-store");
    res.status(status).json({ error });
  };
  const guard = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      console.error("[Settlement] public request failed:", e instanceof Error ? e.message : "unknown");
      if (!res.headersSent) send(res, 500, "server");
    });
  };
  async function listedByPid(pid: string): Promise<Settlement | null> {
    if (!SETTLE_PUBLIC_ID.test(pid)) return null;
    const line = (await readIndex()).find((e) => e.pid === pid);
    if (!line) return null;
    const doc = await load(line.sid);
    return doc && doc.listed?.pid === pid ? doc : null;
  }

  const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
  const takedownPage = (res: Response, status: number, body: string) =>
    res
      .set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" })
      .status(status)
      .type("html")
      .send(
        `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Listed settlement</title><main style="font:18px Georgia,serif;margin:3rem auto;max-width:28rem;padding:0 1rem">${body}</main></html>`,
      );
  const BAD_LINK = "<p>This link is not good any more.</p>";

  // the take-down page: GET shows it and changes nothing (mail scanners follow links), POST does it
  pub.get(
    "/takedown",
    guard(async (req, res) => {
      const t = typeof req.query.t === "string" ? req.query.t : "";
      const got = await readSettleTakedown(t);
      if (!got) return void takedownPage(res, 404, BAD_LINK);
      const doc = await listedByPid(got.pid);
      if (!doc) return void takedownPage(res, 200, "<p>This settlement is not in the library, so there is nothing to take down.</p>");
      takedownPage(
        res,
        200,
        `<h1 style="font-size:1.4rem">Take this settlement out of the library?</h1><p>${esc(doc.name)}</p><p>${esc(got.pid)}</p><p>This takes its name and map out of the shared library. The settlement itself and its domains are not touched, and its keepers see a note.</p><form method="post" action="/api/space/settlements/takedown?t=${encodeURIComponent(t)}"><button style="font:inherit;padding:.7rem 1.2rem;border-radius:999px;border:0;background:#2F5236;color:#FBF6EA">Take it down</button></form>`,
      );
    }),
  );
  pub.post(
    "/takedown",
    guard(async (req, res) => {
      const t = typeof req.query.t === "string" ? req.query.t : "";
      const got = await readSettleTakedown(t);
      if (!got) return void takedownPage(res, 404, BAD_LINK);
      const doc = await listedByPid(got.pid);
      if (!doc) return void takedownPage(res, 200, "<p>This settlement was already down. Nothing more to do.</p>");
      await change(doc.id, (cur) => {
        if (cur.listed?.pid !== got.pid) return { doc: null, result: null };
        const next: Settlement = { ...cur, v: cur.v + 1, updatedAt: ctx().now, takenDownAt: ctx().now };
        delete next.listed;
        return { doc: next, result: null };
      });
      await indexOff(doc.id);
      takedownPage(res, 200, "<p>It is out of the library. The settlement itself was not touched.</p>");
    }),
  );

  pub.get(
    "/",
    guard(async (req, res) => {
      if (over("publicRead", addressOf(req))) return send(res, 429, "slow-down");
      const pageRaw = typeof req.query.page === "string" ? req.query.page : "1";
      if (!/^\d{1,4}$/.test(pageRaw)) return send(res, 400, "bad");
      const page = Math.max(1, Number(pageRaw));
      const all = await readIndex();
      const slice = all.slice((page - 1) * SETTLE_LIMITS.perPage, page * SETTLE_LIMITS.perPage);
      const settlements = (
        await Promise.all(
          slice.map(async (e) => {
            const doc = await load(e.sid);
            if (!doc || doc.listed?.pid !== e.pid) return null;
            return publicSettlement(doc, await thumbsOf(doc));
          }),
        )
      ).filter(Boolean);
      res.json({ settlements, total: all.length, page, pages: Math.max(1, Math.ceil(all.length / SETTLE_LIMITS.perPage)) });
    }),
  );

  pub.get(
    "/:pid",
    guard(async (req, res) => {
      if (over("publicRead", addressOf(req))) return send(res, 429, "slow-down");
      const doc = await listedByPid(req.params.pid);
      if (!doc) return send(res, 404, "not-found");
      res.json(publicSettlement(doc, await thumbsOf(doc)));
    }),
  );

  pub.post(
    "/:pid/report",
    guard(async (req, res) => {
      const p = reportSchema.safeParse(req.body);
      if (!p.success) return send(res, 400, "bad");
      const reason = cleanLong(p.data.reason, SETTLE_LIMITS.report) || p.data.reason.trim().slice(0, SETTLE_LIMITS.report);
      if (!reason) return send(res, 400, "bad");
      if (over("report", addressOf(req))) return send(res, 429, "slow-down");
      const doc = await listedByPid(req.params.pid);
      if (!doc) return send(res, 404, "not-found");
      const pid = req.params.pid;
      const link = `${originOf(req)}/api/space/settlements/takedown?t=${encodeURIComponent(await signSettleTakedown(pid))}`;
      const mail: Mail = {
        to: ENV.ownerEmail,
        subject: "A listed settlement was reported",
        text: [
          `Settlement: ${pid}`,
          "Its name, as its keepers typed it (links taken out):",
          quoted(doc.name, 2),
          "The reason, as the reporter typed it (links taken out):",
          quoted(reason),
          "",
          "The only real links in this email are the two below.",
          `Page: ${originOf(req)}/space/s/${pid}`,
          `Take it down: ${link}`,
          `The link opens a page that asks you to confirm first, and it works for ${SETTLE_TAKEDOWN_DAYS} days. Until you press its button the settlement stays listed.`,
          "Taking it down only takes its name and map out of the library. The settlement and its domains are not touched, and its keepers see a note.",
        ].join("\n"),
      };
      const job = d.mailer(mail).catch(() => false);
      d.pending.add(job);
      void job.finally(() => d.pending.delete(job));
      res.set("Cache-Control", "no-store");
      res.json({ ok: true });
    }),
  );

  pub.use((_req, res) => send(res, 404, "not-found"));
  pub.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => send(res, 400, "bad"));
  d.app.use("/api/space/settlements", pub);

  return { load, forgetDesign, listed: async (pid: string) => (await listedByPid(pid)) !== null };
}

/*
 * The wedding rite's HTTP routes, all under /api/w. The contract is in
 * docs/plans/vedic-wedding-rite-contract.md. In short: a link key is traded
 * once for a cookie (POST /open), every later call names its cookie with the
 * X-Wedding header, and the server turns the cookie into one wedding id and
 * one role. The client never names a wedding. Every answer is shaped for the
 * asker's role by shared/wedding/view.ts.
 */

import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { applyStep, HasGrove, HiddenFull, joinSeatB, newDocs, ShareRefusal, withLandImage, type ApplyCtx } from "../../shared/wedding/apply";
import { StepError, stepSchema, type Step } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Links, type Seat } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { circleOpen } from "../../shared/wedding/stages";
import { stripHidden } from "../../shared/wedding/text";
import { isTooFast } from "../questReply";
import { deriveKey, isKeyShape, isSid, liveKeys, sha256hex, sidOf, type KeyKind } from "./keys";
import { addressOf, createByteBudget, createLimiter, type Bucket } from "./limits";
import { addLibraryRoutes, createLibrary, type LibraryClient } from "./library";
import { addNeighborRoutes, createNeighbors, type NeighborsClient } from "./neighbors";
import { addPlaceRoutes, createPlace, type PlaceClient } from "./place";
import { mountCommons } from "./commons";
import { mountPhotos, photoIds } from "./photos";
import { mountDownload } from "./download";
import { mountReading, writerFromEnv, type ReadingWriter } from "./reading";
import type { Outbound } from "./outbound";
import { mountSettlements, type SettleHandle, type SettleOptions } from "./settlement";
import { magicMail, originOf, reportMail, resendMailer, type Mailer } from "./mail";
import { CIRCLE_MAX_BYTES, DESIGN_MAX_BYTES, WeddingRepo, type MutateResult } from "./repo";
import {
  clearSessionCookie,
  cookieName,
  heldSession,
  readCookie,
  readMagic,
  readSession,
  readSwitch,
  roleOf,
  setSessionCookie,
  MAGIC_MINUTES,
  signMagic,
  signSession,
  signSwitch,
  type Session,
  type SessionKind,
} from "./session";
import { acceptImage } from "./imagefile";
import { ryeSecret, signingSecret } from "./secret";
import { storeFromEnv, storeLine, watchStore, type StoreHealth, type WeddingStore } from "./store";
import { designTitle } from "../../shared/wedding/terms";

export interface WeddingOptions {
  store?: WeddingStore;
  mailer?: Mailer;
  /** override the hourly limits (tests) */
  limits?: Partial<Record<Bucket, number>>;
  now?: () => number;
  /** the open plant library (tests give a fake) */
  library?: LibraryClient;
  /** the open place lookup (tests give a fake) */
  place?: PlaceClient;
  /** the open wild neighbors lookup (tests give a fake) */
  neighbors?: NeighborsClient;
  /** how many designs the public index lists (tests) */
  commonsIndexMax?: number;
  /** lane 6b: who writes readings (tests give a fake; null means not set up), and the site's budget for it (tests) */
  reading?: ReadingWriter | null;
  readingOutbound?: Outbound;
  /** Fix-S (QA2-07): bytes of photos and ground pictures one address may send in a day (tests) */
  photoBytesPerDay?: number;
}

/**
 * Fix-S (QA2-07): photos on notes and ground pictures, per address and day. A planting day on one Wi-Fi (the
 * circle's 80 MB of photos, the partners' photos of the day, a ground picture or two) fits, and so does a couple
 * bringing a whole album in on their first day; one address can no longer fill the store with fresh designs.
 */
export const PHOTO_BYTES_PER_DAY = 250_000_000;

export interface WeddingHandle {
  repo: WeddingRepo;
  /** housekeeping: finish due deletions, drop weddings nobody began, photos nobody attached and used sign-in records. Returns how many weddings went. */
  sweep(): Promise<number>;
  /** resolves when background work (sign-in emails) is done */
  settled(): Promise<void>;
  /** can the wedding store be used? /health reports this */
  health(): StoreHealth;
  /** lane SEC3: the settlements, for tests (a settlement's record as kept) */
  settlements: SettleHandle;
  /** what the page's head needs to know: is this shared design, this listed settlement, really there, and what is the design called? */
  shared: { design(id: string): Promise<boolean>; settlement(pid: string): Promise<boolean>; head(id: string): Promise<{ title: string; about?: string } | null> };
}

/**
 * Fix-S (S3): "your-share", a guest at their own share of a list; "day-full", an address's photo bytes for the day
 * spent; "hidden-full" (nit 4), as many rhymes hidden as are kept; "has-grove", a second family grove
 */
type ErrCode = StepError["code"] | "closed" | "slow-down" | "your-share" | "day-full" | "hidden-full" | "has-grove";

const STATUS: Record<ErrCode, number> = {
  bad: 400,
  closed: 401,
  "not-allowed": 403,
  "not-yours": 403,
  "not-found": 404,
  taken: 409,
  full: 409,
  "has-claims": 409,
  resting: 423,
  "slow-down": 429,
  "your-share": 409,
  "day-full": 429,
  "hidden-full": 409,
  "has-grove": 409,
};

class HttpError extends Error {
  constructor(public code: ErrCode) {
    super(code);
  }
}

const GIVING = new Set(["claim.add", "offer.add", "rhyme.add"]);

/**
 * Fix-S (QA2-04, S7): the byte ceiling a step meets. A partner's steps meet the design's; the circle's steps that add
 * an entry meet the circle's lower one, so the partners keep room above it; the circle's other steps (letting go of a
 * gift, arriving, planting) add nothing to speak of and are never refused for size.
 */
const CIRCLE_ADDS = new Set(["claim.add", "offer.add", "rhyme.add", "journal.add"]);
function ceilingFor(partner: boolean, step: string): { maxBytes?: number } {
  if (partner) return { maxBytes: DESIGN_MAX_BYTES };
  return CIRCLE_ADDS.has(step) ? { maxBytes: CIRCLE_MAX_BYTES } : {};
}

const nameField = z.string().overwrite(stripHidden).trim().max(LIMITS.name).optional();
const createSchema = z.object({
  a: z.object({ word: z.enum(["God", "Goddess"]), name: nameField }),
  b: z.object({ word: z.enum(["God", "Goddess"]), name: nameField }),
  ownWords: z.string().overwrite(stripHidden).trim().max(LIMITS.words).optional(),
  kind: z.enum(["wedding", "land"]).optional(),
  together: z.boolean().optional(),
  name: nameField,
  email: z.string().trim().email().max(320).optional(),
  company: z.string().optional(),
  startedAt: z.number().optional(),
});
const openSchema = z.object({ key: z.string().max(200).optional(), magic: z.string().max(4000).optional() });
const magicSchema = z.object({ email: z.string().trim().email().max(320) });
const reportSchema = z.object({ reason: z.string().trim().min(1).max(1000) });

/** Is this session still the current one for its link? */
function sessionOk(docs: Docs, s: Session): boolean {
  const g = docs.priv.gens;
  switch (s.kind) {
    case "a":
    case "b":
      return g[s.kind] === s.gen && (s.kind === "a" || docs.plan.couple.seats.b.joined);
    case "elder":
      return g.elder === s.gen;
    // a land design with no planting day has no circle: its guest and household links stay shut,
    // and they open again, the very same links, when a planting day is called
    case "guest":
      return circleOpen(docs.plan) && g.guest > 0 && g.guest === s.gen;
    case "hh":
      return circleOpen(docs.plan) && !!s.hid && Object.prototype.hasOwnProperty.call(g.households, s.hid) && g.households[s.hid] === s.gen;
  }
}

/** The versions a view carries, as the client echoes them: plan.circle.day.after, plus the private one for partners. */
export function versionsOf(view: { v: { plan: number; circle: number; day: number; after: number; couple?: number } }): string {
  const v = view.v;
  return [v.plan, v.circle, v.day, v.after, ...(v.couple !== undefined ? [v.couple] : [])].join(".");
}

function actorOf(s: Session): Actor {
  return { role: s.role, ...(s.seat ? { seat: s.seat } : {}), ...(s.hid ? { householdId: s.hid } : {}), guestId: s.gid };
}

function linksFor(docs: Docs, seat: Seat): Links {
  const wid = docs.plan.id;
  const g = docs.priv.gens;
  const links: Links = {
    me: deriveKey(wid, seat, "", g[seat]),
    elder: deriveKey(wid, "elder", "", g.elder),
    households: {},
  };
  if (!docs.plan.couple.seats.b.joined) links.invite = deriveKey(wid, "invite", "", g.invite);
  if (g.guest > 0) links.guest = deriveKey(wid, "guest", "", g.guest);
  for (const [hid, gen] of Object.entries(g.households)) links.households[hid] = deriveKey(wid, "hh", hid, gen);
  return links;
}

/** the key a session of this kind was opened with (its cookie name comes from it) */
function keyFor(docs: Docs, kind: SessionKind, hid?: string): string {
  const g = docs.priv.gens;
  const wid = docs.plan.id;
  switch (kind) {
    case "a":
    case "b":
      return deriveKey(wid, kind, "", g[kind]);
    case "elder":
      return deriveKey(wid, "elder", "", g.elder);
    case "guest":
      return deriveKey(wid, "guest", "", g.guest);
    case "hh":
      return deriveKey(wid, "hh", hid ?? "", g.households[hid ?? ""] ?? 0);
  }
}

function genFor(docs: Docs, kind: SessionKind, hid?: string): number {
  const g = docs.priv.gens;
  return kind === "a" || kind === "b" ? g[kind] : kind === "hh" ? (g.households[hid ?? ""] ?? 0) : g[kind];
}

export function mountWedding(app: Express, opts: WeddingOptions = {}): WeddingHandle {
  // no secret, no server: throws here, at startup, with a plain message (secret.ts)
  signingSecret();
  ryeSecret();
  const now = opts.now ?? Date.now;
  const chosen = opts.store ? null : storeFromEnv();
  const store: WeddingStore = opts.store ?? chosen!;
  if (chosen) console.log(storeLine(chosen.kind));
  const mailer = opts.mailer ?? resendMailer;
  const repo = new WeddingRepo(store, now);
  const limiter = createLimiter(opts.limits, now);
  const photoBytes = createByteBudget(opts.photoBytesPerDay ?? PHOTO_BYTES_PER_DAY, 24 * 60 * 60 * 1000, now);
  const pending = new Set<Promise<unknown>>();

  /* ---- is the store really usable? A broken bucket must never look healthy. ---- */
  const health: StoreHealth = chosen ? watchStore(store, chosen.kind) : { ok: true, store: "given" };

  /* ---- a sign-in link works once: its use is kept in the store, so a restart cannot open it again ---- */
  const MAGIC_KEEP_MS = (MAGIC_MINUTES + 5) * 60 * 1000;
  const magicKey = (jti: string) => `weddings/magic/${sha256hex(jti)}.json`;
  const usedNow = new Set<string>();
  /** true the first time a jti is used, false ever after */
  async function useMagic(jti: string): Promise<boolean> {
    if (usedNow.has(jti)) return false;
    usedNow.add(jti);
    if (await store.get(magicKey(jti))) return false;
    await store.put(magicKey(jti), JSON.stringify({ at: now() }));
    return true;
  }
  async function sweepMagic() {
    for (const k of await store.list("weddings/magic/")) {
      try {
        const at = (JSON.parse((await store.get(k)) ?? "null") as { at?: number } | null)?.at;
        if (typeof at !== "number" || now() - at > MAGIC_KEEP_MS) await store.del(k);
      } catch {
        await store.del(k).catch(() => undefined);
      }
    }
    usedNow.clear();
  }

  const ctxNow = (): ApplyCtx => ({ now: new Date(now()).toISOString(), id: () => nanoid(10) });

  const router = express.Router();

  // every answer: keep it out of search, previews and caches
  router.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.set("Referrer-Policy", "no-referrer");
    res.set("Cache-Control", "no-store");
    next();
  });
  // lane 6b: a written reading is asked for with two charts of numbers, so its body may be small
  const bigJson = express.json({ limit: "1mb" });
  const readingJson = express.json({ limit: "8kb" });
  router.use((req, res, next) => {
    if (req.path !== "/reading") return bigJson(req, res, next);
    readingJson(req, res, (err?: unknown) => (err ? void res.status(400).json({ error: "reading", refused: "bad-ask" }) : next()));
  });
  // changing calls must be JSON, which a cross-site form cannot send.
  // One exception is the switch form in the report email, which carries its own signed token.
  // The other is the ground picture, which must be sent as a picture type: a form cannot send
  // those either, and the X-Wedding header makes the browser ask first anyway.
  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
  router.use((req, res, next) => {
    if (req.method !== "POST" || req.path === "/switch") return next();
    const ok = req.path === "/image" || req.path === "/photo" ? !!req.is(IMAGE_TYPES) : !!req.is("application/json");
    if (!ok) {
      res.status(400).json({ error: "bad" });
      return;
    }
    next();
  });

  const fail = (res: Response, code: ErrCode): void => {
    res.status(STATUS[code]).json({ error: code });
  };

  const route =
    (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, _next: NextFunction) => {
      fn(req, res).catch((e: unknown) => {
        if (e instanceof HttpError || e instanceof StepError) {
          if (!res.headersSent) fail(res, e instanceof ShareRefusal || e instanceof HiddenFull || e instanceof HasGrove ? e.key : (e.code as ErrCode));
          return;
        }
        console.error("[Wedding] request failed:", e instanceof Error ? e.message : "unknown");
        if (!res.headersSent) res.status(500).json({ error: "server" });
      });
    };

  /** the session behind this request, with its wedding */
  async function auth(req: Request): Promise<{ sess: Session; docs: Docs; actor: Actor }> {
    const sid = req.get("x-wedding");
    if (!sid) throw new HttpError("not-allowed");
    if (!isSid(sid)) throw new HttpError("closed");
    const sess = await readSession(readCookie(req, cookieName(sid)), sid);
    if (!sess) throw new HttpError("closed");
    const docs = await repo.load(sess.wid);
    if (!docs) throw new HttpError("closed");
    check(docs, sess);
    return { sess, docs, actor: actorOf(sess) };
  }

  function check(docs: Docs, sess: Session) {
    if (!sessionOk(docs, sess)) throw new HttpError("closed");
    if (docs.priv.disabled) throw new HttpError("resting");
  }

  /** hand a browser its cookie for `kind`, keeping the guest id it already had */
  async function startSession(req: Request, res: Response, docs: Docs, kind: SessionKind, hid?: string, key?: string) {
    const sid = sidOf(key ?? keyFor(docs, kind, hid));
    const held = await heldSession(req, sid);
    const sess: Session = {
      wid: docs.plan.id,
      kind,
      role: roleOf(kind),
      ...(kind === "a" || kind === "b" ? { seat: kind } : {}),
      ...(hid ? { hid } : {}),
      gid: held && held.wid === docs.plan.id ? held.gid : nanoid(12),
      gen: genFor(docs, kind, hid),
      sid,
    };
    setSessionCookie(req, res, sid, await signSession(sess));
    return sess;
  }

  /* ---- create ---- */
  router.post(
    "/",
    route(async (req, res) => {
      const p = createSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const input = p.data;
      const bot = !!input.company?.trim() || isTooFast(input.startedAt, now());
      if (!bot && limiter.over("create", addressOf(req))) return fail(res, "slow-down");

      const wid = nanoid(16);
      const docs = newDocs(
        wid,
        {
          a: { word: input.a.word, ...(input.a.name ? { name: input.a.name } : {}) },
          b: { word: input.b.word, ...(input.b.name ? { name: input.b.name } : {}) },
          ...(input.ownWords ? { ownWords: input.ownWords } : {}),
          ...(input.email ? { email: input.email } : {}),
          ...(input.kind ? { kind: input.kind } : {}),
          ...(input.together ? { together: true } : {}),
          ...(input.name ? { name: input.name } : {}),
        },
        ctxNow(),
      );
      // a bot gets a believable answer and nothing is stored
      if (!bot) await repo.create(wid, docs);
      const sess = await startSession(req, res, docs, "a");
      res.json({ sid: sess.sid, view: viewFor(docs, actorOf(sess)), links: linksFor(docs, "a") });
    }),
  );

  /* ---- open: trade a key or a sign-in link for a cookie ---- */
  router.post(
    "/open",
    route(async (req, res) => {
      const p = openSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");

      if (p.data.magic) {
        const token = p.data.magic.startsWith("m.") ? p.data.magic.slice(2) : p.data.magic;
        const m = await readMagic(token);
        if (!m || !(await useMagic(m.jti))) return fail(res, "not-found");
        const docs = await repo.load(m.wid);
        if (!docs) return fail(res, "not-found");
        if (docs.priv.disabled) return fail(res, "resting");
        if (m.seat === "b" && !docs.plan.couple.seats.b.joined) return fail(res, "not-found");
        const sess = await startSession(req, res, docs, m.seat);
        res.json({ sid: sess.sid, view: viewFor(docs, actorOf(sess)) });
        return;
      }

      const key = p.data.key;
      if (!isKeyShape(key)) return fail(res, "not-found");
      // A whole gathering may open one printed guest link on one Wi-Fi, so the address alone gets a high
      // ceiling. A browser that already holds this link's cookie is counted as itself. Keys that open
      // nothing are what guessing looks like, so those have a budget of their own per address.
      const ip = addressOf(req);
      if (limiter.over("openAddr", ip)) return fail(res, "slow-down");
      const held = await heldSession(req, sidOf(key));
      if (held && limiter.over("open", `${held.wid}|${held.gid}`)) return fail(res, "slow-down");
      // a real key always opens, whatever else came from this address: only the misses are held back
      const miss = () => {
        const tooMany = limiter.full("openMiss", ip);
        limiter.count("openMiss", ip);
        fail(res, tooMany ? "slow-down" : "not-found");
      };
      const rec = await repo.keyRecord(key);
      if (!rec) return miss();
      let docs = await repo.load(rec.wid);
      // the lookup must still be a live key of this very wedding
      if (!docs || !liveKeys(docs).has(key) || deriveKey(rec.wid, rec.kind as KeyKind, rec.id ?? "", rec.gen) !== key) {
        return miss();
      }
      if (docs.priv.disabled) return fail(res, "resting");

      const kind = rec.kind;
      let sessKind: SessionKind;
      let hid: string | undefined;
      if (kind === "invite") {
        // seat b joins once; after that this key is dead
        const out = await repo.mutate(rec.wid, (d) => {
          if (d.plan.couple.seats.b.joined) throw new HttpError("not-found");
          return { docs: joinSeatB(d, ctxNow()), touched: ["plan"], result: null };
        });
        if (!out) return fail(res, "not-found");
        docs = out.docs;
        sessKind = "b";
      } else if (kind === "a" || kind === "b") {
        if (kind === "b" && !docs.plan.couple.seats.b.joined) return fail(res, "not-found");
        sessKind = kind;
      } else if (kind === "elder") {
        sessKind = kind;
      } else if (kind === "guest") {
        if (!circleOpen(docs.plan)) return fail(res, "closed");
        sessKind = kind;
      } else if (kind === "hh") {
        if (!circleOpen(docs.plan)) return fail(res, "closed");
        hid = rec.id;
        if (!hid) return fail(res, "not-found");
        sessKind = "hh";
        const h = docs.circle.households.find((x) => x.id === hid);
        if (!h) return fail(res, "not-found");
        if (!h.openedAt) {
          const out = await repo.mutate(rec.wid, (d) => {
            const circle = structuredClone(d.circle);
            const hh = circle.households.find((x) => x.id === hid);
            if (!hh) throw new HttpError("not-found");
            if (!hh.openedAt) {
              hh.openedAt = ctxNow().now;
              circle.v += 1;
              return { docs: { ...d, circle }, touched: ["circle"], result: null };
            }
            return { docs: d, touched: [], result: null };
          });
          if (!out) return fail(res, "not-found");
          docs = out.docs;
        }
      } else {
        return fail(res, "not-found");
      }
      const sess = await startSession(req, res, docs, sessKind, hid, key);
      res.json({ sid: sess.sid, view: viewFor(docs, actorOf(sess)) });
    }),
  );

  /* ---- sign-in email ---- */
  router.post(
    "/magic",
    route(async (req, res) => {
      const p = magicSchema.safeParse(req.body);
      if (limiter.over("mail", addressOf(req))) return fail(res, "slow-down");
      res.json({ ok: true }); // the same answer whoever the email belongs to, and however often it is asked
      if (!p.success) return;
      const email = p.data.email.trim().toLowerCase();
      // one mail to an address in a window, whatever the number of designs it holds and whoever asks.
      // Counted for every address asked about, known or not, so the count says nothing either.
      if (limiter.over("mailTo", sha256hex(email))) return;
      const origin = originOf(req);
      const job = (async () => {
        const links: { title: string; token: string }[] = [];
        const seen = new Set<string>();
        for (const rec of await repo.emailList(email)) {
          if (seen.has(`${rec.wid}|${rec.seat}`)) continue;
          seen.add(`${rec.wid}|${rec.seat}`);
          const docs = await repo.load(rec.wid);
          if (!docs || docs.priv.disabled) continue;
          if (!docs.plan.couple.seats[rec.seat].joined) continue;
          if (docs.priv.emails[rec.seat]?.trim().toLowerCase() !== email) continue;
          links.push({ title: designTitle(docs.plan), token: await signMagic(rec.wid, rec.seat, nanoid(16)) });
          if (links.length >= 20) break;
        }
        if (links.length) await mailer(magicMail(email, origin, links));
      })().catch(() => console.warn("[Wedding] sign-in email failed"));
      pending.add(job);
      void job.finally(() => pending.delete(job));
    }),
  );

  /* ---- read ---- */
  router.get(
    "/me",
    route(async (req, res) => {
      const { docs, actor } = await auth(req);
      const v = typeof req.query.v === "string" ? req.query.v : "";
      const view = viewFor(docs, actor);
      // the client sends back the versions it holds; nothing new means nothing to send
      if (/^\d+(\.\d+){3,4}$/.test(v) && v === versionsOf(view)) {
        res.status(204).end();
        return;
      }
      res.json(view);
    }),
  );

  /*
   * ---- lane SEC3: "Forget on this device" ends this browser's sessions ----
   * It only clears this browser's own cookies for the pages named, so it asks
   * for no session: a design forgotten here no longer opens from the
   * browser's history. Its private link still opens it, anywhere.
   */
  router.post(
    "/leave",
    route(async (req, res) => {
      const raw = (req.body as { sids?: unknown } | undefined)?.sids;
      const sids = Array.isArray(raw) ? Array.from(new Set(raw.filter(isSid))).slice(0, 40) : [];
      if (!sids.length) return fail(res, "bad");
      for (const sid of sids) clearSessionCookie(req, res, sid);
      res.json({ left: sids.length });
    }),
  );

  /* ---- change ---- */
  router.post(
    "/do",
    route(async (req, res) => {
      const { sess, actor } = await auth(req);
      const partner = actor.role === "partner";
      // per session and per address first, before the step is even read, so junk costs only its sender
      const person = `${sess.wid}|${sess.sid}|${sess.gid}`;
      if (limiter.over(partner ? "stepsPartner" : "stepsGuest", person)) return fail(res, "slow-down");
      // a whole gathering may share one Wi-Fi, so the address is only a high backstop, and never for a partner
      if (!partner && limiter.over("stepsAddr", addressOf(req))) return fail(res, "slow-down");
      const p = stepSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const step: Step = p.data;
      // gifts and rhymes: counted for each person, with the address as a backstop far above one person's share
      if (GIVING.has(step.step) && (limiter.over("give", person) || limiter.over("giveAddr", addressOf(req)))) return fail(res, "slow-down");
      // the design's own budget holds the circle back, never the partners, and counts only steps that applied
      // counted for each address, so one source that has the open link cannot stop a circle gathered somewhere else
      const circleBudget = `${sess.wid}|${addressOf(req)}`;
      if (!partner && limiter.full("steps", circleBudget)) return fail(res, "slow-down");
      // a note may carry only a photo this very browser sent to this design
      if (step.step === "journal.add" && step.photo && !(await photos.sentBy(sess.wid, step.photo.id, sess.gid))) return fail(res, "not-found");

      const ctx = ctxNow();
      let pictureBefore: string | undefined;
      let photosBefore: string[] = [];
      const out = await repo.mutate(sess.wid, (d): MutateResult<ReturnType<typeof applyStep>> => {
        check(d, sess);
        pictureBefore = d.plan.land.image?.id;
        photosBefore = photoIds(d);
        const a = applyStep(d, step, actor, ctx);
        return { docs: a.docs, touched: a.touched, result: a };
      }, ceilingFor(partner, step.step));
      if (!out) throw new HttpError("closed");
      if (!partner) limiter.count("steps", circleBudget);
      const applied = out.result;
      // a step that took the picture away, or swapped it, leaves the old bytes behind: delete them
      if (pictureBefore && !applied.deleteNow && out.docs.plan.land.image?.id !== pictureBefore) {
        await repo.delGround(sess.wid, pictureBefore);
      }
      await photos.afterStep(sess.wid, photosBefore, out.docs);
      if (applied.deleteNow) {
        await repo.remove(sess.wid);
        res.json({ deleted: true });
        return;
      }
      const body: Record<string, unknown> = { view: viewFor(out.docs, actor) };
      if (applied.id !== undefined) body.id = applied.id;
      // replacing your own link retires this cookie, so hand the browser the new one
      if (step.step === "link.rotate" && step.kind === "me" && sess.seat) {
        const next = await startSession(req, res, out.docs, sess.seat);
        body.sid = next.sid;
      }
      res.json(body);
    }),
  );

  /* ---- lane 6b: the written reading, from the two charts and the love story ---- */
  mountReading({ router, repo, store, now, route, fail, auth, check, writer: opts.reading !== undefined ? opts.reading : writerFromEnv({ storeKind: chosen?.kind }), outbound: opts.readingOutbound });

  /* ---- lane TRUST: "Download everything" as one zip, with the pictures ---- */
  mountDownload({ router, store, limiter, now, route, fail, auth });

  /* ---- photos kept with journal notes ---- */
  const photos = mountPhotos({ router, store, now, limiter, bytes: photoBytes, route, fail, auth });

  /* ---- the ground picture ---- */
  const picture = express.raw({ type: IMAGE_TYPES, limit: LIMITS.imageBytes });
  const whole = (v: unknown): number | null => {
    if (typeof v !== "string" || !/^\d{1,5}$/.test(v)) return null;
    const n = Number(v);
    return n >= 16 && n <= LIMITS.imagePx ? n : null;
  };

  router.post(
    "/image",
    picture,
    route(async (req, res) => {
      const { sess, actor } = await auth(req);
      if (actor.role !== "partner") throw new HttpError("not-allowed");
      if (limiter.over("image", sess.wid)) return fail(res, "slow-down");
      const w = whole(req.query.w);
      const h = whole(req.query.h);
      const body: unknown = req.body;
      if (w === null || h === null || !Buffer.isBuffer(body) || !body.length || body.length > LIMITS.imageBytes) {
        return fail(res, "bad");
      }
      // what is hidden in the file (EXIF with the place it was taken, XMP, comments) goes before it is kept,
      // and its true size must be the one declared: the picture can become public when the design is shared
      const clean = acceptImage(body, { w, h }, LIMITS.imagePx);
      if (!clean) return fail(res, "bad");
      if (!photoBytes.take(addressOf(req), clean.body.length)) return fail(res, "day-full");

      const id = nanoid(16);
      const giveBack = () => photoBytes.give(addressOf(req), clean.body.length);
      try {
        await repo.putGround(sess.wid, id, clean.body, clean.type);
      } catch (e) {
        giveBack();
        throw e;
      }
      const ctx = ctxNow();
      let old: string | undefined;
      let out;
      try {
        out = await repo.mutate(sess.wid, (d): MutateResult<null> => {
          check(d, sess);
          old = d.plan.land.image?.id;
          return { docs: withLandImage(d, { id, pxW: w, pxH: h }, ctx), touched: ["plan"], result: null };
        });
      } catch (e) {
        await repo.delGround(sess.wid, id);
        giveBack();
        throw e;
      }
      if (!out) {
        await repo.delGround(sess.wid, id);
        giveBack();
        throw new HttpError("closed");
      }
      if (old) await repo.delGround(sess.wid, old);
      res.json({ view: viewFor(out.docs, actor) });
    }),
  );

  router.get(
    "/image/:id",
    route(async (req, res) => {
      const { sess, docs } = await auth(req);
      const id = req.params.id;
      if (!/^[A-Za-z0-9_-]{8,40}$/.test(id) || docs.plan.land.image?.id !== id) return fail(res, "not-found");
      const got = await repo.getGround(sess.wid, id);
      if (!got) return fail(res, "not-found");
      // lane SEC3: asked again on every look (an unchanged picture costs a 304), so a removed one stops at once
      res.set("Cache-Control", "private, no-cache");
      res.set("ETag", `"g-${id}"`);
      res.set("X-Content-Type-Options", "nosniff");
      res.type(got.contentType).send(Buffer.from(got.body));
    }),
  );

  /* ---- links, export, report ---- */
  router.get(
    "/links",
    route(async (req, res) => {
      const { docs, actor } = await auth(req);
      if (actor.role !== "partner" || !actor.seat) throw new HttpError("not-allowed");
      res.json(linksFor(docs, actor.seat));
    }),
  );

  router.get(
    "/export",
    route(async (req, res) => {
      const { docs, actor } = await auth(req);
      if (actor.role !== "partner") throw new HttpError("not-allowed");
      const v = viewFor(docs, actor);
      res.set("Content-Disposition", 'attachment; filename="our-wedding.json"');
      res.json({ exportedAt: new Date(now()).toISOString(), plan: v.plan, circle: v.circle, day: v.day, after: v.after, couple: v.couple });
    }),
  );

  router.post(
    "/report",
    route(async (req, res) => {
      const { sess } = await auth(req);
      const p = reportSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      if (limiter.over("report", addressOf(req))) return fail(res, "slow-down");
      const t = encodeURIComponent(await signSwitch(sess.wid));
      const origin = originOf(req);
      const job = mailer(
        reportMail({
          wid: sess.wid,
          role: sess.role,
          reason: p.data.reason,
          offLink: `${origin}/api/w/switch?t=${t}&to=off`,
          onLink: `${origin}/api/w/switch?t=${t}&to=on`,
        }),
      ).catch(() => false);
      pending.add(job);
      void job.finally(() => pending.delete(job));
      res.json({ ok: true });
    }),
  );

  /* ---- the switch in the report email: the one thing a resting wedding still answers ---- */
  // Opening the link only shows a page with a button. Mail scanners follow
  // links, so nothing may change until a person presses it.
  const switchPage = (res: Response, status: number, body: string) =>
    res
      .status(status)
      .type("html")
      .send(
        `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Wedding switch</title><main style="font:18px Georgia,serif;margin:3rem auto;max-width:28rem;padding:0 1rem">${body}</main></html>`,
      );
  const switchOf = async (req: Request) => {
    const t = typeof req.query.t === "string" ? req.query.t : "";
    return { t, to: req.query.to === "on" ? ("on" as const) : ("off" as const), s: await readSwitch(t) };
  };

  router.get(
    "/switch",
    route(async (req, res) => {
      const { t, to, s } = await switchOf(req);
      if (!s) return void switchPage(res, 404, "<p>This switch link is not good any more.</p>");
      const label = to === "off" ? "Let this wedding rest" : "Wake this wedding";
      switchPage(
        res,
        200,
        `<h1 style="font-size:1.4rem">${label}?</h1><p>Wedding ${s.wid}</p><form method="post" action="/api/w/switch?t=${encodeURIComponent(t)}&amp;to=${to}"><button style="font:inherit;padding:.7rem 1.2rem;border-radius:999px;border:0;background:#2F5236;color:#FBF6EA">${label}</button></form>`,
      );
    }),
  );

  router.post(
    "/switch",
    route(async (req, res) => {
      const { to, s } = await switchOf(req);
      if (!s) return void switchPage(res, 404, "<p>This switch link is not good any more.</p>");
      const out = await repo.mutate(s.wid, (d) => {
        const priv = structuredClone(d.priv);
        if (to === "off") priv.disabled = true;
        else delete priv.disabled;
        priv.v += 1;
        return { docs: { ...d, priv }, touched: ["priv"], result: null };
      });
      if (!out) return void switchPage(res, 404, "<p>That wedding is gone.</p>");
      // a resting design's public copy stops being served, and is listed again when it wakes
      await commons.rest(s.wid, to === "off");
      // lane SEC3: a design Rye switched off leaves every settlement at once (waking it does not join it again)
      if (to === "off") await settlements.forgetDesign(s.wid);
      switchPage(res, 200, to === "off" ? "<p>This wedding is now resting.</p>" : "<p>This wedding is awake again.</p>");
    }),
  );

  /* ---- the open plant library (Permapeople.org), open to any role of a design ---- */
  addLibraryRoutes(router, {
    library: opts.library ?? createLibrary({ now }),
    designOf: async (req) => (await auth(req)).sess.wid,
    route,
    fail,
    // a kept answer costs no outside call, so it spends nothing of the address's day (it still counts for the design)
    over: (wid, req, kept) => (!kept && limiter.over("libraryAddr", addressOf(req))) || limiter.over("library", wid),
  });

  /* ---- what the open data says about a place (Open-Meteo, RESOLVE), partners only ---- */
  addPlaceRoutes(router, {
    place: opts.place ?? createPlace({ now }),
    partner: async (req) => {
      const { sess, actor } = await auth(req);
      if (actor.role !== "partner") throw new HttpError("not-allowed");
      return {
        wid: sess.wid,
        change: async (fn) => {
          const ctx = ctxNow();
          const out = await repo.mutate(sess.wid, (d): MutateResult<null> => {
            check(d, sess);
            return { docs: fn(d, ctx), touched: ["plan"], result: null };
          });
          if (!out) throw new HttpError("closed");
          return viewFor(out.docs, actor);
        },
      };
    },
    route,
    fail,
    over: (wid, req) => limiter.over("placeAddr", addressOf(req)) || limiter.over("place", wid),
  });

  /* ---- which wild neighbors GBIF has recorded near the design's pin, open to any role of a design ---- */
  addNeighborRoutes(router, {
    neighbors: opts.neighbors ?? createNeighbors({ now }),
    designOf: async (req) => {
      const { sess, docs } = await auth(req);
      const f = docs.plan.land.facts;
      return { wid: sess.wid, ...(f ? { pin: { lat: f.lat, lon: f.lon } } : {}) };
    },
    route,
    fail,
    over: (wid, req) => limiter.over("neighborsAddr", addressOf(req)) || limiter.over("neighbors", wid),
  });

  /* ---- settlements of many domains (lane SETTLE): their own routes, /api/w/settle and /api/space/settlements, mounted before the commons' catch-all ---- */
  const settlements = mountSettlements({ app, repo, store, mailer, now, ctx: ctxNow, auth, pending, ...(opts as { settle?: SettleOptions }).settle });

  /* ---- the commons: share a design with everyone, and the public library under /api/space ---- */
  const commons = mountCommons({
    app, router, repo, store, mailer, limiter, now, ctx: ctxNow, route, fail, auth, check,
    refuse: (code) => new HttpError(code),
    ...(opts.commonsIndexMax ? { indexMax: opts.commonsIndexMax } : {}),
    track: (job) => {
      pending.add(job);
      void job.finally(() => pending.delete(job));
    },
  });

  router.use((_req, res) => fail(res, "not-found"));
  // bad JSON, a body too large, a broken percent sequence in the address: the usual JSON answer, no stack, no page
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void err;
    if (!res.headersSent) fail(res, "bad");
  });

  app.use("/api/w", router);

  /** the regular sweep for photos: every design's photos nobody attached, and files left without their partner */
  async function sweepPhotos() {
    for (const k of await store.list("weddings/index/")) {
      const wid = k.slice("weddings/index/".length).replace(/\.json$/, "");
      try {
        const docs = await repo.load(wid);
        if (docs) await photos.sweep(wid, docs);
      } catch (e) {
        console.warn("[Wedding] photo sweep skipped one:", (e as Error).message);
      }
    }
  }

  return {
    repo,
    settlements,
    shared: { design: commons.has, settlement: settlements.listed, head: commons.head },
    health: () => ({ ok: health.ok, store: health.store, ...(health.error ? { error: health.error } : {}) }),
    sweep: async () => {
      const gone = await repo.sweep();
      await sweepPhotos();
      await sweepMagic();
      return gone;
    },
    settled: async () => {
      while (pending.size) await Promise.allSettled(Array.from(pending));
    },
  };
}

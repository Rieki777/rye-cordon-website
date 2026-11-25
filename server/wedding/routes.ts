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
import { applyStep, joinSeatB, newDocs, type ApplyCtx } from "../../shared/wedding/apply";
import { StepError, stepSchema, type Step } from "../../shared/wedding/steps";
import { LIMITS, type Actor, type Docs, type Links, type Seat } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { isTooFast } from "../questReply";
import { deriveKey, isKeyShape, isSid, liveKeys, sidOf, type KeyKind } from "./keys";
import { addressOf, createLimiter, type Bucket } from "./limits";
import { magicMail, originOf, reportMail, resendMailer, type Mailer } from "./mail";
import { WeddingRepo, type MutateResult } from "./repo";
import {
  cookieName,
  heldSession,
  readCookie,
  readMagic,
  readSession,
  readSwitch,
  roleOf,
  setSessionCookie,
  signMagic,
  signSession,
  signSwitch,
  type Session,
  type SessionKind,
} from "./session";
import { storeFromEnv, type WeddingStore } from "./store";

export interface WeddingOptions {
  store?: WeddingStore;
  mailer?: Mailer;
  /** override the hourly limits (tests) */
  limits?: Partial<Record<Bucket, number>>;
  now?: () => number;
}

export interface WeddingHandle {
  repo: WeddingRepo;
  /** housekeeping: finish due deletions and drop weddings nobody began. Returns how many went. */
  sweep(): Promise<number>;
  /** resolves when background work (sign-in emails) is done */
  settled(): Promise<void>;
}

type ErrCode = StepError["code"] | "closed" | "slow-down";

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
};

class HttpError extends Error {
  constructor(public code: ErrCode) {
    super(code);
  }
}

const GIVING = new Set(["claim.add", "offer.add", "rhyme.add"]);

const nameField = z.string().trim().max(LIMITS.name).optional();
const createSchema = z.object({
  a: z.object({ word: z.enum(["God", "Goddess"]), name: nameField }),
  b: z.object({ word: z.enum(["God", "Goddess"]), name: nameField }),
  ownWords: z.string().trim().max(LIMITS.words).optional(),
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
    case "guest":
      return g.guest > 0 && g.guest === s.gen;
    case "hh":
      return !!s.hid && s.hid in g.households && g.households[s.hid] === s.gen;
  }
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
  const now = opts.now ?? Date.now;
  const store = opts.store ?? storeFromEnv();
  const mailer = opts.mailer ?? resendMailer;
  const repo = new WeddingRepo(store, now);
  const limiter = createLimiter(opts.limits, now);
  const usedMagic = new Map<string, number>();
  const pending = new Set<Promise<unknown>>();

  const ctxNow = (): ApplyCtx => ({ now: new Date(now()).toISOString(), id: () => nanoid(10) });

  const router = express.Router();

  // every answer: keep it out of search, previews and caches
  router.use((_req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.set("Referrer-Policy", "no-referrer");
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(express.json({ limit: "1mb" }));
  // changing calls must be JSON, which a cross-site form cannot send
  router.use((req, res, next) => {
    if (req.method === "POST" && !req.is("application/json")) {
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
          if (!res.headersSent) fail(res, e.code as ErrCode);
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
        if (!m || usedMagic.has(m.jti)) return fail(res, "not-found");
        usedMagic.set(m.jti, now());
        for (const [j, t] of Array.from(usedMagic)) if (now() - t > 60 * 60 * 1000) usedMagic.delete(j);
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
      const rec = await repo.keyRecord(key);
      if (!rec) return fail(res, "not-found");
      let docs = await repo.load(rec.wid);
      // the lookup must still be a live key of this very wedding
      if (!docs || !liveKeys(docs).has(key) || deriveKey(rec.wid, rec.kind as KeyKind, rec.id ?? "", rec.gen) !== key) {
        return fail(res, "not-found");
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
      } else if (kind === "elder" || kind === "guest") {
        sessKind = kind;
      } else if (kind === "hh") {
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
      res.json({ ok: true }); // the same answer whoever the email belongs to
      if (!p.success) return;
      const email = p.data.email.toLowerCase();
      const origin = originOf(req);
      const job = (async () => {
        for (const rec of await repo.emailList(email)) {
          const docs = await repo.load(rec.wid);
          if (!docs || docs.priv.disabled) continue;
          if (!docs.plan.couple.seats[rec.seat].joined) continue;
          if (docs.priv.emails[rec.seat]?.trim().toLowerCase() !== email) continue;
          const token = await signMagic(rec.wid, rec.seat, nanoid(16));
          await mailer(magicMail(email, origin, token));
        }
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
      if (/^\d+\.\d+\.\d+\.\d+$/.test(v) && v === [docs.plan.v, docs.circle.v, docs.day.v, docs.after.v].join(".")) {
        res.status(204).end();
        return;
      }
      res.json(viewFor(docs, actor));
    }),
  );

  /* ---- change ---- */
  router.post(
    "/do",
    route(async (req, res) => {
      const { sess, actor } = await auth(req);
      if (limiter.over("steps", sess.wid)) return fail(res, "slow-down");
      const p = stepSchema.safeParse(req.body);
      if (!p.success) return fail(res, "bad");
      const step: Step = p.data;
      if (GIVING.has(step.step) && limiter.over("give", addressOf(req))) return fail(res, "slow-down");

      const ctx = ctxNow();
      const out = await repo.mutate(sess.wid, (d): MutateResult<ReturnType<typeof applyStep>> => {
        check(d, sess);
        const a = applyStep(d, step, actor, ctx);
        return { docs: a.docs, touched: a.touched, result: a };
      });
      if (!out) throw new HttpError("closed");
      const applied = out.result;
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

  /* ---- Rye's switch: the one thing a resting wedding still answers ---- */
  router.get(
    "/switch",
    route(async (req, res) => {
      const t = typeof req.query.t === "string" ? req.query.t : "";
      const s = await readSwitch(t);
      const to = req.query.to === "on" ? "on" : "off";
      const page = (status: number, text: string) =>
        res
          .status(status)
          .type("html")
          .send(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Wedding switch</title><p style="font:18px Georgia,serif;margin:3rem auto;max-width:28rem">${text}</p>`);
      if (!s) return void page(404, "This switch link is not good any more.");
      const out = await repo.mutate(s.wid, (d) => {
        const priv = structuredClone(d.priv);
        if (to === "off") priv.disabled = true;
        else delete priv.disabled;
        priv.v += 1;
        return { docs: { ...d, priv }, touched: ["priv"], result: null };
      });
      if (!out) return void page(404, "That wedding is gone.");
      page(200, to === "off" ? "This wedding is now resting." : "This wedding is awake again.");
    }),
  );

  router.use((_req, res) => fail(res, "not-found"));
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void err;
    if (!res.headersSent) fail(res, "bad");
  });

  app.use("/api/w", router);

  return {
    repo,
    sweep: () => repo.sweep(),
    settled: async () => {
      while (pending.size) await Promise.allSettled(Array.from(pending));
    },
  };
}

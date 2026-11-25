/*
 * The commons on the server. Two halves.
 *
 * Sharing, for the partners of a design, under /api/w/share: write a public
 * copy of the design (a separate record, built by shared/wedding/commons.ts),
 * keep a small index of every shared design, and mark the design as shared.
 * Making it private, or deleting the design, takes the copy, its picture and
 * its index line away.
 *
 * Reading, for everyone, under /api/space: the list, one public copy, its
 * picture when it was ticked, and a way to report a design. These routes have
 * no session, set no cookie and are cached for a minute.
 *
 * Taking a reported design down: the report mail carries one signed link,
 * good for 30 days, signed the way the wedding report's switch link is. It
 * opens a small page that changes nothing (mail scanners follow links) with a
 * button, and the button's POST removes the public copy, its picture and its
 * index line, and leaves a private note for the design's people. To find the
 * design from its public id, a private owner record sits beside each public
 * copy (weddings/commons/owners/<id>.json, holding only the design's id). It
 * is never served, never listed, and goes when the copy goes.
 *
 * Racing writes: the index is one file. Every change to it goes through one
 * in-process queue (one writer at a time), and each write is read back and
 * checked, retried if it is not what was written. The queue is enough because
 * this server is one process: it is the only writer. The read-back is the
 * guard if that ever changes. Sharing one design is also queued per design,
 * so two partners pressing share together make one public id, not two.
 */

import express, { type Express, type Request, type Response, type Router } from "express";
import { jwtVerify, SignJWT } from "jose";
import { nanoid } from "nanoid";
import { z } from "zod";
import { withShared, type ApplyCtx } from "../../shared/wedding/apply";
import {
  COMMONS_ID,
  COMMONS_LIMITS,
  indexEntry,
  leaks,
  publicCopy,
  thumbOf,
  type IndexEntry,
  type PublicDesign,
  type Thumb,
} from "../../shared/wedding/commons";
import { TAKEN_DOWN } from "../../shared/wedding/copy";
import { LIMITS, type Actor, type After, type Climate, type Docs, type Journal } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { ENV } from "../_core/env";
import { liveKeys } from "./keys";
import { addressOf, type Limiter } from "./limits";
import { originOf, type Mail, type Mailer } from "./mail";
import type { MutateResult, WeddingRepo } from "./repo";
import type { Session } from "./session";
import type { WeddingStore } from "./store";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const KINDS = ["wedding", "land"] as const;

export const INDEX_KEY = "weddings/commons/index.json";
export const designKey = (id: string) => `weddings/commons/designs/${id}.json`;
export const pictureKey = (id: string) => `weddings/commons/designs/${id}.img`;
/** private: which design a public copy came from. Never served and never listed. */
export const ownerKey = (id: string) => `weddings/commons/owners/${id}.json`;

/* ---- the take-down link: signed with the same secret and method as the wedding report's switch link ---- */
export const TAKEDOWN_DAYS = 30;
const secret = () => new TextEncoder().encode(ENV.cookieSecret || "dev-only-not-secret");

/** A link good for TAKEDOWN_DAYS days (or until `expires`, a time string or epoch seconds), naming only the public id. */
export async function signTakedown(id: string, expires: string | number = `${TAKEDOWN_DAYS}d`): Promise<string> {
  return new SignJWT({ id, purpose: "takedown" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(expires).sign(secret());
}

/** The public id in a good, unexpired link, or null. */
export async function readTakedown(token: string): Promise<{ id: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.purpose !== "takedown" || typeof payload.id !== "string" || !COMMONS_ID.test(payload.id)) return null;
    return { id: payload.id };
  } catch {
    return null;
  }
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const isTakenNote = (j: Journal) => !!j.private && j.text === TAKEN_DOWN;

export interface CommonsDeps {
  app: Express;
  /** the wedding router: /share goes on it, before its not-found catch-all */
  router: Router;
  repo: WeddingRepo;
  store: WeddingStore;
  mailer: Mailer;
  limiter: Limiter;
  now: () => number;
  ctx: () => ApplyCtx;
  route: (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: express.NextFunction) => void;
  fail: (res: Response, code: "bad" | "closed" | "not-allowed" | "slow-down") => void;
  auth: (req: Request) => Promise<{ sess: Session; docs: Docs; actor: Actor }>;
  /** throws when the session is no longer good or the design is resting */
  check: (docs: Docs, sess: Session) => void;
  /** an error the route wrapper answers with this code */
  refuse: (code: "bad" | "closed" | "not-allowed") => Error;
  /** keep background work (a report mail) in view so tests can wait for it */
  track: (job: Promise<unknown>) => void;
}

const shareSchema = z.union([
  z.object({ off: z.literal(true) }),
  z.object({
    title: z.string().trim().min(COMMONS_LIMITS.titleMin).max(COMMONS_LIMITS.title),
    about: z.string().trim().max(COMMONS_LIMITS.about).optional(),
    by: z.string().trim().max(COMMONS_LIMITS.by).optional(),
    picture: z.boolean().optional(),
  }),
]);
const reportSchema = z.object({ reason: z.string().trim().min(1).max(COMMONS_LIMITS.report) });

export interface Commons {
  /** take a public copy, its picture and its index line away */
  unshare(id: string): Promise<void>;
  /** the index as stored, newest first */
  index(): Promise<IndexEntry[]>;
}

export function mountCommons(d: CommonsDeps): Commons {
  const { store, repo } = d;

  /* ---- one writer at a time, by name ---- */
  const lanes = new Map<string, Promise<unknown>>();
  function serial<T>(lane: string, fn: () => Promise<T>): Promise<T> {
    const prev = lanes.get(lane) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    lanes.set(lane, tail);
    void tail.then(() => {
      if (lanes.get(lane) === tail) lanes.delete(lane);
    });
    return next;
  }

  /* ---- the index ---- */
  async function readIndex(): Promise<IndexEntry[]> {
    const raw = await store.get(INDEX_KEY);
    if (!raw) return [];
    try {
      const v = JSON.parse(raw) as { designs?: IndexEntry[] };
      return Array.isArray(v.designs) ? v.designs : [];
    } catch {
      return [];
    }
  }

  /** Read, change, write, read back. `change` must give the same answer on the same list. */
  function changeIndex(change: (list: IndexEntry[]) => IndexEntry[]): Promise<void> {
    return serial("index", async () => {
      for (let tries = 0; tries < 4; tries++) {
        const next = change(await readIndex()).slice(0, COMMONS_LIMITS.indexMax);
        const body = JSON.stringify({ v: 1, designs: next });
        await store.put(INDEX_KEY, body);
        if (JSON.stringify({ v: 1, designs: await readIndex() }) === body) return;
      }
      throw new Error("the commons index could not be written");
    });
  }

  const putLine = (e: IndexEntry) => changeIndex((list) => [e, ...list.filter((x) => x.id !== e.id)].sort((a, b) => (a.renewedAt < b.renewedAt ? 1 : a.renewedAt > b.renewedAt ? -1 : 0)));
  const dropLine = (id: string) => changeIndex((list) => list.filter((x) => x.id !== id));

  async function unshare(id: string): Promise<void> {
    if (!COMMONS_ID.test(id)) return;
    await store.del(designKey(id));
    await store.del(pictureKey(id));
    await store.del(ownerKey(id));
    await dropLine(id);
    thumbs.delete(id);
  }
  // deleting a design, however it comes about, takes its public copy with it
  repo.onGone = (shared) => unshare(shared.id);

  /* ---- sharing: partners only ---- */
  d.router.post(
    "/share",
    d.route(async (req, res) => {
      const { sess, actor } = await d.auth(req);
      if (actor.role !== "partner") throw d.refuse("not-allowed");
      const p = shareSchema.safeParse(req.body);
      if (!p.success) return d.fail(res, "bad");
      if (d.limiter.over("share", sess.wid)) return d.fail(res, "slow-down");
      const input = p.data;

      const answered = await serial(`design:${sess.wid}`, async () => {
        const docs = await repo.load(sess.wid);
        if (!docs) throw d.refuse("closed");
        d.check(docs, sess);
        const existing = docs.plan.shared;

        if ("off" in input) {
          if (existing) await unshare(existing.id);
          const out = await repo.mutate(sess.wid, (cur): MutateResult<null> => {
            d.check(cur, sess);
            return cur.plan.shared ? { docs: withShared(cur, null, d.ctx()), touched: ["plan"], result: null } : { docs: cur, touched: [], result: null };
          });
          if (!out) throw d.refuse("closed");
          return { view: viewFor(out.docs, actor) };
        }

        const now = d.ctx().now;
        const id = existing?.id ?? nanoid(12);
        const image = docs.plan.land.image;
        const bytes = input.picture === true && image ? await repo.getGround(sess.wid, image.id) : null;
        const shared = {
          id,
          title: input.title,
          ...(input.about ? { about: input.about } : {}),
          ...(input.by ? { by: input.by } : {}),
          picture: !!bytes,
          at: existing?.at ?? now,
          renewedAt: now,
        };
        const copy = publicCopy(docs, shared);
        if (copy.title.length < COMMONS_LIMITS.titleMin) throw d.refuse("bad");
        // nothing private may stand in the copy: this is the last check before it is written
        const found = leaks(copy, docs, Array.from(liveKeys(docs).keys()));
        if (found.length) return { refused: found };

        try {
          if (bytes) await store.putBytes(pictureKey(id), bytes.body, bytes.contentType);
          else await store.del(pictureKey(id));
          await store.put(designKey(id), JSON.stringify(copy));
          await putLine(indexEntry(copy));
          await store.put(ownerKey(id), JSON.stringify({ wid: sess.wid }));
          const out = await repo.mutate(sess.wid, (cur): MutateResult<null> => {
            d.check(cur, sess);
            const next = withShared(cur, shared, d.ctx());
            // sharing again ends the "no longer shared" note, since it would not be true any more
            if (!cur.after.journal.some(isTakenNote)) return { docs: next, touched: ["plan"], result: null };
            const after: After = { ...cur.after, journal: cur.after.journal.filter((j) => !isTakenNote(j)), v: cur.after.v + 1 };
            return { docs: { ...next, after }, touched: ["plan", "after"], result: null };
          });
          if (!out) throw d.refuse("closed");
          thumbs.delete(id);
          return { view: viewFor(out.docs, actor) };
        } catch (e) {
          // a first share that did not finish leaves nothing public behind
          if (!existing) await unshare(id).catch(() => undefined);
          throw e;
        }
      });

      if ("refused" in answered) {
        res.status(422).json({ error: "private", found: answered.refused });
        return;
      }
      res.json(answered);
    }),
  );

  /* ---- reading: everyone, no session, no cookie ---- */
  const pub = express.Router();
  pub.use((_req, res, next) => {
    res.set("Cache-Control", "public, max-age=60");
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
      console.error("[Commons] request failed:", e instanceof Error ? e.message : "unknown");
      if (!res.headersSent) send(res, 500, "server");
    });
  };
  const idOf = (req: Request): string | null => (COMMONS_ID.test(req.params.id) ? req.params.id : null);

  // a card's little drawing is worked out once per copy, then remembered
  const thumbs = new Map<string, { at: string; thumb: Thumb | null }>();
  async function thumbFor(e: IndexEntry): Promise<Thumb | null> {
    const hit = thumbs.get(e.id);
    if (hit && hit.at === e.renewedAt) return hit.thumb;
    let thumb: Thumb | null = null;
    try {
      const raw = await store.get(designKey(e.id));
      if (raw) thumb = thumbOf(JSON.parse(raw) as PublicDesign);
    } catch {
      thumb = null;
    }
    thumbs.set(e.id, { at: e.renewedAt, thumb });
    while (thumbs.size > 600) thumbs.delete(thumbs.keys().next().value as string);
    return thumb;
  }

  pub.get(
    "/designs",
    guard(async (req, res) => {
      if (d.limiter.over("spaceRead", addressOf(req))) return send(res, 429, "slow-down");
      const climate = typeof req.query.climate === "string" && req.query.climate ? req.query.climate : "";
      const kind = typeof req.query.kind === "string" && req.query.kind ? req.query.kind : "";
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase().slice(0, 60) : "";
      const pageRaw = typeof req.query.page === "string" ? req.query.page : "1";
      if ((climate && !CLIMATES.includes(climate as Climate)) || (kind && !(KINDS as readonly string[]).includes(kind)) || !/^\d{1,4}$/.test(pageRaw)) {
        return send(res, 400, "bad");
      }
      const page = Math.max(1, Number(pageRaw));
      const all = (await readIndex()).filter(
        (e) =>
          (!climate || e.climate === climate) &&
          (!kind || e.kind === kind) &&
          (!q || e.title.toLowerCase().includes(q) || (e.ecoregion ?? "").toLowerCase().includes(q)),
      );
      const slice = all.slice((page - 1) * COMMONS_LIMITS.perPage, page * COMMONS_LIMITS.perPage);
      const designs = await Promise.all(slice.map(async (e) => ({ ...e, thumb: await thumbFor(e) })));
      res.json({ designs, total: all.length, page, pages: Math.max(1, Math.ceil(all.length / COMMONS_LIMITS.perPage)) });
    }),
  );

  pub.get(
    "/designs/:id",
    guard(async (req, res) => {
      const id = idOf(req);
      if (!id) return send(res, 404, "not-found");
      if (d.limiter.over("spaceRead", addressOf(req))) return send(res, 429, "slow-down");
      const raw = await store.get(designKey(id));
      if (!raw) return send(res, 404, "not-found");
      res.type("json").send(raw);
    }),
  );

  pub.get(
    "/designs/:id/picture",
    guard(async (req, res) => {
      const id = idOf(req);
      if (!id) return send(res, 404, "not-found");
      if (d.limiter.over("spaceRead", addressOf(req))) return send(res, 429, "slow-down");
      const got = await store.getBytes(pictureKey(id));
      if (!got) return send(res, 404, "not-found");
      res.set("Content-Security-Policy", "default-src 'none'");
      res.type(got.contentType).send(Buffer.from(got.body));
    }),
  );

  pub.post(
    "/designs/:id/report",
    guard(async (req, res) => {
      const id = idOf(req);
      if (!id) return send(res, 404, "not-found");
      const p = reportSchema.safeParse(req.body);
      if (!p.success) return send(res, 400, "bad");
      if (d.limiter.over("spaceReport", addressOf(req))) return send(res, 429, "slow-down");
      const raw = await store.get(designKey(id));
      if (!raw) return send(res, 404, "not-found");
      let title = "";
      try {
        title = (JSON.parse(raw) as PublicDesign).title;
      } catch {
        title = "";
      }
      // a report only tells Rye. Nothing is taken down until Rye opens the link and presses the button.
      const link = `${originOf(req)}/api/space/takedown?t=${encodeURIComponent(await signTakedown(id))}`;
      const mail: Mail = {
        to: ENV.ownerEmail,
        subject: "A shared design was reported",
        text: [
          `Design: ${id}`,
          `Title: ${title}`,
          `Page: ${originOf(req)}/space/d/${id}`,
          `Reason: ${p.data.reason}`,
          "",
          `Take it down: ${link}`,
          `The link opens a page that asks you to confirm first, and it works for ${TAKEDOWN_DAYS} days. Until you press its button the design stays up.`,
          "Taking it down removes the public copy, its picture and its line in the library. The design itself is not touched, and its people see a note in their settings.",
          "No private wedding content is in this email, by design.",
        ].join("\n"),
      };
      const job = d.mailer(mail).catch(() => false);
      d.track(job);
      res.set("Cache-Control", "no-store");
      res.json({ ok: true });
    }),
  );

  /* ---- the take-down page: GET shows it and changes nothing, POST does it ---- */
  const takedownPage = (res: Response, status: number, body: string) =>
    res
      .set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" })
      .status(status)
      .type("html")
      .send(
        `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Shared design</title><main style="font:18px Georgia,serif;margin:3rem auto;max-width:28rem;padding:0 1rem">${body}</main></html>`,
      );
  const BAD_LINK = "<p>This link is not good any more.</p>";
  const takedownOf = async (req: Request) => {
    const t = typeof req.query.t === "string" ? req.query.t : "";
    return { t, got: await readTakedown(t) };
  };

  pub.get(
    "/takedown",
    guard(async (req, res) => {
      const { t, got } = await takedownOf(req);
      if (!got) return void takedownPage(res, 404, BAD_LINK);
      const raw = await store.get(designKey(got.id));
      if (!raw) return void takedownPage(res, 200, "<p>This design is not in the library, so there is nothing to take down.</p>");
      let title = "";
      try {
        title = (JSON.parse(raw) as PublicDesign).title;
      } catch {
        title = "";
      }
      takedownPage(
        res,
        200,
        `<h1 style="font-size:1.4rem">Take this shared design down?</h1><p>${esc(title)}</p><p>${esc(got.id)}</p><p>This removes its public copy, its picture and its place in the library. The design itself is not touched, and its people see a note in their settings.</p><form method="post" action="/api/space/takedown?t=${encodeURIComponent(t)}"><button style="font:inherit;padding:.7rem 1.2rem;border-radius:999px;border:0;background:#2F5236;color:#FBF6EA">Take it down</button></form>`,
      );
    }),
  );

  pub.post(
    "/takedown",
    guard(async (req, res) => {
      const { got } = await takedownOf(req);
      if (!got) return void takedownPage(res, 404, BAD_LINK);
      const id = got.id;
      const had = await store.get(designKey(id));
      // the owner record says which design this was, so it is read before the copy and the record go
      let wid: string | null = null;
      try {
        const rec = JSON.parse((await store.get(ownerKey(id))) ?? "null") as { wid?: unknown } | null;
        wid = rec && typeof rec.wid === "string" ? rec.wid : null;
      } catch {
        wid = null;
      }
      await serial(wid ? `design:${wid}` : `takedown:${id}`, async () => {
        await unshare(id);
        if (!wid) return;
        await repo.mutate(wid, (cur): MutateResult<null> => {
          if (cur.plan.shared?.id !== id) return { docs: cur, touched: [], result: null };
          const ctx = d.ctx();
          const next = withShared(cur, null, ctx);
          if (cur.after.journal.length >= LIMITS.journal || cur.after.journal.some(isTakenNote)) return { docs: next, touched: ["plan"], result: null };
          const note: Journal = { id: ctx.id(), name: "Rye", by: "partner", text: TAKEN_DOWN, createdAt: ctx.now, private: true };
          const after: After = { ...cur.after, journal: [...cur.after.journal, note], v: cur.after.v + 1 };
          return { docs: { ...next, after }, touched: ["plan", "after"], result: null };
        });
      });
      takedownPage(res, 200, had ? "<p>The public copy is down. The design itself was not touched.</p>" : "<p>This design was already down. Nothing more to do.</p>");
    }),
  );

  pub.use((_req, res) => send(res, 404, "not-found"));
  pub.use((_err: unknown, _req: Request, res: Response, _next: express.NextFunction) => send(res, 400, "bad"));
  d.app.use("/api/space", pub);

  return { unshare, index: readIndex };
}

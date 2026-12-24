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
 * no session and set no cookie. A browser asks again every time for the list, a
 * design and its picture, so a take-down, "make private" or Rye's switch is
 * seen at once. A design Rye switched off is not served.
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
import { SignJWT } from "jose";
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
  titleOk,
  type IndexEntry,
  type PublicDesign,
  type Thumb,
} from "../../shared/wedding/commons";
import { TAKEN_DOWN, TAKEN_DOWN_BEFORE } from "../../shared/wedding/copy";
import { LIMITS, type Actor, type After, type Climate, type Docs, type Journal } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { stripHidden } from "../../shared/wedding/text";
import { ENV } from "../_core/env";
import { cleanImage } from "./imagefile";
import { liveKeys } from "./keys";
import { addressOf, type Limiter } from "./limits";
import { originOf, quoted, type Mail, type Mailer } from "./mail";
import type { MutateResult, WeddingRepo } from "./repo";
import type { Session } from "./session";
import { ryeSecretBytes, verifyRyeToken } from "./secret";
import type { WeddingStore } from "./store";

const CLIMATES: Climate[] = ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"];
const KINDS = ["wedding", "land"] as const;

export const INDEX_KEY = "weddings/commons/index.json";
export const designKey = (id: string) => `weddings/commons/designs/${id}.json`;
export const pictureKey = (id: string) => `weddings/commons/designs/${id}.img`;
/** private: which design a public copy came from. Never served and never listed. */
export const ownerKey = (id: string) => `weddings/commons/owners/${id}.json`;
/** private: present while the design behind a public copy is switched off by Rye. Its copy is then not served. */
export const restingKey = (id: string) => `weddings/commons/resting/${id}.json`;

/* ---- the take-down link: signed with the same secret and method as the wedding report's switch link ---- */
export const TAKEDOWN_DAYS = 30;
// Fix-S (QA2-08): Rye's own secret when it is set, JWT_SECRET until then
const secret = ryeSecretBytes;

/** A link good for TAKEDOWN_DAYS days (or until `expires`, a time string or epoch seconds), naming only the public id. */
export async function signTakedown(id: string, expires: string | number = `${TAKEDOWN_DAYS}d`): Promise<string> {
  return new SignJWT({ id, purpose: "takedown" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(expires).sign(secret());
}

/** The public id in a good, unexpired link, or null. */
export async function readTakedown(token: string): Promise<{ id: string } | null> {
  try {
    const payload = await verifyRyeToken(token);
    if (payload.purpose !== "takedown" || typeof payload.id !== "string" || !COMMONS_ID.test(payload.id)) return null;
    return { id: payload.id };
  } catch {
    return null;
  }
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const isTakenNote = (j: Journal) => !!j.private && (j.text === TAKEN_DOWN || j.text === TAKEN_DOWN_BEFORE);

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
  /** how many designs the index lists (tests set a small one) */
  indexMax?: number;
}

const shareSchema = z.union([
  z.object({ off: z.literal(true) }),
  z.object({
    title: z.string().overwrite(stripHidden).trim().min(COMMONS_LIMITS.titleMin).max(COMMONS_LIMITS.title),
    about: z.string().overwrite(stripHidden).trim().max(COMMONS_LIMITS.about).optional(),
    by: z.string().overwrite(stripHidden).trim().max(COMMONS_LIMITS.by).optional(),
    picture: z.boolean().optional(),
  }),
]);
const reportSchema = z.object({ reason: z.string().overwrite(stripHidden).trim().min(1).max(COMMONS_LIMITS.report) });

export interface Commons {
  /** take a public copy, its picture and its index line away */
  unshare(id: string): Promise<void>;
  /** the index as stored, newest first */
  index(): Promise<IndexEntry[]>;
  /** Rye switched a design off (true) or back on (false): its public copy stops being served, or is listed again */
  rest(wid: string, resting: boolean): Promise<void>;
  /** is there a public copy of this design that is being served (not taken down, not switched off)? Reads the store directly; the page's head asks it. */
  has(id: string): Promise<boolean>;
  /** a served public copy's own name and words, for the head of its page; null when it is not there or rests */
  head(id: string): Promise<{ title: string; about?: string } | null>;
}

export function mountCommons(d: CommonsDeps): Commons {
  const { store, repo } = d;
  const indexMax = d.indexMax ?? COMMONS_LIMITS.indexMax;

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

  /**
   * Read, change, write, read back. `change` must give the same answer on the same list.
   * Answers the lines that no longer fit under the cap, so they can be taken down as a whole.
   */
  function changeIndex(change: (list: IndexEntry[]) => IndexEntry[]): Promise<IndexEntry[]> {
    return serial("index", async () => {
      for (let tries = 0; tries < 4; tries++) {
        const all = change(await readIndex());
        const next = all.slice(0, indexMax);
        const body = JSON.stringify({ v: 1, designs: next });
        await store.put(INDEX_KEY, body);
        if (JSON.stringify({ v: 1, designs: await readIndex() }) === body) return all.slice(indexMax);
      }
      throw new Error("the commons index could not be written");
    });
  }

  const ownerOf = async (id: string): Promise<string | null> => {
    try {
      const rec = JSON.parse((await store.get(ownerKey(id))) ?? "null") as { wid?: unknown } | null;
      return rec && typeof rec.wid === "string" ? rec.wid : null;
    } catch {
      return null;
    }
  };

  /**
   * A design pushed out of a full index is not left half shared (a public copy
   * nobody can find, a design that still says it is shared): its copy goes,
   * and its design is marked private again.
   */
  async function pushOut(id: string): Promise<void> {
    const wid = await ownerOf(id);
    await serial(wid ? `design:${wid}` : `takedown:${id}`, async () => {
      await unshare(id);
      if (!wid) return;
      await repo.mutate(wid, (cur): MutateResult<null> =>
        cur.plan.shared?.id === id ? { docs: withShared(cur, null, d.ctx()), touched: ["plan"], result: null } : { docs: cur, touched: [], result: null },
      );
    });
  }

  const putLine = async (e: IndexEntry) => {
    const out = await changeIndex((list) => [e, ...list.filter((x) => x.id !== e.id)].sort((a, b) => (a.renewedAt < b.renewedAt ? 1 : a.renewedAt > b.renewedAt ? -1 : 0)));
    for (const x of out) if (x.id !== e.id) await pushOut(x.id).catch(() => console.warn("[Commons] could not take down a design pushed out of the index"));
  };
  const dropLine = async (id: string) => {
    await changeIndex((list) => list.filter((x) => x.id !== id));
  };

  async function unshare(id: string): Promise<void> {
    if (!COMMONS_ID.test(id)) return;
    await store.del(designKey(id));
    await store.del(pictureKey(id));
    await store.del(ownerKey(id));
    await store.del(restingKey(id));
    await dropLine(id);
    thumbs.delete(id);
  }

  /**
   * Rye's switch for a shared design: while it rests its public copy is not
   * served and not listed; waking it lists it again. The copy itself is kept,
   * so waking needs nothing from its people.
   */
  async function rest(wid: string, resting: boolean): Promise<void> {
    const docs = await repo.load(wid);
    const id = docs?.plan.shared?.id;
    if (!id || !COMMONS_ID.test(id)) return;
    if (resting) {
      await store.put(restingKey(id), JSON.stringify({ at: new Date(d.now()).toISOString() }));
      await dropLine(id);
      thumbs.delete(id);
      return;
    }
    await store.del(restingKey(id));
    const raw = await store.get(designKey(id));
    if (raw) await putLine(indexEntry(JSON.parse(raw) as PublicDesign));
  }
  const isResting = async (id: string) => (await store.get(restingKey(id))) !== null;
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
      const addr = addressOf(req);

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

        // a design shared for the first time also counts against the address, by the day, so the library cannot be flooded
        if (!existing && d.limiter.over("shareAddr", addr)) return { slow: true as const };
        const now = d.ctx().now;
        const id = existing?.id ?? nanoid(12);
        const image = docs.plan.land.image;
        const stored = input.picture === true && image ? await repo.getGround(sess.wid, image.id) : null;
        // cleaned once more on the way out: a picture kept before the server stripped uploads may still carry EXIF
        const clean = stored ? cleanImage(stored.body) : null;
        const bytes = clean ? { body: clean.body, contentType: clean.type } : null;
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
        if (!titleOk(copy.title)) throw d.refuse("bad");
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

      if ("slow" in answered) return d.fail(res, "slow-down");
      if ("refused" in answered) {
        res.status(422).json({ error: "private", found: answered.refused });
        return;
      }
      res.json(answered);
    }),
  );

  /* ---- reading: everyone, no session, no cookie ---- */
  const pub = express.Router();
  // The list, a design and its picture are asked again every time (no-cache, with the ETag Express
  // gives them, so an unchanged one costs a 304): after a take-down, "make private" or Rye's switch
  // they stop at once, on the shelf too.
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

  // phone keyboards drop accents: "Cafe" finds "Café". The last six are letters of their own, with no mark to take off:
  // "oster" finds "Øster". The library page folds its plants the same way (client/src/pages/wedding/Library.tsx).
  const PLAIN: Record<string, string> = { "\u00f8": "o", "\u0142": "l", "\u0111": "d", "\u00df": "ss", "\u00e6": "ae", "\u0153": "oe" };
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\u00f8\u0142\u0111\u00df\u00e6\u0153]/g, (c) => PLAIN[c]);

  pub.get(
    "/designs",
    guard(async (req, res) => {
      if (d.limiter.over("spaceRead", addressOf(req))) return send(res, 429, "slow-down");
      const climate = typeof req.query.climate === "string" && req.query.climate ? req.query.climate : "";
      const kind = typeof req.query.kind === "string" && req.query.kind ? req.query.kind : "";
      const q = typeof req.query.q === "string" ? fold(req.query.q.trim()).slice(0, 60) : "";
      const pageRaw = typeof req.query.page === "string" ? req.query.page : "1";
      if ((climate && !CLIMATES.includes(climate as Climate)) || (kind && !(KINDS as readonly string[]).includes(kind)) || !/^\d{1,4}$/.test(pageRaw)) {
        return send(res, 400, "bad");
      }
      const page = Math.max(1, Number(pageRaw));
      const all = (await readIndex()).filter(
        (e) =>
          (!climate || e.climate === climate) &&
          (!kind || e.kind === kind) &&
          (!q || [e.title, e.by, e.ecoregion].some((t) => t && fold(t).includes(q))),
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
      if (!raw || (await isResting(id))) return send(res, 404, "not-found");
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
      if (!got || (await isResting(id))) return send(res, 404, "not-found");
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
      if (!raw || (await isResting(id))) return send(res, 404, "not-found");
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
          "Its title, as its people typed it (links taken out):",
          quoted(title, 2),
          "The reason, as the reporter typed it (links taken out):",
          quoted(p.data.reason),
          "",
          "The only real links in this email are the two below.",
          `Page: ${originOf(req)}/space/d/${id}`,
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
          if (cur.after.journal.filter((j) => j.by !== "guest").length >= LIMITS.journal || cur.after.journal.some(isTakenNote)) return { docs: next, touched: ["plan"], result: null };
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

  const has = async (id: string) => COMMONS_ID.test(id) && (await store.get(designKey(id))) !== null && !(await isResting(id));
  const head = async (id: string): Promise<{ title: string; about?: string } | null> => {
    const raw = COMMONS_ID.test(id) ? await store.get(designKey(id)) : null;
    if (!raw || (await isResting(id))) return null;
    const { title, about } = JSON.parse(raw) as PublicDesign;
    return title ? { title, ...(about ? { about } : {}) } : null;
  };
  return { unshare, index: readIndex, rest, has, head };
}

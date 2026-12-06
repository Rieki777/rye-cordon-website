/*
 * Photos kept with journal notes. A photo is uploaded first (POST /photo) and
 * then attached to a note by the ordinary journal.add step. It is stored under
 * weddings/<wid>/photo-<id>, so deleting a design takes every photo with it.
 *
 * Who may read one follows who may read its note: a private note only to the
 * partners, any other note to every session of the design except elders (who
 * are never sent the journal). The one who sent a photo may read it for ten
 * minutes, which is how the page shows it before the note is saved.
 *
 * A small file next to each photo (photometa-<id>) remembers who sent it,
 * when, and how many bytes it holds, so a photo never attached to a note is
 * swept an hour later, on the next upload or by the server's regular sweep.
 *
 * Before anything is stored, the server takes out whatever is hidden in the
 * file (EXIF with its place, XMP, comments: imagefile.ts) and checks the true
 * size against the one the browser declared. A design holds at most so many
 * photos and so many bytes of them, attached or not, and only a few that are
 * not yet on a note: a fresh guest cookie is a new person, so the cap per
 * person alone could never stop the store being filled.
 */

import express, { type Request, type RequestHandler, type Response, type Router } from "express";
import { nanoid } from "nanoid";
import { LIMITS, type Actor, type Docs } from "../../shared/wedding/types";
import { acceptImage } from "./imagefile";
import { addressOf, type ByteBudget, type Limiter } from "./limits";
import type { Session } from "./session";
import type { WeddingStore } from "./store";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** the sender may read their own photo this long after sending it */
export const GRACE_MS = 10 * 60 * 1000;
/** a photo not attached to any note by now is deleted */
export const UNATTACHED_MS = 60 * 60 * 1000;
/** per design and side (the partners, the circle): photos not yet on a note */
export const MAX_UNATTACHED = 20;
/**
 * Fix-S (QA2-03, QA2-07): the partners and the circle each have their own room, so the circle can never fill the
 * partners'. A photo the page sends is at most 1600 pixels on its long side; measured through the page's own
 * shrinking (2026-12-05), such a photo comes to about 450 KB at 16:9 and about 650 KB at a phone's 4:3.
 */
export const SIDES = {
  /** 300 photos on the partners' notes at about 650 KB each: a lifetime of photos of the land */
  partner: { photos: LIMITS.photos + MAX_UNATTACHED, bytes: 200_000_000 },
  /** the circle's 150 photos on notes, at about 500 KB each */
  circle: { photos: LIMITS.circlePhotos + MAX_UNATTACHED, bytes: 80_000_000 },
} as const;
/** per design: every photo kept, attached or not */
export const MAX_PHOTOS = SIDES.partner.photos + SIDES.circle.photos;
/** per design: the bytes of every photo kept, attached or not (was 300 MB, shared) */
export const MAX_PHOTO_BYTES = SIDES.partner.bytes + SIDES.circle.bytes;

const photoKey = (wid: string, id: string) => `weddings/${wid}/photo-${id}`;
const metaKey = (wid: string, id: string) => `weddings/${wid}/photometa-${id}`;
const ID = /^[A-Za-z0-9_-]{8,40}$/;

interface Meta {
  gid: string;
  at: number;
  w: number;
  h: number;
  /** absent on a photo kept before the server counted bytes: counted as the largest a photo may be */
  bytes?: number;
  /** Fix-S: sent by a household or a guest; absent for a partner's photo (and for photos kept before this was noted) */
  circle?: true;
}

type Code = "bad" | "full" | "not-allowed" | "not-found" | "slow-down" | "day-full";

export interface PhotoDeps {
  router: Router;
  store: WeddingStore;
  now: () => number;
  limiter: Limiter;
  /** Fix-S (QA2-07): photo and ground picture bytes per address and day, shared with /image */
  bytes: ByteBudget;
  route: (fn: (req: Request, res: Response) => Promise<void>) => RequestHandler;
  fail: (res: Response, code: Code) => void;
  auth: (req: Request) => Promise<{ sess: Session; docs: Docs; actor: Actor }>;
}

/** every photo id that a journal note carries */
export function photoIds(docs: Docs): string[] {
  const out: string[] = [];
  for (const j of docs.after.journal) if (j.photo) out.push(j.photo.id);
  return out;
}

/** may this person see a note's photo: the same rule viewFor applies to the note */
export function mayRead(docs: Docs, actor: Actor, id: string): boolean {
  if (actor.role === "elder") return false;
  return docs.after.journal.some((j) => j.photo?.id === id && (actor.role === "partner" || !j.private));
}

const whole = (v: unknown): number | null => {
  if (typeof v !== "string" || !/^\d{1,5}$/.test(v)) return null;
  const n = Number(v);
  return n >= 16 && n <= LIMITS.imagePx ? n : null;
};

export interface PhotoHandle {
  /** after a step: delete the photos of notes that are gone */
  afterStep(wid: string, before: string[], docs: Docs): Promise<void>;
  /** the regular sweep for one design: photos nobody attached within the hour, and any file left without its partner */
  sweep(wid: string, docs: Docs): Promise<void>;
  /** did this browser (its guest id) send this photo to this design? Only such a photo may go on its note. */
  sentBy(wid: string, id: string, gid: string): Promise<boolean>;
}

export function mountPhotos(d: PhotoDeps): PhotoHandle {
  const { router, store, now, limiter, bytes, route, fail, auth } = d;

  const drop = async (wid: string, id: string) => {
    try {
      await store.del(photoKey(wid, id));
      await store.del(metaKey(wid, id));
    } catch (e) {
      console.warn("[Wedding] could not delete a photo:", (e as Error).message);
    }
  };

  // one upload at a time per design, so two at once cannot both slip under a cap
  const lanes = new Map<string, Promise<unknown>>();
  function serial<T>(wid: string, fn: () => Promise<T>): Promise<T> {
    const prev = lanes.get(wid) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    lanes.set(wid, tail);
    void tail.then(() => {
      if (lanes.get(wid) === tail) lanes.delete(wid);
    });
    return next;
  }

  /**
   * Sweep what should go (photos nobody attached within the hour, a photo or
   * a note of one whose partner file is missing) and count what stays.
   */
  async function sweepAndCount(wid: string, docs: Docs): Promise<Record<keyof typeof SIDES, { photos: number; unattached: number; bytes: number }>> {
    const kept = new Set(photoIds(docs));
    // Fix-S (S2): a photo kept before the server noted who sent it is the circle's when a guest's note carries it
    const guests = new Set(docs.after.journal.filter((j) => j.by === "guest" && j.photo).map((j) => j.photo!.id));
    const metaPrefix = `weddings/${wid}/photometa-`;
    const photoPrefix = `weddings/${wid}/photo-`;
    const keys = await store.list(`weddings/${wid}/photo`);
    const photos = new Set(keys.filter((k) => k.startsWith(photoPrefix)).map((k) => k.slice(photoPrefix.length)));
    const metas = new Set(keys.filter((k) => k.startsWith(metaPrefix)).map((k) => k.slice(metaPrefix.length)));
    const out = { partner: { photos: 0, unattached: 0, bytes: 0 }, circle: { photos: 0, unattached: 0, bytes: 0 } };
    for (const id of Array.from(new Set([...Array.from(photos), ...Array.from(metas)]))) {
      let m: Meta | null = null;
      if (metas.has(id)) {
        try {
          m = JSON.parse((await store.get(metaKey(wid, id))) ?? "null") as Meta | null;
        } catch {
          m = null;
        }
      }
      const attached = kept.has(id);
      // a photo without its note of who sent it, or a note without its photo, is an orphan unless a journal note holds it
      const orphan = !photos.has(id) || (!m && !attached);
      const stale = !attached && (!m || now() - m.at >= UNATTACHED_MS);
      if (orphan || stale) {
        await drop(wid, id);
        continue;
      }
      const side = out[m?.circle || guests.has(id) ? "circle" : "partner"];
      side.photos += 1;
      if (!attached) side.unattached += 1;
      side.bytes += typeof m?.bytes === "number" && m.bytes > 0 ? m.bytes : LIMITS.photoBytes;
    }
    return out;
  }

  const body = express.raw({ type: PHOTO_TYPES, limit: LIMITS.photoBytes });

  router.post(
    "/photo",
    body,
    route(async (req, res) => {
      const { sess, docs, actor } = await auth(req);
      if (actor.role === "elder") return fail(res, "not-allowed");
      if (limiter.over("photo", `${sess.wid}|${sess.gid}`)) return fail(res, "slow-down");
      const w = whole(req.query.w);
      const h = whole(req.query.h);
      const raw: unknown = req.body;
      if (w === null || h === null || !Buffer.isBuffer(raw) || !raw.length || raw.length > LIMITS.photoBytes) {
        return fail(res, "bad");
      }
      // what is hidden in the file goes, and its true size must be the one declared
      const clean = acceptImage(raw, { w, h }, LIMITS.imagePx);
      if (!clean) return fail(res, "bad");
      const answer = await serial(sess.wid, async () => {
        const circle = actor.role !== "partner";
        const n = (await sweepAndCount(sess.wid, docs))[circle ? "circle" : "partner"];
        const cap = SIDES[circle ? "circle" : "partner"];
        if (n.unattached >= MAX_UNATTACHED || n.photos >= cap.photos || n.bytes + clean.body.length > cap.bytes) return "full";
        if (!bytes.take(addressOf(req), clean.body.length)) return "day-full";
        const id = nanoid(16);
        const meta: Meta = { gid: sess.gid, at: now(), w, h, bytes: clean.body.length, ...(circle ? { circle: true as const } : {}) };
        try {
          await store.putBytes(photoKey(sess.wid, id), clean.body, clean.type);
          await store.put(metaKey(sess.wid, id), JSON.stringify(meta));
        } catch (e) {
          // nothing was kept, so nothing is spent of the address's day
          bytes.give(addressOf(req), clean.body.length);
          await drop(sess.wid, id);
          throw e;
        }
        return id;
      });
      if (answer === "full" || answer === "day-full") return fail(res, answer);
      res.json({ id: answer, w, h });
    }),
  );

  router.get(
    "/photo/:id",
    route(async (req, res) => {
      const { sess, docs, actor } = await auth(req);
      const id = req.params.id;
      if (!ID.test(id)) return fail(res, "not-found");
      let ok = mayRead(docs, actor, id);
      if (!ok && actor.role !== "elder") {
        const raw = await store.get(metaKey(sess.wid, id));
        if (raw) {
          try {
            const m = JSON.parse(raw) as Meta;
            ok = m.gid === sess.gid && now() - m.at < GRACE_MS;
          } catch {
            ok = false;
          }
        }
      }
      if (!ok) return fail(res, "not-found");
      const got = await store.getBytes(photoKey(sess.wid, id));
      if (!got) return fail(res, "not-found");
      // lane SEC3: asked again on every look (an unchanged photo costs a 304), so a photo made "just for me" stops at once
      res.set("Cache-Control", "private, no-cache");
      res.set("ETag", `"p-${id}"`);
      res.set("X-Content-Type-Options", "nosniff");
      res.type(got.contentType).send(Buffer.from(got.body));
    }),
  );

  return {
    async afterStep(wid, before, docs) {
      if (!before.length) return;
      const keep = new Set(photoIds(docs));
      for (const id of before) if (!keep.has(id)) await drop(wid, id);
    },
    async sweep(wid, docs) {
      await serial(wid, () => sweepAndCount(wid, docs));
    },
    async sentBy(wid, id, gid) {
      if (!ID.test(id)) return false;
      try {
        const m = JSON.parse((await store.get(metaKey(wid, id))) ?? "null") as Meta | null;
        return !!m && m.gid === gid;
      } catch {
        return false;
      }
    },
  };
}

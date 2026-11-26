/*
 * Loading and saving weddings. A wedding is five documents (plan, circle,
 * day, after, private). They are cached in memory, and every change to one
 * wedding goes through that wedding's own queue, so steps apply one at a
 * time. Only the documents a step touched are written back. Whenever the
 * link generations, the households or the emails change, the key and email
 * lookups are brought in step, so a replaced link stops opening anything.
 */

import type { DocName, Docs, Shared } from "../../shared/wedding/types";
import {
  docPath,
  emailPath,
  indexPath,
  keyPath,
  liveKeys,
  type EmailRecord,
  type KeyRecord,
} from "./keys";
import type { WeddingStore } from "./store";

/** where a wedding's ground picture lives; everything under weddings/<wid>/ goes when the wedding does */
export const groundKey = (wid: string, id: string) => `weddings/${wid}/ground-${id}`;

export const DOC_NAMES: DocName[] = ["plan", "circle", "day", "after", "priv"];
const DAY_MS = 24 * 60 * 60 * 1000;
export const DELETE_AFTER_DAYS = 3;
export const IDLE_DELETE_DAYS = 60;
const CACHE_MAX = 500;

export interface MutateResult<T> {
  docs: Docs;
  touched: DocName[];
  result: T;
}

export class WeddingRepo {
  private cache = new Map<string, Docs>();
  private queues = new Map<string, Promise<unknown>>();
  private emailQueue: Promise<unknown> = Promise.resolve();
  /** the commons sets this: a shared design takes its public copy with it when it is deleted, whichever way it goes */
  onGone?: (shared: Shared) => Promise<void>;
  /** lane SEC3: the settlements set this: a design that is deleted leaves every settlement it joined, whichever way it goes */
  onRemoved?: (wid: string) => Promise<void>;

  constructor(
    private store: WeddingStore,
    private now: () => number = Date.now,
  ) {}

  /** run `fn` after everything already queued for this wedding */
  private enqueue<T>(wid: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(wid) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    this.queues.set(wid, tail);
    void tail.then(() => {
      if (this.queues.get(wid) === tail) this.queues.delete(wid);
    });
    return next;
  }

  private remember(wid: string, docs: Docs) {
    this.cache.delete(wid);
    this.cache.set(wid, docs);
    while (this.cache.size > CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined || this.queues.has(oldest)) break;
      this.cache.delete(oldest);
    }
  }

  private async read(wid: string): Promise<Docs | null> {
    const hit = this.cache.get(wid);
    if (hit) return hit;
    const parts = await Promise.all(DOC_NAMES.map((n) => this.store.get(docPath(wid, n))));
    if (parts.some((p) => p === null)) return null;
    try {
      const [plan, circle, day, after, priv] = parts.map((p) => JSON.parse(p as string));
      const docs = { plan, circle, day, after, priv } as Docs;
      if (docs.plan?.id !== wid) return null;
      this.remember(wid, docs);
      return docs;
    } catch {
      return null;
    }
  }

  private isDue(docs: Docs): boolean {
    const ask = docs.priv.deleteAsk;
    return !!ask && this.now() >= Date.parse(ask.at) + DELETE_AFTER_DAYS * DAY_MS;
  }

  /** The wedding as stored, or null when there is none (or its three days are up, in which case it is deleted now). */
  async load(wid: string): Promise<Docs | null> {
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(wid)) return null;
    const docs = await this.read(wid);
    if (docs && this.isDue(docs)) {
      await this.remove(wid);
      return null;
    }
    return docs;
  }

  /** Make a new wedding. */
  async create(wid: string, docs: Docs): Promise<void> {
    await this.enqueue(wid, async () => {
      await Promise.all(DOC_NAMES.map((n) => this.store.put(docPath(wid, n), JSON.stringify(docs[n]))));
      await this.store.put(indexPath(wid), JSON.stringify({ wid, createdAt: docs.plan.createdAt }));
      await this.syncKeys(undefined, docs);
      await this.syncEmails(wid, undefined, docs);
      this.remember(wid, docs);
    });
  }

  /**
   * Change a wedding. `fn` gets the current documents and returns the new
   * ones with the list of what changed. It may throw to refuse. Returns null
   * when the wedding is gone.
   */
  mutate<T>(wid: string, fn: (docs: Docs) => MutateResult<T>): Promise<MutateResult<T> | null> {
    return this.enqueue(wid, async () => {
      const before = await this.read(wid);
      if (!before) return null;
      if (this.isDue(before)) {
        await this.removeNow(wid);
        return null;
      }
      const out = fn(before);
      if (out.touched.length) await this.save(wid, before, out.docs, out.touched);
      return out;
    });
  }

  private async save(wid: string, before: Docs, after: Docs, touched: DocName[]) {
    try {
      await Promise.all(touched.map((n) => this.store.put(docPath(wid, n), JSON.stringify(after[n]))));
      if (touched.some((n) => n === "priv" || n === "circle" || n === "plan")) await this.syncKeys(before, after);
      if (touched.includes("priv")) await this.syncEmails(wid, before, after);
    } catch (e) {
      this.cache.delete(wid); // read it fresh next time
      throw e;
    }
    this.remember(wid, after);
  }

  /** put the key lookups the wedding should have, and take away the ones it should not */
  private async syncKeys(before: Docs | undefined, after: Docs) {
    const want = liveKeys(after);
    const had = before ? liveKeys(before) : new Map<string, KeyRecord>();
    const jobs: Promise<void>[] = [];
    for (const [key, rec] of Array.from(want)) if (!had.has(key)) jobs.push(this.store.put(keyPath(key), JSON.stringify(rec)));
    for (const key of Array.from(had.keys())) if (!want.has(key)) jobs.push(this.store.del(keyPath(key)));
    await Promise.all(jobs);
  }

  private emailsOf(docs: Docs | undefined): Map<string, EmailRecord> {
    const out = new Map<string, EmailRecord>();
    if (!docs) return out;
    for (const seat of ["a", "b"] as const) {
      const e = docs.priv.emails[seat]?.trim().toLowerCase();
      if (e) out.set(`${seat}|${e}`, { wid: docs.plan.id, seat });
    }
    return out;
  }

  private syncEmails(wid: string, before: Docs | undefined, after: Docs | undefined): Promise<void> {
    const had = this.emailsOf(before);
    const want = this.emailsOf(after);
    const job = async () => {
      for (const [k, rec] of Array.from(had)) {
        if (want.has(k)) continue;
        const email = k.slice(2);
        const list = await this.emailList(email);
        const left = list.filter((r) => !(r.wid === rec.wid && r.seat === rec.seat));
        if (left.length) await this.store.put(emailPath(email), JSON.stringify(left));
        else await this.store.del(emailPath(email));
      }
      for (const [k, rec] of Array.from(want)) {
        if (had.has(k)) continue;
        const email = k.slice(2);
        const list = await this.emailList(email);
        if (!list.some((r) => r.wid === rec.wid && r.seat === rec.seat)) list.push(rec);
        await this.store.put(emailPath(email), JSON.stringify(list));
      }
    };
    if (!had.size && !want.size) return Promise.resolve();
    const run = this.emailQueue.then(job, job);
    this.emailQueue = run.catch(() => undefined);
    void wid;
    return run;
  }

  async emailList(email: string): Promise<EmailRecord[]> {
    const raw = await this.store.get(emailPath(email));
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? (v as EmailRecord[]) : [];
    } catch {
      return [];
    }
  }

  async keyRecord(key: string): Promise<KeyRecord | null> {
    const raw = await this.store.get(keyPath(key));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as KeyRecord;
    } catch {
      return null;
    }
  }

  putGround(wid: string, id: string, body: Uint8Array, contentType: string): Promise<void> {
    return this.store.putBytes(groundKey(wid, id), body, contentType);
  }

  getGround(wid: string, id: string) {
    return this.store.getBytes(groundKey(wid, id));
  }

  /** best effort: a picture that cannot be deleted now is swept with the wedding */
  async delGround(wid: string, id: string): Promise<void> {
    try {
      await this.store.del(groundKey(wid, id));
    } catch (e) {
      console.warn("[Wedding] could not delete a picture:", (e as Error).message);
    }
  }

  /** Delete a wedding: every object under weddings/<wid>/ and its key and email lookups. */
  remove(wid: string): Promise<void> {
    return this.enqueue(wid, () => this.removeNow(wid));
  }

  private async removeNow(wid: string) {
    const docs = await this.read(wid);
    this.cache.delete(wid);
    // the public copy goes first: if it cannot be removed, nothing else is, and the delete is tried again
    if (docs?.plan.shared && this.onGone) await this.onGone(docs.plan.shared);
    // lane SEC3: and its copies in settlements, the same way: if they cannot be removed, nothing else is
    if (this.onRemoved) await this.onRemoved(wid);
    if (docs) {
      for (const key of Array.from(liveKeys(docs).keys())) await this.store.del(keyPath(key));
      await this.syncEmails(wid, docs, undefined);
    }
    const keys = await this.store.list(`weddings/${wid}/`);
    await Promise.all(keys.map((k) => this.store.del(k)));
    await this.store.del(indexPath(wid));
  }

  /** Housekeeping: finish deletions whose three days are up, and drop weddings nobody ever began. */
  async sweep(): Promise<number> {
    let gone = 0;
    const idx = await this.store.list("weddings/index/");
    for (const k of idx) {
      const wid = k.slice("weddings/index/".length).replace(/\.json$/, "");
      try {
        const docs = await this.read(wid);
        if (!docs) {
          await this.remove(wid);
          gone += 1;
          continue;
        }
        const idle =
          docs.plan.items.length === 0 &&
          !docs.plan.couple.seats.b.joined &&
          this.now() >= Date.parse(docs.plan.createdAt) + IDLE_DELETE_DAYS * DAY_MS;
        if (this.isDue(docs) || idle) {
          await this.remove(wid);
          gone += 1;
        }
      } catch (e) {
        console.warn("[Wedding] sweep skipped one:", (e as Error).message);
      }
    }
    return gone;
  }
}

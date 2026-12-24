/*
 * Loading and saving weddings. A wedding is five documents (plan, circle,
 * day, after, private). They are cached in memory, and every change to one
 * wedding goes through that wedding's own queue, so steps apply one at a
 * time. Only the documents a step touched are written back. Whenever the
 * link generations, the households or the emails change, the key and email
 * lookups are brought in step, so a replaced link stops opening anything.
 */

import { StepError } from "../../shared/wedding/steps";
import type { DocName, Docs, Shared } from "../../shared/wedding/types";
import {
  docPath,
  EARLIER_EMAILS,
  earlierEmailPath,
  emailPath,
  indexPath,
  keyPath,
  liveKeys,
  newNameOf,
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
/**
 * Fix-S (QA2-04): a design's five documents together, as stored. Measured 2026-12-05: the sample design is 43 KB;
 * every count at its limit with the sample's kind of words is 2.7 MB; the circle's whole share of every list with
 * the longest words it may send is 5.4 MB. A change that grows a design past its ceiling is refused "full"; a change
 * that shrinks it always goes through, so a design over the line can always be cleared. The ceiling is asked for by
 * the caller (only the steps a person takes, /do); joining, Rye's switch, a take-down and a reading never meet it.
 * Lane 4 (PR 62), measured 2026-12-06: shapes of their own at their ceiling (all 1500 things each with a 64 point
 * outline at the longest numbers) add 2.4 MB (1.6 KB a thing), so every count at its limit is about 5.1 MB, and the
 * circle then has about 0.9 MB of its 6 MB before a change of theirs is refused (3.3 MB before shapes). A real design's
 * shapes are a few kilobytes.
 */
export const DESIGN_MAX_BYTES = 8_000_000;
/** the ceiling for a change the circle makes, so the partners keep room of their own above it */
export const CIRCLE_MAX_BYTES = 6_000_000;
/** the documents kept in memory, in all; the oldest go first */
const CACHE_BYTES = 256_000_000;

export interface MutateResult<T> {
  docs: Docs;
  touched: DocName[];
  result: T;
}

export class WeddingRepo {
  private cache = new Map<string, Docs>();
  /** Fix-S: each cached design's documents in bytes, as stored */
  private sizes = new Map<string, Record<DocName, number>>();
  private cacheBytes = 0;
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

  private remember(wid: string, docs: Docs, sizes?: Record<DocName, number>) {
    this.forget(wid);
    const sz = sizes ?? sizesOf(docs);
    this.cache.set(wid, docs);
    this.sizes.set(wid, sz);
    this.cacheBytes += sumOf(sz);
    while (this.cache.size > CACHE_MAX || this.cacheBytes > CACHE_BYTES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined || oldest === wid || this.queues.has(oldest)) break;
      this.forget(oldest);
    }
  }

  /** take a design out of the memory cache (it is read fresh next time) */
  private forget(wid: string) {
    const sz = this.sizes.get(wid);
    if (sz) this.cacheBytes -= sumOf(sz);
    this.sizes.delete(wid);
    this.cache.delete(wid);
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
      this.remember(wid, docs, Object.fromEntries(DOC_NAMES.map((n, i) => [n, Buffer.byteLength(parts[i] as string)])) as Record<DocName, number>);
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
  mutate<T>(wid: string, fn: (docs: Docs) => MutateResult<T>, opts: { maxBytes?: number } = {}): Promise<MutateResult<T> | null> {
    return this.enqueue(wid, async () => {
      const before = await this.read(wid);
      if (!before) return null;
      if (this.isDue(before)) {
        await this.removeNow(wid);
        return null;
      }
      const out = fn(before);
      if (out.touched.length) {
        // Fix-S (QA2-04): each touched document is written as this text; a change that grows the design past its ceiling is refused
        const text = new Map(out.touched.map((n) => [n, JSON.stringify(out.docs[n])] as const));
        const was = this.sizes.get(wid) ?? sizesOf(before);
        const sizes = { ...was };
        for (const [n, t] of Array.from(text)) sizes[n] = Buffer.byteLength(t);
        const total = sumOf(sizes);
        if (opts.maxBytes !== undefined && total > opts.maxBytes && total > sumOf(was)) throw new StepError("full", "design");
        await this.save(wid, before, out.docs, out.touched, text, sizes);
      }
      return out;
    });
  }

  private async save(wid: string, before: Docs, after: Docs, touched: DocName[], text?: Map<DocName, string>, sizes?: Record<DocName, number>) {
    try {
      await Promise.all(touched.map((n) => this.store.put(docPath(wid, n), text?.get(n) ?? JSON.stringify(after[n]))));
      if (touched.some((n) => n === "priv" || n === "circle" || n === "plan")) await this.syncKeys(before, after);
      if (touched.includes("priv")) await this.syncEmails(wid, before, after);
    } catch (e) {
      this.forget(wid); // read it fresh next time
      throw e;
    }
    this.remember(wid, after, sizes);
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
        await this.store.del(earlierEmailPath(email));
      }
      for (const [k, rec] of Array.from(want)) {
        if (had.has(k)) continue;
        const email = k.slice(2);
        const list = await this.emailList(email);
        if (!list.some((r) => r.wid === rec.wid && r.seat === rec.seat)) list.push(rec);
        await this.store.put(emailPath(email), JSON.stringify(list));
        await this.store.del(earlierEmailPath(email));
      }
    };
    if (!had.size && !want.size) return Promise.resolve();
    const run = this.emailQueue.then(job, job);
    this.emailQueue = run.catch(() => undefined);
    void wid;
    return run;
  }

  /** the designs an email opens (with those of a list the housekeeping has not moved yet) */
  async emailList(email: string): Promise<EmailRecord[]> {
    // the earlier name first: a list on the move stands under its new name before the earlier one goes, so one of the two has it
    const earlier = emailRecords(await this.store.get(earlierEmailPath(email)));
    return joined(emailRecords(await this.store.get(emailPath(email))), earlier);
  }

  /**
   * Housekeeping: the lists still under their earlier names move to the new
   * ones. An earlier list goes only once the new one has been read back whole,
   * so whatever happens on the way, a sign-in still finds its designs.
   */
  moveEmailLists(): Promise<number> {
    const job = async () => {
      let moved = 0;
      for (const key of await this.store.list(EARLIER_EMAILS)) {
        const to = newNameOf(key);
        if (!to) continue;
        const all = joined(emailRecords(await this.store.get(to)), emailRecords(await this.store.get(key)));
        if (all.length) {
          const body = JSON.stringify(all);
          await this.store.put(to, body);
          if ((await this.store.get(to)) !== body) throw new Error("a moved list did not read back whole");
        }
        await this.store.del(key);
        moved += 1;
      }
      return moved;
    };
    // in the same queue as every other change to these lists
    const run = this.emailQueue.then(job, job);
    this.emailQueue = run.catch(() => undefined);
    return run;
  }

  /** a list that is missing (the server's secret was changed, say) is written again from the design itself */
  private async keepEmailLists(docs: Docs): Promise<void> {
    for (const [k, rec] of Array.from(this.emailsOf(docs))) {
      if ((await this.emailList(k.slice(2))).some((r) => r.wid === rec.wid && r.seat === rec.seat)) continue;
      await this.syncEmails(docs.plan.id, undefined, docs);
      return;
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
    this.forget(wid);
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
    await this.moveEmailLists().catch((e) => console.warn("[Wedding] the email lists stay where they are for now:", (e as Error).message));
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
        } else await this.keepEmailLists(docs);
      } catch (e) {
        console.warn("[Wedding] sweep skipped one:", (e as Error).message);
      }
    }
    return gone;
  }
}

function emailRecords(raw: string | null): EmailRecord[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? (v as EmailRecord[]) : [];
  } catch {
    return [];
  }
}
/** two lists as one, each design and seat once */
const joined = (a: EmailRecord[], b: EmailRecord[]) => [...a, ...b.filter((r) => !a.some((x) => x.wid === r.wid && x.seat === r.seat))];

/** Fix-S: each document of a design in bytes, as it is stored */
function sizesOf(docs: Docs): Record<DocName, number> {
  return Object.fromEntries(DOC_NAMES.map((n) => [n, Buffer.byteLength(JSON.stringify(docs[n]))])) as Record<DocName, number>;
}
const sumOf = (sz: Record<DocName, number>) => DOC_NAMES.reduce((a, n) => a + (sz[n] ?? 0), 0);

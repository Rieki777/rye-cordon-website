/*
 * The written reading, on the server (lane 6b, December 2026).
 *
 * One route, /reading: GET says whether readings are set up here and how many
 * this design has had; POST writes one. Partners only, through the session
 * cookie like every other call. The phone sends the two charts as numbers
 * (shared/wedding/love/reading.ts `readingAsk`); the server builds the
 * message from them, the names and the stored love story with the same pure
 * function the page shows before anyone says yes, and sends it to Anthropic's
 * Claude with the official SDK. The key is read once from the environment
 * (server/_core/env.ts) and never logged, sent to a browser or written down.
 * With no key (CI, a fork, a local build) the route answers "not set up".
 *
 * It cannot be run up. Per design, kept with the design so a deploy resets
 * nothing: three readings asked for a day and ten ever, each counted before
 * anything is sent, whether or not it is kept; and one at a time. Across the
 * whole site: twelve billed requests a day, kept in the store, and six a
 * minute (outbound.ts). From one address: three readings a day, kept in
 * memory, so one address cannot take the whole site's day. Every request is counted before it is made, the
 * redraft included; the SDK's own retries are off and no fallback model is
 * asked for, so nothing is billed uncounted. Two minutes per call. Before a reading is kept it is checked against the same
 * rules the charts' tests hold (no health or money words, no hedges, no
 * "gift", none of the banned copy words, no dash or exclamation mark, no gate
 * the pack does not name); a reading that fails is asked for once more, and
 * if that fails too nothing is kept.
 *
 * READING_FAKE=1 makes the route answer from a canned reading built from the
 * facts, for the end to end check. It is refused on a production server
 * unless the store is the memory store, so it cannot be turned on live by
 * accident.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { Request, RequestHandler, Response, Router } from "express";
import { addressOf } from "./limits";
import { ENV } from "../_core/env";
import { asksOf, countAsk, keepReading, readingYeses, wordsKey } from "../../shared/wedding/love/story";
import { messageMark, packGates, readingAsk, readingInput, readingMessage, type ReadingInput, type ReadingMessage } from "../../shared/wedding/love/reading";
import { designingAlone } from "../../shared/wedding/terms";
import type { Actor, Docs } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { outbound as siteOutbound, type Outbound } from "./outbound";
import type { MutateResult, WeddingRepo } from "./repo";
import type { Session } from "./session";
import type { WeddingStore } from "./store";

/** The numbers Rye is asked to agree to (2026-12-04). */
export const READING_LIMITS = {
  /** readings asked for, per design, in a day: counted before anything is sent, kept with the design */
  perDesignPerDay: 3,
  /** readings asked for, per design, ever: kept or not */
  perDesignEver: 10,
  /** billed requests to Anthropic across the whole site in a day (UTC), kept in the store; a redraft is one (Rye, 2026-12-05: "Yes, 12 a day") */
  sitePerDay: 12,
  /** readings asked for from one address in a day (UTC), whatever the design, kept in memory */
  perAddressPerDay: 3,
  /** the longest one call may take */
  timeoutMs: 120_000,
  /** room for adaptive thinking and a reading of about a thousand words */
  maxTokens: 16_000,
  /** the longest body the route reads: two charts of numbers fit four times over */
  maxAskChars: 6_000,
} as const;

export const READING_HOST = "api.anthropic.com";
export const DEFAULT_READING_MODEL = "claude-opus-5-5";

export type ReadingRefusal = "bad-ask" | "not-set-up" | "needs-births" | "needs-yes" | "needs-yes-again" | "phones-differ" | "busy" | "day-limit" | "total-limit" | "site-limit" | "address-limit" | "could-not" | "unavailable" | "changed";

const STATUS: Record<ReadingRefusal, number> = {
  "bad-ask": 400,
  "not-set-up": 503,
  "needs-births": 409,
  "needs-yes": 409,
  "needs-yes-again": 409,
  "phones-differ": 409,
  busy: 409,
  "day-limit": 429,
  "total-limit": 429,
  "site-limit": 429,
  /** Fix-S (S3): one address has asked for its three readings today, whatever the design */
  "address-limit": 429,
  "could-not": 422,
  unavailable: 503,
  changed: 409,
};

/* ---------------- the rules a reading keeps ---------------- */

const NOT_HERE = /\b(health|healthy|healing|heal|heals|cure|cures|illness|disease|medical|medicine|therapy|money|income|wealth|wealthy|prosperity|prosperous|salary|financial|finances|pregnant|pregnancy|fertile|fertility|conceive|conception|sterility|frigidity|promiscuity|entrapment|meanness|self-sabotage)\b/i;
const HEDGES = /is said to|In Human Design, |not my claim|not a verdict|\ba lens\b|some say/i;
const PREDICT = /\b(destined|destiny|fated|soulmate|soul mate|meant to be|whom to marry|should marry|should leave)\b/i;
/** The site's banned copy words (server/copy.test.ts) and the charts' own (server/wedding/loveFacts.test.ts). */
const BANNED = [
  "delve", "tapestry", "foster", "leverage", "vibrant", "crucial", "groundbreaking", "transformative", "testament to", "beacon", "unleash", "seamless", "robust",
  "comprehensive", "cutting-edge", "empower", "utilize", "embark", "journey", "join us on", "be part of something", "together we can", "what if", "more than just",
];

/** What is wrong with a reading, in plain words; empty when it keeps every rule. */
export function checkReading(text: string, input: ReadingInput): string[] {
  const out: string[] = [];
  const t = text.trim();
  const words = t.split(/\s+/).filter(Boolean).length;
  if (words < 350) out.push(`it is only ${words} words long`);
  if (words > 1800) out.push(`it is ${words} words long, far past about a thousand`);
  if (/[–—]/.test(t) || / - /.test(t) || /^\s*-/m.test(t)) out.push("it uses a dash");
  if (t.includes("!")) out.push("it uses an exclamation mark");
  if (/<\/?[a-z!]/i.test(t) || /^\s*#/m.test(t) || /\*\*|__|^\s*[*•]\s/m.test(t)) out.push("it uses markup or bullets");
  const hit = (re: RegExp) => (re.exec(t)?.[0] ?? "").trim();
  if (NOT_HERE.test(t)) out.push(`it uses the word "${hit(NOT_HERE)}"`);
  if (HEDGES.test(t)) out.push(`it hedges ("${hit(HEDGES)}")`);
  if (PREDICT.test(t)) out.push(`it predicts or tells them whom to love ("${hit(PREDICT)}")`);
  if (/\bgift/i.test(t)) out.push('it calls something a "gift"');
  for (const w of BANNED) if (new RegExp(`\\b${w}`, "i").test(t)) out.push(`it uses "${w}"`);
  const known = packGates(input);
  for (const m of Array.from(t.matchAll(/\bgates? (\d{1,2})(?:(?:,| and| or) (\d{1,2}))*/gi))) {
    for (const n of m[0].match(/\d{1,2}/g) ?? []) if (!known.has(Number(n))) out.push(`it names gate ${n}, which the charts do not`);
  }
  for (const m of Array.from(t.matchAll(/\bline (\d+)/gi))) if (Number(m[1]) < 1 || Number(m[1]) > 6) out.push(`it names line ${m[1]}`);
  for (const n of [input.names.a, input.names.b]) if (n && !t.includes(n)) out.push(`it never names ${n}`);
  return Array.from(new Set(out));
}

/* ---------------- who writes it ---------------- */

export interface ReadingWriter {
  /** the model asked for */
  model: string;
  /** Fix-S: true for a writer that bills nothing (the canned one): an address's three a day count only billed readings */
  free?: boolean;
  /** the reading's text and the model the answer names, or null when none came back (declined, cut short) */
  write(msg: ReadingMessage, input: ReadingInput, note?: string, signal?: AbortSignal): Promise<{ text: string; model: string } | null>;
}

/**
 * Claude, through Anthropic's official SDK. One request per call and nothing
 * more: the SDK's own retries are off and no fallback model is asked for, so
 * every billed request is one the route counted first.
 */
export function anthropicWriter(apiKey: string, model: string): ReadingWriter {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: READING_LIMITS.timeoutMs });
  return {
    model,
    async write(msg, _input, note, signal) {
      const stream = client.messages.stream(
        {
          model,
          max_tokens: READING_LIMITS.maxTokens,
          thinking: { type: "adaptive" },
          output_config: { effort: "medium" },
          system: msg.system,
          messages: [{ role: "user", content: note ? `${msg.user}\n\n${note}` : msg.user }],
        },
        signal ? { signal } : undefined,
      );
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal" || final.stop_reason === "max_tokens") return null;
      const text = final.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
      return text ? { text, model: final.model } : null;
    },
  };
}

/** A canned reading built from the facts and their story: the end to end check's writer. Never Claude. */
export function fakeReading(input: ReadingInput): string {
  const { names, facts, story } = input;
  const [pa, pb] = facts.people;
  const t = facts.together;
  const both = names.b ? `${names.a} and ${names.b}` : names.a;
  const say = (s: string | undefined) => (s ? s.trim() : "");
  const parts: string[] = [];
  parts.push(
    `${both}, this reading is drawn from your ${names.b ? "two charts" : "chart"} as the charts page tells them, and from ${names.b ? "your own story" : "what you have written"}. It is a sample written without a model, for testing.`,
  );
  const met = [
    story.metPlace && `You met at ${story.metPlace}${story.metOn ? `, in ${story.metOn}` : ""}.`,
    story.hour && `Of the first long talk you wrote: ${story.hour}`,
    ...story.hands.map((h) => `${h.name}'s hands made ${h.text}.`),
    story.daysWords && `And your first days together: ${story.daysWords}.`,
  ].filter(Boolean);
  parts.push(`How you came together\n\n${met.length ? met.join(" ") : "You have not written your story yet, so this reading begins with the charts."}`);
  const yes = [pa, pb].filter(Boolean).map((p, i) => `${i === 0 ? names.a : names.b}: ${say(p!.practice.find((x) => x.key === "yes")?.text)} ${say(p!.typeAbout)}`);
  parts.push(`How each of you comes to a clear yes\n\n${yes.join("\n\n")}`);
  const lines = [pa, pb].filter(Boolean).map((p) => `${say(p!.profile.about)} ${say(p!.practice.find((x) => x.key === "carry")?.text)}`);
  parts.push(`Your lines, and what you carry\n\n${lines.join("\n\n")}`);
  if (t) {
    const complete = t.findings.filter((f) => f.kind === "completed" || f.kind === "together-center").map((f) => f.text);
    const bring = t.lines.filter((l) => l.state !== "open").map((l) => l.text);
    parts.push(`Where you complete each other\n\n${[...complete, ...bring].join(" ") || "No channel is completed between you: each of your channels is your own."}`);
    const open = [...t.lines.filter((l) => l.state === "open").map((l) => l.text), ...t.findings.filter((f) => f.kind === "open-both").map((f) => f.text)];
    parts.push(`What stays open between you\n\n${open.join(" ") || "Every line and every center is held between you."}`);
    parts.push(
      `Making your space of love together\n\n${say(t.practice.find((p) => p.key === "land")?.text)} In the books the witnesses are all the people who come, and nobody stands between the two of you and God (Book 8 part 2, Rites of Love: The wedding rite, pages 146 to 147).`,
    );
    parts.push(`For this season\n\n${t.tries.slice(0, 4).join("\n")}`);
  } else if (pa) {
    parts.push(`What you carry\n\n${say(pa.practice.find((p) => p.key === "carry")?.text)}`);
    parts.push(`The land you hope for\n\n${say(pa.practice.find((p) => p.key === "land")?.text)} In the books a space of love is a real piece of the earth, a hectare or more, and its whole design is made in thought first (Book 6, The Book of Kin: The history of mankind, as told by Anastasia, page 105).`);
    parts.push(`For this season\n\n${pa.tries.slice(0, 4).join("\n")}`);
  }
  return parts.join("\n\n");
}

export function fakeWriter(): ReadingWriter {
  return { model: "sample (no model)", free: true, write: async (_msg, input) => ({ text: fakeReading(input), model: "sample (no model)" }) };
}

/**
 * Who writes readings on this server, or null when none is set up. The fake
 * only where it can never be live: not production, or a memory store.
 */
export function writerFromEnv(o: { fake?: boolean; key?: string; model?: string; production?: boolean; storeKind?: string } = {}): ReadingWriter | null {
  const fake = o.fake ?? ENV.readingFake;
  const production = o.production ?? ENV.isProduction;
  if (fake) {
    if (!production || o.storeKind === "memory") return fakeWriter();
    console.warn("[Reading] READING_FAKE is refused on a production server that keeps designs: ignoring it");
  }
  const key = o.key ?? ENV.anthropicApiKey;
  if (!key) return null;
  return anthropicWriter(key, o.model ?? (ENV.readingModel || DEFAULT_READING_MODEL));
}

/* ---------------- the site's day, kept in the store ---------------- */

/**
 * How many calls the whole site has made today, kept in the store so a
 * restart or a deploy does not start the day again. One at a time in this
 * process; the day is UTC. Yesterday's count is swept when today's is first
 * written.
 */
export function createSiteDay(store: WeddingStore, now: () => number, cap: number = READING_LIMITS.sitePerDay) {
  const PREFIX = "weddings/reading/day-";
  let chain: Promise<unknown> = Promise.resolve();
  const take = (): Promise<boolean> => {
    const run = chain.then(async () => {
      const day = new Date(now()).toISOString().slice(0, 10);
      const key = `${PREFIX}${day}.json`;
      const raw = await store.get(key);
      const n = raw ? Number((JSON.parse(raw) as { n?: unknown }).n) || 0 : 0;
      if (n >= cap) return false;
      await store.put(key, JSON.stringify({ n: n + 1 }));
      if (!raw) for (const k of await store.list(PREFIX)) if (k !== key) await store.del(k).catch(() => undefined);
      return true;
    });
    chain = run.catch(() => undefined);
    return run;
  };
  /** Fix-S (N1): give back one call taken on `day` (UTC) for a request that was never sent */
  const give = (day: string = new Date(now()).toISOString().slice(0, 10)): Promise<void> => {
    const run = chain.then(async () => {
      const key = `${PREFIX}${day}.json`;
      const raw = await store.get(key);
      if (!raw) return;
      const n = Number((JSON.parse(raw) as { n?: unknown }).n) || 0;
      if (n > 0) await store.put(key, JSON.stringify({ n: n - 1 }));
    });
    chain = run.catch(() => undefined);
    return run;
  };
  return { take, give };
}

/* ---------------- the route ---------------- */

export interface ReadingDeps {
  router: Router;
  repo: WeddingRepo;
  store: WeddingStore;
  now: () => number;
  route: (fn: (req: Request, res: Response) => Promise<void>) => RequestHandler;
  fail: (res: Response, code: "not-allowed" | "bad") => void;
  auth: (req: Request) => Promise<{ sess: Session; docs: Docs; actor: Actor }>;
  check: (docs: Docs, sess: Session) => void;
  writer: ReadingWriter | null;
  /** the per minute budget for each outside host (tests give their own) */
  outbound?: Outbound;
}

export function mountReading(d: ReadingDeps) {
  const { router, repo, now, route, fail, auth, check, writer } = d;
  const outbound = d.outbound ?? siteOutbound;
  const siteDay = createSiteDay(d.store, now);
  const inFlight = new Set<string>();
  const refuse = (res: Response, code: ReadingRefusal) => void res.status(STATUS[code]).json({ error: "reading", refused: code });
  const today = () => new Date(now()).toISOString().slice(0, 10);
  /** one billed request: counted against the site's day (kept) and minute before it is made */
  const takeCall = async (day: string) => {
    if (!(await siteDay.take())) return false;
    // Fix-S (N1): the minute's budget said no, so nothing is sent: the site's day gets its call back
    if (!outbound.take(READING_HOST)) {
      await siteDay.give(day);
      return false;
    }
    return true;
  };
  /** Fix-S (R-25): readings asked for from each address today (UTC); only today's are kept */
  const byAddress = new Map<string, number>();
  let addressDay = "";
  const asksFrom = (ip: string, day: string) => {
    if (day !== addressDay) {
      byAddress.clear();
      addressDay = day;
    }
    return byAddress.get(ip) ?? 0;
  };

  router.get(
    "/reading",
    route(async (req, res) => {
      const { docs, actor } = await auth(req);
      if (actor.role !== "partner") return fail(res, "not-allowed");
      const asks = asksOf(docs.plan.couple.love, today());
      res.json({ setUp: !!writer, asked: asks.ever, today: asks.today, ever: READING_LIMITS.perDesignEver, perDay: READING_LIMITS.perDesignPerDay });
    }),
  );

  router.post(
    "/reading",
    route(async (req, res) => {
      const { sess, docs, actor } = await auth(req);
      if (actor.role !== "partner" || !sess.seat) return fail(res, "not-allowed");
      if (!writer) return refuse(res, "not-set-up");
      const wid = sess.wid;
      const plan = docs.plan;
      const solo = designingAlone(plan);
      const love = plan.couple.love;
      // what the design itself lacks is said first, before the body is even read
      if (!love?.birth?.a || (!solo && !love.birth.b)) return refuse(res, "needs-births");
      const anyYes = readingYeses(love, solo);
      if (!(anyYes.enough || anyYes.stale.a || anyYes.stale.b)) return refuse(res, "needs-yes");
      // the body is two charts of numbers and nothing else: a strict shape, and small (the parser in routes.ts already stops at 8 KB)
      if (JSON.stringify(req.body ?? null).length > READING_LIMITS.maxAskChars) return refuse(res, "bad-ask");
      const ask = readingAsk.safeParse(req.body);
      if (!ask.success || (!solo && !ask.data.charts.b)) return refuse(res, "bad-ask");
      // each yes covers exactly the words it was given for: what would be sent now must be what each one saw
      const input = readingInput(plan, { a: ask.data.charts.a, b: solo ? null : ask.data.charts.b }, solo);
      const msg = readingMessage(input);
      const mark = await messageMark(msg);
      const yes = readingYeses(love, solo, mark, wordsKey(plan.couple));
      if (!yes.enough) {
        // the words are still the words a yes was given for, yet the marks differ: the phones worked the charts out differently
        if (yes.otherPhone.a || yes.otherPhone.b) return refuse(res, "phones-differ");
        return refuse(res, yes.stale.a || yes.stale.b ? "needs-yes-again" : "needs-yes");
      }
      const day = today();
      const asks = asksOf(love, day);
      if (asks.ever >= READING_LIMITS.perDesignEver) return refuse(res, "total-limit");
      if (asks.today >= READING_LIMITS.perDesignPerDay) return refuse(res, "day-limit");
      if (inFlight.has(wid)) return refuse(res, "busy");
      // one address has three a day, whatever the design, so it cannot take the whole site's day
      const ip = addressOf(req);
      const billed = !writer.free;
      if (billed && asksFrom(ip, day) >= READING_LIMITS.perAddressPerDay) return refuse(res, "address-limit");
      // counted at once, before anything is awaited, so two asks at the same moment cannot both slip under it
      if (billed) byAddress.set(ip, asksFrom(ip, day) + 1);
      /**
       * Fix-S (N1): the address's slot, and the site's call, back only while nothing has been sent. Once the writer
       * has been asked, a billed request was made and both stay spent, whatever happens next ("changed" included),
       * so one address with many designs cannot spend the site's day by changing a yes while each reading is written.
       */
      let tookSite = false;
      let sent = false;
      const giveBack = async () => {
        if (sent) return;
        if (billed && addressDay === day) byAddress.set(ip, Math.max(0, asksFrom(ip, day) - 1));
        if (tookSite) await siteDay.give(day).catch(() => undefined);
        tookSite = false;
      };
      inFlight.add(wid);
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), READING_LIMITS.timeoutMs);
      try {
        if (!(await takeCall(day))) {
          // nothing was sent, so nothing is spent of this address's day
          await giveBack();
          return refuse(res, "site-limit");
        }
        tookSite = true;
        // counted in the design before anything is sent, so a draft that is never kept still counts
        const stamp = JSON.stringify([love.birth, love.readingYes]);
        const counted = await repo.mutate(wid, (cur): MutateResult<boolean> => {
          check(cur, sess);
          const l = cur.plan.couple.love;
          if (JSON.stringify([l?.birth, l?.readingYes]) !== stamp) return { docs: cur, touched: [], result: false };
          const now2 = asksOf(l, day);
          if (now2.ever >= READING_LIMITS.perDesignEver || now2.today >= READING_LIMITS.perDesignPerDay) return { docs: cur, touched: [], result: false };
          const next = structuredClone(cur.plan);
          countAsk(next.couple, day);
          next.v += 1;
          return { docs: { ...cur, plan: next }, touched: ["plan"], result: true };
        });
        if (!counted?.result) {
          await giveBack();
          return refuse(res, "changed");
        }
        sent = true;
        let got = await writer.write(msg, input, undefined, stop.signal);
        let problems = got === null ? ["no reading came back"] : checkReading(got.text, input);
        if (problems.length) {
          // once more, saying what to mend; the redraft is a billed request too, counted first
          if (!(await takeCall(day))) return refuse(res, "could-not");
          const note = `A note: an earlier draft was set aside because ${problems.slice(0, 6).join("; ")}. Write it fresh, keeping every rule.`;
          got = await writer.write(msg, input, note, stop.signal);
          problems = got === null ? ["no reading came back"] : checkReading(got.text, input);
        }
        if (problems.length || got === null) return refuse(res, "could-not");
        // keep it only if nothing it was written from changed while it was being written
        const at = new Date(now()).toISOString();
        const kept = got;
        const out = await repo.mutate(wid, (cur): MutateResult<boolean> => {
          check(cur, sess);
          const l = cur.plan.couple.love;
          if (JSON.stringify([l?.birth, l?.readingYes]) !== stamp) return { docs: cur, touched: [], result: false };
          const next = structuredClone(cur.plan);
          keepReading(next.couple, { text: kept.text, at, by: sess.seat!, model: kept.model, ...(solo ? { solo: true } : {}) });
          next.v += 1;
          next.updatedAt = at;
          return { docs: { ...cur, plan: next }, touched: ["plan"], result: true };
        });
        if (!out?.result) return refuse(res, "changed");
        res.json({ view: viewFor(out.docs, actor) });
      } catch (e) {
        // never the message: it is the SDK's, and says nothing we need
        console.error("[Reading] no reading:", e instanceof Anthropic.APIError ? `status ${e.status}` : stop.signal.aborted ? "timed out" : "no answer");
        await giveBack();
        if (!res.headersSent) refuse(res, "unavailable");
      } finally {
        clearTimeout(timer);
        inFlight.delete(wid);
      }
    }),
  );
}

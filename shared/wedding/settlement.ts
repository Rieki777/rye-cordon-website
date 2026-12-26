/*
 * A settlement of many domains (lane SETTLE). The books tell of family
 * domains gathered into settlements, with a school in the middle, a common
 * hall in the old days and a clearing for the holidays; of friends who come to
 * finish one domain in two days; and of an open day. Here a settlement is its own small private thing,
 * apart from every design:
 *
 * - It has a name, a few words, the common places (a house, a school, a
 *   grove), a keepers' link and an invitation link. No accounts.
 * - A design joins through the invitation link. What it hands the settlement
 *   is a copy built exactly like a public copy (shared/wedding/commons.ts),
 *   kept apart, plus the name its people go by there, typed fresh. The
 *   settlement never reads the design itself; the server only rebuilds the
 *   copy when the design's people press "Send my latest design".
 * - Keepers rename it, set the common places, remove a domain, list it in the
 *   shared library and close it. Each joined domain adds gatherings, answers
 *   them, takes away the ones it called and the ones for its own land, changes
 *   the name it goes by, refreshes or withdraws its own copy. Nobody else
 *   reads anything.
 *
 * Everything in this file is pure: the record, its steps and reducer, and
 * what each reader receives. The server is server/wedding/settlement.ts.
 */

import { z } from "./zod";
import { cleanForMembers, cleanText } from "./commons";
import type { Thumb } from "./commons";
import type { Gathering } from "./types";

/* ---------------- ids and limits ---------------- */

/** a settlement's private id: fourteen characters, so it is never mistaken for a public id */
export const SETTLE_ID = /^[A-Za-z0-9_-]{14}$/;
/** a listed settlement's public id: twelve characters, unrelated to its private id */
export const SETTLE_PUBLIC_ID = /^[A-Za-z0-9_-]{12}$/;
/** a domain's id inside one settlement */
export const DOMAIN_ID = /^[A-Za-z0-9_-]{10}$/;
export const GATHERING_ID = /^[A-Za-z0-9_-]{10}$/;

export const SETTLE_LIMITS = {
  name: 60,
  nameMin: 3,
  words: 400,
  goesBy: 40,
  goesByMin: 2,
  /** joined domains in one settlement */
  domains: 30,
  /** gatherings kept in one settlement, past ones included */
  gatherings: 60,
  /** lane SEC3: gatherings one domain may keep there at once, past ones included, so no domain fills the settlement */
  gatheringsPerDomain: 12,
  title: 80,
  where: 80,
  bring: 300,
  note: 600,
  /** how many one domain can say are coming */
  coming: 40,
  report: 600,
  /** listed settlements on one page of the library */
  perPage: 12,
  /** listed settlements the index keeps */
  indexMax: 1000,
} as const;

/* ---------------- the record ---------------- */

export type GatheringKind = "work-party" | "open-day" | "common";
export const GATHERING_KINDS: GatheringKind[] = ["work-party", "open-day", "common"];

/** A gathering of the settlement: the same shape as a design's gathering, with who it is for and who is coming. */
export interface SettleGathering extends Gathering {
  kind: GatheringKind;
  /** a work party: the domain whose land it helps finish */
  forDomain?: string;
  /** what to bring */
  bring?: string;
  /** the domain that called it (absent once that domain has left) */
  by?: string;
  /** domain id to how many are coming from it */
  coming: Record<string, number>;
  /** an open day that follows a work party */
  after?: string;
  /** the domain it is for has tied it to the planting day in its own design. Nothing is copied either way. */
  linked?: boolean;
  createdAt: string;
}

export interface CommonPlaces {
  house: boolean;
  school: boolean;
  grove: boolean;
}

export interface DomainRec {
  id: string;
  /** the name its people go by here, typed by them for the settlement only */
  goesBy: string;
  joinedAt: string;
  /** when its copy was last sent */
  sentAt: string;
  /** the picture under its map was sent too */
  picture: boolean;
  /** one person designing alone: never "we" */
  alone: boolean;
  /** its land may be drawn, with no name, on the settlement's public map when the settlement is listed */
  onPublicMap: boolean;
  /** the land's area, for drawing it at a size that fits */
  areaM2: number;
  /** PRIVATE: the design it came from. Never sent to anyone. */
  wid: string;
}

export interface Settlement {
  v: number;
  id: string;
  name: string;
  words?: string;
  createdAt: string;
  updatedAt: string;
  /** the generation of each link: making a new one retires the old */
  gens: { keeper: number; invite: number };
  common: CommonPlaces;
  /** listed in the shared library, under its own public id */
  listed?: { pid: string; at: string };
  /** when Rye took its listing down after a report */
  takenDownAt?: string;
  domains: DomainRec[];
  gatherings: SettleGathering[];
}

export interface SettleCtx {
  now: string;
  id: () => string;
}

export const DEFAULT_COMMON: CommonPlaces = { house: true, school: true, grove: true };

export function newSettlement(id: string, input: { name: string; words?: string }, ctx: SettleCtx): Settlement {
  const words = cleanText(input.words ?? "", SETTLE_LIMITS.words);
  return {
    v: 1,
    id,
    name: cleanText(input.name, SETTLE_LIMITS.name),
    ...(words ? { words } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    gens: { keeper: 1, invite: 1 },
    common: { ...DEFAULT_COMMON },
    domains: [],
    gatherings: [],
  };
}

/* ---------------- who is asking ---------------- */

export interface SettleWho {
  /** holds the keepers' link */
  keeper: boolean;
  /** a design of this settlement, through its own partner session */
  domainId?: string;
  /** holds the invitation link, and has not joined (or is looking before joining) */
  invited: boolean;
}

export const isMember = (w: SettleWho) => w.keeper || !!w.domainId;

/* ---------------- cleaning ---------------- */

/** One line: no hidden characters, no links, emails, coordinates or street addresses, a cap. */
export const clean = (t: unknown, max: number) => cleanText(typeof t === "string" ? t.replace(/[\r\n]+/g, " ") : t, max);
/** Several lines allowed. */
export const cleanLong = (t: unknown, max: number) => cleanText(t, max);
/** One line that only joined domains and keepers read: a street address stays, so people can find the gate. */
export const cleanWhere = (t: unknown, max: number) => cleanForMembers(typeof t === "string" ? t.replace(/[\r\n]+/g, " ") : t, max);
const LETTER = new RegExp(String.raw`\p{L}`, "u");
/** a name a person can see: letters, long enough */
export const nameOk = (s: string, min: number) => s.length >= min && LETTER.test(s);

export const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ---------------- steps ---------------- */

const str = (max: number) => z.string().max(max * 4);
const id10 = z.string().regex(DOMAIN_ID);

export const settleStepSchema = z.discriminatedUnion("step", [
  z.object({ step: z.literal("rename"), name: str(SETTLE_LIMITS.name), words: str(SETTLE_LIMITS.words).optional() }),
  z.object({ step: z.literal("common.set"), house: z.boolean().optional(), school: z.boolean().optional(), grove: z.boolean().optional() }),
  z.object({ step: z.literal("listed.set"), on: z.boolean() }),
  z.object({ step: z.literal("invite.renew") }),
  // lane SEC3: a new keepers' link; the old one stops at once
  z.object({ step: z.literal("keeper.renew") }),
  z.object({ step: z.literal("domain.remove"), id: id10 }),
  z.object({
    step: z.literal("gathering.add"),
    kind: z.enum(["work-party", "open-day", "common"]),
    date: z.string().regex(YMD),
    time: z.string().regex(HM).optional(),
    title: str(SETTLE_LIMITS.title).optional(),
    where: str(SETTLE_LIMITS.where).optional(),
    note: str(SETTLE_LIMITS.note).optional(),
    bring: str(SETTLE_LIMITS.bring).optional(),
    forDomain: id10.optional(),
    after: z.string().regex(GATHERING_ID).optional(),
  }),
  z.object({ step: z.literal("gathering.remove"), id: z.string().regex(GATHERING_ID) }),
  z.object({ step: z.literal("gathering.answer"), id: z.string().regex(GATHERING_ID), count: z.number().int().min(0).max(SETTLE_LIMITS.coming) }),
  z.object({ step: z.literal("gathering.link"), id: z.string().regex(GATHERING_ID), on: z.boolean() }),
  z.object({ step: z.literal("publicMap.set"), on: z.boolean() }),
  z.object({ step: z.literal("goesBy.set"), goesBy: str(SETTLE_LIMITS.goesBy) }),
  z.object({ step: z.literal("leave") }),
]);

export type SettleStep = z.infer<typeof settleStepSchema>;

export type SettleErrorCode = "not-allowed" | "not-found" | "full" | "bad";
export class SettleError extends Error {
  constructor(public code: SettleErrorCode) {
    super(code);
  }
}

/** Steps only a keeper may take. */
export const KEEPER_STEPS = new Set<SettleStep["step"]>(["rename", "common.set", "listed.set", "invite.renew", "domain.remove", "keeper.renew"]);
/** Steps only a joined domain may take. */
export const DOMAIN_STEPS = new Set<SettleStep["step"]>(["gathering.add", "gathering.answer", "gathering.link", "publicMap.set", "goesBy.set", "leave"]);

export interface SettleApplied {
  doc: Settlement;
  /** the domain that is no longer in the settlement: its copy and picture are deleted by the server */
  gone?: DomainRec;
  /** the id a step made */
  id?: string;
  /** listing changed: the server updates the library's index */
  listing?: "on" | "off";
}

/** Whose land people would come to: a work party's own domain, and for an open day the domain of the work party it follows. */
export const hostOf = (g: Pick<SettleGathering, "forDomain" | "after">, all: SettleGathering[]): string | undefined => g.forDomain ?? (g.after ? all.find((x) => x.id === g.after)?.forDomain : undefined);

/** The gatherings on one domain's land. They go when it leaves or is removed, so the question before that counts them. */
export const gatheringsOn = (all: SettleGathering[], did: string): SettleGathering[] => all.filter((g) => hostOf(g, all) === did);

/** Who may take a gathering away: a keeper, the domain that called it, and the domain whose land it is on. */
export const mayTakeAway = (g: SettleGathering, all: SettleGathering[], who: SettleWho): boolean => who.keeper || (!!who.domainId && (g.by === who.domainId || hostOf(g, all) === who.domainId));

/**
 * Take a domain out, and everything that was its own: its answers, the work parties for its land and the open days after
 * them. A gathering it called somewhere else keeps its day and its name for the others; what the domain wrote in it (where,
 * which may be its own street address, the note, what to bring) goes with it.
 */
function withoutDomain(doc: Settlement, did: string): Settlement {
  const forIt = new Set(gatheringsOn(doc.gatherings, did).map((g) => g.id));
  const gatherings = doc.gatherings
    .filter((g) => !forIt.has(g.id))
    .map((g) => {
      const coming = { ...g.coming };
      delete coming[did];
      const out: SettleGathering = { ...g, coming };
      if (out.by === did) for (const k of ["by", "where", "note", "bring"] as const) delete out[k];
      return out;
    });
  return { ...doc, domains: doc.domains.filter((d) => d.id !== did), gatherings };
}

/**
 * The reducer. Pure: the same record, step, reader and clock give the same
 * answer. It checks who may take the step, cleans every word, and keeps every
 * limit. A refused step throws a SettleError.
 */
export function applySettleStep(doc: Settlement, step: SettleStep, who: SettleWho, ctx: SettleCtx): SettleApplied {
  if (KEEPER_STEPS.has(step.step) && !who.keeper) throw new SettleError("not-allowed");
  if (DOMAIN_STEPS.has(step.step) && !who.domainId) throw new SettleError("not-allowed");
  const me = who.domainId ? doc.domains.find((d) => d.id === who.domainId) : undefined;
  if (DOMAIN_STEPS.has(step.step) && !me) throw new SettleError("not-allowed");
  const bump = (next: Settlement): Settlement => ({ ...next, v: doc.v + 1, updatedAt: ctx.now });

  switch (step.step) {
    case "rename": {
      const name = clean(step.name, SETTLE_LIMITS.name);
      if (!nameOk(name, SETTLE_LIMITS.nameMin)) throw new SettleError("bad");
      const next: Settlement = { ...doc, name };
      if (step.words !== undefined) {
        const words = cleanLong(step.words, SETTLE_LIMITS.words);
        if (words) next.words = words;
        else delete next.words;
      }
      return { doc: bump(next) };
    }
    case "common.set": {
      const common = { ...doc.common };
      if (step.house !== undefined) common.house = step.house;
      if (step.school !== undefined) common.school = step.school;
      if (step.grove !== undefined) common.grove = step.grove;
      return { doc: bump({ ...doc, common }) };
    }
    case "listed.set": {
      if (step.on) {
        if (doc.listed) return { doc };
        const next: Settlement = { ...doc, listed: { pid: ctx.id(), at: ctx.now } };
        delete next.takenDownAt;
        return { doc: bump(next), listing: "on" };
      }
      if (!doc.listed) return { doc };
      const next = { ...doc };
      delete next.listed;
      return { doc: bump(next), listing: "off" };
    }
    case "invite.renew":
      return { doc: bump({ ...doc, gens: { ...doc.gens, invite: doc.gens.invite + 1 } }) };
    case "keeper.renew":
      return { doc: bump({ ...doc, gens: { ...doc.gens, keeper: doc.gens.keeper + 1 } }) };
    case "domain.remove": {
      const gone = doc.domains.find((d) => d.id === step.id);
      if (!gone) throw new SettleError("not-found");
      return { doc: bump(withoutDomain(doc, step.id)), gone };
    }
    case "leave":
      return { doc: bump(withoutDomain(doc, me!.id)), gone: me };
    case "publicMap.set":
      return { doc: bump({ ...doc, domains: doc.domains.map((d) => (d.id === me!.id ? { ...d, onPublicMap: step.on } : d)) }) };
    case "goesBy.set": {
      // the same rule as joining; the server looks for private words first, as it does there
      const goesBy = clean(step.goesBy, SETTLE_LIMITS.goesBy);
      if (!nameOk(goesBy, SETTLE_LIMITS.goesByMin)) throw new SettleError("bad");
      return { doc: bump({ ...doc, domains: doc.domains.map((d) => (d.id === me!.id ? { ...d, goesBy } : d)) }) };
    }
    case "gathering.add": {
      if (doc.gatherings.length >= SETTLE_LIMITS.gatherings) throw new SettleError("full");
      if (doc.gatherings.filter((x) => x.by === me!.id).length >= SETTLE_LIMITS.gatheringsPerDomain) throw new SettleError("full");
      const g: SettleGathering = { id: ctx.id(), kind: step.kind, date: step.date, title: "", coming: {}, by: me!.id, createdAt: ctx.now };
      if (step.time) g.time = step.time;
      const title = clean(step.title, SETTLE_LIMITS.title);
      // only the settlement's own people read these three, so an address in them stays; a title is cleaned as strictly as a name
      const where = cleanWhere(step.where, SETTLE_LIMITS.where);
      const note = cleanForMembers(step.note, SETTLE_LIMITS.note);
      const bring = cleanForMembers(step.bring, SETTLE_LIMITS.bring);
      if (where) g.where = where;
      if (note) g.note = note;
      if (bring) g.bring = bring;
      if (step.kind === "work-party") {
        // a work party is always for one domain's land, by default the caller's own
        const forDomain = step.forDomain ?? me!.id;
        if (!doc.domains.some((d) => d.id === forDomain)) throw new SettleError("not-found");
        g.forDomain = forDomain;
        if (title) g.title = title;
      } else if (step.kind === "open-day") {
        if (step.after) {
          const wp = doc.gatherings.find((x) => x.id === step.after);
          if (!wp || wp.kind !== "work-party") throw new SettleError("not-found");
          // an open day follows its work party: it is never before it
          if (step.date < wp.date) throw new SettleError("bad");
          g.after = wp.id;
        }
        if (title) g.title = title;
      } else {
        if (!nameOk(title, 2)) throw new SettleError("bad");
        g.title = title;
      }
      return { doc: bump({ ...doc, gatherings: [...doc.gatherings, g] }), id: g.id };
    }
    case "gathering.remove": {
      const g = doc.gatherings.find((x) => x.id === step.id);
      if (!g) throw new SettleError("not-found");
      if (!mayTakeAway(g, doc.gatherings, who)) throw new SettleError("not-allowed");
      // an open day that followed it goes with it
      return { doc: bump({ ...doc, gatherings: doc.gatherings.filter((x) => x.id !== g.id && x.after !== g.id) }) };
    }
    case "gathering.answer": {
      const g = doc.gatherings.find((x) => x.id === step.id);
      if (!g) throw new SettleError("not-found");
      const coming = { ...g.coming };
      if (step.count > 0) coming[me!.id] = step.count;
      else delete coming[me!.id];
      return { doc: bump({ ...doc, gatherings: doc.gatherings.map((x) => (x.id === g.id ? { ...x, coming } : x)) }) };
    }
    case "gathering.link": {
      const g = doc.gatherings.find((x) => x.id === step.id);
      if (!g) throw new SettleError("not-found");
      // only the domain whose land the work party is for can tie it to the planting day in its own design
      if (g.kind !== "work-party" || g.forDomain !== me!.id) throw new SettleError("not-allowed");
      const next: SettleGathering = { ...g };
      if (step.on) next.linked = true;
      else delete next.linked;
      return { doc: bump({ ...doc, gatherings: doc.gatherings.map((x) => (x.id === g.id ? next : x)) }) };
    }
  }
}

/** A design joining. The server builds the copy; this only keeps the record and its limits. */
export function joinDomain(doc: Settlement, rec: Omit<DomainRec, "id" | "joinedAt" | "sentAt">, ctx: SettleCtx): { doc: Settlement; domain: DomainRec } {
  if (doc.domains.some((d) => d.wid === rec.wid)) throw new SettleError("bad");
  if (doc.domains.length >= SETTLE_LIMITS.domains) throw new SettleError("full");
  const goesBy = clean(rec.goesBy, SETTLE_LIMITS.goesBy);
  if (!nameOk(goesBy, SETTLE_LIMITS.goesByMin)) throw new SettleError("bad");
  const domain: DomainRec = { ...rec, goesBy, id: ctx.id(), joinedAt: ctx.now, sentAt: ctx.now };
  return { doc: { ...doc, domains: [...doc.domains, domain], v: doc.v + 1, updatedAt: ctx.now }, domain };
}

/** "Send my latest design": a new copy was written; the record says when. */
export function domainSent(doc: Settlement, did: string, info: { picture: boolean; alone: boolean; areaM2: number }, ctx: SettleCtx): Settlement {
  if (!doc.domains.some((d) => d.id === did)) throw new SettleError("not-found");
  return { ...doc, v: doc.v + 1, updatedAt: ctx.now, domains: doc.domains.map((d) => (d.id === did ? { ...d, ...info, sentAt: ctx.now } : d)) };
}

/* ---------------- what each reader receives ---------------- */

/** One domain as its neighbors see it: never the design it came from. */
export interface DomainLine {
  id: string;
  goesBy: string;
  joinedAt: string;
  sentAt: string;
  picture: boolean;
  alone: boolean;
  onPublicMap: boolean;
  areaM2: number;
}

export interface SettleView {
  id: string;
  name: string;
  words?: string;
  /** how many domains have joined */
  count: number;
  who: { keeper: boolean; domainId?: string; invited: boolean };
  /** members only from here on */
  v?: number;
  common?: CommonPlaces;
  listed?: { pid: string } | null;
  takenDown?: boolean;
  domains?: DomainLine[];
  gatherings?: SettleGathering[];
  /** each domain's small drawing, by id: what the shared map paints */
  thumbs?: Record<string, Thumb>;
}

export function domainLine(d: DomainRec): DomainLine {
  return { id: d.id, goesBy: d.goesBy, joinedAt: d.joinedAt, sentAt: d.sentAt, picture: d.picture, alone: d.alone, onPublicMap: d.onPublicMap, areaM2: d.areaM2 };
}

/**
 * What one reader receives. A keeper or a joined domain sees the settlement;
 * someone holding only the invitation sees its name, its few words and how
 * many have joined, enough to decide; anyone else is refused before this.
 * The design a domain came from is never in it.
 */
export function settlementView(doc: Settlement, who: SettleWho, thumbs: Record<string, Thumb> = {}): SettleView {
  const base: SettleView = { id: doc.id, name: doc.name, ...(doc.words ? { words: doc.words } : {}), count: doc.domains.length, who: { keeper: who.keeper, ...(who.domainId ? { domainId: who.domainId } : {}), invited: who.invited } };
  if (!isMember(who)) return base;
  const shown: Record<string, Thumb> = {};
  for (const d of doc.domains) if (thumbs[d.id]) shown[d.id] = thumbs[d.id];
  return {
    ...base,
    v: doc.v,
    common: { ...doc.common },
    listed: doc.listed ? { pid: doc.listed.pid } : null,
    ...(doc.takenDownAt && !doc.listed ? { takenDown: true } : {}),
    domains: doc.domains.map(domainLine),
    gatherings: doc.gatherings.map((g) => ({ ...g, coming: { ...g.coming } })),
    thumbs: shown,
  };
}

/* ---------------- the public side, when a settlement is listed ---------------- */

export interface PublicSettlementDomain {
  thumb: Thumb;
  areaM2: number;
}

/** A listed settlement as everyone sees it: its name and its map, with no names of the domains. */
export interface PublicSettlement {
  pid: string;
  name: string;
  common: CommonPlaces;
  /** only the domains whose people said their land may be drawn there */
  domains: PublicSettlementDomain[];
  /** how many domains are in it, drawn or not */
  count: number;
}

export function publicSettlement(doc: Settlement, thumbs: Record<string, Thumb>): PublicSettlement | null {
  if (!doc.listed) return null;
  return {
    pid: doc.listed.pid,
    name: doc.name,
    common: { ...doc.common },
    domains: doc.domains.filter((d) => d.onPublicMap && thumbs[d.id]).map((d) => ({ thumb: thumbs[d.id], areaM2: d.areaM2 })),
    count: doc.domains.length,
  };
}

/** One line of the library's list of settlements. */
export interface SettleIndexEntry {
  pid: string;
  /** PRIVATE: which settlement. Never served. */
  sid: string;
  name: string;
  listedAt: string;
}

/* ---------------- words a domain's own voice uses ---------------- */

/** "We are coming", or "I am coming" for one person. */
export const comingWords = (one: boolean) => (one ? "I am coming" : "We are coming");

/** How many of the gatherings on a domain's land are still to come on `today` (YYYY-MM-DD). */
export const stillToCome = (all: SettleGathering[], did: string, today: string): number => gatheringsOn(all, did).filter((g) => g.date >= today).length;

/** The host of a gathering somebody else called, until it says yes: it answers, or ties the day to its own planting day. */
export function hostNotYet(g: SettleGathering, all: SettleGathering[]): string | undefined {
  const host = hostOf(g, all);
  return host && g.by !== host && !g.coming[host] && !g.linked ? host : undefined;
}

/** The newest thing a member's view holds, by the server's own clock: kept in the browser as "seen up to here". "0" when nothing has happened yet. */
export const newestIn = (view: Pick<SettleView, "domains" | "gatherings">): string =>
  [...(view.domains ?? []).map((d) => d.joinedAt), ...(view.gatherings ?? []).map((g) => g.createdAt)].reduce((a, b) => (b > a ? b : a), "0");

/** What came after `since`: who joined and what was called, leaving out the reader's own. */
export function newsSince(view: Pick<SettleView, "domains" | "gatherings" | "who">, since: string): { joined: DomainLine[]; called: SettleGathering[] } {
  const me = view.who.domainId;
  return {
    joined: (view.domains ?? []).filter((d) => d.joinedAt > since && d.id !== me),
    called: (view.gatherings ?? []).filter((g) => g.createdAt > since && !(me && g.by === me)),
  };
}

/**
 * How many other people have said yes to what goes when `g` is called off: to it, or to an open day after it. The
 * reader's own answer is left out, and a household that answered both days is counted once, at its larger number.
 */
export function othersComing(g: SettleGathering, all: SettleGathering[], me?: string): number {
  const most = new Map<string, number>();
  for (const x of [g, ...all.filter((y) => y.after === g.id)]) {
    for (const [id, n] of Object.entries(x.coming)) if (id !== me) most.set(id, Math.max(n, most.get(id) ?? 0));
  }
  return [...most.values()].reduce((a, b) => a + b, 0);
}

/** What a gathering is called. */
export function gatheringTitle(g: Pick<SettleGathering, "kind" | "title" | "forDomain">, domains: Pick<DomainLine, "id" | "goesBy">[]): string {
  if (g.kind === "work-party") {
    const d = domains.find((x) => x.id === g.forDomain);
    return g.title || `A work party for ${d ? d.goesBy : "a neighbor"}`;
  }
  if (g.kind === "open-day") return g.title || "An open day";
  return g.title;
}

/** How many are coming, in all. */
export const comingTotal = (g: Pick<SettleGathering, "coming">) => Object.values(g.coming).reduce((n, c) => n + c, 0);

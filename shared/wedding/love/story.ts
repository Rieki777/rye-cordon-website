/*
 * The love story, pure (lane LOVE): its steps, how a step changes the couple,
 * the dates a couple can keep as loose as they like, the old story's lines
 * lifted into their new places, and the gentle timeline.
 *
 * Where it is kept: `plan.couple.love` (LoveStory) and, for "our story in our
 * own words", the same `plan.couple.howWeMet` it has always been, so nothing a
 * couple wrote is moved somewhere it could be lost. Before this, three prompts
 * wrote labeled lines into that text ("Where we met: ...", "The hour we first
 * talked: ..."); the first love step lifts those two into their own fields
 * (unless the field is already filled, when the line stays in the text). A
 * "What my hands made for you:" line stays in the text: it was never said whose
 * hands it was. Until a love step is taken, `readLove` shows the same lift
 * without changing anything.
 *
 * Who sees it: partners only. `viewFor` builds everyone else's plan from a list
 * of named fields that never names `love` or `howWeMet`, and the public copy is
 * built from its own list; `privateStrings` in commons.ts guards both.
 */

import { z } from "../zod";
import { stripHidden } from "../text";
import type { Birth, KeptReading, LoveStory, Plan, Seat } from "../types";
import { LOVE, SEASONS, type Season } from "./copy";

/* ---------------- limits ---------------- */

export const LOVE_LIMITS = {
  line: 200,
  words: 600,
  place: 80,
  zone: 64,
} as const;

/* ---------------- loose dates ---------------- */

/** "2019", "2019-spring", "2019-06", "2019-06-14". */
export const LOOSE_RE = /^(\d{4})(?:-(spring|summer|fall|winter)|-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/;

export type Exactness = "year" | "season" | "month" | "day";

export interface LooseParts {
  year: number;
  season?: Season;
  month?: number;
  day?: number;
}

export function parseLoose(s: string | undefined | null): LooseParts | null {
  const m = LOOSE_RE.exec(s ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 1800 || year > 2200) return null;
  if (m[2]) return { year, season: m[2] as Season };
  if (!m[3]) return { year };
  const month = Number(m[3]);
  if (!m[4]) return { year, month };
  const day = Number(m[4]);
  // a day that is not in that month (February 30) is not a date
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1) return null;
  return { year, month, day };
}

export function exactnessOf(p: LooseParts): Exactness {
  return p.day ? "day" : p.month ? "month" : p.season ? "season" : "year";
}

export function looseString(p: LooseParts): string {
  const y = String(p.year).padStart(4, "0");
  if (p.season) return `${y}-${p.season}`;
  if (!p.month) return y;
  const mm = String(p.month).padStart(2, "0");
  return p.day ? `${y}-${mm}-${String(p.day).padStart(2, "0")}` : `${y}-${mm}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTH_NAMES: readonly string[] = MONTHS;

/** "June 14, 2019", "June 2019", "spring 2019", "2019". */
export function looseWords(s: string | undefined | null): string {
  const p = parseLoose(s);
  if (!p) return "";
  if (p.season) return `${p.season} ${p.year}`;
  if (!p.month) return String(p.year);
  return p.day ? `${MONTHS[p.month - 1]} ${p.day}, ${p.year}` : `${MONTHS[p.month - 1]} ${p.year}`;
}

/** The month a season stands at, for ordering only (spring in March to May, and so on). */
const SEASON_MONTH: Record<Season, number> = { winter: 1, spring: 4, summer: 7, fall: 10 };

/** A number that orders loose dates: a year alone comes first in its year, a season by its middle month. */
export function looseKey(s: string | undefined | null): number | null {
  const p = parseLoose(s);
  if (!p) return null;
  const month = p.month ?? (p.season ? SEASON_MONTH[p.season] : 0);
  return p.year * 10000 + month * 100 + (p.day ?? 0);
}

/* ---------------- the old story's lines ---------------- */

/** The prefixes the first stage's three prompts wrote into `howWeMet` before the love story. */
export const OLD_LINES = {
  where: "Where we met:",
  hour: "The hour we first talked:",
  hands: "What my hands made for you:",
} as const;

function oldLine(text: string, prefix: string): { value: string; at: number } | null {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.startsWith(prefix));
  return at >= 0 ? { value: lines[at].slice(prefix.length).trim(), at } : null;
}

/**
 * The couple's story with the old "where" and "hour" lines lifted into their
 * own fields, when those fields are empty. Never loses a word: a line whose
 * field is already filled stays in the text. Pure; returns new objects.
 */
export function liftOld(couple: Pick<Plan["couple"], "howWeMet" | "love">): { howWeMet?: string; love?: LoveStory } {
  const love: LoveStory = { ...(couple.love ?? {}) };
  let text = couple.howWeMet ?? "";
  const take = (prefix: string, has: boolean): string | null => {
    const found = oldLine(text, prefix);
    if (!found || has) return null;
    const lines = text.split("\n");
    lines.splice(found.at, 1);
    text = lines.join("\n").trim();
    return found.value;
  };
  const where = take(OLD_LINES.where, !!love.metPlace);
  if (where) love.metPlace = where.slice(0, LOVE_LIMITS.line);
  const hour = take(OLD_LINES.hour, !!love.hour);
  if (hour) love.hour = hour.slice(0, LOVE_LIMITS.line);
  const out: { howWeMet?: string; love?: LoveStory } = {};
  if (text) out.howWeMet = text;
  if (Object.keys(love).length) out.love = love;
  return out;
}

/** What a page shows of the love story: the lift as it would be, nothing changed. */
export function readLove(plan: Pick<Plan, "couple">): { love: LoveStory; story: string } {
  const lifted = liftOld(plan.couple);
  return { love: lifted.love ?? {}, story: lifted.howWeMet ?? "" };
}

/* ---------------- the steps ---------------- */

const softText = (max: number) => z.string().overwrite(stripHidden).trim().max(max);
const loose = z.string().refine((s) => parseLoose(s) !== null, "a loose date");
const ymdReal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const p = parseLoose(s);
  return !!p?.day;
}, "a real day");
const zone = z
  .string()
  .max(LOVE_LIMITS.zone)
  .regex(/^(UTC|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,3})$/);

export const birthIn = z.object({
  date: ymdReal,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  about: z.enum(["morning", "afternoon", "evening", "night", "unknown"]).optional(),
  chosen: z.boolean().optional(),
  zone,
  place: softText(LOVE_LIMITS.place).optional(),
});

const sl = <N extends string, S extends z.ZodRawShape>(name: N, shape: S) => z.object({ step: z.literal(name), ...shape });

/** The love story's steps, joined into stepSchema in steps.ts. Partners only. */
export const LOVE_STEPS = [
  /** any part of the story either partner may write; `hands` is always the sender's own; `story` is "our story in our own words" */
  sl("love.set", {
    metPlace: softText(LOVE_LIMITS.line).nullable().optional(),
    metOn: loose.nullable().optional(),
    hour: softText(LOVE_LIMITS.line).nullable().optional(),
    hands: softText(LOVE_LIMITS.line).nullable().optional(),
    daysFrom: loose.nullable().optional(),
    daysTo: loose.nullable().optional(),
    daysWords: softText(LOVE_LIMITS.words).nullable().optional(),
    story: softText(1200).nullable().optional(),
  }),
  /** a partner's own birth details, or null to remove them. `seat` must be the sender's own. */
  sl("love.birth", { seat: z.enum(["a", "b"]), birth: birthIn.nullable() }),
  /**
   * lane 6b: the written reading. `yes` gives or takes back the sender's own
   * yes (taking it back removes the kept reading too); a yes carries `mark`,
   * the mark of the exact message the sender was shown, and covers only that
   * message. `remove` removes the kept reading. Writing one is the server's
   * /reading route, never a step.
   */
  sl("love.reading", { yes: z.boolean().optional(), mark: z.string().regex(/^[0-9a-f]{64}$/).optional(), remove: z.literal(true).optional() }),
] as const;

export type LoveSetStep = z.infer<(typeof LOVE_STEPS)[0]>;
export type LoveBirthStep = z.infer<(typeof LOVE_STEPS)[1]>;
export type LoveReadingStep = z.infer<(typeof LOVE_STEPS)[2]>;
export type LoveStep = LoveSetStep | LoveBirthStep | LoveReadingStep;

/** Why a love step was refused, in the reducer's own codes. */
export class LoveRefusal extends Error {
  constructor(public code: "not-allowed" | "bad", detail: string) {
    super(detail);
  }
}

function setOrClear<K extends keyof LoveStory>(love: LoveStory, key: K, v: string | null | undefined) {
  if (v === undefined) return;
  const t = v?.trim();
  if (t) (love as Record<string, unknown>)[key] = t;
  else delete love[key];
}

/**
 * Apply one love step to a copy of the couple. `me` is the sender's seat;
 * `today` is the step's own date (YYYY-MM-DD), so a birth date cannot be in
 * the future. Mutates and returns `couple`.
 */
export function applyLove(couple: Plan["couple"], step: LoveStep, me: Seat, today: string): Plan["couple"] {
  if (step.step === "love.set") {
    const lifted = liftOld(couple);
    const love: LoveStory = lifted.love ?? {};
    let text = lifted.howWeMet;
    setOrClear(love, "metPlace", step.metPlace);
    setOrClear(love, "metOn", step.metOn);
    setOrClear(love, "hour", step.hour);
    setOrClear(love, "daysFrom", step.daysFrom);
    setOrClear(love, "daysTo", step.daysTo);
    setOrClear(love, "daysWords", step.daysWords);
    if (step.hands !== undefined) {
      // each writes their own, never the other's
      const hands = { ...(love.hands ?? {}) };
      const t = step.hands?.trim();
      if (t) hands[me] = t;
      else delete hands[me];
      if (Object.keys(hands).length) love.hands = hands;
      else delete love.hands;
    }
    if (step.story !== undefined) text = step.story?.trim() || undefined;
    if (text) couple.howWeMet = text;
    else delete couple.howWeMet;
    if (Object.keys(love).length) couple.love = love;
    else delete couple.love;
    return couple;
  }
  if (step.step === "love.reading") {
    if (step.yes === undefined && !step.remove) throw new LoveRefusal("bad", "nothing to do");
    const love: LoveStory = { ...(couple.love ?? {}) };
    if (step.yes !== undefined) {
      const yes = { ...(love.readingYes ?? {}) };
      if (step.yes) {
        if (!step.mark) throw new LoveRefusal("bad", "a yes names the message it covers");
        yes[me] = { on: today, mark: step.mark, seen: wordsKey(couple) };
      }
      else {
        delete yes[me];
        // a reading was written with this yes: it goes with it
        delete love.reading;
      }
      if (Object.keys(yes).length) love.readingYes = yes;
      else delete love.readingYes;
    }
    if (step.remove) delete love.reading;
    if (Object.keys(love).length) couple.love = love;
    else delete couple.love;
    return couple;
  }
  // love.birth: only one's own, set or removed
  if (step.seat !== me) throw new LoveRefusal("not-allowed", "only their own birth details");
  const love: LoveStory = { ...(couple.love ?? {}) };
  // a reading was written from the charts as they were: any change to a birth takes it away, for both,
  // and both yeses lapse, since what would be sent has changed
  delete love.reading;
  delete love.readingYes;
  const births = { ...(love.birth ?? {}) };
  if (step.birth) {
    const b = step.birth;
    if (b.date > today) throw new LoveRefusal("bad", "a birth date in the future");
    if (!zoneWorks(b.zone)) throw new LoveRefusal("bad", "a time zone");
    const kept: Birth = { date: b.date, zone: b.zone };
    if (b.time) kept.time = b.time;
    if (!b.time && b.about) kept.about = b.about;
    if (b.time && b.chosen) kept.chosen = true;
    if (b.place?.trim()) kept.place = b.place.trim();
    births[me] = kept;
  } else {
    delete births[me];
  }
  if (Object.keys(births).length) love.birth = births;
  else delete love.birth;
  if (Object.keys(love).length) couple.love = love;
  else delete couple.love;
  return couple;
}

/* ---------------- lane 6b: the written reading ---------------- */

/**
 * Who has said yes to a reading of the message marked `mark`, and whether that
 * is everyone it needs: both partners, or the one designing alone. A yes
 * given for other words (`stale`) does not count.
 */
export function readingYeses(
  love: LoveStory | undefined,
  solo: boolean,
  mark?: string,
  words?: string,
): { a: boolean; b: boolean; enough: boolean; stale: { a: boolean; b: boolean }; otherPhone: { a: boolean; b: boolean } } {
  const ok = (y: { mark: string } | undefined) => !!y && (mark === undefined || y.mark === mark);
  const ya = love?.readingYes?.a, yb = love?.readingYes?.b;
  const a = ok(ya), b = ok(yb);
  // a yes that does not match although the words it was given for are still the words: another phone, other charts
  const other = (y: { seen?: string } | undefined, matched: boolean) => !!y && !matched && words !== undefined && y.seen === words;
  return { a, b, enough: solo ? a : a && b, stale: { a: !!ya && !a, b: !!yb && !b }, otherPhone: { a: other(ya, a), b: other(yb, b) } };
}

/**
 * A key of everything a reading's words are made of except the charts: the
 * names, the story and the births. Kept with each yes, so a yes whose mark no
 * longer matches can be told apart: the words changed, or (when this key is
 * the same) two phones worked the charts out differently. Not a security
 * mark (that is `messageMark`); only for saying which of the two happened.
 */
export function wordsKey(couple: Plan["couple"]): string {
  const { reading: _r, readingYes: _y, readingAsks: _a, ...love } = couple.love ?? {};
  const seat = (s: Seat) => [couple.seats[s]?.word ?? "", couple.seats[s]?.name ?? ""];
  const text = JSON.stringify([seat("a"), seat("b"), couple.howWeMet ?? "", love]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}

/** Count one reading asked for, before it is written. Mutates and returns `couple`. */
export function countAsk(couple: Plan["couple"], today: string): Plan["couple"] {
  const love: LoveStory = { ...(couple.love ?? {}) };
  const was = love.readingAsks;
  love.readingAsks = { ever: (was?.ever ?? 0) + 1, day: today, today: was?.day === today ? was.today + 1 : 1 };
  couple.love = love;
  return couple;
}

/** Asks so far today and ever. */
export function asksOf(love: LoveStory | undefined, today: string): { ever: number; today: number } {
  const a = love?.readingAsks;
  return { ever: a?.ever ?? 0, today: a && a.day === today ? a.today : 0 };
}

/** Keep a reading the server has written and checked. Mutates and returns `couple`. */
export function keepReading(couple: Plan["couple"], reading: KeptReading): Plan["couple"] {
  couple.love = { ...(couple.love ?? {}), reading };
  return couple;
}

function zoneWorks(z: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

/* ---------------- the timeline ---------------- */

export interface TimelineEntry {
  key: string;
  /** the loose date in words, or "" when undated */
  when: string;
  title: string;
  text?: string;
}

/**
 * The love story in date order, undated things after. The day both knew is read
 * from Finding the place (`place.knewOn`), never kept twice. `call` names a
 * partner the way the page does; `me` is who is reading.
 */
export function timeline(plan: Pick<Plan, "couple" | "land">, me: Seat, call: (seat: Seat) => string): TimelineEntry[] {
  const { love } = readLove(plan);
  const dated: (TimelineEntry & { sort: number; order: number })[] = [];
  const undated: TimelineEntry[] = [];
  const put = (e: TimelineEntry, date: string | undefined, order: number, when?: string) => {
    const k = looseKey(date);
    if (k === null) undated.push(e);
    else dated.push({ ...e, when: when ?? looseWords(date), sort: k, order });
  };
  if (love.metPlace || love.metOn) put({ key: "met", when: "", title: love.metPlace ? LOVE.line.metAt(love.metPlace) : LOVE.line.met }, love.metOn, 0);
  // the hour belongs with the meeting
  if (love.hour) put({ key: "hour", when: "", title: LOVE.line.hour, text: love.hour }, love.metOn, 1);
  if (love.daysFrom || love.daysTo || love.daysWords) {
    const span = love.daysFrom && love.daysTo && love.daysFrom !== love.daysTo ? `${looseWords(love.daysFrom)} to ${looseWords(love.daysTo)}` : undefined;
    put({ key: "days", when: "", title: LOVE.line.days, ...(love.daysWords ? { text: love.daysWords } : {}) }, love.daysFrom ?? love.daysTo, 2, span);
  }
  // what the hands made carries no date of its own
  for (const seat of ["a", "b"] as Seat[]) {
    const h = love.hands?.[seat];
    if (h) put({ key: `hands-${seat}`, when: "", title: seat === me ? LOVE.line.handsMine : LOVE.line.hands(call(seat)), text: h }, undefined, 3);
  }
  for (const p of plan.land.places ?? []) {
    if (p.knewOn) put({ key: `knew-${p.id}`, when: "", title: LOVE.line.knew(p.name) }, p.knewOn, 4);
  }
  dated.sort((a, b) => a.sort - b.sort || a.order - b.order);
  return [...dated.map(({ sort: _s, order: _o, ...e }) => e), ...undated];
}

/** The places where the couple marked the day they both knew, kept in Finding the place. */
export function knewDays(plan: Pick<Plan, "land">): { id: string; name: string; on: string }[] {
  return (plan.land.places ?? []).filter((p) => p.knewOn).map((p) => ({ id: p.id, name: p.name, on: p.knewOn! }));
}

/**
 * The whole telling as one text, for the couple's own keepsake: the old free
 * text with what was lifted out of it put back as lines, so the keepsake book
 * reads as it did before the love story. Birth details are never part of it.
 */
export function loveTelling(plan: Pick<Plan, "couple">): string {
  const { love, story } = readLove(plan);
  const lines: string[] = [];
  if (love.metPlace) lines.push(`${OLD_LINES.where} ${love.metPlace}${love.metOn ? `, ${looseWords(love.metOn)}` : ""}`);
  else if (love.metOn) lines.push(`We met ${looseWords(love.metOn)}.`);
  if (love.hour) lines.push(`${OLD_LINES.hour} ${love.hour}`);
  if (love.daysWords) lines.push(`Our first days together: ${love.daysWords}`);
  if (story) lines.push(story);
  return lines.join("\n").trim();
}

export const SEASON_LIST = SEASONS;

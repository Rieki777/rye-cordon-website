/*
 * "Today": one thing to consider today, to move a design along. Pure: no
 * clock, no network, no storage. The screen hands in the land's own date
 * (`landToday(view.clock)`) and the view, and gets back a short ordered list
 * of nudges. The card shows the first; "Another" walks the list.
 *
 * The order follows how a design really grows:
 *   0. the rest day, on that day of the week, and the rite's own urgent things
 *      while a day is near (the eve, the print pack, households to visit, the
 *      words not yet written);
 *   1. the land first: where it is, its true shape, a picture, water;
 *   2. the rite's next stage not yet touched, while a wedding is still ahead;
 *   3. the scale of permanence ("Design in this order");
 *   4. the food forest: the gaps "How whole is it?" finds, and quiet notes;
 *   5. people: an elder's thought, a note waiting, someone to ask, offers;
 *   6. the season: a plant ready for the ground, a holiday within two weeks,
 *      something ripe;
 *   7. the long things: the family grove, kin, who the land is for;
 *   8. gentle things, which every design has at the end: walk the land, a
 *      line in the journal, sit in the grove, look fifty years ahead.
 * Within the tiers whose order does not matter (4 to 8) the nudges turn by a
 * seed made from the design and the land's date, so the same day always gives
 * the same first nudge and the next day may give another. The list is tier 0
 * whole, then the first of each later tier in order, then the rest: so the
 * first nudge is always the most foundational, and "Another" brings a
 * different kind of thing each time.
 *
 * Only partners have a Today: everyone else gets an empty list.
 */

import { designOrder, wholeness } from "./wholeness";
import { landNotes } from "./land";
import { plantById } from "./plants";
import { groveOf } from "./grove";
import { stagesFor, type StageId } from "./stages";
import { designingAlone, who } from "./terms";
import { daysBetween, nextHoliday, seasonOn, awayWords, type DayAt } from "./year";
import { NUDGE, REST, livingGo } from "./todayCopy";
import { VISITING_WEEKS } from "./dayWords";
import { ROLE_KIND, type Climate, type Season, type View } from "./types";
import type { GaugeGo } from "./wholeness";

export type NudgeKind =
  | "rest"
  | "eve" | "print" | "visit" | "words"
  | "place" | "shape" | "picture" | "water"
  | "rite"
  | "order"
  | "gauge" | "quiet-note"
  | "elder" | "note" | "ask-eyes" | "offer" | "talk-first" | "nobody"
  | "ground" | "holiday" | "ripe"
  | "grove-none" | "kin" | "for-whom"
  | "walk" | "journal" | "grove" | "years";

/** Where a nudge leads: a stage and, when useful, a thing on it or a panel of it. */
export interface NudgeGo {
  stage: StageId;
  /** an item (opened on the design, or its page on Living on it) */
  id?: string;
  /** a tab of the design stage */
  panel?: "land" | "grow";
  /** a palette group and layer of the design, as "How whole is it?" opens them */
  gauge?: GaugeGo;
  /** a part of the stage's own page to bring into view (an element's id), when the nudge points at a section */
  anchor?: string;
}

export interface Nudge {
  /** stable within a day, for the screen's keys */
  id: string;
  kind: NudgeKind;
  /** the one-line invitation */
  text: string;
  /** why, in one line */
  why: string;
  /** the button's words */
  label: string;
  go: NudgeGo;
}

export type TodayView = Pick<View, "role" | "seat" | "plan" | "circle" | "day" | "after"> & Partial<Pick<View, "clock">>;

/** How many nudges the card can walk through in one day. */
export const TODAY_MAX = 8;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const firstSentence = (s: string) => (/^(.*?[.!?])(\s|$)/.exec(s.trim())?.[1] ?? s.trim());
const afterFirst = (s: string) => s.trim().slice(firstSentence(s).length).trim();
const SEASON_WORD: Record<Season, string> = { spring: "spring", summer: "summer", autumn: "fall", winter: "winter" };

/** The day of the week of a YYYY-MM-DD, 0 for Sunday. */
export function weekdayOf(ymd: string): number {
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isNaN(t) ? -1 : new Date(t).getUTCDay();
}

/** Is today the design's rest day? Counted on the land's date, which the caller already worked out. */
export const isRestDay = (restDay: number | undefined, today: string) => typeof restDay === "number" && restDay >= 0 && restDay <= 6 && weekdayOf(today) === restDay;

/**
 * The seasons that suit putting a young plant into the ground, by climate.
 * A rule of thumb: in a cold land, spring; in a temperate one, spring and
 * fall; where the rain comes in the cool months, fall and winter; in the
 * tropics, any season (the rains are the true guide there).
 */
export const PLANTING_SEASONS: Record<Climate, Season[]> = {
  cold: ["spring"],
  temperate: ["spring", "autumn"],
  mediterranean: ["autumn", "winter"],
  subtropical: ["autumn", "winter", "spring"],
  tropical: ["spring", "summer", "autumn", "winter"],
  arid: ["autumn", "winter"],
};

/** A small, steady number from a string (FNV-1a), so a day's order is the same every time it is asked. */
export function seedOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const turn = <T>(list: T[], seed: number): T[] => (list.length < 2 ? list : [...list.slice(seed % list.length), ...list.slice(0, seed % list.length)]);

/** The rite's stages, in the order a wedding walks them, and whether each has been begun. */
function riteNext(v: TodayView, land: boolean): Nudge | null {
  const p = v.plan;
  const seat = v.seat ?? "a";
  const has = new Set(stagesFor("partner", p.kind, !!p.plantingDay, designingAlone(p), !!p.couple.together).map((s) => s.id));
  const steps: { stage: StageId; begun: boolean; words: { text: string; why: string; go: string } }[] = [
    { stage: "story", begun: !!(p.couple.howWeMet?.trim() || p.couple.love || p.couple.seats[seat].ownWords?.trim()), words: NUDGE.story },
    { stage: "design", begun: p.items.length > 0, words: NUDGE.design },
    { stage: "day", begun: !!v.day.date, words: NUDGE.dayDate },
    { stage: "visiting", begun: v.circle.households.length > 0, words: NUDGE.visiting },
    { stage: "festivities", begun: v.circle.gatherings.length > 0 || v.circle.songs.length > 0, words: NUDGE.festivities },
    { stage: "words", begun: Object.values(p.couple.seats[seat].vows ?? {}).some((t) => !!t?.trim()), words: NUDGE.words },
  ];
  for (const s of steps) {
    if (s.begun || !has.has(s.stage)) continue;
    // a land design's planting day has no story and no words; its design is the land tier's work
    if (land && (s.stage === "design" || s.stage === "story" || s.stage === "words")) continue;
    return { id: `rite:${s.stage}`, kind: "rite", text: s.words.text, why: s.words.why, label: s.words.go, go: { stage: s.stage } };
  }
  return null;
}

/**
 * The nudges for today, in order, at most TODAY_MAX. `today` is the land's
 * own date, YYYY-MM-DD. Nobody but a partner is given any.
 */
export function todayNudges(v: TodayView, today: string): Nudge[] {
  if (v.role !== "partner") return [];
  const plan = v.plan;
  const land = plan.kind === "land";
  const alone = designingAlone(plan);
  const seat = v.seat ?? "a";
  const stages = new Set(stagesFor("partner", plan.kind, !!plan.plantingDay, alone, !!plan.couple.together).map((s) => s.id));
  const living = stages.has("living");
  const lon: DayAt = v.clock ?? plan.land.facts?.lon;
  const seed = seedOf(`${plan.id}|${today}`);
  const lgo = livingGo(land);
  const tiers: { rotate: boolean; list: Nudge[] }[] = Array.from({ length: 9 }, (_, i) => ({ rotate: i >= 4, list: [] }));
  const add = (tier: number, n: Nudge) => tiers[tier].list.push(n);

  /* ---- 0: the rest day, and a day that is near ---- */
  if (isRestDay(plan.settings.restDay, today)) {
    add(0, { id: "rest", kind: "rest", text: REST.today, why: alone ? REST.whyOne : REST.whyTwo, label: alone ? REST.callOne : REST.call, go: { stage: living ? "living" : "design" } });
  }
  const hasDay = !land || !!plan.plantingDay;
  const days = hasDay && v.day.date ? daysBetween(today, v.day.date) : null;
  const ahead = hasDay && v.day.phase !== "done" && (days === null || days >= 0);
  if (ahead && days !== null) {
    if (days <= 1 && stages.has("eve")) add(0, { id: "eve", kind: "eve", ...said(NUDGE.eve), go: { stage: "eve" } });
    if (days <= 14 && stages.has("print")) add(0, { id: "print", kind: "print", ...said(NUDGE.print), go: { stage: "print" } });
    if (days <= VISITING_WEEKS * 7 && stages.has("visiting") && v.circle.households.some((h) => !h.openedAt)) add(0, { id: "visit", kind: "visit", ...said(NUDGE.visit), go: { stage: "visiting" } });
    if (days <= VISITING_WEEKS * 7 && stages.has("words") && !Object.values(plan.couple.seats[seat].vows ?? {}).some((t) => !!t?.trim())) add(0, { id: "words", kind: "words", ...said(NUDGE.words), go: { stage: "words" } });
  }

  /* ---- 1: the land first ---- */
  const L = plan.land;
  const real = L.mode === "have" || L.mode === "borrowed";
  if (!L.facts) add(1, { id: "place", kind: "place", ...said(real ? NUDGE.place : NUDGE.dreamPlace), go: { stage: "place" } });
  if (real && L.boundarySoft) add(1, { id: "shape", kind: "shape", ...said(NUDGE.shape), go: { stage: "design", panel: "land" } });
  if (real && !L.image) add(1, { id: "picture", kind: "picture", ...said(NUDGE.picture), go: { stage: "design", panel: "land" } });
  const gauges = wholeness(plan);
  const water = gauges.find((g) => g.id === "water");
  if (water && water.value === 0) add(1, { id: "water", kind: "water", ...said(NUDGE.water), go: { stage: "design", gauge: water.go ?? { label: "Open water", group: "water" } } });

  /* ---- 2: the rite's next stage, while its day is ahead ---- */
  if (ahead) {
    const r = riteNext(v, land);
    if (r) add(2, r);
  }

  /* ---- 3: design in this order ---- */
  const next = designOrder(plan).find((s) => !s.done && s.id !== "climate" && s.id !== "water");
  if (next) add(3, { id: `order:${next.id}`, kind: "order", text: NUDGE.order(next.title).text, why: next.why, label: next.button, go: { stage: "design", gauge: { label: next.button, group: next.group } } });

  /* ---- 4: the food forest's layers and the gaps ---- */
  for (const g of gauges) {
    if (g.whole || !g.go || g.id === "water") continue;
    add(4, { id: `gauge:${g.id}`, kind: "gauge", text: firstSentence(g.next), why: NUDGE.gauge(g.title).why, label: g.go.label, go: { stage: "design", gauge: g.go } });
  }
  const quiet = landNotes(plan).filter((n) => n.tone === "care").slice(0, 2);
  for (const n of quiet) {
    add(4, { id: `note:${n.id}`, kind: "quiet-note", text: firstSentence(n.text), why: afterFirst(n.text) || NUDGE.quietNote.why, label: "Open the design", go: { stage: "design", ...(n.itemId ? { id: n.itemId } : { panel: "grow" as const }) } });
  }

  /* ---- 5: people ---- */
  if (stages.has("elders") && plan.elders.suggestions.some((s) => !s.decided)) add(5, { id: "elder", kind: "elder", ...said(NUDGE.elder), go: { stage: "elders" } });
  const waiting = plan.notes.find((n) => {
    if (n.agreedAt) return false;
    const last = n.replies.length ? n.replies[n.replies.length - 1].by : n.by;
    return last !== seat;
  });
  if (waiting && !alone) {
    const from = who(plan, waiting.replies.length ? waiting.replies[waiting.replies.length - 1].by : waiting.by);
    add(5, { id: `talk:${waiting.id}`, kind: "note", ...said(NUDGE.note(from.name ?? (land ? "Your co-designer" : cap(from.call)))), go: { stage: "design", panel: "grow" } });
  }
  if (stages.has("elders") && !plan.elders.suggestions.length && !plan.elders.blessedAt && plan.items.length >= 5) add(5, { id: "ask-eyes", kind: "ask-eyes", ...said(NUDGE.askEyes), go: { stage: "elders" } });
  if (stages.has("circle")) {
    const offer = v.circle.offers.find((o) => !o.placedItemId && !o.declinedAt);
    if (offer) add(5, { id: `offer:${offer.id}`, kind: "offer", ...said(NUDGE.offer), go: { stage: "circle" } });
    const pend = v.circle.claims.find((c) => c.pending);
    if (pend) add(5, { id: `pending:${pend.id}`, kind: "talk-first", ...said(NUDGE.talkFirst), go: { stage: "circle" } });
    if (ahead) {
      const claimed = new Set(v.circle.claims.map((c) => c.itemId));
      const open = plan.items.find((i) => i.gift.open && !claimed.has(i.id) && ROLE_KIND[i.role] !== "gift" && i.when === "day" && i.label.trim());
      if (open) add(5, { id: `nobody:${open.id}`, kind: "nobody", ...said(NUDGE.nobody(open.label.trim())), go: { stage: "circle", id: open.id } });
    }
  }

  /* ---- 6: the season ---- */
  const season = seasonOn(today, L.hemisphere, lon);
  if (PLANTING_SEASONS[L.climate].includes(season)) {
    const ready = plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.growing === "ready") ?? plan.items.find((i) => ROLE_KIND[i.role] === "plant" && i.growing === "pot");
    if (ready) add(6, { id: `ground:${ready.id}`, kind: "ground", ...said(NUDGE.ground(cap(ready.label.trim() || "A young plant"), SEASON_WORD[season])), go: { stage: "design", id: ready.id } });
  }
  const hol = nextHoliday(today, L.hemisphere, lon);
  if (hol.daysAway <= 14) add(6, { id: `holiday:${hol.holiday.id}`, kind: "holiday", ...said(NUDGE.holiday(hol.holiday.name, awayWords(hol.daysAway))), ...(living ? {} : { label: "Open the design" }), go: { stage: living ? "living" : "design" } });
  if (living) {
    const planted = new Set(v.day.planted);
    const ripe = plan.items.find((i) => ROLE_KIND[i.role] === "plant" && (i.growing === "ground" || planted.has(i.id)) && !!plantById(i.plantId)?.harvest.includes(season));
    if (ripe) add(6, { id: `ripe:${ripe.id}`, kind: "ripe", ...said(NUDGE.ripe(cap(ripe.label.trim() || "Something"))), go: { stage: "living", id: ripe.id } });
  }

  /* ---- 7: the long things ---- */
  const grove = groveOf(plan);
  if (!grove && plan.items.length > 0) add(7, { id: "grove-none", kind: "grove-none", ...said(NUDGE.groveNone), go: { stage: "design" } });
  if (living && !(v.after.kin ?? []).length) add(7, { id: "kin", kind: "kin", text: NUDGE.kin.text, why: NUDGE.kin.why, label: lgo, go: { stage: "living", anchor: "kin-title" } });
  if (living && !plan.settings.forWhom?.trim()) add(7, { id: "for-whom", kind: "for-whom", text: NUDGE.forWhom.text, why: NUDGE.forWhom.why, label: lgo, go: { stage: "living", anchor: "forwhom" } });

  /* ---- 8: gentle things ---- */
  if (plan.items.length > 0) add(8, { id: "walk", kind: "walk", ...said(NUDGE.walk), go: { stage: "design", panel: "land" } });
  if (living) add(8, { id: "journal", kind: "journal", text: NUDGE.journal.text, why: NUDGE.journal.why, label: lgo, go: { stage: "living", anchor: "live-journal" } });
  if (grove && living) add(8, { id: "grove", kind: "grove", ...said(NUDGE.grove), go: { stage: "living", id: grove.id } });
  if (living && plan.items.length > 0) add(8, { id: "years", kind: "years", text: NUDGE.years.text, why: NUDGE.years.why, label: lgo, go: { stage: "living", anchor: "live-years" } });

  // only stages this person has, and each nudge once
  const seen = new Set<string>();
  const ordered = tiers.map((t, i) => (t.rotate ? turn(t.list, seedOf(`${seed}:${i}`)) : t.list).filter((n) => stages.has(n.go.stage) && !seen.has(n.id) && !!seen.add(n.id)));
  // the first of each tier, in the order a design grows, so "Another" brings a different kind of thing each time; then the rest
  // (the rest day and a near day's own things all come first, as they are)
  const [now, ...others] = ordered;
  const heads = others.filter((l) => l.length).map((l) => l[0]);
  const rest = others.flatMap((l) => l.slice(1));
  return [...now, ...heads, ...rest].slice(0, TODAY_MAX);
}

function said(w: { text: string; why: string; go: string }): Pick<Nudge, "text" | "why" | "label"> {
  return { text: w.text, why: w.why, label: w.go };
}

/** The first nudge for today, or null. */
export const todayNudge = (v: TodayView, today: string): Nudge | null => todayNudges(v, today)[0] ?? null;

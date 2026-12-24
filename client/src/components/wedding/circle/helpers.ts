/*
 * Small pure helpers for the visiting, the invitation and the circle: how
 * gifts are grouped, how "what is left" is worded, the pollination sentence,
 * a "where to find it" note turned into text and safe links, and dates in
 * plain American English. Nothing here touches the page, so tests can call
 * every function directly.
 */

import { itemName } from "@shared/wedding/geometry";
import { compassVector, landCenter, leftToClaim, type ClaimLike } from "@shared/wedding/land";
import { plantById } from "@shared/wedding/plants";
import { onePerPerson } from "@shared/wedding/claimants";
import { LATER_NAME, isCare, laterRounds, roundGatheringTitle, roundName, type DayWords, type RoundClock } from "@shared/wedding/dayWords";
import { isOtherDay, type MyThing } from "@shared/wedding/whereGo";
import { ROLE_KIND, type ClaimView, type Day, type Gathering, type Household, type Item, type PlantSize, type Plan } from "@shared/wedding/types";

import { cap as capFirst } from "../kit/cap";

/** A first letter capital, for the start of a sentence. */
export { cap } from "../kit/cap";

/** Set by the invitation's "Something else" so the circle opens at the place to offer. */
export const OFFER_FLAG = "wr-circle-offer";

/* ---------------- grouping ---------------- */

export type GroupId = "day" | "small" | "hands" | "made" | "land" | "care" | "later";

export interface GiftGroup {
  id: GroupId;
  title: string;
  items: Item[];
}

export const GROUP_TITLES: Record<GroupId, string> = {
  day: "Trees and plants for the wedding day",
  small: "Small gifts at the foot of a tree",
  hands: "Helping hands",
  made: "The feast, music and things made by hand",
  land: "Tools, materials, places and animal homes",
  care: "Gifts of care for after a birth",
  later: "Plantings for later seasons",
};

const ORDER: GroupId[] = ["day", "small", "hands", "made", "land", "care", "later"];

/** Which group a gift belongs to. */
export function groupOf(item: Item): GroupId {
  if (isCare(item)) return "care";
  if (item.companionOf) return "small";
  if (item.role === "work") return "hands";
  if (item.role === "feast" || item.role === "music" || item.role === "craft") return "made";
  if (ROLE_KIND[item.role] === "plant") return item.when === "later" ? "later" : "day";
  return "land";
}

/** Items sorted into their groups, whatever their state. Groups with nothing in them are left out. */
export function groupItems(items: Item[]): GiftGroup[] {
  return ORDER.map((id) => ({ id, title: GROUP_TITLES[id], items: items.filter((i) => groupOf(i) === id) })).filter((g) => g.items.length > 0);
}

/** Only items the couple opened are gifts. */
export function giftGroups(items: Item[]): GiftGroup[] {
  return groupItems(items.filter((i) => i.gift.open));
}

/** A list of gifts on screen: one gift group, or one later planting round of its own. */
export interface GiftList {
  key: string;
  /** the heading over the list. A later round's own name sits under the group's heading. Empty for a lone unnamed round. */
  title: string;
  /** the group's heading, set on the first later round only: "Plantings for later seasons" */
  heading?: string;
  /** the whole name of the list in one piece, for a drop-down or a screen reader */
  label: string;
  items: Item[];
  /** set on a later planting round: its name */
  round?: string;
}

/**
 * The gift lists a screen draws, worded for this design. The same groups as
 * groupItems, except that the plants for later seasons are split by round,
 * each round its own list that can be claimed. A lone unnamed round keeps the
 * group's old title. Pass the items to list (the open gifts, for a guest),
 * and `clock` (from roundClock) to have the rounds in the order they come.
 */
export function giftLists(items: Item[], w: Pick<DayWords, "groups">, clock?: RoundClock): GiftList[] {
  const out: GiftList[] = [];
  for (const g of groupItems(items)) {
    if (g.id !== "later") {
      out.push({ key: g.id, title: w.groups[g.id], label: w.groups[g.id], items: g.items });
      continue;
    }
    const rounds = laterRounds(g.items, clock);
    rounds.forEach((r, k) => {
      const lone = rounds.length === 1 && r.name === LATER_NAME;
      out.push({
        key: `later-${r.name}`,
        title: lone ? "" : r.name,
        ...(k === 0 ? { heading: w.groups.later } : {}),
        label: lone ? w.groups.later : `${w.groups.later}: ${r.name}`,
        items: r.items,
        round: r.name,
      });
    });
  }
  return out;
}

/* ---------------- what is left ---------------- */

/** "41 of 60 still to come", "Still open", "Spoken for". */
export function leftWords(item: Item, claims: ClaimLike[]): string {
  const left = leftToClaim(item, claims);
  const hands = item.role === "work";
  if (item.qty <= 1) return left > 0 ? "Still open" : "Spoken for";
  const all = item.qty === 2 ? "Both" : `All ${item.qty}`;
  if (left === 0) return hands ? `${all} pairs of hands are spoken for` : `${all} are spoken for`;
  return hands ? `${left} of ${item.qty} pairs of hands still to come` : `${left} of ${item.qty} still to come`;
}

/** The same, from the couple's side: "19 of 60 coming". */
export function comingWords(item: Item, claims: ClaimLike[]): string {
  const left = leftToClaim(item, claims);
  const got = item.qty - left;
  if (item.qty <= 1) return got > 0 ? "Coming" : "Nobody yet";
  return got > 0 ? `${got} of ${item.qty} ${item.role === "work" ? "pairs of hands " : ""}coming` : "Nobody yet";
}

/** The size of a plant in the words a person carries it in. */
export const SIZE_WORDS: Record<PlantSize, string> = {
  "bare-root": "bare root",
  potted: "in a pot",
  seed: "as seed",
  cutting: "as a cutting",
};

/** "Pear, Conference, bare root". For things that are not plants, the label. */
export function bringWords(item: Item, kind?: Plan["kind"]): string {
  if (ROLE_KIND[item.role] !== "plant") return item.label;
  const parts = [itemName(item, kind)];
  if (item.variety) parts.push(item.variety);
  if (item.size) parts.push(SIZE_WORDS[item.size]);
  return parts.join(", ");
}

/** The pollination partner of an item, from either side of the pair. */
export function partnerItem(item: Item, items: Item[]): Item | undefined {
  if (item.partnerOf) return items.find((i) => i.id === item.partnerOf);
  return items.find((i) => i.partnerOf === item.id);
}

/** "Bring a different variety than the pear by the garden, so both can fruit." Null when the item has no partner. */
export function partnerSentence(item: Item, items: Item[]): string | null {
  const other = partnerItem(item, items);
  if (!other) return null;
  const note = other.variety ? ` That one is ${other.variety}.` : "";
  return `Bring a different variety than ${other.label}, so both can fruit.${note}`;
}

/** The plain care line for a plant, from the library. */
export function careLine(item: Item): string | null {
  const care = plantById(item.plantId)?.care ?? null;
  // the pairing line is already said under "Which"
  return care && /^Bring a different variety/.test(care) ? null : care;
}

/* ---------------- "where to find it" ---------------- */

export type FindPart = { text: string } | { text: string; href: string };

const ADDRESS = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
const TRAILING = /[.,;:!?)\]}]+$/;

/** Turns "https://x.org/y." into a safe address, or null when it is not a plain web address. */
export function safeHref(raw: string): string | null {
  const text = raw.replace(TRAILING, "");
  const withScheme = /^www\./i.test(text) ? `https://${text}` : text;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.href;
  } catch {
    return null;
  }
}

/**
 * The couple's note as pieces: plain text, and plain web addresses as links.
 * Only http and https addresses become links, and the text is never HTML.
 */
export function findItParts(note: string): FindPart[] {
  const out: FindPart[] = [];
  let last = 0;
  const re = new RegExp(ADDRESS.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(note))) {
    const start = m.index;
    const shown = m[0].replace(TRAILING, "");
    const href = safeHref(m[0]);
    if (!href) continue;
    if (start > last) out.push({ text: note.slice(last, start) });
    out.push({ text: shown, href });
    last = start + shown.length;
  }
  if (last < note.length) out.push({ text: note.slice(last) });
  return out.length ? out : [{ text: note }];
}

/** The note with its addresses left as they were typed, for tests and plain text. */
export const findItText = (note: string) => findItParts(note).map((p) => p.text).join("");

/* ---------------- dates ---------------- */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2027-03-13" as "Saturday, March 13, 2027". Without the year: "Saturday, March 13". Empty text for anything that is not a date. */
export function dateWords(ymd: string | undefined, opts: { year?: boolean } = {}): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  const wd = DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  const base = `${wd}, ${MONTHS[mo - 1]} ${d}`;
  return opts.year === false ? base : `${base}, ${y}`;
}

/** A gift's own date beside the day's: the year is said only when it is not the day's own year, so nobody comes a year early. */
export const dateBeside = (ymd: string | undefined, day: Pick<Day, "date">): string => dateWords(ymd, { year: ymd?.slice(0, 4) !== day.date?.slice(0, 4) });

/** "06:10" as "6:10 AM". */
export function timeWords(hm: string | undefined): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hm ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  const mm = m[2];
  if (h > 23 || Number(mm) > 59) return "";
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
}

/* ---------------- the couple's side ---------------- */

/** The first words of the work tasks the app itself writes ("dig the pond", "cut the fence trench"), and the plain tasks a person may type. */
const TASK_VERBS = new Set(["dig", "cut", "build", "plant", "carry", "clear", "mulch", "weed", "water", "lay", "raise", "haul", "mend", "paint", "cook", "spread", "move", "fix"]);

/**
 * A work item offered as hands. A task the app writes in lower case and that
 * starts with a plain verb reads as a task: "4 pairs of hands to dig the pond".
 * Anything else is a name, said as one: "6 pairs of hands for “Our first
 * shelter and table”", "a pair of hands for “Hands for weeding”". So no
 * label, the app's or one a person typed, is ever read as a plant ("4 of dig
 * the pond") or bent into a sentence it was not written for.
 */
export function handsFor(label: string, qty: number): string {
  const t = label.trim().replace(/[.\s]+$/, "");
  const hands = qty > 1 ? `${qty} pairs of hands` : "a pair of hands";
  const first = t.split(/\s+/)[0] ?? "";
  if (TASK_VERBS.has(first) && t.includes(" ")) return `${hands} to ${t}`;
  return `${hands} for “${t}”`;
}

type Held = Pick<ClaimView, "id" | "itemId" | "qty" | "pending" | "householdId" | "name" | "who">;

/** "Bringing the pear by the pond and 12 of the hazels", or "Not yet opened", or "Opened". */
export function householdStatus(h: Household, claims: Held[], items: Item[]): { words: string; tone: "quiet" | "open" | "bringing" } {
  const mine = claims.filter((c) => c.householdId === h.id);
  const done = mine.filter((c) => !c.pending);
  const waiting = mine.filter((c) => c.pending);
  const describe = (c: Held) => {
    const it = items.find((i) => i.id === c.itemId);
    const label = it?.label ?? "a gift";
    if (it?.role === "work") return handsFor(label, c.qty);
    return c.qty > 1 ? `${c.qty} of ${label}` : label;
  };
  if (done.length) {
    const list = done.map(describe);
    const text = list.length > 2 ? `${list.slice(0, 2).join(", ")} and ${list.length - 2} more` : list.join(" and ");
    return { words: `Bringing ${text}`, tone: "bringing" };
  }
  if (waiting.length) return { words: `Asked to bring ${waiting.map(describe).join(" and ")}, waiting for your answer`, tone: "bringing" };
  if (h.openedAt) return { words: "Opened their invitation", tone: "open" };
  return { words: "Not yet opened", tone: "quiet" };
}

/** The three numbers at the top of the visiting. */
export function visitingCounts(households: Household[], claims: Held[]) {
  const bringing = new Set(claims.filter((c) => c.householdId && !c.pending).map((c) => c.householdId));
  return {
    households: households.length,
    opened: households.filter((h) => !!h.openedAt).length,
    bringing: households.filter((h) => bringing.has(h.id)).length,
  };
}

/** "Ana brings 12, Theo brings 7". Waiting claims are left out. */
export function bringersLine(item: Item, claims: Held[]): string {
  const mine = claims.filter((c) => c.itemId === item.id && !c.pending);
  // lane TRUST: one person who brings two stretches is one line, with the counts summed
  return onePerPerson(mine)
    .map((p) => `${p.name ?? "Someone"} brings ${item.qty === 1 ? "it" : p.qty}`)
    .join(", ");
}

/** Which of the gifts have someone bringing them (not counting claims still waiting for an answer). */
export function isComing(item: Item, claims: Held[]): boolean {
  return claims.some((c) => c.itemId === item.id && !c.pending);
}

/* ---------------- the guest's map ---------------- */

export interface MapClaim {
  label?: string;
  full: boolean;
  mine?: boolean;
}

/**
 * What the map shows for each claimed gift: the bringer's name as the view
 * gives it, or "taken" when there is no name. A gift nobody holds is left out.
 */
export function claimedForMap(items: Item[], claims: ClaimView[]): Record<string, MapClaim> {
  const out: Record<string, MapClaim> = {};
  for (const it of items) {
    if (!it.gift.open) continue;
    const here = claims.filter((c) => c.itemId === it.id);
    if (!here.length) continue;
    const full = leftToClaim(it, claims) === 0;
    const mine = here.find((c) => c.mine);
    const named = mine ?? here.find((c) => c.name);
    const rest = here.length - 1;
    let label: string;
    if (mine) label = rest > 0 ? `${mine.name ?? "You"} +${rest}` : (mine.name ?? "You");
    else if (named?.name) label = rest > 0 ? `${named.name} +${rest}` : named.name;
    else label = full ? "taken" : "some taken";
    out[it.id] = { label, full, ...(mine ? { mine: true } : {}) };
  }
  return out;
}

/** Wording for one claim's stretch: "plants 13 to 24 of the birches along the north fence", or "a pair of hands to dig the pond". */
export function stretchWords(item: Item, share: { from: number; to: number } | undefined, qty: number): string {
  if (item.role === "work") return handsFor(item.label, qty);
  if (item.row && share) return `plants ${share.from} to ${share.to} of ${item.label}`;
  if (item.qty > 1) return `${qty} of ${item.label}`;
  return item.label;
}

/* ---------------- offers ---------------- */

/** Where a guest's offer stands, in words from the couple's side. */
export function offerState(o: { placedItemId?: string; declinedAt?: string }): "waiting" | "placed" | "declined" {
  return o.placedItemId ? "placed" : o.declinedAt ? "declined" : "waiting";
}

/* ---------------- later rounds: the day each is called for ---------------- */

/** What puts this design's later rounds in the order they come: its day, its half of the world and the planting days already called. */
export const roundClock = (view: { plan: Pick<Plan, "land">; day: Pick<Day, "date">; circle: { gatherings: Gathering[] } }): RoundClock => ({
  date: view.day.date,
  hemisphere: view.plan.land.hemisphere,
  gatherings: view.circle.gatherings,
});

/** A plant kept for a later round (the fence's second planting, a guild's helpers): it has no place in the first morning. */
export const laterPlanting = (item: Pick<Item, "when" | "round" | "role" | "gift">): boolean => item.when === "later" && !isCare(item) && !item.gift.date && ROLE_KIND[item.role] === "plant";

/**
 * Where a gift with no stake of its own is brought, for the person bringing
 * it: a day of work names its own day and never "bring it to the gate", and
 * a plant for a later round waits for that round.
 */
export function bringTo(item: Item, day: Pick<Day, "date">, w: Pick<DayWords, "guest" | "dawn" | "land">): string {
  if (laterPlanting(item)) return `This one waits for a later planting day (${roundName(item)}), so it is not for the first morning.`;
  const date = dateBeside(item.gift.date, day);
  if (isCare(item)) return date ? `This one is for ${date}.` : w.guest.tellWhen;
  if (item.role === "work") {
    if (isOtherDay(item, day)) return date ? `This one is done together on ${date}.` : w.guest.tellWhen;
    // a planting day has no gifts, only what people bring
    return w.land ? "Come to the gate. Your hands are what you bring." : "Come to the gate. Your hands are the gift.";
  }
  return `Bring it to the gate ${w.dawn}.`;
}

/** "A meal for the house" inside a sentence. A name in capitals keeps them. */
const lowerFirst = (s: string) => (s.length > 1 && s[1] === s[1].toLowerCase() ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * How one thing is named and told on "Where your things go". Care after a
 * birth and a day of work are not carried to a stake, so they take their
 * words from bringTo, which the gift's own page asks too: the two pages can
 * never name two different days for one gift.
 */
export function dayLine(t: Pick<MyThing, "item" | "title" | "walk">, day: Pick<Day, "date">, w: Pick<DayWords, "guest" | "dawn" | "land">): { title: string; walk: string } {
  const { item } = t;
  const care = isCare(item);
  const other = isOtherDay(item, day);
  if (!care && !other && (item.role !== "work" || item.at)) return { title: t.title, walk: t.walk };
  const date = care || other ? dateBeside(item.gift.date, day) : "";
  const label = lowerFirst(item.label.trim() || itemName(item));
  return {
    title: date ? `${date}: ${label}` : care ? capFirst(label) : `${w.land ? "Helping hands" : "A gift of hands"}: ${label}`,
    // a work party with no date yet also says that it comes before the day
    walk: other && !care && !date ? t.walk : bringTo(item, day, w),
  };
}

/** The calendar entry that calls this round's planting day, if the people of this design made one. */
export function roundGathering(gatherings: Gathering[], round: string): Gathering | undefined {
  const title = roundGatheringTitle(round);
  return gatherings.find((g) => g.title === title);
}

/** "Saturday, April 10, 2027, 6:00 AM" for a round's gathering, or "" when it has no date. */
export function roundWhen(g: Gathering | undefined): string {
  if (!g) return "";
  return [dateWords(g.date), timeWords(g.time)].filter(Boolean).join(", ");
}

/* ---------------- the couple's list: gifts by where they stand ---------------- */

export type PlaceId = "fence-n" | "fence-e" | "fence-s" | "fence-w" | "forest" | "orchard" | "garden" | "home" | "water" | "nospot";

export const PLACE_TITLES: Record<PlaceId, string> = {
  "fence-n": "The living fence, north side",
  "fence-e": "The living fence, east side",
  "fence-s": "The living fence, south side",
  "fence-w": "The living fence, west side",
  forest: "The forest",
  orchard: "The orchard and the berries",
  garden: "The garden",
  home: "Around the home",
  water: "Water, paths and other places",
  nospot: "No spot on the land: hands, tools, food and music",
};

const PLACE_ORDER: PlaceId[] = ["fence-n", "fence-e", "fence-s", "fence-w", "forest", "orchard", "garden", "home", "water", "nospot"];

const HOME_ROLES = new Set(["house", "building", "gazebo", "sleep-shelter", "bath", "hens", "goats", "hives"]);
const FOREST_ROLES = new Set(["great-tree", "family-tree", "child-tree", "layer-plant", "mound"]);

/** Which side of the land a point is on, as the four sides of the compass, seen from the middle of the land. */
function sideOf(plan: Plan, p: { x: number; y: number }): "n" | "e" | "s" | "w" {
  const c = landCenter(plan.land);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  let best: "n" | "e" | "s" | "w" = "n";
  let top = -Infinity;
  for (const [k, from] of [["n", "N"], ["e", "E"], ["s", "S"], ["w", "W"]] as const) {
    const v = compassVector(from, plan.land.upIs);
    const score = dx * v.x + dy * v.y;
    if (score > top) {
      top = score;
      best = k;
    }
  }
  return best;
}

/** Where on the land a gift stands, in the couple's own words for the land. */
export function placeOf(item: Item, plan: Plan, byId?: Map<string, Item>): PlaceId {
  const parent = item.companionOf ? (byId ?? new Map(plan.items.map((i) => [i.id, i]))).get(item.companionOf) : undefined;
  if (parent && parent.id !== item.id) return placeOf(parent, plan, byId);
  if (!item.at) return "nospot";
  if (item.role === "fence-tree" || item.role === "fence-shrub") {
    const mid = item.row ? { x: (item.at.x + item.row.x) / 2, y: (item.at.y + item.row.y) / 2 } : item.at;
    return `fence-${sideOf(plan, mid)}` as PlaceId;
  }
  if (ROLE_KIND[item.role] === "gift") return "nospot";
  if (HOME_ROLES.has(item.role)) return "home";
  if (item.role === "orchard" || item.role === "berry") return "orchard";
  if (item.role === "garden" || item.role === "groundcover" || item.role === "companion") return "garden";
  if (FOREST_ROLES.has(item.role)) return "forest";
  return "water";
}

export interface PlaceList {
  id: PlaceId;
  title: string;
  items: Item[];
  /** how many of its gifts have someone bringing them: a row of a fence is one gift, as in the count at the top of the page */
  coming: number;
}

/** The gifts sorted by where they stand. Places with nothing in them are left out. */
export function placeLists(items: Item[], plan: Plan, claims: Held[]): PlaceList[] {
  const byId = new Map(plan.items.map((i) => [i.id, i]));
  const out = new Map<PlaceId, Item[]>();
  for (const it of items) {
    const id = placeOf(it, plan, byId);
    out.set(id, [...(out.get(id) ?? []), it]);
  }
  return PLACE_ORDER.filter((id) => out.has(id)).map((id) => {
    const list = out.get(id)!;
    return { id, title: PLACE_TITLES[id], items: list, coming: list.filter((i) => isComing(i, claims)).length };
  });
}

/* ---------------- a household's wish ---------------- */

/**
 * The gifts worth wishing for: a single tree, shrub or plant, and the few
 * gifts made by hand. Never a row of a fence, never a lot of many, never a
 * small gift at the foot of a tree.
 */
export function wishable(item: Item): boolean {
  if (!item.gift.open || item.companionOf) return false;
  if (ROLE_KIND[item.role] === "plant") return !item.row && item.qty === 1;
  return item.role === "feast" || item.role === "music" || item.role === "craft";
}

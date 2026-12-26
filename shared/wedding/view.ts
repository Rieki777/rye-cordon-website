/*
 * What each role is allowed to see. The server sends only this, never the
 * documents themselves, and never `priv`. Each role gets its own copy:
 * partners see everything of the plan and the circle, elders see the plan and
 * may leave suggestions, households and guests see the land, the gifts, their
 * own claims and the first names of the others (when the couple allows it).
 * Who is coming is for the partners alone: a household is sent its own answer
 * and no other, and a guest or an elder none.
 * Everyone but the partners gets a plan built from a list of named fields
 * (planForOthers), so a private field added later is never sent by default.
 */

import { blurChild, isPlantWord } from "./commons";
import { firstName, other, unwedItem } from "./terms";
import { claimantKey, designName } from "./claimants";
import { clockFromLon } from "./year";
import type { Actor, After, CircleView, ClaimView, Day, Docs, Gathering, Household, Item, Journal, Land, LandFit, LandImage, Offer, Plan, Rhyme, Settings, Song, Suggestion, View } from "./types";

const live = <T extends { releasedAt?: string }>(list: T[]) => list.filter((c) => !c.releasedAt);

function versions(docs: Docs, actor: Actor): View["v"] {
  const v: View["v"] = { plan: docs.plan.v, circle: docs.circle.v, day: docs.day.v, after: docs.after.v };
  // partners also follow the private document, so a share or a delete request shows up on the next refresh
  if (actor.role === "partner") v.couple = docs.priv.v;
  return v;
}

const emptyCircle = (): CircleView => ({
  households: [],
  claims: [],
  offers: [],
  rhymes: [],
  songs: [],
  gatherings: [],
});

/** copy only the named fields that are there: a field is sent because it is named here, never by default */
function pick<T extends object, K extends keyof T>(src: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) if (src[k] !== undefined) out[k] = structuredClone(src[k]);
  return out;
}

/** what of an item the circle and the elders are sent: the map and the gift, and a child's name only to the circle. Never that a tree is a remembrance. */
const ITEM_FIELDS = [
  "id", "role", "plantId", "custom", "label", "at", "row", "area", "path", "layer", "windows", "growing", "style", "mix",
  "qty", "when", "round", "variety", "size", "partnerOf", "companionOf", "childName", "gift", "touchedBy", "touchedAt",
  // lane GROVE: the family grove is an ordinary named place
  "grove",
  // lane 4: a shape of its own is geometry, and the look of a home a word from a fixed list: everyone who sees the map sees them
  "outline", "look",
] as const satisfies readonly (keyof Item)[];
const GIFT_FIELDS = ["open", "talkFirst", "findIt", "date", "note"] as const satisfies readonly (keyof Item["gift"])[];
/** the land as the map draws it. Never the places they visited, nor what the place lookup found beyond the climate, zone and ecoregion kept on the land itself. */
const LAND_FIELDS = ["mode", "widthM", "depthM", "hemisphere", "climate", "zone", "upIs", "slopeFaces", "waterRunsTo", "windFrom", "gate", "boundary", "boundarySoft", "image", "ecoregion",
  // lane LOC: where exactly the land is, present only while its people chose to keep it, for the dot on each person's page
  "fit"] as const satisfies readonly (keyof Land)[];
/** never who the land is for */
const SETTINGS_FIELDS = ["showNames", "speakers", "crowning", "familyDay", "holidays"] as const satisfies readonly (keyof Settings)[];
/** a seat's word, name and whether they joined: never their first words, their part of our words or anything of the rite */
const SEAT_FIELDS = ["word", "name", "joined"] as const;

/*
 * lane SEC3: every nested record a non-partner receives is named field by
 * field too, so a field added later to any of them is never sent by default.
 */
const CUSTOM_FIELDS = ["name", "crownM", "heightM"] as const satisfies readonly (keyof NonNullable<Item["custom"]>)[];
const IMAGE_FIELDS = ["id", "pxW", "pxH", "at", "mPerPx", "fade", "scaled"] as const satisfies readonly (keyof LandImage)[];
const FIT_FIELDS = ["v", "lat0", "lon0", "mx", "my", "k", "theta", "sepM", "accM", "at"] as const satisfies readonly (keyof LandFit)[];
const SUGGESTION_FIELDS = ["id", "at", "itemId", "name", "text", "createdAt", "decided"] as const satisfies readonly (keyof Suggestion)[];
const HOUSEHOLD_FIELDS = ["id", "name", "praise", "wishItemId", "openedAt"] as const satisfies readonly (keyof Household)[];
/** a household's own answer about coming, sent to that household alone (and to the partners, who are sent the whole circle) */
const COMING_FIELDS = ["people", "day"] as const satisfies readonly (keyof NonNullable<Household["coming"]>)[];
const OFFER_FIELDS = ["id", "guestId", "householdId", "name", "text", "createdAt", "placedItemId", "declinedAt"] as const satisfies readonly (keyof Offer)[];
/** a rhyme's guest id is blanked unless it is the reader's own */
const RHYME_FIELDS = ["id", "name", "text", "createdAt"] as const satisfies readonly (keyof Rhyme)[];
const SONG_FIELDS = ["id", "title", "url"] as const satisfies readonly (keyof Song)[];
const GATHERING_FIELDS = ["id", "date", "time", "title", "where", "note"] as const satisfies readonly (keyof Gathering)[];
/** the day as the circle follows it: never the eve checklist */
const DAY_FIELDS = ["v", "date", "time", "placeName", "order", "spots", "phase", "at", "arrived", "planted"] as const satisfies readonly (keyof Day)[];
/** a shared note: never that it is private (only shared ones are sent), never its pin, and the writer's guest id only to that guest */
const JOURNAL_FIELDS = ["id", "itemId", "name", "by", "seat", "text", "createdAt", "photo"] as const satisfies readonly (keyof Journal)[];
const PHOTO_FIELDS = ["id", "w", "h"] as const satisfies readonly (keyof NonNullable<Journal["photo"]>)[];

/** the children's names in a design, each hidden from an elder wherever it stands (a name that is also a plant's only on that child's own things) */
const childNames = (p: Plan) => p.items.map((i) => i.childName ?? "").filter((n) => n.trim().length >= 2);
function forElder(it: Item, kids: string[]): Item {
  const hide = [...kids.filter((k) => !isPlantWord(k)), ...(it.childName ? [it.childName] : [])];
  const out = { ...it, label: blurChild(it.label, hide) };
  if (out.custom) out.custom = { ...out.custom, name: blurChild(out.custom.name, hide) };
  delete out.childName;
  return out;
}

/**
 * The plan for anyone who is not a partner, built field by field. A new
 * private field added to the plan is never sent to them until it is named here.
 */
function planForOthers(p: Plan, role: Actor["role"]): Plan {
  const seat = (s: Plan["couple"]["seats"]["a"]) => pick(s, SEAT_FIELDS);
  const kids = role === "elder" ? childNames(p) : [];
  const items = p.items.map((it) => {
    const out = { ...pick(it, ITEM_FIELDS), gift: pick(it.gift, GIFT_FIELDS) } as Item;
    if (it.custom) out.custom = pick(it.custom, CUSTOM_FIELDS) as NonNullable<Item["custom"]>;
    // an elder brings no gift: a child's name is for the circle that brings the trees, and (lane SEC3) it is
    // blurred in every label for an elder too ("the tree for a child"), the way the public copy blurs it
    return role === "elder" ? forElder(out, kids) : out;
  });
  const land = { ...pick(p.land, LAND_FIELDS), places: [] } as Land;
  if (p.land.image) land.image = pick(p.land.image, IMAGE_FIELDS) as LandImage;
  if (p.land.fit) land.fit = pick(p.land.fit, FIT_FIELDS) as LandFit;
  const plan: Plan = {
    ...pick(p, ["v", "kind", "name", "plantingDay", "createdAt", "updatedAt"] as const),
    // enough to tell one design from another on this device, and one-way
    id: designName(p.id),
    couple: {
      seats: { a: seat(p.couple.seats.a), b: seat(p.couple.seats.b) },
      ...(p.couple.together ? { together: true } : {}),
    },
    land,
    items,
    notes: [],
    elders: {
      suggestions: role === "elder" ? p.elders.suggestions.map((s) => pick(s, SUGGESTION_FIELDS) as Suggestion) : [],
      ...(p.elders.blessedAt ? { blessedAt: p.elders.blessedAt } : {}),
    },
    settings: pick(p.settings, SETTINGS_FIELDS) as Settings,
  };
  return plan;
}

function baseView(docs: Docs, actor: Actor): View {
  const base = {
    role: actor.role,
    ...(actor.seat ? { seat: actor.seat } : {}),
    ...(actor.householdId ? { householdId: actor.householdId } : {}),
    guestId: actor.guestId,
    v: versions(docs, actor),
  };
  // partners see the whole plan; everyone else only the fields planForOthers names
  // ("Our words", opening words, how we met, who the land is for and the places visited stay with the two of them)
  const plan = actor.role === "partner" ? structuredClone(docs.plan) : planForOthers(docs.plan, actor.role);

  if (actor.role === "partner") {
    const seat = actor.seat ?? "a";
    // what the beloved will add to the land on the day is a surprise: this partner is told that there is one, and no more
    const theirs = plan.couple.seats[other(seat)].rite;
    if (theirs?.adds) {
      delete theirs.adds;
      theirs.hasAdds = true;
    }
    const priv = docs.priv;
    const claims: ClaimView[] = live(docs.circle.claims).map((c) => {
      const v: ClaimView = {
        id: c.id,
        itemId: c.itemId,
        qty: c.qty,
        name: c.name,
        mine: !!c.byCouple,
        createdAt: c.createdAt,
      };
      if (c.pending) v.pending = true;
      if (c.householdId) v.householdId = c.householdId;
      if (c.note) v.note = c.note;
      if (priv.guestEmails[c.id]) v.email = priv.guestEmails[c.id];
      if (c.byCouple) v.byCouple = true;
      return v;
    });
    const circle = structuredClone(docs.circle);
    const both = !!priv.reflections.a && !!priv.reflections.b;
    const couple: View["couple"] = {
      addons: { ...priv.addons },
      shared: { a: !!priv.reflections.a, b: !!priv.reflections.b },
      hasGuestLink: priv.gens.guest > 0,
    };
    if (priv.emails[seat]) couple.email = priv.emails[seat];
    if (both) couple.reflections = structuredClone({ a: priv.reflections.a!, b: priv.reflections.b! });
    if (priv.deleteAsk) couple.deleteAsk = { ...priv.deleteAsk };
    return {
      ...base,
      plan,
      circle: {
        households: circle.households,
        claims,
        offers: circle.offers,
        rhymes: circle.rhymes,
        songs: circle.songs,
        gatherings: circle.gatherings,
      },
      day: structuredClone(docs.day),
      after: structuredClone(docs.after),
      couple,
    };
  }

  if (actor.role === "elder") {
    const d = docs.day;
    const day: Day = { v: d.v, order: [], phase: "before", at: 0, arrived: [], planted: [], eve: {} };
    if (d.date) day.date = d.date;
    if (d.time) day.time = d.time;
    if (d.placeName) day.placeName = d.placeName;
    const after: After = { v: docs.after.v, journal: [] };
    // lane SEC3: an elder is sent no gathering at all, so a birth's gathering ("A tree for <name>") never reaches one
    return { ...base, plan, circle: emptyCircle(), day, after };
  }

  // household and guest
  const showNames = docs.plan.settings.showNames;
  const isMine = (c: { guestId?: string; householdId?: string }) =>
    (!!c.guestId && c.guestId === actor.guestId) ||
    (!!actor.householdId && c.householdId === actor.householdId);

  const claims: ClaimView[] = [];
  for (const c of live(docs.circle.claims)) {
    const mine = isMine(c);
    if (c.pending && !mine) continue;
    const v: ClaimView = { id: c.id, itemId: c.itemId, qty: c.qty, mine, createdAt: c.createdAt };
    if (mine) v.name = c.name;
    else if (showNames) v.name = firstName(c.name);
    if (c.pending) v.pending = true;
    if (mine && c.note) v.note = c.note;
    claims.push(v);
  }

  const households: Household[] =
    actor.role === "household" && actor.householdId
      ? docs.circle.households
          .filter((h) => h.id === actor.householdId)
          .map((h) => ({ ...pick(h, HOUSEHOLD_FIELDS), ...(h.coming ? { coming: pick(h.coming, COMING_FIELDS) } : {}) }) as Household)
      : [];
  const offers: Offer[] = docs.circle.offers.filter(isMine).map((o) => pick(o, OFFER_FIELDS) as Offer);
  const rhymes: Rhyme[] = docs.circle.rhymes
    .filter((r) => !r.hidden)
    .map((r) => ({ ...(pick(r, RHYME_FIELDS) as Rhyme), guestId: r.guestId === actor.guestId ? r.guestId : "" }));

  const day = { ...pick(docs.day, DAY_FIELDS), eve: {} } as Day;
  const after: After = {
    v: docs.after.v,
    // a note between the two partners never leaves them
    journal: docs.after.journal
      .filter((j) => !j.private)
      .map((j) => {
        // lane GROVE: a pin rides only on a private note, and never leaves the partners
        const out = pick(j, JOURNAL_FIELDS) as Journal;
        if (j.photo) out.photo = pick(j.photo, PHOTO_FIELDS) as NonNullable<Journal["photo"]>;
        if (j.guestId && j.guestId === actor.guestId) out.guestId = j.guestId;
        return out;
      }),
  };
  const planOut: Plan = plan;

  return {
    ...base,
    plan: planOut,
    circle: {
      households,
      claims,
      offers,
      rhymes,
      songs: docs.circle.songs.map((s) => pick(s, SONG_FIELDS) as Song),
      gatherings: docs.circle.gatherings.map((g) => pick(g, GATHERING_FIELDS) as Gathering),
    },
    day,
    after,
  };
}

/* ---- lane TRUST: what every view adds on top of the role's own copy ---- */

/**
 * What each role is sent. On top of the role's own copy (baseView):
 *  - the land's clock, for every role, from the land's longitude rounded to
 *    the quarter hour, never the pin;
 *  - for a couple already together, the names of things laid out before the
 *    "together" fix read without wedding words (nothing stored is rewritten);
 *  - for the partners, each claim's person as a one-way key, so a person who
 *    brings two stretches of one row is named once.
 */
export function viewFor(docs: Docs, actor: Actor): View {
  const view = baseView(docs, actor);
  const clock = clockFromLon(docs.plan.land.facts?.lon);
  if (clock) view.clock = clock;
  if (view.plan.couple.together && view.plan.kind !== "land") view.plan.items = view.plan.items.map((it) => unwedItem(view.plan, it));
  if (actor.role === "partner") {
    const byId = new Map(docs.circle.claims.map((c) => [c.id, c]));
    for (const c of view.circle.claims) {
      const src = byId.get(c.id);
      if (src) c.who = claimantKey(docs.plan.id, src);
    }
  }
  return view;
}

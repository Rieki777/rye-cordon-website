/*
 * What each role is allowed to see. The server sends only this, never the
 * documents themselves, and never `priv`. Each role gets its own copy:
 * partners see everything of the plan and the circle, elders see the plan and
 * may leave suggestions, households and guests see the land, the gifts, their
 * own claims and the first names of the others (when the couple allows it).
 * Everyone but the partners gets a plan built from a list of named fields
 * (planForOthers), so a private field added later is never sent by default.
 */

import { firstName, unwedItem } from "./terms";
import { claimantKey } from "./claimants";
import { clockFromLon } from "./year";
import type { Actor, After, Circle, CircleView, ClaimView, Day, Docs, Item, Land, Offer, Plan, Rhyme, Settings, View } from "./types";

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
] as const satisfies readonly (keyof Item)[];
const GIFT_FIELDS = ["open", "talkFirst", "findIt", "date", "note"] as const satisfies readonly (keyof Item["gift"])[];
/** the land as the map draws it. Never the places they visited, nor what the place lookup found beyond the climate, zone and ecoregion kept on the land itself. */
const LAND_FIELDS = ["mode", "widthM", "depthM", "hemisphere", "climate", "zone", "upIs", "slopeFaces", "waterRunsTo", "windFrom", "gate", "boundary", "boundarySoft", "image", "ecoregion",
  // lane LOC: where exactly the land is, present only while its people chose to keep it, for the dot on each person's page
  "fit"] as const satisfies readonly (keyof Land)[];
/** never who the land is for */
const SETTINGS_FIELDS = ["showNames", "speakers", "crowning", "familyDay", "holidays"] as const satisfies readonly (keyof Settings)[];
/** a seat's word, name and whether they joined: never their opening words or their part of our words */
const SEAT_FIELDS = ["word", "name", "joined"] as const;

/**
 * The plan for anyone who is not a partner, built field by field. A new
 * private field added to the plan is never sent to them until it is named here.
 */
function planForOthers(p: Plan, role: Actor["role"]): Plan {
  const seat = (s: Plan["couple"]["seats"]["a"]) => pick(s, SEAT_FIELDS);
  const items = p.items.map((it) => {
    const out = { ...pick(it, ITEM_FIELDS), gift: pick(it.gift, GIFT_FIELDS) } as Item;
    // an elder brings no gift: a child's name is for the circle that brings the trees
    if (role === "elder") delete out.childName;
    return out;
  });
  const plan: Plan = {
    ...pick(p, ["v", "id", "kind", "name", "plantingDay", "createdAt", "updatedAt"] as const),
    couple: {
      seats: { a: seat(p.couple.seats.a), b: seat(p.couple.seats.b) },
      ...(p.couple.together ? { together: true } : {}),
    },
    land: { ...pick(p.land, LAND_FIELDS), places: [] } as Land,
    items,
    notes: [],
    elders: { suggestions: role === "elder" ? structuredClone(p.elders.suggestions) : [], ...(p.elders.blessedAt ? { blessedAt: p.elders.blessedAt } : {}) },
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

  const households =
    actor.role === "household" && actor.householdId
      ? structuredClone(docs.circle.households.filter((h) => h.id === actor.householdId))
      : [];
  const offers: Offer[] = docs.circle.offers.filter(isMine).map((o) => ({ ...o }));
  const rhymes: Rhyme[] = docs.circle.rhymes
    .filter((r) => !r.hidden)
    .map((r) => ({ ...r, guestId: r.guestId === actor.guestId ? r.guestId : "" }));
  const circle: Circle = docs.circle;

  const day: Day = { ...structuredClone(docs.day), eve: {} };
  const after: After = {
    v: docs.after.v,
    // a note between the two partners never leaves them
    journal: docs.after.journal
      .filter((j) => !j.private)
      .map((j) => {
        // lane GROVE: a pin rides only on a private note, and never leaves the partners
        const { guestId, at: _pin, ...rest } = j;
        return guestId === actor.guestId ? { ...rest, guestId } : rest;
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
      songs: structuredClone(circle.songs),
      gatherings: structuredClone(circle.gatherings),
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

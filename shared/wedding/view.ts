/*
 * What each role is allowed to see. The server sends only this, never the
 * documents themselves, and never `priv`. Each role gets its own copy:
 * partners see everything of the plan and the circle, elders see the plan and
 * may leave suggestions, households and guests see the land, the gifts, their
 * own claims and the first names of the others (when the couple allows it).
 */

import { firstName } from "./terms";
import type { Actor, After, Circle, CircleView, ClaimView, Day, Docs, Offer, Plan, Rhyme, View } from "./types";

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

export function viewFor(docs: Docs, actor: Actor): View {
  const base = {
    role: actor.role,
    ...(actor.seat ? { seat: actor.seat } : {}),
    ...(actor.householdId ? { householdId: actor.householdId } : {}),
    guestId: actor.guestId,
    v: versions(docs, actor),
  };
  const plan = structuredClone(docs.plan);
  // "Our words" belong to the two of them until they are spoken
  if (actor.role !== "partner") for (const s of Object.values(plan.couple.seats)) delete s.vows;
  // how we met, or who one person hopes to meet, is written for the partners' own pages: no one else is sent it
  if (actor.role !== "partner") delete plan.couple.howWeMet;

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
    plan.notes = [];
    const d = docs.day;
    const day: Day = { v: d.v, order: [], phase: "before", at: 0, arrived: [], planted: [], eve: {} };
    if (d.date) day.date = d.date;
    if (d.time) day.time = d.time;
    if (d.placeName) day.placeName = d.placeName;
    const after: After = { v: docs.after.v, journal: [] };
    return { ...base, plan, circle: emptyCircle(), day, after };
  }

  // household and guest
  plan.notes = [];
  plan.elders.suggestions = [];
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
        const { guestId, ...rest } = j;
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

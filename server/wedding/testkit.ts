/*
 * Small helpers the wedding tests share: a steady clock and id source, the
 * actors, and a wedding with a bit of everything in it.
 */

import { applyStep, newDocs, type ApplyCtx } from "../../shared/wedding/apply";
import type { ItemIn, Step } from "../../shared/wedding/steps";
import type { Actor, Docs } from "../../shared/wedding/types";

export function makeCtx(start = 0): ApplyCtx & { n: () => number } {
  let n = start;
  return {
    now: "2026-11-25T10:00:00.000Z",
    id: () => `id${String(++n).padStart(4, "0")}`,
    n: () => n,
  };
}

export const PA: Actor = { role: "partner", seat: "a", guestId: "gpa" };
export const PB: Actor = { role: "partner", seat: "b", guestId: "gpb" };
export const ELDER: Actor = { role: "elder", guestId: "gelder" };
export const GUEST: Actor = { role: "guest", guestId: "gguest" };
export const GUEST2: Actor = { role: "guest", guestId: "gguest2" };
export const hh = (id: string, guestId = "g" + id): Actor => ({ role: "household", householdId: id, guestId });

export const gift = { open: true };

export function itemIn(over: Partial<ItemIn> = {}): ItemIn {
  return { role: "orchard", label: "the pear", at: { x: 10, y: 10 }, qty: 1, when: "day", gift: { ...gift }, ...over } as ItemIn;
}

export function freshWedding(ctx = makeCtx()): Docs {
  return newDocs("wid-test-0001", { a: { word: "God", name: "John" }, b: { word: "Goddess", name: "Sarah" }, email: "john@example.com" }, ctx);
}

/** Run one step and hand back the new documents (and whatever it made). */
export function run(docs: Docs, step: Record<string, unknown>, actor: Actor, ctx = makeCtx(900)) {
  return applyStep(docs, step as unknown as Step, actor, ctx);
}

export interface Seeded {
  docs: Docs;
  ids: { pear: string; apple: string; hens: string; mound: string; work: string; hhA: string; hhB: string; claimA: string; claimB: string; pending: string; released: string };
}

/**
 * A wedding with: both partners joined and with emails, a few items, two
 * households with praise, live, pending and released claims (guest emails
 * included), a note, an elder suggestion, both reflections, add-ons, an
 * offer, rhymes and a journal line.
 */
export function seededWedding(): Seeded {
  const ctx = makeCtx();
  let d = freshWedding(ctx);
  const go = (step: Record<string, unknown>, actor: Actor) => {
    const r = applyStep(d, step as unknown as Step, actor, ctx);
    d = r.docs;
    return r;
  };
  d = { ...d, plan: { ...d.plan, couple: { ...d.plan.couple, seats: { ...d.plan.couple.seats, b: { ...d.plan.couple.seats.b, joined: true } } } } };
  d = { ...d, priv: { ...d.priv, emails: { a: "john@example.com", b: "sarah@example.com" } } };
  const pear = go({ step: "item.add", item: itemIn({ label: "the pear", qty: 3 }) }, PA).id!;
  const apple = go({ step: "item.add", item: itemIn({ role: "orchard", label: "the apple", qty: 2, at: { x: 20, y: 20 } }) }, PA).id!;
  const hens = go({ step: "item.add", item: itemIn({ role: "hens", label: "the hens", qty: 1, at: { x: 30, y: 30 }, gift: { open: true, talkFirst: true } }) }, PA).id!;
  const mound = go({ step: "item.add", item: itemIn({ role: "mound", label: "the mound", qty: 1, at: { x: 50, y: 50 }, gift: { open: false } }) }, PA).id!;
  const work = go({ step: "item.add", item: itemIn({ role: "work", label: "work party", qty: 6, at: undefined, when: "later", gift: { open: true, findIt: "https://example.com/mine" } }) }, PA).id!;
  const hhA = go({ step: "household.add", name: "The Larsens", praise: "They share their harvest with everyone." }, PA).id!;
  const hhB = go({ step: "household.add", name: "The Okafors", praise: "Their door is always open, they feed the street." }, PA).id!;
  const claimA = go({ step: "claim.add", itemId: pear, qty: 1, name: "Rosa Lindqvist", note: "I will bring it in a pot", email: "rosa@guest.example" }, hh(hhA, "gA")).id!;
  const claimB = go({ step: "claim.add", itemId: pear, qty: 1, name: "Tunde Okafor", note: "secret note B", email: "tunde@guest.example" }, hh(hhB, "gB")).id!;
  const pending = go({ step: "claim.add", itemId: hens, qty: 1, name: "Pending Pat", note: "pending note", email: "pat@guest.example" }, GUEST2).id!;
  const released = go({ step: "claim.add", itemId: apple, qty: 1, name: "Gone Gary", email: "gary@guest.example" }, GUEST).id!;
  go({ step: "claim.release", id: released }, GUEST);
  go({ step: "note.add", at: { x: 5, y: 5 }, text: "private couple note" }, PA);
  go({ step: "suggestion.add", at: { x: 6, y: 6 }, text: "an elder idea", name: "Grandma Ines" }, ELDER);
  go({ step: "reflect.share", answers: { "1": "my private answer A" } }, PA);
  go({ step: "reflect.share", answers: { "1": "my private answer B" } }, PB);
  go({ step: "addon.set", id: "forty-days", on: true }, PA);
  go({ step: "offer.add", name: "Rosa Lindqvist", text: "I can bring a cake" }, hh(hhA, "gA"));
  go({ step: "offer.add", name: "Tunde Okafor", text: "offer from B" }, hh(hhB, "gB"));
  go({ step: "rhyme.add", name: "Rosa", text: "Roses are red" }, hh(hhA, "gA"));
  go({ step: "rhyme.add", name: "Tunde", text: "hidden one" }, hh(hhB, "gB"));
  go({ step: "rhyme.hide", id: d.circle.rhymes[1].id, hidden: true }, PA);
  go({ step: "journal.add", itemId: pear, text: "First leaves today" }, PA);
  return { docs: d, ids: { pear, apple, hens, mound, work, hhA, hhB, claimA, claimB, pending, released } };
}

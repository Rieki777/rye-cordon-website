/*
 * Lane TRUST: what a circle will see, said before it is asked in, and the
 * "just for me" switch on a partner's own notes and photos. Pure words and
 * rules, shared by the step that lists them (circle/WhatTheyWillSee.tsx) and
 * the note form and list (ring/Notes.tsx). A note marked "just for me" is the
 * journal's `private` flag: households, guests and elders are never sent it,
 * nor its photo (shared/wedding/view.ts, server/wedding/photos.ts).
 * No em-dashes.
 */

import type { Journal } from "./types";

/** The notes a partner wrote (the ones a partner may keep or share): never a note from the circle, never one Rye left. */
export const partnerNotes = (journal: readonly Journal[]): Journal[] =>
  journal.filter((j) => j.by === "partner" && !!j.seat).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** The switch's words: one person designing alone keeps a note for themselves; two keep it between them. */
export const keepLabel = (alone: boolean): string => (alone ? "Just for me" : "Just for the two of us");

/**
 * Whether a new note starts as "just for me". A land design keeps its notes
 * to its designer until they say otherwise; a wedding's notes are for its
 * circle, as they always were.
 */
export const keepByDefault = (plan: { kind?: string }): boolean => plan.kind === "land";

/** The line under the note form, for the switch as it stands. */
export function noteReaders(opts: { land: boolean; alone: boolean; kept: boolean }): string {
  if (opts.kept) return opts.alone ? "Only you will see this note and its photo. You can share it later, from the note itself." : "Only the two of you will see this note and its photo. You can share it later, from the note itself.";
  return opts.land ? "The people you ask to the land will be able to read this note and see its photo." : "Everyone in your circle will be able to read this note and see its photo.";
}

export interface SeeWords {
  title: string;
  lead: string;
  map: string;
  open: string;
  living: string;
  listLabel: string;
  withPhoto: string;
  never: string;
  later: string;
}

const count = (n: number, one: string, many: string) => `${n === 0 ? "no" : n} ${n === 1 ? one : many}`;

/** Everything the step says, for a land design or a wedding, one person or two. */
export function seeWords(o: { land: boolean; alone: boolean; open: number; notes: readonly Journal[]; clock?: boolean }): SeeWords {
  const shared = o.notes.filter((n) => !n.private);
  const photos = shared.filter((n) => n.photo).length;
  const mine = o.alone ? "me" : "the two of us";
  const people = o.land ? "the people you ask to the land" : "every household and guest you ask";
  return {
    title: "What your people will see",
    lead: `Once they open their link, ${people} will be able to see this. Look it over first.`,
    map: "The map of the land, with every plant and place on it.",
    open: o.open
      ? `What is open to bring: ${count(o.open, "thing", "things")}, each with its spot on the map.`
      : o.land
        ? "What is open to bring. Nothing is open yet: you can open every plant of the first planting below, or one at a time in each plant's details in the design."
        : "What is open to bring. Nothing is open yet.",
    living: shared.length
      ? `Living on it, with ${shared.length === 1 ? "this note" : `these ${count(shared.length, "note", "notes")}`} and ${count(photos, "photo", "photos")}. Switch any of them to just for ${mine}:`
      : o.notes.length
        ? `Living on it, with no notes or photos: every note below is just for ${mine}.`
        : "Living on it, with no notes or photos yet.",
    listLabel: "Notes and photos",
    withPhoto: "with a photo",
    never: o.land
      ? `They never see your email, your links, the place you looked up, ${o.alone ? "your birth details" : "your love story and birth details"}, or a note kept just for ${mine}.${o.clock ? " They do get the land's time zone, so everyone counts the same days." : ""}`
      : `They never see your email, your links, the words you will say to each other, the seven conditions, your love story and birth details, or a note kept just for the two of you.${o.clock ? " They do get the land's time zone, so everyone counts the same days." : ""}`,
    later: "Anything here can be changed later, from the note itself in Living on it.",
  };
}

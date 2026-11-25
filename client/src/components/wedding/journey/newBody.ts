/*
 * What the first page of a new design sends. There are three ways in, named
 * in the address as ?way=wedding, ?way=together or ?way=land. This file only
 * turns the form into the body the server expects, so it can be tested on its
 * own. A land design has no partner to name, so its two seats get quiet
 * default words that no screen ever shows.
 */

import type { NewWeddingInput } from "@/components/wedding/store";
import type { Word } from "@shared/wedding/types";

export type Way = "wedding" | "together" | "land";

/** The way named in `?way=`. Anything else is a wedding, as it always was. */
export function wayFrom(search: string): Way {
  const v = new URLSearchParams(search).get("way");
  return v === "together" || v === "land" ? v : "wedding";
}

export interface NewForm {
  way: Way;
  wordA: Word;
  wordB: Word;
  nameA: string;
  nameB: string;
  /** true when they chose to write their own opening words */
  own: boolean;
  ownWords: string;
  email: string;
  /** a land design's name */
  landName: string;
  /** the honeypot */
  company: string;
  startedAt: number;
}

/** The two seats of a land design. Never shown, only needed by the server. */
export const QUIET_WORDS: { a: Word; b: Word } = { a: "Goddess", b: "God" };

export function buildCreateBody(f: NewForm): NewWeddingInput {
  const email = f.email.trim();
  const common = { ...(email ? { email } : {}), company: f.company, startedAt: f.startedAt };
  const nameA = f.nameA.trim();
  if (f.way === "land") {
    const name = f.landName.trim();
    return {
      kind: "land",
      ...(name ? { name } : {}),
      a: { word: QUIET_WORDS.a, ...(nameA ? { name: nameA } : {}) },
      b: { word: QUIET_WORDS.b },
      ...common,
    };
  }
  const nameB = f.nameB.trim();
  return {
    ...(f.way === "together" ? { together: true } : {}),
    a: { word: f.wordA, ...(nameA ? { name: nameA } : {}) },
    b: { word: f.wordB, ...(nameB ? { name: nameB } : {}) },
    ...(f.own && f.ownWords.trim() ? { ownWords: f.ownWords.trim() } : {}),
    ...common,
  };
}

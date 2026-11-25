/*
 * STUB, replaced by lane B. The rules of the land: pure functions, no
 * network, no clock. Every signature here is the contract the map, the
 * circle, the day and the print pack build against.
 */

import type { ItemIn } from "./steps";
import type { Plant } from "./plants";
import type { Day, Item, ItemRole, Land, Plan, Point, Years } from "./types";

/** A claim as the rules need it: works for both Claim and ClaimView. */
export interface ClaimLike {
  id: string;
  itemId: string;
  qty: number;
  name?: string;
  createdAt: string;
  pending?: boolean;
  releasedAt?: string;
}

/** A quiet note from the land. Never a blocker. */
export interface LandNote {
  /** stable, so the UI can let a couple dismiss it: "partner:<itemId>", "pond-high", "bees" */
  id: string;
  /** good: something is right. ask: an open question. care: worth a second look. */
  tone: "good" | "ask" | "care";
  text: string;
  itemId?: string;
}

export interface SpeechLine {
  itemId: string;
  /** the number on the stake, the card and the map */
  spot: number;
  /** "Here will grow the pear, by the pond." */
  text: string;
  /** names of the people bringing it, in claim order */
  bringers: string[];
  claimIds: string[];
}

/** One bringer's stretch of a row: positions `from` to `to`, counted from 1 at the row start. */
export interface RowShare {
  claimId: string;
  from: number;
  to: number;
}

const stub = (): never => {
  throw new Error("lane B");
};

/** The plants that can fill a role on this land, best first. Never empty for plant roles. */
export function plantsFor(_role: ItemRole, _land: Land): Plant[] { return stub(); }

/** The starter design from the books, scaled to the land. */
export function booksLayout(_land: Land): ItemIn[] { return stub(); }

/** Small gifts for the foot of a tree (comfrey, chives, a tree guard, mulch). `companionOf` is left for the caller to set. */
export function companionsFor(_item: Item, _land: Land): ItemIn[] { return stub(); }

/** The quiet notes for the side list, most useful first. */
export function landNotes(_plan: Plan): LandNote[] { return stub(); }

/** Crown width in meters at a given number of years (for rows and areas: of one plant). */
export function crownAt(_item: Item, _years: Years): number { return stub(); }

/** The plain name of what an item is: "Pear", "Pond", "Help with the work". */
export function itemName(_item: Item): string { return stub(); }

/** Where each plant of a row or filled area stands, for drawing. A single item gives its one point. */
export function plantPoints(_item: Item): Point[] { return stub(); }

/** Item ids for the speech: wedding day items with a place, clockwise along the fence from the gate, then spiraling in to the mound. */
export function walkOrder(_plan: Plan): string[] { return stub(); }

/** The order the speech uses: the couple's own order if they set one (kept valid), else the walk order. */
export function speechOrder(_plan: Plan, _day: Day): string[] { return stub(); }

/** Stake numbers by item id: the frozen ones from the eve if set (new items get the next numbers), else 1..n in speech order. */
export function spotNumbers(_plan: Plan, _day: Day): Record<string, number> { return stub(); }

export function speechLines(_plan: Plan, _day: Day, _claims: ClaimLike[]): SpeechLine[] { return stub(); }

/** How long the speech takes to read aloud, in whole minutes. */
export function speechMinutes(_lines: SpeechLine[]): number { return stub(); }

/** How many of an item nobody is bringing yet. */
export function leftToClaim(_item: Item, _claims: ClaimLike[]): number { return stub(); }

export function rowShares(_item: Item, _claims: ClaimLike[]): RowShare[] { return stub(); }

/** Plain walking directions for a guest card: "From the gate, walk straight to the mound, then right to the near bank of the pond." */
export function walkTo(_item: Item, _plan: Plan): string { return stub(); }

/** Is this a good date to plant, for this climate and hemisphere? `date` is YYYY-MM-DD. */
export function plantingWindow(_land: Land, _date: string): { level: "fine" | "soft" | "strong"; reason: string } { return stub(); }

/** The eve checklist for this plan. Keys are stable and match Day.eve. */
export function eveList(_plan: Plan): { key: string; text: string }[] { return stub(); }

/** Plants in the ground on the day and later, for the gentle count. */
export function plantCounts(_plan: Plan): { day: number; later: number; fence: number } { return stub(); }

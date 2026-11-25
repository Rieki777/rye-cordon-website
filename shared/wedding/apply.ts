/*
 * STUB, replaced by lane A. The one place a wedding changes.
 * Pure: no clock, no randomness, no storage. The server and the sample
 * wedding both call it, so they can never disagree.
 */

import type { Step } from "./steps";
import type { Actor, DocName, Docs, Word } from "./types";

export interface ApplyCtx {
  /** ISO time of this step */
  now: string;
  /** a fresh short id */
  id: () => string;
}

export interface Applied {
  docs: Docs;
  /** which documents changed (their `v` has been bumped) */
  touched: DocName[];
  /** the id of whatever the step created, if it created something */
  id?: string;
  /** delete.ask on a wedding only one partner ever joined: remove everything now */
  deleteNow?: boolean;
}

export interface NewWedding {
  a: { word: Word; name?: string };
  b: { word: Word; name?: string };
  /** opening words seat a wrote, if any */
  ownWords?: string;
  email?: string;
}

/** A fresh wedding: seat a has joined, the land is an empty temperate hectare. */
export function newDocs(_wid: string, _input: NewWedding, _ctx: ApplyCtx): Docs {
  throw new Error("lane A");
}

/** The second partner opens their invite: seat b joins. */
export function joinSeatB(_docs: Docs, _ctx: ApplyCtx): Docs {
  throw new Error("lane A");
}

/** Apply one step, or throw a StepError. Never mutates its input. */
export function applyStep(_docs: Docs, _step: Step, _actor: Actor, _ctx: ApplyCtx): Applied {
  throw new Error("lane A");
}

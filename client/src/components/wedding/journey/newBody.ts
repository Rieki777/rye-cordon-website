/*
 * What the first page of a new design sends. There are three ways in, named
 * in the address as ?way=wedding, ?way=together or ?way=land. This file only
 * turns the form into the body the server expects, so it can be tested on its
 * own. A land design has no partner to name, so its two seats get quiet
 * default words that no screen ever shows.
 */

import type { NewWeddingInput } from "@/components/wedding/store";
import { COMMONS_ID, type PublicDesign, type PublicItem } from "@shared/wedding/commons";
import { defaultGate } from "@shared/wedding/land";
import { starterById, starterLand, type Starter, type StarterId, starterLandFields } from "@shared/wedding/starters";
import type { ItemIn, Step } from "@shared/wedding/steps";
import { LIMITS, type Climate, type Land, type Word } from "@shared/wedding/types";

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

/* ---------------- beginning with something already on the land ---------------- */

/** The id named in `?from=`: a public design's twelve characters, or nothing. */
export function fromParam(search: string): string | null {
  const v = new URLSearchParams(search).get("from");
  return v && COMMONS_ID.test(v) ? v : null;
}

/** The starter named in `?start=`, so a link can open the page with one chosen. */
export function startParam(search: string): StarterId | null {
  return starterById(new URLSearchParams(search).get("start"))?.id ?? null;
}

/** A public item as a partner would send it. Nothing is a gift, and nothing is asked for on the day. */
export function itemFromPublic(p: PublicItem): ItemIn {
  return {
    role: p.role,
    ...(p.plantId ? { plantId: p.plantId } : {}),
    ...(p.custom ? { custom: { ...p.custom } } : {}),
    label: p.label,
    at: p.at,
    ...(p.row ? { row: p.row } : {}),
    ...(p.area ? { area: { ...p.area } } : {}),
    ...(p.path ? { path: p.path.map((q) => ({ ...q })) } : {}),
    ...(p.layer ? { layer: p.layer } : {}),
    ...(p.style ? { style: p.style } : {}),
    ...(p.mix?.length ? { mix: [...p.mix] } : {}),
    ...(p.look ? { look: p.look } : {}),
    ...(p.size ? { size: p.size } : {}),
    // where their plant stands today (a pot, the ground) is theirs: a copy begins as a design, drawn in full
    qty: p.qty,
    when: "day",
    gift: { open: false },
  };
}

/** Items go in 400 at a time: the first batch replaces what is there, the rest are added. */
function itemSteps(items: ItemIn[]): Step[] {
  if (!items.length) return [];
  const out: Step[] = [{ step: "items.replace", items: items.slice(0, LIMITS.itemsPerCall) }];
  for (let i = LIMITS.itemsPerCall; i < items.length; i += LIMITS.itemsPerCall) out.push({ step: "item.addMany", items: items.slice(i, i + LIMITS.itemsPerCall) });
  return out;
}

/**
 * What to send once a starter's land design exists: its size and climate,
 * then its items. The size comes first, because a plant cannot be placed
 * off the land. The shape always goes too, so a pot's small map loses the soft line a new design begins with.
 */
export function starterSteps(starter: Starter, climate: Climate): Step[] {
  // with no seed, every design begun from this starter has the starter's own soft shape, and its items fit it
  const land = starterLand(starter, climate);
  const fields = starterLandFields(starter);
  const items = starter.itemsFor(land);
  const shape: Step = {
    step: "land.set",
    widthM: fields.widthM,
    depthM: fields.depthM,
    climate,
    // a starter with a line of its own sends it; one without (the pot) clears the line a new design begins with
    ...(fields.boundary ? { boundary: fields.boundary, boundarySoft: true } : { boundary: null }),
    gate: fields.gate ?? defaultGate(land),
  };
  return [shape, ...itemSteps(items)];
}

/** What to send once a design begun from a shared design exists: one land.set with its shape, then its items. */
export function fromSteps(from: PublicDesign): Step[] {
  const l = from.land;
  const land: Land = {
    mode: "have",
    widthM: l.widthM,
    depthM: l.depthM,
    hemisphere: l.hemisphere,
    climate: l.climate,
    upIs: "N",
    gate: { x: l.widthM / 2, y: l.depthM },
    places: [],
    ...(l.boundary ? { boundary: l.boundary } : {}),
  };
  return [
    {
      step: "land.set",
      widthM: l.widthM,
      depthM: l.depthM,
      hemisphere: l.hemisphere,
      climate: l.climate,
      ...(l.zone != null ? { zone: l.zone } : {}),
      ...(l.boundary ? { boundary: l.boundary, ...(l.boundarySoft ? { boundarySoft: true } : {}) } : {}),
      ...(l.ecoregion ? { ecoregion: l.ecoregion } : {}),
      gate: defaultGate(land),
    },
    ...itemSteps(from.items.map(itemFromPublic)),
  ];
}

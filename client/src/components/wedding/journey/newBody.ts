/*
 * What the first page of a new design sends. There are three ways in, named
 * in the address as ?way=wedding, ?way=together or ?way=land. This file only
 * turns the form into the body the server expects, so it can be tested on its
 * own. A land design has no partner to name, so its two seats get quiet
 * default words that no screen ever shows.
 */

import type { NewWeddingInput } from "@/components/wedding/store";
import { COMMONS_ID, type PublicDesign, type PublicItem } from "@shared/wedding/commons";
import { defaultGate, defaultLand } from "@shared/wedding/land";
import { starterById, starterItems, starterLand, type Starter, type StarterId, type StarterKind, starterLandFields } from "@shared/wedding/starters";
import type { ItemIn, Step } from "@shared/wedding/steps";
import { LIMITS, SEATS, type Climate, type Land, type Seat, type Word } from "@shared/wedding/types";

export type Way = "wedding" | "together" | "land";

/** The way named in `?way=`. Anything else is a wedding, as it always was. */
export function wayFrom(search: string): Way {
  const v = new URLSearchParams(search).get("way");
  return v === "together" || v === "land" ? v : "wedding";
}

export interface NewForm {
  way: Way;
  /** each word is absent until the person filling in the page has chosen it: nobody is told who they are */
  wordA?: Word;
  wordB?: Word;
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

/** The seats whose word is still to be chosen, the first one first. A land design never asks for one. */
export const wordsToChoose = (f: Pick<NewForm, "way" | "wordA" | "wordB">): Seat[] => (f.way === "land" ? [] : SEATS.filter((s) => !(s === "a" ? f.wordA : f.wordB)));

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
  // the page asks for both before it sends (wordsToChoose), so a word nobody chose can never be sent for them
  if (!f.wordA || !f.wordB) throw new Error("a word is still to be chosen");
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
    // lane 4: a shape drawn by hand in the shared design is the same shape in the copy
    ...(p.outline && p.outline.length >= 3 ? { outline: p.outline.map((q) => ({ ...q })) } : {}),
    ...(p.layer ? { layer: p.layer } : {}),
    ...(p.style ? { style: p.style } : {}),
    ...(p.mix?.length ? { mix: [...p.mix] } : {}),
    ...(p.look ? { look: p.look } : {}),
    // the family grove keeps its mark, so the copy has its clearing and its own page too
    ...(p.grove && p.role === "zone" ? { grove: true } : {}),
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
 * What to send once a starter's design exists: its size and climate, then its
 * items. The size comes first, because a plant cannot be placed off the land.
 * The shape always goes too, so a pot's small map loses the soft line a new
 * design begins with. A land design (the default) begins on the starter's own
 * land. A wedding, or a couple already together, meets the starters on its
 * empty design: `base` is its land as it is, so it keeps its hemisphere, its
 * compass and its zone, and only its size and shape become the starter's. Its
 * things are gifts for its guests (`starterItems`).
 */
export function starterSteps(starter: Starter, climate: Climate, opts: { kind?: StarterKind; base?: Land } = {}): Step[] {
  // with no seed, every design begun from this starter has the starter's own soft shape, and its items fit it
  const fields = starterLandFields(starter);
  const land: Land = opts.base ? { ...opts.base, boundary: undefined, boundarySoft: undefined, ...fields, climate } : starterLand(starter, climate);
  const items = starterItems(starter, land, opts.kind ?? "land");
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

/**
 * A starter laid onto land that is tied to the real ground: by a walk (its fit) or by a picture of the land laid
 * under the map. Its size and line are the real land's, so the starter brings none of its own, only its things,
 * laid out for this land. A wedding's things are the books' layout for its land, with the pot its own.
 */
export function starterOnLandSteps(starter: Starter, land: Land, kind: StarterKind): Step[] {
  return itemSteps(starterItems(starter, land, kind));
}

/** Land tied to the real ground: walked (a fit) or with a picture of it laid under the map. A starter's own size would not match it. */
export const landTied = (land: Land) => !!(land.fit || land.image);

/** How many things the steps before `next` laid out, and how many all the steps hold. */
export function laidSoFar(steps: readonly Step[], next: number): { laid: number; total: number } {
  let laid = 0;
  let total = 0;
  steps.forEach((s, i) => {
    const n = "items" in s && Array.isArray(s.items) ? s.items.length : 0;
    total += n;
    if (i < next) laid += n;
  });
  return { laid, total };
}

/**
 * Sends the steps from `from` on, one after another, until one is refused. Answers the first step not sent:
 * `steps.length` once every step has landed. `onStep` hears each step that lands.
 */
export async function sendSteps(steps: readonly Step[], from: number, act: (s: Step) => Promise<unknown>, onStep?: (next: number) => void): Promise<number> {
  for (let i = from; i < steps.length; i++) {
    if (!(await act(steps[i]))) return i;
    onStep?.(i + 1);
  }
  return steps.length;
}

/**
 * Whether a design's land is still the one it began with: the soft hectare
 * every new design is given, with no picture laid under it and not tied to the
 * earth. A starter can take its place without asking. Any other land is the
 * couple's own (a line they drew, a size they set, a photo), so a starter asks first.
 */
export function landAsBegun(land: Land, id: string): boolean {
  if (land.image || land.fit) return false;
  const d = defaultLand(id);
  return land.widthM === d.widthM && land.depthM === d.depthM && JSON.stringify(land.boundary ?? null) === JSON.stringify(d.boundary ?? null);
}

/**
 * What to send once a design begun from a shared design exists: one land.set with its shape, then its items.
 * `keep` is the land of a design laid onto later (a wedding's empty design): once it has been found on the
 * earth (it has facts), its own hemisphere, climate, zone and ecoregion stay, and only the shape and the things come.
 */
export function fromSteps(from: PublicDesign, keep?: Land): Step[] {
  const steps = fromStepsAll(from);
  if (!keep?.facts) return steps;
  const [first, ...rest] = steps;
  if (first?.step !== "land.set") return steps;
  const { hemisphere: _h, climate: _c, zone: _z, ecoregion: _e, ...shape } = first;
  return [shape as Step, ...rest];
}

function fromStepsAll(from: PublicDesign): Step[] {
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

/* ---------------- R-13: a shared design taken into a wedding ---------------- */

/*
 * "Use it in my wedding", from a shared design's page or the library. The app
 * knows a person's weddings only by what this browser remembers (the designs
 * opened here, `wr-designs`), so the choice is made from that list: none, one
 * or several. The wedding's own empty design then offers the shared design the
 * way a pasted library address does, so the same ask about the land, the same
 * rule for land tied to the ground and the same run with its stopped notices
 * apply. A design that already has things on its land is never laid over.
 */

/** A design this browser remembers, as far as taking a shared design into it needs. */
export interface TakeTarget {
  id: string;
  sid: string;
  key: string;
  title: string;
  kind: "wedding" | "together" | "land";
}

export type TakeChoice<T extends TakeTarget = TakeTarget> = { state: "none" } | { state: "one"; design: T } | { state: "many"; designs: T[] };

/** Which of this browser's designs a shared design can go into: its weddings and the designs of couples already together, never a land design, each design once. */
export function takeChoices<T extends TakeTarget>(list: readonly T[]): TakeChoice<T> {
  const seen = new Set<string>();
  const designs = list.filter((d) => d.kind !== "land" && !seen.has(d.id) && (seen.add(d.id), true));
  if (!designs.length) return { state: "none" };
  if (designs.length === 1) return { state: "one", design: designs[0] };
  return { state: "many", designs };
}

/** The button's words for one kind. A couple already together never reads the word wedding. */
export const takeLabel = (kind: TakeTarget["kind"]) => (kind === "together" ? "Use it in my Space of Love" : "Use it in my wedding");

/** The words of the library's link for this browser's designs: none when it holds no wedding and no Space of Love. */
export function libraryTakeLabel(list: readonly TakeTarget[]): string | null {
  const c = takeChoices(list);
  if (c.state === "none") return null;
  const kinds = new Set((c.state === "one" ? [c.design] : c.designs).map((d) => d.kind));
  if (kinds.size > 1) return "Use it in my wedding or my Space of Love";
  return takeLabel(c.state === "one" ? c.design.kind : c.designs[0].kind);
}

/** Where a shared design goes once a design is chosen: its own design stage, which reads `from`. */
export const takeHref = (sid: string, sharedId: string) => `/w/${encodeURIComponent(sid)}/design?from=${encodeURIComponent(sharedId)}`;

/** A shared design waiting for a wedding that is still to be begun, in this browser tab only. */
export const PENDING_TAKE = "wr-take-from";
/** How long a waiting design is kept for the wedding being begun, and how far the two clocks may differ. */
export const PENDING_KEEP_MS = 2 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 2 * 60 * 1000;

/** What "Begin a new one from it" keeps in the tab: the design, and when, so only a wedding begun after it is offered it. */
export const pendingTake = (sharedId: string, now: number) => JSON.stringify({ id: sharedId, at: now });

/**
 * A design waiting in the tab, read for one design: its id when that design was begun after the person pressed
 * "Begin a new one from it" (and not too long after). An older wedding opened later in the same tab is never offered
 * it. `keep` says whether the waiting entry still has a use: false once it is taken, expired or unreadable.
 */
export function pendingFor(pending: string | null, planCreatedAt: string | undefined, now: number): { id: string | null; keep: boolean } {
  if (!pending) return { id: null, keep: false };
  let rec: { id?: unknown; at?: unknown };
  try {
    rec = JSON.parse(pending) as { id?: unknown; at?: unknown };
  } catch {
    return { id: null, keep: false };
  }
  if (typeof rec.id !== "string" || !COMMONS_ID.test(rec.id) || typeof rec.at !== "number" || now - rec.at > PENDING_KEEP_MS) return { id: null, keep: false };
  const made = planCreatedAt ? Date.parse(planCreatedAt) : NaN;
  if (Number.isFinite(made) && made >= rec.at - CLOCK_SKEW_MS) return { id: rec.id, keep: false };
  return { id: null, keep: true };
}

/** The address with only `from` taken out, so a reload does not offer the design again and nothing else is lost. */
export function withoutFrom(pathname: string, search: string, hash: string): string {
  const q = new URLSearchParams(search);
  q.delete("from");
  const rest = q.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}

/** This browser's flag for a design that chose "Start with bare land" (the design stage keeps it under this name). */
export const bareKey = (planId: string) => `wr-bare-${planId}`;

/**
 * What a chosen design is, read from its own view: empty (the starting page will offer the shared design), or
 * holding things already, which a shared design never replaces (its claims included).
 */
export function takeVerdict(view: { plan: { items: readonly unknown[] } }): { empty: true } | { empty: false; things: number } {
  const n = view.plan.items.length;
  return n === 0 ? { empty: true } : { empty: false, things: n };
}

/** The shared design an empty design is offered: from its address (`?from=`), else one waiting in this tab for a design begun after it. */
export function takeOffered(search: string, pending: { id: string | null }): string | null {
  const q = new URLSearchParams(search).get("from");
  if (q && COMMONS_ID.test(q)) return q;
  return pending.id;
}

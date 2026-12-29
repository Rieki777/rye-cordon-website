/*
 * The one place a wedding changes. Pure: no clock, no randomness, no storage.
 * The server and the sample wedding both call it, so they can never disagree.
 * A step goes in with who is asking, and either a new set of documents comes
 * out (with the list of which ones changed) or a StepError says why not.
 * The input documents are never touched: every document a step changes is
 * copied first.
 */

import { asksWhoComes, dateOnLand } from "./coming";
import { isGrove } from "./grove";
import { defaultLand, fitToLine, lineTrouble, spotNumbers } from "./land";
import { applyLove, LoveRefusal } from "./love/story";
import { circleOpen } from "./stages";
import { inStep, outlineAllowed, ringTrouble, scaledOutline, toOutline } from "./outline";
import { STEP_ROLES, StepError, type ItemIn, type Step } from "./steps";
import { who } from "./terms";
import {
  LIMITS,
  ROLE_KIND,
  RITE_LINES,
  VOW_PARTS,
  type Actor,
  type Claim,
  type DocName,
  type Docs,
  type Item,
  type Land,
  type Point,
  type RiteWords,
  type Seat,
  type Word,
  isLine,
  type Layer,
  type PlaceFacts,
  type PlanKind,
  type Shared,
} from "./types";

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
  /** absent means a wedding */
  kind?: PlanKind;
  /** already a couple, now marrying a land */
  together?: boolean;
  /** a land design's name */
  name?: string;
  a: { word: Word; name?: string };
  b: { word: Word; name?: string };
  /** opening words seat a wrote, if any */
  ownWords?: string;
  email?: string;
}

/* ---------------- small helpers ---------------- */

const MAX_SONGS = 200;
const MAX_GATHERINGS = 200;

/** Web addresses are never kept from elders, households and guests. */
export function stripUrls(text: string): string {
  return text
    .replace(/\b(?:https?:\/\/|www\.)\S*/gi, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .trim();
}

const isLive = (c: Claim) => !c.releasedAt;
/** Fix-S (QA2-01): only live claims fill the registry; the partners keep room of their own past the circle's share */
const claimsFull = (claims: Claim[], partner: boolean) =>
  claims.filter(isLive).length >= LIMITS.claims + (partner ? LIMITS.claimsCouple : 0);
/** Fix-S (QA2-02, 03): one guest id's share of a list */
const mine = (list: { guestId?: string }[], guestId: string | undefined) => list.filter((x) => !!guestId && x.guestId === guestId).length;
/** Fix-S: a list of history (claims let go of, offers declined) keeps only its newest `keep` old entries */
function keepNewest<T>(list: T[], old: (x: T) => string | undefined, keep: number): T[] {
  const gone = list.filter((x) => old(x) !== undefined);
  if (gone.length <= keep) return list;
  const drop = new Set(gone.sort((x, y) => (old(x)! < old(y)! ? -1 : old(x)! > old(y)! ? 1 : 0)).slice(0, gone.length - keep));
  return list.filter((x) => !drop.has(x));
}
/**
 * Fix-S: refused because this guest id has used its own share of a list, not because the design is full.
 * The server says "your-share"; anywhere else it reads as "full".
 */
export class ShareRefusal extends StepError {
  readonly key = "your-share" as const;
  constructor(list: string) {
    super("full", `your share of ${list}`);
  }
}

/**
 * Fix-S (nit 4): refused because as many rhymes are hidden as are kept; nothing is trimmed to make room.
 * The server says "hidden-full"; anywhere else it reads as "full".
 */
export class HiddenFull extends StepError {
  readonly key = "hidden-full" as const;
  constructor() {
    super("full", "hidden rhymes");
  }
}

/** Lane GROVE: refused because the design already has its family grove. The server says "has-grove"; anywhere else it reads as "full". */
export class HasGrove extends StepError {
  readonly key = "has-grove" as const;
  constructor() {
    super("full", "grove");
  }
}

/** A gift as it is stored: a date sent as null, and any text left empty, are simply absent. */
function cleanGift(g: Omit<ItemIn["gift"], "date"> & { date?: string | null }): Item["gift"] {
  const out: Item["gift"] = { open: g.open };
  if (g.talkFirst) out.talkFirst = true;
  if (g.findIt?.trim()) out.findIt = g.findIt.trim();
  if (g.date) out.date = g.date;
  if (g.note?.trim()) out.note = g.note.trim();
  return out;
}
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const sameEmail =(a: string | undefined, b: string | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
/** an id that really is a key of this plain object, never one it inherits ("constructor", "__proto__") */
const owns = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** A song's address: only http and https are kept. Anything else (javascript:, data:, file:) is refused. */
export function isWebAddress(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
const onLand = (land: Pick<Land, "widthM" | "depthM">, p: Point) =>
  p.x >= 0 && p.x <= land.widthM && p.y >= 0 && p.y <= land.depthM;
const clampTo = (land: Pick<Land, "widthM" | "depthM">, p: Point): Point => ({
  x: Math.min(Math.max(p.x, 0), land.widthM),
  y: Math.min(Math.max(p.y, 0), land.depthM),
});

/** How many of an item nobody holds yet. Pending claims count as held. */
function leftOf(item: Item, claims: Claim[]): number {
  const held = claims.filter((c) => c.itemId === item.id && isLive(c)).reduce((n, c) => n + c.qty, 0);
  return item.qty - held;
}

function freshDocs(wid: string, now: string): Docs {
  return {
    plan: {
      v: 1,
      id: wid,
      createdAt: now,
      updatedAt: now,
      couple: {
        seats: { a: { word: "God", joined: false }, b: { word: "Goddess", joined: false } },
      },
      // a new design begins on a soft, irregular, oblong piece of land of about a hectare: never a square
      land: {
        mode: "have",
        hemisphere: "N",
        climate: "temperate",
        upIs: "N",
        places: [],
        ...defaultLand(wid),
      },
      items: [],
      notes: [],
      elders: { suggestions: [] },
      // in the books one of the two tells the land, and the other sets the crown
      settings: { showNames: true, speakers: ["a"], crowning: "b", familyDay: "08-29", holidays: false },
    },
    circle: { v: 1, households: [], claims: [], offers: [], rhymes: [], songs: [], gatherings: [] },
    day: { v: 1, order: [], phase: "before", at: 0, arrived: [], planted: [], eve: {} },
    after: { v: 1, journal: [] },
    priv: {
      v: 1,
      emails: {},
      guestEmails: {},
      reflections: {},
      addons: {},
      gens: { a: 1, b: 1, invite: 1, elder: 1, guest: 0, households: {} },
    },
  };
}

/** A fresh wedding: seat a has joined, the land is an empty temperate hectare. */
export function newDocs(wid: string, input: NewWedding, ctx: ApplyCtx): Docs {
  const d = freshDocs(wid, ctx.now);
  d.plan.couple.seats.a = { word: input.a.word, joined: true };
  if (input.a.name?.trim()) d.plan.couple.seats.a.name = input.a.name.trim();
  if (input.ownWords?.trim()) d.plan.couple.seats.a.ownWords = input.ownWords.trim();
  d.plan.couple.seats.b = { word: input.b.word, joined: false };
  if (input.b.name?.trim()) d.plan.couple.seats.b.name = input.b.name.trim();
  if (input.email?.trim()) d.priv.emails.a = input.email.trim();
  if (input.kind === "land") d.plan.kind = "land";
  if (input.together) d.plan.couple.together = true;
  if (input.name?.trim()) d.plan.name = input.name.trim().slice(0, LIMITS.name);
  return d;
}

/** Mark a design as shared with everyone, or as private again (null). The commons route calls this after it has written or removed the public copy. */
export function withShared(docs: Docs, shared: Shared | null, ctx: ApplyCtx): Docs {
  const plan = structuredClone(docs.plan);
  if (shared) plan.shared = shared;
  else delete plan.shared;
  plan.v += 1;
  plan.updatedAt = ctx.now;
  return { ...docs, plan };
}

/**
 * Keep what the open data says about this place (or forget it, with null).
 * The place lookup route calls this. Where the couple had not yet chosen, the
 * facts also fill in the hemisphere, climate, zone, ecoregion name and wind;
 * anything they chose themselves is left as they chose it, unless `fill` says
 * to replace it.
 */
export function withPlaceFacts(
  docs: Docs,
  facts: PlaceFacts | null,
  fill: { climate?: Land["climate"]; replace?: boolean },
  ctx: ApplyCtx,
): Docs {
  const plan = structuredClone(docs.plan);
  const land = plan.land;
  if (!facts) {
    delete land.facts;
  } else {
    land.facts = facts;
    land.hemisphere = facts.lat < 0 ? "S" : "N";
    if (fill.climate && (fill.replace || !docs.plan.land.facts)) land.climate = fill.climate;
    if (facts.zone !== undefined && (fill.replace || land.zone === undefined)) land.zone = Math.min(13, Math.max(1, Math.round(facts.zone)));
    if (facts.ecoregion && (fill.replace || !land.ecoregion)) land.ecoregion = facts.ecoregion.slice(0, LIMITS.name);
    if (facts.windFrom && (fill.replace || !land.windFrom)) land.windFrom = facts.windFrom;
    if (facts.slopeFaces && (fill.replace || !land.slopeFaces)) land.slopeFaces = facts.slopeFaces;
  }
  plan.v += 1;
  plan.updatedAt = ctx.now;
  return { ...docs, plan };
}

/**
 * Lay a new ground picture under the map, or take it away (null). The upload
 * route calls this after it has stored the picture. It starts stretched across
 * the land's width; the couple then set its true scale by measuring two points.
 */
export function withLandImage(docs: Docs, img: { id: string; pxW: number; pxH: number } | null, ctx: ApplyCtx): Docs {
  const plan = structuredClone(docs.plan);
  if (img) {
    plan.land.image = { id: img.id, pxW: img.pxW, pxH: img.pxH, at: { x: 0, y: 0 }, mPerPx: plan.land.widthM / img.pxW, fade: 0.9, scaled: false };
  } else {
    delete plan.land.image;
  }
  plan.v += 1;
  plan.updatedAt = ctx.now;
  return { ...docs, plan };
}

/** The second partner opens their invite: seat b joins. */
export function joinSeatB(docs: Docs, ctx: ApplyCtx): Docs {
  const plan = structuredClone(docs.plan);
  plan.couple.seats.b.joined = true;
  plan.v += 1;
  plan.updatedAt = ctx.now;
  return { ...docs, plan };
}

/* ---------------- applying a step ---------------- */

/** Apply one step, or throw a StepError. Never mutates its input. */
export function applyStep(docs: Docs, step: Step, actor: Actor, ctx: ApplyCtx): Applied {
  if (!STEP_ROLES[step.step]?.includes(actor.role)) throw new StepError("not-allowed", step.step);

  // Copy a document the first time a step wants to change it.
  const changed = new Set<DocName>();
  const out: Docs = { ...docs };
  function mut<K extends DocName>(name: K): Docs[K] {
    if (!changed.has(name)) {
      changed.add(name);
      out[name] = structuredClone(docs[name]);
    }
    return out[name];
  }

  const isPartner = actor.role === "partner";
  const seat = (): Seat => {
    if (!actor.seat) throw new StepError("not-allowed", "no seat");
    return actor.seat;
  };
  const clean = (text: string): string => (isPartner ? text.trim() : stripUrls(text));
  const needText = (text: string): string => {
    const t = clean(text);
    if (!t) throw new StepError("bad", "empty text");
    return t;
  };
  const point = (p: Point, land: Pick<Land, "widthM" | "depthM"> = docs.plan.land): Point => {
    if (!onLand(land, p)) throw new StepError("bad", "off the land");
    return { x: p.x, y: p.y };
  };
  const findItem = (id: string) => docs.plan.items.find((i) => i.id === id);
  const itemOrThrow = (id: string) => {
    const it = findItem(id);
    if (!it) throw new StepError("not-found", "item");
    return it;
  };

  /** does this actor hold this claim? */
  const holds = (c: Claim) =>
    (!!actor.guestId && c.guestId === actor.guestId) || (!!actor.householdId && c.householdId === actor.householdId);

  const liveClaim = (id: string) => {
    const c = docs.circle.claims.find((x) => x.id === id && isLive(x));
    if (!c) throw new StepError("not-found", "claim");
    return c;
  };

  /** after items are taken away: nothing points at them any more (a partner, a small plant, a note, a spot, a wish) */
  function forgetItems(gone: Set<string>) {
    if (!gone.size) return;
    const plan = mut("plan");
    for (const i of plan.items) {
      if (i.partnerOf && gone.has(i.partnerOf)) delete i.partnerOf;
      if (i.companionOf && gone.has(i.companionOf)) delete i.companionOf;
    }
    for (const n of plan.notes) if (n.itemId && gone.has(n.itemId)) delete n.itemId;
    for (const s of plan.elders.suggestions) if (s.itemId && gone.has(s.itemId)) delete s.itemId;
    const day = docs.day;
    const any = (id: string) => day.order.includes(id) || (!!day.spots && owns(day.spots, id)) || day.planted.includes(id);
    if (Array.from(gone).some(any)) {
      const d = mut("day");
      d.order = d.order.filter((x) => !gone.has(x));
      if (d.spots) for (const id of Array.from(gone)) delete d.spots[id];
      d.planted = d.planted.filter((x) => !gone.has(x));
    }
    if (docs.circle.households.some((h) => h.wishItemId && gone.has(h.wishItemId))) {
      for (const h of mut("circle").households) if (h.wishItemId && gone.has(h.wishItemId)) delete h.wishItemId;
    }
  }

  /** release a claim inside the working copy */
  function releaseClaim(id: string) {
    const circle = mut("circle");
    const c = circle.claims.find((x) => x.id === id)!;
    c.releasedAt = ctx.now;
    // Fix-S (QA2-01): released claims are history only; keep the newest so the list stays bounded
    circle.claims = keepNewest(circle.claims, (x) => x.releasedAt, LIMITS.releasedKept);
    if (docs.day.arrived.includes(id)) mut("day").arrived = docs.day.arrived.filter((x) => x !== id);
    if (owns(docs.priv.guestEmails, id)) delete mut("priv").guestEmails[id];
  }

  /** build a stored item from what a partner sent */
  function makeItem(src: ItemIn, land: Pick<Land, "widthM" | "depthM">, ids: Set<string>): Item {
    const it: Item = {
      id: ctx.id(),
      role: src.role,
      label: src.label.trim(),
      qty: src.qty,
      when: src.when,
      gift: cleanGift(src.gift),
      touchedBy: seat(),
      touchedAt: ctx.now,
    };
    if (src.plantId) it.plantId = src.plantId;
    if (src.custom) it.custom = { ...src.custom };
    if (src.at) it.at = point(src.at, land);
    if (src.row) it.row = point(src.row, land);
    if (src.area) it.area = { ...src.area };
    if (isLine(src.role)) {
      if (!src.path) throw new StepError("bad", "a line needs its points");
      it.path = src.path.map((p) => point(p, land));
      it.at = it.path[0];
      delete it.row;
      delete it.area;
    }
    if (src.role === "layer-plant") {
      if (!src.layer) throw new StepError("bad", "which layer");
      it.layer = src.layer as Layer;
    }
    if (src.growing) it.growing = src.growing;
    if (src.look && (src.role === "house" || src.role === "building")) it.look = src.look;
    if (src.windows?.length) it.windows = Array.from(new Set(src.windows)) as Item["windows"];
    if (src.style && src.role === "garden") it.style = src.style;
    if (src.mix?.length) it.mix = Array.from(new Set(src.mix));
    if (src.round) it.round = src.round;
    if (src.variety) it.variety = src.variety;
    if (src.size) it.size = src.size;
    if (src.childName) it.childName = src.childName;
    if (src.remembrance && ROLE_KIND[src.role] === "plant") it.remembrance = true;
    if (src.partnerOf && ids.has(src.partnerOf)) it.partnerOf = src.partnerOf;
    if (src.companionOf && ids.has(src.companionOf)) it.companionOf = src.companionOf;
    // lane GROVE: only a named area can be the family grove
    if (src.grove && src.role === "zone") it.grove = true;
    if (src.outline) giveShape(it, src.outline, land);
    return it;
  }

  /**
   * Lane 4: a shape of its own (shared/wedding/outline.ts). Only things that may have one, with a spot, and a ring that
   * is large enough and does not cross itself. `at` becomes the middle of its box and `area` the box, kept in step.
   */
  function giveShape(it: Item, outline: Point[], land: Pick<Land, "widthM" | "depthM">) {
    if (!outlineAllowed(it) || !it.at) throw new StepError("bad", "outline role");
    const at = it.at;
    // every point of a shape stands on the land: a shape that fits is moved in whole, one larger than the land is cut to
    // its edge (so its box never passes the land's size either)
    let ring = outline.map((q) => ({ x: at.x + q.x, y: at.y + q.y }));
    const xs = ring.map((q) => q.x);
    const ys = ring.map((q) => q.y);
    const nudge = (lo: number, hi: number, size: number) => (hi - lo > size ? 0 : lo < 0 ? -lo : hi > size ? size - hi : 0);
    const dx = nudge(Math.min(...xs), Math.max(...xs), land.widthM);
    const dy = nudge(Math.min(...ys), Math.max(...ys), land.depthM);
    ring = ring.map((q) => clampTo(land, { x: q.x + dx, y: q.y + dy }));
    const trouble = ringTrouble(ring);
    if (trouble) throw new StepError("bad", `outline ${trouble}`);
    const s = toOutline(ring);
    it.at = s.at;
    it.area = s.area;
    it.outline = s.outline;
  }

  /**
   * Build a batch of items. Inside a batch, an item may point at another by
   * its place in the list ("bk000", "bk001", ...), which is how the starter
   * layout from the books links a fruit tree to its partner before either
   * has a real id.
   */
  function makeMany(list: ItemIn[], land: Pick<Land, "widthM" | "depthM">, known: Set<string>): Item[] {
    const made = list.map((src) => makeItem({ ...src, partnerOf: undefined, companionOf: undefined }, land, known));
    const resolve = (key: string | undefined): string | undefined => {
      if (!key) return undefined;
      const m = /^bk(\d{3})$/.exec(key);
      if (m) return made[Number(m[1])]?.id;
      return known.has(key) ? key : undefined;
    };
    list.forEach((src, i) => {
      const partner = resolve(src.partnerOf);
      const tree = resolve(src.companionOf);
      if (partner && partner !== made[i].id) made[i].partnerOf = partner;
      if (tree && tree !== made[i].id) made[i].companionOf = tree;
    });
    return made;
  }

  let id: string | undefined;
  let deleteNow = false;

  switch (step.step) {
    /* ---- the couple ---- */
    case "couple.set": {
      // the other seat's word, name and opening words may be set for them only until they join;
      // after that each writes their own
      if (step.seat !== seat() && docs.plan.couple.seats[step.seat].joined) {
        if (step.word !== undefined || step.name !== undefined || step.ownWords !== undefined) {
          throw new StepError("not-allowed", "their own name, word and opening words");
        }
      }
      const s = mut("plan").couple.seats[step.seat];
      if (step.word) s.word = step.word;
      if (step.name !== undefined) {
        const n = step.name?.trim();
        if (n) s.name = n;
        else delete s.name;
      }
      if (step.ownWords !== undefined) {
        const w = step.ownWords?.trim();
        if (w) s.ownWords = w;
        else delete s.ownWords;
      }
      if (step.vows) {
        // each partner writes their own words, never the other's
        if (step.seat !== seat()) throw new StepError("not-allowed", "their own words");
        const vows = { ...(s.vows ?? {}) };
        for (const part of VOW_PARTS) {
          const v = step.vows[part];
          if (v === undefined) continue;
          if (v?.trim()) vows[part] = v.trim();
          else delete vows[part];
        }
        if (Object.keys(vows).length) s.vows = vows;
        else delete s.vows;
      }
      if (step.rite) {
        // the rite's lines, who asks for their family and what they will add are each partner's own too
        if (step.seat !== seat()) throw new StepError("not-allowed", "their own words");
        const { lines, asks, adds } = step.rite;
        const kept = { ...(s.rite?.lines ?? {}) };
        for (const key of RITE_LINES) {
          const v = lines?.[key];
          if (v === undefined) continue;
          if (v?.trim()) kept[key] = v.trim();
          else delete kept[key];
        }
        const rite: RiteWords = {};
        if (Object.keys(kept).length) rite.lines = kept;
        const by = asks === undefined ? s.rite?.asks : asks?.trim();
        if (by) rite.asks = by;
        const more = adds === undefined ? s.rite?.adds : adds?.trim();
        if (more) rite.adds = more;
        if (Object.keys(rite).length) s.rite = rite;
        else delete s.rite;
      }
      break;
    }
    case "couple.story": {
      const c = mut("plan").couple;
      if (step.howWeMet !== undefined) {
        const t = step.howWeMet?.trim();
        if (t) c.howWeMet = t;
        else delete c.howWeMet;
      }
      if (step.children !== undefined) c.children = step.children;
      break;
    }

    case "plan.plantingDay": {
      if (docs.plan.kind !== "land") throw new StepError("bad", "a wedding already has its day");
      if (!step.on && docs.circle.claims.some(isLive)) throw new StepError("has-claims", "planting day");
      const plan = mut("plan");
      if (step.on) plan.plantingDay = true;
      else {
        delete plan.plantingDay;
        // every choice was let go before the day could be called off, and what people said about coming goes with the day
        // too: a day called again asks everyone afresh
        if (docs.circle.households.some((h) => h.coming)) for (const h of mut("circle").households) delete h.coming;
      }
      break;
    }
    case "gifts.openFirst": {
      // Only the plants of the first planting open: a house, a pond or a path is not something a household carries in,
      // and what waits for a later season is called on its own day. What is already open keeps its own choices.
      const plan = mut("plan");
      for (const it of plan.items) {
        if (ROLE_KIND[it.role] !== "plant" || it.when !== "day" || it.gift.open) continue;
        it.gift = cleanGift({ ...it.gift, open: true });
        it.touchedBy = seat();
        it.touchedAt = ctx.now;
      }
      break;
    }
    /* ---- lane LOC: the kept fit ---- */
    case "land.fit": {
      const plan = mut("plan");
      if (step.fit === null) delete plan.land.fit;
      else {
        const f = step.fit;
        plan.land.fit = { v: 1, lat0: f.lat0, lon0: f.lon0, mx: f.mx, my: f.my, k: f.k, theta: f.theta, sepM: f.sepM, ...(f.accM !== undefined ? { accM: f.accM } : {}), at: ctx.now };
      }
      break;
    }
    case "plan.name": {
      const plan = mut("plan");
      if (step.name?.trim()) plan.name = step.name.trim();
      else delete plan.name;
      break;
    }

    /* ---- the land ---- */
    case "land.set": {
      const plan = mut("plan");
      const land = plan.land;
      if (step.mode) land.mode = step.mode;
      if (step.widthM !== undefined) land.widthM = step.widthM;
      if (step.depthM !== undefined) land.depthM = step.depthM;
      if (step.hemisphere) land.hemisphere = step.hemisphere;
      if (step.climate) land.climate = step.climate;
      if (step.upIs) land.upIs = step.upIs as Land["upIs"];
      if (step.zone !== undefined) {
        if (step.zone === null) delete land.zone;
        else land.zone = step.zone;
      }
      for (const k of ["slopeFaces", "waterRunsTo", "windFrom"] as const) {
        const v = step[k];
        if (v === undefined) continue;
        if (v === null) delete land[k];
        else land[k] = v as Land["slopeFaces"];
      }
      // anything that no longer fits on a smaller land is brought back onto it
      for (const it of plan.items) {
        if (it.at) it.at = clampTo(land, it.at);
        if (it.row) it.row = clampTo(land, it.row);
      }
      for (const it of plan.items) if (it.path) it.path = it.path.map((p) => clampTo(land, p));
      for (const n of plan.notes) n.at = clampTo(land, n.at);
      for (const s of plan.elders.suggestions) s.at = clampTo(land, s.at);
      land.gate = clampTo(land, land.gate);
      if (step.boundary !== undefined) {
        if (step.boundary === null) {
          delete land.boundary;
          delete land.boundarySoft;
        } else {
          land.boundary = step.boundary.map((p) => clampTo(land, p));
          // a line someone draws or moves is theirs: it keeps its true corners unless they ask for the curve
          if (step.boundarySoft) land.boundarySoft = true;
          else delete land.boundarySoft;
        }
      } else if (land.boundary) {
        land.boundary = land.boundary.map((p) => clampTo(land, p));
      }
      if (step.boundary === undefined && step.boundarySoft !== undefined && land.boundary) {
        if (step.boundarySoft) land.boundarySoft = true;
        else delete land.boundarySoft;
      }
      if (step.ecoregion !== undefined) {
        if (step.ecoregion?.trim()) land.ecoregion = step.ecoregion.trim();
        else delete land.ecoregion;
      }
      if (step.image !== undefined) {
        if (step.image === null) delete land.image;
        else if (land.image) {
          const im = step.image;
          if (im.at) land.image.at = { x: im.at.x, y: im.at.y };
          if (im.mPerPx !== undefined) land.image.mPerPx = im.mPerPx;
          if (im.fade !== undefined) land.image.fade = im.fade;
          if (im.scaled !== undefined) land.image.scaled = im.scaled;
        }
      }
      // lane 2: a line that crosses itself, or leaves no room inside it, is no land's line. A new line is checked as it will stand;
      // a smaller frame may not squeeze a line that had room into one that has none. A line saved before this check is left alone.
      if (step.boundary && land.boundary && lineTrouble(land.boundary, !!land.boundarySoft)) throw new StepError("bad", `boundary ${lineTrouble(land.boundary, !!land.boundarySoft)}`);
      if (step.boundary === undefined && land.boundary && docs.plan.land.boundary && !lineTrouble(docs.plan.land.boundary, !!docs.plan.land.boundarySoft) && lineTrouble(land.boundary, !!land.boundarySoft)) throw new StepError("bad", "boundary no-room");
      if (step.gate) land.gate = point(step.gate, land);
      // lane 2: a change to the line, the frame or the gate takes the edge with it: the gate onto the line, the living fence
      // along it, and anything left outside in (land.ts, fitToLine). A change to anything else leaves the land's edge alone.
      if (step.boundary !== undefined || step.widthM !== undefined || step.depthM !== undefined || step.gate !== undefined) {
        const claims = docs.circle.claims;
        const held = (id: string) => claims.filter((c) => c.itemId === id && isLive(c)).reduce((n, c) => n + c.qty, 0);
        const fit = fitToLine(docs.plan.land, land, plan.items, held, { id: ctx.id, by: seat(), at: ctx.now, most: LIMITS.items });
        plan.items = fit.items;
        land.gate = fit.gate;
        forgetItems(new Set(fit.report.removed));
        // lane 4: a smaller frame keeps every shape of its own on the land, as a drawing or a move does; one that can no longer
        // keep a shape at all (cut to a sliver) is left as the box it was, within the land, and the design stage says so by
        // name (edgeWords); Undo of the change brings the shape back
        if (step.widthM !== undefined || step.depthM !== undefined)
          for (const it of plan.items) {
            if (!it.outline || !it.at) continue;
            try {
              giveShape(it, it.outline, land);
            } catch {
              delete it.outline;
              if (it.area) it.area = { w: Math.min(it.area.w, land.widthM), h: Math.min(it.area.h, land.depthM) };
            }
          }
      }
      break;
    }
    case "place.add": {
      const places = mut("plan").land.places;
      if (places.length >= LIMITS.places) throw new StepError("full", "places");
      id = ctx.id();
      const p: Land["places"][number] = { id, name: step.name };
      if (step.note) p.note = step.note;
      if (step.felt) p.felt = step.felt;
      places.push(p);
      break;
    }
    case "place.update": {
      if (!docs.plan.land.places.some((p) => p.id === step.id)) throw new StepError("not-found", "place");
      const p = mut("plan").land.places.find((x) => x.id === step.id)!;
      if (step.name) p.name = step.name;
      if (step.note !== undefined) p.note = step.note;
      if (step.felt !== undefined) p.felt = step.felt;
      if (step.knewOn !== undefined) {
        if (step.knewOn) p.knewOn = step.knewOn;
        else delete p.knewOn;
      }
      break;
    }
    case "place.visit": {
      const was = docs.plan.land.places.find((p) => p.id === step.id);
      if (!was) throw new StepError("not-found", "place");
      if ((was.visits?.length ?? 0) >= LIMITS.visits) throw new StepError("full", "visits");
      const p = mut("plan").land.places.find((x) => x.id === step.id)!;
      const visits = [...(p.visits ?? []), { date: step.date, ...(step.note?.trim() ? { note: step.note.trim() } : {}) }];
      visits.sort((a, b) => a.date.localeCompare(b.date));
      p.visits = visits;
      break;
    }
    case "place.unvisit": {
      const was = docs.plan.land.places.find((p) => p.id === step.id);
      if (!was?.visits?.[step.index]) throw new StepError("not-found", "visit");
      const p = mut("plan").land.places.find((x) => x.id === step.id)!;
      p.visits = (p.visits ?? []).filter((_, i) => i !== step.index);
      if (!p.visits.length) delete p.visits;
      break;
    }
    case "place.remove": {
      if (!docs.plan.land.places.some((p) => p.id === step.id)) throw new StepError("not-found", "place");
      const land = mut("plan").land;
      land.places = land.places.filter((p) => p.id !== step.id);
      break;
    }
    case "place.choose": {
      if (step.id !== null && !docs.plan.land.places.some((p) => p.id === step.id)) throw new StepError("not-found", "place");
      for (const p of mut("plan").land.places) {
        if (p.id === step.id) p.chosen = true;
        else delete p.chosen;
      }
      break;
    }

    /* ---- the design ---- */
    case "item.add": {
      if (docs.plan.items.length + 1 > LIMITS.items) throw new StepError("full", "items");
      // lane GROVE: a design has one family grove. A second one placed (the first one's answer was lost, or the other partner
      // was as quick) is refused here. What comes many at once (a starter, a shared design, an undo) is taken as it is, so a
      // design from before this rule that holds two keeps both
      if (step.item.grove && step.item.role === "zone" && docs.plan.items.some(isGrove)) throw new HasGrove();
      const item = makeItem(step.item, docs.plan.land, new Set(docs.plan.items.map((i) => i.id)));
      mut("plan").items.push(item);
      id = item.id;
      break;
    }
    case "item.addMany": {
      if (docs.plan.items.length + step.items.length > LIMITS.items) throw new StepError("full", "items");
      const known = new Set(docs.plan.items.map((i) => i.id));
      const made = makeMany(step.items, docs.plan.land, known);
      mut("plan").items.push(...made);
      break;
    }
    case "item.update": {
      const old = itemOrThrow(step.id);
      const p = step.patch;
      if (p.qty !== undefined) {
        const held = docs.circle.claims.filter((c) => c.itemId === old.id && isLive(c)).reduce((n, c) => n + c.qty, 0);
        if (p.qty < held) throw new StepError("has-claims", "qty");
      }
      const at = p.at ? point(p.at) : undefined;
      const row = p.row ? point(p.row) : undefined;
      const known = new Set(docs.plan.items.filter((i) => i.id !== old.id).map((i) => i.id));
      const it = mut("plan").items.find((i) => i.id === step.id)!;
      const { gift, partnerOf, companionOf, at: _at, row: _row, path, layer, role, outline, ...rest } = p;
      const box = it.area;
      // what an item is stays what it is, except among the plants and among the places that share a shape
      if (role && role !== it.role) {
        if (isLine(role) !== isLine(it.role) || (role === "layer-plant") !== (it.role === "layer-plant")) throw new StepError("bad", "role");
        it.role = role;
      }
      Object.assign(it, rest);
      if (at) it.at = at;
      if (row) it.row = row;
      if (isLine(it.role)) {
        if (path) it.path = path.map((q) => point(q));
        else if (at && it.path) {
          // moving a line moves every point of it
          const dx = at.x - it.path[0].x;
          const dy = at.y - it.path[0].y;
          it.path = it.path.map((q) => clampTo(docs.plan.land, { x: q.x + dx, y: q.y + dy }));
        }
        if (it.path) it.at = it.path[0];
      }
      if (layer !== undefined && it.role === "layer-plant") it.layer = layer as Layer;
      // lane 4: a new shape replaces the old (null takes it away); a new size stretches the shape to it; a thing that may not have one loses it;
      // a shape moved or stretched still stands wholly on the land
      if (outline === null) delete it.outline;
      else if (outline) giveShape(it, outline, docs.plan.land);
      else if (it.outline && !outlineAllowed(it)) delete it.outline;
      else if (it.outline && box && rest.area && (rest.area.w !== box.w || rest.area.h !== box.h)) giveShape(it, scaledOutline(it.outline, rest.area.w / (box.w || 1), rest.area.h / (box.h || 1)), docs.plan.land);
      else if (it.outline && at) giveShape(it, it.outline, docs.plan.land);
      // a remembrance is kept only as true, and only on a plant
      if (!it.remembrance || ROLE_KIND[it.role] !== "plant") delete it.remembrance;
      // lane GROVE: the grove mark is kept only as true, and only on a named area
      if (!it.grove || it.role !== "zone") delete it.grove;
      if (it.style && it.role !== "garden") delete it.style;
      if (it.mix) {
        it.mix = Array.from(new Set(it.mix));
        if (!it.mix.length) delete it.mix;
      }
      if (gift) it.gift = cleanGift({ ...it.gift, ...gift });
      if (partnerOf !== undefined) {
        if (known.has(partnerOf)) it.partnerOf = partnerOf;
        else delete it.partnerOf;
      }
      if (companionOf !== undefined) {
        if (known.has(companionOf)) it.companionOf = companionOf;
        else delete it.companionOf;
      }
      it.touchedBy = seat();
      it.touchedAt = ctx.now;
      break;
    }
    case "item.remove": {
      itemOrThrow(step.id);
      if (docs.circle.claims.some((c) => c.itemId === step.id && isLive(c))) throw new StepError("has-claims", "item");
      const plan = mut("plan");
      plan.items = plan.items.filter((i) => i.id !== step.id);
      forgetItems(new Set([step.id]));
      break;
    }
    case "items.replace": {
      if (docs.circle.claims.some(isLive)) throw new StepError("has-claims", "items");
      if (step.items.length > LIMITS.items) throw new StepError("full", "items");
      const made = makeMany(step.items, docs.plan.land, new Set<string>());
      const plan = mut("plan");
      plan.items = made;
      for (const n of plan.notes) delete n.itemId;
      for (const s of plan.elders.suggestions) delete s.itemId;
      const d = mut("day");
      d.order = [];
      delete d.spots;
      d.planted = [];
      if (docs.circle.households.some((h) => h.wishItemId)) {
        for (const h of mut("circle").households) delete h.wishItemId;
      }
      break;
    }

    /* ---- notes on the map ---- */
    case "note.add": {
      const plan = mut("plan");
      if (plan.notes.length >= LIMITS.notes) throw new StepError("full", "notes");
      const at = point(step.at);
      if (step.itemId) itemOrThrow(step.itemId);
      id = ctx.id();
      plan.notes.push({
        id,
        at,
        ...(step.itemId ? { itemId: step.itemId } : {}),
        by: seat(),
        text: step.text,
        createdAt: ctx.now,
        replies: [],
      });
      break;
    }
    case "note.reply": {
      if (!docs.plan.notes.some((n) => n.id === step.id)) throw new StepError("not-found", "note");
      // Fix-S (QA2-04): a note's replies have a ceiling
      if (docs.plan.notes.find((n) => n.id === step.id)!.replies.length >= LIMITS.replies) throw new StepError("full", "replies");
      mut("plan").notes.find((n) => n.id === step.id)!.replies.push({ by: seat(), text: step.text, at: ctx.now });
      break;
    }
    case "note.agree": {
      if (!docs.plan.notes.some((n) => n.id === step.id)) throw new StepError("not-found", "note");
      const n = mut("plan").notes.find((x) => x.id === step.id)!;
      if (step.agreed) n.agreedAt = ctx.now;
      else delete n.agreedAt;
      break;
    }
    case "note.remove": {
      if (!docs.plan.notes.some((n) => n.id === step.id)) throw new StepError("not-found", "note");
      const plan = mut("plan");
      plan.notes = plan.notes.filter((n) => n.id !== step.id);
      break;
    }

    /* ---- the elders ---- */
    case "suggestion.add": {
      if (docs.plan.elders.suggestions.length >= LIMITS.suggestions) throw new StepError("full", "suggestions");
      const at = point(step.at);
      const name = needText(step.name);
      const text = needText(step.text);
      id = ctx.id();
      mut("plan").elders.suggestions.push({
        id,
        at,
        ...(step.itemId && findItem(step.itemId) ? { itemId: step.itemId } : {}),
        name,
        text,
        createdAt: ctx.now,
      });
      break;
    }
    case "suggestion.decide": {
      if (!docs.plan.elders.suggestions.some((s) => s.id === step.id)) throw new StepError("not-found", "suggestion");
      mut("plan").elders.suggestions.find((s) => s.id === step.id)!.decided = step.accept ? "accepted" : "declined";
      break;
    }
    case "elders.bless": {
      const e = mut("plan").elders;
      if (step.blessed) e.blessedAt = ctx.now;
      else delete e.blessedAt;
      break;
    }

    /* ---- settings ---- */
    case "settings.set": {
      const s = mut("plan").settings;
      if (step.showNames !== undefined) s.showNames = step.showNames;
      if (step.speakers) s.speakers = Array.from(new Set(step.speakers));
      if (step.crowning) s.crowning = step.crowning;
      if (step.familyDay) s.familyDay = step.familyDay;
      if (step.holidays !== undefined) s.holidays = step.holidays;
      if (step.forWhom !== undefined) {
        if (step.forWhom?.trim()) s.forWhom = step.forWhom.trim();
        else delete s.forWhom;
      }
      // lane NUDGE: the weekly rest day
      if (step.restDay !== undefined) {
        if (step.restDay === null) delete s.restDay;
        else s.restDay = step.restDay;
      }
      break;
    }

    /* ---- households ---- */
    case "household.add": {
      // a land design asks its households only once it has called a planting day
      if (!circleOpen(docs.plan)) throw new StepError("not-allowed", "a land design asks its households for a planting day");
      if (docs.circle.households.length >= LIMITS.households) throw new StepError("full", "households");
      id = ctx.id();
      const h: Docs["circle"]["households"][number] = { id, name: step.name, praise: step.praise };
      if (step.wishItemId && findItem(step.wishItemId)) h.wishItemId = step.wishItemId;
      mut("circle").households.push(h);
      mut("priv").gens.households[id] = 1;
      break;
    }
    case "household.update": {
      if (!docs.circle.households.some((h) => h.id === step.id)) throw new StepError("not-found", "household");
      if (step.wishItemId) itemOrThrow(step.wishItemId);
      const h = mut("circle").households.find((x) => x.id === step.id)!;
      if (step.name) h.name = step.name;
      if (step.praise) h.praise = step.praise;
      if (step.wishItemId !== undefined) {
        if (step.wishItemId === null) delete h.wishItemId;
        else h.wishItemId = step.wishItemId;
      }
      break;
    }
    case "household.remove": {
      if (!docs.circle.households.some((h) => h.id === step.id)) throw new StepError("not-found", "household");
      const live = docs.circle.claims.filter((c) => c.householdId === step.id && isLive(c));
      mut("circle");
      for (const c of live) releaseClaim(c.id);
      out.circle.households = out.circle.households.filter((h) => h.id !== step.id);
      if (owns(docs.priv.gens.households, step.id)) delete mut("priv").gens.households[step.id];
      break;
    }
    case "household.coming": {
      // a household answers for itself and no other, whatever id it sends
      if (!isPartner && step.id !== actor.householdId) throw new StepError("not-yours", "household");
      const was = docs.circle.households.find((h) => h.id === step.id);
      if (!was) throw new StepError("not-found", "household");
      // the question is there once the day has a date, until that day has gone by
      const date = docs.day.date;
      if (!date || !asksWhoComes(docs.plan, docs.day, dateOnLand(docs.plan.land.facts?.lon, ctx.now))) throw new StepError("not-found", "nobody is asked about the day now");
      // a day that moved while their page was open: what they said is of the day they read, so they are asked about the new one
      const day = step.day ?? date;
      const had = was.coming;
      // the same answer again is no change, so a second tap or a step sent twice moves nothing; and an answer to the day as
      // it is stands, whatever another phone still says of the earlier one
      if (had && (had.day === day ? had.people === step.people : had.day === date)) break;
      mut("circle").households.find((h) => h.id === step.id)!.coming = { people: step.people, day };
      break;
    }

    /* ---- claims ---- */
    case "claim.add": {
      const item = itemOrThrow(step.itemId);
      // R-21: a healing whole is made together on the day, never brought: no claim on one, even one left open by old data
      if (item.role === "healing") throw new StepError("not-allowed", "healing-whole");
      if (!item.gift.open) throw new StepError("not-allowed", "gift is not open");
      if (claimsFull(docs.circle.claims, isPartner)) throw new StepError("full", "claims");
      if (step.qty > leftOf(item, docs.circle.claims)) throw new StepError("taken", "qty");
      const name = needText(step.name);
      const note = step.note ? clean(step.note) : "";
      const claim: Claim = {
        id: ctx.id(),
        itemId: item.id,
        guestId: actor.guestId,
        name,
        qty: step.qty,
        createdAt: ctx.now,
      };
      if (note) claim.note = note;
      if (isPartner) {
        claim.byCouple = true;
        claim.guestId = "couple";
        if (step.forHouseholdId && docs.circle.households.some((h) => h.id === step.forHouseholdId)) {
          claim.householdId = step.forHouseholdId;
        }
      } else {
        if (actor.role === "household") {
          if (!actor.householdId || !docs.circle.households.some((h) => h.id === actor.householdId)) {
            throw new StepError("not-allowed", "household");
          }
          claim.householdId = actor.householdId;
        }
        if (item.gift.talkFirst) claim.pending = true;
      }
      mut("circle").claims.push(claim);
      if (step.email) mut("priv").guestEmails[claim.id] = step.email;
      id = claim.id;
      break;
    }
    case "claim.release": {
      const c = liveClaim(step.id);
      if (!isPartner && !holds(c)) throw new StepError("not-yours", "claim");
      releaseClaim(c.id);
      break;
    }
    case "claim.confirm": {
      const c = liveClaim(step.id);
      if (step.yes) {
        delete mut("circle").claims.find((x) => x.id === c.id)!.pending;
      } else {
        releaseClaim(c.id);
      }
      break;
    }
    case "claim.mine": {
      // On a new phone: "this one is mine". It may never seize a claim that belongs to a live other person:
      // a household's claim only to a session of that same household; a claim made through the open guest
      // link only with the email that was kept for it (the couple can set one with claim.email); nothing else.
      const c = liveClaim(step.id);
      if (!sameName(c.name, step.name)) throw new StepError("not-yours", "claim");
      if (c.householdId) {
        if (actor.role !== "household" || actor.householdId !== c.householdId) throw new StepError("not-yours", "claim");
      } else {
        const kept = owns(docs.priv.guestEmails, c.id) ? docs.priv.guestEmails[c.id] : undefined;
        if (c.byCouple || actor.role !== "guest" || !sameEmail(kept, step.email)) throw new StepError("not-yours", "claim");
      }
      if (c.guestId === actor.guestId) break;
      mut("circle").claims.find((x) => x.id === c.id)!.guestId = actor.guestId;
      break;
    }
    case "claim.email": {
      // the couple keeps (or clears) the email a guest can use to say "this one is mine" on another phone
      const c = liveClaim(step.id);
      const p = mut("priv");
      if (step.email?.trim()) p.guestEmails[c.id] = step.email.trim();
      else if (owns(p.guestEmails, c.id)) delete p.guestEmails[c.id];
      break;
    }

    /* ---- offers ---- */
    case "offer.add": {
      // Fix-S (QA2-03): only offers still waiting fill the list, and one guest id has a share of its own
      if (docs.circle.offers.filter((o) => !o.declinedAt && !o.placedItemId).length >= LIMITS.offers) throw new StepError("full", "offers");
      if (mine(docs.circle.offers, actor.guestId) >= LIMITS.offersPerGuest) throw new ShareRefusal("offers");
      const name = needText(step.name);
      const text = needText(step.text);
      id = ctx.id();
      mut("circle").offers.push({
        id,
        guestId: actor.guestId,
        ...(actor.householdId ? { householdId: actor.householdId } : {}),
        name,
        text,
        createdAt: ctx.now,
      });
      break;
    }
    case "offer.place": {
      const offer = docs.circle.offers.find((o) => o.id === step.id);
      if (!offer) throw new StepError("not-found", "offer");
      const item = itemOrThrow(step.itemId);
      // R-21: an offer placed on a thing becomes a claim on it, and a healing whole is never claimed
      if (item.role === "healing") throw new StepError("not-allowed", "healing-whole");
      if (offer.placedItemId) throw new StepError("taken", "offer is placed");
      if (claimsFull(docs.circle.claims, true)) throw new StepError("full", "claims");
      if (leftOf(item, docs.circle.claims) < 1) throw new StepError("taken", "qty");
      const circle = mut("circle");
      circle.offers.find((o) => o.id === step.id)!.placedItemId = item.id;
      id = ctx.id();
      circle.claims.push({
        id,
        itemId: item.id,
        guestId: offer.guestId,
        ...(offer.householdId ? { householdId: offer.householdId } : {}),
        name: offer.name,
        qty: 1,
        createdAt: ctx.now,
      });
      break;
    }
    case "offer.decline": {
      if (!docs.circle.offers.some((o) => o.id === step.id)) throw new StepError("not-found", "offer");
      const c = mut("circle");
      c.offers.find((o) => o.id === step.id)!.declinedAt = ctx.now;
      // Fix-S (B1): declined offers are history only; keep the newest
      c.offers = keepNewest(c.offers, (o) => o.declinedAt, LIMITS.offers);
      break;
    }

    /* ---- festivities ---- */
    case "rhyme.add": {
      // Fix-S (QA2-03, B1): a hidden rhyme leaves room, and a partner is never refused because of the circle's
      if (!isPartner) {
        if (docs.circle.rhymes.filter((r) => !r.hidden).length >= LIMITS.rhymes) throw new StepError("full", "rhymes");
        if (mine(docs.circle.rhymes, actor.guestId) >= LIMITS.rhymesPerGuest) throw new ShareRefusal("rhymes");
      }
      const name = needText(step.name);
      const text = needText(step.text);
      id = ctx.id();
      mut("circle").rhymes.push({ id, guestId: actor.guestId, name, text, createdAt: ctx.now });
      break;
    }
    case "rhyme.hide": {
      if (!docs.circle.rhymes.some((r) => r.id === step.id)) throw new StepError("not-found", "rhyme");
      // Fix-S (nit 4): a hidden rhyme is still the couple's to read and show again, so none is ever let go of unasked.
      // Hidden ones are kept up to the circle's own number; past that, hiding is refused and the couple is told the
      // ways out: remove one for good (rhyme.remove) or show one again.
      if (step.hidden && !docs.circle.rhymes.find((x) => x.id === step.id)!.hidden && docs.circle.rhymes.filter((x) => x.hidden).length >= LIMITS.rhymes) {
        throw new HiddenFull();
      }
      const r = mut("circle").rhymes.find((x) => x.id === step.id)!;
      if (step.hidden) r.hidden = true;
      else delete r.hidden;
      break;
    }
    case "rhyme.remove": {
      // Fix-S (R-32): the couple's way out at the hidden ones' limit, and from a flood: one rhyme gone for good.
      // A rhyme already gone is no change, so a second tap or a step sent twice is never an error.
      if (!docs.circle.rhymes.some((r) => r.id === step.id)) break;
      const c = mut("circle");
      c.rhymes = c.rhymes.filter((r) => r.id !== step.id);
      break;
    }
    case "song.add": {
      if (docs.circle.songs.length >= MAX_SONGS) throw new StepError("full", "songs");
      if (step.url && !isWebAddress(step.url)) throw new StepError("bad", "a song's address is http or https");
      id = ctx.id();
      mut("circle").songs.push({ id, title: step.title, ...(step.url ? { url: step.url } : {}) });
      break;
    }
    case "song.remove": {
      if (!docs.circle.songs.some((s) => s.id === step.id)) throw new StepError("not-found", "song");
      const c = mut("circle");
      c.songs = c.songs.filter((s) => s.id !== step.id);
      break;
    }
    case "gathering.add": {
      if (docs.circle.gatherings.length >= MAX_GATHERINGS) throw new StepError("full", "gatherings");
      id = ctx.id();
      mut("circle").gatherings.push({
        id,
        date: step.date,
        title: step.title,
        ...(step.time ? { time: step.time } : {}),
        ...(step.where ? { where: step.where } : {}),
        ...(step.note ? { note: step.note } : {}),
      });
      break;
    }
    case "gathering.update": {
      if (!docs.circle.gatherings.some((g) => g.id === step.id)) throw new StepError("not-found", "gathering");
      const g = mut("circle").gatherings.find((x) => x.id === step.id)!;
      if (step.date) g.date = step.date;
      if (step.title) g.title = step.title;
      if (step.time !== undefined) {
        if (step.time === null) delete g.time;
        else g.time = step.time;
      }
      if (step.where !== undefined) g.where = step.where;
      if (step.note !== undefined) g.note = step.note;
      break;
    }
    case "gathering.remove": {
      if (!docs.circle.gatherings.some((g) => g.id === step.id)) throw new StepError("not-found", "gathering");
      const c = mut("circle");
      c.gatherings = c.gatherings.filter((g) => g.id !== step.id);
      break;
    }

    /* ---- the eve and the day ---- */
    case "day.set": {
      const d = mut("day");
      if (step.date !== undefined) {
        if (step.date === null) delete d.date;
        else d.date = step.date;
      }
      if (step.time !== undefined) {
        if (step.time === null) delete d.time;
        else d.time = step.time;
      }
      if (step.placeName !== undefined) {
        const n = step.placeName?.trim();
        if (n) d.placeName = n;
        else delete d.placeName;
      }
      if (step.order) {
        const have = new Set(docs.plan.items.map((i) => i.id));
        d.order = Array.from(new Set(step.order.filter((x) => have.has(x))));
      }
      break;
    }
    case "day.freeze": {
      const d = mut("day");
      if (step.frozen) d.spots = spotNumbers(docs.plan, { ...docs.day, spots: undefined });
      else delete d.spots;
      break;
    }
    case "eve.check": {
      mut("day").eve[step.key] = step.done;
      break;
    }
    case "day.phase": {
      const d = mut("day");
      if (docs.day.phase === "before" && step.phase === "speech") d.at = 0;
      d.phase = step.phase;
      break;
    }
    case "day.at": {
      mut("day").at = step.at;
      break;
    }
    case "day.arrive": {
      const c = liveClaim(step.claimId);
      if (!isPartner && !holds(c)) throw new StepError("not-yours", "claim");
      const d = mut("day");
      d.arrived = d.arrived.filter((x) => x !== c.id);
      if (step.here) d.arrived.push(c.id);
      break;
    }
    case "item.planted": {
      itemOrThrow(step.itemId);
      if (!isPartner) {
        const held = docs.circle.claims.some((c) => c.itemId === step.itemId && isLive(c) && holds(c));
        if (!held) throw new StepError("not-yours", "item");
      }
      const d = mut("day");
      d.planted = d.planted.filter((x) => x !== step.itemId);
      if (step.planted) d.planted.push(step.itemId);
      break;
    }
    case "day.plantAll": {
      const d = mut("day");
      const all = new Set(d.planted);
      for (const it of docs.plan.items) {
        const kind = ROLE_KIND[it.role];
        if (it.when === "day" && (kind === "plant" || kind === "place")) all.add(it.id);
      }
      d.planted = Array.from(all);
      break;
    }

    /* ---- after ---- */
    case "kin.add": {
      if ((docs.after.kin?.length ?? 0) >= LIMITS.kin) throw new StepError("full", "kin");
      id = ctx.id();
      const after = mut("after");
      after.kin = [...(after.kin ?? []), { id, name: step.name, ...(step.note?.trim() ? { note: step.note.trim() } : {}) }];
      break;
    }
    case "kin.remove": {
      if (!docs.after.kin?.some((k) => k.id === step.id)) throw new StepError("not-found", "kin");
      const after = mut("after");
      after.kin = (after.kin ?? []).filter((k) => k.id !== step.id);
      if (!after.kin.length) delete after.kin;
      break;
    }
    case "journal.add": {
      const after = docs.after;
      // Fix-S (QA2-02, 03): the circle's notes and photos have a share of their own, so a partner is never refused because of them
      const side = after.journal.filter((j) => (j.by === "guest") === !isPartner);
      if (side.length >= (isPartner ? LIMITS.journal : LIMITS.circleJournal)) throw new StepError("full", "journal");
      if (!isPartner && mine(side, actor.guestId) >= LIMITS.journalPerGuest) throw new ShareRefusal("journal");
      const pics = side.filter((j) => j.photo);
      if (step.photo && pics.length >= (isPartner ? LIMITS.photos : LIMITS.circlePhotos)) throw new StepError("full", "photos");
      if (step.photo && !isPartner && mine(pics, actor.guestId) >= LIMITS.photosPerGuest) throw new ShareRefusal("photos");
      // a photo goes on one note only: borrowing another note's photo (a private one, say) would show it to whoever reads the new note
      if (step.photo && after.journal.some((j) => j.photo?.id === step.photo!.id)) throw new StepError("taken", "photo");
      if (step.itemId) itemOrThrow(step.itemId);
      // lane SEC3: a land design keeps a partner's notes to itself until the person says otherwise (an explicit false);
      // a wedding's notes are shared unless asked, as before
      const keep = isPartner && (step.private ?? docs.plan.kind === "land");
      // lane GROVE: a pin belongs only on a partner's private note
      if (step.at && (!isPartner || !keep)) throw new StepError(isPartner ? "bad" : "not-allowed", "a pin is for a private note");
      id = ctx.id();
      if (isPartner) {
        const s = seat();
        mut("after").journal.push({
          id,
          ...(step.itemId ? { itemId: step.itemId } : {}),
          name: who(docs.plan, s).call,
          by: "partner",
          seat: s,
          text: step.text,
          createdAt: ctx.now,
          ...(keep ? { private: true } : {}),
          ...(step.photo ? { photo: { ...step.photo } } : {}),
          ...(step.at && keep ? { at: point(step.at) } : {}),
        });
      } else {
        // only a partner keeps a note to themselves; say so rather than dropping it without a word
        if (step.private) throw new StepError("not-allowed", "only a partner keeps a private note");
        if (!step.itemId || !step.name) throw new StepError("bad", "a guest names the tree and themselves");
        const held = docs.circle.claims.some((c) => c.itemId === step.itemId && isLive(c) && holds(c));
        if (!held) throw new StepError("not-yours", "item");
        const name = needText(step.name);
        const text = needText(step.text);
        mut("after").journal.push({
          id,
          itemId: step.itemId,
          name,
          by: "guest",
          guestId: actor.guestId,
          text,
          createdAt: ctx.now,
          ...(step.photo ? { photo: { ...step.photo } } : {}),
        });
      }
      break;
    }
    /* lane GROVE: a private note's pin moves, or comes off */
    case "journal.pin": {
      const j = docs.after.journal.find((x) => x.id === step.id);
      if (!j) throw new StepError("not-found", "journal");
      if (!j.private) throw new StepError("bad", "a pin is for a private note");
      const n = mut("after").journal.find((x) => x.id === step.id)!;
      if (step.at) n.at = point(step.at);
      else delete n.at;
      break;
    }
    case "journal.remove": {
      if (!docs.after.journal.some((j) => j.id === step.id)) throw new StepError("not-found", "journal");
      const a = mut("after");
      a.journal = a.journal.filter((j) => j.id !== step.id);
      break;
    }
    // lane TRUST: "just for me" on a partner's own note and its photo. A note a household or guest wrote,
    // and a note Rye left, are not the partners' to hide or show.
    case "journal.private": {
      const note = docs.after.journal.find((j) => j.id === step.id);
      if (!note) throw new StepError("not-found", "journal");
      // lane SEC3: only the partner who wrote it, never the other one
      if (note.by !== "partner" || !note.seat || note.seat !== seat()) throw new StepError("not-allowed", "only a partner's own note");
      const a = mut("after");
      const j = a.journal.find((x) => x.id === step.id)!;
      if (step.private) j.private = true;
      else delete j.private;
      break;
    }

    /* ---- private to the couple ---- */
    case "addon.set": {
      mut("priv").addons[step.id] = step.on;
      break;
    }
    case "reflect.share": {
      mut("priv").reflections[seat()] = { answers: { ...step.answers }, sharedAt: ctx.now };
      break;
    }
    case "reflect.unshare": {
      delete mut("priv").reflections[seat()];
      break;
    }
    case "email.set": {
      const p = mut("priv");
      if (step.email) p.emails[seat()] = step.email.trim();
      else delete p.emails[seat()];
      break;
    }
    case "link.rotate": {
      const gens = mut("priv").gens;
      switch (step.kind) {
        case "me":
          gens[seat()] += 1;
          break;
        case "invite":
          if (docs.plan.couple.seats.b.joined) throw new StepError("not-allowed", "invite already used");
          gens.invite += 1;
          break;
        case "elder":
          gens.elder += 1;
          break;
        case "guest":
          if (!(gens.guest > 0)) throw new StepError("not-allowed", "guest link is off");
          gens.guest += 1;
          break;
        case "household": {
          if (!step.id) throw new StepError("bad", "household id");
          if (!owns(gens.households, step.id) || !docs.circle.households.some((h) => h.id === step.id)) throw new StepError("not-found", "household");
          gens.households[step.id] += 1;
          break;
        }
      }
      break;
    }
    case "guestLink.set": {
      // turning it off is always fine; turning it on needs a circle to open
      if (step.on && !circleOpen(docs.plan)) throw new StepError("not-allowed", "a land design opens its guest link for a planting day");
      const gens = mut("priv").gens;
      const old = gens.guest;
      if (step.on) {
        if (!(old > 0)) gens.guest = Math.abs(old) + 1;
      } else if (old > 0) {
        gens.guest = -Math.abs(old);
      }
      break;
    }
    case "delete.ask": {
      if (!docs.plan.couple.seats[seat() === "a" ? "b" : "a"].joined) {
        deleteNow = true;
        break;
      }
      if (!docs.priv.deleteAsk) mut("priv").deleteAsk = { by: seat(), at: ctx.now };
      break;
    }
    case "delete.cancel": {
      const ask = docs.priv.deleteAsk;
      if (!ask) break;
      if (ask.by !== seat()) throw new StepError("not-allowed", "only the one who asked");
      delete mut("priv").deleteAsk;
      break;
    }
    // lane LOVE: the love story, and each partner's own birth details (shared/wedding/love/story.ts)
    case "love.set":
    case "love.birth":
    case "love.reading": {
      try {
        applyLove(mut("plan").couple, step, seat(), ctx.now.slice(0, 10));
      } catch (e) {
        if (e instanceof LoveRefusal) throw new StepError(e.code, e.message);
        throw e;
      }
      break;
    }
    default: {
      const never: never = step;
      throw new StepError("bad", String((never as { step?: string }).step));
    }
  }

  // R-21 (Rye): "a guest wouldn't bring a healing whole, that's something that would be made on the wedding day". No
  // step may leave a healing whole open as a gift that was not open before it: not an add, a change, a change of what it
  // is, a copy or a start over. One left open by old data is not opened again, and is never claimed (claim.add)
  if (changed.has("plan")) {
    const wasOpen = new Set(docs.plan.items.filter((i) => i.role === "healing" && i.gift.open).map((i) => i.id));
    if (out.plan.items.some((i) => i.role === "healing" && i.gift.open && !wasOpen.has(i.id))) throw new StepError("not-allowed", "healing-whole");
  }
  // nor may a step leave one held by someone bringing it: a thing a guest is bringing (an offer placed on a thing is a claim
  // on it) does not become one, whether its gift is closed in the same step or before. Only what one already held is let be
  if (changed.has("plan") || changed.has("circle")) {
    const healingNow = new Set(out.plan.items.filter((i) => i.role === "healing").map((i) => i.id));
    if (healingNow.size) {
      const before = new Set(docs.plan.items.filter((i) => i.role === "healing").map((i) => i.id));
      const heldBefore = new Set(docs.circle.claims.filter((c) => isLive(c) && before.has(c.itemId)).map((c) => c.id));
      if (out.circle.claims.some((c) => isLive(c) && healingNow.has(c.itemId) && !heldBefore.has(c.id))) throw new StepError("not-allowed", "healing-whole");
    }
  }

  // with the stake numbers locked, what is added later takes the next free number and keeps it: its label may be printed
  // already when something nearer the gate is added after it
  if (changed.has("plan") && out.day.spots) {
    const all = spotNumbers(out.plan, out.day);
    if (Object.keys(all).some((k) => out.day.spots![k] === undefined)) mut("day").spots = { ...all, ...out.day.spots };
  }

  const touched = Array.from(changed);
  for (const name of touched) out[name].v += 1;
  if (changed.has("plan")) out.plan.updatedAt = ctx.now;
  const result: Applied = { docs: out, touched };
  if (id !== undefined) result.id = id;
  if (deleteNow) result.deleteNow = true;
  return result;
}

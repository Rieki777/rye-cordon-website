/*
 * Every change anyone can make to a wedding is one small step, sent as
 * POST /api/w/do { step: "...", ...details }. This file is the full list:
 * the shape of each step (checked with zod on the server and in the sample
 * wedding) and which roles may take it. The rules for each step live in
 * shared/wedding/apply.ts.
 */

import { z } from "./zod";
import { LOVE_STEPS } from "./love/story";
import { stripHidden } from "./text";
import { COMPASS, LIMITS, RITE_LINES, type RiteLineId, type Role } from "./types";

// control characters, direction overrides and the invisible go before anything else (shared/wedding/text.ts)
const text = (max: number) => z.string().overwrite(stripHidden).trim().min(1).max(max);
const softText = (max: number) => z.string().overwrite(stripHidden).trim().max(max);
const id = z.string().regex(/^[A-Za-z0-9_-]{4,24}$/);
const seat = z.enum(["a", "b"]);
const compass = z.enum(COMPASS as [string, ...string[]]);
const point = z.object({ x: z.number().finite().min(-20).max(LIMITS.landMaxM + 20), y: z.number().finite().min(-20).max(LIMITS.landMaxM + 20) });
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hm = z.string().regex(/^\d{2}:\d{2}$/);

/** each line of the rite by its name, as a partner may send it */
const lineText = softText(LIMITS.words).nullable().optional();
const riteLine = Object.fromEntries(RITE_LINES.map((k) => [k, lineText])) as Record<RiteLineId, typeof lineText>;

export const ITEM_ROLES = [
  "family-tree", "great-tree", "fence-tree", "fence-shrub", "orchard", "berry", "groundcover", "child-tree", "companion", "layer-plant",
  "well", "tank", "greywater", "blackwater", "compost", "habitat", "building", "zone", "healing", "creek", "swale", "path",
  "pond", "house", "garden", "mound", "gazebo", "sleep-shelter", "bath", "hives", "hens", "goats",
  "work", "material", "tool", "animal", "feast", "music", "craft",
] as const;

const gift = z.object({
  open: z.boolean(),
  talkFirst: z.boolean().optional(),
  findIt: softText(LIMITS.findIt).optional(),
  date: ymd.optional(),
  note: softText(LIMITS.note).optional(),
});

/** lane 4: a shape of its own, as offsets in meters from `at` */
const outlineRing = z.array(z.object({ x: z.number().finite().min(-LIMITS.landMaxM).max(LIMITS.landMaxM), y: z.number().finite().min(-LIMITS.landMaxM).max(LIMITS.landMaxM) })).min(3).max(LIMITS.outlinePoints);

/** An item as a partner sends it. The server adds id, touchedBy and touchedAt. */
export const itemIn = z.object({
  role: z.enum(ITEM_ROLES),
  plantId: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/).optional(),
  custom: z.object({ name: text(LIMITS.name), crownM: z.number().min(0.2).max(40), heightM: z.number().min(0.1).max(80) }).optional(),
  label: text(LIMITS.label),
  at: point.optional(),
  row: point.optional(),
  area: z.object({ w: z.number().min(0.5).max(LIMITS.landMaxM), h: z.number().min(0.5).max(LIMITS.landMaxM) }).optional(),
  /** creek, swale and path: the line, point by point */
  path: z.array(point).min(2).max(LIMITS.pathPoints).optional(),
  /** a shape of its own: a closed ring of offsets in meters from `at` (shared/wedding/outline.ts keeps the rest of its rules) */
  outline: outlineRing.optional(),
  /** how a house or building looks from above */
  look: z.enum(["ceramic-dome", "earthship", "cob-round", "bamboo", "dome-cluster", "timber", "pitched"]).optional(),
  /** the sides of a house or building with windows that open */
  windows: z.array(z.enum(["N", "NE", "E", "SE", "S", "SW", "W", "NW"])).max(8).optional(),
  /** where a plant is on its way to the land */
  growing: z.enum(["seed", "pot", "ready", "ground"]).optional(),
  /** a garden's way of growing: a mixed polyculture (the default), a young forest garden, or rows */
  style: z.enum(["polyculture", "young-forest", "rows"]).optional(),
  /** the plants blended in a garden or patch, by library id */
  mix: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,40}$/)).max(LIMITS.mix).optional(),
  /** a "layer-plant" says which of the nine layers it is */
  layer: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9)]).optional(),
  qty: z.number().int().min(1).max(2000),
  when: z.enum(["day", "later"]),
  round: softText(LIMITS.name).optional(),
  variety: softText(LIMITS.name).optional(),
  size: z.enum(["bare-root", "potted", "seed", "cutting"]).optional(),
  partnerOf: id.optional(),
  companionOf: id.optional(),
  childName: softText(LIMITS.name).optional(),
  /** a tree in remembrance of someone who has gone: partners only */
  remembrance: z.boolean().optional(),
  gift,
  /** lane GROVE: this named area is the family grove */
  grove: z.boolean().optional(),
});
export type ItemIn = z.infer<typeof itemIn>;

const s = <N extends string, S extends z.ZodRawShape>(name: N, shape: S) => z.object({ step: z.literal(name), ...shape });

export const stepSchema = z.discriminatedUnion("step", [
  // the couple
  s("couple.set", {
    seat,
    word: z.enum(["God", "Goddess"]).optional(),
    name: softText(LIMITS.name).nullable().optional(),
    ownWords: softText(LIMITS.words).nullable().optional(),
    /** "Our words", part by part. A part sent as null or empty is cleared. A partner writes only their own. */
    vows: z
      .object({
        you: softText(LIMITS.words).nullable().optional(),
        land: softText(LIMITS.words).nullable().optional(),
        life: softText(LIMITS.words).nullable().optional(),
        god: softText(LIMITS.words).nullable().optional(),
      })
      .optional(),
    /** The rite, as this partner says it. What is sent as null or empty goes back to what was given. A partner writes only their own. */
    rite: z
      .object({
        lines: z.object(riteLine).optional(),
        asks: softText(LIMITS.name).nullable().optional(),
        adds: softText(LIMITS.words).nullable().optional(),
      })
      .optional(),
  }),
  s("couple.story", { howWeMet: softText(LIMITS.story).nullable().optional(), children: z.boolean().optional() }),
  // the land
  s("land.set", {
    mode: z.enum(["have", "borrowed", "looking", "dream"]).optional(),
    widthM: z.number().min(LIMITS.landMinM).max(LIMITS.landMaxM).optional(),
    depthM: z.number().min(LIMITS.landMinM).max(LIMITS.landMaxM).optional(),
    hemisphere: z.enum(["N", "S"]).optional(),
    climate: z.enum(["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"]).optional(),
    zone: z.number().int().min(1).max(13).nullable().optional(),
    upIs: compass.optional(),
    slopeFaces: compass.nullable().optional(),
    waterRunsTo: compass.nullable().optional(),
    windFrom: compass.nullable().optional(),
    gate: point.optional(),
    /** the property line. null goes back to the whole rectangle. */
    boundary: z.array(point).min(3).max(LIMITS.boundaryCorners).nullable().optional(),
    /** draw the line as one flowing curve (a dreamed shape) or with its true corners (a traced one) */
    boundarySoft: z.boolean().optional(),
    ecoregion: softText(LIMITS.name).nullable().optional(),
    /**
     * Move, scale or fade the ground picture, or send null to remove it.
     * The picture itself arrives by POST /api/w/image, which also sets its first place.
     */
    image: z
      .object({
        at: z.object({ x: z.number().finite().min(-LIMITS.landMaxM).max(LIMITS.landMaxM), y: z.number().finite().min(-LIMITS.landMaxM).max(LIMITS.landMaxM) }).optional(),
        mPerPx: z.number().min(0.002).max(50).optional(),
        fade: z.number().min(0.1).max(1).optional(),
        scaled: z.boolean().optional(),
      })
      .nullable()
      .optional(),
  }),
  /** a land design's name */
  s("plan.name", { name: softText(LIMITS.name).nullable() }),
  /** a land design calls its people to a planting day, or calls it off (refused once anyone has claimed a gift) */
  s("plan.plantingDay", { on: z.boolean() }),
  /** every plant of the first planting becomes something the circle can bring, in one step (a land design's things begin closed) */
  s("gifts.openFirst", {}),
  s("place.add", { name: text(LIMITS.name), note: softText(LIMITS.note).optional(), felt: softText(LIMITS.note).optional() }),
  s("place.update", { id, name: text(LIMITS.name).optional(), note: softText(LIMITS.note).optional(), felt: softText(LIMITS.note).optional(), knewOn: ymd.nullable().optional() }),
  /** we went back to this place */
  s("place.visit", { id, date: ymd, note: softText(LIMITS.note).optional() }),
  s("place.unvisit", { id, index: z.number().int().min(0).max(LIMITS.visits) }),
  s("place.remove", { id }),
  s("place.choose", { id: id.nullable() }),
  // the design
  s("item.add", { item: itemIn }),
  s("item.addMany", { items: z.array(itemIn).min(1).max(LIMITS.itemsPerCall) }),
  /** In a patch, a gift may be partial, and a date of null clears one that was set. */
  s("item.update", { id, patch: itemIn.partial().extend({ gift: gift.partial().extend({ date: ymd.nullable().optional() }).optional(), /** lane 4: null takes a shape away (undo of a first shape) */ outline: outlineRing.nullable().optional() }) }),
  s("item.remove", { id }),
  /** start over with a new set of items. Refused once any gift has been claimed. */
  s("items.replace", { items: z.array(itemIn).max(LIMITS.itemsPerCall) }),
  s("note.add", { at: point, text: text(LIMITS.note), itemId: id.optional() }),
  s("note.reply", { id, text: text(LIMITS.note) }),
  s("note.agree", { id, agreed: z.boolean() }),
  s("note.remove", { id }),
  // the elders
  s("suggestion.add", { at: point, text: text(LIMITS.note), name: text(LIMITS.name), itemId: id.optional() }),
  s("suggestion.decide", { id, accept: z.boolean() }),
  s("elders.bless", { blessed: z.boolean() }),
  // settings
  s("settings.set", {
    showNames: z.boolean().optional(),
    speakers: z.array(seat).min(1).max(2).optional(),
    crowning: z.enum(["a", "b", "each"]).optional(),
    familyDay: z.string().regex(/^\d{2}-\d{2}$/).optional(),
    holidays: z.boolean().optional(),
    forWhom: softText(LIMITS.note).nullable().optional(),
    /** lane NUDGE: the weekly rest day, 0 (Sunday) to 6, or null to clear it */
    restDay: z.number().int().min(0).max(6).nullable().optional(),
  }),
  // the visiting and the circle
  s("household.add", { name: text(LIMITS.name), praise: text(LIMITS.praise), wishItemId: id.optional() }),
  s("household.update", { id, name: text(LIMITS.name).optional(), praise: text(LIMITS.praise).optional(), wishItemId: id.nullable().optional() }),
  s("household.remove", { id }),
  /**
   * Whether a household is coming: how many of them, children counted, or 0 for a no. A household says it for itself,
   * on its own invitation; a partner writes down what any of theirs told them at the door (shared/wedding/coming.ts).
   * `day` is the day on the page as they answered: a yes to that day is never read as a yes to another.
   */
  s("household.coming", { id, people: z.number().int().min(0).max(LIMITS.coming), day: ymd.optional() }),
  s("claim.add", { itemId: id, qty: z.number().int().min(1).max(2000), name: text(LIMITS.name), note: softText(LIMITS.note).optional(), email: z.string().trim().email().max(320).optional(), forHouseholdId: id.optional() }),
  s("claim.release", { id }),
  /** the couple answers a "talk with us first" claim */
  s("claim.confirm", { id, yes: z.boolean() }),
  /**
   * On a new phone: "this one is mine", matched by the name used when claiming. A household's claim moves
   * only to that household's own link; a claim made through the open guest link needs the email kept for it.
   */
  s("claim.mine", { id, name: text(LIMITS.name), email: z.string().trim().email().max(320).optional() }),
  /** the couple keeps (or clears, with null) the email a guest can use to find their claim on another phone */
  s("claim.email", { id, email: z.string().trim().email().max(320).nullable() }),
  s("offer.add", { name: text(LIMITS.name), text: text(LIMITS.note) }),
  s("offer.place", { id, itemId: id }),
  s("offer.decline", { id }),
  // the festivities
  s("rhyme.add", { name: text(LIMITS.name), text: text(LIMITS.rhyme) }),
  s("rhyme.hide", { id, hidden: z.boolean() }),
  s("rhyme.remove", { id }),
  /** a song, and where to hear it: an http or https address only */
  s("song.add", { title: text(LIMITS.name), url: z.string().trim().url().max(LIMITS.url).regex(/^https?:\/\//i).optional() }),
  s("song.remove", { id }),
  s("gathering.add", { date: ymd, time: hm.optional(), title: text(LIMITS.name), where: softText(LIMITS.name).optional(), note: softText(LIMITS.note).optional() }),
  s("gathering.update", { id, date: ymd.optional(), time: hm.nullable().optional(), title: text(LIMITS.name).optional(), where: softText(LIMITS.name).optional(), note: softText(LIMITS.note).optional() }),
  s("gathering.remove", { id }),
  // the eve and the day
  s("day.set", { date: ymd.nullable().optional(), time: hm.nullable().optional(), placeName: softText(LIMITS.name).nullable().optional(), order: z.array(id).max(LIMITS.items).optional() }),
  /** fix the stake numbers so cards, stakes and the map agree (or let them float again) */
  s("day.freeze", { frozen: z.boolean() }),
  s("eve.check", { key: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/), done: z.boolean() }),
  s("day.phase", { phase: z.enum(["before", "speech", "words", "planting", "done"]) }),
  s("day.at", { at: z.number().int().min(0).max(LIMITS.items) }),
  s("day.arrive", { claimId: id, here: z.boolean() }),
  s("item.planted", { itemId: id, planted: z.boolean() }),
  s("day.plantAll", {}),
  // after
  s("journal.add", {
    itemId: id.optional(),
    text: text(LIMITS.note),
    name: text(LIMITS.name).optional(),
    /** partners only: a note just for the two of us */
    private: z.boolean().optional(),
    /** a photo already sent with POST /api/w/photo, by the id that call answered with */
    photo: z.object({ id, w: z.number().int().min(16).max(LIMITS.imagePx), h: z.number().int().min(16).max(LIMITS.imagePx) }).optional(),
    /** lane GROVE: a pin on the map, for a private note by a partner only */
    at: point.optional(),
  }),
  /** lane GROVE: move a private note's pin, or take it off with null. Partners only, private notes only. */
  s("journal.pin", { id, at: point.nullable() }),
  s("journal.remove", { id }),
  /** kin remembered by name */
  s("kin.add", { name: text(LIMITS.name), note: softText(LIMITS.note).optional() }),
  s("kin.remove", { id }),
  // private to the couple
  s("addon.set", { id: z.enum(["slow-beginning", "conception", "forty-days", "no-divorce", "two-nights", "child-tree", "kin", "first-night", "remembrance"]), on: z.boolean() }),
  s("reflect.share", { answers: z.record(z.string().regex(/^[1-7]$/), softText(LIMITS.answer)) }),
  s("reflect.unshare", {}),
  s("email.set", { email: z.string().trim().email().max(320).nullable() }),
  /** replace a link. The old one stops working at once. */
  s("link.rotate", { kind: z.enum(["me", "invite", "elder", "guest", "household"]), id: id.optional() }),
  s("guestLink.set", { on: z.boolean() }),
  s("delete.ask", {}),
  s("delete.cancel", {}),
  // lane LOVE: the love story and each partner's own birth details (shared/wedding/love/story.ts)
  ...LOVE_STEPS,
  // lane TRUST: a partner's own note or photo, kept just for the partners or shared with the circle
  s("journal.private", { id, private: z.boolean() }),
  /* ---- lane LOC ---- */
  /**
   * Keep the tie between the map and the earth with the design, so the people
   * who come can see their own dot, or send null to take it away again.
   */
  s("land.fit", {
    fit: z
      .object({
        v: z.literal(1),
        lat0: z.number().finite().min(-90).max(90),
        lon0: z.number().finite().min(-180).max(180),
        mx: z.number().finite().min(-LIMITS.landMaxM).max(2 * LIMITS.landMaxM),
        my: z.number().finite().min(-LIMITS.landMaxM).max(2 * LIMITS.landMaxM),
        k: z.number().finite().min(0.75).max(1.25),
        theta: z.number().finite().min(-4).max(4),
        sepM: z.number().finite().min(1).max(10000),
        accM: z.number().finite().min(0).max(10000).optional(),
      })
      .nullable(),
  }),
]);

export type Step = z.infer<typeof stepSchema>;
export type StepName = Step["step"];

const P: Role[] = ["partner"];
const GUESTS: Role[] = ["household", "guest"];
const CIRCLE: Role[] = ["partner", "household", "guest"];

/** Who may take each step. apply.ts adds the finer rules (a guest releases only their own claim, and so on). */
export const STEP_ROLES: Record<StepName, Role[]> = {
  "couple.set": P, "couple.story": P, "land.set": P, "plan.name": P, "plan.plantingDay": P, "gifts.openFirst": P,
  "place.add": P, "place.update": P, "place.remove": P, "place.choose": P, "place.visit": P, "place.unvisit": P,
  "item.add": P, "item.addMany": P, "item.update": P, "item.remove": P, "items.replace": P,
  "note.add": P, "note.reply": P, "note.agree": P, "note.remove": P,
  "suggestion.add": ["elder"], "suggestion.decide": P, "elders.bless": P,
  "settings.set": P,
  "household.add": P, "household.update": P, "household.remove": P, "household.coming": ["partner", "household"],
  "claim.add": CIRCLE, "claim.release": CIRCLE, "claim.confirm": P, "claim.mine": GUESTS, "claim.email": P,
  "offer.add": GUESTS, "offer.place": P, "offer.decline": P,
  "rhyme.add": CIRCLE, "rhyme.hide": P, "rhyme.remove": P, "song.add": P, "song.remove": P,
  "gathering.add": P, "gathering.update": P, "gathering.remove": P,
  "day.set": P, "day.freeze": P, "eve.check": P, "day.phase": P, "day.at": P,
  "day.arrive": CIRCLE, "item.planted": CIRCLE, "day.plantAll": P,
  "journal.add": CIRCLE, "journal.remove": P, "journal.pin": P, "kin.add": P, "kin.remove": P,
  "addon.set": P, "reflect.share": P, "reflect.unshare": P, "email.set": P,
  "link.rotate": P, "guestLink.set": P, "delete.ask": P, "delete.cancel": P,
  // lane LOVE
  "love.set": P, "love.birth": P, "love.reading": P,
  // lane TRUST
  "journal.private": P,
  // lane LOC
  "land.fit": P,
};

/** Why a step was refused. The client turns these into kind words. */
export type StepErrorCode =
  | "not-allowed"     // this role may not take this step
  | "not-found"       // the thing it names is gone
  | "not-yours"       // a guest touching someone else's claim
  | "taken"           // nothing left of this gift to claim
  | "full"            // a limit in LIMITS was reached
  | "has-claims"      // items.replace, or removing an item people are bringing
  | "bad"             // failed the shape check, or a point off the land
  | "resting";        // the wedding is switched off

export class StepError extends Error {
  constructor(public code: StepErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

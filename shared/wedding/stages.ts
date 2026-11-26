/*
 * The stages of the rite, in order. Every stage is open from the start: the
 * list is a path to walk, never a set of locks. A stage id is also its URL:
 * /w/<sid>/<stage>. Some stages show a different face to each role (the
 * registry the couple sees and the gift list a guest sees are both "circle").
 */

import type { PlanKind, Role } from "./types";

export type StageId =
  | "story" | "conditions" | "place" | "design" | "elders" | "visiting" | "invitation" | "circle"
  | "festivities" | "words" | "eve" | "day" | "print" | "living" | "settings";

export interface Stage {
  id: StageId;
  /** the name in navigation */
  title: string;
  roles: Role[];
  /** the spine is built and tested first; the second ring follows */
  ring: "spine" | "second";
}

const P: Role[] = ["partner"];
const CIRCLE: Role[] = ["partner", "household", "guest"];

export const STAGES: Stage[] = [
  { id: "story", title: "Choosing each other", roles: P, ring: "spine" },
  { id: "conditions", title: "The seven conditions", roles: P, ring: "second" },
  { id: "place", title: "Finding the place", roles: P, ring: "spine" },
  { id: "design", title: "The design", roles: P, ring: "spine" },
  { id: "elders", title: "The elders", roles: ["partner", "elder"], ring: "spine" },
  { id: "visiting", title: "The visiting", roles: P, ring: "spine" },
  { id: "invitation", title: "Your invitation", roles: ["household", "guest"], ring: "spine" },
  { id: "circle", title: "The circle", roles: CIRCLE, ring: "spine" },
  { id: "festivities", title: "The festivities", roles: CIRCLE, ring: "second" },
  { id: "words", title: "Our words", roles: P, ring: "second" },
  { id: "eve", title: "The eve", roles: P, ring: "second" },
  { id: "day", title: "The wedding day", roles: CIRCLE, ring: "spine" },
  { id: "print", title: "Print", roles: P, ring: "spine" },
  { id: "living", title: "The living map", roles: CIRCLE, ring: "second" },
  { id: "settings", title: "Settings", roles: P, ring: "spine" },
];

/**
 * A land design is the map on its own: the land, the design, other eyes on it,
 * print, living on it and settings. Living on it is there from the first day,
 * for the people who design the land, so someone designing a homestead alone
 * has the journal, the tree pages, the year and kin without calling anyone.
 */
const LAND_STAGES: StageId[] = ["place", "design", "elders", "print", "living", "settings"];
/**
 * Once it has called a planting day, it also has its people: who is asked,
 * what each brings, the gatherings, the day, and the years after for them too.
 */
const PLANTING_DAY_STAGES: StageId[] = ["visiting", "invitation", "circle", "festivities", "day", "living"];
/** A household or guest of a land design has no link before a planting day is called, so living on it waits for that too. */
const LAND_PARTNER_ONLY: StageId[] = ["living"];
const LAND_TITLES: Partial<Record<StageId, string>> = {
  place: "The land",
  elders: "Other eyes",
  visiting: "Who we ask",
  festivities: "Gatherings",
  day: "The planting day",
  living: "Living on it",
};

/** the same stages for one person designing alone, in their own voice */
const LAND_ALONE_TITLES: Partial<Record<StageId, string>> = { visiting: "Who I ask" };

/** A couple already together marries a land, not each other: their day is "The day" (`together`, from plan.couple.together). */
const TOGETHER_TITLES: Partial<Record<StageId, string>> = { day: "The day" };

const landHas = (id: StageId, role: Role, plantingDay: boolean) =>
  plantingDay ? LAND_STAGES.includes(id) || PLANTING_DAY_STAGES.includes(id) : LAND_STAGES.includes(id) && (!LAND_PARTNER_ONLY.includes(id) || role === "partner");

/**
 * The stages a person sees. A wedding walks them all. A land design has six
 * (living on it for its partners only), and five more once it has called a
 * planting day (`plantingDay`): who we ask, the invitation, the circle,
 * gatherings and the planting day. One person designing a land on their own
 * (`alone`, from `designingAlone(plan)`) is never "we": their stage is "Who I ask".
 * A couple already together (`together`) has "The day", never "The wedding day".
 */
export const stagesFor = (role: Role, kind: PlanKind = "wedding", plantingDay = false, alone = false, together = false) =>
  STAGES.filter((s) => s.roles.includes(role) && (kind === "wedding" || landHas(s.id, role, plantingDay))).map((s) =>
    kind === "land" && LAND_TITLES[s.id]
      ? { ...s, title: alone && LAND_ALONE_TITLES[s.id] ? LAND_ALONE_TITLES[s.id]! : LAND_TITLES[s.id]! }
      : kind !== "land" && together && TOGETHER_TITLES[s.id]
        ? { ...s, title: TOGETHER_TITLES[s.id]! }
        : s,
  );
export const homeStage = (role: Role): StageId => (role === "partner" ? "design" : role === "elder" ? "elders" : "invitation");
export const isStage = (id: string): id is StageId => STAGES.some((s) => s.id === id);

/**
 * Is the circle (households and guests) open for this design? A wedding
 * always has one. A land design has one only while it has called a planting
 * day: before that, and after it is called off, its household and guest
 * links open nothing. Elders ("Other eyes") are not part of this.
 */
export const circleOpen = (plan: { kind?: PlanKind; plantingDay?: boolean }): boolean => plan.kind !== "land" || !!plan.plantingDay;

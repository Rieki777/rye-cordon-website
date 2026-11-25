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

/** A land design is the map on its own: the land, the design, other eyes on it, print and settings. */
const LAND_STAGES: StageId[] = ["place", "design", "elders", "print", "settings"];
/** Once it has called a planting day, it also has its people: who is asked, what each brings, the day and the years after. */
const PLANTING_DAY_STAGES: StageId[] = ["visiting", "invitation", "circle", "day", "living"];
const LAND_TITLES: Partial<Record<StageId, string>> = {
  place: "The land",
  elders: "Other eyes",
  visiting: "Who we ask",
  day: "The planting day",
};

/**
 * The stages a person sees. A wedding walks them all. A land design has five,
 * and five more once it has called a planting day (`plantingDay`).
 */
export const stagesFor = (role: Role, kind: PlanKind = "wedding", plantingDay = false) =>
  STAGES.filter((s) => s.roles.includes(role) && (kind === "wedding" || LAND_STAGES.includes(s.id) || (plantingDay && PLANTING_DAY_STAGES.includes(s.id)))).map((s) =>
    kind === "land" && LAND_TITLES[s.id] ? { ...s, title: LAND_TITLES[s.id]! } : s,
  );
export const homeStage = (role: Role): StageId => (role === "partner" ? "design" : role === "elder" ? "elders" : "invitation");
export const isStage = (id: string): id is StageId => STAGES.some((s) => s.id === id);

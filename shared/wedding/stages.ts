/*
 * The stages of the rite, in order. Every stage is open from the start: the
 * list is a path to walk, never a set of locks. A stage id is also its URL:
 * /w/<sid>/<stage>. Some stages show a different face to each role (the
 * registry the couple sees and the gift list a guest sees are both "circle").
 */

import type { Role } from "./types";

export type StageId =
  | "story" | "conditions" | "place" | "design" | "elders" | "visiting" | "invitation" | "circle"
  | "festivities" | "eve" | "day" | "print" | "living" | "settings";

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
  { id: "eve", title: "The eve", roles: P, ring: "second" },
  { id: "day", title: "The wedding day", roles: CIRCLE, ring: "spine" },
  { id: "print", title: "Print", roles: P, ring: "spine" },
  { id: "living", title: "The living map", roles: CIRCLE, ring: "second" },
  { id: "settings", title: "Settings", roles: P, ring: "spine" },
];

export const stagesFor = (role: Role) => STAGES.filter((s) => s.roles.includes(role));
export const homeStage = (role: Role): StageId => (role === "partner" ? "design" : role === "elder" ? "elders" : "invitation");
export const isStage = (id: string): id is StageId => STAGES.some((s) => s.id === id);

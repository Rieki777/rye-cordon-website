/*
 * Which screen shows each stage. One screen per stage; a screen that looks
 * different to the couple and to a guest (the circle, the day, the elders)
 * decides that inside itself from view.role. Each loads on first visit, and
 * can be fetched ahead of time with `preloadStage`, so the next stage is
 * usually already here when it is asked for.
 */

import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { StageId } from "@shared/wedding/stages";

type Loader = () => Promise<{ default: ComponentType }>;

const LOADERS: Record<StageId, Loader> = {
  story: () => import("@/components/wedding/journey/StoryStage"),
  conditions: () => import("@/components/wedding/ring/ConditionsStage"),
  place: () => import("@/components/wedding/journey/PlaceStage"),
  design: () => import("@/components/wedding/plan/DesignStage"),
  elders: () => import("@/components/wedding/journey/EldersStage"),
  visiting: () => import("@/components/wedding/circle/VisitingStage"),
  invitation: () => import("@/components/wedding/circle/InvitationStage"),
  circle: () => import("@/components/wedding/circle/CircleStage"),
  festivities: () => import("@/components/wedding/ring/FestivitiesStage"),
  words: () => import("@/components/wedding/words/WordsStage"),
  eve: () => import("@/components/wedding/ring/EveStage"),
  day: () => import("@/components/wedding/day/DayStage"),
  print: () => import("@/components/wedding/day/PrintStage"),
  living: () => import("@/components/wedding/ring/LivingStage"),
  settings: () => import("@/components/wedding/journey/SettingsStage"),
};

/** Each loader runs once; the lazy screen and a preload share the same request. */
const started = new Map<StageId, ReturnType<Loader>>();
function load(id: StageId) {
  let p = started.get(id);
  if (!p) {
    p = LOADERS[id]();
    started.set(id, p);
  }
  return p;
}

export const STAGE_VIEW = Object.fromEntries((Object.keys(LOADERS) as StageId[]).map((id) => [id, lazy(() => load(id))])) as Record<StageId, LazyExoticComponent<ComponentType>>;

/** Fetch a stage's code now, quietly. A failure is ignored: the stage loads again when it is opened. */
export function preloadStage(id: StageId): void {
  void load(id).catch(() => started.delete(id));
}

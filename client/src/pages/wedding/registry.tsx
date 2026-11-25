/*
 * Which screen shows each stage. One screen per stage; a screen that looks
 * different to the couple and to a guest (the circle, the day, the elders)
 * decides that inside itself from view.role. Each loads on first visit.
 */

import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { StageId } from "@shared/wedding/stages";

export const STAGE_VIEW: Record<StageId, LazyExoticComponent<ComponentType>> = {
  story: lazy(() => import("@/components/wedding/journey/StoryStage")),
  conditions: lazy(() => import("@/components/wedding/ring/ConditionsStage")),
  place: lazy(() => import("@/components/wedding/journey/PlaceStage")),
  design: lazy(() => import("@/components/wedding/plan/DesignStage")),
  elders: lazy(() => import("@/components/wedding/journey/EldersStage")),
  visiting: lazy(() => import("@/components/wedding/circle/VisitingStage")),
  invitation: lazy(() => import("@/components/wedding/circle/InvitationStage")),
  circle: lazy(() => import("@/components/wedding/circle/CircleStage")),
  festivities: lazy(() => import("@/components/wedding/ring/FestivitiesStage")),
  words: lazy(() => import("@/components/wedding/words/WordsStage")),
  eve: lazy(() => import("@/components/wedding/ring/EveStage")),
  day: lazy(() => import("@/components/wedding/day/DayStage")),
  print: lazy(() => import("@/components/wedding/day/PrintStage")),
  living: lazy(() => import("@/components/wedding/ring/LivingStage")),
  settings: lazy(() => import("@/components/wedding/journey/SettingsStage")),
};

/*
 * STUB, replaced by lane H. The long-form words of the rite, in Rye's voice.
 * Screens write their own short labels (buttons, field names). Everything a
 * person reads as a paragraph comes from here, so it can be reviewed in one
 * place. The shapes are the contract; the placeholder text is not.
 * No em-dashes.
 */

import type { CanonPanel } from "./canon";
import type { StageId } from "./stages";
import type { AddonId } from "./types";

export interface ConditionCopy {
  id: "1" | "2" | "3" | "4" | "5" | "6" | "7";
  title: string;
  /** the idea from the books, in one paraphrased line */
  line: string;
  /** the question to sit with */
  question: string;
  /** shown as "a thing to consider", with this add-on's words and canon panel */
  consider?: AddonId;
}

export interface AddonCopy {
  id: AddonId;
  title: string;
  /** two or three warm sentences. An invitation, never a rule. */
  ours: string;
  /** a short way to try it */
  practice: string;
  canon: CanonPanel;
}

export interface StageCopy {
  /** the page heading */
  title: string;
  /** one or two sentences under it */
  lead: string;
  /** a short handwritten aside drawn from the books, if the stage has one */
  hand?: string;
}

export const DOOR = {
  eyebrow: "Under games. A rite to live, with no score to win",
  title: "The Vedic Civilization Wedding Rite",
  lead: "placeholder",
  begin: "Begin our wedding",
  sample: "Walk through a sample wedding",
  stepsTitle: "the year, in seven steps",
  steps: [{ title: "placeholder", text: "placeholder" }] as { title: string; text: string }[],
  privacy: "placeholder",
  credit: "placeholder",
  /** a few paragraphs for "where this comes from" */
  source: ["placeholder"] as string[],
};

export const STAGE_COPY: Record<StageId, StageCopy> = {
  story: { title: "Who is this union for?", lead: "placeholder" },
  conditions: { title: "What lets love stay", lead: "placeholder" },
  place: { title: "Where will it be?", lead: "placeholder" },
  design: { title: "The design", lead: "placeholder" },
  elders: { title: "The elders", lead: "placeholder" },
  visiting: { title: "The visiting", lead: "placeholder" },
  invitation: { title: "Your invitation", lead: "placeholder" },
  circle: { title: "The circle", lead: "placeholder" },
  festivities: { title: "The festivities", lead: "placeholder" },
  eve: { title: "The eve", lead: "placeholder" },
  day: { title: "The wedding day", lead: "placeholder" },
  print: { title: "Print", lead: "placeholder" },
  living: { title: "The living map", lead: "placeholder" },
  settings: { title: "Settings", lead: "placeholder" },
};

export const CONDITIONS: ConditionCopy[] = [];

export const ADDONS: Partial<Record<AddonId, AddonCopy>> = {};

/** What an elder is asked, the first one first. */
export const ELDER_PROMPTS: string[] = ["Is there anything here we will never see from the house?"];

/** Who can see what, where it is kept, and how to delete it. Short paragraphs. */
export const PRIVACY_NOTE: string[] = ["placeholder"];

/** The invitation page: `{couple}`, `{date}` and `{place}` are filled in by the screen. */
export const INVITE = {
  cameToTell: "We came to tell you.",
  married: "We will be married at dawn",
  welcome: "placeholder",
  how: "placeholder",
  wish: "A wish, if it feels right to you",
  noMoney: "placeholder",
};

/** The wedding day: words around the speech. */
export const DAY = {
  paperFirst: "placeholder",
  yourTurn: "Your turn",
  plantNow: "Everyone plants now.",
  afterPlanting: "placeholder",
};

/** The living map: the watering rhythm and the yearly round. */
export const LIVING = {
  watering: "placeholder",
  familyDay: "placeholder",
  holidays: [] as { name: string; when: string; text: string }[],
};

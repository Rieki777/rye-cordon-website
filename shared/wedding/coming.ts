/*
 * Who is coming. Every household with a link of its own is asked one thing on
 * its invitation, before any gift: will you be there, and how many of you. The
 * answer is kept with the household. Only the people of the design are ever
 * sent it, and the household itself its own (shared/wedding/view.ts).
 *
 * These are the rules for it, and the reducer, the invitation and the couple's
 * list all ask them here. The question is there once the day has a date, and
 * the answer can be changed until that day has gone by. An answer belongs to
 * the day it was given for: when the day moves the household is asked again,
 * and when the day moves back the answer stands again.
 *
 * The open guest link is not asked. It is one link for many people, and the
 * server can tell their browsers apart but never the people: someone with two
 * phones would be counted twice, and nobody could say who has yet to answer.
 *
 * Pure: no clock, no network. No em-dashes.
 */

import { circleOpen } from "./stages";
import { LIMITS, type Day, type Household, type Plan } from "./types";
import { clockFromLon, landToday } from "./year";

/** Is the question asked now? `today` is the land's own date, YYYY-MM-DD: the day itself still counts, the day after does not. */
export const asksWhoComes = (plan: Pick<Plan, "kind" | "plantingDay">, day: Pick<Day, "date" | "phase">, today: string): boolean =>
  circleOpen(plan) && !!day.date && day.phase !== "done" && today <= day.date;

/**
 * The date on the land at a moment, for the reducer, which has no phone to ask. A design with no place has no clock of
 * its own, so its day is let run until it has gone by everywhere on earth: nobody is told it is over while it is still theirs.
 */
export const dateOnLand = (lon: number | undefined, now: string): string => landToday(clockFromLon(lon) ?? { offsetMin: -720 }, new Date(now));

type Says = Pick<Household, "coming">;

/** What this household said of this very day: how many of them, 0 for a no, undefined while it has not said. */
export const saidOf = (h: Says, date: string | undefined): number | undefined => (h.coming && h.coming.day === date ? h.coming.people : undefined);

/** It answered, and the day has moved since. */
export const saidOfAnother = (h: Says, date: string | undefined): boolean => !!h.coming && h.coming.day !== date;

export interface ComingCount {
  /** everyone who is coming, children counted */
  people: number;
  /** households that are coming, that cannot, and that have not said */
  yes: number;
  no: number;
  unsaid: number;
}

/** All the answers of one day, added up. */
export function comingCount(households: readonly Says[], date: string | undefined): ComingCount {
  const out: ComingCount = { people: 0, yes: 0, no: 0, unsaid: 0 };
  for (const h of households) {
    const n = saidOf(h, date);
    if (n === undefined) out.unsaid += 1;
    else if (n === 0) out.no += 1;
    else {
      out.yes += 1;
      out.people += n;
    }
  }
  return out;
}

/* ---------------- what the people of a design read. The same words for a wedding and a planting day. ---------------- */

export const COMING = {
  label: "Coming",
  /** while the day has no date nobody is asked, and this says how to begin */
  noDate: "Once the day has a date, every invitation asks who is coming.",
  setDate: "Set the day",
  /** beside the sum, while the open link is on */
  openLink: "People who come by the open link are not asked, so they are not counted here.",
  /** a household's own page, for an answer that was given at the door */
  ask: "Are they coming?",
  yes: "Yes",
  no: "No",
  howMany: "How many of them?",
  counted: "Children counted",
  most: `More than ${LIMITS.coming} of them? Add a second household for the others.`,
  tell: "They can say so on their own invitation. If they told you at the door, write it down here.",
  /** on the day's own page, once somebody has answered: true of one household as of all of them */
  ifMoved: "If you move the day, every household that has said whether it is coming is asked again, on its own invitation.",
} as const;

/** Beside a household: "5 people are coming". Empty once the day has gone by, for a house that never said. */
export function comingWords(h: Says, date: string | undefined, asking: boolean): string {
  const n = saidOf(h, date);
  if (n === undefined) return !asking ? "" : saidOfAnother(h, date) ? "Has not said yet, since the day moved" : "Has not said yet";
  if (n === 0) return asking ? "Cannot come" : "Could not come";
  return `${n} ${n === 1 ? "person" : "people"} ${asking ? (n === 1 ? "is" : "are") : "said they were"} coming`;
}

/**
 * The sum, in words: after its number of people comes `from` ("people from 9 households"), and then `rest` ("1 cannot
 * come, and 4 have not said yet."). Once the day has gone by, nobody is waited for any more.
 */
export function comingSum(c: ComingCount, asking: boolean): { from: string; rest: string } {
  const households = (n: number) => `${n} ${n === 1 ? "household" : "households"}`;
  // "households" is said once: every number after it counts households too
  let named = c.yes > 0;
  const some = (n: number) => {
    const words = named ? `${n}` : households(n);
    named = true;
    return words;
  };
  const from = c.yes ? `${c.people === 1 ? "person" : "people"} from ${households(c.yes)}` : asking && c.unsaid ? "people so far" : "people";
  const no = c.no ? `${some(c.no)} ${asking ? "cannot" : "could not"} come` : "";
  const unsaid = asking && c.unsaid ? `${some(c.unsaid)} ${c.unsaid === 1 ? "has" : "have"} not said yet` : "";
  const rest = no && unsaid ? `${no}, and ${unsaid}.` : no || unsaid ? `${no || unsaid}.` : "";
  return { from, rest: [rest, asking && !c.unsaid ? "Every household has answered." : ""].filter(Boolean).join(" ") };
}

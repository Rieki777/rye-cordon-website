/*
 * The love story's words (lane LOVE). A couple's own section may say "we";
 * the solo chart in "Who I hope to meet" never does. Everything the Gene Keys
 * or Human Design say is told as theirs, never as this site's own claim, and
 * none of it is advice about health, money or whom to marry.
 */

import type { CanonPanel } from "../canon";

/** How the books tell a courtship's beginning, the three days among it. Close paraphrase, with book and chapter. */
export const MEETING_CANON: CanonPanel = {
  paraphrase: [
    "In the books' telling of one courtship, two young people see each other at a great summer festival where many villages have come together. They speak for an hour at the edge of the dancing, then each goes home and thinks of the other for a month.",
    "Some time later the young man travels to her village and stays three days. He brings a small carved object he made with his own hands, not as a gift to give, but something to be seen, as evidence of his hands.",
    "It is a story the books tell, and not a rule. Your own meeting is yours.",
  ],
  source: ["Book 8 part 2, Rites of Love: Wedding rites, the deep teaching"],
};

export const LOVE = {
  title: "Our love story",
  lead: "Every part is yours to fill or to leave. Only the two of you see any of it: never your elders, the households, the guests, or a shared copy of the design. It keeps itself as you type.",
  timeline: "Our story, in time",
  timelineEmpty: "As you fill in the parts below, they gather here in the order they happened.",
  undated: "Some time along the way",
  metTitle: "How we met",
  metPlace: { label: "Where we met", hint: "A festival, a market, a friend's table, a field." },
  metPlaceBack: { label: "Where we met, long ago", hint: "Think back to where it was." },
  metOn: { label: "The day we met", hint: "As exact or as loose as you remember: a year, a season, a month or a day." },
  hour: { label: "The hour we first talked", hint: "What you spoke about, or how the hour felt." },
  hourBack: { label: "The hour we first talked", hint: "Think back to that first long talk." },
  handsTitle: "What our hands made",
  handsLead: "Something small, made by hand, that showed what each of you can do. Each of you writes your own.",
  handsMine: "What my hands made for you",
  handsTheirs: (call: string) => `What ${call}'s hands made`,
  handsWaiting: (call: string) => `${call} writes this on their own phone.`,
  handsNotYet: (call: string) => `Not written yet. ${call} writes this on their own phone.`,
  daysTitle: "The three days",
  daysLead: "The books tell of a visit of three days, with something made by hand brought along to be seen. If you had days like these, keep them here.",
  daysFrom: "When they began",
  daysTo: "When they ended, if you like",
  daysWords: { label: "A few words about those days", hint: "Where you stayed, what you made, what you talked about." },
  knewTitle: "The day we both knew",
  knewKept: (date: string, place: string) => `You marked it in Finding the place: ${date}, at ${place}.`,
  knewNone: "When you both know a place, mark the day in Finding the place, and it shows here.",
  knewLink: "Open Finding the place",
  ownTitle: "Our story in our own words",
  /** timeline lines */
  line: {
    met: "We met",
    metAt: (place: string) => `We met: ${place}`,
    hour: "The hour we first talked",
    hands: (who: string) => `What ${who}'s hands made`,
    handsMine: "What my hands made",
    days: "The three days",
    knew: (place: string) => `The day we both knew, at ${place}`,
  },
  date: {
    how: "How exact",
    none: "No date",
    year: "A year",
    season: "A season",
    month: "A month",
    day: "A day",
    yearLabel: "Year",
    seasonLabel: "Season",
    monthLabel: "Month",
    dayLabel: "Day",
    clear: "Take the date out",
  },
};

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];

/** The Human Design and Gene Keys part, for two people or for one. */
export const CHARTS = {
  title: "Human Design and Gene Keys",
  soloTitle: "My Human Design and Gene Keys",
  privacy:
    "Each of you adds your own birth date, time and town; nobody can add it for the other. Only the two of you see it, and each of you can remove your own at any time, which takes the chart away for both of you. The charts are worked out on this phone, and no other service is asked. The design keeps only the birth details.",
  soloPrivacy:
    "Only you see this. Nobody you give a link to is ever sent it, and you can remove it at any time. The chart is worked out on this phone, and no other service is asked. The design keeps only the birth details.",
  intro:
    "Human Design and the Gene Keys are two ways of reading the sky at a birth. What follows is what they say, in their own terms. It is not my claim, and it is not advice about health, money, or whom to love.",
  whose: { mine: "You", theirs: (call: string) => call },
  notYet: (call: string) => `${call} has not added a birth date. Only ${call} can add it, on their own phone.`,
  add: "Add my birth details",
  edit: "Change my birth details",
  remove: "Remove my birth details",
  removed: "Removed. Your chart is gone for both of you.",
  soloRemoved: "Removed.",
  cancel: "Not now",
  save: "Keep my birth details",
  saving: "Reading the sky",
  date: "Birth date",
  time: "Birth time",
  noTime: "I don't know my birth time",
  roughly: "Roughly when?",
  parts: [
    { id: "morning", label: "Morning", spans: [[300, 719]] },
    { id: "afternoon", label: "Afternoon", spans: [[720, 1019]] },
    { id: "evening", label: "Evening", spans: [[1020, 1259]] },
    { id: "night", label: "Night", spans: [[0, 299], [1260, 1439]] },
    { id: "unknown", label: "No idea", spans: [[0, 1439]] },
  ] as const,
  town: "Birth town or city",
  townHint: "The town only sets the clock the time is read in. The list is on this phone; nothing you type is sent.",
  townPlaceholder: "Start typing, like Boulder",
  townLoading: "Loading towns",
  townNone: "No town by that name in the list. Try the nearest bigger town with the same clock, or pick the time zone below.",
  townFailed: "The town list did not load. Pick the time zone below instead.",
  townsCredit: "Town names: GeoNames (CC BY 4.0)",
  zone: "Time zone",
  zoneHint: "Pick it yourself if your town is not in the list.",
  zonePick: "Pick the time zone myself",
  needDate: "Add a birth date to continue.",
  needTime: "Add a birth time, or tick that you don't know it.",
  needZone: "Pick a birth town from the list, or the time zone.",
  badDate: "That date could not be read. Check it and try again.",
  futureDate: "That date has not come yet.",
  shiftTitle: (unknown: boolean) => (unknown ? "The lines shift during that time" : "Born close to a change"),
  shiftLead: (unknown: boolean) =>
    unknown
      ? "Pick the window you were born in. Not sure? Pick the one that reads truer to you."
      : "A few minutes either way gives a different result. Pick the time that matches your birth record.",
  yourTime: "Your time",
  window: (from: string, to: string) => `From ${from} to ${to}`,
  chosenNote: "A time you chose from a window",
  roughNote: (part: string) => `Born in the ${part.toLowerCase()}, no exact time`,
  noTimeNote: "No birth time given",
  reading: "Reading the sky on this phone",
  /* the chart */
  geneKeys: "Gene Keys",
  profile: "Profile",
  activation: "The Activation Sequence",
  venus: "Love: the Venus Sequence",
  moonNote: "The Gene Keys read Attraction from the Moon, which moves fast. With a chosen or rough birth time it may read differently.",
  line: (n: number, word: string) => (word ? `Line ${n}, ${word}` : `Line ${n}`),
  humanDesign: "Human Design",
  type: "Type",
  strategy: "Strategy",
  authority: "Authority",
  centers: "Defined centers",
  centersNone: "None: every center is open",
  channels: "Channels",
  channelsNone: "None",
  hdCredit: "Type, strategy, authority, centers and channels come from Human Design, the system of Ra Uru Hu. The short lines under them are my own retelling of what Human Design teaches, after the open source village-os project. They are not Ra Uru Hu's words, and not advice.",
  gkCredit: "The Gene Keys are the work of Richard Rudd. The sphere names and line words are as genekeys.com shows them; I leave out the line words of Attraction, Core and EQ. The short line under each sphere was written for the open source village-os project.",
  deeper: "Gene Keys by Richard Rudd. More details at genekeys.com",
  /* the two of us */
  pairTitle: "The two of us",
  pairLead: "Set side by side, two Gene Keys profiles show which of the six lines each of you holds, and what each brings that the other does not carry. That is all I read from them.",
  pairHeld: (n: number) => `Between you, ${n} of the 6 lines are held.`,
  pairOpen: "Open",
  pairBrings: (who: string, lines: string) => `${who} ${who === "You" ? "bring" : "brings"} ${lines}.`,
  pairSame: "You hold the same lines.",
  pairTypes: (a: string, b: string) => (a === b ? `In Human Design, you are both ${a}s.` : `In Human Design, one of you is ${withA(a)} and the other ${withA(b)}.`),
  pairRead: "Lines read from the bottom up, the way a hexagram is read. An open line is common: two people rarely hold all six.",
  pairWaiting: "When both of you have added your birth details, the two charts sit together here.",
  you: "you",
};

function withA(word: string): string {
  return `${/^[AEIOU]/.test(word) ? "an" : "a"} ${word}`;
}

/** How a person designing alone is spoken to in "Who I hope to meet". */
export const SOLO_CHART = {
  lead: "If you like, add your own birth details and read your own Human Design and Gene Keys here. It is for you alone.",
};

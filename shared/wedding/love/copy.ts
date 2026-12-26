/*
 * The love story's words (lane LOVE). A couple's own section may say "we";
 * the solo chart in "Who I hope to meet" never does. The charts speak to the
 * person directly about the read and how it relates to co-creating a space of
 * love (Rye's ruling of 2026-12-04, lane 6a); none of it is about health or
 * money. What a chart says lives in ./readings.ts and ./facts.ts.
 */

import type { CanonPanel } from "../canon";

/** How the books tell one courtship's beginning. Close paraphrase, with book, chapter and page. */
export const MEETING_CANON: CanonPanel = {
  paraphrase: [
    "In the books' telling of one courtship, a boy of eight pulls a small girl out of a puddle at the haymaking, rinses her dress in the lake, and gives her a ride on the hay. She loves him from that day, and he does not look back.",
    "In the years after, she learns all she can: the herbs, the stars, how to weave and to make verses. One day at a fair he comes to see a shirt she has made, and then he sees her. At an evening of games he walks up to her and says that with her he could make a Space of Love that lasts. She says she is ready, and only then does he know her as the little girl from the haymaking.",
    "It is a story the books tell, and not a rule. Your own meeting is yours.",
  ],
  source: ["Book 8 part 2, Rites of Love (chapter 9, pages 101 to 119)", "Book 8 part 2, Rites of Love: Pre-wedding festivities (pages 133 to 134)"],
};

export const LOVE = {
  title: "Our love story",
  lead: "Every part is yours to fill or to leave. Only the two of you see any of it: never your elders, the households, the guests, or a shared copy of the design. If you both ask for a written reading, its words go to write it, and the charts show you exactly which first. It keeps itself as you type.",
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
  handsWaiting: (call: string) => `${call} writes this with their own link.`,
  handsNotYet: (call: string) => `Not written yet. ${call} writes this with their own link.`,
  daysTitle: "Our first days together",
  daysLead: "Perhaps the two of you had a few days early on that you both remember: a visit, a walk, a place where you stayed. Keep them here.",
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
    days: "Our first days together",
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
    "Each of you adds your own birth date, time and town; nobody can add it for the other. Only the two of you see it, and each of you can remove your own at any time, which takes the chart away for both of you. The charts are worked out in this browser, and the design keeps only the birth details. Nothing is sent to any other service unless both of you ask for a written reading, and then only what the reading tab shows you first: never a birth date, time or town, though what your charts say could let someone who knows these systems work out roughly when you were born.",
  soloPrivacy:
    "Only you see this. Nobody you give a link to is ever sent it, and you can remove it at any time. The chart is worked out in this browser, and the design keeps only the birth details. Nothing is sent to any other service unless you ask for a written reading, and then only what the reading tab shows you first: never a birth date, time or town, though what your chart says could let someone who knows these systems work out roughly when you were born.",
  intro:
    "Human Design and the Gene Keys each read the sky at a birth. Here is what that read says about each of you, where you meet, and what to do with it while you make your space of love together.",
  soloIntro:
    "Human Design and the Gene Keys each read the sky at a birth. Here is what that read says about you, and what to do with it while you make your space of love.",
  whose: { mine: "You", theirs: (call: string) => call },
  notYet: (call: string) => `${call} has not added a birth date. Only ${call} can add it, with their own link.`,
  notYetShort: (call: string) => `${call}'s chart appears here once ${call} adds it.`,
  add: "Add your birth details",
  edit: "Change your birth details",
  remove: "Remove your birth details",
  removed: "Removed. Your chart is gone for both of you.",
  soloRemoved: "Removed.",
  cancel: "Not now",
  save: "Save your birth details",
  saving: "Reading the sky",
  date: "Birth date",
  time: "Birth time",
  noTime: "The birth time is not known",
  roughly: "Roughly when?",
  parts: [
    { id: "morning", label: "Morning", spans: [[300, 719]] },
    { id: "afternoon", label: "Afternoon", spans: [[720, 1019]] },
    { id: "evening", label: "Evening", spans: [[1020, 1259]] },
    { id: "night", label: "Night", spans: [[0, 299], [1260, 1439]] },
    { id: "unknown", label: "No idea", spans: [[0, 1439]] },
  ] as const,
  town: "Birth town or city",
  townHint: "The town only sets the clock the time is read in. The list is in this browser; nothing you type is sent.",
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
  reading: "Reading the sky in this browser",
  lost: "The charts have not arrived: the connection dropped. Load this page again to see them.",
  /* the chart */
  tabsLabel: "The charts",
  tabYou: "You",
  tabTogether: "Together",
  tabPractice: "What to do",
  tabSolo: "Your chart",
  tabReading: "A reading",
  profileEyebrow: (code: string) => `Profile ${code}`,
  /** what a profile is, said once under the first one a person meets */
  profileWhat: "A profile is the two lines lived most: the first known within, the second how others meet it first.",
  over: "over",
  gkProfile: (a: string, b: string) => `In the Gene Keys: ${a} over ${b}`,
  lineName: (n: number, hd: string) => `Line ${n} · ${hd}`,
  gkName: (gk: string) => `Gene Keys: ${gk}`,
  patternName: (gk: string) => `Gene Keys names this pattern "${gk}"`,
  gateTheme: (gate: number, theme: string) => `Gate ${gate}: ${theme}`,
  turn: "Turn over",
  turnBack: "Turn back",
  strategy: "Strategy",
  authority: "Authority",
  graphTitle: (you: boolean, name: string) => (you ? "Your bodygraph" : `${name}'s bodygraph`),
  graphLead: "The bodygraph is the drawing of the chart. Colored centers are defined: steady and consistent. White ones are open, where the world comes in. Tap a center to read it and choose among its gates and channels.",
  sideNames: ["Known within", "Seen first by others"] as [string, string],
  tapTitle: "Tap the drawing",
  tapLead: "Tap a center and I tell you what it is and what it means here. Its gates and channels then appear here as buttons, each with its own words.",
  tapPairLead: (them: string) => `Tap a center. Green is you, gold is ${them}, and a glowing line is a channel you only make together. Each center's gates and channels then appear here as buttons.`,
  centerTitle: (name: string, defined: boolean) => `${name}, ${defined ? "defined" : "open"}`,
  /** whose a center is, in the drawing of the two of you */
  pairCenterState: (state: "both" | "you" | "them" | "together" | "open", them: string) =>
    state === "both" ? "defined in both of you" : state === "you" ? "defined in you" : state === "them" ? `defined in ${them}` : state === "together" ? "defined only when you are together" : "open in both of you",
  pairCenterTitle: (name: string, said: string) => `${name}: ${said}`,
  gatesHere: (center: string) => `Gates held in the ${center}`,
  channelsHere: (center: string) => `Channels through the ${center}`,
  noGatesHere: "No gate is held here.",
  backToCenter: (center: string) => `About the ${center}`,
  gateChip: (gate: number, theme: string) => `${gate} · ${theme}`,
  channelChip: (a: number, b: number, title: string) => `${a} to ${b} · ${title}`,
  channelTitle: (a: number, b: number, title: string) => `Channel ${a} to ${b}: ${title}`,
  channelBetween: (a: string, b: string) => `It joins the ${a === "SolarPlexus" ? "Solar Plexus" : a} and the ${b === "SolarPlexus" ? "Solar Plexus" : b}.`,
  gateTitle: (gate: number, theme: string) => `Gate ${gate}: ${theme}`,
  alsoFrom: (line: number, body: string, side: "personality" | "design", you: boolean) =>
    `Also held at line ${line}, from the ${body}, on ${side === "personality" ? (you ? "the side you know in yourself" : "the side they know in themselves") : you ? "the side others see in you first" : "the side others see in them first"}.`,
  activations: "All 26 places in the sky",
  activationsLead: "The Sun, Moon and planets at birth, and again about three months before. Each sits in a gate and a line. Tap one to find it on the drawing.",
  profileTitle: "The two lines of the profile",
  firstLine: "Known within",
  secondLine: "How others meet it",
  activation: "Purpose and work: the Activation Sequence",
  venus: "Love: the Venus Sequence",
  venusLead: "How love moves in a life. Where Gene Keys names a pattern with two words, one is how it can look under strain and the other what it grows into: something to work with together.",
  pearl: "What is brought and served: the Pearl Sequence",
  pearlLead: "How a life serves the whole and what it brings that lasts.",
  moonNote: "Attraction is read from the Moon, which moves fast. With a chosen or rough birth time it may read differently.",
  humanDesign: "Human Design",
  /* the two of us */
  pairTitle: "The two of you",
  pairHeld: (n: number) => `Between you, ${n} of the 6 lines are held: at least one of you carries each.`,
  pairOpenLines: (open: number[]) => (open.length === 1 ? `Still open: line ${open[0]}.` : `Still open: lines ${open.slice(0, -1).join(", ")} and ${open[open.length - 1]}.`),
  pairAllHeld: "All six are held.",
  linesTitle: "The six lines between you",
  linesLead: "Read from the bottom up: line 1 at the bottom, line 6 at the top. Turn a line over to see what it brings, or what to do while it is open.",
  lineState: (state: "both" | "you" | "them" | "open", them: string) => (state === "both" ? "Both of you" : state === "you" ? "You" : state === "them" ? them : "Open"),
  pairGraphTitle: "Your two bodygraphs, laid together",
  pairGraphLead: (them: string) => `Green is you, gold is ${them}. A glowing line is a channel neither of you has alone: you complete it together.`,
  groups: {
    complete: "Where you complete each other",
    bring: "What each of you brings the other",
    familiar: "Familiar ground",
    open: "Still open in both of you",
  },
  groupsNone: {
    complete: "No channel is completed between you: each of your channels is your own.",
    bring: "Neither of you carries something the other lacks entirely.",
    familiar: "You share no whole channel: you meet each other from different ground.",
    open: "Every center is defined once you are together.",
  },
  showMe: "Show me on the drawing",
  pairWaiting: "When both of you have added your birth details, the two charts sit together here: the lines you complete in each other, the lines still open, and what to do with it.",
  /* what to do */
  practiceTitle: "What to do with it",
  practiceLead: "Pick a topic. Each card is drawn from your two charts, for making your space of love together.",
  practiceLeadSolo: "Pick a topic. Each card is drawn from your chart, for making your space of love.",
  bothOfYou: "The two of you",
  yesTogether: "Two kinds of clear yes live in one design. Before a choice is made, ask each other: has your yes had what it needs?",
  tieCondition: (id: string, title: string) => `Question ${id}, ${title}, asks:`,
  tieMeeting: "Keep what you make in How we met, under Our first days together.",
  tieDesign: "Try it in the design: open it side by side.",
  ideaOf: (i: number, n: number) => `Idea ${i} of ${n}`,
  another: "Another idea",
  noTries: "Add your own birth details and ideas for this week appear here.",
  /* sources */
  sources: "Sources",
  you: "you",
};

/**
 * lane 6b: the written reading. Everything the consent screen says: what is
 * sent, to whom, what is kept, and a plain sentence for every refusal. The
 * words the reading itself must keep to are checked on the server
 * (server/wedding/reading.ts).
 */
export const READING = {
  title: (solo: boolean) => (solo ? "A reading written for you" : "A reading of the two of you"),
  lead: (solo: boolean) =>
    solo
      ? "Ask for a reading of your chart and what you have written, by Claude, an AI model made by Anthropic. It is drawn only from what your chart says here and from your own words, and it is written for the land you hope for."
      : "Ask for a reading of your love story and your two charts, written for the two of you by Claude, an AI model made by Anthropic. It is drawn only from what your charts say here and from your own story, and it is about making your space of love together.",
  notSetUp: "Written readings are not set up on this site yet.",
  checking: "Checking whether readings are set up here.",
  needsBirths: (solo: boolean) => (solo ? "Add your birth details first, and you can ask for a reading here." : "When both of you have added your birth details, you can ask for a reading here."),
  sentTitle: "What is sent, and to whom",
  sent: (solo: boolean) => [
    solo ? "Nothing is sent until you say yes." : "Nothing is sent until both of you have said yes, each with your own link.",
    `When ${solo ? "you then ask" : "one of you then asks"}, ${solo ? "this browser sends your chart" : "this browser sends the two charts"} to this site as numbers: where each of the 26 places in the sky fell, as a gate and a line${solo ? "" : ", for each of you"}. The 26 places are the Sun, Moon and planets at birth and about three months before. The site's server builds the message below from them and sends it to Anthropic, the company that makes Claude, which writes the reading.`,
    `What is in it: what ${solo ? "your chart says of you" : "your charts say of each of you and of the two of you"}, the ${solo ? "name you go by here" : "names you show each other"}, the words of your ${solo ? "own story" : "love story"}, and passages from the books this app already holds. No birth date, time, town or time zone is written in it, and not where your land is.`,
    `But what your ${solo ? "chart says is" : "charts say is"} sent, and a chart is worked out from a birth, so someone who knows these systems could work out roughly when ${solo ? "you were" : "each of you was"} born from it.`,
    "Your own story is sent as you wrote it, so read it first: if it names a place or another person, that goes too.",
    solo ? "Your yes covers exactly the words below. If they change, because your story or your birth details change, you are asked to say yes again." : "Each yes covers exactly the words below. If they change, because your story, your names or a birth date change, each of you is asked to say yes again.",
    `What is kept: the reading, with your design, for ${solo ? "you" : "the two of you"} only. It is never in a shared copy. It goes when ${solo ? "you remove it, take back your yes, or change or remove your birth details" : "either of you removes it, takes back your yes, or changes or removes your birth details"}.`,
    "If the first draft breaks one of this app's rules, it is asked for once more with a note of which rule, and nothing else is added.",
  ],
  terms: "What Anthropic does with what it receives is set out in its own terms:",
  termsLinks: [
    { label: "Anthropic's commercial terms", url: "https://www.anthropic.com/legal/commercial-terms" },
    { label: "Anthropic's privacy policy", url: "https://www.anthropic.com/legal/privacy" },
  ],
  showSent: "Everything that would be sent",
  sentSystem: "The instructions that would be sent",
  sentUser: "The message that would be sent",
  showSentLead: "First the instructions, then the one message. This is built in this browser from the same facts and the same words the site would send.",
  yes: "Yes, I agree to send this",
  yesGiven: "You have said yes.",
  yesStale: "Your yes was for earlier words. What would be sent has changed since, so read it again and say yes again if you agree.",
  theirYesStale: (them: string) => `${them}'s yes was for earlier words. ${them} says yes again with their own link.`,
  yesOtherPhone: "You said yes in a browser that works the charts out a little differently from this one, so the words here are not quite the same. Read them and say yes again here to ask from it.",
  /** the words did not change, but two phones work the charts out a little differently (time zone data, say) */
  theirYesOtherPhone: (them: string) =>
    `${them} said yes in a browser that works the charts out a little differently from this one, so the words are not quite the same. To ask from this browser, ${them} opens their own link here and says yes on it.`,
  takeBack: "Take back my yes",
  theirYes: (them: string) => `${them} has said yes.`,
  theirNotYet: (them: string) => `${them} has not said yes yet. ${them} says it with their own link.`,
  write: (solo: boolean) => (solo ? "Write my reading" : "Write our reading"),
  writing: "Writing your reading. It takes about a minute.",
  again: "Write it again",
  remove: "Remove this reading",
  removed: "Removed.",
  keptOn: (date: string, by: string) => `Written ${date}, asked for by ${by}.`,
  limits: (asked: number, ever: number, perDay: number) => `A design can ask for ${perDay} readings in a day and ${ever} in all, whether or not they are kept. This one has asked for ${asked}.`,
  refused: {
    "bad-ask": "That request was not one this site can read, so nothing was sent.",
    "not-set-up": "Written readings are not set up on this site yet.",
    "needs-births": "Both birth dates are needed before a reading can be written.",
    "needs-yes": "Both of you need to say yes first, each with your own link.",
    "needs-yes-again": "What would be sent has changed since a yes was given, so the words below need a new yes before anything is sent.",
    "phones-differ": "Your two browsers work the charts out a little differently, so the words each of you said yes to are not quite the same, and nothing was sent. To ask, both of you say yes in the same browser: open your own link in the browser that will ask, say yes there, and ask from it.",
    busy: "Your reading is already being written. It takes about a minute.",
    "day-limit": "That is as many readings as a design can ask for in a day. Try again tomorrow.",
    "total-limit": "This design has asked for all of its readings, kept or not. There are no more to ask for.",
    "site-limit": "Readings are resting for today across the whole site. Try again tomorrow.",
    "address-limit": "This connection has asked for as many readings as it may today, for any design. Try again tomorrow.",
    "could-not": "I could not write one that kept to my rules, so nothing was kept. You can try again later.",
    unavailable: "The reading could not be written just now, and nothing was kept. Try again in a little while.",
    changed: "Something changed while it was being written, a yes or a birth date, so it was not kept. Ask again when you are ready.",
    offline: "That did not reach me, so nothing was sent. Try again once your connection is back.",
  } as Record<string, string>,
  needsYesSolo: "Say yes first.",
  needsBirthsSolo: "Add your birth date first, and then a reading can be written.",
  /** the two limits with the site's own numbers, as the status the page already holds gives them */
  dayLimit: (perDay: number) => `That is ${perDay} ${perDay === 1 ? "reading" : "readings"} asked for today. Try again tomorrow.`,
  totalLimit: (ever: number) => `This design has asked for all ${ever} of its readings, kept or not. There are no more to ask for.`,
};

/** How a person designing alone is spoken to in "Who I hope to meet". */
export const SOLO_CHART = {
  lead: "If you like, add your own birth details and read your own Human Design and Gene Keys here. It is for you alone.",
};

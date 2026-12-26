/*
 * The words of "Today": the one calm card a partner meets first on a design
 * they have begun. One thing to consider today, the two quiet daily
 * companions (an hour of one's own and picturing the land), and the weekly
 * rest day. Rye's first person where the site speaks; "you" to the person
 * reading. Never "we", "us" or "our" (a person may be designing alone), never
 * a count of things to do, never a streak, a score or a guilt word. A test
 * checks every line here and every nudge `today.ts` builds.
 * No em or en dashes.
 */

import { type CanonPanel } from "./canon";

/** Words this card never uses, on top of the site's own banned list. */
export const TODAY_BANNED = ["task", "tasks", "to-do", "todo", "streak", "score", "overdue", "missing", "incomplete", "must", "should"];

export const TODAY = {
  eyebrow: "Today",
  title: "One thing to consider today",
  another: "Another",
  notToday: "Not today",
  /** after "Not today": the card rests */
  resting: "Resting until tomorrow. The design will be here.",
  showAnyway: "Show it anyway",
  /** when the list has gone round */
  roundAgain: "That is all for today. Here is the first one again.",
  remind: "Remind me here each day",
  remindHint: "Kept only in this browser. Nothing is sent.",
  closeLanding: "Close",
  landingLabel: "Today, for this design",
  companions: "Every day",
  silence: "An hour alone with your own thoughts",
  domain: "Picture the land: each plant, each season, everyone it will hold",
  restChoose: "Choose a rest day for the week",
  restIs: (day: string) => `Your rest day: ${day}`,
  sheetClose: "Close",
  nothingStored: "Nothing is saved from this card.",
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The weekly gathering the books tell of, beside the app's own rest day. A paraphrase with book, chapter and page. */
export const REST_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, Anastasia tells how the young people of a settlement met around a fire in the evenings. Once a week, three or four settlements came together at a place they loved, to sing and to talk.",
    "She says there were many holidays and carnivals in those days, and that each one was a school for the people who took part.",
  ],
  // a land design reads this too, so chapter 10 goes by its number: its title has a wedding in it
  source: ["Book 8 part 2, Rites of Love (chapter 10, page 129)", "Book 6, The Book of Kin: The history of mankind, as told by Anastasia (page 103)"],
};

export const REST = {
  title: "Your rest day",
  lead: "The books tell of a gathering once a week, when neighboring settlements met around a fire to sing and to talk. Choose a day of the week for rest, if one calls to you. It is kept with this design and seen only by the people designing it.",
  leadAlone: "The books tell of a gathering once a week, when neighboring settlements met around a fire to sing and to talk. Choose a day of the week for rest, if one calls to you. It is kept with this design and seen only by you.",
  field: "Rest day",
  none: "No rest day",
  /** said once the choice is kept */
  kept: (day: string) => `Kept: your rest day is ${day}.`,
  keptNone: "Kept: no rest day.",
  /** the nudge itself, on that day */
  today: "It is your rest day",
  whyTwo: "The books tell of neighbors meeting once a week around a fire. Call a gathering, or simply rest.",
  whyOne: "The books tell of neighbors meeting once a week around a fire. Ask a friend or two over, or simply rest.",
  call: "Call a gathering for today",
  callOne: "Ask someone over today",
  rest: "Simply rest",
  rested: "Rest well. The card will be back tomorrow.",
  gatheringTitle: "Rest day gathering",
  gatheringNote: "A small gathering on the rest day, with songs and talk around a fire.",
  sheetTitle: "A gathering for the rest day",
  sheetLead: "Change anything you like before it goes on the calendar.",
  added: (title: string) => `${title} is on the calendar.`,
  /** the rest day, once a gathering is on the calendar for today */
  onCalendar: (title: string) => `${title} is on your calendar for today.`,
  seeIt: "See it",
  save: "Add to the calendar",
};

/**
 * Each nudge's words. `text` is the one-line invitation, `why` one plain line
 * after it, `go` the button's words. Functions take what the line names.
 */
/** The button to Living on it, named as the stage is named for this kind of design. */
export const livingGo = (land: boolean) => (land ? "Open Living on it" : "Open the living map");

export const NUDGE = {
  place: {
    text: "Find where your land is on the map of the world.",
    why: "With a pin, I can tell you its climate, its rain, its frosts and the wild neighbors near you.",
    go: "Open the land",
  },
  dreamPlace: {
    text: "Choose where in the world you dream of this land.",
    why: "A region is enough: its climate decides what grows well there.",
    go: "Open the land",
  },
  shape: {
    text: "Trace the true line of your land.",
    why: "The soft shape it began with is only a dream of it. Your own line makes everything else fit.",
    go: "Open the Land tab",
  },
  picture: {
    text: "Lay a picture of your land under the map.",
    why: "An aerial photo or a sketch, set to scale, lets you design over what is really there.",
    go: "Open the Land tab",
  },
  water: {
    text: "Think about where the rain goes on your land.",
    why: "A pond, a tank or a swale is hard to move later, so water comes early in a design.",
    go: "Open water",
  },
  order: (title: string) => ({ text: `Next in the order of design: ${title.toLowerCase()}.` }),
  /** a gauge of "How whole is it?" with a next step */
  gauge: (title: string) => ({ why: `From "How whole is it?": ${title.toLowerCase()}.` }),
  quietNote: { why: "A quiet note on the design, worth a second look." },
  elder: {
    text: "Someone who read your design left a thought.",
    why: "It waits for your yes or no, whenever you are ready.",
    go: "Read it",
  },
  note: (from: string) => ({
    text: `${from} left a note on the design.`,
    why: "It waits for an answer, or a nod.",
    go: "Open the notes",
  }),
  askEyes: {
    text: "Ask someone whose land you admire to look at the design.",
    why: "Other eyes see what a designer cannot. Their thoughts arrive as notes you can take or leave.",
    go: "Open other eyes",
  },
  offer: {
    text: "Someone offered to bring something that is not on the design yet.",
    why: "You can give it a place on the map, or thank them and let it go.",
    go: "See the offer",
  },
  talkFirst: {
    text: "Someone would like to bring something you asked to talk about first.",
    why: "It waits for your answer.",
    go: "Open the circle",
  },
  nobody: (label: string) => ({
    text: `${label.charAt(0).toUpperCase()}${label.slice(1)} is still open for someone to bring.`,
    why: "Someone in the circle may be glad to, if they are asked.",
    go: "Open the circle",
  }),
  ground: (label: string, season: string) => ({
    text: `${label} is ready to go into the ground, and ${season} is a good time for it.`,
    why: "A young plant settles best when the ground is soft and the weather is gentle.",
    go: "Open it",
  }),
  holiday: (name: string, away: string) => ({
    text: `${name} is ${away}.`,
    why: "One of the eight days of the sun's year. Think how you would like to keep it.",
    go: "See the year",
  }),
  ripe: (label: string) => ({
    text: `${label} may be ripe now. Go and taste it.`,
    why: "The books tell of picking a berry or two the very moment they ripen.",
    go: "Open its page",
  }),
  groveNone: {
    text: "Give the family tree a grove around it.",
    why: "A clearing at the heart of the land, where trees for births and for those remembered can gather.",
    go: "Open the design",
  },
  kin: {
    text: "Write down the name of someone in your family.",
    why: "The books tell of peoples who honor their kin back to the seventh generation.",
    go: "Open kin",
  },
  forWhom: {
    text: "Say in a few words who this land is for.",
    why: "The books tell of land kept for the children, and their children after them.",
    },
  /* ---- the rite's own order, while the day is still ahead ---- */
  story: {
    text: "Write a few lines of how you met.",
    why: "The story of the two of you is where the rite begins.",
    go: "Open the story",
  },
  design: {
    text: "Place a first tree on the land.",
    why: "A great tree is a good first choice. Everything else can grow around it.",
    go: "Open the design",
  },
  dayDate: {
    text: "Choose the day, when it feels right.",
    why: "With a date, the year's holidays, the visiting and the print pack can count toward it.",
    go: "Open the day",
  },
  visiting: {
    text: "Name a household you would like to visit.",
    why: "In the books, the people of every house are visited and asked in person.",
    go: "Open the visiting",
  },
  festivities: {
    text: "Think about the days of games before the day.",
    why: "In the books, games by the fire are how the young people of several villages meet, laugh and find each other.",
    go: "Open the festivities",
  },
  words: {
    text: "Read the words of the day together, and say one of your lines your way.",
    why: "The whole rite stands ready, in the order it is said. You can leave every line as it is.",
    go: "Open the words",
  },
  visit: {
    text: "A household or two may still be glad of a knock on the door.",
    why: "In the books, every house is visited in the weeks before the day. A visit may be welcome.",
    go: "Open the visiting",
  },
  print: {
    text: "Look over the print pack.",
    why: "The stakes, the map and each person's card are easier to print a little early.",
    go: "Open print",
  },
  eve: {
    text: "The eve is close. Look over how the land is readied.",
    why: "Stakes at every spot, the holes open, water and mulch set out, and then rest.",
    go: "Open the eve",
  },
  /* ---- gentle things, for a design that is whole enough ---- */
  walk: {
    text: "Walk the land with the map in your hand.",
    why: "Standing where a tree will go tells you things a screen cannot.",
    go: "Open the Land tab",
  },
  journal: {
    text: "Write one line about the land in the journal.",
    why: "A line a day becomes the story of the place.",
  },
  grove: {
    text: "Sit a while in the family grove.",
    why: "Nothing is asked of you there. Just be with the trees.",
    go: "Open the grove",
  },
  years: {
    text: "Look at your land fifty years from now.",
    why: "The living map can show the trees grown, the way those who come after you will see them.",
  },
};

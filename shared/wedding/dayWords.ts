/*
 * The words of the circle and the day, for a wedding and for a planting day.
 * A wedding walks the whole rite. A land design that has called a planting
 * day gathers its people the same way, but it is not a wedding: no couple, no
 * beloved, no God or Goddess, no crown and no rite. Everything in the circle
 * and day folders that differs between the two is asked of dayWords(plan),
 * so a screen never has to decide for itself.
 * Also here, because they belong to these two folders: the seed held in the
 * mouth, the first shelter and table, gifts of care for after a birth, the
 * visiting notice, and the later planting rounds. What the books tell is a
 * close paraphrase with book, chapter and page; what is the app's own is
 * offered without their name; and none of it says what a practice does for
 * health.
 * Pure: no React, no browser. No em dashes.
 */

import { PANELS } from "./canon";
import { DAY, INVITE, LAND_COPY, STAGE_COPY } from "./copy";
import { plantById } from "./plants";
import { familyName, riteRoles } from "./rite";
import { coupleFull, coupleTitle, crownLine, designTitle, who } from "./terms";
import type { ItemIn } from "./steps";
import { LIMITS, ROLE_KIND, type Item, type Plan, type Seat } from "./types";

/** What dayWords needs from a plan. The items are only read to find the mound. */
export type WordsPlan = Pick<Plan, "couple" | "kind" | "name"> & Partial<Pick<Plan, "items" | "settings">>;

export type GroupKey = "day" | "small" | "hands" | "made" | "land" | "care" | "later";

/** The first word of a sentence in capitals: "the Goddess" becomes "The Goddess". */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const WEDDING_GROUPS: Record<GroupKey, string> = {
  day: "Trees and plants for the wedding day",
  small: "Small gifts at the foot of a tree",
  hands: "Helping hands",
  made: "The feast, music and things made by hand",
  land: "Tools, materials, places and animal homes",
  care: "Gifts of care for after a birth",
  later: "Plantings for later seasons",
};

export interface DayWords {
  /** true for a land design: it speaks of a planting day, never a wedding */
  land: boolean;
  /** true for a land design one person is making on their own: it never says "we", "us" or "our" for them */
  solo: boolean;
  /** how the people of this design speak of themselves: "we", "us", "our", or "I", "me", "my" for one person */
  voice: { we: string; us: string; our: string };
  /** the circle as a household or a guest reads it: a wedding's gifts, or what people bring to a planting day */
  bring: {
    /** "Your gifts", or "What you are bringing" */
    yours: string;
    /** the button on a card: "Open this gift", or "Open this one" */
    open: string;
    /** the heading over every open thing: "The gifts", or "What to bring" */
    all: string;
    /** the link back to the list: "All the gifts", or "Everything to bring" */
    back: string;
    /** the eyebrow over one thing: "a gift", or "something to bring" */
    one: string;
    /** "Small gifts that help this tree", or "Small plants that help this tree" */
    small: string;
    /** what the map says about a thing that is not open to bring */
    notOpen: (label: string) => string;
    /** the line under the circle map */
    mapHint: string;
    /** the map's own label */
    mapLabel: string;
    noneOpen: string;
    allTaken: string;
    /** "Only the couple see it.", or "Only the person designing Hill Farm sees it." */
    onlyKeepers: string;
    /** the note field on the form to bring something */
    noteLabel: string;
    /** the email field on that form */
    emailLabel: string;
    /** the title of the form when it waits for an answer, and of the notice above it */
    askTitle: string;
    talkFirst: string;
    talkFirstBody: string;
    /** after asking to bring something that waits for an answer */
    asked: string;
    /** a missing name on the form */
    nameMissing: string;
    /** when a choice made on another phone cannot be matched */
    noMatch: string;
    /** the label over a note the people of this design wrote on a thing */
    fromUs: string;
    /** the place to offer something that is not on the list */
    offerLead: string;
    offerSend: string;
    waitingAnswer: string;
    waitingRead: string;
    placed: string;
    noMoney: string;
    gone: string;
    goneButton: string;
    /** "Your gift is chosen" on the invitation */
    chosen: string;
    /** the heading over what a guest brings on the day: one, or more than one */
    dayOne: string;
    dayMany: string;
  };
  /** the invitation, in the voice of the people of this design */
  invite: { cameToTell: string; welcome: string; comeOn: string; tellYou: string };
  /** the one question on it: will this household be there, and how many of them (shared/wedding/coming.ts) */
  coming: {
    ask: string;
    /** the two answers. They fit one person as well as a family: an invitation goes to both */
    yes: string;
    no: string;
    howMany: string;
    counted: string;
    /** once the number has gone as far as it goes */
    most: string;
    /** what the people of this design say back, in their own hand, to so many of them, or to a no (0) */
    heard: (people: number) => string;
    /** who sees the answer, and until when it can be changed */
    sees: string;
    /** when the day has moved since they answered */
    moved: string;
  };
  /** what a household or a guest reads where the people of this design read their own instructions */
  guest: {
    circle: { lead: string; hand: string };
    /** the lead over the rhyme wall */
    festivities: string;
    /** at the foot of "Where your things go": they have no print page, so their paper is a picture */
    keepPage: string;
    /** how the morning goes, for someone who comes to a wedding: short, on their own page of the day. Empty for a planting day. */
    morning: string[];
    /** a gift whose day is not set yet: "Sarah and John will tell you when." by name, and in their own voice while no name is given */
    tellWhen: string;
  };
  /** "The wedding day" or "The planting day" */
  dayName: string;
  /** the people of this design, as a sentence names them: "Sarah and John", "Hill Farm", or "this land" */
  host: string;
  /** a label over a screen: the couple's title, or the land's name */
  hostTitle: string;
  /** the heading on paper */
  heading: string;
  /** "at dawn" or "on the day", for the line about where to stand */
  dawn: string;
  /** the names of the gift groups */
  groups: Record<GroupKey, string>;
  /** the name of the visiting stage */
  visitingName: string;
  visiting: { title: string; lead: string; hand: string; notForYou: string; shareTitle: (h: string) => string; guestShareTitle: string; guestShareText: string };
  invitation: { heading: string; mapLabel: string };
  /** the line when a gift cannot be placed on the map right now */
  declined: (host: string) => string;
  day: {
    notSet: string;
    paperFirst: string;
    afterPlanting: string;
  };
  reader: {
    /** "The rite" or "The naming" */
    name: string;
    lead: string;
    intro: string;
    whoTitle: string;
    whoLine: (speakers: Seat[]) => string;
    whoHint: string;
  };
  print: {
    mapTitle: string;
    mapHint: string;
    cardsHint: string;
    stakesHint: string;
  };
}

/** What is asked about coming, in the voice of the people who ask: "we", or "I" for one person. */
const comingWordsOf = (v: { we: string; us: string }): DayWords["coming"] => ({
  ask: "Will you be there?",
  yes: "Yes, gladly",
  no: "Sadly, no",
  howMany: "How many of you?",
  counted: "Children counted",
  most: `More than ${LIMITS.coming} of you? Tell ${v.us} when ${v.we} see you.`,
  heard: (people) => (people < 1 ? `Thank you for telling ${v.us}.` : `${cap(v.we)} will look for ${people === 1 ? "you" : `${people} of you`} at the gate.`),
  sees: `Only ${v.we === "I" ? "I" : "the two of us"} see your answer, and you can change it until the day.`,
  moved: `The day has moved since you answered, so ${v.we} ask again.`,
});

const GUEST_HAND = "Choose with your heart.";
const GUEST_KEEP = "Take a picture of this page before you leave home, in case there is no signal at the gate.";

/**
 * Where the person who brings something goes, and when: on the day they walk to
 * its spot when it is named, and nobody stands there before. `row` is for a
 * share of a hedge or a row, where they walk to a stretch of it.
 */
export function walkToSpot(dawn: string, spot: number, row = false): string {
  return `${cap(dawn)}, when it is named, you will walk to ${row ? `your own stretch of row ${spot}` : `spot ${spot}`} and stand there with what you bring.`;
}

/** The same while a yes is still awaited. */
export const walkToSpotIf = (spot: number, row = false): string =>
  ` If they say yes, you will walk to ${row ? `your own stretch of row ${spot}` : `spot ${spot}`} when it is named, and stand there with what you bring.`;

/** How the morning goes, as a household or a guest needs to know it. In the order of the rite (shared/wedding/rite.ts). */
function guestMorning(plan: WordsPlan): string[] {
  if (!plan.settings) return [];
  const { teller, listener, both, crowned, each } = riteRoles(plan.settings);
  const n = (s: Seat) => who(plan, s).call;
  return [
    "Everyone stands around the edge of the land with what they bring. Nobody plants yet.",
    `${cap(n(teller))} ${both ? `and ${n(listener)} tell` : "tells"} the whole land, plant by plant. When yours is named, walk to its place and stay there.`,
    `Then both families ask, and ${each ? "the two of them crown each other" : `${n(crowned)} is crowned`}. You are a witness to it.`,
    "After the thanks everyone plants at once. If you have no place of your own, walk around the edge with the others and sow seeds.",
  ];
}

/* ---------------- a wedding ---------------- */

function weddingWords(plan: WordsPlan): DayWords {
  const together = !!plan.couple.together;
  const speaker = (seat: Seat) => cap(who(plan, seat).call);
  return {
    land: false,
    solo: false,
    voice: { we: "we", us: "us", our: "our" },
    bring: {
      yours: "Your gifts",
      open: "Open this gift",
      all: "The gifts",
      back: "All the gifts",
      one: "a gift",
      small: "Small gifts that help this tree",
      notOpen: (label) => `${label} is part of the land, not a gift.`,
      mapHint: "Tap a spot to open that gift. A lit spot has someone bringing it.",
      mapLabel: "Map of the land. Lit spots are gifts someone is bringing. Press one to open it.",
      noneOpen: "No gifts are open yet. Come back soon.",
      allTaken: "Every gift has someone bringing it. Thank you. You can still offer something else, below.",
      onlyKeepers: "Only the couple see it.",
      noteLabel: "A note for the couple (optional)",
      emailLabel: `Email, if you like. Only ${coupleTitle(plan)} see it.`,
      askTitle: "Tell them you would like to bring it",
      talkFirst: "Talk with us first",
      talkFirstBody: `This one lasts a long time, so ${coupleTitle(plan)} would like to talk with you before it is settled. Tell them you would like to bring it, and they will answer you.`,
      asked: `We have told ${coupleTitle(plan)}. They will answer you.`,
      nameMissing: "Add your name, so we know who is bringing it.",
      noMatch:
        "We could not match that. If you chose this through a link the couple sent you, open that same link here. If you chose it from the open link, type the name and the email exactly as you gave them, or ask the couple to set your email on it.",
      fromUs: "From us",
      offerLead: `If your heart says something that is not on the list, tell ${coupleTitle(plan)}. A song, a seedling from your own tree, a loaf, a day of work.`,
      offerSend: `Send it to ${coupleTitle(plan)}`,
      waitingAnswer: `Waiting for ${coupleTitle(plan)} to answer.`,
      waitingRead: `Waiting for ${coupleTitle(plan)} to read it.`,
      placed: `${coupleTitle(plan)} placed it on the map`,
      noMoney: INVITE.noMoney,
      gone: "That gift is no longer here. The couple may have changed the design a moment ago.",
      goneButton: "See all the gifts",
      chosen: "Your gift is chosen",
      dayOne: "Your gift",
      dayMany: "Your gifts",
    },
    invite: { cameToTell: INVITE.cameToTell, welcome: INVITE.welcome, comeOn: "We would love you to come.", tellYou: "We will tell you as soon as it is." },
    coming: comingWordsOf({ we: "we", us: "us" }),
    guest: {
      circle: {
        lead: "Everything on this land can be brought by someone: a tree, a tool, a day of work, a dish for the feast. Choose what is yours, and your spot on the map lights up with your name.",
        hand: GUEST_HAND,
      },
      festivities: `The weeks before the ${together ? "day" : "wedding"} are a good time for chastushki: short, teasing rhymes about ${who(plan, "a").call} and ${who(plan, "b").call}, said or sung aloud. Add yours to the wall. There are games below too, and two of them are the books' own.`,
      keepPage: GUEST_KEEP,
      morning: guestMorning(plan),
      tellWhen: `${namesOf(plan) || "We"} will tell you when.`,
    },
    // a couple already together marries a land, not each other: their day is just the day
    dayName: together ? "The day" : "The wedding day",
    host: coupleTitle(plan),
    hostTitle: coupleTitle(plan),
    heading: coupleFull(plan),
    dawn: "at dawn",
    groups: together ? { ...WEDDING_GROUPS, day: "Trees and plants for the day" } : WEDDING_GROUPS,
    visitingName: "The visiting",
    visiting: {
      title: STAGE_COPY.visiting.title,
      lead: STAGE_COPY.visiting.lead,
      hand: STAGE_COPY.visiting.hand ?? "",
      notForYou: "This page is for the couple. Your own page is your invitation.",
      shareTitle: (c) => `An invitation from ${c}`,
      guestShareTitle: `${coupleTitle(plan)} invite you`,
      guestShareText: together ? `Come and choose a gift for ${coupleTitle(plan)}'s land.` : `Come and choose a gift for ${coupleTitle(plan)}'s wedding land.`,
    },
    invitation: {
      heading: together ? INVITE.together : INVITE.married,
      mapLabel: "The couple's land from above. Glowing spots carry the names of guests who have already chosen a gift.",
    },
    declined: (host) => `${host} thank you, and cannot place this one right now.`,
    day: {
      notSet: "The couple have not set the day yet.",
      paperFirst: DAY.paperFirst,
      afterPlanting: DAY.afterPlanting,
    },
    reader: {
      name: "The rite",
      lead: "Set the day, then read through the rite together. When the light comes, it is told from the mound.",
      intro: "",
      whoTitle: "Who tells the land, and who crowns",
      whoLine: (speakers) =>
        `${speakers.length === 2 ? `${speaker(speakers[0])} and ${who(plan, speakers[1]).call} tell the land in turns.` : `${speaker(speakers[0] ?? "a")} tells the land.`} ${plan.settings ? crownLine({ couple: plan.couple, settings: plan.settings }) : ""}`.trim(),
      whoHint: "Change this in settings",
    },
    print: {
      mapTitle: together ? "The map for the day" : "The wedding day map",
      mapHint: "The land in ink, every spot numbered, and who stands where.",
      cardsHint: "Up to eight to a page, with dashed lines to cut along.",
      stakesHint: "Up to twenty to a page, to tie to each stake.",
    },
  };
}

/* ---------------- a land design: a planting day ---------------- */

/** The names the people of a design go by, "Sarah and John", or "" when none was given. */
function namesOf(plan: WordsPlan): string {
  const names = (["a", "b"] as Seat[]).map((s) => plan.couple.seats[s].name?.trim()).filter((n): n is string => !!n);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : (names[0] ?? "");
}

function landWords(plan: WordsPlan): DayWords {
  const named = plan.name?.trim();
  const host = named || namesOf(plan) || "this land";
  const hasMound = !!plan.items?.some((i) => i.role === "mound");
  const where = hasMound ? "the mound" : "the gate";
  // one person on their own speaks as "I", and two who design it together as "we"
  const solo = !plan.couple.seats.b.joined;
  // one person alone is never "the first reader": they are the one who designs the land
  const reader = (seat: Seat) => plan.couple.seats[seat].name?.trim() || (solo ? `The person designing ${host}` : seat === "a" ? "The first reader" : "The second reader");
  const v = solo ? { we: "I", us: "me", our: "my" } : { we: "we", us: "us", our: "our" };
  const We = solo ? "I" : "We";
  const keepers = solo ? `the person designing ${host}` : `the people designing ${host}`;
  const onlyKeepers = solo ? `Only the person designing ${host} sees it.` : `Only the people designing ${host} see it.`;
  return {
    land: true,
    solo,
    voice: v,
    bring: {
      yours: "What you are bringing",
      open: "Open this one",
      all: "What to bring",
      back: "Everything to bring",
      one: "something to bring",
      small: "Small plants that help this tree",
      notOpen: (label) => `${label} is part of the land, and not something to bring.`,
      mapHint: "Tap a spot to open it. A lit spot has someone bringing it.",
      mapLabel: "Map of the land. Lit spots are things someone is bringing. Press one to open it.",
      noneOpen: "Nothing is open to bring yet. Come back soon.",
      allTaken: "Everything has someone bringing it. Thank you. You can still offer something else, below.",
      onlyKeepers,
      noteLabel: `A note for ${host}, if you like`,
      emailLabel: `Email, if you like. ${onlyKeepers}`,
      askTitle: "Tell them you would like to bring it",
      talkFirst: `Talk with ${v.us} first`,
      talkFirstBody: `This one lasts a long time, so ${v.we} would like to talk with you before it is settled. Tell ${v.us} you would like to bring it, and ${v.we} will answer you.`,
      asked: "Your ask is sent. The answer will show here.",
      nameMissing: "Add your name, so it is clear who is bringing it.",
      noMatch: `That did not match. If you chose this through a link you were sent, open that same link here. If you chose it from the open link, type the name and the email exactly as you gave them, or ask ${keepers} to set your email on it.`,
      fromUs: solo ? "From me" : "From us",
      offerLead: `If your heart says something that is not on the list, tell ${v.us} here. A song, a seedling from your own tree, a loaf, a day of work.`,
      offerSend: "Send it",
      waitingAnswer: "Waiting for an answer.",
      waitingRead: "Waiting to be read.",
      placed: "It has a place on the map now",
      noMoney: "Nothing here is bought or sold. What people bring is trees, tools and helping hands.",
      gone: "That one is no longer here. The design may have changed a moment ago.",
      goneButton: "See everything to bring",
      chosen: "You are bringing it",
      dayOne: "What you are bringing",
      dayMany: "What you are bringing",
    },
    invite: {
      cameToTell: `${We} came to tell you.`,
      welcome: `Come as you are, and bring what your hands can carry. ${We} would love to plant this land with you.`,
      comeOn: `${We} would love you to come.`,
      tellYou: `${We} will tell you as soon as it is.`,
    },
    coming: comingWordsOf(v),
    guest: { circle: { lead: LAND_COPY.circle.lead, hand: GUEST_HAND }, festivities: LAND_COPY.festivities.lead, keepPage: GUEST_KEEP, morning: [], tellWhen: `${namesOf(plan) || We} will tell you when.` },
    dayName: "The planting day",
    host,
    hostTitle: designTitle({ ...plan, kind: "land" }),
    heading: designTitle({ ...plan, kind: "land" }),
    dawn: "on the day",
    groups: { ...WEDDING_GROUPS, day: "Trees and plants for the planting day", small: "Small plants at the foot of a tree", made: "Food, music and things made by hand", care: "Care for after a birth" },
    visitingName: solo ? "Who I ask" : "Who we ask",
    visiting: {
      title: solo ? "Who I ask" : "Who we ask",
      lead: "In the books people go to every door and say what they admire there, and that praise is what moves each family to choose what to bring. Write what you admire about each household before you ask them to the planting day.",
      hand: "Praise what you see, and mean it.",
      notForYou: "This page is for the people of this design. Your own page is your invitation.",
      shareTitle: (c) => `An invitation from ${c}`,
      guestShareTitle: `Come and plant with ${host}`,
      guestShareText: `Come and choose a plant to bring for ${host}'s planting day.`,
    },
    invitation: {
      heading: `Come and plant with ${v.us}`,
      mapLabel: "The land from above. Glowing spots carry the names of people who have already chosen what to bring.",
    },
    declined: (h) => `Thank you from ${h}. This one cannot be placed right now.`,
    day: {
      notSet: "The day has not been set yet.",
      paperFirst: "Print the map and the cards the night before, and bring them with you. Paper still works when a phone does not.",
      afterPlanting: "What everyone planted here today will grow with the years.",
    },
    reader: {
      name: "The naming",
      lead: `Set the day, then read through the naming. When everyone is gathered, begin it from ${where}.`,
      intro: `Stand at ${where} and say where each plant will go. Then everyone plants at once.`,
      whoTitle: "Who reads",
      whoLine: (speakers) => (solo ? "You name the plants." : speakers.length === 2 ? `${reader(speakers[0])} and ${reader(speakers[1])} take turns naming the plants.` : `${reader(speakers[0] ?? "a")} names the plants.`),
      whoHint: "Change this in settings",
    },
    print: {
      mapTitle: "The planting day map",
      mapHint: "The land in ink, every spot numbered, and who stands where.",
      cardsHint: "Up to eight to a page, with dashed lines to cut along.",
      stakesHint: "Up to twenty to a page, to tie to each stake.",
    },
  };
}

/** The words for this design: the wedding's own, or a planting day's. */
export function dayWords(plan: WordsPlan): DayWords {
  return plan.kind === "land" ? landWords(plan) : weddingWords(plan);
}

/* ---------------- the seed held in the mouth (item 1) ---------------- */

export type SeedKind = "seed" | "root";

/** Which plants carry the seed line: seeds, and bare root plants. The rule is the eve checklist's own. */
export function seedKind(item: Pick<Item, "role" | "size" | "plantId">): SeedKind | null {
  if (ROLE_KIND[item.role] !== "plant") return null;
  if (item.size === "seed") return "seed";
  const bare = item.size ? item.size === "bare-root" : !!plantById(item.plantId)?.bareRoot;
  return bare ? "root" : null;
}

export const SEED = {
  /** on the gift page and in the planting step */
  seed: "In the books, a seed is held in the mouth before it is planted, and then between the palms, so that it comes to know the one who plants it. A bought seed may be treated, so hold yours in your closed hand for a moment.",
  root: "In the books, a seed is held in the mouth before it is planted, so that it comes to know the one who plants it. With a bare root plant, you may hold it close to you for a moment before it goes in.",
  /** on a printed card, where room is short */
  cardSeed: "In the books, a seed is held for a while before it is planted, and comes to know the one who plants it. You might hold yours in your closed hand.",
  cardRoot: "In the books, a seed comes to know the one who plants it. You might hold your plant close for a moment before it goes in.",
  title: "The books' teaching",
  source: "Book 1, Anastasia: Advice from Anastasia (pages 64 to 65).",
  cardSource: "Book 1, page 64",
} as const;

export const seedLine = (kind: SeedKind) => SEED[kind];
export const seedCardLine = (kind: SeedKind) => (kind === "seed" ? SEED.cardSeed : SEED.cardRoot);

/* ---------------- the first shelter and table (item 5) ---------------- */

export const FIRST_NIGHT = {
  label: "Our first shelter and table",
  note: "Hands to raise a simple shelter and lay a table, and the poles, boards and thatch to make them.",
  qty: 6,
  open: "Open it to the circle",
  title: "A first shelter and table",
  lead: "You have chosen to keep the first night on the land. If you like, open one gift that the whole circle can take on together: hands and materials for a simple shelter, or to finish a first house, and a table laid in it.",
  done: "It is open to the circle. You will find it among the gifts below.",
  fromBooks: "From the books",
} as const;

/** The one open gift for the first shelter and table, as the registry adds it. */
export const firstNightItem = (): ItemIn => ({ role: "work", label: FIRST_NIGHT.label, qty: FIRST_NIGHT.qty, when: "day", gift: { open: true, note: FIRST_NIGHT.note } });

export const isFirstNight = (item: Pick<Item, "role" | "label">) => item.role === "work" && item.label.trim().toLowerCase() === FIRST_NIGHT.label.toLowerCase();

/** The line from the books for the first shelter and table, and where it comes from. */
export function firstNightFor(plan: WordsPlan): { line: string; source: string } {
  if (plan.kind === "land") {
    return {
      line: "In the books, the best craftsmen of two villages build a little log house on the newly planted land, through a night and a day, singing as they work. The women set the best of their harvest inside, and then everyone leaves it to the ones who made the land.",
      source: "Book 6, The Book of Kin: The history of mankind, as told by Anastasia (pages 115 to 116)",
    };
  }
  return {
    line: "In the books, the best craftsmen of two villages build a little log house on the newly planted land while the two rest apart for two nights. The women set the best of their harvest inside, and the two mothers make the bed.",
    source: PANELS["first-night"].source.join(". "),
  };
}

/* ---------------- gifts of care after a birth (item 16) ---------------- */

export interface CareKind {
  key: "meals" | "chores" | "company";
  label: string;
  role: "feast" | "work";
  note: string;
  choice: string;
}

export const CARE = {
  round: "Care after a birth",
  title: "Care for the first forty days",
  lead: "After a birth, a house needs rest and other people's hands. If it would help, you can ask your circle for a little care. Nobody sees it until you open it.",
  firstDay: "The first day",
  firstHint: "The day you expect to need care, or any day you choose. Four dates follow, ten days apart.",
  kinds: [
    { key: "meals", label: "A meal for the house", role: "feast", note: "Bring a meal that needs nothing more than warming, so no one has to cook that day.", choice: "Meals" },
    { key: "chores", label: "An hour of house work", role: "work", note: "An hour of dishes, washing, sweeping or tending the garden, whatever the house needs that day.", choice: "House work" },
    { key: "company", label: "An afternoon of company", role: "work", note: "Come and sit a while, hold the child if you are asked to, and go when it is time to rest.", choice: "Company" },
  ] as CareKind[],
  open: "Open these to the circle",
  none: "Choose at least one kind of care.",
  noDate: "Choose the first day.",
  opened: "These are open to your circle now. You will find them below, with their dates.",
  offsets: [0, 10, 20, 30] as number[],
} as const;

export const isCare = (item: Pick<Item, "round">) => item.round === CARE.round;

/**
 * The gifts of care the registry adds when the partners open them: each kind
 * they chose, on four dates ten days apart from the first day. They are for
 * a later time, so they never land on a planting day's cards or stakes.
 */
export function careItems(firstDay: string, keys: CareKind["key"][]): ItemIn[] {
  const kinds = CARE.kinds.filter((k) => keys.includes(k.key));
  return CARE.offsets.flatMap((off) =>
    kinds.map((k) => ({ role: k.role, label: k.label, qty: 1, when: "later" as const, round: CARE.round, gift: { open: true, date: addDays(firstDay, off), note: k.note } })),
  );
}

/** The day `offset` days after a YYYY-MM-DD date, as YYYY-MM-DD. Empty when the date is not one. */
export function addDays(ymd: string, offset: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return "";
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + offset * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/* ---------------- the visiting notice (item 9) ---------------- */

/** Whole days from `now` (local) to a YYYY-MM-DD date. Null when it is not a date. Negative once it has passed. */
export function daysUntil(ymd: string | undefined, now: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd ?? "");
  if (!m) return null;
  const day = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((day - today) / 86_400_000);
}

export const VISITING_WEEKS = 6;

export interface VisitingNotice {
  /** "15 weeks to go" */
  weeks: string;
  /** the gentle note, only in the last six weeks and only for a house not yet told */
  note?: string;
}

/**
 * How long until the day, for a household card. Null with no date or when the
 * day has gone by. In the last six weeks, a house that has not opened its
 * invitation gets a gentle note. In the books the round of the houses is made in
 * the last two weeks; the six weeks are the app's own, so there is time to go.
 */
export function visitingNotice(plan: WordsPlan, date: string | undefined, opened: boolean, now: Date = new Date()): VisitingNotice | null {
  const days = daysUntil(date, now);
  if (days === null || days < 0) return null;
  const weeks = days === 0 ? "The day is today" : days < 7 ? `${days} ${days === 1 ? "day" : "days"} to go` : `${Math.floor(days / 7)} ${Math.floor(days / 7) === 1 ? "week" : "weeks"} to go`;
  const out: VisitingNotice = { weeks };
  if (days <= VISITING_WEEKS * 7 && !opened) {
    out.note =
      plan.kind === "land"
        ? "This house has not opened its invitation yet, so a visit may be welcome. In the books, the people go to every door themselves in the last weeks before the day. (Book 8 part 2, Rites of Love, page 138.)"
        : "This house has not opened its invitation yet, so a visit may be welcome. In the books, the couple go to every door themselves in the last weeks before the day. (Book 8 part 2, Rites of Love: The wedding rite, page 138.)";
  }
  return out;
}

/* ---------------- later planting rounds (item 5 of this lane) ---------------- */

export const LATER_NAME = "A later season";

/** The round an item belongs to, by its name. */
export const roundName = (item: Pick<Item, "round">) => item.round?.trim() || LATER_NAME;

export interface Round {
  name: string;
  items: Item[];
}

/** What puts later rounds in the order they come: the day itself, the land's half of the world, and the planting days already called. */
export interface RoundClock {
  date?: string;
  hemisphere: "N" | "S";
  gatherings?: readonly { title: string; date: string }[];
}

const SEASON_MONTH: Record<string, number> = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 };

/** About when a round comes, as YYYY-MM-DD: its called planting day, or the season its name speaks of. Only for sorting, never shown. */
function roundTime(name: string, clock: RoundClock): string | null {
  const called = clock.gatherings?.find((g) => g.title === roundGatheringTitle(name));
  if (called) return called.date;
  const date = clock.date ?? "";
  const year = Number(date.slice(0, 4));
  if (/^(first anniversary|a year on)$/i.test(name)) return `${year + 1}${date.slice(4)}`;
  const m = /^(?:the )?first (spring|summer|fall|autumn|winter)$/i.exec(name);
  if (!m) return null;
  const month = SEASON_MONTH[m[1].toLowerCase()];
  const start = `-${String(clock.hemisphere === "S" ? ((month + 5) % 12) + 1 : month).padStart(2, "0")}-01`;
  // a spring that opens within about eight weeks of the day is the one the day belongs to, so the first after it is next year's
  const from = /spring/i.test(m[1]) ? addDays(date, 56) : date;
  return [year, year + 1, year + 2].map((y) => `${y}${start}`).find((t) => t >= from) ?? null;
}

/**
 * Later rounds in the order they come. Names a couple wrote themselves have
 * no season to read, so they keep their order after the ones that do, and the
 * plants with no round of their own come last. With no date set, nothing moves.
 */
export function sortRounds<T>(rounds: readonly T[], nameOf: (r: T) => string, clock: RoundClock): T[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clock.date ?? "")) return [...rounds];
  const at = (r: T) => roundTime(nameOf(r), clock) ?? (nameOf(r) === LATER_NAME ? "~~" : "~");
  return rounds
    .map((r) => ({ r, t: at(r) }))
    .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0))
    .map((x) => x.r);
}

/** The plants marked for a later season, grouped by round: in the order they come when a clock is given, else as they were added. Care gifts are not plants and never appear. */
export function laterRounds(items: Item[], clock?: RoundClock): Round[] {
  const out: Round[] = [];
  for (const it of items) {
    if (ROLE_KIND[it.role] !== "plant" || it.when !== "later") continue;
    const name = roundName(it);
    const r = out.find((x) => x.name === name);
    if (r) r.items.push(it);
    else out.push({ name, items: [it] });
  }
  return clock ? sortRounds(out, (r) => r.name, clock) : out;
}

/** The calendar entry that calls a round's planting day. It is a gathering, so everyone in the circle can see it. */
export const roundGatheringTitle = (name: string) => `Planting day: ${name}`;

export const ROUNDS = {
  title: "The next planting days",
  lead: "Some plants wait for another season. Each round is its own list, and you can ask your circle to bring it, on a day you call.",
  call: "Call this planting day",
  change: "Change the date",
  clear: "Take the date off",
  dateLabel: "The date of this planting day",
  noDate: "No date yet",
  read: "Read this round",
  readLead: "Read the plants of this round aloud, one by one. This reading stays in this browser. Each person marks their own plant in the ground.",
  guestHeading: "Plants you are bringing for later",
  guestLead: "These plants wait for their season. Each has a number on its own list, and a walk from the gate.",
  mark: "It is in the ground",
  marked: "It is in the ground. Thank you.",
  unmark: "Not yet",
  back: "Back to the day",
  finish: "This round is read",
} as const;

/** The print stage of a land design that has called a planting day. */
export const PLANTING_PRINT = {
  lead: "Print what you need to carry to the land: the map, the plant list, a card for each person bringing a plant and a label for each stake.",
  pack: "The pack, as it will print",
} as const;

/* ---------------- calling a planting day (item 36) ---------------- */

export const PLANTING_CALL = {
  title: "A planting day",
  what: "A planting day is when the people you ask come with trees and tools, and everyone plants at once. You can design a Space of Love on your own, and ask others when you are ready. In the books, a person alone can begin with the seed of a family tree in a pot at home, and in one story an old friend comes with thirty-two others and finishes in two days what one woman had worked at for years.",
  source: "Book 5, Who Are We?: Making it come true (page 118). Book 1, Anastasia, the chapters added in 2021.",
  opens: "Calling one adds four parts for you: Who we ask, The circle, Gatherings and The planting day. The people you ask are sent their own invitation, they open their links just as people do for any gathering, and they can follow Living on it too.",
  call: "Call a planting day",
  called: "You have called a planting day.",
  calledLead: "Your people can be asked, and the circle, the gatherings and the day are open to you.",
  off: "Call it off",
  offQuestion: "Call off the planting day? The circle and the day close, and your design stays as it is.",
  /** over that button, once people have said they will be there: they bring no plant, so they do not hold the day, but they would stand at the gate */
  coming: (people: number) => `${people} ${people === 1 ? "person has" : "people have"} said they are coming. If you call the day off, tell them first: their links close, and their answers go with it.`,
  offYes: "Yes, call it off",
  holds: "People are already bringing plants to this day, so it has to stay for now. If you need to call it off, tell them first, then let their choices go in the circle.",
  gone: "The planting day is called off. Your design is unchanged.",
  go: "Open who we ask",
  /** the same two lines for one person designing alone, who is never "we" */
  opensAlone: "Calling one adds four parts for you: Who I ask, The circle, Gatherings and The planting day. The people you ask are sent their own invitation, they open their links just as people do for any gathering, and they can follow Living on it too.",
  goAlone: "Open who I ask",
  /** while it is held: where each choice can be let go */
  toCircle: "Open the circle",
} as const;

/** A planting day stays while anyone is bringing a plant: the step refuses, and the screen says so kindly before it comes to that. */
export const callOffBlocked = (claims: readonly unknown[]) => claims.length > 0;

/* ---------------- lane LOC: the day with no phones in hand ---------------- */

/**
 * What the day holds, in order, in words, for the people putting it on. A
 * wedding follows the books' own order (shared/wedding/rite.ts): the land is
 * told, both families ask, one is crowned, and only then everyone plants. The
 * rite (or the naming) is read from paper; nobody's phone follows it.
 * `count` is the telling's own count in words ("40 plants and 6 places") and
 * `minutes` how long it takes to read aloud.
 */
export function dayHolds(plan: WordsPlan, count: string, minutes: number): string[] {
  const w = dayWords(plan);
  const read = `about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  // before the design has anything in it, nothing is counted: "0 plants, about 1 minute" says nothing true
  const none = /^(0|no)\b/i.test(count.trim());
  if (w.land) {
    const where = plan.items?.some((i) => i.role === "mound") ? "the mound" : "the gate";
    return [
      `Everyone gathers at the gate. Each person finds their numbered stakes from the map on their own page, or from their printed card.`,
      none
        ? `The naming is read from paper at ${where}, one by one in the walking order, once the design has plantings in it. As each one is named, the person bringing it walks to its stake.`
        : `The naming is read from paper at ${where}: ${count}, one by one in the walking order, ${read}. As each one is named, the person bringing it walks to its stake.`,
      "Everyone plants at once.",
      "Afterward, mark what went in the ground on Living on it.",
    ];
  }
  if (!plan.settings) return [];
  const { teller, listener, both, crowner, crowned, each } = riteRoles(plan.settings);
  const n = (seat: Seat) => who(plan, seat).call;
  const N = (seat: Seat) => cap(n(seat));
  const telling = `${N(teller)} ${both ? `and ${n(listener)} tell` : "tells"} the whole land from the mound`;
  return [
    `Everyone gathers ${w.dawn} and stands around the edge of the land with what they bring. Each person knows their numbered stakes from their own page or their printed card. Nobody plants yet.`,
    none
      ? `${telling}, plant by plant, once the design has plantings in it. As each one is named, the person bringing it walks to its stake, and the others bow to them.`
      : `${telling}: ${count}, in the walking order, ${read} to read and longer with everyone walking. As each one is named, the person bringing it walks to its stake, and the others bow to them.`,
    both ? `Each of you tells everyone that the other inspired it.` : `${N(teller)} leads ${n(listener)} up the mound and tells everyone who inspired it.`,
    `${cap(familyName(plan, crowner))} comes and asks. ${N(crowner)} answers, may add something to the land, and crowns ${n(crowned)}.`,
    `${cap(familyName(plan, crowned))} comes and asks, and ${n(crowned)} answers before everyone.${each ? ` Then ${n(crowned)} crowns ${n(crowner)} too.` : ""}`,
    `${N(teller)} thanks everyone, and everyone plants at once. Whoever has no place walks around the edge in a round dance and sows seeds.`,
    "A wish for every creature who will live here, and your last words to each other on the mound.",
    "Songs and round dances. In the books the two part toward evening, and each goes home with their own family for two nights and a day.",
    "Afterward, mark what went in the ground on the living map.",
  ];
}

/** The partners' day page, now a calm page. */
export const DAY_PAGE = {
  holdsTitle: "What the day holds",
  paperLine: "The rite is read from paper, so nobody needs a phone in hand. Print the pack the night before.",
  paperLineLand: "The naming is read from paper, so nobody needs a phone in hand. Print the pack the night before.",
  share: "Share locations",
  shareLead: "Send each person their own page: their spots on the map, what goes where, and the walk from the gate.",
  print: "Print the pack",
  orderTitle: "The order of the telling",
  orderTitleLand: "The order of the naming",
  afterTitle: "After the day",
  afterLead: "When everything is in the ground, close the day. The living map keeps what was planted, and you can untick anything that waits.",
  close: "Close the day",
  closed: "The day is closed.",
  open: "Open the day again",
  living: "Mark what was planted",
  /** the day, the time and the place: words until someone means to change them */
  change: "Change the day",
  keep: "Keep this day",
  leave: "Leave it as it was",
  notKept: "That did not save. What you typed is still here, so try again.",
  notYet: "Not kept yet. Press Keep this day when it is right.",
  keeping: "Keeping it now.",
  /** kept, and the form stays open because there is still no date */
  keptNoDate: "Kept. Add the day when you know it.",
  keptDateGone: "Kept. There is no date now.",
  nothingNew: "Nothing has changed yet.",
  /** over the rows of the telling, and what follows their order: the stake numbers only while they are not locked */
  orderHow: "Drag a row by its handle to move it. With a keyboard, focus a handle and press the up or down arrow.",
  orderFollows: (land: boolean, locked: boolean) =>
    locked
      ? `The printed ${land ? "naming" : "telling"} follows this order. The stake numbers are locked, so they stay as they are.`
      : `The printed ${land ? "naming" : "telling"} and the stake numbers follow this order.`,
  lockTitle: "Lock the stake numbers",
  lockLead: "Once locked, the cards, the stakes, the map and each person's page keep these numbers, even if the design changes later.",
  locked: "The numbers are locked.",
  unlock: "Unlock the numbers",
} as const;

/** On the print page, while the stake numbers can still move under paper that is already printed. */
export const LOCK_FIRST = {
  body: "The stake numbers can still change. Lock them before you print, so the cards, the stakes and every phone agree.",
  button: "Lock the numbers",
} as const;

/** "Where your things go": each person's own page. */
export const WHERE = {
  title: "Where your things go",
  hand: "Bring what your hands can carry.",
  none: "You have not chosen anything to bring yet. When you do, this page shows where each thing goes on the land, and the way from the gate.",
  seeWhat: "See what can be brought",
  seeGifts: "See the gifts",
  mapLabel: (n: number) => `The land from above, closed in on the gate and your ${n === 1 ? "spot" : `${n} spots`}. Your spots are large and gold with their numbers, with a faint line from the gate to each. Tap one of your spots to find it in the list below.`,
  underMap: "Your spots are gold. Tap one to find it below.",
  wholeLand: "See the whole land",
  closeIn: "Close in on my spots",
  gateLine: "Every walk begins at the gate.",
  mapsGate: "Open the gate in Google Maps",
  maps: "Open in Google Maps",
  /** the link's full name for a screen reader, so every spot's link is told apart */
  mapsFor: (spot: number | undefined, title: string) => `Open ${spot !== undefined ? `spot ${spot}, ` : ""}${title}, in Google Maps`,
  onDay: (dayName: string) => `On ${dayName.charAt(0).toLowerCase()}${dayName.slice(1)}`,
  laterTitle: "For a later season",
  laterLead: "These wait for their own planting day. Each has a number on that day's own list.",
  ringIt: "Show it on the map.",
  toGate: "Bring it to the gate.",
  pending: "Waiting for an answer before it is settled.",
  /** over how the morning goes, on a guest's own page for a wedding */
  morningTitle: "How the morning goes",
  meTitle: "Where I am",
  meSwitch: "Show where I am",
  mePrivate: "Your phone shows your own dot on this map. Nothing about where you are leaves your phone: this page never sends it or keeps it.",
  sure: (m: number) => `Your phone is sure to about ${Math.max(1, m)} ${Math.max(1, m) === 1 ? "meter" : "meters"}.`,
  noHeading: "It does not say which way it faces, so the way is given by compass.",
  small: "On land this size a phone is only roughly right. The numbered stakes are the surer guide, and the dot is a rough help.",
} as const;

/** The Share locations sheet, for the people putting the day on. */
export const SHARE_LOC = {
  title: "Share locations",
  lead: "Each person who has chosen something gets their own page: their spots on the map, what goes where, and the walk from the gate. Nobody's page shows anyone else's choices beyond what the circle already shows.",
  none: "Nobody has chosen anything yet. When they do, they show here.",
  households: "Households",
  guests: "Guests from the open link",
  /** a land design's planting day never says "guest" */
  guestsLand: "People from the open link",
  byHand: "People you entered by hand",
  byHandLead: "They chose through you, so they have no page of their own. Their printed card has their spots and the walk from the gate.",
  guestLinkLead: "Guests who chose from the open link have no link of their own. Each one's page opens in the browser they chose from, when they open the open link there again. Send it to all of them at once:",
  guestLinkLeadLand: "People who chose from the open link have no link of their own. Each one's page opens in the browser they chose from, when they open the open link there again. Send it to all of them at once:",
  noGuestLink: "The open link is off, so guests have no page to open. You can turn it on in Settings.",
  noGuestLinkLand: "The open link is off, so the people who came by it have no page to open. You can turn it on in Settings.",
  send: "Send their page",
  sendAll: "Send the open link",
  copy: "Copy their link",
  copyAll: "Copy the open link",
  mail: "Email it",
  sent: "Sent from here",
  /** after a copy, nothing was sent yet */
  copiedHere: "Copied",
  things: (n: number) => `${n} ${n === 1 ? "thing" : "things"}`,
  copied: "Copied. Paste it into a message.",
  copyFailed: "Your browser would not copy it. Press and hold the link to copy it.",
  subject: "Where your things go",
} as const;

/** "Let people see their own dot on the map": the choice to keep exactly where the land is. */
export const KEEP_FIT = {
  title: "Let people see their own dot on the map",
  body: "This keeps exactly where the land is with this design, so each person's phone can show them their own dot beside their spots, and each spot gets a link to open it in Google Maps. Only people who hold a link to this design can use it. It never goes into the shared library or a public copy. You can turn it off again, and that removes it.",
  on: "People can see their own dot",
  /** the switch's own label while it is off: it does not repeat the heading */
  offLabel: "Show each person their own dot",
  kept: "Kept. People can now see their own dot on the map.",
  keepThis: "Keep the fit from this phone",
  keepLead: "This phone has tied the map to the land in Walk the land.",
  needWalk: "To turn this on, tie the map to the land first: open Walk the land in the design, stand at two spots you can find on the map, and tap each one.",
  openWalk: "Open Walk the land",
  off: "Turn it off and remove it",
  removed: "Removed. The design no longer holds where the land is.",
} as const;

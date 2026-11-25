/*
 * The long-form words of the rite. The public door is Rye's first person.
 * Inside a wedding the voice is a calm guide speaking to the couple as "you",
 * except the invitation page, which speaks as the couple ("we").
 * Screens write their own short labels (buttons, field names). Everything a
 * person reads as a paragraph comes from here, so it can be reviewed in one
 * place. The deeper teachings are invitations, never rules, and their words
 * make no health claims. A test (server/wedding/copy.test.ts) guards all of it.
 * No em-dashes.
 */

import { BOOKS_CREDIT, PANELS, type CanonPanel } from "./canon";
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
  lead: "In the books I love most, a wedding takes a year. Two people find their land, design it down to the last apple tree, and at dawn everyone they love plants it with them. The trees are the vow. I built this so any couple can walk that year.",
  begin: "Begin our wedding",
  sample: "Walk through a sample wedding",
  stepsTitle: "the year, in seven steps",
  steps: [
    {
      title: "Choose each other",
      text: "Each of you picks the word you are called by, God or Goddess. Any pairing is welcome. Then you write the words you will say to each other.",
    },
    {
      title: "Find your place",
      text: "Walk the land of both families and let one place call to you. If you have no land yet, design the place you are dreaming of.",
    },
    {
      title: "Design it together",
      text: "Put every tree, the pond, the garden and the house on one map. The hectare is the point, and the house is one small part of it.",
    },
    {
      title: "Show your elders",
      text: "Share the design with people who have lived longer than you. They see what you cannot yet.",
    },
    {
      title: "Visit every household",
      text: "Knock on each door and say what you admire there. In the books, that praise moves each family to choose its gift.",
    },
    {
      title: "The circle brings the trees",
      text: "Each person you love takes on a tree, a tool or a day of work from the plan, and their spot on the map lights up with their name.",
    },
    {
      title: "Dawn",
      text: "Everyone stands on the spot of the tree they brought. You name each one, and then all of you plant at once.",
    },
  ] as { title: string; text: string }[],
  privacy:
    "Every wedding here is private. Only people you send a link to can see it. Gifts are trees, tools and helping hands, and no money moves through the page.",
  credit: `This rite comes from ${BOOKS_CREDIT}. The books are Vladimir Megré's, and this page is only a companion to them.`,
  /** a few paragraphs for "where this comes from" */
  source: [
    "The wedding here is the one Anastasia describes in The Ringing Cedars of Russia, the book series by Vladimir Megré. In the books, the ancient people marry by designing one hectare together over a year, and then planting it with everyone they love. Anastasia says the trees are the vow.",
    "I kept the shape and changed the frame. The books tell it for a man and a woman. Here each of you is God or Goddess, and any pairing is welcome. The rite is for any couple, on any land, in any country.",
    "I also softened it. The deeper teachings, such as waiting before the wedding, welcoming a child on the land and forty days of letting go, are here as invitations. They are optional, only the two of you see them, and nothing in the rite depends on them.",
    "The books are copyrighted, so I paraphrase them and quote only a line or two. If a part of this speaks to you, read it in the books themselves.",
  ] as string[],
};

export const STAGE_COPY: Record<StageId, StageCopy> = {
  story: {
    title: "Who is this union for?",
    lead: "Each of you is God or Goddess, in whatever pairing is yours. Choose the word you are called by. Every page after this will use it.",
    hand: "In the books, they called each other god and goddess, and meant it.",
  },
  conditions: {
    title: "What lets love stay",
    lead: "The books name seven conditions for love to stay. Each of you answers on your own, and you read each other's answers only when you both choose to. There is no score.",
    hand: "Love stays where she has a place to live.",
  },
  place: {
    title: "Where will it be?",
    lead: "Walk the land of both families, and give a place the chance to call you both. Look for somewhere your great grandchildren will remember you by. If you have no land yet, that is fine. Design the place you are dreaming of.",
    hand: "Give the land a chance to call you both.",
  },
  design: {
    title: "The design",
    lead: "Start from the books' layout, or from bare land. The hectare is the point, and the house is one small part of it.",
    hand: "Put the garden where you will see it every day.",
  },
  elders: {
    title: "The elders",
    lead: "Show the design to the elders of both families. They see what you cannot yet. When they have looked it over, you can mark it blessed and begin the visiting.",
    hand: "Ask them what they would change.",
  },
  visiting: {
    title: "The visiting",
    lead: "In the books the couple knocks on every door and says what they admire there. That praise is what moves each family to choose its gift. Write what you admire about each household before you invite them.",
    hand: "Praise what you see, and mean it.",
  },
  invitation: {
    title: "Your invitation",
    lead: "We wrote this for you. Read it, then look at the plan and see what is calling to you.",
    hand: "Come as you are.",
  },
  circle: {
    title: "The circle",
    lead: "Everything on the plan becomes a gift someone can take on: a tree, a tool, an animal, a day of work, a dish for the feast. Each person chooses what is theirs, and their spot on the map lights up with their name.",
    hand: "Let people choose by their own hearts.",
  },
  festivities: {
    title: "The festivities",
    lead: "In the two weeks before the wedding, friends make chastushki, witty rhymes about the two of you. Every doubt can come out as laughter. By the end, the air is clear.",
    hand: "Let every doubt come out as laughter.",
  },
  words: {
    title: "Our words",
    lead: "In the books there are no vows, no rings and no priest. The planting is the vow. Here each of us writes what we will say on the mound: to each other, to the land, to the life we will tend here, and to God as we see God.",
    hand: "The trees are the vow, and the witness.",
  },
  eve: {
    title: "The eve",
    lead: "The evening before, stake every spot with its number, open the holes, cut the fence trench, and set out water and mulch. Then rest.",
    hand: "Sleep well. Dawn comes early.",
  },
  day: {
    title: "The wedding day",
    lead: "At dawn everyone stands in a circle around the land. Each tree is named, each person walks to their spot, and then all of you plant at once. Phones are a help at dawn, and paper is the plan.",
    hand: "The trees are the vow.",
  },
  print: {
    title: "Print",
    lead: "Print what you need to carry to the land: the map, the speech, a card for each guest and a label for each stake. Paper works when there is no signal.",
  },
  living: {
    title: "The living map",
    lead: "After the wedding the map keeps going. Add each tree's first spring, first fruit and first winter. The trees stand witness to the years.",
    hand: "Watch them grow.",
  },
  settings: {
    title: "Settings",
    lead: "Choose who speaks, who crowns whom, whether names show, and the day your family gathers each year. You can also download or delete everything here.",
  },
};

export const CONDITIONS: ConditionCopy[] = [
  {
    id: "1",
    title: "The right partner",
    line: "In the books, love stays with two people whose deepest hopes match, and it takes time to learn whether they do.",
    question: "What do you hope for most in your life, and where does your beloved's hope meet it?",
  },
  {
    id: "2",
    title: "A conscious beginning",
    line: "In the books, a couple agrees together on what they are beginning before their bodies come together.",
    question: "What do you want the two of you to begin on purpose?",
    consider: "slow-beginning",
  },
  {
    id: "3",
    title: "A shared design",
    line: "The books ask for a picture of the life to come, detailed down to the last apple tree.",
    question: "When you picture your first spring on the land, what do you see that your beloved has not yet seen?",
  },
  {
    id: "4",
    title: "A place",
    line: "The books say love needs a real piece of the earth that belongs to both of you, where it can put down roots.",
    question: "Which place already feels like it knows you both?",
  },
  {
    id: "5",
    title: "The planting",
    line: "The books ask two people to plant trees together that will outlive them, so the trees can stand witness to the years.",
    question: "Which tree do you want to be standing beside in thirty years, and who is with you?",
  },
  {
    id: "6",
    title: "Conscious conception",
    line: "In the books, the welcome of children happens on the land, with full thought given to the child before the child arrives.",
    question:
      "If children are part of your hope, what do you want to have said to each other first? If they are not, what else are you creating together?",
    consider: "conception",
  },
  {
    id: "7",
    title: "Seeing the divine in each other, every day",
    line: "The books ask for a daily practice of looking past the daily faces, seeing who your beloved truly is, and speaking to that.",
    question: "When did you last see your beloved at their deepest, and what did you say to them?",
  },
];

export const ADDONS: Partial<Record<AddonId, AddonCopy>> = {
  "slow-beginning": {
    id: "slow-beginning",
    title: "A slow beginning",
    ours: "In the books, a couple waits. The year before the wedding goes into the land and the design, and the coming together of their bodies is kept for after the planting. If that calls to you, you are invited to try it. If your story began another way, begin from where you are.",
    practice:
      "Choose one thing the two of you will put your closeness into this season, such as a walk to the land, an hour at the design, or a letter to read aloud. Say out loud what you are beginning, and say it once more on the eve.",
    canon: PANELS["slow-beginning"],
  },
  conception: {
    id: "conception",
    title: "Welcoming a child on the land",
    ours: "If you are hoping for children, the books place the welcome of a child on the new land. Both of you hold the child's image together, in thought and in the way you prepare. It is an invitation for those hoping for a child, and for no one else.",
    practice:
      "Sit together on the land and tell each other what you picture: a name, a tree, a room, a morning. Take your time. Go forward only when you both feel ready.",
    canon: PANELS.conception,
  },
  "forty-days": {
    id: "forty-days",
    title: "Forty days of letting go",
    ours: "The books describe a practice for setting down what you carry from past loves. It is offered to anyone, any partner, whatever their past. It is a way of letting go so that you arrive whole.",
    practice:
      "For forty days, take a quiet few minutes each morning and each evening. Picture each past love walking away in peace. Ask their forgiveness for any harm you did, and give your own for any you received. On the fortieth day, wash in spring or river water and put on clothes you have not worn before.",
    canon: PANELS["forty-days"],
  },
  "no-divorce": {
    id: "no-divorce",
    title: "The trees are the vow",
    ours: "In the books there was no divorce, because the conditions for love had been prepared so carefully. The trees you plant stand witness to your marriage, year after year. This is a hope for the two of you, and it judges no one whose marriage ended.",
    practice:
      "Each year on your wedding day, go to the land together and stand beside your trees. Tell each other how the year has been, and say what you hope for the next one.",
    canon: PANELS["no-divorce"],
  },
  "two-nights": {
    id: "two-nights",
    title: "Two nights apart",
    ours: "After the wedding day, the books have the two of you rest apart for two nights, each in a family home. You wash, you sleep, and you think of each other from a small distance. On the third morning you meet at first light on the land.",
    practice:
      "Decide where each of you will sleep. On the second night, lay out clean clothes to wear to the land. On the third morning, wake before dawn, wash, and walk to the land from opposite sides. Meet where the mound stood.",
    canon: PANELS["two-nights"],
  },
  "child-tree": {
    id: "child-tree",
    title: "A tree for each child",
    ours: "Each child grows up with a tree of their own on the land. In the books it is often a young cedar, planted early, and the two grow side by side. The books also picture a birth at home, on the land. Your midwife or doctor is the one to talk with about the birth itself.",
    practice:
      "Choose a place on the plan for each child's tree and give it a label. When a child comes, add their name and plant the tree with them as soon as the season allows. Stand them beside it every birthday.",
    canon: PANELS["child-tree"],
  },
  kin: {
    id: "kin",
    title: "Taking a beloved's children into your kin",
    ours: "If your beloved has children, the books have words for taking them into your family. Any partner can say them, to each child, face to face. After that the children belong to your kin, and the books have no word for step-children, only children.",
    practice:
      "Ask each child, in your own time, whether they would like to hear the words. Take them by both hands, look into their eyes, and say the words. A child who is old enough may answer.",
    canon: PANELS.kin,
  },
};

/** The words of the kin rite, written for any partner and any child. */
export const KIN_WORDS = {
  toChild: "I take you into my Kin. From this day you are my child. My land is yours and my ancestors are yours.",
  fromChild: "I take you into my Kin. From this day you are my parent.",
};

/** What an elder is asked, the first one first. */
export const ELDER_PROMPTS: string[] = [
  "Is there anything here we will never see from the house?",
  "Is there a place where the water, the wind or the frost will surprise us?",
  "Which tree would you place somewhere else, and why?",
  "What does this land need in its first three years that we have not thought of?",
];

/** Who can see what, where it is kept, and how to delete it. Short paragraphs. */
export const PRIVACY_NOTE: string[] = [
  "Every wedding here is private. Only the two of you, and the people you send a link to, can see it. Each link shows a person only what is meant for them. A guest never sees another household's words, and nobody but you sees an email address.",
  "Your private reflections stay on your phone until you share them with your beloved. Nobody else reads them.",
  "Your wedding is kept on multiplayer.earth's private storage. It is private, but it is not end to end encrypted. Search engines are told not to list it.",
  "You can download everything as one file, or delete everything, at any time from Settings. If your beloved has joined, a delete waits three days, so they can save a copy first. This is for adults planning their own wedding.",
];

/** The invitation page: `{couple}`, `{date}` and `{place}` are filled in by the screen. */
export const INVITE = {
  cameToTell: "We came to tell you.",
  married: "We will be married at dawn",
  welcome: "Come as you are, and bring what your hands can carry. We would love to plant this land with you.",
  how: "Look at the plan. Every tree, tool and helping hand has a place on it. Tap one that calls to you and it becomes yours. You can also offer something that is not on the list.",
  wish: "A wish, if it feels right to you",
  noMoney: "No money moves through this page. Gifts are trees, tools and helping hands.",
};

/** The wedding day: words around the speech. */
export const DAY = {
  paperFirst: "Phones are a help at dawn, and paper is the plan. Print the map and the cards the night before, and bring them with you.",
  yourTurn: "Your turn",
  plantNow: "Everyone plants now.",
  afterPlanting: "The trees are the vow. They will stand witness to the years you share.",
};

/** The living map: the watering rhythm and the yearly round. */
export const LIVING = {
  watering:
    "For the first two summers, water each young tree deeply about once a week when it is dry, and keep the mulch topped up.",
  familyDay:
    "Once a year, everyone who belongs to this land comes back. They come for no wedding or funeral, only because they are kin. Tell each other how you are living, help with the work, and eat together. The books set it on the twenty-ninth of August. Your family can choose any day.",
  holidays: [
    {
      name: "The planting",
      when: "the spring equinox",
      text: "Planting begins. Each family says what it will plant this year, and the couples who will marry are named.",
    },
    {
      name: "The bees and the trees",
      when: "midway between spring and summer",
      text: "A day for the bees and for planting trees.",
    },
    {
      name: "The long fire",
      when: "the summer solstice",
      text: "A great fire burns all night on the longest day. Couples who are considering each other decide in its light, and the elders tell stories.",
    },
    {
      name: "The children's races",
      when: "midway between summer and autumn",
      text: "A day for the children, with races and games.",
    },
    {
      name: "The harvest",
      when: "the autumn equinox",
      text: "Every family brings what it grew, and everyone eats together. The old and the young are served first.",
    },
    {
      name: "The ancestors",
      when: "midway between autumn and winter",
      text: "Families gather at the trees of their dead and eat with them.",
    },
    {
      name: "The long night",
      when: "the winter solstice",
      text: "A night of silence by the fire, to think over the year that is closing and the one that is opening.",
    },
    {
      name: "The wreaths",
      when: "midway between winter and spring",
      text: "A day for weaving wreaths.",
    },
  ] as { name: string; when: string; text: string }[],
};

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

import { BOOKS_CREDIT, CHILD_SOURCES, PANELS, QUESTION_SOURCES, SOURCES, type CanonPanel } from "./canon";
import type { StageId } from "./stages";
import type { AddonId } from "./types";

export interface ConditionCopy {
  id: "1" | "2" | "3" | "4" | "5" | "6" | "7";
  title: string;
  /** what the books tell near this question, in one paraphrased line. No book has the seven: they are this app's own */
  line: string;
  /** the book, chapter and page of that line */
  source: string;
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
  eyebrow: "Part of Space of Love",
  title: "The wedding rite",
  lead: "In the books I love most, a wedding begins long before its day. Two people find their land and design it together, tree by tree, for months, sometimes for a year or two. Then the people of both their villages come at dawn, hear the whole land told, see one of the two crowned by the other, and plant it all with them. I built this so any couple can walk that way.",
  begin: "Begin your wedding",
  sample: "Walk through a sample wedding",
  stepsTitle: "the way there, in seven steps",
  steps: [
    {
      title: "Choose each other",
      text: "Each of you picks the word you are called by, God or Goddess. Any pairing is welcome. Then you write the words you will say to each other.",
    },
    {
      title: "Find your place",
      text: "Walk the land around both your homes, and choose one place together. If you have no land yet, design the place you are dreaming of.",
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
      text: "Each person you love takes on a tree, a tool or a day of work from the design, and their spot on the map lights up with their name.",
    },
    {
      title: "Dawn",
      text: "Everyone comes at first light and stands around the land. You name each plant, and whoever brought it walks to its spot. Then come your words and the crown, and after them all of you plant at once.",
    },
  ] as { title: string; text: string }[],
  /** every word here has to stay as true as PRIVACY_NOTE, which the door prints in full under it */
  privacy:
    "Every wedding here is private to the people who have a link to it, unless you choose to share a copy of its land, in the library or with a settlement of neighbors. It's kept on this site's private storage, and it isn't end to end encrypted. You can download it or delete it any time. The gifts are trees, tools and helping hands.",
  privacyMore: "Read exactly how it's kept",
  /** the dawn painting behind the title */
  paintingAlt: "A painting of dawn over a city of light, with golden sky above gardens and trees",
  anastasia: "How Anastasia's story changed my life",
  credit: `This rite is inspired by the Vedic wedding rites described in ${BOOKS_CREDIT}. The books are Vladimir Megré's, and this page claims nothing of them as its own.`,
  /** a few paragraphs for "where this comes from" */
  source: [
    "The wedding here is inspired by the one Anastasia describes in The Ringing Cedars of Russia, the book series by Vladimir Megré. There, two people design a hectare or more together, for months, sometimes for a year or two. At dawn two villages come. They hear the whole land told from a small mound, see a garland of sweet grasses set on the head of the one who told it, and plant everything together. No priest marries the two. They marry each other, and everyone who came is a witness.",
    "I kept the shape and changed the frame. The books tell it for a man and a woman. Here each of you is God or Goddess, and any pairing is welcome. The rite is for any couple, on any land, in any country. Some steps here are not in the books, such as showing the design to your elders before the day.",
    "I also softened it. The deeper teachings, such as waiting before the wedding, three nights under the stars and welcoming a child on the land, are here as invitations. They are optional, only the two of you see them, and nothing in the rite depends on them.",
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
    lead: "In the books, love lasts where three loves become one: for the land two people made, for their child, and for each other. Here are seven questions for the two of you. Each of you answers on your own, and you read each other's answers only when you both choose to. There is no score.",
    hand: "Love stays where she has a place to live.",
  },
  place: {
    title: "Where will it be?",
    lead: "Walk the land around both your homes, and give a place the chance to call you both. Look for somewhere your great grandchildren will remember you by. If you have no land yet, that is fine. Design the place you are dreaming of.",
    hand: "Give the land a chance to call you both.",
  },
  design: {
    title: "The design",
    lead: "Start from the books' layout, or from bare land. The hectare is the point, and the house is one small part of it.",
    hand: "Put the garden where you will see it every day.",
  },
  elders: {
    title: "The elders",
    lead: "In the books, the land is told for the first time on the day itself, before everyone. Here you can show it sooner, to the elders of both families. They see what you cannot yet. When they have looked it over, you can mark it blessed and begin the visiting.",
    hand: "Ask them what they would change.",
  },
  visiting: {
    title: "The visiting",
    lead: "In the books the couple knocks on every door and says what they admire there. That praise is what moves each family to choose its gift. Write what you admire about each household before you invite them.",
    hand: "Praise what you see, and mean it.",
  },
  invitation: {
    title: "Your invitation",
    lead: "We wrote this for you. Read it, then look at the map and see what calls to you.",
    hand: "Come as you are.",
  },
  circle: {
    title: "The circle",
    lead: "Everything in the design can become a gift someone brings: a tree, a tool, a day of work, a dish for the feast. Each person chooses what is theirs, and their spot on the map lights up with their name.",
    hand: "Let people choose by their own hearts.",
  },
  festivities: {
    title: "The festivities",
    lead: "The weeks before the wedding are a good time for chastushki: short, teasing rhymes about the two of you, which friends make up and say or sing aloud. There are games below too, and two of them are the books' own.",
    hand: "Let every doubt come out as laughter.",
  },
  words: {
    title: "Our words",
    lead: "These are the words of the day, in the order they are said: what each of us says, and what our families ask.",
    hand: "Said out loud, before everyone we love.",
  },
  eve: {
    title: "The eve",
    lead: "The evening before is for readying the land: a numbered stake at every spot, the holes open, the fence trench cut, water and mulch set out. Then you rest.",
    hand: "Sleep well. Dawn comes early.",
  },
  day: {
    title: "The wedding day",
    lead: "At dawn everyone stands around the edge of the land. The whole land is told, both families ask, the crown is set, and then everyone plants at once.",
    hand: "First the land is told. Then everyone plants.",
  },
  print: {
    title: "Print",
    lead: "Print what you need to carry to the land: the map, the rite, a card for each guest and a label for each stake.",
  },
  living: {
    title: "The living map",
    lead: "After the wedding the map keeps going. Add each tree's first spring, first fruit and first winter. The land keeps its own record of the years.",
    hand: "Watch them grow.",
  },
  settings: {
    title: "Settings",
    lead: "Choose who speaks, who crowns whom, whether names show, and the day your family gathers each year. You can also download or delete everything here.",
  },
};

/**
 * Seven questions for two people. No book has a list of seven, so none is told
 * as one: each question is the app's own, beside a line the books do tell. The
 * id "conditions" is kept in designs and addresses, so the name stays in code.
 */
export const CONDITIONS: ConditionCopy[] = [
  {
    id: "1",
    title: "The right partner",
    line: "In the books, two people who dream of the same home and the same land have something to talk about from the first hour, and are already close.",
    source: QUESTION_SOURCES[1],
    question: "What do you hope for most in your life, and where does your beloved's hope meet it?",
  },
  {
    id: "2",
    title: "A conscious beginning",
    line: "In the books, two people say at the very start what they are beginning: a Space of Love that lasts.",
    source: QUESTION_SOURCES[2],
    question: "What do you want the two of you to begin on purpose?",
    consider: "slow-beginning",
  },
  {
    id: "3",
    title: "A shared design",
    line: "In the books, the two carry the whole land in their thoughts before the first tree goes in: every plant, the bees, the house and the wind.",
    source: QUESTION_SOURCES[3],
    question: "When you picture your first spring on the land, what do you see that your beloved has not yet seen?",
  },
  {
    id: "4",
    title: "A place",
    line: "The books say love needs a living place, made by the two people who love each other.",
    source: QUESTION_SOURCES[4],
    question: "Which place already feels like it knows you both?",
  },
  {
    id: "5",
    title: "The planting",
    line: "In the books, two people plant an orchard together, and every spring each of them sees the other in its blossom.",
    source: QUESTION_SOURCES[5],
    question: "Which tree do you want to be standing beside in thirty years, and who is with you?",
  },
  {
    id: "6",
    title: "Conscious conception",
    line: "In the books, a child begins in the thoughts of two people, who picture that child happy in the place they are making.",
    source: QUESTION_SOURCES[6],
    question:
      "If children are part of your hope, what do you want to have said to each other first? If they are not, what else are you creating together?",
    consider: "conception",
  },
  {
    id: "7",
    title: "Seeing the divine in each other, every day",
    line: "In the books, he closes his eyes and opens them again, to see her as if for the first time, and a goddess stands before him.",
    source: QUESTION_SOURCES[7],
    question: "When did you last see your beloved at their deepest, and what did you say to them?",
  },
];

export const ADDONS: Partial<Record<AddonId, AddonCopy>> = {
  "slow-beginning": {
    id: "slow-beginning",
    title: "A slow beginning",
    ours: "In the books, a couple waits. The months before the wedding go into the land and the design, and the coming together of their bodies is kept for after it. If that calls to you, you are invited to try it. If your story began another way, begin from where you are.",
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
    title: "Three nights under the stars",
    ours: "The books tell of a quiet rite for two people who wish to set down what came before them: three nights in a bed under the open sky, on their own land, and forgiveness on the first. It is offered here to any couple, whatever their past. Two people who found and prepared their land together may hardly need it, the books say.",
    practice:
      "Choose three mild nights and make a bed outdoors, on your land or on any land you love. Each evening, wash in spring water, or in whatever clean water you have. On the first night, forgive each other everything that is past, and forgive yourself too. Keep your coming together for after. On the last morning, set a garland on your beloved's head.",
    canon: PANELS["forty-days"],
  },
  "no-divorce": {
    id: "no-divorce",
    title: "A love that stays",
    ours: "In the books, love lasted because three loves had grown into one: for the land the two of them made, for their child, and for each other. What everyone planted for you is still there when the day is over, and you can go on making it together. This is a hope for the two of you, and it judges no one whose marriage ended.",
    practice:
      "Each year on your wedding day, go to the land together and stand beside your trees. Tell each other how the year has been, and say what you hope for the next one.",
    canon: PANELS["no-divorce"],
  },
  "two-nights": {
    id: "two-nights",
    title: "Two nights apart",
    ours: "After the wedding day, the books have the two of you rest apart for two nights, each in a family home. You wash, you sleep, and you think of each other from a small distance. On the third morning you meet at first light on the land.",
    practice:
      "Decide where each of you will sleep. On the second night, lay out clean clothes to wear to the land. On the third morning, wake before dawn and wash. One of you goes first and waits where the mound stood, and the other comes with the first light.",
    canon: PANELS["two-nights"],
  },
  "child-tree": {
    id: "child-tree",
    title: "A tree for each child",
    ours: "Each child grows up with a tree of their own on the land. In the books a tree is planted when the child is conceived or even before, and in one telling it is a cedar. The books also tell of a birth at home, on the family's own land. Your midwife or doctor is the one to talk with about the birth itself.",
    practice:
      "Choose a place near the family tree for each child's tree, and give it a label. In the books the cedar goes in the ground when a child is first hoped for, so plant it then if you can, and add the child's name when they arrive. Stand them beside it every birthday.",
    canon: PANELS["child-tree"],
  },
  kin: {
    id: "kin",
    title: "Taking a beloved's children into your kin",
    ours: "If your beloved has children, the books tell of a rite for becoming one family, at night, under the stars, on your own land. It begins with a question to the child, and it goes on only with the child's yes. The books tell it for a mother, her child and the man who joins them. Here any partner can ask, and every child can be asked.",
    practice:
      "Talk about it with each child long before, and wait until they want it too. Then choose a clear night on your land and light a fire, or three candles. Ask your question, and let the child answer in their own words. Drink from one cup, all of you, and wet your hands and hair. Then lie down in the grass with your heads together, hold hands, and look up at the stars for a while.",
    canon: PANELS.kin,
  },
  "first-night": {
    id: "first-night",
    title: "The first night on the land",
    ours: "In the books, the two part on the evening of the planting. After two nights they meet on their land at dawn, and walk into a house made ready for them, with a table laid and dried flowers on the bed. If you would rather stay on the land that same evening, a simple shelter among the young trees is a way of its own. If one of them calls to you, you are invited to try it. If your life together began another way, begin from where you are.",
    practice:
      "Choose the way that feels like yours. Then ask one or two people you trust to prepare it, a table laid in the house or a shelter at the edge of the planting, and keep the rest as a surprise to find.",
    canon: PANELS["first-night"],
  },
  remembrance: {
    id: "remembrance",
    title: "Remembering those who have gone",
    ours: "In the books, a person who has lived on their land is laid to rest in it, with no headstone, and what they planted is the memorial. On a day of remembering the family walks from tree to tree, and the eldest tells the children who planted each one. This is only something to think about, and nothing here asks you to decide.",
    practice:
      "Say the names of those you miss aloud, to your children or to the trees, perhaps on My Family Day.",
    canon: PANELS.remembrance,
  },
};

/**
 * The words of the rite for becoming one family, in our own words and close to
 * the books (Book 8 part 2, page 223): the question to the child, the child's
 * answer, and the parent's thanks and yes. Written for any partner and any
 * child. The words may differ each time, the books say.
 */
export const KIN_WORDS = {
  toChild: {
    who: "The one who joins the family, to the child",
    words: "Here, on the land that will be our home, I wish our family a happy life. I ask for your yes: that I marry the one who loves you, for always, and that you become my own child.",
  },
  fromChild: { who: "The child, in their own words", words: "Yes. I will be glad if you live with us. What may I call you?" },
  fromParent: { who: "The parent, to the child", words: "Thank you, my child, for helping me find them. I say yes too, and with your leave I will care for them with love." },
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
  "Every wedding here is private. Only the two of you, and the people you send a link to, can see it, unless you choose to share a copy of the land, in the library or with a settlement of neighbors. Each link shows a person only what is meant for them. Nobody in your circle sees another household's words or whether it is coming, and nobody but you sees an email address. If you both ask for a written reading of your charts and love story, the words it shows you first are sent to Anthropic's Claude to write it.",
  "Your private reflections stay in this browser until you share them with your beloved. Nobody else reads them.",
  "Your wedding is kept on multiplayer.earth's private storage. It is private, but it is not end to end encrypted. Search engines are told not to list it.",
  "You can download everything as one file, or delete everything, at any time from Settings. If your beloved has joined, a delete waits three days, so they can save a copy first. This is for adults planning their own wedding.",
];

/** The invitation page: `{couple}`, `{date}` and `{place}` are filled in by the screen. */
export const INVITE = {
  cameToTell: "We came to tell you.",
  married: "We will be married. Come at dawn",
  /** a couple already together marry a land, not each other */
  together: "We will plant our land. Come at dawn",
  welcome: "Come as you are, and bring what your hands can carry. We would love to plant this land with you.",
  how: "Look at the map. Every tree, tool and helping hand has a place on it. Tap one that calls to you and it becomes yours. You can also offer something that is not on the list.",
  wish: "A wish, if it feels right to you",
  noMoney: "Nothing here is bought or sold. Gifts are trees, tools and helping hands.",
};

/** The wedding day: words around the rite. */
export const DAY = {
  paperFirst: "Print the map and the cards the night before, and bring them with you. Paper still works when a phone does not.",
  afterPlanting: "What everyone planted here will grow with the two of you, year after year.",
};

/** The living map: the watering rhythm and the yearly round. */
export const LIVING = {
  watering:
    "For the first two summers, water each young tree deeply about once a week when it is dry, and keep the mulch topped up.",
  familyDay:
    "Once a year, everyone who belongs to this land comes back. They need no occasion, only that they are kin. Tell each other how you are living, and help with the work. In the books the evening brings music and dancing with the neighbors. The day in the books is the twenty-ninth of August, when Vladimir Megré's whole family used to come home to his grandparents. Your family can choose any day.",
  /** the same, for a land design: the books' words have no wedding in them here */
  familyDayLand:
    "Once a year, everyone who belongs to this land comes back, for no occasion but that they are kin. They tell how they are living, and help with the work. In the books the evening brings music and dancing with the neighbors. The day in the books is the twenty-ninth of August, when Vladimir Megré's whole family used to come home to his grandparents. Your family can choose any day.",
  /*
   * The app's own calendar of eight days, by the sun (YEAR_COPY.lead says so
   * once). No book has it. Where a book tells of something near a day's season,
   * its text says so after the first sentence. "Call a gathering for this" puts
   * the first sentence into the gathering's note, so it has to stand alone.
   */
  holidays: [
    {
      id: "planting",
      name: "The planting",
      when: "the spring equinox",
      text: "Each household says what it will plant this year, and the first seeds go into the ground. In the books, as spring comes near, the whole settlement gathers in its common hall, and the children show what they have learned and made.",
    },
    {
      id: "bees",
      name: "The bees and the trees",
      when: "midway between spring and summer",
      text: "A day for the bees and for planting trees. Look in on the hives, and see what is in blossom.",
    },
    {
      id: "long-fire",
      name: "The long fire",
      when: "the summer solstice",
      text: "Light a fire on the longest day, sing, and stay up with the people you love. A note in the books tells of an old midsummer celebration on this day, when young people leaped over a bonfire in pairs.",
    },
    {
      id: "races",
      name: "The children's races",
      when: "midway between summer and fall",
      text: "A day for the children, with races and games. Let them make the rules.",
    },
    {
      id: "harvest",
      name: "The harvest",
      when: "the fall equinox",
      text: "Bring what you grew and eat it together, with the old and the children served first.",
    },
    {
      id: "ancestors",
      name: "The ancestors",
      when: "midway between fall and winter",
      text: "Gather at the family tree, and tell the children who planted each tree on the land. The books keep their day of remembrance at the beginning of June. Here it comes when the leaves are down.",
    },
    {
      id: "long-night",
      name: "The long night",
      when: "the winter solstice",
      text: "Sit by the fire on the longest night, and think over the year that is closing and the one that is opening. In the books, the children go to all their neighbors in winter and sing songs they have made themselves.",
    },
    {
      id: "wreaths",
      name: "The wreaths",
      when: "midway between winter and spring",
      text: "Weave wreaths, and look for the first green. In the books, relatives come at Shrovetide, when winter ends, to eat pancakes together.",
    },
  ] as { id: string; name: string; when: string; text: string }[],
};

/** The year with real dates, on the living map. */
export const YEAR_COPY = {
  title: "The year, holiday by holiday",
  lead: "This wheel is the app's own, and it follows the sun: four turning days, and four halfway between them. The books tell of many holidays and give no such list. Where one of theirs belongs near a day here, you can read about it there. These are the dates on this land. Take the ones that call to you.",
  next: "The next holiday",
  wheel: "The year's wheel, from today",
  callIt: "Call a gathering for this",
  southern: "This land is in the southern hemisphere, so the seasons turn the other way around. The planting holiday falls in September, and the long night in June.",
  dates: "The dates are worked out from the sun, and they can sit a day either way from where you are. If you have placed a pin on the land, the day is counted on its own clock.",
  weekly: "The books also tell of a gathering once a week, when three or four settlements met around a fire to sing and to talk. I have not put it on your calendar. If it calls to you, choose your own day for it.",
  holidaysOff: "The eight holidays are not on this map. You can show them, and hide them again from Settings.",
  showThem: "Show the eight holidays",
  sheetLead: "This opens a gathering for everyone in your circle to see. Change anything you like before you add it.",
  familyDayName: "My Family Day",
};

/** The days after: small practices from the books, on the living map. Partners only. */
export const DAYS = {
  title: "The days after",
  lead: "The books do not end at the planting. They offer small things for the days that follow. Open any card that calls to you. Nothing here is a task, and nothing is counted.",
  silence: {
    title: "An hour of your own",
    text: "In the books, Anastasia asks for an hour alone on the holiday of the Earth, wherever and however you like, to look within. She also speaks of a quarter of an hour at six in the morning, to think of something good, such as the people you love and how to make everyone happy. An hour of quiet is good on any day.",
  },
  beloved: {
    title: "Seeing my beloved as God or Goddess",
    alone: "Seeing someone I love as God or Goddess",
    text: "In the books, two people who choose each other say my god and my goddess. On their first morning together he closes his eyes and opens them again, and sees a goddess before him, as if for the first time. Look at your beloved that way today, and say what you see.",
    aloneText: "In the books, Anastasia says that a goddess lives in every woman, whatever her work and her age, and comes forth for the one who sees her. Look at someone you love that way today, as God or Goddess, and say something that calls that one forth.",
    line: "One line to my beloved",
    lineAlone: "One line to someone I love",
    hint: "Say it aloud, or write it down. Nothing is saved unless you choose to keep it.",
    keep: "Keep it, just for the two of us",
    kept: "Kept. Only the two of you will ever see it.",
    warn: "A line you keep here is shown only to the two of you, never to your circle.",
    keepAlone: "Keep it, just for me",
    keptAlone: "Kept. It stays private to this design.",
    /** a land design with no one called yet has no circle to keep it from */
    warnLand: "A line you keep here stays private to the people designing this land.",
    /** one person designing alone */
    warnAlone: "A line you keep here stays private to you, and is never shown to anyone you ask to the land.",
  },
  domain: {
    title: "Picturing the land",
    text: "In the books, Anastasia asks people to feel the land she describes, and to finish the whole design in their own minds. You can begin before you own any land, Megré adds, by thinking over what will stand in every corner. Thought, Anastasia says, is where everything begins.",
  },
  tending: {
    title: "Tending the books' way",
    text: "In the books, the garden grows the way a forest does. Anastasia would have the vegetables stand among the herbs. She asks people to stop plowing the same ground year after year, to leave at least one weed of each kind, and to cut back the rest. Fallen leaves, small branches and worms feed the soil.",
  },
  ripe: {
    title: "Ripe now",
    text: "In the books, people walk their own land in the morning and pick a berry or two of whatever has just ripened, when they feel like it and with no hour set for it. This is how the books tell it. It is not advice about food.",
    counts: "In this season, your design gives food from {n} plants, and {k} of them keep through the winter.",
    none: "Nothing in your design gives food in this season yet. Plants from the library say when they fruit, and the list will fill as you add them.",
    seasonLead: "Ripe on your land in",
  },
  care: {
    title: "Care cards",
    lead: "Three more cards touch on rest, on the start of the day and on the plants and the heavens. Two of them are how the books tell it, and one follows a story in the books and an old herbal. They are something to consider and never advice. They stay hidden until you turn them on, and the choice is kept in this browser only.",
    toggle: "Show the care cards",
    toggleHint: "Off until you turn it on. Kept only in this browser, and nothing is sent anywhere.",
  },
  dawn: {
    title: "Greeting the day",
    text: "In the books, Anastasia wakes with joy at the rising sun and greets all that has grown in the night. When she prays, she speaks as one speaks to someone very close, and gives thanks. Speak to God as you see God, or simply be quiet with the morning.",
  },
  sleep: {
    title: "How the books describe sleep",
    text: "In the books, Anastasia sleeps in a small dug-out on dry hay, with dried grasses and flowers in its walls, where no noise comes in. On a warm night she sleeps on the grass. She also invites you to spend a night alone under the stars, beside your own berry bushes. This is the books' telling. Ask your doctor before you change how you sleep.",
  },
  careChip: "Care",
  sourceLabel: "From the books",
  nothingStored: "Nothing is saved from this card.",
};

/** Names remembered, and who the land is for. */
export const KINFOLK = {
  title: "Our kin, remembered by name",
  lead: "In the books, Anastasia speaks of peoples who honor their kin back to the seventh generation, and of a land made in memory of those who came before. Write the names you know. This list is seen by the two of you only.",
  nameLabel: "A name",
  noteLabel: "Who they were to us, if you like",
  add: "Add to our kin",
  remove: "from our kin",
  /** the same card for one person designing a land on their own */
  alone: {
    title: "My kin, remembered by name",
    lead: "In the books, Anastasia speaks of peoples who honor their kin back to the seventh generation, and of a land made in memory of those who came before. Write the names you know. Only you see this list.",
    noteLabel: "Who they were to me, if you like",
    add: "Add to my kin",
    remove: "from my kin",
  },
  empty: "No names yet. Begin with the ones you know.",
  onDay: "Remembered on My Family Day",
  forWhom: {
    title: "Who this land is for",
    lead: "In the books, Anastasia's grandfather says that parents ought to make a place for their child before the child comes, and give the child a piece of the motherland. Say who this land is for, in your own words. Only the people designing this land read it here.",
    label: "This land is for",
    save: "Save",
    clear: "Remove",
    empty: "Nothing said yet.",
  },
  names: {
    text: "In the books, the family gathers around its family tree, and the eldest tells who planted it and why it stands just there. You can stand at yours too, and say your own names aloud, and the names of any children to come.",
    button: "We spoke our names here",
    buttonAlone: "I spoke my name here",
    done: "We spoke our names, and the names of any children to come, to the soil at the family tree.",
    doneAlone: "I spoke my name, and the names of any children to come, to the soil at the family tree.",
  },
};

/**
 * Games for the weeks before the wedding. The first two are the books' own and
 * are told with their rules (Book 8 part 2, pages 129 to 131). There they belong
 * to the evenings where young people look for each other. The other two are the
 * app's, each with what the books do tell near it.
 */
export const GAMES = {
  title: "Games by the fire",
  lead: "In the books, games are how the young people of several villages find each other, at evenings around a fire. Here they are for the weeks before the day, when your two circles meet. Plan any of them as a gathering.",
  plan: "Plan this",
  /** written into the gathering, for all four */
  planNote: "A game for the weeks before the day.",
  items: [
    {
      id: "brook",
      name: "The brook game",
      how: "The books call it the Rucheyok, the little stream. Pairs stand in a line and hold their joined hands up as an arch. Whoever has no partner bends and goes under it with eyes down, taps an arm by chance, and leads that person to the head of the line. The one left alone goes next.",
      title: "The brook game",
    },
    {
      id: "rhymes",
      name: "Rhymes",
      how: "The books call it the Chastushka-govorushka. Two rows stand face to face. Someone dances and sings four teasing lines to the person across. Their own row stamps twice and claps three times, and by then the answer has to come, in verse. The rhyme wall above is a good place to practice.",
      title: "An evening of rhymes",
    },
    {
      id: "singing",
      name: "Singing contests",
      how: "Sing in turns or in teams, and let every voice count. In the books, people sing in a round dance around the new land once everything is planted, so learn one song that everyone will know by the day.",
      title: "Singing contest",
    },
    {
      id: "wrestling",
      name: "Friendly wrestling",
      how: "Keep it friendly, with room for whoever wishes to take part and for whoever would rather cheer. The books tell of games of strength and skill too, at Shrovetide, when winter ends.",
      title: "Friendly wrestling",
    },
  ],
};

/** The welcome at forty days, as a gathering template. */
export const WELCOME = {
  title: "The forty-day welcome",
  lead: "Forty days after a child is born is a good time for the circle to come, each family with a sapling for the child's future orchard, and a blessing. You can keep a gathering ready for it, and set its day when the child arrives.",
  button: "Plan the forty-day welcome",
  note: "Each family brings a sapling for the child's orchard, and a blessing.",
};

/** Two ways to spend the first hours on the land: the house the books tell of, or a simple shelter, which is the app's own. A reading aid: the choice is not saved. */
export const FIRST_NIGHT = {
  choose: "Which one calls to you?",
  hint: "This is only for reading, and nothing is saved.",
  house: {
    label: "A house and a table",
    text: "In the books, you have spent two nights apart, and you meet at dawn on the land and go into a house that two villages have made ready, where a table is laid.",
    try: "Ask a few people you trust to ready the house, and to lay a table in it before you arrive.",
  },
  shelter: {
    label: "A shelter that evening",
    text: "If there is no house yet, a few friends can raise a simple shelter on the land once the planting is done, and leave before dark. The two of you spend your first night there among the young trees.",
    try: "Ask a few people you trust to bring poles, boughs and cloth, and to be gone by dusk.",
  },
};

/** What to say beside the remembrance teaching. */
export const REMEMBRANCE = {
  law: "Rules about burial on private land differ from place to place, so it is worth asking what is allowed where you live.",
  card: "Remembering those who have gone",
  /** the card on the living map hands a tree to the design */
  place: "Place a remembrance tree",
  placeHint: "This opens the design with a tree chosen. Tap the map where it should stand. With no pointer, open any tree's page in Living on it and mark it there. Only the people designing this land see that it is a remembrance tree.",
  placed: "Remembrance trees in this design",
  open: "Open its page",
  /** what the design says once the tree is chosen, and once it is placed */
  tap: "A tree is chosen. Tap the map where the remembrance tree should stand.",
  done: "The remembrance tree is in. Open its page on the living map to keep a name and a few words with it.",
  doneLand: "The remembrance tree is in. Open its page in Living on it to keep a name and a few words with it.",
  /** on the tree's own page, partners only */
  treeTitle: "A remembrance tree",
  treeLine: "This tree stands in remembrance. To anyone else who sees this design it is an ordinary tree.",
  treeBooks: "The books tell of a grove planted in memory of a family line. With each tree, someone who has gone is called to mind by name, with a kind word.",
  nameLabel: "Their name",
  wordsLabel: "A few words, if you like",
  keep: "Keep this here",
  kept: "Kept with this tree. Only the people designing this land see it.",
  remove: "Remove",
  /** once a name is kept: the form comes back only for this */
  change: "Change",
  keepAsIs: "Keep it as it is",
  /** every kept line starts with this, so the card can find its own notes again */
  prefix: "In remembrance of",
  unmark: "This is not a remembrance tree",
  /** on any tree's page, so a remembrance tree can be made without a pointer */
  mark: "Make this a remembrance tree",
  markHint: "Only the people designing this land see the mark. To anyone else it stays an ordinary tree.",
};

/* ---------------- Space of Love, the app ---------------- */

/** /space: the app's home. Rye's first person. */
export const SPACE = {
  /** what it is, in plain words: the first line anybody reads here, and the menu's note says the same */
  eyebrow: "Wedding and land designer",
  title: "Space of Love",
  /** one sentence: it stands on the first screen, and it is what a search engine reads first */
  lead: "This is where you design the land you'll love for life, and marry it, with the person you love or on your own.",
  begin: "Begin",
  landAlt:
    "A sample design seen from above: a hectare in the shape of a heart, with a living fence of trees around it, and an orchard, a garden, a stream and a pond inside",
  landCaption: "a sample: Sarah and John's hectare",
  marriageTitle: "What a marriage holds",
  marriageLead: "In the books I love, a marriage is bigger than two people. This place is made to hold all of it.",
  marriage: [
    { title: "Two people", text: "The two of you, as you are. Or only you, for now." },
    { title: "The land", text: "A real piece of earth, drawn to scale, that you will tend for life." },
    { title: "The life there", text: "Every tree and garden, the water, the soil and all the creatures that live beside you." },
    { title: "God", text: "However you see God. Your own words, in your own way." },
  ] as { title: string; text: string }[],
  /** the two of us beside a couple: a quiet door out of the app, which stays free and whole without us */
  withUs: {
    title: "Would you like company on the way?",
    text: "Maggie Rose Alchemy and I walk one or two couples a year through all of this, from the first drawing of the land to a year after the wedding.",
    link: "See how we do it",
    href: "/couples",
  },
  waysTitle: "Three ways in",
  waysLead: "Pick the one that is closest to where you are.",
  ways: [
    {
      id: "wedding",
      title: "Planning a wedding",
      text: "The whole rite, in your own time: the land, the design, the visiting, the circle of people who will plant with you, and the day itself.",
      href: "/w/new?way=wedding",
    },
    {
      id: "together",
      title: "Already together, and ready to marry a land",
      text: "You chose each other long ago. Now choose a place, design it side by side, and say your words to it.",
      href: "/w/new?way=together",
    },
    {
      id: "land",
      title: "Designing a piece of land",
      text: "Just the map: your land, your plants and your water. One person can begin alone, and ask someone to design with you whenever you like.",
      href: "/w/new?way=land",
    },
  ] as { id: "wedding" | "together" | "land"; title: string; text: string; href: string }[],
  open: "Open your design",
  openAsk: "Already begun?",
  openNote: "Use the private link you were given when you began.",
  sample: "Walk through a sample",
  sampleNote: "A whole wedding, already begun. Nothing you do there is saved.",
  todayTitle: "What is here today",
  today: [
    "The wedding rite, from the first words to the planting.",
    "The design map, where you place trees, water and buildings on your land.",
    "Plant guilds: small groups of plants set around a tree, each one helping the others.",
    "The wild neighbors of your region, and the homes they need.",
    "A shared library of plants and designs that everyone can learn from.",
  ] as string[],
  comingTitle: "What is coming",
  /** nothing is promised for now, so the list is empty until something new is on its way */
  coming: [] as string[],
  comingNote: "I build as I can, and I will say here when something new is ready.",
  libraryTitle: "The shared library",
  libraryText: "Designs people chose to share, plants for every climate and the helpers a tree likes. One library, so we can all learn from each other.",
  libraryLink: "Look in the shared library",
  privacyTitle: "Who can see it",
  /** every word here has to stay as true as LAND_COPY.privacy, which the page prints in full under it */
  privacy:
    "Your design is private to the people who have a link to it, unless you choose to share a copy, in the library or with a settlement of neighbors. It's kept on this site's private storage, and it isn't end to end encrypted. You can download it or delete it any time. No money moves through any page.",
  privacyMore: "Read exactly how it's kept",
  began: "Where this began",
  beganText: "Space of Love grew out of the wedding rite I built from the books I love most. The rite is still here, whole.",
  beganLink: "Read about the wedding rite",
  anastasia: "How Anastasia's story changed my life",
};

/** The first page of a new design, for each way in. */
export const NEW_WAY = {
  wedding: {
    eyebrow: "Your wedding, the first page",
    hint: "This is for adults planning their own wedding.",
  },
  together: {
    eyebrow: "Already together, marrying a land",
    title: "Two people who chose each other",
    lead: "You chose each other a long time ago. Now you are choosing a place to love for life. Each of you picks the word you are called by here, and every page after this will use it.",
    hand: "The years you already share are reason enough to marry a land.",
    madeTitle: "You have begun.",
    madeLead: "Your Space of Love now exists, and it is private. Two links belong to it. Keep the first one safe, and send the second to your beloved.",
    begin: "Begin, and invite your beloved",
    hint: "This is for adults marrying a land together.",
    inviteShare: "Come and design our land with me.",
    inviteNote: "It works once. The first person to open it becomes your beloved in this design.",
  },
  land: {
    eyebrow: "A land design, the first page",
    title: "Name this land",
    lead: "Give it a name you will want to say for years. A field, a hillside, a place you only dream of. You can change it any time.",
    hand: "One person is enough to begin.",
    landLabel: "What do you call this land?",
    landHint: "A few words is plenty.",
    nameLabel: "Your name, if you like",
    begin: "Begin your design",
    hint: "You get a private link, like a house key. You can always find it again in Settings. When you are ready, you can ask someone to design with you.",
  },
};

/** The story stage, for a couple who chose each other long ago. */
export const TOGETHER_STORY = {
  title: "Two people who chose each other",
  lead: "You are already together, and you are marrying a land. Each of you picks the word you are called by here. Every page after this will use it.",
  hand: "Years of choosing each other are the best seed a land can have.",
  metTitle: "How we found each other",
  metLabel: "In a few lines, if you like",
  metHint: "Where you began, what you have built, and what you now want to plant. Only the two of you see this.",
};

/** The stages a land design words its own way. */
export const LAND_COPY = {
  place: {
    title: "The land",
    lead: "Walk your land, and write down what it tells you: where the water runs, where the wind comes from, where the sun stays longest. If you have no land yet, that is fine. Design the place you are dreaming of, and carry the design there when you find it.",
    hand: "Let the land tell you what it needs.",
  },
  elders: {
    title: "Other eyes",
    lead: "Show the design to anyone whose eye you trust: a neighbor, a grandparent, someone who has worked land for years. They see what you cannot yet.",
    hand: "Ask them what they would change.",
  },
  living: {
    title: "Living on it",
    lead: "The map keeps going for as long as you live on the land. Mark each plant when it goes into the ground, and add its first spring, first fruit and first winter. The land keeps its own record of the years.",
    /** the same page for a household or a guest, who brings a plant and does not keep the land */
    leadCircle: "The map keeps going for as long as the land is lived on. Add the first spring, first fruit and first winter of what you bring. The land keeps its own record of the years.",
    hand: "Watch it grow.",
  },
  /** living on it before anyone is called: the design as it is, and what to do with it */
  livingAlone: {
    now: "This map shows the design as it is. When a plant goes into the ground, open its page and mark it there, and the map keeps its years from then on.",
    pages: "Each plant has a page of its own: a photo for each year, and its notes. Tap one to open it.",
    every: "Every planting, to mark it in the ground or write a first note",
  },
  /** the circle as a household or a guest of a land design reads it */
  circle: {
    title: "The circle",
    lead: "Anything in the design can be brought by someone: a tree, a tool, a day of work. Choose what is yours, and your spot on the map lights up with your name.",
    hand: "Let people choose by their own hearts.",
  },
  /** the festivities, for a land design that has called its people: gatherings the land can hold through the year */
  festivities: {
    title: "Gatherings",
    lead: "These are gatherings the land can hold through the year: an evening of rhymes and songs, a game by the fire, a work party, a holiday. Everyone asked to the planting day can read them and add a rhyme.",
    hand: "Let the land hold its people.",
  },
  games: {
    title: "Games by the fire",
    lead: "In the books, games are how the young people of several villages come to know one another, at evenings around a fire. Hold any of them as a gathering on the land, at any time of year.",
    planNote: "A game for a gathering on the land.",
  },
  calendar: "On the calendar",
  hiddenChip: "Hidden from the circle",
  modes: { have: "I have land", borrowed: "Borrowed land", looking: "Still looking", dream: "My dream place" },
  walked: "The places I have walked",
  walkedHand: "write what each one tells you",
  felt: "What I felt there",
  dreamHint: "The design works on a place you are still dreaming of. Design it now as if you were standing on it, and carry it to the land when you find it.",
  noPlaces: "No places yet. Add the first one you walk, and write what you felt there.",
  elderEyebrow: "For other eyes. You can look and suggest",
  elderAsks: "asks for your eyes",
  elderLead: "This is a piece of land being designed. Tap anywhere on it to leave a thought. What is not being seen yet?",
  elderShare: "Send this link to anyone whose eye you trust. They see the map and can leave thoughts. They cannot change anything.",
  elderShareText: "I am designing a piece of land. Would you look at it and tell me what I cannot see yet?",
  elderLinkTitle: "Link for other eyes",
  said: "What others have said",
  saidEmpty: "Nothing yet. When someone leaves a thought, it appears here and as a pin on the map.",
  pinNote: "Summer, twenty years from now. Each pin is a thought someone has left.",
  prompts: [
    "Is there anything here that cannot be seen from the house?",
    "Is there a place where the water, the wind or the frost might bring a surprise?",
    "Which plant would you place somewhere else, and why?",
    "What does this land need in its first three years that has not been thought of?",
  ] as string[],
  settingsLead: "Your links, your email for signing back in, a copy of everything, and a way to delete it all.",
  inviteTitle: "Invitation to design with you",
  inviteNote: "Not used yet. The first person to open it joins you in this design.",
  inviteShare: "Come and design this land with me.",
  elderSettingsNote: "They see the design and can leave thoughts.",
  meNote: "Keep it like a house key. It opens your design as you.",
  mine: "Your private link",
  deleteHint: "This removes the design and every link, for good.",
  deleteWaits: "Because someone has joined you, it waits three days first, so they can save a copy.",
  deleteNow: "No one has joined you, so it happens at once.",
  downloadHint: "One zip file with the whole design in it: the map, your notes, the picture under the map and every photo, with a note inside saying what each file is. Keep it somewhere safe.",
  elderYouAre: "You are here as another pair of eyes",
  designerYouAre: "You are here as the designer",
  /** someone who came by the open link to a planting day: never a "guest", the word of a wedding */
  guestYouAre: "You are here for the planting day",
  reportOff: "If something here is not right, tell me in a few words. It comes straight to me.",
  privateFooter: "This design is private. What you see here was shared with you, so please keep it among friends.",
  privacy: [
    "Every design here is private. Only you, and the people you send a link to, can see it, unless you choose to share a copy, in the library or with a settlement of neighbors. Nobody but you sees an email address. If you ask for a written reading of your chart and your own words, the words it shows you first are sent to Anthropic's Claude to write it.",
    "Your design is kept on multiplayer.earth's private storage. It is private, but it is not end to end encrypted. Search engines are told not to list it.",
    "You can download everything as one file, or delete everything, at any time from Settings. If someone has joined you, a delete waits three days, so they can save a copy first.",
  ] as string[],
};

/** What the pages say when there is no plan to read: closed, resting, gone. They fit a wedding and a land design alike. */
export const GONE = {
  opening: "Opening your Space of Love",
  restingTitle: "This Space of Love is resting",
  restingLead: "It is resting for now.",
  restingBody: "Nothing has been lost. Come back to the same link in a little while. If you wonder why, write to me, Rye. I made this place.",
  goneTitle: "This Space of Love is gone",
  goneLead: "It has been deleted, and nothing of it is kept. Goodbye, and thank you for walking it. Anything deleted cannot be brought back.",
  closedBody: "Open the link you were sent again. If you cannot find it, and you gave an email when you began, ask for a new way in.",
  back: "Go to Space of Love",
  again: "Begin something new",
};

/* ---------------- welcoming a child, learning on the land, who I hope to meet ---------------- */

/**
 * The child cards on the living map. Partners only, and only once the teaching
 * is on (the child's tree, or welcoming a child). Each card tells what the
 * books say in a sentence or two, with its book and chapter, and keeps a note
 * that only the two partners are ever sent. Nothing here is advice or a claim.
 * Every kept note starts with one of the `prefix` lines, so a card can find its
 * own notes again.
 */
export const CHILD = {
  title: "Welcoming a child",
  chip: "A thing to consider",
  lead: "I put these cards here because the books speak of welcoming a child on the land. They show only while that teaching is on, and only the two of you ever see what you keep.",
  turnOn: {
    label: "Show the cards for welcoming a child and learning on the land",
    hint: "Off unless you turn it on. Only the two of you see them, and you can turn them off again. Your notes stay.",
  },
  keep: "Keep a note, just for the two of us",
  kept: "Kept. Only the two of you will ever see it.",
  /** the same cards for one person designing a land on their own */
  alone: {
    lead: "I put these cards here because the books speak of welcoming a child on the land. They show only while that teaching is on, and only you ever see what you keep.",
    hint: "Off unless you turn it on. Only you see them, and you can turn them off again. Your notes stay.",
    keep: "Keep a note, just for me",
    kept: "Kept. Only you will ever see it.",
  },
  empty: "Nothing kept here yet.",
  remove: "Remove",
  wholeLand: "The whole land",
  onWhat: "On",
  first: {
    title: "The day a child was first welcomed in thought",
    text: "In the books, a child is first conceived in thought, long before the body, as the parents picture who the child will be and where the child will live. The books also tell of a flaxen ribbon laid on the windowsill to mark the moment of conception, and of two trees planted so that the day is never forgotten.",
    source: [CHILD_SOURCES.thought, CHILD_SOURCES.conceptionDay],
    prefix: "The day we first welcomed a child in thought:",
    dateLabel: "The day",
    noteLabel: "A line to go with it, if you like",
  },
  places: {
    title: "The child's welcome places, thought through first",
    text: "In the books, a mother-to-be works out where the crib and the pram will stand, and has a small lawn made where she can walk with her child. In a parable the books tell, a cradle stands under an apple tree in blossom.",
    source: [CHILD_SOURCES.welcomePlaces, CHILD_SOURCES.welcomeCradle],
    which: "Which place",
    cot: "Where the cot will stand",
    play: "The play place under a tree",
    cotPrefix: "Where the cot will stand:",
    playPrefix: "The play place under a tree:",
    where: "Where on the land",
    noteLabel: "What I picture there",
  },
  birth: {
    title: "A place held ready for the birth",
    text: "In the books, the birth is at home on the family's own land, and only the father is in the room with the mother. Both families wait at the edge of the land beside a fire, and the midwife waits with them in case she is needed.",
    care: "This is how the books tell it. It is one voice among the many a family listens to, and I give no medical advice. Your midwife or doctor is the one to talk with about the birth itself.",
    source: [CHILD_SOURCES.birthPlace],
    prefix: "A place held ready for the birth:",
    with: "With the mother:",
    where: "Where on the land",
    whoLabel: "Who will be with the mother",
  },
  walk: {
    title: "The first walk, to show the newborn the plants",
    text: "In the books, a very small child is shown the family's land from above: from a hilltop, a tall tree or a tower built for it. A walk from plant to plant, with the child in your arms, is another way to begin.",
    source: [CHILD_SOURCES.firstLook],
    prefix: "The first walk to show the newborn the plants:",
    which: "On which tree",
    noTree: "There is no tree for a child in your design yet. You can add one in the design, or keep this on the whole land.",
    noteLabel: "What I would like to say to the plants",
  },
};

/** Learning on the land and naming the world. Care, optional, partners only. */
export const LEARN = {
  title: "Learning on the land",
  chip: "Care",
  skills: {
    title: "Watching, helping and visiting teachers",
    text: "In the books, a child learns the world from the things themselves, by watching and helping on the land. Wise visitors come for a week or two to share what they know, and the children prepare songs and verses for each festival.",
    source: [CHILD_SOURCES.helping, CHILD_SOURCES.school],
    skillPrefix: "A skill we hope to share:",
    teacherPrefix: "A person who might teach:",
    skillLabel: "A skill we hope to share",
    teacherLabel: "A person who might teach",
    skillsHead: "Skills we hope to share",
    teachersHead: "People who might teach",
    add: "Add it to our list",
    list: "A free list, kept just for the two of us. Nothing is counted and nothing is expected.",
    /** for one person designing a land on their own */
    alone: {
      skillLabel: "A skill I hope to share",
      skillsHead: "Skills I hope to share",
      add: "Add it to my list",
      list: "A free list, kept just for me. Nothing is counted and nothing is expected.",
    },
  },
  show: {
    title: "Plants to show first",
    text: "In the books, a child is asked in earnest to help with the planting, looks each morning for the first shoots, and the next year is given a bed of their own. Here are plants in your design to walk a child to, in no order.",
    source: [CHILD_SOURCES.helping],
    familyTree: "The family tree",
    childTree: "A tree for a child",
    nearestFruit: "The nearest fruit",
    inBloom: "A flower in bloom this season",
    none: "Nothing in your design fits this yet.",
    open: "Open its page",
    footer: "No ages, no steps, nothing to reach.",
  },
};

/** The one-person page: who I hope to meet. */
export const WHO_MEET = {
  title: "Who I hope to meet",
  chip: "For one person",
  lead: "I made this page for someone designing a land on their own. It is not a way to find anyone. Nobody is matched, and nothing here is shared.",
  text: "In the books, the search for the right person is worth every effort. The young look for each other at festivals, at games by the fire and over shared work. People who come with the same dream of a home and a land have something to talk about from the first hour, and are already close.",
  text2: "One telling has a girl who met no one at the festivals. She set a small raft on the river, with a light and fruit from her own trees, and waited in hope for the one who would find it. You can use this page to say, in your own words, what you hope for and what you hope someone else hopes for.",
  source: [CHILD_SOURCES.search, CHILD_SOURCES.searchDream, CHILD_SOURCES.searchRafts],
  label: "What I hope to share, and what I hope someone hopes for",
  hint: "Write what you would want to say in one of those long talks.",
  privacy: "This is kept in your design and never shown on a page to anyone else. If you give someone a link for other eyes, keep in mind that it opens the design.",
  save: "Save",
  clear: "Remove",
  kept: "Kept.",
};

/** What the settings add: the land's people, the planting day, and how a shared design is looked after. */
export const SETTINGS_MORE = {
  forWhom: {
    title: "Who this land is for",
    text: "In the books, the land is kept for the children. Say who yours is for, in your own words.",
    link: "Open who this land is for",
  },
  report: "Anyone who reads a shared design can report it to me, and I read each report. If a design should not be in the library, I can take its public copy down. Your design itself is never touched, and you will see a note here if I do.",
};

/** What a design's people see when its public copy has been taken down. Kept as a private note, so this exact line is how it is found. */
export const TAKEN_DOWN = "This design is no longer shared. If you wonder why, write to me, Rye.";
/** the same note as it was first worded, so a design taken down before the change still finds it */
export const TAKEN_DOWN_BEFORE = "This design is no longer shared. Write to Rye if you wonder why.";

/** Plants and the sky: a care card under the days after. An old belief, told as that: a story of the books first, then an old herbal. */
export const RULING = {
  title: "Plants and their ruling bodies",
  chip: "Care",
  text: "In a story added to Book 1 in 2021, a boy reads out plants of the Sun and of the Moon. An English herbal of 1653 gives most of its plants to one of them or to a planet. Here are some, with the ones in your design.",
  care: "This is a matter of belief. No claim is made here about plants or about anyone's body.",
  namedHead: "Among them",
  yoursHead: "In your design",
  none: "None yet.",
  anyNone: "Nothing in your design is a plant that the story or the old herbal names yet. Nothing needs to be.",
};

/* ---------------- lane GROVE: the family grove, a birth and a death ---------------- */

/**
 * The family grove: the clearing at the heart of the land, around the family
 * tree, where a tree for each birth and a tree for each one remembered stand.
 * The books' teaching is told as the books tell it. Nothing here is advice
 * about health, and the placenta is named in one line only, as the family's
 * own choice (see the note at the top of canon.ts).
 */
export const GROVE = {
  /** the place's own label on the map */
  label: "the family grove",
  name: "The family grove",
  /** a gathering held there says so in its "where" */
  where: "The family grove",
  /** the map key's line */
  key: "The family grove, with room for the trees to come",
  paletteHint: "A clearing around the family tree, with room for a tree for each birth and for each one remembered. Tap where it should be.",
  page: {
    lead: "The family tree stands at the heart, and the ground around it is held for the trees to come: a tree for each child, and a tree for each one remembered.",
    books: "In the books, the family tree stands at the heart of the land, most often a cedar or an oak. Once a year the family gathers around it, and the eldest tells the children who planted it.",
    source: [SOURCES.names],
    center: "At its heart",
    trees: "The trees that stand here",
    none: "No other tree stands here yet. The gold ring on the map is room for the next one.",
    forChild: "A tree for",
    forAChild: "A tree for a child",
    inRemembrance: "In remembrance",
    gatherings: "Gatherings held here",
    noGatherings: "No gathering has been held here yet.",
    kin: "Kin remembered by name",
    kinNone: (section: string, stage: string) => `No names yet. They are kept in ${section}, on ${stage}.`,
    open: "Open its page",
    map: "The family grove, seen from above. The gold ring marks the next free spot.",
    noFamilyTree: "No family tree stands at its heart yet. Choose one in the design.",
  },
  /** the card on Living on it that leads to the grove's page */
  link: {
    text: "The family tree at the heart, and the trees around it for births and for those remembered.",
    open: "Open the family grove",
    none: "This design has no family grove yet. In the design, the palette holds The family grove under Shelter and ways: place it around the family tree.",
    openDesign: "Open the design",
  },
  /** where a new tree for a birth or a remembrance stands */
  spot: {
    label: "Where it stands",
    inGrove: "Stand it in the family grove",
    inGroveHint: "The gold ring on the map is the next free spot in the grove. It needs no tap: the tree goes there.",
    elsewhere: "Stand it somewhere else",
    elsewhereHint: "Tap the map where it should stand.",
    /** under any map that takes a spot: the keyboard's way */
    keys: "With a keyboard: Tab to the map, move the dark ring with the arrow keys (hold Shift for bigger steps), and press Enter to place the spot there.",
    center: "Place it at the center of the view",
    placed: "Placed. The spot is marked with a gold ring.",
    full: "Every spot in the grove has a tree. Tap the map where this one should stand.",
    noGrove: "This design has no family grove yet. Tap the map where the tree should stand.",
    picked: "The spot is marked with a gold ring.",
    map: "The land from above. Tap where the tree should stand.",
  },
  birth: {
    button: "A tree for a birth",
    title: "A tree for a birth",
    lead: "A tree planted for a child who has come, or who is on the way. It stands in the family grove unless another spot is chosen, and the circle can be asked to gather for the planting.",
    books: "In the books, parents plant a cedar for their child before the child comes, so that the grown child can rest in its shade one day.",
    source: [SOURCES.childCedar],
    which: "Which tree",
    newTree: "A new tree",
    nameLabel: "The child's name, if there is one yet",
    nameHint: "Everyone who holds a link to this design can read the name on the tree. Leave it empty and it is a tree for a child.",
    placenta: "If the family wishes, the tree can be planted with the placenta. That is the family's own choice.",
    placentaLabel: "Add that line to the gathering's note",
    placentaNote: "The tree is planted with the placenta, as the family wishes.",
    care: "This is a celebration, not advice. Ask your midwife or doctor about anything to do with health.",
    make: "Stand the tree",
    made: "The tree stands in the design.",
    titleFor: "A tree for",
    titleNone: "A tree for a child",
    note: "Come and plant the child's tree with the family. Bring a song, a blessing, or a sapling for the child's orchard.",
  },
  remember: {
    button: "A tree in remembrance",
    title: "A tree in remembrance",
    lead: "A tree for someone you love who has gone. It can stand over their ashes, or, where the law allows, over their body. It stands in the family grove unless another spot is chosen.",
    gentle: "There is no hurry in this. It can wait until the family is ready.",
    books: "In the books there is no headstone. What someone planted in life is their memorial, and Anastasia tells of a grove planted in memory of the family, with a name and a kind word for each tree.",
    source: [SOURCES.restingPlace, SOURCES.restingTree],
    nameHint: "The name and the words stay with the tree, and only the people designing this land see them. Everyone else simply sees a tree.",
    make: "Stand the tree",
    made: "The remembrance tree stands in the design.",
    gatheringTitle: "A tree in remembrance",
    note: "Come to the family grove to plant the tree, to tell stories, and to give thanks.",
    titleHint: "Everyone you ask can read the gathering's name. It carries no one's name unless you type it in.",
  },
  gathering: {
    ask: "Ask the circle to gather",
    askHint: "Everyone you ask in can read the gathering: its day, its name, where it is and its note.",
    add: "Add the gathering",
    skip: "Not now",
    noCircle: "Once you call people to the land, you can ask them to gather here.",
    added: "is on the calendar.",
  },
  speak: {
    title: "Speaking with those who have gone",
    text: "In the books, Anastasia says that those who have gone feel it when someone thinks of them and speaks well of them, and a man whose father has died says that he still talks with him every day. You can say their names aloud, at home or by their tree, and tell the children something good about each one.",
    source: [SOURCES.speaking, SOURCES.speakingAlso],
    kin: "Names from your kin, to say aloud",
    noKin: "Their names can be said here without writing anything down.",
    nothing: "Nothing on this card is kept. It is a practice, not a record.",
  },
  /** the names spoken at the family tree, written down if the family wishes. Private to the partners. */
  names: {
    title: "Write the names down, if you wish",
    hint: "Kept with the family tree, and only the two of you see them.",
    ownLabel: "Our own names",
    childrenLabel: "The names of the children we hope for",
    keep: "Keep the names here",
    kept: "Kept with the family tree. Only the two of you see them.",
    change: "Change",
    remove: "Remove",
    own: "Our names",
    children: "Children hoped for",
    /** every kept line starts with this, so the card finds its own note again */
    prefix: "The names spoken at the family tree:",
    childrenMark: "Children hoped for:",
    alone: {
      hint: "Kept with the family tree, and only you see them.",
      ownLabel: "My own name",
      childrenLabel: "The names of the children I hope for",
      kept: "Kept with the family tree. Only you see them.",
      own: "My name",
    },
  },
  /** the child's welcome places and the place of birth, as private pins on the map */
  pins: {
    mark: "Mark the spot on the map",
    move: "Move the pin",
    clear: "Take the pin off",
    pinned: "Marked on the map",
    pick: "Tap the map where it is. Only the people designing this land see the pin.",
    tree: "For which child's tree",
    noTree: "No child's tree yet",
    title: "Welcome places on the map",
    private: "Only the people designing this land see these pins. Nobody else is ever sent them.",
    cot: "Cot",
    play: "Play place",
    birth: "Birth place",
    done: "Done",
  },
  /** what the forty-day welcome grows */
  welcome: {
    saplings: "Open saplings for the child's orchard",
    saplingsHint: "Four young fruit trees beside the family grove, open for the circle to bring. They can be moved in the design.",
    saplingLabel: "a sapling for the child's orchard",
    saplingsDone: "The saplings are open for the circle to bring.",
    round: "The forty-day welcome",
    name: "A place for the child's name",
    nameLead: "This is a good time to give the child's full name: the family's, and one of the child's own, perhaps a word from nature such as birch or sun.",
    nameLabel: "The child's name",
    nameSave: "Keep the name on the child's tree",
    nameKept: "The name is on the child's tree.",
    noTree: "There is no tree for a child yet. A tree for a birth stands one in the family grove.",
  },
};

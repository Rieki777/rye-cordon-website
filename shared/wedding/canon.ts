/*
 * The "See the direct canon" panels: how the books themselves frame each
 * teaching. Close paraphrase and a citation. The books are Vladimir Megré's
 * and under copyright, so a panel never carries a long passage: at most two
 * quotes, each one sentence and 25 words or fewer. Right now the only quote
 * is the single opening line of the kin rite.
 * "The Vedruss" is the books' name for the ancient people. It may appear in
 * these panels and nowhere else on the site.
 * Left out on purpose: the animal breeding stories, any talk of resemblance
 * or skin color, the chapter's advice about hospitals and what to refuse,
 * every health claim about the placenta, every claim about how children
 * develop, and the claim that a past union shapes children born later. A test
 * checks this.
 * One exception, by Rye's yes of 2026-11-26: planting a child's tree with the
 * placenta is in, as a celebration and the family's own choice. The word may
 * stand in two strings of the birth celebration and nowhere else: the line
 * shown in the flow (copy.GROVE.birth.placenta) and the line a family may tick
 * to add to the gathering's note (copy.GROVE.birth.placentaNote). Never as
 * advice, and with no claim about health. A test checks that too.
 * No em-dashes.
 */

import type { AddonId } from "./types";

export interface CanonPanel {
  /** a close paraphrase in the books' own framing, as short paragraphs */
  paraphrase: string[];
  /** optional short quotes, each one sentence */
  quotes?: string[];
  /** book and chapter: "Book 8 part 2, Rites of Love: Why does love come and go?" */
  source: string[];
}

/** Shown at the foot of every panel. */
export const CANON_FOOT = "This is the teaching of the books, shared as they tell it. Read it in full in the books.";

export const BOOKS_CREDIT = "The Ringing Cedars of Russia, by Vladimir Megré";

const WHY = "Book 8 part 2, Rites of Love: Why does love come and go?";
const DEEP = "Book 8 part 2, Rites of Love: Wedding rites, the deep teaching";
const UNION = "Book 6, The Book of Kin: A union of two, a wedding";

const GRANDFATHER = "Book 7, The Energy of Life: A conversation with Anastasia's grandfather";
const RECONCILING = "Book 10, Anasta: The reconciling with the dead";

export const PANELS: Record<AddonId, CanonPanel> = {
  "first-night": {
    paraphrase: [
      "The books tell the end of the wedding day in two ways. In the first telling, once the planting is done, the people of the village raise a simple shelter on the new land before evening and then leave. The couple spend their first night there, with the young trees their circle has just planted all around them.",
      "In the second telling, the two part after the planting and each spends two nights at a family home. Then they meet at dawn on the land and go into a house the village has built for them, where a table is laid.",
      "In both tellings, the first night together is on the land the two of them designed.",
    ],
    source: [UNION, DEEP],
  },
  remembrance: {
    paraphrase: [
      "In the books, a person who has lived on their own land is laid to rest in it. There is no headstone. A young tree is planted over the place, and the tree is the remembrance.",
      "The family gathers briefly and with gladness. They eat together, tell the stories of the one who has gone, and give thanks.",
      "When his own father dies, Anastasia's grandfather says his father is still there, in the glade he tended and the trees he planted. The grandchildren, he says, will one day eat the fruit of the tree that grows over him.",
      "Elsewhere the books say that a Space of Love does not die with the one who made it, and goes on greeting their children and their children's children.",
      "The books also say one can speak with those who have gone at home, aloud and simply, and say their names to the children.",
    ],
    source: [GRANDFATHER, "Book 2: The Space of Love", RECONCILING],
  },
  "slow-beginning": {
    paraphrase: [
      "In the books, Anastasia describes a couple who spend their courtship looking for a place and designing it. During that time there is no physical closeness. She says the Vedruss, the books' name for the ancient people, knew that bodies coming together too early closes the gates of the soul.",
      "The couple have a greater work to do first. They design, together, the Kin's Domain they will create. They work at it for a year or more, and when the design is complete in their thoughts, the wedding begins.",
      "When Anastasia lists the seven conditions for love to stay, the second is a conscious beginning. The couple agree, before their bodies come together, on what they are beginning.",
    ],
    source: [UNION, WHY],
  },
  conception: {
    paraphrase: [
      "In the books, the wedding rite ends on the land. After the two nights apart, the couple meet at dawn and go into the house prepared for them. Anastasia says a child is sought from that first night, and is born on the same land nine months later.",
      "She describes conception as a moment of shared awareness. Both partners are awake and present, and both hold the image of the child they have already talked about and pictured together.",
      "The child's soul, she says, sees the welcome being prepared and arrives. Afterward one of them marks the moment on the windowsill with a ribbon or a small stone.",
      "Anastasia says the Vedruss conceived only when they were ready, only on their own land, and only with full thought given to the future child. This is the sixth of her seven conditions for love to stay.",
    ],
    source: [DEEP, WHY],
  },
  "forty-days": {
    paraphrase: [
      "In the books, Anastasia teaches that a past union leaves an imprint on a person. She says the old peoples had a rite for clearing it, held by a wise elder, and that the full rite is asleep now.",
      "For today's reader she gives a practice anyone can do, a woman or a man, whatever their past.",
      "For forty days, spend time in silence and reflection. Each morning and each evening, picture each past love leaving and walking away. Ask their forgiveness for any harm done in those unions, and forgive yourself for any harm you did.",
      "On the fortieth day, wash in spring water, or river water if there is no spring, and put on clothes you have not worn before. Anastasia says that from that day a person may consider the imprint cleared. She calls this less complete than the full rite, and the most a person can do today.",
      "This is the books' teaching, told as the books tell it. It is not my claim, and it is not offered as science.",
    ],
    source: ["Book 8 part 2, Rites of Love: Conception involves more than flesh"],
  },
  "no-divorce": {
    paraphrase: [
      "In the books, the wedding of the Vedruss has no priest and no rings. The wedding is complete when the planting is done. Anastasia says the trees are the vow.",
      "The trees stand witness to the whole of the marriage. If the marriage falters, she says, the trees will not lie about it, and some of them will wither. If it flourishes, the trees show it in their abundance. The land they planted together is the bond.",
      "A tree can also fail for plain reasons, such as frost, drought or poor soil, so read this as the books' picture and never as a verdict on anyone.",
      "She says there was no divorce among the Vedruss. The marriage held because the conditions for love had been prepared so carefully, and the Energy of Love made her home in such a place.",
    ],
    source: [UNION],
  },
  "two-nights": {
    paraphrase: [
      "In the books, after the wedding day, the couple do not go straight to their new home. Each returns to a family home for two nights. They wash, they sleep deeply, and they think of each other from a small distance while the excitement settles.",
      "On the morning of the third day, each wakes before dawn. One washes in a spring-fed stream and puts on a clean embroidered shirt. The other washes and puts on the wedding clothes not worn since the wedding day. They walk to the land through the forest from opposite sides.",
      "They arrive in the first ray of dawn, and they see each other. One takes the other's hand, and they go into the house the villagers have built for them. Anastasia says almost no modern wedding includes the two nights apart.",
    ],
    source: [DEEP],
  },
  "child-tree": {
    paraphrase: [
      "In the books, each child has a tree of their own. Anastasia says it is usually a young cedar planted early, even before the child arrives, and that the child and the tree grow up side by side.",
      "She also pictures the birth on the family's land. The mother goes to a place she has chosen, often under a tree, or to the warm bath house in winter. Her own mother and grandmother come to her, and the other parent waits nearby until called.",
      "She moves as her body asks, walking, kneeling or leaning on the tree. The child is placed in the mother's arms, and is held for a moment against the other parent's chest.",
      "After forty days the village comes. Each family brings something small, usually a sapling for the child's future orchard, and a blessing. The child is given a name, often a word from nature.",
    ],
    source: ["Book 8 part 2, Rites of Love: The Vedruss birth"],
  },
  kin: {
    paraphrase: [
      "Anastasia describes a rite for a partner who comes to a marriage with children. The new parent takes each child by both hands, looks into the child's eyes, and says aloud the words that take the child into the Kin. A child old enough answers in the same way. She says the same rite applies to children of either partner.",
      "She says that after the rite the children are full members of the new family, with its land and its ancestors. The books have no word for step-children, only children. The child keeps the one who gave life and gains the one who gave the heart, and she says the two do not contradict.",
    ],
    quotes: ["I take you into my Kin."],
    source: ["Book 8 part 2, Rites of Love: A nuptial rite for women with children"],
  },
};

/**
 * The spoken part of the rite, as the books tell it. Close paraphrase only,
 * with no quotes. It stands apart from PANELS because it belongs to the
 * stage "Our words", not to one of the add-ons.
 */
export const WORDS_PANEL: CanonPanel = {
  paraphrase: [
    "In the books there are no vows, no rings and no priest. The couple have spent a year or more designing their land. On the wedding day the people of both villages come carrying saplings, seeds and young bushes, and the young man stands on the mound and names, one by one, where every plant will go.",
    "When the last plant is named, he turns to everyone gathered and says that he did not create this Space of Love alone, and that she created it with him. She says the same of him. Then everyone plants quickly, all at once. The planting is the vow, and the trees are the witness.",
    "In the second telling of the rite, she crowns him, and it is said that no priest does it. The words are few. The land they designed and planted together does the rest.",
  ],
  source: [UNION, DEEP],
};

/* ---------------- the year, the days and the kin ---------------- */

/**
 * Book and chapter lines for the practices on the living map. Each is shown
 * under its card, so a reader can go to the books. The chapters whose own
 * title names the ancient people are cited only inside a panel (below).
 */
export const SOURCES = {
  silence: "Book 6, The Book of Kin: A need to think",
  silenceAlso: "Book 5, Who Are We?: Do we have freedom of thought?",
  beloved: "Book 8 part 2, Rites of Love: Why does love come and go?",
  belovedAlso: "Book 8 part 2, Rites of Love: Millennial encounter, the final teaching",
  domain: "Book 8 part 1, The New Civilization: People power",
  tending: "Book 4, Co-Creation: On what fertilizes",
  tendingAlso: "Book 4, Co-Creation: What Man was made for",
  ripe: "Book 7, The Energy of Life: Divine nutrition",
  dawn: "Book 2: Why nobody can see God",
  dawnAlso: "Book 8 part 1, The New Civilization: Rejuvenation",
  sleep: "Book 10, Anasta: The dug-out",
  kin: "Book 1, Anastasia: My Family Day",
  forWhom: "Book 7, The Energy of Life: Give children their motherland",
  names: "Book 4, Co-Creation: What Man was made for",
  childCedar: "Book 4, Co-Creation: On the raising of children",
  games: DEEP,
  /** lane GROVE: speaking with those who have gone, and the tree over one laid to rest */
  speaking: RECONCILING,
  restingTree: GRANDFATHER,
};

/** The eight holidays of the year, and the weekly gathering on the rest day. */
export const HOLIDAYS_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, Anastasia says the Vedruss kept eight great holidays a year. Four follow the sun: the spring equinox, the summer solstice, the fall equinox and the winter solstice. Four come halfway between. Each one matched a stage of the year's work on the family's land.",
    "At the spring equinox the planting began. Each family said what it would plant that year, those who would marry were named, and the babies born over the winter were carried by their fathers around the great fire and named before everyone.",
    "At the summer solstice a great fire burned all night. Young people leaped over it in pairs, holding hands, and those choosing a partner made their choice known on either side of the flame, while the elders told stories.",
    "At the fall equinox every family brought what it had grown, and the settlement ate together for three days, the old and the children served first. At the winter solstice the people sat in silence by the fire, each one thinking over the year closing and the year opening, and the elders spoke briefly at midnight.",
    "Of the four between, the early spring day was for weaving wreaths, the late spring day for the bees and for planting trees, the late summer day for the children's races, and the late fall day for the ancestors, when families gathered at the trees of their dead and ate with them.",
    "She adds smaller gatherings each week on the rest day, and the household's own birthdays and name days.",
  ],
  source: ["Book 7, The Energy of Life: The marvelous Vedruss holidays"],
};

/** The welcome at forty days, told in the birth chapter. */
export const WELCOME_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, the mother and child stay together for the first forty days, and the household carries everything else so she can rest and look at her child.",
    "After the forty days the village comes. Each family brings something small, usually a sapling for the child's future orchard, and says a small blessing over the child. The child is given the family name and a personal name, often a word from nature, and the name stays for life.",
  ],
  source: ["Book 8 part 2, Rites of Love: The Vedruss birth"],
};

/* ---------------- welcoming a child, learning on the land, and who I hope to meet ---------------- */

/**
 * Book and chapter lines for the child cards, the solo page and the ruling
 * bodies of plants. They stay free of the books' own name for the ancient
 * people, so a screen can show them; the one chapter that carries that name in
 * its title is cited inside the school panel below.
 */
export const CHILD_SOURCES = {
  thought: "Book 4, Co-Creation: On the raising of children",
  /** the deep teaching chapter, named without "Wedding rites" so a land design can show it */
  conceptionDay: "Book 8 part 2, Rites of Love: the deep teaching",
  welcomePlaces: "Book 4, Co-Creation: On the raising of children",
  /** the birth chapter's own title carries the books' name for the ancient people, so a screen names it this way */
  birthPlace: "Book 8 part 2, Rites of Love (the chapter on the birth)",
  firstWalk: "Book 8 part 1, The New Civilization: I am giving birth to you, my angel",
  watching: "Book 6, The Book of Kin: Who raises our children?",
  school: "Book 8 part 2, Rites of Love (the chapter on the children's school)",
  ownTree: "Book 6, The Book of Kin: Conversation with my son",
  firstCondition: WHY,
  ruling: "Book 4, Co-Creation: A secret science",
};

/** The children's school, and the wise visitors who came for a week or two. For the "learning on the land" card. */
export const SCHOOL_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, the children of the old peoples did not go to school the way most children do today. Their school was the village, the land, the festivals and the wise visitors who came and went.",
    "Each festival needed preparation, and the children made their own songs, dances, costumes and verses for it, sometimes with a grandparent's help. Each visitor had a subject, such as herbs, the stars or songs. They stayed a week or two in a settlement, taught whoever wished to come, and moved on. No child was made to attend.",
  ],
  source: ["Book 8 part 2, Rites of Love: The Vedruss school", CHILD_SOURCES.watching],
};

/**
 * The ruling bodies of plants, as the books list them. Each plant name is one
 * the books name. `match` holds the lower-case words a plan's plant name, Latin
 * name or label may carry to count as that plant, and `not` words that rule a
 * match out (black pepper is not the books' sharp, fiery pepper).
 */
export interface RulingPlant {
  name: string;
  match: string[];
  not?: string[];
}

export interface RulingBody {
  id: "sun" | "moon" | "venus" | "mars" | "mercury";
  name: string;
  /** what the books say its plants carry, in a few words */
  gives: string;
  plants: RulingPlant[];
}

export const RULING_BODIES: RulingBody[] = [
  {
    id: "sun",
    name: "The Sun",
    gives: "warmth and strong life",
    plants: [
      { name: "Sunflower", match: ["sunflower", "helianthus"] },
      { name: "Dandelion", match: ["dandelion", "taraxacum"] },
      { name: "Calendula", match: ["calendula"] },
      { name: "St. John's wort", match: ["st. john's wort", "st john's wort", "hypericum"] },
    ],
  },
  {
    id: "moon",
    name: "The Moon",
    gives: "calm and rest",
    plants: [
      { name: "Lily", match: ["lily", "lilium"], not: ["lily of the valley"] },
      { name: "Lily of the valley", match: ["lily of the valley", "convallaria"] },
      { name: "Watermelon", match: ["watermelon", "citrullus"] },
      { name: "Cucumber", match: ["cucumber", "cucumis sativus"] },
      { name: "Cabbage", match: ["cabbage"] },
    ],
  },
  {
    id: "venus",
    name: "Venus",
    gives: "beauty and harmony",
    plants: [
      { name: "Rose", match: ["rose", "rosa"] },
      { name: "Peony", match: ["peony", "paeonia"] },
      { name: "Hibiscus", match: ["hibiscus", "roselle"] },
    ],
  },
  {
    id: "mars",
    name: "Mars",
    gives: "fire for work",
    plants: [
      { name: "Onion", match: ["onion", "allium cepa"] },
      { name: "Garlic", match: ["garlic", "allium sativum"] },
      { name: "Horseradish", match: ["horseradish", "armoracia"] },
      { name: "Pepper", match: ["pepper", "capsicum", "chili", "chilli"], not: ["black pepper", "piper"] },
      { name: "Cayenne", match: ["cayenne"] },
    ],
  },
  {
    id: "mercury",
    name: "Mercury",
    gives: "quickness",
    plants: [
      { name: "Mint", match: ["mint", "mentha"] },
      { name: "Parsley", match: ["parsley", "petroselinum"] },
      { name: "Dill", match: ["dill", "anethum"] },
      { name: "Basil", match: ["basil", "ocimum"] },
    ],
  },
];

/** The books' teaching of the ruling bodies, for the optional card. Close paraphrase only. */
export const RULING_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, Anastasia says every plant on the Earth belongs to one of the heavenly bodies. She names the plants of the Sun, the Moon, Venus, Mars and Mercury, and says that planting a family's land with care is arranging those bodies around the home.",
    "She says the Sun's plants carry warmth and strong life, the Moon's carry calm and rest, Venus's carry beauty and harmony, Mars's carry fire for work, and Mercury's carry quickness. She calls it a science the ancients knew and says it has been forgotten, not disproved.",
    "This is the books' teaching, told as the books tell it. It is not offered here as science.",
  ],
  source: [CHILD_SOURCES.ruling],
};

/*
 * A settlement of many domains (lane SETTLE): the common clearing, the
 * common house and school, the work party for a neighbor's unfinished land,
 * and the open day. Told as the books tell it. Left out on purpose: what the
 * domains cost and who paid for what, the trade at the open day, and every
 * health claim in the same chapters.
 */
export const SETTLEMENT_PANEL: CanonPanel = {
  paraphrase: [
    "The books tell of family domains, each about a hectare, gathered side by side into settlements. Between them lies a common clearing, where the families of every domain meet on the holidays, with music and dancing in the evening.",
    "In the books' telling of the first settlements, a school and a common house stand among the things the settlement shares.",
    "The books tell the story of Svetlana, who had worked her domain alone for years and could not finish it, and on her family's holiday no one came. Then a friend from her school days arrived with thirty-two others, tools and a camp kitchen, and in two days they raised her house, widened her pond and planted her trees, a great cedar among them.",
    "In the same story, one of the settlers proposes an open day, and the regional officials and the local press are invited to come and see the domains, with a concert and a round table.",
    "The books say love opens out from one's own hectare to the neighbors' hectares and the common clearing, and from there to the whole Earth.",
  ],
  source: [
    "Book 1, Anastasia: My Family Day",
    "Book 1, Anastasia: The story of Svetlana and Ivan",
    "Book 4, Co-Creation: Take back your motherland, the full teaching",
    "Book 5, Who Are We? (the chapter where she shows him the country of the future)",
  ],
};

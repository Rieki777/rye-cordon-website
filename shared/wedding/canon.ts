/*
 * "What the books say": how the books themselves tell each teaching. Close
 * paraphrase, with book, chapter and page. The books are Vladimir Megré's and
 * under copyright, so a panel never carries a long passage. Right now there
 * are no quotes in it.
 *
 * This file is the checked source for everything the app says about the books.
 * Every line was read against the ten books in December 2026, and against the
 * chapters added to Book 1 in 2021. The pages are the printed ones of the
 * English edition. Book 10 has no printed page numbers in the copy that was
 * read, and the added chapters have none at all, so those are named by their
 * part. Before a line here changes, or a new one says "in the books", open the
 * book at its page: summaries and condensed files add things no book tells.
 * What no book tells, though it is often said: a wedding without words, or
 * trees as the vow or the witness of a marriage; a list of conditions for love;
 * a practice of forty days; eight holidays; a shelter raised on the evening of
 * the wedding; words for taking a child into the kin. server/wedding/booksTrue.test.ts keeps those
 * from coming back. What is the app's own idea is simply offered, without the
 * books' name on it.
 *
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
  /** book, chapter and page: "Book 8 part 2, Rites of Love: The wedding rite (page 146)" */
  source: string[];
}

/** Shown at the foot of every panel. */
export const CANON_FOOT = "This is the teaching of the books, shared as they tell it. Read it in full in the books.";

export const BOOKS_CREDIT = "The Ringing Cedars of Russia, by Vladimir Megré";

/* The chapters cited most, each with the pages meant. */
const kinBook = (pages: string) => `Book 6, The Book of Kin: The history of mankind, as told by Anastasia (${pages})`;
/** the first telling of the wedding: a section of chapter 5 */
const union = (pages: string) => kinBook(`A union of two: a wedding, ${pages}`);
/** the second telling, chapter 11 */
const rite = (pages: string) => `Book 8 part 2, Rites of Love: The wedding rite (${pages})`;
/** the morning after the two nights apart, chapter 12 */
const morning = (pages: string) => `Book 8 part 2, Rites of Love: Conception (${pages})`;
const likeness = (pages: string) => `Book 4, Co-Creation: In His image and likeness (${pages})`;
const angel = (pages: string) => `Book 8 part 1, The New Civilization: I am giving birth to you, my angel (${pages})`;
const lifeAndPlants = (pages: string) => `Book 1, Anastasia: A helper and mentor for your child (${pages})`;

/** My Family Day, Svetlana and Ivan, and the plants of the Sun and the Moon stand here, and in none of the earlier editions. */
const ADDED = "Book 1, Anastasia, the chapters added in 2021";
/** a part of Book 10, which has no page numbers in the copy that was read */
const GATHERER = "Book 10, Anasta: The gatherer of one's family line";

export const PANELS: Record<AddonId, CanonPanel> = {
  "first-night": {
    paraphrase: [
      "In the books, the two part on the evening of the planting. Each goes home with their own family, and for two nights and the day between they do not see each other.",
      "While they rest, the best craftsmen of two villages set up a little log house on the newly planted land. The women bring the best of their harvest, and the two mothers make the bed. By the second night everyone has gone.",
      "At dawn the two meet on the land they designed and walk into that house together, with food on the table and dried flowers on the bed.",
      "The books have a simple shelter too, and it comes earlier: the two make it for themselves out of branches while they are still designing the land, and often stay there overnight.",
    ],
    source: [union("pages 104 and 115 to 120"), rite("pages 137 and 144")],
  },
  remembrance: {
    paraphrase: [
      "In the books, people are laid to rest on their own land, with no headstone. The small mound grows level with the years. What they planted and made is the memorial, and grass, flowers and trees come up there by themselves.",
      "There is no mourning on the day of remembrance, at the beginning of June. In the morning the whole family comes together on its oldest land. The eldest leads the children from tree to tree and tells who planted each one, the others add what they remember, and all of them end at the family tree.",
      "Elsewhere the books say that children who care for what their parents planted stay in touch with their parents' thoughts, and that the land takes care of them in turn.",
      "In Book 10, Anastasia tells how one person can gather a whole family line. They plant a small grove of trees that live long, such as oaks and cedars. With each tree they call to mind someone who has gone, by name, with a kind word. Those who have gone feel it, she says, when they are thought of.",
    ],
    source: [
      "Book 7, The Energy of Life: The marvelous Vedruss holidays (pages 178 to 180)",
      "Book 4, Co-Creation: But who is to blame? (pages 203 to 205)",
      "Book 6, The Book of Kin: An invitation to the future (pages 82 to 83)",
      GATHERER,
    ],
  },
  "slow-beginning": {
    paraphrase: [
      "In the books, a couple spends the time before the wedding on finding a place and designing it. They sleep there under the stars or in a hut of branches, and they wait with their closeness. All their thought is with the land and the life they are making.",
      "They work at it for months, sometimes for a year or two. When the design is complete in their thoughts, they go from house to house in both villages and invite everyone.",
      "Anastasia says the Vedruss, the books' name for the ancient people, kept kisses and embraces for after the wedding, so that they would never become a routine, and because they wished to make a home for their children first.",
    ],
    source: [union("pages 104 to 106"), rite("pages 136 to 138")],
  },
  conception: {
    paraphrase: [
      "In the books, the two meet at dawn after the two nights apart and go into the house made ready for them. One asks what the other is thinking about, and the answer is the child they hope for.",
      "Each of them sees their own child in the other. Their bodies, Anastasia says, only follow what both of them long for, which is to create together.",
      "The child's soul, the books say, comes to the Earth barefoot, running among the stars. Afterward one of them lays a flaxen ribbon on the windowsill, on the line between light and shade, to mark the moment, and two trees are planted so that it is never forgotten.",
      "Elsewhere Anastasia says that a child begins in the parents' thought, then in their love, in the place they have made, and that the same place is the best one to be born in.",
    ],
    source: [morning("pages 148 to 154"), likeness("pages 199 to 201")],
  },
  "forty-days": {
    paraphrase: [
      "In the books, Anastasia tells of a rite for two people who wish to set down what came before them. The man makes a bed for them both in the open air, on the land where they live. They sleep there for three nights under the stars, and they do not come together in that time.",
      "Each evening he washes them both with spring water. On the first night they forgive each other for everything that is past, and begin to picture the child they hope for.",
      "When the three nights are over, he sets a garland on her head. At the wedding it is she who crowns him, and Anastasia names that difference herself.",
      "She adds that two people who looked for their land together and have begun to live on it may hardly need this rite. The search itself, and the first days of work there, can do the same.",
      "The books also have the two of them fast for the three days. That is part of the telling and no advice: whether to fast is for each body and its doctor to say.",
      "This is the rite in short. What else the books say about it is left to the books.",
    ],
    source: ["Book 8 part 2, Rites of Love (chapter 13, pages 155 to 158)"],
  },
  "no-divorce": {
    paraphrase: [
      "In the books, no parent, no official and no priest marries the two. She sets the crown on his head herself, before everyone, and Anastasia says that in this way nobody stands between the two of them and God.",
      "The witnesses are the people who came, the relatives of the whole area. What stays when the day is over is a house built with joy, a garden planted by family, friends and neighbors, and a living Space of Love.",
      "The books also tell why the love lasted. Three loves had grown into one: for the land the two had made, for their child, and for each other. One love alone cannot live forever, the books say, and three together can.",
      "Love tries to stay with everyone, Anastasia says, and our way of living frightens it away: a home of lifeless stone, separate work, separate friends, and no shared picture of what is to come.",
      "Megré writes of the old family communities, where divorce was unknown, and the books show this couple again with gray hair, happier every year. It is a telling, and never a verdict on anyone.",
    ],
    source: [
      rite("pages 145 to 147"),
      union("page 121"),
      "Book 4, Co-Creation: The energy of Love (pages 195 to 197)",
      "Book 8 part 2, Rites of Love: Into the depths of history (page 65)",
      "Book 8 part 2, Rites of Love: Not Radomir's last battle (page 189)",
    ],
  },
  "two-nights": {
    paraphrase: [
      "In the books, after the wedding day, the couple do not go straight to their new home. Each returns to a family home for two nights. They wash, they sleep deeply, and they think of each other from a small distance while the excitement settles.",
      "Before the second night is over he wakes. Without a word he puts on his garland, washes in the stream by the light of the moon, and puts on the shirt his mother embroidered. Then he walks to the land and stands alone where everyone had celebrated.",
      "With the first ray of the sun she comes running to him. They go into the house made ready for them, where a table is laid and dried flowers scent the bed.",
      "Anastasia gives the reason. After a day so full, the two should rest before their first meeting as a married couple.",
    ],
    source: [morning("pages 148 to 149"), union("pages 115 to 120")],
  },
  "child-tree": {
    paraphrase: [
      "In the books, parents plant for their child. One telling has a cedar, planted before the child comes, for the grown child to rest under one day. In another, a young woman wants to tell her son that he and his fruit trees were small together and grew up together.",
      "Soon after a conception, two trees are planted where the wedding stood, the second in the shadow of the first, to mark the day and the hour. The grown child comes back once a year to sleep there.",
      "The birth itself is at home, in a wooden tub of warm spring water, turned to the rising sun. Only the father is in the room with the mother. Both families wait at the edge of the land by a fire he has lit, and the midwife waits with them in case she is needed.",
      "All the while the mother speaks to her child. The father lifts the child from the water and lays it on her. When the families see smoke rise from the chimney, they know. They wish one another joy, share the food they have brought, and go home.",
    ],
    source: [likeness("page 200"), angel("page 131"), morning("pages 153 to 154"), "Book 8 part 2, Rites of Love: The Vedruss birth (pages 182 to 185)"],
  },
  kin: {
    paraphrase: [
      "The books tell of a rite for a mother with a child and the man who joins them. She prepares the child long before, sometimes for years. While the child does not wish for it, Anastasia says, it is better that no one new comes into the home.",
      "It is held at night under the stars, on the land that will be their home, beside a fire or three candles. The man wishes the family a happy life there, with a house and an orchard. Then he asks the child to agree that he marry the mother for always, and to become his own child. The child answers. The mother thanks the child, and gives her own yes.",
      "The words may differ each time, because it is the thought that counts. All three drink from one wide cup, wet their hands and hair, and lie down in the grass with their heads together. Holding hands, they look up and ask the planets for a happy life, and for love to come and live there.",
      "The boy is then the man's very own son, Anastasia says, and the man is the boy's very own father.",
    ],
    source: ["Book 8 part 2, Rites of Love: A nuptial rite for women with children (pages 220 to 226)"],
  },
};

/**
 * The spoken part of the rite, as the books tell it. Close paraphrase only,
 * with no quotes. It stands apart from PANELS because it belongs to the
 * stage "Our words", not to one of the add-ons.
 */
export const WORDS_PANEL: CanonPanel = {
  paraphrase: [
    "In the books nearly everything on this day is said out loud. At dawn the people of two villages stand around the edge of the land, with saplings and seeds in their hands. From a small mound in the middle the young man tells the whole land, plant by plant, and whoever brings a plant walks to its place when it is named. Then he leads the young woman up and tells everyone that she is the one who inspired it.",
    "Her mother asks whether she sees what this land will become, and whether she likes all of it. She says yes, and adds an evergreen, a birch and flowers of her own. Asked who on the whole Earth shall wear the crown here, she sets a garland of sweet grasses on his head. Then his father asks who he is, what he will do with the crown, and where he will find the strength. He answers that he finds it in love, and that he sees that love in her.",
    "He thanks everyone, and only now do they plant, all at once. On the mound the two say a last word to each other about what they will create together. There are songs and round dances, and toward evening each goes home with their own family, for two nights and a day.",
    "Anastasia says that nobody stands between the two and God. She crowns him herself, and by doing so takes the care for their family on herself. The witnesses are all their relatives, from near and far, and what they put their hands to is alive.",
  ],
  source: [union("pages 107 to 115"), rite("pages 139 to 147")],
};

/* ---------------- the year, the days and the kin ---------------- */

/**
 * Book, chapter and page for the practices on the living map. Each is shown
 * under its card, so a reader can go to the books. A chapter whose own title
 * names the ancient people, or a wedding (a land design never says the word),
 * goes by its number or by what it is about. Book 2's title carries the name
 * of a country the app leaves to the credit line, so it is simply "Book 2".
 */
export const SOURCES = {
  silence: "Book 2: Dachnik Day and an All-Earth holiday (page 68)",
  silenceAlso: "Book 2: The answer (page 58)",
  beloved: morning("page 150"),
  belovedAlso: "Book 4, Co-Creation (chapter 10, pages 55 to 57)",
  domain: "Book 4, Co-Creation: Even today everyone can build a home (page 179), and In His image and likeness (page 200)",
  domainAlso: "Book 5, Who Are We?: Making it come true (page 118)",
  tending: "Book 4, Co-Creation: A fence (pages 186 to 191)",
  tendingAlso: "Book 1, Anastasia: Advice from Anastasia (page 65)",
  ripe: "Book 7, The Energy of Life: Divine nutrition (pages 74 to 76), and chapter 14 (page 85)",
  dawn: "Book 1, Anastasia: Anastasia's morning (page 32)",
  dawnAlso: "Book 4, Co-Creation: Three prayers (pages 63 to 64)",
  sleep: "Book 10, Anasta: The Beginning",
  sleepAlso: "Book 1, Anastasia: Sleeping under one's star (pages 75 to 76)",
  /** the day itself, and the peoples who honor seven generations */
  familyDay: ADDED,
  kin: ADDED,
  kinAlso: GATHERER,
  forWhom: "Book 2: The anomaly (pages 171 to 172)",
  forWhomAlso: angel("page 131"),
  /** a family at its family tree */
  names: "Book 7, The Energy of Life (the chapter on the holidays, page 180)",
  childCedar: likeness("page 200"),
  childCedarAlso: angel("page 131"),
  games: "Book 8 part 2, Rites of Love (chapter 10, pages 129 to 131)",
  /** lane GROVE: speaking of those who have gone, and trees planted in their memory */
  speaking: GATHERER,
  speakingAlso: "Book 4, Co-Creation: The old man at the dolmen (page 210)",
  restingPlace: "Book 7, The Energy of Life (the chapter on the holidays, page 179)",
  restingTree: GATHERER,
};

/** The holidays the books do tell of. The wheel of eight days is the app's own, and YEAR_COPY says so. */
export const HOLIDAYS_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, Anastasia says the Vedruss had many rituals, holidays and carnivals, and that each one was a school and an examination for everyone who took part. The books give no count of them and no calendar. They name three that live on in a changed form: New Year's, Shrovetide and Trinity Sunday.",
    "As spring came near each year, the whole settlement gathered in its common hall, and the children showed what they had learned and made. One sang, one danced, and a child of six might speak like a philosopher.",
    "At the beginning of June came the day of remembrance. The family gathered in the morning on its oldest land, and the eldest led the youngest from tree to tree and told who had planted each one. The others joined in with funny stories, and all of them ended at the family tree. Nobody mourned.",
    "On certain days, girls who had not yet found love danced around a fire on the river bank and set small rafts afloat, with fruit from their own trees, a drink they had made and a little light. Far downstream a young man might swim out to one, bring it to shore, and set off to find the tree the fruit came from.",
    "In summer almost the whole settlement went out to the haymaking dressed in its best, as much for the company as for the hay. In winter the children went to all their neighbors and sang songs whose words, tunes and dances they had made themselves.",
    "Once a week three or four settlements met around a fire, to sing and to talk. And for the present day Megré thinks of a holiday of the whole Earth. Anastasia is delighted, names the twenty-third of July for it, and tells how it will be: people greet the dawn on their land, and the family from near and far shares one table.",
  ],
  source: [
    "Book 7, The Energy of Life: The marvelous Vedruss holidays (pages 178 to 180)",
    kinBook("pages 103, 129 and 133 to 135"),
    "Book 8 part 2, Rites of Love: The Creator's greatest gift (pages 101, 102 and 120)",
    "Book 8 part 2, Rites of Love (chapter 10, page 129)",
    "Book 2: Dachnik Day and an All-Earth holiday (pages 65 to 69)",
  ],
};

/** What the books tell of the day a child is born, shown beside the app's own welcome at forty days. */
export const WELCOME_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, the two families wait at the edge of the land while a child is born. When they see the smoke rise from the chimney, they know. They wish one another joy, share the food they have brought, and go home, so that the parents and the child are left in peace.",
    "The books say that a birth was also a great celebration with a rite of its own, and they do not tell how it was held.",
  ],
  source: ["Book 8 part 2, Rites of Love: The Vedruss birth (pages 183 to 185)", kinBook("page 121")],
};

/** Where the line beside each of the seven questions stands (copy.CONDITIONS, by its id). */
export const QUESTION_SOURCES: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, string> = {
  1: "Book 8 part 2, Rites of Love: Soulmate gatherings (pages 213 to 214)",
  2: union("page 104"),
  3: union("pages 105 to 108"),
  4: "Book 10, Anasta: Why does love go away?",
  5: "Book 4, Co-Creation: The energy of Love (pages 196 to 197)",
  6: likeness("pages 199 to 200"),
  7: morning("page 150"),
};

/* ---------------- welcoming a child, learning on the land, and who I hope to meet ---------------- */

/**
 * Book, chapter and page for the child cards, the solo page and the card of
 * the plants and the sky. They stay free of the books' own name for the
 * ancient people, so a screen can show them.
 */
export const CHILD_SOURCES = {
  thought: likeness("pages 199 to 200"),
  conceptionDay: morning("page 153"),
  welcomePlaces: angel("page 134"),
  /** the cradle under the apple tree, in a parable */
  welcomeCradle: "Book 6, The Book of Kin (chapter 7, page 178)",
  /** the birth chapter's own title carries the books' name for the ancient people, so a screen names it this way */
  birthPlace: "Book 8 part 2, Rites of Love (the chapter on the birth, pages 182 to 185)",
  /** a very small child shown the land from above */
  firstLook: kinBook("page 126"),
  helping: lifeAndPlants("pages 79 to 81"),
  school: "Book 8 part 2, Rites of Love: The Creator's greatest gift (pages 119 to 128)",
  /** looking for the right person */
  search: "Book 8 part 2, Rites of Love: Why does love come and go? (page 18)",
  searchDream: "Book 8 part 2, Rites of Love: Soulmate gatherings (pages 212 to 214)",
  searchRafts: kinBook("pages 133 to 135"),
  /** the plants and the sky: chapter 22 is cited by its number, because a land design reads this too */
  sky: "Book 8 part 2, Rites of Love (chapter 22, page 224)",
  skyStory: ADDED,
};

/** The children's school, and the wise visitors who came for a week or two. For the "learning on the land" card. */
export const SCHOOL_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, the children of the old peoples did not go to school the way most children do today. Their school was the village, the land, the festivals and the wise visitors who came and went.",
    "Each festival needed preparation, and the children made their own verses, songs and dances for it, sometimes with a grandparent's help. Each visitor had a subject, such as herbs, the stars or songs. They stayed a week or two in a settlement, taught whoever wished to come, and moved on. No child was made to attend.",
  ],
  source: ["Book 8 part 2, Rites of Love: The Creator's greatest gift (Love, too, was teaching in the Vedruss school, pages 119 to 128)", kinBook("pages 125 to 129")],
};

/**
 * What the books say about plants and the sky, for the optional card. The tags
 * on the plants follow the story of 2021 where it names a plant, and an old
 * herbal for the others (ruling.ts). Close paraphrase only.
 */
export const RULING_PANEL: CanonPanel = {
  paraphrase: [
    "In the books, Anastasia says that the planets far away in the sky are closely bound to the grass, the flowers and everything else that lives on the Earth. Two people who plan their land think of where the planets stand, too.",
    "A story added to Book 1 in 2021 goes further. A boy reads from a computer that every plant has a planet of its own, and that Venus leads them all. His list gives the sunflower, the dandelion and the peony to the Sun, and the lily, the watermelon and the cabbage to the Moon. He adds that science does not confirm it.",
    "The tags in this app follow that story where it names a plant. For the others they follow an English herbal of 1653. The two do not always agree: the herbal gives the dandelion to Jupiter, and the apple to Venus.",
  ],
  source: [CHILD_SOURCES.sky, kinBook("page 105"), ADDED],
};

/*
 * A settlement of many domains (lane SETTLE): the clearing, the common hall
 * and the school, the friends who come to finish a neighbor's land, and the
 * open day. Told as the books tell it. Left out on purpose: what the domains
 * cost and who paid for what, the trade at the open day, the rumors and the
 * politics around it, and every health claim in the same chapters.
 */
export const SETTLEMENT_PANEL: CanonPanel = {
  paraphrase: [
    "The books tell of family domains of a hectare or more, gathered into settlements, with paths between them and a school in the middle. On the evening of a holiday the neighbors come together in a clearing, to talk, to hear music and to dance.",
    "Among the things the first settlements share, the books name a school, a club, a clinic, a store and roads. Of the old days they tell of a common hall, where everyone gathered in winter and before spring to listen and to learn.",
    "The books tell the story of Svetlana, who had worked her hectare alone for almost ten years. Every summer the neighbors' families came for the day of the kin, and nobody came to her. Then a boy from her old class, whom she had asked for a little help, arrived with thirty-two others, tools and a camp kitchen. In two days they raised her house, widened her pond and planted her trees, a cedar from the taiga among them.",
    "In the same story, one of the settlers speaks of an open day: the officials of the region and the local press are asked to come and walk through the domains, with a round table and a concert.",
    "The books say that as such domains multiply, the whole Earth becomes one flowering garden.",
  ],
  source: [
    ADDED,
    "Book 4, Co-Creation: School, or the lessons of the gods (page 212)",
    "Book 5, Who Are We? (chapter 7, pages 38 to 46)",
    kinBook("pages 118, 128 and 129"),
  ],
};

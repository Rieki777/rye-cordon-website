/*
 * Ruling bodies as a tag on a plant: the words, the plants given to each body,
 * and the one pure function that says, for a design, which of its plants have a
 * tag and which side of the house each stands on. The data is `ruling` on the
 * plants in plants.ts, and it has two sources. First the books: a story added
 * to Book 1 in 2021 names plants of the Sun and the Moon. For the plants that
 * story does not name, Nicholas Culpeper's Complete Herbal of 1653. Every tag
 * says which of the two it comes from. What the books say about plants and the
 * sky as a whole is RULING_PANEL in canon.ts.
 * Nothing here says what a plant does for a body or a mind.
 */

import { COMPASS, ROLE_KIND, type Compass, type Item } from "./types";
import { plantById, RULING_SOURCE, RULING_STORY, type RulingFrom, type RulingId } from "./plants";

export const RULING_ORDER: RulingId[] = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"];

/** A plant of the story or the herbal, and the words by which a plan's own plant (one that is not in our library) counts as it. */
export interface RulingPlant {
  name: string;
  /** lower-case words a plant's name or label may carry */
  match: string[];
  /** words that rule a match out: sweet pepper is no peppermint, and a lily of the valley is no white lily */
  not?: string[];
}

export interface RulingBody {
  id: RulingId;
  name: string;
  /** some of its plants, as its card lists them: the story's first, then the herbal's */
  plants: RulingPlant[];
}

/** Some of the plants given to each body: the ones a land here is likely to hold, and a few our library does not. */
export const RULING_BODIES: RulingBody[] = [
  {
    id: "sun",
    name: "The Sun",
    plants: [
      { name: "Sunflower", match: ["sunflower", "helianthus annuus"] },
      { name: "Dandelion", match: ["dandelion", "taraxacum"] },
      { name: "Calendula", match: ["calendula"] },
      { name: "St. John's wort", match: ["st. john's wort", "st john's wort", "hypericum"] },
      { name: "Peony", match: ["peony", "peonies", "paeonia"] },
      { name: "Mint", match: ["mint", "spearmint"], not: ["catmint", "mountain mint"] },
      { name: "Angelica", match: ["angelica"] },
      { name: "Walnut", match: ["walnut", "juglans regia"], not: ["black walnut"] },
      { name: "Orange", match: ["orange", "citrus sinensis"], not: ["osage orange", "mock orange", "bitter orange"] },
      { name: "Pine", match: ["pine", "stone pine", "pinus"], not: ["pinus sibirica", "siberian pine", "ground pine", "norfolk pine", "screw pine"] },
      { name: "Juniper", match: ["juniper", "juniperus"] },
      { name: "Rosemary", match: ["rosemary"] },
      { name: "Lovage", match: ["lovage"] },
      { name: "Bay", match: ["bay laurel", "bay tree", "laurus nobilis"] },
      { name: "Grape vine", match: ["grape", "grapevine", "vitis vinifera"], not: ["grapefruit", "oregon grape", "sea grape", "grape hyacinth"] },
      { name: "Ash", match: ["ash tree", "fraxinus excelsior"] },
    ],
  },
  {
    id: "moon",
    name: "The Moon",
    plants: [
      { name: "White lily", match: ["white lily", "madonna lily", "lilium candidum"] },
      { name: "Lily of the valley", match: ["lily of the valley", "convallaria"] },
      { name: "Violet", match: ["violet", "viola odorata"], not: ["african violet", "dog's tooth violet"] },
      { name: "Lotus", match: ["lotus", "nelumbo"] },
      { name: "Watermelon", match: ["watermelon", "citrullus"] },
      { name: "Melon", match: ["melon", "cucumis melo"], not: ["bitter melon", "winter melon"] },
      { name: "Cabbage", match: ["cabbage"], not: ["skunk cabbage", "cabbage palm", "cabbage tree"] },
      { name: "Purslane", match: ["purslane"] },
      { name: "Apple", match: ["apple", "malus domestica"], not: ["pineapple", "custard apple", "sugar apple", "love apple", "may apple", "rose apple", "star apple", "balsam apple"] },
      { name: "Sea buckthorn", match: ["sea buckthorn", "hippophae"] },
      { name: "Water lily", match: ["water lily", "waterlily", "nymphaea"] },
      { name: "Cucumber", match: ["cucumber", "cucumis sativus"] },
      { name: "Lettuce", match: ["lettuce", "lactuca sativa"], not: ["miner's lettuce", "sea lettuce", "water lettuce"] },
      { name: "Watercress", match: ["watercress"] },
      { name: "Willow", match: ["willow", "salix"], not: ["willowherb", "willow herb", "desert willow"] },
    ],
  },
  {
    id: "mercury",
    name: "Mercury",
    plants: [
      { name: "Parsley", match: ["parsley", "petroselinum"] },
      { name: "Dill", match: ["dill", "anethum"] },
      { name: "Lavender", match: ["lavender", "lavandula"], not: ["sea lavender"] },
      { name: "Oregano", match: ["oregano", "origanum vulgare"] },
      { name: "Sweet marjoram", match: ["marjoram", "origanum majorana"] },
      { name: "Fennel", match: ["fennel", "foeniculum"] },
      { name: "Hazel", match: ["hazel", "hazelnut", "corylus avellana"], not: ["witch hazel"] },
      { name: "Mulberry", match: ["mulberry", "morus nigra"] },
      { name: "Honeysuckle", match: ["honeysuckle", "woodbine"] },
    ],
  },
  {
    id: "venus",
    name: "Venus",
    plants: [
      { name: "Damask rose", match: ["damask rose", "rosa damascena"] },
      { name: "Pear", match: ["pear", "pyrus communis"], not: ["prickly pear"] },
      { name: "Cherry", match: ["cherry", "prunus avium", "prunus cerasus"], not: ["cornelian cherry", "winter cherry", "barbados cherry", "bird cherry", "ground cherry", "cherry laurel", "cherry plum", "cherry tomato"] },
      { name: "Peach", match: ["peach", "prunus persica"] },
      { name: "Strawberry", match: ["strawberry", "fragaria"], not: ["strawberry tree"] },
      { name: "Yarrow", match: ["yarrow", "achillea millefolium"] },
      { name: "Birch", match: ["birch", "betula pendula"] },
      { name: "Elder", match: ["elder", "elderberry", "sambucus nigra"], not: ["box elder", "ground elder"] },
      { name: "Blackberry", match: ["blackberry", "bramble"] },
    ],
  },
  {
    id: "mars",
    name: "Mars",
    plants: [
      { name: "Garlic", match: ["garlic", "allium sativum"], not: ["garlic chives", "garlic mustard"] },
      { name: "Onion", match: ["onion", "allium cepa"], not: ["bunching onion"] },
      { name: "Chives", match: ["chives", "allium schoenoprasum"], not: ["garlic chives"] },
      { name: "Radish", match: ["radish", "horseradish", "armoracia"] },
      { name: "Sweet basil", match: ["sweet basil", "ocimum basilicum"] },
      { name: "Hawthorn", match: ["hawthorn", "crataegus"] },
      { name: "Barberry", match: ["barberry", "berberis vulgaris"] },
      { name: "Nettle", match: ["nettle", "urtica"], not: ["dead nettle"] },
      { name: "Hops", match: ["hops", "humulus lupulus"] },
    ],
  },
  {
    id: "jupiter",
    name: "Jupiter",
    plants: [
      { name: "Oak", match: ["english oak", "quercus robur"] },
      { name: "Sweet chestnut", match: ["sweet chestnut", "castanea sativa"] },
      { name: "Fig", match: ["fig", "ficus carica"] },
      { name: "Sage", match: ["sage", "salvia officinalis"], not: ["wood sage", "russian sage", "white sage", "jerusalem sage"] },
      { name: "Lemon balm", match: ["lemon balm", "melissa officinalis"] },
      { name: "Borage", match: ["borage"] },
      { name: "Chicory", match: ["chicory"] },
      { name: "Asparagus", match: ["asparagus"] },
      { name: "Hyssop", match: ["hyssop", "hyssopus"], not: ["anise hyssop"] },
    ],
  },
  {
    id: "saturn",
    name: "Saturn",
    plants: [
      { name: "Comfrey", match: ["comfrey", "symphytum"] },
      { name: "Elm", match: ["elm", "ulmus"], not: ["siberian elm"] },
      { name: "Beet", match: ["beet", "beetroot"] },
      { name: "Barley", match: ["barley", "hordeum vulgare"] },
      { name: "Cornflower", match: ["cornflower", "centaurea cyanus"] },
      { name: "Heartsease", match: ["heartsease", "heart's ease", "viola tricolor"] },
      { name: "Quince", match: ["quince", "cydonia"], not: ["flowering quince"] },
      { name: "Medlar", match: ["medlar", "mespilus"] },
      { name: "Holly", match: ["holly", "ilex aquifolium"], not: ["sea holly"] },
      { name: "Ivy", match: ["ivy", "hedera helix"], not: ["ground ivy", "poison ivy", "boston ivy"] },
    ],
  },
];

/** "Sun", "Moon", "Venus": the short name on a chip. */
export const RULING_SHORT: Record<RulingId, string> = { sun: "Sun", moon: "Moon", mercury: "Mercury", venus: "Venus", mars: "Mars", jupiter: "Jupiter", saturn: "Saturn" };

/** "the Sun", "the Moon", "Venus": the name in a sentence. */
export const rulingName = (id: RulingId): string => (id === "sun" || id === "moon" ? `the ${RULING_SHORT[id]}` : RULING_SHORT[id]);

/** The accessible name of a plant's tag, with whose word it is: "Ruled by the Sun, a story in Book 1 says", "Ruled by Venus, an old English herbal says". */
export const rulingLabel = (id: RulingId, from: RulingFrom = "herbal"): string => `Ruled by ${rulingName(id)}, ${from === "story" ? "a story in Book 1" : "an old English herbal"} says`;
/** The name of a group of them: "Plants of the Moon". */
export const rulingGroup = (id: RulingId): string => `Plants of ${rulingName(id)}`;

export const RULING_TAG = {
  /** the View controls choice */
  toggle: "Ruling bodies of the plants",
  toggleHint: "A small tag on each plant that is given to the Sun, the Moon or a planet: by a story added to Book 1 in 2021, or else by Nicholas Culpeper's herbal of 1653. An old belief, shown for its beauty.",
  /** the filter in the palette and the library */
  filter: "By ruling body",
  filterHint: "A story added to Book 1 in 2021 names plants of the Sun and the Moon. For the others this follows an old English herbal, Nicholas Culpeper's of 1653. Choose one to see only its plants.",
  none: "Neither the story nor the old herbal gives any of these plants to that body.",
  source: [RULING_STORY, RULING_SOURCE],
};

export const AROUND = {
  title: "The sky around the home",
  /** under the fold's head, while it is closed */
  line: "Your plants of the Sun, the Moon and the planets",
  lead: "People once gave every plant to the Sun, the Moon or a planet. A story added to Book 1 in 2021 names some for the Sun and the Moon, and an English herbal of 1653 names one for most of its herbs and trees. Here are the ones in this design. Neither gives them a side of the home, so put them where they grow best.",
  none: "None of the plants in this design is one that the story or the old herbal names yet. Nothing needs to be.",
  noHouse: "Place the house on the map, and this will tell which side of it each of these plants stands on.",
  sideHead: "Where each of them stands in your design, from the house:",
  beside: "beside the house",
  source: [RULING_STORY, RULING_SOURCE],
};

const SIDE_WORD: Record<Compass, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** The compass word for where a point lies from another, on a map whose top is `upIs`. Null when they are almost one place. */
export function sideOf(from: { x: number; y: number }, to: { x: number; y: number }, upIs: Compass, near = 3): string | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) < near) return null;
  const steps = Math.round(Math.atan2(dx, -dy) / (Math.PI / 4));
  const up = COMPASS.indexOf(upIs);
  return SIDE_WORD[COMPASS[(((steps + up) % 8) + 8) % 8]];
}

export interface AroundEntry {
  name: string;
  qty: number;
  /** "northeast", or "beside the house"; absent when the design has no house */
  side?: string;
}
export interface AroundGroup {
  id: RulingId;
  entries: AroundEntry[];
}

/** The plants of a design that carry a ruling tag, grouped by body, with the side of the house each stands on. */
export function aroundTheHome(items: Item[], upIs: Compass): { groups: AroundGroup[]; house: boolean } {
  const house = items.find((i) => i.role === "house");
  const groups: AroundGroup[] = [];
  for (const id of RULING_ORDER) {
    const entries: AroundEntry[] = [];
    for (const it of items) {
      if (ROLE_KIND[it.role] !== "plant") continue;
      const p = plantById(it.plantId);
      if (p?.ruling !== id) continue;
      // by its kind: a whole land has dozens of labels ("the birches along the north fence, west end"), and the side says where
      const name = p.name;
      const side = house && house.at ? (it.at ? (sideOf(house.at, it.at, upIs) ?? AROUND.beside) : undefined) : undefined;
      const same = entries.find((e) => e.name === name && e.side === side);
      if (same) same.qty += it.qty;
      else entries.push({ name, qty: it.qty, side });
    }
    if (entries.length) groups.push({ id, entries });
  }
  return { groups, house: !!house };
}

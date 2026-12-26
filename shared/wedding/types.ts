/*
 * The Vedic Civilization Wedding Rite: the shapes every part of the build shares.
 * This file is the contract. Server, rules, map and screens all build against it.
 * Distances are meters. A point is measured from the land's top left corner:
 * x runs right, y runs down. `land.upIs` says which compass direction is up.
 */

export type Word = "God" | "Goddess";
export type Seat = "a" | "b";
export type Role = "partner" | "elder" | "household" | "guest";
export type When = "day" | "later";
export type Compass = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";
export type Climate = "cold" | "temperate" | "mediterranean" | "subtropical" | "tropical" | "arid";
export type LandMode = "have" | "borrowed" | "looking" | "dream";
export type Season = "spring" | "summer" | "autumn" | "winter";
export type Years = 0 | 5 | 20 | 50 | 150;
export type PlantSize = "bare-root" | "potted" | "seed" | "cutting";

export const SEATS: Seat[] = ["a", "b"];
export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
export const YEARS: Years[] = [0, 5, 20, 50, 150];
export const COMPASS: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export interface Point {
  x: number;
  y: number;
}

/* ---------------- the plan ---------------- */

/** What an item is on the land or in the circle. */
export type ItemRole =
  // plants
  | "family-tree"
  | "great-tree"
  | "fence-tree"
  | "fence-shrub"
  | "orchard"
  | "berry"
  | "groundcover"
  | "child-tree"
  | "companion"
  /** a food forest plant placed by its layer: `item.layer` says which, the label says what */
  | "layer-plant"
  // places on the land
  | "pond"
  | "house"
  | "garden"
  | "mound"
  | "gazebo"
  | "sleep-shelter"
  | "bath"
  | "hives"
  | "hens"
  | "goats"
  // water, waste, soil and shelter: what a land design needs beyond plants
  | "well"
  | "tank"
  | "greywater"
  | "blackwater"
  | "compost"
  | "habitat"
  | "building"
  /** a named area: kitchen garden, pasture, wild corner. Uses `area`. */
  | "zone"
  /**
   * A healing whole, in Rye's words: native trees planted very close together (the Miyawaki way) around a pit at
   * the middle that holds the household's own humanure and compost, so its own microbiology is in the soil. Placed
   * as a shape of its own (`outline`).
   */
  | "healing"
  // lines drawn point by point. They use `path`.
  | "creek"
  | "swale"
  | "path"
  // gifts that are not a spot on the land (they may still have a place)
  | "work"
  | "material"
  | "tool"
  | "animal"
  | "feast"
  | "music"
  | "craft";

export type ItemKind = "plant" | "place" | "gift";

export const ROLE_KIND: Record<ItemRole, ItemKind> = {
  "family-tree": "plant",
  "great-tree": "plant",
  "fence-tree": "plant",
  "fence-shrub": "plant",
  orchard: "plant",
  berry: "plant",
  groundcover: "plant",
  "child-tree": "plant",
  companion: "plant",
  "layer-plant": "plant",
  well: "place",
  tank: "place",
  greywater: "place",
  blackwater: "place",
  compost: "place",
  habitat: "place",
  building: "place",
  zone: "place",
  healing: "place",
  creek: "place",
  swale: "place",
  path: "place",
  pond: "place",
  house: "place",
  garden: "place",
  mound: "place",
  gazebo: "place",
  "sleep-shelter": "place",
  bath: "place",
  hives: "place",
  hens: "place",
  goats: "place",
  work: "gift",
  material: "gift",
  tool: "gift",
  animal: "gift",
  feast: "gift",
  music: "gift",
  craft: "gift",
};

/**
 * How a garden grows. We lean toward food that grows like a forest, a meadow
 * or a savanna, so a new garden is a mixed polyculture unless its people say
 * otherwise.
 *  - "polyculture": thirty or forty annuals and perennials blended as one guild, no rows
 *  - "young-forest": annuals grown between young trees in the first years, while the sun still reaches the ground
 *  - "rows": annuals in straight lines
 */
export type GardenStyle = "polyculture" | "young-forest" | "rows";
export const GARDEN_STYLES: GardenStyle[] = ["polyculture", "young-forest", "rows"];
export const DEFAULT_GARDEN_STYLE: GardenStyle = "polyculture";
/** The style a garden item is drawn and listed in. */
export const gardenStyle = (item: { role: ItemRole; style?: GardenStyle }): GardenStyle | undefined =>
  item.role === "garden" ? (item.style ?? DEFAULT_GARDEN_STYLE) : undefined;

/**
 * The looks a house or building can have. We lean toward homes that seem grown
 * from the land: ceramic domes, earth-sheltered houses, cob and bamboo. The
 * familiar pitched-roof house is here too, for people whose home is one.
 */
export type BuildingLook = "ceramic-dome" | "earthship" | "cob-round" | "bamboo" | "dome-cluster" | "timber" | "pitched";
export const BUILDING_LOOKS: BuildingLook[] = ["ceramic-dome", "earthship", "cob-round", "bamboo", "dome-cluster", "timber", "pitched"];
export const DEFAULT_BUILDING_LOOK: BuildingLook = "ceramic-dome";
export const buildingLook = (item: { role: ItemRole; look?: BuildingLook }): BuildingLook | undefined =>
  item.role === "house" || item.role === "building" ? (item.look ?? DEFAULT_BUILDING_LOOK) : undefined;

/** Where a plant is on its way to the land. The books tell of seedlings raised in pots at home before the land exists. */
export type Growing = "seed" | "pot" | "ready" | "ground";

/** Roles drawn as a line through `item.path`. */
export const LINE_ROLES: ItemRole[] = ["creek", "swale", "path"];
export const isLine = (role: ItemRole) => LINE_ROLES.includes(role);

/** The nine layers of a food forest, from the tallest crown down to the water's edge. */
export type Layer = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface LayerInfo {
  id: Layer;
  key: string;
  name: string;
  /** a few plants of this layer, to show what belongs here */
  hint: string;
  /** crown and height of a typical plant of this layer, used when nothing more exact is known */
  crownM: number;
  heightM: number;
}

export const LAYERS: LayerInfo[] = [
  { id: 1, key: "canopy", name: "Tall tree", hint: "Walnut, chestnut, oak, mango", crownM: 10, heightM: 18 },
  { id: 2, key: "low-tree", name: "Low tree", hint: "Apple, pear, cherry, plum, papaya", crownM: 5, heightM: 5 },
  { id: 3, key: "shrub", name: "Shrub", hint: "Currant, blueberry, hazel, coffee", crownM: 1.6, heightM: 1.8 },
  { id: 4, key: "herb", name: "Herb", hint: "Comfrey, rhubarb, mint, lemongrass", crownM: 0.8, heightM: 0.8 },
  { id: 5, key: "ground", name: "Ground cover", hint: "Strawberry, clover, thyme", crownM: 0.6, heightM: 0.15 },
  { id: 6, key: "root", name: "Root", hint: "Garlic, carrot, sweet potato, ginger", crownM: 0.4, heightM: 0.4 },
  { id: 7, key: "vine", name: "Vine", hint: "Grape, kiwi, pole beans, passionfruit", crownM: 1.2, heightM: 4 },
  { id: 8, key: "fungi", name: "Mushroom", hint: "Shiitake logs, wine cap beds, oyster", crownM: 0.6, heightM: 0.1 },
  { id: 9, key: "water", name: "Water plant", hint: "Lotus, cattail, taro, watercress", crownM: 1, heightM: 0.8 },
];
export const layerInfo = (layer: Layer | undefined) => LAYERS.find((l) => l.id === layer);

export interface Gift {
  /** guests may claim it */
  open: boolean;
  /** animals and other lifetime commitments: a claim waits for the couple's yes */
  talkFirst?: boolean;
  /** the couple's own plain note on where to find it (the one place a web address is allowed) */
  findIt?: string;
  /** work parties and feast gifts: the date, YYYY-MM-DD */
  date?: string;
  note?: string;
}

export interface Item {
  id: string;
  role: ItemRole;
  /** from the plant library (shared/wedding/plants.ts) */
  plantId?: string;
  /** the couple's own plant, when the library has no match */
  custom?: { name: string; crownM: number; heightM: number };
  /** the phrase the speech uses: "the pear by the pond" */
  label: string;
  /** where it stands. Gifts with no place on the land have none. */
  at?: Point;
  /** the far end of a row (the fence): `qty` plants are spread from `at` to `row` */
  row?: Point;
  /** a filled area centered on `at` (forest, garden, pond) */
  area?: { w: number; h: number };
  /** a line drawn point by point (creek, swale, path). `at` is its first point. */
  path?: Point[];
  /**
   * A shape of its own, drawn by hand: a closed ring of points, as offsets in meters from `at` (the last joins the
   * first). While it is set, `at` is the middle of the ring's bounding box and `area` is that box, so every reader
   * that knows only `at` and `area` sees the right place and size. Only some things may have one (see
   * shared/wedding/outline.ts). Absent on everything made before, which draws exactly as it did.
   */
  outline?: Point[];
  /** which of the nine food forest layers a "layer-plant" belongs to */
  layer?: Layer;
  /**
   * How a house or building looks from above. Absent means the house style a
   * design begins with: a rounded, ceramic, earth-sheltered home. See BUILDING_LOOKS.
   */
  look?: BuildingLook;
  /** the sides of a house or building that have windows that open, as compass directions */
  windows?: Compass[];
  /** where a plant is on its way to the land: a seed, in a pot at home, ready to go in, or in the ground */
  growing?: Growing;
  /** a garden's way of growing. Absent on a garden means a mixed polyculture. */
  style?: GardenStyle;
  /** the plants blended in a garden or patch, by library id (up to 40) */
  mix?: string[];
  /** how many plants, or how many pairs of hands for a work party */
  qty: number;
  /** planted on the wedding day, or in a later season */
  when: When;
  /** a name for a later planting: "First anniversary" */
  round?: string;
  variety?: string;
  size?: PlantSize;
  /** the item id of its pollination partner */
  partnerOf?: string;
  /** a small gift at the foot of this tree (the tree's item id) */
  companionOf?: string;
  childName?: string;
  /**
   * A tree planted in remembrance of someone who has gone. Only the partners
   * are ever sent it: to everyone else, and in a shared copy, it is an
   * ordinary tree. The name and words for it are a private journal note.
   */
  remembrance?: boolean;
  gift: Gift;
  touchedBy: Seat;
  touchedAt: string;
  /* ---- lane GROVE: the family grove ---- */
  /**
   * This named area (role "zone") is the family grove: the clearing around the
   * family tree where trees for births and for those remembered stand. It is an
   * ordinary named place: everyone with a link is sent it, and so is a shared copy.
   */
  grove?: boolean;
}

export interface Place {
  id: string;
  name: string;
  note?: string;
  /** "what we felt there" */
  felt?: string;
  chosen?: boolean;
  /** each time we went back, newest last */
  visits?: { date: string; note?: string }[];
  /** the day we both knew, YYYY-MM-DD */
  knewOn?: string;
}

export interface Note {
  id: string;
  at: Point;
  itemId?: string;
  by: Seat;
  text: string;
  createdAt: string;
  replies: { by: Seat; text: string; at: string }[];
  agreedAt?: string;
}

export interface Suggestion {
  id: string;
  at: Point;
  itemId?: string;
  /** the elder's name as they typed it */
  name: string;
  text: string;
  createdAt: string;
  decided?: "accepted" | "declined";
}

/** A picture of the real place (an aerial photo, a survey, a sketch) laid under the map. */
export interface LandImage {
  /** the stored picture: GET /api/w/image/<id> */
  id: string;
  /** its size in pixels */
  pxW: number;
  pxH: number;
  /** where its top left corner sits on the land, in meters. May be negative. */
  at: Point;
  /** meters of land per pixel of picture */
  mPerPx: number;
  /** how strongly it shows, 0.1 to 1 */
  fade: number;
  /** the scale was set by measuring two points on the picture */
  scaled: boolean;
}

/**
 * What the open data says about the place a design stands in. Looked up from
 * a pin that is rounded to one decimal of a degree (about ten kilometers), so
 * the exact spot is never stored. Every figure is a long-run average for the
 * area, not a measurement of this land.
 */
export interface PlaceFacts {
  /** rounded to one decimal */
  lat: number;
  lon: number;
  /** the ecoregion's name, from RESOLVE Ecoregions 2017 */
  ecoregion?: string;
  biome?: string;
  /** Koppen climate class, such as "Cfb" */
  koppen?: string;
  /** hardiness zone worked out from the coldest nights of recent years */
  zone?: number;
  /** average rain in millimeters, January to December */
  rainMm?: number[];
  /** average temperature in Celsius, January to December */
  tempC?: number[];
  /** the usual last spring frost and first autumn frost, MM-DD. Absent where it does not freeze. */
  lastFrost?: string;
  firstFrost?: string;
  /** where the wind most often comes from */
  windFrom?: Compass;
  /** in the cold half of the year, where it differs */
  winterWindFrom?: Compass;
  elevationM?: number;
  /**
   * The lie of the land around the pin, from open elevation data that is coarse
   * (about 30 meters a cell): how steep it is as a percent, and which way the
   * ground falls. A guide for a first look, never a survey.
   */
  slopePct?: number;
  slopeFaces?: Compass;
  /** the credits to show wherever these facts show */
  credit: string;
  /** when they were looked up, ISO */
  at: string;
}

export interface Land {
  mode: LandMode;
  /** 100 x 100 is the hectare */
  widthM: number;
  depthM: number;
  hemisphere: "N" | "S";
  climate: Climate;
  /** hardiness zone, 1 to 13 */
  zone?: number;
  /** the compass direction at the top of the map */
  upIs: Compass;
  /** the downhill direction the slope faces */
  slopeFaces?: Compass;
  /** the corner or side water runs toward */
  waterRunsTo?: Compass;
  windFrom?: Compass;
  /** where the walk begins */
  gate: Point;
  places: Place[];
  /** the property line, corner by corner. Absent: the whole rectangle is the land. */
  boundary?: Point[];
  /**
   * The line is a soft, dreamed shape (the organic outline a new design begins
   * with), so the map draws it as one flowing curve. A line someone traced over
   * their own land keeps its true corners: absent or false.
   */
  boundarySoft?: boolean;
  image?: LandImage;
  /** what they call their bioregion or ecoregion, in their own words */
  ecoregion?: string;
  /** what the open data says about this place, when they asked for it */
  facts?: PlaceFacts;
  /* ---- lane LOC: where exactly the land is, kept by choice ---- */
  /**
   * How the map is tied to the earth, kept with the design only when the
   * people designing it chose to ("Let people see their own dot on the map").
   * It holds exactly where the land is. Sent to the people who hold a link to
   * this design while it is on; never in a shared copy or the library.
   */
  fit?: LandFit;
}

/* ---- lane LOC: the kept fit ---- */
/**
 * The tie between the map and the earth from "Walk the land" (the same sums as
 * `Fit` in walk.ts): the first reading is the origin, and a spot `east` and
 * `north` meters from it lands on the map at `(mx, my) + k * R(theta) * (east, -north)`.
 */
export interface LandFit {
  v: 1;
  lat0: number;
  lon0: number;
  mx: number;
  my: number;
  k: number;
  theta: number;
  /** how far apart the two tied spots stood on the ground, in meters */
  sepM: number;
  /** the rougher of the two readings, in meters, when the phone said */
  accM?: number;
  /** when it was kept, ISO */
  at: string;
}

export interface Settings {
  /** guests see each other's first names on the map */
  showNames: boolean;
  /** who speaks from the mound, in order */
  speakers: Seat[];
  /** who places the crown: one seat crowns the other, or each crowns each */
  crowning: Seat | "each";
  /** My Family Day, MM-DD */
  familyDay: string;
  /** show the eight holidays of the year on the living map */
  holidays: boolean;
  /** who this land is for, when we are gone: in our own words */
  forWhom?: string;
}

/**
 * The four parts of "Our words": what each partner may want to say beyond the
 * rite. The books tell a spoken rite of their own (shared/wedding/rite.ts),
 * and these parts are no part of it. Only the two of them see them before the
 * day.
 */
export interface Vows {
  /** to each other */
  you?: string;
  /** to the land */
  land?: string;
  /** to all the life they will tend there */
  life?: string;
  /** to God, however they see God */
  god?: string;
}
export const VOW_PARTS = ["you", "land", "life", "god"] as const;
export type VowPart = (typeof VOW_PARTS)[number];

/** The lines of the rite that one of the two says, by what they answer or tell. Which of the two says each follows from who tells and who crowns. */
export const RITE_LINES = ["inspired", "see", "like", "whole", "crown", "child", "task", "strength", "love", "thanks", "creatures", "everyone", "mothers", "together", "dreams"] as const;
export type RiteLineId = (typeof RITE_LINES)[number];

/** What one partner made their own in the rite. Private to the two of them, like the four parts. */
export interface RiteWords {
  /** the lines they say their own way. A line that is not here is said as it is given. */
  lines?: Partial<Record<RiteLineId, string>>;
  /** who asks for this partner's family: a mother, a father, or whoever speaks for them */
  asks?: string;
  /** what this partner will add to the land on the day, when they set the crown: a surprise, never sent to the other partner */
  adds?: string;
  /** only in a view, never stored: the other partner has something to add, and that is all this one is told */
  hasAdds?: true;
}

/**
 * A design its people chose to share with everyone. What is public is a copy
 * made at that moment and kept apart from the design itself: the map, the
 * climate and ecoregion, a title and a few words. Never the circle, the day,
 * the journal, the words, kin, emails, links, or where exactly the land is.
 */
export interface Shared {
  /** the public id: /space/d/<id> */
  id: string;
  title: string;
  /** a few words about it, in their own voice */
  about?: string;
  /** the name they chose to sign it with, if any */
  by?: string;
  /** the ground picture is shared too (off unless they say so: an aerial photo can show where the land is) */
  picture: boolean;
  /** when it was first shared, and when the public copy was last renewed */
  at: string;
  renewedAt: string;
}

/** A wedding walks every stage. A land design is the map on its own: no circle, no day. */
export type PlanKind = "wedding" | "land";

export interface Plan {
  v: number;
  id: string;
  /** absent means "wedding" */
  kind?: PlanKind;
  /** a land design's own name: "Hillside homestead" */
  name?: string;
  /** present while this design is shared with everyone */
  shared?: Shared;
  /**
   * A land design that has called its people to a planting day. It then has
   * the visiting, the invitations, the circle, the day and the living map,
   * worded for a planting day and never for a wedding.
   */
  plantingDay?: boolean;
  createdAt: string;
  updatedAt: string;
  couple: {
    seats: Record<Seat, { word: Word; name?: string; joined: boolean; ownWords?: string; vows?: Vows; rite?: RiteWords }>;
    /** already a couple, now marrying a land: the story stage speaks to them as they are */
    together?: boolean;
    howWeMet?: string;
    children?: boolean;
    /** lane LOVE: the love story and each partner's own birth details. Partners only. */
    love?: LoveStory;
  };
  land: Land;
  items: Item[];
  notes: Note[];
  elders: { suggestions: Suggestion[]; blessedAt?: string };
  settings: Settings;
}

/* ---------------- lane LOVE: the love story ---------------- */

/** A date as exact or as loose as a couple likes: "2019", "2019-spring", "2019-06", "2019-06-14". */
export type LooseDate = string;

/**
 * One partner's own birth details, as they typed them. The chart is worked out
 * in the browser each time and is never stored. The one thing ever kept that
 * comes from it is a written reading (`LoveStory.reading`), and only when the
 * partners have each said yes to one.
 */
export interface Birth {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, local time where they were born, when known or chosen */
  time?: string;
  /** with no time: roughly when in the day */
  about?: "morning" | "afternoon" | "evening" | "night" | "unknown";
  /** the time was chosen from a window of the day, not read off a record */
  chosen?: boolean;
  /** the IANA time zone the time is read in */
  zone: string;
  /** the birth town as picked from the list, if one was */
  place?: string;
}

/** The love story (shared/wedding/love/story.ts). Every part optional, every part private to the two partners. */
export interface LoveStory {
  metPlace?: string;
  metOn?: LooseDate;
  hour?: string;
  /** what each one's hands made for the other; each writes their own */
  hands?: Partial<Record<Seat, string>>;
  daysFrom?: LooseDate;
  daysTo?: LooseDate;
  daysWords?: string;
  /** each partner's own; only they may set or remove it */
  birth?: Partial<Record<Seat, Birth>>;
  /**
   * lane 6b: each partner's own yes to a written reading: the day it was
   * given, and the mark of the exact message it was given for. Only they may
   * give or take it back; any birth change clears both.
   */
  readingYes?: Partial<Record<Seat, ReadingYes>>;
  /** lane 6b: the reading, kept until either partner removes it, takes back their yes or changes their birth details */
  reading?: KeptReading;
  /** lane 6b: readings asked for, counted before each is written: ever (never goes down), and on the latest day */
  readingAsks?: { ever: number; day: string; today: number };
}

/** lane 6b: one partner's yes, and the mark of the message it covers (`messageMark` in shared/wedding/love/reading.ts). */
export interface ReadingYes {
  on: string;
  mark: string;
  /** what the words were made of apart from the charts, when the yes was given (`wordsKey`); not a security mark */
  seen?: string;
}

/** lane 6b: a reading written from the charts and the love story (shared/wedding/love/reading.ts). Plain text. */
export interface KeptReading {
  text: string;
  /** when it was written (ISO) */
  at: string;
  /** who asked for it */
  by: Seat;
  /** the model that wrote it, as the answer named it */
  model: string;
  /** written for one person designing alone */
  solo?: boolean;
}

/* ---------------- the circle ---------------- */

export interface Household {
  id: string;
  name: string;
  /** what the couple admires about this household */
  praise: string;
  wishItemId?: string;
  openedAt?: string;
  /** what this household said about coming (shared/wedding/coming.ts). Absent until it has said; every design made before the question has none. */
  coming?: Coming;
}

/** Whether a household will be there. Only the partners are sent it, and the household its own. */
export interface Coming {
  /** how many of them, children counted; 0 means they cannot come */
  people: number;
  /** the day it was said of, YYYY-MM-DD: when the day moves, the household is asked again */
  day: string;
}

export interface Claim {
  id: string;
  itemId: string;
  householdId?: string;
  guestId: string;
  name: string;
  qty: number;
  note?: string;
  /** a "talk with us first" gift waiting for the couple's answer */
  pending?: boolean;
  /** entered by the couple for someone with no phone */
  byCouple?: boolean;
  createdAt: string;
  releasedAt?: string;
}

export interface Offer {
  id: string;
  guestId: string;
  householdId?: string;
  name: string;
  text: string;
  createdAt: string;
  placedItemId?: string;
  declinedAt?: string;
}

export interface Rhyme {
  id: string;
  guestId: string;
  name: string;
  text: string;
  createdAt: string;
  hidden?: boolean;
}

export interface Song {
  id: string;
  title: string;
  url?: string;
}

export interface Gathering {
  id: string;
  date: string;
  time?: string;
  title: string;
  where?: string;
  note?: string;
}

export interface Circle {
  v: number;
  households: Household[];
  claims: Claim[];
  offers: Offer[];
  rhymes: Rhyme[];
  songs: Song[];
  gatherings: Gathering[];
}

/* ---------------- the day and after ---------------- */

export type DayPhase = "before" | "speech" | "words" | "planting" | "done";

export interface Day {
  v: number;
  /** YYYY-MM-DD */
  date?: string;
  /** HH:MM, local */
  time?: string;
  placeName?: string;
  /** the couple's own speech order (item ids). Empty means the walk order. */
  order: string[];
  /** stake numbers, frozen on the eve so cards and stakes agree */
  spots?: Record<string, number>;
  phase: DayPhase;
  /** which speech line the reader is on */
  at: number;
  /** claim ids whose bringer is standing on the spot */
  arrived: string[];
  /** item ids in the ground */
  planted: string[];
  /** the eve checklist: key to done */
  eve: Record<string, boolean>;
}

export interface Journal {
  id: string;
  itemId?: string;
  name: string;
  by: "partner" | "guest";
  seat?: Seat;
  guestId?: string;
  text: string;
  createdAt: string;
  /** a note between the two partners: nobody else is ever sent it */
  private?: boolean;
  /** a photo kept with this note: GET /api/w/photo/<id>. Its size in pixels. */
  photo?: { id: string; w: number; h: number };
  /* ---- lane GROVE: a private pin ---- */
  /**
   * A private note's pin on the map, in meters (a child's welcome place, the
   * place of birth). Only a private note by a partner carries one, so nobody
   * but the partners is ever sent it, and a shared copy never holds it.
   */
  at?: Point;
}

/** One of the family's kin, remembered by name. Only the two partners see the list. */
export interface Kin {
  id: string;
  name: string;
  /** who they were to us, in a few words */
  note?: string;
}

export interface After {
  v: number;
  journal: Journal[];
  /** kin remembered by name, as the books ask, to the seventh generation */
  kin?: Kin[];
}

/* ---------------- private to the couple ---------------- */

export type AddonId = "slow-beginning" | "conception" | "forty-days" | "no-divorce" | "two-nights" | "child-tree" | "kin" | "first-night" | "remembrance";

export interface Reflection {
  /** condition id ("1" to "7") to the partner's words */
  answers: Record<string, string>;
  sharedAt: string;
}

export type LinkKind = "a" | "b" | "invite" | "elder" | "guest";

export interface Private {
  v: number;
  emails: Partial<Record<Seat, string>>;
  /** claim id to email */
  guestEmails: Record<string, string>;
  reflections: Partial<Record<Seat, Reflection>>;
  addons: Partial<Record<AddonId, boolean>>;
  /** link generations: replacing a link bumps its number. guest 0 means no open guest link. */
  gens: Record<LinkKind, number> & { households: Record<string, number> };
  deleteAsk?: { by: Seat; at: string };
  /** Rye's switch */
  disabled?: boolean;
}

/* ---------------- the whole wedding, and who is asking ---------------- */

export interface Docs {
  plan: Plan;
  circle: Circle;
  day: Day;
  after: After;
  priv: Private;
}
export type DocName = keyof Docs;

export interface Actor {
  role: Role;
  seat?: Seat;
  householdId?: string;
  /** one per browser, made by the server when a link is first opened */
  guestId: string;
}

/* ---------------- what each role is allowed to see ---------------- */

export interface ClaimView {
  id: string;
  itemId: string;
  qty: number;
  /** the full name for the couple and the bringer; a first name for other guests when the couple allows it */
  name?: string;
  mine: boolean;
  pending?: boolean;
  createdAt: string;
  /** couple only */
  householdId?: string;
  note?: string;
  email?: string;
  byCouple?: boolean;
}

export interface CircleView {
  /** the couple sees all; a household sees only its own */
  households: Household[];
  claims: ClaimView[];
  /** the couple sees all; guests see their own */
  offers: Offer[];
  rhymes: Rhyme[];
  songs: Song[];
  gatherings: Gathering[];
}

export interface CoupleOnly {
  /** this partner's own email, if they gave one */
  email?: string;
  addons: Partial<Record<AddonId, boolean>>;
  /** who has pressed share */
  shared: Record<Seat, boolean>;
  /** both partners' answers, present only once both have shared */
  reflections?: Record<Seat, Reflection>;
  deleteAsk?: { by: Seat; at: string };
  hasGuestLink: boolean;
}

export interface View {
  role: Role;
  seat?: Seat;
  /** set for a household link */
  householdId?: string;
  guestId: string;
  /** document versions. `couple` is the private document, sent to partners only. */
  v: { plan: number; circle: number; day: number; after: number; couple?: number };
  /** notes are couple only; suggestions are for the couple and elders */
  plan: Plan;
  circle: CircleView;
  day: Day;
  after: After;
  /** partners only */
  couple?: CoupleOnly;
}

/** The links a partner can copy. Each is a full key, to be used as `/w#<key>`. */
export interface Links {
  me: string;
  /** present until the second partner joins */
  invite?: string;
  elder: string;
  guest?: string;
  households: Record<string, string>;
}

/* ---------------- limits ---------------- */

export const LIMITS = {
  items: 1500,
  itemsPerCall: 400,
  households: 400,
  claims: 3000,
  rhymes: 500,
  offers: 500,
  notes: 300,
  suggestions: 300,
  journal: 3000,
  places: 60,
  name: 80,
  label: 120,
  praise: 400,
  note: 600,
  rhyme: 280,
  words: 600,
  story: 1200,
  answer: 1500,
  findIt: 300,
  url: 300,
  kin: 200,
  mix: 40,
  /** photos kept with journal notes, per design */
  photos: 300,
  /** one photo, after the browser has made it smaller */
  photoBytes: 3_000_000,
  visits: 60,
  landMinM: 5,
  landMaxM: 2000,
  boundaryCorners: 80,
  pathPoints: 60,
  /** the most points a shape of its own keeps */
  outlinePoints: 64,
  /** a ground picture, after the browser has made it smaller */
  imageBytes: 5_000_000,
  imagePx: 4000,
  /* Fix-S (QA2-01 to 04): the circle has its own share of each list, and one guest id a smaller one. A partner is
     never refused because of what the circle wrote; the partners' own room is the number above. */
  /** live claims the partners may still make (theirs, or an offer placed) once the circle holds `claims` */
  claimsCouple: 1000,
  /** released claims kept for history; the oldest released go past this */
  releasedKept: 1000,
  /** offers from one guest id; `offers` counts only offers still waiting, and keeps only that many declined */
  offersPerGuest: 5,
  /** rhymes from one guest id, hidden or not; `rhymes` counts only those shown, and past that many hidden, hiding is refused */
  rhymesPerGuest: 5,
  /** journal notes by the circle, in all and from one guest id */
  circleJournal: 1500,
  journalPerGuest: 20,
  /** photos on the circle's notes, in all and from one guest id */
  circlePhotos: 150,
  photosPerGuest: 5,
  /** replies on one map note */
  replies: 100,
  /** the most people one household can say are coming */
  coming: 20,
} as const;

/* ---------------- lane TRUST: so nobody is lost or surprised ---------------- */
// Declared again here so these additions stay in one block; TypeScript merges them into the interfaces above.

export interface ClaimView {
  /**
   * Partners only: a short opaque key for the person who made this claim, so
   * two stretches of one row by one person are named once
   * (shared/wedding/claimants.ts). Made one-way from the household or guest
   * id; never the id itself.
   */
  who?: string;
}

export interface View {
  /**
   * The land's own clock, for every role: minutes ahead of UTC, from the
   * land's longitude rounded to the quarter hour (never the pin). Absent when
   * the design has no place. Dates, holidays and "days to go" count on it.
   */
  clock?: { offsetMin: number };
}

/* ---------------- lane NUDGE: the weekly rest day ---------------- */
// Declared again here so this addition stays in one block; TypeScript merges it into Settings above.

export interface Settings {
  /**
   * The day of the week the people designing this land rest, 0 for Sunday to
   * 6 for Saturday, when they chose one. On that day the Today card offers the
   * books' weekly rest-day gathering. Partners only: never sent to anyone else.
   */
  restDay?: number;
}

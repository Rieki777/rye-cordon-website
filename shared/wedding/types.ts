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
  gift: Gift;
  touchedBy: Seat;
  touchedAt: string;
}

export interface Place {
  id: string;
  name: string;
  note?: string;
  /** "what we felt there" */
  felt?: string;
  chosen?: boolean;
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
}

export interface Plan {
  v: number;
  id: string;
  createdAt: string;
  updatedAt: string;
  couple: {
    seats: Record<Seat, { word: Word; name?: string; joined: boolean; ownWords?: string }>;
    howWeMet?: string;
    children?: boolean;
  };
  land: Land;
  items: Item[];
  notes: Note[];
  elders: { suggestions: Suggestion[]; blessedAt?: string };
  settings: Settings;
}

/* ---------------- the circle ---------------- */

export interface Household {
  id: string;
  name: string;
  /** what the couple admires about this household */
  praise: string;
  wishItemId?: string;
  openedAt?: string;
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
}

export interface After {
  v: number;
  journal: Journal[];
}

/* ---------------- private to the couple ---------------- */

export type AddonId = "slow-beginning" | "conception" | "forty-days" | "no-divorce" | "two-nights" | "child-tree" | "kin";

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
  landMinM: 5,
  landMaxM: 400,
} as const;

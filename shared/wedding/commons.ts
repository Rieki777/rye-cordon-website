/*
 * The commons: what a public copy of a design is. When a design is shared
 * with everyone, a fresh record is built from it at that moment, field by
 * field, and kept apart from the design. Nothing is cloned and then trimmed:
 * a field is in the public copy only because this file names it. Never public:
 * the couple's names (unless typed as the signature), the circle, claims,
 * households, the day, the journal, our words, kin, reflections, notes,
 * emails, links, the place's pin, the places visited and the ground picture
 * unless it was ticked. `leaks` is the proof: it searches the finished public
 * record for every private string of the design, and the server refuses to
 * publish when it finds one. Everything here is pure.
 */

import { stripUrls } from "./apply";
import { TAKEN_DOWN } from "./copy";
import { isRemembrance, readRemembrance } from "./remembrance";
import { isNamesNote, readNames } from "./grove";
import { outlineAllowed } from "./outline";
import { INVISIBLE, stripHidden } from "./text";
import { areaWords, inPoly, landArea } from "./geometry";
import { defaultGate, layerOf, layersGrowing } from "./land";
import { PLANTS } from "./plants";
import { BUILDING_LOOKS, GARDEN_STYLES, LIMITS, ROLE_KIND, type BuildingLook, type PlantSize, type Circle, type Climate, type Compass, type Docs, type GardenStyle, type Growing, type Item, type ItemRole, type Land, type Layer, type Plan, type Point, type Private, type Shared, type After } from "./types";

/** The public id of a design: twelve characters. Checked before any store is touched. */
export const COMMONS_ID = /^[A-Za-z0-9_-]{12}$/;

export const COMMONS_LIMITS = { title: 80, titleMin: 3, about: 600, by: 60, report: 600, perPage: 24, indexMax: 2000 } as const;

export interface PublicItem {
  role: ItemRole;
  plantId?: string;
  custom?: { name: string; crownM: number; heightM: number };
  label: string;
  at: Point;
  row?: Point;
  area?: { w: number; h: number };
  path?: Point[];
  layer?: Layer;
  /** a garden's way of growing: a mixed polyculture, a young forest garden, or rows */
  style?: GardenStyle;
  /** the plants blended in a garden, by library id */
  mix?: string[];
  /** where a plant is on its way to the land */
  growing?: Growing;
  /** how a home is built: a word from a fixed list, never text */
  look?: BuildingLook;
  /** how a plant comes: bare-root, in a pot, a seed, a cutting. The pot starter needs it to draw its pot. */
  size?: PlantSize;
  qty: number;
  /** lane GROVE: this named area is the family grove, drawn as a clearing. A mark, never text. */
  grove?: true;
  /** lane 4: a shape of its own, as offsets in meters from `at`: numbers only, never text */
  outline?: Point[];
}

export interface PublicLand {
  widthM: number;
  depthM: number;
  hemisphere: "N" | "S";
  climate: Climate;
  zone?: number;
  upIs: Compass;
  slopeFaces?: Compass;
  waterRunsTo?: Compass;
  windFrom?: Compass;
  boundary?: Point[];
  /** the line is a soft, dreamed shape, drawn as one flowing curve */
  boundarySoft?: boolean;
  /** where the walk begins: a point on the land, not private. Older copies lack it. */
  gate?: Point;
  ecoregion?: string;
  /** only when the picture was ticked. No stored id: the public copy has its own picture. */
  image?: { pxW: number; pxH: number; at: Point; mPerPx: number; fade: number };
}

export interface PublicCounts {
  /** plants, counting every plant of a row or a grove */
  plants: number;
  /** the layers of a food forest that have a plant */
  layers: Layer[];
  /** the land's area in square meters */
  areaM2: number;
  items: number;
}

export interface PublicDesign {
  v: 1;
  id: string;
  kind: "wedding" | "land";
  title: string;
  about?: string;
  by?: string;
  /** the ground picture is shared too: GET /api/space/designs/<id>/picture */
  picture: boolean;
  sharedAt: string;
  renewedAt: string;
  land: PublicLand;
  items: PublicItem[];
  counts: PublicCounts;
}

/** One line of the public index, the list the library browses. */
export interface IndexEntry {
  id: string;
  title: string;
  by?: string;
  kind: "wedding" | "land";
  climate: Climate;
  zone?: number;
  ecoregion?: string;
  picture: boolean;
  counts: { plants: number; layers: number; areaM2: number };
  sharedAt: string;
  renewedAt: string;
}

/** What a design needs to be read for sharing: its plan, and the private parts leaks looks through. */
export interface Source {
  plan: Plan;
  circle?: Pick<Circle, "households" | "rhymes" | "offers"> & { claims: { name?: string; note?: string }[] };
  after?: Pick<After, "journal" | "kin">;
  priv?: Partial<Pick<Private, "emails" | "guestEmails">>;
}

/* ---------------- cleaning ---------------- */

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g;
/** a bare domain, with or without a path: evil.example, evil.example/x */
// (its first group is what stands before it: an iPhone before iOS 16.4 can't read a pattern that looks behind itself, and then
// no page of the app opens. server/oldPhones.test.ts keeps such patterns out.)
const DOMAIN = new RegExp(String.raw`(^|[^\p{L}\p{N}@._-])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,}(?:[/:?#][^\s]*)?(?![\p{L}\p{N}])`, "giu");
/** a pair of coordinates in decimal degrees: 46.0312, 8.0187 or 46.03N 8.01E */
const COORDS = /[-+]?\d{1,3}[.,]\d{2,}\s*°?\s*[NSns]?\s*[,;/ ]\s*[-+]?\d{1,3}[.,]\d{2,}\s*°?\s*[EWew]?/g;
/** a coordinate in degrees and minutes: 46°02'13"N */
const DMS = /\d{1,3}\s*°\s*\d{1,2}\s*['′]\s*(?:\d{1,2}(?:[.,]\d+)?\s*["″])?\s*[NSEWnsew]?/g;
const STREET_WORDS = "street|st|road|rd|lane|ln|avenue|ave|way|drive|dr|boulevard|blvd|court|ct|close|crescent|terrace|row|highway|hwy|route|rte";
/** a number and a street: 12 Mill Lane */
const STREET = new RegExp(`\\b\\d{1,5}[a-z]?,?\\s+(?:[\\p{L}'.-]+\\s+){0,3}(?:${STREET_WORDS})\\b\\.?`, "giu");
/** a street and a number: Mühlweg 12, Via Roma 5, Rue de la Paix 3 */
const STREET_AFTER = new RegExp(
  String.raw`(?:\b(?:via|rue|calle|rua|avenida|chemin|strada)\s+(?:[\p{L}'.-]+\s+){0,3}|[\p{L}-]*(?:strasse|straße|weg|gasse|platz|allee|ring|laan|straat|gatan|vej|veien)\s+)\d{1,5}[a-z]?\b`,
  "giu",
);

const MARKS = new RegExp(String.raw`\p{M}`, "gu");
const LETTER = new RegExp(String.raw`\p{L}`, "u");

/** The same cleaning as everywhere else: no web addresses (with or without https://), no emails, no coordinates or street addresses, no control or invisible characters, one line of spaces, a length cap. */
export function cleanText(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  // the invisible go first, so they cannot hide a name or a link from what follows
  const visible = stripHidden(text);
  return stripUrls(visible)
    .replace(EMAIL, " ")
    .replace(DOMAIN, "$1 ")
    .replace(COORDS, " ")
    .replace(DMS, " ")
    .replace(STREET, " ")
    .replace(STREET_AFTER, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * The same cleaning for words only the people of one settlement read (where a gathering meets, its note, what to
 * bring): links, emails and hidden characters go, and a street address or a pair of coordinates stays, since a
 * neighbor has to find the gate. Never for anything public: that is cleanText.
 */
export function cleanForMembers(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  return stripUrls(stripHidden(text))
    .replace(EMAIL, " ")
    .replace(DOMAIN, "$1 ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();
}

/** Said beside a form whose words cleanText goes over, before they are sent. */
export const TAKEN_OUT = "I take out emails, web addresses, street addresses and map coordinates before anyone else sees this.";
const unspaced = (s: string) => s.replace(/\s+/g, "");
/** `cleaned` when the cleaner takes a word out of `typed`, else null: it tidies the spaces too, and that is nothing to tell anyone. */
export const whatStays = (typed: string, cleaned: string): string | null => (unspaced(cleaned) === unspaced(stripHidden(typed)) ? null : cleaned);

/** A title must hold letters a person can see: one made of invisible characters, marks or digits alone is refused. */
export const titleOk = (title: string): boolean => title.length >= COMMONS_LIMITS.titleMin && LETTER.test(title);

const num = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
const pt = (p: Point): Point => ({ x: num(p.x), y: num(p.y) });
const PLANT_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const GROWING: Growing[] = ["seed", "pot", "ready", "ground"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NOT_LETTERS = new RegExp("[^\\p{L}]+", "u");
const PLANT_SIZES: PlantSize[] = ["bare-root", "potted", "seed", "cutting"];

/** Every word of every plant name in the library: Rose, Hazel, Bean, Willow. Many children carry one of these names. */
const PLANT_WORDS: Set<string> = new Set(
  [
    ...PLANTS.flatMap((p) => p.name.toLowerCase().split(NOT_LETTERS)),
    // names children carry that a person may also type for a plant or a place on the land, whether or not our own library holds it
    ..."rose lily ivy daisy violet poppy holly fern olive sage basil heather jasmine laurel willow rowan ash iris flora clover juniper linden aspen briar bay myrtle primrose marigold zinnia dahlia camellia magnolia azalea blossom rue cedar forest river sky meadow reed moss robin wren bean pea berry cherry apple peach plum pear fig ginger pepper saffron clementine senna calla aster lavender tansy yarrow indigo oak elm birch maple hawthorn hazel alder elder lotus sorrel thyme rosemary angelica veronica erica bryony petunia lilac acacia amaryllis".split(
      " ",
    ),
  ].flatMap((w) => (w.length >= 2 ? [w, w.endsWith("s") ? w.slice(0, -1) : `${w}s`] : [])),
);
/**
 * A child whose name is also a plant's (Rose, Hazel, Bean) cannot be told from the plant by the word alone.
 * Such a name is hidden on the child's own things, and left alone everywhere else: a rose stays a rose.
 */
export const isPlantWord = (name: string): boolean => PLANT_WORDS.has(name.trim().toLowerCase());

/** A child's name in a label becomes "a child": children are never named in public (nor to an elder, lane SEC3). */
export function blurChild(label: string, names: string[]): string {
  let out = label;
  for (const raw of names) {
    const n = raw.trim();
    if (n.length >= 2) out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, "giu"), "$1a child");
  }
  return out;
}

function publicItem(it: Item, kids: string[]): PublicItem | null {
  // gifts, claims and the rite are not part of a land design's public face
  if (ROLE_KIND[it.role] === "gift" || !it.at) return null;
  // a child's name is hidden in every label; a name that is also a plant's only on that child's own things
  const hide = [...kids.filter((k) => !isPlantWord(k)), ...(it.childName ? [it.childName] : [])];
  const out: PublicItem = { role: it.role, label: cleanText(blurChild(it.label, hide), LIMITS.label), at: pt(it.at), qty: Math.max(1, Math.min(9999, Math.round(num(it.qty)) || 1)) };
  if (it.plantId && PLANT_ID.test(it.plantId)) out.plantId = it.plantId;
  if (it.custom) {
    const name = cleanText(it.custom.name, LIMITS.name);
    if (name) out.custom = { name, crownM: num(it.custom.crownM), heightM: num(it.custom.heightM) };
  }
  if (it.row) out.row = pt(it.row);
  if (it.area) out.area = { w: num(it.area.w), h: num(it.area.h) };
  if (it.path && it.path.length >= 2) out.path = it.path.slice(0, LIMITS.pathPoints).map(pt);
  if (it.layer) out.layer = it.layer;
  // how a garden grows and what is blended in it hold no private text: a style word and library ids
  if (it.role === "garden" && it.style && GARDEN_STYLES.includes(it.style)) out.style = it.style;
  if (it.role === "garden" && it.mix?.length) {
    const mix = Array.from(new Set(it.mix.filter((id) => typeof id === "string" && PLANT_ID.test(id)))).slice(0, LIMITS.mix);
    if (mix.length) out.mix = mix;
  }
  if (ROLE_KIND[it.role] === "plant" && it.growing && GROWING.includes(it.growing)) out.growing = it.growing;
  // a home's look and a plant's size are words from fixed lists
  if (it.look && BUILDING_LOOKS.includes(it.look)) out.look = it.look;
  if (it.size && PLANT_SIZES.includes(it.size)) out.size = it.size;
  // lane GROVE: the family grove is an ordinary named place, and its mark is only a yes
  if (it.role === "zone" && it.grove === true) out.grove = true;
  // lane 4: a shape of its own is only numbers, kept for a thing that may have one, at most as many points as a design keeps
  if (it.outline && it.outline.length >= 3 && outlineAllowed(it)) out.outline = it.outline.slice(0, LIMITS.outlinePoints).map(pt);
  return out;
}

/**
 * Build the public record of a design. It reads only what is named below and
 * writes a new object: nothing is copied across whole. A gift, a claim, who
 * touched an item and when, a child's name, whether a tree is a remembrance, a variety, a later planting's
 * name and which item pollinates which are all left behind. The ground
 * picture's descriptor comes along only when `shared.picture` is true.
 */
export function publicCopy(docs: Source, shared: Shared): PublicDesign {
  const plan = docs.plan;
  const land = plan.land;
  const items: PublicItem[] = [];
  const kids = plan.items.map((i) => i.childName ?? "").filter(Boolean);
  for (const it of plan.items) {
    const p = publicItem(it, kids);
    if (p) items.push(p);
  }

  const pl: PublicLand = {
    widthM: num(land.widthM),
    depthM: num(land.depthM),
    hemisphere: land.hemisphere === "S" ? "S" : "N",
    climate: land.climate,
    upIs: land.upIs,
  };
  if (land.zone !== undefined) pl.zone = land.zone;
  if (land.slopeFaces) pl.slopeFaces = land.slopeFaces;
  if (land.waterRunsTo) pl.waterRunsTo = land.waterRunsTo;
  if (land.windFrom) pl.windFrom = land.windFrom;
  if (land.boundary && land.boundary.length >= 3) {
    pl.boundary = land.boundary.slice(0, LIMITS.boundaryCorners).map(pt);
    if (land.boundarySoft) pl.boundarySoft = true;
  }
  // where the walk begins is not private, and without it every path would run from the map's corner
  pl.gate = pt(gateOnLand(land));
  const eco = cleanText(land.ecoregion, LIMITS.name);
  if (eco) pl.ecoregion = eco;
  const picture = !!shared.picture && !!land.image;
  if (picture && land.image) {
    const im = land.image;
    pl.image = { pxW: Math.round(num(im.pxW)), pxH: Math.round(num(im.pxH)), at: pt(im.at), mPerPx: num(im.mPerPx) || 0.01, fade: num(im.fade) || 1 };
  }

  // the plants blended into a garden bed count as layers, as the maker's own gauge counts them
  const layers = layersGrowing(plan.items);
  let plants = 0;
  for (const it of plan.items) {
    if (ROLE_KIND[it.role] !== "plant" || !it.at) continue;
    plants += Math.max(1, Math.round(it.qty));
  }

  const out: PublicDesign = {
    v: 1,
    id: shared.id,
    kind: plan.kind === "land" ? "land" : "wedding",
    title: cleanText(shared.title, COMMONS_LIMITS.title),
    picture,
    sharedAt: shared.at,
    renewedAt: shared.renewedAt,
    land: pl,
    items,
    counts: { plants, layers: Array.from(layers).sort((a, b) => a - b), areaM2: Math.round(landArea(land)), items: items.length },
  };
  const about = cleanText(shared.about, COMMONS_LIMITS.about);
  if (about) out.about = about;
  const by = cleanText(shared.by, COMMONS_LIMITS.by);
  if (by) out.by = by;
  return out;
}

export function indexEntry(d: PublicDesign): IndexEntry {
  const e: IndexEntry = {
    id: d.id,
    title: d.title,
    kind: d.kind,
    climate: d.land.climate,
    picture: d.picture,
    counts: { plants: d.counts.plants, layers: d.counts.layers.length, areaM2: d.counts.areaM2 },
    sharedAt: d.sharedAt,
    renewedAt: d.renewedAt,
  };
  if (d.by) e.by = d.by;
  if (d.land.zone !== undefined) e.zone = d.land.zone;
  if (d.land.ecoregion) e.ecoregion = d.land.ecoregion;
  return e;
}

const nearSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** Is this point on or inside the land: its line when it has one (within half a meter), else its rectangle? */
export function onOrInside(land: Pick<Land, "widthM" | "depthM" | "boundary">, p: Point | undefined): boolean {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  const line = land.boundary && land.boundary.length >= 3 ? land.boundary : null;
  if (!line) return p.x >= 0 && p.x <= land.widthM && p.y >= 0 && p.y <= land.depthM;
  if (inPoly(p, line)) return true;
  return line.some((a, i) => nearSegment(p, a, line[(i + 1) % line.length]) <= 0.5);
}

/** The land's own gate when it is on or inside the land, else the point on the line nearest the bottom middle. */
function gateOnLand(land: Land): Point {
  return onOrInside(land, land.gate) ? land.gate : defaultGate(land);
}

/** The public record as a plan the map can draw. It has no people in it. */
export function planOfPublic(d: PublicDesign): Plan {
  const items: Item[] = d.items.map((p, i) => ({
    id: `p${i + 1}`,
    role: p.role,
    ...(p.plantId ? { plantId: p.plantId } : {}),
    ...(p.custom ? { custom: p.custom } : {}),
    label: p.label,
    at: p.at,
    ...(p.row ? { row: p.row } : {}),
    ...(p.area ? { area: p.area } : {}),
    ...(p.path ? { path: p.path } : {}),
    ...(p.layer ? { layer: p.layer } : {}),
    ...(p.style ? { style: p.style } : {}),
    ...(p.mix ? { mix: p.mix } : {}),
    ...(p.growing ? { growing: p.growing } : {}),
    ...(p.look ? { look: p.look } : {}),
    ...(p.size ? { size: p.size } : {}),
    ...(p.grove === true && p.role === "zone" ? { grove: true } : {}),
    ...(Array.isArray(p.outline) && p.outline.length >= 3 ? { outline: p.outline } : {}),
    qty: p.qty,
    when: "day" as const,
    gift: { open: false },
    touchedBy: "a" as const,
    touchedAt: d.renewedAt,
  }));
  const seat = { word: "God" as const, joined: true };
  const land: Land = {
      mode: "dream",
      widthM: d.land.widthM,
      depthM: d.land.depthM,
      hemisphere: d.land.hemisphere,
      climate: d.land.climate,
      ...(d.land.zone !== undefined ? { zone: d.land.zone } : {}),
      upIs: d.land.upIs,
      ...(d.land.slopeFaces ? { slopeFaces: d.land.slopeFaces } : {}),
      ...(d.land.waterRunsTo ? { waterRunsTo: d.land.waterRunsTo } : {}),
      ...(d.land.windFrom ? { windFrom: d.land.windFrom } : {}),
      gate: { x: 0, y: 0 }, // set just below
      places: [],
      ...(d.land.boundary ? { boundary: d.land.boundary, ...(d.land.boundarySoft ? { boundarySoft: true } : {}) } : {}),
      ...(d.land.ecoregion ? { ecoregion: d.land.ecoregion } : {}),
      ...(d.land.image ? { image: { id: "public", ...d.land.image, scaled: true } } : {}),
  };
  // a copy shared before the gate was carried: the gate goes on the line, nearest the bottom middle
  land.gate = gateOnLand({ ...land, gate: d.land.gate ?? { x: Number.NaN, y: Number.NaN } });
  return {
    v: 1,
    id: d.id,
    kind: d.kind,
    name: d.title,
    createdAt: d.sharedAt,
    updatedAt: d.renewedAt,
    couple: { seats: { a: { ...seat }, b: { ...seat, word: "Goddess" as const } } },
    land,
    items,
    notes: [],
    elders: { suggestions: [] },
    settings: { showNames: false, speakers: ["a"], crowning: "each", familyDay: "08-29", holidays: false },
  };
}

/** "320 m², a temperate land": the short line a card carries. */
export const sizeLine = (e: Pick<IndexEntry, "counts" | "climate">) => `${areaWords(e.counts.areaM2)}, ${e.climate}`;

/* ---------------- leaks: the proof that nothing private got through ---------------- */

/** Names of fields that must never appear anywhere in a public record. */
const FORBIDDEN_FIELDS = new Set([
  "lat", "lon", "facts", "places", "gift", "claims", "claim", "touchedBy", "touchedAt", "childName", "variety", "households",
  "couple", "seats", "emails", "email", "notes", "elders", "journal", "kin", "vows", "rite", "reflections", "priv", "circle", "day", "after",
  "findIt", "partnerOf", "companionOf", "round", "remembrance",
  // lane LOC: the kept tie between the map and the earth says exactly where the land is
  "fit", "lat0", "lon0",
  // who is coming, and how many of them, is for the partners alone
  "coming",
]);

function strings(v: unknown, out: string[], keys: string[], path = ""): void {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out, keys, path);
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (FORBIDDEN_FIELDS.has(k)) keys.push(k);
      strings(x, out, keys, `${path}.${k}`);
    }
  }
}

/**
 * Text as it is compared: compatibility forms folded (full-width letters,
 * ligatures), invisible characters gone, accents taken off (Jóhnathan is
 * Johnathan), lower case, one space between words.
 */
const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(INVISIBLE, "")
    .replace(MARKS, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Letters written one by one with spaces or dots between ("J o h n", "j.o.h.n") joined up again, for comparing. */
const SPACED = new RegExp(String.raw`(^|[^\p{L}\p{N}])(\p{L}(?:[\s.·*_-]+\p{L}(?![\p{L}\p{N}]))+)`, "gu");
function squash(s: string): string {
  return s.replace(SPACED, (_all, before: string, run: string) => before + run.replace(/[\s.·*_-]+/g, ""));
}

/** Does `needle` stand as its own word or phrase inside `hay` (both already normalized)? */
function stands(hay: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc(needle)}(?![\\p{L}\\p{N}])`, "u").test(hay);
}

/**
 * Words too common to give anything away, so a share that uses them is never
 * stopped: small words, the words for family, God and Goddess, the months
 * and the days. Lower case.
 */
const COMMON_WORDS = new Set(
  (
    "the and for with from that this these those our ours your yours their theirs his her hers its you she they them him " +
    "who whom what when where which while why how all any are was were been being have has had not but nor yet can will " +
    "would could should shall may might must into onto upon over under about after before again here there then than " +
    "very just also only even ever every each both some such more most much many one two three four five six seven " +
    "eight nine ten first last little dear old new love loved loving always forever together day days year years " +
    "promise promised promises vow vowed vows " +
    "mother father mom mum dad mama papa nana grandma grandpa grandmother grandfather granny gran aunt auntie uncle " +
    "brother sister son daughter baby child children family friend friends partner " +
    "god goddess lord earth land tree trees garden home " +
    "january february march april may june july august september october november december " +
    "monday tuesday wednesday thursday friday saturday sunday spring summer autumn fall winter"
  ).split(" "),
);

/** a word of letters (with an apostrophe or a hyphen inside), as it is typed */
const WORD = new RegExp(String.raw`\p{L}[\p{L}\p{M}'’-]*`, "gu");
const UPPER = new RegExp(String.raw`^\p{Lu}`, "u");

/** a word as it is compared: its possessive ending gone ("Ottoline's" is Ottoline) */
const bare = (w: string) => w.replace(/['’]s$/i, "").replace(/['’-]+$/, "");
const telling = (w: string) => w.length >= 3 && !COMMON_WORDS.has(norm(w));

/**
 * The telling words of a private text: names and other capitalized words of
 * three letters or more that do not begin a sentence and are not common
 * words, and every run of three words in a row that holds at least two
 * telling words ("the willow walk"). A common word alone never counts, so
 * a share that says "garden" or "the trees" is never stopped by it.
 */
export function tellingWords(text: string): { words: string[]; phrases: string[] } {
  const words: string[] = [];
  const all: string[] = [];
  for (const m of Array.from(text.matchAll(WORD))) {
    const w = bare(m[0]);
    all.push(w);
    if (!UPPER.test(w) || !telling(w)) continue;
    // the first word of a line or a sentence is capitalized anyway, so it says nothing
    const before = text.slice(0, m.index).replace(/[\s"'“‘([]+$/, "");
    if (!before || /[.!?:;\n]$/.test(before)) continue;
    words.push(w);
  }
  const phrases: string[] = [];
  for (let i = 0; i + 3 <= all.length; i++) {
    const run = all.slice(i, i + 3);
    const phrase = run.join(" ");
    if (run.filter(telling).length >= 2 && phrase.length >= 12) phrases.push(phrase);
  }
  return { words, phrases };
}

/** One private string the share guard looks for. `typed` ones are looked for only in the words the couple types for the share. */
export interface PrivateString {
  text: string;
  shown: string;
  what: string;
  typed?: boolean;
}

/** what a share that gives a surprise away is told: that there is one, and nothing of what it is */
export const SURPRISE = "something one of you is keeping as a surprise for the day";

/** Every private string of a design, with a note of what it is. The signature the couple chose frees their own names, and nothing else. */
export function privateStrings(src: Source, signature = ""): PrivateString[] {
  const out: PrivateString[] = [];
  const seen = new Set<string>();
  const freed = new Set<string>();
  const sig = norm(signature);
  // a signature frees only the signers' own names: never the name of someone remembered, a vow, or anyone else's name
  const free = (name: string, what: string) => what === "a partner's name" && !!sig && (sig === name || stands(sig, name));
  const add = (raw: unknown, what: string, min = 3, typed = false) => {
    if (typeof raw !== "string") return;
    const t = norm(raw);
    if (t.length < min || seen.has(t) || freed.has(t)) return;
    // a signer's own name stays free wherever else it is written (their journal line, their own gift)
    if (free(t, what)) return void freed.add(t);
    seen.add(t);
    // A person named for a plant (Rowan, Hazel, Rose) cannot be told from the plant by the word alone, and a design
    // that grows rowans must still be shareable. Such a name is looked for only in the words typed for the share.
    const plantNamed = /name/.test(what) && isPlantWord(t);
    out.push({ text: t, shown: raw.trim(), what, ...(typed || plantNamed ? { typed: true } : {}) });
  };
  /** the telling words of a private text, looked for in the share's own words */
  const addWords = (raw: unknown, what: string) => {
    if (typeof raw !== "string") return;
    const { words, phrases } = tellingWords(raw);
    for (const w of words) add(w, what, 3, true);
    for (const p of phrases) add(p, what, 12, true);
  };
  const plan = src.plan;

  // both partners: the full name, and the first name when there are two words
  for (const seat of ["a", "b"] as const) {
    const typed = (plan.couple.seats[seat]?.name ?? "").trim();
    if (!typed) continue;
    for (const n of Array.from(new Set([typed, typed.split(/\s+/)[0]]))) {
      if (n.length >= 2) add(n, "a partner's name", 2);
    }
    const s = plan.couple.seats[seat];
    add(s.ownWords, "their own words");
    for (const v of Object.values(s.vows ?? {})) add(v, "our words");
    for (const v of Object.values(s.rite?.lines ?? {})) add(v, "our words", 12);
    // who asks for a family is a person's name, looked for in the words typed for the share ("Mama" and "Papa" are nobody's)
    if (telling(s.rite?.asks ?? "")) add(s.rite?.asks, "a name from our words", 3, true);
  }
  add(plan.couple.howWeMet, "how we met");
  // lane LOVE: the love story and the birth details never reach a shared copy
  {
    const love = plan.couple.love ?? {};
    add(love.metPlace, "how we met");
    add(love.hour, "how we met");
    add(love.daysWords, "how we met");
    for (const h of Object.values(love.hands ?? {})) add(h, "how we met");
    // a birth town is a common word (Orange, Victoria) and is never copied anyway; the date is looked for
    for (const b of Object.values(love.birth ?? {})) {
      if (!b) continue;
      add(b.date, "a birth date", 8);
      // lane SEC3: and as people write it: "November 2, 1993", "2 Nov 1993", "11/02/1993", "2.11.1993"
      for (const f of dateForms(b.date)) add(f, "a birth date", 8);
      // the town only where the couple types words of their own (a title, a few words), where it would be theirs to give
      add(b.place, "a birth town", 4, true);
    }
    // lane SEC3: the day they met, and the three days, written out
    for (const t of [love.metOn, love.daysFrom, love.daysTo]) for (const f of dateForms(t)) add(f, "how we met", 8);
    // lane 6b: the written reading, each of its paragraphs
    for (const para of (love.reading?.text ?? "").split(/\n\s*\n/)) add(para, "our reading", 24);
  }
  add(plan.settings.forWhom, "who the land is for");
  for (const p of plan.land.places) {
    add(p.name, "a place we visited");
    add(p.note, "a place note");
    add(p.felt, "a place note");
  }
  for (const n of plan.notes) {
    add(n.text, "a note");
    for (const r of n.replies) add(r.text, "a note");
  }
  for (const s of plan.elders.suggestions) {
    add(s.name, "an elder's name", 2);
    add(s.text, "an elder's words");
  }
  for (const it of plan.items) {
    // a child named for a plant (Rose, Bean) cannot block a design that grows that plant: the name is hidden on the child's own things instead
    if (!isPlantWord(it.childName ?? "")) add(it.childName, "a child's name", 2);
    add(it.round, "a later planting's name");
    add(it.variety, "a variety note");
    add(it.gift.findIt, "a gift note");
    add(it.gift.note, "a gift note");
  }
  for (const h of src.circle?.households ?? []) {
    add(h.name, "a household's name", 2);
    add(h.praise, "a household's praise");
  }
  for (const c of src.circle?.claims ?? []) {
    add(c.name, "a guest's name", 2);
    add(c.note, "a claim note");
  }
  for (const o of src.circle?.offers ?? []) {
    add(o.name, "a guest's name", 2);
    add(o.text, "an offer");
  }
  for (const r of src.circle?.rhymes ?? []) {
    add(r.name, "a guest's name", 2);
    add(r.text, "a rhyme");
  }
  for (const j of src.after?.journal ?? []) {
    add(j.name, "a journal name", 2);
    add(j.text, "the journal");
    // the name kept on a remembrance tree, whole and word by word, wherever it would stand
    if (isRemembrance(j)) {
      const { name } = readRemembrance(j.text);
      add(name, "the name of someone we remember", 2);
      for (const m of Array.from(name.matchAll(WORD))) {
        const w = bare(m[0]);
        if (telling(w)) add(w, "the name of someone we remember");
      }
    }
  }
  // lane GROVE: the names written at the family tree, each one, wherever it would stand
  for (const j of src.after?.journal ?? []) {
    if (!isNamesNote(j)) continue;
    const { own, children } = readNames(j.text);
    for (const n of `${own},${children}`.split(/,|and|&/i)) add(n.trim(), "a name spoken at the family tree", 2);
  }
  for (const k of src.after?.kin ?? []) {
    add(k.name, "a family name", 2);
    add(k.note, "a family note");
  }
  // the telling words of the most private words, looked for in what the couple types for the share
  for (const seat of ["a", "b"] as const) for (const v of Object.values(plan.couple.seats[seat]?.vows ?? {})) addWords(v, "a word from our vows");
  for (const seat of ["a", "b"] as const) for (const v of Object.values(plan.couple.seats[seat]?.rite?.lines ?? {})) addWords(v, "a word from our vows");
  // what one of them will add on the day is kept from the other as well: a share that gives it away is stopped, and the words themselves are not said back
  for (const seat of ["a", "b"] as const) {
    const adds = plan.couple.seats[seat]?.rite?.adds;
    const from = out.length;
    if (adds) add(adds, SURPRISE, 12, true);
    addWords(adds, SURPRISE);
    for (const p of out.slice(from)) p.shown = SURPRISE;
  }
  addWords(plan.couple.howWeMet, "a word from how we met");
  // lane LOVE
  for (const t of [plan.couple.love?.metPlace, plan.couple.love?.hour, plan.couple.love?.daysWords, ...Object.values(plan.couple.love?.hands ?? {})]) addWords(t, "a word from our love story");
  addWords(plan.settings.forWhom, "a word from who the land is for");
  for (const j of src.after?.journal ?? []) {
    // the app's own note about a takedown is not the couple's words
    if (!j.private || j.text === TAKEN_DOWN) continue;
    addWords(isRemembrance(j) ? readRemembrance(j.text).words : j.text, isRemembrance(j) ? "a word kept on a remembrance tree" : "a word from a private note");
  }
  for (const e of Object.values(src.priv?.emails ?? {})) add(e, "an email", 5);
  for (const e of Object.values(src.priv?.guestEmails ?? {})) add(e, "an email", 5);
  add(plan.id, "the design's id", 8);
  if (plan.land.image?.id) add(plan.land.image.id, "the picture's id", 8);
  return out;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const nth = (d: number) => (d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th");

/** lane SEC3: the usual ways to write one full date (YYYY-MM-DD), normalized as `norm` would; nothing for a looser date. */
export function dateForms(raw: unknown): string[] {
  const m = typeof raw === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim()) : null;
  if (!m) return [];
  const [y, mm, dd] = [m[1], m[2], m[3]];
  const mo = Number(mm);
  const d = Number(dd);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return [];
  const long = MONTHS[mo - 1];
  const out = new Set<string>();
  for (const name of [long, long.slice(0, 3)]) {
    for (const day of [String(d), `${d}${nth(d)}`]) {
      out.add(`${name} ${day}, ${y}`);
      out.add(`${name} ${day} ${y}`);
      out.add(`${day} ${name} ${y}`);
      out.add(`${day} of ${name} ${y}`);
    }
  }
  for (const sep of ["/", ".", "-"]) {
    for (const [a, b] of [[String(mo), String(d)], [mm, dd]]) {
      out.add(`${a}${sep}${b}${sep}${y}`);
      out.add(`${b}${sep}${a}${sep}${y}`);
    }
  }
  return Array.from(out);
}

/**
 * lane SEC3: the private strings of a design that stand in words its people
 * type for somewhere other than the design (a settlement: the name a domain
 * goes by, a gathering's words). The same list the library's share is
 * checked against, and any email. The partners' own names are theirs to give
 * their neighbors, so those alone pass. Empty means clean.
 */
export function privateInWords(words: string[], docs: Source): string[] {
  const text = words.filter((w) => typeof w === "string").join("\n");
  const hay = norm(text);
  if (!hay) return [];
  const squashed = squash(hay);
  const found: string[] = [];
  for (const p of privateStrings(docs)) {
    if (p.what === "a partner's name") continue;
    if (stands(hay, p.text) || stands(squashed, p.text)) found.push(p.shown);
  }
  for (const m of text.match(EMAIL) ?? []) found.push(m);
  return Array.from(new Set(found));
}

/**
 * Search a finished public record for anything private. Returns what it finds
 * (empty means clean): each private string that appears as a word or phrase
 * in any text of the record, any email address, anything shaped like a link
 * key, any `extra` string the caller knows to be private (the server passes
 * the design's live link keys), and any field the public record must never
 * carry. The signature the couple chose frees a partner's name that it holds.
 */
export function leaks(pub: PublicDesign, docs: Source, extra: string[] = []): string[] {
  const texts: string[] = [];
  const keys: string[] = [];
  strings(pub, texts, keys);
  const hay = norm(texts.join("\n"));
  const squashed = squash(hay);
  // the words the couple types for the share themselves: the title, the few words and the signature
  const typedHay = norm([pub.title, pub.about ?? "", pub.by ?? ""].join("\n"));
  const typedSquashed = squash(typedHay);
  const found: string[] = [];
  for (const p of privateStrings(docs, pub.by ?? "")) {
    const [h, sq] = p.typed ? [typedHay, typedSquashed] : [hay, squashed];
    if (stands(h, p.text) || stands(sq, p.text)) found.push(p.shown);
  }
  for (const x of extra) {
    const t = norm(x);
    if (t.length >= 8 && hay.includes(t)) found.push(x);
  }
  for (const m of texts.join("\n").match(EMAIL) ?? []) found.push(m);
  // a run of letters and digits as long as a link key, with a digit in it
  for (const m of texts.join("\n").match(/[A-Za-z0-9_-]{22,}/g) ?? []) {
    if (/\d/.test(m) && m !== pub.id) found.push(m);
  }
  for (const k of keys) found.push(`field: ${k}`);
  return Array.from(new Set(found));
}

/** The plain-words list of what sharing makes public and what it never does. Shown on the share card and used by the tests. */
export const SHARE_PUBLIC = [
  "The shape and size of the land, and its property line",
  "Every plant and place on the map, with its label",
  "The climate, hardiness zone and ecoregion name",
  "The title, the few words and the signature you choose",
] as const;

export const SHARE_PRIVATE = [
  "Your names, unless you sign with one",
  "The circle, the households, who is coming and who is bringing what",
  "The day, the journal, our words and the family you remember",
  "Emails, links, notes and where exactly the land is",
] as const;

/* ---------------- a small drawing for the library's cards ---------------- */

/** What a library card draws: the land's outline, a dot for each plant or place, and its lines. Small enough to send 24 at a time. */
export interface Thumb {
  w: number;
  d: number;
  boundary?: [number, number][];
  /** x, y, radius in meters, and a code: 1 to 9 a plant of that layer, 10 water, 11 a building, 12 a garden or an area */
  marks: [number, number, number, number][];
  lines: { k: "creek" | "swale" | "path"; pts: [number, number][] }[];
  /**
   * The design itself, small: each thing with what it is, so a card paints a hedge as a hedge, a wood as a wood and
   * only a house as a home. A row keeps its two ends, a grove or a garden its width and depth. Older cards lack it.
   */
  items?: ThumbItem[];
  /** the line is a soft, dreamed shape */
  soft?: boolean;
  gate?: [number, number];
  climate?: Climate;
}

/** One thing on a card: its role and place, and only as much more as the painting needs. */
export interface ThumbItem {
  r: ItemRole;
  x: number;
  y: number;
  /** how many plants (left out for one) */
  q?: number;
  /** the far end of a row */
  to?: [number, number];
  /** width and depth of a grove, a patch, a garden or a pond */
  a?: [number, number];
  /** the library plant, for its colors and its size */
  p?: string;
  l?: Layer;
  s?: GardenStyle;
  /** a custom plant's crown, in meters */
  c?: number;
  path?: [number, number][];
  /** the plants blended in a garden, by library id */
  m?: string[];
  /** it stands in a pot */
  z?: 1;
  /** this named area is the family grove (a mark, never text) */
  g?: 1;
}

const WATER: ItemRole[] = ["pond", "well", "tank", "greywater"];
const BUILT: ItemRole[] = ["house", "building", "sleep-shelter", "bath", "gazebo", "mound", "hives", "hens", "goats"];

export function thumbOf(d: PublicDesign): Thumb {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const t: Thumb = { w: d.land.widthM, d: d.land.depthM, marks: [], lines: [] };
  if (d.land.boundary) t.boundary = d.land.boundary.map((p) => [r1(p.x), r1(p.y)]);
  if (d.land.boundarySoft) t.soft = true;
  if (d.land.gate) t.gate = [r1(d.land.gate.x), r1(d.land.gate.y)];
  t.climate = d.land.climate;
  // the design itself, small. A long row is drawn with fewer plants than it holds (a card is a few hundred pixels wide), never more than 220 things.
  t.items = d.items.slice(0, 220).map((it) => {
    const o: ThumbItem = { r: it.role, x: r1(it.at.x), y: r1(it.at.y) };
    if (it.plantId) o.p = it.plantId;
    else if (it.custom) o.c = r1(it.custom.crownM);
    if (it.layer) o.l = it.layer;
    if (it.style) o.s = it.style;
    if (it.mix && it.mix.length) o.m = it.mix.slice(0, 16);
    if (it.growing === "pot") o.z = 1;
    if (it.role === "zone" && it.grove === true) o.g = 1;
    if (it.area) o.a = [r1(it.area.w), r1(it.area.h)];
    if (it.row) {
      o.to = [r1(it.row.x), r1(it.row.y)];
      const len = Math.hypot(it.row.x - it.at.x, it.row.y - it.at.y);
      o.q = Math.max(2, Math.min(it.qty, Math.round(len / 1.6) + 1, 60));
    } else if (it.qty > 1) o.q = Math.min(it.qty, it.area ? 160 : 12);
    if (it.path) o.path = it.path.slice(0, 24).map((q) => [r1(q.x), r1(q.y)]);
    return o;
  });
  for (const it of d.items) {
    if (it.path && (it.role === "creek" || it.role === "swale" || it.role === "path")) {
      if (t.lines.length < 8) t.lines.push({ k: it.role, pts: it.path.slice(0, 24).map((p) => [r1(p.x), r1(p.y)]) });
      continue;
    }
    if (t.marks.length >= 140) continue;
    if (ROLE_KIND[it.role] === "plant") {
      const layer = layerOf(it) ?? 2;
      const crown = it.custom?.crownM ?? (layer === 1 ? 8 : layer === 2 ? 4 : layer === 3 ? 1.5 : 0.8);
      const spread = it.area ? Math.max(it.area.w, it.area.h) / 2 : 0;
      if (spread > crown) t.marks.push([r1(it.at.x), r1(it.at.y), r1(spread), 12]);
      else if (it.row || it.qty > 1) {
        const n = Math.min(it.qty, 12);
        for (let i = 0; i < n; i++) {
          const f = n === 1 ? 0 : i / (n - 1);
          const to = it.row ?? { x: it.at.x + crown * 2 * (n - 1), y: it.at.y };
          t.marks.push([r1(it.at.x + (to.x - it.at.x) * f), r1(it.at.y + (to.y - it.at.y) * f), r1(crown / 2), layer]);
        }
      } else t.marks.push([r1(it.at.x), r1(it.at.y), r1(crown / 2), layer]);
    } else {
      const r = it.area ? Math.max(it.area.w, it.area.h) / 2 : 3;
      t.marks.push([r1(it.at.x), r1(it.at.y), r1(r), WATER.includes(it.role) ? 10 : BUILT.includes(it.role) ? 11 : 12]);
    }
  }
  return t;
}

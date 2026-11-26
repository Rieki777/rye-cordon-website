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
import { areaWords, inPoly, landArea } from "./geometry";
import { defaultGate, layerOf } from "./land";
import { GARDEN_STYLES, LIMITS, ROLE_KIND, type Circle, type Climate, type Compass, type Docs, type GardenStyle, type Growing, type Item, type ItemRole, type Land, type Layer, type Plan, type Point, type Private, type Shared, type After } from "./types";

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
  qty: number;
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
const DOMAIN = new RegExp(String.raw`(?<![\p{L}\p{N}@._-])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,}(?:[/:?#][^\s]*)?(?![\p{L}\p{N}])`, "giu");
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

/** characters a person cannot see: zero widths, joiners, direction overrides, soft hyphens and the like */
const INVISIBLE = new RegExp(String.raw`[\p{Cf}\u034f\u115f\u1160\u3164\uffa0]`, "gu");
const MARKS = new RegExp(String.raw`\p{M}`, "gu");
const LETTER = new RegExp(String.raw`\p{L}`, "u");

/** The same cleaning as everywhere else: no web addresses (with or without https://), no emails, no coordinates or street addresses, no control or invisible characters, one line of spaces, a length cap. */
export function cleanText(text: unknown, max: number): string {
  if (typeof text !== "string") return "";
  // the invisible go first, so they cannot hide a name or a link from what follows
  const visible = text
    .normalize("NFC")
    .replace(INVISIBLE, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, " ");
  return stripUrls(visible)
    .replace(EMAIL, " ")
    .replace(DOMAIN, " ")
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

/** A title must hold letters a person can see: one made of invisible characters, marks or digits alone is refused. */
export const titleOk = (title: string): boolean => title.length >= COMMONS_LIMITS.titleMin && LETTER.test(title);

const num = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
const pt = (p: Point): Point => ({ x: num(p.x), y: num(p.y) });
const PLANT_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const GROWING: Growing[] = ["seed", "pot", "ready", "ground"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A child's name in a label becomes "a child": children are never named in public. */
function blurChild(label: string, names: string[]): string {
  let out = label;
  for (const raw of names) {
    const n = raw.trim();
    if (n.length >= 2) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, "giu"), "a child");
  }
  return out;
}

function publicItem(it: Item, kids: string[]): PublicItem | null {
  // gifts, claims and the rite are not part of a land design's public face
  if (ROLE_KIND[it.role] === "gift" || !it.at) return null;
  const out: PublicItem = { role: it.role, label: cleanText(blurChild(it.label, kids), LIMITS.label), at: pt(it.at), qty: Math.max(1, Math.min(9999, Math.round(num(it.qty)) || 1)) };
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

  const layers = new Set<Layer>();
  let plants = 0;
  for (const it of plan.items) {
    if (ROLE_KIND[it.role] !== "plant" || !it.at) continue;
    plants += Math.max(1, Math.round(it.qty));
    const layer = layerOf(it);
    if (layer) layers.add(layer);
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
  "couple", "seats", "emails", "email", "notes", "elders", "journal", "kin", "vows", "reflections", "priv", "circle", "day", "after",
  "findIt", "partnerOf", "companionOf", "round", "remembrance",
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
const SPACED = new RegExp(String.raw`(?<![\p{L}\p{N}])\p{L}(?:[\s.·*_-]+\p{L}(?![\p{L}\p{N}]))+`, "gu");
function squash(s: string): string {
  return s.replace(SPACED, (run) => run.replace(/[\s.·*_-]+/g, ""));
}

/** Does `needle` stand as its own word or phrase inside `hay` (both already normalized)? */
function stands(hay: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc(needle)}(?![\\p{L}\\p{N}])`, "u").test(hay);
}

/** Every private string of a design, with a note of what it is. The signature the couple chose frees the names it holds. */
export function privateStrings(src: Source, signature = ""): { text: string; shown: string; what: string }[] {
  const out: { text: string; shown: string; what: string }[] = [];
  const seen = new Set<string>();
  const sig = norm(signature);
  // a signature the couple chose frees whatever it holds
  const free = (name: string) => !!sig && (sig === name || stands(sig, name));
  const add = (raw: unknown, what: string, min = 3) => {
    if (typeof raw !== "string") return;
    const t = norm(raw);
    if (t.length < min || seen.has(t) || free(t)) return;
    seen.add(t);
    out.push({ text: t, shown: raw.trim(), what });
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
  }
  add(plan.couple.howWeMet, "how we met");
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
    add(it.childName, "a child's name", 2);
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
  }
  for (const k of src.after?.kin ?? []) {
    add(k.name, "a family name", 2);
    add(k.note, "a family note");
  }
  for (const e of Object.values(src.priv?.emails ?? {})) add(e, "an email", 5);
  for (const e of Object.values(src.priv?.guestEmails ?? {})) add(e, "an email", 5);
  add(plan.id, "the design's id", 8);
  if (plan.land.image?.id) add(plan.land.image.id, "the picture's id", 8);
  return out;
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
  const found: string[] = [];
  for (const p of privateStrings(docs, pub.by ?? "")) if (stands(hay, p.text) || stands(squashed, p.text)) found.push(p.shown);
  for (const x of extra) {
    const t = norm(x);
    if (t.length >= 8 && hay.includes(t)) found.push(x);
  }
  for (const m of texts.join("\n").match(EMAIL) ?? []) found.push(m);
  // a run of letters and digits as long as a link key, with a digit in it
  for (const m of texts.join("\n").match(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{22,}(?![A-Za-z0-9_-])/g) ?? []) {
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
  "The circle, the households and who is bringing what",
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
}

const WATER: ItemRole[] = ["pond", "well", "tank", "greywater"];
const BUILT: ItemRole[] = ["house", "building", "sleep-shelter", "bath", "gazebo", "mound", "hives", "hens", "goats"];

export function thumbOf(d: PublicDesign): Thumb {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const t: Thumb = { w: d.land.widthM, d: d.land.depthM, marks: [], lines: [] };
  if (d.land.boundary) t.boundary = d.land.boundary.map((p) => [r1(p.x), r1(p.y)]);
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
